-- Past dailies join the puzzle library (DECISIONS, WT34 "When a puzzle joins the library").

-- When the library starts to list the puzzle: a daily when its UTC day is over (release_at is the
-- day's start), any other puzzle when it was made. Also the library's order, newest first, so a
-- daily comes in where players look, and not at the days earlier it was generated.
ALTER TABLE puzzles ADD COLUMN listed_at INTEGER
  GENERATED ALWAYS AS (coalesce(release_at + 86400000, created_at)) VIRTUAL;

-- A page is read off this index in order with no sort, as it was with the index it replaces.
DROP INDEX puzzles_by_library;
CREATE INDEX puzzles_by_listed ON puzzles (status, listed_at DESC, id);
