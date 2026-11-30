# ruff: noqa: E501  (el esquema de la APK se copia tal cual, en una línea por tabla)
"""Importador de la APK: se arma una base SQLite con el esquema EXACTO de Room v18
(copiado de apk_mobile/app/schemas/.../18.json) y datos con los problemas típicos."""

import sqlite3
import zipfile
from datetime import UTC, datetime
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select

from app.core.database import SesionLocal
from app.importar_apk import ErrorImportacion, importar_archivo
from app.models import Producto

ESQUEMA_APK_V18 = [
    "CREATE TABLE `productos` (`productoId` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `nombre` TEXT NOT NULL, `descripcion` TEXT NOT NULL, `precio` INTEGER NOT NULL, `precioVenta` INTEGER NOT NULL, `cantidadEnStock` INTEGER NOT NULL, `ubicacion` TEXT NOT NULL, `fechaCreacion` INTEGER NOT NULL, `activo` INTEGER NOT NULL DEFAULT 1, `codigoBarras` TEXT)",
    "CREATE TABLE `movimientos` (`movimientoId` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `productoId` INTEGER NOT NULL, `tipo` TEXT NOT NULL, `cantidadAfectada` INTEGER NOT NULL, `razon` TEXT NOT NULL, `fecha` INTEGER NOT NULL)",
    "CREATE TABLE `pedidos` (`pedidoId` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `tipo` TEXT NOT NULL, `proveedor` TEXT NOT NULL, `total` INTEGER NOT NULL, `estado` TEXT NOT NULL, `fecha` INTEGER NOT NULL)",
    "CREATE TABLE `detalle_pedido` (`detalleId` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `nombre` TEXT NOT NULL, `cantidadPedida` INTEGER NOT NULL, `precioUnitario` INTEGER NOT NULL, `estaMarcado` INTEGER NOT NULL, `productoIdReferencia` INTEGER, `precioVenta` INTEGER NOT NULL DEFAULT 0, `codigoBarras` TEXT)",
    "CREATE TABLE `facturas` (`facturaId` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `nombreCliente` TEXT NOT NULL, `cedulaCliente` TEXT NOT NULL, `total` INTEGER NOT NULL, `fecha` INTEGER NOT NULL, `servicio` INTEGER NOT NULL DEFAULT 0, `descripcionServicio` TEXT, `reciboId` INTEGER, `abonoAplicado` INTEGER NOT NULL DEFAULT 0)",
    "CREATE TABLE `factura_articulos` (`facturaId` INTEGER NOT NULL, `productoId` INTEGER NOT NULL, `cantidad` INTEGER NOT NULL, `precioUnitario` INTEGER NOT NULL, PRIMARY KEY(`facturaId`, `productoId`))",
    "CREATE TABLE `recibos` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `nombreCliente` TEXT NOT NULL, `telefonoCliente` TEXT NOT NULL, `cedulaCliente` TEXT NOT NULL, `referenciaCelular` TEXT NOT NULL, `procedimiento` TEXT NOT NULL, `claveDispositivo` TEXT, `precio` INTEGER NOT NULL, `abono` INTEGER NOT NULL, `fechaRegistro` INTEGER NOT NULL, `fechaEntregaEstimada` INTEGER NOT NULL, `estado` TEXT NOT NULL, `fechaDeEntregaReal` INTEGER, `fechaArreglado` INTEGER)",
]

MS = 1_764_000_000_000  # una fecha fija en milisegundos (nov. 2025)


