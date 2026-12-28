-- ============================================================
-- NEWS
-- ============================================================

-- the past year's articles, and older ones this person saved. newest first.
CREATE OR REPLACE FUNCTION news_list(p_user_id INTEGER)
RETURNS TABLE (
  id            INTEGER,
  source        TEXT,
  url           TEXT,
  title         TEXT,
  summary       TEXT,
  type          TEXT,
  publisher     TEXT,
  published_on  DATE,
  programs      TEXT[],
  topics        TEXT[],
  is_read       BOOLEAN,
  is_saved      BOOLEAN,
  is_hidden     BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
  SELECT a.id, a.source, a.url, a.title, a.summary, a.type, a.publisher, a.published_on, a.programs, a.topics,
         COALESCE(m.is_read, false), COALESCE(m.is_saved, false), COALESCE(m.is_hidden, false)
    FROM news_articles a
    LEFT JOIN news_marks m ON m.article_id = a.id AND m.user_id = p_user_id
   WHERE a.published_on >= CURRENT_DATE - 366 OR m.is_saved
   ORDER BY a.published_on DESC, a.id DESC;
$$;


CREATE OR REPLACE FUNCTION news_checks_list()
RETURNS TABLE (source TEXT, checked_at TIMESTAMPTZ, worked BOOLEAN)
LANGUAGE sql
STABLE
AS $$
  SELECT c.source, c.checked_at, c.worked FROM news_checks c;
$$;


-- the older version, with one waiting time for every source
DROP FUNCTION IF EXISTS news_start_check(TEXT[], INTEGER);

-- returns the sources whose turn it is, and marks them as checked now.
-- each source has its own minutes. one that failed waits at least p_failed_minutes.
CREATE OR REPLACE FUNCTION news_start_check(p_sources TEXT[], p_minutes INTEGER[], p_failed_minutes INTEGER)
RETURNS TABLE (source TEXT)
LANGUAGE sql
AS $$
  WITH waits AS (
    SELECT w.source, w.minutes FROM unnest(p_sources, p_minutes) AS w (source, minutes)
  )
  INSERT INTO news_checks AS c (source)
  SELECT w.source
    FROM waits w
    LEFT JOIN news_checks last ON last.source = w.source
   WHERE last.source IS NULL
      OR last.checked_at <= now() - make_interval(
           mins => CASE WHEN last.worked THEN w.minutes ELSE GREATEST(w.minutes, p_failed_minutes) END)
  ON CONFLICT ON CONSTRAINT news_checks_pkey DO UPDATE SET checked_at = now()
   WHERE c.checked_at < now() - interval '1 minute'  -- another page got here first
  RETURNING c.source;
$$;


-- goes up when a new article is saved
CREATE OR REPLACE FUNCTION news_newest_id()
RETURNS INTEGER
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(max(a.id), 0) FROM news_articles a;
$$;


-- saves what a source sent and returns how many articles are new.
-- p_articles is null when the source couldn't be read.
CREATE OR REPLACE FUNCTION news_save(p_source TEXT, p_articles JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_added INTEGER;
BEGIN
  UPDATE news_checks SET worked = p_articles IS NOT NULL WHERE source = p_source;

  WITH saved AS (
    INSERT INTO news_articles AS a (source, url, title, summary, type, publisher, published_on, programs, topics)
    SELECT p_source, n.url, n.title, n.summary, n.type, n.publisher, n.published_on, n.programs, n.topics
      FROM jsonb_to_recordset(COALESCE(p_articles, '[]')) AS n (
             url TEXT, title TEXT, summary TEXT, type TEXT, publisher TEXT,
             published_on DATE, programs TEXT[], topics TEXT[])
    ON CONFLICT (url) DO UPDATE
       SET title = EXCLUDED.title, summary = EXCLUDED.summary, type = EXCLUDED.type,
           publisher = EXCLUDED.publisher, programs = EXCLUDED.programs, topics = EXCLUDED.topics,
           published_on = LEAST(a.published_on, EXCLUDED.published_on)
    RETURNING a.xmax = 0 AS is_new
  )
  SELECT count(*) FILTER (WHERE is_new) INTO v_added FROM saved;

  -- clear out old articles nobody saved
  DELETE FROM news_articles a
   WHERE a.source = p_source
     AND a.published_on < CURRENT_DATE - 366
     AND NOT EXISTS (SELECT 1 FROM news_marks m WHERE m.article_id = a.id AND m.is_saved);

  RETURN v_added;
END;
$$;


-- returns false if there is no article with that id
CREATE OR REPLACE FUNCTION news_mark(
  p_user_id     INTEGER,
  p_article_id  INTEGER,
  p_is_read     BOOLEAN,
  p_is_saved    BOOLEAN,
  p_is_hidden   BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO news_marks (user_id, article_id, is_read, is_saved, is_hidden)
  SELECT p_user_id, a.id, p_is_read, p_is_saved, p_is_hidden FROM news_articles a WHERE a.id = p_article_id
  ON CONFLICT (user_id, article_id) DO UPDATE
     SET is_read = EXCLUDED.is_read, is_saved = EXCLUDED.is_saved, is_hidden = EXCLUDED.is_hidden;
  RETURN FOUND;
END;
$$;


-- marks several articles as read at once
CREATE OR REPLACE FUNCTION news_mark_read(p_user_id INTEGER, p_article_ids INTEGER[])
RETURNS VOID
LANGUAGE sql
AS $$
  INSERT INTO news_marks (user_id, article_id, is_read)
  SELECT p_user_id, a.id, true FROM news_articles a WHERE a.id = ANY (p_article_ids)
  ON CONFLICT (user_id, article_id) DO UPDATE SET is_read = true;
$$;
