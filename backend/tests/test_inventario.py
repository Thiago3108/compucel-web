from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import update

from app.core.database import SesionLocal
from app.models import Movimiento

PANTALLA = {
    "nombre": "Pantalla Samsung A10",
    "costo": 45000,
    "precio_venta": 90000,
    "stock_inicial": 3,
    "ubicacion": "Cajón 2",
    "codigo_barras": "7701234567890",
}


async def _crear(c: AsyncClient, **cambios) -> dict:
    r = await c.post("/api/productos", json={**PANTALLA, **cambios})
    assert r.status_code == 201, r.text
    return r.json()


# --- Crear y consultar -----------------------------------------------------------------


async def test_crear_con_stock_inicial_deja_movimiento(admin: AsyncClient) -> None:
    p = await _crear(admin)
    assert p["stock"] == 3 and p["costo"] == 45000 and p["activo"]

    movs = (await admin.get(f"/api/movimientos?producto_id={p['id']}")).json()
    assert movs["total"] == 1 and movs["entradas"] == 3
    m = movs["items"][0]
    assert (m["tipo"], m["cantidad"], m["razon"], m["usuario_nombre"]) == (
        "ENTRADA",
        3,
        "Stock inicial",
        "Jefe",
    )


async def test_sin_stock_inicial_no_hay_movimiento(admin: AsyncClient) -> None:
    p = await _crear(admin, stock_inicial=0, codigo_barras=None)
    assert (await admin.get(f"/api/movimientos?producto_id={p['id']}")).json()["total"] == 0


async def test_empleado_no_ve_costos(admin: AsyncClient, empleado: AsyncClient) -> None:
    p = await _crear(admin)
    assert (await empleado.get(f"/api/productos/{p['id']}")).json()["costo"] is None
    assert (await empleado.get("/api/productos")).json()["items"][0]["costo"] is None
    assert (await empleado.get("/api/productos/resumen")).json()["valor_costo"] is None
    assert (await admin.get("/api/productos/resumen")).json()["valor_costo"] == 3 * 45000


async def test_empleado_crea_pero_no_edita_ni_archiva(empleado: AsyncClient) -> None:
    p = await _crear(empleado)
    assert p["costo"] is None  # lo guardó, pero no lo ve
    assert (
        await empleado.patch(f"/api/productos/{p['id']}", json={"precio_venta": 1})
    ).status_code == 403
    assert (await empleado.post(f"/api/productos/{p['id']}/archivar")).status_code == 403
    assert (await empleado.get("/api/productos?filtro=archivados")).status_code == 403


async def test_nombre_y_codigo_unicos_con_mensaje_claro(admin: AsyncClient) -> None:
    await _crear(admin)
    r = await admin.post("/api/productos", json={**PANTALLA, "nombre": "pantalla samsung a10 "})
    assert r.status_code == 409 and "Ya existe" in r.json()["detail"]
    r = await admin.post("/api/productos", json={**PANTALLA, "nombre": "Otro"})
    assert r.status_code == 409 and "7701234567890" in r.json()["detail"]


async def test_validaciones(admin: AsyncClient) -> None:
    for malo in ({"nombre": "  "}, {"precio_venta": -1}, {"stock_inicial": -2}, {"costo": "abc"}):
        assert (await admin.post("/api/productos", json={**PANTALLA, **malo})).status_code == 422


async def test_codigo_vacio_es_sin_codigo(admin: AsyncClient) -> None:
    a = await _crear(admin, nombre="A", codigo_barras="  ")
    b = await _crear(admin, nombre="B", codigo_barras="")
    assert a["codigo_barras"] is None and b["codigo_barras"] is None


# --- Búsqueda y filtros ----------------------------------------------------------------


