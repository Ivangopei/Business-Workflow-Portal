-- ============================================================
-- DOCUMENTS
-- ============================================================
-- tracks which paperwork came in. the files are in a private s3 bucket,
-- and file_path is where to find them there.

-- lists every document. a received one that expires within
-- 30 days (or already has) shows as expiring.
DROP FUNCTION IF EXISTS documents_list();  -- older version without the file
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
  client        TEXT,
  file_name     TEXT,
  file_size     INTEGER
)
LANGUAGE sql
STABLE
AS $$
  SELECT d.id, d.name, d.category,
         CASE WHEN d.status = 'received' AND d.expires_on <= CURRENT_DATE + 30
              THEN 'expiring' ELSE d.status END,
         d.requested_on, d.uploaded_on, d.expires_on, c.id, c.name,
         CASE WHEN d.file_path IS NOT NULL THEN d.file_name END,
         CASE WHEN d.file_path IS NOT NULL THEN d.file_size_bytes END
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


-- links an uploaded file to a document and marks it received.
-- returns false if that id doesn't exist.
CREATE OR REPLACE FUNCTION documents_set_file(
  p_document_id  INTEGER,
  p_file_path    TEXT,
  p_file_name    TEXT,
  p_file_size    INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE documents
     SET file_path       = p_file_path,
         file_name       = p_file_name,
         file_size_bytes = p_file_size,
         status          = 'received',
         uploaded_on     = CURRENT_DATE
   WHERE id = p_document_id;

  RETURN FOUND;
END;
$$;


-- removes the file but keeps the document.
-- returns false if there was no file.
CREATE OR REPLACE FUNCTION documents_remove_file(p_document_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE documents
     SET file_path = NULL, file_name = NULL, file_size_bytes = NULL
   WHERE id = p_document_id AND file_path IS NOT NULL;

  RETURN FOUND;
END;
$$;


-- finds a document's file and writes the download in the activity history.
-- returns no row if there is no file.
CREATE OR REPLACE FUNCTION documents_open_file(p_document_id INTEGER)
RETURNS TABLE (file_path TEXT, file_name TEXT)
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO activity (type, action, target, context, client_id, user_name)
  SELECT 'document', 'Downloaded file from', d.name, c.name, c.id,
         NULLIF(current_setting('atlas.user_name', true), '')
    FROM documents d
    JOIN clients c ON c.id = d.client_id
   WHERE d.id = p_document_id AND d.file_path IS NOT NULL;

  RETURN QUERY
  SELECT d.file_path, d.file_name
    FROM documents d
   WHERE d.id = p_document_id AND d.file_path IS NOT NULL;
END;
$$;


-- when a file is replaced, or its document or client is deleted,
-- remembers to delete it from storage. the api does that part.
CREATE OR REPLACE FUNCTION documents_forget_file()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.file_path IS NOT NULL
     AND (TG_OP = 'DELETE' OR NEW.file_path IS DISTINCT FROM OLD.file_path) THEN
    INSERT INTO files_to_delete VALUES (OLD.file_path) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER forget_file AFTER UPDATE OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION documents_forget_file();


CREATE OR REPLACE FUNCTION files_to_delete_list()
RETURNS TABLE (file_path TEXT)
LANGUAGE sql
STABLE
AS $$
  SELECT f.file_path FROM files_to_delete f LIMIT 100;
$$;


CREATE OR REPLACE FUNCTION files_to_delete_done(p_file_path TEXT)
RETURNS VOID
LANGUAGE sql
AS $$
  DELETE FROM files_to_delete WHERE file_path = p_file_path;
$$;
