"""Informes para el administrador: ventas y ganancia, productos, reparaciones, empleados y
clientes. Todos reciben un periodo en días del calendario local (desde/hasta, inclusive).

La ganancia usa el costo guardado en cada línea de factura al momento de vender (no el
costo actual del producto). El servicio técnico (mano de obra) cuenta completo como ganancia.
Las cuentas se hacen en Python sobre las filas del periodo: para el volumen de un taller
es rápido y funciona igual en PostgreSQL y en SQLite (tests).
"""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tiempo import fin_del_dia, inicio_del_dia, zona
from app.models import (
    EstadoRecibo,
    Factura,
    FacturaArticulo,
    Movimiento,
    Producto,
    Recibo,
    TipoMovimiento,
    Usuario,
)

Agrupacion = Literal["dia", "semana", "mes"]
OrdenProductos = Literal["unidades", "ingresos", "ganancia"]
MAX_DIAS = 3 * 366
DIAS_SIN_RECOGER = 30


# --- Periodo --------------------------------------------------------------------------


def hoy() -> date:
    return datetime.now(zona()).date()


def periodo(desde: date | None, hasta: date | None) -> tuple[date, date]:
    """Por defecto los últimos 30 días (incluido hoy)."""
    hasta = hasta or hoy()
    desde = desde or hasta - timedelta(days=29)
    if desde > hasta:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "«Desde» es posterior a «hasta»")
    if (hasta - desde).days > MAX_DIAS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El periodo máximo es de 3 años")
    return desde, hasta


def _local(momento: datetime) -> date:
    if momento.tzinfo is None:  # SQLite (tests) devuelve fechas sin zona, en UTC
        momento = momento.replace(tzinfo=UTC)
    return momento.astimezone(zona()).date()


def _aware(momento: datetime) -> datetime:
    return momento if momento.tzinfo else momento.replace(tzinfo=UTC)


def _en_periodo(columna, desde: date, hasta: date):
    return (columna >= inicio_del_dia(desde)) & (columna < fin_del_dia(hasta))


# --- Ventas y ganancia ----------------------------------------------------------------


class ResumenVentas(BaseModel):
    total: int  # vendido (servicio + productos)
    facturas: int
    ticket_promedio: int
    productos: int  # vendido en productos/repuestos
    servicios: int  # mano de obra de reparaciones
    costo: int  # costo de los productos vendidos
    ganancia: int
    margen: float  # ganancia / total, 0..1
    lineas_sin_costo: int  # líneas vendidas con costo 0: la ganancia sale más alta de lo real


class PuntoVentas(BaseModel):
    periodo: date  # día, lunes de la semana o día 1 del mes
    total: int
    ganancia: int
    facturas: int


class InformeVentas(BaseModel):
    desde: date
    hasta: date
    agrupacion: Agrupacion
    resumen: ResumenVentas
    total_periodo_anterior: int  # mismo número de días justo antes, para comparar
    serie: list[PuntoVentas]


def _inicio_grupo(d: date, agrupacion: Agrupacion) -> date:
    if agrupacion == "semana":
        return d - timedelta(days=d.weekday())
    if agrupacion == "mes":
        return d.replace(day=1)
    return d


def _siguiente(d: date, agrupacion: Agrupacion) -> date:
    if agrupacion == "dia":
        return d + timedelta(days=1)
    if agrupacion == "semana":
        return d + timedelta(days=7)
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1)


def agrupacion_automatica(desde: date, hasta: date) -> Agrupacion:
    dias = (hasta - desde).days + 1
    return "dia" if dias <= 31 else "semana" if dias <= 120 else "mes"


