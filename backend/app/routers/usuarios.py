from fastapi import APIRouter, status

from app.core.deps import Admin, Db
from app.models import Usuario
from app.schemas.usuarios import RestablecerClaveIn, UsuarioCrear, UsuarioEditar, UsuarioOut
from app.services import usuarios as servicio

router = APIRouter(prefix="/usuarios", tags=["usuarios"])


@router.get("", response_model=list[UsuarioOut])
async def listar(_: Admin, db: Db) -> list[Usuario]:
    return await servicio.listar(db)


@router.post("", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED)
async def crear(datos: UsuarioCrear, _: Admin, db: Db) -> Usuario:
    return await servicio.crear(db, datos)


@router.patch("/{usuario_id}", response_model=UsuarioOut)
async def editar(usuario_id: int, datos: UsuarioEditar, admin: Admin, db: Db) -> Usuario:
    return await servicio.editar(db, admin, usuario_id, datos)


@router.post("/{usuario_id}/restablecer-clave", response_model=UsuarioOut)
async def restablecer_clave(
    usuario_id: int, datos: RestablecerClaveIn, _: Admin, db: Db
) -> Usuario:
    return await servicio.restablecer_clave(db, usuario_id, datos.clave_nueva)
