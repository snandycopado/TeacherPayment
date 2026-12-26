"""Small functions that are used by more than one route file."""

from decimal import ROUND_HALF_UP, Decimal

from app.database import fetch_one


def get_commission_percent(connection, teacher_id):
    """Use the teacher's own commission, or the normal one if they have none."""
    row = fetch_one(
        connection,
        """
        SELECT COALESCE(
            t.commission_percent,
            (SELECT setting_value::NUMERIC
             FROM app_settings
             WHERE setting_name = 'default_commission_percent')
        ) AS commission_percent
        FROM teachers t
        WHERE t.teacher_id = %s
        """,
        [teacher_id],
    )
    return row["commission_percent"]


def calculate_commission(amount, commission_percent):
    """Example: 1500.00 at 2 percent gives 30.00"""
    commission = amount * commission_percent / Decimal("100")
    return commission.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def generate_monthly_dues(connection, teacher_id):
    """Create fee rows for new months. See database/02_functions.sql."""
    fetch_one(connection, "SELECT generate_monthly_dues(%s)", [teacher_id])


def format_money(amount):
    """1500 becomes 'Rs 1,500.00'"""
    return "Rs " + format(amount, ",.2f")


def format_month(month_date):
    """2026-12-01 becomes 'December 2026'"""
    return month_date.strftime("%B %Y")
