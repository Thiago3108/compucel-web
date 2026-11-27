from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.core.deps import Admin, Db, UsuarioActual
from app.models import AjustesNegocio
from app.schemas.ajustes import AjustesIn, AjustesOut
from app.services.ajustes import obtener_ajustes

router = APIRouter(prefix="/ajustes", tags=["ajustes"])


@router.get("/publico")
async def publico(db: Db) -> dict[str, str]:
    """Solo el nombre del negocio, sin sesión: lo muestra la pantalla de inicio de sesión."""
    return {"nombre": (await obtener_ajustes(db)).nombre}


# Todos los usuarios los leen: hacen falta para imprimir tickets.
@router.get("", response_model=AjustesOut)
async def leer(_: UsuarioActual, db: Db) -> AjustesNegocio:
    return await obtener_ajustes(db)


@router.put("", response_model=AjustesOut)
async def guardar(datos: AjustesIn, _: Admin, db: Db) -> AjustesNegocio:
    ajustes = await obtener_ajustes(db)
    for campo, valor in datos.model_dump().items():
        setattr(ajustes, campo, valor)
    await db.commit()
    return ajustes


@router.get("/manifest.webmanifest", include_in_schema=False)
async def manifiesto(db: Db) -> JSONResponse:
    """Manifiesto de la PWA con el nombre del negocio: así se instala en el celular o el PC
    («Agregar a pantalla de inicio») con su nombre e ícono."""
    nombre = (await obtener_ajustes(db)).nombre or "Taller"
    return JSONResponse(
        {
            "name": nombre,
            "short_name": nombre[:12],
            "description": "Recibos, facturas e inventario del taller",
            "lang": "es",
            "start_url": "/",
            "scope": "/",
            "display": "standalone",
            "background_color": "#f1f5f9",
            "theme_color": "#1e5bd8",
            "icons": [
                {"src": "/icono-192.png", "sizes": "192x192", "type": "image/png"},
                {"src": "/icono-512.png", "sizes": "512x512", "type": "image/png"},
                {
                    "src": "/icono-maskable-512.png",
                    "sizes": "512x512",
                    "type": "image/png",
                    "purpose": "maskable",
                },
            ],
        },
        media_type="application/manifest+json",
        headers={"Cache-Control": "no-cache"},
    )
