from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.comun import Pagina, Pesos


class LineaIn(BaseModel):
    producto_id: int
    cantidad: int = Field(ge=1, le=10_000)
    # Precio de venta por unidad de ESTA venta (se puede ajustar por línea).
    precio_unitario: Pesos


Lineas = Annotated[list[LineaIn], Field(max_length=100)]
NombreCliente = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
Cedula = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]


class FacturaCrear(BaseModel):
    nombre_cliente: NombreCliente
    cedula_cliente: Cedula = ""
    articulos: Lineas


class FacturaEditar(FacturaCrear):
    """El servicio técnico (si la factura viene de un recibo) se conserva al editar."""


class CobroIn(BaseModel):
    servicio: Pesos = 0
    descripcion_servicio: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=2000)
    ] = ""
    repuestos: Lineas = []


class ArticuloOut(BaseModel):
    producto_id: int
    nombre: str
    cantidad: int
    precio_unitario: int
    subtotal: int
    costo_unitario: int | None  # solo admin


class FacturaResumen(BaseModel):
    id: int
    fecha: datetime
    nombre_cliente: str
    total: int
    abono_aplicado: int
    a_pagar: int
    recibo_id: int | None
    usuario_nombre: str | None


class FacturaOut(FacturaResumen):
    cedula_cliente: str
    servicio: int
    descripcion_servicio: str | None
    recibo_referencia: str | None
    articulos: list[ArticuloOut]


class PaginaFacturas(Pagina[FacturaResumen]):
    suma_total: int  # suma de los totales del filtro actual
