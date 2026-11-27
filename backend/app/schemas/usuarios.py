from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.models import Rol

CLAVE_MINIMA = 8


def _normalizar_usuario(valor: str) -> str:
    valor = valor.strip().lower()
    if not valor.replace(".", "").replace("_", "").replace("-", "").isalnum():
        raise ValueError("Solo letras, números, punto, guion y guion bajo")
    return valor


NombreUsuario = Annotated[
    str, StringConstraints(min_length=3, max_length=40), AfterValidator(_normalizar_usuario)
]
Nombre = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
Clave = Annotated[str, StringConstraints(min_length=CLAVE_MINIMA, max_length=128)]


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nombre: str
    usuario: str
    rol: Rol
    activo: bool
    creado_en: datetime


class LoginIn(BaseModel):
    usuario: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=40)]
    clave: Annotated[str, StringConstraints(max_length=128)]


class CambiarClaveIn(BaseModel):
    clave_actual: Annotated[str, StringConstraints(max_length=128)]
    clave_nueva: Clave


class UsuarioCrear(BaseModel):
    nombre: Nombre
    usuario: NombreUsuario
    clave: Clave
    rol: Rol = Rol.EMPLEADO


class UsuarioEditar(BaseModel):
    nombre: Nombre | None = None
    rol: Rol | None = None
    activo: bool | None = None


class RestablecerClaveIn(BaseModel):
    clave_nueva: Clave = Field(description="Nueva clave que el admin le entrega al empleado")
