-- ============================================================
-- SEARCH
-- ============================================================

-- looks for a text in every kind of record. at most 10 results of each kind.
CREATE OR REPLACE FUNCTION search_all(p_search TEXT)
RETURNS TABLE (
  type     TEXT,
  id       INTEGER,
  title    TEXT,
  context  TEXT,
  done     BOOLEAN   -- finished tasks and follow-ups
)
LANGUAGE sql
STABLE
AS $$
  WITH records AS (
    SELECT 1 AS place, 'client' AS type, c.id, c.name AS title,
           concat_ws(', ', c.industry, c.location) AS context, false AS done, '' AS extra
      FROM clients c
    UNION ALL
    SELECT 2, 'contact', ct.id, ct.name, concat_ws(', ', ct.role, c.name), false, concat_ws(' ', ct.email, ct.phone)
      FROM contacts ct JOIN clients c ON c.id = ct.client_id
    UNION ALL
    SELECT 3, 'project', p.id, p.name, c.name, false, ''
      FROM projects p JOIN clients c ON c.id = p.client_id
    UNION ALL
    SELECT 4, 'task', t.id, t.title, c.name, t.status = 'done', ''
      FROM tasks t JOIN clients c ON c.id = t.client_id
    UNION ALL
    SELECT 5, 'follow-up', f.id, f.subject, ct.name || ', ' || c.name, f.completed_at IS NOT NULL, ''
      FROM follow_ups f JOIN contacts ct ON ct.id = f.contact_id JOIN clients c ON c.id = ct.client_id
    UNION ALL
    SELECT 6, 'document', d.id, d.name, c.name, false, d.category
      FROM documents d JOIN clients c ON c.id = d.client_id
  ),
  matches AS (
    -- a match in the title comes before a match in the rest
    SELECT r.*, row_number() OVER (
             PARTITION BY r.type
             ORDER BY strpos(lower(r.title), lower(p_search)) = 0, r.done, r.title, r.id) AS row_in_type
      FROM records r
     WHERE strpos(lower(concat_ws(' ', r.title, r.context, r.extra)), lower(p_search)) > 0
  )
  SELECT m.type, m.id, m.title, m.context, m.done
    FROM matches m
   WHERE m.row_in_type <= 10
   ORDER BY m.place, m.row_in_type;
$$;
