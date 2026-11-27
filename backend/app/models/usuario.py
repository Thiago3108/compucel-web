from sqlalchemy import String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, ConFechaCreacion, columna_enum
from app.models.enums import Rol


class Usuario(ConFechaCreacion, Base):
    """Persona que entra al sistema. No se borran: se desactivan (quedan en el historial)."""

    __tablename__ = "usuarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(80))
    # Nombre de inicio de sesión, siempre en minúsculas.
    usuario: Mapped[str] = mapped_column(String(40), unique=True)
    clave_hash: Mapped[str] = mapped_column(String(255))
    rol: Mapped[Rol] = mapped_column(columna_enum(Rol, "rol"), default=Rol.EMPLEADO)
    activo: Mapped[bool] = mapped_column(default=True, server_default=true())
    # Se incrementa al cambiar la clave: invalida las sesiones abiertas.
    version_token: Mapped[int] = mapped_column(default=0, server_default="0")
