"""Письмо-приглашение и отправка почты."""

import logging
import smtplib
from email.message import EmailMessage
from http import HTTPStatus

import pytest

from app.config import settings
from app.errors import AppError
from app.models import Template
from app.services import mail
from tests.fakes import FakeMailServer

LINK = "https://cropper.test/t/abc?r=xyz"


def logo_template(**changes: object) -> Template:
    """Шаблон в памяти, без базы."""
    fields: dict[str, object] = {
        "id": "abc",
        "name": "Форум <2026>",
        "description": "Нужен логотип & слоган",
        "width": 480,
        "height": 120,
        "padding_top": 12,
        "padding_right": 24,
        "padding_bottom": 12,
        "padding_left": 24,
        "background_color": "#112233",
        "output_format": "webp",
        "upload_formats": ["svg", "png"],
    }
    return Template(**(fields | changes))


def body(message: EmailMessage, subtype: str) -> str:
    """Текст или HTML письма."""
    part = message.get_body((subtype,))
    assert part is not None
    return str(part.get_content())


def test_plate_preview_scales_into_box() -> None:
    """Плашка вписывается в 240×120 с сохранением пропорций и отступов."""
    assert mail.plate_preview(logo_template()) == {
        "plate_width": 240,
        "plate_height": 60,
        "pad_top": 6,
        "pad_right": 12,
        "pad_bottom": 6,
        "pad_left": 12,
    }
    tall = mail.plate_preview(logo_template(width=100, height=400))
    assert (tall["plate_width"], tall["plate_height"]) == (30, 120)


def test_build_invite() -> None:
    """Приглашение содержит ссылку, требования и экранированный HTML."""
    message = mail.build_invite(logo_template(), "logo@romashka.ru", LINK)

    assert message["Subject"] == "Загрузите логотип: Форум <2026>"
    assert message["From"] == "Cropper <cropper@example.com>"
    assert message["To"] == "logo@romashka.ru"
    text = body(message, "plain")
    assert LINK in text
    assert "Плашка 480 × 120 px, готовый файл WebP, можно загрузить SVG, PNG." in text
    html = body(message, "html")
    assert "Форум &lt;2026&gt;" in html
    assert "Нужен логотип &amp; слоган" in html
    assert "#112233" in html
    assert "<2026>" not in html


def test_build_invite_without_description_and_background() -> None:
    """Без описания блока нет, прозрачный фон в письме белый."""
    message = mail.build_invite(
        logo_template(description="", background_color=None, output_format="png"),
        "a@b.ru",
        LINK,
    )

    html = body(message, "html")
    assert "border-left:3px" not in html
    assert "#ffffff" in html


def test_send(mail_server: FakeMailServer) -> None:
    """Письмо уходит через SMTP с TLS и логином из настроек."""
    message = mail.build_invite(logo_template(), "a@b.ru", LINK)

    mail.send(message)

    assert mail_server.outbox == [message]
    assert mail_server.address == ("smtp.test", 2465)
    assert mail_server.credentials == ("resend", "test")


@pytest.mark.parametrize("field", ["mail_username", "mail_password", "mail_from"])
def test_send_without_settings(
    field: str, mail_server: FakeMailServer, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Без логина, пароля или адреса отправителя письмо не отправляется."""
    monkeypatch.setattr(settings, field, "")
    message = EmailMessage()

    with pytest.raises(AppError) as error:
        mail.send(message)

    assert error.value.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert mail_server.outbox == []


@pytest.mark.parametrize("failure", [smtplib.SMTPRecipientsRefused({}), TimeoutError("timed out")])
def test_send_failure(
    failure: Exception, mail_server: FakeMailServer, caplog: pytest.LogCaptureFixture
) -> None:
    """Ошибка SMTP или сети даёт 502, подробности уходят в лог."""
    mail_server.error = failure
    message = EmailMessage()

    with caplog.at_level(logging.WARNING), pytest.raises(AppError) as error:
        mail.send(message)

    assert error.value.status_code == HTTPStatus.BAD_GATEWAY
    assert error.value.message == "Не удалось отправить письмо, попробуйте позже"
    assert "SMTP error" in caplog.text
