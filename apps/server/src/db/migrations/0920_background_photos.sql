-- Her background photos (Settings, "Background"): up to 50 per account (BACKGROUND_MAX_PHOTOS), shown
-- behind the pages in a shuffled order. One row per photo, in the database like the single picture before
-- it, so they follow her to every device and are in every backup. Each photo has its own id, which is
-- part of its address and never changes, so a browser may keep a copy for good.
CREATE TABLE background_photos (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes      BLOB NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

-- Her photos, oldest first.
CREATE INDEX background_photos_user ON background_photos (user_id, created_at, id);

-- The one picture she already had (0910_user_backgrounds.sql) becomes her first photo. Additive: the old
-- table and its rows are left exactly as they were; the app no longer reads them. The id is "bgp_" and 26
-- characters from the ID alphabet (hex is a part of it), like every other id.
INSERT INTO background_photos (id, user_id, mime, bytes, created_at)
  SELECT 'bgp_' || upper(hex(randomblob(13))), user_id, mime, bytes, updated_at
  FROM user_backgrounds;
