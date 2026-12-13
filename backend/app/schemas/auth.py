"""Схемы входа и регистрации."""

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class Credentials(BaseModel):
    """Почта и пароль из формы входа или регистрации."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    """Организатор в ответе API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str


class PasswordForgot(BaseModel):
    """Почта, на которую прислать ссылку для сброса пароля."""

    email: EmailStr


class PasswordReset(BaseModel):
    """Токен из письма и новый пароль."""

    token: str = Field(max_length=100)
    password: str = Field(min_length=8, max_length=128)
