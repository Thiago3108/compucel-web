"""Facturas: ventas, cobro de recibos, edición y anulación.

Todo lo que toca stock va en UNA transacción: si un producto no alcanza, no se guarda
nada (ni la factura, ni los otros descuentos, ni el cambio del recibo). El stock se
descuenta con inventario.mover_stock (UPDATE condicional), así dos ventas simultáneas
de la última unidad no dejan el stock negativo.
"""

from dataclasses import dataclass
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.texto import escapar_like
from app.core.tiempo import fin_del_dia, inicio_del_dia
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
from app.schemas.facturas import (
    ArticuloOut,
    CobroIn,
    FacturaCrear,
    FacturaEditar,
    FacturaOut,
    FacturaResumen,
    LineaIn,
)
from app.services import recibos as servicio_recibos
from app.services.inventario import mover_stock


@dataclass
class Linea:
    cantidad: int
    precio: int


def consolidar(lineas: list[LineaIn]) -> dict[int, Linea]:
    """Si un producto aparece varias veces se suman las cantidades (la clave de la tabla es
    factura+producto); se respeta el precio de la primera aparición. Ordenado por id para
    bloquear filas siempre en el mismo orden (evita bloqueos cruzados entre ventas)."""
    resultado: dict[int, Linea] = {}
    for linea in lineas:
        if linea.producto_id in resultado:
            resultado[linea.producto_id].cantidad += linea.cantidad
        else:
            resultado[linea.producto_id] = Linea(linea.cantidad, linea.precio_unitario)
    return dict(sorted(resultado.items()))


async def _productos(db: AsyncSession, ids: list[int]) -> dict[int, Producto]:
    encontrados = {p.id: p for p in await db.scalars(select(Producto).where(Producto.id.in_(ids)))}
    if faltan := set(ids) - set(encontrados):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Producto(s) no encontrado(s): {sorted(faltan)}"
        )
    return encontrados


def _movimiento(producto_id: int, delta: int, razon: str, usuario: Usuario) -> Movimiento:
    """delta < 0: salió del stock (venta); delta > 0: volvió al stock."""
    return Movimiento(
        producto_id=producto_id,
        tipo=TipoMovimiento.SALIDA if delta < 0 else TipoMovimiento.ENTRADA,
        cantidad=abs(delta),
        razon=razon,
        usuario_id=usuario.id,
    )


async def _registrar_venta(
    db: AsyncSession, factura: Factura, lineas: dict[int, Linea], razon: str, usuario: Usuario
) -> None:
    """Descuenta stock, guarda la factura con sus artículos y los movimientos. Sin commit."""
    productos = await _productos(db, list(lineas))
    for producto_id, linea in lineas.items():
        await mover_stock(db, producto_id, -linea.cantidad)

    factura.total = factura.servicio + sum(ln.precio * ln.cantidad for ln in lineas.values())
    factura.usuario_id = usuario.id
    db.add(factura)
    await db.flush()  # para tener factura.id
    for producto_id, linea in lineas.items():
        p = productos[producto_id]
        db.add(
            FacturaArticulo(
                factura_id=factura.id,
                producto_id=producto_id,
                cantidad=linea.cantidad,
                precio_unitario=linea.precio,
                nombre=p.nombre,
                costo_unitario=p.costo,
            )
        )
        db.add(_movimiento(producto_id, -linea.cantidad, razon.format(id=factura.id), usuario))


async def crear(db: AsyncSession, datos: FacturaCrear, usuario: Usuario) -> Factura:
    lineas = consolidar(datos.articulos)
    if not lineas:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "La factura no tiene artículos")
    factura = Factura(
        nombre_cliente=datos.nombre_cliente,
        cedula_cliente=datos.cedula_cliente,
        total=0,
        servicio=0,  # los default de columna se aplican al insertar y aquí se suma antes
        abono_aplicado=0,
    )
    await _registrar_venta(db, factura, lineas, "Venta Factura #{id}", usuario)
    await db.commit()
    return factura


