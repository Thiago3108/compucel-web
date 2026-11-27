from httpx import AsyncClient

from tests.conftest import CLAVE


async def test_empleado_no_gestiona_usuarios(empleado: AsyncClient) -> None:
    assert (await empleado.get("/api/usuarios")).status_code == 403
    r = await empleado.post(
        "/api/usuarios", json={"nombre": "X", "usuario": "x", "clave": "12345678"}
    )
    assert r.status_code == 403


async def test_admin_crea_lista_y_edita(admin: AsyncClient, cliente: AsyncClient) -> None:
    r = await admin.post(
        "/api/usuarios",
        json={"nombre": "Luis Pérez", "usuario": "Luis.Perez", "clave": "clave-luis-1"},
    )
    assert r.status_code == 201, r.text
    nuevo = r.json()
    assert nuevo["usuario"] == "luis.perez" and nuevo["rol"] == "EMPLEADO"

    duplicado = await admin.post(
        "/api/usuarios", json={"nombre": "Otro", "usuario": "LUIS.PEREZ", "clave": "clave-luis-1"}
    )
    assert duplicado.status_code == 409

    lista = (await admin.get("/api/usuarios")).json()
    assert {u["usuario"] for u in lista} == {"jefe", "luis.perez"}

    # El nuevo empleado puede entrar; al desactivarlo pierde la sesión.
    await cliente.post("/api/auth/login", json={"usuario": "luis.perez", "clave": "clave-luis-1"})
    assert (await cliente.get("/api/auth/me")).status_code == 200
    r = await admin.patch(f"/api/usuarios/{nuevo['id']}", json={"activo": False})
    assert r.status_code == 200 and r.json()["activo"] is False
    assert (await cliente.get("/api/auth/me")).status_code == 401


async def test_usuario_invalido(admin: AsyncClient) -> None:
    r = await admin.post(
        "/api/usuarios", json={"nombre": "X Y", "usuario": "con espacio", "clave": "12345678"}
    )
    assert r.status_code == 422


async def test_admin_no_puede_quitarse_admin_ni_desactivarse(admin: AsyncClient) -> None:
    yo = (await admin.get("/api/auth/me")).json()
    r1 = await admin.patch(f"/api/usuarios/{yo['id']}", json={"activo": False})
    r2 = await admin.patch(f"/api/usuarios/{yo['id']}", json={"rol": "EMPLEADO"})
    assert r1.status_code == r2.status_code == 400
    assert (
        await admin.patch(f"/api/usuarios/{yo['id']}", json={"nombre": "Jefe"})
    ).status_code == 200


async def test_restablecer_clave(admin: AsyncClient, empleado: AsyncClient) -> None:
    yo_empleado = (await empleado.get("/api/auth/me")).json()
    r = await admin.post(
        f"/api/usuarios/{yo_empleado['id']}/restablecer-clave", json={"clave_nueva": "otra-clave-9"}
    )
    assert r.status_code == 200
    # La sesión vieja del empleado se cierra y la clave anterior ya no sirve.
    assert (await empleado.get("/api/auth/me")).status_code == 401
    viejo = await empleado.post("/api/auth/login", json={"usuario": "ana", "clave": CLAVE})
    assert viejo.status_code == 401
    nuevo = await empleado.post("/api/auth/login", json={"usuario": "ana", "clave": "otra-clave-9"})
    assert nuevo.status_code == 200


async def test_usuario_inexistente(admin: AsyncClient) -> None:
    assert (await admin.patch("/api/usuarios/999", json={"nombre": "Nadie"})).status_code == 404
