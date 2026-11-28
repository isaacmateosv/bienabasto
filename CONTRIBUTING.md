# Cómo contribuir

¡Gracias por tu interés! Issues y pull requests son bienvenidos.

## Entorno de desarrollo

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt pytest httpx ruff
.venv/bin/uvicorn app.main:app --reload          # http://localhost:8000
.venv/bin/python scripts/seed_demo.py http://localhost:8000   # datos de ejemplo
```

El frontend son archivos estáticos (`frontend/`): no hay paso de compilación. Recarga el navegador
para ver los cambios.

## Antes de abrir un PR

```bash
cd backend && .venv/bin/ruff check . && .venv/bin/python -m pytest -q
```

- Cada cambio de comportamiento lleva su prueba en `backend/tests/`.
- **Agnóstico al giro**: el núcleo no debe saber de «despensas» ni «bodegas». Lo propio de un
  negocio va en una plantilla (`backend/app/profiles.py`) o en los campos propios del espacio.
- Textos de la interfaz en español neutro.

## Apps de escritorio

Las instrucciones para compilarlas están en [desktop/README.md](desktop/README.md).

## Publicar una versión

```bash
git tag v1.2.3 && git push origin v1.2.3
```

El CI publica la imagen `ghcr.io/<usuario>/bienabasto:1.2.3` (y `latest`), compila las apps de
escritorio y crea el *Release* con los instaladores.
