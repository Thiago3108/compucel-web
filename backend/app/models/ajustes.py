from sqlalchemy import CheckConstraint, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AjustesNegocio(Base):
    """Datos del negocio que salen en los tickets y preferencias generales.

    Es una tabla de UNA sola fila (id = 1), creada por la migración inicial.
    """

    __tablename__ = "ajustes_negocio"
    __table_args__ = (CheckConstraint("id = 1", name="fila_unica"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False, default=1)
    nombre: Mapped[str] = mapped_column(String(120), default="", server_default="")
    eslogan: Mapped[str] = mapped_column(String(120), default="", server_default="")
    direccion: Mapped[str] = mapped_column(String(120), default="", server_default="")
    ciudad: Mapped[str] = mapped_column(String(120), default="", server_default="")
    telefonos: Mapped[str] = mapped_column(String(120), default="", server_default="")
    nit: Mapped[str] = mapped_column(String(40), default="", server_default="")
    responsable: Mapped[str] = mapped_column(String(120), default="", server_default="")
    nota_legal: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Un producto con esta cantidad o menos aparece en la alerta de "Stock bajo".
    umbral_stock_bajo: Mapped[int] = mapped_column(default=2, server_default="2")
