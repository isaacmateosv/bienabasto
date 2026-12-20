"""Reglas de negocio: consumo, pronóstico, reorden, caducidad y avisos.

Reglas (iguales para cualquier giro):
  existencia_útil = existencia - lo vencido (si el artículo controla caducidad)
  ritmo_diario    = salidas en la ventana de pronóstico / días observados
                    (las mermas no cuentan como consumo)
  días_restantes  = existencia_útil / ritmo_diario
  nivel_objetivo  = max(target (o 2x mínimo), ritmo_diario * (entrega + cobertura))
  Se necesita reabastecer si:
    - existencia_útil <= mínimo                                 (bajo mínimo / agotado)
    - o se agotará antes del siguiente reabasto: días_restantes <= entrega + cobertura
  cantidad_sugerida = nivel_objetivo - existencia_útil, redondeada al empaque más
  cercano (pack_size), siempre quedando por encima del mínimo.

Caducidad (opcional por artículo): la existencia se divide en lotes con fecha.
Las salidas consumen primero lo que vence antes (FEFO). Se avisa cuando un lote
vence dentro de `expiry_warning_days` y cuando ya venció.
"""
import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from sqlalchemy import update
from sqlmodel import Session, select

from . import i18n
from .i18n import t
from .models import Alert, Batch, Item, Movement, Recipe, ShoppingLine, ShoppingList, Workspace, now, utc

EPS = 1e-9


@dataclass
class Status:
    item_id: int
    daily_rate: float
    days_left: Optional[float]
    level: str  # ok | forecast | low | out
    needs_restock: bool
    suggested: float
    reason: str
    # Caducidad
    expiry_level: str = "none"  # none | expiring | expired
    expired_qty: float = 0
    expiring_qty: float = 0
    next_expiry: Optional[str] = None  # fecha ISO del lote vigente que vence antes
    usable_qty: float = 0
    # None indica compra. Cero indica un producto con receta y existencias suficientes.
    suggested_batches: Optional[int] = None


