"""Idiomas: la API responde en el idioma pedido y cada persona recibe avisos en el suyo."""
import pytest
from fastapi.testclient import TestClient

from app import config, notify
from app.main import app


def client(lang=None):
    c = TestClient(app)
    c.__enter__()
    if lang:
        c.headers["X-Lang"] = lang
    return c


def register(c, email, **kw):
    r = c.post("/api/auth/register", json={"name": "Ann", "email": email, "password": "secret123", **kw})
    assert r.status_code == 200, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return r.json()


def test_errors_follow_request_language():
    assert client("en").post("/api/auth/login", json={"email": "x@x.com", "password": "nope"}).json()["detail"] == \
        "Incorrect email or password"
    assert client("es").post("/api/auth/login", json={"email": "x@x.com", "password": "nope"}).json()["detail"] == \
        "Correo o contraseña incorrectos"
    # Sin X-Lang se usa Accept-Language
    r = client().post("/api/auth/login", json={"email": "x@x.com", "password": "nope"},
                      headers={"Accept-Language": "en-US,en;q=0.9"})
    assert r.json()["detail"] == "Incorrect email or password"
    assert r.headers["content-language"] == "en"


def test_english_workspace_template_and_statuses():
    c = client("en")
    me = register(c, "en1@x.com", workspace_name="Bakery", profile="restaurante")
    assert me["user"]["lang"] == "en"
    assert me["workspace"]["lang"] == "en"
    assert me["workspace"]["terms"]["item"] == "Ingredient"
    assert "Walk-in cooler" in [loc["name"] for loc in c.get("/api/locations").json()]
    assert {"brand", "storage", "allergens"} <= {f["key"] for f in me["workspace"]["field_defs"]}
    assert c.get("/api/profiles").json()["hogar"]["label"] == "Home"

    it = c.post("/api/items", json={"name": "Flour", "unit": "kg", "quantity": 1, "min_quantity": 5}).json()
    assert it["status"]["reason"] == "Below minimum (5 kg)"
    alert = c.get("/api/alerts").json()[0]
    assert alert["message"].startswith("Flour: Below minimum (5 kg). Suggested:")
    bad = c.post("/api/items", json={"name": "X", "custom": {"storage": "Warm"}})
    assert bad.json()["detail"] == "“Storage” must be one of: Ambient, Refrigerated, Frozen"


def test_terms_translate_unless_customized():
    es = client("es")
    me = register(es, "mix@x.com", profile="tienda")
    assert me["workspace"]["terms"]["items"] == "Productos"
    # Personaliza un término; el resto queda con el valor predeterminado
    terms = dict(me["workspace"]["terms"], supplier="Mayorista")
    es.put("/api/workspace", json={"terms": terms})
    en = client("en")
    en.headers["Authorization"] = es.headers["Authorization"]
    t = en.get("/api/me").json()["workspace"]["terms"]
    assert t["items"] == "Products"        # predeterminado -> traducido
    assert t["supplier"] == "Mayorista"    # personalizado -> se respeta


def test_switching_language_and_localized_alerts():
    c = client("es")
    register(c, "sw@x.com")
    c.post("/api/items", json={"name": "Leche", "unit": "L", "quantity": 0, "min_quantity": 2})
    assert c.get("/api/alerts").json()[0]["message"].startswith("Leche: Agotado")
    r = c.put("/api/me", json={"lang": "en"})
    assert r.json()["user"]["lang"] == "en"
    c.headers["X-Lang"] = "en"
    assert c.get("/api/alerts").json()[0]["message"].startswith("Leche: Out of stock")


