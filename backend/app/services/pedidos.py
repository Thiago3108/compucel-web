"""Pedidos al proveedor: una lista de lo que hay que pedir y su recepción al inventario.

Las líneas con pedido_id = None son la lista actual. Al recibir las marcadas se crea un
Pedido (historial), se suma el stock (o se crea el producto si no existía) y las líneas
quedan asociadas a ese pedido en vez de borrarse (la APK las borraba).
"""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DetallePedido, Movimiento, Pedido, Producto, TipoMovimiento, Usuario
from app.schemas.pedidos import (
    LineaPedidoEditar,
    LineaPedidoIn,
    LineaPedidoOut,
    PedidoOut,
    PedidoResumen,
)
from app.services.inventario import mover_stock


def _salida(linea: DetallePedido, stock: int | None) -> LineaPedidoOut:
    return LineaPedidoOut(
        id=linea.id,
        nombre=linea.nombre,
        cantidad=linea.cantidad,
        costo_unitario=linea.costo_unitario,
        precio_venta=linea.precio_venta,
        subtotal=linea.cantidad * linea.costo_unitario,
        marcado=linea.marcado,
        producto_id=linea.producto_id,
        codigo_barras=linea.codigo_barras,
        stock_actual=stock,
    )


async def _lineas(db: AsyncSession, *condiciones) -> list[LineaPedidoOut]:
    filas = await db.execute(
        select(DetallePedido, Producto.stock)
        .outerjoin(Producto, DetallePedido.producto_id == Producto.id)
        .where(*condiciones)
        .order_by(DetallePedido.id)
    )
    return [_salida(linea, stock) for linea, stock in filas]


async def lista(db: AsyncSession) -> list[LineaPedidoOut]:
    return await _lineas(db, DetallePedido.pedido_id.is_(None))


async def _activo_por_nombre(db: AsyncSession, nombre: str) -> Producto | None:
    return await db.scalar(
        select(Producto).where(Producto.activo, func.lower(Producto.nombre) == nombre.lower())
    )


async def agregar(db: AsyncSession, datos: LineaPedidoIn) -> DetallePedido:
    """Agrega a la lista. Si el producto ya estaba en la lista, suma la cantidad."""
    producto: Producto | None
    if datos.producto_id is not None:
        producto = await db.get(Producto, datos.producto_id)
        if producto is None or not producto.activo:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "El producto no está en el inventario")
    else:
        # Escrito a mano pero ya existe en el inventario: se enlaza solo.
        producto = await _activo_por_nombre(db, datos.nombre)
    producto_id = producto.id if producto else None
    if producto is not None and datos.costo_unitario == 0:
        # Sin costo indicado (p. ej. «Pedir» desde el Inicio): el último precio de compra.
        datos = datos.model_copy(update={"costo_unitario": producto.costo})

    if producto_id is not None:
        misma = DetallePedido.producto_id == producto_id
    else:
        misma = DetallePedido.producto_id.is_(None) & (
            func.lower(DetallePedido.nombre) == datos.nombre.lower()
        )
    linea = await db.scalar(select(DetallePedido).where(DetallePedido.pedido_id.is_(None), misma))
    if linea is not None:
        linea.cantidad += datos.cantidad
        linea.costo_unitario = datos.costo_unitario or linea.costo_unitario
        linea.precio_venta = datos.precio_venta or linea.precio_venta
        linea.codigo_barras = linea.codigo_barras or datos.codigo_barras
    else:
        if producto_id is None and datos.precio_venta == 0:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "Indica el precio de venta: el producto se crea en el inventario al recibirlo",
            )
        linea = DetallePedido(
            nombre=datos.nombre,
            cantidad=datos.cantidad,
            costo_unitario=datos.costo_unitario,
            precio_venta=datos.precio_venta,
            producto_id=producto_id,
            codigo_barras=datos.codigo_barras,
        )
        db.add(linea)
    await db.commit()
    return linea


async def _linea_de_lista(db: AsyncSession, linea_id: int) -> DetallePedido:
    linea = await db.get(DetallePedido, linea_id)
    if linea is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Línea de pedido no encontrada")
    if linea.pedido_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa línea ya fue recibida")
    return linea


async def editar(db: AsyncSession, linea_id: int, datos: LineaPedidoEditar) -> DetallePedido:
    linea = await _linea_de_lista(db, linea_id)
    for campo, valor in datos.model_dump(exclude_unset=True).items():
        if valor is not None:
            setattr(linea, campo, valor)
    await db.commit()
    return linea


async def quitar(db: AsyncSession, linea_id: int) -> None:
    await db.delete(await _linea_de_lista(db, linea_id))
    await db.commit()


async def _codigo_libre(
    db: AsyncSession, codigo: str | None, producto_id: int | None
) -> str | None:
    """El código escaneado al pedir se guarda solo si no es de otro producto activo
    (no se cancela la recepción por eso, como en la APK)."""
    if not codigo:
        return None
    otro = await db.scalar(
        select(Producto.id).where(Producto.activo, Producto.codigo_barras == codigo)
    )
    return codigo if otro is None or otro == producto_id else None


