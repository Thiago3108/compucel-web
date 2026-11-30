import mimetypes
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings
from app.routers import (
    ajustes,
    auth,
    clientes,
    facturas,
    informes,
    inicio,
    movimientos,
    pedidos,
    productos,
    recibos,
    usuarios,
)

settings = get_settings()

app = FastAPI(
    title="API del taller",
    version="0.1.0",
    # La documentación interactiva solo en desarrollo.
    docs_url="/api/docs" if settings.ENTORNO == "desarrollo" else None,
    redoc_url=None,
    openapi_url="/api/openapi.json" if settings.ENTORNO == "desarrollo" else None,
)


@app.middleware("http")
async def encabezados_de_seguridad(request: Request, call_next) -> Response:
    respuesta = await call_next(request)
    h = respuesta.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")  # nadie puede meter la app en un iframe ajeno
    h.setdefault("Referrer-Policy", "same-origin")
    # Cámara (escáner) e impresoras: solo esta página, nunca un sitio incrustado.
    h.setdefault("Permissions-Policy", "camera=(self), usb=(self), serial=(self), bluetooth=(self)")
    if settings.ENTORNO == "produccion":
        h.setdefault("Strict-Transport-Security", "max-age=31536000")
    return respuesta


if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

api = APIRouter(prefix="/api")
api.include_router(auth.router)
api.include_router(usuarios.router)
api.include_router(ajustes.router)
api.include_router(productos.router)
api.include_router(movimientos.router)
api.include_router(recibos.router)
api.include_router(facturas.router)
api.include_router(clientes.router)
api.include_router(pedidos.router)
api.include_router(inicio.router)
api.include_router(informes.router)


@api.get("/salud", tags=["sistema"])
async def salud() -> dict[str, bool]:
    """Para el monitor que mantiene despierto el servidor. No toca la base de datos
    (así Neon puede dormirse cuando nadie usa el sistema y no gasta horas gratis)."""
    return {"ok": True}


app.include_router(api)


# --- Frontend (producción) -------------------------------------------------------------
# Servir la web desde el mismo dominio que la API evita las cookies de terceros, que
# Safari (iPhone) bloquea. Se registra al final para que /api tenga prioridad.
# El lector de códigos de barras carga un .wasm; algunas imágenes de Linux no conocen el tipo.
mimetypes.add_type("application/wasm", ".wasm")
_dist = Path(settings.FRONTEND_DIST).resolve() if settings.FRONTEND_DIST else None
if _dist and (_dist / "index.html").is_file():
    if (_dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=_dist / "assets"), name="assets")

    @app.get("/{ruta:path}", include_in_schema=False)
    async def spa(ruta: str) -> FileResponse:
        if ruta.startswith("api/"):
            raise HTTPException(404, "No encontrado")
        archivo = (_dist / ruta).resolve()
        if ruta and archivo.is_file() and archivo.is_relative_to(_dist):
            return FileResponse(archivo)
        # Cualquier otra ruta la resuelve React Router.
        return FileResponse(_dist / "index.html", headers={"Cache-Control": "no-cache"})
