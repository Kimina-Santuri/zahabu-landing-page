-- Story reads: a staff-only counter shown in the Stories editor (comms.zahabu.co.ke), never on the public site.
-- A read is counted when someone has had a published story open and visible for 10 seconds (the page pings
-- POST /stories/api/read). Each visitor counts once per story per day: story_read_seen keeps a salted hash of
-- story + day + connection + browser, and rows older than yesterday are deleted as new reads come in.
-- No cookies, no IP addresses stored.

CREATE TABLE IF NOT EXISTS story_reads (
  story_id TEXT NOT NULL,
  day TEXT NOT NULL,                   -- YYYY-MM-DD (UTC)
  reads INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (story_id, day)
);

CREATE TABLE IF NOT EXISTS story_read_seen (
  key TEXT PRIMARY KEY,                -- SHA-256 of salt + story + day + IP + user agent
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS story_read_seen_day ON story_read_seen (day);
