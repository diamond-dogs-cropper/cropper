"""Публичная ссылка: страница шаблона и загрузка логотипа без входа."""

from collections.abc import Iterator
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient

from app.services import logos
from tests.fakes import FakeMinio
from tests.helpers import Json, png_bytes, upload, uploaded


def add_company(client: TestClient, template_id: str, company: str = "Ромашка") -> Json:
    """Добавляет компанию в список шаблона и возвращает её."""
    response = client.post(
        f"/api/templates/{template_id}/recipients",
        json={"items": [{"company": company, "email": "logo@romashka.ru"}]},
    )
    assert response.status_code == HTTPStatus.CREATED, response.text
    added: list[Json] = response.json()
    return added[0]


def test_public_template(api: TestClient, organizer: TestClient, template: Json) -> None:
    """Страница загрузки открывается без входа и не знает компании."""
    organizer.cookies.clear()

    response = api.get(f"/api/public/templates/{template['id']}")

    assert response.status_code == HTTPStatus.OK
    assert response.json() == template | {"recipient": None}


def test_public_template_missing(api: TestClient) -> None:
    """Неверная ссылка даёт 404."""
    response = api.get("/api/public/templates/missing")

    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["code"] == "template_not_found"


def test_named_link_shows_company(organizer: TestClient, template: Json) -> None:
    """Именная ссылка знает компанию и время её последней загрузки."""
    company = add_company(organizer, template["id"])
    url = f"/api/public/templates/{template['id']}?r={company['id']}"

    before = organizer.get(url).json()["recipient"]
    logo = uploaded(organizer, template["id"], recipient=company["id"])
    after = organizer.get(url).json()["recipient"]

    assert before == {"company": "Ромашка", "logo_sent_at": None}
    assert after == {"company": "Ромашка", "logo_sent_at": logo["created_at"]}


def test_foreign_recipient_token_is_ignored(
    organizer: TestClient, template: Json, stranger: TestClient
) -> None:
    """Токен компании из другого шаблона и выдуманный токен не дают данных компании."""
    other = stranger.post("/api/templates", json=template | {"name": "Чужой"}).json()
    foreign = add_company(stranger, other["id"])

    for token in (foreign["id"], "made-up"):
        response = organizer.get(f"/api/public/templates/{template['id']}", params={"r": token})
        assert response.json()["recipient"] is None


def test_recipient_token_length_is_limited(api: TestClient, template: Json) -> None:
    """Слишком длинный токен компании отклоняется."""
    response = api.get(f"/api/public/templates/{template['id']}", params={"r": "x" * 33})

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def test_upload_logo(api: TestClient, template: Json, bucket: FakeMinio) -> None:
    """Загруженный PNG сохраняется в хранилище под своим идентификатором."""
    data = png_bytes()

    response = upload(api, template["id"], "  ООО\n«Ромашка» ", data=data)

    assert response.status_code == HTTPStatus.CREATED
    body = response.json()
    assert body["company"] == "ООО «Ромашка»"
    assert body["size_bytes"] == len(data)
    assert bucket.objects == {f"templates/{template['id']}/{body['id']}.png": data}


def test_upload_requires_company(api: TestClient, template: Json) -> None:
    """Пустое название компании отклоняется."""
    response = upload(api, template["id"], " ")

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["details"][0]["field"] == "query.company"


def test_upload_to_missing_template(api: TestClient) -> None:
    """Загрузка по неверной ссылке даёт 404."""
    assert upload(api, "missing").status_code == HTTPStatus.NOT_FOUND


def test_upload_to_closed_collection(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """После закрытия сбора логотипы не принимаются."""
    organizer.patch(f"/api/templates/{template['id']}", json={"is_open": False})

    response = upload(organizer, template["id"])

    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json() == {
        "code": "collection_closed",
        "message": "Сбор логотипов по этой ссылке закрыт",
    }
    assert bucket.objects == {}


def test_upload_wrong_size(api: TestClient, template: Json) -> None:
    """PNG другого размера отклоняется с понятным текстом."""
    response = upload(api, template["id"], data=png_bytes(32, 32))

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json() == {
        "code": "wrong_size",
        "message": "Размер плашки должен быть 64×32 px, получено 32×32 px",
    }


def test_upload_not_png(api: TestClient, template: Json) -> None:
    """Файл без сигнатуры PNG отклоняется."""
    response = upload(api, template["id"], data=b"GIF89a")

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["message"] == "Некорректный PNG: нет сигнатуры PNG"


def test_upload_declared_too_large(
    api: TestClient, template: Json, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Файл больше лимита по Content-Length отклоняется до чтения."""
    monkeypatch.setattr(logos, "MAX_PNG_BYTES", 10)

    response = upload(api, template["id"])

    assert response.status_code == HTTPStatus.REQUEST_ENTITY_TOO_LARGE
    assert response.json() == {"code": "file_too_large", "message": "Файл больше 10 МБ"}


def test_upload_streamed_too_large(
    api: TestClient, template: Json, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Файл без Content-Length обрывается, как только превысит лимит."""
    monkeypatch.setattr(logos, "MAX_PNG_BYTES", 10)

    def chunks() -> Iterator[bytes]:
        """Тело запроса по частям, без объявленной длины."""
        yield b"x" * 8
        yield b"x" * 8

    response = api.post(
        f"/api/public/templates/{template['id']}/logos",
        params={"company": "Ромашка"},
        content=chunks(),
    )

    assert response.status_code == HTTPStatus.REQUEST_ENTITY_TOO_LARGE


def test_named_upload_replaces_previous_logo(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """Повторная загрузка по именной ссылке заменяет прежний логотип компании."""
    company = add_company(organizer, template["id"])
    first = uploaded(organizer, template["id"], recipient=company["id"])

    second = uploaded(organizer, template["id"], recipient=company["id"])

    assert list(bucket.objects) == [f"templates/{template['id']}/{second['id']}.png"]
    logos_list = organizer.get(f"/api/templates/{template['id']}/logos").json()
    assert [item["id"] for item in logos_list] == [second["id"]]
    companies = organizer.get(f"/api/templates/{template['id']}/recipients").json()
    assert companies[0]["logo"]["id"] == second["id"]
    assert first["id"] != second["id"]


def test_failed_attach_removes_file(
    organizer: TestClient, template: Json, bucket: FakeMinio, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Если логотип не удалось записать в базу, файл в хранилище тоже удаляется."""
    company = add_company(organizer, template["id"])

    def broken_attach(*_args: object) -> None:
        """Сбой при привязке логотипа к компании."""
        message = "database is down"
        raise ConnectionError(message)

    monkeypatch.setattr(logos, "attach", broken_attach)

    with pytest.raises(ConnectionError):
        upload(organizer, template["id"], recipient=company["id"])

    assert bucket.objects == {}
