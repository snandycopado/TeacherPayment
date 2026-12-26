"""Adds practice logins and data, so you can try every screen.

Never use it on the live site. It refuses to run in production.
Run from the backend folder:  .venv\\Scripts\\python -m scripts.add_demo_data

Every login below has the same password: see DEMO_PASSWORD.
    admin@example.com     your team
    teacher@example.com   approved teacher with students
    newteacher@example.com  teacher who waits for approval
    student@example.com   student with fees to pay
"""

import os

import psycopg

from app import config
from app.security import create_code, hash_password

# Everybody can read this file on GitHub. So a server on the internet must
# set its own DEMO_PASSWORD in the .env file.
DEMO_PASSWORD = os.getenv("DEMO_PASSWORD", "Demo@12345")


def add_user(connection, full_name, email, phone, role):
    row = connection.execute(
        """
        INSERT INTO users (full_name, email, phone, password_hash, role)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING user_id
        """,
        [full_name, email, phone, hash_password(DEMO_PASSWORD), role],
    ).fetchone()
    return row[0]


def add_teacher(connection, user_id, institute_name, subject, status):
    connection.execute(
        """
        INSERT INTO teachers (teacher_id, institute_name, subject, approval_status,
                              join_code, default_monthly_fee, default_due_day)
        VALUES (%s, %s, %s, %s, %s, 1500, 5)
        """,
        [user_id, institute_name, subject, status, create_code("T", 6)],
    )


def add_student(connection, teacher_id, user_id, full_name, phone, class_name, fee, months_ago):
    """months_ago = how many months before today the student joined."""
    invite_code = None
    if user_id is None:
        invite_code = create_code("S", 10)
    connection.execute(
        """
        INSERT INTO students (teacher_id, user_id, full_name, phone, class_name, monthly_fee,
                              fee_due_day, billing_start_month, joined_on, invite_code)
        VALUES (%s, %s, %s, %s, %s, %s, 5,
                DATE_TRUNC('month', CURRENT_DATE) - %s * INTERVAL '1 month',
                DATE_TRUNC('month', CURRENT_DATE) - %s * INTERVAL '1 month',
                %s)
        """,
        [teacher_id, user_id, full_name, phone, class_name, fee, months_ago, months_ago, invite_code],
    )


def main():
    if config.APP_ENV == "production":
        raise SystemExit("Demo data is not allowed in production.")

    with psycopg.connect(config.DATABASE_URL) as connection:
        found = connection.execute(
            "SELECT 1 FROM users WHERE email = 'admin@example.com'"
        ).fetchone()
        if found is not None:
            raise SystemExit("The demo data already exists.")

        add_user(connection, "Demo Admin", "admin@example.com", "9000000001", "ADMIN")

        teacher_id = add_user(
            connection, "Demo Teacher", "teacher@example.com", "9000000002", "TEACHER")
        add_teacher(connection, teacher_id, "Bright Maths Classes", "Mathematics", "APPROVED")

        waiting_id = add_user(
            connection, "Waiting Teacher", "newteacher@example.com", "9000000003", "TEACHER")
        add_teacher(connection, waiting_id, "City Science Tuition", "Physics", "PENDING")

        student_user_id = add_user(
            connection, "Asha Sen", "student@example.com", "9000000004", "STUDENT")

        add_student(connection, teacher_id, student_user_id, "Asha Sen", "9000000004", "Class 10", 1500, 1)
        add_student(connection, teacher_id, None, "Rahul Das", "9000000005", "Class 9", 1200, 0)
        add_student(connection, teacher_id, None, "Meera Iyer", "9000000006", "Class 12", 2000, 2)
        connection.execute("SELECT generate_monthly_dues(%s)", [teacher_id])

    print("Demo data added. The logins are listed at the top of scripts/add_demo_data.py")


if __name__ == "__main__":
    main()
