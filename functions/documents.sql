-- ============================================================
-- DOCUMENTS
-- ============================================================
-- tracks which paperwork came in. the files themselves aren't stored yet.

-- lists every document. a received one that expires within
-- 30 days (or already has) shows as expiring.
CREATE OR REPLACE FUNCTION documents_list()
RETURNS TABLE (
  id            INTEGER,
  name          TEXT,
  category      TEXT,
  status        TEXT,
  requested_on  DATE,
  received_on   DATE,
  expires_on    DATE,
  client_id     INTEGER,
  client        TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT d.id, d.name, d.category,
         CASE WHEN d.status = 'received' AND d.expires_on <= CURRENT_DATE + 30
              THEN 'expiring' ELSE d.status END,
         d.requested_on, d.uploaded_on, d.expires_on, c.id, c.name
    FROM documents d
    JOIN clients c ON c.id = d.client_id
   ORDER BY c.name, d.name, d.id;
$$;


-- adds a document and returns its id
CREATE OR REPLACE FUNCTION documents_create(
  p_client_id   INTEGER,
  p_name        TEXT,
  p_category    TEXT,
  p_status      TEXT,
  p_expires_on  DATE
)
RETURNS INTEGER
LANGUAGE sql
AS $$
  INSERT INTO documents (client_id, name, category, status, expires_on, requested_on, uploaded_on)
  VALUES (p_client_id, p_name, p_category, p_status, p_expires_on, CURRENT_DATE,
          CASE WHEN p_status = 'received' THEN CURRENT_DATE END)
  RETURNING id;
$$;


-- edits a document. returns false if that id doesn't exist.
-- the received date is filled in when it's first marked received.
CREATE OR REPLACE FUNCTION documents_update(
  p_document_id  INTEGER,
  p_client_id    INTEGER,
  p_name         TEXT,
  p_category     TEXT,
  p_status       TEXT,
  p_expires_on   DATE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE documents
     SET client_id   = p_client_id,
         name        = p_name,
         category    = p_category,
         status      = p_status,
         expires_on  = p_expires_on,
         uploaded_on = CASE WHEN p_status = 'received'
                            THEN COALESCE(uploaded_on, CURRENT_DATE) END
   WHERE id = p_document_id;

  RETURN FOUND;
END;
$$;


-- deletes a document. returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION documents_delete(p_document_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM documents WHERE id = p_document_id;
  RETURN FOUND;
END;
$$;
