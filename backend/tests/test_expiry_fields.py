"""Campos personalizados por espacio y control de caducidad por lote."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import notify
from app.fields import FieldError, normalize_defs
from app.main import app


def client():
    c = TestClient(app)
    c.__enter__()
    return c


def register(c, email, **kw):
    r = c.post("/api/auth/register", json={"name": "Ana", "email": email, "password": "secreto12", **kw})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return r.json()


def d(days):
    return (date.today() + timedelta(days=days)).isoformat()


# ---------- Campos ----------

def test_normalize_defs_keeps_keys_on_rename():
    defs = normalize_defs([{"label": "Marca"}, {"label": "Conservación", "type": "select", "options": ["Frío", "Frío", ""]}])
    assert [x["key"] for x in defs] == ["marca", "conservacion"]
    assert defs[1]["options"] == ["Frío"]
    renamed = normalize_defs([{**defs[0], "label": "Fabricante"}], defs)
    assert renamed[0]["key"] == "marca" and renamed[0]["label"] == "Fabricante"
    dup = normalize_defs([{"label": "Lote"}, {"label": "lote"}])
    assert [x["key"] for x in dup] == ["lote", "lote_2"]
    for bad in ([{"label": ""}], [{"label": "X", "type": "raro"}], [{"label": "X", "type": "select"}]):
        with pytest.raises(FieldError):
            normalize_defs(bad)


def test_profile_fields_and_typed_validation():
    c = client()
    me = register(c, "rf@x.com", profile="restaurante")
    defs = me["workspace"]["field_defs"]
    assert {"marca", "conservacion", "alergenos"} <= {x["key"] for x in defs}
    assert me["workspace"]["expiry_warning_days"] == 2

    ok = c.post("/api/items", json={"name": "Queso", "custom": {"conservacion": "refrigerado", "nota_libre": "x"}})
    assert ok.status_code == 200, ok.text
    assert ok.json()["custom"] == {"conservacion": "Refrigerado", "nota_libre": "x"}
    bad = c.post("/api/items", json={"name": "Otro", "custom": {"conservacion": "Tibio"}})
    assert bad.status_code == 400 and "Ambiente" in bad.json()["detail"]

    # El dueño agrega campos de otros tipos
    r = c.put("/api/workspace", json={"field_defs": defs + [
        {"label": "Precio venta", "type": "number"}, {"label": "Orgánico", "type": "bool"},
        {"label": "Fecha de apertura", "type": "date"}]})
    assert r.status_code == 200
    it = c.post("/api/items", json={"name": "Café", "custom": {
        "precio_venta": "45,5", "organico": "si", "fecha_de_apertura": "2026-12-01"}}).json()
    assert it["custom"] == {"precio_venta": 45.5, "organico": True, "fecha_de_apertura": "2026-12-01"}
    assert c.post("/api/items", json={"name": "X", "custom": {"precio_venta": "caro"}}).status_code == 400


def test_csv_includes_custom_fields():
    c = client()
    register(c, "csvf@x.com", profile="tienda")
    c.post("/api/items", json={"name": "Playera", "custom": {"marca": "Acme", "precio_de_venta": 199}})
    out = c.get("/api/items/export.csv").text
    header = out.splitlines()[0]
    assert "Marca" in header and "Precio de venta" in header and "Acme" in out
    r = c.post("/api/items/import", json={"csv": "name,Marca,Precio de venta,track_expiry\nGorra,Patito,99,si\n"})
    assert r.json()["created"] == 1
    gorra = [i for i in c.get("/api/items").json() if i["name"] == "Gorra"][0]
    assert gorra["custom"] == {"marca": "Patito", "precio_de_venta": 99.0} and gorra["track_expiry"] is True


def test_apply_profile_merges_fields():
    c = client()
    register(c, "merge@x.com", profile="hogar")
    me = c.post("/api/workspace/apply-profile/restaurante").json()
    labels = [x["label"] for x in me["workspace"]["field_defs"]]
    assert labels.count("Marca") == 1 and "Conservación" in labels


# ---------- Caducidad ----------

def test_batches_fefo_and_waste():
    c = client()
    register(c, "fefo@x.com")
    it = c.post("/api/items", json={"name": "Yogur", "unit": "pz", "quantity": 2, "min_quantity": 1,
                                    "track_expiry": True, "initial_expires_on": d(10)}).json()
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "in", "amount": 3, "expires_on": d(5), "lot": "L-1"})
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "in", "amount": 1})  # sin fecha
    b = c.get(f"/api/items/{it['id']}/batches").json()
    assert [(x["quantity"], x["expires_on"]) for x in b] == [(3, d(5)), (2, d(10)), (1, None)]
    assert b[0]["lot"] == "L-1" and b[0]["days"] == 5

    # Consumir 4: se va primero lo que vence antes (los 3 del día 5 y 1 del día 10)
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "out", "amount": 4})
    b = c.get(f"/api/items/{it['id']}/batches").json()
    assert [(x["quantity"], x["expires_on"]) for x in b] == [(1, d(10)), (1, None)]

    # Desechar un lote: merma que no cuenta como consumo
    r = c.post(f"/api/batches/{b[0]['id']}/discard").json()
    assert r["quantity"] == 1
    mv = c.get(f"/api/movements?item_id={it['id']}").json()[0]
    assert mv["kind"] == "waste" and mv["note"] == "Merma"

    # Un conteo que baja la existencia también descuenta lotes
    c.post("/api/count", json={"counts": [{"item_id": it["id"], "quantity": 0}]})
    assert c.get(f"/api/items/{it['id']}/batches").json() == []


def test_expired_stock_not_usable_and_alerts(monkeypatch):
    notified = []
    real = notify.send_alerts
    monkeypatch.setattr(notify, "send_alerts", lambda ws, alerts: notified.extend(a.kind for a in alerts) or real(ws, alerts))
    c = client()
    register(c, "exp@x.com")
    # 4 L en total: 3 vencidos ayer, 1 vigente que vence en 2 días (aviso a 3 días)
    it = c.post("/api/items", json={"name": "Leche", "unit": "L", "quantity": 1, "min_quantity": 2,
                                    "target_quantity": 6, "track_expiry": True, "initial_expires_on": d(2)}).json()
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "in", "amount": 3, "expires_on": d(-1)})
    st = [i for i in c.get("/api/items").json() if i["id"] == it["id"]][0]["status"]
    assert st["expiry_level"] == "expired" and st["expired_qty"] == 3 and st["usable_qty"] == 1
    assert st["level"] == "low" and "vencido" in st["reason"]
    assert st["suggested"] == 5  # para llegar a 6 útiles
    assert st["next_expiry"] == d(2)

    alerts = {a["kind"]: a for a in c.get("/api/alerts").json()}
    assert set(alerts) == {"low", "expired"}  # dos familias independientes
    assert "vencido" in alerts["expired"]["message"]

    dash = c.get("/api/dashboard").json()
    assert dash["counts"]["expired"] == 1
    assert [(e["quantity"], e["days"]) for e in dash["expiring"]] == [(3, -1), (1, 2)]

    # Al desechar lo vencido, el aviso de caducidad pasa a "por vencer"
    exp_batch = dash["expiring"][0]["batch_id"]
    notified.clear()
    c.post(f"/api/batches/{exp_batch}/discard")
    alerts = {a["kind"]: a for a in c.get("/api/alerts").json()}
    assert "expired" not in alerts and "expiring" in alerts
    assert "vence en 2 días" in alerts["expiring"]["message"]
    assert notified == []  # una mejora actualiza el aviso pero no vuelve a notificar


def test_stock_alert_downgrades_silently(monkeypatch):
    notified = []
    real = notify.send_alerts
    monkeypatch.setattr(notify, "send_alerts", lambda ws, alerts: notified.extend(a.kind for a in alerts) or real(ws, alerts))
    c = client()
    register(c, "down@x.com")
    it = c.post("/api/items", json={"name": "Agua", "quantity": 0, "min_quantity": 3}).json()
    assert notified == ["out"]
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "in", "amount": 2})  # agotado -> bajo mínimo
    assert [a["kind"] for a in c.get("/api/alerts").json()] == ["low"]
    assert notified == ["out"]
    c.post(f"/api/items/{it['id']}/movements", json={"kind": "out", "amount": 2})  # empeora otra vez
    assert notified == ["out", "out"]


def test_shopping_complete_records_expiry():
    c = client()
    register(c, "shopexp@x.com")
    it = c.post("/api/items", json={"name": "Pan", "quantity": 0, "min_quantity": 1, "target_quantity": 2,
                                    "track_expiry": True}).json()
    line = c.get("/api/shopping").json()["lines"][0]
    c.patch(f"/api/shopping/lines/{line['id']}", json={"checked": True, "expires_on": d(4)})
    c.post("/api/shopping/complete")
    b = c.get(f"/api/items/{it['id']}/batches").json()
    assert [(x["quantity"], x["expires_on"]) for x in b] == [(2, d(4))]


def test_enable_tracking_on_existing_stock():
    c = client()
    register(c, "enable@x.com")
    it = c.post("/api/items", json={"name": "Arroz", "unit": "kg", "quantity": 5}).json()
    assert c.get(f"/api/items/{it['id']}/batches").json() == []
    r = c.put(f"/api/items/{it['id']}", json={**it, "track_expiry": True})
    assert r.status_code == 200
    b = c.get(f"/api/items/{it['id']}/batches").json()
    assert [(x["quantity"], x["expires_on"]) for x in b] == [(5, None)]
    # Fijar la fecha del lote "sin fecha"
    c.patch(f"/api/batches/{b[0]['id']}", json={"expires_on": d(1)})
    st = [i for i in c.get("/api/items").json() if i["id"] == it["id"]][0]["status"]
    assert st["expiry_level"] == "expiring"
    # Desactivar el control borra los lotes pero conserva la existencia
    # Guardar la versión vigente de la ficha, sin pisar cambios de otros dispositivos.
    fresh = next(i for i in c.get("/api/items").json() if i["id"] == it["id"])
    assert c.put(f"/api/items/{it['id']}", json={**fresh, "track_expiry": False}).status_code == 200
    assert c.get(f"/api/items/{it['id']}/batches").json() == []
    assert [i for i in c.get("/api/items").json() if i["id"] == it["id"]][0]["quantity"] == 5


def test_batch_isolation():
    a = client()
    register(a, "ba@x.com")
    it = a.post("/api/items", json={"name": "Huevo", "quantity": 6, "track_expiry": True,
                                    "initial_expires_on": d(3)}).json()
    bid = a.get(f"/api/items/{it['id']}/batches").json()[0]["id"]
    o = client()
    register(o, "bo@x.com")
    assert o.post(f"/api/batches/{bid}/discard").status_code == 404
    assert o.patch(f"/api/batches/{bid}", json={"expires_on": d(9)}).status_code == 404
    other = o.post("/api/items", json={"name": "X", "quantity": 1, "track_expiry": True}).json()
    assert o.post(f"/api/items/{other['id']}/movements",
                  json={"kind": "out", "amount": 1, "batch_id": bid}).status_code == 400
