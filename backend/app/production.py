"""Recetas y movimientos de producción por espacio."""

from datetime import date
from decimal import Decimal
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from . import logic, notify
from .auth import Ctx, current
from .db import get_db
from .models import Item, ProductionRun, Recipe

router = APIRouter(prefix="/api/recipes")
Amount = Annotated[Decimal, Field(ge=Decimal("0.0001"), le=Decimal("10000000"), decimal_places=4)]
BatchCount = Annotated[int, Field(ge=1, le=10000)]


class IngredientIn(BaseModel):
    item_id: int
    quantity: Amount


class RecipeIn(BaseModel):
    output_quantity: Amount
    ingredients: List[IngredientIn] = Field(min_length=1, max_length=50)


class ProductionIn(BaseModel):
    batches: BatchCount
    revision: int
    request_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    expires_on: Optional[date] = None
    lot: Optional[str] = Field(default=None, max_length=100)


def get_recipe(db: Session, ctx: Ctx, output_id: int) -> Recipe:
    recipe = db.get(Recipe, output_id)
    if not recipe or recipe.workspace_id != ctx.ws.id:
        raise HTTPException(404, "Receta no encontrada")
    return recipe


def recipe_items(db: Session, ctx: Ctx, output_id: int, ingredient_ids: List[int], *, lock=False) -> dict:
    ids = [output_id, *ingredient_ids]
    if lock:
        # Antes de consultar las cantidades o las unidades vigentes.
        local_ids = list(db.exec(select(Item.id).where(Item.workspace_id == ctx.ws.id, Item.id.in_(ids))))
        logic.lock_stock(db, local_ids)
    items = db.exec(select(Item).where(Item.workspace_id == ctx.ws.id, Item.id.in_(ids),
                                      Item.active == True).execution_options(populate_existing=True)).all()  # noqa: E712
    if len(items) != len(ids):
        raise HTTPException(400, "Todos los ingredientes y el producto deben ser artículos activos del espacio")
    return {item.id: item for item in items}


@router.get("")
def list_recipes(ctx: Ctx = Depends(current), db: Session = Depends(get_db)):
    return db.exec(select(Recipe).where(Recipe.workspace_id == ctx.ws.id)).all()


@router.put("/{output_id}")
def save_recipe(output_id: int, data: RecipeIn, ctx: Ctx = Depends(current), db: Session = Depends(get_db)):
    ingredient_ids = [line.item_id for line in data.ingredients]
    if output_id in ingredient_ids or len(set(ingredient_ids)) != len(ingredient_ids):
        raise HTTPException(400, "Elige ingredientes distintos al producto y sin repetir")
    logic.lock_workspace(db, ctx.ws.id)
    items = recipe_items(db, ctx, output_id, ingredient_ids, lock=True)
    recipe = db.get(Recipe, output_id)
    if not recipe:
        recipe = Recipe(output_id=output_id, workspace_id=ctx.ws.id)
    else:
        recipe.revision += 1
    recipe.output_quantity = float(data.output_quantity)
    recipe.output_unit = items[output_id].unit
    recipe.ingredients = [{"item_id": line.item_id, "quantity": float(line.quantity), "unit": items[line.item_id].unit}
                          for line in data.ingredients]
    db.add(recipe)
    logic.sync_list(db, ctx.ws, commit=False)
    db.commit()
    db.refresh(recipe)
    return recipe


def scaled(quantity: float, batches: int) -> float:
    return float(Decimal(str(quantity)) * batches)


def production_preview(db: Session, ctx: Ctx, recipe: Recipe, items: dict, batches: int) -> dict:
    expired = logic.expiry_info(db, ctx.ws, list(items.values()))
    output = items[recipe.output_id]
    if output.unit != recipe.output_unit or any(items[line["item_id"]].unit != line["unit"] for line in recipe.ingredients):
        raise HTTPException(409, "Cambió una unidad de medida. Revisa y guarda la receta antes de producir")

    lines = []
    for line in recipe.ingredients:
        item = items[line["item_id"]]
        available = max(round(item.quantity - expired.get(item.id, {}).get("expired", 0), 4), 0)
        required = scaled(line["quantity"], batches)
        lines.append({"item_id": item.id, "name": item.name, "unit": item.unit, "required": required,
                      "available": available, "shortage": max(round(required - available, 4), 0)})
    return {"revision": recipe.revision, "batches": batches, "ingredients": lines,
            "output": {"item_id": output.id, "name": output.name, "unit": output.unit,
                       "quantity": scaled(recipe.output_quantity, batches), "track_expiry": output.track_expiry},
            "can_produce": all(line["shortage"] == 0 for line in lines)}


@router.get("/{output_id}/preview")
def preview(output_id: int, batches: int = Query(1, ge=1, le=10000), ctx: Ctx = Depends(current),
            db: Session = Depends(get_db)):
    recipe = get_recipe(db, ctx, output_id)
    items = recipe_items(db, ctx, output_id, [line["item_id"] for line in recipe.ingredients])
    return production_preview(db, ctx, recipe, items, batches)


@router.post("/{output_id}/produce")
def produce(output_id: int, data: ProductionIn, ctx: Ctx = Depends(current), db: Session = Depends(get_db)):
    logic.lock_workspace(db, ctx.ws.id)
    previous = db.exec(select(ProductionRun).where(
        ProductionRun.workspace_id == ctx.ws.id, ProductionRun.request_id == data.request_id)).first()
    lot = (data.lot or "").strip() or None
    expiry = data.expires_on.isoformat() if data.expires_on else None
    if previous:
        if (previous.recipe_id, previous.revision, previous.batches, previous.result["expires_on"], previous.result["lot"]) != (
            output_id, data.revision, data.batches, expiry, lot
        ):
            raise HTTPException(409, "Esta confirmación ya se usó para otra tanda")
        return previous.result
    recipe = get_recipe(db, ctx, output_id)
    if recipe.revision != data.revision:
        raise HTTPException(409, "La receta cambió. Revisa la tanda de nuevo")
    items = recipe_items(db, ctx, output_id, [line["item_id"] for line in recipe.ingredients], lock=True)
    result = production_preview(db, ctx, recipe, items, data.batches)
    if not result["can_produce"]:
        raise HTTPException(409, "Faltan ingredientes. Revisa las existencias antes de confirmar")
    if data.expires_on and data.expires_on < logic.today(ctx.ws):
        raise HTTPException(400, "La fecha de caducidad debe ser hoy o una fecha futura")
    if not result["output"]["track_expiry"] and (data.expires_on or lot):
        raise HTTPException(400, "Activa el control de caducidad para registrar la fecha o el lote")
    note = f"Producción / Production · {result['output']['name']}"
    for line in result["ingredients"]:
        logic.apply_movement(db, ctx.ws, items[line["item_id"]], "out", line["required"], ctx.user.id,
                             note=note, commit=False, usable_only=True)
    logic.apply_movement(db, ctx.ws, items[output_id], "in", result["output"]["quantity"], ctx.user.id,
                         note=note, expires_on=data.expires_on, lot=lot, commit=False)
    result.update(expires_on=expiry, lot=lot)
    db.add(ProductionRun(workspace_id=ctx.ws.id, request_id=data.request_id, recipe_id=output_id,
                         revision=data.revision, batches=data.batches, result=result))
    logic.sync_list(db, ctx.ws, commit=False)
    db.commit()
    notify.send_alerts(ctx.ws, logic.refresh_alerts(db, ctx.ws))
    return result
