-- activity history, settings, file cleanup and news. safe to run again on a database with real data.

-- one row per change, or per note someone wrote
CREATE TABLE IF NOT EXISTS activity (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  type         TEXT NOT NULL
               CHECK (type IN ('client', 'contact', 'project', 'task', 'follow-up', 'document', 'note')),
  action       TEXT NOT NULL,                -- e.g. "Completed task"
  target       TEXT NOT NULL,                -- e.g. the task's title
  context      TEXT,                         -- e.g. the client's name
  detail       TEXT,                         -- the text of a note
  client_id    INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  user_name    TEXT                          -- who did it
);

CREATE INDEX IF NOT EXISTS activity_client_idx ON activity (client_id, happened_at DESC);

-- always exactly one row
CREATE TABLE IF NOT EXISTS settings (
  only_row          BOOLEAN PRIMARY KEY DEFAULT true CHECK (only_row),
  company_name      TEXT NOT NULL DEFAULT '',
  timezone          TEXT,                    -- empty = BUSINESS_TIMEZONE, or the database's own
  hours_start       TIME NOT NULL DEFAULT '09:00',
  hours_end         TIME NOT NULL DEFAULT '17:00',
  default_priority  TEXT NOT NULL DEFAULT 'medium' CHECK (default_priority IN ('high', 'medium', 'low')),
  default_method    TEXT NOT NULL DEFAULT 'call' CHECK (default_method IN ('call', 'email', 'meeting')),
  waiting_days      INTEGER NOT NULL DEFAULT 3 CHECK (waiting_days BETWEEN 1 AND 365)
);

INSERT INTO settings DEFAULT VALUES ON CONFLICT DO NOTHING;

-- files of deleted documents, waiting to be deleted from storage too
CREATE TABLE IF NOT EXISTS files_to_delete (
  file_path  TEXT PRIMARY KEY
);

-- the day a task started waiting on someone
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS waiting_since DATE;
UPDATE tasks SET waiting_since = CURRENT_DATE WHERE status = 'waiting' AND waiting_since IS NULL;

-- news articles from every source, kept for a year
CREATE TABLE IF NOT EXISTS news_articles (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source        TEXT NOT NULL,                -- a key from server/app/news_sources.py
  url           TEXT NOT NULL UNIQUE CHECK (url LIKE 'https://%'),
  title         TEXT NOT NULL,
  summary       TEXT,
  type          TEXT,                         -- e.g. "Proposed Rule"
  publisher     TEXT,                         -- e.g. the agency behind a rule
  published_on  DATE NOT NULL,
  programs      TEXT[] NOT NULL DEFAULT '{}',
  topics        TEXT[] NOT NULL DEFAULT '{}',
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- what each person did with an article
CREATE TABLE IF NOT EXISTS news_marks (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id  INTEGER NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
  is_read     BOOLEAN NOT NULL DEFAULT false,
  is_saved    BOOLEAN NOT NULL DEFAULT false,
  is_hidden   BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, article_id)
);

-- when each source was last checked, and if that worked
CREATE TABLE IF NOT EXISTS news_checks (
  source      TEXT PRIMARY KEY,
  checked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  worked      BOOLEAN NOT NULL DEFAULT true
);
