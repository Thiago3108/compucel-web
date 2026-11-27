from httpx import AsyncClient

from app.core.security import COOKIE_SESION
from app.models import Rol
from app.services.usuarios import MAX_INTENTOS
from tests.conftest import CLAVE, crear_usuario


async def test_login_correcto_pone_cookie_httponly(cliente: AsyncClient) -> None:
    await crear_usuario("ana")
    r = await cliente.post("/api/auth/login", json={"usuario": "  ANA ", "clave": CLAVE})
    assert r.status_code == 200
    assert r.json()["usuario"] == "ana"
    assert "clave_hash" not in r.json()
    cookie = r.headers["set-cookie"]
    assert COOKIE_SESION in cookie and "HttpOnly" in cookie and "samesite=lax" in cookie.lower()

    me = await cliente.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["rol"] == "EMPLEADO"


async def test_login_incorrecto_no_revela_si_el_usuario_existe(cliente: AsyncClient) -> None:
    await crear_usuario("ana")
    r1 = await cliente.post("/api/auth/login", json={"usuario": "ana", "clave": "mala-clave"})
    r2 = await cliente.post("/api/auth/login", json={"usuario": "nadie", "clave": "mala-clave"})
    assert r1.status_code == r2.status_code == 401
    assert r1.json() == r2.json()


async def test_usuario_inactivo_no_entra(cliente: AsyncClient) -> None:
    await crear_usuario("pepe", activo=False)
    r = await cliente.post("/api/auth/login", json={"usuario": "pepe", "clave": CLAVE})
    assert r.status_code == 401


async def test_sin_sesion_da_401(cliente: AsyncClient) -> None:
    assert (await cliente.get("/api/auth/me")).status_code == 401
    cliente.cookies.set(COOKIE_SESION, "token-falso")
    assert (await cliente.get("/api/auth/me")).status_code == 401


async def test_freno_tras_varios_intentos_fallidos(cliente: AsyncClient) -> None:
    await crear_usuario("ana")
    for _ in range(MAX_INTENTOS):
        await cliente.post("/api/auth/login", json={"usuario": "ana", "clave": "mala-clave"})
    r = await cliente.post("/api/auth/login", json={"usuario": "ana", "clave": CLAVE})
    assert r.status_code == 429


async def test_logout_borra_la_sesion(empleado: AsyncClient) -> None:
    assert (await empleado.post("/api/auth/logout")).status_code == 204
    assert (await empleado.get("/api/auth/me")).status_code == 401


async def test_cambiar_clave_cierra_otras_sesiones(cliente: AsyncClient) -> None:
    await crear_usuario("ana", Rol.EMPLEADO)
    # Dos "dispositivos" con sesión abierta.
    await cliente.post("/api/auth/login", json={"usuario": "ana", "clave": CLAVE})
    from httpx import ASGITransport

    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as otro:
        await otro.post("/api/auth/login", json={"usuario": "ana", "clave": CLAVE})

        mala = await cliente.post(
            "/api/auth/cambiar-clave",
            json={"clave_actual": "no-es", "clave_nueva": "nueva-clave-1"},
        )
        assert mala.status_code == 400

        r = await cliente.post(
            "/api/auth/cambiar-clave", json={"clave_actual": CLAVE, "clave_nueva": "nueva-clave-1"}
        )
        assert r.status_code == 200
        assert (await cliente.get("/api/auth/me")).status_code == 200  # este sigue
        assert (await otro.get("/api/auth/me")).status_code == 401  # el otro se cierra


async def test_clave_nueva_muy_corta(empleado: AsyncClient) -> None:
    r = await empleado.post(
        "/api/auth/cambiar-clave", json={"clave_actual": CLAVE, "clave_nueva": "123"}
    )
    assert r.status_code == 422
