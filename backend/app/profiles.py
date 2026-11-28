"""Plantillas de personalización por giro (en español e inglés).

El núcleo de la app no sabe nada de «despensas» ni «bodegas»: sólo maneja
artículos, ubicaciones, categorías y unidades. Estas plantillas únicamente
precargan la terminología y catálogos iniciales; todo es editable después.
Para agregar un giro nuevo basta con añadir una entrada aquí.
"""
from typing import Dict, Set

from .i18n import DEFAULT_LANG, LANGS

BASE_TERMS = {
    "es": {
        "item": "Artículo", "items": "Artículos", "location": "Ubicación", "locations": "Ubicaciones",
        "category": "Categoría", "categories": "Categorías", "supplier": "Proveedor",
        "shopping_list": "Lista de compras", "restock": "Comprar", "consume": "Usar",
    },
    "en": {
        "item": "Item", "items": "Items", "location": "Location", "locations": "Locations",
        "category": "Category", "categories": "Categories", "supplier": "Supplier",
        "shopping_list": "Shopping list", "restock": "Buy", "consume": "Use",
    },
}

# Parámetros que no dependen del idioma + contenido por idioma
PROFILES = {
    "generico": {
        "coverage_days": 7, "lead_time_days": 0, "expiry_warning_days": 3,
        "es": {"label": "Genérico", "terms": {}, "units": ["pz", "kg", "g", "L", "ml", "caja", "paquete"],
               "categories": ["General"], "locations": ["Principal"], "fields": []},
        "en": {"label": "Generic", "terms": {}, "units": ["pcs", "kg", "g", "L", "ml", "box", "pack"],
               "categories": ["General"], "locations": ["Main"], "fields": []},
    },
    "hogar": {
        "coverage_days": 7, "lead_time_days": 0, "expiry_warning_days": 3,
        "es": {"label": "Hogar", "terms": {"supplier": "Tienda", "consume": "Usar"},
               "units": ["pz", "kg", "g", "L", "ml", "paquete", "lata", "botella", "rollo"],
               "categories": ["Abarrotes", "Frutas y verduras", "Lácteos", "Carnes", "Bebidas", "Limpieza",
                              "Higiene personal", "Mascotas"],
               "locations": ["Alacena", "Refrigerador", "Congelador", "Baño", "Lavandería"],
               "fields": [{"label": "Marca", "type": "text", "show_in_list": True}]},
        "en": {"label": "Home", "terms": {"supplier": "Store", "consume": "Use"},
               "units": ["pcs", "kg", "g", "L", "ml", "pack", "can", "bottle", "roll"],
               "categories": ["Pantry", "Fruits & vegetables", "Dairy", "Meat", "Drinks", "Cleaning",
                              "Personal care", "Pets"],
               "locations": ["Pantry", "Fridge", "Freezer", "Bathroom", "Laundry"],
               "fields": [{"label": "Brand", "type": "text", "show_in_list": True}]},
    },
    "restaurante": {
        "coverage_days": 3, "lead_time_days": 1, "expiry_warning_days": 2,
        "es": {"label": "Restaurante / Cocina",
               "terms": {"item": "Insumo", "items": "Insumos", "location": "Almacén", "locations": "Almacenes",
                         "shopping_list": "Orden de compra", "restock": "Pedir", "consume": "Consumir"},
               "units": ["kg", "g", "L", "ml", "pz", "caja", "costal", "galón"],
               "categories": ["Proteínas", "Verduras", "Abarrotes secos", "Lácteos", "Bebidas", "Desechables", "Limpieza"],
               "locations": ["Cámara fría", "Congelador", "Almacén seco", "Barra"],
               "fields": [{"label": "Marca", "type": "text"},
                          {"label": "Conservación", "type": "select", "show_in_list": True,
                           "options": ["Ambiente", "Refrigerado", "Congelado"]},
                          {"label": "Alérgenos", "type": "text"}]},
        "en": {"label": "Restaurant / Kitchen",
               "terms": {"item": "Ingredient", "items": "Ingredients", "location": "Storage", "locations": "Storage areas",
                         "shopping_list": "Purchase order", "restock": "Order", "consume": "Use"},
               "units": ["kg", "g", "L", "ml", "pcs", "case", "sack", "gal"],
               "categories": ["Proteins", "Produce", "Dry goods", "Dairy", "Drinks", "Disposables", "Cleaning"],
               "locations": ["Walk-in cooler", "Freezer", "Dry storage", "Bar"],
               "fields": [{"label": "Brand", "type": "text"},
                          {"label": "Storage", "type": "select", "show_in_list": True,
                           "options": ["Ambient", "Refrigerated", "Frozen"]},
                          {"label": "Allergens", "type": "text"}]},
    },
    "tienda": {
        "coverage_days": 14, "lead_time_days": 3, "expiry_warning_days": 7,
        "es": {"label": "Tienda / Comercio",
               "terms": {"item": "Producto", "items": "Productos", "location": "Bodega", "locations": "Bodegas",
                         "shopping_list": "Pedido a proveedor", "restock": "Pedir", "consume": "Vender"},
               "units": ["pz", "caja", "paquete", "kg", "L"],
               "categories": ["General"], "locations": ["Bodega", "Piso de venta"],
               "fields": [{"label": "Marca", "type": "text", "show_in_list": True},
                          {"label": "Precio de venta", "type": "number", "show_in_list": True},
                          {"label": "Talla / presentación", "type": "text"}]},
        "en": {"label": "Store / Retail",
               "terms": {"item": "Product", "items": "Products", "location": "Warehouse", "locations": "Warehouses",
                         "shopping_list": "Supplier order", "restock": "Order", "consume": "Sell"},
               "units": ["pcs", "box", "pack", "kg", "L"],
               "categories": ["General"], "locations": ["Back room", "Sales floor"],
               "fields": [{"label": "Brand", "type": "text", "show_in_list": True},
                          {"label": "Sale price", "type": "number", "show_in_list": True},
                          {"label": "Size / variant", "type": "text"}]},
    },
    "oficina": {
        "coverage_days": 30, "lead_time_days": 2, "expiry_warning_days": 7,
        "es": {"label": "Oficina",
               "terms": {"item": "Suministro", "items": "Suministros", "shopping_list": "Requisición",
                         "restock": "Solicitar", "consume": "Usar"},
               "units": ["pz", "caja", "paquete", "resma", "rollo"],
               "categories": ["Papelería", "Cafetería", "Limpieza", "Cómputo"], "locations": ["Almacén", "Cocineta"],
               "fields": [{"label": "Área solicitante", "type": "text"}]},
        "en": {"label": "Office",
               "terms": {"item": "Supply", "items": "Supplies", "shopping_list": "Requisition",
                         "restock": "Request", "consume": "Use"},
               "units": ["pcs", "box", "pack", "ream", "roll"],
               "categories": ["Stationery", "Kitchen", "Cleaning", "IT"], "locations": ["Supply room", "Kitchenette"],
               "fields": [{"label": "Requesting team", "type": "text"}]},
    },
}


