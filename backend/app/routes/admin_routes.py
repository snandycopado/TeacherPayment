"""Screens for your own team: approve teachers and manage commission."""

from fastapi import APIRouter, Depends, HTTPException

from app.database import fetch_all, fetch_one, get_connection, run_sql
from app.notifications import notify_user
from app.schemas import SettingsInput, TeacherCommissionInput, TeacherStatusInput
from app.security import get_current_admin

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/summary")
def get_summary(
    admin=Depends(get_current_admin, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    summary = fetch_one(
        connection,
        """
        SELECT
            (SELECT COUNT(*) FROM teachers WHERE approval_status = 'PENDING')  AS waiting_teachers,
            (SELECT COUNT(*) FROM teachers WHERE approval_status = 'APPROVED') AS approved_teachers,
            (SELECT COUNT(*) FROM students WHERE status = 'ACTIVE')            AS active_students,
            COALESCE(SUM(amount), 0)            AS collected_this_month,
            COALESCE(SUM(commission_amount), 0) AS commission_this_month
        FROM payments
        WHERE status = 'SUCCESS'
          AND paid_at >= DATE_TRUNC('month', CURRENT_DATE)
        """,
    )
    setting = fetch_one(
        connection,
        "SELECT setting_value FROM app_settings WHERE setting_name = 'default_commission_percent'",
    )
    summary["default_commission_percent"] = setting["setting_value"]
    return summary


@router.get("/teachers")
def list_teachers(
    admin=Depends(get_current_admin, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """All teachers. Those who wait for approval come first."""
    return fetch_all(
        connection,
        """
        SELECT t.teacher_id, u.full_name, u.email, u.phone, t.institute_name, t.subject,
               t.approval_status, t.commission_percent, u.created_at,
               (SELECT COUNT(*) FROM students s
                WHERE s.teacher_id = t.teacher_id AND s.status = 'ACTIVE') AS active_students,
               (SELECT COALESCE(SUM(p.commission_amount), 0) FROM payments p
                WHERE p.teacher_id = t.teacher_id AND p.status = 'SUCCESS') AS total_commission
        FROM teachers t
        INNER JOIN users u ON u.user_id = t.teacher_id
        ORDER BY (t.approval_status = 'PENDING') DESC, u.full_name
        """,
    )


@router.post("/teachers/{teacher_id}/status")
def change_teacher_status(
    teacher_id: int,
    data: TeacherStatusInput,
    admin=Depends(get_current_admin, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Approve, reject or suspend a teacher. It works immediately."""
    changed_rows = run_sql(
        connection,
        """
        UPDATE teachers
        SET approval_status = %s, approved_by = %s, approved_at = NOW()
        WHERE teacher_id = %s
        """,
        [data.status, admin["user_id"], teacher_id],
    )
    if changed_rows == 0:
        raise HTTPException(status_code=404, detail="Teacher not found.")

    if data.status == "APPROVED":
        notify_user(
            connection, teacher_id, "Account approved",
            "Your teacher account is approved. You can now add students.",
        )
    return {"message": "Teacher updated."}


@router.put("/teachers/{teacher_id}/commission")
def change_teacher_commission(
    teacher_id: int,
    data: TeacherCommissionInput,
    admin=Depends(get_current_admin, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Give one teacher a special rate. It affects new payments only."""
    changed_rows = run_sql(
        connection,
        "UPDATE teachers SET commission_percent = %s WHERE teacher_id = %s",
        [data.commission_percent, teacher_id],
    )
    if changed_rows == 0:
        raise HTTPException(status_code=404, detail="Teacher not found.")
    return {"message": "Commission saved."}


@router.put("/settings")
def save_settings(
    data: SettingsInput,
    admin=Depends(get_current_admin, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    run_sql(
        connection,
        "UPDATE app_settings SET setting_value = %s WHERE setting_name = 'default_commission_percent'",
        [str(data.default_commission_percent)],
    )
    return {"message": "Settings saved."}
