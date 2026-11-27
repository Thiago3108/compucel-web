"""Comandos de administración.

    python -m app.cli crear-admin --usuario jefe --nombre "Nombre del jefe" --negocio "COMPUCEL"

Pide la clave por teclado (no queda en el historial de la terminal). También sirve para
recuperar el acceso: si el usuario ya existe, le cambia la clave y lo deja como admin activo.
"""

import argparse
import asyncio
import getpass
import sys

from sqlalchemy import select

from app.core.database import SesionLocal, engine
from app.core.security import hash_clave
from app.models import AjustesNegocio, Rol, Usuario
from app.schemas.usuarios import CLAVE_MINIMA, UsuarioCrear


async def crear_admin(usuario: str, nombre: str, clave: str, negocio: str | None) -> str:
    datos = UsuarioCrear(nombre=nombre, usuario=usuario, clave=clave, rol=Rol.ADMIN)
    async with SesionLocal() as db:
        existente = await db.scalar(select(Usuario).where(Usuario.usuario == datos.usuario))
        if existente:
            existente.clave_hash = hash_clave(datos.clave)
            existente.rol = Rol.ADMIN
            existente.activo = True
            existente.version_token += 1
            mensaje = f"Usuario '{datos.usuario}' actualizado: ahora es admin con clave nueva."
        else:
            db.add(
                Usuario(
                    nombre=datos.nombre,
                    usuario=datos.usuario,
                    clave_hash=hash_clave(datos.clave),
                    rol=Rol.ADMIN,
                )
            )
            mensaje = f"Administrador '{datos.usuario}' creado."
        if negocio:
            ajustes = await db.get(AjustesNegocio, 1) or AjustesNegocio(id=1)
            ajustes.nombre = negocio.strip()
            db.add(ajustes)
        await db.commit()
    await engine.dispose()
    return mensaje


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="comando", required=True)
    p = sub.add_parser("crear-admin", help="Crea el administrador o le restablece la clave")
    p.add_argument("--usuario", required=True)
    p.add_argument("--nombre", required=True)
    p.add_argument("--negocio", help="Nombre del negocio para los tickets")
    args = parser.parse_args()

    clave = getpass.getpass(f"Clave (mínimo {CLAVE_MINIMA} caracteres): ")
    if clave != getpass.getpass("Repite la clave: "):
        sys.exit("Las claves no coinciden.")
    try:
        print(asyncio.run(crear_admin(args.usuario, args.nombre, clave, args.negocio)))
    except ValueError as e:  # validación de pydantic (clave corta, usuario inválido...)
        sys.exit(f"Datos inválidos: {e}")


if __name__ == "__main__":
    main()
