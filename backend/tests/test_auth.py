"""Регистрация, вход, выход, сессии и сброс пароля."""

import logging
import re
import smtplib
from datetime import UTC, datetime, timedelta
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.config import settings
from app.db.session import session_factory
from app.main import app
from app.models import PasswordReset, UserSession
from tests.fakes import FakeMailServer
from tests.helpers import ORGANIZER, PASSWORD, register

NEW_PASSWORD = "battery-staple"


def sessions_count() -> int:
    """Сколько сессий лежит в базе."""
    with session_factory() as db:
        return db.scalar(select(func.count()).select_from(UserSession)) or 0


def expire_sessions() -> None:
    """Делает все сессии истёкшими."""
    with session_factory() as db:
        db.execute(update(UserSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        db.commit()


def reset_token(mail_server: FakeMailServer) -> str:
    """Токен из последнего письма со ссылкой на сброс пароля."""
    text = mail_server.outbox[-1].get_body(("plain",))
    assert text is not None
    found = re.search(r"/reset-password/(\S+)", str(text.get_content()))
    assert found is not None
    return found.group(1)


def test_register_opens_session(api: TestClient) -> None:
    """Регистрация создаёт организатора, хранит почту в нижнем регистре и сразу впускает."""
    response = api.post(
        "/api/auth/register", json={"email": "New@Example.com", "password": PASSWORD}
    )

    assert response.status_code == HTTPStatus.CREATED
    assert response.json()["email"] == "new@example.com"
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("session=")
    assert "HttpOnly" in cookie
    assert "Max-Age=2592000" in cookie
    assert "Path=/" in cookie
    assert "samesite=lax" in cookie.lower()
    assert "secure" not in cookie.lower()
    assert api.get("/api/auth/me").json() == response.json()


def test_register_taken_email(api: TestClient) -> None:
    """Занятая почта в любом регистре даёт 409."""
    register(api, ORGANIZER)

    response = api.post(
        "/api/auth/register", json={"email": ORGANIZER.upper(), "password": PASSWORD}
    )

    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json() == {
        "code": "email_taken",
        "message": "Пользователь с такой почтой уже есть",
    }


def test_register_validates_fields(api: TestClient) -> None:
    """Неверная почта и короткий пароль перечисляются в деталях ошибки."""
    response = api.post("/api/auth/register", json={"email": "not-an-email", "password": "short"})

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    body = response.json()
    assert body["code"] == "validation_error"
    assert body["message"] == "Некорректные данные запроса"
    assert [item["field"] for item in body["details"]] == ["body.email", "body.password"]


def test_login(api: TestClient) -> None:
    """Вход по почте в любом регистре открывает новую сессию."""
    register(api, ORGANIZER)
    api.cookies.clear()

    response = api.post("/api/auth/login", json={"email": ORGANIZER.upper(), "password": PASSWORD})

    assert response.status_code == HTTPStatus.OK
    assert response.json()["email"] == ORGANIZER
    assert api.get("/api/auth/me").status_code == HTTPStatus.OK
    assert sessions_count() == 2


@pytest.mark.parametrize(
    ("email", "password"),
    [(ORGANIZER, "wrong-password"), ("nobody@example.com", PASSWORD)],
)
def test_login_rejects_wrong_credentials(api: TestClient, email: str, password: str) -> None:
    """Неверный пароль и неизвестная почта дают одинаковую ошибку 401."""
    register(api, ORGANIZER)

    response = api.post("/api/auth/login", json={"email": email, "password": password})

    assert response.status_code == HTTPStatus.UNAUTHORIZED
    assert response.json()["code"] == "invalid_credentials"


def test_new_session_removes_expired(api: TestClient) -> None:
    """Новая сессия попутно удаляет истёкшие."""
    register(api, ORGANIZER)
    expire_sessions()

    api.post("/api/auth/login", json={"email": ORGANIZER, "password": PASSWORD})

    assert sessions_count() == 1


def test_logout(organizer: TestClient) -> None:
    """Выход удаляет сессию и cookie."""
    response = organizer.post("/api/auth/logout")

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert 'session=""' in response.headers["set-cookie"]
    assert sessions_count() == 0
    assert organizer.get("/api/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_logout_without_session(api: TestClient) -> None:
    """Выход без сессии тоже успешен."""
    assert api.post("/api/auth/logout").status_code == HTTPStatus.NO_CONTENT


def test_me_requires_session(api: TestClient) -> None:
    """Без cookie кабинет отвечает 401."""
    response = api.get("/api/auth/me")

    assert response.status_code == HTTPStatus.UNAUTHORIZED
    assert response.json() == {"code": "not_authenticated", "message": "Нужно войти в кабинет"}


def test_me_rejects_unknown_session(api: TestClient) -> None:
    """Выдуманный токен сессии не пускает в кабинет."""
    api.cookies.set("session", "made-up-token")

    assert api.get("/api/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_me_rejects_expired_session(organizer: TestClient) -> None:
    """Истёкшая сессия не пускает в кабинет."""
    expire_sessions()

    assert organizer.get("/api/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_session_cookie_secure_flag(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """С SESSION_COOKIE_SECURE cookie уходит только по HTTPS."""
    monkeypatch.setattr(settings, "session_cookie_secure", True)

    response = api.post("/api/auth/register", json={"email": ORGANIZER, "password": PASSWORD})

    assert "secure" in response.headers["set-cookie"].lower()


def test_forgot_password_sends_link(api: TestClient, mail_server: FakeMailServer) -> None:
    """Для известной почты уходит письмо с одноразовой ссылкой."""
    register(api, ORGANIZER)

    response = api.post("/api/auth/forgot-password", json={"email": ORGANIZER.upper()})

    assert response.status_code == HTTPStatus.NO_CONTENT
    message = mail_server.outbox[-1]
    assert message["To"] == ORGANIZER
    assert message["Subject"] == "Сброс пароля"
    assert mail_server.address == ("smtp.test", 2465)
    assert mail_server.credentials == ("resend", "test")
    html = message.get_body(("html",))
    assert html is not None
    assert f"https://cropper.test/reset-password/{reset_token(mail_server)}" in str(
        html.get_content()
    )


def test_forgot_password_unknown_email(api: TestClient, mail_server: FakeMailServer) -> None:
    """Для неизвестной почты ответ тот же, но письма нет."""
    response = api.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert mail_server.outbox == []


def test_forgot_password_mail_failure_is_logged(
    api: TestClient, mail_server: FakeMailServer, caplog: pytest.LogCaptureFixture
) -> None:
    """Сбой почты не ломает ответ, а пишется в лог."""
    register(api, ORGANIZER)
    mail_server.error = smtplib.SMTPAuthenticationError(535, b"bad key")

    with caplog.at_level(logging.WARNING):
        response = api.post("/api/auth/forgot-password", json={"email": ORGANIZER})

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert "Reset email not sent: Не удалось отправить письмо" in caplog.text


def test_reset_password(api: TestClient, mail_server: FakeMailServer) -> None:
    """Сброс меняет пароль, закрывает все старые сессии и впускает с новой."""
    register(api, ORGANIZER)
    with TestClient(app) as other_device:
        other_device.post("/api/auth/login", json={"email": ORGANIZER, "password": PASSWORD})
        api.post("/api/auth/forgot-password", json={"email": ORGANIZER})
        api.cookies.clear()

        response = api.post(
            "/api/auth/reset-password",
            json={"token": reset_token(mail_server), "password": NEW_PASSWORD},
        )

        assert response.status_code == HTTPStatus.OK
        assert response.json()["email"] == ORGANIZER
        assert api.get("/api/auth/me").status_code == HTTPStatus.OK
        assert other_device.get("/api/auth/me").status_code == HTTPStatus.UNAUTHORIZED
    old = api.post("/api/auth/login", json={"email": ORGANIZER, "password": PASSWORD})
    assert old.status_code == HTTPStatus.UNAUTHORIZED
    new = api.post("/api/auth/login", json={"email": ORGANIZER, "password": NEW_PASSWORD})
    assert new.status_code == HTTPStatus.OK


def test_reset_token_is_single_use(api: TestClient, mail_server: FakeMailServer) -> None:
    """Ссылка из письма срабатывает один раз."""
    register(api, ORGANIZER)
    api.post("/api/auth/forgot-password", json={"email": ORGANIZER})
    body = {"token": reset_token(mail_server), "password": NEW_PASSWORD}
    api.post("/api/auth/reset-password", json=body)

    response = api.post("/api/auth/reset-password", json=body)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert response.json() == {
        "code": "invalid_reset_token",
        "message": "Ссылка устарела или уже использована",
    }


def test_new_reset_replaces_previous(api: TestClient, mail_server: FakeMailServer) -> None:
    """Новый запрос сброса делает прежнюю ссылку недействительной."""
    register(api, ORGANIZER)
    api.post("/api/auth/forgot-password", json={"email": ORGANIZER})
    first = reset_token(mail_server)
    api.post("/api/auth/forgot-password", json={"email": ORGANIZER})

    response = api.post("/api/auth/reset-password", json={"token": first, "password": NEW_PASSWORD})

    assert response.status_code == HTTPStatus.BAD_REQUEST
    with session_factory() as db:
        assert db.scalar(select(func.count()).select_from(PasswordReset)) == 1


def test_expired_reset_token(api: TestClient, mail_server: FakeMailServer) -> None:
    """Ссылка старше часа не работает."""
    register(api, ORGANIZER)
    api.post("/api/auth/forgot-password", json={"email": ORGANIZER})
    with session_factory() as db:
        db.execute(
            update(PasswordReset).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
        db.commit()

    response = api.post(
        "/api/auth/reset-password",
        json={"token": reset_token(mail_server), "password": NEW_PASSWORD},
    )

    assert response.status_code == HTTPStatus.BAD_REQUEST
