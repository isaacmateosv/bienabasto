"""Copias de seguridad y migración entre instalaciones, desde la app.

- `export_backup()` genera un archivo JSON con todos los datos (no depende de la base de datos:
  sirve para pasar de SQLite a PostgreSQL, de un servidor a otro o como respaldo).
- `read_upload()` acepta ese JSON o directamente un archivo de base de datos SQLite
  (`bienabasto.db`), incluso de una versión anterior con menos columnas.
- `restore()` reemplaza todos los datos del servidor por los del archivo.

No se copian las sesiones ni los enlaces de recuperación de contraseña: tras restaurar,
cada quien vuelve a iniciar sesión con su correo y contraseña de siempre.
"""
import json
import os
import tempfile
from datetime import date, datetime
from typing import Dict, List

from sqlalchemy import Boolean, Date, DateTime, Float, Integer, create_engine, delete, func, insert, inspect, select, text
from sqlmodel import SQLModel

from .db import engine, lock_setup
from .models import User, utc

FORMAT = "bienabasto-backup"
FORMAT_VERSION = 1
SKIP = {"session", "passwordreset"}  # se regeneran solas; no tiene sentido llevarlas
MAX_BYTES = 200 * 1024 * 1024


class AlreadyInitialized(Exception):
    """Otra persona terminó de configurar el servidor durante la carga."""


class BackupError(ValueError):
    """Archivo que no se puede restaurar. `key` es un texto traducible con {parámetros}."""

    def __init__(self, key: str, **kw):
        super().__init__(key)
        self.key, self.kw = key, kw


def _tables():
    from . import models  # noqa: F401  (registra tablas)
    return [t for t in SQLModel.metadata.sorted_tables if t.name not in SKIP]


def _jsonable(v):
    if isinstance(v, datetime):
        return utc(v).isoformat()
    if isinstance(v, date):
        return v.isoformat()
    return v


def export_backup(app_version: str) -> dict:
    tables = {}
    with engine.connect() as conn:
        # Todas las tablas deben reflejar el mismo instante, incluso si alguien produce durante la copia.
        if conn.dialect.name == "postgresql":
            conn = conn.execution_options(isolation_level="REPEATABLE READ")
        elif conn.dialect.name == "sqlite":
            conn.exec_driver_sql("BEGIN")
        for t in _tables():
            rows = conn.execute(select(t)).mappings().all()
            tables[t.name] = [{k: _jsonable(v) for k, v in r.items()} for r in rows]
    return {"format": FORMAT, "version": FORMAT_VERSION, "app_version": app_version,
            "created_at": utc(datetime.utcnow()).isoformat(), "tables": tables}


def _from_sqlite_file(data: bytes) -> Dict[str, List[dict]]:
    """Lee un archivo SQLite de BienAbasto con los tipos de la versión actual."""
    fd, path = tempfile.mkstemp(suffix=".db")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        src = create_engine(f"sqlite:///{path}")
        try:
            insp = inspect(src)
            present = set(insp.get_table_names())
            if not {"workspace", "user"} <= present:
                raise BackupError("El archivo no es una base de datos de BienAbasto")
            out = {}
            with src.connect() as conn:
                for t in _tables():
                    if t.name not in present:
                        continue
                    have = {c["name"] for c in insp.get_columns(t.name)}
                    cols = [c for c in t.columns if c.name in have]
                    out[t.name] = [dict(r) for r in conn.execute(select(*cols)).mappings().all()]
            return out
        finally:
            src.dispose()
    except BackupError:
        raise
    except Exception:  # noqa: BLE001
        raise BackupError("No se pudo leer el archivo de base de datos")
    finally:
        os.unlink(path)


def read_upload(data: bytes) -> Dict[str, List[dict]]:
    if not data:
        raise BackupError("El archivo está vacío")
    if len(data) > MAX_BYTES:
        raise BackupError("El archivo es demasiado grande")
    if data[:16] == b"SQLite format 3\x00":
        return _from_sqlite_file(data)
    try:
        doc = json.loads(data.decode("utf-8-sig"))
    except Exception:  # noqa: BLE001
        raise BackupError("El archivo no es una copia de BienAbasto ni una base de datos SQLite")
    if not isinstance(doc, dict) or doc.get("format") != FORMAT or not isinstance(doc.get("tables"), dict):
        raise BackupError("El archivo no es una copia de BienAbasto ni una base de datos SQLite")
    if type(doc.get("version", 1)) is not int:
        raise BackupError("La copia está dañada")
    if doc.get("version", 1) > FORMAT_VERSION:
        raise BackupError("La copia es de una versión más nueva de BienAbasto; actualiza este servidor primero")
    return doc["tables"]


