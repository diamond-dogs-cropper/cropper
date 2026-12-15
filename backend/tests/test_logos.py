"""Логотипы в кабинете: список, скачивание, миниатюра, архив и удаление."""

import io
import zipfile
from http import HTTPStatus

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.services import logos
from tests.fakes import FakeMinio
from tests.helpers import Json, create_template, png_bytes, uploaded


def logos_url(template: Json) -> str:
    """Адрес логотипов шаблона в кабинете."""
    return f"/api/templates/{template['id']}/logos"


def test_list_logos_newest_first(organizer: TestClient, template: Json) -> None:
    """Логотипы шаблона идут от новых к старым."""
    first = uploaded(organizer, template["id"], "Первая")
    second = uploaded(organizer, template["id"], "Вторая")

    response = organizer.get(logos_url(template))

    assert response.status_code == HTTPStatus.OK
    assert [item["id"] for item in response.json()] == [second["id"], first["id"]]


def test_foreign_logos_are_hidden(
    organizer: TestClient, template: Json, stranger: TestClient
) -> None:
    """Логотипы чужого шаблона недоступны."""
    logo = uploaded(organizer, template["id"])

    assert stranger.get(logos_url(template)).status_code == HTTPStatus.NOT_FOUND
    other = create_template(stranger)
    missing = stranger.get(f"/api/templates/{other['id']}/logos/{logo['id']}/file")
    assert missing.status_code == HTTPStatus.NOT_FOUND
    assert missing.json() == {"code": "logo_not_found", "message": "Логотип не найден"}


def test_download_png_as_is(organizer: TestClient, template: Json) -> None:
    """PNG-шаблон отдаёт файл без конвертации под именем компании."""
    logo = uploaded(organizer, template["id"], 'Рога/и "копыта"')

    response = organizer.get(f"{logos_url(template)}/{logo['id']}/file")

    assert response.status_code == HTTPStatus.OK
    assert response.content == png_bytes()
    assert response.headers["content-type"] == "image/png"
    assert response.headers["content-disposition"] == (
        "attachment; filename*=UTF-8''%D0%A0%D0%BE%D0%B3%D0%B0_%D0%B8%20_"
        "%D0%BA%D0%BE%D0%BF%D1%8B%D1%82%D0%B0_.png"
    )


def test_download_jpg_on_background(organizer: TestClient) -> None:
    """JPG-шаблон отдаёт логотип на цвете фона шаблона."""
    template = create_template(organizer, output_format="jpg", background_color="#0000FF")
    logo = uploaded(organizer, template["id"])

    response = organizer.get(f"{logos_url(template)}/{logo['id']}/file")

    assert response.headers["content-type"] == "image/jpeg"
    image = Image.open(io.BytesIO(response.content))
    assert image.format == "JPEG"
    red, green, blue = image.getpixel((10, 10))  # type: ignore[misc]
    assert red > 90
    assert green < 40
    assert blue > 90


def test_download_webp(organizer: TestClient) -> None:
    """WebP-шаблон отдаёт WebP с прозрачностью."""
    template = create_template(organizer, output_format="webp", background_color=None)
    logo = uploaded(organizer, template["id"])

    response = organizer.get(f"{logos_url(template)}/{logo['id']}/file")

    assert response.headers["content-type"] == "image/webp"
    image = Image.open(io.BytesIO(response.content))
    assert image.format == "WEBP"
    assert image.mode == "RGBA"


def test_download_uses_company_from_list(organizer: TestClient, template: Json) -> None:
    """Файл называется по компании из списка, если логотип к ней привязан."""
    logo = uploaded(organizer, template["id"], "Как ввели на странице")
    organizer.post(
        f"/api/templates/{template['id']}/recipients", json={"items": [{"company": "Из списка"}]}
    )
    company = organizer.get(f"/api/templates/{template['id']}/recipients").json()[0]
    organizer.patch(
        f"/api/templates/{template['id']}/recipients/{company['id']}", json={"logo_id": logo["id"]}
    )

    response = organizer.get(f"{logos_url(template)}/{logo['id']}/file")

    assert (
        "%D0%98%D0%B7%20%D1%81%D0%BF%D0%B8%D1%81%D0%BA%D0%B0.png"
        in (response.headers["content-disposition"])
    )


