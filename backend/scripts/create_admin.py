"""Creates an admin login for your team, or resets a forgotten password.

The website has no "register as admin" page on purpose.
Run from the backend folder:  .venv\\Scripts\\python -m scripts.create_admin
"""

from getpass import getpass

import psycopg

from app import config
from app.security import hash_password


def read_password():
    # getpass hides the letters while you type.
    password = getpass("Password (at least 8 characters): ").strip()
    if len(password) < 8:
        raise SystemExit("The password is too short.")
    if password != getpass("Type it again: ").strip():
        raise SystemExit("The two passwords are different.")
    return password


def main():
    email = input("Email: ").strip().lower()

    with psycopg.connect(config.DATABASE_URL) as connection:
        user = connection.execute(
            "SELECT user_id, role FROM users WHERE LOWER(email) = %s", [email]
        ).fetchone()

        if user is not None:
            print("This " + user[1] + " login exists. You are setting a new password.")
            password = read_password()
            connection.execute(
                """
                UPDATE users
                SET password_hash = %s, failed_logins = 0, locked_until = NULL
                WHERE user_id = %s
                """,
                [hash_password(password), user[0]],
            )
            # Log out every device that used the old password.
            connection.execute("DELETE FROM user_sessions WHERE user_id = %s", [user[0]])
            print("Password changed.")
            return

        full_name = input("Full name: ").strip()
        phone = input("Phone: ").strip()
        password = read_password()
        connection.execute(
            """
            INSERT INTO users (full_name, email, phone, password_hash, role)
            VALUES (%s, %s, %s, %s, 'ADMIN')
            """,
            [full_name, email, phone, hash_password(password)],
        )
        print("Admin created. You can log in on the website now.")


if __name__ == "__main__":
    main()
