"""Authentication endpoints (local PBKDF2 + signed bearer tokens)."""

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.core.auth import (
    CurrentUser,
    SettingsDep,
    create_access_token,
    hash_password,
    verify_password,
)
from app.core.db import db_session, new_id, now_iso, row_to_dict
from app.services.demo_seed import DEMO_EMAIL

router = APIRouter(prefix="/auth", tags=["Auth"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: str = Field(default="en", pattern="^(en|hi)$")


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, settings: SettingsDep) -> dict:
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    uid = new_id()
    now = now_iso()
    with db_session(settings.db_path) as conn:
        if conn.execute("SELECT id FROM auth_users WHERE email = ?", (email,)).fetchone():
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        conn.execute(
            "INSERT INTO auth_users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 0, ?)",
            (uid, email, hash_password(payload.password), now),
        )
        conn.execute(
            """
            INSERT INTO profiles (id, full_name, preferred_language, onboarding_completed, created_at, updated_at)
            VALUES (?, ?, ?, 0, ?, ?)
            """,
            (uid, payload.full_name.strip(), payload.preferred_language, now, now),
        )
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (uid,)).fetchone())
    token = create_access_token(uid, email, settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": uid, "email": email, "is_demo": False, "profile": profile},
    }


@router.post("/login")
def login(payload: LoginRequest, settings: SettingsDep) -> dict:
    email = payload.email.strip().lower()
    with db_session(settings.db_path) as conn:
        user = row_to_dict(
            conn.execute("SELECT * FROM auth_users WHERE email = ?", (email,)).fetchone()
        )
        if not user or not verify_password(payload.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        profile = row_to_dict(
            conn.execute("SELECT * FROM profiles WHERE id = ?", (user["id"],)).fetchone()
        )
    token = create_access_token(user["id"], user["email"], settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "email": user["email"],
            "is_demo": bool(user["is_demo"]),
            "profile": profile,
        },
    }


@router.post("/demo-login")
def demo_login(settings: SettingsDep) -> dict:
    """Optional demo login — disabled by default unless ALLOW_DEMO_LOGIN=true."""
    if not settings.allow_demo_login:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo login is disabled. Please register or sign in with your farmer account.",
        )
    with db_session(settings.db_path) as conn:
        user = row_to_dict(
            conn.execute("SELECT id, email, is_demo FROM auth_users WHERE email = ?", (DEMO_EMAIL,)).fetchone()
        )
        if not user:
            raise HTTPException(status_code=503, detail="Demo account is not initialized.")
        profile = row_to_dict(
            conn.execute("SELECT * FROM profiles WHERE id = ?", (user["id"],)).fetchone()
        )
    token = create_access_token(user["id"], user["email"], settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "email": user["email"],
            "is_demo": True,
            "profile": profile,
        },
    }


@router.get("/me")
def get_me(user: CurrentUser) -> dict:
    return user
