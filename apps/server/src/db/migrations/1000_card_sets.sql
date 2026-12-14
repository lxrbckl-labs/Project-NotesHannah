-- Flashcard sets: a named pile of cards kept for a course, the way she would make one on Quizlet.
-- A card is a flashcard question, so its review schedule, trash and search are the ones questions
-- already have; this only says which set a card is in, where it sits, whether she starred it, and
-- whether it is a draft an agent wrote that she has not accepted yet.
CREATE TABLE card_sets (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  -- The course it is for. Null only for a set made here from cards that had no course above them.
  course_node_id TEXT,
  -- The lecture, folder or document the set was made from, when it was made from one.
  node_id        TEXT,
  name           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  trashed_at     TEXT
);
CREATE INDEX card_sets_user ON card_sets (user_id, trashed_at);

CREATE TABLE card_set_cards (
  set_id      TEXT NOT NULL REFERENCES card_sets (id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL,
  position    INTEGER NOT NULL,
  starred     INTEGER NOT NULL DEFAULT 0 CHECK (starred IN (0, 1)),
  draft       INTEGER NOT NULL DEFAULT 0 CHECK (draft IN (0, 1)),
  PRIMARY KEY (set_id, question_id)
);
CREATE INDEX card_set_cards_question ON card_set_cards (question_id);

-- The flashcards she already has go into one set per lecture (or whatever they were filed under),
-- so nothing is left outside a set. A card filed under several places goes with the first.
CREATE TEMP TABLE _card_home AS
SELECT q.id AS question_id, q.user_id AS user_id, q.seq AS seq, MIN(qn.node_id) AS node_id
FROM questions q
JOIN question_nodes qn ON qn.question_id = q.id AND qn.node_trashed = 0
WHERE q.type = 'flashcard' AND q.trashed_at IS NULL
GROUP BY q.id;

CREATE TEMP TABLE _card_course AS
WITH RECURSIVE up (start_id, id) AS (
  SELECT DISTINCT node_id, node_id FROM _card_home
  UNION ALL
  SELECT up.start_id, n.parent_id
  FROM up JOIN nodes n ON n.id = up.id
  WHERE n.kind != 'course' AND n.parent_id IS NOT NULL
)
SELECT up.start_id AS node_id, n.id AS course_id
FROM up JOIN nodes n ON n.id = up.id
WHERE n.kind = 'course';

INSERT INTO card_sets (id, user_id, course_node_id, node_id, name, created_at, updated_at)
SELECT 'cst_' || lower(hex(randomblob(16))), h.user_id, c.course_id, h.node_id, n.name,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (SELECT DISTINCT user_id, node_id FROM _card_home) h
JOIN nodes n ON n.id = h.node_id
LEFT JOIN _card_course c ON c.node_id = h.node_id;

INSERT INTO card_set_cards (set_id, question_id, user_id, position)
SELECT s.id, h.question_id, h.user_id,
       ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY h.seq) - 1
FROM _card_home h
JOIN card_sets s ON s.node_id = h.node_id AND s.user_id = h.user_id;

DROP TABLE _card_home;
DROP TABLE _card_course;
