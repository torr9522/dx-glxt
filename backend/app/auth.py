import hashlib
import os
import secrets
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request, Response, status
from pwdlib import PasswordHash
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .database import SessionLocal
from .models import LoginSession, User


COOKIE_NAME = "lineatlas_session"
SESSION_DAYS = int(os.getenv("LINEATLAS_SESSION_DAYS", "7"))
COOKIE_SECURE = os.getenv("LINEATLAS_COOKIE_SECURE", "true").lower() == "true"
password_hash = PasswordHash.recommended()
login_attempts: dict[str, deque[datetime]] = defaultdict(deque)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=SESSION_DAYS * 86400,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
        path="/",
    )


def create_session(db: Session, user: User, response: Response) -> LoginSession:
    token = secrets.token_urlsafe(32)
    session = LoginSession(
        user_id=user.id,
        token_hash=hash_token(token),
        csrf_token=secrets.token_urlsafe(24),
        expires_at=datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    set_session_cookie(response, token)
    return session


def get_current_session(request: Request, db: Session = Depends(get_db)) -> LoginSession:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="未登录")
    session = db.scalar(select(LoginSession).where(LoginSession.token_hash == hash_token(token)))
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="登录已失效")
    expires = session.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires <= datetime.now(timezone.utc):
        db.delete(session)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="登录已过期")
    return session


def require_csrf(request: Request, session: LoginSession = Depends(get_current_session)) -> LoginSession:
    supplied = request.headers.get("X-CSRF-Token", "")
    if not supplied or not secrets.compare_digest(supplied, session.csrf_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF 校验失败")
    return session


def check_login_rate(client_ip: str) -> None:
    now = datetime.now(timezone.utc)
    attempts = login_attempts[client_ip]
    while attempts and attempts[0] < now - timedelta(minutes=15):
        attempts.popleft()
    if len(attempts) >= 8:
        raise HTTPException(status_code=429, detail="登录尝试过多，请稍后再试")


def record_failed_login(client_ip: str) -> None:
    login_attempts[client_ip].append(datetime.now(timezone.utc))


def clear_login_rate(client_ip: str) -> None:
    login_attempts.pop(client_ip, None)


def cleanup_sessions(db: Session) -> None:
    db.execute(delete(LoginSession).where(LoginSession.expires_at < datetime.now(timezone.utc)))
    db.commit()
