"""Inventario: productos y movimientos de stock.

Reglas (las mismas de la APK, más las que exige tener varios usuarios a la vez):
- El stock solo cambia con movimientos; cada uno queda en el historial con quién lo hizo.
- Los productos no se borran: se archivan (siguen en facturas e historial).
- No puede haber dos productos ACTIVOS con el mismo nombre o el mismo código de barras.
  Se valida antes para dar un mensaje claro, y la base de datos lo garantiza igual
  (índices únicos) por si dos personas guardan al mismo tiempo.
- Una salida nunca deja el stock negativo: se descuenta con un UPDATE condicional,
  atómico aunque dos empleados vendan la última unidad a la vez.
"""

from datetime import date
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.texto import escapar_like
from app.core.tiempo import fin_del_dia, inicio_del_dia
from app.models import Movimiento, Producto, TipoMovimiento, Usuario
from app.schemas.inventario import (
    MovimientoCrear,
    MovimientoOut,
    ProductoCrear,
    ProductoEditar,
    ResumenInventario,
    ResumenMovimientos,
)
from app.services.ajustes import obtener_ajustes

FiltroProductos = Literal["activos", "stock_bajo", "archivados"]


def filtro_busqueda(q: str) -> ColumnElement[bool] | None:
    """Todas las palabras deben aparecer en el nombre, en cualquier orden y sin importar
    mayúsculas ("pantalla a10" encuentra "Pantalla Samsung A10"). Una sola palabra
    también encuentra el producto por su código de barras exacto."""
    palabras = q.split()
    if not palabras:
        return None
    por_nombre = and_(
        *[Producto.nombre.ilike(f"%{escapar_like(p)}%", escape="\\") for p in palabras]
    )
    if len(palabras) == 1:
        return or_(por_nombre, Producto.codigo_barras == palabras[0])
    return por_nombre


# --- Productos ------------------------------------------------------------------------


async def listar(
    db: AsyncSession, q: str, filtro: FiltroProductos, offset: int, limite: int
) -> tuple[list[Producto], int]:
    condiciones: list[ColumnElement[bool]] = [Producto.activo.is_(filtro != "archivados")]
    if filtro == "stock_bajo":
        umbral = (await obtener_ajustes(db)).umbral_stock_bajo
        condiciones.append(Producto.stock <= umbral)
    busqueda = filtro_busqueda(q)
    if busqueda is not None:
        condiciones.append(busqueda)

    total = await db.scalar(select(func.count()).select_from(Producto).where(*condiciones)) or 0
    orden = (
        (Producto.stock, func.lower(Producto.nombre))
        if filtro == "stock_bajo"
        else (func.lower(Producto.nombre),)
    )
    productos = await db.scalars(
        select(Producto)
        .where(*condiciones)
        .order_by(*orden, Producto.id)
        .offset(offset)
        .limit(limite)
    )
    return list(productos), total


async def resumen(db: AsyncSession, incluir_costo: bool) -> ResumenInventario:
    umbral = (await obtener_ajustes(db)).umbral_stock_bajo
    fila = (
        await db.execute(
            select(
                func.count(),
                func.coalesce(func.sum(Producto.stock), 0),
                func.coalesce(func.sum(case((Producto.stock <= umbral, 1), else_=0)), 0),
                func.coalesce(func.sum(Producto.stock * Producto.costo), 0),
            ).where(Producto.activo)
        )
    ).one()
    return ResumenInventario(
        productos=fila[0],
        unidades=fila[1],
        stock_bajo=fila[2],
        umbral_stock_bajo=umbral,
        valor_costo=fila[3] if incluir_costo else None,
    )


async def obtener(db: AsyncSession, producto_id: int) -> Producto:
    producto = await db.get(Producto, producto_id)
    if producto is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Producto no encontrado")
    return producto


