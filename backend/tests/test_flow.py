from datetime import timedelta

from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import Session, select  # noqa: E402

from app.db import engine  # noqa: E402
from app.logic import suggest_qty  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Movement, utc  # noqa: E402


def client():
    c = TestClient(app)
    c.__enter__()
    return c


def register(c, email, **kw):
    r = c.post("/api/auth/register", json={"name": "Ana", "email": email, "password": "secreto1", **kw})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return r.json()


def test_suggest_qty():
    assert suggest_qty(4, 6, 30, 12) == 24  # 26 faltantes -> 2 docenas (no 3)
    assert suggest_qty(2, 4, 12, 4) == 12  # 10 faltantes -> 2.5 -> 3 paquetes
    assert suggest_qty(5, 6, 6, 12) == 12  # al menos un empaque
    assert suggest_qty(0, 10, 0, 4) == 12  # sin objetivo: superar el mínimo


def test_profile_customizes_terms():
    c = client()
    me = register(c, "rest@x.com", workspace_name="Cocina", profile="restaurante")
    assert me["workspace"]["terms"]["item"] == "Insumo"
    assert me["workspace"]["name"] == "Cocina" and me["workspace"]["coverage_days"] == 3
    assert me["workspace"]["join_code"]
    cats = [x["name"] for x in c.get("/api/categories").json()]
    assert "Proteínas" in cats


def test_low_stock_generates_list_and_purchase_restocks():
    c = client()
    register(c, "casa@x.com", workspace_name="Casa", profile="hogar")
    r = c.post("/api/items", json={"name": "Leche", "unit": "L", "quantity": 6,
                                   "min_quantity": 2, "target_quantity": 6, "pack_size": 1})
    leche = r.json()
    assert leche["status"]["level"] == "ok"
    assert c.get("/api/shopping").json()["lines"] == []

    # Consumir hasta el mínimo -> entra a la lista automáticamente con lo que falta
    r = c.post(f"/api/items/{leche['id']}/movements", json={"kind": "out", "amount": 4})
    assert r.json()["status"]["level"] == "low"
    lines = c.get("/api/shopping").json()["lines"]
    assert len(lines) == 1 and lines[0]["quantity"] == 4

    alerts = c.get("/api/alerts").json()
    assert len(alerts) == 1 and alerts[0]["kind"] == "low"

    # Comprar: palomear y finalizar -> inventario sube, lista se vacía, aviso se resuelve
    c.patch(f"/api/shopping/lines/{lines[0]['id']}", json={"checked": True})
    r = c.post("/api/shopping/complete")
    assert r.status_code == 200 and r.json()["lines"] == []
    items = c.get("/api/items").json()
    assert items[0]["quantity"] == 6
    assert c.get("/api/alerts").json() == []
    assert len(c.get("/api/shopping/history").json()) == 1


def test_pack_size_and_manual_lines_survive_sync():
    c = client()
    register(c, "pack@x.com")
    it = c.post("/api/items", json={"name": "Huevo", "quantity": 3, "min_quantity": 6,
                                    "target_quantity": 30, "pack_size": 12}).json()
    lines = c.get("/api/shopping").json()["lines"]
    assert lines[0]["quantity"] == 24  # faltan 27 -> 2 paquetes de 12 (27 > mínimo 6)
    c.patch(f"/api/shopping/lines/{lines[0]['id']}", json={"quantity": 12})
    c.post("/api/shopping/lines", json={"label": "Pilas AA", "quantity": 4})
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "out", "amount": 1})
    lines = {l["name"]: l for l in c.get("/api/shopping").json()["lines"]}
    assert lines["Huevo"]["quantity"] == 12  # edición del usuario respetada
    assert "Pilas AA" in lines
    # Descartar una línea automática la oculta
    c.delete(f"/api/shopping/lines/{lines['Huevo']['id']}")
    names = [l["name"] for l in c.get("/api/shopping").json()["lines"]]
    assert names == ["Pilas AA"]


def test_forecast_from_consumption():
    c = client()
    register(c, "fc@x.com")  # cobertura por defecto: 7 días
    it = c.post("/api/items", json={"name": "Café", "unit": "g", "quantity": 1000,
                                    "min_quantity": 0}).json()
    # Simular 10 días de consumo de 100 g/día
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "out", "amount": 400})
    with Session(engine) as db:
        mv = db.exec(select(Movement).where(Movement.item_id == it["id"], Movement.kind == "out")).first()
        mv.created_at = utc(mv.created_at) - timedelta(days=4)
        db.add(mv)
        db.commit()
    st = [i for i in c.get("/api/items").json() if i["id"] == it["id"]][0]["status"]
    assert abs(st["daily_rate"] - 100) < 1
    assert st["level"] == "forecast"  # 600 g / 100 g/día = 6 días <= 7
    assert st["suggested"] >= 100  # cubrir los 7 días: 700 - 600


def test_count_join_and_isolation():
    c = client()
    me = register(c, "own@x.com", workspace_name="Tienda", profile="tienda")
    code = me["workspace"]["join_code"]
    it = c.post("/api/items", json={"name": "Jabón", "quantity": 10, "min_quantity": 3}).json()
    c.post("/api/count", json={"counts": [{"item_id": it["id"], "quantity": 2}]})
    assert c.get("/api/items").json()[0]["status"]["level"] == "low"

    m = client()
    register(m, "mem@x.com", join_code=code)
    assert [i["name"] for i in m.get("/api/items").json()] == ["Jabón"]
    assert m.put("/api/workspace", json={"name": "x"}).status_code == 403

    other = client()
    register(other, "other@x.com")
    assert other.get("/api/items").json() == []
    assert other.post(f"/api/items/{it['id']}/movements", json={"kind": "in", "amount": 1}).status_code == 404


def test_csv_roundtrip():
    c = client()
    register(c, "csv@x.com")
    csv_text = "name,category,unit,quantity,min_quantity,pack_size\nArroz,Granos,kg,1,2,1\nAzúcar,Granos,kg,5,1,1\n"
    r = c.post("/api/items/import", json={"csv": csv_text})
    assert r.json() == {"created": 2, "updated": 0}
    out = c.get("/api/items/export.csv").text
    assert "Arroz" in out and "Granos" in out
    assert any(l["name"] == "Arroz" for l in c.get("/api/shopping").json()["lines"])
