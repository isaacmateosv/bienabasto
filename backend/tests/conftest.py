import os
import tempfile

os.environ.pop("BACKUP_DIR", None)
os.environ.pop("BACKUP_KEY_FILE", None)
os.environ.pop("SETUP_CODE", None)

# Base de datos temporal, antes de importar la app
test_pg = os.getenv("BIENABASTO_TEST_POSTGRES")
if test_pg:
    from sqlalchemy.engine import make_url

    url = make_url(test_pg)
    if url.get_backend_name() != "postgresql" or not (url.database or "").endswith("_test"):
        raise RuntimeError("Usa una base PostgreSQL desechable cuyo nombre termine en _test")
os.environ["DATABASE_URL"] = test_pg or f"sqlite:///{tempfile.mkdtemp()}/test.db"
os.environ.setdefault("ALERT_CHECK_MINUTES", "600")

import pytest  # noqa: E402

from app import config, notify  # noqa: E402
from app.security import limiter  # noqa: E402


@pytest.fixture(autouse=True)
def _isolation(monkeypatch):
    limiter.clear()
    saved = dict(config._saved)
    # Los avisos se despachan en el mismo hilo para poder verificarlos
    monkeypatch.setattr(notify, "_bg", lambda fn, *a: fn(*a))
    yield
    config.load_saved(saved)
