from datetime import date, timedelta

from tests.test_i18n import client, register


def item(c, name, **fields):
    response = c.post("/api/items", json={"name": name, **fields})
    assert response.status_code == 200, response.text
    return response.json()["id"]


def produce(c, product, preview, **extra):
    return c.post(f"/api/recipes/{product}/produce", json={
        "batches": preview["batches"], "revision": preview["revision"], "request_id": "a" * 32, **extra,
    })


def test_production_mixed_units_expiry_shopping_and_retries():
    c = client("es-EC")
    register(c, "production@x.com")
    flour = item(c, "Harina", quantity=1000, unit="g", min_quantity=300, target_quantity=1000, pack_size=500)
    milk = item(c, "Leche", quantity=1, unit="L", track_expiry=True,
                initial_expires_on=(date.today() - timedelta(days=1)).isoformat())
    eggs = item(c, "Huevos", quantity=6, unit="pcs")
    product = item(c, "Donas", unit="pcs", track_expiry=True)
    route = f"/api/recipes/{product}"
    recipe = {"output_quantity": 8, "ingredients": [
        {"item_id": flour, "quantity": 250}, {"item_id": milk, "quantity": "0.125"},
        {"item_id": eggs, "quantity": 2},
    ]}
    assert c.put(route, json=recipe).status_code == 200
    blocked = c.get(route + "/preview?batches=3").json()
    assert not blocked["can_produce"]
    assert blocked["ingredients"][1]["shortage"] == 0.375
    assert produce(c, product, blocked).status_code == 409
    assert {row["id"]: row["quantity"] for row in c.get("/api/items").json()} == {
        flour: 1000, milk: 1, eggs: 6, product: 0,
    }
    expiry = (date.today() + timedelta(days=3)).isoformat()
    assert c.post(f"/api/items/{milk}/movements", json={
        "kind": "in", "amount": 0.5, "expires_on": expiry,
    }).status_code == 200
    preview = c.get(route + "/preview?batches=3").json()
    assert preview["can_produce"] and preview["output"]["quantity"] == 24
    assert [row["required"] for row in preview["ingredients"]] == [750, 0.375, 6]
    recorded = produce(c, product, preview, expires_on=expiry, lot="P-1")
    assert recorded.status_code == 200, recorded.text
    assert produce(c, product, preview, expires_on=expiry, lot="P-1").json() == recorded.json()
    assert produce(c, product, preview, expires_on=expiry, lot="P-2").status_code == 409
    assert {row["id"]: row["quantity"] for row in c.get("/api/items").json()} == {
        flour: 250, milk: 1.125, eggs: 0, product: 24,
    }
    assert sorted(lot["quantity"] for lot in c.get(f"/api/items/{milk}/batches").json()) == [0.125, 1]
    batch = c.get(f"/api/items/{product}/batches").json()[0]
    assert (batch["quantity"], batch["expires_on"], batch["lot"]) == (24, expiry, "P-1")
    assert next(line for line in c.get("/api/shopping").json()["lines"] if line["item_id"] == flour)["quantity"] == 1000
    production_moves = [m for m in c.get("/api/movements").json() if (m["note"] or "").startswith("Producción / Production")]
    assert sorted(m["delta"] for m in production_moves) == [-750, -6, -0.375, 24]


def test_recipes_validate_workspace_and_invalidate_changed_previews():
    c = client("en")
    register(c, "recipetest@x.com")
    owner = client("en")
    register(owner, "recipeother@x.com")
    product = item(c, "Bread")
    flour = item(c, "Flour", unit="kg", quantity=10)
    other = item(owner, "Other workspace")
    route = f"/api/recipes/{product}"
    recipe = {"output_quantity": 1, "ingredients": [{"item_id": flour, "quantity": "0.359"}]}
    assert c.put(route, json={**recipe, "ingredients": [{"item_id": other, "quantity": 1}]}).status_code == 400
    assert c.put(route, json={**recipe, "ingredients": recipe["ingredients"] * 2}).status_code == 400
    assert c.put(route, json=recipe).status_code == 200
    preview = c.get(route + "/preview").json()
    assert owner.get(route + "/preview").status_code == 404
    assert owner.get("/api/recipes").json() == []
    assert c.put(route, json={**recipe, "output_quantity": 2}).status_code == 200
    assert produce(c, product, preview).status_code == 409
    assert c.put(f"/api/items/{flour}", json={"name": "Flour", "unit": "g", "quantity": 10}).status_code == 200
    assert c.get(route + "/preview").status_code == 409
