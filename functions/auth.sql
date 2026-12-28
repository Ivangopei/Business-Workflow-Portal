-- ============================================================
-- AUTH
-- ============================================================

-- adds a user and returns their id. the password is hashed before it gets here.
CREATE OR REPLACE FUNCTION users_create(
  p_email          TEXT,
  p_name           TEXT,
  p_password_hash  TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_user_id INTEGER;
BEGIN
  INSERT INTO users (email, name, password_hash)
  VALUES (lower(trim(p_email)), p_name, p_password_hash)
  RETURNING id INTO v_user_id;

  RETURN v_user_id;
END;
$$;


-- sets a new password and signs the user out everywhere.
-- returns false if there is no user with that email.
CREATE OR REPLACE FUNCTION users_set_password(
  p_email          TEXT,
  p_password_hash  TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_user_id INTEGER;
BEGIN
  UPDATE users
     SET password_hash  = p_password_hash,
         login_attempts = 0,
         locked_until   = NULL
   WHERE email = lower(trim(p_email))
   RETURNING id INTO v_user_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  DELETE FROM sessions WHERE user_id = v_user_id;
  RETURN true;
END;
$$;


-- starts a sign-in: counts the try, then returns the hash to check.
-- returns no row if the email is unknown or the account has to wait.
-- the try is counted before the password is checked, so sending
-- many guesses at once can't get around the limit.
-- waits start at try 5: 1, 2, 4, 8, then 15 minutes.
CREATE OR REPLACE FUNCTION users_start_login(p_email TEXT)
RETURNS TABLE (user_id INTEGER, password_hash TEXT)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  UPDATE users u
     SET login_attempts = u.login_attempts + 1,
         locked_until   = CASE WHEN u.login_attempts + 1 >= 5
           THEN now() + LEAST(15, 2 ^ LEAST(u.login_attempts - 4, 4)) * INTERVAL '1 minute'
         END
   WHERE u.email = lower(trim(p_email))
     AND (u.locked_until IS NULL OR u.locked_until <= now())
   RETURNING u.id, u.password_hash;
END;
$$;


-- saves a session after a correct password. it lasts 12 hours.
-- also clears the user's failed tries and removes old sessions.
CREATE OR REPLACE FUNCTION sessions_create(
  p_user_id     INTEGER,
  p_token_hash  TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $$
DECLARE
  v_expires_at TIMESTAMPTZ := now() + INTERVAL '12 hours';
BEGIN
  DELETE FROM sessions WHERE expires_at <= now();

  UPDATE users
     SET login_attempts = 0, locked_until = NULL
   WHERE id = p_user_id;

  INSERT INTO sessions (token_hash, user_id, expires_at)
  VALUES (p_token_hash, p_user_id, v_expires_at);

  RETURN v_expires_at;
END;
$$;


-- finds who a session belongs to. no row means not signed in.
CREATE OR REPLACE FUNCTION sessions_get_user(p_token_hash TEXT)
RETURNS TABLE (id INTEGER, email TEXT, name TEXT)
LANGUAGE sql
STABLE
AS $$
  SELECT u.id, u.email, u.name
    FROM sessions s
    JOIN users u ON u.id = s.user_id
   WHERE s.token_hash = p_token_hash AND s.expires_at > now();
$$;


-- signs out one browser. returns false if the session was already gone.
CREATE OR REPLACE FUNCTION sessions_delete(p_token_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM sessions WHERE token_hash = p_token_hash;
  RETURN FOUND;
END;
$$;
