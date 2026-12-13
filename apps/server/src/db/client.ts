import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

export type Db = Database.Database;

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "migrations");

/**
 * Open the database with the settings every connection must have.
 * Pass ":memory:" for tests.
 */
export function openDatabase(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = FULL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

/**
 * Apply every migration that has not run yet, in file-name order.
 * Migrations are plain SQL files named `NNNN_name.sql`. Each lane owns a
 * number range so parallel work never collides:
 *   0001-0099 accounts and core   0100-0199 library
 *   0200-0299 files and inbox     0300-0399 documents
 *   0400-0499 practice            0500-0599 concepts (0550 canvas tables are unused)
 *   0600-0699 agent layer and integration   0700-0799 requests
 *   0800-0899 references
 *   0900-0949 per-person preferences   0950-0999 side notes
 *   0600-0699 integration (changes that span domains)
 *
 * `beforeFirst` is called once, with the names about to run, before the first of them: only when there is
 * something to apply AND the database already holds earlier migrations (a brand-new database has nothing
 * to lose). The server passes a snapshot there (index.ts); if it throws, nothing is applied.
 */
export function migrate(
  db: Db,
  dir: string = MIGRATIONS_DIR,
  options: { beforeFirst?: (pending: readonly string[]) => void } = {},
): string[] {
  db.exec(
    "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const done = new Set(
    (db.prepare("SELECT name FROM _migrations").all() as Array<{ name: string }>).map(
      (row) => row.name,
    ),
  );
  const files = readdirSync(dir)
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  const pending = files.filter((name) => !done.has(name));
  if (pending.length > 0 && done.size > 0) options.beforeFirst?.(pending);
  const applied: string[] = [];
  for (const name of pending) {
    const sql = readFileSync(join(dir, name), "utf8");
    // A file that rebuilds a table other tables point at must run with foreign keys off (the pragma cannot
    // change inside a transaction), or dropping the old table cascades into its children. It opts in with
    // a first line of `-- migrate: foreign_keys off`, and the whole database is checked before keys go on.
    const rebuild = /^--\s*migrate:\s*foreign_keys off\s*$/.test(sql.split("\n", 1)[0] ?? "");
    if (rebuild) db.pragma("foreign_keys = OFF");
    try {
      db.transaction(() => {
        db.exec(sql);
        if (rebuild) {
          const broken = db.pragma("foreign_key_check") as unknown[];
          if (broken.length > 0)
            throw new Error(`${name} left ${broken.length} broken foreign keys`);
        }
        db.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(
          name,
          new Date().toISOString(),
        );
      })();
    } finally {
      if (rebuild) db.pragma("foreign_keys = ON");
    }
    applied.push(name);
  }
  return applied;
}

/** A fresh, fully migrated in-memory database for tests. */
export function createTestDatabase(): Db {
  const db = openDatabase(":memory:");
  migrate(db);
  return db;
}

/**
 * A complete copy of the database in one file, taken before migrations change it. `VACUUM INTO` writes a
 * consistent copy even in WAL mode and never touches the live file. The copy goes to
 * `<backupsDir>/pre-migration/` and is named after the moment and the first migration about to run. Old
 * copies are never removed here: migrations are rare, and clearing them out is a person's decision.
 *
 * Why the app does this itself: when a new image replaces the container (Watchtower), nothing else runs
 * between the old version stopping and the new one migrating, so there is no other place for a restore
 * point. It throws if the copy cannot be written or comes out empty, and the caller must then not migrate.
 */
export function snapshotBeforeMigration(
  db: Db,
  backupsDir: string,
  pending: readonly string[],
  now: Date = new Date(),
): string {
  const dir = join(backupsDir, "pre-migration");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  const first = (pending[0] ?? "unknown").replace(/\.sql$/, "").replace(/[^A-Za-z0-9_]/g, "_");
  const file = join(dir, `notes-${stamp}-before-${first}.db`);
  db.prepare("VACUUM INTO ?").run(file);
  if (statSync(file).size === 0) throw new Error(`the pre-migration snapshot ${file} is empty`);
  return file;
}
