from datetime import date

from fastapi import APIRouter, Query, status

from app.core.deps import Admin, Db, UsuarioActual
from app.models import EstadoRecibo, Rol
from app.schemas.facturas import CobroIn, FacturaOut
from app.schemas.recibos import (
    PaginaRecibos,
    ReciboCrear,
    ReciboDetalle,
    ReciboEditar,
    ReciboOut,
)
from app.services import facturas as servicio_facturas
from app.services import recibos as servicio

router = APIRouter(prefix="/recibos", tags=["recibos"])


@router.get("", response_model=PaginaRecibos)
async def listar(
    _: UsuarioActual,
    db: Db,
    q: str = Query("", max_length=100),
    estado: EstadoRecibo | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = Query(0, ge=0),
    limite: int = Query(50, ge=1, le=100),
) -> PaginaRecibos:
    items, total, conteos = await servicio.listar(db, q, estado, desde, hasta, offset, limite)
    return PaginaRecibos(items=items, total=total, conteos=conteos)


@router.post("", response_model=list[ReciboOut], status_code=status.HTTP_201_CREATED)
async def crear(datos: ReciboCrear, usuario: UsuarioActual, db: Db) -> list[ReciboOut]:
    recibos = await servicio.crear(db, datos, usuario)
    return [servicio.a_salida(r, usuario.nombre) for r in recibos]


@router.get("/{recibo_id}", response_model=ReciboDetalle)
async def detalle(recibo_id: int, _: UsuarioActual, db: Db) -> ReciboDetalle:
    return await servicio.detalle(db, recibo_id)


@router.put("/{recibo_id}", response_model=ReciboDetalle)
async def editar(recibo_id: int, datos: ReciboEditar, _: UsuarioActual, db: Db) -> ReciboDetalle:
    await servicio.editar(db, recibo_id, datos)
    return await servicio.detalle(db, recibo_id)


@router.post("/{recibo_id}/arreglado", response_model=ReciboDetalle)
async def marcar_arreglado(recibo_id: int, _: UsuarioActual, db: Db) -> ReciboDetalle:
    await servicio.marcar_arreglado(db, recibo_id)
    return await servicio.detalle(db, recibo_id)


@router.post("/{recibo_id}/entregar-sin-cobro", response_model=ReciboDetalle)
async def entregar_sin_cobro(recibo_id: int, _: UsuarioActual, db: Db) -> ReciboDetalle:
    await servicio.entregar_sin_cobro(db, recibo_id)
    return await servicio.detalle(db, recibo_id)


@router.post("/{recibo_id}/cobrar", response_model=FacturaOut, status_code=status.HTTP_201_CREATED)
async def cobrar(recibo_id: int, datos: CobroIn, usuario: UsuarioActual, db: Db) -> FacturaOut:
    factura = await servicio_facturas.cobrar_recibo(db, recibo_id, datos, usuario)
    return await servicio_facturas.detalle(db, factura.id, ver_costos=usuario.rol == Rol.ADMIN)


@router.delete("/{recibo_id}", status_code=status.HTTP_204_NO_CONTENT)
async def eliminar(recibo_id: int, _: Admin, db: Db) -> None:
    await servicio.eliminar(db, recibo_id)
