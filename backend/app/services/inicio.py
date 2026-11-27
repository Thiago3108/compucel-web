"""Resumen del Inicio (como el dashboard de la APK).

Todos ven el trabajo del taller (reparaciones, stock bajo). La plata (ingresos) y los
pedidos solo los ve el administrador.
"""

from datetime import UTC, date, datetime, timedelta

from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tiempo import inicio_del_dia, zona
from app.models import DetallePedido, EstadoRecibo, Factura, Producto, Recibo
from app.schemas.pedidos import PedidoResumen
from app.services import pedidos as servicio_pedidos
from app.services.ajustes import obtener_ajustes

DIAS_GRAFICO = 7
MAX_STOCK_BAJO = 8


class Reparaciones(BaseModel):
    sin_arreglar: int
    arreglados: int  # listos para entregar
    vencidos: int  # sin entregar y ya pasó la fecha prometida
    terminados_hoy: int
    entregados_hoy: int


class ProductoBajo(BaseModel):
    id: int
    nombre: str
    stock: int
    en_pedido: bool | None  # None para empleados (no ven pedidos)


class IngresoDia(BaseModel):
    fecha: date
    total: int


class Ingresos(BaseModel):
    hoy: int
    semana: int
    por_dia: list[IngresoDia]  # 7 días, del más antiguo a hoy


class Inicio(BaseModel):
    reparaciones: Reparaciones
    umbral_stock_bajo: int
    stock_bajo_total: int
    stock_bajo: list[ProductoBajo]
    # Solo admin:
    ingresos: Ingresos | None
    por_pedir: int | None
    ultimos_pedidos: list[PedidoResumen] | None


def _local(momento: datetime) -> date:
    if momento.tzinfo is None:  # SQLite (tests) devuelve fechas sin zona, en UTC
        momento = momento.replace(tzinfo=UTC)
    return momento.astimezone(zona()).date()


async def _reparaciones(db: AsyncSession, hoy: date) -> Reparaciones:
    desde_hoy = inicio_del_dia(hoy)
    ahora = datetime.now(UTC)

    def contar(condicion):
        return func.coalesce(func.sum(case((condicion, 1), else_=0)), 0)

    fila = (
        await db.execute(
            select(
                contar(Recibo.estado == EstadoRecibo.SIN_ARREGLAR),
                contar(Recibo.estado == EstadoRecibo.ARREGLADO),
                contar(
                    (Recibo.estado != EstadoRecibo.ENTREGADO)
                    & (Recibo.fecha_entrega_estimada < ahora)
                ),
                contar(Recibo.fecha_arreglado >= desde_hoy),
                contar(Recibo.fecha_entrega_real >= desde_hoy),
            )
        )
    ).one()
    return Reparaciones(
        sin_arreglar=fila[0],
        arreglados=fila[1],
        vencidos=fila[2],
        terminados_hoy=fila[3],
        entregados_hoy=fila[4],
    )


async def _ingresos(db: AsyncSession, hoy: date) -> Ingresos:
    dias = [hoy - timedelta(days=n) for n in range(DIAS_GRAFICO - 1, -1, -1)]
    totales = dict.fromkeys(dias, 0)
    filas = await db.execute(
        select(Factura.fecha, Factura.total).where(Factura.fecha >= inicio_del_dia(dias[0]))
    )
    for fecha, total in filas:
        dia = _local(fecha)
        if dia in totales:
            totales[dia] += total
    return Ingresos(
        hoy=totales[hoy],
        semana=sum(totales.values()),
        por_dia=[IngresoDia(fecha=d, total=t) for d, t in totales.items()],
    )


async def resumen(db: AsyncSession, es_admin: bool) -> Inicio:
    hoy = datetime.now(zona()).date()
    umbral = (await obtener_ajustes(db)).umbral_stock_bajo

    bajo = Producto.activo & (Producto.stock <= umbral)
    stock_bajo_total = await db.scalar(select(func.count()).where(bajo)) or 0
    productos = list(
        await db.scalars(
            select(Producto)
            .where(bajo)
            .order_by(Producto.stock, func.lower(Producto.nombre))
            .limit(MAX_STOCK_BAJO)
        )
    )

    en_pedido: set[int] = set()
    por_pedir = ultimos = ingresos = None
    if es_admin:
        en_pedido = set(
            await db.scalars(
                select(DetallePedido.producto_id).where(
                    DetallePedido.pedido_id.is_(None), DetallePedido.producto_id.is_not(None)
                )
            )
        )
        por_pedir = (
            await db.scalar(select(func.count()).where(DetallePedido.pedido_id.is_(None))) or 0
        )
        ultimos, _ = await servicio_pedidos.historial(db, 0, 3)
        ingresos = await _ingresos(db, hoy)

    return Inicio(
        reparaciones=await _reparaciones(db, hoy),
        umbral_stock_bajo=umbral,
        stock_bajo_total=stock_bajo_total,
        stock_bajo=[
            ProductoBajo(
                id=p.id,
                nombre=p.nombre,
                stock=p.stock,
                en_pedido=(p.id in en_pedido) if es_admin else None,
            )
            for p in productos
        ],
        ingresos=ingresos,
        por_pedir=por_pedir,
        ultimos_pedidos=ultimos,
    )
