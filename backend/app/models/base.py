"""Base declarativa y tipos comunes de columnas."""

from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, Enum, MetaData, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Nombres estables para índices y restricciones: Alembic los necesita para poder
# modificarlas o borrarlas en migraciones futuras.
CONVENCION_NOMBRES = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=CONVENCION_NOMBRES)


def columna_enum(enum_cls: type[StrEnum], nombre: str) -> Enum:
    """Guarda el enum como texto (VARCHAR + CHECK), igual que Room en la APK.

    No se usa el ENUM nativo de Postgres porque agregarle valores exige migraciones
    especiales; con VARCHAR + CHECK basta con cambiar la restricción.
    """
    return Enum(
        enum_cls,
        name=nombre,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda e: [m.value for m in e],
    )


class ConFechaCreacion:
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
