from datetime import UTC, date, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import update

from app.core.database import SesionLocal
from app.models import Factura, Movimiento, Producto, Recibo
from tests.test_facturas import producto
from tests.test_recibos import crear_recibo


async def _vender(c: AsyncClient, cliente: str, *lineas: tuple[int, int, int]) -> dict:
    r = await c.post(
        "/api/facturas",
        json={
            "nombre_cliente": cliente,
            "articulos": [
                {"producto_id": p, "cantidad": n, "precio_unitario": precio}
                for p, n, precio in lineas
            ],
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _mover_fechas(modelo, columna, dias_atras: int, *condiciones) -> None:
    async with SesionLocal() as db:
        await db.execute(
            update(modelo)
            .where(*condiciones)
            .values({columna: datetime.now(UTC) - timedelta(days=dias_atras)})
        )
        await db.commit()


async def test_solo_admin(empleado: AsyncClient) -> None:
    for ruta in ("ventas", "productos", "estancados", "reparaciones", "empleados", "clientes"):
        assert (await empleado.get(f"/api/informes/{ruta}")).status_code == 403, ruta


async def test_periodo_invalido(admin: AsyncClient) -> None:
    r = await admin.get("/api/informes/ventas?desde=2026-02-01&hasta=2026-01-01")
    assert r.status_code == 422


async def test_ventas_y_ganancia(admin: AsyncClient) -> None:
    mica = await producto(admin, "Mica", stock=10, costo=2000, venta=10000)
    sin_costo = await producto(admin, "Regalo", stock=10, costo=0, venta=5000)
    await _vender(admin, "Ana", (mica["id"], 2, 10000))  # 20000, costo 4000
    await _vender(
        admin, "Luis", (mica["id"], 1, 8000), (sin_costo["id"], 1, 5000)
    )  # 13000, costo 2000
    r = await crear_recibo(admin)
    await admin.post(f"/api/recibos/{r['id']}/cobrar", json={"servicio": 50000})  # servicio
    # Una venta vieja (fuera de los últimos 30 días, dentro del periodo anterior).
    vieja = await _vender(admin, "Viejo", (mica["id"], 1, 7000))
    await _mover_fechas(Factura, "fecha", 40, Factura.id == vieja["id"])

    v = (await admin.get("/api/informes/ventas")).json()
    res = v["resumen"]
    assert res["total"] == 20000 + 13000 + 50000
    assert (res["facturas"], res["servicios"], res["productos"]) == (3, 50000, 33000)
    assert res["costo"] == 6000 and res["ganancia"] == 83000 - 6000
    assert res["ticket_promedio"] == round(83000 / 3)
    assert res["lineas_sin_costo"] == 1
    assert v["total_periodo_anterior"] == 7000
    assert v["agrupacion"] == "dia" and len(v["serie"]) == 30
    assert v["serie"][-1]["total"] == 83000 and v["serie"][-1]["facturas"] == 3


async def test_agrupacion_por_mes_cubre_el_periodo(admin: AsyncClient) -> None:
    v = (await admin.get("/api/informes/ventas?desde=2026-01-15&hasta=2026-06-10")).json()
    assert v["agrupacion"] == "mes"
    assert [p["periodo"] for p in v["serie"]] == [f"2026-0{m}-01" for m in range(1, 7)]
    s = (
        await admin.get("/api/informes/ventas?desde=2026-03-02&hasta=2026-03-22&agrupacion=semana")
    ).json()
    assert [p["periodo"] for p in s["serie"]] == ["2026-03-02", "2026-03-09", "2026-03-16"]
    assert date.fromisoformat(s["serie"][0]["periodo"]).weekday() == 0  # lunes


async def test_mas_vendidos_por_unidades_ingresos_y_ganancia(admin: AsyncClient) -> None:
    barato = await producto(admin, "Barato", stock=20, costo=500, venta=1000)
    caro = await producto(admin, "Caro", stock=5, costo=50000, venta=90000)
    await _vender(admin, "A", (barato["id"], 10, 1000))
    await _vender(admin, "B", (caro["id"], 1, 90000))

    def nombres(r):
        return [p["nombre"] for p in r.json()]

    assert nombres(await admin.get("/api/informes/productos?orden=unidades")) == ["Barato", "Caro"]
    assert nombres(await admin.get("/api/informes/productos?orden=ingresos")) == ["Caro", "Barato"]
    top = (await admin.get("/api/informes/productos?orden=ganancia")).json()
    assert [(p["nombre"], p["ganancia"]) for p in top] == [("Caro", 40000), ("Barato", 5000)]
    assert top[1]["unidades"] == 10 and top[1]["stock_actual"] == 10


async def test_estancados(admin: AsyncClient) -> None:
    quieto = await producto(admin, "Quieto", stock=4, costo=10000)
    vendido = await producto(admin, "Vendido", stock=4, costo=10000)
    nuevo = await producto(admin, "Nuevo", stock=4, costo=10000)
    agotado = await producto(admin, "Agotado", stock=0, costo=10000)
    await _vender(admin, "X", (vendido["id"], 1, 15000))
    # Todos creados hace 100 días salvo "Nuevo"; la última salida de "Quieto" fue hace 80.
    viejos = [quieto["id"], vendido["id"], agotado["id"]]
    await _mover_fechas(Producto, "creado_en", 100, Producto.id.in_(viejos))
    async with SesionLocal() as db:
        db.add(
            Movimiento(
                producto_id=quieto["id"],
                tipo="SALIDA",
                cantidad=1,
                razon="Dañado",
                fecha=datetime.now(UTC) - timedelta(days=80),
            )
        )
        await db.execute(update(Producto).where(Producto.id == quieto["id"]).values(stock=3))
        await db.commit()

    r = (await admin.get("/api/informes/estancados?dias=60")).json()
    assert [p["nombre"] for p in r["productos"]] == ["Quieto"]
    p = r["productos"][0]
    assert (p["stock"], p["valor_inmovilizado"], p["dias_sin_salida"]) == (3, 30000, 80)
    assert r["valor_inmovilizado"] == 30000
    # Con 90 días, la salida de hace 80 cuenta: ya no está estancado.
    assert (await admin.get("/api/informes/estancados?dias=90")).json()["productos"] == []
    assert nuevo["id"] not in [x["producto_id"] for x in r["productos"]]


async def test_reparaciones(admin: AsyncClient) -> None:
    a_tiempo = await crear_recibo(admin)
    tarde = await crear_recibo(admin)
    olvidado = await crear_recibo(admin)  # precio 90000, abono 20000
    sin_cobro = await crear_recibo(admin)
    for r in (a_tiempo, tarde, olvidado, sin_cobro):
        await admin.post(f"/api/recibos/{r['id']}/arreglado")
    await admin.post(f"/api/recibos/{a_tiempo['id']}/cobrar", json={"servicio": 60000})
    await admin.post(f"/api/recibos/{sin_cobro['id']}/entregar-sin-cobro")
    # "tarde": se prometió para ayer. "olvidado": arreglado hace 45 días (fuera del periodo).
    await _mover_fechas(Recibo, "fecha_entrega_estimada", 1, Recibo.id == tarde["id"])
    await _mover_fechas(Recibo, "fecha_arreglado", 45, Recibo.id == olvidado["id"])

    r = (await admin.get("/api/informes/reparaciones")).json()
    assert r["recibidos"] == 4
    assert r["arreglados"] == 3  # el olvidado se arregló fuera del periodo
    assert (r["entregados"], r["entregados_cobrados"], r["entregados_sin_cobro"]) == (2, 1, 1)
    assert r["ingresos"] == 60000
    assert r["arreglados_a_tiempo"] == 2 and r["porcentaje_a_tiempo"] == round(2 / 3, 4)
    assert r["horas_promedio_reparacion"] is not None
    assert r["pendientes_vencidos"] == 1  # "tarde" sigue sin entregar
    [o] = r["sin_recoger"]
    assert (o["recibo_id"], o["dias_desde_arreglado"], o["saldo"]) == (olvidado["id"], 45, 70000)


async def test_empleados_y_clientes(admin: AsyncClient, empleado: AsyncClient) -> None:
    p = await producto(admin, "Mica", stock=10, costo=1000, venta=5000)
    await _vender(empleado, "carlos pérez", (p["id"], 2, 5000))
    await _vender(admin, "Carlos Pérez ", (p["id"], 1, 5000))
    await _vender(admin, "Marta", (p["id"], 1, 5000))
    await crear_recibo(empleado)  # cliente "Carlos Pérez", teléfono 3001234567

    emp = {e["nombre"]: e for e in (await admin.get("/api/informes/empleados")).json()}
    assert (emp["Ana"]["facturas"], emp["Ana"]["vendido"], emp["Ana"]["ganancia"]) == (
        1,
        10000,
        8000,
    )
    assert emp["Ana"]["recibos_recibidos"] == 1
    assert (emp["Jefe"]["facturas"], emp["Jefe"]["vendido"]) == (2, 10000)

    cli = (await admin.get("/api/informes/clientes")).json()
    assert cli[0]["nombre"].lower() == "carlos pérez"
    assert (cli[0]["compras"], cli[0]["total"], cli[0]["equipos"]) == (2, 15000, 1)
    assert cli[0]["telefono"] == "3001234567"
    assert [c["nombre"] for c in cli][1] == "Marta"
