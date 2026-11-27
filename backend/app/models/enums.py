"""Enums de negocio. Se guardan por su valor de texto: NO renombrar valores existentes."""

from enum import StrEnum


class Rol(StrEnum):
    ADMIN = "ADMIN"  # El jefe: todo, incluidos costos, usuarios y ajustes.
    EMPLEADO = "EMPLEADO"  # Operación diaria: recibos, ventas, inventario.


class EstadoRecibo(StrEnum):
    SIN_ARREGLAR = "SIN_ARREGLAR"
    ARREGLADO = "ARREGLADO"
    ENTREGADO = "ENTREGADO"


class TipoMovimiento(StrEnum):
    ENTRADA = "ENTRADA"
    SALIDA = "SALIDA"
