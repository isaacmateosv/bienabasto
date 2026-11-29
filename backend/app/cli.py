"""Tareas de administración desde la terminal.

  python -m app.cli reset-password correo@ejemplo.com      (pide la contraseña nueva)
  python -m app.cli users                                  (lista usuarios y espacios)
  python -m app.cli make-admin correo@ejemplo.com          (le da la administración del servidor)

Con Docker:
  docker compose exec app python -m app.cli reset-password correo@ejemplo.com
"""
import getpass
import sys

from sqlmodel import Session as DB
from sqlmodel import select

from .auth import hash_password
from .db import engine, init_db
from .models import Session, User, Workspace


def reset_password(email: str) -> int:
    with DB(engine) as db:
        user = db.exec(select(User).where(User.email == email.strip().lower())).first()
        if not user:
            print(f"No existe un usuario con el correo {email}")
            return 1
        pw = getpass.getpass("Contraseña nueva (mín. 8): ")
        if len(pw) < 8 or pw != getpass.getpass("Repítela: "):
            print("Las contraseñas no coinciden o son muy cortas")
            return 1
        user.password_hash = hash_password(pw)
        db.add(user)
        for s in db.exec(select(Session).where(Session.user_id == user.id)):
            db.delete(s)
        db.commit()
        print(f"Contraseña de {user.email} actualizada; sus sesiones se cerraron.")
        return 0


def make_admin(email: str) -> int:
    with DB(engine) as db:
        user = db.exec(select(User).where(User.email == email.strip().lower())).first()
        if not user:
            print(f"No existe un usuario con el correo {email}")
            return 1
        user.is_admin = True
        db.add(user)
        db.commit()
        print(f"{user.email} ahora administra el servidor (Ajustes → Servidor).")
        return 0


def list_users() -> int:
    with DB(engine) as db:
        spaces = {w.id: w.name for w in db.exec(select(Workspace))}
        for u in db.exec(select(User).order_by(User.workspace_id)):
            admin = "  [admin servidor]" if u.is_admin else ""
            print(f"{u.email:35} {u.role:7} {spaces.get(u.workspace_id, '?')}{admin}")
    return 0


def main(argv) -> int:
    init_db()
    if len(argv) >= 2 and argv[0] == "reset-password":
        return reset_password(argv[1])
    if len(argv) >= 2 and argv[0] == "make-admin":
        return make_admin(argv[1])
    if argv[:1] == ["users"]:
        return list_users()
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
