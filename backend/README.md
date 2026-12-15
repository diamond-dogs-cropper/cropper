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

## Тесты

pytest на отдельной базе PostgreSQL: тесты стирают её целиком. Хранилище и почта подменяются в памяти.
Адрес базы — `TEST_DATABASE_URL` или файл `.env.test`. Временная база в памяти контейнера, как в CI
(без пароля, только на `127.0.0.1`):

```bash
docker run -d --name cropper-test-pg --tmpfs /var/lib/postgresql:rw -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=cropper -e POSTGRES_DB=cropper_test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine
echo 'TEST_DATABASE_URL=postgresql+psycopg://cropper@localhost:55432/cropper_test' > .env.test
uv run pytest --cov=app --cov=migrations --cov-report=term-missing
```