def time_zone(name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    try:
        ZoneInfo(name)
    except (ValueError, ZoneInfoNotFoundError):
        raise HTTPException(400, "Zona horaria inválida")
    return name


def today(ws: Workspace) -> date:
    return now().astimezone(ZoneInfo(ws.time_zone)).date() if ws.time_zone else date.today()


def fmt(x: float) -> str:
    value = str(int(x)) if float(x).is_integer() else str(x)
    return value.replace(".", ",") if i18n.lang() == "es" else value


def fmt_date(d: date) -> str:
    m = i18n.MONTHS[i18n.lang()][d.month - 1]
    return f"{m} {d.day}" if i18n.lang() == "en" else f"{d.day} {m}"


def suggest_qty(quantity: float, minimum: float, target: float, pack: float) -> float:
    """Cantidad a comprar para acercarse al nivel objetivo en empaques completos.

    Redondea al empaque más cercano (no siempre hacia arriba, para no comprar de
    más con empaques grandes), pero garantiza quedar por encima del mínimo y
    comprar al menos un empaque.
    """
    pack = pack if pack and pack > 0 else 1
    needed = max(target - quantity, 0)
    packs = max(math.floor(needed / pack + 0.5), 1)
    if quantity + packs * pack <= minimum:
        packs = math.floor((minimum - quantity) / pack) + 1
    return round(packs * pack, 4)


MIN_HISTORY_DAYS = 2  # sin al menos esto de historial el pronóstico no es confiable


def consumption_rates(db: Session, ws: Workspace, item_ids: Optional[List[int]] = None) -> Dict[int, float]:
    """Ritmo de consumo diario por artículo dentro de la ventana de pronóstico.

    El periodo observado va desde el movimiento más antiguo del artículo (de
    cualquier tipo) dentro de la ventana, para no inflar el ritmo cuando sólo
    hay un consumo reciente. Con menos de MIN_HISTORY_DAYS no se pronostica.
    """
    since = now() - timedelta(days=ws.forecast_window_days)
    q = select(Movement).where(Movement.workspace_id == ws.id, Movement.created_at >= since)
    if item_ids is not None:
        q = q.where(Movement.item_id.in_(item_ids))
    totals: Dict[int, float] = {}
    first: Dict[int, datetime] = {}
    for m in db.exec(q):
        if m.kind in ("out", "sale"):
            totals[m.item_id] = totals.get(m.item_id, 0) + abs(m.delta)
        created = utc(m.created_at)
        if m.item_id not in first or created < first[m.item_id]:
            first[m.item_id] = created
    rates = {}
    for iid, total in totals.items():
        days = (now() - first[iid]).total_seconds() / 86400
        if days < MIN_HISTORY_DAYS:
            continue
        rates[iid] = total / min(days, float(ws.forecast_window_days))
    return rates


def expiry_info(db: Session, ws: Workspace, items: List[Item]) -> Dict[int, dict]:
    """Por artículo con caducidad: cantidad vencida, por vencer y próxima fecha vigente."""
    tracked = [i.id for i in items if i.track_expiry]
    if not tracked:
        return {}
    t = today(ws)
    warn = t + timedelta(days=max(ws.expiry_warning_days or 0, 0))
    info: Dict[int, dict] = {}
    for b in db.exec(select(Batch).where(Batch.item_id.in_(tracked), Batch.quantity > EPS)):
        d = info.setdefault(b.item_id, {"expired": 0.0, "expiring": 0.0, "next": None})
        if b.expires_on is None:
            continue
        if b.expires_on < t:
            d["expired"] += b.quantity
        else:
            if b.expires_on <= warn:
                d["expiring"] += b.quantity
            if d["next"] is None or b.expires_on < d["next"]:
                d["next"] = b.expires_on
    return info


def evaluate(item: Item, ws: Workspace, rate: float, exp: Optional[dict] = None) -> Status:
    exp = exp or {"expired": 0.0, "expiring": 0.0, "next": None}
    expired = round(exp["expired"], 4)
    qty = max(round(item.quantity - expired, 4), 0)  # existencia útil
    lead = item.lead_time_days if item.lead_time_days is not None else ws.default_lead_time_days
    horizon = lead + ws.coverage_days
    days_left = (qty / rate) if rate > 0 else None
    base_target = item.target_quantity or (item.min_quantity * 2)
    target = max(base_target, rate * horizon)
    extra = t(" (sin contar {q} {u} vencido)", q=fmt(expired), u=item.unit) if expired > EPS else ""

    if qty <= 0 and (item.min_quantity > 0 or rate > 0 or expired > EPS):
        level, reason = "out", t("Agotado") + extra
    elif item.min_quantity > 0 and qty <= item.min_quantity:
        level, reason = "low", t("Bajo el mínimo ({q} {u})", q=fmt(item.min_quantity), u=item.unit) + extra
    elif days_left is not None and days_left <= horizon:
        level = "forecast"
        days = math.ceil(days_left)
        reason = (t("Se agota en ~1 día según tu consumo") if days <= 1
                  else t("Se agota en ~{n} días según tu consumo", n=days)) + extra
    else:
        level, reason = "ok", ""

    needs = level != "ok"
    suggested = suggest_qty(qty, item.min_quantity, target, item.pack_size) if needs else 0
    exp_level = "expired" if expired > EPS else ("expiring" if exp["expiring"] > EPS else "none")
    return Status(item.id, round(rate, 4), None if days_left is None else round(days_left, 1),
                  level, needs, suggested, reason, exp_level, expired, round(exp["expiring"], 4),
                  exp["next"].isoformat() if exp["next"] else None, qty)


def statuses(db: Session, ws: Workspace, items: List[Item]) -> Dict[int, Status]:
    rates = consumption_rates(db, ws, [i.id for i in items])
    exp = expiry_info(db, ws, items)
    result = {i.id: evaluate(i, ws, rates.get(i.id, 0.0), exp.get(i.id)) for i in items}
    outputs = {i.id: i for i in items}
    for recipe in db.exec(select(Recipe).where(Recipe.workspace_id == ws.id, Recipe.output_id.in_(list(result)))):
        st, product = result[recipe.output_id], outputs[recipe.output_id]
        st.suggested_batches = 0
        if st.needs_restock:
            lead = product.lead_time_days if product.lead_time_days is not None else ws.default_lead_time_days
            target = max(product.target_quantity or product.min_quantity * 2,
                         rates.get(product.id, 0.0) * (lead + ws.coverage_days))
            # El rendimiento de una tanda y el tamaño de un paquete de compra pueden ser distintos.
            missing = round(target - st.usable_qty, 4)
            st.suggested_batches = max(1, math.ceil(round(missing / recipe.output_quantity, 8)))
    return result


# ---------- Lotes ----------

def item_batches(db: Session, item: Item) -> List[Batch]:
    """Lotes con existencia, en orden FEFO (vence antes primero; sin fecha al final)."""
    bs = db.exec(select(Batch).where(Batch.item_id == item.id, Batch.quantity > EPS)).all()
    return sorted(bs, key=lambda b: (b.expires_on is None, b.expires_on or date.max, utc(b.received_at)))


def _take(db: Session, batches: List[Batch], amount: float) -> None:
    for b in batches:
        if amount <= EPS:
            break
        used = min(b.quantity, amount)
        b.quantity = round(b.quantity - used, 4)
        amount -= used
        if b.quantity <= EPS:
            db.delete(b)
        else:
            db.add(b)


def reconcile_batches(db: Session, item: Item) -> None:
    """Garantiza que la suma de los lotes sea igual a la existencia del artículo
    (p. ej. al activar el control de caducidad sobre algo que ya tenía existencia)."""
    bs = item_batches(db, item)
    diff = round(item.quantity - sum(b.quantity for b in bs), 4)
    if diff > EPS:
        db.add(Batch(workspace_id=item.workspace_id, item_id=item.id, quantity=diff))
    elif diff < -EPS:
        # Sobra en lotes: se quita primero de lo que no tiene fecha y luego de lo más lejano
        _take(db, sorted(bs, key=lambda b: (b.expires_on is not None, -(b.expires_on or date.min).toordinal())), -diff)


def _apply_batches(db: Session, item: Item, delta: float, expires_on: Optional[date],
                   lot: Optional[str], batch_id: Optional[int], usable_only: bool, ws: Workspace) -> None:
    reconcile_batches(db, item)
    db.flush()
    if delta > EPS:
        db.add(Batch(workspace_id=item.workspace_id, item_id=item.id, quantity=round(delta, 4),
                     expires_on=expires_on, lot=(lot or "").strip() or None))
    elif delta < -EPS:
        bs = item_batches(db, item)
        if usable_only:
            cutoff = today(ws)
            bs = [b for b in bs if b.expires_on is None or b.expires_on >= cutoff]
        if batch_id:
            bs = [b for b in bs if b.id == batch_id]
        if sum(b.quantity for b in bs) + EPS < -delta:
            raise HTTPException(409, "No hay suficiente cantidad disponible. Revisa los lotes y las fechas de caducidad")
        _take(db, bs, -delta)


# ---------- Movimientos ----------

def lock_stock(db: Session, item_ids: List[int]) -> None:
    if db.get_bind().dialect.name == "sqlite":
        # SQLite serializa escritores; el UPDATE reserva el turno antes de releer existencias.
        db.exec(update(Item).where(Item.id.in_(item_ids)).values(quantity=Item.quantity)
                .execution_options(synchronize_session=False))
    else:
        db.exec(select(Item.id).where(Item.id.in_(item_ids)).order_by(Item.id).with_for_update()).all()


def apply_movement(db: Session, ws: Workspace, item: Item, kind: str, amount: float,
                   user_id: Optional[int] = None, note: Optional[str] = None,
                   expires_on: Optional[date] = None, lot: Optional[str] = None,
                   batch_id: Optional[int] = None, *, commit: bool = True, usable_only: bool = False) -> Movement:
    """kind=in/out/sale/waste suman/restan `amount`; kind=adjust fija la existencia a `amount`.

    Un conteo (adjust) que baja la existencia se registra como consumo ("out"),
    así el pronóstico aprende aunque el usuario sólo cuente lo que queda.
    Una merma ("waste") resta existencia pero no cuenta como consumo.
    """
    if commit:
        lock_stock(db, [item.id])
        db.refresh(item)
    if not math.isfinite(amount) or amount < 0 or round(amount, 4) != amount or (kind != "adjust" and amount == 0):
        raise HTTPException(400, "Cantidad inválida")
    if kind in ("out", "sale"):
        usable_only = True
    if kind == "adjust":
        delta = amount - item.quantity
        if delta < 0:
            kind = "out"
        new_q = amount
    elif kind == "in":
        delta = abs(amount)
        new_q = item.quantity + delta
    elif kind in ("out", "sale", "waste"):
        delta = -abs(amount)
        if amount > item.quantity + EPS:
            raise HTTPException(409, "No hay suficiente cantidad disponible. Revisa las existencias")
        new_q = max(item.quantity + delta, 0)
    else:
        raise ValueError("kind inválido")
    if item.track_expiry:
        _apply_batches(db, item, delta, expires_on, lot, batch_id, usable_only, ws)
    item.quantity = round(new_q, 4)
    item.updated_at = now()
    mv = Movement(workspace_id=ws.id, item_id=item.id, user_id=user_id, kind=kind,
                  delta=round(delta, 4), quantity_after=item.quantity, note=note,
                  expires_on=expires_on if delta > 0 else None, lot=lot if delta > 0 else None)
    db.add(item)
    db.add(mv)
    if commit:
        db.commit()
        db.refresh(mv)
    return mv


def expiring_batches(db: Session, ws: Workspace) -> List[dict]:
    """Lotes vencidos o por vencer (para el panel), del más urgente al menos."""
    t = today(ws)
    warn = t + timedelta(days=max(ws.expiry_warning_days or 0, 0))
    rows = db.exec(select(Batch, Item).where(
        Batch.workspace_id == ws.id, Batch.item_id == Item.id, Item.active == True,  # noqa: E712
        Item.track_expiry == True, Batch.quantity > EPS, Batch.expires_on != None,  # noqa: E711,E712
        Batch.expires_on <= warn)).all()
    out = [{"batch_id": b.id, "item_id": i.id, "name": i.name, "unit": i.unit, "quantity": b.quantity,
            "expires_on": b.expires_on.isoformat(), "days": (b.expires_on - t).days, "lot": b.lot}
           for b, i in rows]
    return sorted(out, key=lambda r: r["expires_on"])


# ---------- Lista de compras ----------

def lock_workspace(db: Session, workspace_id: int) -> None:
    if db.get_bind().dialect.name == "sqlite":
        db.exec(update(Workspace).where(Workspace.id == workspace_id).values(name=Workspace.name)
                .execution_options(synchronize_session=False))
    else:
        db.exec(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update()).one()


def open_list(db: Session, ws: Workspace, *, commit: bool = True) -> ShoppingList:
    lock_workspace(db, ws.id)
    sl = db.exec(select(ShoppingList).where(
        ShoppingList.workspace_id == ws.id, ShoppingList.status == "open")).first()
    if not sl:
        sl = ShoppingList(workspace_id=ws.id)
        db.add(sl)
        if commit:
            db.commit()
            db.refresh(sl)
        else:
            db.flush()
    return sl


def sync_list(db: Session, ws: Workspace, *, commit: bool = True) -> ShoppingList:
    """Regenera las líneas automáticas sin tocar lo que el usuario editó o agregó."""
    sl = open_list(db, ws, commit=commit)
    items = db.exec(select(Item).where(Item.workspace_id == ws.id, Item.active == True)).all()  # noqa: E712
    st = statuses(db, ws, items)
    lines = db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id)).all()
    by_item = {l.item_id: l for l in lines if l.item_id}
    item_map = {i.id: i for i in items}
    for iid, s in st.items():
        line = by_item.get(iid)
        if s.suggested_batches is not None:
            # Mantén las compras solicitadas expresamente por el usuario.
            if line and line.source == "auto" and not line.checked and not line.edited:
                db.delete(line)
            continue
        if s.needs_restock:
            if line is None:
                db.add(ShoppingLine(list_id=sl.id, item_id=iid, quantity=s.suggested,
                                    unit=item_map[iid].unit, source="auto", reason=s.reason))
            elif line.source == "auto" and not line.edited and not line.checked:
                line.quantity, line.reason = s.suggested, s.reason
                db.add(line)
        elif line is not None and line.source == "auto" and not line.checked:
            # Ya no hace falta (o fue descartada y el artículo se recuperó)
            db.delete(line)
    # Líneas de artículos desactivados/eliminados
    for l in lines:
        if l.item_id and l.item_id not in item_map and not l.checked:
            db.delete(l)
    if commit:
        db.commit()
    return sl


