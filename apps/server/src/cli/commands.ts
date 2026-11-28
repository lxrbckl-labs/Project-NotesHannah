import { ApiKeyScope, CreateApiKeyInput, CreateNotificationInput, Password } from "@notes/schema";
import { type Config, ConfigError, loadConfig } from "../config.js";
import { type Db, migrate, openDatabase } from "../db/client.js";
import { createApiKey } from "../domains/accounts/keys.js";
import { PasswordHasher } from "../domains/accounts/passwords.js";
import { resetPassword } from "../domains/accounts/service.js";
import {
  findUserByUsername,
  insertUser,
  listUsers,
  normaliseUsername,
  setUserDisabled,
  type UserRow,
} from "../domains/accounts/users.js";
import { createNotificationsService } from "../domains/notifications/index.js";
import { AppError } from "../http/errors.js";
import { bindStorage } from "../storage/binding.js";
import { initStorage, openStorage, type Storage } from "../storage/storage.js";
import { generatePassword } from "./prompt.js";

export const USAGE = `Usage: admin <command> [options]

Commands:
  init-storage [--create-dir] [--force]   Write the storage marker and layout in DATA_DIR
  create-user <username> [--name "Name"] [--generate]
                                          Create an account (prompts for the password,
                                          or --generate prints a strong one once)
  reset-password <username> [--generate]  Set a new password; ends all sessions
  list-users                              List accounts
  disable-user <username>                 Block sign-in; ends sessions, keys stop working
  enable-user <username>                  Undo disable-user
  create-key <username> --name "Name" --scope read|write
                                          Create an API key for an agent; prints the
                                          secret once (it is stored only as a hash)
  notify (--user <username> | --all) --title "Title" [--body "Text"] [--link /path]
         [--from "Name"]              Leave a notification for one user or every active
                                          user (--from defaults to "Alex")

Environment: DATA_DIR, DB_PATH (see .env.example).`;

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
  /** Ask for a new password; `confirm` is true when it should be typed twice. */
  readPassword: (prompt: string) => Promise<string>;
  /** Whether a second, confirming prompt is possible (a terminal). */
  interactive: boolean;
  env?: Record<string, string | undefined>;
  hasher?: PasswordHasher;
  now?: () => number;
}

interface Parsed {
  command: string | undefined;
  positional: string[];
  flags: Map<string, string | true>;
}

const VALUE_FLAGS = new Set([
  "--name",
  "--scope",
  "--user",
  "--title",
  "--body",
  "--link",
  "--from",
]);

export function parseArgs(argv: string[]): Parsed {
  const [command, ...rest] = argv;
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq > 0) flags.set(arg.slice(0, eq), arg.slice(eq + 1));
      else if (VALUE_FLAGS.has(arg)) {
        const value = rest[++i];
        if (value === undefined) throw new AppError("invalid_input", `${arg} needs a value.`);
        flags.set(arg, value);
      } else flags.set(arg, true);
    } else positional.push(arg);
  }
  return { command, positional, flags };
}

function context(io: CliIo): { config: Config; db: Db; storage: Storage; now: () => number } {
  const config = loadConfig(io.env ?? process.env);
  const storage = openStorage(config.DATA_DIR);
  const db = openDatabase(config.DB_PATH);
  migrate(db);
  bindStorage(db, storage);
  return { config, db, storage, now: io.now ?? Date.now };
}

function requireUser(db: Db, raw: string | undefined): UserRow {
  if (!raw) throw new AppError("invalid_input", "Give a username.");
  const user = findUserByUsername(db, normaliseUsername(raw));
  if (!user) throw new AppError("not_found", `No user named ${normaliseUsername(raw)}.`);
  return user;
}

async function obtainPassword(
  io: CliIo,
  generate: boolean,
): Promise<{ password: string; generated: boolean }> {
  if (generate) return { password: generatePassword(), generated: true };
  const password = await io.readPassword("New password: ");
  const valid = Password.safeParse(password);
  if (!valid.success) {
    throw new AppError("invalid_input", "The password must be 10 to 256 characters.");
  }
  if (io.interactive) {
    const again = await io.readPassword("Repeat password: ");
    if (again !== password) throw new AppError("invalid_input", "The passwords do not match.");
  }
  return { password, generated: false };
}

function describe(user: UserRow): string {
  const state =
    user.disabled_at === null ? "active" : `disabled ${new Date(user.disabled_at).toISOString()}`;
  return `${user.username}\t${user.display_name}\t${user.id}\t${new Date(user.created_at).toISOString()}\t${state}`;
}

