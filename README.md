# COMPUCEL web

Versión web del sistema de taller (recibos de reparación, facturas, inventario, pedidos)
para usar desde iPhone, iPad o PC. Es independiente de la APK Android: tiene su propia
base de datos y varios usuarios (administrador y empleados).

| Capa | Tecnología |
|---|---|
| Base de datos | PostgreSQL (Neon en producción, Docker en local) |
| Backend | FastAPI + SQLAlchemy 2 (async) + Alembic |
| Frontend | React + Vite + TypeScript + Tailwind + TanStack Query |
| Sesión | JWT en cookie httpOnly, mismo dominio que la API |

## Estructura

```
backend/
  app/
    core/       configuración, BD, seguridad, dependencies
    models/     tablas (usuarios, ajustes, productos, movimientos, recibos, facturas, pedidos)
    schemas/    validación de entrada/salida
    services/   lógica de negocio
    routers/    endpoints /api/...
    cli.py      comandos de administración
  alembic/      migraciones
  tests/        pytest (usa SQLite, no necesita Docker)
frontend/
  src/
    api/        cliente HTTP y tipos
    auth/       sesión
    componentes/
    paginas/
docker-compose.yml   Postgres local
Dockerfile           imagen de producción (API + web en un solo servicio)
```

## Desarrollo local

Requisitos: Python 3.12, Node 22 y Docker Desktop abierto.

**1. Base de datos**

```powershell
docker compose up -d db
```

**2. Backend** (en `backend/`)

```powershell
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"
copy .env.example .env
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli crear-admin --usuario jefe --nombre "Nombre del jefe" --negocio "COMPUCEL"
.venv\Scripts\uvicorn app.main:app --reload
```

Edita `SECRET_KEY` en `.env` antes de usarlo en serio. La documentación de la API queda en
http://localhost:8000/api/docs.

**3. Frontend** (en `frontend/`)

```powershell
npm install
npm run dev
```

Abre http://localhost:5173. Vite redirige `/api` al backend, así que la cookie de sesión
funciona igual que en producción.

**Tests del backend**

```powershell
.venv\Scripts\python -m pytest
.venv\Scripts\ruff check .
```

## Usuarios y roles

- **Administrador**: todo, incluidos usuarios, ajustes del negocio, costos e ingresos.
- **Empleado**: operación diaria (recibos, facturas, inventario).
- Los usuarios no se borran, se desactivan (siguen apareciendo en el historial).
- Cambiar o restablecer una clave cierra las sesiones abiertas de ese usuario.
- Tras 8 intentos fallidos, ese usuario queda bloqueado 15 minutos (o hasta que el admin le
  restablezca la clave).
- ¿Se perdió la clave del admin? `python -m app.cli crear-admin --usuario jefe --nombre "..."`
  con el mismo usuario le pone una clave nueva.

## Inventario

- El stock solo cambia con entradas y salidas; cada una queda en **Movimientos** con quién la hizo.
- Una salida nunca deja el stock negativo, aunque dos personas vendan la última unidad a la vez
  (el descuento es un `UPDATE` condicional en la base).
- No puede haber dos productos activos con el mismo nombre (sin importar mayúsculas) ni con el
  mismo código de barras. Los archivados no cuentan.
- Los empleados ven precios de venta pero no costos ni el valor del inventario; pueden crear
  productos y registrar entradas/salidas, pero no editar ni archivar.
- Códigos de barras: con lectores USB/Bluetooth (escriben como un teclado) en el buscador o en el
  campo de código, o con la cámara (botón «Escanear»). La cámara exige HTTPS o `localhost`: desde
  otro dispositivo de la red local por `http://192.168...` no abre.

## Recibos y facturas

- Un recibo por equipo; varios equipos que llegan juntos comparten fecha de registro y cliente.
- Estados: Sin arreglar → Arreglado → Entregado (cobrando con factura, o sin cobrar: garantía).
- Cobrar un recibo: si se usaron repuestos del inventario se cobran solo los repuestos; si no,
  el servicio. Se descuenta el abono. Dos personas no pueden cobrar el mismo recibo.
- Toda venta descuenta stock en una sola transacción: si un producto no alcanza, no se guarda nada.
- Editar una factura (solo admin) aplica solo la diferencia de cantidades; anularla devuelve el
  stock y, si era un cobro, el recibo vuelve a «Arreglado». Eliminar recibos: solo admin.
- Cada línea de factura guarda nombre y costo del producto al momento de la venta.
- Los clientes se sugieren a partir de recibos y facturas anteriores (por nombre).

## Migraciones

Cada cambio de tablas necesita una migración (nunca borrar y recrear la base):

```powershell
.venv\Scripts\alembic revision --autogenerate -m "describe el cambio"
# revisar el archivo generado en alembic/versions/ y luego:
.venv\Scripts\alembic upgrade head
```

Autogenerate no detecta índices sobre expresiones (como `lower(nombre)`): esos se escriben a mano.

## Producción (plan gratis) — Fase 5

Un solo servicio sirve la API y la web en el mismo dominio. Así se evitan las cookies de
terceros, que Safari en iPhone bloquea.

- Base de datos: Neon (plan gratis). La URL que da Neon se pega tal cual en `DATABASE_URL`.
- App: Render (servicio web gratis desde el `Dockerfile`), con las variables `DATABASE_URL` y
  `SECRET_KEY`.
- Un monitor gratis (UptimeRobot) consulta `/api/salud` cada 5 minutos para que Render no
  duerma el servicio. Ese endpoint no toca la base de datos, así Neon sí puede dormir cuando
  nadie usa el sistema.

## Fases

1. ✅ Base: estructura, esquema de la base de datos, login, usuarios y ajustes del negocio
2. ✅ Inventario y movimientos de stock, código de barras
3. ✅ Recibos de reparación y facturas (venta y cobro de recibos)
4. Pedidos e inicio con resumen del día
5. Impresión térmica (ESC/POS) y despliegue
