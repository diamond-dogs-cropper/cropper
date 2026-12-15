"""Список компаний шаблона и письма-приглашения."""

import smtplib
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.db.session import session_factory
from app.errors import AppError
from app.models import Recipient, Template
from app.services import recipients
from tests.fakes import FakeMailServer
from tests.helpers import Json, create_template, uploaded


def companies_url(template: Json) -> str:
    """Адрес списка компаний шаблона."""
    return f"/api/templates/{template['id']}/recipients"


def add(client: TestClient, template: Json, *items: Json) -> list[Json]:
    """Добавляет компании и возвращает их из ответа."""
    response = client.post(companies_url(template), json={"items": list(items)})
    assert response.status_code == HTTPStatus.CREATED, response.text
    body: list[Json] = response.json()
    return body


def test_add_keeps_order(organizer: TestClient, template: Json) -> None:
    """Компании добавляются списком и сохраняют порядок."""
    names = [f"Компания {index}" for index in range(5)]

    added = add(organizer, template, *({"company": name} for name in names))
    listed = organizer.get(companies_url(template)).json()

    assert [item["company"] for item in added] == names
    assert [item["company"] for item in listed] == names
    assert listed[0] | {"id": None, "created_at": None} == {
        "id": None,
        "company": "Компания 0",
        "email": None,
        "note": "",
        "mark": None,
        "invited_at": None,
        "created_at": None,
        "logo": None,
    }


def test_add_cleans_fields(organizer: TestClient, template: Json) -> None:
    """Название склеивается в одну строку, у почты срезаются пробелы."""
    added = add(organizer, template, {"company": " ООО\n Ромашка ", "email": " a@b.ru "})

    assert added[0]["company"] == "ООО Ромашка"
    assert added[0]["email"] == "a@b.ru"


@pytest.mark.parametrize(
    "body",
    [
        {"items": []},
        {"items": [{"company": "x"}] * 501},
        {"items": [{"email": "no-at-sign"}]},
        {"items": [{"email": "a@b"}]},
        {"items": [{"company": "x" * 101}]},
    ],
)
def test_add_validates(organizer: TestClient, template: Json, body: Json) -> None:
    """Пустой или слишком длинный список, плохая почта и длинное название отклоняются."""
    response = organizer.post(companies_url(template), json=body)

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def test_update_company(organizer: TestClient, template: Json) -> None:
    """Меняются только переданные поля."""
    company = add(organizer, template, {"company": "Ромашка", "email": "a@b.ru"})[0]
    url = f"{companies_url(template)}/{company['id']}"

    noted = organizer.patch(url, json={"note": "  позвонить  ", "mark": "done"}).json()
    renamed = organizer.patch(url, json={"company": "Лютик", "email": None, "mark": None}).json()

    assert noted["note"] == "позвонить"
    assert noted["mark"] == "done"
    assert noted["company"] == "Ромашка"
    assert renamed["company"] == "Лютик"
    assert renamed["email"] is None
    assert renamed["mark"] is None
    assert renamed["note"] == "позвонить"


def test_update_rejects_unknown_mark(organizer: TestClient, template: Json) -> None:
    """Отметка бывает только done или skip."""
    company = add(organizer, template, {"company": "Ромашка"})[0]

    response = organizer.patch(f"{companies_url(template)}/{company['id']}", json={"mark": "?"})

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def test_bind_logo_moves_it_between_companies(organizer: TestClient, template: Json) -> None:
    """Логотип привязан максимум к одной компании: повторная привязка забирает его."""
    first, second = add(organizer, template, {"company": "Первая"}, {"company": "Вторая"})
    logo = uploaded(organizer, template["id"])

    bound = organizer.patch(
        f"{companies_url(template)}/{first['id']}", json={"logo_id": logo["id"]}
    ).json()
    moved = organizer.patch(
        f"{companies_url(template)}/{second['id']}", json={"logo_id": logo["id"]}
    ).json()
    again = organizer.patch(
        f"{companies_url(template)}/{second['id']}", json={"logo_id": logo["id"]}
    ).json()

    assert bound["logo"]["id"] == logo["id"]
    assert moved["logo"]["id"] == logo["id"]
    assert again["logo"]["id"] == logo["id"]
    listed = organizer.get(companies_url(template)).json()
    assert [item["logo"] and item["logo"]["id"] for item in listed] == [None, logo["id"]]


def test_unbind_logo(organizer: TestClient, template: Json) -> None:
    """Пустой logo_id отвязывает логотип, сам логотип остаётся."""
    company = add(organizer, template, {"company": "Ромашка"})[0]
    logo = uploaded(organizer, template["id"])
    url = f"{companies_url(template)}/{company['id']}"
    organizer.patch(url, json={"logo_id": logo["id"]})

    response = organizer.patch(url, json={"logo_id": None})

    assert response.json()["logo"] is None
    assert len(organizer.get(f"/api/templates/{template['id']}/logos").json()) == 1


def test_bind_foreign_logo(organizer: TestClient, template: Json) -> None:
    """Логотип другого шаблона привязать нельзя."""
    company = add(organizer, template, {"company": "Ромашка"})[0]
    other = create_template(organizer, name="Другой")
    logo = uploaded(organizer, other["id"])

    response = organizer.patch(
        f"{companies_url(template)}/{company['id']}", json={"logo_id": logo["id"]}
    )

    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["code"] == "logo_not_found"