async def por_codigo(db: AsyncSession, codigo: str) -> Producto:
    producto = await db.scalar(
        select(Producto).where(Producto.activo, Producto.codigo_barras == codigo.strip())
    )
    if producto is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"El código {codigo} no está en el inventario"
        )
    return producto


async def _validar_unicos(
    db: AsyncSession, nombre: str, codigo: str | None, excluir_id: int | None = None
) -> None:
    otros = [Producto.activo]
    if excluir_id is not None:
        otros.append(Producto.id != excluir_id)

    mismo_nombre = await db.scalar(
        select(Producto).where(*otros, func.lower(Producto.nombre) == nombre.lower())
    )
    if mismo_nombre:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f'Ya existe "{mismo_nombre.nombre}" en el inventario'
        )
    if codigo:
        mismo_codigo = await db.scalar(
            select(Producto).where(*otros, Producto.codigo_barras == codigo)
        )
        if mismo_codigo:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f'El código {codigo} ya pertenece a "{mismo_codigo.nombre}"',
            )


async def _guardar(db: AsyncSession) -> None:
    """Commit que traduce el choque con los índices únicos (dos usuarios guardando a la vez)."""
    try:
        await db.commit()
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Otro usuario acaba de guardar un producto con ese nombre o código. "
            "Actualiza la lista e intenta de nuevo.",
        ) from e


async def crear(db: AsyncSession, datos: ProductoCrear, usuario: Usuario) -> Producto:
    await _validar_unicos(db, datos.nombre, datos.codigo_barras)
    producto = Producto(
        nombre=datos.nombre,
        descripcion=datos.descripcion,
        costo=datos.costo,
        precio_venta=datos.precio_venta,
        stock=datos.stock_inicial,
        ubicacion=datos.ubicacion,
        codigo_barras=datos.codigo_barras,
    )
    db.add(producto)
    await db.flush()
    if datos.stock_inicial > 0:
        db.add(
            Movimiento(
                producto_id=producto.id,
                tipo=TipoMovimiento.ENTRADA,
                cantidad=datos.stock_inicial,
                razon="Stock inicial",
                usuario_id=usuario.id,
            )
        )
    await _guardar(db)
    await db.refresh(producto)
    return producto


async def editar(db: AsyncSession, producto_id: int, datos: ProductoEditar) -> Producto:
    producto = await obtener(db, producto_id)
    for campo, valor in datos.model_dump(exclude_unset=True).items():
        # null en un campo obligatorio = no cambiarlo; en el código = quitarlo.
        if valor is None and campo != "codigo_barras":
            continue
        setattr(producto, campo, valor)
    if producto.activo:
        await _validar_unicos(db, producto.nombre, producto.codigo_barras, excluir_id=producto.id)
    await _guardar(db)
    return producto


async def archivar(db: AsyncSession, producto_id: int) -> Producto:
    producto = await obtener(db, producto_id)
    producto.activo = False
    await db.commit()
    return producto


async def restaurar(db: AsyncSession, producto_id: int) -> Producto:
    producto = await obtener(db, producto_id)
    if not producto.activo:
        await _validar_unicos(db, producto.nombre, producto.codigo_barras, excluir_id=producto.id)
        producto.activo = True
        await _guardar(db)
    return producto


# --- Movimientos ----------------------------------------------------------------------


