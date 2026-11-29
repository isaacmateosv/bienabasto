<p align="center"><img src="frontend/icon.svg" width="96" alt="BienAbasto"></p>

<h1 align="center">BienAbasto</h1>
<p align="center"><b>Siempre bien abastecido.</b> Inventario, lista de compras automática y avisos a tiempo, para cualquier negocio.</p>
<p align="center"><b>Español</b> · <a href="README.en.md">English</a></p>

[![CI](https://github.com/isaacmateosv/bienabasto/actions/workflows/ci.yml/badge.svg)](https://github.com/isaacmateosv/bienabasto/actions/workflows/ci.yml)
[![Docker](https://github.com/isaacmateosv/bienabasto/actions/workflows/docker.yml/badge.svg)](https://github.com/isaacmateosv/bienabasto/pkgs/container/bienabasto)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-teal.svg)](LICENSE)

**BienAbasto** es una app web para saber **qué tienes**, **qué se está acabando** y **qué hay que comprar**. Arma
la lista de compras sola y te avisa a tiempo. Su núcleo no depende del giro: sirve igual para
un hogar, un restaurante, una tienda o una oficina. Cada espacio solo personaliza la
terminología, los catálogos y los parámetros.

**Bilingüe (español / inglés):** cada persona elige su idioma con el selector (menú lateral, pantalla
de acceso o *Ajustes → Mi cuenta*), y lo recibe también en sus correos y notificaciones. Las apps de
escritorio siguen el idioma del sistema. Para agregar otro idioma basta con un diccionario más en
[`frontend/i18n.js`](frontend/i18n.js) y [`backend/app/i18n.py`](backend/app/i18n.py).

> 📖 **¿Cómo se usa?** Lee el [manual de uso](frontend/manual/es.md). También está dentro de la app,
> en **Ayuda** (menú lateral), en *Ajustes* y en la pantalla de acceso.

## Qué hace

| Necesidad | Cómo lo resuelve |
|---|---|
| Tener enlistado lo que hay | Inventario con categorías, ubicaciones, unidades, proveedor, costo, código de barras y campos libres |
| Ir viendo lo que ya no tienes | Botones −/+, tocar la cantidad para escribirla exacta, **Conteo rápido** por ubicación y **escáner de códigos** |
| Saber qué comprar sin hacer la lista | **Lista de compras automática**: entra todo lo que está bajo el mínimo o que se agotará antes de la próxima compra, con la cantidad sugerida |
| Que avise cuando hay que comprar | **Push** al celular o la computadora (aunque la app esté cerrada), **correo**, avisos dentro de la app y **webhook** (Slack, Discord, ntfy, n8n…) |
| Compartirlo con la familia o el equipo | Varios usuarios por espacio, que se unen con un código de invitación |
| Que no se eche a perder nada | **Caducidad por lote**: se usa primero lo que vence antes, avisa antes de que venza y lo vencido no cuenta como existencia |
| Que cada giro guarde sus datos | **Campos propios por espacio** (marca, conservación, precio de venta, talla…), con tipo y validación |

Además: historial de movimientos, compras anteriores, total estimado, valor del inventario,
copiar la lista como texto o enviarla por correo, importar y exportar CSV, modo
claro/oscuro, diseño móvil y app instalable (PWA). Consultar el inventario y guardar cambios
requiere conexión con el servidor.

### Reglas de reabastecimiento (iguales para cualquier giro)

```
existencia     = lo que hay, sin contar lo vencido (si el artículo controla caducidad)
ritmo diario   = consumo en los últimos N días / días observados   (requiere ≥ 2 días de historial;
                 las mermas no cuentan como consumo)
días restantes = existencia / ritmo diario
horizonte      = días de entrega + cada cuántos días compras
nivel objetivo = max(nivel ideal (o 2× mínimo), ritmo diario × horizonte)

Se agrega a la lista si:  existencia ≤ mínimo   ó   días restantes ≤ horizonte
Cantidad sugerida = nivel objetivo − existencia, redondeada al empaque más cercano
                    (sin quedar nunca en el mínimo o por debajo)
```

Un conteo que baja la existencia se registra como consumo, así que el pronóstico aprende
aunque solo cuentes lo que queda. Si editas una cantidad de la lista, la app respeta tu
cambio. Si quitas una línea, no vuelve a aparecer hasta que el artículo se recupere y vuelva a
necesitarse.

### Caducidad por lote

Se activa por artículo con **«Controlar caducidad»**, porque no todo caduca: la leche sí, el
detergente no. Así funciona:

- Cada entrada (botón **+**, escáner, compra terminada o existencia inicial) pide la **fecha
  de caducidad** y, si quieres, el **lote**. Cada entrada queda como un lote aparte.
- Las salidas consumen **primero lo que vence antes** (FEFO). En la ficha del artículo ves los
  lotes, puedes corregir su fecha o desechar uno.
- **Aviso anticipado**: cuando un lote vence dentro de los días configurados (*Ajustes →
  General*; por defecto 3 en hogar, 2 en restaurante y 7 en tienda u oficina), y otro aviso
  cuando ya venció.
- **Lo vencido no cuenta como existencia útil**. Si tienes 7 L de leche pero 5 están vencidos,
  la app ve 2 y, si eso está bajo el mínimo, lo pone en la lista de compras.
- **Merma**: desechar algo (vencido, roto, echado a perder) resta existencia pero **no cuenta
  como consumo**, así no infla el pronóstico. Queda en el historial como «Merma».
- El panel tiene una sección **Por vencer** con acciones rápidas (usar 1 o desechar).
- Si activas el control en algo que ya tenía existencia, eso queda como un lote «sin fecha» que
  puedes fechar después.

### Campos propios por espacio

En *Ajustes → Campos de los artículos* cada espacio define los datos extra que lleva cada
artículo. Tipos disponibles: **texto, número, fecha, lista de opciones y sí/no**. La app:

- muestra el control adecuado en la ficha (selector de fecha, menú de opciones, casilla…);
- valida los valores (no deja guardar «Tibio» si las opciones son Ambiente/Refrigerado/Congelado);
- los incluye en la búsqueda y como columnas en la exportación e importación CSV;
- muestra en la lista los que marques con «Mostrar en la lista».

Cada plantilla trae campos típicos: *Hogar* → Marca; *Restaurante* → Marca, Conservación y
Alérgenos; *Tienda* → Marca, Precio de venta y Talla/presentación; *Oficina* → Área
solicitante. Renombrar un campo no pierde los datos capturados. Si quitas un campo, sus valores
se conservan como datos libres del artículo, y cada artículo puede tener además datos libres
propios.

### Escáner de códigos de barras

- **Artículos → 📷 Escanear**: si el código existe, abre una ficha rápida para *Usar*, *Agregar*
  o fijar *Hay esto*. Si no existe, ofrece crear el artículo con ese código o asignarlo a uno
  que ya tengas.
- **Lista de compras → 📷 Escanear**: cada producto que escaneas pasa al carrito. Si no estaba
  en la lista, se agrega. Por defecto sigue escaneando uno tras otro.
- Al crear un artículo con un código de producto de consumo, el botón 🔎 busca su nombre en
  [Open Food Facts](https://world.openfoodfacts.org). Solo se envía el código, y solo cuando
  lo pides o al escanear un artículo nuevo sin nombre.
- Usa el lector nativo del navegador (Chrome y Edge en Android) y, si no existe (Safari en
  iPhone, Firefox), carga [ZXing](https://github.com/zxing-js/library) bajo demanda.
- Los **lectores USB o Bluetooth** que "teclean" el código también funcionan: se escribe en el
  campo del escáner.
- ⚠️ La cámara solo funciona por **HTTPS** (túnel o dominio) o en `http://localhost`. Por una IP
  de tu red (`http://192.168…`) no funciona: usa el túnel.

### Notificaciones

| Canal | Qué necesita | Notas |
|---|---|---|
| **Push** | HTTPS (túnel o dominio). Nada más: las claves se generan solas | Cada persona lo activa por dispositivo en *Ajustes → Mis notificaciones*. En **iPhone/iPad** (iOS 16.4+) primero hay que *Agregar a pantalla de inicio* y abrir la app desde ahí |
| **Correo** | *Ajustes → Servidor* (o variables `SMTP_*`) | Cada persona puede apagarlo. Elige tu proveedor (Gmail, iCloud, Yahoo, Zoho, Brevo u otro), escribe usuario y contraseña de aplicación y prueba antes de guardar |
| **Webhook** | URL en *Ajustes → Avisos externos* | Un mensaje por grupo de avisos, para todo el espacio |
| En la app | — | Campana con contador y notificación del navegador mientras la app está abierta |

Los avisos se disparan al cambiar el inventario y en una revisión periódica
(`ALERT_CHECK_MINUTES`). Un mismo aviso no se repite salvo que empeore (por agotarse → bajo
mínimo → agotado).

### Personalización por giro (agnóstico al negocio)

Al crear el espacio eliges una plantilla: **Genérico, Hogar, Restaurante, Tienda,
Repostería / Pastelería u Oficina**. La plantilla precarga la terminología (Artículo/Insumo/Producto, Lista de
compras/Orden de compra/Requisición…), las categorías, ubicaciones y unidades, los campos
propios típicos, los parámetros de compra y los días de aviso de caducidad. Todo se edita
después en **Ajustes**. Al cargar otra plantilla sobre un espacio existente, se actualizan
los términos predeterminados y se agregan las unidades, categorías, ubicaciones y campos que falten.
Para agregar un giro nuevo basta con una entrada en
[`backend/app/profiles.py`](backend/app/profiles.py).

## Actualizaciones desde la app

En una instalación con el actualizador conectado, la persona que administra el servidor abre
**Ajustes → Servidor → Actualizaciones** para ver la versión instalada, buscar una versión
nueva e instalarla. BienAbasto comprueba la última versión estable de GitHub cada 30 minutos.
Al actualizar, guarda una copia local, descarga la imagen de esa versión y reinicia solo la
app. Si la imagen nueva no arranca, vuelve a la imagen anterior.

La configuración inicial se hace una vez en el equipo que ejecuta Docker Compose. Ejecuta
`python3 backend/scripts/update_agent.py` como servicio del host, con acceso a Docker.
Inicia la app con los archivos `docker-compose.yml` y `docker-compose.update.yml` de Compose.
Para la instalación SQLite, usa `docker-compose.sqlite.yml` como archivo base y pasa
`--compose-file docker-compose.sqlite.yml` al servicio del host. Conserva el mismo nombre de
proyecto Compose. Las copias locales quedan en `backend/data/updater/backups/` por defecto.

## Apps de escritorio

App nativa para la **barra de menú de macOS** (Swift/SwiftUI) y para la **bandeja de Windows**
(C#/.NET), con contador de pendientes, avisos nativos, lista de compras para marcar lo comprado e inicio
automático. Se descargan desde *Releases*. Detalles en [desktop/README.md](desktop/README.md).

## Arquitectura

```
navegador (SPA en JS puro + service worker)  ──HTTPS/JSON──▶  FastAPI (Python)
                                                               │  SQLModel / SQLAlchemy
          [opcional] Caddy (HTTPS) o túnel Cloudflare ─────────┤
                                                               ▼
                                                SQLite (local)  ó  PostgreSQL (Docker)
```

- **Un solo servicio** sirve la API (`/api/*`, documentación en `/api/docs`) y el frontend.
- **Sin Node ni paso de build**: el frontend son archivos estáticos en `frontend/`.
- **Base de datos intercambiable** con `DATABASE_URL`. Las columnas nuevas se agregan solas al
  actualizar, sin borrar datos.

```
backend/app/
  models.py     modelo de datos genérico
  logic.py      consumo, pronóstico, lotes/caducidad (FEFO), lista automática, avisos
  fields.py     campos propios por espacio (tipos y validación)
  profiles.py   plantillas por giro
  main.py       API REST + servidor del frontend
  auth.py       usuarios, contraseñas (PBKDF2) y sesiones con caducidad
  security.py   cabeceras de seguridad (CSP, HSTS…) y límite de intentos
  notify.py     webhook, correo SMTP y Web Push (VAPID)
  config.py     variables de entorno
backend/tests/  pruebas (pytest)
frontend/       index.html, app.js, scanner.js, sw.js, styles.css
deploy/         Caddyfile
```

## Cómo ejecutarlo

Las imágenes se publican en `ghcr.io/isaacmateosv/bienabasto` (amd64 y arm64), así que en el servidor solo necesitas `docker-compose.yml`, `.env` y `deploy/Caddyfile`. Para compilar desde el código, agrega `--build`.

Primero copia la configuración y ajústala (al menos `POSTGRES_PASSWORD`):

```bash
cp .env.example .env
```

### 1. Local, en tu red

```bash
docker compose up -d
```

Abre http://localhost:8000. Desde otro dispositivo de tu red funciona en
`http://<ip-de-tu-equipo>:8000`, pero sin cámara ni push, porque no es HTTPS. Para eso usa la
opción 2.

### 2. Desde tu equipo, publicada con un túnel

**Rápido, sin cuenta** (la URL cambia cada vez que lo arrancas):

```bash
cloudflared tunnel --url http://localhost:8000
```

Te da una dirección `https://….trycloudflare.com` con cámara y push funcionando. Otras
alternativas equivalentes: `ngrok http 8000` o `tailscale funnel 8000`.

**Permanente, con tu dominio en Cloudflare**: en Cloudflare Zero Trust → *Networks → Tunnels*
crea un túnel con el *Public hostname* apuntando a `http://app:8000`. Copia el token en
`TUNNEL_TOKEN` (y tu URL en `APP_URL`) dentro de `.env` y ejecuta:

```bash
docker compose --profile tunnel up -d
```

### 3. En un servidor en internet, con dominio propio

Apunta un registro DNS (A/AAAA) de tu dominio a la IP del servidor, abre los puertos 80 y 443 y
define en `.env`: `DOMAIN=inventario.tudominio.com`, `APP_URL=https://inventario.tudominio.com`
y `APP_BIND=127.0.0.1`. Caddy obtiene y renueva el certificado HTTPS solo:

```bash
docker compose --profile https up -d
```

### Versión mínima (un contenedor con SQLite)

```bash
docker compose -f docker-compose.sqlite.yml up -d
```

Se puede combinar con el túnel rápido de la opción 2.

### Sin Docker (desarrollo)

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

```bash
cd backend && .venv/bin/uvicorn app.main:app --reload
```

### Pruebas

```bash
cd backend && .venv/bin/pip install pytest httpx && .venv/bin/python -m pytest -q
```

## Antes de abrirla a internet

- [ ] Crea tu espacio y luego, en *Ajustes → Servidor*, desactiva «Permitir crear espacios nuevos»
      (o pon `ALLOW_SIGNUP=false`). Los demás entran con tu código de invitación.
- [ ] Cambia `POSTGRES_PASSWORD`.
- [ ] Con dominio propio: `APP_BIND=127.0.0.1`, para que solo se entre por Caddy.
- [ ] Define la dirección pública (*Ajustes → Servidor* o `APP_URL`) para que los correos lleven el enlace correcto.
- [ ] Respaldos: el volumen `db_data` (o `app_data` con SQLite). Por ejemplo:
      `docker compose exec db pg_dump -U bienabasto bienabasto > respaldo.sql`

Lo que ya trae: HTTPS (Caddy o túnel), límite de intentos de inicio de sesión por IP y por
cuenta, contraseñas de al menos 8 caracteres con PBKDF2, sesiones que caducan
(`SESSION_DAYS`), cambio de contraseña que cierra las demás sesiones, cabeceras de seguridad
(CSP, HSTS, X-Frame-Options, nosniff) y datos aislados por espacio.

## Variables de entorno

Todas están documentadas en [`.env.example`](.env.example). El correo, la dirección pública y
el registro de espacios también se configuran desde la app en *Ajustes → Servidor* (solo lo ve
quien administra el servidor: el primer usuario de la instalación). Si una variable está definida,
manda sobre la app y ahí aparece bloqueada. Las principales:

| Variable | Por defecto | Uso |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./data/bienabasto.db` | p. ej. `postgresql+psycopg://user:pass@host/db` |
| `APP_URL` | — | URL pública (enlaces en los correos) |
| `ALLOW_SIGNUP` | `true` | `false` = solo se entra con código de invitación |
| `SESSION_DAYS` | `30` | Días que dura una sesión |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` | `10` / `15` | Límite de intentos por cuenta (por IP es 3×) |
| `ALERT_CHECK_MINUTES` | `60` | Frecuencia de la revisión periódica de avisos |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | — | Correo (`SMTP_SECURITY`: `starttls`, `ssl` o `none`) |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | autogenerada | Claves de push. Fíjala si borras la base y no quieres que todos vuelvan a activar los avisos |
| `DOMAIN` / `TUNNEL_TOKEN` | — | Para los perfiles `https` / `tunnel` |
| `APP_BIND`, `APP_PORT` | `0.0.0.0`, `8000` | Dónde escucha el contenedor |

## Siguientes pasos posibles

- Migraciones formales con Alembic, si el esquema empieza a cambiar de formas que no sean
  agregar columnas.
- Varios espacios por usuario y roles más finos (solo lectura, solo compras).
- Inicio de sesión con Google/Microsoft (OAuth) para no manejar contraseñas.

## Administración

- **Copias de seguridad y mudanza** (sin terminal): en *Ajustes → Servidor* se descarga una copia
  con todos los datos y se restaura en otro servidor. Un servidor nuevo y vacío ofrece restaurarla
  desde su primera pantalla. También acepta directamente el `.db` de una instalación anterior, así
  se pasa de SQLite a PostgreSQL sin perder cuentas, historial ni lotes.

- **Recuperar contraseña**: con correo configurado, desde *¿Olvidaste tu contraseña?* (el enlace
  vale 60 minutos y es de un solo uso). Sin correo, quien administra el servidor la restablece:

```bash
docker compose exec app python -m app.cli reset-password correo@ejemplo.com
```

- **Dar la administración del servidor** a otra persona:

```bash
docker compose exec app python -m app.cli make-admin correo@ejemplo.com
```

- **Ver usuarios y espacios**:

```bash
docker compose exec app python -m app.cli users
```
