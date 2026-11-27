from httpx import AsyncClient

from tests.test_facturas import movimientos, producto, stock


async def _agregar(c: AsyncClient, **datos) -> dict:
    r = await c.post("/api/pedidos/lista", json=datos)
    assert r.status_code == 201, r.text
    return r.json()


async def test_solo_admin(empleado: AsyncClient) -> None:
    assert (await empleado.get("/api/pedidos/lista")).status_code == 403
    assert (await empleado.get("/api/pedidos")).status_code == 403
    r = await empleado.post("/api/pedidos/recibir", json={"ids": [1]})
    assert r.status_code == 403


async def test_lista_suma_el_mismo_producto(admin: AsyncClient) -> None:
    p = await producto(admin, "Pantalla A10", stock=1, costo=40000)
    await _agregar(
        admin, nombre="Pantalla A10", producto_id=p["id"], cantidad=2, costo_unitario=40000
    )
    # Escrito a mano con otras mayúsculas: se enlaza al producto y se suma.
    lista = await _agregar(admin, nombre="pantalla a10", cantidad=1, costo_unitario=38000)
    assert len(lista["items"]) == 1
    linea = lista["items"][0]
    assert (
        linea["cantidad"],
        linea["costo_unitario"],
        linea["producto_id"],
        linea["stock_actual"],
    ) == (
        3,
        38000,
        p["id"],
        1,
    )
    assert lista["total"] == 3 * 38000


async def test_sin_costo_usa_el_ultimo_precio_de_compra(admin: AsyncClient) -> None:
    p = await producto(admin, "Mica", costo=3500)
    lista = await _agregar(admin, nombre="Mica", producto_id=p["id"])
    assert lista["items"][0]["costo_unitario"] == 3500


async def test_producto_nuevo_exige_precio_de_venta(admin: AsyncClient) -> None:
    r = await admin.post("/api/pedidos/lista", json={"nombre": "Funda X", "costo_unitario": 5000})
    assert r.status_code == 422
    lista = await _agregar(admin, nombre="Funda X", costo_unitario=5000, precio_venta=15000)
    assert lista["items"][0]["producto_id"] is None


async def test_editar_marcar_y_quitar(admin: AsyncClient) -> None:
    lista = await _agregar(admin, nombre="Funda X", costo_unitario=5000, precio_venta=15000)
    lid = lista["items"][0]["id"]
    lista = (
        await admin.patch(f"/api/pedidos/lista/{lid}", json={"cantidad": 4, "marcado": True})
    ).json()
    assert (lista["items"][0]["cantidad"], lista["items"][0]["marcado"]) == (4, True)
    lista = (await admin.delete(f"/api/pedidos/lista/{lid}")).json()
    assert lista["items"] == []


async def test_recibir_suma_stock_crea_productos_y_guarda_historial(admin: AsyncClient) -> None:
    existente = await producto(admin, "Pantalla A10", stock=1, costo=40000, venta=90000)
    await _agregar(
        admin, nombre="Pantalla A10", producto_id=existente["id"], cantidad=2, costo_unitario=38000
    )
    await _agregar(
        admin,
        nombre="Funda X",
        cantidad=5,
        costo_unitario=5000,
        precio_venta=15000,
        codigo_barras="777",
    )
    lista = await _agregar(
        admin, nombre="Cable USB-C", cantidad=3, costo_unitario=4000, precio_venta=12000
    )
    ids = [i["id"] for i in lista["items"][:2]]  # se reciben dos; el cable sigue pendiente

    r = await admin.post("/api/pedidos/recibir", json={"ids": ids, "proveedor": "Distribuidora"})
    assert r.status_code == 201, r.text
    pedido = r.json()
    assert (pedido["proveedor"], pedido["total"], pedido["lineas"]) == (
        "Distribuidora",
        2 * 38000 + 5 * 5000,
        2,
    )

    # Existente: suma stock y actualiza el costo.
    p = (await admin.get(f"/api/productos/{existente['id']}")).json()
    assert (p["stock"], p["costo"], p["precio_venta"]) == (3, 38000, 90000)
    assert (await movimientos(admin, existente["id"]))[0] == (
        "ENTRADA",
        2,
        f"Recepción Pedido #{pedido['id']}",
    )
    # Nuevo: creado con su precio de venta y su código.
    funda = (await admin.get("/api/productos/codigo/777")).json()
    assert (funda["nombre"], funda["stock"], funda["costo"], funda["precio_venta"]) == (
        "Funda X",
        5,
        5000,
        15000,
    )

    # La lista conserva solo lo no recibido; el historial guarda las líneas.
    restante = (await admin.get("/api/pedidos/lista")).json()["items"]
    assert [i["nombre"] for i in restante] == ["Cable USB-C"]
    historial = (await admin.get("/api/pedidos")).json()
    assert historial["total"] == 1
    detalle = (await admin.get(f"/api/pedidos/{pedido['id']}")).json()
    assert {i["nombre"] for i in detalle["items"]} == {"Pantalla A10", "Funda X"}

    # Recibir otra vez lo mismo no duplica.
    assert (await admin.post("/api/pedidos/recibir", json={"ids": ids})).status_code == 409


async def test_recibir_reactiva_un_archivado(admin: AsyncClient) -> None:
    viejo = await producto(admin, "Batería J7", stock=0)
    await admin.post(f"/api/productos/{viejo['id']}/archivar")
    lista = await _agregar(
        admin, nombre="batería j7", cantidad=2, costo_unitario=20000, precio_venta=50000
    )
    await admin.post("/api/pedidos/recibir", json={"ids": [lista["items"][0]["id"]]})
    p = (await admin.get(f"/api/productos/{viejo['id']}")).json()
    assert (p["activo"], p["stock"]) == (True, 2)
    assert (await admin.get("/api/productos?q=bateria j7")).json()["total"] <= 1


async def test_codigo_ocupado_no_cancela_la_recepcion(admin: AsyncClient) -> None:
    await admin.post(
        "/api/productos", json={"nombre": "Otro", "precio_venta": 1, "codigo_barras": "123"}
    )
    lista = await _agregar(
        admin, nombre="Nuevo", cantidad=1, costo_unitario=1, precio_venta=2, codigo_barras="123"
    )
    r = await admin.post("/api/pedidos/recibir", json={"ids": [lista["items"][0]["id"]]})
    assert r.status_code == 201
    nuevo = (await admin.get("/api/productos?q=Nuevo")).json()["items"][0]
    assert nuevo["codigo_barras"] is None and await stock(admin, nuevo["id"]) == 1
