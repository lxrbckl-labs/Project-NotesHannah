-- Files she attaches to a request (the request dialog's "Attach files"): one row per file, in the
-- order she added them. The files themselves are ordinary source files of hers, uploaded through
-- the normal upload route. No foreign key to source_files on purpose (the same convention as the
-- request targets): a file deleted for good leaves its row here, and the request then shows it as
-- removed under the name it had (`name`, copied when it was attached). The request's own row goes
-- with it.
CREATE TABLE request_attachments (
  request_id TEXT NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL,
  position   INTEGER NOT NULL CHECK (position >= 0),
  file_id    TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (request_id, position),
  UNIQUE (request_id, file_id)
);

-- Which requests a file is attached to.
CREATE INDEX request_attachments_file ON request_attachments (user_id, file_id);