def crear_base_apk(ruta: Path, version: int = 18) -> Path:
    con = sqlite3.connect(ruta)
    for sql in ESQUEMA_APK_V18:
        con.execute(sql)
    con.executemany(
        "INSERT INTO productos VALUES (?,?,?,?,?,?,?,?,?,?)",
        [
            (1, "Pantalla A10", "", 45000, 90000, 3, "Cajón 2", MS, 1, "770123"),
            (2, "pantalla a10", "dup", 40000, 85000, 1, "", MS, 1, None),  # nombre repetido
            (
                3,
                "Mica",
                "",
                1000,
                5000,
                -2,
                "",
                MS,
                1,
                "770123",
            ),  # stock negativo y código repetido
            (
                4,
                "Batería vieja",
                "",
                20000,
                50000,
                0,
                "",
                MS,
                0,
                "770123",
            ),  # archivada: puede repetir
            (10, "Cargador", "", 8000, 15000, 7, "", MS, 1, ""),  # código vacío
        ],
    )
    con.executemany(
        "INSERT INTO movimientos VALUES (?,?,?,?,?,?)",
        [
            (1, 1, "ENTRADA", 3, "Stock Inicial", MS),
            (2, 99, "SALIDA", 1, "Venta", MS),  # producto inexistente
            (3, 3, "SALIDA", 0, "Raro", MS),  # cantidad 0
            (4, 10, "SALIDA", 1, "Venta Factura #5", MS + 1000),
        ],
    )
    con.executemany(
        "INSERT INTO recibos VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [
            (
                7,
                "Carlos Pérez",
                "300",
                "1098",
                "Samsung A10",
                "Pantalla",
                "1234",
                90000,
                20000,
                MS,
                MS + 86_400_000,
                "ENTREGADO",
                MS + 90_000_000,
                MS + 80_000_000,
            ),
            (
                8,
                "Ana",
                "311",
                "",
                "iPhone 11",
                "No carga",
                None,
                0,
                0,
                MS,
                MS + 86_400_000,
                "SIN_ARREGLAR",
                None,
                None,
            ),
        ],
    )
    con.executemany(
        "INSERT INTO facturas VALUES (?,?,?,?,?,?,?,?,?)",
        [
            (
                5,
                "Carlos Pérez",
                "1098",
                105000,
                MS + 90_000_000,
                90000,
                "Cambio pantalla",
                7,
                20000,
            ),
            (
                6,
                "Carlos Pérez",
                "1098",
                15000,
                MS + 91_000_000,
                0,
                None,
                7,
                0,
            ),  # mismo recibo otra vez
            (9, "Luis", "", 15000, MS + 92_000_000, 0, None, 555, 0),  # recibo inexistente
        ],
    )
    con.executemany(
        "INSERT INTO factura_articulos VALUES (?,?,?,?)",
        [
            (5, 10, 1, 15000),
            (6, 10, 1, 15000),
            (9, 10, 1, 15000),
            (9, 77, 1, 1),
        ],  # último: producto inexistente
    )
    con.execute(
        "INSERT INTO pedidos VALUES (3, 'RECEPCION', 'Distribuidora', 50000, 'RECIBIDO', ?)", (MS,)
    )
    con.executemany(
        "INSERT INTO detalle_pedido VALUES (?,?,?,?,?,?,?,?)",
        [(1, "Funda X", 5, 3000, 1, None, 12000, "999"), (2, "Mica", 2, 1000, 0, 3, 0, None)],
    )
    con.execute(f"PRAGMA user_version = {version}")
    con.commit()
    con.close()
    return ruta


def en_zip(base: Path) -> Path:
    """Como la APK: un backup.zip con la base llamada inventario_db."""
    destino = base.with_name("backup.zip")
    with zipfile.ZipFile(destino, "w") as z:
        z.write(base, "inventario_db")
    return destino


async def _contar(modelo) -> int:
    async with SesionLocal() as db:
        return await db.scalar(select(func.count()).select_from(modelo)) or 0