def complete_list(db: Session, ws: Workspace, user_id: Optional[int]) -> ShoppingList:
    """Marca la compra como hecha: suma al inventario lo palomeado (con su caducidad,
    si se capturó) y archiva la lista. Lo no palomeado pasa a la nueva lista abierta."""
    sl = open_list(db, ws)
    lines = db.exec(select(ShoppingLine).where(ShoppingLine.list_id == sl.id)).all()
    pending = []
    lock_stock(db, [line.item_id for line in lines if line.checked and line.item_id])
    for l in lines:
        if l.checked:
            if l.item_id:
                item = db.get(Item, l.item_id)
                if item:
                    apply_movement(db, ws, item, "in", l.quantity, user_id, note="Compra",
                                   expires_on=l.expires_on, commit=False)
        else:
            pending.append(l)
    sl.status, sl.completed_at = "done", now()
    db.add(sl)
    db.flush()
    new = open_list(db, ws, commit=False)
    for l in pending:
        l.list_id = new.id
        db.add(l)
    sync_list(db, ws, commit=False)
    db.commit()
    refresh_alerts(db, ws)
    return new


# ---------- Avisos ----------

# Dos familias independientes: un artículo puede estar bajo mínimo y además tener
# un lote por vencer. Dentro de cada familia sólo se vuelve a avisar si empeora.
FAMILIES = {
    "stock": {"forecast": 1, "low": 2, "out": 3},
    "expiry": {"expiring": 1, "expired": 2},
}
KIND_FAMILY = {k: f for f, ks in FAMILIES.items() for k in ks}