def _coerce(col, v):
    """Convierte un valor (de JSON o de una base vieja) al tipo de la columna actual."""
    if v is None:
        return None
    kind = col.type
    # Las versiones nuevas de SQLModel envuelven los tipos (TypeDecorator): se mira el tipo de fondo
    impl = getattr(kind, "impl", None)
    if impl is not None:
        kind = impl() if isinstance(impl, type) else impl
    try:
        py = kind.python_type
    except (NotImplementedError, AttributeError):
        py = None
    if py is datetime and not isinstance(kind, DateTime):
        kind = DateTime()
    elif py is date and not isinstance(kind, Date):
        kind = Date()
    if isinstance(kind, DateTime):
        return utc(datetime.fromisoformat(v) if isinstance(v, str) else v)
    if isinstance(kind, Date) and isinstance(v, str):
        return date.fromisoformat(v[:10])
    if isinstance(kind, Boolean):
        return bool(v)
    if isinstance(kind, Integer) and not isinstance(v, bool):
        return int(v)
    if isinstance(kind, Float):
        return float(v)
    return v


def _default(col):
    d = col.default
    if d is None:
        return None
    if getattr(d, "is_callable", False):
        try:
            return d.arg(None)
        except TypeError:
            return d.arg()
    return d.arg if getattr(d, "is_scalar", False) else None


def _prepare(t, rows: List[dict]) -> List[dict]:
    out = []
    for r in rows:
        if not isinstance(r, dict):
            raise BackupError("La copia está dañada")
        row = {}
        for col in t.columns:
            if col.name in r:
                row[col.name] = _coerce(col, r[col.name])
            elif not col.primary_key:
                row[col.name] = _default(col)  # columnas que la versión anterior no tenía
        out.append(row)
    return out


def summarize(tables: Dict[str, List[dict]]) -> dict:
    return {"workspaces": len(tables.get("workspace", [])), "users": len(tables.get("user", [])),
            "items": len(tables.get("item", [])), "movements": len(tables.get("movement", []))}


def restore(tables: Dict[str, List[dict]], *, empty_only: bool = False) -> dict:
    """Reemplaza todos los datos por los de la copia, en una sola transacción."""
    if not tables.get("user"):
        raise BackupError("La copia no tiene usuarios")
    if not tables.get("workspace") or not all(isinstance(rows, list) for rows in tables.values()):
        raise BackupError("La copia está dañada")
    try:
        prepared = [(t, _prepare(t, tables.get(t.name) or [])) for t in _tables()]
    except (ValueError, TypeError, OverflowError, AttributeError) as e:
        raise BackupError("La copia está dañada") from e
    every = list(SQLModel.metadata.sorted_tables)
    try:
        with engine.begin() as conn:
            if empty_only:
                # El registro pudo completarse mientras el archivo se subía o se validaba.
                lock_setup(conn)
                if conn.execute(select(User.id).limit(1)).first() is not None:
                    raise AlreadyInitialized()
            for t in reversed(every):
                conn.execute(delete(t))
            for t, rows in prepared:
                if rows:
                    conn.execute(insert(t), rows)
            if engine.dialect.name == "postgresql":
                # Que los próximos registros sigan después de los ids restaurados
                for t, _ in prepared:
                    if "id" in t.c and isinstance(t.c.id.type, Integer):
                        top = conn.execute(select(func.max(t.c.id))).scalar()
                        conn.execute(text("SELECT setval(pg_get_serial_sequence(:t, 'id'), :v, :called)"),
                                     {"t": engine.dialect.identifier_preparer.quote(t.name),
                                      "v": top or 1, "called": bool(top)})
    except (AlreadyInitialized, BackupError):
        raise
    except Exception as e:  # noqa: BLE001
        raise BackupError("No se pudo restaurar la copia: {e}", e=str(e).splitlines()[0][:200]) from e
    from .db import _ensure_server_admin, load_server_settings
    load_server_settings()
    _ensure_server_admin()
    return summarize(tables)
