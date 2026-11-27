"""Entorno de Alembic con motor async. La URL sale de DATABASE_URL (.env o entorno)."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection

from app.core.config import get_settings
from app.core.database import crear_engine
from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _configurar(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
        # SQLite (tests) necesita "batch mode" para alterar tablas.
        render_as_batch=connection.dialect.name == "sqlite",
    )
    with context.begin_transaction():
        context.run_migrations()


async def _migrar_online() -> None:
    engine = crear_engine(get_settings().DATABASE_URL)
    async with engine.connect() as connection:
        await connection.run_sync(_configurar)
    await engine.dispose()


if context.is_offline_mode():
    raise SystemExit("Modo offline no soportado: ejecuta las migraciones contra la base.")
asyncio.run(_migrar_online())
