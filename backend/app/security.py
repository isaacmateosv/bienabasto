"""Protecciones para exponer la app a internet (túnel o servidor público)."""
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware

from . import config
from .i18n import t

# Recursos externos permitidos: lector de códigos (ZXing desde jsDelivr, sólo si el
# navegador no trae BarcodeDetector) y búsqueda opcional de productos (Open Food Facts).
CSP = (
    "default-src 'self'; "
    "script-src 'self' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https://images.openfoodfacts.org; "
    "media-src 'self' blob:; "
    "connect-src 'self' https://world.openfoodfacts.org https://cdn.jsdelivr.net; "
    "worker-src 'self'; manifest-src 'self'; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
)


class SecurityHeaders(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        resp = await call_next(request)
        h = resp.headers
        h.setdefault("Content-Security-Policy", CSP)
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Referrer-Policy", "same-origin")
        h.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        if request.url.scheme == "https":
            h.setdefault("Strict-Transport-Security", "max-age=31536000")
        if request.url.path.startswith("/api/"):
            h.setdefault("Cache-Control", "no-store")
        return resp


class RateLimiter:
    """Ventana deslizante en memoria (suficiente para una sola instancia)."""

    def __init__(self):
        self.hits = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key: str, limit: int, window_s: int) -> None:
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and q[0] <= now - window_s:
                q.popleft()
            if len(q) >= limit:
                retry = int(q[0] + window_s - now) + 1
                raise HTTPException(429, t("Demasiados intentos. Intenta de nuevo en {n} min.", n=max(retry // 60, 1)),
                                    headers={"Retry-After": str(retry)})
            q.append(now)

    def reset(self, key: str) -> None:
        with self.lock:
            self.hits.pop(key, None)

    def clear(self) -> None:
        with self.lock:
            self.hits.clear()


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    # Con --proxy-headers / FORWARDED_ALLOW_IPS, uvicorn ya pone aquí la IP real
    return request.client.host if request.client else "?"


def guard_auth(request: Request, email: str) -> None:
    """Limita intentos por IP y por cuenta (lo segundo evita evadirlo cambiando de IP)."""
    window = config.LOGIN_WINDOW_MINUTES * 60
    limiter.check(f"ip:{client_ip(request)}", config.LOGIN_MAX_ATTEMPTS * 3, window)
    limiter.check(f"acct:{email.strip().lower()}", config.LOGIN_MAX_ATTEMPTS, window)