async def cobrar_recibo(
    db: AsyncSession, recibo_id: int, datos: CobroIn, usuario: Usuario
) -> Factura:
    """Factura con el servicio y/o los repuestos usados, menos el abono; el recibo queda
    entregado. (La pantalla cobra solo los repuestos si se usaron, como en la APK.)"""
    recibo = await servicio_recibos.obtener(db, recibo_id, bloquear=True)
    if recibo.estado == EstadoRecibo.ENTREGADO:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este equipo ya fue entregado")
    lineas = consolidar(datos.repuestos)
    if datos.servicio == 0 and not lineas:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Agrega el valor del servicio o algún repuesto"
        )

    factura = Factura(
        nombre_cliente=recibo.nombre_cliente,
        cedula_cliente=recibo.cedula_cliente,
        total=0,
        servicio=datos.servicio,
        descripcion_servicio=datos.descripcion_servicio or None,
        recibo_id=recibo.id,
        abono_aplicado=recibo.abono,
    )
    await _registrar_venta(db, factura, lineas, f"Reparación Recibo #{recibo.id}", usuario)

    momento = servicio_recibos.ahora()
    recibo.estado = EstadoRecibo.ENTREGADO
    recibo.fecha_entrega_real = momento
    recibo.fecha_arreglado = recibo.fecha_arreglado or momento
    try:
        await db.commit()
    except IntegrityError as e:  # otra persona lo cobró en el mismo instante
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Este recibo ya fue cobrado") from e
    return factura


async def _obtener(db: AsyncSession, factura_id: int, *, bloquear: bool = False) -> Factura:
    consulta = select(Factura).where(Factura.id == factura_id)
    if bloquear:
        consulta = consulta.with_for_update()
    factura = await db.scalar(consulta)
    if factura is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Factura no encontrada")
    return factura


async def editar(
    db: AsyncSession, factura_id: int, datos: FacturaEditar, usuario: Usuario
) -> Factura:
    """Aplica solo la diferencia de cantidades por producto: si se vende más se descuenta
    (validando que alcance) y si se vende menos se devuelve. Cada ajuste queda en Movimientos."""
    factura = await _obtener(db, factura_id, bloquear=True)
    nuevas = consolidar(datos.articulos)
    # Una factura de un recibo cobrado puede quedar solo con el servicio.
    if not nuevas and factura.servicio == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "La factura no tiene artículos")

    anteriores = {a.producto_id: a for a in factura.articulos}
    ids = sorted(set(anteriores) | set(nuevas))
    productos = await _productos(db, [i for i in nuevas if i not in anteriores])
    razon = f"Edición Factura #{factura.id}"
    for producto_id in ids:
        antes = anteriores[producto_id].cantidad if producto_id in anteriores else 0
        ahora_ = nuevas[producto_id].cantidad if producto_id in nuevas else 0
        delta = ahora_ - antes  # > 0: se vende más (sale del stock)
        if delta == 0:
            continue
        # Devolver stock se permite aunque el producto ya esté archivado.
        await mover_stock(db, producto_id, -delta, exigir_activo=delta > 0)
        db.add(_movimiento(producto_id, -delta, razon, usuario))

    # Reescribir artículos. Los que ya estaban conservan el nombre y costo de la venta original.
    factura.articulos.clear()
    await db.flush()
    for producto_id, linea in nuevas.items():
        previo = anteriores.get(producto_id)
        nombre = previo.nombre if previo else productos[producto_id].nombre
        costo = previo.costo_unitario if previo else productos[producto_id].costo
        factura.articulos.append(
            FacturaArticulo(
                producto_id=producto_id,
                cantidad=linea.cantidad,
                precio_unitario=linea.precio,
                nombre=nombre,
                costo_unitario=costo,
            )
        )
    factura.nombre_cliente = datos.nombre_cliente
    factura.cedula_cliente = datos.cedula_cliente
    factura.total = factura.servicio + sum(ln.precio * ln.cantidad for ln in nuevas.values())
    await db.commit()
    return factura


