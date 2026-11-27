from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.comun import Pesos
from app.schemas.inventario import CodigoBarras

NombreLinea = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Cantidad = Annotated[int, Field(ge=1, le=100_000)]


class LineaPedidoIn(BaseModel):
    nombre: NombreLinea
    cantidad: Cantidad = 1
    costo_unitario: Pesos = 0
    # Solo para productos que aún no están en el inventario: así quedan al recibirlos.
    precio_venta: Pesos = 0
    producto_id: int | None = None
    codigo_barras: CodigoBarras = None


class LineaPedidoEditar(BaseModel):
    nombre: NombreLinea | None = None
    cantidad: Cantidad | None = None
    costo_unitario: Pesos | None = None
    precio_venta: Pesos | None = None
    marcado: bool | None = None  # checklist: "ya llegó"


class LineaPedidoOut(BaseModel):
    id: int
    nombre: str
    cantidad: int
    costo_unitario: int
    precio_venta: int
    subtotal: int
    marcado: bool
    producto_id: int | None
    codigo_barras: str | None
    stock_actual: int | None  # del producto en inventario (None = producto nuevo)


class ListaPedido(BaseModel):
    items: list[LineaPedidoOut]
    total: int  # costo de todo lo que hay en la lista


class RecibirIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=500)
    proveedor: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ""


class PedidoResumen(BaseModel):
    id: int
    fecha: datetime
    proveedor: str
    total: int
    lineas: int
    usuario_nombre: str | None


class PedidoOut(PedidoResumen):
    items: list[LineaPedidoOut]
