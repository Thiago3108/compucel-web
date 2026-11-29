"""Informes: solo el administrador (muestran costos, ganancias y ventas por empleado)."""

from datetime import date

from fastapi import APIRouter, Query

from app.core.deps import Admin, Db
from app.services import informes as servicio
from app.services.informes import (
    Agrupacion,
    ClienteTop,
    Empleado,
    InformeEstancados,
    InformeReparaciones,
    InformeVentas,
    OrdenProductos,
    ProductoVendido,
)

router = APIRouter(prefix="/informes", tags=["informes"])


@router.get("/ventas", response_model=InformeVentas)
async def ventas(
    _: Admin,
    db: Db,
    desde: date | None = None,
    hasta: date | None = None,
    agrupacion: Agrupacion | None = None,
) -> InformeVentas:
    d, h = servicio.periodo(desde, hasta)
    return await servicio.ventas(db, d, h, agrupacion)


@router.get("/productos", response_model=list[ProductoVendido])
async def mas_vendidos(
    _: Admin,
    db: Db,
    desde: date | None = None,
    hasta: date | None = None,
    orden: OrdenProductos = "unidades",
    limite: int = Query(50, ge=1, le=200),
) -> list[ProductoVendido]:
    d, h = servicio.periodo(desde, hasta)
    return await servicio.mas_vendidos(db, d, h, orden, limite)


@router.get("/estancados", response_model=InformeEstancados)
async def estancados(_: Admin, db: Db, dias: int = Query(60, ge=7, le=365)) -> InformeEstancados:
    return await servicio.estancados(db, dias)


@router.get("/reparaciones", response_model=InformeReparaciones)
async def reparaciones(
    _: Admin, db: Db, desde: date | None = None, hasta: date | None = None
) -> InformeReparaciones:
    d, h = servicio.periodo(desde, hasta)
    return await servicio.reparaciones(db, d, h)


@router.get("/empleados", response_model=list[Empleado])
async def empleados(
    _: Admin, db: Db, desde: date | None = None, hasta: date | None = None
) -> list[Empleado]:
    d, h = servicio.periodo(desde, hasta)
    return await servicio.empleados(db, d, h)


@router.get("/clientes", response_model=list[ClienteTop])
async def clientes(
    _: Admin,
    db: Db,
    desde: date | None = None,
    hasta: date | None = None,
    limite: int = Query(50, ge=1, le=200),
) -> list[ClienteTop]:
    d, h = servicio.periodo(desde, hasta)
    return await servicio.clientes(db, d, h, limite)
