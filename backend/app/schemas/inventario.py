from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.models import TipoMovimiento
from app.schemas.comun import Pesos


def _codigo_o_none(valor: str | None) -> str | None:
    """Código de barras: sin espacios a los lados; vacío = sin código."""
    if valor is None:
        return None
    valor = valor.strip()
    return valor or None


NombreProducto = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)
]
CodigoBarras = Annotated[
    str | None, StringConstraints(max_length=64), AfterValidator(_codigo_o_none)
]
Ubicacion = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
Descripcion = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class ProductoOut(BaseModel):
    """`costo` llega en None para los empleados: solo el admin ve costos."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    nombre: str
    descripcion: str
    costo: int | None
    precio_venta: int
    stock: int
    ubicacion: str
    codigo_barras: str | None
    activo: bool
    creado_en: datetime


class ProductoCrear(BaseModel):
    nombre: NombreProducto
    descripcion: Descripcion = ""
    costo: Pesos = 0
    precio_venta: Pesos
    stock_inicial: int = Field(default=0, ge=0, le=100_000)
    ubicacion: Ubicacion = ""
    codigo_barras: CodigoBarras = None


class ProductoEditar(BaseModel):
    """El stock NO se edita aquí: solo cambia con movimientos (queda el historial)."""

    nombre: NombreProducto | None = None
    descripcion: Descripcion | None = None
    costo: Pesos | None = None
    precio_venta: Pesos | None = None
    ubicacion: Ubicacion | None = None
    codigo_barras: CodigoBarras = None
    # codigo_barras = None es ambiguo (¿no cambiar o quitarlo?): se usa model_fields_set.


class ResumenInventario(BaseModel):
    productos: int
    unidades: int
    stock_bajo: int
    umbral_stock_bajo: int
    valor_costo: int | None  # solo admin


class MovimientoCrear(BaseModel):
    tipo: TipoMovimiento
    cantidad: int = Field(ge=1, le=100_000)
    razon: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class MovimientoOut(BaseModel):
    id: int
    fecha: datetime
    tipo: TipoMovimiento
    cantidad: int
    razon: str
    producto_id: int
    producto_nombre: str
    usuario_nombre: str | None


class MovimientoRegistrado(BaseModel):
    movimiento: MovimientoOut
    producto: ProductoOut


class ResumenMovimientos(BaseModel):
    entradas: int
    salidas: int
