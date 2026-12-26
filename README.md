# Tuition Fee Collection

Teachers register students and track fees. Students register themselves and pay.
Your team approves teachers and earns a commission on each payment.

**Payments are in TEST mode. No real money moves yet.**

## Folders

| Folder | What is inside |
|---|---|
| `database/` | The PostgreSQL tables and functions, with notes for a SQL Server developer |
| `backend/` | The Python API (FastAPI). The website and a future Android app both use it |
| `frontend/` | The React website |
| `deployment/` | A script that prepares a test server on AWS |
| `local-database/` | A practice PostgreSQL server for your computer. Not used on AWS |

## Start it on your computer

You need Python 3.12 or newer and Node.js 22 or newer. Open three PowerShell
windows in this folder and keep all three open.

**Window 1: database**

```powershell
cd local-database
npm install
npm start
```

**Window 2: backend**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.venv\Scripts\python -m scripts.setup_database
.venv\Scripts\python -m scripts.add_demo_data
.venv\Scripts\python -m scripts.add_demo_payments
.venv\Scripts\python -m uvicorn app.main:app --reload
```

**Window 3: website**

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The demo logins and their password are at the top
of `backend/scripts/add_demo_data.py`. Every API is listed at
http://localhost:8000/docs.

The next time you need only the last command of each window.

To use a PostgreSQL that you installed yourself, skip window 1 and change
`DATABASE_URL` in `backend/.env`. To look at the tables, connect pgAdmin
(like SQL Server Management Studio) to `localhost`, port `5433`, with the user
and password from `backend/.env.example`.

## Check these things

1. As the student: pay a fee, then open the receipt. Also try a failed payment.
2. As the teacher: add, edit, block and delete a student. Send a reminder.
3. As the admin: approve the waiting teacher and change the commission.
4. Log out, choose "Join with a code", and use the code from the teacher's Settings page.

Run the automated tests with the database running. They use their own
database, so your data is safe:

```powershell
cd backend
.venv\Scripts\python -m pytest
```

## How the rules work

- **Monthly fees** are created automatically when somebody opens a fee page. Missing months are added, and a month is never charged twice.
- **The first month** is charged in full, even if a student joins late in the month. A teacher can cancel a single fee.
- **Commission** is taken from the teacher's share. The student pays only the fee. The rate is saved with each payment, so a later change does not alter history.
- **Block** stops payments and new fees. After unblocking, the blocked months are not charged.
- **Delete** hides the student and cancels unpaid fees. Old payments stay in the records.
- **Privacy**: every teacher query is limited to that teacher's own students, and tests check this.

## Before real use

These are not done yet:

1. **Real payments.** Add the payment company in `backend/app/payment_gateway.py`, with a webhook, refunds, and payouts to teachers. The app refuses to start with `APP_ENV=production` while the gateway is `TEST`.
2. **Reminders outside the app.** Add email, SMS or WhatsApp in `backend/app/notifications.py`. Today a reminder is shown inside the app, or the teacher sends it with the WhatsApp link.
3. **Email check and "forgot password".** Both need an email service. Until then, reset a password with `python -m scripts.create_admin` and the user's email.
4. **Cash payments** cannot be recorded yet.
5. **Privacy policy and terms.** You store personal data of students, some of them children. Google Play also asks for a privacy policy and a way to delete an account.

## Put it on AWS

- Database: Amazon RDS for PostgreSQL. Run `python -m scripts.setup_database` once.
- Backend: `python -m uvicorn app.main:app --host 0.0.0.0 --port 8000` behind HTTPS. Set the values from `backend/.env.example` as environment variables, and put the database password in AWS Secrets Manager.
- Website: run `npm run build` in `frontend` with `VITE_API_URL` and `VITE_WEBSITE_URL` set in `.env.production`. Upload the `dist` folder. Send unknown addresses to `index.html`, or a page refresh will fail.
- Create your own admin with `python -m scripts.create_admin`. Do not add the demo data.

## Test server on AWS

One small Amazon Lightsail server can run everything for testing. Payments
stay in TEST mode, so use only made-up data there.

1. In Lightsail create an instance: Linux, "OS Only", Ubuntu 24.04, 1 GB memory.
2. In its Networking tab attach a static IP, then add a firewall rule for HTTPS (443).
3. Open "Connect using SSH" in the browser and run:

```bash
curl -fsSLO https://raw.githubusercontent.com/snandycopado/TeacherPayment/main/deployment/setup_test_server.sh
sudo bash setup_test_server.sh
```

At the end it shows the `https://` address and the demo password. Run the last
line again to install the newest code from GitHub. The data is kept.

To fill the teacher dashboard with sample payments, run this once on the server:

```bash
cd /opt/tuition/backend
sudo -u tuition .venv/bin/python -m scripts.add_demo_payments
```

## Android app later

The layout is made for phones first, and login uses a token instead of a
cookie, so the same website can be wrapped with Capacitor and sent to Google
Play later.
