from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Texto120 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class AjustesBase(BaseModel):
    nombre: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    eslogan: Texto120 = ""
    direccion: Texto120 = ""
    ciudad: Texto120 = ""
    telefonos: Texto120 = ""
    nit: Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)] = ""
    responsable: Texto120 = ""
    nota_legal: Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)] = ""
    umbral_stock_bajo: int = Field(default=2, ge=0, le=50)


class AjustesOut(AjustesBase):
    model_config = ConfigDict(from_attributes=True)


class AjustesIn(AjustesBase):
    pass
