"""Prueba de migración: sube un archivo SQLite a un servidor (p. ej. con PostgreSQL) desde la API
de restauración y comprueba que los datos y la cuenta funcionan después.

  python scripts/check_migration.py http://localhost:8000 data/bienabasto.db

Usa la cuenta demo (scripts/seed_demo.py) en ambos lados. Solo para CI y pruebas.
"""
import json
import sys
import urllib.request

BASE = sys.argv[1].rstrip("/")
DB_FILE = sys.argv[2]
EMAIL, PASSWORD = "demo@example.com", "demo-password-123"


def call(path, body=None, token=None, raw=None, method=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(BASE + "/api" + path, data=data, method=method or ("POST" if data else "GET"),
                                 headers={"Content-Type": "application/octet-stream" if raw else "application/json",
                                          **({"Authorization": f"Bearer {token}"} if token else {})})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"null")


def login():
    return call("/auth/login", {"email": EMAIL, "password": PASSWORD})["token"]


with open(DB_FILE, "rb") as f:
    summary = call("/admin/restore?confirm=replace", token=login(), raw=f.read())
print("Restaurado:", summary)
token = login()
items = call("/items", token=token)
assert len(items) == summary["items"] > 0, (len(items), summary)
new = call("/items", {"name": "Creado después de migrar", "quantity": 1}, token=token)
assert new["id"] > max(i["id"] for i in items), "la secuencia de ids no quedó al día"
print("OK:", len(items), "artículos; nuevo id", new["id"])
