-- ============================================================
-- PROJECTS
-- ============================================================

-- lists projects with counts calculated from their tasks.
-- pass an id to get just that project.
CREATE OR REPLACE FUNCTION projects_list(p_project_id INTEGER DEFAULT NULL)
RETURNS TABLE (
  id           INTEGER,
  name         TEXT,
  program      TEXT,
  status       TEXT,
  client_id    INTEGER,
  client       TEXT,
  total_tasks  INTEGER,
  completed    INTEGER,
  waiting      INTEGER,
  progress     INTEGER
)
LANGUAGE sql
STABLE
AS $$
  SELECT p.id, p.name, p.program, p.status, c.id, c.name,
         COUNT(t.id)::INTEGER,
         (COUNT(t.id) FILTER (WHERE t.status = 'done'))::INTEGER,
         (COUNT(t.id) FILTER (WHERE t.status = 'waiting'))::INTEGER,
         COALESCE(ROUND(100.0 * COUNT(t.id) FILTER (WHERE t.status = 'done')
                        / NULLIF(COUNT(t.id), 0)), 0)::INTEGER
    FROM projects p
    JOIN clients c    ON c.id = p.client_id
    LEFT JOIN tasks t ON t.project_id = p.id
   WHERE p_project_id IS NULL OR p.id = p_project_id
   GROUP BY p.id, c.id
   ORDER BY c.name, p.name;
$$;


-- lists one project's tasks, earliest due date first
CREATE OR REPLACE FUNCTION projects_tasks(p_project_id INTEGER)
RETURNS TABLE (
  id          INTEGER,
  title       TEXT,
  status      TEXT,
  priority    TEXT,
  due_date    DATE,
  waiting_on  TEXT,
  overdue     BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
  SELECT t.id, t.title, t.status, t.priority, t.due_date, ct.name,
         COALESCE(t.due_date < CURRENT_DATE AND t.status <> 'done', false)
    FROM tasks t
    LEFT JOIN contacts ct ON ct.id = t.waiting_on_contact_id
   WHERE t.project_id = p_project_id
   ORDER BY t.due_date NULLS LAST, t.id;
$$;


-- adds a project and returns its id
CREATE OR REPLACE FUNCTION projects_create(
  p_client_id  INTEGER,
  p_name       TEXT,
  p_program    TEXT,
  p_status     TEXT
)
RETURNS INTEGER
LANGUAGE sql
AS $$
  INSERT INTO projects (client_id, name, program, status)
  VALUES (p_client_id, p_name, p_program, p_status)
  RETURNING id;
$$;


-- edits a project. returns false if that id doesn't exist.
-- a project with tasks can't move to another client,
-- because those tasks belong to the old client.
CREATE OR REPLACE FUNCTION projects_update(
  p_project_id  INTEGER,
  p_client_id   INTEGER,
  p_name        TEXT,
  p_program     TEXT,
  p_status      TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM tasks
     WHERE project_id = p_project_id AND client_id <> p_client_id
  ) THEN
    RAISE EXCEPTION 'This project has tasks, so it can''t move to another client.';
  END IF;

  UPDATE projects
     SET client_id = p_client_id,
         name      = p_name,
         program   = p_program,
         status    = p_status
   WHERE id = p_project_id;

  RETURN FOUND;
END;
$$;


-- deletes a project. its tasks stay with the client.
-- returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION projects_delete(p_project_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM projects WHERE id = p_project_id;
  RETURN FOUND;
END;
$$;
