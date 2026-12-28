-- loads every function. safe to run again after a change.
-- psql -d Atlas -f functions/run_all.sql
\set ON_ERROR_STOP on
\ir auth.sql
\ir clients.sql
\ir contacts.sql
\ir projects.sql
\ir tasks.sql
\ir follow_ups.sql
\ir documents.sql
\ir activity.sql
\ir settings.sql
\ir search.sql
\ir news.sql
