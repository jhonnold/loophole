-- The puzzle library (DECISIONS, "Built-in puzzles live in the database").

-- 1 for a built-in puzzle (core's BUILTIN_PUZZLES), which the API stores on start. They are stored
-- with origin 'generated' to fit origin's CHECK: widening it would mean rebuilding the table, which
-- would cascade-delete progress and reports and break the references from dailies and attempts.
-- The library's sources: built-in is builtin = 1, generated is origin 'generated' and builtin = 0,
-- player-made is origin 'submitted'.
ALTER TABLE puzzles ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1));

-- The library lists published practice puzzles (release_at IS NULL) newest first, ties by id, so a
-- page is read off this index in order with no sort. Its filters are checked row by row.
CREATE INDEX puzzles_by_library ON puzzles (status, release_at, created_at DESC, id);