def test_preview_and_etag(organizer: TestClient, template: Json) -> None:
    """Миниатюра — исходный PNG; повторный запрос с тем же ETag получает 304."""
    logo = uploaded(organizer, template["id"])
    url = f"{logos_url(template)}/{logo['id']}/preview"

    first = organizer.get(url)
    again = organizer.get(url, headers={"If-None-Match": first.headers["etag"]})
    stale = organizer.get(url, headers={"If-None-Match": '"other"'})

    assert first.content == png_bytes()
    assert first.headers["etag"] == f'"{logo["id"]}"'
    assert first.headers["cache-control"] == "private, no-cache"
    assert again.status_code == HTTPStatus.NOT_MODIFIED
    assert again.content == b""
    assert stale.status_code == HTTPStatus.OK


def test_archive_numbers_repeated_names(organizer: TestClient) -> None:
    """В архиве все логотипы, совпавшие без учёта регистра имена получают номер."""
    template = create_template(organizer, name="Форум: итоги?", output_format="webp")
    for company in ("Ромашка", "Ромашка", "Лютик", "РОМАШКА"):
        uploaded(organizer, template["id"], company)

    response = organizer.get(f"{logos_url(template)}/archive")

    assert response.headers["content-type"] == "application/zip"
    assert (
        "filename*=UTF-8''%D0%A4%D0%BE%D1%80%D1%83%D0%BC_%20%D0%B8%D1%82%D0%BE%D0%B3%D0%B8_.zip"
        in (response.headers["content-disposition"])
    )
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert archive.namelist() == [
            "РОМАШКА.webp",
            "Лютик.webp",
            "Ромашка (2).webp",
            "Ромашка (3).webp",
        ]
        with archive.open("Лютик.webp") as file, Image.open(file) as image:
            assert image.format == "WEBP"


def test_empty_archive(organizer: TestClient, template: Json) -> None:
    """Архив шаблона без логотипов — пустой ZIP."""
    response = organizer.get(f"{logos_url(template)}/archive")

    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert archive.namelist() == []


def test_delete_logo(organizer: TestClient, template: Json, bucket: FakeMinio) -> None:
    """Удаление убирает логотип из списка и из хранилища и отвязывает компанию."""
    logo = uploaded(organizer, template["id"])
    organizer.post(
        f"/api/templates/{template['id']}/recipients", json={"items": [{"company": "Ромашка"}]}
    )
    company = organizer.get(f"/api/templates/{template['id']}/recipients").json()[0]
    organizer.patch(
        f"/api/templates/{template['id']}/recipients/{company['id']}", json={"logo_id": logo["id"]}
    )

    response = organizer.delete(f"{logos_url(template)}/{logo['id']}")

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert organizer.get(logos_url(template)).json() == []
    assert bucket.objects == {}
    assert organizer.get(f"/api/templates/{template['id']}/recipients").json()[0]["logo"] is None


def test_missing_file_is_internal_error(
    organizer: TestClient, template: Json, bucket: FakeMinio
) -> None:
    """Пропавший из хранилища файл даёт 500 без подробностей."""
    logo = uploaded(organizer, template["id"])
    bucket.objects.clear()

    with TestClient(app, raise_server_exceptions=False, cookies=organizer.cookies) as client:
        response = client.get(f"{logos_url(template)}/{logo['id']}/file")

    assert response.status_code == HTTPStatus.INTERNAL_SERVER_ERROR
    assert response.json() == {"code": "internal_error", "message": "Внутренняя ошибка сервера"}


def test_chunk_sink_hands_out_written_bytes() -> None:
    """Поток архива пишет куски и отдаёт их один раз."""
    sink = logos.ChunkSink()

    assert sink.writable()
    assert sink.write(memoryview(b"abc")) == 3
    sink.write(b"de")
    assert sink.take() == b"abcde"
    assert sink.take() == b""
