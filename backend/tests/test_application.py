"""Tests of the important rules. Run:  .venv\\Scripts\\python -m pytest"""

import itertools
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from app import config

counter = itertools.count(1)


# --------------------------------------------------------- helper functions

def login_header(token):
    return {"Authorization": "Bearer " + token}


def admin_header(client):
    answer = client.post(
        "/api/auth/login", json={"email": "admin@test.com", "password": "password1"}
    )
    return login_header(answer.json()["token"])


def new_person():
    number = next(counter)
    return {
        "full_name": "Person " + str(number),
        "email": "person" + str(number) + "@test.com",
        "phone": "9" + str(number).zfill(9),
        "password": "password1",
    }


def create_teacher(client, fee="1500.00", approve=True):
    person = new_person()
    person["institute_name"] = "Class of " + person["full_name"]
    token = client.post("/api/auth/register-teacher", json=person).json()["token"]
    header = login_header(token)
    teacher_id = client.get("/api/auth/me", headers=header).json()["user_id"]
    if approve:
        client.post(
            f"/api/admin/teachers/{teacher_id}/status",
            json={"status": "APPROVED"}, headers=admin_header(client),
        )
        client.put(
            "/api/teacher/profile", headers=header,
            json={"institute_name": "My Class", "default_monthly_fee": fee, "default_due_day": 5},
        )
    return header, teacher_id


def get_join_code(client, teacher):
    return client.get("/api/teacher/profile", headers=teacher).json()["join_code"]


def register_student(client, code):
    person = new_person()
    person["code"] = code
    answer = client.post("/api/auth/register-student", json=person)
    assert answer.status_code == 200, answer.text
    return login_header(answer.json()["token"])


def add_student(client, teacher, fee="1000.00"):
    answer = client.post(
        "/api/teacher/students", headers=teacher,
        json={
            "full_name": "Added Student", "phone": "9876543210", "monthly_fee": fee,
            "fee_due_day": 5, "billing_start_month": date.today().isoformat(),
        },
    )
    assert answer.status_code == 200, answer.text
    return answer.json()


def start_payment(client, student):
    fee = client.get("/api/student/fees", headers=student).json()[0]
    return client.post(
        "/api/student/payments", headers=student, json={"fee_due_id": fee["fee_due_id"]}
    ).json()["payment_id"]


def finish_payment(client, student, payment_id, signature="TEST_SUCCESS"):
    return client.post(
        f"/api/student/payments/{payment_id}/finish", headers=student,
        json={"gateway_payment_id": "test_pay", "gateway_signature": signature},
    )


# -------------------------------------------------------------------- tests

def test_teacher_must_be_approved(client):
    teacher, teacher_id = create_teacher(client, approve=False)
    assert client.get("/api/teacher/overview", headers=teacher).status_code == 403

    client.post(
        f"/api/admin/teachers/{teacher_id}/status",
        json={"status": "APPROVED"}, headers=admin_header(client),
    )
    assert client.get("/api/teacher/overview", headers=teacher).status_code == 200


def test_code_of_unapproved_teacher_does_not_work(client, database):
    teacher, teacher_id = create_teacher(client, approve=False)
    code = database.execute(
        "SELECT join_code FROM teachers WHERE teacher_id = %s", [teacher_id]
    ).fetchone()[0]
    assert client.get("/api/auth/code/" + code).status_code == 404


