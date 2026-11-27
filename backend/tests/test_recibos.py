from datetime import UTC, datetime, timedelta

from httpx import AsyncClient

MANANA = (datetime.now(UTC) + timedelta(days=1)).isoformat()
CLIENTE = {"nombre": "Carlos Pérez", "telefono": "3001234567", "cedula": "1098"}
EQUIPO = {
    "referencia": "Samsung A10",
    "procedimiento": "Cambio de pantalla",
    "precio": 90000,
    "abono": 20000,
}


async def crear_recibo(c: AsyncClient, **cambios) -> dict:
    datos = {"cliente": CLIENTE, "fecha_entrega_estimada": MANANA, "equipos": [EQUIPO], **cambios}
    r = await c.post("/api/recibos", json=datos)
    assert r.status_code == 201, r.text
    return r.json()[0]


async def test_crear_varios_equipos_quedan_juntos(empleado: AsyncClient) -> None:
    r = await empleado.post(
        "/api/recibos",
        json={
            "cliente": CLIENTE,
            "fecha_entrega_estimada": MANANA,
            "equipos": [EQUIPO, {**EQUIPO, "referencia": "iPhone 11", "clave": "1234"}],
        },
    )
    assert r.status_code == 201
    a, b = r.json()
    assert a["fecha_registro"] == b["fecha_registro"] and a["usuario_nombre"] == "Ana"
    assert b["clave_dispositivo"] == "1234" and a["clave_dispositivo"] is None

    detalle = (await empleado.get(f"/api/recibos/{a['id']}")).json()
    assert [h["referencia_celular"] for h in detalle["hermanos"]] == ["iPhone 11"]
    assert detalle["estado"] == "SIN_ARREGLAR" and detalle["factura_id"] is None


async def test_validaciones(empleado: AsyncClient) -> None:
    malos = [
        {"equipos": []},
        {"equipos": [{**EQUIPO, "abono": 100000}]},  # abono > precio
        {"cliente": {**CLIENTE, "telefono": " "}},
        {"fecha_entrega_estimada": "2026-12-01T10:00:00"},  # sin zona horaria
    ]
    for malo in malos:
        datos = {"cliente": CLIENTE, "fecha_entrega_estimada": MANANA, "equipos": [EQUIPO], **malo}
        assert (await empleado.post("/api/recibos", json=datos)).status_code == 422, malo


async def test_flujo_de_estados_y_entrega_sin_cobro(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)
    url = f"/api/recibos/{r['id']}"
    arreglado = (await empleado.post(f"{url}/arreglado")).json()
    assert arreglado["estado"] == "ARREGLADO" and arreglado["fecha_arreglado"]
    assert (await empleado.post(f"{url}/arreglado")).status_code == 409

    entregado = (await empleado.post(f"{url}/entregar-sin-cobro")).json()
    assert entregado["estado"] == "ENTREGADO" and entregado["fecha_entrega_real"]
    # Entregado: ya no se edita ni se cobra.
    assert (await empleado.post(f"{url}/entregar-sin-cobro")).status_code == 409
    editar = {**EQUIPO, "cliente": CLIENTE, "fecha_entrega_estimada": MANANA}
    assert (await empleado.put(url, json=editar)).status_code == 409
    assert (await empleado.post(f"{url}/cobrar", json={"servicio": 1})).status_code == 409


async def test_editar(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)
    datos = {
        **EQUIPO,
        "referencia": "Samsung A20",
        "clave": "",
        "cliente": {**CLIENTE, "telefono": "311"},
        "fecha_entrega_estimada": MANANA,
    }
    nuevo = (await empleado.put(f"/api/recibos/{r['id']}", json=datos)).json()
    assert nuevo["referencia_celular"] == "Samsung A20" and nuevo["telefono_cliente"] == "311"


async def test_listar_con_pestanas_y_busqueda(empleado: AsyncClient) -> None:
    a = await crear_recibo(empleado)
    await crear_recibo(empleado, cliente={**CLIENTE, "nombre": "Luisa Gómez", "telefono": "320"})
    await empleado.post(f"/api/recibos/{a['id']}/arreglado")

    todos = (await empleado.get("/api/recibos")).json()
    assert todos["total"] == 2
    assert todos["conteos"] == {"SIN_ARREGLAR": 1, "ARREGLADO": 1, "ENTREGADO": 0}

    sin_arreglar = (await empleado.get("/api/recibos?estado=SIN_ARREGLAR")).json()
    assert [r["nombre_cliente"] for r in sin_arreglar["items"]] == ["Luisa Gómez"]

    # Busca por cliente, teléfono, equipo o número de recibo.
    for q, esperado in (("luisa", 1), ("320", 1), ("a10 samsung", 2), (f"#{a['id']}", 1)):
        assert (await empleado.get(f"/api/recibos?q={q.replace('#', '%23')}")).json()[
            "total"
        ] == esperado, q


async def test_eliminar_solo_admin_y_sin_factura(admin: AsyncClient, empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)
    assert (await empleado.delete(f"/api/recibos/{r['id']}")).status_code == 403
    assert (await admin.delete(f"/api/recibos/{r['id']}")).status_code == 204
    assert (await admin.get(f"/api/recibos/{r['id']}")).status_code == 404

    cobrado = await crear_recibo(empleado)
    await empleado.post(f"/api/recibos/{cobrado['id']}/cobrar", json={"servicio": 50000})
    r = await admin.delete(f"/api/recibos/{cobrado['id']}")
    assert r.status_code == 409 and "anúlala" in r.json()["detail"]


async def test_clientes_sugeridos(empleado: AsyncClient) -> None:
    await crear_recibo(empleado)
    await crear_recibo(
        empleado, cliente={**CLIENTE, "nombre": "carlos pérez ", "telefono": "999", "cedula": ""}
    )
    sugeridos = (await empleado.get("/api/clientes?q=CARLOS")).json()
    assert len(sugeridos) == 1
    c = sugeridos[0]
    # Último teléfono y última cédula no vacía.
    assert (c["telefono"], c["cedula"], c["visitas"]) == ("999", "1098", 2)
    assert (await empleado.get("/api/clientes?q=")).json() == []