def test_delete_company_keeps_logo(organizer: TestClient, template: Json) -> None:
    """Удаление компании оставляет её логотип в шаблоне."""
    company = add(organizer, template, {"company": "Ромашка"})[0]
    uploaded(organizer, template["id"], recipient=company["id"])

    response = organizer.delete(f"{companies_url(template)}/{company['id']}")

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert organizer.get(companies_url(template)).json() == []
    assert len(organizer.get(f"/api/templates/{template['id']}/logos").json()) == 1


def test_company_of_other_template(organizer: TestClient, template: Json) -> None:
    """Компания другого шаблона не находится."""
    other = create_template(organizer, name="Другой")
    company = add(organizer, other, {"company": "Ромашка"})[0]

    for method in ("patch", "delete"):
        response = organizer.request(
            method, f"{companies_url(template)}/{company['id']}", json={"note": "x"}
        )
        assert response.status_code == HTTPStatus.NOT_FOUND
        assert response.json() == {
            "code": "recipient_not_found",
            "message": "Компания не найдена в списке",
        }


def test_invite_by_email_adds_company(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """Приглашение на новую почту добавляет компанию и шлёт именную ссылку."""
    response = organizer.post(
        f"/api/templates/{template['id']}/invites", json={"email": "logo@romashka.ru"}
    )

    assert response.status_code == HTTPStatus.CREATED
    company = response.json()
    assert company["email"] == "logo@romashka.ru"
    assert company["invited_at"] is not None
    message = mail_server.outbox[-1]
    assert message["To"] == "logo@romashka.ru"
    assert message["Subject"] == "Загрузите логотип: Партнёры форума"
    text = message.get_body(("plain",))
    assert text is not None
    assert f"https://cropper.test/t/{template['id']}?r={company['id']}" in str(text.get_content())


def test_invite_by_email_reuses_company(organizer: TestClient, template: Json) -> None:
    """Почта, которая уже есть в списке, не создаёт дубль."""
    company = add(organizer, template, {"company": "Ромашка", "email": "Logo@Romashka.ru"})[0]

    response = organizer.post(
        f"/api/templates/{template['id']}/invites", json={"email": "logo@romashka.ru"}
    )

    assert response.json()["id"] == company["id"]
    assert len(organizer.get(companies_url(template)).json()) == 1


def test_invite_to_closed_collection(organizer: TestClient, template: Json) -> None:
    """При закрытом сборе письма не отправляются."""
    organizer.patch(f"/api/templates/{template['id']}", json={"is_open": False})
    company = add(organizer, template, {"email": "a@b.ru"})[0]

    single = organizer.post(f"/api/templates/{template['id']}/invites", json={"email": "a@b.ru"})
    batch = organizer.post(f"{companies_url(template)}/invites", json={"ids": [company["id"]]})

    for response in (single, batch):
        assert response.status_code == HTTPStatus.CONFLICT
        assert response.json()["message"] == "Сбор закрыт. Откройте его, чтобы отправить письма"


def test_invite_without_mail_settings(
    organizer: TestClient, template: Json, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Без настроек почты приглашение даёт 503, и компания не добавляется."""
    monkeypatch.setattr(settings, "mail_password", "")

    response = organizer.post(f"/api/templates/{template['id']}/invites", json={"email": "a@b.ru"})

    assert response.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert response.json() == {
        "code": "mail_not_configured",
        "message": "Отправка писем не настроена",
    }
    assert organizer.get(companies_url(template)).json() == []


def test_invite_many(organizer: TestClient, template: Json, mail_server: FakeMailServer) -> None:
    """Письма уходят по очереди без повторов; компании без почты и чужие пропускаются."""
    first, no_email, second = add(
        organizer,
        template,
        {"company": "Первая", "email": "first@example.com"},
        {"company": "Без почты"},
        {"company": "Вторая", "email": "second@example.com"},
    )
    ids = [second["id"], first["id"], no_email["id"], "missing", second["id"]]

    response = organizer.post(f"{companies_url(template)}/invites", json={"ids": ids})

    assert response.status_code == HTTPStatus.OK
    body = response.json()
    assert body["error"] is None
    assert [item["id"] for item in body["recipients"]] == [second["id"], first["id"]]
    assert all(item["invited_at"] for item in body["recipients"])
    assert [message["To"] for message in mail_server.outbox] == [
        "second@example.com",
        "first@example.com",
    ]


def test_invite_many_stops_on_error(
    organizer: TestClient, template: Json, mail_server: FakeMailServer
) -> None:
    """На первой ошибке почты отправка останавливается и называет компанию."""
    named, unnamed = add(
        organizer,
        template,
        {"company": "Ромашка", "email": "a@example.com"},
        {"email": "b@example.com"},
    )
    mail_server.error = smtplib.SMTPServerDisconnected("bye")

    for company, name in ((named, "Ромашка"), (unnamed, "b@example.com")):
        response = organizer.post(
            f"{companies_url(template)}/invites", json={"ids": [company["id"]]}
        )

        assert response.json() == {
            "recipients": [],
            "error": f"Не отправлено «{name}»: Не удалось отправить письмо, попробуйте позже",
        }


def test_invite_many_limits_batch(organizer: TestClient, template: Json) -> None:
    """За один запрос — не больше десяти писем."""
    response = organizer.post(
        f"{companies_url(template)}/invites", json={"ids": [str(index) for index in range(11)]}
    )

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def test_send_invite_needs_email(organizer: TestClient, template: Json) -> None:
    """Компании без почты письмо отправить нельзя."""
    company = add(organizer, template, {"company": "Ромашка"})[0]

    with session_factory() as db:
        row = db.get_one(Template, template["id"])
        recipient = db.get_one(Recipient, company["id"])
        with pytest.raises(AppError) as error:
            recipients.send_invite(db, row, recipient)

    assert error.value.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert error.value.code == "no_email"
