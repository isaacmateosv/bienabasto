"""Modelo de datos genérico (agnóstico al giro de negocio).

Conceptos:
- Workspace: una organización (hogar, restaurante, tienda, oficina...). Toda la
  terminología, categorías, ubicaciones y unidades se personalizan aquí.
- Item: cualquier cosa que se almacena y se consume/vende.
- Movement: cada entrada/salida/ajuste de existencias; de aquí se calcula el
  ritmo de consumo para pronosticar cuándo se agotará algo.
- ShoppingList / ShoppingLine: la lista de reabastecimiento (compras/pedido).
- Alert: avisos persistentes (bajo mínimo, agotado, por agotarse) con
  deduplicación para no notificar dos veces lo mismo.
"""
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import JSON, Column, UniqueConstraint
from sqlmodel import Field, SQLModel


def now() -> datetime:
    """Hora actual en UTC con zona horaria (las versiones nuevas de SQLModel la exigen)."""
    return datetime.now(timezone.utc)


def utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normaliza a UTC con zona. SQLite (y SQLModel antiguo) devuelve fechas sin zona: se asumen UTC."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


class Workspace(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    profile: str = "generico"
    join_code: str = Field(index=True, unique=True)
    # Etiquetas visibles en la UI: {"item": "Artículo", "items": "Artículos", ...}
    terms: dict = Field(default_factory=dict, sa_column=Column(JSON))
    units: list = Field(default_factory=list, sa_column=Column(JSON))
    # Cada cuántos días se hace la compra/pedido (horizonte que debe cubrir la lista)
    coverage_days: int = 7
    # Tiempo de entrega por defecto (días entre pedir y recibir)
    default_lead_time_days: int = 0
    # Ventana (días) usada para calcular el consumo promedio
    forecast_window_days: int = 30
    # URL opcional que recibe un POST JSON por cada aviso (Slack, Discord, ntfy, n8n...)
    webhook_url: Optional[str] = None
    currency: str = "$"
    time_zone: Optional[str] = None  # Zona IANA del negocio. Sin configurar usa la fecha del servidor.
    lang: str = "es"  # idioma del espacio (webhook y valores por defecto)
    # Campos propios del espacio: [{"key","label","type","options","show_in_list"}]
    # type: text | number | date | select | bool
    field_defs: list = Field(default_factory=list, sa_column=Column(JSON))
    # Avisar cuando un lote venza dentro de estos días
    expiry_warning_days: int = 3
    created_at: datetime = Field(default_factory=now)


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    email: str = Field(index=True, unique=True)
    name: str
    password_hash: str
    role: str = "member"  # owner | member  (dentro de su espacio)
    # Administra el servidor (correo, dirección pública, registro). El primer usuario lo es.
    is_admin: bool = False
    active: bool = True
    lang: str = "es"  # idioma de la interfaz, correos y notificaciones (es | en)
    # Recibir avisos por correo (sólo si el servidor tiene SMTP configurado)
    email_alerts: bool = True
    created_at: datetime = Field(default_factory=now)


class PushSubscription(SQLModel, table=True):
    """Un dispositivo/navegador suscrito a notificaciones push."""
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    endpoint: str = Field(unique=True)
    p256dh: str
    auth: str
    user_agent: Optional[str] = None
    created_at: datetime = Field(default_factory=now)


class PasswordReset(SQLModel, table=True):
    """Token de un solo uso para recuperar la contraseña (se guarda sólo su hash)."""
    token_hash: str = Field(primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    created_at: datetime = Field(default_factory=now)


class AppConfig(SQLModel, table=True):
    """Valores internos persistentes (p. ej. claves VAPID autogeneradas)."""
    key: str = Field(primary_key=True)
    value: str


class Session(SQLModel, table=True):
    token: str = Field(primary_key=True)  # sha256 del token (nunca el token en claro)
    user_id: int = Field(foreign_key="user.id", index=True)
    created_at: datetime = Field(default_factory=now)
    last_seen: Optional[datetime] = None
    # Nombre del dispositivo para apps de escritorio (None = navegador)
    device_name: Optional[str] = None
    user_agent: Optional[str] = None


class Category(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    name: str


class Location(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    name: str


class Item(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    name: str
    code: Optional[str] = Field(default=None, index=True)  # SKU / código de barras / referencia interna
    category_id: Optional[int] = Field(default=None, foreign_key="category.id")
    location_id: Optional[int] = Field(default=None, foreign_key="location.id")
    unit: str = "pz"
    quantity: float = 0
    # Punto de reorden: al llegar a este nivel (o menos) se agrega a la lista
    min_quantity: float = 0
    # Nivel ideal tras reabastecer (si es 0 se usa 2x el mínimo)
    target_quantity: float = 0
    # Se compra en múltiplos de esto (p. ej. paquete de 6)
    pack_size: float = 1
    lead_time_days: Optional[int] = None  # None => usa el del workspace
    supplier: Optional[str] = None  # tienda / proveedor
    unit_cost: Optional[float] = None
    notes: Optional[str] = None
    # Campos libres por giro (caducidad, marca, talla, lote...)
    custom: dict = Field(default_factory=dict, sa_column=Column(JSON))
    # Controlar caducidad por lote (FEFO: se consume primero lo que vence antes)
    track_expiry: bool = False
    active: bool = True
    created_at: datetime = Field(default_factory=now)
    updated_at: datetime = Field(default_factory=now)


class Recipe(SQLModel, table=True):
    output_id: int = Field(primary_key=True, foreign_key="item.id")
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    output_quantity: float
    output_unit: str
    ingredients: list = Field(sa_column=Column(JSON, nullable=False))
    revision: int = 1


class ProductionRun(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("workspace_id", "request_id"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    request_id: str
    recipe_id: int = Field(foreign_key="recipe.output_id")
    revision: int
    batches: int
    result: dict = Field(sa_column=Column(JSON, nullable=False))


class Movement(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    item_id: int = Field(foreign_key="item.id", index=True)
    user_id: Optional[int] = Field(default=None, foreign_key="user.id")
    # in: entrada/compra · out: consumo/venta · adjust: conteo/corrección
    # waste: merma (vencido, roto...). No cuenta como consumo para el pronóstico.
    kind: str
    delta: float
    quantity_after: float
    note: Optional[str] = None
    expires_on: Optional[date] = None
    lot: Optional[str] = None
    created_at: datetime = Field(default_factory=now, index=True)


class Batch(SQLModel, table=True):
    """Lote de un artículo con control de caducidad. La suma de sus cantidades
    es igual a la existencia del artículo."""
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    item_id: int = Field(foreign_key="item.id", index=True)
    quantity: float
    expires_on: Optional[date] = Field(default=None, index=True)
    lot: Optional[str] = None
    received_at: datetime = Field(default_factory=now)


class ShoppingList(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    status: str = "open"  # open | done
    created_at: datetime = Field(default_factory=now)
    completed_at: Optional[datetime] = None


class ShoppingLine(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    list_id: int = Field(foreign_key="shoppinglist.id", index=True)
    item_id: Optional[int] = Field(default=None, foreign_key="item.id")
    # Para líneas libres que no están en el inventario
    label: Optional[str] = None
    quantity: float = 1
    unit: Optional[str] = None
    source: str = "auto"  # auto | manual
    reason: Optional[str] = None
    edited: bool = False  # si el usuario la modificó, la regeneración no la toca
    checked: bool = False
    expires_on: Optional[date] = None  # caducidad de lo comprado (si se controla)


class Alert(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    workspace_id: int = Field(foreign_key="workspace.id", index=True)
    item_id: int = Field(foreign_key="item.id", index=True)
    kind: str  # existencias: out | low | forecast · caducidad: expired | expiring
    message: str
    created_at: datetime = Field(default_factory=now)
    resolved_at: Optional[datetime] = None
    seen: bool = False
