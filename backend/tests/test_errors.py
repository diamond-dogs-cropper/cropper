"""Единый формат ответов с ошибкой."""

from http import HTTPStatus

from fastapi.testclient import TestClient


def test_unknown_route(api: TestClient) -> None:
    """Неизвестный адрес отвечает 404 в общем формате."""
    response = api.get("/api/nothing-here")

    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json() == {"code": "not_found", "message": "Not Found"}


def test_wrong_method(api: TestClient) -> None:
    """Неподдерживаемый метод отвечает 405 в общем формате."""
    response = api.put("/api/health")

    assert response.status_code == HTTPStatus.METHOD_NOT_ALLOWED
    assert response.json() == {"code": "method_not_allowed", "message": "Method Not Allowed"}


def test_invalid_json(api: TestClient) -> None:
    """Сломанный JSON — ошибка валидации с деталями."""
    response = api.post(
        "/api/auth/login", content=b"{", headers={"Content-Type": "application/json"}
    )

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["code"] == "validation_error"
    assert response.json()["details"][0]["field"] == "body.1"
