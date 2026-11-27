from datetime import date

from fastapi import APIRouter, Query

from app.core.deps import Db, UsuarioActual
from app.models import TipoMovimiento
from app.schemas.comun import Pagina
from app.schemas.inventario import MovimientoOut
from app.services import inventario as servicio

router = APIRouter(prefix="/movimientos", tags=["inventario"])


class PaginaMovimientos(Pagina[MovimientoOut]):
    # Totales del periodo/producto filtrado (sin el filtro de tipo).
    entradas: int
    salidas: int


@router.get("", response_model=PaginaMovimientos)
async def listar(
    _: UsuarioActual,
    db: Db,
    producto_id: int | None = None,
    tipo: TipoMovimiento | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = Query(0, ge=0),
    limite: int = Query(50, ge=1, le=100),
) -> PaginaMovimientos:
    items, total, resumen = await servicio.listar_movimientos(
        db, producto_id, tipo, desde, hasta, offset, limite
    )
    return PaginaMovimientos(
        items=items, total=total, entradas=resumen.entradas, salidas=resumen.salidas
    )