async def test_busqueda_por_palabras_y_por_codigo(admin: AsyncClient) -> None:
    await _crear(admin)
    await _crear(admin, nombre="Pantalla iPhone 11", codigo_barras="111")
    await _crear(admin, nombre="Batería Samsung A10", codigo_barras="222")

    def nombres(r) -> list[str]:
        return [p["nombre"] for p in r.json()["items"]]

    assert nombres(await admin.get("/api/productos?q=a10 pantalla")) == ["Pantalla Samsung A10"]
    assert nombres(await admin.get("/api/productos?q=SAMSUNG")) == [
        "Batería Samsung A10",
        "Pantalla Samsung A10",
    ]
    assert nombres(await admin.get("/api/productos?q=111")) == ["Pantalla iPhone 11"]
    # Los comodines de SQL se buscan literalmente.
    assert (await admin.get("/api/productos?q=%25")).json()["total"] == 0


async def test_paginacion(admin: AsyncClient) -> None:
    for i in range(5):
        await _crear(admin, nombre=f"Producto {i}", codigo_barras=None)
    r = (await admin.get("/api/productos?limite=2&offset=2")).json()
    assert r["total"] == 5 and [p["nombre"] for p in r["items"]] == ["Producto 2", "Producto 3"]


async def test_stock_bajo_usa_el_umbral_de_ajustes(admin: AsyncClient) -> None:
    await _crear(admin, nombre="Pocos", stock_inicial=1, codigo_barras=None)
    await _crear(admin, nombre="Muchos", stock_inicial=10, codigo_barras=None)
    r = (await admin.get("/api/productos?filtro=stock_bajo")).json()
    assert [p["nombre"] for p in r["items"]] == ["Pocos"]  # umbral por defecto: 2
    resumen = (await admin.get("/api/productos/resumen")).json()
    assert resumen | {} == {
        "productos": 2,
        "unidades": 11,
        "stock_bajo": 1,
        "umbral_stock_bajo": 2,
        "valor_costo": 11 * 45000,
    }


async def test_buscar_por_codigo(empleado: AsyncClient) -> None:
    p = await _crear(empleado)
    assert (await empleado.get("/api/productos/codigo/7701234567890")).json()["id"] == p["id"]
    r = await empleado.get("/api/productos/codigo/000")
    assert r.status_code == 404 and "000" in r.json()["detail"]


# --- Editar, archivar, restaurar -------------------------------------------------------


async def test_editar_no_toca_el_stock(admin: AsyncClient) -> None:
    p = await _crear(admin)
    r = await admin.patch(
        f"/api/productos/{p['id']}", json={"precio_venta": 95000, "stock": 999, "nombre": None}
    )
    assert r.status_code == 200
    assert (r.json()["precio_venta"], r.json()["stock"], r.json()["nombre"]) == (
        95000,
        3,
        PANTALLA["nombre"],
    )


async def test_editar_quita_codigo_solo_si_se_envia(admin: AsyncClient) -> None:
    p = await _crear(admin)
    r = await admin.patch(f"/api/productos/{p['id']}", json={"ubicacion": "Vitrina"})
    assert r.json()["codigo_barras"] == "7701234567890"
    r = await admin.patch(f"/api/productos/{p['id']}", json={"codigo_barras": None})
    assert r.json()["codigo_barras"] is None


async def test_editar_a_nombre_de_otro_choca(admin: AsyncClient) -> None:
    await _crear(admin)
    otro = await _crear(admin, nombre="Otro", codigo_barras=None)
    r = await admin.patch(f"/api/productos/{otro['id']}", json={"nombre": PANTALLA["nombre"]})
    assert r.status_code == 409


async def test_archivar_y_restaurar(admin: AsyncClient) -> None:
    p = await _crear(admin)
    await admin.post(f"/api/productos/{p['id']}/archivar")
    assert (await admin.get("/api/productos")).json()["total"] == 0
    assert (await admin.get("/api/productos?filtro=archivados")).json()["total"] == 1
    # Archivado: se puede crear otro con el mismo nombre y código...
    nuevo = await _crear(admin)
    # ...pero entonces el viejo no se puede restaurar sin cambiarle el nombre.
    assert (await admin.post(f"/api/productos/{p['id']}/restaurar")).status_code == 409
    await admin.post(f"/api/productos/{nuevo['id']}/archivar")
    r = await admin.post(f"/api/productos/{p['id']}/restaurar")
    assert r.status_code == 200 and r.json()["activo"]