def _alert_message(item: Item, s: Status, kind: str, ws: Workspace) -> str:
    if kind == "expired":
        return t("{name}: {q} {u} vencido. Revisa y desecha si corresponde", name=item.name, q=fmt(s.expired_qty), u=item.unit)
    if kind == "expiring":
        d = date.fromisoformat(s.next_expiry)
        days = (d - today(ws)).days
        when = t("hoy") if days == 0 else t("mañana") if days == 1 else t("en {n} días", n=days)
        return t("{name}: {q} {u} vence {when} ({date})", name=item.name, q=fmt(s.expiring_qty), u=item.unit,
                 when=when, date=fmt_date(d))
    if s.suggested_batches:
        return t("{name}: {reason}. Tandas sugeridas: {n}", name=item.name, reason=s.reason, n=s.suggested_batches)
    return t("{name}: {reason}. Sugerido: {q} {u}", name=item.name, reason=s.reason, q=fmt(s.suggested), u=item.unit)


def localized_messages(db: Session, ws: Workspace, alerts: List[Alert]) -> Dict[int, str]:
    """Regenera el texto de cada aviso en el idioma activo con el estado actual del artículo."""
    ids = {a.item_id for a in alerts}
    items = {i.id: i for i in db.exec(select(Item).where(Item.id.in_(ids)))} if ids else {}
    st = statuses(db, ws, list(items.values())) if items else {}
    out = {}
    for a in alerts:
        item, s = items.get(a.item_id), st.get(a.item_id)
        out[a.id] = _alert_message(item, s, a.kind, ws) if item and s and (
            a.kind in ("expired", "expiring") and s.expiry_level == a.kind or a.kind == s.level) else a.message
    return out


