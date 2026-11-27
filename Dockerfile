# Imagen de producción: un solo servicio que sirve la API y la web en el mismo dominio.

# --- 1. Build del frontend ---
FROM node:22-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- 2. API + archivos estáticos ---
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ENTORNO=produccion \
    COOKIE_SECURE=true \
    FRONTEND_DIST=/app/frontend_dist
WORKDIR /app
COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install .
COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY --from=frontend /frontend/dist ./frontend_dist

RUN useradd --create-home compucel
USER compucel

# Render/Railway/Fly inyectan PORT. Las migraciones se aplican en cada arranque.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