# --- Movimientos -----------------------------------------------------------------------


async def test_entrada_y_salida(empleado: AsyncClient) -> None:
    p = await _crear(empleado)
    url = f"/api/productos/{p['id']}/movimientos"
    r = await empleado.post(url, json={"tipo": "ENTRADA", "cantidad": 5, "razon": "Compra"})
    assert r.status_code == 201 and r.json()["producto"]["stock"] == 8
    assert r.json()["movimiento"]["usuario_nombre"] == "Ana"
    r = await empleado.post(url, json={"tipo": "SALIDA", "cantidad": 8, "razon": "Dañado"})
    assert r.json()["producto"]["stock"] == 0


async def test_salida_mayor_al_stock_no_cambia_nada(empleado: AsyncClient) -> None:
    p = await _crear(empleado)
    url = f"/api/productos/{p['id']}/movimientos"
    r = await empleado.post(url, json={"tipo": "SALIDA", "cantidad": 4, "razon": "Venta"})
    assert r.status_code == 409 and "hay 3" in r.json()["detail"]
    assert (await empleado.get(f"/api/productos/{p['id']}")).json()["stock"] == 3
    movs = (await empleado.get(f"/api/movimientos?producto_id={p['id']}")).json()
    assert movs["total"] == 1  # solo el stock inicial


async def test_movimiento_invalido(admin: AsyncClient) -> None:
    p = await _crear(admin)
    url = f"/api/productos/{p['id']}/movimientos"
    for malo in (
        {"tipo": "ENTRADA", "cantidad": 0, "razon": "x"},
        {"tipo": "ENTRADA", "cantidad": 1, "razon": "  "},
        {"tipo": "OTRO", "cantidad": 1, "razon": "x"},
    ):
        assert (await admin.post(url, json=malo)).status_code == 422
    assert (
        await admin.post(
            "/api/productos/999/movimientos", json={"tipo": "ENTRADA", "cantidad": 1, "razon": "x"}
        )
    ).status_code == 404


async def test_no_se_mueve_stock_de_un_archivado(admin: AsyncClient) -> None:
    p = await _crear(admin)
    await admin.post(f"/api/productos/{p['id']}/archivar")
    r = await admin.post(
        f"/api/productos/{p['id']}/movimientos",
        json={"tipo": "ENTRADA", "cantidad": 1, "razon": "Compra"},
    )
    assert r.status_code == 409 and "archivado" in r.json()["detail"]


async def test_filtros_de_movimientos(admin: AsyncClient) -> None:
    a = await _crear(admin, nombre="A", codigo_barras=None)
    b = await _crear(admin, nombre="B", codigo_barras=None, stock_inicial=1)
    await admin.post(
        f"/api/productos/{a['id']}/movimientos",
        json={"tipo": "SALIDA", "cantidad": 2, "razon": "Venta"},
    )
    # Un movimiento viejo para probar el filtro de fechas.
    async with SesionLocal() as db:
        await db.execute(
            update(Movimiento)
            .where(Movimiento.producto_id == b["id"])
            .values(fecha=datetime.now(UTC) - timedelta(days=10))
        )
        await db.commit()

    todos = (await admin.get("/api/movimientos")).json()
    assert todos["total"] == 3 and (todos["entradas"], todos["salidas"]) == (4, 2)
    # El más reciente primero.
    assert todos["items"][0]["razon"] == "Venta"

    salidas = (await admin.get("/api/movimientos?tipo=SALIDA")).json()
    # Los totales no dependen del filtro de tipo.
    assert salidas["total"] == 1 and (salidas["entradas"], salidas["salidas"]) == (4, 2)

    hoy = datetime.now(UTC).date().isoformat()
    recientes = (await admin.get(f"/api/movimientos?desde={hoy}&hasta={hoy}")).json()
    assert {m["producto_nombre"] for m in recientes["items"]} == {"A"}
