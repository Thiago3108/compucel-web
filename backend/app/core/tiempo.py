"""Fechas en la zona horaria del negocio.

La base guarda instantes en UTC (timestamptz). Los filtros llegan como días del calendario
local ("2026-11-27") y aquí se convierten al rango UTC que cubre ese día en el negocio.
"""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import get_settings


def zona() -> ZoneInfo:
    return ZoneInfo(get_settings().ZONA_HORARIA)


def inicio_del_dia(dia: date) -> datetime:
    """Primer instante (en UTC) del día local."""
    return datetime.combine(dia, time.min, tzinfo=zona()).astimezone(UTC)


def fin_del_dia(dia: date) -> datetime:
    """Primer instante (en UTC) del día local SIGUIENTE: usar con `<`, no con `<=`."""
    return inicio_del_dia(dia + timedelta(days=1))
