"""Connects to PostgreSQL and gives three small helper functions for SQL.

Always send values separately, never inside the SQL text:

    fetch_one(connection, "SELECT * FROM users WHERE user_id = %s", [5])

%s is a placeholder, like @UserId in SQL Server. This prevents SQL injection.
"""

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app import config

# A pool keeps some connections open and shares them between requests,
# because opening a new connection every time is slow.
# dict_row returns each row as a dictionary: row["full_name"].
pool = ConnectionPool(
    conninfo=config.DATABASE_URL,
    min_size=1,
    max_size=10,
    open=False,  # main.py opens it when the application starts
    kwargs={
        "row_factory": dict_row,
        # CURRENT_DATE in our SQL will follow this time zone.
        "options": "-c timezone=" + config.APP_TIMEZONE,
    },
)


def get_connection():
    """Give one connection to one API request.

    The whole request is one transaction. If the request succeeds the
    changes are committed. If there is an error everything is rolled back.
    """
    with pool.connection() as connection:
        yield connection


def fetch_one(connection, sql, values=None):
    """Run a query and return the first row, or None when there is no row."""
    return connection.execute(sql, values).fetchone()


def fetch_all(connection, sql, values=None):
    """Run a query and return a list of rows."""
    return connection.execute(sql, values).fetchall()


def run_sql(connection, sql, values=None):
    """Run an INSERT, UPDATE or DELETE and return the number of changed rows."""
    return connection.execute(sql, values).rowcount
