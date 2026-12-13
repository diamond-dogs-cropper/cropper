"""Регистрация, вход и выход организатора."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Cookie, Response

from app.api.deps import SESSION_COOKIE, CurrentUser, DbSession
from app.config import settings
from app.schemas.auth import Credentials, PasswordForgot, PasswordReset, UserOut
from app.services import auth, reset_mail

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", status_code=201)
def register(body: Credentials, db: DbSession, response: Response) -> UserOut:
    """Создаёт аккаунт и сразу открывает сессию."""
    user = auth.register(db, body.email, body.password)
    set_session_cookie(response, auth.start_session(db, user))
    return UserOut.model_validate(user)


@router.post("/login")
def login(body: Credentials, db: DbSession, response: Response) -> UserOut:
    """Проверяет почту и пароль и открывает сессию."""
    user = auth.authenticate(db, body.email, body.password)
    set_session_cookie(response, auth.start_session(db, user))
    return UserOut.model_validate(user)


@router.post("/logout", status_code=204)
def logout(
    db: DbSession, response: Response, session: Annotated[str | None, Cookie()] = None
) -> None:
    """Закрывает сессию и удаляет cookie."""
    if session:
        auth.end_session(db, session)
    response.delete_cookie(SESSION_COOKIE, path="/")


@router.post("/forgot-password", status_code=204)
def forgot_password(body: PasswordForgot, db: DbSession, background: BackgroundTasks) -> None:
    """Шлёт ссылку для сброса; ответ одинаковый, есть такая почта или нет."""
    reset = auth.start_reset(db, body.email)
    if reset:
        background.add_task(reset_mail.send_reset, *reset)


@router.post("/reset-password")
def reset_password(body: PasswordReset, db: DbSession, response: Response) -> UserOut:
    """Меняет пароль по ссылке из письма, закрывает старые сессии и открывает новую."""
    user = auth.reset_password(db, body.token, body.password)
    set_session_cookie(response, auth.start_session(db, user))
    return UserOut.model_validate(user)


@router.get("/me")
def me(user: CurrentUser) -> UserOut:
    """Возвращает организатора текущей сессии."""
    return UserOut.model_validate(user)


def set_session_cookie(response: Response, token: str) -> None:
    """Кладёт токен сессии в httpOnly-cookie."""
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.session_lifetime_days * 24 * 60 * 60,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.session_cookie_secure,
    )
