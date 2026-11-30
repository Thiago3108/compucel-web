# Sistema de taller web (COMPUCEL y CELUMAX)

Versión web del sistema de taller (recibos de reparación, facturas, inventario, pedidos)
para usar desde iPhone, iPad o PC, con varios usuarios (administrador y empleados).

El mismo código sirve a **dos negocios distintos**, cada uno con su propio despliegue, su
propia base de datos y sus propios clientes e inventario: **COMPUCEL** y **CELUMAX** (que antes
usaba la APK Android; sus datos se importan con `importar-apk`, ver «Segundo negocio»). El
nombre, los datos del ticket y la nota legal de cada uno salen de su pantalla de Ajustes.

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

**2. Backend** — todo dentro de la carpeta `backend/` (ahí están `pyproject.toml`, `.env` y `alembic/`)

Solo la primera vez:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"
copy .env.example .env
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli crear-admin --usuario jefe --nombre "Nombre del jefe" --negocio "COMPUCEL"
```

Cada día:

```powershell
cd backend
.venv\Scripts\uvicorn app.main:app --reload
```

Edita `SECRET_KEY` en `.env` antes de usarlo en serio. La documentación de la API queda en
http://localhost:8000/api/docs.

**3. Frontend** — en otra terminal, dentro de `frontend/`

```powershell
cd frontend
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

**Tests del frontend** (tickets e impresión, en `frontend/`): `npm test`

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

## Pedidos e Inicio

- Pedidos (solo admin): lista de lo que hay que pedir; se marca lo que llegó y «Recibir» suma
  el stock, actualiza el costo y crea los productos nuevos (con su precio de venta). Cada
  recepción queda en «Recibidos» con sus productos.
- Inicio: reparaciones (sin arreglar, listas, pasadas de fecha, de hoy) y stock bajo para todos;
  ingresos de 7 días y pedidos solo para el admin, que además puede «Pedir» desde el stock bajo.
- Historial por cliente (`/clientes?nombre=…`): sus recibos y facturas; se abre tocando el nombre
  del cliente en un recibo o una factura.

## Informes (solo admin)

Sección **Informes**, con un periodo común (hoy, 7 días, 30 días, este mes, mes pasado, este año
o fechas a mano) y botón **Excel** (CSV) en cada tabla:

- **Ventas y ganancia:** vendido, ganancia y margen (con el costo guardado al vender; el servicio
  técnico cuenta completo), facturas, ticket promedio, comparación con el periodo anterior y
  gráfico por día, semana o mes. Avisa si se vendieron productos sin costo registrado.
- **Productos:** los más vendidos (por unidades, ingresos o ganancia) y los **estancados**: con
  stock y sin ninguna venta ni uso en 30, 60 o 90 días, con la plata quieta (stock × costo).
- **Reparaciones:** recibidos, arreglados, entregados (con y sin cobro), tiempo promedio de
  reparación, % listos a tiempo y equipos arreglados sin recoger hace más de 30 días.
- **Por empleado:** facturas, vendido, ganancia y equipos recibidos por usuario.
- **Mejores clientes:** los que más compran y más equipos traen.

## Migraciones

Cada cambio de tablas necesita una migración (nunca borrar y recrear la base):

```powershell
.venv\Scripts\alembic revision --autogenerate -m "describe el cambio"
# revisar el archivo generado en alembic/versions/ y luego:
.venv\Scripts\alembic upgrade head
```

Autogenerate no detecta índices sobre expresiones (como `lower(nombre)`): esos se escriben a mano.

## Impresión de tickets

Cada dispositivo configura su impresora en **Impresora** (queda guardada en ese navegador):

| Conexión | Dónde funciona | Para qué impresoras |
|---|---|---|
| Diálogo de impresión | Todos (PC, Android, iPhone/iPad) | Cualquiera instalada en el sistema; AirPrint en iPhone |
| USB o Bluetooth (puerto COM) | Chrome/Edge en PC | Térmicas USB tipo serie y Bluetooth clásicas emparejadas en Windows |
| USB directa | Chrome/Edge | Térmicas USB sin driver instalado |
| Bluetooth LE | Chrome en Android/PC | Térmicas portátiles BLE |

