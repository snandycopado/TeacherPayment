"""Register, log in and log out. Used by everybody."""

from fastapi import APIRouter, Depends, Header, HTTPException

from app.database import fetch_one, get_connection, run_sql
from app.enrolment import find_code, join_teacher
from app.schemas import LoginInput, StudentRegisterInput, TeacherRegisterInput
from app.security import (
    create_code, create_session, get_current_user, hash_password,
    hash_token, password_is_correct, read_token,
)

router = APIRouter(prefix="/api/auth", tags=["Login and registration"])

MAX_FAILED_LOGINS = 10
LOCK_MINUTES = 15


def create_user(connection, data, role):
    """Insert one row in "users" and return it."""
    # If the email already exists the unique index skips the insert,
    # and RETURNING gives us no row.
    # RETURNING is like OUTPUT INSERTED.* in SQL Server.
    user = fetch_one(
        connection,
        """
        INSERT INTO users (full_name, email, phone, password_hash, role)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT DO NOTHING
        RETURNING user_id, full_name, email, phone, role
        """,
        [data.full_name, data.email.lower(), data.phone, hash_password(data.password), role],
    )
    if user is None:
        raise HTTPException(
            status_code=409,
            detail="This email is already registered. Please log in instead.",
        )
    return user


@router.post("/register-teacher")
def register_teacher(
    data: TeacherRegisterInput, connection=Depends(get_connection, scope="function")
):
    user = create_user(connection, data, "TEACHER")
    # approval_status is PENDING by default, so an admin must approve first.
    run_sql(
        connection,
        """
        INSERT INTO teachers (teacher_id, institute_name, subject, join_code)
        VALUES (%s, %s, %s, %s)
        """,
        [user["user_id"], data.institute_name, data.subject, create_code("T", 6)],
    )
    return {"token": create_session(connection, user["user_id"]), "role": user["role"]}


@router.get("/code/{code}")
def check_code(code: str, connection=Depends(get_connection, scope="function")):
    """Show the student whose class this is, before they register."""
    found = find_code(connection, code)
    return {
        "teacher_name": found["teacher_name"],
        "institute_name": found["institute_name"],
        "subject": found["subject"],
        "monthly_fee": found["monthly_fee"],
        "fee_due_day": found["fee_due_day"],
        "student_name": found["student_name"],
    }


@router.post("/register-student")
def register_student(
    data: StudentRegisterInput, connection=Depends(get_connection, scope="function")
):
    user = create_user(connection, data, "STUDENT")
    # If the code is wrong, join_teacher raises an error and the new user
    # is rolled back too, because both are in one transaction.
    join_teacher(connection, data.code, user, data.class_name, data.guardian_name)
    return {"token": create_session(connection, user["user_id"]), "role": user["role"]}


@router.post("/login")
def login(data: LoginInput, connection=Depends(get_connection, scope="function")):
    # The same message for a wrong email and a wrong password, so nobody can
    # find out which emails are registered.
    wrong_login = HTTPException(status_code=401, detail="Wrong email or password.")

    user = fetch_one(
        connection,
        """
        SELECT user_id, role, password_hash,
               COALESCE(locked_until > NOW(), FALSE) AS is_locked
        FROM users
        WHERE LOWER(email) = LOWER(%s)
        """,
        [data.email],
    )
    if user is None:
        raise wrong_login
    if user["is_locked"]:
        raise HTTPException(
            status_code=429, detail="Too many wrong passwords. Try again in 15 minutes."
        )

    if password_is_correct(data.password, user["password_hash"]) is False:
        run_sql(
            connection,
            """
            UPDATE users
            SET locked_until = CASE WHEN failed_logins + 1 >= %s
                                    THEN NOW() + %s * INTERVAL '1 minute' END,
                failed_logins = CASE WHEN failed_logins + 1 >= %s
                                     THEN 0 ELSE failed_logins + 1 END
            WHERE user_id = %s
            """,
            [MAX_FAILED_LOGINS, LOCK_MINUTES, MAX_FAILED_LOGINS, user["user_id"]],
        )
        # Save the counter now. The error below would undo it otherwise.
        connection.commit()
        raise wrong_login

    run_sql(
        connection,
        "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE user_id = %s",
        [user["user_id"]],
    )
    return {"token": create_session(connection, user["user_id"]), "role": user["role"]}


@router.post("/logout")
def logout(
    authorization: str = Header(default=""),
    connection=Depends(get_connection, scope="function"),
):
    run_sql(
        connection,
        "DELETE FROM user_sessions WHERE token_hash = %s",
        [hash_token(read_token(authorization))],
    )
    return {"message": "Logged out"}


@router.get("/me")
def get_my_details(
    user=Depends(get_current_user, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """The website calls this when it opens, to know which screens to show."""
    if user["role"] == "TEACHER":
        teacher = fetch_one(
            connection,
            "SELECT approval_status FROM teachers WHERE teacher_id = %s",
            [user["user_id"]],
        )
        user["approval_status"] = teacher["approval_status"]
    return user