async def test_importa_todo_desde_el_zip_y_corrige(tmp_path: Path, admin: AsyncClient) -> None:
    copia = en_zip(crear_base_apk(tmp_path / "apk.db"))
    async with SesionLocal() as db:
        r = await importar_archivo(db, copia, probar=False)

    assert r.importados == {
        "productos": 5,
        "recibos": 2,
        "facturas": 3,
        "líneas de factura": 3,
        "movimientos": 2,
        "pedidos recibidos": 1,
        "lista por pedir": 2,
    }
    avisos = "\n".join(r.avisos)
    assert "nombre repetido" in avisos and "stock: valor negativo" in avisos
    assert "código 770123 repetido" in avisos
    assert "recibo 7 ya tenía otra factura" in avisos and "recibo 555 ya no existe" in avisos

    # Productos: ids conservados, correcciones aplicadas.
    productos = {p["id"]: p for p in (await admin.get("/api/productos?limite=100")).json()["items"]}
    assert productos[1]["nombre"] == "Pantalla A10" and productos[1]["costo"] == 45000
    assert productos[2]["nombre"] == "pantalla a10 (2)"
    assert productos[3]["stock"] == 0 and productos[3]["codigo_barras"] is None
    assert productos[10]["codigo_barras"] is None and productos[10]["stock"] == 7

    # Recibo cobrado con su factura; fechas en milisegundos convertidas.
    recibo = (await admin.get("/api/recibos/7")).json()
    assert recibo["estado"] == "ENTREGADO" and recibo["factura_id"] == 5
    assert recibo["clave_dispositivo"] == "1234"
    assert datetime.fromisoformat(recibo["fecha_registro"]).replace(
        tzinfo=UTC
    ) == datetime.fromtimestamp(MS / 1000, UTC)
    factura = (await admin.get("/api/facturas/5")).json()
    assert (
        factura["total"],
        factura["servicio"],
        factura["abono_aplicado"],
        factura["a_pagar"],
    ) == (105000, 90000, 20000, 85000)
    assert (
        factura["articulos"][0]["nombre"] == "Cargador"
        and factura["articulos"][0]["costo_unitario"] == 8000
    )

    # La lista por pedir queda pendiente y enlazada al producto si existe.
    lista = (await admin.get("/api/pedidos/lista")).json()["items"]
    assert [(i["nombre"], i["producto_id"], i["marcado"]) for i in lista] == [
        ("Funda X", None, True),
        ("Mica", 3, False),
    ]


async def test_lo_nuevo_sigue_numerando_despues_de_lo_importado(
    tmp_path: Path, admin: AsyncClient
) -> None:
    async with SesionLocal() as db:
        await importar_archivo(db, crear_base_apk(tmp_path / "apk.db"), probar=False)
    nuevo = (await admin.post("/api/productos", json={"nombre": "Nuevo", "precio_venta": 1})).json()
    assert nuevo["id"] > 10


async def test_ensayo_no_guarda_nada(tmp_path: Path) -> None:
    async with SesionLocal() as db:
        r = await importar_archivo(db, crear_base_apk(tmp_path / "apk.db"), probar=True)
    assert r.importados["productos"] == 5
    assert await _contar(Producto) == 0


async def test_rechaza_destino_con_datos(tmp_path: Path, admin: AsyncClient) -> None:
    await admin.post("/api/productos", json={"nombre": "Ya existe", "precio_venta": 1})
    with pytest.raises(ErrorImportacion, match="ya tiene datos"):
        async with SesionLocal() as db:
            await importar_archivo(db, crear_base_apk(tmp_path / "apk.db"), probar=False)


async def test_rechaza_version_vieja_y_archivos_raros(tmp_path: Path) -> None:
    with pytest.raises(ErrorImportacion, match="versión vieja"):
        async with SesionLocal() as db:
            await importar_archivo(db, crear_base_apk(tmp_path / "v17.db", version=17), probar=True)
    raro = tmp_path / "foto.jpg"
    raro.write_bytes(b"no soy una base de datos" * 100)
    with pytest.raises(ErrorImportacion, match="no es una copia"):
        async with SesionLocal() as db:
            await importar_archivo(db, raro, probar=True)
    with pytest.raises(ErrorImportacion, match="No existe"):
        async with SesionLocal() as db:
            await importar_archivo(db, tmp_path / "nada.zip", probar=True)
