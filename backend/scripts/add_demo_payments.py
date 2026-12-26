"""Adds sample students and payments, so the teacher dashboard is not empty.

It adds them to the practice login teacher@example.com. Run add_demo_data first.
Never use it on the live site. It refuses to run in production.
Run from the backend folder:  .venv\\Scripts\\python -m scripts.add_demo_payments
"""

import psycopg

from app import config
from app.common import calculate_commission

# name, phone, class, monthly fee, newest months that are still unpaid
SAMPLE_STUDENTS = [
    ("Arjun Roy", "9000000011", "Class 9", 1200, 0),
    ("Diya Ghosh", "9000000012", "Class 10", 1500, 0),
    ("Kabir Khan", "9000000013", "Class 10", 1500, 1),
    ("Priya Nair", "9000000014", "Class 11", 1800, 0),
    ("Rohan Gupta", "9000000015", "Class 12", 2000, 4),
    ("Sneha Paul", "9000000016", "Class 11", 1800, 2),
]
MONTHS = 6
COMMISSION_PERCENT = 2


def add_student(connection, teacher_id, name, phone, class_name, fee):
    row = connection.execute(
        """
        INSERT INTO students (teacher_id, full_name, phone, class_name, monthly_fee,
                              fee_due_day, billing_start_month, joined_on)
        SELECT %s, %s, %s, %s, %s, 5, start_day, start_day
        FROM (SELECT (DATE_TRUNC('month', CURRENT_DATE)
                      - %s * INTERVAL '1 month')::DATE AS start_day) AS first_month
        RETURNING student_id
        """,
        [teacher_id, name, phone, class_name, fee, MONTHS - 1],
    ).fetchone()
    return row[0]


def add_payment(connection, teacher_id, student_id, fee, status, days_after):
    """Pretend that somebody paid some days after the start of the month."""
    fee_due_id, amount, period_month = fee
    commission = calculate_commission(amount, COMMISSION_PERCENT)
    # LEAST stops a sample payment from being in the future.
    connection.execute(
        """
        INSERT INTO payments (fee_due_id, student_id, teacher_id, amount, commission_percent,
                              commission_amount, teacher_amount, gateway, gateway_order_id,
                              status, receipt_number, created_at, paid_at)
        SELECT %s, %s, %s, %s, %s, %s, %s, 'TEST', 'sample_order', %s,
               CASE WHEN %s = 'SUCCESS' THEN 'SAMPLE-' || %s END,
               paid_time,
               CASE WHEN %s = 'SUCCESS' THEN paid_time END
        FROM (SELECT LEAST(%s::TIMESTAMPTZ + %s * INTERVAL '1 day' + INTERVAL '10 hours',
                           NOW()) AS paid_time) AS t
        """,
        [
            fee_due_id, student_id, teacher_id, amount, COMMISSION_PERCENT, commission,
            amount - commission, status, status, fee_due_id, status, period_month, days_after,
        ],
    )
    if status == "SUCCESS":
        connection.execute(
            "UPDATE fee_dues SET status = 'PAID' WHERE fee_due_id = %s", [fee_due_id]
        )


def main():
    if config.APP_ENV == "production":
        raise SystemExit("Demo data is not allowed in production.")

    settings = "-c timezone=" + config.APP_TIMEZONE
    with psycopg.connect(config.DATABASE_URL, options=settings) as connection:
        teacher = connection.execute(
            "SELECT user_id FROM users WHERE email = 'teacher@example.com' AND role = 'TEACHER'"
        ).fetchone()
        if teacher is None:
            raise SystemExit("Run scripts.add_demo_data first.")
        teacher_id = teacher[0]

        found = connection.execute(
            "SELECT 1 FROM students WHERE teacher_id = %s AND phone = %s",
            [teacher_id, SAMPLE_STUDENTS[0][1]],
        ).fetchone()
        if found is not None:
            raise SystemExit("The sample payments already exist.")

        for number, sample in enumerate(SAMPLE_STUDENTS):
            name, phone, class_name, monthly_fee, unpaid_months = sample
            student_id = add_student(connection, teacher_id, name, phone, class_name, monthly_fee)
            connection.execute("SELECT generate_monthly_dues(%s)", [teacher_id])
            fees = connection.execute(
                """
                SELECT fee_due_id, amount, period_month
                FROM fee_dues WHERE student_id = %s ORDER BY period_month
                """,
                [student_id],
            ).fetchall()

            paid_months = len(fees) - unpaid_months
            for position, fee in enumerate(fees):
                if position < paid_months:
                    # Every fourth payment failed once and worked a day later.
                    if (position + number) % 4 == 0:
                        add_payment(connection, teacher_id, student_id, fee, "FAILED", number + 1)
                    add_payment(connection, teacher_id, student_id, fee, "SUCCESS", number + 2)
                elif position == len(fees) - 1:
                    add_payment(connection, teacher_id, student_id, fee, "FAILED", number + 3)

    print("Sample students and payments added for teacher@example.com")


if __name__ == "__main__":
    main()
