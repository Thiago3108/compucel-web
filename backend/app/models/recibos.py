from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, columna_enum
from app.models.enums import EstadoRecibo


class Recibo(Base):
    """Equipo que un cliente deja en reparación (un recibo por equipo)."""

    __tablename__ = "recibos"
    __table_args__ = (CheckConstraint("precio >= 0 AND abono >= 0", name="valores_no_negativos"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre_cliente: Mapped[str] = mapped_column(String(120), index=True)
    telefono_cliente: Mapped[str] = mapped_column(String(40), default="", server_default="")
    cedula_cliente: Mapped[str] = mapped_column(String(30), default="", server_default="")
    referencia_celular: Mapped[str] = mapped_column(String(120))
    procedimiento: Mapped[str] = mapped_column(Text)
    clave_dispositivo: Mapped[str | None] = mapped_column(String(60))
    precio: Mapped[int] = mapped_column(BigInteger)
    abono: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    # Varios equipos que llegan juntos comparten fecha_registro y cliente (como en la APK).
    fecha_registro: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    fecha_entrega_estimada: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    estado: Mapped[EstadoRecibo] = mapped_column(
        columna_enum(EstadoRecibo, "estado_recibo"),
        default=EstadoRecibo.SIN_ARREGLAR,
        server_default=EstadoRecibo.SIN_ARREGLAR.value,
        index=True,
    )
    fecha_arreglado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    fecha_entrega_real: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"))
