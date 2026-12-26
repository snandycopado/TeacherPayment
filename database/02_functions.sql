-- =====================================================================
-- 02_functions.sql : views and functions
-- =====================================================================
-- Notes for a SQL Server developer:
--   * CREATE OR REPLACE is the same idea as CREATE OR ALTER.
--   * PostgreSQL has procedures (run with CALL) and functions (run with
--     SELECT). We use FUNCTIONS because they can return a result easily,
--     and they always run inside the transaction of the caller. If anything
--     fails, everything is undone together.
--   * The body is written between $$ and $$. It is only a different kind of
--     quote, so that we can use normal ' quotes inside the body.
--   * Variables have no @ sign. We start parameters with p_ and variables
--     with v_ so they are not confused with column names.
--   * := sets a variable, like SET @x = ...
--   * RAISE EXCEPTION is like THROW or RAISERROR.
-- =====================================================================


-- ---------------------------------------------------------------------
-- pending_fees : every unpaid fee with the student and teacher details
-- Why a view: the teacher screen, the student screen and the dashboard all
-- need this same join, so we write it once.
-- Blocked students are left out because they cannot pay.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW pending_fees AS
SELECT
    fd.fee_due_id,
    fd.period_month,
    fd.amount,
    fd.due_date,
    -- A comparison gives TRUE or FALSE directly. No CASE is needed.
    (fd.due_date < CURRENT_DATE) AS is_overdue,
    s.student_id,
    s.user_id        AS student_user_id,
    s.full_name      AS student_name,
    s.phone,
    s.class_name,
    s.teacher_id,
    u.full_name      AS teacher_name,
    t.institute_name,
    t.approval_status AS teacher_status
FROM fee_dues fd
INNER JOIN students s ON s.student_id = fd.student_id
INNER JOIN teachers t ON t.teacher_id = s.teacher_id
INNER JOIN users    u ON u.user_id    = t.teacher_id
WHERE fd.status = 'PENDING'
  AND s.status  = 'ACTIVE';


-- ---------------------------------------------------------------------
-- generate_monthly_dues : creates the missing monthly fee rows
-- The app calls this before it shows fees. It is safe to call many times,
-- because a month that already exists is skipped.
-- If nobody opened the app for three months, all three are created.
-- Returns how many new rows were created.
-- Example:  SELECT generate_monthly_dues(5);
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_monthly_dues(p_teacher_id BIGINT)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_new_rows INTEGER;
BEGIN
    INSERT INTO fee_dues (student_id, period_month, amount, due_date)
    SELECT
        s.student_id,
        months.month_start::DATE,            -- ::DATE is a short CAST(... AS DATE)
        s.monthly_fee,
        -- Due on the chosen day of the month. A student who joined after that
        -- day gets their joining date, so a new student is never overdue.
        GREATEST(months.month_start::DATE + (s.fee_due_day - 1), s.joined_on)
    FROM students s
    -- generate_series makes one row for each month from start to now.
    -- LATERAL lets it use a column of "s". It works like CROSS APPLY.
    CROSS JOIN LATERAL generate_series(
        s.billing_start_month::TIMESTAMP,
        DATE_TRUNC('month', CURRENT_DATE)::TIMESTAMP,   -- 1st of this month
        INTERVAL '1 month'
    ) AS months (month_start)
    WHERE s.teacher_id  = p_teacher_id
      AND s.status      = 'ACTIVE'
      AND s.monthly_fee > 0
    ON CONFLICT (student_id, period_month) DO NOTHING;

    -- Same as SET @rows = @@ROWCOUNT
    GET DIAGNOSTICS v_new_rows = ROW_COUNT;
    RETURN v_new_rows;
END;
$$;


-- ---------------------------------------------------------------------
-- confirm_payment : records a successful payment
-- Changes the payment AND the fee together, so they can never disagree.
-- Call it only after the payment gateway has confirmed the money.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION confirm_payment(
    p_payment_id         BIGINT,
    p_gateway_payment_id VARCHAR
)
RETURNS VARCHAR          -- the receipt number
LANGUAGE plpgsql
AS $$
DECLARE
    v_payment        payments%ROWTYPE;   -- holds one whole row of "payments"
    v_fee            fee_dues%ROWTYPE;
    v_receipt_number VARCHAR(30);
