CREATE TABLE IF NOT EXISTS removal_reviews (
  key         TEXT PRIMARY KEY,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
