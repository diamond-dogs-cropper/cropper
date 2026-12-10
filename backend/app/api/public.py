"""Публичные эндпоинты: страница шаблона и загрузка логотипа без входа."""

from typing import Annotated, NamedTuple

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import StringConstraints

from app.api.deps import DbSession
from app.errors import AppError
from app.models import Recipient, Template
from app.schemas.logo import LogoOut
from app.schemas.template import PublicTemplateOut, RecipientInfo
from app.schemas.text import SINGLE_LINE
from app.services import logos, notifications, recipients, templates

router = APIRouter(prefix="/public/templates", tags=["public"])

Company = Annotated[str, SINGLE_LINE, StringConstraints(min_length=1, max_length=100)]


def too_large() -> AppError:
    """Ошибка 413 для файла больше допустимого размера."""
    return AppError(413, "file_too_large", "Файл больше 10 МБ")


async def read_png(request: Request) -> bytes:
    """Читает тело запроса и прерывает чтение, если файл слишком большой."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > logos.MAX_PNG_BYTES:
        raise too_large()

    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > logos.MAX_PNG_BYTES:
            raise too_large()
    return bytes(data)


RecipientToken = Annotated[str | None, Query(alias="r", max_length=32)]


class PublicLink(NamedTuple):
    """Шаблон и компания, на которых открыта публичная ссылка."""

    template: Template
    recipient: Recipient | None


def open_link(template_id: str, db: DbSession, r: RecipientToken = None) -> PublicLink:
    """Находит шаблон по ссылке и компанию по именному токену r."""
    template = templates.get_by_id(db, template_id)
    return PublicLink(template, recipients.find_public(db, template, r))


@router.get("/{template_id}")
def get_template(link: Annotated[PublicLink, Depends(open_link)]) -> PublicTemplateOut:
    """Отдаёт параметры шаблона и, для именной ссылки, данные компании."""
    info = None
    if link.recipient:
        logo = link.recipient.logo
        info = RecipientInfo(
            company=link.recipient.company,
            logo_sent_at=logo.created_at if logo else None,
        )
    return PublicTemplateOut.model_validate(link.template).model_copy(update={"recipient": info})


@router.post("/{template_id}/logos", status_code=201)
def upload_logo(
    company: Annotated[Company, Query()],
    data: Annotated[bytes, Depends(read_png)],
    link: Annotated[PublicLink, Depends(open_link)],
    db: DbSession,
    background: BackgroundTasks,
) -> LogoOut:
    """Сохраняет готовый PNG и, если включено, ставит письмо организатору."""
    template, recipient = link.template, link.recipient
    is_replacement = recipient is not None and recipient.logo_id is not None
    logo = logos.save_png(db, template, company, data, recipient)
    if template.notify:
        # Письмо уходит после ответа: получатель не ждёт SMTP, а ошибка почты не ломает загрузку.
        background.add_task(
            notifications.send_logo_notice,
            template.id,
            logo.id,
            is_replacement=is_replacement,
        )
    return LogoOut.model_validate(logo)
