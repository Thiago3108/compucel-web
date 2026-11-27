from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import Admin, Db, UsuarioActual
from app.models import Producto, Rol, Usuario
from app.schemas.comun import Pagina
from app.schemas.inventario import (
    MovimientoCrear,
    MovimientoRegistrado,
    ProductoCrear,
    ProductoEditar,
    ProductoOut,
    ResumenInventario,
)
from app.services import inventario as servicio
from app.services.inventario import FiltroProductos

router = APIRouter(prefix="/productos", tags=["inventario"])


def salida(producto: Producto, usuario: Usuario) -> ProductoOut:
    """Los empleados no ven el costo."""
    datos = ProductoOut.model_validate(producto)
    if usuario.rol != Rol.ADMIN:
        datos.costo = None
    return datos


# Las rutas fijas van antes de /{producto_id}.


@router.get("", response_model=Pagina[ProductoOut])
async def listar(
    usuario: UsuarioActual,
    db: Db,
    q: str = Query("", max_length=100),
    filtro: FiltroProductos = "activos",
    offset: int = Query(0, ge=0),
    limite: int = Query(50, ge=1, le=100),
) -> Pagina[ProductoOut]:
    if filtro == "archivados" and usuario.rol != Rol.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo el administrador ve los archivados")
    productos, total = await servicio.listar(db, q, filtro, offset, limite)
    return Pagina(items=[salida(p, usuario) for p in productos], total=total)


@router.get("/resumen", response_model=ResumenInventario)
async def resumen(usuario: UsuarioActual, db: Db) -> ResumenInventario:
    return await servicio.resumen(db, incluir_costo=usuario.rol == Rol.ADMIN)


@router.get("/codigo/{codigo}", response_model=ProductoOut)
async def por_codigo(codigo: str, usuario: UsuarioActual, db: Db) -> ProductoOut:
    return salida(await servicio.por_codigo(db, codigo), usuario)


@router.post("", response_model=ProductoOut, status_code=status.HTTP_201_CREATED)
async def crear(datos: ProductoCrear, usuario: UsuarioActual, db: Db) -> ProductoOut:
    return salida(await servicio.crear(db, datos, usuario), usuario)


@router.get("/{producto_id}", response_model=ProductoOut)
async def obtener(producto_id: int, usuario: UsuarioActual, db: Db) -> ProductoOut:
    return salida(await servicio.obtener(db, producto_id), usuario)


@router.patch("/{producto_id}", response_model=ProductoOut)
async def editar(producto_id: int, datos: ProductoEditar, admin: Admin, db: Db) -> ProductoOut:
    return salida(await servicio.editar(db, producto_id, datos), admin)


@router.post("/{producto_id}/archivar", response_model=ProductoOut)
async def archivar(producto_id: int, admin: Admin, db: Db) -> ProductoOut:
    return salida(await servicio.archivar(db, producto_id), admin)


@router.post("/{producto_id}/restaurar", response_model=ProductoOut)
async def restaurar(producto_id: int, admin: Admin, db: Db) -> ProductoOut:
    return salida(await servicio.restaurar(db, producto_id), admin)


@router.post(
    "/{producto_id}/movimientos",
    response_model=MovimientoRegistrado,
    status_code=status.HTTP_201_CREATED,
)
async def registrar_movimiento(
    producto_id: int, datos: MovimientoCrear, usuario: UsuarioActual, db: Db
) -> MovimientoRegistrado:
    movimiento, producto = await servicio.registrar_movimiento(db, producto_id, datos, usuario)
    return MovimientoRegistrado(
        movimiento=servicio.a_salida(movimiento, producto.nombre, usuario.nombre),
        producto=salida(producto, usuario),
    )
