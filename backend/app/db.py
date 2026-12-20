import logging
import os

from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel, create_engine

log = logging.getLogger("bienabasto.db")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./data/bienabasto.db")

if DATABASE_URL.startswith("sqlite"):
    path = DATABASE_URL.split("///", 1)[-1]
    if path and path != ":memory:":
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # Sesión en UTC: las marcas de tiempo no dependen de la zona horaria del servidor
    connect_args = {"options": "-c timezone=utc"} if DATABASE_URL.startswith("postgresql") else {}
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)


def _ensure_columns() -> None:
    """Migración mínima: agrega columnas nuevas a tablas existentes.

    `create_all` crea tablas faltantes pero no columnas nuevas. Esto cubre el caso
    habitual de evolución (agregar campos opcionales) sin requerir Alembic.
    """
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())
    with engine.begin() as conn:
        for table in SQLModel.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl_type = col.type.compile(dialect=engine.dialect)
                default = ""
                if col.default is not None and getattr(col.default, "is_scalar", False):
                    v = col.default.arg
                    if isinstance(v, bool):
                        v = ("TRUE" if v else "FALSE") if engine.dialect.name != "sqlite" else int(v)
                    elif isinstance(v, str):
                        v = "'" + v.replace("'", "''") + "'"
                    default = f" DEFAULT {v}"
                prep = engine.dialect.identifier_preparer
                conn.execute(text(f"ALTER TABLE {prep.quote(table.name)} ADD COLUMN {prep.quote(col.name)} {ddl_type}{default}"))
                log.info("Columna agregada: %s.%s", table.name, col.name)


def lock_setup(conn) -> None:
    """Serializa el primer registro y la restauración inicial en la misma transacción."""
    if conn.dialect.name == "postgresql":
        conn.execute(text("SELECT pg_advisory_xact_lock(7281001)"))
    else:
        # SQLite reserva el turno de escritura incluso si la tabla está vacía.
        conn.execute(text("UPDATE workspace SET name = name WHERE 1 = 0"))


def init_db() -> None:
    from . import models  # noqa: F401  (registra tablas)
    SQLModel.metadata.create_all(engine)
    _ensure_columns()
    load_server_settings()
    _ensure_server_admin()


def load_server_settings() -> None:
    """Carga en memoria los ajustes del servidor guardados desde la app."""
    from sqlmodel import select

    from . import config
    from .models import AppConfig
    with Session(engine) as db:
        rows = db.exec(select(AppConfig).where(AppConfig.key.startswith(config.DB_PREFIX))).all()
        config.load_saved({r.key[len(config.DB_PREFIX):]: r.value for r in rows})


def _ensure_server_admin() -> None:
    """Instalaciones anteriores: si nadie administra el servidor, lo hace el primer usuario."""
    from sqlmodel import select

    from .models import User
    with Session(engine) as db:
        if db.exec(select(User).where(User.is_admin == True)).first():  # noqa: E712
            return
        first = db.exec(select(User).order_by(User.id)).first()
        if first:
            first.is_admin = True
            db.add(first)
            db.commit()


def get_db():
    with Session(engine) as s:
        yield s
