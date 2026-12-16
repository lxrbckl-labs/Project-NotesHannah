-- Push notifications for updates (docs/push.md). One row per browser she turned them on in: the address at
-- the browser maker's push service (endpoint) and the two keys that lock the message so only that browser can
-- read it. Turning them off, or the push service saying the browser is gone, deletes the row: it holds nothing
-- of hers but a way to reach one browser, and a stale one only causes failed sends.
-- Like the other domain tables, user_id has no foreign key: accounts are disabled, never deleted.
CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  -- Which browser it is, from its own description of itself, to tell them apart when reading the table.
  user_agent TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);

-- The last version of the app that was announced. One row at most (id is always 1), so a restart on the same
-- version never sends the message again.
CREATE TABLE push_announced (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  version      TEXT NOT NULL,
  announced_at TEXT NOT NULL
);
