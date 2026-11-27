from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, String, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, ConFechaCreacion


class Pedido(Base):
    """Recepción de un pedido al proveedor (historial)."""

    __tablename__ = "pedidos"

    id: Mapped[int] = mapped_column(primary_key=True)
    proveedor: Mapped[str] = mapped_column(String(120), default="", server_default="")
    total: Mapped[int] = mapped_column(BigInteger)
    fecha: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))


class DetallePedido(ConFechaCreacion, Base):
    """Línea de la lista de pedido.

    pedido_id = None: está en la lista actual (por pedir / por recibir).
    Al recibirla se le asigna el pedido en vez de borrarla, así el historial
    conserva qué llegó en cada pedido (la APK las borraba).
    """

    __tablename__ = "detalle_pedido"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="cantidad_positiva"),
        CheckConstraint("costo_unitario >= 0 AND precio_venta >= 0", name="precios_no_negativos"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    pedido_id: Mapped[int | None] = mapped_column(
        ForeignKey("pedidos.id", ondelete="CASCADE"), index=True
    )
    nombre: Mapped[str] = mapped_column(String(150))
    cantidad: Mapped[int]
    # Lo que se le paga al proveedor por unidad.
    costo_unitario: Mapped[int] = mapped_column(BigInteger)
    # Precio de venta para productos que aún no existen; 0 = no se indicó.
    precio_venta: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    marcado: Mapped[bool] = mapped_column(default=False, server_default=false())
    producto_id: Mapped[int | None] = mapped_column(ForeignKey("productos.id"))
    codigo_barras: Mapped[str | None] = mapped_column(String(64))
