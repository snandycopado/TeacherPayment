"""The only file that sends notifications.

Today a notification is saved in the database and shown inside the app.
To add email, SMS or WhatsApp later, call that service from these functions.
"""

from app.database import run_sql


def notify_student(connection, student_id, title, message):
    run_sql(
        connection,
        "INSERT INTO notifications (student_id, title, message) VALUES (%s, %s, %s)",
        [student_id, title, message],
    )


def notify_user(connection, user_id, title, message):
    """Used for teachers and admins."""
    run_sql(
        connection,
        "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
        [user_id, title, message],
    )