def refresh_alerts(db: Session, ws: Workspace) -> List[Alert]:
    """Crea avisos nuevos cuando un artículo cambia a un nivel peor y resuelve los
    que ya no aplican. Devuelve los avisos recién creados (para notificar)."""
    items = db.exec(select(Item).where(Item.workspace_id == ws.id, Item.active == True)).all()  # noqa: E712
    st = statuses(db, ws, items)
    active = db.exec(select(Alert).where(Alert.workspace_id == ws.id, Alert.resolved_at == None)).all()  # noqa: E711
    current = {(a.item_id, KIND_FAMILY.get(a.kind, "stock")): a for a in active}
    created = []
    for item in items:
        s = st[item.id]
        levels = {"stock": s.level if s.level != "ok" else None,
                  "expiry": s.expiry_level if s.expiry_level != "none" else None}
        for fam, level in levels.items():
            cur = current.get((item.id, fam))
            if level is None:
                if cur:
                    cur.resolved_at = now()
                    db.add(cur)
                continue
            rank = FAMILIES[fam]
            if cur and cur.kind == level:
                # Ya avisado: sólo se actualiza el texto (cantidad sugerida, días, etc.)
                msg = _alert_message(item, s, level, ws)
                if cur.message != msg:
                    cur.message = msg
                    db.add(cur)
                continue
            worse = not cur or rank[level] > rank.get(cur.kind, 0)
            if cur:
                cur.resolved_at = now()
                db.add(cur)
            # Si mejoró (p. ej. agotado -> bajo mínimo) se actualiza el aviso sin notificar
            a = Alert(workspace_id=ws.id, item_id=item.id, kind=level, message=_alert_message(item, s, level, ws),
                      seen=not worse and bool(cur and cur.seen))
            db.add(a)
            if worse:
                created.append(a)
    # Avisos de artículos eliminados/desactivados
    ids = {i.id for i in items}
    for a in active:
        if a.item_id not in ids:
            a.resolved_at = now()
            db.add(a)
    db.commit()
    for a in created:
        db.refresh(a)
    return created
