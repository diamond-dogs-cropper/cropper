"""Подмены внешних сервисов: S3-хранилища и SMTP-сервера."""

from collections.abc import Iterator
from dataclasses import dataclass
from email.message import EmailMessage
from typing import BinaryIO, Self

from minio.deleteobjects import DeleteObject


@dataclass
class StoredObject:
    """Ответ get_object: байты файла и закрытие соединения."""

    data: bytes
    closed: bool = False

    def read(self) -> bytes:
        """Отдаёт содержимое файла."""
        return self.data

    def close(self) -> None:
        """Отмечает, что ответ закрыт."""
        self.closed = True

    def release_conn(self) -> None:
        """Соединение возвращать некуда."""


@dataclass
class ListedObject:
    """Элемент списка list_objects."""

    object_name: str | None


@dataclass
class DeleteFailure:
    """Ошибка remove_objects для одного файла."""

    name: str


class FakeMinio:
    """Хранилище в памяти с теми методами Minio, которые вызывает приложение."""

    def __init__(self) -> None:
        """Начинает без бакетов и файлов."""
        self.buckets: set[str] = set()
        self.objects: dict[str, bytes] = {}
        self.locked: set[str] = set()
        self.extra_listed: list[ListedObject] = []
        self.unavailable = False

    def bucket_exists(self, bucket: str) -> bool:
        """Есть ли бакет; недоступное хранилище падает."""
        if self.unavailable:
            message = "storage is down"
            raise ConnectionError(message)
        return bucket in self.buckets

    def make_bucket(self, bucket: str) -> None:
        """Создаёт бакет."""
        self.buckets.add(bucket)

    def put_object(
        self, _bucket: str, name: str, data: BinaryIO, length: int, content_type: str
    ) -> None:
        """Сохраняет файл; принимает только PNG, как и приложение."""
        assert content_type == "image/png"
        self.objects[name] = data.read(length)

    def get_object(self, _bucket: str, name: str) -> StoredObject:
        """Отдаёт файл; несуществующий даёт KeyError."""
        return StoredObject(self.objects[name])

    def remove_object(self, _bucket: str, name: str) -> None:
        """Удаляет файл, если он есть."""
        self.objects.pop(name, None)

    def list_objects(self, _bucket: str, prefix: str, *, recursive: bool) -> list[ListedObject]:
        """Файлы с заданным префиксом."""
        assert recursive
        found = [ListedObject(name) for name in self.objects if name.startswith(prefix)]
        return [*found, *self.extra_listed]

    def remove_objects(self, _bucket: str, names: list[DeleteObject]) -> Iterator[DeleteFailure]:
        """Удаляет файлы по одному; заблокированные отдаёт как ошибки."""
        for item in names:
            if item.name in self.locked:
                yield DeleteFailure(item.name)
            else:
                self.objects.pop(item.name, None)


class FakeMailServer:
    """SMTP-сервер в памяти: подставляется вместо smtplib.SMTP_SSL."""

    def __init__(self) -> None:
        """Пустой ящик, сервер в порядке."""
        self.outbox: list[EmailMessage] = []
        self.error: Exception | None = None
        self.address: tuple[str, int] | None = None
        self.credentials: tuple[str, str] | None = None

    def __call__(self, host: str, port: int, **_options: object) -> Self:
        """Подключение: запоминает адрес или падает с заданной ошибкой."""
        if self.error is not None:
            raise self.error
        self.address = (host, port)
        return self

    def __enter__(self) -> Self:
        """Открывает соединение."""
        return self

    def __exit__(self, *_exc: object) -> None:
        """Закрывает соединение."""

    def login(self, username: str, password: str) -> None:
        """Запоминает логин и пароль."""
        self.credentials = (username, password)

    def send_message(self, message: EmailMessage) -> None:
        """Кладёт письмо в ящик."""
        self.outbox.append(message)
