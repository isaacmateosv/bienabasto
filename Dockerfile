# syntax=docker/dockerfile:1.7
# Imagen de producción de BienAbasto (API + interfaz web en un solo proceso).
#   docker build -t bienabasto .
# Multi-arquitectura (lo hace el CI): docker buildx build --platform linux/amd64,linux/arm64 .

ARG PYTHON_VERSION=3.12

# ---------- 1) Dependencias en un entorno virtual aislado ----------
FROM python:${PYTHON_VERSION}-slim AS deps
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
COPY backend/requirements.txt /tmp/requirements.txt
RUN --mount=type=cache,target=/root/.cache/pip \
    python -m venv /opt/venv \
 && /opt/venv/bin/pip install -r /tmp/requirements.txt

# ---------- 2) Imagen final: sólo lo necesario para ejecutar ----------
FROM python:${PYTHON_VERSION}-slim AS runtime

ARG VERSION=0.2.0
ARG REVISION=unknown
LABEL org.opencontainers.image.title="BienAbasto" \
      org.opencontainers.image.description="Inventario y lista de compras automática, agnóstico al giro de negocio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"

ENV PATH="/opt/venv/bin:${PATH}" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_VERSION="${VERSION}" \
    FRONTEND_DIR=/app/frontend \
    BACKUP_DIR=/data/backups \
    BACKUP_KEY_FILE=/data/recovery.key \
    DATABASE_URL=sqlite:////data/bienabasto.db \
    TZ=UTC

# tzdata: para que la caducidad use la fecha de tu zona horaria (variable TZ)
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin app \
 && mkdir -p /data /backups && chown app /data /backups

COPY --from=deps /opt/venv /opt/venv
COPY backend/app /app/backend/app
COPY frontend /app/frontend

WORKDIR /app/backend
USER 10001
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"]

# Un solo proceso a propósito: el límite de intentos y la revisión periódica de avisos
# viven en memoria. Para más carga, escalar verticalmente (es muy liviano).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-server-header"]
