import {
  compareVersions,
  PUSH_LIMITS,
  type PushPayload,
  type PushStatus,
  PushSubscriptionInput,
  PushUnsubscribeInput,
  releaseFor,
} from "@notes/schema";
import type { Config } from "../../config.js";
import type { Db } from "../../db/client.js";
import type { AuthContext } from "../../http/auth-context.js";
import { AppError } from "../../http/errors.js";
import { createWebPushSender, type PushSender, type PushTarget } from "./sender.js";

interface SubscriptionRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
}

export interface PushServiceOptions {
  /** Who sends the messages. Default: the real web-push sender when the keys are set. */
  sender?: PushSender;
  /** Where a failed send is written down. Default: the server log. */
  log?: (message: string) => void;
}

export type PushConfig = Partial<
  Pick<Config, "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT">
>;

/** What one announcement did, for the log and the tests. */
export interface AnnounceResult {
  /** Why nothing was sent, when nothing was. */
  skipped?: "unavailable" | "first_run" | "not_newer";
  sent: number;
  removed: number;
  failed: number;
}

const EXAMPLE = {
  endpoint: "https://push.example.com/send/abc...",
  keys: { p256dh: "BN...", auth: "k9..." },
};

function invalid(issues: { path: PropertyKey[]; message: string }[]) {
  return new AppError("invalid_input", "The push subscription is not valid.", {
    hint: issues.map((i) => `${i.path.join(".") || "(body)"}: ${i.message}`).join("; "),
    example: EXAMPLE,
  });
}

/** The message her devices show for a version: the changelog's title for it, or a plain sentence. */
export function updatePayload(version: string): PushPayload {
  return {
    title: `Notes was updated to ${version}`,
    body:
      releaseFor(version)?.title ??
      "A new version of the app is ready. Open it to see what changed.",
    url: "/",
  };
}

/**
 * Push notifications for updates (docs/push.md). She signs a browser up from Settings; when the server
 * starts on a newer version than the last one announced, every signed-up browser gets one message.
 * Without the VAPID keys in the config, push is off: the status says so, sign-ups are refused and nothing
 * is ever sent.
 */
export function createPushService(
  deps: { db: Db; now: () => number; config: PushConfig },
  options: PushServiceOptions = {},
) {
  const { db, config } = deps;
  const nowIso = () => new Date(deps.now()).toISOString();
  const log = options.log ?? ((message: string) => console.warn(`[push] ${message}`));
  const publicKey = config.VAPID_PUBLIC_KEY ?? null;
  const available = Boolean(
    config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY && config.VAPID_SUBJECT,
  );
  const sender: PushSender | null =
    options.sender ??
    (available
      ? createWebPushSender({
          publicKey: config.VAPID_PUBLIC_KEY as string,
          privateKey: config.VAPID_PRIVATE_KEY as string,
          subject: config.VAPID_SUBJECT as string,
        })
      : null);

  const q = {
    upsert: db.prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, user_agent, created_at)
       VALUES (@endpoint, @user_id, @p256dh, @auth, @user_agent, @created_at)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
         auth = excluded.auth, user_agent = excluded.user_agent, created_at = excluded.created_at`,
    ),
    countOthers: db.prepare(
      "SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ? AND endpoint != ?",
    ),
    dropOldest: db.prepare(
      `DELETE FROM push_subscriptions WHERE endpoint IN (
         SELECT endpoint FROM push_subscriptions WHERE user_id = ? AND endpoint != ?
         ORDER BY created_at ASC LIMIT ?)`,
    ),
    removeOwn: db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?"),
    remove: db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?"),
    all: db.prepare("SELECT endpoint, user_id, p256dh, auth FROM push_subscriptions"),
    lastAnnounced: db.prepare("SELECT version FROM push_announced WHERE id = 1"),
    recordAnnounced: db.prepare(
      `INSERT INTO push_announced (id, version, announced_at) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET version = excluded.version, announced_at = excluded.announced_at`,
    ),
  };

  function status(): PushStatus {
    return { available, publicKey: available ? publicKey : null };
  }

  function requireAvailable() {
    if (!available) {
      throw new AppError("not_found", "Push notifications are not set up on this server.", {
        hint: "Whoever runs the app sets VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (docs/push.md).",
      });
    }
  }

  /**
   * Sign one browser up. The same browser signing up again replaces its row (browsers renew their keys).
   * Past PUSH_LIMITS.perUser browsers, the oldest are dropped: those are the likeliest to be gone.
   */
  function subscribe(auth: AuthContext, raw: unknown, userAgent?: string): { subscribed: true } {
    requireAvailable();
    const parsed = PushSubscriptionInput.safeParse(raw);
    if (!parsed.success) throw invalid(parsed.error.issues);
    const { endpoint, keys } = parsed.data;
    db.transaction(() => {
      const { n } = q.countOthers.get(auth.userId, endpoint) as { n: number };
      const over = n - (PUSH_LIMITS.perUser - 1);
      if (over > 0) q.dropOldest.run(auth.userId, endpoint, over);
      q.upsert.run({
        endpoint,
        user_id: auth.userId,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: userAgent ? userAgent.slice(0, PUSH_LIMITS.userAgentChars) : null,
        created_at: nowIso(),
      });
    })();
    return { subscribed: true };
  }

  /** Sign one of her browsers off. Another person's browser is never touched; a missing one is not an error. */
  function unsubscribe(auth: AuthContext, raw: unknown): { removed: number } {
    const parsed = PushUnsubscribeInput.safeParse(raw);
    if (!parsed.success) throw invalid(parsed.error.issues);
    return { removed: q.removeOwn.run(parsed.data.endpoint, auth.userId).changes };
  }

  /**
   * Called once after the server starts. Sends the update message to every browser when `version` is newer
   * than the last one announced. The very first time (nothing recorded yet) it only records the version:
   * the people signing up are already on it. The version is recorded before sending, so a crash halfway
   * never sends the same message twice. Never throws.
   */
  async function announce(version: string): Promise<AnnounceResult> {
    const result: AnnounceResult = { sent: 0, removed: 0, failed: 0 };
    if (!available || !sender) return { ...result, skipped: "unavailable" };
    const last = q.lastAnnounced.get() as { version: string } | undefined;
    if (last && compareVersions(version, last.version) <= 0) {
      return { ...result, skipped: "not_newer" };
    }
    q.recordAnnounced.run(version, nowIso());
    if (!last) return { ...result, skipped: "first_run" };

    const payload = JSON.stringify(updatePayload(version));
    const rows = q.all.all() as SubscriptionRow[];
    await Promise.all(
      rows.map(async (row) => {
        const target: PushTarget = {
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth },
        };
        let outcome: Awaited<ReturnType<PushSender>>;
        try {
          outcome = await sender(target, payload);
        } catch (error) {
          outcome = {
            status: "failed",
            reason: error instanceof Error ? error.message : String(error),
          };
        }
        if (outcome.status === "sent") result.sent++;
        else if (outcome.status === "gone") {
          q.remove.run(row.endpoint);
          result.removed++;
        } else {
          result.failed++;
          // The address itself is not written down: it works like a password for that browser.
          log(`could not send the update notice to one browser: ${outcome.reason}`);
        }
      }),
    );
    return result;
  }

  return { status, subscribe, unsubscribe, announce };
}

export type PushService = ReturnType<typeof createPushService>;
