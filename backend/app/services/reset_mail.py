"""Письмо со ссылкой для сброса пароля."""

import logging
from email.message import EmailMessage
from email.utils import formataddr
from html import escape
from pathlib import Path
from string import Template

from app.config import settings
from app.errors import AppError
from app.services import mail

logger = logging.getLogger(__name__)

HTML_TEMPLATE = Template((Path(__file__).parent / "reset_email.html").read_text(encoding="utf-8"))
SUBJECT = "Сброс пароля"


def build_reset(recipient: str, token: str) -> EmailMessage:
    """Письмо с одноразовой ссылкой на страницу нового пароля."""
    link = f"{settings.public_url.rstrip('/')}/reset-password/{token}"
    message = EmailMessage()
    message["Subject"] = SUBJECT
    message["From"] = formataddr((settings.mail_sender_name, settings.mail_from))
    message["To"] = recipient
    message.set_content(
        f"Кто-то, возможно вы, попросил сбросить пароль от аккаунта {settings.mail_sender_name}.\n"
        f"Задайте новый пароль по ссылке, она действует один час:\n\n{link}\n\n"
        f"Если вы не просили сброс, просто удалите письмо: пароль останется прежним."
    )
    message.add_alternative(
        HTML_TEMPLATE.substitute(
            brand=escape(settings.mail_sender_name), subject=SUBJECT, link=escape(link)
        ),
        subtype="html",
    )
    return message


def send_reset(recipient: str, token: str) -> None:
    """Фоновая задача: отправляет письмо, ошибку почты только пишет в лог."""
    try:
        mail.send(build_reset(recipient, token))
    except AppError as error:
        logger.warning("Reset email not sent: %s", error.message)
