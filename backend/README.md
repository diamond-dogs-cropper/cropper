# backend

Бэкенд Cropper: FastAPI, PostgreSQL и S3-хранилище RustFS (через SDK `minio`).

## Запуск

Команды выполняются из папки `backend/`. Нужны Python 3.12+, uv, PostgreSQL и S3-хранилище (RustFS).

```bash
uv sync
cp .env.example .env
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

`/api/health` проверяет базу и хранилище. Swagger (`/api/docs`) и ReDoc (`/api/redoc`) включаются
`API_DOCS=true`: в `.env.example` включено, на проде выключено.

## Настройки

Переменные окружения или `.env`, список в `.env.example`.

## Миграции

```bash
uv run alembic revision --autogenerate -m "add users"
uv run alembic upgrade head
```

Новые модели добавляйте в `app/models/__init__.py`, иначе автогенерация их не увидит.
