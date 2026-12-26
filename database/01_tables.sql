-- =====================================================================
-- 01_tables.sql : all tables of the Tuition Fee application
-- =====================================================================
-- Notes for a SQL Server developer:
--   SQL Server                      PostgreSQL (used below)
--   INT IDENTITY(1,1)               BIGINT GENERATED ALWAYS AS IDENTITY
--   NVARCHAR(100)                   VARCHAR(100)  (already stores Unicode)
--   NVARCHAR(MAX)                   TEXT
--   BIT                             BOOLEAN  (TRUE / FALSE)
--   DATETIMEOFFSET                  TIMESTAMPTZ
--   GETDATE()                       NOW()
--   CAST(GETDATE() AS DATE)         CURRENT_DATE
--   GO                              not needed, a semicolon ends each statement
--   [Name] or "Name"                use lower_case names, then no quotes needed
--
-- Notes for a Salesforce developer:
--   REFERENCES = a lookup / master-detail relationship to another table.
--   CHECK      = a small validation rule kept inside the database.
--
-- "IF NOT EXISTS" lets us run this file again without an error.
-- It does NOT change a table that already exists. To change one later,
-- write a new file with ALTER TABLE statements.
-- =====================================================================


-- ---------------------------------------------------------------------
-- users : one row for every person who can log in
-- Why one table: login works the same way for admin, teacher and student,
-- so we keep the login details once and use "role" to tell them apart.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    user_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name      VARCHAR(120) NOT NULL,
    email          VARCHAR(200) NOT NULL,
    phone          VARCHAR(20)  NOT NULL,
    -- We never store the real password, only a one-way hash of it.
    password_hash  TEXT         NOT NULL,
    role           VARCHAR(20)  NOT NULL CHECK (role IN ('ADMIN', 'TEACHER', 'STUDENT')),
    -- These two columns slow down somebody who is guessing passwords.
    failed_logins  INTEGER      NOT NULL DEFAULT 0,
    locked_until   TIMESTAMPTZ,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- PostgreSQL compares text case-sensitively (SQL Server usually does not).
-- An index on LOWER(email) stops "A@x.com" and "a@x.com" both registering.
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users (LOWER(email));


-- ---------------------------------------------------------------------
-- user_sessions : one row for every device that is logged in
-- Why in the database: we can log somebody out at once by deleting the row.
-- The browser and the future Android app both send the same token.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash  VARCHAR(64) PRIMARY KEY,   -- hash of the token, not the token
    -- ON DELETE CASCADE: deleting a user also deletes their sessions.
    user_id     BIGINT      NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ---------------------------------------------------------------------
-- teachers : extra details of a teacher (one-to-one with users)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS teachers (
    -- Same number as users.user_id, so it is a primary key and a foreign key.
    teacher_id          BIGINT PRIMARY KEY REFERENCES users (user_id),
    institute_name      VARCHAR(150) NOT NULL,
    subject             VARCHAR(150) NOT NULL DEFAULT '',
    -- A new teacher waits as PENDING until your team approves them.
    approval_status     VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
                        CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    approved_by         BIGINT REFERENCES users (user_id),
    approved_at         TIMESTAMPTZ,
    -- Students type this code to register under this teacher.
    join_code           VARCHAR(20)  NOT NULL UNIQUE,
    -- Values copied to a student who registers by themself.
    default_monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (default_monthly_fee >= 0),
    default_due_day     INTEGER      NOT NULL DEFAULT 5 CHECK (default_due_day BETWEEN 1 AND 28),
    -- NULL means "use the normal commission from app_settings".
    commission_percent  NUMERIC(5, 2) CHECK (commission_percent BETWEEN 0 AND 100)
);


-- ---------------------------------------------------------------------
-- students : one row for each student UNDER each teacher
-- Why: one person can study with two teachers. They have one login (users)
-- and two rows here. In Salesforce terms this is a junction object.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
    student_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id          BIGINT       NOT NULL REFERENCES teachers (teacher_id),
    -- NULL until a student added by the teacher creates their own login.
    user_id             BIGINT       REFERENCES users (user_id),
    full_name           VARCHAR(120) NOT NULL,
    email               VARCHAR(200) NOT NULL DEFAULT '',
    phone               VARCHAR(20)  NOT NULL,
    guardian_name       VARCHAR(120) NOT NULL DEFAULT '',
    class_name          VARCHAR(60)  NOT NULL DEFAULT '',
    monthly_fee         NUMERIC(10, 2) NOT NULL CHECK (monthly_fee >= 0),
    -- Only up to 28, because every month has a 28th.
    fee_due_day         INTEGER      NOT NULL CHECK (fee_due_day BETWEEN 1 AND 28),
    -- First month we charge for. Always stored as the 1st of the month.
    billing_start_month DATE         NOT NULL,
    -- DELETED keeps the row, so old payment records stay complete.
    status              VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE', 'BLOCKED', 'DELETED')),
    -- Private one-time code for a student who was added by the teacher.
    invite_code         VARCHAR(20)  UNIQUE,
    joined_on           DATE         NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX IF NOT EXISTS ix_students_teacher ON students (teacher_id, status);

