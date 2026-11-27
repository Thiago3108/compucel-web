"""Restricciones que garantiza la base de datos (importan con varios usuarios a la vez)."""

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.database import SesionLocal
from app.models import Producto


async def _guardar(*productos: Producto) -> None:
    async with SesionLocal() as db:
        db.add_all(productos)
        await db.commit()


async def test_no_hay_dos_productos_activos_con_el_mismo_nombre() -> None:
    await _guardar(Producto(nombre="Pantalla A10", precio_venta=1000))
    with pytest.raises(IntegrityError):
        await _guardar(Producto(nombre="pantalla a10", precio_venta=1000))


async def test_un_archivado_no_bloquea_el_nombre_ni_el_codigo() -> None:
    await _guardar(
        Producto(nombre="Cargador", precio_venta=1, codigo_barras="777", activo=False),
        Producto(nombre="Cargador", precio_venta=1, codigo_barras="777"),
    )


async def test_codigo_de_barras_unico_entre_activos() -> None:
    await _guardar(Producto(nombre="Uno", precio_venta=1, codigo_barras="123"))
    with pytest.raises(IntegrityError):
        await _guardar(Producto(nombre="Dos", precio_venta=1, codigo_barras="123"))


async def test_stock_no_puede_quedar_negativo() -> None:
    with pytest.raises(IntegrityError):
        await _guardar(Producto(nombre="Mica", precio_venta=1, stock=-1))
