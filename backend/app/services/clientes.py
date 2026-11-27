"""Clientes conocidos, armados a partir de recibos y facturas (no hay tabla propia, como en
la APK). Se identifican por el nombre, sin importar mayúsculas ni espacios a los lados."""

from datetime import datetime

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy import and_, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.texto import escapar_like
from app.models import Factura, Recibo, Usuario
from app.schemas.facturas import FacturaResumen
from app.schemas.recibos import ReciboOut
from app.services import facturas as servicio_facturas
from app.services import recibos as servicio_recibos

MAX_FILAS = 300  # visitas recientes que se revisan para armar las sugerencias


class ClienteResumen(BaseModel):
    nombre: str
    telefono: str  # último teléfono registrado en un recibo
    cedula: str  # última cédula registrada en un recibo o factura
    ultima_visita: datetime
    visitas: int


async def buscar(db: AsyncSession, q: str, limite: int = 6) -> list[ClienteResumen]:
    palabras = q.split()
    if not palabras:
        return []

    def coincide(columna):
        return and_(*[columna.ilike(f"%{escapar_like(p)}%", escape="\\") for p in palabras])

    visitas = union_all(
        select(
            Recibo.nombre_cliente.label("nombre"),
            Recibo.telefono_cliente.label("telefono"),
            Recibo.cedula_cliente.label("cedula"),
            Recibo.fecha_registro.label("fecha"),
        ).where(coincide(Recibo.nombre_cliente)),
        select(
            Factura.nombre_cliente,
            literal("").label("telefono"),
            Factura.cedula_cliente,
            Factura.fecha,
        ).where(coincide(Factura.nombre_cliente)),
    ).subquery()
    filas = await db.execute(select(visitas).order_by(visitas.c.fecha.desc()).limit(MAX_FILAS))

    # De la más reciente a la más vieja: el primer dato no vacío es el último registrado.
    clientes: dict[str, ClienteResumen] = {}
    for nombre, telefono, cedula, fecha in filas:
        nombre = nombre.strip()
        clave = nombre.lower()
        c = clientes.get(clave)
        if c is None:
            clientes[clave] = ClienteResumen(
                nombre=nombre, telefono=telefono, cedula=cedula, ultima_visita=fecha, visitas=1
            )
            continue
        c.visitas += 1
        c.telefono = c.telefono or telefono
        c.cedula = c.cedula or cedula
    return list(clientes.values())[:limite]


class HistorialCliente(BaseModel):
    nombre: str
    telefono: str
    cedula: str
    recibos: list[ReciboOut]
    facturas: list[FacturaResumen]
    total_facturado: int


async def historial(db: AsyncSession, nombre: str, limite: int = 100) -> HistorialCliente:
    """Todo lo de un cliente: sus recibos y facturas (el nombre debe coincidir completo)."""
    clave = nombre.strip().lower()

    def mismo(columna):
        return func.lower(func.trim(columna)) == clave

    filas_r = await db.execute(
        select(Recibo, Usuario.nombre)
        .outerjoin(Usuario, Recibo.usuario_id == Usuario.id)
        .where(mismo(Recibo.nombre_cliente))
        .order_by(Recibo.fecha_registro.desc(), Recibo.id.desc())
        .limit(limite)
    )
    recibos = [servicio_recibos.a_salida(r, u) for r, u in filas_r]
    filas_f = await db.execute(
        select(Factura, Usuario.nombre)
        .outerjoin(Usuario, Factura.usuario_id == Usuario.id)
        .where(mismo(Factura.nombre_cliente))
        .order_by(Factura.fecha.desc(), Factura.id.desc())
        .limit(limite)
    )
    facturas = [servicio_facturas._resumen(f, u) for f, u in filas_f]
    if not recibos and not facturas:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hay recibos ni facturas de ese cliente")
    total = await db.scalar(
        select(func.coalesce(func.sum(Factura.total), 0)).where(mismo(Factura.nombre_cliente))
    )
    # Nombre, teléfono y cédula más recientes registrados.
    return HistorialCliente(
        nombre=(recibos[0].nombre_cliente if recibos else facturas[0].nombre_cliente).strip(),
        telefono=next((r.telefono_cliente for r in recibos if r.telefono_cliente), ""),
        cedula=next((r.cedula_cliente for r in recibos if r.cedula_cliente), ""),
        recibos=recibos,
        facturas=facturas,
        total_facturado=total or 0,
    )
