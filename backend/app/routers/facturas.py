from datetime import date

from fastapi import APIRouter, Query, status

from app.core.deps import Admin, Db, UsuarioActual
from app.models import Rol
from app.schemas.facturas import FacturaCrear, FacturaEditar, FacturaOut, PaginaFacturas
from app.services import facturas as servicio

router = APIRouter(prefix="/facturas", tags=["facturas"])


@router.get("", response_model=PaginaFacturas)
async def listar(
    _: UsuarioActual,
    db: Db,
    q: str = Query("", max_length=100),
    desde: date | None = None,
    hasta: date | None = None,
    offset: int = Query(0, ge=0),
    limite: int = Query(50, ge=1, le=100),
) -> PaginaFacturas:
    items, total, suma = await servicio.listar(db, q, desde, hasta, offset, limite)
    return PaginaFacturas(items=items, total=total, suma_total=suma)


@router.post("", response_model=FacturaOut, status_code=status.HTTP_201_CREATED)
async def crear(datos: FacturaCrear, usuario: UsuarioActual, db: Db) -> FacturaOut:
    factura = await servicio.crear(db, datos, usuario)
    return await servicio.detalle(db, factura.id, ver_costos=usuario.rol == Rol.ADMIN)


@router.get("/{factura_id}", response_model=FacturaOut)
async def detalle(factura_id: int, usuario: UsuarioActual, db: Db) -> FacturaOut:
    return await servicio.detalle(db, factura_id, ver_costos=usuario.rol == Rol.ADMIN)


# Editar y anular cambian ventas ya hechas: solo el administrador.
@router.put("/{factura_id}", response_model=FacturaOut)
async def editar(factura_id: int, datos: FacturaEditar, admin: Admin, db: Db) -> FacturaOut:
    await servicio.editar(db, factura_id, datos, admin)
    return await servicio.detalle(db, factura_id, ver_costos=True)


@router.delete("/{factura_id}", status_code=status.HTTP_204_NO_CONTENT)
async def anular(factura_id: int, admin: Admin, db: Db) -> None:
    await servicio.anular(db, factura_id, admin)
