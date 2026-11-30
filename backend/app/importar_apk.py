"""Importa a la web los datos de la APK Android (copia de seguridad de Ajustes o de Drive).

La copia de la APK es un .zip con la base SQLite de Room (`inventario_db`, esquema
versión 18). También se acepta el archivo de base suelto.

    python -m app.cli importar-apk --archivo backup.zip --probar   # ensayo: no guarda nada
    python -m app.cli importar-apk --archivo backup.zip            # importa de verdad

Se conservan los números (ids) de productos, recibos, facturas y pedidos, así los números
impresos en tickets viejos siguen coincidiendo. Todo va en UNA transacción: si algo falla
no queda nada a medias. La base de destino debe estar vacía (sin productos, recibos,
facturas ni pedidos). Los datos del negocio (nombre, NIT, nota legal) no están en la copia
de la APK: se llenan en Ajustes de la web.

La web es más estricta que la APK y aquí se corrige lo que no cabría, dejando un aviso:
nombres de producto activos repetidos, códigos de barras repetidos, stock o precios
negativos, cantidades en cero, referencias a filas que ya no existen y textos muy largos.
"""

import sqlite3
import tempfile
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import func, insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    DetallePedido,
    EstadoRecibo,
    Factura,
    FacturaArticulo,
    Movimiento,
    Pedido,
    Producto,
    Recibo,
    TipoMovimiento,
)

VERSION_ESQUEMA_APK = 18
TABLAS_CON_ID = ("productos", "movimientos", "recibos", "facturas", "pedidos", "detalle_pedido")


class ErrorImportacion(Exception):
    pass


@dataclass
class Resultado:
    importados: dict[str, int] = field(default_factory=dict)
    avisos: list[str] = field(default_factory=list)

    def resumen(self) -> str:
        lineas = ["Importado:"] + [f"  {t}: {n}" for t, n in self.importados.items()]
        if self.avisos:
            lineas.append(f"Correcciones ({len(self.avisos)}):")
            lineas += [f"  - {a}" for a in self.avisos]
        return "\n".join(lineas)


# --- Lectura de la copia --------------------------------------------------------------


def abrir_copia(ruta: Path, carpeta_temporal: Path) -> sqlite3.Connection:
    """Abre el .zip de la APK (o la base suelta) en solo lectura."""
    if not ruta.is_file():
        raise ErrorImportacion(f"No existe el archivo {ruta}")
    base = ruta
    if zipfile.is_zipfile(ruta):
        with zipfile.ZipFile(ruta) as z:
            candidatos = [
                i
                for i in z.infolist()
                if not i.is_dir() and not i.filename.endswith(("-wal", "-shm", "-journal"))
            ]
            if not candidatos:
                raise ErrorImportacion("El .zip no contiene ninguna base de datos")
            elegido = max(candidatos, key=lambda i: i.file_size)
            base = carpeta_temporal / "apk.db"
            base.write_bytes(z.read(elegido))
    conexion = sqlite3.connect(f"file:{base.as_posix()}?mode=ro", uri=True)
    conexion.row_factory = sqlite3.Row
    try:
        version = conexion.execute("PRAGMA user_version").fetchone()[0]
        conexion.execute("SELECT 1 FROM productos LIMIT 1")
    except sqlite3.DatabaseError as e:
        conexion.close()
        raise ErrorImportacion("El archivo no es una copia de la base de la APK") from e
    if version != VERSION_ESQUEMA_APK:
        conexion.close()
        raise ErrorImportacion(
            f"La copia es de una versión vieja de la APK (esquema {version}, se espera "
            f"{VERSION_ESQUEMA_APK}). Instala la última versión de la APK, ábrela una vez y "
            "saca una copia nueva."
        )
    return conexion


# --- Conversión -----------------------------------------------------------------------


def _fecha(ms: int | None) -> datetime | None:
    return datetime.fromtimestamp(ms / 1000, tz=UTC) if ms else None


