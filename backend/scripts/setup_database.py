"""Creates the database, the tables and the functions.

Safe to run again: it never deletes data.
Run from the backend folder:  .venv\\Scripts\\python -m scripts.setup_database
"""

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from app import config

DATABASE_FOLDER = config.BACKEND_FOLDER.parent / "database"
SQL_FILES = ["01_tables.sql", "02_functions.sql"]


def create_database_if_missing(database_url):
    """Connect to the built-in "postgres" database to create ours."""
    database_name = conninfo_to_dict(database_url)["dbname"]
    server_url = make_conninfo(database_url, dbname="postgres")

    # autocommit is needed: CREATE DATABASE cannot run in a transaction.
    with psycopg.connect(server_url, autocommit=True) as connection:
        found = connection.execute(
            "SELECT 1 FROM pg_database WHERE datname = %s", [database_name]
        ).fetchone()
        if found is None:
            command = sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database_name))
            connection.execute(command)
            print("Created database " + database_name)


def run_sql_files(database_url):
    with psycopg.connect(database_url) as connection:
        for file_name in SQL_FILES:
            sql_text = (DATABASE_FOLDER / file_name).read_text(encoding="utf-8")
            connection.execute(sql_text)
            print("Finished " + file_name)


def setup_database(database_url):
    create_database_if_missing(database_url)
    run_sql_files(database_url)


if __name__ == "__main__":
    setup_database(config.DATABASE_URL)
    print("The database is ready.")
