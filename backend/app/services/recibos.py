"""Recibos de reparación: un recibo por equipo que el cliente deja en el taller.

Estados: SIN_ARREGLAR -> ARREGLADO -> ENTREGADO. Se entrega cobrando (crea una factura,
ver services/facturas.cobrar_recibo) o sin cobrar (garantía, equipo sin arreglo).
Varios equipos que llegan juntos comparten fecha_registro y cliente, como en la APK.
"""

from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.texto import escapar_like
from app.core.tiempo import fin_del_dia, inicio_del_dia
from app.models import EstadoRecibo, Factura, Recibo, Usuario
from app.schemas.recibos import Hermano, ReciboCrear, ReciboDetalle, ReciboEditar, ReciboOut


def ahora() -> datetime:
    return datetime.now(UTC)


def a_salida(recibo: Recibo, usuario_nombre: str | None = None) -> ReciboOut:
    datos = ReciboOut.model_validate(recibo)
    datos.usuario_nombre = usuario_nombre
    return datos


async def crear(db: AsyncSession, datos: ReciboCrear, usuario: Usuario) -> list[Recibo]:
    registro = ahora()  # la misma para todos: así se sabe que llegaron juntos
    recibos = [
        Recibo(
            nombre_cliente=datos.cliente.nombre,
            telefono_cliente=datos.cliente.telefono,
            cedula_cliente=datos.cliente.cedula,
            referencia_celular=e.referencia,
            procedimiento=e.procedimiento,
            clave_dispositivo=e.clave or None,
            precio=e.precio,
            abono=e.abono,
            fecha_registro=registro,
            fecha_entrega_estimada=datos.fecha_entrega_estimada,
            usuario_id=usuario.id,
        )
        for e in datos.equipos
    ]
    db.add_all(recibos)
    await db.commit()
    for r in recibos:
        await db.refresh(r)
    return recibos


async def obtener(db: AsyncSession, recibo_id: int, *, bloquear: bool = False) -> Recibo:
    consulta = select(Recibo).where(Recibo.id == recibo_id)
    if bloquear:  # evita que dos personas cobren o cambien el mismo recibo a la vez
        consulta = consulta.with_for_update()
    recibo = await db.scalar(consulta)
    if recibo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recibo no encontrado")
    return recibo


async def detalle(db: AsyncSession, recibo_id: int) -> ReciboDetalle:
    recibo = await obtener(db, recibo_id)
    usuario_nombre = (
        await db.scalar(select(Usuario.nombre).where(Usuario.id == recibo.usuario_id))
        if recibo.usuario_id
        else None
    )
    factura_id = await db.scalar(select(Factura.id).where(Factura.recibo_id == recibo.id))
    hermanos = await db.scalars(
        select(Recibo)
        .where(
            Recibo.fecha_registro == recibo.fecha_registro,
            Recibo.nombre_cliente == recibo.nombre_cliente,
            Recibo.id != recibo.id,
        )
        .order_by(Recibo.id)
    )
    return ReciboDetalle(
        **a_salida(recibo, usuario_nombre).model_dump(),
        factura_id=factura_id,
        hermanos=[
            Hermano(id=h.id, referencia_celular=h.referencia_celular, estado=h.estado)
            for h in hermanos
        ],
    )


def _filtro_texto(q: str) -> ColumnElement[bool] | None:
    """Cada palabra debe aparecer en el cliente, teléfono, cédula o equipo.
    Un número solo (o "#12") también encuentra el recibo por su número."""
    q = q.strip()
    if not q:
        return None
    condiciones = []
    for palabra in q.split():
        patron = f"%{escapar_like(palabra)}%"
        condiciones.append(
            or_(
                *[
                    campo.ilike(patron, escape="\\")
                    for campo in (
                        Recibo.nombre_cliente,
                        Recibo.telefono_cliente,
                        Recibo.cedula_cliente,
                        Recibo.referencia_celular,
                    )
                ]
            )
        )
    por_texto = and_(*condiciones)
    numero = q.removeprefix("#")
    if numero.isdigit() and len(numero) <= 9:
        return or_(Recibo.id == int(numero), por_texto)
    return por_texto