/** Run one admin command. Returns the process exit code. */
export async function runAdmin(argv: string[], io: CliIo): Promise<number> {
  let db: Db | undefined;
  try {
    const { command, positional, flags } = parseArgs(argv);
    switch (command) {
      case "init-storage": {
        const config = loadConfig(io.env ?? process.env);
        const result = initStorage(config.DATA_DIR, {
          createDir: flags.has("--create-dir"),
          force: flags.has("--force"),
          ...(io.now ? { now: io.now } : {}),
        });
        io.out(
          result.status === "created"
            ? `Initialized storage at ${result.storage.root} (id ${result.storage.marker.storageId}).`
            : result.restored.length > 0
              ? `Storage at ${result.storage.root} is already initialized (id ${result.storage.marker.storageId}); made the missing folders again: ${result.restored.join(", ")}.`
              : `Storage at ${result.storage.root} is already initialized (id ${result.storage.marker.storageId}); nothing changed.`,
        );
        return 0;
      }
      case "create-user": {
        const ctx = context(io);
        db = ctx.db;
        const username = positional[0];
        if (!username) throw new AppError("invalid_input", "Give a username.");
        const name = flags.get("--name");
        if (findUserByUsername(db, normaliseUsername(username))) {
          throw new AppError("conflict", `User ${normaliseUsername(username)} already exists.`);
        }
        const { password, generated } = await obtainPassword(io, flags.has("--generate"));
        const hasher = io.hasher ?? new PasswordHasher();
        const user = insertUser(
          db,
          {
            username,
            displayName: typeof name === "string" ? name : username,
            passwordHash: await hasher.hash(password),
          },
          ctx.now(),
        );
        io.out(`Created ${user.username} (${user.id}).`);
        if (generated) io.out(`Password (shown once): ${password}`);
        return 0;
      }
      case "reset-password": {
        const ctx = context(io);
        db = ctx.db;
        const user = requireUser(db, positional[0]);
        const { password, generated } = await obtainPassword(io, flags.has("--generate"));
        await resetPassword(
          { db, hasher: io.hasher ?? new PasswordHasher(), now: ctx.now },
          user.id,
          password,
        );
        io.out(`Password reset for ${user.username}; all of their sessions have ended.`);
        if (generated) io.out(`Password (shown once): ${password}`);
        return 0;
      }
      case "create-key": {
        const ctx = context(io);
        db = ctx.db;
        const user = requireUser(db, positional[0]);
        const scope = ApiKeyScope.safeParse(flags.get("--scope"));
        if (!scope.success) {
          throw new AppError("invalid_input", "Give --scope read or --scope write.");
        }
        const input = CreateApiKeyInput.safeParse({ name: flags.get("--name"), scope: scope.data });
        if (!input.success) {
          throw new AppError("invalid_input", 'Give --name "Name" (1 to 80 characters).');
        }
        const created = createApiKey(db, user.id, input.data, ctx.now());
        io.out(
          `Created ${created.key.scope} key "${created.key.name}" (${created.key.id}) for ${user.username}.`,
        );
        io.out(`Secret (shown once): ${created.secret}`);
        return 0;
      }
      case "notify": {
        const ctx = context(io);
        db = ctx.db;
        const text = (flag: string) => {
          const v = flags.get(flag);
          return typeof v === "string" ? v : undefined;
        };
        const all = flags.has("--all");
        if (all === (text("--user") !== undefined)) {
          throw new AppError("invalid_input", "Give either --user <username> or --all.", {
            hint: 'Example: notify --user hannah --title "Your notes are ready"',
          });
        }
        const input = CreateNotificationInput.safeParse({
          title: text("--title"),
          ...(text("--body") !== undefined ? { body: text("--body") } : {}),
          ...(text("--link") !== undefined ? { link: text("--link") } : {}),
        });
        if (!input.success) {
          throw new AppError("invalid_input", "The notification is not valid.", {
            hint: input.error.issues
              .map((i) => `${i.path.join(".") || "--title"}: ${i.message}`)
              .join("; "),
          });
        }
        const from = (text("--from") ?? "Alex").trim() || "Alex";
        const targets = all
          ? listUsers(db).filter((u) => u.disabled_at === null)
          : [requireUser(db, text("--user"))];
        const notifications = createNotificationsService({ db, now: ctx.now });
        db.transaction(() => {
          for (const u of targets) notifications.createFor(u.id, input.data, from);
        })();
        io.out(
          `Left the notification for ${targets.length} ${targets.length === 1 ? "user" : "users"}${
            targets.length === 1 ? ` (${targets[0]?.username})` : ""
          }.`,
        );
        return 0;
      }
      case "list-users": {
        const ctx = context(io);
        db = ctx.db;
        const users = listUsers(db);
        if (users.length === 0) io.out("No users.");
        for (const user of users) io.out(describe(user));
        return 0;
      }
      case "disable-user":
      case "enable-user": {
        const ctx = context(io);
        db = ctx.db;
        const user = requireUser(db, positional[0]);
        const disable = command === "disable-user";
        setUserDisabled(db, user.id, disable, ctx.now());
        io.out(
          disable
            ? `Disabled ${user.username}: sessions ended, API keys refused.`
            : `Enabled ${user.username}.`,
        );
        return 0;
      }
      case undefined:
      case "help":
      case "--help":
        io.out(USAGE);
        return command === undefined ? 1 : 0;
      default:
        io.err(`Unknown command: ${command}\n\n${USAGE}`);
        return 1;
    }
  } catch (error) {
    if (error instanceof AppError) {
      io.err(`${error.code}: ${error.message}`);
      if (error.hint) io.err(error.hint);
      return 1;
    }
    if (error instanceof ConfigError) {
      io.err(error.message);
      return 1;
    }
    throw error;
  } finally {
    db?.close();
  }
}
