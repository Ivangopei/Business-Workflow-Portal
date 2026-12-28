-- ============================================================
-- ACTIVITY
-- ============================================================

-- writes a row in the activity table after every change.
-- one function for all six tables: "row" is the changed row as json.
-- the api sets atlas.user_name, so the history shows who did it.
CREATE OR REPLACE FUNCTION activity_log()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_row         JSONB := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_old         JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  v_type        TEXT  := CASE TG_TABLE_NAME WHEN 'follow_ups' THEN 'follow-up' ELSE rtrim(TG_TABLE_NAME, 's') END;
  v_status      TEXT  := v_row->>'status';
  v_client_id   INTEGER;
  v_client      TEXT;
  v_contact     TEXT;
  v_action      TEXT;
  v_context     TEXT;
BEGIN
  -- the dummy data is loaded without filling the history
  IF current_setting('atlas.skip_activity', true) = 'on' THEN
    RETURN NULL;
  END IF;

  -- find the client. if it's gone, this row is only being deleted along with it.
  IF TG_TABLE_NAME = 'clients' THEN
    v_client_id := (v_row->>'id')::INTEGER;
  ELSIF TG_TABLE_NAME = 'follow_ups' THEN
    SELECT client_id, name INTO v_client_id, v_contact
      FROM contacts WHERE id = (v_row->>'contact_id')::INTEGER;
  ELSE
    v_client_id := (v_row->>'client_id')::INTEGER;
  END IF;

  SELECT name INTO v_client FROM clients WHERE id = v_client_id;
  IF NOT FOUND THEN
    IF TG_TABLE_NAME <> 'clients' THEN
      RETURN NULL;
    END IF;
    v_client_id := NULL;  -- the client itself was deleted
  END IF;

  v_context := CASE TG_TABLE_NAME
    WHEN 'clients'    THEN initcap(v_row->>'type')
    WHEN 'follow_ups' THEN v_contact || ', ' || v_client
    ELSE v_client
  END;

  IF TG_OP = 'INSERT' THEN
    v_action := CASE v_type WHEN 'follow-up' THEN 'Scheduled follow-up' ELSE 'Added ' || v_type END;

  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'Deleted ' || v_type;

  ELSIF v_row->>'file_path' IS DISTINCT FROM v_old->>'file_path' THEN
    v_action := CASE WHEN v_row->>'file_path' IS NULL THEN 'Removed file from' ELSE 'Uploaded file for' END;

  -- status changes get their own wording
  ELSIF v_status IS DISTINCT FROM v_old->>'status' THEN
    IF v_type = 'task' THEN
      SELECT name INTO v_contact FROM contacts WHERE id = (v_row->>'waiting_on_contact_id')::INTEGER;
      v_action := CASE v_status
        WHEN 'in-progress' THEN 'Started task'
        WHEN 'done'        THEN 'Completed task'
        WHEN 'waiting'     THEN 'Marked as waiting on ' || COALESCE(v_contact, 'a contact') || ':'
        ELSE 'Moved back to to-do:'
      END;
    ELSE
      v_action  := 'Changed status of';
      v_context := v_context || ', ' || replace(v_old->>'status', '-', ' ') || ' to ' || replace(v_status, '-', ' ');
    END IF;

  ELSIF v_type = 'follow-up' AND (v_row->>'completed_at' IS NULL) <> (v_old->>'completed_at' IS NULL) THEN
    v_action := CASE WHEN v_row->>'completed_at' IS NULL THEN 'Reopened follow-up' ELSE 'Completed follow-up' END;

  -- skip changes atlas makes by itself, like clearing the link to a deleted project
  ELSIF v_row - '{is_primary,last_contacted_on,waiting_since,project_id,waiting_on_contact_id}'::TEXT[]
      = v_old - '{is_primary,last_contacted_on,waiting_since,project_id,waiting_on_contact_id}'::TEXT[]
    AND (v_row->>'project_id' IS NULL OR v_row->'project_id' = v_old->'project_id')
    AND (v_row->>'waiting_on_contact_id' IS NULL OR v_row->'waiting_on_contact_id' = v_old->'waiting_on_contact_id')
    AND NOT COALESCE((v_row->>'is_primary')::BOOLEAN AND NOT (v_old->>'is_primary')::BOOLEAN, false) THEN
    RETURN NULL;

  ELSE
    v_action := 'Edited ' || v_type;
  END IF;

  INSERT INTO activity (type, action, target, context, client_id, user_name)
  VALUES (v_type, v_action, COALESCE(v_row->>'name', v_row->>'title', v_row->>'subject'),
          v_context, v_client_id, NULLIF(current_setting('atlas.user_name', true), ''));

  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON clients
  FOR EACH ROW EXECUTE FUNCTION activity_log();
CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON contacts
  FOR EACH ROW EXECUTE FUNCTION activity_log();
CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON projects
  FOR EACH ROW EXECUTE FUNCTION activity_log();
CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON tasks
  FOR EACH ROW EXECUTE FUNCTION activity_log();
CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON follow_ups
  FOR EACH ROW EXECUTE FUNCTION activity_log();
CREATE OR REPLACE TRIGGER log_activity AFTER INSERT OR UPDATE OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION activity_log();


-- lists the history, newest first, 50 at a time.
-- to get the next 50, pass the last id you have as p_before_id.
CREATE OR REPLACE FUNCTION activity_list(
  p_type       TEXT DEFAULT NULL,
  p_search     TEXT DEFAULT '',
  p_before_id  INTEGER DEFAULT NULL
)
RETURNS TABLE (
  id           INTEGER,
  happened_at  TIMESTAMPTZ,
  type         TEXT,
  action       TEXT,
  target       TEXT,
  context      TEXT,
  detail       TEXT,
  user_name    TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT a.id, a.happened_at, a.type, a.action, a.target, a.context, a.detail, a.user_name
    FROM activity a
   WHERE (p_type IS NULL OR a.type = p_type)
     AND (p_before_id IS NULL OR a.id < p_before_id)
     AND strpos(lower(concat_ws(' ', a.action, a.target, a.context, a.detail, a.user_name)), lower(p_search)) > 0
   ORDER BY a.id DESC
   LIMIT 50;
$$;


-- saves a note about a client and returns its id
CREATE OR REPLACE FUNCTION activity_add_note(p_client_id INTEGER, p_text TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_note_id INTEGER;
BEGIN
  INSERT INTO activity (type, action, target, detail, client_id, user_name)
  SELECT 'note', 'Wrote a note about', c.name, p_text, c.id, NULLIF(current_setting('atlas.user_name', true), '')
    FROM clients c
   WHERE c.id = p_client_id
  RETURNING id INTO v_note_id;

  IF v_note_id IS NULL THEN
    RAISE EXCEPTION 'That client no longer exists.';
  END IF;

  RETURN v_note_id;
END;
$$;


-- deletes a note. the rest of the history can't be deleted.
-- returns false if there is no note with that id.
CREATE OR REPLACE FUNCTION activity_delete_note(p_note_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM activity WHERE id = p_note_id AND type = 'note';
  RETURN FOUND;
END;
$$;
