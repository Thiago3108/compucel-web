from datetime import datetime
from typing import Annotated, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models import EstadoRecibo
from app.schemas.comun import Pagina, Pesos


def _texto(minimo: int, maximo: int):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)
    ]


class ClienteIn(BaseModel):
    nombre: _texto(1, 120)
    telefono: _texto(1, 40)
    cedula: _texto(0, 30) = ""


class EquipoIn(BaseModel):
    referencia: _texto(1, 120)
    procedimiento: _texto(1, 2000)
    clave: _texto(0, 60) = ""
    precio: Pesos = 0  # incluye repuestos
    abono: Pesos = 0  # lo que deja hoy

    @model_validator(mode="after")
    def _abono_no_supera_precio(self) -> Self:
        if self.precio > 0 and self.abono > self.precio:
            raise ValueError("El abono no puede ser mayor que el precio")
        return self


class ReciboCrear(BaseModel):
    """Uno o varios equipos del mismo cliente: un recibo por equipo, todos o ninguno."""

    cliente: ClienteIn
    fecha_entrega_estimada: AwareDatetime
    equipos: list[EquipoIn] = Field(min_length=1, max_length=10)


class ReciboEditar(EquipoIn):
    cliente: ClienteIn
    fecha_entrega_estimada: AwareDatetime


class ReciboOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nombre_cliente: str
    telefono_cliente: str
    cedula_cliente: str
    referencia_celular: str
    procedimiento: str
    clave_dispositivo: str | None
    precio: int
    abono: int
    fecha_registro: datetime
    fecha_entrega_estimada: datetime
    estado: EstadoRecibo
    fecha_arreglado: datetime | None
    fecha_entrega_real: datetime | None
    usuario_nombre: str | None = None


class Hermano(BaseModel):
    """Otro equipo que llegó en el mismo ingreso."""

    id: int
    referencia_celular: str
    estado: EstadoRecibo


class ReciboDetalle(ReciboOut):
    factura_id: int | None
    hermanos: list[Hermano]


class PaginaRecibos(Pagina[ReciboOut]):
    # Cuántos hay en cada estado con la búsqueda y fechas actuales (para las pestañas).
    conteos: dict[EstadoRecibo, int]