@pytest.mark.parametrize(
    ("language", "label", "location", "category", "piece", "reason"),
    [
        ("es-EC", "Repostería / Pastelería", "Refrigeradora", "Harinas y almidones",
         "unid.", "Bajo el mínimo (0,5 kg)"),
        ("en", "Baking / Pastry", "Refrigerator", "Flours and starches",
         "pcs", "Below minimum (0.5 kg)"),
    ],
)
def test_baking_workspace_purchases_by_weight_and_count(language, label, location, category, piece, reason):
    c = client(language)
    assert c.get("/api/profiles").json()["reposteria"]["label"] == label
    ws = register(c, f"baking-{language}@x.com", profile="reposteria")["workspace"]
    assert {"g", "kg", piece} <= set(ws["units"])
    assert location in {row["name"] for row in c.get("/api/locations").json()}
    assert category in {row["name"] for row in c.get("/api/categories").json()}
    examples = [
        ({"name": "Harina", "unit": "g", "quantity": 750, "min_quantity": 300,
          "target_quantity": 1000, "pack_size": 500}, 500, 250, 1000, 1250),
        ({"name": "Chocolate", "unit": "kg", "quantity": 0.75, "min_quantity": 0.5,
          "target_quantity": 1, "pack_size": 0.25}, 0.5, 0.25, 0.75, 1),
        ({"name": "Huevos", "unit": piece, "quantity": 12, "min_quantity": 6,
          "target_quantity": 24, "pack_size": 12}, 2, 10, None, 10),
    ]
    expected_stock, expected_lines = {}, {}
    for data, amount, remaining, to_buy, final in examples:
        created = c.post("/api/items", json=data)
        assert created.status_code == 200, created.text
        item_id = created.json()["id"]
        used = c.post(f"/api/items/{item_id}/movements", json={"kind": "out", "amount": amount}).json()
        assert used["quantity"] == remaining
        if data["unit"] == "kg":
            assert used["status"]["reason"] == reason
        if to_buy is not None:
            expected_lines[item_id] = (to_buy, data["unit"])
        expected_stock[item_id] = final

    lines = c.get("/api/shopping").json()["lines"]
    assert {line["item_id"]: (line["quantity"], line["unit"]) for line in lines} == expected_lines
    for line in lines:
        assert c.patch(f"/api/shopping/lines/{line['id']}", json={"checked": True}).status_code == 200
    assert c.post("/api/shopping/complete").status_code == 200
    assert {item["id"]: item["quantity"] for item in c.get("/api/items").json()} == expected_stock


def test_apply_baking_template_preserves_custom_workspace_settings():
    c = client("es-EC")
    register(c, "custom-baking@x.com", profile="generico")
    assert c.put("/api/workspace", json={
        "terms": {"item": "Producto", "supplier": "Distribuidor"},
        "units": ["docena"],
        "expiry_warning_days": 8,
        "field_defs": [{"label": "Calibre", "type": "number"}],
    }).status_code == 200
    custom_category = c.post("/api/categories", json={"name": "Chocolate y coberturas"}).json()
    c.headers["X-Lang"] = "en"
    for _ in range(2):
        response = c.post("/api/workspace/apply-profile/reposteria")
        assert response.status_code == 200, response.text
        ws = response.json()["workspace"]
        assert ws["terms"]["item"] == "Producto"
        assert ws["terms"]["items"] == "Supplies"
        assert ws["terms"]["supplier"] == "Distribuidor"
        assert {"docena", "g", "unid."} <= set(ws["units"])
        assert ws["expiry_warning_days"] == 8
        assert {f["label"] for f in ws["field_defs"]} == {"Calibre", "Marca", "Alérgenos", "Conservación"}
    assert [row["id"] for row in c.get("/api/categories").json()
            if row["name"] == custom_category["name"]] == [custom_category["id"]]
    locations = [row["name"] for row in c.get("/api/locations").json()]
    assert locations.count("Refrigeradora") == 1
    assert "Principal" in locations


def test_notifications_in_each_recipients_language(monkeypatch):
    sent = []
    monkeypatch.setattr(config, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(config, "SMTP_FROM", "app@test")
    monkeypatch.setattr(notify, "_safe_email", lambda to, subject, text, html=None: sent.append((to, subject, text)))
    es = client("es")
    me = register(es, "owner-es@x.com", workspace_name="Casa")
    en = client("en")
    register(en, "member-en@x.com", join_code=me["workspace"]["join_code"])
    es.post("/api/items", json={"name": "Pan", "quantity": 0, "min_quantity": 1})
    by_to = {tuple(to): (subject, text) for to, subject, text in sent}
    assert by_to[("owner-es@x.com",)][0] == "Casa: hay que reabastecer"
    assert "Agotado" in by_to[("owner-es@x.com",)][1]
    assert by_to[("member-en@x.com",)][0] == "Casa: time to restock"
    assert "Out of stock" in by_to[("member-en@x.com",)][1]
