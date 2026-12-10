"""Клиент S3-хранилища для логотипов."""

import io

import urllib3
from minio import Minio
from minio.deleteobjects import DeleteObject

from app.config import settings
from app.errors import AppError

# retries по умолчанию 5: упавший MinIO вешает запрос примерно на 30 с
http_client = urllib3.PoolManager(
    timeout=urllib3.Timeout(connect=3, read=30),
    retries=urllib3.Retry(total=1, backoff_factor=0.2),
)

client = Minio(
    settings.minio_endpoint,
    access_key=settings.minio_access_key,
    secret_key=settings.minio_secret_key,
    secure=settings.minio_secure,
    http_client=http_client,
)


def ensure_bucket() -> None:
    """Создаёт бакет, если его ещё нет."""
    if not client.bucket_exists(settings.minio_bucket):
        client.make_bucket(settings.minio_bucket)


def logo_key(template_id: str, logo_id: str) -> str:
    """Путь логотипа в бакете."""
    return f"templates/{template_id}/{logo_id}.png"


def put_logo(template_id: str, logo_id: str, data: bytes) -> None:
    """Кладёт PNG в хранилище."""
    client.put_object(
        settings.minio_bucket,
        logo_key(template_id, logo_id),
        io.BytesIO(data),
        len(data),
        content_type="image/png",
    )


def get_logo(template_id: str, logo_id: str) -> bytes:
    """Читает PNG из хранилища."""
    response = client.get_object(settings.minio_bucket, logo_key(template_id, logo_id))
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def delete_logo(template_id: str, logo_id: str) -> None:
    """Удаляет один логотип из хранилища."""
    client.remove_object(settings.minio_bucket, logo_key(template_id, logo_id))


def delete_template_logos(template_id: str) -> None:
    """Удаляет все файлы шаблона из хранилища."""
    found = client.list_objects(settings.minio_bucket, f"templates/{template_id}/", recursive=True)
    names = [DeleteObject(item.object_name) for item in found if item.object_name]
    for error in client.remove_objects(settings.minio_bucket, names):
        raise AppError(503, "storage_error", f"Не удалось удалить файл {error.name}")
