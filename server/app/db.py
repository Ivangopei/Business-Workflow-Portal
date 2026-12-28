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
    options = f"-c timezone={BUSINESS_TIMEZONE}" if BUSINESS_TIMEZONE else None
    return psycopg.connect(DATABASE_URL, row_factory=dict_row, options=options)
