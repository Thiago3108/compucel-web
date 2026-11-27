from httpx import AsyncClient

from tests.test_recibos import crear_recibo


async def producto(
    c: AsyncClient, nombre: str, stock: int = 5, venta: int = 10000, costo: int = 4000
) -> dict:
    r = await c.post(
        "/api/productos",
        json={"nombre": nombre, "precio_venta": venta, "costo": costo, "stock_inicial": stock},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def stock(c: AsyncClient, producto_id: int) -> int:
    return (await c.get(f"/api/productos/{producto_id}")).json()["stock"]


async def movimientos(c: AsyncClient, producto_id: int) -> list[tuple[str, int, str]]:
    items = (await c.get(f"/api/movimientos?producto_id={producto_id}")).json()["items"]
    return [(m["tipo"], m["cantidad"], m["razon"]) for m in items]


# --- Venta ----------------------------------------------------------------------------


async def test_venta_descuenta_stock_y_deja_movimientos(empleado: AsyncClient) -> None:
    mica = await producto(empleado, "Mica")
    cargador = await producto(empleado, "Cargador", venta=25000)
    r = await empleado.post(
        "/api/facturas",
        json={
            "nombre_cliente": "Pedro",
            "articulos": [
                {
                    "producto_id": mica["id"],
                    "cantidad": 1,
                    "precio_unitario": 8000,
                },  # con descuento
                {"producto_id": cargador["id"], "cantidad": 1, "precio_unitario": 25000},
                {"producto_id": mica["id"], "cantidad": 1, "precio_unitario": 9999},  # se suma
            ],
        },
    )
    assert r.status_code == 201, r.text
    f = r.json()
    assert f["total"] == 2 * 8000 + 25000 and f["a_pagar"] == f["total"]
    assert f["usuario_nombre"] == "Ana"
    lineas = {
        a["nombre"]: (a["cantidad"], a["precio_unitario"], a["costo_unitario"])
        for a in f["articulos"]
    }
    assert lineas == {"Mica": (2, 8000, None), "Cargador": (1, 25000, None)}  # empleado: sin costos

    assert await stock(empleado, mica["id"]) == 3
    assert (await movimientos(empleado, mica["id"]))[0] == (
        "SALIDA",
        2,
        f"Venta Factura #{f['id']}",
    )


async def test_sin_stock_no_se_guarda_nada(empleado: AsyncClient) -> None:
    a = await producto(empleado, "A", stock=5)
    b = await producto(empleado, "B", stock=1)
    r = await empleado.post(
        "/api/facturas",
        json={
            "nombre_cliente": "Pedro",
            "articulos": [
                {"producto_id": a["id"], "cantidad": 2, "precio_unitario": 1},
                {"producto_id": b["id"], "cantidad": 2, "precio_unitario": 1},
            ],
        },
    )
    assert r.status_code == 409 and '"B"' in r.json()["detail"]
    assert await stock(empleado, a["id"]) == 5  # tampoco se descontó el que sí alcanzaba
    assert (await empleado.get("/api/facturas")).json()["total"] == 0


async def test_validaciones_de_venta(empleado: AsyncClient) -> None:
    a = await producto(empleado, "A")
    malos = [
        {
            "nombre_cliente": "  ",
            "articulos": [{"producto_id": a["id"], "cantidad": 1, "precio_unitario": 1}],
        },
        {
            "nombre_cliente": "X",
            "articulos": [{"producto_id": a["id"], "cantidad": 0, "precio_unitario": 1}],
        },
        {
            "nombre_cliente": "X",
            "articulos": [{"producto_id": a["id"], "cantidad": 1, "precio_unitario": -1}],
        },
        {"nombre_cliente": "X", "articulos": []},
    ]
    for malo in malos:
        assert (await empleado.post("/api/facturas", json=malo)).status_code == 422, malo
    r = await empleado.post(
        "/api/facturas",
        json={
            "nombre_cliente": "X",
            "articulos": [{"producto_id": 999, "cantidad": 1, "precio_unitario": 1}],
        },
    )
    assert r.status_code == 404


async def test_admin_ve_costos_y_listado(admin: AsyncClient) -> None:
    a = await producto(admin, "A", costo=4000)
    for cliente in ("Pedro", "María"):
        await admin.post(
            "/api/facturas",
            json={
                "nombre_cliente": cliente,
                "articulos": [{"producto_id": a["id"], "cantidad": 1, "precio_unitario": 10000}],
            },
        )
    lista = (await admin.get("/api/facturas")).json()
    assert lista["total"] == 2 and lista["suma_total"] == 20000
    assert lista["items"][0]["nombre_cliente"] == "María"  # la más reciente primero
    assert (await admin.get("/api/facturas?q=pedro")).json()["total"] == 1
    f = (await admin.get(f"/api/facturas/{lista['items'][0]['id']}")).json()
    assert f["articulos"][0]["costo_unitario"] == 4000


# --- Cobro de recibo -------------------------------------------------------------------


async def test_cobrar_con_servicio_descuenta_abono(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)  # precio 90000, abono 20000
    f = (
        await empleado.post(
            f"/api/recibos/{r['id']}/cobrar",
            json={"servicio": 90000, "descripcion_servicio": "Cambio de pantalla"},
        )
    ).json()
    assert (f["total"], f["abono_aplicado"], f["a_pagar"]) == (90000, 20000, 70000)
    assert f["recibo_id"] == r["id"] and f["recibo_referencia"] == "Samsung A10"
    assert f["nombre_cliente"] == "Carlos Pérez" and f["articulos"] == []

    recibo = (await empleado.get(f"/api/recibos/{r['id']}")).json()
    assert recibo["estado"] == "ENTREGADO" and recibo["factura_id"] == f["id"]
    assert recibo["fecha_arreglado"] and recibo["fecha_entrega_real"]
    # No se cobra dos veces.
    assert (
        await empleado.post(f"/api/recibos/{r['id']}/cobrar", json={"servicio": 1})
    ).status_code == 409


async def test_cobrar_con_repuestos(empleado: AsyncClient) -> None:
    pantalla = await producto(empleado, "Pantalla A10", stock=2, venta=80000)
    r = await crear_recibo(empleado)
    f = (
        await empleado.post(
            f"/api/recibos/{r['id']}/cobrar",
            json={
                "repuestos": [
                    {"producto_id": pantalla["id"], "cantidad": 1, "precio_unitario": 90000}
                ]
            },
        )
    ).json()
    assert (f["total"], f["servicio"], f["a_pagar"]) == (90000, 0, 70000)
    assert await stock(empleado, pantalla["id"]) == 1
    assert (await movimientos(empleado, pantalla["id"]))[0] == (
        "SALIDA",
        1,
        f"Reparación Recibo #{r['id']}",
    )


async def test_cobro_sin_nada_o_sin_stock(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)
    assert (await empleado.post(f"/api/recibos/{r['id']}/cobrar", json={})).status_code == 422
    agotado = await producto(empleado, "Agotado", stock=0)
    res = await empleado.post(
        f"/api/recibos/{r['id']}/cobrar",
        json={"repuestos": [{"producto_id": agotado["id"], "cantidad": 1, "precio_unitario": 1}]},
    )
    assert res.status_code == 409
    # El recibo no cambió.
    assert (await empleado.get(f"/api/recibos/{r['id']}")).json()["estado"] == "SIN_ARREGLAR"


async def test_abono_mayor_que_total_no_da_negativo(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)  # abono 20000
    f = (await empleado.post(f"/api/recibos/{r['id']}/cobrar", json={"servicio": 15000})).json()
    assert f["a_pagar"] == 0


# --- Editar y anular -------------------------------------------------------------------


async def _venta(c: AsyncClient, *lineas: tuple[int, int]) -> dict:
    r = await c.post(
        "/api/facturas",
        json={
            "nombre_cliente": "Pedro",
            "articulos": [
                {"producto_id": p, "cantidad": n, "precio_unitario": 10000} for p, n in lineas
            ],
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_editar_aplica_solo_la_diferencia(admin: AsyncClient) -> None:
    a = await producto(admin, "A", stock=5)
    b = await producto(admin, "B", stock=5)
    c = await producto(admin, "C", stock=5)
    f = await _venta(admin, (a["id"], 2), (b["id"], 1))  # A=3, B=4

    r = await admin.put(
        f"/api/facturas/{f['id']}",
        json={
            "nombre_cliente": "Pedro Gómez",
            "articulos": [
                {"producto_id": a["id"], "cantidad": 3, "precio_unitario": 9000},  # +1
                {
                    "producto_id": c["id"],
                    "cantidad": 1,
                    "precio_unitario": 10000,
                },  # nuevo; B se quita
            ],
        },
    )
    assert r.status_code == 200, r.text
    nueva = r.json()
    assert nueva["total"] == 3 * 9000 + 10000 and nueva["nombre_cliente"] == "Pedro Gómez"
    assert [await stock(admin, p["id"]) for p in (a, b, c)] == [2, 5, 4]
    razon = f"Edición Factura #{f['id']}"
    assert (await movimientos(admin, a["id"]))[0] == ("SALIDA", 1, razon)
    assert (await movimientos(admin, b["id"]))[0] == ("ENTRADA", 1, razon)


async def test_editar_sin_stock_no_cambia_nada(admin: AsyncClient) -> None:
    a = await producto(admin, "A", stock=2)
    f = await _venta(admin, (a["id"], 1))
    r = await admin.put(
        f"/api/facturas/{f['id']}",
        json={
            "nombre_cliente": "Pedro",
            "articulos": [{"producto_id": a["id"], "cantidad": 5, "precio_unitario": 1}],
        },
    )
    assert r.status_code == 409
    assert await stock(admin, a["id"]) == 1
    assert (await admin.get(f"/api/facturas/{f['id']}")).json()["articulos"][0]["cantidad"] == 1


async def test_anular_devuelve_stock_y_reabre_recibo(admin: AsyncClient) -> None:
    a = await producto(admin, "A", stock=3)
    r = await crear_recibo(admin)
    f = (
        await admin.post(
            f"/api/recibos/{r['id']}/cobrar",
            json={"repuestos": [{"producto_id": a["id"], "cantidad": 2, "precio_unitario": 1000}]},
        )
    ).json()
    await admin.post(f"/api/productos/{a['id']}/archivar")  # aunque esté archivado, vuelve el stock

    assert (await admin.delete(f"/api/facturas/{f['id']}")).status_code == 204
    assert await stock(admin, a["id"]) == 3
    assert (await movimientos(admin, a["id"]))[0] == ("ENTRADA", 2, f"Anulación Factura #{f['id']}")
    recibo = (await admin.get(f"/api/recibos/{r['id']}")).json()
    assert recibo["estado"] == "ARREGLADO" and recibo["fecha_entrega_real"] is None
    assert recibo["factura_id"] is None
    assert (await admin.get(f"/api/facturas/{f['id']}")).status_code == 404


async def test_empleado_no_edita_ni_anula(admin: AsyncClient, empleado: AsyncClient) -> None:
    a = await producto(admin, "A")
    f = await _venta(empleado, (a["id"], 1))
    assert (await empleado.delete(f"/api/facturas/{f['id']}")).status_code == 403
    r = await empleado.put(
        f"/api/facturas/{f['id']}", json={"nombre_cliente": "X", "articulos": []}
    )
    assert r.status_code == 403
