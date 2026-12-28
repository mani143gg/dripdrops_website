-- Drip Drops backend schema (Cloudflare D1 / SQLite)
-- Apply locally:  npx wrangler d1 migrations apply dripdrops-db --local
-- Apply remotely: npx wrangler d1 migrations apply dripdrops-db --remote

CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS admin_unavailable_dates (
  admin_id TEXT NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (admin_id, date),
  FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS slots (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  admin_id TEXT NOT NULL DEFAULT '',
  available INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE(date, time)
);

CREATE INDEX IF NOT EXISTS idx_slots_date ON slots(date);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  service TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  slot_id TEXT,
  date TEXT NOT NULL DEFAULT '',
  time TEXT NOT NULL DEFAULT '',
  slot_label TEXT NOT NULL DEFAULT '',
  admin_id TEXT NOT NULL DEFAULT '',
  admin_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  whatsapp_json TEXT NOT NULL DEFAULT '{"sent":false}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  images_json TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO admins (id, name, phone) VALUES ('admin-1', 'Admin 1', '');
INSERT OR IGNORE INTO admins (id, name, phone) VALUES ('admin-2', 'Admin 2', '');
