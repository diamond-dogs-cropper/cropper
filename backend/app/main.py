"""Точка входа FastAPI."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import auth, health, public, templates
from app.config import settings
from app.errors import register_error_handlers
from app.storage.client import ensure_bucket


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    """При старте создаёт бакет для логотипов, если его нет."""
    ensure_bucket()
    yield


app = FastAPI(
    title="Cropper",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.api_docs else None,
    redoc_url="/api/redoc" if settings.api_docs else None,
    openapi_url="/api/openapi.json" if settings.api_docs else None,
)
register_error_handlers(app)
app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(templates.router, prefix="/api")
app.include_router(public.router, prefix="/api")
