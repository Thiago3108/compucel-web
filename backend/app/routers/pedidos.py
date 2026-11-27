"""Pedidos: solo el administrador (maneja costos y plata del proveedor)."""

from fastapi import APIRouter, Query, status

from app.core.deps import Admin, Db
from app.schemas.comun import Pagina
from app.schemas.pedidos import (
    LineaPedidoEditar,
    LineaPedidoIn,
    ListaPedido,
    PedidoOut,
    PedidoResumen,
    RecibirIn,
)
from app.services import pedidos as servicio

router = APIRouter(prefix="/pedidos", tags=["pedidos"])


async def _lista(db) -> ListaPedido:
    items = await servicio.lista(db)
    return ListaPedido(items=items, total=sum(i.subtotal for i in items))


@router.get("/lista", response_model=ListaPedido)
async def lista(_: Admin, db: Db) -> ListaPedido:
    return await _lista(db)


@router.post("/lista", response_model=ListaPedido, status_code=status.HTTP_201_CREATED)
async def agregar(datos: LineaPedidoIn, _: Admin, db: Db) -> ListaPedido:
    await servicio.agregar(db, datos)
    return await _lista(db)


@router.patch("/lista/{linea_id}", response_model=ListaPedido)
async def editar(linea_id: int, datos: LineaPedidoEditar, _: Admin, db: Db) -> ListaPedido:
    await servicio.editar(db, linea_id, datos)
    return await _lista(db)


@router.delete("/lista/{linea_id}", response_model=ListaPedido)
async def quitar(linea_id: int, _: Admin, db: Db) -> ListaPedido:
    await servicio.quitar(db, linea_id)
    return await _lista(db)


@router.post("/recibir", response_model=PedidoOut, status_code=status.HTTP_201_CREATED)
async def recibir(datos: RecibirIn, admin: Admin, db: Db) -> PedidoOut:
    pedido = await servicio.recibir(db, datos.ids, datos.proveedor, admin)
    return await servicio.detalle(db, pedido.id)


@router.get("", response_model=Pagina[PedidoResumen])
async def historial(
    _: Admin,
    db: Db,
    offset: int = Query(0, ge=0),
    limite: int = Query(30, ge=1, le=100),
) -> Pagina[PedidoResumen]:
    items, total = await servicio.historial(db, offset, limite)
    return Pagina(items=items, total=total)


@router.get("/{pedido_id}", response_model=PedidoOut)
async def detalle(pedido_id: int, _: Admin, db: Db) -> PedidoOut:
    return await servicio.detalle(db, pedido_id)
