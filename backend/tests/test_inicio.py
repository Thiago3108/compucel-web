from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import update

from app.core.database import SesionLocal
from app.models import Factura, Recibo
from tests.test_facturas import producto
from tests.test_recibos import crear_recibo


async def test_empleado_no_ve_plata_ni_pedidos(empleado: AsyncClient) -> None:
    await producto(empleado, "Mica", stock=1)
    r = (await empleado.get("/api/inicio")).json()
    assert r["ingresos"] is None and r["por_pedir"] is None and r["ultimos_pedidos"] is None
    assert r["stock_bajo"] == [{"id": 1, "nombre": "Mica", "stock": 1, "en_pedido": None}]


async def test_resumen_del_admin(admin: AsyncClient) -> None:
    a = await producto(admin, "Mica", stock=1, venta=10000)
    await producto(admin, "Cargador", stock=30)
    await admin.post(
        "/api/pedidos/lista", json={"nombre": "Mica", "producto_id": a["id"], "costo_unitario": 1}
    )

    pendiente = await crear_recibo(admin)
    vencido = await crear_recibo(admin)
    listo = await crear_recibo(admin)
    entregado = await crear_recibo(admin)
    await admin.post(f"/api/recibos/{listo['id']}/arreglado")
    await admin.post(f"/api/recibos/{entregado['id']}/cobrar", json={"servicio": 50000})
    async with SesionLocal() as db:
        await db.execute(
            update(Recibo)
            .where(Recibo.id == vencido["id"])
            .values(fecha_entrega_estimada=datetime.now(UTC) - timedelta(hours=1))
        )
        # Una venta de hace 3 días (dentro del gráfico) y una de hace 10 (fuera).
        await db.execute(update(Factura).values(fecha=datetime.now(UTC)))
        db.add_all(
            [
                Factura(
                    nombre_cliente="Viejo", total=7000, fecha=datetime.now(UTC) - timedelta(days=3)
                ),
                Factura(
                    nombre_cliente="Muy viejo",
                    total=999,
                    fecha=datetime.now(UTC) - timedelta(days=10),
                ),
            ]
        )
        await db.commit()

    r = (await admin.get("/api/inicio")).json()
    assert r["reparaciones"] == {
        "sin_arreglar": 2,
        "arreglados": 1,
        "vencidos": 1,
        "terminados_hoy": 2,  # el marcado arreglado y el que se cobró
        "entregados_hoy": 1,
    }
    assert pendiente["id"] != vencido["id"]
    assert r["stock_bajo_total"] == 1
    assert r["stock_bajo"][0]["en_pedido"] is True
    assert r["por_pedir"] == 1
    ing = r["ingresos"]
    assert len(ing["por_dia"]) == 7
    assert ing["hoy"] == 50000 and ing["semana"] == 57000


async def test_historial_de_cliente(empleado: AsyncClient) -> None:
    r = await crear_recibo(empleado)
    await empleado.post(f"/api/recibos/{r['id']}/cobrar", json={"servicio": 40000})
    await crear_recibo(empleado, cliente={"nombre": "Otro", "telefono": "1"})

    h = (await empleado.get("/api/clientes/historial?nombre=  carlos PÉREZ ")).json()
    assert h["nombre"] == "Carlos Pérez" and h["telefono"] == "3001234567"
    assert len(h["recibos"]) == 1 and len(h["facturas"]) == 1
    assert h["total_facturado"] == 40000
    assert (await empleado.get("/api/clientes/historial?nombre=Nadie")).status_code == 404
