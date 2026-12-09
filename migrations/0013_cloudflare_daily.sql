-- Cloudflare's daily numbers for zahabu.co.ke (zone analytics), copied so they outlive Cloudflare's one-year window.
-- Filled by the photos Worker: on every Overview load and by a nightly cron. Dates are UTC (Cloudflare's days).
CREATE TABLE IF NOT EXISTS cf_daily (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0,
  uniques INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  cached INTEGER NOT NULL DEFAULT 0,
  threats INTEGER NOT NULL DEFAULT 0,
  countries TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
