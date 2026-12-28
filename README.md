# Atlas

A private workspace for handling employment visa work (H-2A, H-2B, EB-3): clients, contacts, projects, tasks, follow-ups and documents.

React + TypeScript + Vite, FastAPI, PostgreSQL with stored functions.

## Run it locally

You need Node 22+, Python 3.12+ and PostgreSQL.

1. Create a database and `server/.env` (copy `server/.env.example`).
2. Load the tables. **`schema.sql` deletes all client data first, so only run it on a new or test database.**
   ```
   psql -d Atlas -f server/db/schema.sql
   psql -d Atlas -f server/db/seed.sql      # optional dummy data
   ```
3. Load the login tables and the functions. Both are safe to run again.
   ```
   psql -d Atlas -f server/db/auth.sql
   psql -d Atlas -f functions/run_all.sql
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

To reset a password, run `python -m app.create_user` again with the same email.

## Tests

The tests wipe the database they use, so give them their own. They need `psql` installed.

```
createdb atlas_test
cd server
pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/atlas_test python -m pytest
```
