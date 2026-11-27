"""Lógica de usuarios: login, alta, edición y claves."""

import time
from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_clave, verificar_clave
from app.models import Rol, Usuario
from app.schemas.usuarios import UsuarioCrear, UsuarioEditar

# --- Freno a intentos de login ---------------------------------------------------------
# En memoria y por nombre de usuario: suficiente para un solo servidor. Tras
# MAX_INTENTOS fallidos seguidos, ese usuario queda bloqueado BLOQUEO_SEG segundos.
MAX_INTENTOS = 8
BLOQUEO_SEG = 15 * 60
_fallos: dict[str, list[float]] = defaultdict(list)


def _fallos_recientes(usuario: str) -> list[float]:
    limite = time.monotonic() - BLOQUEO_SEG
    recientes = [t for t in _fallos[usuario] if t > limite]
    _fallos[usuario] = recientes
    return recientes


def reiniciar_freno_login() -> None:
    """Solo para tests."""
    _fallos.clear()


async def autenticar(db: AsyncSession, usuario: str, clave: str) -> Usuario:
    if len(_fallos_recientes(usuario)) >= MAX_INTENTOS:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiados intentos fallidos. Espera 15 minutos o pide al administrador "
            "que restablezca tu clave.",
        )
    encontrado = await db.scalar(select(Usuario).where(Usuario.usuario == usuario))
    clave_ok = verificar_clave(clave, encontrado.clave_hash if encontrado else None)
    if encontrado is None or not clave_ok or not encontrado.activo:
        _fallos[usuario].append(time.monotonic())
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario o clave incorrectos")
    _fallos.pop(usuario, None)
    return encontrado


async def cambiar_clave(db: AsyncSession, usuario: Usuario, actual: str, nueva: str) -> Usuario:
    if not verificar_clave(actual, usuario.clave_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La clave actual no es correcta")
    usuario.clave_hash = hash_clave(nueva)
    usuario.version_token += 1  # cierra las sesiones abiertas en otros dispositivos
    await db.commit()
    return usuario


async def listar(db: AsyncSession) -> list[Usuario]:
    resultado = await db.scalars(select(Usuario).order_by(Usuario.activo.desc(), Usuario.nombre))
    return list(resultado)


async def crear(db: AsyncSession, datos: UsuarioCrear) -> Usuario:
    usuario = Usuario(
        nombre=datos.nombre,
        usuario=datos.usuario,
        clave_hash=hash_clave(datos.clave),
        rol=datos.rol,
    )
    db.add(usuario)
    try:
        await db.commit()
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"El usuario '{datos.usuario}' ya existe"
        ) from e
    await db.refresh(usuario)
    return usuario


async def _obtener(db: AsyncSession, usuario_id: int) -> Usuario:
    usuario = await db.get(Usuario, usuario_id)
    if usuario is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    return usuario


async def editar(
    db: AsyncSession, admin: Usuario, usuario_id: int, datos: UsuarioEditar
) -> Usuario:
    usuario = await _obtener(db, usuario_id)
    # Así siempre queda al menos un administrador activo: el que está haciendo el cambio.
    if usuario.id == admin.id and (
        datos.activo is False or (datos.rol is not None and datos.rol != Rol.ADMIN)
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "No puedes desactivarte ni quitarte el rol de administrador",
        )
    if datos.nombre is not None:
        usuario.nombre = datos.nombre
    if datos.rol is not None:
        usuario.rol = datos.rol
    if datos.activo is not None:
        usuario.activo = datos.activo
    await db.commit()
    return usuario


async def restablecer_clave(db: AsyncSession, usuario_id: int, nueva: str) -> Usuario:
    usuario = await _obtener(db, usuario_id)
    usuario.clave_hash = hash_clave(nueva)
    usuario.version_token += 1
    _fallos.pop(usuario.usuario, None)  # desbloquea si estaba frenado
    await db.commit()
    return usuario
