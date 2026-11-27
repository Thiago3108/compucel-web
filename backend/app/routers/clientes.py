from fastapi import APIRouter, Query

from app.core.deps import Db, UsuarioActual
from app.services import clientes as servicio
from app.services.clientes import ClienteResumen

router = APIRouter(prefix="/clientes", tags=["clientes"])


@router.get("", response_model=list[ClienteResumen])
async def buscar(
    _: UsuarioActual, db: Db, q: str = Query("", max_length=100)
) -> list[ClienteResumen]:
    """Sugerencias para autocompletar el cliente en recibos y facturas."""
    return await servicio.buscar(db, q)