async def listar(
    db: AsyncSession,
    q: str,
    estado: EstadoRecibo | None,
    desde: date | None,
    hasta: date | None,
    offset: int,
    limite: int,
) -> tuple[list[ReciboOut], int, dict[EstadoRecibo, int]]:
    base: list[ColumnElement[bool]] = []
    texto = _filtro_texto(q)
    if texto is not None:
        base.append(texto)
    # Por fecha de registro (cuándo llegó el equipo), como en la APK.
    if desde is not None:
        base.append(Recibo.fecha_registro >= inicio_del_dia(desde))
    if hasta is not None:
        base.append(Recibo.fecha_registro < fin_del_dia(hasta))

    conteos = dict.fromkeys(EstadoRecibo, 0)
    for est, n in await db.execute(
        select(Recibo.estado, func.count()).where(*base).group_by(Recibo.estado)
    ):
        conteos[est] = n

    condiciones = [*base, Recibo.estado == estado] if estado else base
    total = await db.scalar(select(func.count()).select_from(Recibo).where(*condiciones)) or 0

    # Pendientes: el que vence primero arriba. Entregados y "todos": lo más reciente arriba.
    if estado in (EstadoRecibo.SIN_ARREGLAR, EstadoRecibo.ARREGLADO):
        orden = (Recibo.fecha_entrega_estimada.asc(), Recibo.id.asc())
    elif estado == EstadoRecibo.ENTREGADO:
        orden = (Recibo.fecha_entrega_real.desc(), Recibo.id.desc())
    else:
        orden = (Recibo.fecha_registro.desc(), Recibo.id.desc())

    filas = await db.execute(
        select(Recibo, Usuario.nombre)
        .outerjoin(Usuario, Recibo.usuario_id == Usuario.id)
        .where(*condiciones)
        .order_by(*orden)
        .offset(offset)
        .limit(limite)
    )
    return [a_salida(r, u) for r, u in filas], total, conteos


def _no_entregado(recibo: Recibo) -> None:
    if recibo.estado == EstadoRecibo.ENTREGADO:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este equipo ya fue entregado")


async def editar(db: AsyncSession, recibo_id: int, datos: ReciboEditar) -> Recibo:
    recibo = await obtener(db, recibo_id, bloquear=True)
    _no_entregado(recibo)
    recibo.nombre_cliente = datos.cliente.nombre
    recibo.telefono_cliente = datos.cliente.telefono
    recibo.cedula_cliente = datos.cliente.cedula
    recibo.referencia_celular = datos.referencia
    recibo.procedimiento = datos.procedimiento
    recibo.clave_dispositivo = datos.clave or None
    recibo.precio = datos.precio
    recibo.abono = datos.abono
    recibo.fecha_entrega_estimada = datos.fecha_entrega_estimada
    await db.commit()
    return recibo


async def marcar_arreglado(db: AsyncSession, recibo_id: int) -> Recibo:
    recibo = await obtener(db, recibo_id, bloquear=True)
    if recibo.estado != EstadoRecibo.SIN_ARREGLAR:
        raise HTTPException(status.HTTP_409_CONFLICT, "El equipo ya estaba marcado como arreglado")
    recibo.estado = EstadoRecibo.ARREGLADO
    recibo.fecha_arreglado = ahora()
    await db.commit()
    return recibo


async def entregar_sin_cobro(db: AsyncSession, recibo_id: int) -> Recibo:
    """Garantía o equipo devuelto sin arreglo: queda entregado sin factura."""
    recibo = await obtener(db, recibo_id, bloquear=True)
    _no_entregado(recibo)
    momento = ahora()
    recibo.estado = EstadoRecibo.ENTREGADO
    recibo.fecha_entrega_real = momento
    recibo.fecha_arreglado = recibo.fecha_arreglado or momento
    await db.commit()
    return recibo


async def eliminar(db: AsyncSession, recibo_id: int) -> None:
    recibo = await obtener(db, recibo_id, bloquear=True)
    factura_id = await db.scalar(select(Factura.id).where(Factura.recibo_id == recibo.id))
    if factura_id is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Este recibo se cobró con la factura #{factura_id}: anúlala primero.",
        )
    await db.delete(recibo)
    await db.commit()
