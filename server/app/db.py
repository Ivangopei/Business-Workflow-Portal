import os
from contextvars import ContextVar

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row

# Read the settings in server/.env into environment variables
load_dotenv() # reads .env file

DATABASE_URL = os.environ["DATABASE_URL"] # gets database address. If .env is missing it fails
BUSINESS_TIMEZONE = os.environ.get("BUSINESS_TIMEZONE") # decides when "today" starts


# the signed-in user of the current request, for the activity history
current_user_name: ContextVar[str] = ContextVar("current_user_name", default="")


def get_connection():
    """Open a new connection to PostgreSQL.

    row_factory=dict_row makes every row come back as a dictionary,
    like {"id": 1, "title": "..."}, instead of a plain tuple.
    """
    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
    # both only last for this transaction, because hosted databases share connections.
    # the time zone comes from the settings page, then BUSINESS_TIMEZONE, then the database.
    conn.execute(
        """
        SELECT set_config('atlas.user_name', %s, true),
               set_config('timezone', COALESCE((SELECT timezone FROM settings), NULLIF(%s, ''),
                                               current_setting('timezone')), true)
        """,
        (current_user_name.get(), BUSINESS_TIMEZONE or ""),
    )
    return conn
