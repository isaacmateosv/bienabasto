"""Escenarios de mostrador y administración en instalaciones independientes."""
from datetime import date, timedelta

from tests.test_i18n import client, register
from tests.test_production import item


def bakery(scenario):
    c = client("es-EC")
    register(c, scenario + "@example.org", profile="reposteria")
    return c


def test_refuse_overdraw_instead_of_truncating_the_sale():
    c = bakery("overdraw")
    bread = item(c, "Pan", unit="unid.", quantity=2)
    for kind in ("out", "waste"):
        r = c.post(f"/api/items/{bread}/movements", json={"kind": kind, "amount": 5})
        assert r.status_code == 409
    assert c.get("/api/items").json()[0]["quantity"] == 2
    assert len(c.get("/api/movements").json()) == 1


def test_expired_stock_is_not_consumable_and_lots_are_not_interchangeable():
    c = bakery("expired")
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    milk = item(c, "Leche", unit="L", quantity=1, unit_cost=2, track_expiry=True, initial_expires_on=yesterday,
                min_quantity=2, target_quantity=4)
    path = f"/api/items/{milk}"
    c.post(path + "/movements", json={"kind": "in", "amount": 2})
    assert c.post(path + "/movements", json={"kind": "out", "amount": 1}).status_code == 200
    lots = c.get(path + "/batches").json()
    assert [(b["expires_on"], b["quantity"]) for b in lots] == [(yesterday, 1), (None, 1)]
    assert c.get("/api/dashboard").json()["inventory_value"] == 2
    assert c.get("/api/shopping").json()["lines"][0]["stock"] == 1
    for extra in ({"batch_id": lots[0]["id"], "amount": 0.5}, {"amount": 1.5}):
        assert c.post(path + "/movements", json={"kind": "out", **extra}).status_code == 409
    assert c.post(f"/api/batches/{lots[0]['id']}/discard").json()["quantity"] == 1


def test_recipe_outputs_are_made_and_ingredients_are_bought():
    c = bakery("produce")
    flour = item(c, "Harina", unit="g", quantity=1000, min_quantity=200, target_quantity=1000)
    bread = item(c, "Pan", unit="unid.", quantity=3, min_quantity=2, target_quantity=6, pack_size=12)
    recipe = {"output_quantity": 3, "ingredients": [{"item_id": flour, "quantity": 250}]}
    assert c.put(f"/api/recipes/{bread}", json=recipe).status_code == 200
    c.post(f"/api/items/{bread}/movements", json={"kind": "out", "amount": 1})
    assert c.get("/api/shopping").json()["lines"] == []
    row = c.get("/api/dashboard").json()["attention"][0]
    assert row["status"]["suggested_batches"] == 2
    assert c.post("/api/shopping/lines", json={"item_id": bread, "quantity": 4}).status_code == 200
    assert c.get("/api/shopping").json()["lines"][0]["quantity"] == 4


def test_old_form_does_not_undo_a_sale():
    c = bakery("conflict")
    bread = item(c, "Pan", quantity=10)
    path = f"/api/items/{bread}"
    old = c.get("/api/items").json()[0]
    c.post(path + "/movements", json={"kind": "out", "amount": 2})
    assert c.put(path, json={**old, "name": "Pan dulce"}).status_code == 409
    assert c.post(path + "/movements", json={"kind": "adjust", "amount": 9, "expected_quantity": 10}).status_code == 409
    assert c.get("/api/items").json()[0]["quantity"] == 8


def test_import_and_count_roll_back_on_bad_row():
    c = bakery("import")
    bread = item(c, "Pan", quantity=5)
    counts = [{"item_id": bread, "quantity": 7}, {"item_id": bread, "quantity": -2}]
    assert c.post("/api/count", json={"counts": counts}).status_code in (400, 422)
    for bad in ["-3", "abc", "NaN", "0.00001"]:
        rows = "name,quantity,category\nPan,8,Prueba\nDonas," + bad
        assert c.post("/api/items/import", json={"csv": rows}).status_code == 400
    assert [(i["name"], i["quantity"]) for i in c.get("/api/items").json()] == [("Pan", 5)]
    assert "Prueba" not in [i["name"] for i in c.get("/api/categories").json()]
    assert len(c.get("/api/movements").json()) == 1


