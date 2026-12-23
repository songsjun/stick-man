-- The name each player shows to others. A player without a row, or with a NULL
-- name, appears without a name. listed = 0 takes all their scores off the boards.
CREATE TABLE IF NOT EXISTS names (
  player_id INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  name TEXT,
  listed INTEGER NOT NULL DEFAULT 1 CHECK (listed IN (0, 1)),
  updated_at INTEGER NOT NULL
) STRICT;

-- One row per report that may go on a board: the player destroyed the enemy
-- castle and the numbers fit together. See score() and ranking in the Worker.
CREATE TABLE IF NOT EXISTS scores (
  report_id TEXT PRIMARY KEY REFERENCES reports (id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  realm TEXT NOT NULL,             -- 'live', or the host of a test site
  board TEXT NOT NULL CHECK (board IN ('solo', 'duel')),
  kills INTEGER NOT NULL,
  frames INTEGER NOT NULL,         -- after the preparation, 60 per second
  difficulty TEXT,
  pace TEXT,
  country TEXT,                    -- where this match was played
  region TEXT,
  city TEXT,
  ended_at INTEGER NOT NULL,
  counted INTEGER NOT NULL CHECK (counted IN (0, 1)), -- a duel counts once both reports agree
  best INTEGER NOT NULL DEFAULT 0 CHECK (best IN (0, 1)),          -- the player's best on this board
  best_local INTEGER NOT NULL DEFAULT 0 CHECK (best_local IN (0, 1)) -- and their best in this city
) STRICT, WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS scores_by_player ON scores (player_id, realm, board);
CREATE INDEX IF NOT EXISTS scores_world ON scores (realm, board, kills DESC, frames, ended_at) WHERE best = 1;
CREATE INDEX IF NOT EXISTS scores_city ON scores (realm, board, country, region, city, kills DESC, frames, ended_at) WHERE best_local = 1;
