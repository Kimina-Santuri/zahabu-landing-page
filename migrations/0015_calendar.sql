-- Staff calendar (admin.zahabu.co.ke/calendar): events and who's working them, with staff-made categories.
-- Dates are Nairobi dates (YYYY-MM-DD), times Nairobi "HH:MM". Crew work dates are not copied here: the calendar
-- reads them from work_dates (the Tracker) and shows them alongside.

CREATE TABLE cal_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL,          -- #rrggbb
  sort INTEGER NOT NULL DEFAULT 0
);

-- One row per event. A repeating event is one row plus a rule; single dates can be skipped or changed in cal_changes.
CREATE TABLE cal_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES cal_categories(id),
  start_date TEXT NOT NULL,
  end_date TEXT,                -- several days (one-off events only)
  all_day INTEGER NOT NULL DEFAULT 1,
  start_time TEXT,
  end_time TEXT,                -- may be after midnight (earlier than start_time = next morning)
  place TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  crew TEXT NOT NULL DEFAULT '[]',   -- JSON [{name, role}]
  repeat TEXT NOT NULL DEFAULT 'none',  -- none | weekly | fortnightly | monthly
  repeat_until TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX cal_events_start ON cal_events (start_date);

-- "This date only": skip one date of a repeating event, or change its details (NULL = as the series).
CREATE TABLE cal_changes (
  event_id TEXT NOT NULL REFERENCES cal_events(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  skipped INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  all_day INTEGER,
  start_time TEXT,
  end_time TEXT,
  place TEXT,
  notes TEXT,
  crew TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (event_id, date)
);

-- The private phone-calendar link (feed_token). Making a new link replaces the old one.
CREATE TABLE cal_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

INSERT INTO cal_categories (name, color, sort) VALUES
  ('Weekly night', '#2f5d3a', 1),
  ('Special event', '#a3312b', 2),
  ('Private hire', '#7a5a1e', 3),
  ('Market', '#c27c0e', 4),
  ('Staff shift', '#3b5b8c', 5),
  ('Maintenance', '#5f6a63', 6);

-- The weekly programme from the website (times left for staff to fill in).
INSERT INTO cal_events (id, title, category_id, start_date, repeat, created_at, created_by, updated_at, updated_by) VALUES
  ('seed-tuesday', 'Textures / Interlude', 1, '2026-12-22', 'weekly', datetime('now'), 'setup', datetime('now'), 'setup'),
  ('seed-wednesday', 'Jirani', 1, '2026-12-23', 'weekly', datetime('now'), 'setup', datetime('now'), 'setup'),
  ('seed-thursday', 'RnB Live', 1, '2026-12-24', 'weekly', datetime('now'), 'setup', datetime('now'), 'setup'),
  ('seed-friday', 'Zahabu Sundowner', 1, '2026-12-25', 'weekly', datetime('now'), 'setup', datetime('now'), 'setup'),
  ('seed-sunday', 'Sunday market', 4, '2026-12-27', 'weekly', datetime('now'), 'setup', datetime('now'), 'setup');
