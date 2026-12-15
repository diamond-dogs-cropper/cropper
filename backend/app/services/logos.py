"""Сохранение, выдача и удаление логотипов."""

import io
import re
import zipfile
from collections.abc import Buffer, Iterator

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Logo, Recipient, Template
from app.services import images, png
from app.storage.client import delete_logo, get_logo, put_logo

MAX_PNG_BYTES = 10 * 1024 * 1024


def save_png(
    db: Session, template: Template, company: str, data: bytes, recipient: Recipient | None
) -> Logo:
    """Проверяет PNG и размер, сохраняет файл и ставит его компании вместо прежнего."""
    if not template.is_open:
        raise AppError(409, "collection_closed", "Сбор логотипов по этой ссылке закрыт")

    png.check(data, (template.width, template.height))

    logo = Logo(template_id=template.id, company=company, size_bytes=len(data))
    db.add(logo)
    db.flush()
    put_logo(template.id, logo.id, data)
    try:
        previous = attach(db, logo, recipient)
        db.commit()
    except Exception:
        # Записи нет, и файл в хранилище больше никому не нужен.
        delete_logo(template.id, logo.id)
        raise
    if previous is not None:
        delete_logo(template.id, previous.id)
    return logo


def attach(db: Session, logo: Logo, recipient: Recipient | None) -> Logo | None:
    """Ставит логотип компании и возвращает прежний, уже помеченный к удалению."""
    if recipient is None:
        return None
    # Блокировка строки: две одновременные замены не удалят один и тот же прежний логотип.
    db.refresh(recipient, with_for_update=True)
    previous = recipient.logo
    recipient.logo = logo
    if previous is not None:
        db.delete(previous)
    return previous


def list_for(db: Session, template: Template) -> list[Logo]:
    """Логотипы шаблона, новые сверху."""
    query = select(Logo).where(Logo.template_id == template.id)
    return list(db.scalars(query.order_by(Logo.created_at.desc())))


def get(db: Session, template: Template, logo_id: str) -> Logo:
    """Логотип шаблона или ошибка 404."""
    logo = db.get(Logo, logo_id)
    if logo is None or logo.template_id != template.id:
        raise AppError(404, "logo_not_found", "Логотип не найден")
    return logo


def list_names(db: Session, template: Template) -> dict[str, str]:
    """Названия компаний для логотипов, привязанных к списку."""
    query = select(Recipient.logo_id, Recipient.company).where(
        Recipient.template_id == template.id, Recipient.company != ""
    )
    return {logo_id: company for logo_id, company in db.execute(query) if logo_id}


def safe_name(text: str) -> str:
    """Название без символов, запрещённых в именах файлов."""
    return re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", text).strip(". ") or "logo"


def file_name(company: str, template: Template) -> str:
    """Имя файла логотипа по названию компании."""
    return f"{safe_name(company)}.{template.output_format}"


def read_original(logo: Logo, template: Template) -> bytes:
    """Сохранённый PNG логотипа без конвертации."""
    return get_logo(template.id, logo.id)


def read_file(logo: Logo, template: Template) -> bytes:
    """Логотип из хранилища в формате шаблона."""
    data = read_original(logo, template)
    return images.convert(data, template.output_format, template.background_color)


def archive_entries(db: Session, template: Template) -> list[tuple[str, Logo]]:
    """Логотипы шаблона с именами файлов в архиве; повторы имён получают номер."""
    # Регистр не различаем: на Windows и macOS «Лого.png» и «лого.png» — один файл.
    used: set[str] = set()
    names = list_names(db, template)
    entries: list[tuple[str, Logo]] = []
    for logo in list_for(db, template):
        name = file_name(names.get(logo.id, logo.company), template)
        stem, extension = name.rsplit(".", 1)
        number = 1
        while name.casefold() in used:
            number += 1
            name = f"{stem} ({number}).{extension}"
        used.add(name.casefold())
        entries.append((name, logo))
    return entries


class ChunkSink(io.RawIOBase):
    """Поток только для записи: копит байты ZIP, пока их не заберут."""

    def __init__(self) -> None:
        """Начинает с пустого буфера."""
        super().__init__()
        self.parts: list[bytes] = []

    def writable(self) -> bool:
        """В поток можно писать."""
        return True

    def write(self, b: Buffer) -> int:
        """Запоминает записанный кусок."""
        chunk = bytes(b)
        self.parts.append(chunk)
        return len(chunk)

    def take(self) -> bytes:
        """Отдаёт накопленные байты и очищает буфер."""
        data = b"".join(self.parts)
        self.parts.clear()
        return data


def stream_archive(entries: list[tuple[str, Logo]], template: Template) -> Iterator[bytes]:
    """ZIP кусками по одному логотипу: в памяти только текущий файл, а не весь архив."""
    sink = ChunkSink()
    with zipfile.ZipFile(sink, "w", zipfile.ZIP_STORED) as output:
        for name, logo in entries:
            output.writestr(name, read_file(logo, template))
            yield sink.take()
    yield sink.take()


def delete(db: Session, template: Template, logo: Logo) -> None:
    """Удаляет логотип из базы, затем из хранилища."""
    db.delete(logo)
    db.commit()
    delete_logo(template.id, logo.id)