Las tres últimas envían ESC/POS (el lenguaje de casi todas las térmicas) con acentos y ñ en
PC437, igual que la APK. Papel de 58 mm (32 caracteres) o 80 mm (48). Exigen HTTPS. Safari
en iPhone no permite Bluetooth ni USB desde la web: allí solo el diálogo de impresión.

## Publicar gratis (Render + Neon)

Un solo servicio sirve la API y la web en el mismo dominio (así no hay cookies de terceros,
que Safari bloquea). Las migraciones se aplican solas cada vez que arranca.

1. **Subir el código a GitHub** (repositorio privado está bien).
2. **Base de datos en Neon** (neon.tech, plan gratis): crear un proyecto en la región
   *AWS US East (N. Virginia)* y copiar la *connection string* (`postgresql://...?sslmode=require`).
3. **App en Render** (render.com, plan gratis): *New → Blueprint* → elegir el repositorio.
   Render lee `render.yaml`, genera `SECRET_KEY` y pide `DATABASE_URL`: pegar la de Neon.
4. **Crear el administrador** desde este PC contra la base de Neon (en `backend/`):
   ```powershell
   $env:DATABASE_URL = "<la URL de Neon>"
   .venv\Scripts\python -m app.cli crear-admin --usuario jefe --nombre "Nombre" --negocio "COMPUCEL"
   Remove-Item Env:DATABASE_URL
   ```
5. **Que no se duerma**: en UptimeRobot (gratis) crear un monitor HTTP a
   `https://<tu-app>.onrender.com/api/salud` cada 5 minutos. Sin esto, el plan gratis de Render
   apaga el servicio tras unos minutos sin uso y la primera carga tarda ~1 minuto.
6. Abrir la URL en el celular y «Agregar a pantalla de inicio»: queda como app con el nombre
   del negocio.

Los límites de los planes gratis cambian: revisarlos al crear las cuentas.

## Segundo negocio (CELUMAX)

Mismo repositorio, **cuentas propias de CELUMAX** en Neon y Render (el plan gratis de Render da
750 h al mes por cuenta: alcanza para un solo servicio encendido todo el mes).

1. **Neon** (cuenta de CELUMAX): proyecto nuevo, región *AWS US East 1 (N. Virginia)*,
   Postgres 18. Copiar su *connection string*.
2. **Render** (cuenta de CELUMAX): *New → Web Service* → conectar GitHub y elegir **este mismo
   repositorio** → *Language: Docker*, nombre `celumax`, plan *Free*, *Health check path*
   `/api/salud`. Variables de entorno:
   - `DATABASE_URL`: la URL de Neon de CELUMAX
   - `SECRET_KEY`: *Generate* (una distinta a la de COMPUCEL)
   - `ZONA_HORARIA`: `America/Bogota`

   No usar *Blueprint*: `render.yaml` es el de COMPUCEL. Cada `git push` a la rama principal
   actualiza los dos negocios.
3. **Sacar la copia de la APK**: en la APK, Ajustes → copia de seguridad a Drive. Descargar el
   `.zip` más reciente de la carpeta *ApkMobileBackup* de Google Drive. Anotar los datos del
   negocio que muestra la APK en Ajustes (nombre, NIT, nota legal…): no vienen en la copia.
4. **Importar** desde este PC (en `backend/`), apuntando a la base de CELUMAX. Si Render aún no
   terminó su primer despliegue, crear las tablas con `alembic upgrade head` antes:
   ```powershell
   $env:DATABASE_URL = "<URL de Neon de CELUMAX>"
   .venv\Scripts\alembic upgrade head
   .venv\Scripts\python -m app.cli importar-apk --archivo "C:\ruta\backup.zip" --probar
   ```
   El ensayo (`--probar`) muestra cuánto se importa y qué se corrige (nombres o códigos de
   barras repetidos, stock negativo, etc.) sin guardar nada. Si se ve bien:
   ```powershell
   .venv\Scripts\python -m app.cli importar-apk --archivo "C:\ruta\backup.zip"
   .venv\Scripts\python -m app.cli crear-admin --usuario jefe --nombre "Nombre" --negocio "CELUMAX" --ver-clave
   Remove-Item Env:DATABASE_URL
   ```
   Se conservan los números de productos, recibos y facturas de la APK. La base debe estar
   vacía: si se importó mal, crear una base nueva en Neon y repetir.