async def ventas(
    db: AsyncSession, desde: date, hasta: date, agrupacion: Agrupacion | None
) -> InformeVentas:
    agrupacion = agrupacion or agrupacion_automatica(desde, hasta)
    facturas = (
        await db.execute(
            select(Factura.id, Factura.fecha, Factura.total, Factura.servicio).where(
                _en_periodo(Factura.fecha, desde, hasta)
            )
        )
    ).all()
    costos: dict[int, int] = defaultdict(int)
    sin_costo = 0
    for fid, cantidad, costo in await db.execute(
        select(FacturaArticulo.factura_id, FacturaArticulo.cantidad, FacturaArticulo.costo_unitario)
        .join(Factura, Factura.id == FacturaArticulo.factura_id)
        .where(_en_periodo(Factura.fecha, desde, hasta))
    ):
        costos[fid] += cantidad * costo
        sin_costo += costo == 0

    puntos: dict[date, PuntoVentas] = {}
    d = _inicio_grupo(desde, agrupacion)
    while d <= hasta:
        puntos[d] = PuntoVentas(periodo=d, total=0, ganancia=0, facturas=0)
        d = _siguiente(d, agrupacion)

    total = servicios = costo_total = 0
    for fid, fecha, f_total, servicio in facturas:
        total += f_total
        servicios += servicio
        costo_total += costos[fid]
        p = puntos.get(_inicio_grupo(_local(fecha), agrupacion))
        if p is not None:
            p.total += f_total
            p.ganancia += f_total - costos[fid]
            p.facturas += 1

    dias = (hasta - desde).days + 1
    anterior_desde, anterior_hasta = desde - timedelta(days=dias), desde - timedelta(days=1)
    total_anterior = await db.scalar(
        select(func.coalesce(func.sum(Factura.total), 0)).where(
            _en_periodo(Factura.fecha, anterior_desde, anterior_hasta)
        )
    )
    ganancia = total - costo_total
    return InformeVentas(
        desde=desde,
        hasta=hasta,
        agrupacion=agrupacion,
        resumen=ResumenVentas(
            total=total,
            facturas=len(facturas),
            ticket_promedio=round(total / len(facturas)) if facturas else 0,
            productos=total - servicios,
            servicios=servicios,
            costo=costo_total,
            ganancia=ganancia,
            margen=round(ganancia / total, 4) if total else 0.0,
            lineas_sin_costo=sin_costo,
        ),
        total_periodo_anterior=total_anterior or 0,
        serie=list(puntos.values()),
    )


# --- Productos ------------------------------------------------------------------------


class ProductoVendido(BaseModel):
    producto_id: int
    nombre: str
    unidades: int
    ingresos: int
    ganancia: int
    stock_actual: int
    activo: bool


async def mas_vendidos(
    db: AsyncSession, desde: date, hasta: date, orden: OrdenProductos, limite: int
) -> list[ProductoVendido]:
    unidades = func.sum(FacturaArticulo.cantidad)
    ingresos = func.sum(FacturaArticulo.cantidad * FacturaArticulo.precio_unitario)
    ganancia = func.sum(
        FacturaArticulo.cantidad
        * (FacturaArticulo.precio_unitario - FacturaArticulo.costo_unitario)
    )
    columna = {"unidades": unidades, "ingresos": ingresos, "ganancia": ganancia}[orden]
    filas = await db.execute(
        select(
            Producto.id,
            Producto.nombre,
            Producto.stock,
            Producto.activo,
            unidades,
            ingresos,
            ganancia,
        )
        .join(FacturaArticulo, FacturaArticulo.producto_id == Producto.id)
        .join(Factura, Factura.id == FacturaArticulo.factura_id)
        .where(_en_periodo(Factura.fecha, desde, hasta))
        .group_by(Producto.id, Producto.nombre, Producto.stock, Producto.activo)
        .order_by(columna.desc(), Producto.nombre)
        .limit(limite)
    )
    return [
        ProductoVendido(
            producto_id=pid, nombre=n, stock_actual=s, activo=a, unidades=u, ingresos=i, ganancia=g
        )
        for pid, n, s, a, u, i, g in filas
    ]


class ProductoEstancado(BaseModel):
    producto_id: int
    nombre: str
    stock: int
    costo: int
    valor_inmovilizado: int  # stock × costo: plata quieta en el estante
    ultima_salida: datetime | None  # última venta o uso (None = nunca ha salido)
    dias_sin_salida: int | None
    ubicacion: str


class InformeEstancados(BaseModel):
    dias: int
    productos: list[ProductoEstancado]
    valor_inmovilizado: int


