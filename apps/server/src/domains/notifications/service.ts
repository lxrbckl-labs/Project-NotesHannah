import {
  CreateNotificationInput,
  NOTIFICATION_LIMITS,
  type Notification,
  type NotificationList,
  newId,
} from "@notes/schema";
import type { Db } from "../../db/client.js";
import type { AuthContext } from "../../http/auth-context.js";
import type { ServerDeps } from "../../http/deps.js";
import { AppError } from "../../http/errors.js";

interface NotificationRow {
  seq: number;
  id: string;
  user_id: string;
  title: string;
  body: string;
  link: string | null;
  created_by: string;
  created_at: string;
  dismissed_at: string | null;
  cleared_at: string | null;
}

const EXAMPLE = {
  title: "Your KU clinic notes are ready",
  body: "Fixed the dose table in lecture 7.\nPlease check the last row.",
  link: "/library/nod_...",
};

const notFound = () =>
  new AppError("not_found", "No such notification.", {
    hint: "Notification IDs look like ntf_...; list them with GET /api/notifications.",
  });

function view(row: NotificationRow): Notification {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    link: row.link,
    from: row.created_by,
    createdAt: row.created_at,
    dismissedAt: row.dismissed_at,
  };
}

/**
 * Her notifications (docs/notifications.md). Per user like every domain: another person's
 * notification behaves exactly like a missing one. Whoever looks after the app, or an agent with a
 * write key, leaves them; only her browser session closes or clears them (the routes check that).
 * Clearing marks rows (cleared_at); nothing is ever deleted.
 */
export function createNotificationsService(deps: Pick<ServerDeps, "db" | "now">) {
  const db: Db = deps.db;
  const nowIso = () => new Date(deps.now()).toISOString();

  const q = {
    byId: db.prepare(
      "SELECT * FROM notifications WHERE id = ? AND user_id = ? AND cleared_at IS NULL",
    ),
    list: db.prepare(
      `SELECT * FROM notifications WHERE user_id = ? AND cleared_at IS NULL
       ORDER BY seq DESC LIMIT ${NOTIFICATION_LIMITS.listed}`,
    ),
    unread: db.prepare(
      "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND cleared_at IS NULL AND dismissed_at IS NULL",
    ),
    insert: db.prepare(
      `INSERT INTO notifications (id, user_id, title, body, link, created_by, created_at)
       VALUES (@id, @user_id, @title, @body, @link, @created_by, @created_at)`,
    ),
    dismiss: db.prepare(
      "UPDATE notifications SET dismissed_at = ? WHERE id = ? AND user_id = ? AND dismissed_at IS NULL",
    ),
    clear: db.prepare(
      `UPDATE notifications SET cleared_at = @at, dismissed_at = COALESCE(dismissed_at, @at)
       WHERE user_id = @user AND cleared_at IS NULL`,
    ),
    clearOne: db.prepare(
      `UPDATE notifications SET cleared_at = @at, dismissed_at = COALESCE(dismissed_at, @at)
       WHERE id = @id AND user_id = @user AND cleared_at IS NULL`,
    ),
    keyName: db.prepare("SELECT name FROM api_keys WHERE id = ? AND user_id = ?"),
    userName: db.prepare("SELECT display_name, username FROM users WHERE id = ?"),
  };

  /** The name to show for who acts: the key's name for an agent, the person's own name for a session. */
  function fromOf(auth: AuthContext): string {
    if (auth.actor.type === "agent") {
      const key = q.keyName.get(auth.actor.keyId, auth.userId) as { name: string } | undefined;
      return key?.name ?? auth.actor.label ?? "An agent";
    }
    const user = q.userName.get(auth.userId) as
      | { display_name: string; username: string }
      | undefined;
    return user?.display_name || user?.username || "Her";
  }

  function insert(userId: string, raw: unknown, from: string): Notification {
    const parsed = CreateNotificationInput.safeParse(raw);
    if (!parsed.success) {
      throw new AppError("invalid_input", "The notification is not valid.", {
        hint: parsed.error.issues
          .map((i) => `${i.path.join(".") || "(body)"}: ${i.message}`)
          .join("; "),
        example: EXAMPLE,
      });
    }
    const input = parsed.data;
    const at = nowIso();
    const id = newId("notification", Date.parse(at));
    q.insert.run({
      id,
      user_id: userId,
      title: input.title,
      body: input.body,
      link: input.link,
      created_by: from.slice(0, 80),
      created_at: at,
    });
    return view(q.byId.get(id, userId) as NotificationRow);
  }

  /** What she has not cleared, newest first (at most NOTIFICATION_LIMITS.listed); unread counts all of them. */
  function list(auth: AuthContext): NotificationList {
    const rows = q.list.all(auth.userId) as NotificationRow[];
    const { n } = q.unread.get(auth.userId) as { n: number };
    return { items: rows.map(view), unread: n };
  }

  /** Leave one for the account the caller belongs to. The caller's own name goes on it. */
  function create(auth: AuthContext, raw: unknown): Notification {
    return insert(auth.userId, raw, fromOf(auth));
  }

  /** Leave one for a given user with a given name: the admin CLI, which has no AuthContext. */
  function createFor(userId: string, raw: unknown, from: string): Notification {
    return insert(userId, raw, from);
  }

  /** Close one card. Closing twice changes nothing: the first time stays. */
  function dismiss(auth: AuthContext, id: string): Notification {
    if (!q.byId.get(id, auth.userId)) throw notFound();
    q.dismiss.run(nowIso(), id, auth.userId);
    return view(q.byId.get(id, auth.userId) as NotificationRow);
  }

  /** "Clear all": every uncleared one of hers is marked cleared (and closed). Rows stay. */
  function clearAll(auth: AuthContext): { cleared: number } {
    const r = q.clear.run({ at: nowIso(), user: auth.userId });
    return { cleared: r.changes };
  }

  /** Remove one from her list: marked cleared (and closed), like "Clear all" for a single one. The row stays. */
  function clear(auth: AuthContext, id: string): { cleared: number } {
    const r = q.clearOne.run({ at: nowIso(), id, user: auth.userId });
    if (r.changes === 0) throw notFound();
    return { cleared: r.changes };
  }

  return { list, create, createFor, dismiss, clear, clearAll };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
