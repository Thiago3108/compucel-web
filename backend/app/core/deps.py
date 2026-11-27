"""Dependencies de FastAPI: sesión de BD y usuario autenticado."""

from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import COOKIE_SESION, leer_token_sesion
from app.models import Rol, Usuario

Db = Annotated[AsyncSession, Depends(get_db)]


async def usuario_actual(request: Request, db: Db) -> Usuario:
    """Usuario de la cookie de sesión. Se relee de la BD en cada request: si el admin lo
    desactiva o le cambia el rol, aplica de inmediato."""
    no_autenticado = HTTPException(status.HTTP_401_UNAUTHORIZED, "Inicia sesión para continuar")
    token = request.cookies.get(COOKIE_SESION)
    datos = leer_token_sesion(token) if token else None
    if not datos:
        raise no_autenticado
    usuario = await db.get(Usuario, int(datos["sub"]))
    if usuario is None or not usuario.activo or usuario.version_token != datos.get("ver"):
        raise no_autenticado
    return usuario


UsuarioActual = Annotated[Usuario, Depends(usuario_actual)]


async def solo_admin(usuario: UsuarioActual) -> Usuario:
    if usuario.rol != Rol.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo el administrador puede hacer esto")
    return usuario


Admin = Annotated[Usuario, Depends(solo_admin)]