async def anular(db: AsyncSession, factura_id: int, usuario: Usuario) -> None:
    """Devuelve el stock (queda en Movimientos) y borra la factura. Si era el cobro de un
    recibo, el recibo vuelve a «Arreglado» (listo para entregar)."""
    factura = await _obtener(db, factura_id, bloquear=True)
    razon = f"Anulación Factura #{factura.id}"
    for articulo in sorted(factura.articulos, key=lambda a: a.producto_id):
        await mover_stock(db, articulo.producto_id, articulo.cantidad, exigir_activo=False)
        db.add(_movimiento(articulo.producto_id, articulo.cantidad, razon, usuario))
    if factura.recibo_id is not None:
        recibo = await servicio_recibos.obtener(db, factura.recibo_id, bloquear=True)
        recibo.estado = EstadoRecibo.ARREGLADO
        recibo.fecha_entrega_real = None
    await db.delete(factura)
    await db.commit()


# --- Consultas ------------------------------------------------------------------------


def _filtros(q: str, desde: date | None, hasta: date | None) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = []
    q = q.strip()
    if q:
        por_nombre = Factura.nombre_cliente.ilike(f"%{escapar_like(q)}%", escape="\\")
        numero = q.removeprefix("#")
        condiciones.append(
            or_(Factura.id == int(numero), por_nombre)
            if numero.isdigit() and len(numero) <= 9
            else por_nombre
        )
    if desde is not None:
        condiciones.append(Factura.fecha >= inicio_del_dia(desde))
    if hasta is not None:
        condiciones.append(Factura.fecha < fin_del_dia(hasta))
    return condiciones


def _resumen(f: Factura, usuario_nombre: str | None) -> FacturaResumen:
    return FacturaResumen(
        id=f.id,
        fecha=f.fecha,
        nombre_cliente=f.nombre_cliente,
        total=f.total,
        abono_aplicado=f.abono_aplicado,
        a_pagar=f.a_pagar,
        recibo_id=f.recibo_id,
        usuario_nombre=usuario_nombre,
    )


async def listar(
    db: AsyncSession, q: str, desde: date | None, hasta: date | None, offset: int, limite: int
) -> tuple[list[FacturaResumen], int, int]:
    condiciones = _filtros(q, desde, hasta)
    total, suma = (
        await db.execute(
            select(func.count(), func.coalesce(func.sum(Factura.total), 0)).where(*condiciones)
        )
    ).one()
    filas = await db.execute(
        select(Factura, Usuario.nombre)
        .outerjoin(Usuario, Factura.usuario_id == Usuario.id)
        .where(*condiciones)
        .order_by(Factura.fecha.desc(), Factura.id.desc())
        .offset(offset)
        .limit(limite)
    )
    return [_resumen(f, u) for f, u in filas], total, suma


async def detalle(db: AsyncSession, factura_id: int, ver_costos: bool) -> FacturaOut:
    factura = await _obtener(db, factura_id)
    usuario_nombre = (
        await db.scalar(select(Usuario.nombre).where(Usuario.id == factura.usuario_id))
        if factura.usuario_id
        else None
    )
    referencia = (
        await db.scalar(select(Recibo.referencia_celular).where(Recibo.id == factura.recibo_id))
        if factura.recibo_id
        else None
    )
    return FacturaOut(
        **_resumen(factura, usuario_nombre).model_dump(),
        cedula_cliente=factura.cedula_cliente,
        servicio=factura.servicio,
        descripcion_servicio=factura.descripcion_servicio,
        recibo_referencia=referencia,
        articulos=[
            ArticuloOut(
                producto_id=a.producto_id,
                nombre=a.nombre,
                cantidad=a.cantidad,
                precio_unitario=a.precio_unitario,
                subtotal=a.cantidad * a.precio_unitario,
                costo_unitario=a.costo_unitario if ver_costos else None,
            )
            for a in sorted(factura.articulos, key=lambda a: a.nombre.lower())
        ],
    )
