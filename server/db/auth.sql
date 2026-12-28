-- login tables. kept apart from schema.sql, which drops its tables,
-- so rebuilding the test data never wipes accounts. safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND email <> ''),
  name           TEXT NOT NULL,
  password_hash  TEXT NOT NULL,                 -- argon2id hash, never the password
  login_attempts INTEGER NOT NULL DEFAULT 0,    -- tries since the last good sign-in
  locked_until   TIMESTAMPTZ,                   -- no sign-in before this time
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- one row per signed-in browser
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),  -- sha-256 of the cookie, not the cookie itself
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);
