from fastapi import APIRouter

from app.core.deps import Db, UsuarioActual
from app.models import Rol
from app.services import inicio as servicio
from app.services.inicio import Inicio

router = APIRouter(prefix="/inicio", tags=["inicio"])


@router.get("", response_model=Inicio)
async def resumen(usuario: UsuarioActual, db: Db) -> Inicio:
    return await servicio.resumen(db, es_admin=usuario.rol == Rol.ADMIN)
