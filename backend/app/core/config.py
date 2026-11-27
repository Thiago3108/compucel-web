"""Configuración leída de variables de entorno (o del archivo .env en desarrollo)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    ENTORNO: Literal["desarrollo", "produccion"] = "desarrollo"

    # Acepta la URL tal cual la dan Neon/Supabase/Render (postgres://...?sslmode=require);
    # database.normalizar_url la adapta al driver asyncpg.
    DATABASE_URL: str

    # Clave para firmar las sesiones. En producción: una cadena aleatoria larga y secreta.
    SECRET_KEY: str = Field(min_length=32)
    # Duración de la sesión: una jornada de trabajo.
    SESION_HORAS: int = 12
    # True en producción (HTTPS). En desarrollo (http://localhost) debe ser False.
    COOKIE_SECURE: bool = False

    # Zona del negocio: define qué es "hoy" en los filtros por fecha.
    ZONA_HORARIA: str = "America/Bogota"

    # Solo hace falta si el frontend se sirve desde OTRO dominio. Por defecto la API y el
    # frontend van en el mismo origen (proxy de Vite en desarrollo, FastAPI en producción).
    CORS_ORIGINS: str = ""

    # Carpeta con el build de React (frontend/dist). Si existe, FastAPI sirve la web.
    FRONTEND_DIST: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