5. Entrar a la web de CELUMAX → **Ajustes**: llenar los datos del negocio y la nota legal.
6. UptimeRobot: un segundo monitor a `https://<celumax>.onrender.com/api/salud`.
7. Copias de seguridad: agregar los secretos `CELUMAX_DATABASE_URL` y
   `CELUMAX_BACKUP_PASSPHRASE` (ver abajo).
8. Desde ese momento CELUMAX trabaja en la web: dejar de registrar cosas en la APK (lo que se
   haga en ella después de la copia no pasa a la web).

## Copias de seguridad

Neon (plan gratis) solo permite volver a cualquier momento de las **últimas ~6 horas**. Por eso
hay una copia automática diaria: `.github/workflows/copia-de-seguridad.yml`.

- Cada día a las 3:00 a. m. (hora de Colombia) GitHub saca una copia completa de la base,
  la **cifra** (tiene nombres, teléfonos, cédulas y claves de equipos) y la guarda 90 días en
  la pestaña **Actions** del repositorio. Si falla, GitHub avisa por correo.
- Se puede sacar una copia en cualquier momento: Actions → «Copia de seguridad» → **Run workflow**.

**Configurarla (una sola vez)** — en GitHub: Settings → Secrets and variables → Actions →
*New repository secret*:

| Negocio | Secreto | Valor |
|---|---|---|
| COMPUCEL | `NEON_DATABASE_URL` | La URL de conexión de Neon de COMPUCEL (la de su Render) |
| COMPUCEL | `BACKUP_PASSPHRASE` | Una contraseña larga inventada para cifrar sus copias |
| CELUMAX | `CELUMAX_DATABASE_URL` | La URL de conexión de Neon de CELUMAX |
| CELUMAX | `CELUMAX_BACKUP_PASSPHRASE` | Otra contraseña larga, distinta a la de COMPUCEL |

Cada negocio se copia por separado (archivos `compucel_…` y `celumax_…`); uno sin sus secretos
se salta sin error. Guarda cada contraseña fuera de GitHub (gestor de contraseñas o papel en un
lugar seguro): **sin ella sus copias no se pueden abrir**. Después pulsa *Run workflow* una vez
para comprobar que sale en verde.

**Restaurar una copia** (requiere Docker abierto; usar Git Bash, que trae `gpg`):

1. Actions → la ejecución del día que quieres → *Artifacts* → descargar y descomprimir el `.zip`.
2. Descifrar (pide la `BACKUP_PASSPHRASE`):
   ```bash
   gpg --output compucel.dump --decrypt compucel_AAAA-MM-DD_HHMM.dump.gpg
   ```
3. Cargarla en una base **nueva y vacía** (en Neon: *Branches → Create branch* o una base nueva)
   y revisar que esté bien antes de apuntar Render a ella:
   ```bash
   docker run --rm -i postgres:18-alpine pg_restore --no-owner --no-privileges \
     --dbname "<URL de la base nueva>" < compucel.dump
   ```
4. Cambiar `DATABASE_URL` en Render por la URL de esa base. Borrar `compucel.dump` del PC
   cuando termines (es la base sin cifrar).

**Copia manual a tu PC** (además de la automática, sin cifrar; guárdala en un lugar seguro):

```powershell
docker run --rm postgres:18-alpine pg_dump --format=custom "<la URL de Neon>" > copia-compucel.dump
```

## Fases

1. ✅ Base: estructura, esquema de la base de datos, login, usuarios y ajustes del negocio
2. ✅ Inventario y movimientos de stock, código de barras
3. ✅ Recibos de reparación y facturas (venta y cobro de recibos)
4. ✅ Pedidos, Inicio con resumen del día e historial por cliente
5. ✅ Impresión térmica (ESC/POS), PWA y despliegue
