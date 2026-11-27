from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, ConFechaCreacion, columna_enum
from app.models.enums import TipoMovimiento

# Dinero: pesos enteros en BIGINT (igual que el Long de la APK; sin decimales ni redondeos).


class Producto(ConFechaCreacion, Base):
    __tablename__ = "productos"
    __table_args__ = (
        CheckConstraint("stock >= 0", name="stock_no_negativo"),
        CheckConstraint("costo >= 0 AND precio_venta >= 0", name="precios_no_negativos"),
        # Con varios usuarios a la vez, la base de datos es la que garantiza que no haya
        # dos productos ACTIVOS con el mismo nombre o el mismo código de barras.
        Index(
            "uq_productos_nombre_activo",
            func.lower(text("nombre")),
            unique=True,
            postgresql_where=text("activo"),
            sqlite_where=text("activo"),
        ),
        Index(
            "uq_productos_codigo_barras_activo",
            "codigo_barras",
            unique=True,
            postgresql_where=text("activo AND codigo_barras IS NOT NULL"),
            sqlite_where=text("activo AND codigo_barras IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150))
    descripcion: Mapped[str] = mapped_column(Text, default="", server_default="")
    costo: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    precio_venta: Mapped[int] = mapped_column(BigInteger)
    stock: Mapped[int] = mapped_column(default=0, server_default="0")
    ubicacion: Mapped[str] = mapped_column(String(100), default="", server_default="")
    codigo_barras: Mapped[str | None] = mapped_column(String(64))
    # Archivado = False: se oculta del inventario pero sigue en facturas e historial.
    activo: Mapped[bool] = mapped_column(default=True, server_default=true())


class Movimiento(Base):
    """Cada entrada o salida de stock, con quién la hizo."""

    __tablename__ = "movimientos"
    __table_args__ = (CheckConstraint("cantidad > 0", name="cantidad_positiva"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    tipo: Mapped[TipoMovimiento] = mapped_column(columna_enum(TipoMovimiento, "tipo_movimiento"))
    cantidad: Mapped[int]
    razon: Mapped[str] = mapped_column(String(120))
    fecha: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))
