"""Схема приглашения по почте."""

from pydantic import BaseModel, EmailStr


class InviteIn(BaseModel):
    """Почта, на которую отправить приглашение."""

    email: EmailStr
