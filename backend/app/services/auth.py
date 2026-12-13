"""Пароли и сессии организаторов."""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.errors import AppError
from app.models import PasswordReset, User, UserSession

password_hasher = PasswordHasher()
RESET_LIFETIME = timedelta(hours=1)


def register(db: Session, email: str, password: str) -> User:
    """Создаёт организатора; занятая почта даёт ошибку 409."""
    user = User(email=email.lower(), password_hash=password_hasher.hash(password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise AppError(409, "email_taken", "Пользователь с такой почтой уже есть") from error
    return user


def authenticate(db: Session, email: str, password: str) -> User:
    """Находит организатора по почте и паролю, иначе ошибка 401."""
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None or not password_matches(user.password_hash, password):
        raise AppError(401, "invalid_credentials", "Неверная почта или пароль")
    return user


def password_matches(password_hash: str, password: str) -> bool:
    """Сверяет пароль с хешем Argon2."""
    try:
        return password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def start_session(db: Session, user: User) -> str:
    """Открывает сессию, попутно удаляя истёкшие, и возвращает токен."""
    now = datetime.now(UTC)
    db.execute(delete(UserSession).where(UserSession.expires_at <= now))
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=settings.session_lifetime_days)
    db.add(UserSession(token_hash=hash_token(token), user_id=user.id, expires_at=expires_at))
    db.commit()
    return token


def end_session(db: Session, token: str) -> None:
    """Удаляет сессию по токену."""
    db.execute(delete(UserSession).where(UserSession.token_hash == hash_token(token)))
    db.commit()


def find_user(db: Session, token: str) -> User | None:
    """Организатор по токену или None, если сессии нет или она истекла."""
    session = db.get(UserSession, hash_token(token))
    if session is None or session.expires_at <= datetime.now(UTC):
        return None
    return session.user


def start_reset(db: Session, email: str) -> tuple[str, str] | None:
    """Создаёт одноразовую ссылку на час и возвращает почту и токен; нет такой почты — None."""
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        return None
    now = datetime.now(UTC)
    db.execute(
        delete(PasswordReset).where(
            (PasswordReset.expires_at <= now) | (PasswordReset.user_id == user.id)
        )
    )
    token = secrets.token_urlsafe(32)
    db.add(
        PasswordReset(
            token_hash=hash_token(token), user_id=user.id, expires_at=now + RESET_LIFETIME
        )
    )
    db.commit()
    return user.email, token


def reset_password(db: Session, token: str, password: str) -> User:
    """Меняет пароль по токену и закрывает все сессии; плохой токен даёт ошибку 400."""
    reset = db.get(PasswordReset, hash_token(token))
    if reset is None or reset.expires_at <= datetime.now(UTC):
        raise AppError(400, "invalid_reset_token", "Ссылка устарела или уже использована")
    user = reset.user
    user.password_hash = password_hasher.hash(password)
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    db.commit()
    return user


# в базе только хеш: утечка таблицы не даёт рабочих сессий
def hash_token(token: str) -> str:
    """SHA-256 токена: в базе хранится только он."""
    return hashlib.sha256(token.encode()).hexdigest()
