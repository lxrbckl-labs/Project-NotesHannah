-- Notifications: short messages left for one person about something done in her account
-- (docs/notifications.md). Whoever looks after the app, or an agent with a write key, leaves them.
-- Three states, all kept in the row: new (dismissed_at and cleared_at empty), closed (she closed its
-- card: dismissed_at set) and cleared (her "Clear all": cleared_at set). Clearing is a mark, never a
-- DELETE, so what was said and when stays on record.
-- Like the other domain tables, user_id has no foreign key: accounts are disabled, never deleted.
-- `created_by` is the name to show for who left it (the person's name, or the agent key's name).
CREATE TABLE notifications (
  seq          INTEGER PRIMARY KEY,
  id           TEXT NOT NULL UNIQUE,
  user_id      TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  link         TEXT,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  dismissed_at TEXT,
  cleared_at   TEXT
);
-- "One person's uncleared notifications, newest first" (the list, the unread count, clear all).
CREATE INDEX notifications_user ON notifications (user_id, cleared_at, seq);
