-- Store uploaded post images in D1 (no R2 required).
-- Apply locally:  npx wrangler d1 migrations apply dripdrops-db --local
-- Apply remotely: npx wrangler d1 migrations apply dripdrops-db --remote

CREATE TABLE IF NOT EXISTS uploads (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);
