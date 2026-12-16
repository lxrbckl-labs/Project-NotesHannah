-- She gave up on a question instead of answering it. Such an attempt stores the JSON null as its
-- answer and counts as a wrong answer everywhere; this flag says why there is no answer.
ALTER TABLE attempts ADD COLUMN gave_up INTEGER NOT NULL DEFAULT 0 CHECK (gave_up IN (0, 1));

-- Questions she saved to come back to later. Per user, so the list follows her to every device.
-- A question deleted for good leaves the list with it; a trashed one is hidden by the reader.
CREATE TABLE saved_questions (
  user_id     TEXT NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  saved_at    TEXT NOT NULL,
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX saved_questions_user ON saved_questions (user_id, saved_at DESC);
