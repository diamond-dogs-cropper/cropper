"""Схемы списка компаний."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.schemas.logo import LogoOut
from app.schemas.text import SINGLE_LINE

Mark = Literal["done", "skip"]
CompanyName = Annotated[str, SINGLE_LINE, StringConstraints(max_length=100)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
# Та же простая проверка, что и на фронтенде: строгий EmailStr отклонял бы весь вставленный список
# из-за одного необычного адреса. Несуществующий адрес выяснится при отправке письма.
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=254, pattern=r"^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$"
    ),
]
MAX_BATCH = 500
# nginx ограничивает число запросов, а не писем; фронтенд шлёт письма пачками по 10.
MAX_INVITES = 10


class RecipientIn(BaseModel):
    """Одна компания для добавления в список."""

    company: CompanyName = ""
    email: Email | None = None


class RecipientsIn(BaseModel):
    """Компании, добавляемые одним запросом."""

    items: list[RecipientIn] = Field(min_length=1, max_length=MAX_BATCH)


class RecipientPatch(BaseModel):
    """Изменения компании; поля, которых нет в запросе, не трогаются."""

    company: CompanyName = ""
    email: Email | None = None
    note: Note = ""
    mark: Mark | None = None
    logo_id: str | None = None


class RecipientOut(BaseModel):
    """Компания в ответе API вместе с привязанным логотипом."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    company: str
    email: str | None
    note: str
    mark: Mark | None
    invited_at: datetime | None
    created_at: datetime
    logo: LogoOut | None


class InviteBatchIn(BaseModel):
    """Компании, которым отправить письма."""

    ids: list[str] = Field(min_length=1, max_length=MAX_INVITES)


class InviteBatchOut(BaseModel):
    """Кому письмо ушло и на чём отправка остановилась."""

    recipients: list[RecipientOut]
    error: str | None
