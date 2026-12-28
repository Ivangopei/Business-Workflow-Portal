# Atlas

A private workspace for handling employment visa work (H-2A, H-2B, EB-3): clients, contacts, projects, tasks, follow-ups and documents.

React + TypeScript + Vite, FastAPI, PostgreSQL with stored functions.

## Run it locally

You need Node 22+, Python 3.12+ and PostgreSQL.

1. Create a database and `server/.env` (copy `server/.env.example`).
2. Load the tables. **`schema.sql` deletes all client data first, so only run it on a new or test database.**
   ```
   psql -d Atlas -f server/db/schema.sql
   ```
3. Load the login, history and settings tables, then the functions. These are all safe to run again.
   ```
   psql -d Atlas -f server/db/auth.sql
   psql -d Atlas -f server/db/extras.sql
   psql -d Atlas -f functions/run_all.sql
   psql -d Atlas -f server/db/seed.sql      # optional dummy data, only on a new database
   ```
4. Start the API from the `server` folder, inside a virtual environment.
   ```
   pip install -r requirements.txt
   python -m app.create_user                # your sign-in account
   uvicorn app.main:app --reload
   ```
5. Start the frontend from the main folder, then open http://localhost:5173.
   ```
   npm install
   npm run dev
   ```

**Already have a database?** After getting new code, run step 3 again without `seed.sql`. Your data stays.

To reset a password, run `python -m app.create_user` again with the same email.

## Languages

Atlas can be shown in English, Russian, Ukrainian and German. Pick one in the sidebar or on the sign-in page; each browser remembers its own choice. News articles and what people type in stay as they were written.

The texts are in `src/i18n`, with the English text as the key. To add one, use `t('New text')` in a page and add it to `ru.ts`, `uk.ts` and `de.ts`. The build stops if one is missing.

## News

The News page collects articles about H-2A, H-2B and EB-3 from government sites, immigration lawyers and farm organizations. The sources are in `server/app/news_sources.py`, and the links under "Guides and tools" are in `src/data/newsGuides.ts`.

While the page is open, each source is checked every 5 to 15 minutes, and new articles appear without a refresh. Each source's `minutes` says how often. Nothing is checked while nobody has the page open. Articles are kept for a year, and saved ones for as long as they're saved. If a site can't be reached, its older articles stay and the page says so. For articles from other sites, only the title, a short excerpt and the link are kept.

To add a source with an RSS feed, add it to `SOURCES`.

## File uploads

Files are kept in a private Amazon S3 bucket. Without one, everything else works and uploads stay off.

1. In AWS CloudFormation, create a stack from `server/aws/file-storage.yaml`. Set `WebsiteAddress` to where you open Atlas, e.g. `http://localhost:5173`. It makes the bucket and a user that can only reach that bucket.
2. In IAM, create an access key for that user.
3. Put the bucket's name, its region and the key in `server/.env` (see `server/.env.example`), then restart the API. Never commit the key.

Files can be PDF, JPG, PNG, Word or Excel, up to 25 MB.

## Tests

The tests wipe the database they use, so give them their own. They need `psql` installed.

```
createdb atlas_test
cd server
pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/atlas_test python -m pytest
```
