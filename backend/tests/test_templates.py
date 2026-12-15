"""Шаблоны организатора: создание, список, изменение и удаление."""

from http import HTTPStatus
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.fakes import FakeMinio, ListedObject
from tests.helpers import TEMPLATE, Json, create_template, uploaded


def test_create_template(organizer: TestClient) -> None:
    """Новый шаблон открыт для сбора, уведомления выключены, повторы форматов убраны."""
    response = organizer.post(
        "/api/templates",
        json=TEMPLATE | {"name": "  Партнёры\n\tфорума  ", "upload_formats": ["png", "png", "svg"]},
    )

    assert response.status_code == HTTPStatus.CREATED
    body = response.json()
    assert len(body["id"]) == 11
    assert body["name"] == "Партнёры форума"
    assert body["upload_formats"] == ["png", "svg"]
    assert body["is_open"] is True
    assert body["notify"] is False
    assert body["created_at"]


def test_create_transparent_png(organizer: TestClient) -> None:
    """Прозрачный фон допустим для PNG."""
    body = create_template(organizer, background_color=None)

    assert body["background_color"] is None


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"padding_left": 32, "padding_right": 32}, "padding_too_large"),
        ({"padding_top": 20, "padding_bottom": 12}, "padding_too_large"),
        ({"background_color": None, "output_format": "jpg"}, "transparent_jpg"),
    ],
)
def test_create_rejects_impossible_template(
    organizer: TestClient, changes: dict[str, Any], code: str
) -> None:
    """Отступы на всю плашку и прозрачный JPG отклоняются."""
    response = organizer.post("/api/templates", json=TEMPLATE | changes)

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["code"] == code


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"name": " \n "}, "body.name"),
        ({"name": "x" * 101}, "body.name"),
        ({"description": "x" * 501}, "body.description"),
        ({"width": 31}, "body.width"),
        ({"height": 4001}, "body.height"),
        ({"padding_top": -1}, "body.padding_top"),
        ({"background_color": "white"}, "body.background_color"),
        ({"output_format": "gif"}, "body.output_format"),
        ({"upload_formats": []}, "body.upload_formats"),
        ({"upload_formats": ["bmp"]}, "body.upload_formats.0"),
    ],
)
def test_create_validates_fields(organizer: TestClient, changes: Json, field: str) -> None:
    """Неверные поля шаблона перечисляются в ошибке."""
    response = organizer.post("/api/templates", json=TEMPLATE | changes)

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert [item["field"] for item in response.json()["details"]] == [field]


def test_templates_require_login(api: TestClient) -> None:
    """Кабинет без входа недоступен."""
    assert api.get("/api/templates").status_code == HTTPStatus.UNAUTHORIZED
    assert api.post("/api/templates", json=TEMPLATE).status_code == HTTPStatus.UNAUTHORIZED


def test_list_own_templates_newest_first(organizer: TestClient, stranger: TestClient) -> None:
    """В списке только свои шаблоны, новые сверху."""
    first = create_template(organizer, name="Первый")
    second = create_template(organizer, name="Второй")
    create_template(stranger, name="Чужой")

    response = organizer.get("/api/templates")

    assert [item["id"] for item in response.json()] == [second["id"], first["id"]]


def test_get_template(organizer: TestClient, template: Json) -> None:
    """Шаблон открывается по идентификатору."""
    response = organizer.get(f"/api/templates/{template['id']}")

    assert response.status_code == HTTPStatus.OK
    assert response.json() == template


def test_foreign_template_looks_missing(stranger: TestClient, template: Json) -> None:
    """Чужой шаблон выглядит как несуществующий."""
    for method in ("get", "patch", "delete"):
        response = stranger.request(method, f"/api/templates/{template['id']}", json={})

        assert response.status_code == HTTPStatus.NOT_FOUND
        assert response.json() == {"code": "template_not_found", "message": "Шаблон не найден"}


def test_missing_template(organizer: TestClient) -> None:
    """Несуществующий шаблон даёт 404."""
    assert organizer.get("/api/templates/missing").status_code == HTTPStatus.NOT_FOUND


def test_update_template(organizer: TestClient, template: Json) -> None:
    """Сбор закрывается и уведомления включаются, остальное не меняется."""
    url = f"/api/templates/{template['id']}"

    closed = organizer.patch(url, json={"is_open": False}).json()
    notified = organizer.patch(url, json={"notify": True}).json()

    assert closed["is_open"] is False
    assert closed["notify"] is False
    assert notified["is_open"] is False
    assert notified["notify"] is True
    assert organizer.get(url).json() == notified


def test_delete_template_with_logos(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """Удаление шаблона убирает его логотипы из хранилища, чужие файлы остаются."""
    other = create_template(organizer, name="Другой")
    uploaded(organizer, template["id"])
    kept = uploaded(organizer, other["id"])

    response = organizer.delete(f"/api/templates/{template['id']}")

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert organizer.get(f"/api/templates/{template['id']}").status_code == HTTPStatus.NOT_FOUND
    assert list(bucket.objects) == [f"templates/{other['id']}/{kept['id']}.png"]


def test_delete_template_skips_nameless_objects(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """Объекты без имени в списке хранилища пропускаются."""
    bucket.extra_listed.append(ListedObject(None))

    response = organizer.delete(f"/api/templates/{template['id']}")

    assert response.status_code == HTTPStatus.NO_CONTENT


def test_delete_template_storage_failure(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """Если файл не удалился, шаблон остаётся и приходит 503."""
    logo = uploaded(organizer, template["id"])
    bucket.locked.add(f"templates/{template['id']}/{logo['id']}.png")

    response = organizer.delete(f"/api/templates/{template['id']}")

    assert response.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert response.json()["code"] == "storage_error"
    assert organizer.get(f"/api/templates/{template['id']}").status_code == HTTPStatus.OK
