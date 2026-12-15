"""Общие шаги тестов: вход, шаблон, картинки и загрузка логотипа."""

import io
from http import HTTPStatus
from typing import Any

from fastapi.testclient import TestClient
from httpx2 import Response
from PIL import Image

type Json = dict[str, Any]

ORGANIZER = "org@example.com"
PASSWORD = "correct-horse"
WIDTH, HEIGHT = 64, 32

TEMPLATE: Json = {
    "name": "Партнёры форума",
    "description": "Логотипы для сайта",
    "width": WIDTH,
    "height": HEIGHT,
    "padding_top": 4,
    "padding_right": 4,
    "padding_bottom": 4,
    "padding_left": 4,
    "background_color": "#FFFFFF",
    "output_format": "png",
    "upload_formats": ["svg", "png", "jpg"],
}


def register(client: TestClient, email: str, password: str = PASSWORD) -> Json:
    """Регистрирует организатора; клиент после этого вошёл."""
    response = client.post("/api/auth/register", json={"email": email, "password": password})
    assert response.status_code == HTTPStatus.CREATED, response.text
    body: Json = response.json()
    return body


def create_template(client: TestClient, **changes: object) -> Json:
    """Создаёт шаблон с настройками по умолчанию и заданными изменениями."""
    response = client.post("/api/templates", json=TEMPLATE | changes)
    assert response.status_code == HTTPStatus.CREATED, response.text
    body: Json = response.json()
    return body


def png_bytes(
    width: int = WIDTH, height: int = HEIGHT, color: tuple[int, ...] = (200, 30, 30, 128)
) -> bytes:
    """PNG заданного размера, залитый одним цветом."""
    buffer = io.BytesIO()
    Image.new("RGBA", (width, height), color).save(buffer, "PNG")
    return buffer.getvalue()


def upload(
    client: TestClient,
    template_id: str,
    company: str = "Ромашка",
    *,
    data: bytes | None = None,
    recipient: str | None = None,
) -> Response:
    """Отправляет готовый PNG по публичной ссылке шаблона."""
    params = {"company": company} | ({"r": recipient} if recipient else {})
    return client.post(
        f"/api/public/templates/{template_id}/logos",
        params=params,
        content=png_bytes() if data is None else data,
        headers={"Content-Type": "image/png"},
    )


def uploaded(
    client: TestClient, template_id: str, company: str = "Ромашка", *, recipient: str | None = None
) -> Json:
    """Загружает логотип и возвращает его описание из ответа."""
    response = upload(client, template_id, company, recipient=recipient)
    assert response.status_code == HTTPStatus.CREATED, response.text
    body: Json = response.json()
    return body
