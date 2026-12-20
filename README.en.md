<p align="center"><img src="frontend/icon.svg" width="96" alt="BienAbasto"></p>

<h1 align="center">BienAbasto</h1>
<p align="center"><b>Always well stocked.</b> Inventory, an automatic shopping list and timely alerts, for any kind of business.</p>
<p align="center"><a href="README.md">Español</a> · <b>English</b></p>

[![CI](https://github.com/isaacmateosv/bienabasto/actions/workflows/ci.yml/badge.svg)](https://github.com/isaacmateosv/bienabasto/actions/workflows/ci.yml)
[![Docker](https://github.com/isaacmateosv/bienabasto/actions/workflows/docker.yml/badge.svg)](https://github.com/isaacmateosv/bienabasto/pkgs/container/bienabasto)
[![License: MIT](https://img.shields.io/badge/license-MIT-teal.svg)](LICENSE)

**BienAbasto** ("well stocked" in Spanish) is a self-hosted web app that tells you **what you have**,
**what's running low** and **what to buy or make**. It works for bakeries, households, restaurants,
shops and offices. Each workspace can customize its terminology, categories, units and restocking rules.

**Bilingual (Spanish / English):** everyone picks their language with the switch (side menu, sign-in screen or
*Settings → My account*). Their emails and notifications arrive in that language too. The desktop apps follow
the system language.

> 📖 **How do I use it?** Read the [user manual](frontend/manual/en.md). It's also inside the app, under
> **Help** (side menu), in *Settings* and on the sign-in screen.

## Start here

- **I have an invitation.** Follow the link and choose **Join**. Use the invite code from the owner.
- **I work on one computer.** Download [BienAbasto Local](https://github.com/isaacmateosv/bienabasto/releases/latest) for your computer (Apple Silicon Mac, Intel Mac or Windows x64). Extract the whole ZIP, open **BienAbasto Local** and create your workspace in the browser.
- **We share stock across devices.** Use a hosted server with HTTPS. The menu bar and system tray apps are optional clients for an existing server.

Keep the Local window open or minimized. The built-in server uses SQLite. Data lives in `~/Library/Application Support/BienAbasto Local` on Mac or `%LOCALAPPDATA%\BienAbasto Local` on Windows. If BienAbasto is already running on port 8000, Local opens that server. To update Local, quit and open the new version under the same OS account. The desktop packages do not yet have a commercial code signature and the OS may block them.

## Automatic backups

Local and Compose check for a due backup on startup and every five minutes. They keep 14 daily encrypted backups, 5 manual copies and 3 pre-restore copies. Use **Settings → Server** to download a backup and save your recovery key separately. See the [recovery instructions](frontend/manual/en.md).

Compose stores backups in the `backups` volume and the recovery key in `/data/recovery.key`. To keep copies off-device, set `BACKUP_STORAGE` to a dedicated external folder writable by user 10001. Store your key elsewhere and test recovery regularly. JSON exports and the updater's technical backups require separate protected storage.

## Features

| Need | How it's solved |
|---|---|
| Keep a list of what you have | Inventory with categories, locations, units, supplier, cost, barcode and custom fields |
| See what's running out | −/+ buttons, tap the quantity to type it exactly, **quick count** by location and **barcode scanner** |
| Restock | Items without a recipe go on the shopping list when supplies run low. For items with a recipe, the app suggests how many batches to make. You can still add them to the list manually. |
| Make and sell products | **Production** previews the ingredients needed. Confirming deducts them and adds the finished goods. **Record sale** deducts just the finished goods. Payments and invoicing are handled separately. |
| Get told when to buy | **Push** to phone or computer (even with the app closed), **email**, in-app alerts and **webhooks** (Slack, Discord, ntfy, n8n…) |
| Nothing goes to waste | **Expiry tracking by batch**: what expires first is used first (FEFO), early warnings, and expired stock doesn't count |
| Every business keeps its own data | **Custom fields per workspace** (brand, storage, sale price, size…) with types and validation |
| Share it with family or the team | Multiple users per workspace, joined with an invite code |

Also: movement history, past purchases, estimated total, inventory value, copy or email the list, CSV
import/export, light/dark mode, mobile-first design, an installable PWA, and native
**menu bar (macOS) and system tray (Windows)** apps. Viewing inventory and saving changes
requires a connection to the server.

### Restocking rules

For flour measured in grams, enter a pack size of 1000 and a pack cost of $0.90 for a 1 kg bag.
The app calculates the cost per gram and uses it to estimate the ingredient cost per batch.
Use the same unit for each ingredient in your inventory and recipe.

```
stock        = what you have, not counting expired batches (when expiry is tracked)
daily rate   = usage in the last N days / observed days   (needs ≥ 2 days of history; waste isn't usage)
days left    = stock / daily rate
horizon      = lead time + how often you shop
target level = max(target (or 2× minimum), daily rate × horizon)

Restock when stock ≤ minimum or days left ≤ horizon
Buy = target level − stock, rounded to the nearest pack size (above the minimum)
Make = (target level − stock) / yield per batch, rounded up to at least one whole batch
```

### Business templates

When creating a workspace you pick a template: **Generic, Home, Restaurant, Store, Baking / Pastry
or Office**, in Spanish or English. It preloads terminology, categories, locations, units,
custom fields and settings. Applying a template to an existing workspace updates default terms
and adds missing catalog entries and fields. Everything can be edited later. A new business type
is just one entry in [`backend/app/profiles.py`](backend/app/profiles.py).

## In-app updates

With the updater connected, the server administrator can open **Settings → Server → Updates**
to see the installed version, check for a new version and install it. BienAbasto checks the
latest stable GitHub release every 30 minutes. Before updating, it saves a local backup, pulls
the release image and restarts the app service. If the new image fails to start, it switches
back to the previous app image.

Set this up once on the machine that runs Docker Compose. Run
`python3 backend/scripts/update_agent.py` as a host service with access to Docker. Start the
app with the `docker-compose.yml` and `docker-compose.update.yml` Compose files. For SQLite,
use `docker-compose.sqlite.yml` as the base file and pass `--compose-file docker-compose.sqlite.yml`
to the host service. Keep the same Compose project name. Local backups are stored in
`backend/data/updater/backups/` by default.

## Architecture

```
browser (vanilla JS SPA + service worker)  ──HTTPS/JSON──▶  FastAPI (Python)
                                                             │  SQLModel / SQLAlchemy
        [optional] Caddy (HTTPS) or Cloudflare tunnel ───────┤
                                                             ▼
                                              SQLite (local)  or  PostgreSQL (Docker)
```

- **A single service** serves the API (`/api/*`, docs at `/api/docs`) and the frontend.
- **No Node and no build step**: the frontend is static files in `frontend/`.
- **Swappable database** via `DATABASE_URL`; new columns are added automatically on upgrade.
- **Desktop apps**: Swift/SwiftUI (macOS) and C#/.NET 8 (Windows). See [desktop/README.md](desktop/README.md).

## Running it

Copy the configuration and adjust it (at least `POSTGRES_PASSWORD`):

```bash
cp .env.example .env
```

**Local trial**

```bash
docker compose up -d
```

Open http://localhost:8000. The image is published at `ghcr.io/isaacmateosv/bienabasto` (amd64 and arm64);
add `--build` to build from source. By default only the host computer can reach this port.
To share it on a trusted local network, set `APP_BIND=0.0.0.0` and recreate the service.
Before exposing an empty installation, set a private `SETUP_CODE` for the first registration
or initial restore, or create the first admin account locally.

**From your computer, through a tunnel** (camera and push need HTTPS):

```bash
cloudflared tunnel --url http://localhost:8000
```

For a permanent tunnel with your own Cloudflare domain set `TUNNEL_TOKEN` and run
`docker compose --profile tunnel up -d`.

**On a server with your own domain** (automatic HTTPS with Caddy): set `DOMAIN`, `APP_URL` and
`APP_BIND=127.0.0.1` in `.env`, then:

```bash
docker compose --profile https up -d
```

**Minimal (one container with SQLite):**

```bash
docker compose -f docker-compose.sqlite.yml up -d
```

**Development without Docker:**

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt
```

```bash
.venv/bin/uvicorn app.main:app --reload
```

For sample data, run `backend/.venv/bin/python backend/scripts/seed_demo.py http://localhost:8000`
from the project root against a test installation.

## Handing the app over to a bakery

For a pilot, use a separate installation for each business. The first account can download or
replace the data of every workspace on the server. A technical operator should set up PostgreSQL
and a stable HTTPS address, then send the team a link and an invite code. Users can add the web app
to their phone's home screen. The optional desktop apps require a running server too.

## Before exposing it to the internet

- [ ] Create your workspace, then turn off "Allow creating new workspaces" in *Settings → Server* (or set
      `ALLOW_SIGNUP=false`). Others join with your invite code.
- [ ] Set a unique `POSTGRES_PASSWORD` before the database starts for the first time.
- [ ] Configure outgoing email and test password recovery from a second device.
- [ ] Select the business time zone in Settings. Use `America/Guayaquil` for mainland Ecuador.
- [ ] Test inventory, production, sales and shopping with a test account.
- [ ] Monitor `/api/health`. It returns 503 when the database check fails.
- [ ] With your own domain: `APP_BIND=127.0.0.1` so traffic only goes through Caddy.
- [ ] Set the public address (*Settings → Server* or `APP_URL`) so emails contain the right links, and `TZ` so
      "today" matches your time zone.
- [ ] Schedule encrypted backups off the server and test recovery on an empty installation.
      A JSON export can contain private keys.
- [ ] Test updates and rollback. The updater can revert the app image. Incompatible database
      changes may require restoring the database backup.

Built in: HTTPS (Caddy or tunnel), login rate limiting per IP and per account, PBKDF2 passwords (min. 8
characters), hashed session tokens with inactivity expiry, revocable device sessions, security headers (CSP,
HSTS, X-Frame-Options, nosniff), per-workspace data isolation, and a non-root, read-only container image with
provenance attestation and SBOM.

All environment variables are documented in [`.env.example`](.env.example). Email, the public address and
workspace sign-up can also be set in the app under *Settings → Server*, which only the server administrator
(the installation's first user) can see. A variable set in the environment wins and shows as locked in the app.

**Email:** in *Settings → Server* pick your provider (Gmail, iCloud, Yahoo, Zoho, Brevo or other), enter the
username and an app password, and send a test email before saving.

## Administration

**Backups and moving servers** (no terminal): under *Settings → Server* you download a backup with all
the data and restore it on another server. A new, empty server offers to restore it on its first screen. It
also accepts a previous installation's `.db` file directly, so you can move from SQLite to PostgreSQL
without losing accounts, history or batches.

```bash
docker compose exec app python -m app.cli reset-password user@example.com
```

```bash
docker compose exec app python -m app.cli users
```

Give server administration to someone else:

```bash
docker compose exec app python -m app.cli make-admin user@example.com
```

## License

[MIT](LICENSE)
