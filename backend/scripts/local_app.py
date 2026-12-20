"""Edición para una computadora. El ejecutable lleva Python, la interfaz y el servidor."""
import json
import locale
import logging
import os
import socket
import sys
import tempfile
import threading
import time
import webbrowser
from pathlib import Path
from urllib.request import urlopen


def data_folder():
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/BienAbasto Local"
    return Path(os.getenv("LOCALAPPDATA") or Path.home()) / "BienAbasto Local"


def serve(root, check=False):
    import uvicorn

    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    assets = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[2]))
    version = (assets / "VERSION").read_text().strip() if (assets / "VERSION").exists() else "dev"
    os.environ.update(
        DATABASE_URL="sqlite:///" + (root / "inventory.db").as_posix(),
        FRONTEND_DIR=str(assets / "frontend"), APP_VERSION=version, BIENABASTO_LOCAL="1",
        BACKUP_DIR=str(root / "backups"), BACKUP_KEY_FILE=str(root / "private" / "recovery.key"),
        ALLOW_SIGNUP="false",
    )
    for key in ("BIENABASTO_UPDATE_DIR", "SETUP_CODE"):
        os.environ.pop(key, None)
    if not check:
        logging.basicConfig(filename=root / "local.log", level=logging.WARNING)
    spanish = (locale.getlocale()[0] or os.getenv("LANG", "es")).lower().startswith(("es", "spanish"))
    if sys.platform == "darwin":
        import subprocess
        try:
            lang = subprocess.check_output(["/usr/bin/defaults", "read", "-g", "AppleLocale"], timeout=3)
            spanish = lang.lower().startswith(b"es")
        except (OSError, subprocess.SubprocessError):
            pass

    def tr(es, en):
        return es if spanish else en

    sock = socket.socket()
    try:
        sock.bind(("127.0.0.1", 0 if check else 8000))
    except OSError as exc:
        sock.close()
        with urlopen("http://127.0.0.1:8000/api/config", timeout=3) as res:
            if "can_restore" not in json.load(res):
                raise ValueError("Port in use") from exc
        webbrowser.open("http://127.0.0.1:8000/")
        return

    url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
    from app.main import app, engine

    server = uvicorn.Server(uvicorn.Config(app, log_config=None, loop="asyncio", http="h11",
                                           ws="none", lifespan="on", access_log=False, proxy_headers=False))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 45
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.05)
        with urlopen(url + "api/health", timeout=5) as response:
            if not json.load(response).get("ok"):
                raise RuntimeError("Database unavailable")
        if check:
            with urlopen(url, timeout=5) as page:
                if b"BienAbasto" not in page.read():
                    raise RuntimeError("Missing frontend")
            with urlopen(url + "static/app.js", timeout=5) as script:
                if not script.read():
                    raise RuntimeError("Missing scripts")
            return
        import tkinter as tk
        from tkinter import messagebox, ttk

        window = tk.Tk()
        window.title("BienAbasto Local")
        window.resizable(False, False)
        frame = ttk.Frame(window, padding=24)
        frame.pack()
        ttk.Label(frame, text="BienAbasto Local   " + version, font=("", 17, "bold")).pack(anchor="w")
        ttk.Label(frame, text=tr("La app está lista. Puedes minimizar esta ventana mientras trabajas.",
                                 "The app is ready. You can minimize this window while you work."),
                  wraplength=345).pack(anchor="w", pady=12)
        ttk.Button(frame, text=tr("Abrir BienAbasto", "Open BienAbasto"),
                   command=lambda: webbrowser.open(url)).pack(fill="x")
        ttk.Label(frame, text=url).pack(pady=8)

        def quit_app():
            if messagebox.askyesno("BienAbasto", tr("¿Cerrar BienAbasto? Guarda tus cambios en el navegador antes de salir.",
                                                     "Quit BienAbasto? Save your changes in the browser before quitting.")):
                window.destroy()

        window.protocol("WM_DELETE_WINDOW", quit_app)
        ttk.Button(frame, text=tr("Cerrar BienAbasto", "Quit BienAbasto"), command=quit_app).pack(fill="x")
        window.after(150, lambda: webbrowser.open(url))
        window.mainloop()
    finally:
        server.should_exit = True
        thread.join(timeout=15)
        sock.close()
        engine.dispose()


if __name__ == "__main__":
    os.umask(0o077)
    if "--self-test" in sys.argv:
        try:
            with tempfile.TemporaryDirectory() as tmp:
                serve(Path(tmp), check=True)
        except BaseException:
            import traceback
            Path("local-test-error.log").write_text(traceback.format_exc(), encoding="utf-8")
            sys.exit(1)
    else:
        try:
            serve(data_folder())
        except Exception:
            logging.exception("BienAbasto Local")
            from tkinter import messagebox
            messagebox.showerror("BienAbasto Local", "No se pudo abrir BienAbasto. Revisa si otra app usa el puerto 8000 "
                                 "o si el disco está lleno.\n\nCan't open BienAbasto. Check if port 8000 is in use "
                                 "or your disk is full.")
            sys.exit(1)