def test_only_the_right_role_can_enter(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    assert client.get("/api/admin/teachers", headers=teacher).status_code == 403
    assert client.get("/api/admin/teachers", headers=student).status_code == 403
    assert client.get("/api/teacher/students", headers=student).status_code == 403
    assert client.get("/api/student/fees", headers=teacher).status_code == 403
    assert client.get("/api/teacher/students").status_code == 401


def test_student_registers_pays_and_gets_receipt(client):
    teacher, teacher_id = create_teacher(client, fee="1500.00")
    student = register_student(client, get_join_code(client, teacher))

    fees = client.get("/api/student/fees", headers=student).json()
    assert len(fees) == 1
    assert fees[0]["amount"] == 1500
    assert fees[0]["is_overdue"] is False

    result = finish_payment(client, student, start_payment(client, student)).json()
    assert result["status"] == "SUCCESS"
    assert result["receipt_number"].startswith("RCPT-")

    assert client.get("/api/student/fees", headers=student).json() == []
    assert client.get("/api/teacher/pending-fees", headers=teacher).json() == []

    # Commission is 2 percent: 30 for us, 1470 for the teacher.
    payment = client.get("/api/teacher/payments", headers=teacher).json()[0]
    assert payment["commission_amount"] == 30
    assert payment["teacher_amount"] == 1470

    # Both people get a notification.
    assert len(client.get("/api/notifications", headers=student).json()) == 1
    assert "paid" in client.get("/api/notifications", headers=teacher).json()[0]["message"]


def test_failed_payment_keeps_the_fee_pending(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    payment_id = start_payment(client, student)

    assert finish_payment(client, student, payment_id, "WRONG").json()["status"] == "FAILED"
    # A failed payment cannot be changed to success afterwards.
    assert finish_payment(client, student, payment_id).json()["status"] == "FAILED"
    assert len(client.get("/api/student/fees", headers=student).json()) == 1


def test_one_fee_cannot_be_paid_twice(client, database):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    payment_ids = [start_payment(client, student) for number in range(4)]

    # Finish all four at the same moment.
    with ThreadPoolExecutor(4) as workers:
        jobs = [workers.submit(finish_payment, client, student, item) for item in payment_ids]
        codes = sorted(job.result().status_code for job in jobs)
    assert codes == [200, 409, 409, 409]

    success_count = database.execute(
        "SELECT COUNT(*) FROM payments WHERE teacher_id = %s AND status = 'SUCCESS'", [teacher_id]
    ).fetchone()[0]
    assert success_count == 1


def test_teacher_cannot_touch_students_of_another_teacher(client):
    teacher_a, id_a = create_teacher(client)
    teacher_b, id_b = create_teacher(client)
    student_id = add_student(client, teacher_a)["student_id"]
    fee_id = client.get("/api/teacher/pending-fees", headers=teacher_a).json()[0]["fee_due_id"]

    assert client.get("/api/teacher/students", headers=teacher_b).json() == []
    assert client.get("/api/teacher/pending-fees", headers=teacher_b).json() == []
    base = f"/api/teacher/students/{student_id}"
    details = {"full_name": "Hacked", "phone": "9876543210", "monthly_fee": 1, "fee_due_day": 5}
    assert client.put(base, headers=teacher_b, json=details).status_code == 404
    assert client.post(base + "/block", headers=teacher_b).status_code == 404
    assert client.delete(base, headers=teacher_b).status_code == 404
    assert client.post(f"/api/teacher/fees/{fee_id}/cancel", headers=teacher_b).status_code == 404
    answer = client.post("/api/teacher/reminders", headers=teacher_b, json={"fee_due_ids": [fee_id]})
    assert answer.json()["sent"] == 0


def test_student_cannot_pay_the_fee_of_another_student(client):
    teacher, teacher_id = create_teacher(client)
    code = get_join_code(client, teacher)
    student_a = register_student(client, code)
    student_b = register_student(client, code)
    fee_id = client.get("/api/student/fees", headers=student_a).json()[0]["fee_due_id"]

    answer = client.post("/api/student/payments", headers=student_b, json={"fee_due_id": fee_id})
    assert answer.status_code == 404
    payment_id = start_payment(client, student_a)
    assert finish_payment(client, student_b, payment_id).status_code == 404


def test_invite_code_connects_the_login_and_works_once(client):
    teacher, teacher_id = create_teacher(client)
    added = add_student(client, teacher, fee="1000.00")
    fee_id = client.get("/api/teacher/pending-fees", headers=teacher).json()[0]["fee_due_id"]
    # A reminder sent before the student has a login must not get lost.
    client.post("/api/teacher/reminders", headers=teacher, json={"fee_due_ids": [fee_id]})

    student = register_student(client, added["invite_code"])
    assert client.get("/api/student/fees", headers=student).json()[0]["amount"] == 1000
    assert client.get("/api/notifications", headers=student).json()[0]["title"] == "Fee reminder"
    assert client.get("/api/auth/code/" + added["invite_code"]).status_code == 404
    assert len(client.get("/api/teacher/students", headers=teacher).json()) == 1


def test_wrong_code_does_not_leave_a_half_registered_user(client):
    person = new_person()
    person["code"] = "TWRONG"
    assert client.post("/api/auth/register-student", json=person).status_code == 404
    answer = client.post("/api/auth/login", json=person)
    assert answer.status_code == 401


def test_blocked_student_cannot_pay_and_is_not_charged_for_blocked_months(client, database):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    payment_id = start_payment(client, student)
    student_id = client.get("/api/teacher/students", headers=teacher).json()[0]["student_id"]
    base = f"/api/teacher/students/{student_id}"

    client.post(base + "/block", headers=teacher)
    assert client.get("/api/student/fees", headers=student).json() == []
    assert finish_payment(client, student, payment_id).status_code == 409

    # Pretend that the student started, and was blocked, four months ago.
    database.execute("DELETE FROM payments WHERE student_id = %s", [student_id])
    database.execute("DELETE FROM fee_dues WHERE student_id = %s", [student_id])
    database.execute(
        "UPDATE students SET billing_start_month = billing_start_month - INTERVAL '4 months' "
        "WHERE student_id = %s", [student_id],
    )
    client.post(base + "/unblock", headers=teacher)
    assert len(client.get("/api/student/fees", headers=student).json()) == 1


def test_deleted_student_keeps_payment_history(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    finish_payment(client, student, start_payment(client, student))
    student_id = client.get("/api/teacher/students", headers=teacher).json()[0]["student_id"]

    client.delete(f"/api/teacher/students/{student_id}", headers=teacher)
    assert client.get("/api/teacher/students", headers=teacher).json() == []
    assert len(client.get("/api/teacher/payments", headers=teacher).json()) == 1
    assert len(client.get("/api/student/payments", headers=student).json()) == 1


def test_missing_months_are_created_once(client, database):
    teacher, teacher_id = create_teacher(client)
    student_id = add_student(client, teacher)["student_id"]
    database.execute(
        "UPDATE students SET billing_start_month = billing_start_month - INTERVAL '2 months', "
        "joined_on = joined_on - 70 WHERE student_id = %s", [student_id],
    )
    client.get("/api/teacher/pending-fees", headers=teacher)
    fees = client.get("/api/teacher/pending-fees", headers=teacher).json()
    assert len(fees) == 3
    assert fees[0]["is_overdue"] is True


def test_fee_change_and_open_payment(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    payment_id = start_payment(client, student)
    row = client.get("/api/teacher/students", headers=teacher).json()[0]
    row["monthly_fee"] = 1800
    answer = client.put(f"/api/teacher/students/{row['student_id']}", headers=teacher, json=row)
    assert answer.status_code == 200, answer.text

    assert client.get("/api/student/fees", headers=student).json()[0]["amount"] == 1800
    # The payment screen still had the old amount.
    assert finish_payment(client, student, payment_id).status_code == 409


def test_forecast(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))  # pays 1500
    add_student(client, teacher, fee="1000.00")
    finish_payment(client, student, start_payment(client, student))

    overview = client.get("/api/teacher/overview", headers=teacher).json()
    assert overview["received"]["received_amount"] == 1500
    assert overview["pending"]["pending_amount"] == 1000
    assert len(overview["forecast"]) == 6
    for month in overview["forecast"]:
        assert month["expected_amount"] == 2500
        assert month["expected_commission"] == 50
        assert month["teacher_receives"] == 2450


def test_special_commission_of_one_teacher(client):
    teacher, teacher_id = create_teacher(client, fee="999.99")
    client.put(
        f"/api/admin/teachers/{teacher_id}/commission",
        json={"commission_percent": 3.5}, headers=admin_header(client),
    )
    student = register_student(client, get_join_code(client, teacher))
    finish_payment(client, student, start_payment(client, student))
    payment = client.get("/api/teacher/payments", headers=teacher).json()[0]
    assert payment["commission_amount"] == 35.0
    assert payment["teacher_amount"] == 964.99


def test_one_student_with_two_teachers(client):
    teacher_a, id_a = create_teacher(client)
    teacher_b, id_b = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher_a))
    code_b = get_join_code(client, teacher_b)
    assert client.post("/api/student/classes", headers=student, json={"code": code_b}).status_code == 200
    assert client.post("/api/student/classes", headers=student, json={"code": code_b}).status_code == 409
    assert len(client.get("/api/student/fees", headers=student).json()) == 2


def test_suspended_teacher_cannot_collect(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    client.post(
        f"/api/admin/teachers/{teacher_id}/status",
        json={"status": "SUSPENDED"}, headers=admin_header(client),
    )
    assert client.get("/api/student/fees", headers=student).json() == []
    assert client.get("/api/teacher/students", headers=teacher).status_code == 403


def test_login_is_locked_after_many_wrong_passwords(client):
    person = new_person()
    person["institute_name"] = "Lock Test"
    client.post("/api/auth/register-teacher", json=person)
    wrong = {"email": person["email"], "password": "not-correct"}
    for number in range(10):
        assert client.post("/api/auth/login", json=wrong).status_code == 401
    right = {"email": person["email"], "password": person["password"]}
    assert client.post("/api/auth/login", json=right).status_code == 429


def test_logout_ends_the_session(client):
    teacher, teacher_id = create_teacher(client)
    client.post("/api/auth/logout", headers=teacher)
    assert client.get("/api/auth/me", headers=teacher).status_code == 401


def test_same_email_with_capital_letters_is_refused(client):
    person = new_person()
    person["institute_name"] = "First"
    assert client.post("/api/auth/register-teacher", json=person).status_code == 200
    person["email"] = person["email"].upper()
    assert client.post("/api/auth/register-teacher", json=person).status_code == 409


def test_test_gateway_is_refused_in_production(monkeypatch):
    monkeypatch.setattr(config, "APP_ENV", "production")
    try:
        config.check_settings()
        stopped = False
    except RuntimeError:
        stopped = True
    assert stopped


# --------------------------------------------------------------- dashboard

def get_calendar(client, teacher, month):
    return client.get("/api/teacher/calendar", headers=teacher, params={"month": month.isoformat()})


def test_dashboard_counts_only_active_students(client):
    teacher, teacher_id = create_teacher(client)
    add_student(client, teacher)
    blocked = add_student(client, teacher)
    deleted = add_student(client, teacher)
    client.post(f"/api/teacher/students/{blocked['student_id']}/block", headers=teacher)
    client.delete(f"/api/teacher/students/{deleted['student_id']}", headers=teacher)

    overview = client.get("/api/teacher/overview", headers=teacher).json()
    assert overview["active_students"] == 1
    assert overview["blocked_students"] == 1
    assert overview["new_students"] == 1


def test_calendar_shows_received_and_pending(client):
    teacher, teacher_id = create_teacher(client, fee="1500.00")
    student = register_student(client, get_join_code(client, teacher))
    today = date.today()

    before = get_calendar(client, teacher, today).json()
    assert before["received"] == []
    assert len(before["pending"]) == 1

    finish_payment(client, student, start_payment(client, student))
    after = get_calendar(client, teacher, today).json()
    assert after["pending"] == []
    assert after["received"][0]["amount"] == 1500
    assert after["received"][0]["day"] == after["today"]

    overview = client.get("/api/teacher/overview", headers=teacher).json()
    assert len(overview["history"]) == 6
    assert overview["history"][-1]["received_amount"] == 1500
    assert overview["this_month"]["paid_amount"] == 1500


def test_calendar_refuses_a_wrong_month(client):
    teacher, teacher_id = create_teacher(client)
    assert get_calendar(client, teacher, date(9999, 12, 1)).status_code == 422
    assert client.get("/api/teacher/calendar", headers=teacher).status_code == 422


def test_failed_payment_history(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    finish_payment(client, student, start_payment(client, student), signature="TEST_FAILURE")

    failed = client.get("/api/teacher/failed-payments", headers=teacher).json()
    assert len(failed) == 1
    assert failed[0]["fee_status"] == "PENDING"

    # The student tries again and it works.
    finish_payment(client, student, start_payment(client, student))
    failed = client.get("/api/teacher/failed-payments", headers=teacher).json()
    assert len(failed) == 1
    assert failed[0]["fee_status"] == "PAID"


def test_long_pending_starts_after_30_days(client, database):
    teacher, teacher_id = create_teacher(client)
    student_id = add_student(client, teacher)["student_id"]
    for days_late, expected in [(29, 0), (30, 1)]:
        database.execute(
            "UPDATE fee_dues SET due_date = CURRENT_DATE - %s::INTEGER WHERE student_id = %s",
            [days_late, student_id],
        )
        overview = client.get("/api/teacher/overview", headers=teacher).json()
        assert len(overview["long_pending"]) == expected
    assert overview["long_pending"][0]["days_late"] == 30


def test_dashboard_hides_the_data_of_another_teacher(client):
    teacher, teacher_id = create_teacher(client)
    student = register_student(client, get_join_code(client, teacher))
    finish_payment(client, student, start_payment(client, student), signature="TEST_FAILURE")

    other, other_id = create_teacher(client)
    calendar = get_calendar(client, other, date.today()).json()
    assert calendar["received"] == [] and calendar["pending"] == []
    assert client.get("/api/teacher/failed-payments", headers=other).json() == []
    assert client.get("/api/teacher/overview", headers=other).json()["active_students"] == 0
    assert get_calendar(client, student, date.today()).status_code == 403
