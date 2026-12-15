"""Тесты бэкенда; окружение задаётся здесь, потому что приложение читает настройки при импорте."""

# Обязательное поле pydantic-settings берёт из окружения, а pyright ждёт его аргументом.
# pyright: reportCallIssue=false

import os

from pydantic_settings import BaseSettings, SettingsConfigDict


class Environment(BaseSettings):
    """Адрес отдельной тестовой базы: переменная TEST_DATABASE_URL или файл .env.test."""

    model_config = SettingsConfigDict(env_file=".env.test", extra="ignore")

    test_database_url: str


os.environ.update(
    DATABASE_URL=Environment().test_database_url,
    MINIO_ENDPOINT="storage.test:9000",
    MINIO_ACCESS_KEY="test",
    MINIO_SECRET_KEY="test",
    MINIO_BUCKET="logos",
    MAIL_HOST="smtp.test",
    MAIL_PORT="2465",
    MAIL_USERNAME="resend",
    MAIL_PASSWORD="test",
    MAIL_FROM="cropper@example.com",
    MAIL_SENDER_NAME="Cropper",
    PUBLIC_URL="https://cropper.test/",
    SESSION_COOKIE_SECURE="false",
    API_DOCS="false",
)
