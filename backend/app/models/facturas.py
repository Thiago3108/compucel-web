from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Factura(Base):
    """Venta normal, o cobro de un recibo de reparación (recibo_id != None)."""

    __tablename__ = "facturas"
    __table_args__ = (
        CheckConstraint(
            "total >= 0 AND servicio >= 0 AND abono_aplicado >= 0", name="valores_no_negativos"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre_cliente: Mapped[str] = mapped_column(String(120), index=True)
    cedula_cliente: Mapped[str] = mapped_column(String(30), default="", server_default="")
    # Total = servicio + productos (antes de descontar el abono).
    total: Mapped[int] = mapped_column(BigInteger)
    servicio: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    descripcion_servicio: Mapped[str | None] = mapped_column(Text)
    # Un recibo se cobra una sola vez.
    recibo_id: Mapped[int | None] = mapped_column(
        ForeignKey("recibos.id", ondelete="SET NULL"), unique=True
    )
    abono_aplicado: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    fecha: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))

    articulos: Mapped[list["FacturaArticulo"]] = relationship(
        back_populates="factura", cascade="all, delete-orphan", lazy="selectin"
    )

    @property
    def a_pagar(self) -> int:
        """Lo que el cliente paga al momento de la factura."""
        return max(self.total - self.abono_aplicado, 0)


class FacturaArticulo(Base):
    __tablename__ = "factura_articulos"
    __table_args__ = (CheckConstraint("cantidad > 0", name="cantidad_positiva"),)

    factura_id: Mapped[int] = mapped_column(
        ForeignKey("facturas.id", ondelete="CASCADE"), primary_key=True
    )
    producto_id: Mapped[int] = mapped_column(
        ForeignKey("productos.id"), primary_key=True, index=True
    )
    cantidad: Mapped[int]
    precio_unitario: Mapped[int] = mapped_column(BigInteger)
    # Copias al momento de la venta: si luego el producto cambia de nombre o costo,
    # la factura sigue mostrando lo que se vendió y la ganancia real.
    nombre: Mapped[str] = mapped_column(String(150))
    costo_unitario: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")

    factura: Mapped[Factura] = relationship(back_populates="articulos")