async def mover_stock(
    db: AsyncSession, producto_id: int, delta: int, *, exigir_activo: bool = True
) -> int:
    """Suma `delta` al stock con un UPDATE condicional (atómico entre usuarios) y devuelve
    el stock nuevo. Si es una salida y no alcanza, lanza 409 sin cambiar nada.

    No hace commit: el que llama decide (así una factura descuenta todo o nada).
    `exigir_activo=False` sirve para DEVOLVER stock a un producto ya archivado
    (anular o editar una factura vieja).
    """
    condiciones = [Producto.id == producto_id]
    if exigir_activo:
        condiciones.append(Producto.activo)
    if delta < 0:
        condiciones.append(Producto.stock >= -delta)

    nuevo_stock = await db.scalar(
        update(Producto)
        .where(*condiciones)
        .values(stock=Producto.stock + delta)
        .returning(Producto.stock)
        .execution_options(synchronize_session=False)
    )
    if nuevo_stock is not None:
        return nuevo_stock

    producto = await db.get(Producto, producto_id, populate_existing=True)
    if producto is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Producto no encontrado")
    if exigir_activo and not producto.activo:
        raise HTTPException(status.HTTP_409_CONFLICT, f'"{producto.nombre}" está archivado')
    raise HTTPException(
        status.HTTP_409_CONFLICT,
        f'Stock insuficiente de "{producto.nombre}": hay {producto.stock} y quieres sacar {-delta}',
    )


async def registrar_movimiento(
    db: AsyncSession, producto_id: int, datos: MovimientoCrear, usuario: Usuario
) -> tuple[Movimiento, Producto]:
    es_entrada = datos.tipo == TipoMovimiento.ENTRADA
    # Si falla, la sesión se cierra sin commit y no queda ningún cambio.
    await mover_stock(db, producto_id, datos.cantidad if es_entrada else -datos.cantidad)

    movimiento = Movimiento(
        producto_id=producto_id,
        tipo=datos.tipo,
        cantidad=datos.cantidad,
        razon=datos.razon,
        usuario_id=usuario.id,
    )
    db.add(movimiento)
    await db.commit()
    producto = await db.get(Producto, producto_id, populate_existing=True)
    await db.refresh(movimiento)
    assert producto is not None
    return movimiento, producto


def a_salida(movimiento: Movimiento, producto_nombre: str, usuario_nombre: str | None):
    return MovimientoOut(
        id=movimiento.id,
        fecha=movimiento.fecha,
        tipo=movimiento.tipo,
        cantidad=movimiento.cantidad,
        razon=movimiento.razon,
        producto_id=movimiento.producto_id,
        producto_nombre=producto_nombre,
        usuario_nombre=usuario_nombre,
    )


async def listar_movimientos(
    db: AsyncSession,
    producto_id: int | None,
    tipo: TipoMovimiento | None,
    desde: date | None,
    hasta: date | None,
    offset: int,
    limite: int,
) -> tuple[list[MovimientoOut], int, ResumenMovimientos]:
    condiciones: list[ColumnElement[bool]] = []
    if producto_id is not None:
        condiciones.append(Movimiento.producto_id == producto_id)
    if desde is not None:
        condiciones.append(Movimiento.fecha >= inicio_del_dia(desde))
    if hasta is not None:
        condiciones.append(Movimiento.fecha < fin_del_dia(hasta))
    # El resumen de entradas/salidas ignora el filtro de tipo (muestra ambos totales).
    condiciones_lista = [*condiciones, Movimiento.tipo == tipo] if tipo else condiciones

    total = (
        await db.scalar(select(func.count()).select_from(Movimiento).where(*condiciones_lista)) or 0
    )
    filas = await db.execute(
        select(Movimiento, Producto.nombre, Usuario.nombre)
        .join(Producto, Movimiento.producto_id == Producto.id)
        .outerjoin(Usuario, Movimiento.usuario_id == Usuario.id)
        .where(*condiciones_lista)
        .order_by(Movimiento.fecha.desc(), Movimiento.id.desc())
        .offset(offset)
        .limit(limite)
    )
    items = [a_salida(m, nombre_p, nombre_u) for m, nombre_p, nombre_u in filas]

    def suma(t: TipoMovimiento):
        return func.coalesce(
            func.sum(case((Movimiento.tipo == t, Movimiento.cantidad), else_=0)), 0
        )

    totales = (
        await db.execute(
            select(suma(TipoMovimiento.ENTRADA), suma(TipoMovimiento.SALIDA)).where(*condiciones)
        )
    ).one()
    return items, total, ResumenMovimientos(entradas=totales[0], salidas=totales[1])
