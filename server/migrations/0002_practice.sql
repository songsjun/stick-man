-- One row per finished attempt on the practice page. Kept apart from reports, so
-- it never counts as a match. Unlike a drawing from a match, it says which
-- soldier the player meant. No IP address and no location.
CREATE TABLE IF NOT EXISTS practice (
  id TEXT PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  meant INTEGER NOT NULL,          -- the soldier the page asked for, 0 to 6
  read INTEGER NOT NULL,           -- what it was read as, -1 when never read
  uncertain INTEGER NOT NULL,      -- 1 when it was read with doubt
  error TEXT,                      -- the last hint when it was not read
  tries INTEGER NOT NULL,          -- pauses at which this drawing was looked at
  ms INTEGER,                      -- first touch to result, NULL if interrupted
  lines TEXT NOT NULL,             -- JSON, as in reports.drawings
  guide INTEGER NOT NULL,          -- 1 when the path to draw was on the paper
  pen TEXT,                        -- touch, mouse, pen or keyboard
  view_w INTEGER,
  view_h INTEGER,
  reader TEXT NOT NULL,            -- same as readerCode in rulesets.params
  site TEXT,
  drawn_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS practice_by_player ON practice (player_id, received_at);
