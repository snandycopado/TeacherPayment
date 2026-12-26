"""Reads all settings from the .env file, in one place."""

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_FOLDER = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_FOLDER / ".env")

APP_ENV = os.getenv("APP_ENV", "development")
DATABASE_URL = os.getenv("DATABASE_URL", "")
APP_TIMEZONE = os.getenv("APP_TIMEZONE", "Asia/Kolkata")
FRONTEND_ORIGINS = os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
PAYMENT_GATEWAY = os.getenv("PAYMENT_GATEWAY", "TEST")

# How long a login stays valid.
SESSION_DAYS = 30


def check_settings():
    """Stop the application early if an important setting is wrong."""
    if DATABASE_URL == "":
        raise RuntimeError("DATABASE_URL is missing. Copy .env.example to .env first.")

    # Without this check, students could "pay" on the live site for free.
    if APP_ENV == "production" and PAYMENT_GATEWAY == "TEST":
        raise RuntimeError("The TEST payment gateway is not allowed in production.")
