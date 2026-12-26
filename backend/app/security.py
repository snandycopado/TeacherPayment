"""Passwords, login sessions, and checks on who may call an API."""

import hashlib
import hmac
import secrets

from fastapi import Depends, Header, HTTPException

from app import config
from app.database import fetch_one, get_connection, run_sql

# Letters and numbers that are easy to read aloud (no 0/O and no 1/I/L).
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


# ---------------------------------------------------------------- passwords

def calculate_password_hash(password, salt):
    """scrypt is slow on purpose, so guessing many passwords takes too long."""
    result = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return result.hex()


def hash_password(password):
    """Create the text that we store in users.password_hash."""
    # The random salt makes two equal passwords look different in the table.
    salt = secrets.token_bytes(16)
    return salt.hex() + "$" + calculate_password_hash(password, salt)


def password_is_correct(password, stored_hash):
    """Hash the typed password with the same salt and compare the results."""
    salt_text, expected_hash = stored_hash.split("$")
    actual_hash = calculate_password_hash(password, bytes.fromhex(salt_text))
    return hmac.compare_digest(actual_hash, expected_hash)


# ------------------------------------------------------------------- codes

def create_code(first_letter, length):
    """Create a random code such as T7KQ2MA (T = teacher, S = student)."""
    code = first_letter
    for position in range(length):
        code = code + secrets.choice(CODE_LETTERS)
    return code


# ---------------------------------------------------------------- sessions

def hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(connection, user_id):
    """Log a user in. Returns the secret token that the browser keeps."""
    token = secrets.token_urlsafe(32)
    run_sql(
        connection,
        """
        INSERT INTO user_sessions (token_hash, user_id, expires_at)
        VALUES (%s, %s, NOW() + %s * INTERVAL '1 day')
        """,
        [hash_token(token), user_id, config.SESSION_DAYS],
    )
    return token


def read_token(authorization):
    """The header looks like 'Bearer abc123'. Return only 'abc123'."""
    if authorization.startswith("Bearer "):
        return authorization[len("Bearer "):]
    return ""


# ------------------------------------------------------- who is calling us?
# "Depends" means: FastAPI runs that function first and gives us its result.
# scope="function" commits the transaction BEFORE the answer is sent, so the
# next request always sees the saved data.

def get_current_user(
    authorization: str = Header(default=""),
    connection=Depends(get_connection, scope="function"),
):
    """Find the logged-in user from the token, or answer 401."""
    user = fetch_one(
        connection,
        """
        SELECT u.user_id, u.full_name, u.email, u.phone, u.role
        FROM user_sessions us
        INNER JOIN users u ON u.user_id = us.user_id
        WHERE us.token_hash = %s
          AND us.expires_at > NOW()
        """,
        [hash_token(read_token(authorization))],
    )
    if user is None:
        raise HTTPException(status_code=401, detail="Please log in again.")
    return user


def get_current_admin(user=Depends(get_current_user, scope="function")):
    if user["role"] != "ADMIN":
        raise HTTPException(status_code=403, detail="Only an admin can do this.")
    return user


def get_current_student(user=Depends(get_current_user, scope="function")):
    if user["role"] != "STUDENT":
        raise HTTPException(status_code=403, detail="Only a student can do this.")
    return user


def get_current_teacher(
    user=Depends(get_current_user, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Allow only a teacher who has been approved by the admin team."""
    if user["role"] != "TEACHER":
        raise HTTPException(status_code=403, detail="Only a teacher can do this.")

    teacher = fetch_one(
        connection, "SELECT * FROM teachers WHERE teacher_id = %s", [user["user_id"]]
    )
    if teacher["approval_status"] != "APPROVED":
        raise HTTPException(status_code=403, detail="Your teacher account is not approved.")

    # Keep the name together with the teacher details.
    teacher["full_name"] = user["full_name"]
    return teacher
