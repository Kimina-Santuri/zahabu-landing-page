-- Outside people (not @zahabu.co.ke) at admin.zahabu.co.ke. They sign in with an email code (Cloudflare Access
-- one-time PIN), ask for access, and an admin approves them with a level per tab: none, view or edit. Zahabu staff
-- (@zahabu.co.ke) keep everything without a row here. Admins (is_admin) can approve people on the Users tab.
CREATE TABLE IF NOT EXISTS access_users (
  email TEXT PRIMARY KEY,                    -- lower case
  name TEXT NOT NULL DEFAULT '',
  organisation TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',    -- pending | approved | declined
  tabs TEXT NOT NULL DEFAULT '{}',           -- {"calendar":"view","tracker":"edit"}
  is_admin INTEGER NOT NULL DEFAULT 0,
  requested_at TEXT,
  decided_at TEXT,
  decided_by TEXT,
  last_seen TEXT
);
-- Kimina (kimina@zahabu.co.ke signs in through Zoho as superadmin@zahabu.co.ke).
INSERT OR IGNORE INTO access_users (email, name, status, is_admin, requested_at) VALUES ('superadmin@zahabu.co.ke', 'Kimina', 'approved', 1, '2026-12-22T00:00:00Z');
