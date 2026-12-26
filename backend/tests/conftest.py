"""Prepares a separate, empty database for the automated tests.

Your own data in "tuition_fees" is never touched.
"""

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app import config

TEST_DATABASE = "tuition_fees_test"
TEST_URL = make_conninfo(config.DATABASE_URL, dbname=TEST_DATABASE)

# This must happen before app.database creates its connection pool.
config.DATABASE_URL = TEST_URL

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.security import hash_password  # noqa: E402
from scripts.setup_database import setup_database  # noqa: E402


@pytest.fixture(scope="session")
def client():
    server_url = make_conninfo(TEST_URL, dbname="postgres")
    with psycopg.connect(server_url, autocommit=True) as connection:
        connection.execute(
            sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(TEST_DATABASE))
        )
    setup_database(TEST_URL)

    with psycopg.connect(TEST_URL) as connection:
        connection.execute(
            """
            INSERT INTO users (full_name, email, phone, password_hash, role)
            VALUES ('Admin', 'admin@test.com', '9000000000', %s, 'ADMIN')
            """,
            [hash_password("password1")],
        )

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def database(client):
    """A direct connection, to prepare or check rows."""
    with psycopg.connect(TEST_URL, autocommit=True) as connection:
        yield connection
