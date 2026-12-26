"""Messages inside the app. Works for teachers and students."""

from fastapi import APIRouter, Depends

from app.database import fetch_all, get_connection, run_sql
from app.security import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(
    user=Depends(get_current_user, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    return fetch_all(
        connection,
        """
        SELECT n.notification_id, n.title, n.message, n.created_at, n.read_at
        FROM notifications n
        LEFT JOIN students s ON s.student_id = n.student_id
        WHERE n.user_id = %s OR s.user_id = %s
        ORDER BY n.notification_id DESC
        LIMIT 100            -- LIMIT goes at the end. It is like TOP (100).
        """,
        [user["user_id"], user["user_id"]],
    )


@router.post("/read")
def mark_all_as_read(
    user=Depends(get_current_user, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    run_sql(
        connection,
        """
        UPDATE notifications
        SET read_at = NOW()
        WHERE read_at IS NULL
          AND (user_id = %s
               OR student_id IN (SELECT student_id FROM students WHERE user_id = %s))
        """,
        [user["user_id"], user["user_id"]],
    )
    return {"message": "Done"}
