"""Проверка доступности базы и хранилища и запуск приложения."""

from collections.abc import Iterator
from http import HTTPStatus
from typing import NoReturn

import psycopg
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.main import app
from tests.fakes import FakeMinio


def refuse_connection() -> NoReturn:
    """Подключение к базе, которая не отвечает."""
    message = "database is down"
    raise psycopg.OperationalError(message)


def unreachable_database() -> Iterator[Session]:
    """Сессия базы, до которой нельзя достучаться."""
    with Session(create_engine("postgresql+psycopg://", creator=refuse_connection)) as session:
        yield session


def test_health_ok(api: TestClient) -> None:
    """База и хранилище отвечают."""
    response = api.get("/api/health")

    assert response.status_code == HTTPStatus.OK
    assert response.json() == {"status": "ok"}


def test_health_without_database(api: TestClient) -> None:
    """Недоступная база даёт 503 с кодом database_unavailable."""
    app.dependency_overrides[get_session] = unreachable_database
    try:
        response = api.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert response.json()["code"] == "database_unavailable"


def test_health_without_storage(api: TestClient, bucket: FakeMinio) -> None:
    """Недоступное хранилище даёт 503 с кодом storage_unavailable."""
    bucket.unavailable = True

    response = api.get("/api/health")

    assert response.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert response.json() == {
        "code": "storage_unavailable",
        "message": "Хранилище файлов недоступно",
    }


def test_startup_creates_bucket(bucket: FakeMinio) -> None:
    """При старте приложение создаёт бакет, если его нет."""
    with TestClient(app):
        assert bucket.buckets == {"logos"}


def test_startup_keeps_existing_bucket(bucket: FakeMinio) -> None:
    """Существующий бакет не пересоздаётся."""
    bucket.buckets.add("logos")
    bucket.objects["templates/a/b.png"] = b"png"

    with TestClient(app):
        assert bucket.objects == {"templates/a/b.png": b"png"}


def test_api_docs_are_hidden(api: TestClient) -> None:
    """Без API_DOCS документация API не отдаётся."""
    assert api.get("/api/docs").status_code == HTTPStatus.NOT_FOUND
    assert api.get("/api/openapi.json").status_code == HTTPStatus.NOT_FOUND
