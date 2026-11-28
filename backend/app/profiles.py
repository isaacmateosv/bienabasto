"""Plantillas de personalización por giro.

El núcleo de la app no sabe nada de "despensas" ni "bodegas": sólo maneja
artículos, ubicaciones, categorías y unidades. Estas plantillas únicamente
precargan la terminología y catálogos iniciales; todo es editable después.
Para agregar un giro nuevo basta con añadir una entrada aquí.
"""

BASE_TERMS = {
    "item": "Artículo",
    "items": "Artículos",
    "location": "Ubicación",
    "locations": "Ubicaciones",
    "category": "Categoría",
    "categories": "Categorías",
    "supplier": "Proveedor",
    "shopping_list": "Lista de compras",
    "restock": "Comprar",
    "consume": "Usar",
}

PROFILES = {
    "generico": {
        "label": "Genérico",
        "terms": {},
        "units": ["pz", "kg", "g", "L", "ml", "caja", "paquete"],
        "categories": ["General"],
        "locations": ["Principal"],
        "coverage_days": 7,
        "lead_time_days": 0,
        "expiry_warning_days": 3,
        "fields": [],
    },
    "hogar": {
        "label": "Hogar",
        "terms": {"supplier": "Tienda", "consume": "Usar"},
        "units": ["pz", "kg", "g", "L", "ml", "paquete", "lata", "botella", "rollo"],
        "categories": [
            "Abarrotes", "Frutas y verduras", "Lácteos", "Carnes",
            "Bebidas", "Limpieza", "Higiene personal", "Mascotas",
        ],
        "locations": ["Alacena", "Refrigerador", "Congelador", "Baño", "Lavandería"],
        "coverage_days": 7,
        "lead_time_days": 0,
        "expiry_warning_days": 3,
        "fields": [
            {"label": "Marca", "type": "text", "show_in_list": True},
        ],
    },
    "restaurante": {
        "label": "Restaurante / Cocina",
        "terms": {
            "item": "Insumo", "items": "Insumos", "location": "Almacén",
            "locations": "Almacenes", "shopping_list": "Orden de compra",
            "restock": "Pedir", "consume": "Consumir",
        },
        "units": ["kg", "g", "L", "ml", "pz", "caja", "costal", "galón"],
        "categories": [
            "Proteínas", "Verduras", "Abarrotes secos", "Lácteos",
            "Bebidas", "Desechables", "Limpieza",
        ],
        "locations": ["Cámara fría", "Congelador", "Almacén seco", "Barra"],
        "coverage_days": 3,
        "lead_time_days": 1,
        "expiry_warning_days": 2,
        "fields": [
            {"label": "Marca", "type": "text"},
            {"label": "Conservación", "type": "select", "show_in_list": True,
             "options": ["Ambiente", "Refrigerado", "Congelado"]},
            {"label": "Alérgenos", "type": "text"},
        ],
    },
    "tienda": {
        "label": "Tienda / Comercio",
        "terms": {
            "item": "Producto", "items": "Productos", "location": "Bodega",
            "locations": "Bodegas", "shopping_list": "Pedido a proveedor",
            "restock": "Pedir", "consume": "Vender",
        },
        "units": ["pz", "caja", "paquete", "kg", "L"],
        "categories": ["General"],
        "locations": ["Bodega", "Piso de venta"],
        "coverage_days": 14,
        "lead_time_days": 3,
        "expiry_warning_days": 7,
        "fields": [
            {"label": "Marca", "type": "text", "show_in_list": True},
            {"label": "Precio de venta", "type": "number", "show_in_list": True},
            {"label": "Talla / presentación", "type": "text"},
        ],
    },
    "oficina": {
        "label": "Oficina",
        "terms": {
            "item": "Suministro", "items": "Suministros",
            "shopping_list": "Requisición", "restock": "Solicitar", "consume": "Usar",
        },
        "units": ["pz", "caja", "paquete", "resma", "rollo"],
        "categories": ["Papelería", "Cafetería", "Limpieza", "Cómputo"],
        "locations": ["Almacén", "Cocineta"],
        "coverage_days": 30,
        "lead_time_days": 2,
        "expiry_warning_days": 7,
        "fields": [
            {"label": "Área solicitante", "type": "text"},
        ],
    },
}


def profile_fields(profile: str) -> list:
    from .fields import normalize_defs
    return normalize_defs(PROFILES.get(profile, PROFILES["generico"]).get("fields", []))


def profile_terms(profile: str) -> dict:
    p = PROFILES.get(profile, PROFILES["generico"])
    return {**BASE_TERMS, **p["terms"]}
