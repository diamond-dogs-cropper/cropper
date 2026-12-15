"""Письмо организатору о новом логотипе."""

import io
import logging
import smtplib
from email.message import EmailMessage
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.models import Recipient, Template
from app.services import notifications
from tests.fakes import FakeMailServer
from tests.helpers import ORGANIZER, Json, png_bytes, uploaded


def company(name: str = "", *, logo: str | None = None, mark: str | None = None) -> Recipient:
    """Компания списка в памяти, без базы."""
    return Recipient(company=name, email=None if name else "a@b.ru", logo_id=logo, mark=mark)


def text_of(message: EmailMessage) -> str:
    """Текстовая часть письма."""
    part = message.get_body(("plain",))
    assert part is not None
    return str(part.get_content())


def html_of(message: EmailMessage) -> str:
    """HTML-часть письма."""
    part = message.get_body(("html",))
    assert part is not None
    return str(part.get_content())


def enable_notices(client: TestClient, template: Json) -> None:
    """Включает письма о новых логотипах."""
    client.patch(f"/api/templates/{template['id']}", json={"notify": True})


def add_companies(client: TestClient, template: Json, *names: str) -> list[Json]:
    """Добавляет компании в список шаблона."""
    items = [{"company": name} for name in names]
    response = client.post(f"/api/templates/{template['id']}/recipients", json={"items": items})
    body: list[Json] = response.json()
    return body


def test_progress_without_companies() -> None:
    """Без списка компаний прогресса нет."""
    assert notifications.describe_progress([]) == ("", False)


def test_progress_lists_waiting_companies() -> None:
    """Пропущенные не считаются, ждущие перечисляются не больше трёх."""
    progress = notifications.describe_progress(
        [
            company("Готова", logo="x"),
            company("Отмечена", mark="done"),
            company("Пропущена", mark="skip"),
            company("Пропущена, но прислала", mark="skip", logo="y"),
            company("Первая"),
            company(""),
            company("Третья"),
            company("Четвёртая"),
            company("Пятая"),
        ]
    )

    assert progress == ("Готово 3 из 8 - ждём: Первая, a@b.ru, Третья и ещё 2", False)


def test_progress_three_waiting() -> None:
    """Ровно три ждущих перечисляются без хвоста «и ещё»."""
    progress = notifications.describe_progress([company("А"), company("Б"), company("В")])

    assert progress == ("Готово 0 из 3 - ждём: А, Б, В", False)


def test_progress_unnamed_company() -> None:
    """Компания без названия и почты называется «без названия»."""
    unnamed = Recipient(company="", email=None)

    assert notifications.describe_progress([unnamed])[0] == "Готово 0 из 1 - ждём: без названия"


def test_progress_complete() -> None:
    """Когда все прислали, письмо говорит об этом."""
    progress = notifications.describe_progress([company("А", logo="x"), company("Б", mark="done")])

    assert progress == ("Готово 2 из 2 - все логотипы собраны", True)


@pytest.mark.parametrize(
    ("complete", "replacement", "subject", "kicker"),
    [
        (True, True, "Все компании прислали логотипы — Форум", "Последний логотип"),
        (False, True, "Логотип обновлён: «Ромашка» — Форум", "Логотип обновлён"),
        (False, False, "Новый логотип: «Ромашка» — Форум", "Новый логотип"),
    ],
)
def test_choose_subject(*, complete: bool, replacement: bool, subject: str, kicker: str) -> None:
    """Тема зависит от того, последний это логотип, замена или новый."""
    chosen = notifications.choose_subject(
        Template(name="Форум"), "Ромашка", is_complete=complete, is_replacement=replacement
    )

    assert chosen == (subject, kicker)


def test_preview_fits_box() -> None:
    """Превью в письме вписывается в 480×240."""
    preview, width, height = notifications.preview_png(png_bytes(1000, 100))

    assert (width, height) == (480, 48)
    assert Image.open(io.BytesIO(preview)).size == (480, 48)


def test_notice_on_new_logo(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """Новый логотип по общей ссылке присылает организатору письмо с превью."""
    enable_notices(organizer, template)

    uploaded(organizer, template["id"], "Ромашка & Ко")

    message = mail_server.outbox[-1]
    assert message["To"] == ORGANIZER
    assert message["Subject"] == "Новый логотип: «Ромашка & Ко» — Партнёры форума"
    text = text_of(message)
    assert "Новый логотип в шаблоне «Партнёры форума»: Ромашка & Ко." in text
    assert f"https://cropper.test/templates/{template['id']}" in text
    assert "Готово" not in text
    html = html_of(message)
    assert "Ромашка &amp; Ко" in html
    assert "Готово" not in html
    images = [part for part in message.walk() if part.get_content_type() == "image/png"]
    assert len(images) == 1
    assert f"cid:{images[0]['Content-ID'][1:-1]}" in html


def test_notice_names_company_from_list(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """По именной ссылке письмо называет компанию из списка и показывает прогресс."""
    enable_notices(organizer, template)
    first, _ = add_companies(organizer, template, "Ромашка", "Лютик")

    uploaded(organizer, template["id"], "Как ввели", recipient=first["id"])

    message = mail_server.outbox[-1]
    assert message["Subject"] == "Новый логотип: «Ромашка» — Партнёры форума"
    assert "Готово 1 из 2 - ждём: Лютик." in text_of(message)
    assert "Готово 1 из 2 - ждём: Лютик</p>" in html_of(message)


def test_notice_on_replacement_and_last_logo(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """Замена логотипа и последний логотип получают свои темы."""
    enable_notices(organizer, template)
    first, second = add_companies(organizer, template, "Ромашка", "Лютик")
    uploaded(organizer, template["id"], recipient=first["id"])
    uploaded(organizer, template["id"], recipient=first["id"])

    uploaded(organizer, template["id"], recipient=second["id"])

    subjects = [message["Subject"] for message in mail_server.outbox]
    assert subjects == [
        "Новый логотип: «Ромашка» — Партнёры форума",
        "Логотип обновлён: «Ромашка» — Партнёры форума",
        "Все компании прислали логотипы — Партнёры форума",
    ]


def test_no_notice_when_disabled(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """Без включённых уведомлений писем нет."""
    uploaded(organizer, template["id"])

    assert mail_server.outbox == []


def test_notice_failure_keeps_upload(
    organizer: TestClient,
    template: Json,
    mail_server: FakeMailServer,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Сбой почты не ломает загрузку, а пишется в лог."""
    enable_notices(organizer, template)
    mail_server.error = smtplib.SMTPDataError(554, b"rejected")

    with caplog.at_level(logging.WARNING):
        logo = uploaded(organizer, template["id"])

    assert logo["id"]
    assert "Logo notice not sent" in caplog.text
    response = organizer.get(f"/api/templates/{template['id']}/logos")
    assert response.status_code == HTTPStatus.OK


def test_notice_for_deleted_logo(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """Если шаблон или логотип успели удалить, письмо не отправляется."""
    logo = uploaded(organizer, template["id"])

    notifications.send_logo_notice(template["id"], "missing", is_replacement=False)
    notifications.send_logo_notice("missing", logo["id"], is_replacement=False)

    assert mail_server.outbox == []