async def _producto_para(db: AsyncSession, linea: DetallePedido) -> Producto | None:
    """Producto del inventario al que va la línea: el enlazado o, si no, uno con el mismo
    nombre (activo primero; si solo hay archivado, se reactiva)."""
    producto = await db.get(Producto, linea.producto_id) if linea.producto_id else None
    if producto is not None and producto.activo:
        return producto
    nombre = producto.nombre if producto is not None else linea.nombre
    activo = await _activo_por_nombre(db, nombre)
    if activo is not None:
        return activo
    if producto is not None:
        return producto
    return await db.scalar(
        select(Producto)
        .where(func.lower(Producto.nombre) == nombre.lower())
        .order_by(Producto.id.desc())
    )


async def recibir(db: AsyncSession, ids: list[int], proveedor: str, usuario: Usuario) -> Pedido:
    lineas = list(
        await db.scalars(
            select(DetallePedido)
            .where(DetallePedido.id.in_(ids), DetallePedido.pedido_id.is_(None))
            .order_by(DetallePedido.id)
            .with_for_update()
        )
    )
    if len(lineas) != len(set(ids)):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Algunas líneas ya fueron recibidas o se quitaron. Actualiza la lista.",
        )

    pedido = Pedido(
        proveedor=proveedor,
        total=sum(ln.cantidad * ln.costo_unitario for ln in lineas),
        usuario_id=usuario.id,
    )
    db.add(pedido)
    await db.flush()

    for linea in lineas:
        producto = await _producto_para(db, linea)
        if producto is not None:
            await mover_stock(db, producto.id, linea.cantidad, exigir_activo=False)
            if not producto.activo:  # estaba archivado: vuelve al inventario
                if producto.codigo_barras and not await _codigo_libre(
                    db, producto.codigo_barras, producto.id
                ):
                    producto.codigo_barras = None  # su código ya lo usa otro producto activo
                producto.activo = True
            if linea.costo_unitario > 0:
                producto.costo = linea.costo_unitario  # último precio de compra
            if not producto.codigo_barras:
                producto.codigo_barras = await _codigo_libre(db, linea.codigo_barras, producto.id)
            razon = f"Recepción Pedido #{pedido.id}"
        else:
            producto = Producto(
                nombre=linea.nombre,
                costo=linea.costo_unitario,
                # El indicado al pedirlo; si no, el costo como punto de partida.
                precio_venta=linea.precio_venta or linea.costo_unitario,
                stock=linea.cantidad,
                codigo_barras=await _codigo_libre(db, linea.codigo_barras, None),
            )
            db.add(producto)
            await db.flush()
            razon = f"Producto nuevo (Pedido #{pedido.id})"
        db.add(
            Movimiento(
                producto_id=producto.id,
                tipo=TipoMovimiento.ENTRADA,
                cantidad=linea.cantidad,
                razon=razon,
                usuario_id=usuario.id,
            )
        )
        linea.pedido_id = pedido.id
        linea.producto_id = producto.id
        linea.marcado = True
        await db.flush()  # para que el siguiente producto vea los creados/reactivados

    try:
        await db.commit()
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Otro usuario cambió el inventario al mismo tiempo. Intenta de nuevo.",
        ) from e
    return pedido


async def historial(db: AsyncSession, offset: int, limite: int) -> tuple[list[PedidoResumen], int]:
    total = await db.scalar(select(func.count()).select_from(Pedido)) or 0
    n_lineas = (
        select(func.count())
        .where(DetallePedido.pedido_id == Pedido.id)
        .correlate(Pedido)
        .scalar_subquery()
    )
    filas = await db.execute(
        select(Pedido, Usuario.nombre, n_lineas)
        .outerjoin(Usuario, Pedido.usuario_id == Usuario.id)
        .order_by(Pedido.fecha.desc(), Pedido.id.desc())
        .offset(offset)
        .limit(limite)
    )
    return [
        PedidoResumen(
            id=p.id, fecha=p.fecha, proveedor=p.proveedor, total=p.total, lineas=n, usuario_nombre=u
        )
        for p, u, n in filas
    ], total


async def detalle(db: AsyncSession, pedido_id: int) -> PedidoOut:
    fila = (
        await db.execute(
            select(Pedido, Usuario.nombre)
            .outerjoin(Usuario, Pedido.usuario_id == Usuario.id)
            .where(Pedido.id == pedido_id)
        )
    ).first()
    if fila is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pedido no encontrado")
    pedido, usuario_nombre = fila
    items = await _lineas(db, DetallePedido.pedido_id == pedido.id)
    return PedidoOut(
        id=pedido.id,
        fecha=pedido.fecha,
        proveedor=pedido.proveedor,
        total=pedido.total,
        lineas=len(items),
        usuario_nombre=usuario_nombre,
        items=items,
    )
