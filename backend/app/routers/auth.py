from fastapi import APIRouter, Response, status

from app.core.config import get_settings
from app.core.deps import Db, UsuarioActual
from app.core.security import COOKIE_SESION, crear_token_sesion
from app.models import Usuario
from app.schemas.usuarios import CambiarClaveIn, LoginIn, UsuarioOut
from app.services import usuarios as servicio

router = APIRouter(prefix="/auth", tags=["auth"])


def _poner_cookie(response: Response, usuario: Usuario) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE_SESION,
        crear_token_sesion(usuario.id, usuario.version_token),
        max_age=settings.SESION_HORAS * 3600,
        httponly=True,  # JavaScript no puede leerla (protege ante XSS)
        secure=settings.COOKIE_SECURE,
        samesite="lax",  # no viaja en peticiones POST desde otros sitios (CSRF)
        path="/",
    )


@router.post("/login", response_model=UsuarioOut)
async def login(datos: LoginIn, response: Response, db: Db) -> Usuario:
    usuario = await servicio.autenticar(db, datos.usuario, datos.clave)
    _poner_cookie(response, usuario)
    return usuario


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie(COOKIE_SESION, path="/")


@router.get("/me", response_model=UsuarioOut)
async def yo(usuario: UsuarioActual) -> Usuario:
    return usuario


@router.post("/cambiar-clave", response_model=UsuarioOut)
async def cambiar_clave(
    datos: CambiarClaveIn, response: Response, usuario: UsuarioActual, db: Db
) -> Usuario:
    usuario = await servicio.cambiar_clave(db, usuario, datos.clave_actual, datos.clave_nueva)
    _poner_cookie(response, usuario)  # este dispositivo sigue con sesión
    return usuario
