-- A saved exam setup: how many questions of each type a practice exam asks, kept for one course
-- so every exam of that course can use it. The name is the key within a course: saving the same
-- name again replaces it.
CREATE TABLE exam_setups (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  course_node_id TEXT NOT NULL,
  name           TEXT NOT NULL,
  mix            TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE (user_id, course_node_id, name)
);
