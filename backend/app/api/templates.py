"""Эндпоинты кабинета: шаблоны, компании и логотипы организатора."""

from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Header, Response
from fastapi.responses import StreamingResponse

from app.api.deps import CurrentUser, DbSession
from app.models import Logo, Template
from app.schemas.invite import InviteIn
from app.schemas.logo import LogoOut
from app.schemas.recipient import (
    InviteBatchIn,
    InviteBatchOut,
    RecipientOut,
    RecipientPatch,
    RecipientsIn,
)
from app.schemas.template import TemplateIn, TemplateOut, TemplatePatch
from app.services import images, logos, recipients, templates

router = APIRouter(prefix="/templates", tags=["templates"])


def disposition(name: str) -> dict[str, str]:
    """Заголовок, чтобы браузер сохранил ответ файлом под заданным именем."""
    return {"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"}


def attachment(data: bytes, media_type: str, name: str) -> Response:
    """Ответ с файлом для скачивания под заданным именем."""
    return Response(data, media_type=media_type, headers=disposition(name))


def logo_file(logo: Logo, template: Template, company: str) -> Response:
    """Логотип в формате шаблона с именем по компании."""
    return attachment(
        logos.read_file(logo, template),
        images.MEDIA_TYPES[template.output_format],
        logos.file_name(company, template),
    )


@router.post("", status_code=201)
def create_template(body: TemplateIn, user: CurrentUser, db: DbSession) -> TemplateOut:
    """Создаёт шаблон текущего организатора."""
    return TemplateOut.model_validate(templates.create(db, user, body))


@router.get("")
def list_templates(user: CurrentUser, db: DbSession) -> list[TemplateOut]:
    """Список шаблонов организатора, новые сверху."""
    return [TemplateOut.model_validate(template) for template in templates.list_owned(db, user)]


@router.get("/{template_id}")
def get_template(template_id: str, user: CurrentUser, db: DbSession) -> TemplateOut:
    """Один шаблон организатора."""
    return TemplateOut.model_validate(templates.get_owned(db, user, template_id))


@router.patch("/{template_id}")
def update_template(
    template_id: str, body: TemplatePatch, user: CurrentUser, db: DbSession
) -> TemplateOut:
    """Открывает или закрывает сбор и переключает уведомления."""
    template = templates.get_owned(db, user, template_id)
    return TemplateOut.model_validate(templates.update(db, template, body))


@router.delete("/{template_id}", status_code=204)
def delete_template(template_id: str, user: CurrentUser, db: DbSession) -> None:
    """Удаляет шаблон вместе с логотипами."""
    templates.delete(db, templates.get_owned(db, user, template_id))


@router.post("/{template_id}/invites", status_code=201)
def send_invite(template_id: str, body: InviteIn, user: CurrentUser, db: DbSession) -> RecipientOut:
    """Отправляет приглашение на почту и добавляет компанию в список."""
    template = templates.get_owned(db, user, template_id)
    recipients.ensure_open(template)
    return RecipientOut.model_validate(recipients.invite_by_email(db, template, str(body.email)))


@router.get("/{template_id}/recipients")
def list_recipients(template_id: str, user: CurrentUser, db: DbSession) -> list[RecipientOut]:
    """Список компаний шаблона."""
    template = templates.get_owned(db, user, template_id)
    return [RecipientOut.model_validate(item) for item in recipients.list_for(db, template)]


@router.post("/{template_id}/recipients", status_code=201)
def add_recipients(
    template_id: str, body: RecipientsIn, user: CurrentUser, db: DbSession
) -> list[RecipientOut]:
    """Добавляет компании списком."""
    template = templates.get_owned(db, user, template_id)
    added = recipients.add(db, template, body.items)
    return [RecipientOut.model_validate(item) for item in added]


@router.post("/{template_id}/recipients/invites")
def invite_recipients(
    template_id: str, body: InviteBatchIn, user: CurrentUser, db: DbSession
) -> InviteBatchOut:
    """Отправляет письма выбранным компаниям, останавливается на первой ошибке."""
    template = templates.get_owned(db, user, template_id)
    recipients.ensure_open(template)
    sent, error = recipients.invite_many(db, template, body.ids)
    return InviteBatchOut(
        recipients=[RecipientOut.model_validate(item) for item in sent], error=error
    )


@router.patch("/{template_id}/recipients/{recipient_id}")
def update_recipient(
    template_id: str, recipient_id: str, body: RecipientPatch, user: CurrentUser, db: DbSession
) -> RecipientOut:
    """Меняет данные компании, отметку или привязку логотипа."""
    template = templates.get_owned(db, user, template_id)
    recipient = recipients.get(db, template, recipient_id)
    recipients.update(db, template, recipient, body)
    return RecipientOut.model_validate(recipient)


@router.delete("/{template_id}/recipients/{recipient_id}", status_code=204)
def delete_recipient(template_id: str, recipient_id: str, user: CurrentUser, db: DbSession) -> None:
    """Удаляет компанию из списка."""
    template = templates.get_owned(db, user, template_id)
    recipients.delete(db, recipients.get(db, template, recipient_id))


@router.get("/{template_id}/logos")
def list_logos(template_id: str, user: CurrentUser, db: DbSession) -> list[LogoOut]:
    """Логотипы шаблона, новые сверху."""
    template = templates.get_owned(db, user, template_id)
    return [LogoOut.model_validate(logo) for logo in logos.list_for(db, template)]


@router.get("/{template_id}/logos/archive")
def download_archive(template_id: str, user: CurrentUser, db: DbSession) -> StreamingResponse:
    """Все логотипы шаблона одним ZIP-архивом, который отдаётся по мере сборки."""
    template = templates.get_owned(db, user, template_id)
    # Список берём из базы сейчас: архив собирается после выхода из обработчика, без сессии базы.
    chunks = logos.stream_archive(logos.archive_entries(db, template), template)
    name = f"{logos.safe_name(template.name)}.zip"
    return StreamingResponse(chunks, media_type="application/zip", headers=disposition(name))


@router.get("/{template_id}/logos/{logo_id}/file")
def download_logo(template_id: str, logo_id: str, user: CurrentUser, db: DbSession) -> Response:
    """Один логотип в формате шаблона."""
    template = templates.get_owned(db, user, template_id)
    logo = logos.get(db, template, logo_id)
    return logo_file(logo, template, logos.list_names(db, template).get(logo.id, logo.company))


@router.get("/{template_id}/logos/{logo_id}/preview")
def preview_logo(
    template_id: str,
    logo_id: str,
    user: CurrentUser,
    db: DbSession,
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    """Миниатюра — сохранённый PNG без конвертации; повторно браузер получает 304."""
    template = templates.get_owned(db, user, template_id)
    logo = logos.get(db, template, logo_id)
    # Файл логотипа не меняется (замена — новый id), поэтому id годится как ETag. no-cache: кеш
    # каждый раз сверяется с сервером, и после выхода из кабинета картинку без входа не получить.
    headers = {"Cache-Control": "private, no-cache", "ETag": f'"{logo.id}"'}
    if if_none_match == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    return Response(logos.read_original(logo, template), media_type="image/png", headers=headers)


@router.delete("/{template_id}/logos/{logo_id}", status_code=204)
def delete_logo(template_id: str, logo_id: str, user: CurrentUser, db: DbSession) -> None:
    """Удаляет логотип из хранилища и базы."""
    template = templates.get_owned(db, user, template_id)
    logos.delete(db, template, logos.get(db, template, logo_id))
