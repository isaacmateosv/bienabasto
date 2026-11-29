import os
import tempfile

# Base de datos temporal, antes de importar la app
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"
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