BEGIN
    -- FOR UPDATE locks the row until our transaction ends, like UPDLOCK.
    -- A second click on "Pay" must wait here and then sees the new status.
    SELECT * INTO v_payment
    FROM payments
    WHERE payment_id = p_payment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found';
    END IF;

    -- Same confirmation received twice: return the receipt we already made.
    IF v_payment.status = 'SUCCESS' THEN
        RETURN v_payment.receipt_number;
    END IF;

    SELECT * INTO v_fee
    FROM fee_dues
    WHERE fee_due_id = v_payment.fee_due_id
    FOR UPDATE;

    IF v_fee.status <> 'PENDING' THEN
        RAISE EXCEPTION 'This fee is already paid or cancelled';
    END IF;

    -- The teacher may have changed the fee while the student was paying.
    IF v_fee.amount <> v_payment.amount THEN
        RAISE EXCEPTION 'The fee has changed. Please start again';
    END IF;

    -- Example: RCPT-2026-000001.  || joins text, like + in SQL Server.
    v_receipt_number := 'RCPT-' || TO_CHAR(CURRENT_DATE, 'YYYY') || '-'
                        || LPAD(NEXTVAL('receipt_number_seq')::TEXT, 6, '0');

    UPDATE payments
    SET status             = 'SUCCESS',
        gateway_payment_id = p_gateway_payment_id,
        receipt_number     = v_receipt_number,
        paid_at            = NOW()
    WHERE payment_id = p_payment_id;

    UPDATE fee_dues
    SET status = 'PAID'
    WHERE fee_due_id = v_payment.fee_due_id;

    RETURN v_receipt_number;
END;
$$;


-- ---------------------------------------------------------------------
-- payment_forecast : expected money for this month and the next months
--   This month   : real fee rows (paid + still pending)
--   Later months : monthly fee of every active student
-- It is an estimate. It assumes no student joins, leaves or changes fee.
-- Example:  SELECT * FROM payment_forecast(5, 6, 2.00);
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION payment_forecast(
    p_teacher_id         BIGINT,
    p_number_of_months   INTEGER,
    p_commission_percent NUMERIC
)
RETURNS TABLE (          -- like a table-valued function
    month_start         DATE,
    expected_amount     NUMERIC,
    expected_commission NUMERIC,
    teacher_receives    NUMERIC
)
LANGUAGE sql             -- a plain query, so no BEGIN / END is needed
STABLE                   -- promises that this function only reads data
AS $$
    -- WITH is a common table expression (CTE), the same as in SQL Server.
    WITH months AS (
        SELECT series.month_value::DATE AS month_start
        FROM generate_series(
            DATE_TRUNC('month', CURRENT_DATE)::TIMESTAMP,
            DATE_TRUNC('month', CURRENT_DATE)::TIMESTAMP
                + (p_number_of_months - 1) * INTERVAL '1 month',
            INTERVAL '1 month'
        ) AS series (month_value)
    ),
    fees AS (
        -- Part 1: this month, from real fee rows.
        -- For a paid fee we use the commission that was really charged.
        SELECT
            fd.period_month AS fee_month,
            fd.amount       AS fee_amount,
            COALESCE(p.commission_amount,
                     ROUND(fd.amount * p_commission_percent / 100, 2)) AS commission
        FROM fee_dues fd
        INNER JOIN students s ON s.student_id = fd.student_id
        LEFT  JOIN payments p ON p.fee_due_id = fd.fee_due_id AND p.status = 'SUCCESS'
        WHERE s.teacher_id    = p_teacher_id
          AND fd.period_month = DATE_TRUNC('month', CURRENT_DATE)::DATE
          AND (fd.status = 'PAID' OR (fd.status = 'PENDING' AND s.status = 'ACTIVE'))

        UNION ALL

        -- Part 2: later months, from the monthly fee of active students.
        SELECT
            m.month_start,
            s.monthly_fee,
            ROUND(s.monthly_fee * p_commission_percent / 100, 2)
        FROM months m
        INNER JOIN students s ON s.billing_start_month <= m.month_start
        WHERE s.teacher_id = p_teacher_id
          AND s.status     = 'ACTIVE'
          AND m.month_start > CURRENT_DATE
    )
    -- LEFT JOIN keeps a month even when it has no fees.
    -- COALESCE changes NULL to 0, like ISNULL.
    SELECT
        m.month_start,
        COALESCE(SUM(f.fee_amount), 0),
        COALESCE(SUM(f.commission), 0),
        COALESCE(SUM(f.fee_amount), 0) - COALESCE(SUM(f.commission), 0)
    FROM months m
    LEFT JOIN fees f ON f.fee_month = m.month_start
    GROUP BY m.month_start
    ORDER BY m.month_start;
$$;