def _texto(valor: str | None, maximo: int) -> str:
    return (valor or "").strip()[:maximo]


class _Conversor:
    def __init__(self, apk: sqlite3.Connection, resultado: Resultado):
        self.apk = apk
        self.r = resultado

    def aviso(self, mensaje: str) -> None:
        self.r.avisos.append(mensaje)

    def no_negativo(self, valor: int, que: str) -> int:
        if valor < 0:
            self.aviso(f"{que}: valor negativo ({valor}) -> 0")
            return 0
        return valor

    def filas(self, sql: str) -> list[sqlite3.Row]:
        return self.apk.execute(sql).fetchall()

    def productos(self) -> list[dict]:
        nombres_activos: set[str] = set()
        codigos_activos: set[str] = set()
        salida = []
        for p in self.filas("SELECT * FROM productos ORDER BY productoId"):
            pid, activo = p["productoId"], bool(p["activo"])
            nombre = _texto(p["nombre"], 150) or f"Producto {pid}"
            codigo = _texto(p["codigoBarras"], 64) or None
            if activo:
                if nombre.lower() in nombres_activos:
                    nuevo = f"{nombre[:140]} ({pid})"
                    self.aviso(f"Producto #{pid}: nombre repetido «{nombre}» -> «{nuevo}»")
                    nombre = nuevo
                nombres_activos.add(nombre.lower())
                if codigo and codigo in codigos_activos:
                    self.aviso(
                        f"Producto #{pid} «{nombre}»: código {codigo} repetido -> sin código"
                    )
                    codigo = None
                if codigo:
                    codigos_activos.add(codigo)
            salida.append(
                {
                    "id": pid,
                    "nombre": nombre,
                    "descripcion": (p["descripcion"] or "").strip(),
                    "costo": self.no_negativo(p["precio"], f"Producto #{pid} costo"),
                    "precio_venta": self.no_negativo(p["precioVenta"], f"Producto #{pid} precio"),
                    "stock": self.no_negativo(p["cantidadEnStock"], f"Producto #{pid} stock"),
                    "ubicacion": _texto(p["ubicacion"], 100),
                    "codigo_barras": codigo,
                    "activo": activo,
                    "creado_en": _fecha(p["fechaCreacion"]) or datetime.now(UTC),
                }
            )
        return salida

    def movimientos(self, productos: set[int]) -> list[dict]:
        salida = []
        for m in self.filas("SELECT * FROM movimientos ORDER BY movimientoId"):
            mid = m["movimientoId"]
            if m["productoId"] not in productos:
                self.aviso(
                    f"Movimiento #{mid}: el producto {m['productoId']} ya no existe -> omitido"
                )
                continue
            if m["tipo"] not in (TipoMovimiento.ENTRADA, TipoMovimiento.SALIDA):
                self.aviso(f"Movimiento #{mid}: tipo desconocido «{m['tipo']}» -> omitido")
                continue
            if m["cantidadAfectada"] <= 0:
                self.aviso(f"Movimiento #{mid}: cantidad {m['cantidadAfectada']} -> omitido")
                continue
            salida.append(
                {
                    "id": mid,
                    "producto_id": m["productoId"],
                    "tipo": TipoMovimiento(m["tipo"]),
                    "cantidad": m["cantidadAfectada"],
                    "razon": _texto(m["razon"], 120) or "Sin motivo",
                    "fecha": _fecha(m["fecha"]),
                }
            )
        return salida

    def recibos(self) -> list[dict]:
        estados = {e.value for e in EstadoRecibo}
        salida = []
        for r in self.filas("SELECT * FROM recibos ORDER BY id"):
            rid = r["id"]
            estado = r["estado"]
            if estado not in estados:
                self.aviso(f"Recibo #{rid}: estado desconocido «{estado}» -> SIN_ARREGLAR")
                estado = EstadoRecibo.SIN_ARREGLAR.value
            salida.append(
                {
                    "id": rid,
                    "nombre_cliente": _texto(r["nombreCliente"], 120) or "Sin nombre",
                    "telefono_cliente": _texto(r["telefonoCliente"], 40),
                    "cedula_cliente": _texto(r["cedulaCliente"], 30),
                    "referencia_celular": _texto(r["referenciaCelular"], 120) or "Sin referencia",
                    "procedimiento": (r["procedimiento"] or "").strip() or "Sin procedimiento",
                    "clave_dispositivo": _texto(r["claveDispositivo"], 60) or None,
                    "precio": self.no_negativo(r["precio"], f"Recibo #{rid} precio"),
                    "abono": self.no_negativo(r["abono"], f"Recibo #{rid} abono"),
                    "fecha_registro": _fecha(r["fechaRegistro"]) or datetime.now(UTC),
                    "fecha_entrega_estimada": _fecha(r["fechaEntregaEstimada"])
                    or _fecha(r["fechaRegistro"])
                    or datetime.now(UTC),
                    "estado": EstadoRecibo(estado),
                    "fecha_arreglado": _fecha(r["fechaArreglado"]),
                    "fecha_entrega_real": _fecha(r["fechaDeEntregaReal"]),
                }
            )
        return salida

    def facturas(self, recibos: set[int]) -> list[dict]:
        cobrados: set[int] = set()
        salida = []
        for f in self.filas("SELECT * FROM facturas ORDER BY facturaId"):
            fid, recibo_id = f["facturaId"], f["reciboId"]
            if recibo_id is not None and recibo_id not in recibos:
                self.aviso(f"Factura #{fid}: el recibo {recibo_id} ya no existe -> sin recibo")
                recibo_id = None
            if recibo_id is not None and recibo_id in cobrados:
                self.aviso(
                    f"Factura #{fid}: el recibo {recibo_id} ya tenía otra factura -> sin recibo"
                )
                recibo_id = None
            if recibo_id is not None:
                cobrados.add(recibo_id)
            salida.append(
                {
                    "id": fid,
                    "nombre_cliente": _texto(f["nombreCliente"], 120) or "Sin nombre",
                    "cedula_cliente": _texto(f["cedulaCliente"], 30),
                    "total": self.no_negativo(f["total"], f"Factura #{fid} total"),
                    "servicio": self.no_negativo(f["servicio"], f"Factura #{fid} servicio"),
                    "descripcion_servicio": (f["descripcionServicio"] or "").strip() or None,
                    "recibo_id": recibo_id,
                    "abono_aplicado": self.no_negativo(f["abonoAplicado"], f"Factura #{fid} abono"),
                    "fecha": _fecha(f["fecha"]) or datetime.now(UTC),
                }
            )
        return salida

    def articulos(self, facturas: set[int], productos: dict[int, dict]) -> list[dict]:
        salida = []
        for a in self.filas("SELECT * FROM factura_articulos ORDER BY facturaId, productoId"):
            fid, pid = a["facturaId"], a["productoId"]
            if fid not in facturas or pid not in productos:
                self.aviso(f"Línea de factura {fid}/producto {pid}: ya no existe -> omitida")
                continue
            if a["cantidad"] <= 0:
                self.aviso(f"Factura #{fid}: línea con cantidad {a['cantidad']} -> omitida")
                continue
            p = productos[pid]
            salida.append(
                {
                    "factura_id": fid,
                    "producto_id": pid,
                    "cantidad": a["cantidad"],
                    "precio_unitario": self.no_negativo(
                        a["precioUnitario"], f"Factura #{fid} precio"
                    ),
                    # La APK no guardaba nombre ni costo en la venta: se usan los del producto.
                    "nombre": p["nombre"],
                    "costo_unitario": p["costo"],
                }
            )
        return salida

    def pedidos(self) -> list[dict]:
        return [
            {
                "id": p["pedidoId"],
                "proveedor": _texto(p["proveedor"], 120),
                "total": self.no_negativo(p["total"], f"Pedido #{p['pedidoId']} total"),
                "fecha": _fecha(p["fecha"]) or datetime.now(UTC),
            }
            for p in self.filas("SELECT * FROM pedidos ORDER BY pedidoId")
        ]

    def lista_pedido(self, productos: set[int]) -> list[dict]:
        """En la APK, detalle_pedido es solo la lista pendiente (lo recibido se borraba)."""
        salida = []
        for d in self.filas("SELECT * FROM detalle_pedido ORDER BY detalleId"):
            did = d["detalleId"]
            if d["cantidadPedida"] <= 0:
                self.aviso(f"Línea de pedido #{did}: cantidad {d['cantidadPedida']} -> omitida")
                continue
            ref = d["productoIdReferencia"]
            salida.append(
                {
                    "id": did,
                    "pedido_id": None,
                    "nombre": _texto(d["nombre"], 150) or f"Producto {did}",
                    "cantidad": d["cantidadPedida"],
                    "costo_unitario": self.no_negativo(
                        d["precioUnitario"], f"Pedido línea #{did} costo"
                    ),
                    "precio_venta": self.no_negativo(
                        d["precioVenta"], f"Pedido línea #{did} venta"
                    ),
                    "marcado": bool(d["estaMarcado"]),
                    "producto_id": ref if ref in productos else None,
                    "codigo_barras": _texto(d["codigoBarras"], 64) or None,
                }
            )
        return salida


