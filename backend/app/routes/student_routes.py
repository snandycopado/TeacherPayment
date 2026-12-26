"""Everything a logged-in student can do."""

from fastapi import APIRouter, Depends, HTTPException
from psycopg.errors import RaiseException

from app import config
from app.common import (
    calculate_commission, format_money, format_month, generate_monthly_dues,
    get_commission_percent,
)
from app.database import fetch_all, fetch_one, get_connection, run_sql
from app.enrolment import join_teacher
from app.notifications import notify_student, notify_user
from app.payment_gateway import create_order, payment_is_verified
from app.schemas import FinishPaymentInput, JoinInput, StartPaymentInput
from app.security import get_current_student

router = APIRouter(prefix="/api/student", tags=["Student"])


@router.get("/classes")
def list_my_classes(
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Every teacher this student has joined."""
    return fetch_all(
        connection,
        """
        SELECT s.student_id, s.status, s.monthly_fee, s.fee_due_day,
               u.full_name AS teacher_name, t.institute_name, t.subject
        FROM students s
        INNER JOIN teachers t ON t.teacher_id = s.teacher_id
        INNER JOIN users    u ON u.user_id    = t.teacher_id
        WHERE s.user_id = %s AND s.status <> 'DELETED'
        ORDER BY s.student_id
        """,
        [user["user_id"]],
    )


@router.post("/classes")
def join_another_class(
    data: JoinInput,
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    join_teacher(connection, data.code, user, "", "")
    return {"message": "You have joined the class."}


@router.get("/fees")
def list_my_pending_fees(
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    # First create this month's fees if they do not exist yet.
    my_teachers = fetch_all(
        connection,
        "SELECT DISTINCT teacher_id FROM students WHERE user_id = %s AND status = 'ACTIVE'",
        [user["user_id"]],
    )
    for teacher in my_teachers:
        generate_monthly_dues(connection, teacher["teacher_id"])

    return fetch_all(
        connection,
        """
        SELECT fee_due_id, period_month, amount, due_date, is_overdue,
               teacher_name, institute_name
        FROM pending_fees
        WHERE student_user_id = %s
          AND teacher_status  = 'APPROVED'
        ORDER BY due_date, fee_due_id
        """,
        [user["user_id"]],
    )


@router.post("/payments")
def start_payment(
    data: StartPaymentInput,
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Step 1 of paying: create an order. No money has moved yet."""
    # student_user_id makes sure a student can pay only their own fee.
    # The amount comes from the database, never from the browser.
    fee = fetch_one(
        connection,
        """
        SELECT * FROM pending_fees
        WHERE fee_due_id = %s AND student_user_id = %s AND teacher_status = 'APPROVED'
        """,
        [data.fee_due_id, user["user_id"]],
    )
    if fee is None:
        raise HTTPException(status_code=404, detail="This fee is not available for payment.")

    commission_percent = get_commission_percent(connection, fee["teacher_id"])
    commission_amount = calculate_commission(fee["amount"], commission_percent)
    order_id = create_order(fee["amount"])

    payment = fetch_one(
        connection,
        """
        INSERT INTO payments (
            fee_due_id, student_id, teacher_id, amount, commission_percent,
            commission_amount, teacher_amount, gateway, gateway_order_id
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING payment_id
        """,
        [
            fee["fee_due_id"], fee["student_id"], fee["teacher_id"], fee["amount"],
            commission_percent, commission_amount, fee["amount"] - commission_amount,
            config.PAYMENT_GATEWAY, order_id,
        ],
    )
    return {
        "payment_id": payment["payment_id"],
        "gateway": config.PAYMENT_GATEWAY,
        "gateway_order_id": order_id,
        "amount": fee["amount"],
        "institute_name": fee["institute_name"],
        "period_month": fee["period_month"],
    }


@router.post("/payments/{payment_id}/finish")
def finish_payment(
    payment_id: int,
    data: FinishPaymentInput,
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Step 2 of paying: check the result and store the confirmation."""
    # FOR UPDATE OF p locks only the payment row while we work on it.
    payment = fetch_one(
        connection,
        """
        SELECT p.*, fd.period_month, s.status AS student_status
        FROM payments p
        INNER JOIN students s  ON s.student_id  = p.student_id
        INNER JOIN fee_dues fd ON fd.fee_due_id = p.fee_due_id
        WHERE p.payment_id = %s AND s.user_id = %s
        FOR UPDATE OF p
        """,
        [payment_id, user["user_id"]],
    )
    if payment is None:
        raise HTTPException(status_code=404, detail="Payment not found.")

    # The same answer may arrive twice. Give the same result again.
    if payment["status"] == "SUCCESS":
        return {"status": "SUCCESS", "receipt_number": payment["receipt_number"]}
    if payment["status"] == "FAILED":
        return {"status": "FAILED", "receipt_number": None}

    # Something changed while the payment screen was open.
    # With a real gateway the money may already be taken at this point, so
    # this case, and the errors from confirm_payment below, must start a
    # refund instead of only showing an error.
    if payment["student_status"] != "ACTIVE":
        raise HTTPException(status_code=409, detail="Your account with this teacher is not active.")

    if payment_is_verified(
        payment["gateway_order_id"], data.gateway_payment_id, data.gateway_signature
    ) is False:
        run_sql(
            connection,
            "UPDATE payments SET status = 'FAILED', gateway_payment_id = %s WHERE payment_id = %s",
            [data.gateway_payment_id, payment_id],
        )
        return {"status": "FAILED", "receipt_number": None}

    try:
        result = fetch_one(
            connection,
            "SELECT confirm_payment(%s, %s) AS receipt_number",
            [payment_id, data.gateway_payment_id],
        )
    except RaiseException as error:
        # The message comes from RAISE EXCEPTION in 02_functions.sql.
        raise HTTPException(status_code=409, detail=error.diag.message_primary)

    details = format_money(payment["amount"]) + " for " + format_month(payment["period_month"])
    receipt_number = result["receipt_number"]
    notify_student(
        connection, payment["student_id"], "Payment confirmed",
        "We received " + details + ". Receipt: " + receipt_number,
    )
    notify_user(
        connection, payment["teacher_id"], "Payment received",
        user["full_name"] + " paid " + details + ". Receipt: " + receipt_number,
    )
    return {"status": "SUCCESS", "receipt_number": receipt_number}


@router.get("/payments")
def list_my_payments(
    user=Depends(get_current_student, scope="function"),
    connection=Depends(get_connection, scope="function"),
):
    """Receipts. They stay visible even after a teacher blocks the student."""
    return fetch_all(
        connection,
        """
        SELECT p.payment_id, p.amount, p.receipt_number, p.paid_at, p.gateway,
               p.gateway_payment_id, fd.period_month, t.institute_name,
               u.full_name AS teacher_name, s.full_name AS student_name
        FROM payments p
        INNER JOIN students s  ON s.student_id  = p.student_id
        INNER JOIN fee_dues fd ON fd.fee_due_id = p.fee_due_id
        INNER JOIN teachers t  ON t.teacher_id  = p.teacher_id
        INNER JOIN users    u  ON u.user_id     = t.teacher_id
        WHERE s.user_id = %s AND p.status = 'SUCCESS'
        ORDER BY p.paid_at DESC
        """,
        [user["user_id"]],
    )
