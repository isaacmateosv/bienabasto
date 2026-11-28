"""Campos personalizados por espacio.

Cada espacio define qué datos extra lleva un artículo (marca, temperatura,
talla, precio de venta...) y de qué tipo son. La app los valida, los muestra
con el control adecuado, los incluye en búsqueda y CSV. Así cada giro agrega
lo suyo sin tocar el núcleo.
"""
import re
import unicodedata
from datetime import date
from typing import Any, Dict, List

from .i18n import t

TYPES = ("text", "number", "date", "select", "bool")
MAX_FIELDS = 30


class FieldError(ValueError):
    pass


def slugify(label: str) -> str:
    s = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s[:40] or "campo"


def normalize_defs(defs: List[dict], previous: List[dict] = ()) -> List[dict]:
    """Valida y normaliza las definiciones. Conserva la clave de los campos existentes
    (aunque se renombren) para no perder los valores ya capturados."""
    if not isinstance(defs, list) or len(defs) > MAX_FIELDS:
        raise FieldError(t("Máximo {n} campos", n=MAX_FIELDS))
    prev_keys = {d["key"] for d in previous or []}
    out, seen = [], set()
    for d in defs:
        if not isinstance(d, dict):
            raise FieldError(t("Definición de campo inválida"))
        label = str(d.get("label") or "").strip()[:60]
        if not label:
            raise FieldError(t("Cada campo necesita un nombre"))
        ftype = d.get("type") or "text"
        if ftype not in TYPES:
            raise FieldError(t("Tipo de campo inválido: {t}", t=ftype))
        key = d.get("key") if d.get("key") in prev_keys else None
        key = key or slugify(label)
        base, n = key, 2
        while key in seen:
            key, n = f"{base}_{n}", n + 1
        seen.add(key)
        options = []
        if ftype == "select":
            options = [str(o).strip()[:60] for o in (d.get("options") or []) if str(o).strip()]
            options = list(dict.fromkeys(options))
            if not options:
                raise FieldError(t("«{label}» necesita al menos una opción", label=label))
        out.append({"key": key, "label": label, "type": ftype, "options": options,
                    "show_in_list": bool(d.get("show_in_list"))})
    return out


def coerce(fdef: dict, value: Any) -> Any:
    """Convierte un valor capturado al tipo del campo. None/"" = vacío."""
    if value is None or (isinstance(value, str) and value.strip() == ""):
        return None
    ftype, label = fdef["type"], fdef["label"]
    if ftype == "number":
        try:
            return float(str(value).replace(",", "."))
        except ValueError:
            raise FieldError(t("«{label}» debe ser un número", label=label))
    if ftype == "date":
        try:
            return date.fromisoformat(str(value)[:10]).isoformat()
        except ValueError:
            raise FieldError(t("«{label}» debe ser una fecha (AAAA-MM-DD)", label=label))
    if ftype == "bool":
        if isinstance(value, bool):
            return value
        return str(value).strip().lower() in ("1", "true", "si", "sí", "yes", "x", "on")
    if ftype == "select":
        v = str(value).strip()
        match = next((o for o in fdef["options"] if o.lower() == v.lower()), None)
        if match is None:
            raise FieldError(t("«{label}» debe ser una de: {opts}", label=label, opts=", ".join(fdef["options"])))
        return match
    return str(value).strip()[:500]


def clean_custom(defs: List[dict], custom: Dict[str, Any]) -> Dict[str, Any]:
    """Valida los valores definidos y conserva los campos libres (texto) que no
    tienen definición, para no perder datos capturados antes."""
    custom = dict(custom or {})
    defs_by_key = {d["key"]: d for d in defs or []}
    out = {}
    for k, v in custom.items():
        k = str(k).strip()[:60]
        if not k:
            continue
        if k in defs_by_key:
            v = coerce(defs_by_key[k], v)
        elif v is not None:
            v = str(v)[:500]
        if v is not None and v != "":
            out[k] = v
    return out
