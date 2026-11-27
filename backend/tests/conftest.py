"""Los tests usan SQLite en un archivo temporal (no hace falta Postgres ni Docker).

Las variables de entorno se fijan ANTES de importar la app, porque el motor de BD
se crea al importar app.core.database.
"""

import os
import tempfile
from collections.abc import AsyncGenerator
from pathlib import Path

_db = Path(tempfile.mkdtemp()) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_db.as_posix()}"
os.environ["SECRET_KEY"] = "clave-de-pruebas-0123456789-0123456789"
os.environ["ENTORNO"] = "desarrollo"
os.environ["FRONTEND_DIST"] = ""

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.core.database import SesionLocal, engine  # noqa: E402
from app.core.security import hash_clave  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AjustesNegocio, Base, Rol, Usuario  # noqa: E402
from app.services.usuarios import reiniciar_freno_login  # noqa: E402

CLAVE = "clave-segura-123"


@pytest.fixture(autouse=True)
async def base_limpia() -> AsyncGenerator[None, None]:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with SesionLocal() as db:
        db.add(AjustesNegocio(id=1, nombre="Mi taller"))
        await db.commit()
    reiniciar_freno_login()
    yield


async def crear_usuario(usuario: str, rol: Rol = Rol.EMPLEADO, activo: bool = True) -> Usuario:
    async with SesionLocal() as db:
        u = Usuario(
            nombre=usuario.title(),
            usuario=usuario,
            clave_hash=hash_clave(CLAVE),
            rol=rol,
            activo=activo,
        )
        db.add(u)
        await db.commit()
        await db.refresh(u)
        return u


@pytest.fixture
async def cliente() -> AsyncGenerator[AsyncClient, None]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def _cliente_logueado(usuario: str, rol: Rol) -> AsyncClient:
    await crear_usuario(usuario, rol)
    c = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    r = await c.post("/api/auth/login", json={"usuario": usuario, "clave": CLAVE})
    assert r.status_code == 200, r.text
    return c


@pytest.fixture
async def admin() -> AsyncGenerator[AsyncClient, None]:
    c = await _cliente_logueado("jefe", Rol.ADMIN)
    yield c
    await c.aclose()


@pytest.fixture
async def empleado() -> AsyncGenerator[AsyncClient, None]:
    c = await _cliente_logueado("ana", Rol.EMPLEADO)
    yield c
    await c.aclose()
