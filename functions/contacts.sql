-- ============================================================
-- CONTACTS
-- ============================================================

-- Adds a new contact to a client. Returns the new contact's id.
-- If the new contact is primary, the client's old primary contact
-- stops being primary (a client can only have one).
CREATE OR REPLACE FUNCTION contacts_create(
  p_client_id   INTEGER,
  p_name        TEXT,
  p_role        TEXT,
  p_email       TEXT,
  p_phone       TEXT,
  p_is_primary  BOOLEAN
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_contact_id INTEGER;
BEGIN
  IF p_is_primary THEN
    UPDATE contacts SET is_primary = false
     WHERE client_id = p_client_id AND is_primary;
  END IF;

  INSERT INTO contacts (client_id, name, role, email, phone, is_primary)
  VALUES (p_client_id, p_name, p_role, p_email, p_phone, p_is_primary)
  RETURNING id INTO v_contact_id;

  RETURN v_contact_id;
END;
$$;


-- Edits an existing contact.
-- A contact can't move to another client while tasks are waiting on them,
-- because those tasks belong to the old client.
-- Returns true if the contact was updated, false if that id didn't exist.
CREATE OR REPLACE FUNCTION contacts_update(
  p_contact_id  INTEGER,
  p_client_id   INTEGER,
  p_name        TEXT,
  p_role        TEXT,
  p_email       TEXT,
  p_phone       TEXT,
  p_is_primary  BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_old_client_id INTEGER;
BEGIN
  SELECT client_id INTO v_old_client_id FROM contacts WHERE id = p_contact_id;

  IF NOT FOUND THEN
    RETURN false;  -- no contact with that id
  END IF;

  IF v_old_client_id <> p_client_id AND EXISTS (
    SELECT 1 FROM tasks WHERE waiting_on_contact_id = p_contact_id
  ) THEN
    RAISE EXCEPTION 'Tasks are waiting on this contact, so they can''t move to another client. Update those tasks first.';
  END IF;

  IF p_is_primary THEN
    UPDATE contacts SET is_primary = false
     WHERE client_id = p_client_id AND is_primary AND id <> p_contact_id;
  END IF;

  UPDATE contacts
     SET client_id  = p_client_id,
         name       = p_name,
         role       = p_role,
         email      = p_email,
         phone      = p_phone,
         is_primary = p_is_primary
   WHERE id = p_contact_id;

  RETURN true;
END;
$$;


-- Deletes a contact. Their follow-ups are deleted too (ON DELETE CASCADE).
-- Blocked while a task is waiting on them, because a waiting task
-- must always say who it's waiting on.
-- Returns true if a contact was deleted, false if that id didn't exist.
CREATE OR REPLACE FUNCTION contacts_delete(p_contact_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM tasks
     WHERE waiting_on_contact_id = p_contact_id AND status = 'waiting'
  ) THEN
    RAISE EXCEPTION 'Tasks are waiting on this contact. Change or finish those tasks first.';
  END IF;

  DELETE FROM contacts WHERE id = p_contact_id;
  RETURN FOUND;
END;
$$;