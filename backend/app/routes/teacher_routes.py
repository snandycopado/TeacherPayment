"""Everything an approved teacher can do.

IMPORTANT: every query here has "teacher_id = %s" with the logged-in
teacher. That is what stops one teacher from seeing another's students.
Keep this rule when you add a new API.
"""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.common import (
    format_money, format_month, generate_monthly_dues, get_commission_percent,
)
from app.database import fetch_all, fetch_one, get_connection, run_sql
from app.notifications import notify_student
from app.schemas import NewStudentInput, ReminderInput, StudentInput, TeacherProfileInput
from app.security import create_code, get_current_teacher

router = APIRouter(prefix="/api/teacher", tags=["Teacher"])

FORECAST_MONTHS = 6


# --------------------------------------------------------------- dashboard

@router.get("/overview")
def get_overview(
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Numbers for the first screen, and the payment forecast."""
    teacher_id = teacher["teacher_id"]
    generate_monthly_dues(connection, teacher_id)

    pending = fetch_one(
        connection,
        """
        SELECT COUNT(*) AS pending_count,
               COALESCE(SUM(amount), 0) AS pending_amount,
               -- FILTER adds up only some rows.
               -- In SQL Server: SUM(CASE WHEN ... THEN amount END)
               COUNT(*) FILTER (WHERE is_overdue) AS overdue_count,
               COALESCE(SUM(amount) FILTER (WHERE is_overdue), 0) AS overdue_amount
        FROM pending_fees
        WHERE teacher_id = %s
        """,
        [teacher_id],
    )
    received = fetch_one(
        connection,
        """
        SELECT COUNT(*) AS received_count,
               COALESCE(SUM(amount), 0) AS received_amount,
               COALESCE(SUM(commission_amount), 0) AS commission_amount,
               COALESCE(SUM(teacher_amount), 0) AS teacher_amount
        FROM payments
        WHERE teacher_id = %s
          AND status = 'SUCCESS'
          AND paid_at >= DATE_TRUNC('month', CURRENT_DATE)
        """,
        [teacher_id],
    )
    students = fetch_one(
        connection,
        "SELECT COUNT(*) AS active_students FROM students WHERE teacher_id = %s AND status = 'ACTIVE'",
        [teacher_id],
    )
    commission_percent = get_commission_percent(connection, teacher_id)
    forecast = fetch_all(
        connection,
        "SELECT * FROM payment_forecast(%s, %s, %s)",
        [teacher_id, FORECAST_MONTHS, commission_percent],
    )
    return {
        "institute_name": teacher["institute_name"],
        "join_code": teacher["join_code"],
        "commission_percent": commission_percent,
        "active_students": students["active_students"],
        "pending": pending,
        "received": received,
        "forecast": forecast,
    }


# ---------------------------------------------------------------- students

def get_my_student(connection, teacher_id, student_id):
    """Find a student of THIS teacher, or answer 404."""
    student = fetch_one(
        connection,
        """
        SELECT * FROM students
        WHERE student_id = %s AND teacher_id = %s AND status <> 'DELETED'
        FOR UPDATE
        """,
        [student_id, teacher_id],
    )
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found.")
    return student


@router.get("/students")
def list_students(
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    return fetch_all(
        connection,
        """
        SELECT student_id, full_name, email, phone, guardian_name, class_name,
               monthly_fee, fee_due_day, billing_start_month, status, invite_code,
               joined_on, (user_id IS NOT NULL) AS has_login
        FROM students
        WHERE teacher_id = %s AND status <> 'DELETED'
        ORDER BY full_name
        """,
        [teacher["teacher_id"]],
    )


@router.post("/students")
def add_student(
    data: NewStudentInput,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Add a student. They use the private invite code to create a login."""
    # A typing mistake such as 2016 would create a very long list of fees.
    oldest_allowed = date.today() - timedelta(days=366)
    if data.billing_start_month < oldest_allowed:
        raise HTTPException(
            status_code=422, detail="Fees can start at most 12 months in the past."
        )

    student = fetch_one(
        connection,
        """
        INSERT INTO students (
            teacher_id, full_name, email, phone, guardian_name, class_name,
            monthly_fee, fee_due_day, billing_start_month, invite_code
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING student_id, invite_code
        """,
        [
            teacher["teacher_id"], data.full_name, data.email.lower(), data.phone,
            data.guardian_name, data.class_name, data.monthly_fee, data.fee_due_day,
            data.billing_start_month.replace(day=1), create_code("S", 10),
        ],
    )
    generate_monthly_dues(connection, teacher["teacher_id"])
    return student


@router.put("/students/{student_id}")
def edit_student(
    student_id: int,
    data: StudentInput,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Change the details. A new fee applies from this month onwards.

    Unpaid fees of older months keep the old amount.
    """
    teacher_id = teacher["teacher_id"]
    student = get_my_student(connection, teacher_id, student_id)

    # Create missing months with the OLD fee before we change it.
    generate_monthly_dues(connection, teacher_id)

    run_sql(
        connection,
        """
        UPDATE students
        SET full_name = %s, email = %s, phone = %s, guardian_name = %s,
            class_name = %s, monthly_fee = %s, fee_due_day = %s
        WHERE student_id = %s
        """,
        [
            data.full_name, data.email.lower(), data.phone, data.guardian_name,
            data.class_name, data.monthly_fee, data.fee_due_day, student_id,
        ],
    )

    if student["monthly_fee"] == 0 and data.monthly_fee > 0:
        # The student was free until now, so do not charge for past months.
        # GREATEST keeps a start month that is still in the future.
        run_sql(
            connection,
            """
            UPDATE students
            SET billing_start_month =
                GREATEST(billing_start_month, DATE_TRUNC('month', CURRENT_DATE)::DATE)
            WHERE student_id = %s
            """,
            [student_id],
        )

    if data.monthly_fee > 0:
        run_sql(
            connection,
            """
            UPDATE fee_dues
            SET amount = %s,
                due_date = GREATEST(period_month + (%s - 1), %s)
            WHERE student_id = %s
              AND status = 'PENDING'
              AND period_month = DATE_TRUNC('month', CURRENT_DATE)::DATE
            """,
            [data.monthly_fee, data.fee_due_day, student["joined_on"], student_id],
        )

    generate_monthly_dues(connection, teacher_id)
    return {"message": "Student saved."}


@router.post("/students/{student_id}/block")
def block_student(
    student_id: int,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """A blocked student cannot pay, and gets no new monthly fees."""
    get_my_student(connection, teacher["teacher_id"], student_id)
    generate_monthly_dues(connection, teacher["teacher_id"])
    run_sql(connection, "UPDATE students SET status = 'BLOCKED' WHERE student_id = %s", [student_id])
    return {"message": "Student blocked."}


@router.post("/students/{student_id}/unblock")
def unblock_student(
    student_id: int,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Fees start again from this month. The blocked months are not charged."""
    student = get_my_student(connection, teacher["teacher_id"], student_id)
    if student["status"] == "BLOCKED":
        run_sql(
            connection,
            """
            UPDATE students
            SET status = 'ACTIVE',
                billing_start_month =
                    GREATEST(billing_start_month, DATE_TRUNC('month', CURRENT_DATE)::DATE)
            WHERE student_id = %s
            """,
            [student_id],
        )
        generate_monthly_dues(connection, teacher["teacher_id"])
    return {"message": "Student unblocked."}


@router.delete("/students/{student_id}")
def delete_student(
    student_id: int,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Hide the student and cancel unpaid fees. Old payments are kept."""
    get_my_student(connection, teacher["teacher_id"], student_id)
    run_sql(
        connection,
        "UPDATE students SET status = 'DELETED', invite_code = NULL WHERE student_id = %s",
        [student_id],
    )
    run_sql(
        connection,
        "UPDATE fee_dues SET status = 'CANCELLED' WHERE student_id = %s AND status = 'PENDING'",
        [student_id],
    )
    return {"message": "Student deleted."}


# ------------------------------------------------------------ pending fees

@router.get("/pending-fees")
def list_pending_fees(
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    generate_monthly_dues(connection, teacher["teacher_id"])
    return fetch_all(
        connection,
        """
        SELECT pf.fee_due_id, pf.student_id, pf.student_name, pf.phone, pf.class_name,
               pf.period_month, pf.amount, pf.due_date, pf.is_overdue,
               (pf.student_user_id IS NOT NULL) AS has_login
        FROM pending_fees pf
        WHERE pf.teacher_id = %s
        ORDER BY pf.due_date, pf.student_name
        """,
        [teacher["teacher_id"]],
    )


@router.post("/reminders")
def send_reminders(
    data: ReminderInput,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Send a notification for each selected pending fee."""
    # = ANY(%s) checks a whole list, like IN (1, 2, 3).
    fees = fetch_all(
        connection,
        "SELECT * FROM pending_fees WHERE teacher_id = %s AND fee_due_id = ANY(%s)",
        [teacher["teacher_id"], data.fee_due_ids],
    )
    not_registered = 0
    for fee in fees:
        if fee["student_user_id"] is None:
            not_registered = not_registered + 1
        message = (
            "Your fee of " + format_money(fee["amount"])
            + " for " + format_month(fee["period_month"])
            + " to " + fee["institute_name"]
            + " is pending. Due date: " + fee["due_date"].strftime("%d %b %Y") + "."
        )
        if data.message != "":
            message = message + " " + data.message
        notify_student(connection, fee["student_id"], "Fee reminder", message)
    return {"sent": len(fees), "not_registered": not_registered}


@router.post("/fees/{fee_due_id}/cancel")
def cancel_fee(
    fee_due_id: int,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Remove one pending fee, for example when the student was on leave."""
    # UPDATE ... FROM joins another table, like UPDATE fd SET ... FROM in T-SQL.
    changed_rows = run_sql(
        connection,
        """
        UPDATE fee_dues fd
        SET status = 'CANCELLED'
        FROM students s
        WHERE s.student_id  = fd.student_id
          AND s.teacher_id  = %s
          AND fd.fee_due_id = %s
          AND fd.status     = 'PENDING'
        """,
        [teacher["teacher_id"], fee_due_id],
    )
    if changed_rows == 0:
        raise HTTPException(status_code=404, detail="Pending fee not found.")
    return {"message": "Fee cancelled."}


# ---------------------------------------------------------------- payments

@router.get("/payments")
def list_payments(
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """The latest 500 successful payments."""
    return fetch_all(
        connection,
        """
        SELECT p.payment_id, p.amount, p.commission_amount, p.teacher_amount,
               p.receipt_number, p.paid_at, p.gateway, fd.period_month,
               s.full_name AS student_name, s.class_name
        FROM payments p
        INNER JOIN students s  ON s.student_id  = p.student_id
        INNER JOIN fee_dues fd ON fd.fee_due_id = p.fee_due_id
        WHERE p.teacher_id = %s AND p.status = 'SUCCESS'
        ORDER BY p.paid_at DESC
        LIMIT 500
        """,
        [teacher["teacher_id"]],
    )


# ----------------------------------------------------------------- profile

@router.get("/profile")
def get_profile(teacher=Depends(get_current_teacher, scope="function")):
    return {
        "institute_name": teacher["institute_name"],
        "subject": teacher["subject"],
        "join_code": teacher["join_code"],
        "default_monthly_fee": teacher["default_monthly_fee"],
        "default_due_day": teacher["default_due_day"],
    }


@router.put("/profile")
def save_profile(
    data: TeacherProfileInput,
    teacher=Depends(get_current_teacher, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """The default fee is used only for students who self-register later."""
    run_sql(
        connection,
        """
        UPDATE teachers
        SET institute_name = %s, subject = %s, default_monthly_fee = %s, default_due_day = %s
        WHERE teacher_id = %s
        """,
        [
            data.institute_name, data.subject, data.default_monthly_fee,
            data.default_due_day, teacher["teacher_id"],
        ],
    )
    return {"message": "Settings saved."}
