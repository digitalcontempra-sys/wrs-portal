CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  username        TEXT NOT NULL UNIQUE COLLATE NOCASE,   
  password_hash   TEXT NOT NULL,                         
  must_change     INTEGER NOT NULL DEFAULT 1,            
  role            TEXT NOT NULL DEFAULT 'realtor' CHECK (role IN ('realtor','admin')),
  agent_match     TEXT NOT NULL DEFAULT '',              
  office          TEXT NOT NULL DEFAULT '',
  email           TEXT NOT NULL DEFAULT '',              
  active          INTEGER NOT NULL DEFAULT 1,            
  portal_activo   INTEGER NOT NULL DEFAULT 0,            
  session_version INTEGER NOT NULL DEFAULT 1,            
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at   TEXT,
  login_count     INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS agent_aliases (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias   TEXT NOT NULL COLLATE NOCASE,
  UNIQUE (user_id, alias)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       TEXT NOT NULL DEFAULT (datetime('now')),
  user_id  INTEGER,
  username TEXT NOT NULL DEFAULT '',
  action   TEXT NOT NULL,        
  detail   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_ts   ON audit_log(ts);
CREATE INDEX IF NOT EXISTS audit_user ON audit_log(user_id, ts);
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          TEXT NOT NULL DEFAULT (datetime('now')),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  username    TEXT NOT NULL,
  address     TEXT NOT NULL DEFAULT '',
  message     TEXT NOT NULL,
  files       TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','resolved')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS maint_status ON maintenance_requests(status, ts);
CREATE TABLE IF NOT EXISTS removal_reviews (
  key         TEXT PRIMARY KEY,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
