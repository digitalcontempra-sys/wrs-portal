-- WRS Portal: base de datos de usuarios (Cloudflare D1).
-- El Sheet sigue siendo la fuente de verdad de los PEDIDOS; esta base guarda usuarios, accesos y registro de actividad.

CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  username        TEXT NOT NULL UNIQUE COLLATE NOCASE,   -- el nombre con el que entra
  password_hash   TEXT NOT NULL,                         -- pbkdf2$sha256$<iteraciones>$<sal>$<hash>
  must_change     INTEGER NOT NULL DEFAULT 1,            -- 1 = debe cambiar la clave al entrar
  role            TEXT NOT NULL DEFAULT 'realtor' CHECK (role IN ('realtor','admin')),
  agent_match     TEXT NOT NULL DEFAULT '',              -- texto con el que se filtran sus pedidos
  office          TEXT NOT NULL DEFAULT '',
  email           TEXT NOT NULL DEFAULT '',              -- solo dato de contacto (el portal no envia correos)
  active          INTEGER NOT NULL DEFAULT 1,            -- 0 = desactivado, no puede entrar
  portal_activo   INTEGER NOT NULL DEFAULT 0,            -- informativo: ya usa el portal
  session_version INTEGER NOT NULL DEFAULT 1,            -- subirlo cierra todas sus sesiones
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at   TEXT,
  login_count     INTEGER NOT NULL DEFAULT 0
);

-- Otros nombres con los que aparece el realtor en la columna "agent" del Sheet.
CREATE TABLE IF NOT EXISTS agent_aliases (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias   TEXT NOT NULL COLLATE NOCASE,
  UNIQUE (user_id, alias)
);

-- Quien hizo que y cuando (entradas, solicitudes, cambios de administrador).
CREATE TABLE IF NOT EXISTS audit_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       TEXT NOT NULL DEFAULT (datetime('now')),
  user_id  INTEGER,
  username TEXT NOT NULL DEFAULT '',
  action   TEXT NOT NULL,        -- login, login_fail, request_sent, view_onsite, admin_reset_password, ...
  detail   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_ts   ON audit_log(ts);
CREATE INDEX IF NOT EXISTS audit_user ON audit_log(user_id, ts);

-- Buzon de "Request Maintenance": mensajes de los realtors para el administrador.
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          TEXT NOT NULL DEFAULT (datetime('now')),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  username    TEXT NOT NULL,
  address     TEXT NOT NULL DEFAULT '',
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','resolved')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS maint_status ON maintenance_requests(status, ts);
