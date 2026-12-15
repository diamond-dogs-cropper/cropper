"""Фикстуры: база из миграций, хранилище и почта в памяти, клиенты API."""

import smtplib
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.api import health
from app.db.session import engine
from app.main import app
from app.models import Base
from app.storage import client as storage
from tests.fakes import FakeMailServer, FakeMinio
from tests.helpers import ORGANIZER, create_template, register

BACKEND = Path(__file__).parents[1]


def alembic_config() -> Config:
    """Настройки Alembic, которые не зависят от текущей папки."""
    config = Config(BACKEND / "alembic.ini")
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    return config


@pytest.fixture(scope="session", autouse=True, name="database")
def database_fixture() -> Iterator[None]:
    """Схема из миграций на весь прогон; в конце миграции откатываются до пустой базы."""
    with engine.begin() as connection:
        connection.execute(text("drop schema public cascade"))
        connection.execute(text("create schema public"))
    command.upgrade(alembic_config(), "head")
    yield
    command.downgrade(alembic_config(), "base")


@pytest.fixture(autouse=True, name="clean_tables")
def clean_tables_fixture() -> Iterator[None]:
    """После каждого теста все таблицы пустеют."""
    yield
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture(autouse=True, name="bucket")
def bucket_fixture(monkeypatch: pytest.MonkeyPatch) -> FakeMinio:
    """Хранилище в памяти вместо RustFS."""
    fake = FakeMinio()
    monkeypatch.setattr(storage, "client", fake)
    monkeypatch.setattr(health, "client", fake)
    return fake


@pytest.fixture(autouse=True, name="mail_server")
def mail_server_fixture(monkeypatch: pytest.MonkeyPatch) -> FakeMailServer:
    """SMTP-сервер в памяти вместо Resend."""
    server = FakeMailServer()
    monkeypatch.setattr(smtplib, "SMTP_SSL", server)
    return server


@pytest.fixture(name="api")
def api_fixture() -> Iterator[TestClient]:
    """Клиент API без входа."""
    with TestClient(app) as client:
        yield client


@pytest.fixture(name="organizer")
def organizer_fixture(api: TestClient) -> TestClient:
    """Клиент API организатора, который уже вошёл."""
    register(api, ORGANIZER)
    return api


@pytest.fixture(name="stranger")
def stranger_fixture() -> Iterator[TestClient]:
    """Клиент другого организатора: чужие шаблоны ему не видны."""
    with TestClient(app) as client:
        register(client, "stranger@example.com")
        yield client


@pytest.fixture(name="template")
def template_fixture(organizer: TestClient) -> dict[str, object]:
    """Шаблон 64×32 организатора с настройками по умолчанию."""
    return create_template(organizer)