async def estancados(db: AsyncSession, dias: int) -> InformeEstancados:
    """Productos activos con stock que no han tenido NINGUNA salida (venta, repuesto de un
    cobro o uso registrado) en los últimos `dias`. Los creados hace menos de `dias` no
    cuentan: todavía no han tenido tiempo de venderse."""
    corte = datetime.now(UTC) - timedelta(days=dias)
    ultima = (
        select(Movimiento.producto_id, func.max(Movimiento.fecha).label("ultima"))
        .where(Movimiento.tipo == TipoMovimiento.SALIDA)
        .group_by(Movimiento.producto_id)
        .subquery()
    )
    filas = await db.execute(
        select(Producto, ultima.c.ultima)
        .outerjoin(ultima, ultima.c.producto_id == Producto.id)
        .where(
            Producto.activo,
            Producto.stock > 0,
            Producto.creado_en < corte,
            (ultima.c.ultima.is_(None)) | (ultima.c.ultima < corte),
        )
        .order_by((Producto.stock * Producto.costo).desc(), Producto.nombre)
    )
    ahora = datetime.now(UTC)
    productos = [
        ProductoEstancado(
            producto_id=p.id,
            nombre=p.nombre,
            stock=p.stock,
            costo=p.costo,
            valor_inmovilizado=p.stock * p.costo,
            ultima_salida=u,
            dias_sin_salida=(ahora - _aware(u)).days if u else None,
            ubicacion=p.ubicacion,
        )
        for p, u in filas
    ]
    return InformeEstancados(
        dias=dias,
        productos=productos,
        valor_inmovilizado=sum(p.valor_inmovilizado for p in productos),
    )


# --- Reparaciones ---------------------------------------------------------------------


class SinRecoger(BaseModel):
    recibo_id: int
    nombre_cliente: str
    telefono_cliente: str
    referencia_celular: str
    dias_desde_arreglado: int
    saldo: int  # precio − abono


class InformeReparaciones(BaseModel):
    recibidos: int
    arreglados: int
    entregados: int
    entregados_cobrados: int
    entregados_sin_cobro: int
    ingresos: int  # facturas de cobro de recibos en el periodo
    horas_promedio_reparacion: float | None  # de recibido a arreglado
    arreglados_a_tiempo: int  # listos antes de la fecha prometida
    porcentaje_a_tiempo: float | None
    pendientes_vencidos: int  # hoy: sin entregar y ya pasó la fecha prometida
    sin_recoger: list[SinRecoger]  # hoy: arreglados hace más de 30 días


async def reparaciones(db: AsyncSession, desde: date, hasta: date) -> InformeReparaciones:
    recibidos = await db.scalar(
        select(func.count()).where(_en_periodo(Recibo.fecha_registro, desde, hasta))
    )
    arreglados = (
        await db.execute(
            select(
                Recibo.fecha_registro, Recibo.fecha_arreglado, Recibo.fecha_entrega_estimada
            ).where(_en_periodo(Recibo.fecha_arreglado, desde, hasta))
        )
    ).all()
    horas = [(_aware(a) - _aware(r)).total_seconds() / 3600 for r, a, _ in arreglados]
    a_tiempo = sum(_aware(a) <= _aware(e) for _, a, e in arreglados)

    entregas = (
        await db.execute(
            select(Recibo.id, Factura.id)
            .outerjoin(Factura, Factura.recibo_id == Recibo.id)
            .where(_en_periodo(Recibo.fecha_entrega_real, desde, hasta))
        )
    ).all()
    cobrados = sum(fid is not None for _, fid in entregas)
    ingresos = await db.scalar(
        select(func.coalesce(func.sum(Factura.total), 0)).where(
            Factura.recibo_id.is_not(None), _en_periodo(Factura.fecha, desde, hasta)
        )
    )

    ahora = datetime.now(UTC)
    vencidos = await db.scalar(
        select(func.count()).where(
            Recibo.estado != EstadoRecibo.ENTREGADO, Recibo.fecha_entrega_estimada < ahora
        )
    )
    olvidados = await db.scalars(
        select(Recibo)
        .where(
            Recibo.estado == EstadoRecibo.ARREGLADO,
            Recibo.fecha_arreglado < ahora - timedelta(days=DIAS_SIN_RECOGER),
        )
        .order_by(Recibo.fecha_arreglado)
    )
    return InformeReparaciones(
        recibidos=recibidos or 0,
        arreglados=len(arreglados),
        entregados=len(entregas),
        entregados_cobrados=cobrados,
        entregados_sin_cobro=len(entregas) - cobrados,
        ingresos=ingresos or 0,
        horas_promedio_reparacion=round(sum(horas) / len(horas), 1) if horas else None,
        arreglados_a_tiempo=a_tiempo,
        porcentaje_a_tiempo=round(a_tiempo / len(arreglados), 4) if arreglados else None,
        pendientes_vencidos=vencidos or 0,
        sin_recoger=[
            SinRecoger(
                recibo_id=r.id,
                nombre_cliente=r.nombre_cliente,
                telefono_cliente=r.telefono_cliente,
                referencia_celular=r.referencia_celular,
                dias_desde_arreglado=(ahora - _aware(r.fecha_arreglado)).days,
                saldo=max(r.precio - r.abono, 0),
            )
            for r in olvidados
            if r.fecha_arreglado
        ],
    )


