import os

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row

# Read the settings in server/.env into environment variables
load_dotenv() # reads .env file

DATABASE_URL = os.environ["DATABASE_URL"] # gets database address. If .env is missing it fails
BUSINESS_TIMEZONE = os.environ.get("BUSINESS_TIMEZONE") # decides when "today" starts


def get_connection():
    """Open a new connection to PostgreSQL.

    row_factory=dict_row makes every row come back as a dictionary,
    like {"id": 1, "title": "..."}, instead of a plain tuple.
    """
    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
    if BUSINESS_TIMEZONE:
        # only for this transaction, because hosted databases share connections
        conn.execute("SELECT set_config('timezone', %s, true)", (BUSINESS_TIMEZONE,))
    return conn
