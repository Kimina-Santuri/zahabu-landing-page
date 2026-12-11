-- Daily allowance per connection for the site numbers (stories/api/hit), so nobody can inflate the visits, taps
-- and plays on the staff Overview and in the report by posting counts over and over.
-- Each connection (Cloudflare's cf-connecting-ip, which a visitor can't fake) gets up to 500 counts and 50 'visit's
-- per Nairobi day; past that the Worker quietly skips them. Generous on purpose: Kenyan mobile networks put many
-- people behind one shared address. No IP addresses are kept: only a SHA-256 of address | day | secret salt, which
-- changes every day; earlier days are deleted as the first count of a new day comes in.
CREATE TABLE IF NOT EXISTS hit_salt (salt TEXT NOT NULL);
INSERT INTO hit_salt (salt) SELECT lower(hex(randomblob(16))) WHERE NOT EXISTS (SELECT 1 FROM hit_salt);

CREATE TABLE IF NOT EXISTS hit_allowance (
  day TEXT NOT NULL,                     -- YYYY-MM-DD (Africa/Nairobi), same as site_stats
  who TEXT NOT NULL,                     -- SHA-256 hex of address | day | salt
  hits INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, who)
);
