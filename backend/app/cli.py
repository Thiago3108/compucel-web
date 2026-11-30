"""Comandos de administración.

    python -m app.cli crear-admin --usuario jefe --nombre "Nombre del jefe" --negocio "COMPUCEL"

Pide la clave por teclado (no queda en el historial de la terminal). También sirve para
recuperar el acceso: si el usuario ya existe, le cambia la clave y lo deja como admin activo.
"""

import argparse
import asyncio
import getpass
import sys
from pathlib import Path

from sqlalchemy import select

from app.core.database import SesionLocal, engine
from app.core.security import hash_clave, verificar_clave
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
    # La consola de Windows (cp1252) no tiene todos los caracteres: nunca caerse por eso.
    for flujo in (sys.stdout, sys.stderr):
        if hasattr(flujo, "reconfigure"):
            flujo.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="comando", required=True)
    p = sub.add_parser("crear-admin", help="Crea el administrador o le restablece la clave")
    p.add_argument("--usuario", required=True)
    p.add_argument("--nombre", required=True)
    p.add_argument("--negocio", help="Nombre del negocio para los tickets")
    p.add_argument(
        "--ver-clave",
        action="store_true",
        help="Muestra la clave mientras se escribe (si la terminal no la lee bien oculta)",
    )
    pr = sub.add_parser("probar-clave", help="Dice si una clave coincide con la guardada")
    pr.add_argument("--usuario", required=True)
    pr.add_argument("--ver-clave", action="store_true")
    im = sub.add_parser("importar-apk", help="Pasa a esta base los datos de la APK Android")
    im.add_argument("--archivo", required=True, help="backup.zip de la APK (o la base suelta)")
    im.add_argument("--probar", action="store_true", help="Ensayo: muestra qué pasaría y no guarda")
    args = parser.parse_args()

    if args.comando == "importar-apk":
        sys.exit(asyncio.run(_importar(Path(args.archivo), args.probar)))

    if args.comando == "probar-clave":
        clave = _pedir_clave("Clave a probar: ", args.ver_clave)
        print(asyncio.run(probar_clave(args.usuario, clave)))
        return

    clave = _pedir_clave(f"Clave (mínimo {CLAVE_MINIMA} caracteres): ", args.ver_clave)
    if clave != _pedir_clave("Repite la clave: ", args.ver_clave):
        sys.exit("Las claves no coinciden.")
    try:
        print(asyncio.run(crear_admin(args.usuario, args.nombre, clave, args.negocio)))
        print(f"La clave guardada tiene {len(clave)} caracteres.")
    except ValueError as e:  # validación de pydantic (clave corta, usuario inválido...)
        sys.exit(f"Datos inválidos: {e}")


def _pedir_clave(mensaje: str, visible: bool) -> str:
    # Algunas terminales de Windows entregan la clave oculta con un \r o espacios de más:
    # se limpian los bordes para que coincida con lo que se escribe en la página.
    clave = input(mensaje) if visible else getpass.getpass(mensaje)
    return clave.strip("\r\n")


async def probar_clave(usuario: str, clave: str) -> str:
    async with SesionLocal() as db:
        u = await db.scalar(select(Usuario).where(Usuario.usuario == usuario.strip().lower()))
    await engine.dispose()
    if u is None:
        return f"No existe el usuario '{usuario}'."
    detalle = f"(escribiste {len(clave)} caracteres"
    detalle += ", con espacios al inicio o al final)" if clave != clave.strip() else ")"
    if not u.activo:
        return f"El usuario '{u.usuario}' está desactivado."
    if verificar_clave(clave, u.clave_hash):
        return f"COINCIDE: esa es la clave de '{u.usuario}' {detalle}."
    return f"NO coincide con la clave guardada de '{u.usuario}' {detalle}."


async def _importar(archivo: Path, probar: bool) -> int:
    from app.importar_apk import ErrorImportacion, importar_archivo

    try:
        async with SesionLocal() as db:
            resultado = await importar_archivo(db, archivo, probar=probar)
    except ErrorImportacion as e:
        print(f"No se importó nada: {e}")
        return 1
    finally:
        await engine.dispose()
    print(resultado.resumen())
    print()
    if probar:
        print("ENSAYO: no se guardó nada. Si todo se ve bien, repite sin --probar.")
    else:
        print("Listo. Llena los datos del negocio en Ajustes y crea el administrador si falta.")
    return 0


if __name__ == "__main__":
    main()
