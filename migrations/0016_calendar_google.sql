-- Google Calendar → staff calendar (one way). The photos Worker reads the Google calendar's private iCal address
-- (Worker secret GOOGLE_CALENDAR_ICS) every 15 minutes and keeps its dates, from 90 days back to 400 days ahead, as
-- one JSON value in cal_settings ('google_data'), with 'google_hash' (fingerprint of the last file read),
-- 'google_synced_at', 'google_error'. Shown read-only in the "Google Calendar" category ('google_category').

INSERT INTO cal_categories (name, color, sort)
  SELECT 'Google Calendar', '#0e7c7b', (SELECT COALESCE(MAX(sort), 0) + 1 FROM cal_categories)
  WHERE NOT EXISTS (SELECT 1 FROM cal_categories WHERE name = 'Google Calendar');
INSERT OR IGNORE INTO cal_settings (key, value)
  SELECT 'google_category', CAST(MAX(id) AS TEXT) FROM cal_categories WHERE name = 'Google Calendar';
