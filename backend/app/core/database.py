"""Motor de SQLAlchemy async y dependency de sesión."""

from collections.abc import AsyncGenerator

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings


def normalizar_url(url: str) -> str:
    """Adapta la URL que dan los proveedores de Postgres al driver asyncpg.

    - postgres:// o postgresql:// -> postgresql+asyncpg://
    - asyncpg no entiende `sslmode` ni `channel_binding` (vienen en las URLs de Neon):
      `sslmode=require` pasa a `ssl=require` y `channel_binding` se descarta.
    """
    u = make_url(url)
    if u.drivername in ("postgres", "postgresql", "postgresql+psycopg2", "postgresql+psycopg"):
        u = u.set(drivername="postgresql+asyncpg")
    if u.drivername == "postgresql+asyncpg":
        query = dict(u.query)
        if "sslmode" in query:
            query["ssl"] = query.pop("sslmode")
        query.pop("channel_binding", None)
        u = u.set(query=query)
    return u.render_as_string(hide_password=False)


def crear_engine(url: str):
    url = normalizar_url(url)
    if url.startswith("sqlite"):
        # Solo para tests. SQLite no aplica las FK si no se activan en cada conexión.
        engine = create_async_engine(url)

        @event.listens_for(engine.sync_engine, "connect")
        def _activar_fk(conn, _record):  # pragma: no cover - detalle de SQLite
            cursor = conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return engine
    # Pool pequeño: los planes gratis de Postgres limitan las conexiones.
    return create_async_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5)


engine = crear_engine(get_settings().DATABASE_URL)

SesionLocal = async_sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Una sesión por request. El commit lo hace el servicio que modifica datos."""
    async with SesionLocal() as sesion:
        yield sesion