-- A "partial" unique index checks only the rows that match the WHERE.
-- (SQL Server calls this a filtered index.)
-- Meaning: a person can be with the same teacher only once, but may
-- register again after the teacher deleted the old record.
CREATE UNIQUE INDEX IF NOT EXISTS ux_students_teacher_user
    ON students (teacher_id, user_id)
    WHERE status <> 'DELETED';


-- ---------------------------------------------------------------------
-- fee_dues : one row for each student for each month
-- The amount is copied from the student. If the fee changes later, the
-- old months keep the amount that was correct at that time.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fee_dues (
    fee_due_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id    BIGINT         NOT NULL REFERENCES students (student_id),
    period_month  DATE           NOT NULL,   -- always the 1st of the month
    amount        NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    due_date      DATE           NOT NULL,
    status        VARCHAR(20)    NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'PAID', 'CANCELLED')),
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    -- Stops us from charging the same student twice for one month.
    UNIQUE (student_id, period_month)
);


-- ---------------------------------------------------------------------
-- payments : every attempt to pay, successful or not
-- Commission is stored on the row, so changing the commission rate later
-- never changes the history.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
    payment_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fee_due_id          BIGINT         NOT NULL REFERENCES fee_dues (fee_due_id),
    student_id          BIGINT         NOT NULL REFERENCES students (student_id),
    teacher_id          BIGINT         NOT NULL REFERENCES teachers (teacher_id),
    amount              NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    commission_percent  NUMERIC(5, 2)  NOT NULL,
    commission_amount   NUMERIC(10, 2) NOT NULL,
    teacher_amount      NUMERIC(10, 2) NOT NULL,
    gateway             VARCHAR(30)    NOT NULL,   -- TEST for now
    gateway_order_id    VARCHAR(100)   NOT NULL,
    gateway_payment_id  VARCHAR(100),
    status              VARCHAR(20)    NOT NULL DEFAULT 'CREATED'
                        CHECK (status IN ('CREATED', 'SUCCESS', 'FAILED')),
    receipt_number      VARCHAR(30)    UNIQUE,
    created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    paid_at             TIMESTAMPTZ,
    -- The two parts must always add up to the full amount.
    CHECK (commission_amount + teacher_amount = amount)
);

CREATE INDEX IF NOT EXISTS ix_payments_teacher ON payments (teacher_id, status);
CREATE INDEX IF NOT EXISTS ix_payments_student ON payments (student_id, status);

-- Safety net: one fee can have many failed attempts but only ONE success.
CREATE UNIQUE INDEX IF NOT EXISTS ux_payments_one_success
    ON payments (fee_due_id)
    WHERE status = 'SUCCESS';

-- A sequence gives the next number each time, for receipt numbers.
CREATE SEQUENCE IF NOT EXISTS receipt_number_seq;


-- ---------------------------------------------------------------------
-- notifications : messages shown inside the app
-- A message to a teacher uses user_id. A message to a student uses
-- student_id, because the student may not have a login yet. They will see
-- it after they join.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
    notification_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          BIGINT       REFERENCES users (user_id),
    student_id       BIGINT       REFERENCES students (student_id),
    title            VARCHAR(150) NOT NULL,
    message          TEXT         NOT NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    read_at          TIMESTAMPTZ,              -- NULL means not read yet
    CHECK (user_id IS NOT NULL OR student_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications (user_id);
CREATE INDEX IF NOT EXISTS ix_notifications_student ON notifications (student_id);


-- ---------------------------------------------------------------------
-- app_settings : values the admin can change without changing code
-- (similar to a Custom Setting in Salesforce)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
    setting_name   VARCHAR(60)  PRIMARY KEY,
    setting_value  VARCHAR(200) NOT NULL
);

-- 2 percent is only a STARTING VALUE. Change it on the admin screen.
-- ON CONFLICT DO NOTHING = "if this row already exists, leave it alone".
-- In SQL Server you would write IF NOT EXISTS (SELECT ...) INSERT ...
INSERT INTO app_settings (setting_name, setting_value)
VALUES ('default_commission_percent', '2.00')
ON CONFLICT (setting_name) DO NOTHING;
