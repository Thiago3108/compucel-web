from httpx import AsyncClient

AJUSTES = {
    "nombre": "COMPUCEL",
    "eslogan": "Servicio técnico",
    "direccion": "Calle 1 # 2-3",
    "ciudad": "Bucaramanga",
    "telefonos": "300 000 0000",
    "nit": "123-4",
    "responsable": "El jefe",
    "nota_legal": "Garantía de 30 días.",
    "umbral_stock_bajo": 3,
}


async def test_empleado_lee_pero_no_edita(empleado: AsyncClient) -> None:
    r = await empleado.get("/api/ajustes")
    assert r.status_code == 200 and r.json()["nombre"] == "Mi taller"
    assert (await empleado.put("/api/ajustes", json=AJUSTES)).status_code == 403


async def test_admin_guarda_ajustes(admin: AsyncClient, empleado: AsyncClient) -> None:
    r = await admin.put("/api/ajustes", json={**AJUSTES, "nombre": "  COMPUCEL  "})
    assert r.status_code == 200
    assert r.json()["nombre"] == "COMPUCEL"
    assert (await empleado.get("/api/ajustes")).json() == AJUSTES


async def test_validaciones(admin: AsyncClient) -> None:
    assert (await admin.put("/api/ajustes", json={**AJUSTES, "nombre": "  "})).status_code == 422
    r = await admin.put("/api/ajustes", json={**AJUSTES, "umbral_stock_bajo": 99})
    assert r.status_code == 422


async def test_nombre_publico_sin_sesion(cliente: AsyncClient) -> None:
    assert (await cliente.get("/api/ajustes/publico")).json() == {"nombre": "Mi taller"}
    assert (await cliente.get("/api/ajustes")).status_code == 401


async def test_salud_sin_sesion(cliente: AsyncClient) -> None:
    assert (await cliente.get("/api/salud")).json() == {"ok": True}


async def test_manifiesto_pwa_con_el_nombre_del_negocio(cliente: AsyncClient) -> None:
    r = await cliente.get("/api/ajustes/manifest.webmanifest")
    assert r.status_code == 200 and r.headers["content-type"].startswith(
        "application/manifest+json"
    )
    assert r.json()["name"] == "Mi taller" and r.json()["display"] == "standalone"


async def test_encabezados_de_seguridad(cliente: AsyncClient) -> None:
    h = (await cliente.get("/api/salud")).headers
    assert h["x-frame-options"] == "DENY" and h["x-content-type-options"] == "nosniff"
    assert "camera=(self)" in h["permissions-policy"]