# --- Escritura ------------------------------------------------------------------------


async def _destino_vacio(db: AsyncSession) -> None:
    for modelo in (Producto, Recibo, Factura, Pedido, DetallePedido, Movimiento):
        if await db.scalar(select(func.count()).select_from(modelo)):
            raise ErrorImportacion(
                f"La base de destino ya tiene datos en «{modelo.__tablename__}». "
                "La importación solo se hace sobre una base nueva y vacía."
            )


async def importar(db: AsyncSession, apk: sqlite3.Connection, *, probar: bool) -> Resultado:
    """Convierte e inserta todo en una transacción. Con `probar=True` deshace al final
    (sirve para ver qué se corregiría, incluso validando contra la base real)."""
    resultado = Resultado()
    c = _Conversor(apk, resultado)
    await _destino_vacio(db)

    productos = c.productos()
    por_id = {p["id"]: p for p in productos}
    recibos = c.recibos()
    facturas = c.facturas({r["id"] for r in recibos})
    articulos = c.articulos({f["id"] for f in facturas}, por_id)
    movimientos = c.movimientos(set(por_id))
    pedidos = c.pedidos()
    lista = c.lista_pedido(set(por_id))

    for modelo, filas, nombre in (
        (Producto, productos, "productos"),
        (Recibo, recibos, "recibos"),
        (Factura, facturas, "facturas"),
        (FacturaArticulo, articulos, "líneas de factura"),
        (Movimiento, movimientos, "movimientos"),
        (Pedido, pedidos, "pedidos recibidos"),
        (DetallePedido, lista, "lista por pedir"),
    ):
        if filas:
            await db.execute(insert(modelo), filas)
        resultado.importados[nombre] = len(filas)

    if db.bind.dialect.name == "postgresql":
        # Los ids se copiaron tal cual: los contadores deben seguir desde el mayor.
        for tabla in TABLAS_CON_ID:
            await db.execute(
                text(
                    f"SELECT setval(pg_get_serial_sequence('{tabla}', 'id'), "  # noqa: S608
                    f"COALESCE((SELECT MAX(id) FROM {tabla}), 1), "
                    f"(SELECT MAX(id) IS NOT NULL FROM {tabla}))"
                )
            )

    if probar:
        await db.rollback()
    else:
        await db.commit()
    return resultado


async def importar_archivo(db: AsyncSession, ruta: Path, *, probar: bool) -> Resultado:
    with tempfile.TemporaryDirectory() as tmp:
        apk = abrir_copia(ruta, Path(tmp))
        try:
            return await importar(db, apk, probar=probar)
        finally:
            apk.close()
