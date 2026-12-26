"""The data each API accepts. FastAPI checks it before our code runs.

If something is wrong (for example a short password) the caller gets an
error, and our function is not called at all.
"""

from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
PHONE_PATTERN = r"^\+?[0-9]{10,15}$"


class InputData(BaseModel):
    """Common rule for every class below: remove spaces around text."""

    model_config = ConfigDict(str_strip_whitespace=True)


class LoginInput(InputData):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class NewUserInput(InputData):
    """Fields that a teacher and a student both fill in."""

    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=200, pattern=EMAIL_PATTERN)
    phone: str = Field(pattern=PHONE_PATTERN)
    password: str = Field(min_length=8, max_length=200)


class TeacherRegisterInput(NewUserInput):
    institute_name: str = Field(min_length=2, max_length=150)
    subject: str = Field(default="", max_length=150)


class StudentRegisterInput(NewUserInput):
    code: str = Field(min_length=4, max_length=20)
    class_name: str = Field(default="", max_length=60)
    guardian_name: str = Field(default="", max_length=120)


class JoinInput(InputData):
    code: str = Field(min_length=4, max_length=20)


class StudentInput(InputData):
    """Used when a teacher edits a student."""

    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(default="", max_length=200)
    phone: str = Field(pattern=PHONE_PATTERN)
    guardian_name: str = Field(default="", max_length=120)
    class_name: str = Field(default="", max_length=60)
    # Decimal is exact. float would give small errors with money.
    monthly_fee: Decimal = Field(ge=0, le=1000000, decimal_places=2)
    fee_due_day: int = Field(ge=1, le=28)


class NewStudentInput(StudentInput):
    """Used when a teacher adds a student. Has one more field."""

    billing_start_month: date


class TeacherProfileInput(InputData):
    institute_name: str = Field(min_length=2, max_length=150)
    subject: str = Field(default="", max_length=150)
    default_monthly_fee: Decimal = Field(ge=0, le=1000000, decimal_places=2)
    default_due_day: int = Field(ge=1, le=28)


class ReminderInput(InputData):
    fee_due_ids: list[int] = Field(min_length=1, max_length=500)
    message: str = Field(default="", max_length=500)


class StartPaymentInput(InputData):
    fee_due_id: int


class FinishPaymentInput(InputData):
    gateway_payment_id: str = Field(max_length=100)
    gateway_signature: str = Field(max_length=300)


class TeacherStatusInput(InputData):
    status: str = Field(pattern="^(APPROVED|REJECTED|SUSPENDED)$")


class TeacherCommissionInput(InputData):
    # None (null) means "use the normal commission".
    commission_percent: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=2)


class SettingsInput(InputData):
    default_commission_percent: Decimal = Field(ge=0, le=100, decimal_places=2)
