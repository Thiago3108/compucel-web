"""Contraseñas (argon2) y tokens de sesión (JWT en cookie httpOnly).

La sesión lleva `ver` = Usuario.version_token. Al cambiar o restablecer la clave se
incrementa esa versión y todas las sesiones abiertas de ese usuario dejan de valer.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings

COOKIE_SESION = "compucel_sesion"
_ALGORITMO = "HS256"

_hasher = PasswordHasher()
# Hash de relleno: si el usuario no existe se verifica igual contra este, para que el
# tiempo de respuesta no revele qué nombres de usuario existen.
_HASH_RELLENO = _hasher.hash("relleno-para-tiempo-constante")


def hash_clave(clave: str) -> str:
    return _hasher.hash(clave)


def verificar_clave(clave: str, hash_guardado: str | None) -> bool:
    try:
        return _hasher.verify(hash_guardado or _HASH_RELLENO, clave) and hash_guardado is not None
    except (VerificationError, InvalidHashError):
        return False


def crear_token_sesion(usuario_id: int, version: int) -> str:
    ahora = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(usuario_id),
        "ver": version,
        "iat": int(ahora.timestamp()),
        "exp": int((ahora + timedelta(hours=get_settings().SESION_HORAS)).timestamp()),
    }
    return jwt.encode(payload, get_settings().SECRET_KEY, algorithm=_ALGORITMO)


def leer_token_sesion(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, get_settings().SECRET_KEY, algorithms=[_ALGORITMO])
    except jwt.PyJWTError:
        return None
