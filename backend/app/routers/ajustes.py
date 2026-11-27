from fastapi import APIRouter

from app.core.deps import Admin, Db, UsuarioActual
from app.models import AjustesNegocio
from app.schemas.ajustes import AjustesIn, AjustesOut
from app.services.ajustes import obtener_ajustes

router = APIRouter(prefix="/ajustes", tags=["ajustes"])


@router.get("/publico")
async def publico(db: Db) -> dict[str, str]:
    """Solo el nombre del negocio, sin sesión: lo muestra la pantalla de inicio de sesión."""
    return {"nombre": (await obtener_ajustes(db)).nombre}


# Todos los usuarios los leen: hacen falta para imprimir tickets.
@router.get("", response_model=AjustesOut)
async def leer(_: UsuarioActual, db: Db) -> AjustesNegocio:
    return await obtener_ajustes(db)


@router.put("", response_model=AjustesOut)
async def guardar(datos: AjustesIn, _: Admin, db: Db) -> AjustesNegocio:
    ajustes = await obtener_ajustes(db)
    for campo, valor in datos.model_dump().items():
        setattr(ajustes, campo, valor)
    await db.commit()
    return ajustes
