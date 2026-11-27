from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

# Pesos enteros (sin centavos), como en la APK. Tope: mil millones, para atajar errores de tipeo.
Pesos = Annotated[int, Field(ge=0, le=1_000_000_000)]

TextoCorto = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class Pagina[T](BaseModel):
    items: list[T]
    total: int
