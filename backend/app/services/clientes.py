"""Clientes conocidos, armados a partir de recibos y facturas (no hay tabla propia, como en
la APK). Se identifican por el nombre, sin importar mayúsculas ni espacios a los lados."""

from datetime import datetime

from pydantic import BaseModel
from sqlalchemy import and_, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.texto import escapar_like
from app.models import Factura, Recibo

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
