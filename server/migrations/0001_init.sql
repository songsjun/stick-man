-- One row per browser. Only a hash of the token is kept, so a leaked copy of
-- this table does not let anyone write as a player.
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
) STRICT;

-- Every distinct set of game numbers and battle code that a match was played
-- with. hash is the SHA-256 of params, so a tuning change adds a row by itself.
CREATE TABLE IF NOT EXISTS rulesets (
  hash TEXT PRIMARY KEY,
  params TEXT NOT NULL,
  first_seen INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- What one browser says about one match. Playing the AI gives one report, two
-- people give up to two with the same match_id. Reports are never merged.
-- Seat 0 is the host, or the human against the AI. Seat 1 is the guest or the AI.
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  room TEXT,                       -- 'CODE:round' when two people play
  seat INTEGER NOT NULL CHECK (seat IN (0, 1)),
  player_id INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'economy', 'duel')),
  ruleset TEXT NOT NULL REFERENCES rulesets (hash),
  difficulty TEXT,
  pace TEXT,
  ended TEXT NOT NULL CHECK (ended IN ('finished', 'abandoned')),
  winner INTEGER,                  -- winning seat, 2 for a draw, NULL if abandoned
  hp0 INTEGER NOT NULL,
  hp1 INTEGER NOT NULL,
  recruits0 INTEGER NOT NULL,
  recruits1 INTEGER NOT NULL,
  frames INTEGER NOT NULL,         -- game time, 60 per second
  seconds INTEGER NOT NULL,        -- real time, pauses included
  timeline TEXT NOT NULL,          -- JSON, see server/README.md
  drawings TEXT NOT NULL,          -- JSON, see server/README.md
  browser TEXT,
  os TEXT,
  device TEXT,
  pen TEXT,
  view_w INTEGER,
  view_h INTEGER,
  ended_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  site TEXT,                       -- host of the page, such as 'stickman.kapy.bar'
  -- Set by the Worker from the connection, never from what the page sends.
  -- ip is private: no API answer may contain it, and it is cleared after
  -- IP_DAYS. The place columns are what matching and leaderboards should read.
  ip TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  latitude REAL,
  longitude REAL,
  UNIQUE (match_id, seat)
) STRICT;

CREATE INDEX IF NOT EXISTS reports_by_room ON reports (room, ended_at) WHERE room IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_by_player ON reports (player_id, received_at);
CREATE INDEX IF NOT EXISTS reports_with_ip ON reports (received_at) WHERE ip IS NOT NULL;

-- One row per match. agreement compares the two reports of a duel:
--   single    only one report, always so against the AI
--   agreed    both finished with the same outcome
--   partial   at least one player left early, so there is nothing to compare
--   conflict  both finished but differ. winner is NULL: leave these out.
CREATE VIEW IF NOT EXISTS matches AS
SELECT match_id, mode, reports, agreement,
  CASE WHEN agreement <> 'conflict' THEN winner END AS winner,
  finished, difficulty, pace, ruleset, same_rules, frames, ended_at
FROM (
  SELECT match_id, MIN(mode) AS mode, COUNT(*) AS reports,
    CASE
      WHEN COUNT(*) = 1 THEN 'single'
      WHEN SUM(ended = 'finished') < 2 THEN 'partial'
      WHEN MIN(winner) = MAX(winner) AND MIN(hp0) = MAX(hp0) AND MIN(hp1) = MAX(hp1)
        AND MIN(frames) = MAX(frames) THEN 'agreed'
      ELSE 'conflict'
    END AS agreement,
    MAX(winner) AS winner, MAX(ended = 'finished') AS finished,
    MIN(difficulty) AS difficulty, MIN(pace) AS pace,
    MIN(ruleset) AS ruleset, MIN(ruleset) = MAX(ruleset) AS same_rules,
    MAX(frames) AS frames, MAX(ended_at) AS ended_at
  FROM reports GROUP BY match_id
);