def content(profile: str, lang: str) -> dict:
    p = PROFILES.get(profile, PROFILES["generico"])
    return p.get(lang if lang in LANGS else DEFAULT_LANG)


def profile_terms(profile: str, lang: str = DEFAULT_LANG) -> dict:
    lang = lang if lang in LANGS else DEFAULT_LANG
    return {**BASE_TERMS[lang], **content(profile, lang)["terms"]}


def profile_fields(profile: str, lang: str = DEFAULT_LANG) -> list:
    from .fields import normalize_defs
    return normalize_defs(content(profile, lang).get("fields", []))


def _all_defaults() -> Dict[str, Set[str]]:
    """Todos los valores predeterminados de cada término, en cualquier giro e idioma."""
    out: Dict[str, Set[str]] = {}
    for lang in LANGS:
        for key in PROFILES:
            for k, v in profile_terms(key, lang).items():
                out.setdefault(k, set()).add(v)
    return out


DEFAULT_TERM_VALUES = _all_defaults()


def localized_terms(profile: str, stored: dict, lang: str) -> dict:
    """Términos en el idioma pedido. Un término guardado que coincide con algún valor
    predeterminado (de cualquier idioma) se considera no personalizado y se traduce;
    lo que el espacio personalizó se respeta tal cual."""
    terms = profile_terms(profile, lang)
    for k, v in (stored or {}).items():
        if v and v not in DEFAULT_TERM_VALUES.get(k, set()):
            terms[k] = v
    return terms