def test_sale_is_separate_from_consumption_and_does_not_reuse_ingredients():
    c = bakery("sales")
    flour = item(c, "Harina", unit="g", quantity=500)
    bread = item(c, "Pan", unit="unid.", quantity=3, code="123456")
    recipe = {"output_quantity": 3, "ingredients": [{"item_id": flour, "quantity": 250}]}
    assert c.put(f"/api/recipes/{bread}", json=recipe).status_code == 200
    sale = {"kind": "sale", "amount": 2, "expected_quantity": 3}
    assert c.post(f"/api/items/{bread}/movements", json=sale).json()["quantity"] == 1
    assert c.post(f"/api/items/{bread}/movements", json=sale, headers={"X-Lang": "en"}).status_code == 409
    assert c.get("/api/items/by-code/123456").json()["status"]["usable_qty"] == 1
    assert c.get("/api/movements").json()[0]["kind"] == "sale"
    assert next(i for i in c.get("/api/items").json() if i["id"] == flour)["quantity"] == 500


def test_expiration_uses_business_date(monkeypatch):
    from datetime import datetime, timezone

    from app import logic

    c = bakery("localtime")
    monkeypatch.setattr(logic, "now", lambda: datetime(2026, 5, 11, 2, tzinfo=timezone.utc))
    assert c.put("/api/workspace", json={"time_zone": "America/Guayaquil"}).status_code == 200
    milk = item(c, "Leche", unit="L", quantity=1, track_expiry=True, initial_expires_on="2026-05-10")
    assert c.get(f"/api/items/{milk}/batches").json()[0]["days"] == 0
    assert c.get("/api/items").json()[0]["status"]["usable_qty"] == 1
    assert c.put("/api/workspace", json={"time_zone": "Invalid/Zone"}).status_code == 400
    assert c.put("/api/workspace", json={"time_zone": "UTC"}).status_code == 200
    assert c.get("/api/items").json()[0]["status"]["usable_qty"] == 0


def test_unavailable_database_fails_health(monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy.exc import SQLAlchemyError

    from app.main import app, get_db

    class Down:
        def exec(self, query):
            raise SQLAlchemyError()

    with TestClient(app) as c:
        monkeypatch.setitem(app.dependency_overrides, get_db, Down)
        assert c.get("/api/health").status_code == 503


def test_incomplete_purchase_rolls_back(monkeypatch):
    from fastapi import HTTPException

    from app import logic

    c = bakery("purchase")
    for name in ["Huevos", "Azúcar"]:
        item(c, name, quantity=1, min_quantity=2, target_quantity=4)
    for line in c.get("/api/shopping").json()["lines"]:
        c.patch(f"/api/shopping/lines/{line['id']}", json={"checked": True})
    calls = []
    original = logic.apply_movement

    def simulate_failure(*args, **kwargs):
        calls.append(True)
        if len(calls) == 2:
            raise HTTPException(503, "interrupción")
        return original(*args, **kwargs)

    monkeypatch.setattr(logic, "apply_movement", simulate_failure)
    assert c.post("/api/shopping/complete").status_code == 503
    assert [i["quantity"] for i in c.get("/api/items").json()] == [1, 1]
    assert c.post("/api/shopping/complete").status_code == 200
    assert [i["quantity"] for i in c.get("/api/items").json()] == [4, 4]
    assert c.post("/api/shopping/complete").status_code == 400


def test_suspending_staff_revokes_access_and_preserves_movements():
    c = bakery("owner")
    assert c.put("/api/workspace", json={"webhook_url": "https://example.org/hook"}).status_code == 200
    code = c.get("/api/me").json()["workspace"]["join_code"]
    staff = client("en")
    details = register(staff, "staff@example.org", join_code=code)
    assert not details["workspace"]["webhook_url"]
    stock = item(staff, "Azúcar", unit="g", quantity=900)
    path = f"/api/members/{details['user']['id']}/access"
    assert staff.put(path, json={"active": False}).status_code == 403
    assert bakery("different").put(path, json={"active": False}).status_code == 404
    assert c.put(path, json={"active": False}).status_code == 200
    assert staff.get("/api/items").status_code == 401
    assert c.get("/api/me").json()["workspace"]["join_code"] != code
    assert c.get("/api/movements").json()[0]["item_id"] == stock
    login = {"email": "staff@example.org", "password": "secret123"}
    assert staff.post("/api/auth/login", json=login).status_code == 401
    assert c.put(path, json={"active": True}).status_code == 200
    assert staff.post("/api/auth/login", json=login).status_code == 200