# --- Por empleado ---------------------------------------------------------------------


class Empleado(BaseModel):
    usuario_id: int
    nombre: str
    activo: bool
    facturas: int
    vendido: int
    ganancia: int
    recibos_recibidos: int


async def empleados(db: AsyncSession, desde: date, hasta: date) -> list[Empleado]:
    datos = {
        u.id: Empleado(
            usuario_id=u.id,
            nombre=u.nombre,
            activo=u.activo,
            facturas=0,
            vendido=0,
            ganancia=0,
            recibos_recibidos=0,
        )
        for u in await db.scalars(select(Usuario))
    }
    costo_por_factura: dict[int, int] = defaultdict(int)
    for fid, cantidad, costo in await db.execute(
        select(FacturaArticulo.factura_id, FacturaArticulo.cantidad, FacturaArticulo.costo_unitario)
        .join(Factura, Factura.id == FacturaArticulo.factura_id)
        .where(_en_periodo(Factura.fecha, desde, hasta))
    ):
        costo_por_factura[fid] += cantidad * costo
    for fid, uid, total in await db.execute(
        select(Factura.id, Factura.usuario_id, Factura.total).where(
            _en_periodo(Factura.fecha, desde, hasta)
        )
    ):
        if uid in datos:
            datos[uid].facturas += 1
            datos[uid].vendido += total
            datos[uid].ganancia += total - costo_por_factura[fid]
    for uid, n in await db.execute(
        select(Recibo.usuario_id, func.count())
        .where(_en_periodo(Recibo.fecha_registro, desde, hasta))
        .group_by(Recibo.usuario_id)
    ):
        if uid in datos:
            datos[uid].recibos_recibidos = n
    # Los inactivos solo aparecen si hicieron algo en el periodo.
    lista = [e for e in datos.values() if e.activo or e.facturas or e.recibos_recibidos]
    return sorted(lista, key=lambda e: (-e.vendido, -e.recibos_recibidos, e.nombre.lower()))


# --- Mejores clientes -----------------------------------------------------------------


class ClienteTop(BaseModel):
    nombre: str
    telefono: str
    compras: int  # facturas
    total: int
    equipos: int  # recibos (equipos que trajo)
    ultima_visita: datetime


async def clientes(db: AsyncSession, desde: date, hasta: date, limite: int) -> list[ClienteTop]:
    """Por nombre (sin importar mayúsculas ni espacios), como el resto de la app."""
    datos: dict[str, ClienteTop] = {}

    def cliente(nombre: str, fecha: datetime) -> ClienteTop:
        clave = nombre.strip().lower()
        c = datos.get(clave)
        if c is None:
            c = datos[clave] = ClienteTop(
                nombre=nombre.strip(),
                telefono="",
                compras=0,
                total=0,
                equipos=0,
                ultima_visita=fecha,
            )
        elif _aware(fecha) > _aware(c.ultima_visita):
            c.ultima_visita, c.nombre = fecha, nombre.strip()
        return c

    for nombre, total, fecha in await db.execute(
        select(Factura.nombre_cliente, Factura.total, Factura.fecha).where(
            _en_periodo(Factura.fecha, desde, hasta)
        )
    ):
        c = cliente(nombre, fecha)
        c.compras += 1
        c.total += total
    for nombre, telefono, fecha in await db.execute(
        select(Recibo.nombre_cliente, Recibo.telefono_cliente, Recibo.fecha_registro)
        .where(_en_periodo(Recibo.fecha_registro, desde, hasta))
        .order_by(Recibo.fecha_registro)
    ):
        c = cliente(nombre, fecha)
        c.equipos += 1
        c.telefono = telefono or c.telefono  # queda el más reciente
    return sorted(datos.values(), key=lambda c: (-c.total, -c.equipos, c.nombre.lower()))[:limite]
