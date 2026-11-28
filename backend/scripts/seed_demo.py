"""Carga datos de ejemplo en un servidor (sólo para probar o hacer demos).

  python scripts/seed_demo.py http://localhost:8000

Crea un espacio «Casa demo» con la cuenta demo@example.com / demo-password-123,
artículos bajo mínimo, uno agotado y lotes por vencer. No lo uses en producción.
"""
import json
import sys
import urllib.error
import urllib.request
from datetime import date, timedelta

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
EMAIL, PASSWORD = "demo@example.com", "demo-password-123"
token = None


def call(path, body=None, method=None):
    req = urllib.request.Request(BASE + "/api" + path, method=method or ("POST" if body is not None else "GET"),
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json",
                                          **({"Authorization": f"Bearer {token}"} if token else {})})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"null")


def d(days):
    return (date.today() + timedelta(days=days)).isoformat()


try:
    r = call("/auth/register", {"name": "Demo", "email": EMAIL, "password": PASSWORD,
                                "workspace_name": "Casa demo", "profile": "hogar"})
except urllib.error.HTTPError:
    r = call("/auth/login", {"email": EMAIL, "password": PASSWORD})
token = r["token"]

items = [
    {"name": "Leche", "unit": "L", "quantity": 1, "min_quantity": 2, "target_quantity": 6, "supplier": "Supermercado",
     "unit_cost": 28, "track_expiry": True, "initial_expires_on": d(2), "custom": {"marca": "Lala"}},
    {"name": "Huevo", "unit": "pz", "quantity": 4, "min_quantity": 6, "target_quantity": 30, "pack_size": 12,
     "supplier": "Supermercado", "unit_cost": 3.5, "track_expiry": True, "initial_expires_on": d(10)},
    {"name": "Café", "unit": "g", "quantity": 500, "min_quantity": 100, "target_quantity": 500, "pack_size": 250,
     "supplier": "Cafetería local"},
    {"name": "Detergente", "unit": "L", "quantity": 0, "min_quantity": 1, "target_quantity": 2, "supplier": "Mercado"},
    {"name": "Yogur", "unit": "pz", "quantity": 3, "min_quantity": 1, "target_quantity": 6, "track_expiry": True,
     "initial_expires_on": d(-1)},
    {"name": "Arroz", "unit": "kg", "quantity": 3, "min_quantity": 1, "target_quantity": 3, "supplier": "Supermercado"},
]
existing = {i["name"] for i in call("/items")}
for it in items:
    if it["name"] not in existing:
        call("/items", it)
print(f"Listo: {BASE} · usuario {EMAIL} / {PASSWORD}")
