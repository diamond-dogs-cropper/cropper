"""Окружение Alembic: подключение к базе и метаданные моделей."""

from alembic import context

from app.db.session import engine
from app.models import Base

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
