"""Importa todos los modelos para que Alembic y Base.metadata los conozcan."""

from app.models.ajustes import AjustesNegocio
from app.models.base import Base
from app.models.enums import EstadoRecibo, Rol, TipoMovimiento
from app.models.facturas import Factura, FacturaArticulo
from app.models.inventario import Movimiento, Producto
from app.models.pedidos import DetallePedido, Pedido
from app.models.recibos import Recibo
from app.models.usuario import Usuario

__all__ = [
    "AjustesNegocio",
    "Base",
    "DetallePedido",
    "EstadoRecibo",
    "Factura",
    "FacturaArticulo",
    "Movimiento",
    "Pedido",
    "Producto",
    "Recibo",
    "Rol",
    "TipoMovimiento",
    "Usuario",
]
