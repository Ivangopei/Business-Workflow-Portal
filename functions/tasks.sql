-- ============================================================
-- TASKS
-- ============================================================

-- Checks that a project and a waiting-on contact belong to the given client,
-- so a task can't be linked to another client's records.
-- Used by tasks_create and tasks_update. Raises an error if a check fails.
CREATE OR REPLACE FUNCTION tasks_check_links(
  p_client_id              INTEGER,
  p_project_id             INTEGER,
  p_waiting_on_contact_id  INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM projects WHERE id = p_project_id AND client_id = p_client_id
  ) THEN
    RAISE EXCEPTION 'That project does not belong to this client';
  END IF;

  IF p_waiting_on_contact_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM contacts WHERE id = p_waiting_on_contact_id AND client_id = p_client_id
  ) THEN
    RAISE EXCEPTION 'That contact does not belong to this client';
  END IF;
END;
$$;


-- Adds a new task. Returns the new task's id.
CREATE OR REPLACE FUNCTION tasks_create(
  p_client_id              INTEGER,
  p_project_id             INTEGER,
  p_title                  TEXT,
  p_status                 TEXT,
  p_priority               TEXT,
  p_due_date               DATE,
  p_waiting_on_contact_id  INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_task_id INTEGER;
BEGIN
  PERFORM tasks_check_links(p_client_id, p_project_id, p_waiting_on_contact_id);

  INSERT INTO tasks (client_id, project_id, title, status, priority, due_date, waiting_on_contact_id)
  VALUES (p_client_id, p_project_id, p_title, p_status, p_priority, p_due_date, p_waiting_on_contact_id)
  RETURNING id INTO v_task_id;

  RETURN v_task_id;
END;
$$;


-- Edits an existing task.
-- Returns true if the task was updated, false if that id didn't exist.
CREATE OR REPLACE FUNCTION tasks_update(
  p_task_id                INTEGER,
  p_client_id              INTEGER,
  p_project_id             INTEGER,
  p_title                  TEXT,
  p_status                 TEXT,
  p_priority               TEXT,
  p_due_date               DATE,
  p_waiting_on_contact_id  INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM tasks_check_links(p_client_id, p_project_id, p_waiting_on_contact_id);

  UPDATE tasks
     SET client_id             = p_client_id,
         project_id            = p_project_id,
         title                 = p_title,
         status                = p_status,
         priority              = p_priority,
         due_date              = p_due_date,
         waiting_on_contact_id = p_waiting_on_contact_id
   WHERE id = p_task_id;

  RETURN FOUND;
END;
$$;


-- Deletes a task.
-- Returns true if a task was deleted, false if that id didn't exist.
CREATE OR REPLACE FUNCTION tasks_delete(p_task_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM tasks WHERE id = p_task_id;
  RETURN FOUND;
END;
$$;