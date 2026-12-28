-- ============================================================
-- SETTINGS
-- ============================================================

-- returns the settings, plus today's date in the business's time zone
CREATE OR REPLACE FUNCTION settings_get()
RETURNS TABLE (
  company_name      TEXT,
  timezone          TEXT,
  hours_start       TEXT,
  hours_end         TEXT,
  default_priority  TEXT,
  default_method    TEXT,
  waiting_days      INTEGER,
  today             DATE
)
LANGUAGE sql
STABLE
AS $$
  SELECT s.company_name, s.timezone, to_char(s.hours_start, 'HH24:MI'), to_char(s.hours_end, 'HH24:MI'),
         s.default_priority, s.default_method, s.waiting_days, CURRENT_DATE
    FROM settings s;
$$;


CREATE OR REPLACE FUNCTION settings_update(
  p_company_name      TEXT,
  p_timezone          TEXT,
  p_hours_start       TIME,
  p_hours_end         TIME,
  p_default_priority  TEXT,
  p_default_method    TEXT,
  p_waiting_days      INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_hours_end <= p_hours_start THEN
    RAISE EXCEPTION 'Business hours must end after they start.';
  END IF;

  UPDATE settings
     SET company_name     = p_company_name,
         timezone         = p_timezone,
         hours_start      = p_hours_start,
         hours_end        = p_hours_end,
         default_priority = p_default_priority,
         default_method   = p_default_method,
         waiting_days     = p_waiting_days;
END;
$$;


-- changes the name shown for a user
CREATE OR REPLACE FUNCTION users_set_name(p_user_id INTEGER, p_name TEXT)
RETURNS VOID
LANGUAGE sql
AS $$
  UPDATE users SET name = p_name WHERE id = p_user_id;
$$;


-- keeps track of the day a task started waiting,
-- so the dashboard can suggest a follow-up
CREATE OR REPLACE FUNCTION tasks_set_waiting_since()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status <> 'waiting' THEN
    NEW.waiting_since := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.waiting_since := COALESCE(NEW.waiting_since, CURRENT_DATE);
  ELSIF OLD.status <> 'waiting' OR NEW.waiting_on_contact_id IS DISTINCT FROM OLD.waiting_on_contact_id THEN
    NEW.waiting_since := CURRENT_DATE;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER set_waiting_since BEFORE INSERT OR UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION tasks_set_waiting_since();
