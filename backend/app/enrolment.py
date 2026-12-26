"""Connects a student login with a teacher, using a code.

There are two kinds of code:
  T... : the teacher's public code. Any student may use it to self-register.
  S... : a private code for one student that the teacher already added.
         It works only once.
"""

from fastapi import HTTPException

from app.common import generate_monthly_dues
from app.database import fetch_one, run_sql
from app.notifications import notify_user


def find_code(connection, code):
    """Return the teacher (and student, for a private code) of this code."""
    code = code.strip().upper()

    invited_student = fetch_one(
        connection,
        """
        SELECT s.student_id, s.teacher_id, s.full_name AS student_name,
               s.monthly_fee, s.fee_due_day,
               u.full_name AS teacher_name, t.institute_name, t.subject
        FROM students s
        INNER JOIN teachers t ON t.teacher_id = s.teacher_id
        INNER JOIN users    u ON u.user_id    = t.teacher_id
        WHERE s.invite_code     = %s
          AND s.status          = 'ACTIVE'
          AND s.user_id         IS NULL
          AND t.approval_status = 'APPROVED'
        """,
        [code],
    )
    if invited_student is not None:
        return invited_student

    teacher = fetch_one(
        connection,
        """
        SELECT NULL AS student_id, t.teacher_id, NULL AS student_name,
               t.default_monthly_fee AS monthly_fee, t.default_due_day AS fee_due_day,
               u.full_name AS teacher_name, t.institute_name, t.subject
        FROM teachers t
        INNER JOIN users u ON u.user_id = t.teacher_id
        WHERE t.join_code       = %s
          AND t.approval_status = 'APPROVED'
        """,
        [code],
    )
    if teacher is None:
        raise HTTPException(status_code=404, detail="This code is not valid. Ask your teacher.")
    return teacher


def join_teacher(connection, code, user, class_name, guardian_name):
    """Add this user as a student of the teacher who owns the code."""
    found = find_code(connection, code)

    existing = fetch_one(
        connection,
        """
        SELECT status FROM students
        WHERE teacher_id = %s AND user_id = %s AND status <> 'DELETED'
        """,
        [found["teacher_id"], user["user_id"]],
    )
    if existing is not None:
        if existing["status"] == "BLOCKED":
            raise HTTPException(status_code=403, detail="This teacher has blocked your account.")
        raise HTTPException(status_code=409, detail="You have already joined this teacher.")

    if found["student_id"] is not None:
        # The teacher already typed the details. Only connect the login.
        # "user_id IS NULL" protects us if the code is used twice at once.
        changed_rows = run_sql(
            connection,
            """
            UPDATE students
            SET user_id = %s, invite_code = NULL
            WHERE student_id = %s AND user_id IS NULL
            """,
            [user["user_id"], found["student_id"]],
        )
        if changed_rows == 0:
            raise HTTPException(status_code=409, detail="This code was already used.")
    else:
        run_sql(
            connection,
            """
            INSERT INTO students (
                teacher_id, user_id, full_name, email, phone, class_name,
                guardian_name, monthly_fee, fee_due_day, billing_start_month
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, DATE_TRUNC('month', CURRENT_DATE))
            """,
            [
                found["teacher_id"], user["user_id"], user["full_name"], user["email"],
                user["phone"], class_name, guardian_name,
                found["monthly_fee"], found["fee_due_day"],
            ],
        )

    generate_monthly_dues(connection, found["teacher_id"])
    notify_user(
        connection,
        found["teacher_id"],
        "New student joined",
        user["full_name"] + " has joined your class.",
    )
