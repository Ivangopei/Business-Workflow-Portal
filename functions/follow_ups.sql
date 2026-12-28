-- ============================================================
-- FOLLOW-UPS
-- ============================================================

-- lists every follow-up with its contact, client and due group
CREATE OR REPLACE FUNCTION follow_ups_list()
RETURNS TABLE (
  id                 INTEGER,
  subject            TEXT,
  method             TEXT,
  due_at             TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  contact_id         INTEGER,
  contact            TEXT,
  last_contacted_on  DATE,
  company            TEXT,
  due_group          TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT f.id, f.subject, f.method, f.due_at, f.completed_at,
         ct.id, ct.name, ct.last_contacted_on, c.name,
         CASE
           WHEN f.completed_at IS NOT NULL        THEN 'completed'
           WHEN f.due_at::date < CURRENT_DATE     THEN 'overdue'
           WHEN f.due_at::date = CURRENT_DATE     THEN 'today'
           WHEN f.due_at::date < CURRENT_DATE + 7 THEN 'this-week'
           ELSE 'later'
         END
    FROM follow_ups f
    JOIN contacts ct ON ct.id = f.contact_id
    JOIN clients c   ON c.id = ct.client_id
   ORDER BY f.due_at, f.id;
$$;


-- adds a follow-up and returns its id
CREATE OR REPLACE FUNCTION follow_ups_create(
  p_contact_id  INTEGER,
  p_subject     TEXT,
  p_method      TEXT,
  p_due_at      TIMESTAMPTZ
)
RETURNS INTEGER
LANGUAGE sql
AS $$
  INSERT INTO follow_ups (contact_id, subject, method, due_at)
  VALUES (p_contact_id, p_subject, p_method, p_due_at)
  RETURNING id;
$$;


-- edits a follow-up. returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION follow_ups_update(
  p_follow_up_id  INTEGER,
  p_contact_id    INTEGER,
  p_subject       TEXT,
  p_method        TEXT,
  p_due_at        TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE follow_ups
     SET contact_id = p_contact_id,
         subject    = p_subject,
         method     = p_method,
         due_at     = p_due_at
   WHERE id = p_follow_up_id;

  RETURN FOUND;
END;
$$;


-- marks a follow-up done, or not done again.
-- marking it done also updates when the contact was last contacted.
-- returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION follow_ups_set_done(
  p_follow_up_id  INTEGER,
  p_done          BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_contact_id INTEGER;
BEGIN
  UPDATE follow_ups
     SET completed_at = CASE WHEN p_done THEN now() END
   WHERE id = p_follow_up_id
   RETURNING contact_id INTO v_contact_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p_done THEN
    UPDATE contacts SET last_contacted_on = CURRENT_DATE WHERE id = v_contact_id;
  END IF;

  RETURN true;
END;
$$;


-- deletes a follow-up. returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION follow_ups_delete(p_follow_up_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM follow_ups WHERE id = p_follow_up_id;
  RETURN FOUND;
END;
$$;
