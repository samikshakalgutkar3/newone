import os
import hmac
import jwt

from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv
from pwdlib import PasswordHash

load_dotenv()

ADMIN_EMAIL = os.getenv("SENTRY_ADMIN_EMAIL")
ADMIN_PASSWORD = os.getenv("SENTRY_ADMIN_PASSWORD")
SECRET_KEY = os.getenv("SENTRY_SECRET_KEY")

if not ADMIN_EMAIL or not ADMIN_PASSWORD or not SECRET_KEY:
    raise RuntimeError("Missing SENTRY authentication settings in .env")

password_hash = PasswordHash.recommended()

# Hash the configured admin password
ADMIN_PASSWORD_HASH = password_hash.hash(ADMIN_PASSWORD)


def verify_admin(email: str, password: str):
    email_valid = hmac.compare_digest(
        email.strip().lower(),
        ADMIN_EMAIL.strip().lower()
    )

    password_valid = password_hash.verify(
        password,
        ADMIN_PASSWORD_HASH
    )

    return email_valid and password_valid


def create_access_token(email: str):
    expiry = datetime.now(timezone.utc) + timedelta(hours=2)

    payload = {
        "sub": email,
        "exp": expiry
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm="HS256"
    )