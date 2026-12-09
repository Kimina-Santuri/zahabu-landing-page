-- Site numbers for the staff Overview page (photos.zahabu.co.ke/admin/overview) and the downloadable report.
-- Daily totals only: no cookies, no IP addresses, nothing that identifies a person. Pages post to
-- zahabu.co.ke/stories/api/hit (zahabu-stats.js); crawlers and link-preview bots are skipped.
--   visit   key ''                       a browser's first page of the day (localStorage flag, rough "visitors")
--   view    key page                     every page opened ('home', 'vendors', 'gallery', 'stories', 'story' …)
--   ref     key site name                where a visit came from ('direct', 'instagram.com' …)
--   device  key 'phone' | 'computer'
--   click   key label                    menus, WhatsApp, directions, Instagram, phone, email, other sites
--   play    key mix title                a mix started in a story
-- Days are Nairobi dates (story_reads keeps UTC dates, as before).

CREATE TABLE IF NOT EXISTS site_stats (
  day TEXT NOT NULL,                     -- YYYY-MM-DD (Africa/Nairobi)
  kind TEXT NOT NULL CHECK (kind IN ('visit', 'view', 'ref', 'device', 'click', 'play')),
  key TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, key)
);
CREATE INDEX IF NOT EXISTS site_stats_day ON site_stats (day);
