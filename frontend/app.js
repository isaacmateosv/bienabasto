/* BienAbasto — SPA sin dependencias. */
"use strict";

const S = { token: localStorage.getItem("token"), me: null, cats: [], locs: [], items: [], alerts: [] };
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (x) => (x == null ? "" : (+x).toLocaleString(LOCALES[LANG], { maximumFractionDigits: 4, useGrouping: false }));
// También reconoce las abreviaturas de las hojas de costos importadas (GR, LT, etc.).
const measuredUnit = (unit) => /^(g|grs?|kgs?|mg|lbs?|oz|fl oz|l|lts?|ml|cl|dl|gal|galón|galones|gallons?|gramos?|kilogramos?|kilos?|libras?|onzas?|litros?|mililitros?|grams?|kilograms?|pounds?|ounces?|lit(er|re)s?|millilit(er|re)s?)\.?$/i.test(unit.trim());
function parseQuantity(value) {
  const trimmed = value.trim();
  return /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed) ? Number(trimmed.replace(",", ".")) : NaN;
}
const T = (k) => (S.me?.workspace.terms || {})[k] || k;
const money = (x) => (x == null ? "" : `${S.me.workspace.currency}${(+x).toLocaleString(LOCALES[LANG], { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const LEVEL_ES = { ok: "Bien", forecast: "Por agotarse", low: "Bajo mínimo", out: "Agotado", expiring: "Por vencer", expired: "Vencido" };
const LEVEL = new Proxy({}, { get: (_, k) => L(LEVEL_ES[k] ?? String(k)) });
const shortDate = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const mon = MONTHS[LANG][m - 1], year = y !== new Date().getFullYear() ? " " + y : "";
  return LANG === "en" ? `${mon} ${d}${year}` : `${d} ${mon}${year}`;
};
const todayISO = () => new Intl.DateTimeFormat("sv-SE", { timeZone: S.me?.workspace.time_zone || undefined }).format(new Date());
const fieldDefs = () => S.me?.workspace.field_defs || [];
const daysText = (n) => (n < 0 ? L(n === -1 ? "venció hace 1 día" : "venció hace {n} días", { n: -n })
  : n === 0 ? L("vence hoy") : n === 1 ? L("vence mañana") : L("vence en {n} días", { n }));

// ---------- API ----------
async function api(path, opts = {}) {
  const headers = { "Content-Type": opts.raw ? "application/octet-stream" : "application/json", "X-Lang": LANG };
  if (S.token) headers.Authorization = "Bearer " + S.token;
  if (opts.recoveryKey) headers["X-Recovery-Key"] = opts.recoveryKey;
  if (opts.setupCode) headers["X-Setup-Code"] = opts.setupCode;
  let res;
  const signal = !opts.method && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20000) : undefined;
  try {
    res = await fetch("/api" + path, {
      method: opts.method || "GET", headers, signal,
      body: opts.raw !== undefined ? opts.raw : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    // fetch solo falla así sin respuesta: servidor apagado, sin red, túnel caído o página abierta como archivo.
    throw new Error(location.protocol === "file:"
      ? L("Abre BienAbasto desde la dirección del servidor (p. ej. http://localhost:8000), no como archivo")
      : navigator.onLine === false ? L("Sin conexión a internet")
      : L("No se pudo conectar con el servidor. Revisa que esté encendido e inténtalo de nuevo."));
  }
  if (res.status === 401 && !path.startsWith("/auth")) { logoutLocal(); throw new Error(L("Sesión expirada")); }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    let msg = data?.detail || ([502, 503, 504].includes(res.status)
      ? L("El servidor no responde ({code}). Inténtalo en un momento.", { code: res.status })
      : L("Error del servidor ({code})", { code: res.status }));
    if (Array.isArray(msg)) msg = L("Revisa los datos: ") + msg.map((d) => d.loc?.slice(-1)[0]).join(", ");
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return data;
}

function toast(msg, error = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show" + (error ? " error" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = ""), 2600);
}
const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

// ---------- Idioma ----------
function langSwitch(extra = "") {
  return `<div class="lang-switch ${extra}" role="group" aria-label="Idioma / Language">${Object.entries(LANGS).map(([k, name]) =>
    `<button type="button" data-lang="${k}" aria-pressed="${k === LANG}" title="${name}" lang="${LOCALES[k]}">${k.toUpperCase()}</button>`).join("")}</div>`;
}

async function changeLang(lang) {
  if (lang === LANG || !LANGS[lang]) return;
  setLang(lang);
  if (S.me) {
    // Se guarda en la cuenta: correos y notificaciones también llegan en este idioma
    try { S.me = await api("/me", { method: "PUT", body: { lang } }); } catch (e) { /* sin conexión: queda local */ }
    await pollAlerts(false);
    shell();
  } else if (location.hash.startsWith("#/ayuda")) {
    renderPublicHelp();
  } else {
    renderAuth(S.authMode || "login");
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]");
  if (b) { e.preventDefault(); changeLang(b.dataset.lang); }
});

// ---------- Auth ----------
function logoutLocal() {
  clearInterval(boot._t);
  S.token = null; S.me = null; S.cfg = null; S.items = []; S.alerts = [];
  $("#modal-root").replaceChildren();
  localStorage.removeItem("token");
  renderAuth();
}

function connectionError(error, target = $("#app")) {
  target.innerHTML = `<main class="auth"><img src="/static/icon.svg" alt="" width="44" height="44">
    <h1>BienAbasto</h1><p role="alert">${esc(error.message)}</p>
    <button class="btn primary" id="retry">${L("Volver a intentar")}</button></main>`;
  $("#retry", target).onclick = () => location.reload();
}

async function renderAuth(mode) {
  let profiles = {};
  try { [profiles, S.cfg] = await Promise.all([api("/profiles"), api("/config")]); } catch (e) { return connectionError(e); }
  mode ||= S.cfg.can_restore ? "new" : "login";
  const signup = S.cfg?.signup_enabled !== false;
  if (mode === "new" && !signup) mode = "login";
  S.authMode = mode;
  document.title = "BienAbasto";
  const HEAD = {
    login: [L("Inicia sesión"), L("Entra con tu correo y contraseña.")],
    new: [L("Crea tu espacio"), L("Tu cuenta y un espacio nuevo para tu inventario, en un paso.")],
    join: [L("Únete a un espacio"), L("Usa el código de invitación que te compartieron.")],
  }[mode];
  const pw = (name, label, ac, min, hint = "") => `
        <label class="field">${label}
          <span class="pw"><input name="${name}" type="password" required minlength="${min}" autocomplete="${ac}">
            <button type="button" class="pw-toggle" aria-label="${L("Mostrar contraseña")}" aria-pressed="false">${L("Mostrar")}</button></span>
          ${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
  $("#app").innerHTML = `
  <div class="auth-wrap">
    <aside class="auth-hero" aria-hidden="true">
      <div class="auth-logo"><img src="/static/icon.svg" alt=""> BienAbasto</div>
      <div>
        <h1>${L("Siempre bien abastecido.")}</h1>
        <p>${L("Lleva el control de lo que tienes y genera tu lista de compras automáticamente.")}</p>
        <ul class="auth-points">
          <li>${L("Lista de compras automática, con cantidades")}</li>
          <li>${L("Avisos antes de que algo se acabe o venza")}</li>
          <li>${L("Para reposterías, hogares, restaurantes, tiendas y oficinas")}</li>
        </ul>
      </div>
      <small>${L("Código abierto · tus datos en tu servidor")}</small>
    </aside>
    <main class="auth-main">
      <div class="auth-top">${langSwitch()}</div>
      <div class="auth">
        <div class="auth-logo-m"><img src="/static/icon.svg" alt=""> BienAbasto</div>
        <h2 class="auth-title">${HEAD[0]}</h2>
        <p class="auth-sub">${HEAD[1]}</p>
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected="${mode === "login"}" data-m="login" class="${mode === "login" ? "on" : ""}">${L("Entrar")}</button>
          ${signup ? `<button role="tab" aria-selected="${mode === "new"}" data-m="new" class="${mode === "new" ? "on" : ""}">${L("Crear espacio")}</button>` : ""}
          <button role="tab" aria-selected="${mode === "join"}" data-m="join" class="${mode === "join" ? "on" : ""}">${L("Unirme")}</button>
        </div>
        ${S.cfg.setup_code_required && mode === "new" ? `<label class="field">${L("Código de activación")}<input type="password" id="setup-code" autocomplete="off" required form="auth-form">
          <span class="hint">${L("Lo proporciona quien instaló el servidor. También se usa para restaurar una copia.")}</span></label>` : ""}
        <form class="stack" id="auth-form">
          ${mode !== "login" ? `<label class="field">${L("Tu nombre")}<input name="name" required autocomplete="name"></label>` : ""}
          <label class="field">${L("Correo")}<input name="email" type="email" required autocomplete="email" placeholder="${L("tu@correo.com")}"></label>
          ${mode === "login" ? pw("password", L("Contraseña"), "current-password", 1)
            : pw("password", L("Contraseña"), "new-password", 8, L("Mínimo 8 caracteres.")) + pw("password2", L("Repite la contraseña"), "new-password", 8)}
          ${mode === "new" ? `
            <label class="field">${L("Nombre del espacio")}<input name="workspace_name" placeholder="${L("Ej. Panadería Central")}" required></label>
            <div><span class="field">${L("¿Para qué lo usarás?")}</span>
            <span class="hint">${L("(ajusta términos y catálogos; podrás cambiarlo)")}</span>
            <div class="profiles" style="margin-top:8px">
              ${Object.entries(profiles).sort(([a], [b]) => (b === "reposteria") - (a === "reposteria")).map(([k, p]) => `<label><input type="radio" name="profile" value="${k}" required>${esc(p.label)}</label>`).join("")}
            </div></div>` : ""}
          ${mode === "join" ? `<label class="field">${L("Código de invitación")}<input name="join_code" required placeholder="${L("Ej. A1B2C3")}" style="text-transform:uppercase">
            <span class="hint">${L("Pídele el código a quien administra el espacio (Ajustes → Miembros).")}</span></label>` : ""}
          <button class="btn primary lg" type="submit">${L(mode === "login" ? "Entrar" : mode === "new" ? "Crear y empezar" : "Unirme")}</button>
          ${mode === "login" ? `<button type="button" class="link-btn" id="forgot">${L("¿Olvidaste tu contraseña?")}</button>` : ""}
        </form>
        ${mode === "login" && signup ? `<p class="auth-alt">${L("¿Primera vez?")} <button type="button" class="link-btn" data-go="new">${L("Crea tu espacio")}</button></p>`
          : mode !== "login" ? `<p class="auth-alt">${L("¿Ya tienes cuenta?")} <button type="button" class="link-btn" data-go="login">${L("Inicia sesión")}</button></p>` : ""}
        ${S.cfg?.can_restore && mode === "new" ? `<div class="restore-offer"><b>${L("¿Vienes de otra instalación?")}</b>
          <span class="hint">${L("Sube tu respaldo (.bab, .json o .db) e inicia sesión con tu cuenta de siempre.")}</span>
          <label class="btn">${L("Restaurar una copia…")}<input type="file" id="setup-restore" accept=".bab,.json,.db,.sqlite,application/json" hidden></label></div>` : ""}
        <p class="auth-alt" style="margin-top:10px"><a href="#/ayuda" class="link-btn">📖 ${L("Manual de uso")}</a></p>
      </div>
    </main>
  </div>`;
  $$("[data-go]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.go)));
  if ($("#setup-restore")) $("#setup-restore").onchange = run(async (e) => {
    const file = e.target.files[0]; e.target.value = ""; if (!file) return;
    if ($("#setup-code") && !$("#setup-code").reportValidity()) return;
    return restoreFile(file, true);
  });
  $$(".pw-toggle").forEach((b) => (b.onclick = () => {
    const i = b.previousElementSibling, show = i.type === "password";
    i.type = show ? "text" : "password";
    b.textContent = show ? L("Ocultar") : L("Mostrar");
    b.setAttribute("aria-pressed", show);
    i.focus();
  }));
  $$(".tabs button").forEach((b) => (b.onclick = () => renderAuth(b.dataset.m)));
  if ($("#forgot")) $("#forgot").onclick = run(async () => {
    if (!S.cfg?.smtp_enabled) return toast(L("Pide a quien administra el servidor que restablezca tu contraseña"), true);
    const email = prompt(L("Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva:"), $("#auth-form").email.value);
    if (!email?.trim()) return;
    await api("/auth/forgot", { method: "POST", body: { email } });
    toast(L("Si el correo está registrado, te llegará un enlace en unos minutos"));
  });
  $("#auth-form").onsubmit = run(async (ev) => {
    ev.preventDefault();
    const { password2, ...form } = Object.fromEntries(new FormData(ev.target));
    if (mode !== "login" && form.password !== password2) {
      ev.target.password2.focus();
      return toast(L("Las contraseñas no coinciden"), true);
    }
    const body = { ...form, lang: LANG };
    if (mode === "new") body.time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const r = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body, setupCode: $("#setup-code")?.value });
    S.token = r.token;
    localStorage.setItem("token", r.token);
    S.me = { user: r.user, workspace: r.workspace };
    S.cfg = null;
    history.replaceState(null, "", mode === "new" ? "#/inventario" : "#/panel");
    await boot();
  });
}

// ---------- Shell ----------
const ROUTES = {
  panel: { ico: "◎", label: () => L("Panel"), view: viewPanel },
  inventario: { ico: "▦", label: () => T("items"), view: viewInventory },
  produccion: { ico: "◈", label: () => L("Producción"), view: viewProduction },
  conteo: { ico: "✎", label: () => L("Conteo"), view: viewCount },
  compras: { ico: "☰", label: () => T("shopping_list"), view: viewShopping },
  historial: { ico: "↺", label: () => L("Historial"), view: viewHistory, hideM: true },
  ajustes: { ico: "⚙", label: () => L("Ajustes"), view: viewSettings },
  ayuda: { ico: "?", label: () => L("Ayuda"), view: viewHelp, hideM: true },
};

function shell() {
  const route = (location.hash.replace("#/", "") || "panel").split("?")[0];
  const unseen = S.alerts.filter((a) => !a.seen).length;
  $("#app").innerHTML = `
  <div class="layout">
    <nav class="side">
      <div class="brand"><img src="/static/icon.svg" alt=""><div>${esc(S.me.workspace.name)}<small>${esc(S.me.user.name)}</small></div></div>
      ${Object.entries(ROUTES).map(([k, r]) => `
        <a href="#/${k}" class="${k === route ? "active" : ""} ${r.hideM ? "hide-m" : ""}">
          <span class="ico" aria-hidden="true">${r.ico}</span><span class="nav-long">${esc(r.label())}</span>
          <span class="nav-short">${esc(k === "panel" && LANG === "en" ? "Home" : k === "produccion" ? L("Tandas") : k === "compras" && r.label() === L("Lista de compras") ? L("Compras") : r.label())}</span>
          ${k === "panel" && unseen ? `<span class="badge">${unseen}</span>` : ""}
          ${k === "compras" && S.pending ? `<span class="badge" style="background:var(--brand);color:var(--brand-ink)">${S.pending}</span>` : ""}
        </a>`).join("")}
      <div class="spacer"></div>
      <div class="hide-m nav-lang">${langSwitch()}</div>
      <a href="#" id="logout" class="hide-m"><span class="ico">⎋</span><span>${L("Cerrar sesión")}</span></a>
    </nav>
    <main id="view"><p role="status" class="hint">${L("Cargando…")}</p></main>
  </div>`;
  $("#logout").onclick = run(async (e) => { e.preventDefault(); await api("/auth/logout", { method: "POST" }).catch(() => {}); logoutLocal(); });
  const r = ROUTES[route] || ROUTES.panel;
  document.title = `${r.label()} · ${S.me.workspace.name}`;
  const view = $("#view");
  r.view(view).catch((e) => { if (view.isConnected) connectionError(e, view); });
}

async function loadCatalogs() {
  [S.cats, S.locs] = await Promise.all([api("/categories"), api("/locations")]);
}
const catName = (id) => S.cats.find((c) => c.id === id)?.name || "";
const locName = (id) => S.locs.find((c) => c.id === id)?.name || "";

// ---------- Avisos (polling + notificaciones del navegador) ----------
async function pollAlerts(notifyNew = true) {
  try {
    const prev = new Set(S.alerts.map((a) => a.id));
    S.alerts = await api("/alerts");
    const fresh = S.alerts.filter((a) => !prev.has(a.id) && !a.seen);
    // Si el dispositivo ya recibe push, el aviso llega por ahí (evita duplicados)
    if (notifyNew && !S.pushOn && prev.size && fresh.length && "Notification" in window && Notification.permission === "granted") {
      new Notification(L("{ws}: hay que reabastecer", { ws: S.me.workspace.name }), { body: fresh.map((a) => a.message).join("\n"), icon: "/static/icon.svg" });
    }
    const badge = $('nav a[href="#/panel"] .badge');
    const unseen = S.alerts.filter((a) => !a.seen).length;
    if (badge && !unseen) badge.remove();
    else if (badge) badge.textContent = unseen;
    else if (unseen && $('nav a[href="#/panel"]')) $('nav a[href="#/panel"]').insertAdjacentHTML("beforeend", `<span class="badge">${unseen}</span>`);
  } catch (e) { /* silencioso */ }
}

function setPending(n) {
  S.pending = n;
  const a = $('nav a[href="#/compras"]');
  if (!a) return;
  let b = $(".badge", a);
  if (!n) return b?.remove();
  if (!b) { a.insertAdjacentHTML("beforeend", `<span class="badge" style="background:var(--brand);color:var(--brand-ink)"></span>`); b = $(".badge", a); }
  b.textContent = n;
}

// ---------- Componentes ----------
function statusPill(st) { return `<span class="pill ${st.level}">${LEVEL[st.level]}</span>`; }

function stockBar(it) {
  const ref = it.target_quantity || it.min_quantity * 2 || it.status.usable_qty || 1;
  const pct = Math.max(0, Math.min(100, (it.status.usable_qty / ref) * 100));
  return `<div class="bar ${it.status.level}"><i style="width:${pct}%"></i></div>`;
}

function expiryPill(st) {
  if (st.expiry_level === "expired") return `<span class="pill out" title="${L("{q} vencido", { q: num(st.expired_qty) })}">${L("Vencido")}</span>`;
  if (st.expiry_level === "expiring") return `<span class="pill forecast">${L("Vence {date}", { date: shortDate(st.next_expiry) })}</span>`;
  return "";
}

function fieldValue(def, v) {
  if (v == null || v === "") return "";
  if (def.type === "bool") return v ? def.label : "";
  if (def.type === "date") return `${def.label}: ${shortDate(v)}`;
  if (def.type === "number") return `${def.label}: ${num(v)}`;
  return String(v);
}

function itemMeta(it) {
  const parts = [catName(it.category_id), locName(it.location_id)];
  fieldDefs().filter((d) => d.show_in_list).forEach((d) => parts.push(fieldValue(d, (it.custom || {})[d.key])));
  const st = it.status;
  if (st.days_left != null) parts.push(L("~{n} días restantes", { n: Math.max(0, Math.round(st.days_left)) }));
  if (st.reason && st.level !== "ok") parts.push(st.reason);
  else if (st.expired_qty) parts.push(L("{q} vencido", { q: num(st.expired_qty) + " " + it.unit }));
  if (st.next_expiry && st.expiry_level === "none") parts.push(L("Vence {date}", { date: shortDate(st.next_expiry) }));
  return parts.filter(Boolean).map(esc).join(" · ");
}

function itemRow(it) {
  const exact = measuredUnit(it.unit);
  const recipe = it.status.suggested_batches != null;
  const consume = recipe ? L("Vender o usar") : exact ? T("consume") : `${T("consume")} 1 ${it.unit}`;
  const add = exact || recipe || it.track_expiry ? L("Agregar") : L("Agregar {q} {u}", { q: 1, u: it.unit });
  return `<div class="card item" data-id="${it.id}">
    <div class="info" data-edit="${it.id}">
      <div class="name">${esc(it.name)} ${it.status.level !== "ok" ? statusPill(it.status) : ""} ${expiryPill(it.status)}</div>
      <div class="meta">${itemMeta(it)}</div>
      ${recipe ? `<button class="link-btn" data-sell="${it.id}" ${it.status.usable_qty <= 0 ? "disabled" : ""}>${L("Registrar venta")}</button>` : ""}
      ${it.status.suggested_batches ? `<a class="link-btn" href="#/produccion?item=${it.id}">${L(it.status.suggested_batches === 1 ? "Preparar una tanda" : "Preparar {n} tandas", { n: it.status.suggested_batches })}</a>` : ""}
      ${stockBar(it)}
    </div>
    <button class="btn icon" data-mv="out" data-id="${it.id}" ${it.status.usable_qty <= 0 ? "disabled" : ""} aria-label="${esc(consume)} · ${esc(it.name)}" title="${esc(consume)}">−</button>
    <button class="qty qty-btn" data-set="${it.id}" title="${L("Escribir cantidad exacta")}" aria-label="${L("Cantidad de {name}: {q} {u} · Toca para cambiar", { name: esc(it.name), q: num(it.status.usable_qty), u: esc(it.unit) })}">${num(it.status.usable_qty)}<small>${esc(it.unit)}</small></button>
    <button class="btn icon" data-mv="in" data-id="${it.id}" aria-label="${esc(add)} · ${esc(it.name)}" title="${esc(add)}">+</button>
  </div>`;
}

function bindItemRows(root, reload) {
  $$("[data-sell]", root).forEach((button) => (button.onclick = () => {
    const item = S.items.find((row) => row.id === +button.dataset.sell);
    scanSheet(item, reload, { kind: "sale" });
  }));
  $$("[data-mv]", root).forEach((b) => (b.onclick = run(async () => {
    const it = S.items.find((i) => i.id === +b.dataset.id);
    const kind = b.dataset.mv;
    if (measuredUnit(it.unit) || it.status.suggested_batches != null || (kind === "in" && it.track_expiry)) return scanSheet(it, reload, { kind });
    b.disabled = true;
    try {
      await api(`/items/${it.id}/movements`, { method: "POST", body: { kind, amount: 1 } });
      await reload(); pollAlerts();
    } finally {
      b.disabled = false;
    }
  })));
  $$("[data-set]", root).forEach((b) => (b.onclick = run(async () => {
    const it = S.items.find((i) => i.id === +b.dataset.set);
    scanSheet(it, reload, { kind: "adjust" });
  })));
  $$("[data-edit]", root).forEach((el) => (el.onclick = (event) => {
    if (!event.target.closest("a,button")) openItemModal(S.items.find((i) => i.id === +el.dataset.edit), reload);
  }));
}

function modal(html, onMount) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="backdrop"><div class="card modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const close = () => { root.replaceChildren(); document.removeEventListener("keydown", onEscape); };
  const onEscape = (event) => { if (event.key === "Escape") close(); };
  $(".backdrop", root).onclick = (e) => { if (e.target.classList.contains("backdrop")) close(); };
  document.addEventListener("keydown", onEscape);
  onMount?.(root, close);
  if (!root.contains(document.activeElement)) $("input,select", root)?.focus();
  return close;
}

function openItemModal(it, reload, preset = {}) {
  const isNew = !it;
  it = it || { name: "", unit: S.me.workspace.units[0] || "pz", quantity: 0, min_quantity: 1, target_quantity: 0, pack_size: 1, custom: {}, ...preset };
  const opt = (list, sel) => `<option value="">—</option>` + list.map((o) => `<option value="${o.id}" ${o.id === sel ? "selected" : ""}>${esc(o.name)}</option>`).join("");
  const units = [...new Set([...(S.me.workspace.units || []), "g", "kg", it.unit])];
  const defs = fieldDefs();
  const defKeys = new Set(defs.map((d) => d.key));
  const custom = Object.entries(it.custom || {}).filter(([k]) => !defKeys.has(k));  // campos libres
  modal(`
    <h3>${L(isNew ? "Nuevo: {item}" : "Editar: {item}", { item: esc(T("item").toLowerCase()) })}</h3>
    <form class="form" id="item-form">
      <label class="full">${L("Nombre")}<input name="name" value="${esc(it.name)}" required></label>
      <label>${esc(T("category"))}<select name="category_id">${opt(S.cats, it.category_id)}</select></label>
      <label>${esc(T("location"))}<select name="location_id">${opt(S.locs, it.location_id)}</select></label>
      <label>${L("Unidad de medida")}<input name="unit" list="units" value="${esc(it.unit)}" required><datalist id="units">${units.map((u) => `<option value="${esc(u)}">`).join("")}</datalist>
        <div class="hint">${L("Usa unidades para contar, g para gramos o kg para kilogramos. Usa la misma medida para todas las cantidades del artículo.")}</div></label>
      <label>${L("Existencia actual")} <span data-unit></span><input name="quantity" type="number" step="any" min="0" inputmode="decimal" value="${it.quantity}"></label>
      <label>${L("Mínimo (punto de reorden)")} <span data-unit></span><input name="min_quantity" type="number" step="any" min="0" inputmode="decimal" value="${it.min_quantity}">
        <div class="hint">${L(it.status?.suggested_batches != null ? "Al llegar aquí se sugieren tandas." : "Al llegar aquí se agrega a la lista.")}</div></label>
      <label>${L("Nivel ideal")} <span data-unit></span><input name="target_quantity" type="number" step="any" min="0" inputmode="decimal" value="${it.target_quantity}">
        <div class="hint">${L("Cuánto quieres tener tras {verb}. 0 = el doble del mínimo.", { verb: esc(T("restock").toLowerCase()) })}</div></label>
      <label>${L("Se compra en múltiplos de")} <span data-unit></span><input name="pack_size" type="number" step="any" min="0.0001" inputmode="decimal" value="${it.pack_size}">
        <div class="hint">${L("Ejemplos: 12 unidades por docena, 500 g por bolsa o 0,5 kg por bolsa.")}</div></label>
      <label>${esc(T("supplier"))}<input name="supplier" value="${esc(it.supplier || "")}"></label>
      <label id="pack-cost" hidden>${L("Costo por paquete")} <span id="pack-label"></span>
        <input name="pack_cost" type="text" inputmode="decimal" autocomplete="off">
        <span class="hint">${L("Escribe el precio del paquete o el costo unitario. La app calcula el otro valor.")}</span></label>
      <label>${L("Costo por unidad de medida")} <span data-unit></span><input name="unit_cost" type="number" step="any" min="0" inputmode="decimal" value="${it.unit_cost ?? ""}"></label>
      <label>${L("Días de entrega")}<input name="lead_time_days" type="number" min="0" value="${it.lead_time_days ?? ""}" placeholder="${S.me.workspace.default_lead_time_days} ${L("(general)")}"></label>
      <label>${L("Código de barras / SKU")}<span class="row" style="flex-wrap:nowrap;margin-top:4px">
        <input name="code" value="${esc(it.code || "")}" style="margin:0">
        <button type="button" class="btn icon" id="scan-code" title="${L("Escanear")}" aria-label="${L("Escanear código")}">📷</button>
        <button type="button" class="btn icon" id="lookup" title="${L("Buscar nombre del producto (Open Food Facts)")}" aria-label="${L("Buscar nombre por código")}">🔎</button></span></label>
      ${defs.map((d) => fieldInput(d, (it.custom || {})[d.key])).join("")}
      <label class="full">${L("Notas")}<textarea name="notes" rows="2">${esc(it.notes || "")}</textarea></label>
      <div class="full card" style="padding:12px;box-shadow:none">
        <label class="row" style="color:var(--text)"><input type="checkbox" name="track_expiry" ${it.track_expiry ? "checked" : ""}>
          <b>${L("Controlar caducidad")}</b> <span class="hint">${L("· por lote; se usa primero lo que vence antes")}</span></label>
        ${isNew ? `<div class="form" id="initial-exp" style="margin-top:10px;${it.track_expiry ? "" : "display:none"}">
          <label>${L("Caducidad de lo que tienes")}<input name="initial_expires_on" type="date"></label>
          <label>${L("Lote (opcional)")}<input name="initial_lot"></label></div>` : ""}
        ${!isNew && it.track_expiry ? `<div id="batches" style="margin-top:10px"><span class="hint">${L("Cargando lotes…")}</span></div>` : ""}
        ${!isNew && !it.track_expiry ? `<div class="hint" style="margin-top:6px">${L("Al activarlo, lo que ya tienes queda como un lote «sin fecha» que puedes fechar después.")}</div>` : ""}
      </div>
      <div class="full"><label>${L("Otros datos")} <span class="hint">${L("(libres, solo para este {item}; los campos fijos se definen en Ajustes)", { item: esc(T("item").toLowerCase()) })}</span></label>
        <div id="custom" class="stack" style="margin-top:6px">${custom.map(([k, v]) => customRow(k, v)).join("")}</div>
        <button type="button" class="btn sm" id="add-custom" style="margin-top:6px">${L("+ Dato")}</button></div>
    </form>
    ${!isNew && it.status ? `<p class="hint">${L("Consumo promedio: {r} {u}/día", { r: num(it.status.daily_rate), u: esc(it.unit) })}${it.status.days_left != null ? L(" · alcanza para ~{n} días", { n: Math.round(it.status.days_left) }) : L(" · aún sin historial suficiente para pronosticar")}</p>` : ""}
    <div class="actions">
      ${!isNew ? `<button class="btn danger" id="del" type="button">${L("Eliminar")}</button><button class="btn" id="hist" type="button">${L("Historial")}</button><a class="btn" id="item-recipe" href="#/produccion?item=${it.id}">${L("Receta")}</a><span class="grow"></span>` : ""}
      <button class="btn" type="button" id="cancel">${L("Cancelar")}</button>
      <button class="btn primary" type="submit" form="item-form">${L("Guardar")}</button>
    </div>`, (root, close) => {
    $("#cancel", root).onclick = close;
    const form = $("#item-form", root);
    const packCost = form.elements.pack_cost;
    const cost = form.elements.unit_cost;
    const size = form.elements.pack_size;
    // El inventario y las recetas siempre usan el costo por unidad de medida.
    const showPackCost = () => {
      const pack = size.valueAsNumber;
      const enabled = Number.isFinite(pack) && pack > 0 && pack !== 1;
      $("#pack-cost", form).hidden = packCost.disabled = !enabled;
      packCost.setCustomValidity("");
      if (!enabled) return;
      $("#pack-label", form).textContent = `(${num(pack)} ${form.unit.value.trim()})`;
      packCost.value = cost.value === "" ? "" : (cost.valueAsNumber * pack).toLocaleString(LOCALES[LANG], {
        useGrouping: false, maximumFractionDigits: 10,
      });
    };
    packCost.oninput = () => {
      const price = packCost.value.trim() === "" ? null : parseQuantity(packCost.value);
      const valid = price === null || Number.isFinite(price / size.valueAsNumber);
      packCost.setCustomValidity(valid ? "" : L("Cantidad inválida"));
      if (valid) cost.value = price === null ? "" : Number((price / size.valueAsNumber).toPrecision(14));
    };
    cost.oninput = size.oninput = showPackCost;
    const showUnit = () => {
      showPackCost();
      const unit = form.unit.value.trim();
      $$("[data-unit]", form).forEach((label) => { label.textContent = unit ? `(${unit})` : ""; });
    };
    form.unit.oninput = showUnit;
    showUnit();
    const lookup = run(async (auto = false) => {
      const code = form.code.value.trim();
      if (!code) return auto || toast(L("Escribe o escanea un código primero"));
      const p = await Scanner.lookupProduct(code).catch(() => null);
      if (!p) return auto || toast(L("No se encontró en Open Food Facts"));
      const name = [p.name, p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? p.brand : "", p.quantity].filter(Boolean).join(" ");
      if (!form.name.value.trim() || confirm(L("¿Usar el nombre «{name}»?", { name }))) form.name.value = name;
      toast(L("Datos del producto cargados"));
    });
    $("#lookup", root).onclick = () => lookup(false);
    $("#scan-code", root).onclick = () => Scanner.open({ title: L("Escanear código del artículo"), onCode: (code) => {
      form.code.value = code;
      if (!form.name.value.trim()) lookup(true);
    } });
    if (isNew && it.code && !it.name) lookup(true);
    if ($("#initial-exp", root)) form.track_expiry.onchange = (e) => ($("#initial-exp", root).style.display = e.target.checked ? "" : "none");
    if ($("#batches", root)) renderBatches($("#batches", root), it, async () => { await reload(); pollAlerts(); });
    $("#add-custom", root).onclick = () => $("#custom", root).insertAdjacentHTML("beforeend", customRow("", ""));
    $("#custom", root).onclick = (e) => { if (e.target.dataset.rm != null) e.target.closest(".row").remove(); };
    $("#item-form", root).onsubmit = run(async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const unit = f.unit.trim();
      if (!unit) return toast(L("Escribe una unidad de medida"), true);
      if (!isNew && it.track_expiry && !form.track_expiry.checked && !confirm(L("Al desactivar la caducidad perderás las fechas y números de lote. ¿Continuar?"))) return;
      if (!isNew && unit !== it.unit && !confirm(L("¿Cambiar de {old} a {new}? Las cantidades guardadas conservarán su valor numérico.", { old: it.unit, new: unit }))) return;
      const custom = {};
      $$("#custom .row", root).forEach((r) => { const [k, v] = $$("input", r).map((i) => i.value.trim()); if (k) custom[k] = v; });
      $$("[data-fk]", root).forEach((i) => { custom[i.dataset.fk] = i.type === "checkbox" ? i.checked : i.value; });
      const body = {
        updated_at: it.updated_at, name: f.name, code: f.code || null, unit, supplier: f.supplier || null, notes: f.notes || null,
        category_id: f.category_id ? +f.category_id : null, location_id: f.location_id ? +f.location_id : null,
        quantity: +f.quantity || 0, min_quantity: +f.min_quantity || 0, target_quantity: +f.target_quantity || 0,
        pack_size: +f.pack_size || 1, unit_cost: f.unit_cost === "" ? null : +f.unit_cost,
        lead_time_days: f.lead_time_days === "" ? null : +f.lead_time_days, custom,
        track_expiry: !!form.track_expiry.checked,
        initial_expires_on: f.initial_expires_on || null, initial_lot: f.initial_lot || null,
      };
      const submit = $('button[type="submit"]', root);
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await api(isNew ? "/items" : `/items/${it.id}`, { method: isNew ? "POST" : "PUT", body });
      } finally { submit.disabled = false; }
      close(); toast(L("Guardado")); await reload(); pollAlerts();
    });
    if (!isNew) {
      $("#item-recipe", root).onclick = close;
      $("#del", root).onclick = run(async () => {
        if (!confirm(L("¿Eliminar «{name}»? Se conserva su historial.", { name: it.name }))) return;
        await api(`/items/${it.id}`, { method: "DELETE" }); close(); toast(L("Eliminado")); await reload(); pollAlerts();
      });
      $("#hist", root).onclick = () => { close(); location.hash = `#/historial?item=${it.id}`; };
    }
  });
}

async function viewProduction(el) {
  const [items, recipes] = await Promise.all([api("/items"), api("/recipes")]);
  const byId = new Map(items.map((item) => [item.id, item]));
  const byOutput = new Map(recipes.map((recipe) => [recipe.output_id, recipe]));
  el.innerHTML = `<h1>${L("Producción")}</h1>
    <p class="sub">${L("Guarda una receta y registra cuántas tandas preparaste.")}</p>
    ${!recipes.length && S.me.workspace.profile === "reposteria" ? `<p class="hint">${L("Elige lo que vas a preparar. Si vendes donas, selecciona Donas y agrega la harina como ingrediente de su receta.")}</p>` : ""}
    ${items.length ? `<label>${L("Producto terminado")}<select id="recipe-product">
      <option value="">${L("Elige un producto…")}</option>
      ${[true, false].map((saved) => {
        const group = items.filter((item) => byOutput.has(item.id) === saved);
        return !group.length ? "" : `<optgroup label="${L(saved ? "Mis recetas" : "Configurar otra receta")}">
          ${group.map((item) => `<option value="${item.id}">${esc(item.name)}</option>`).join("")}</optgroup>`;
      }).join("")}
    </select></label><div id="recipe-detail" style="margin-top:12px"></div>` : `
    <div class="card empty"><b>${L("Agrega el producto terminado y sus ingredientes al inventario.")}</b>
      <a class="btn" href="#/inventario">${esc(T("items"))}</a></div>`}`;
  const picker = $("#recipe-product", el);
  if (!picker) return;
  const detail = $("#recipe-detail", el);
  const draw = () => {
    const item = byId.get(+picker.value);
    if (!item) {
      detail.innerHTML = "";
      return;
    }
    const recipe = byOutput.get(item.id);
    const priced = recipe && recipe.output_unit === item.unit && recipe.ingredients.every((line) => {
      const ingredient = byId.get(line.item_id);
      return ingredient?.unit === line.unit && ingredient.unit_cost != null;
    });
    const batchCost = priced ? recipe.ingredients.reduce((sum, line) => sum + line.quantity * byId.get(line.item_id).unit_cost, 0) : null;
    detail.innerHTML = `<div class="card">
      <div class="row between"><h2 style="margin:0">${L("Receta de {name}", { name: esc(item.name) })}</h2>
        <button class="btn" id="edit-recipe">${L(recipe ? "Editar receta" : "Configurar receta")}</button></div>
      ${recipe ? `<p>${L("Rendimiento por tanda: {q} {u}", { q: num(recipe.output_quantity), u: esc(recipe.output_unit) })}</p>
        <ul>${recipe.ingredients.map((line) => `<li>${esc(byId.get(line.item_id)?.name || L("Ingrediente eliminado"))}
          · ${num(line.quantity)} ${esc(line.unit)}</li>`).join("")}</ul>
        ${priced ? `<p>${L("Ingredientes por tanda")} <b>${esc(money(batchCost))}</b> · ${esc(money(batchCost / recipe.output_quantity))} / ${esc(recipe.output_unit)}</p>`
          : `<p class="hint">${L("Revisa las unidades y completa el costo de cada ingrediente para ver el costo por tanda.")}</p>`}
        <form id="production-form" class="row">
          <label>${L("Número de tandas")}<input name="batches" type="number" min="1" max="10000" step="1" value="${Math.min(item.status.suggested_batches || 1, 10000)}" required></label>
          <button class="btn primary">${L("Revisar tanda")}</button>
        </form>` : `<p class="hint">${L("Indica cuánto produce una tanda y qué cantidad usa de cada ingrediente.")}</p>`}
    </div>`;
    $("#edit-recipe", detail).onclick = () => openRecipeEditor(item, recipe, items, (updated) => {
      history.replaceState(null, "", "#/produccion?item=" + updated.output_id);
      shell();
      api("/shopping").then((list) => setPending(list.lines.length)).catch(() => {});
    });
    const form = $("#production-form", detail);
    if (form) form.onsubmit = run(async (ev) => {
      ev.preventDefault();
      const batches = +form.elements.batches.value;
      const button = $("button", form);
      button.disabled = true;
      try {
        const preview = await api(`/recipes/${item.id}/preview?batches=${batches}`);
        if (form.isConnected) openProductionPreview(item.id, preview);
      } finally {
        button.disabled = false;
      }
    });
  };
  picker.value = params().get("item") || "";
  picker.onchange = () => {
    history.replaceState(null, "", "#/produccion" + (picker.value ? "?item=" + picker.value : ""));
    draw();
  };
  draw();
}

function openRecipeEditor(item, recipe, items, onSave) {
  const ingredients = items.filter((candidate) => candidate.id !== item.id);
  if (!ingredients.length) return toast(L("Agrega los ingredientes al inventario primero."), true);
  const ingredientRow = (line = {}) => `<div class="row recipe-ingredient">
    <label class="grow">${L("Ingrediente")}<select name="ingredient" required>
      <option value="">${L("Elige un ingrediente…")}</option>
      ${ingredients.map((candidate) => `<option value="${candidate.id}" ${line.item_id === candidate.id ? "selected" : ""}>
        ${esc(candidate.name)} (${esc(candidate.unit)})</option>`).join("")}</select></label>
    <label>${L("Cantidad por tanda")}<input name="amount" inputmode="decimal" value="${line.quantity ? num(line.quantity) : ""}" required></label>
    <button class="btn sm" type="button" data-remove aria-label="${L("Quitar ingrediente")}">×</button>
  </div>`;
  modal(`<h3>${L("Receta de {name}", { name: esc(item.name) })}</h3>
    <form id="recipe-editor" class="stack">
      <label>${L("Rendimiento por tanda")} (${esc(item.unit)})
        <input name="output" inputmode="decimal" value="${num(recipe?.output_quantity ?? 1)}" required></label>
      <p class="hint">${L("Escribe cada cantidad en la unidad que muestra el ingrediente.")}</p>
      <div class="stack" id="recipe-ingredients">
        ${(recipe?.ingredients || [{}]).map(ingredientRow).join("")}
      </div>
      <div class="row"><button type="button" class="btn" id="add-ingredient">${L("Añadir ingrediente")}</button></div>
      <div class="actions"><button type="button" class="btn" id="cancel-recipe">${L("Cancelar")}</button>
        <button class="btn primary" id="save-recipe">${L("Guardar receta")}</button></div>
    </form>`, (root, close) => {
    const rows = $("#recipe-ingredients", root);
    $("#cancel-recipe", root).onclick = close;
    $("#add-ingredient", root).onclick = () => {
      if (rows.children.length >= Math.min(ingredients.length, 50)) return;
      rows.insertAdjacentHTML("beforeend", ingredientRow());
      rows.lastElementChild.querySelector("select").focus();
    };
    rows.onclick = (ev) => {
      const remove = ev.target.closest("[data-remove]");
      if (remove && rows.children.length > 1) remove.closest(".recipe-ingredient").remove();
    };
    const form = $("#recipe-editor", root);
    form.onsubmit = run(async (ev) => {
      ev.preventDefault();
      const output = parseQuantity(form.elements.output.value);
      const lines = $$(".recipe-ingredient", rows).map((row) => ({
        item_id: +$("select", row).value,
        quantity: parseQuantity($("input", row).value),
      }));
      const valid = (quantity) => Number.isFinite(quantity) && quantity > 0 && quantity <= 10000000
        && quantity === Number(quantity.toFixed(4));
      if (!valid(output) || lines.some((line) => !valid(line.quantity))) {
        return toast(L("Usa cantidades mayores que cero, con hasta cuatro decimales."), true);
      }
      if (new Set(lines.map((line) => line.item_id)).size !== lines.length) return toast(L("Cada ingrediente va una sola vez."), true);
      const button = $("#save-recipe", form);
      button.disabled = true;
      try {
        const updated = await api(`/recipes/${item.id}`, { method: "PUT", body: { output_quantity: output, ingredients: lines } });
        close();
        onSave(updated);
        toast(L("Receta guardada"));
      } finally {
        button.disabled = false;
      }
    });
  });
}

function openProductionPreview(outputId, preview) {
  const output = preview.output;
  const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
  modal(`<h3>${L(preview.batches === 1 ? "Revisar tanda" : "Revisar {n} tandas", { n: preview.batches })}</h3>
    <p>${L("Obtendrás {q} {u} de {name}.", { q: num(output.quantity), u: esc(output.unit), name: esc(output.name) })}</p>
    <div style="overflow:auto"><table class="batch-preview"><thead><tr><th>${L("Ingrediente")}</th><th>${L("Necesitas")}</th>
      <th>${L("Disponible")}</th><th>${L("Faltante")}</th></tr></thead><tbody>
      ${preview.ingredients.map((line) => `<tr><td>${esc(line.name)}</td><td>${num(line.required)} ${esc(line.unit)}</td>
        <td>${num(line.available)} ${esc(line.unit)}</td><td class="${line.shortage ? "shortage" : ""}">${line.shortage ? `${num(line.shortage)} ${esc(line.unit)}` : "—"}</td></tr>`).join("")}
    </tbody></table></div>
    ${!preview.can_produce ? `<p class="hint">${L("Registra la entrada de los ingredientes que faltan y vuelve a revisar.")}</p>` : ""}
    <form id="confirm-production">
      ${preview.can_produce && output.track_expiry ? `<div class="form" style="margin-top:12px">
        <label>${L("Caducidad (opcional)")}<input name="expires_on" type="date" min="${todayISO()}"></label>
        <label>${L("Lote (opcional)")}<input name="lot" maxlength="100"></label></div>` : ""}
      <div class="actions"><button type="button" class="btn" id="cancel-production">${L("Cerrar")}</button>
        ${preview.can_produce ? `<button class="btn primary" id="record-production">${preview.batches === 1 ? L("Registrar una tanda") : L("Registrar {n} tandas", { n: preview.batches })}</button>` : ""}</div>
    </form>`, (root, close) => {
    $("#cancel-production", root).onclick = close;
    if (!preview.can_produce) return;
    const form = $("#confirm-production", root);
    const button = $("#record-production", root);
    form.onsubmit = run(async (ev) => {
      ev.preventDefault();
      if (button.disabled) return;
      const data = new FormData(form);
      button.disabled = true;
      try {
        await api(`/recipes/${outputId}/produce`, { method: "POST", body: {
          batches: preview.batches, revision: preview.revision, request_id: requestId,
          expires_on: data.get("expires_on") || null, lot: data.get("lot") || null,
        } });
        close();
        toast(L("Producción registrada. Se actualizaron el inventario y la lista de compras."));
        shell();
        pollAlerts();
        api("/dashboard").then((d) => setPending(d.shopping_pending)).catch(() => {});
      } finally {
        button.disabled = false;
      }
    });
  });
}

function fieldInput(d, v) {
  const a = `data-fk="${esc(d.key)}" aria-label="${esc(d.label)}"`;
  v = v ?? "";
  if (d.type === "bool") return `<label class="row" style="color:var(--text);align-self:end;padding-bottom:8px"><input type="checkbox" ${a} ${v ? "checked" : ""}> ${esc(d.label)}</label>`;
  if (d.type === "select") return `<label>${esc(d.label)}<select ${a}><option value="">—</option>${d.options.map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
  const type = d.type === "number" ? `type="number" step="any"` : d.type === "date" ? `type="date"` : "";
  return `<label>${esc(d.label)}<input ${type} ${a} value="${esc(v)}"></label>`;
}

async function renderBatches(box, it, onChange) {
  const bs = await api(`/items/${it.id}/batches`);
  // Mantener el campo "Existencia" del formulario igual a la suma de lotes (evita revertir una merma al guardar)
  const qInput = box.closest("form")?.querySelector('[name="quantity"]');
  if (qInput) qInput.value = Math.round(bs.reduce((s, b) => s + b.quantity, 0) * 10000) / 10000;
  if (!bs.length) { box.innerHTML = `<span class="hint">${L("No hay existencia registrada en lotes.")}</span>`; return; }
  box.innerHTML = `<table><thead><tr><th class="num">${L("Cantidad")}</th><th>${L("Caduca")}</th><th class="hide-sm">${L("Lote")}</th><th></th></tr></thead><tbody>
    ${bs.map((b) => `<tr><td class="num">${num(b.quantity)} ${esc(it.unit)}</td>
      <td><input type="date" value="${b.expires_on || ""}" data-bexp="${b.id}" aria-label="${L("Caducidad del lote")}" style="width:auto">
        ${b.days != null ? `<div class="hint" style="color:${b.days < 0 ? "var(--out)" : b.days <= S.me.workspace.expiry_warning_days ? "var(--forecast)" : "inherit"}">${daysText(b.days)}</div>` : `<div class="hint">${L("sin fecha")}</div>`}</td>
      <td class="hide-sm"><input value="${esc(b.lot || "")}" data-blot="${b.id}" placeholder="—" aria-label="${L("Lote")}" style="width:100px"></td>
      <td class="num"><button type="button" class="btn sm danger" data-bdis="${b.id}" title="${L("Desechar este lote (merma)")}">${L("Desechar")}</button></td></tr>`).join("")}
  </tbody></table>`;
  const refresh = async () => { await renderBatches(box, it, onChange); await onChange?.(); };
  $$("[data-bexp]", box).forEach((i) => (i.onchange = run(async () => {
    await api(`/batches/${i.dataset.bexp}`, { method: "PATCH", body: i.value ? { expires_on: i.value } : { clear_expiry: true } });
    toast(L("Caducidad actualizada")); await refresh();
  })));
  $$("[data-blot]", box).forEach((i) => (i.onchange = run(async () => {
    await api(`/batches/${i.dataset.blot}`, { method: "PATCH", body: { lot: i.value } }); toast(L("Lote actualizado"));
  })));
  $$("[data-bdis]", box).forEach((b) => (b.onclick = run(async () => {
    const row = bs.find((x) => x.id === +b.dataset.bdis);
    if (!confirm(L("¿Desechar {q} {u} de {name}? Se registra como merma.", { q: num(row.quantity), u: it.unit, name: it.name }))) return;
    const current = await api(`/batches/${row.id}/discard`, { method: "POST" });
    it.updated_at = current.updated_at;
    toast(L("Lote desechado")); await refresh();
  })));
}

const customRow = (k, v) => `<div class="row"><input placeholder="${L("Campo")}" value="${esc(k)}" style="flex:1"><input placeholder="${L("Valor")}" value="${esc(v)}" style="flex:2"><button type="button" class="btn sm" data-rm aria-label="${L("Quitar")}">✕</button></div>`;

// ---------- Escaneo de códigos ----------
// "Seguir escaneando": por defecto activo al comprar, inactivo en el inventario
const keepScanning = (mode) => {
  const v = localStorage.getItem("scan-continuous-" + mode);
  return v === null ? mode === "shopping" : v === "1";
};

function startScan(reload, mode = "inventory") {
  Scanner.open({
    title: mode === "shopping" ? L("Escanea lo que vas comprando") : L("Escanear {item}", { item: T("item").toLowerCase() }),
    hint: mode === "shopping" ? L("Cada código escaneado se marca como comprado en la lista.") : "",
    onCode: run(async (code) => {
      let item = null;
      try { item = await api(`/items/by-code/${encodeURIComponent(code)}`); } catch (e) { if (e.status !== 404) throw e; }
      if (!item) return unknownCode(code, reload, mode);
      if (mode === "shopping") return shoppingScan(item, reload);
      scanSheet(item, reload);
    }),
  });
}

function continuousToggle(mode) {
  return `<label class="row" style="color:var(--text);margin-top:12px"><input type="checkbox" id="cont" ${keepScanning(mode) ? "checked" : ""}> ${L("Seguir escaneando después")}</label>`;
}
function bindContinuous(root, mode) {
  $("#cont", root).onchange = (e) => localStorage.setItem("scan-continuous-" + mode, e.target.checked ? "1" : "0");
}

function scanSheet(item, reload, opts = {}) {
  const st = item.status;
  const { kind } = opts;
  const expiry = item.track_expiry && (!kind || kind === "in");
  const exact = measuredUnit(item.unit);
  const amount = kind === "adjust" ? num(item.quantity) : exact ? "" : kind === "in" && expiry ? num(Math.max(1, item.pack_size)) : 1;
  const actions = { sale: L("Registrar venta"), out: T("consume"), in: L("Agregar"), adjust: L("Guardar existencia") };
  modal(`
    <h3 style="margin-bottom:4px">${esc(item.name)} ${st.level !== "ok" ? statusPill(st) : ""} ${expiryPill(st)}</h3>
    <div class="hint">${L("Disponible")} <b>${num(st.usable_qty)} ${esc(item.unit)}</b>${item.min_quantity ? L(" · mínimo {q}", { q: `${num(item.min_quantity)} ${esc(item.unit)}` }) : ""}${item.code ? ` · ${esc(item.code)}` : ""}${st.next_expiry ? L(" · el más próximo vence {date}", { date: shortDate(st.next_expiry) }) : ""}</div>
    ${kind === "sale" ? `<p class="hint">${L("Se descontará el producto terminado. Sus ingredientes ya se descontaron al producir.")}</p>` : ""}
    ${opts.lot ? `<p><strong>${L("Lote")} · ${shortDate(opts.lot.expires_on)}</strong> · ${num(opts.lot.quantity)} ${esc(item.unit)}</p>` : ""}
    ${st.expired_qty ? `<p class="hint">${L("Total físico de {total} {u}, incluidos {expired} {u} vencidos. El conteo incluye todos los lotes.", { total: num(item.quantity), expired: num(st.expired_qty), u: esc(item.unit) })}</p>` : ""}
    <div class="sheet-qty ${exact || kind ? "sheet-qty-single" : ""}">
      ${!exact && !kind ? `<button class="btn icon" type="button" data-d="-1" aria-label="${L("Menos")}">−</button>` : ""}
      <label>${L(kind === "adjust" ? "Existencia actual" : "Cantidad")} (${esc(item.unit)})
        <input id="amt" inputmode="decimal" value="${amount}"></label>
      ${!exact && !kind ? `<button class="btn icon" type="button" data-d="1" aria-label="${L("Más")}">+</button>` : ""}
    </div>
    ${expiry ? `<div class="form" style="margin-bottom:12px">
      <label>${L("Caduca (para «Agregar»)")}<input id="exp" type="date" min="${todayISO()}"></label>
      <label>${L("Lote (opcional)")}<input id="lot"></label></div>` : ""}
    ${(!kind || kind === "out") && st.suggested_batches != null ? `<button class="btn primary" data-k="sale">${L("Registrar venta")}</button>` : ""}
    ${kind ? `<div class="actions"><button class="btn" id="cancel">${L("Cancelar")}</button><button class="btn primary" data-k="${kind}">${esc(actions[kind])}</button></div>` : `<div class="sheet-actions">
      <button class="btn" data-k="out">${esc(T("consume"))}</button>
      <button class="btn primary" data-k="in">${L("Agregar")}</button>
      <button class="btn" data-k="adjust" title="${L("La cantidad escrita pasa a ser la existencia")}">${L("Hay esto")}</button>
    </div>
    <button class="btn sm danger" data-k="waste" style="margin-top:8px" title="${L("Se tiró, venció o se echó a perder: no cuenta como consumo")}">${L("Registrar merma")}</button>
    ${continuousToggle("inventory")}
    <div class="actions"><button class="btn sm" id="edit">${L("Editar {item}", { item: esc(T("item").toLowerCase()) })}</button><span class="grow"></span><button class="btn" id="cancel">${L("Cerrar")}</button></div>`}`,
  (root, close) => {
    const amt = $("#amt", root);
    amt.focus();
    amt.select();
    $$("[data-d]", root).forEach((b) => (b.onclick = () => { amt.value = num(Math.max(0, (parseQuantity(amt.value) || 0) + +b.dataset.d)); }));
    $("#cancel", root).onclick = close;
    if (!kind) {
      bindContinuous(root, "inventory");
      $("#edit", root).onclick = () => { close(); openItemModal(item, reload); };
    }
    const buttons = $$("[data-k]", root);
    if (kind && buttons.length === 1) amt.onkeydown = (event) => { if (event.key === "Enter") buttons[0].click(); };
    buttons.forEach((b) => (b.onclick = run(async () => {
      const q = parseQuantity(amt.value);
      if (!Number.isFinite(q) || (b.dataset.k !== "adjust" && q < 0.0001)) return toast(L("Cantidad inválida"), true);
      const body = { kind: b.dataset.k, amount: q };
      if (["adjust", "sale"].includes(body.kind)) body.expected_quantity = item.quantity;
      if (opts.lot) body.batch_id = opts.lot.batch_id;
      if (b.dataset.k === "in" && $("#exp", root)) {
        body.expires_on = $("#exp", root).value || null;
        body.lot = $("#lot", root).value || null;
        if (!body.expires_on && !confirm(L("¿Agregar sin fecha de caducidad? Podrás fecharlo después en la ficha."))) return;
      }
      buttons.forEach((button) => { button.disabled = true; });
      let r;
      try {
        r = await api(`/items/${item.id}/movements`, { method: "POST", body });
      } finally {
        buttons.forEach((button) => { button.disabled = false; });
      }
      close(); toast(L("{name}: ahora hay {q} {u}", { name: item.name, q: num(r.status.usable_qty), u: item.unit }));
      await reload?.(); pollAlerts();
      if (!kind && keepScanning("inventory")) startScan(reload, "inventory");
    })));
  });
}

async function shoppingScan(item, reload) {
  let sl = await api("/shopping");
  let line = sl.lines.find((l) => l.item_id === item.id);
  if (!line) {
    const qty = item.status.suggested_batches != null ? item.pack_size : item.status.suggested || item.pack_size || 1;
    sl = await api("/shopping/lines", { method: "POST", body: { item_id: item.id, quantity: qty } });
    line = sl.lines.find((l) => l.item_id === item.id);
  }
  if (line && !line.checked) await api(`/shopping/lines/${line.id}`, { method: "PATCH", body: { checked: true } });
  toast(L("✓ {name} en el carrito", { name: item.name }));
  await reload?.();
  if (keepScanning("shopping")) setTimeout(() => startScan(reload, "shopping"), 400);
}

async function unknownCode(code, reload, mode) {
  const items = (await api("/items")).filter((i) => !i.code);
  modal(`
    <h3>${L("Código no registrado")}</h3>
    <p>${L("El código {code} no pertenece a ningún {item}.", { code: `<b class="code" style="font-size:15px">${esc(code)}</b>`, item: esc(T("item").toLowerCase()) })}</p>
    <div class="stack">
      <button class="btn primary" id="create">${L("+ Crear {item} nuevo con este código", { item: esc(T("item").toLowerCase()) })}</button>
      ${items.length ? `<div class="row"><select id="assign" style="flex:1"><option value="">${L("Asignarlo a uno existente…")}</option>
        ${items.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join("")}</select>
        <button class="btn" id="do-assign">${L("Asignar")}</button></div>` : ""}
    </div>
    <div class="actions"><button class="btn" id="cancel">${L("Cancelar")}</button></div>`,
  (root, close) => {
    $("#cancel", root).onclick = close;
    $("#create", root).onclick = () => { close(); openItemModal(null, reload, { code }); };
    if ($("#do-assign", root)) $("#do-assign", root).onclick = run(async () => {
      const it = items.find((i) => i.id === +$("#assign", root).value);
      if (!it) return toast(L("Elige uno de la lista"));
      const updated = await api(`/items/${it.id}`, { method: "PUT", body: { ...it, code } });
      close(); toast(L("Código asignado a {name}", { name: it.name }));
      if (mode === "shopping") return shoppingScan(updated, reload);
      await reload?.(); scanSheet(updated, reload);
    });
  });
}

// ---------- Notificaciones push ----------
function b64ToBytes(b64) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
async function pushSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function enablePush() {
  if (!pushSupported()) throw new Error(L(window.isSecureContext ? "Este navegador no admite notificaciones push" : "Las notificaciones requieren HTTPS (túnel o dominio)"));
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(L("Permiso de notificaciones denegado"));
  const reg = await navigator.serviceWorker.ready;
  const { public_key } = await api("/push/key");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(public_key) });
  await api("/push/subscribe", { method: "POST", body: sub.toJSON() });
  S.pushOn = true;
}
async function disablePush() {
  const sub = await pushSubscription();
  if (sub) { await api("/push/unsubscribe", { method: "POST", body: sub.toJSON() }).catch(() => {}); await sub.unsubscribe(); }
  S.pushOn = false;
}
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;

// ---------- Vistas ----------
async function viewPanel(el) {
  const [d] = await Promise.all([api("/dashboard"), loadCatalogs()]);
  setPending(d.shopping_pending);
  S.items = d.attention;
  const c = d.counts;
  el.innerHTML = `
    <h1>${L("Hola, {name}", { name: esc(S.me.user.name.split(" ")[0]) })}</h1>
    <p class="sub">${L("Así está tu inventario de {ws}.", { ws: esc(S.me.workspace.name) })}</p>
    <div class="stats">
      <a class="card stat out" href="#/inventario?f=out" style="text-decoration:none;color:inherit"><div class="n">${c.out}</div><div class="l">${L("Agotados")}</div></a>
      <a class="card stat low" href="#/inventario?f=low" style="text-decoration:none;color:inherit"><div class="n">${c.low}</div><div class="l">${L("Bajo mínimo")}</div></a>
      <a class="card stat forecast" href="#/inventario?f=forecast" style="text-decoration:none;color:inherit"><div class="n">${c.forecast}</div><div class="l">${L("Por agotarse")}</div></a>
      <a class="card stat ok" href="#/inventario" style="text-decoration:none;color:inherit"><div class="n">${c.ok}<span style="font-size:15px;color:var(--muted)"> / ${d.total}</span></div><div class="l">${L("En buen nivel")}</div></a>
      <a class="card stat" href="#/compras" style="text-decoration:none;color:inherit"><div class="n">${d.shopping_pending}</div><div class="l">${L("En {list}", { list: esc(T("shopping_list").toLowerCase()) })}</div></a>
      ${c.expired || c.expiring ? `<a class="card stat ${c.expired ? "out" : "forecast"}" href="#/inventario?f=exp" style="text-decoration:none;color:inherit"><div class="n">${c.expired + c.expiring}</div><div class="l">${c.expired ? L("Con vencidos ({n})", { n: c.expired }) : L("Por vencer")}</div></a>` : ""}
      ${d.inventory_value ? `<div class="card stat"><div class="n" style="font-size:22px">${money(d.inventory_value)}</div><div class="l">${L("Valor disponible")}</div></div>` : ""}
    </div>
    ${pushSupported() && S.cfg?.push_enabled && Notification.permission === "default" && !localStorage.getItem("push-dismissed") ? `
      <div class="card row between" style="margin-top:12px"><span>${L("¿Quieres que te avisemos en este dispositivo cuando algo se esté acabando, aunque la app esté cerrada?")}</span>
      <span class="row"><button class="btn sm" id="notif-no">${L("Ahora no")}</button><button class="btn sm primary" id="notif">${L("Activar avisos")}</button></span></div>` : ""}
    ${d.expiring.length ? `<h2>${L("Por vencer")}</h2>
      <p class="hint" style="margin-top:-6px">${L("Revisa los lotes vencidos y los que vencen en los próximos {n} días. Solo puedes usar los vigentes.", { n: S.me.workspace.expiry_warning_days })}</p>
      <div class="list">${d.expiring.map((e) => `<div class="card line">
        <div class="grow"><div class="name">${esc(e.name)} <span class="pill ${e.days < 0 ? "out" : "forecast"}">${e.days < 0 ? L("Vencido") : shortDate(e.expires_on)}</span></div>
          <div class="hint">${num(e.quantity)} ${esc(e.unit)} · ${daysText(e.days)}${e.lot ? ` · lote ${esc(e.lot)}` : ""}</div></div>
        ${e.days >= 0 ? `<button class="btn sm" data-use="${e.batch_id}">${esc(T("consume"))}…</button>` : ""}
        <button class="btn sm danger" data-discard="${e.batch_id}" data-label="${esc(L("{q} {u} de {name}", { q: num(e.quantity), u: e.unit, name: e.name }))}">${L("Desechar")}</button></div>`).join("")}</div>` : ""}
    <div class="row between"><h2>${L("Requieren atención")}</h2>${d.shopping_pending ? `<a class="btn sm primary" href="#/compras">${L("Ver {list} →", { list: esc(T("shopping_list").toLowerCase()) })}</a>` : ""}</div>
    <div class="list" id="att">${d.attention.length ? d.attention.map(itemRow).join("") : d.total ? `<div class="card empty"><b>${L("Todo en orden ✓")}</b>${L("No hay nada que {verb} por ahora.", { verb: esc(T("restock").toLowerCase()) })}</div>` : `<div class="card empty"><b>${L("Aún no tienes {items}", { items: esc(T("items").toLowerCase()) })}</b>${L("Empieza agregando lo que tienes.")}<br><br><a class="btn primary" href="#/inventario">${L("Ir a {items}", { items: esc(T("items").toLowerCase()) })}</a></div>`}</div>
    ${S.alerts.length ? `<h2>${L("Avisos")}</h2><div class="card"><table><tbody>${S.alerts.slice(0, 15).map((a) => `<tr><td><span class="pill ${a.kind}">${LEVEL[a.kind] || a.kind}</span></td><td>${esc(a.message)}</td><td class="num hint">${fmtDate(a.created_at)}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  bindItemRows(el, () => viewPanel(el));
  $$("[data-use]", el).forEach((b) => (b.onclick = run(async () => {
    const lot = d.expiring.find((e) => e.batch_id === +b.dataset.use);
    const item = (await api("/items")).find((it) => it.id === lot.item_id);
    if (!item) return viewPanel(el);
    scanSheet(item, () => viewPanel(el), { kind: "out", lot });
  })));
  $$("[data-discard]", el).forEach((b) => (b.onclick = run(async () => {
    if (!confirm(L("¿Desechar {what}? Se registra como merma.", { what: b.dataset.label }))) return;
    await api(`/batches/${b.dataset.discard}/discard`, { method: "POST" });
    toast(L("Desechado")); pollAlerts(); viewPanel(el);
  })));
  if ($("#notif")) $("#notif").onclick = run(async () => { await enablePush(); toast(L("Avisos activados en este dispositivo")); viewPanel(el); });
  if ($("#notif-no")) $("#notif-no").onclick = () => { localStorage.setItem("push-dismissed", "1"); viewPanel(el); };
  if (S.alerts.some((a) => !a.seen)) { api("/alerts/seen", { method: "POST" }).then(() => { S.alerts.forEach((a) => (a.seen = true)); $('nav a[href="#/panel"] .badge')?.remove(); }); }
}

function params() { return new URLSearchParams(location.hash.split("?")[1] || ""); }

async function viewInventory(el) {
  await loadCatalogs();
  const p = params();
  const state = { q: "", f: p.get("f") || "", cat: "", loc: "" };
  el.innerHTML = `
    <div class="row between"><div><h1>${esc(T("items"))}</h1><p class="sub">${L("Usa − para retirar y + para agregar. Toca el nombre para editar.")}</p></div>
      <span class="row"><button class="btn" id="scan" title="${L("Escanear código de barras")}">${L("📷 Escanear")}</button><button class="btn primary" id="new">${L("+ Nuevo")}</button></span></div>
    <div id="first-steps"></div>
    <div class="toolbar">
      <input id="q" type="search" placeholder="${L("Buscar…")}" aria-label="${L("Buscar")}">
      <select id="f" aria-label="${L("Estado")}"><option value="">${L("Todos")}</option>${["ok", "forecast", "low", "out"].map((k) => `<option value="${k}" ${state.f === k ? "selected" : ""}>${LEVEL[k]}</option>`).join("")}<option value="need" ${state.f === "need" ? "selected" : ""}>${L("Requieren atención")}</option><option value="exp" ${state.f === "exp" ? "selected" : ""}>${L("Por vencer o vencidos")}</option><option value="tracked" ${state.f === "tracked" ? "selected" : ""}>${L("Con control de caducidad")}</option></select>
      <select id="cat" aria-label="${esc(T("category"))}"><option value="">${L("Cualquier {x}", { x: esc(T("category").toLowerCase()) })}</option>${S.cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <select id="loc" aria-label="${esc(T("location"))}"><option value="">${L("Cualquier {x}", { x: esc(T("location").toLowerCase()) })}</option>${S.locs.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
    </div>
    <div class="list" id="items"></div>`;
  const listEl = $("#items", el);
  const draw = () => {
    const q = state.q.toLowerCase();
    const rows = S.items.filter((i) =>
      (!q || [i.name, i.code, i.supplier, ...Object.values(i.custom || {})].some((v) => v != null && String(v).toLowerCase().includes(q))) &&
      (!state.f || (state.f === "need" ? i.status.level !== "ok"
        : state.f === "exp" ? i.status.expiry_level !== "none"
        : state.f === "tracked" ? i.track_expiry : i.status.level === state.f)) &&
      (!state.cat || i.category_id === +state.cat) && (!state.loc || i.location_id === +state.loc));
    listEl.innerHTML = rows.length ? rows.map(itemRow).join("") : S.items.length
      ? `<div class="card empty"><b>${L("Sin resultados")}</b>${L("Prueba con otros filtros.")}</div>`
      : `<div class="card empty"><b>${L("Agrega tu primer {item}", { item: esc(T("item").toLowerCase()) })}</b>${L("Indica cuánto tienes y el mínimo; la app arma la lista de compras por ti.")}<br><br><button class="btn primary" id="new2">${L("+ Nuevo")}</button> <a class="btn" href="#/ajustes">${L("Importar CSV")}</a></div>`;
    bindItemRows(listEl, reload);
    if ($("#new2", el)) $("#new2", el).onclick = () => openItemModal(null, reload);
  };
  const reload = async () => {
    S.items = await api("/items");
    api("/shopping").then((list) => { if (el.isConnected) setPending(list.lines.length); }).catch(() => {});
    const bakery = S.me.workspace.profile === "reposteria";
    const guide = $("#first-steps", el);
    const recipe = S.items.some((i) => i.status.suggested_batches != null);
    if (guide) guide.innerHTML = !bakery || recipe ? "" : `
      <section class="card first-steps">
        <h2>${L("Tu primera receta")}</h2>
        <ol>
          <li>${L("Agrega los ingredientes. Si compras 1 kg de harina y usas gramos, ingresa 1000 g.")}</li>
          <li>${L("Crea el producto terminado, por ejemplo, Donas en unidades.")}</li>
          <li>${L("En Producción, elige Donas, guarda su receta y revisa una tanda.")}</li>
        </ol>
        ${S.items.length >= 2 ? `<a class="btn primary" href="#/produccion">${L("Configurar receta")}</a>` : ""}
      </section>`;
    draw();
  };
  $("#q", el).oninput = (e) => { state.q = e.target.value; draw(); };
  ["f", "cat", "loc"].forEach((k) => ($("#" + k, el).onchange = (e) => { state[k] = e.target.value; draw(); }));
  $("#new", el).onclick = () => openItemModal(null, reload);
  $("#scan", el).onclick = () => startScan(reload, "inventory");
  await reload();
  if (S.items.length && !matchMedia("(pointer: coarse)").matches) $("#q", el).focus();
}

async function viewCount(el) {
  await loadCatalogs();
  S.items = await api("/items");
  const groups = {};
  S.items.forEach((i) => (groups[locName(i.location_id) || L("Sin {x}", { x: T("location").toLowerCase() })] ||= []).push(i));
  el.innerHTML = `
    <h1>${L("Conteo rápido")}</h1>
    <p class="sub">${L("Recorre tus {locations} y anota cuánto hay de cada cosa. Lo que baje se registra como consumo para mejorar el pronóstico.", { locations: esc(T("locations").toLowerCase()) })}</p>
    ${S.items.some((i) => i.status.expired_qty) ? `<p class="hint">${L("Cuenta también los lotes vencidos. Para retirarlos, usa Desechar.")}</p>` : ""}
    ${S.items.length ? `<form id="count-form">
      ${Object.entries(groups).sort().map(([g, items]) => `
        <div class="group-title">${esc(g)}</div>
        <div class="card" style="padding:0"><table><tbody>
        ${items.map((i) => `<tr><td>${esc(i.name)}<div class="hint">${L("mín. {q} {u}", { q: num(i.min_quantity), u: esc(i.unit) })}</div></td>
          <td class="num"><input class="count-input" type="number" step="any" min="0" inputmode="decimal" data-id="${i.id}" data-orig="${i.quantity}" value="${i.quantity}" aria-label="${esc(i.name)}"> <span class="hint">${esc(i.unit)}</span></td></tr>`).join("")}
        </tbody></table></div>`).join("")}
      <div class="row sticky-bar" style="justify-content:flex-end">
        <span class="hint" id="changed-n"></span>
        <button class="btn primary" type="submit">${L("Guardar conteo")}</button></div>
    </form>` : `<div class="card empty"><b>${L("No hay nada que contar todavía")}</b><a href="#/inventario">${L("Agrega {items}", { items: esc(T("items").toLowerCase()) })}</a></div>`}`;
  const form = $("#count-form", el);
  if (!form) return;
  const changed = () => $$(".count-input", el).filter((i) => i.value !== "" && +i.value !== +i.dataset.orig);
  form.oninput = (e) => {
    e.target.closest("tr")?.classList.toggle("changed", e.target.value !== "" && +e.target.value !== +e.target.dataset.orig);
    const n = changed().length; $("#changed-n", el).textContent = n ? (n === 1 ? L("1 cambio") : L("{n} cambios", { n })) : "";
  };
  form.onsubmit = run(async (ev) => {
    ev.preventDefault();
    const counts = changed().map((i) => ({ item_id: +i.dataset.id, quantity: +i.value, expected_quantity: +i.dataset.orig }));
    if (!counts.length) return toast(L("No hay cambios"));
    const r = await api("/count", { method: "POST", body: { counts } });
    toast(L("Conteo guardado ({n})", { n: r.updated })); pollAlerts(); viewCount(el);
  });
}

async function viewShopping(el) {
  const [sl, items] = await Promise.all([api("/shopping"), api("/items"), loadCatalogs()]);
  S.items = items;
  const draw = (sl) => {
    setPending(sl.lines.length);
    const open = sl.lines.filter((l) => !l.checked), done = sl.lines.filter((l) => l.checked);
    const groups = {};
    open.forEach((l) => (groups[l.supplier || L("Sin {x}", { x: T("supplier").toLowerCase() })] ||= []).push(l));
    const line = (l) => `<div class="card line ${l.checked ? "checked" : ""}">
      <input type="checkbox" data-chk="${l.id}" ${l.checked ? "checked" : ""} aria-label="${L("Comprado: {name}", { name: esc(l.name) })}">
      <div class="grow"><div class="name">${esc(l.name)}</div>
        <div class="hint">${l.source === "manual" ? L("Agregado a mano") : esc(l.reason || "")}${l.stock != null ? L(" · hay {q}", { q: `${num(l.stock)} ${esc(l.unit || "")}`.trim() }) : ""}${l.est_cost ? ` · ${money(l.est_cost)}` : ""}</div>
        ${l.checked && l.track_expiry ? `<label class="hint row" style="margin-top:4px;flex-wrap:nowrap">${L("Caduca")} <input type="date" data-lexp="${l.id}" value="${l.expires_on || ""}" min="${todayISO()}" style="width:auto;padding:3px 6px"></label>` : ""}</div>
      <input class="q" type="number" step="any" min="0.0001" value="${l.quantity}" data-q="${l.id}" aria-label="${L("Cantidad de {name}", { name: esc(l.name) })}">
      <span class="hint" style="min-width:40px">${esc(l.unit || "")}</span>
      <button class="btn sm" data-del="${l.id}" aria-label="${L("Quitar {name}", { name: esc(l.name) })}" title="${L("Quitar")}">✕</button></div>`;
    el.innerHTML = `
      <div class="row between"><div><h1>${esc(T("shopping_list"))}</h1>
        <p class="sub">${L("Se arma sola con lo que está bajo mínimo o por agotarse. Marca lo que compres y al final pulsa «Terminar».")}</p></div>
        <div class="row"><button class="btn sm" id="scan">${L("📷 Escanear")}</button><button class="btn sm" id="copy">${L("Copiar texto")}</button>${S.cfg?.smtp_enabled ? `<button class="btn sm" id="mail">${L("Enviar por correo")}</button>` : ""}<button class="btn sm" id="reset" title="${L("Descarta tus cambios y vuelve a la sugerencia")}">${L("Recalcular")}</button></div></div>
      <form class="row" id="add" style="margin-bottom:6px">
        <input name="label" list="all-items" placeholder="${L("Agregar algo más a la lista…")}" class="grow" style="flex:1;min-width:180px" required>
        <datalist id="all-items">${S.items.map((i) => `<option value="${esc(i.name)}">`).join("")}</datalist>
        <input name="quantity" type="number" step="any" min="0.0001" value="1" style="width:90px" aria-label="${L("Cantidad")}">
        <button class="btn">${L("Agregar")}</button></form>
      ${sl.lines.length ? "" : `<div class="card empty" style="margin-top:12px"><b>${L("No falta nada 🎉")}</b>${L("Cuando algo llegue a su mínimo aparecerá aquí automáticamente.")}</div>`}
      ${Object.entries(groups).sort().map(([g, ls]) => `<div class="group-title">${esc(g)}</div><div class="list">${ls.map(line).join("")}</div>`).join("")}
      ${done.length ? `<div class="group-title">${L("En el carrito ({n})", { n: done.length })}</div><div class="list">${done.map(line).join("")}</div>` : ""}
      ${sl.lines.length ? `<div class="card row between sticky-bar">
        <span>${L("{a} de {b} listos", { a: done.length, b: sl.lines.length })}${sl.est_total ? L(" · estimado {m}", { m: money(sl.est_total) }) : ""}</span>
        <button class="btn primary" id="complete" ${done.length ? "" : "disabled"}>${L("Terminar y sumar al inventario")}</button></div>` : ""}
      <h2>${L("Compras anteriores")}</h2><div id="history" class="list"><span class="hint">${L("Cargando…")}</span></div>`;
    $$("[data-chk]", el).forEach((c) => (c.onchange = run(async () => draw(await api(`/shopping/lines/${c.dataset.chk}`, { method: "PATCH", body: { checked: c.checked } })))));
    $$("[data-lexp]", el).forEach((c) => (c.onchange = run(async () => {
      await api(`/shopping/lines/${c.dataset.lexp}`, { method: "PATCH", body: c.value ? { expires_on: c.value } : { clear_expiry: true } });
    })));
    $$("[data-q]", el).forEach((c) => (c.onchange = run(async () => { if (+c.value > 0) draw(await api(`/shopping/lines/${c.dataset.q}`, { method: "PATCH", body: { quantity: +c.value } })); })));
    $$("[data-del]", el).forEach((c) => (c.onclick = run(async () => draw(await api(`/shopping/lines/${c.dataset.del}`, { method: "DELETE" })))));
    $("#add", el).onsubmit = run(async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const match = S.items.find((i) => i.name.toLowerCase() === f.label.trim().toLowerCase());
      draw(await api("/shopping/lines", { method: "POST", body: match ? { item_id: match.id, quantity: +f.quantity } : { label: f.label, quantity: +f.quantity } }));
      $("#add input", el).focus();
    });
    $("#reset", el).onclick = run(async () => { if (confirm(L("¿Descartar tus cambios en las cantidades sugeridas?"))) draw(await api("/shopping/reset", { method: "POST" })); });
    $("#scan", el).onclick = () => startScan(async () => draw(await api("/shopping")), "shopping");
    if ($("#mail", el)) $("#mail", el).onclick = run(async () => {
      const all = S.me.workspace && confirm(L("¿Enviarla a todos los miembros del espacio? (Cancelar = solo a mí)"));
      const r = await api("/shopping/email", { method: "POST", body: { to: all ? "all" : "me" } });
      toast(r.sent_to === 1 ? L("Lista enviada a 1 correo") : L("Lista enviada a {n} correos", { n: r.sent_to }));
    });
    $("#copy", el).onclick = run(async () => {
      const txt = `${T("shopping_list")} – ${S.me.workspace.name}\n` + Object.entries(groups).sort().map(([g, ls]) => `\n${g}:\n` + ls.map((l) => `- ${l.name}: ${num(l.quantity)} ${l.unit || ""}`.trim()).join("\n")).join("\n");
      await navigator.clipboard.writeText(txt); toast(L("Lista copiada; pégala en WhatsApp, notas, correo…"));
    });
    if ($("#complete", el)) $("#complete", el).onclick = run(async () => {
      draw(await api("/shopping/complete", { method: "POST" }));
      toast(L("¡Listo! Inventario actualizado")); pollAlerts();
    });
    api("/shopping/history").then((h) => {
      const hEl = $("#history", el); if (!hEl) return;
      hEl.innerHTML = h.length ? h.map((s) => `<details class="card"><summary>${fmtDate(s.completed_at)} · ${s.lines.length} ${esc(T(s.lines.length === 1 ? "item" : "items").toLowerCase())}${s.est_total ? ` · ${money(s.est_total)}` : ""}</summary>
        <ul>${s.lines.map((l) => `<li>${esc(l.name)}: ${num(l.quantity)} ${esc(l.unit || "")}</li>`).join("")}</ul></details>`).join("") : `<span class="hint">${L("Aún no hay compras registradas.")}</span>`;
    });
  };
  draw(sl);
}

async function viewHistory(el) {
  const p = params();
  const itemId = p.get("item");
  const mvs = await api("/movements" + (itemId ? `?item_id=${encodeURIComponent(itemId)}&limit=300` : "?limit=200"));
  const KIND = { in: ["Entrada", "ok"], sale: ["Venta", "ok"], out: [T("consume"), "low"], adjust: ["Ajuste", "forecast"], waste: ["Merma", "out"] };
  el.innerHTML = `<h1>${L("Historial")}${itemId && mvs[0] ? `: ${esc(mvs[0].item_name)}` : ""}</h1>
    <p class="sub">${L("Todos los movimientos de existencias.")} ${itemId ? `<a href="#/historial">${L("Ver todos")}</a>` : ""}</p>
    ${mvs.length ? `<div class="card" style="padding:0;overflow:auto"><table>
      <thead><tr><th>${L("Fecha")}</th><th>${esc(T("item"))}</th><th>${L("Tipo")}</th><th class="num">${L("Cambio")}</th><th class="num">${L("Queda")}</th><th class="hide-sm">${L("Quién")}</th><th class="hide-sm">${L("Nota")}</th></tr></thead>
      <tbody>${mvs.map((m) => `<tr><td class="hint">${fmtDate(m.created_at)}</td><td><a href="#/historial?item=${m.item_id}">${esc(m.item_name)}</a></td>
        <td><span class="pill ${KIND[m.kind][1]}">${esc(L(KIND[m.kind][0]))}</span></td>
        <td class="num">${m.delta > 0 ? "+" : ""}${num(m.delta)}</td><td class="num">${num(m.quantity_after)}</td>
        <td class="hide-sm">${esc(m.user_name || "")}</td><td class="hide-sm hint">${esc([m.note && L(m.note).replace(/^Producción \/ Production · /, L("Producción") + " · "), m.expires_on && L("caduca {date}", { date: shortDate(m.expires_on) }), m.lot && L("lote {lot}", { lot: m.lot })].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="card empty"><b>${L("Sin movimientos")}</b></div>`}`;
}

async function viewSettings(el) {
  await loadCatalogs();
  const ws = S.me.workspace, isOwner = S.me.user.role === "owner";
  const [members, profiles] = await Promise.all([api("/members"), api("/profiles")]);
  const termKeys = [["item", "Artículo (singular)"], ["items", "Artículos (plural)"], ["category", "Categoría"], ["categories", "Categorías"],
    ["location", "Ubicación"], ["locations", "Ubicaciones"], ["supplier", "Proveedor"], ["shopping_list", "Lista de compras"],
    ["restock", "Palabra para reabastecer"], ["consume", "Palabra para consumir"]];
  const chips = (list, kind) => `<div class="chips">${list.map((c) => `<span class="chip">${esc(c.name)}<button data-rn="${kind}:${c.id}" title="${L("Renombrar")}" aria-label="Renombrar ${esc(c.name)}">✎</button><button data-rm="${kind}:${c.id}" title="${L("Eliminar")}" aria-label="Eliminar ${esc(c.name)}">×</button></span>`).join("")}</div>
    <form class="row" data-add="${kind}" style="margin-top:8px"><input name="name" placeholder="${L("Agregar…")}" required style="flex:1"><button class="btn sm">${L("Agregar")}</button></form>`;
  el.innerHTML = `
    <div class="row between"><h1>${L("Ajustes")}</h1><div class="row"><a class="btn sm" href="#/historial">${L("Historial")}</a><a class="btn sm" href="#/ayuda">${L("Manual de uso")}</a></div></div>
    <p class="sub">${L("Adapta la app a tu forma de trabajar.")}</p>
    ${isOwner ? `
    <form class="card" id="ws-form">
      <h2 style="margin-top:0">${L("General")}</h2>
      <div class="form">
        <label>${L("Nombre del espacio")}<input name="name" value="${esc(ws.name)}" required></label>
        <label>${L("Moneda")}<input name="currency" value="${esc(ws.currency)}" maxlength="5"></label>
        <label>${L("Zona horaria del negocio")}<select name="time_zone">
          <option value="">${L("Usar la del servidor")}</option>
          ${[...new Set([ws.time_zone, Intl.DateTimeFormat().resolvedOptions().timeZone, "America/Guayaquil", "Pacific/Galapagos", "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])])].filter(Boolean).map((zone) => `<option ${zone === ws.time_zone ? "selected" : ""}>${esc(zone)}</option>`).join("")}
        </select></label>
        <label>${L("Cada cuántos días {verb}", { verb: esc(T("restock").toLowerCase()) })}<input name="coverage_days" type="number" min="0" value="${ws.coverage_days}">
          <div class="hint">${L("La lista cubrirá lo que consumes en este periodo.")}</div></label>
        <label>${L("Días de entrega (general)")}<input name="default_lead_time_days" type="number" min="0" value="${ws.default_lead_time_days}">
          <div class="hint">${L("Tiempo entre pedir y recibir. 0 si compras tú mismo.")}</div></label>
        <label>${L("Días para calcular consumo")}<input name="forecast_window_days" type="number" min="1" value="${ws.forecast_window_days}"></label>
        <label>${L("Idioma del espacio")}<select name="ws_lang">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${ws.lang === k ? "selected" : ""}>${n}</option>`).join("")}</select>
          <div class="hint">${L("Se usa en el webhook y como idioma inicial de quien se une.")}</div></label>
        <label>${L("Avisar caducidad con")}<input name="expiry_warning_days" type="number" min="0" value="${ws.expiry_warning_days ?? 3}">
          <div class="hint">${L("Días de anticipación antes de que venza un lote.")}</div></label>
        <label class="full">${L("Unidades disponibles")}<input name="units" value="${esc((ws.units || []).join(", "))}"><div class="hint">${L("Separadas por coma.")}</div></label>
      </div>
      <h2>${L("Avisos externos")}</h2>
      <label>${L("Webhook (opcional)")}<input name="webhook_url" type="url" value="${esc(ws.webhook_url || "")}" placeholder="${L("https://…")}">
        <div class="hint">${L("Recibe un POST JSON por cada aviso. Compatible con Slack, Discord, ntfy.sh, n8n, Zapier, Make…")}</div></label>
      <h2>${L("Terminología")}</h2>
      <div class="row" style="margin-bottom:10px"><span class="hint">${L("Cargar plantilla:")}</span>
        ${Object.entries(profiles).map(([k, p]) => `<button type="button" class="btn sm" data-profile="${k}">${esc(p.label)}</button>`).join("")}</div>
      <div class="form">${termKeys.map(([k, l]) => `<label>${L(l)}<input name="t_${k}" value="${esc(ws.terms[k] || "")}"></label>`).join("")}</div>
      <div class="actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
        ${ws.webhook_url ? `<button type="button" class="btn" id="test-hook">${L("Probar webhook")}</button>` : ""}
        <button class="btn primary">${L("Guardar ajustes")}</button></div>
    </form>` : `<div class="card hint">${L("Solo quien administra el espacio puede cambiar los ajustes generales.")}</div>`}
    ${isOwner ? `<div class="card" style="margin-top:14px" id="fields-card"></div>` : ""}
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${esc(T("categories"))}</h2>${chips(S.cats, "categories")}
      <h2>${esc(T("locations"))}</h2>${chips(S.locs, "locations")}</div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L("Miembros")}</h2>
      ${members.map((m) => `<div class="row between member">
        <div><b>${esc(m.name)}</b> · ${m.role === "owner" ? L("Administra") : L("Miembro")}
          ${m.is_admin ? `<span class="pill">${L("Servidor")}</span>` : ""}
          ${m.active === false ? `<span class="pill out">${L("Acceso suspendido")}</span>` : ""}
          <div class="hint">${esc(m.email)}</div></div>
        ${isOwner && !m.is_admin && m.role === "member" ? `<button class="btn sm" data-access="${m.id}">${L(m.active === false ? "Reactivar" : "Suspender acceso")}</button>` : ""}</div>`).join("")}
      ${isOwner ? `<p>${L("Para invitar a alguien, comparte este código; lo usará en «Unirme»:")}</p>
        <div class="row"><span class="code">${esc(ws.join_code)}</span><button class="btn sm" id="rotate">${L("Generar otro")}</button></div>` : ""}</div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L("Importar / exportar")}</h2>
      <p class="hint">${L("CSV con columnas:")} name, code, category, location, unit, quantity, min_quantity, target_quantity, pack_size, lead_time_days, supplier, unit_cost, notes, track_expiry${fieldDefs().length ? L(", y una por cada campo propio ({list})", { list: fieldDefs().map((d) => esc(d.label)).join(", ") }) : ""}. ${L("Si el nombre ya existe se actualiza.")}</p>
      <div class="row"><button class="btn" id="export">${L("Exportar CSV")}</button>
        <label class="btn" style="color:var(--text)">${L("Importar CSV")}<input type="file" id="import" accept=".csv,text/csv" hidden></label></div></div>
    ${S.me.user.is_admin ? `<div class="card" style="margin-top:14px" id="server-card"></div>` : ""}
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L("Mi cuenta")}</h2>
      <div class="row between" style="margin-bottom:12px"><span>${L("Idioma")} <span class="hint">· ${L("también para tus correos y notificaciones")}</span></span>${langSwitch()}</div>
      <form class="form" id="pw-form">
        <label>${L("Contraseña actual")}<input name="current" type="password" required autocomplete="current-password"></label>
        <label>${L("Nueva contraseña")}<input name="new" type="password" required minlength="8" autocomplete="new-password"></label>
        <label>${L("Repite la nueva")}<input name="new2" type="password" required minlength="8" autocomplete="new-password"></label>
        <div class="row" style="align-items:flex-end"><button class="btn">${L("Cambiar contraseña")}</button></div>
      </form>
      <h2>${L("Sesiones y dispositivos")}</h2>
      <p class="hint" style="margin-top:-6px">${L("Navegadores y apps de escritorio (barra de menú de macOS, bandeja de Windows) conectados a tu cuenta.")}</p>
      <div id="sessions"><span class="hint">${L("Cargando…")}</span></div>
      <div class="row between" style="margin-top:14px"><span class="hint">${L("Sesión: {email}", { email: esc(S.me.user.email) })}</span><button class="btn danger" id="logout2">${L("Cerrar sesión")}</button></div></div>`;
  renderSessions($("#sessions", el));
  // La tarjeta de notificaciones va primero: es lo que cada persona ajusta para sí misma
  el.querySelector(".sub").insertAdjacentHTML("afterend", `<div class="card" id="my-notif" style="margin-bottom:14px">
    <h2 style="margin-top:0">${L("Mis notificaciones")}</h2><div class="hint">${L("Cargando…")}</div></div>`);
  renderMyNotifications($("#my-notif", el));
  if ($("#fields-card", el)) renderFieldEditor($("#fields-card", el));
  if ($("#server-card", el)) renderServerSettings($("#server-card", el), () => renderMyNotifications($("#my-notif", el)));

  const reloadMe = async () => { const r = await api("/me"); S.me = r; };
  if (isOwner) {
    $("#ws-form", el).onsubmit = run(async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const terms = {}; termKeys.forEach(([k]) => { if (f["t_" + k]?.trim()) terms[k] = f["t_" + k].trim(); });
      const r = await api("/workspace", { method: "PUT", body: {
        name: f.name, currency: f.currency || "$", time_zone: f.time_zone || null, coverage_days: +f.coverage_days, default_lead_time_days: +f.default_lead_time_days,
        forecast_window_days: +f.forecast_window_days || 30, webhook_url: f.webhook_url || null, terms, lang: f.ws_lang,
        expiry_warning_days: f.expiry_warning_days === "" ? 3 : +f.expiry_warning_days,
        units: f.units.split(",").map((u) => u.trim()).filter(Boolean),
      } });
      S.me = { user: S.me.user, workspace: r.workspace }; toast(L("Ajustes guardados")); shell();
    });
    $$("[data-profile]", el).forEach((b) => (b.onclick = run(async () => {
      if (!confirm(L("¿Aplicar la plantilla «{name}»? Actualiza los nombres predeterminados y agrega unidades, categorías, ubicaciones y campos.",
        { name: profiles[b.dataset.profile].label }))) return;
      const r = await api(`/workspace/apply-profile/${b.dataset.profile}`, { method: "POST" });
      S.me = { user: S.me.user, workspace: r.workspace }; toast(L("Plantilla aplicada")); shell();
    })));
    $("#rotate", el).onclick = run(async () => { if (!confirm(L("El código anterior dejará de funcionar. ¿Continuar?"))) return; await api("/workspace/rotate-code", { method: "POST" }); await reloadMe(); viewSettings(el); });
    if ($("#test-hook", el)) $("#test-hook", el).onclick = run(async () => { await api("/workspace/test-webhook", { method: "POST" }); toast(L("Mensaje de prueba enviado")); });
  }
  $$("[data-access]", el).forEach((button) => (button.onclick = run(async () => {
    const member = members.find((m) => m.id === +button.dataset.access);
    const active = member.active === false;
    if (!confirm(L(active ? "¿Reactivar el acceso de {name}?" : "¿Suspender a {name}? Se cerrarán sus sesiones y cambiará el código de invitación. Se conserva el historial.", { name: member.name }))) return;
    await api(`/members/${member.id}/access`, { method: "PUT", body: { active } });
    await reloadMe();
    await viewSettings(el);
  })));
  $$("[data-add]", el).forEach((f) => (f.onsubmit = run(async (ev) => { ev.preventDefault(); await api(`/${f.dataset.add}`, { method: "POST", body: { name: f.name.value } }); viewSettings(el); })));
  $$("[data-rm]", el).forEach((b) => (b.onclick = run(async () => {
    const [k, id] = b.dataset.rm.split(":");
    if (!confirm(L("¿Eliminar? Los artículos asignados quedarán sin asignar."))) return;
    await api(`/${k}/${id}`, { method: "DELETE" }); viewSettings(el);
  })));
  $$("[data-rn]", el).forEach((b) => (b.onclick = run(async () => {
    const [k, id] = b.dataset.rn.split(":");
    const cur = (k === "categories" ? S.cats : S.locs).find((x) => x.id === +id);
    const name = prompt(L("Nuevo nombre"), cur?.name || ""); if (!name?.trim()) return;
    await api(`/${k}/${id}`, { method: "PUT", body: { name } }); viewSettings(el);
  })));
  $("#export", el).onclick = run(async () => {
    const txt = await api("/items/export.csv");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + txt], { type: "text/csv" }));
    a.download = `inventario-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  });
  $("#import", el).onchange = run(async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const r = await api("/items/import", { method: "POST", body: { csv: await file.text() } });
    toast(L("Importados: {a} nuevos, {b} actualizados", { a: r.created, b: r.updated })); pollAlerts(); e.target.value = "";
  });
  $("#logout2", el).onclick = run(async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); logoutLocal(); });
  $("#pw-form", el).onsubmit = run(async (ev) => {
    ev.preventDefault();
    const { new2, ...f } = Object.fromEntries(new FormData(ev.target));
    if (f.new !== new2) { ev.target.new2.focus(); return toast(L("Las contraseñas no coinciden"), true); }
    await api("/me/password", { method: "POST", body: f });
    ev.target.reset(); toast(L("Contraseña actualizada; se cerraron tus otras sesiones"));
  });
}

function describeAgent(ua) {
  if (!ua) return L("Navegador");
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : L("Navegador");
  return os ? L("{browser} en {os}", { browser: br, os }) : br;
}

async function renderSessions(box) {
  const rows = await api("/me/sessions");
  box.innerHTML = `<table><tbody>${rows.map((s) => `<tr>
    <td>${s.device_name ? `🖥️ <b>${esc(s.device_name)}</b><div class="hint">${L("App de escritorio")}</div>` : `🌐 ${esc(describeAgent(s.user_agent))}`}
      ${s.current ? ` <span class="pill ok">${L("Esta sesión")}</span>` : ""}</td>
    <td class="hint">${L("Último uso: {date}", { date: fmtDate(s.last_seen || s.created_at) })}</td>
    <td class="num">${s.current ? "" : `<button class="btn sm danger" data-revoke="${s.id}">${L("Cerrar")}</button>`}</td></tr>`).join("")}</tbody></table>`;
  $$("[data-revoke]", box).forEach((b) => (b.onclick = run(async () => {
    if (!confirm(L("¿Cerrar esa sesión? Tendrá que volver a iniciar sesión."))) return;
    await api(`/me/sessions/${b.dataset.revoke}`, { method: "DELETE" }); toast(L("Sesión cerrada")); renderSessions(box);
  })));
}

const FIELD_TYPES = { text: "Texto", number: "Número", date: "Fecha", select: "Lista de opciones", bool: "Sí / No" };

function renderFieldEditor(box) {
  let defs = fieldDefs().map((d) => ({ ...d }));
  const row = (d, i) => `<div class="card field-row" data-i="${i}" style="padding:10px;box-shadow:none">
    <div class="form" style="grid-template-columns:2fr 1.3fr auto">
      <label>${L("Nombre")}<input data-p="label" value="${esc(d.label)}" placeholder="${L("Ej. Marca, Talla, Color")}" required></label>
      <label>${L("Tipo")}<select data-p="type">${Object.entries(FIELD_TYPES).map(([k, v]) => `<option value="${k}" ${d.type === k ? "selected" : ""}>${L(v)}</option>`).join("")}</select></label>
      <div class="row" style="align-self:end;flex-wrap:nowrap">
        <button type="button" class="btn icon" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="${L("Subir")}">↑</button>
        <button type="button" class="btn icon" data-mv="1" ${i === defs.length - 1 ? "disabled" : ""} aria-label="${L("Bajar")}">↓</button>
        <button type="button" class="btn icon danger" data-del aria-label="${L("Quitar campo")}">✕</button></div>
      ${d.type === "select" ? `<label class="full">${L("Opciones")}<input data-p="options" value="${esc((d.options || []).join(", "))}" placeholder="${L("Separadas por coma: Ambiente, Refrigerado, Congelado")}"></label>` : ""}
      <label class="row full" style="color:var(--text)"><input type="checkbox" data-p="show_in_list" ${d.show_in_list ? "checked" : ""}> ${L("Mostrar en la lista de {items}", { items: esc(T("items").toLowerCase()) })}</label>
    </div></div>`;
  const read = () => $$(".field-row", box).forEach((r) => {
    const d = defs[+r.dataset.i];
    $$("[data-p]", r).forEach((inp) => {
      const p = inp.dataset.p;
      d[p] = p === "show_in_list" ? inp.checked : p === "options" ? inp.value.split(",").map((o) => o.trim()).filter(Boolean) : inp.value;
    });
  });
  const draw = () => {
    box.innerHTML = `<h2 style="margin-top:0">${L("Campos de los {items}", { items: esc(T("items").toLowerCase()) })}</h2>
      <p class="hint" style="margin-top:-4px">${L("Datos extra que lleva cada {item} en este espacio. Se validan según su tipo, se pueden buscar y salen en el CSV. La caducidad no va aquí: se activa por {item} con «Controlar caducidad» y se lleva por lote.", { item: esc(T("item").toLowerCase()) })}</p>
      <div class="stack">${defs.length ? defs.map(row).join("") : `<div class="hint">${L("Aún no hay campos propios.")}</div>`}</div>
      <div class="row between" style="margin-top:12px">
        <button type="button" class="btn sm" id="f-add">${L("+ Campo")}</button>
        <button type="button" class="btn primary" id="f-save">${L("Guardar campos")}</button></div>`;
    $("#f-add", box).onclick = () => { read(); defs.push({ label: "", type: "text", options: [], show_in_list: false }); draw(); $$(".field-row input", box).slice(-2)[0]?.focus(); };
    $$(".field-row", box).forEach((r) => {
      const i = +r.dataset.i;
      $('[data-p="type"]', r).onchange = () => { read(); draw(); };
      $("[data-del]", r).onclick = () => {
        read();
        if (defs[i].key && !confirm(L("¿Quitar «{label}»? Los valores ya capturados se conservan como datos libres.", { label: defs[i].label }))) return;
        defs.splice(i, 1); draw();
      };
      $$("[data-mv]", r).forEach((b) => (b.onclick = () => { read(); const j = i + +b.dataset.mv; [defs[i], defs[j]] = [defs[j], defs[i]]; draw(); }));
    });
    $("#f-save", box).onclick = run(async () => {
      read();
      const r = await api("/workspace", { method: "PUT", body: { field_defs: defs } });
      S.me = { user: S.me.user, workspace: r.workspace };
      defs = fieldDefs().map((d) => ({ ...d })); draw(); toast(L("Campos guardados"));
    });
  };
  draw();
}

// ---------- Ajustes del servidor (solo quien lo administra) ----------
const SMTP_PRESETS = {
  gmail: { label: "Gmail", host: "smtp.gmail.com", port: 587, security: "starttls",
    help: "Gmail pide una contraseña de aplicación, no la de siempre: Cuenta de Google → Seguridad → Verificación en dos pasos (actívala) → Contraseñas de aplicaciones.",
    link: "https://myaccount.google.com/apppasswords" },
  icloud: { label: "iCloud", host: "smtp.mail.me.com", port: 587, security: "starttls",
    help: "iCloud pide una contraseña específica para apps: Cuenta de Apple → Inicio de sesión y seguridad → Contraseñas específicas para apps.",
    link: "https://account.apple.com" },
  yahoo: { label: "Yahoo", host: "smtp.mail.yahoo.com", port: 465, security: "ssl",
    help: "Yahoo pide una contraseña de aplicación: Seguridad de la cuenta → Generar contraseña de aplicación." },
  zoho: { label: "Zoho Mail", host: "smtp.zoho.com", port: 465, security: "ssl",
    help: "Si tienes verificación en dos pasos, usa una contraseña específica de aplicación de Zoho." },
  brevo: { label: "Brevo", host: "smtp-relay.brevo.com", port: 587, security: "starttls",
    help: "Usuario: el «login SMTP» de Brevo. Contraseña: una clave SMTP. El remitente debe estar verificado en Brevo." },
};

async function downloadBackup(path) {
  const res = await fetch("/api/admin/" + path, { headers: { Authorization: "Bearer " + S.token, "X-Lang": LANG } });
  if (!res.ok) throw new Error(L("Error del servidor ({code})", { code: res.status }));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = (res.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "bienabasto-copia.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function showSnapshots(box, state) {
  const s = state || await api("/admin/snapshots");
  if (!s.enabled) {
    box.textContent = L("Respaldos automáticos desactivados");
    return;
  }
  const date = (e) => new Date(e.created_at).toLocaleString(LOCALES[LANG], { dateStyle: "medium", timeStyle: "short" });
  const labels = { daily: "Diario", manual: "Manual", restore: "Antes de restaurar" };
  box.innerHTML = `<p class="hint">${L("Cada 24 horas mientras la app esté encendida. Se conservan los últimos {n} respaldos diarios cifrados.", { n: s.keep })}</p>
    ${s.failed ? `<p role="alert">${L("El último respaldo falló. Revisa el espacio libre, la carpeta y la clave de recuperación.")}</p>` : ""}
    <p role="status">${s.files.length ? L("Última copia verificada · {date}", { date: date(s.files[0]) }) : L("Aún no hay copias. Puedes crear la primera ahora.")}</p>
    <div class="row" style="flex-wrap:wrap">
      <button type="button" class="btn primary" id="snapshot-now">${L("Crear respaldo ahora")}</button>
      ${s.key_ready ? `<button type="button" class="btn" id="snapshot-key">${L("Guardar clave de recuperación")}</button>` : ""}
    </div>
    <p class="hint">${L("Descarga una copia y guarda la clave por separado, fuera de este equipo. Para recuperar los datos en otro equipo necesitas ambas.")}</p>
    ${s.files.length ? `<div class="row" style="flex-wrap:wrap">
      <select id="snapshot-files" style="width:auto;max-width:100%" aria-label="${L("Respaldos guardados")}">
        ${s.files.map((e) => `<option value="${esc(e.name)}">${date(e)} · ${L(labels[e.kind])}</option>`).join("")}
      </select>
      <button type="button" class="btn" id="snapshot-get">${L("Descargar copia cifrada")}</button>
    </div>` : ""}`;
  $("#snapshot-now", box).onclick = run(async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await showSnapshots(box, await api("/admin/snapshots", { method: "POST" }));
      toast(L("Respaldo verificado"));
    } catch (err) {
      button.disabled = false;
      await showSnapshots(box);
      throw err;
    }
  });
  if (s.key_ready) $("#snapshot-key", box).onclick = run(() => downloadBackup("snapshots/key"));
  if (s.files.length) $("#snapshot-get", box).onclick = run(() => downloadBackup("snapshots/" + $("#snapshot-files", box).value));
}

function restoreFile(file, firstInstall) {
  const submit = async (key) => {
    toast(L("Restaurando…"));
    const path = firstInstall ? "/setup/restore" : "/admin/restore?confirm=replace";
    const r = await api(path, { method: "POST", raw: file, setupCode: $("#setup-code")?.value, recoveryKey: key });
    logoutLocal();
    toast(L("Listo: {users} usuario(s) y {items} artículo(s). Entra con tu correo y contraseña de siempre.", { users: r.users, items: r.items }));
  };
  if (!file.name.toLowerCase().endsWith(".bab")) return submit("");
  modal(`<h3>${L("Clave de recuperación")}</h3>
    <p>${L("En el equipo original puedes dejar este campo vacío. Para una copia de otro equipo, elige el archivo de clave que guardaste.")}</p>
    <label>${L("Archivo de clave (.txt)")}<input id="key-file" type="file" accept=".txt,text/plain"></label>
    <div class="row" style="flex-wrap:wrap;margin-top:16px">
      <button class="btn" id="cancel">${L("Cancelar")}</button>
      <button class="btn primary" id="restore">${L("Restaurar copia")}</button>
    </div>`, (root, close) => {
    $("#cancel", root).onclick = close;
    $("#restore", root).onclick = run(async (e) => {
      const button = e.currentTarget;
      const selected = $("#key-file", root).files[0];
      if (selected && selected.size > 256) throw new Error(L("Selecciona el archivo de clave correcto"));
      const key = selected ? (await selected.text()).trim() : "";
      if (selected && !/^[A-Za-z0-9_-]{43}=$/.test(key)) throw new Error(L("Selecciona el archivo de clave correcto"));
      button.disabled = true;
      try { await submit(key); close(); } finally { button.disabled = false; }
    });
  });
}

function renderServerUpdate(box) {
  let initialVersion;
  const messages = {
    starting: "El actualizador se está iniciando.",
    offline: "El actualizador no responde. Pide a quien administra el servidor que revise el servicio.",
    checking: "Buscando una versión nueva…",
    updating: "Guardando una copia y actualizando. La app volverá en unos momentos.",
    updated: "Actualización completada.",
    failed: "No se pudo completar la operación. Revisa la conexión e inténtalo de nuevo.",
    rolled_back: "La actualización falló y se restauró la versión anterior de la app.",
  };
  const refresh = async () => {
    if (!box.isConnected) return;
    let state;
    try {
      state = await api("/admin/update");
    } catch {
      box.innerHTML = `<p class="hint" role="status">${L("Esperando conexión con el servidor…")}</p>`;
      setTimeout(refresh, 4000);
      return;
    }
    if (initialVersion && initialVersion !== state.current) return location.reload();
    initialVersion = state.current;
    if (state.local) {
      box.innerHTML = `<p>${L("Versión instalada: {version}", { version: esc(state.current) })}</p>
        <p class="hint">${L("Para actualizar BienAbasto Local, cierra la app y abre la nueva versión en este mismo equipo y usuario. Tus datos se guardan por separado.")}</p>
        <a class="btn" href="https://github.com/isaacmateosv/bienabasto/releases/latest" target="_blank" rel="noopener noreferrer">${L("Ver versión disponible")}</a>`;
      return;
    }
    const busy = state.pending || ["checking", "updating"].includes(state.phase);
    const message = !state.enabled ? "El actualizador del servidor no está conectado"
      : messages[state.phase] || (state.available ? "Hay una actualización disponible." : "Ya tienes la versión más reciente.");
    box.innerHTML = `
      <p class="hint">${L("Versión instalada: {version}", { version: esc(state.current) })}
        ${state.latest ? ` · ${L("Última versión: {version}", { version: esc(state.latest) })}` : ""}</p>
      <p class="hint" role="status">${L(message)}</p>
      ${state.enabled ? `<div class="row">
        <button type="button" class="btn" data-update="check" ${busy ? "disabled" : ""}>${L("Buscar actualizaciones")}</button>
        ${state.available ? `<button type="button" class="btn primary" data-update="apply" ${busy ? "disabled" : ""}>${L("Actualizar BienAbasto")}</button>` : ""}
      </div>` : ""}`;
    $$("[data-update]", box).forEach((button) => (button.onclick = run(async () => {
      const action = button.dataset.update;
      if (action === "apply" && !confirm(L("¿Actualizar BienAbasto? La app dejará de responder brevemente mientras se reinicia."))) return;
      button.disabled = true;
      try {
        const target = action === "apply" ? "?version=" + encodeURIComponent(state.latest) : "";
        await api(`/admin/update/${action}${target}`, { method: "POST" });
      } finally {
        await refresh();
      }
    })));
    if (busy || state.phase === "offline") setTimeout(refresh, state.phase === "offline" ? 15000 : 3000);
  };
  refresh();
}

async function renderServerSettings(box, onChange) {
  const s = await api("/admin/server");
  const locked = (k) => s.locked.includes(k);
  const dis = (k) => (locked(k) ? `disabled title="${L("Definido en el archivo .env del servidor")}"` : "");
  const lockHint = (k) => (locked(k) ? `<span class="hint">🔒 ${L("Definido en el archivo .env del servidor")}</span>` : "");
  const preset = Object.keys(SMTP_PRESETS).find((k) => SMTP_PRESETS[k].host === s.smtp_host) || (s.smtp_host ? "other" : "");
  const anyLocked = s.locked.some((k) => k.startsWith("smtp_"));
  box.innerHTML = `
    <div class="row between"><h2 style="margin:0">${L("Servidor")} <span class="pill">${L("Avanzado")}</span></h2>
      <span class="pill ${s.smtp_enabled ? "ok" : ""}">${s.smtp_enabled ? L("Correo listo") : L("Correo sin configurar")}</span></div>
    <p class="hint">${L("Ajustes de toda la instalación, para todos los espacios. Solo tú los ves porque administras el servidor.")}</p>
    <h3>${L("Actualizaciones")}</h3>
    <div id="server-update"></div>
    <form id="server-form" autocomplete="off">
      <h3>${L("Correo de salida")}</h3>
      <p class="hint" style="margin-top:-6px">${L("Con él se envían los avisos por correo y los enlaces para recuperar la contraseña.")}</p>
      <div class="form">
        <label class="full">${L("Proveedor")}<select id="smtp-preset" ${anyLocked ? "disabled" : ""}>
          <option value="">${L("Elige tu proveedor…")}</option>
          ${Object.entries(SMTP_PRESETS).map(([k, p]) => `<option value="${k}" ${k === preset ? "selected" : ""}>${p.label}</option>`).join("")}
          <option value="other" ${preset === "other" ? "selected" : ""}>${L("Otro (lo escribo yo)")}</option></select></label>
        <div class="full hint" id="preset-help"></div>
        <label>${L("Servidor SMTP")}<input name="smtp_host" value="${esc(s.smtp_host)}" placeholder="smtp.ejemplo.com" ${dis("smtp_host")}>${lockHint("smtp_host")}</label>
        <label>${L("Puerto")}<input name="smtp_port" type="number" min="1" max="65535" value="${s.smtp_port}" ${dis("smtp_port")}>${lockHint("smtp_port")}</label>
        <label>${L("Seguridad")}<select name="smtp_security" ${dis("smtp_security")}>
          ${[["starttls", "STARTTLS (587)"], ["ssl", "SSL/TLS (465)"], ["none", L("Ninguna")]].map(([v, t]) => `<option value="${v}" ${v === s.smtp_security ? "selected" : ""}>${t}</option>`).join("")}
        </select>${lockHint("smtp_security")}</label>
        <label>${L("Usuario")}<input name="smtp_user" value="${esc(s.smtp_user)}" placeholder="${L("tu@correo.com")}" autocomplete="off" ${dis("smtp_user")}>${lockHint("smtp_user")}</label>
        <label>${L("Contraseña")}<span class="pw"><input name="smtp_password" type="password" autocomplete="new-password" placeholder="${s.has_password ? "••••••••" : ""}" ${dis("smtp_password")}>
          <button type="button" class="pw-toggle" aria-pressed="false">${L("Mostrar")}</button></span>
          ${s.has_password && !locked("smtp_password") ? `<span class="hint">${L("Guardada. Déjala vacía para conservarla.")}</span>` : ""}${lockHint("smtp_password")}</label>
        <label>${L("Remitente")} <span class="hint">${L("(opcional)")}</span><input name="smtp_from" value="${esc(s.smtp_from)}" placeholder="BienAbasto <${esc(s.smtp_user || L("tu@correo.com"))}>" ${dis("smtp_from")}>
          <span class="hint">${L("Si lo dejas vacío se usa el usuario.")}</span>${lockHint("smtp_from")}</label>
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
        ${s.has_password && !locked("smtp_password") ? `<button type="button" class="btn sm danger" id="smtp-clear">${L("Borrar contraseña")}</button><span class="grow"></span>` : ""}
        <button type="button" class="btn" id="smtp-test">${L("Enviar correo de prueba")}</button>
      </div>
      <h3>${L("Respaldos automáticos")}</h3>
      <div id="snapshots">${L("Consultando respaldos…")}</div>
      <h3>${L("Restaurar o exportar datos")}</h3>
      <p><strong>${L("La exportación JSON contiene datos privados y claves sin cifrar. Guárdala en un lugar seguro.")}</strong></p>
      <p class="hint" style="margin-top:-6px">${L("La copia lleva todos los datos del servidor: espacios, cuentas, artículos, historial, lotes, compras y estos ajustes. Sirve de respaldo y para mudarte a otro servidor: descárgala aquí y súbela en el nuevo, en su primera pantalla o en esta tarjeta.")}</p>
      <div class="row" style="flex-wrap:wrap">
        <button type="button" class="btn" id="backup-dl">⬇ ${L("Exportar JSON sin cifrar")}</button>
        <label class="btn danger">⬆ ${L("Restaurar desde un archivo…")}<input type="file" id="backup-up" accept=".bab,.json,.db,.sqlite,application/json" hidden></label>
      </div>
      <p class="hint">${L("Restaurar reemplaza todos los datos de este servidor. Puedes usar un archivo .bab, .json o .db.")}</p>
      <h3>${L("Acceso")}</h3>
      <div class="form">
        <label class="full">${L("Dirección pública")}
          <span class="inline-field"><input name="app_url" value="${esc(s.app_url)}" placeholder="https://bienabasto.midominio.com" style="margin:0" ${dis("app_url")}>
          ${locked("app_url") ? "" : `<button type="button" class="btn" id="use-origin">${L("Usar esta")}</button>`}</span>
          <span class="hint">${L("La dirección con la que se abre la app (túnel o dominio). Se usa en los enlaces de los correos.")}</span>${lockHint("app_url")}</label>
        <label class="row full" style="color:var(--text)"><input type="checkbox" name="allow_signup" ${s.allow_signup ? "checked" : ""} ${dis("allow_signup")}>
          <span>${L("Permitir crear espacios nuevos")}<span class="hint" style="display:block">${L("Desactívalo cuando ya estén todos; los demás pueden unirse con un código de invitación.")}</span></span></label>
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn primary">${L("Guardar ajustes del servidor")}</button></div>
    </form>`;
  renderServerUpdate($("#server-update", box));
  const f = $("#server-form", box);
  const showHelp = () => {
    const p = SMTP_PRESETS[$("#smtp-preset", box).value];
    $("#preset-help", box).innerHTML = p ? `ℹ️ ${L(p.help)}${p.link ? ` <a href="${p.link}" target="_blank" rel="noopener">${L("Abrir")} ↗</a>` : ""}` : "";
  };
  showHelp();
  $("#smtp-preset", box).onchange = () => {
    const p = SMTP_PRESETS[$("#smtp-preset", box).value];
    if (p) { f.smtp_host.value = p.host; f.smtp_port.value = p.port; f.smtp_security.value = p.security; f.smtp_user.focus(); }
    showHelp();
  };
  $(".pw-toggle", box).onclick = (e) => {
    const i = f.smtp_password, show = i.type === "password";
    i.type = show ? "text" : "password"; e.target.textContent = show ? L("Ocultar") : L("Mostrar");
  };
  if ($("#use-origin", box)) $("#use-origin", box).onclick = () => { f.app_url.value = location.origin; };
  const body = () => {
    const out = {};
    for (const k of ["smtp_host", "smtp_security", "smtp_user", "smtp_from", "app_url"]) if (!locked(k)) out[k] = f[k].value.trim();
    if (!locked("smtp_port")) out.smtp_port = +f.smtp_port.value || 587;
    if (!locked("smtp_password") && f.smtp_password.value) out.smtp_password = f.smtp_password.value;
    if (!locked("allow_signup")) out.allow_signup = f.allow_signup.checked;
    return out;
  };
  const refresh = async () => { S.cfg = await api("/config"); renderServerSettings(box, onChange); onChange?.(); };
  f.onsubmit = run(async (ev) => {
    ev.preventDefault();
    await api("/admin/server", { method: "PUT", body: body() });
    toast(L("Ajustes del servidor guardados")); await refresh();
  });
  $("#smtp-test", box).onclick = run(async (e) => {
    e.target.disabled = true; e.target.textContent = L("Enviando…");
    try {
      const r = await api("/admin/server/test-email", { method: "POST", body: body() });
      toast(L("Correo de prueba enviado a {email}. Si llegó, guarda los ajustes.", { email: r.sent_to }));
    } finally { e.target.disabled = false; e.target.textContent = L("Enviar correo de prueba"); }
  });
  $("#backup-dl", box).onclick = run(() => downloadBackup("backup"));
  run(() => showSnapshots($("#snapshots", box)))();
  $("#backup-up", box).onchange = run(async (e) => {
    const file = e.target.files[0]; e.target.value = ""; if (!file) return;
    const word = L("REEMPLAZAR");
    const typed = prompt(L("Esto borra TODOS los datos de este servidor y los reemplaza por los de «{file}». No se puede deshacer; descarga antes una copia si la necesitas.\n\nEscribe {word} para continuar:", { file: file.name, word }));
    if ((typed || "").trim().toUpperCase() !== word) return toast(L("Restauración cancelada"));
    return restoreFile(file, false);
  });
  if ($("#smtp-clear", box)) $("#smtp-clear", box).onclick = run(async () => {
    if (!confirm(L("¿Borrar la contraseña del correo? Dejarán de enviarse correos hasta que pongas otra."))) return;
    await api("/admin/server", { method: "PUT", body: { clear_password: true } });
    toast(L("Contraseña borrada")); await refresh();
  });
}

async function renderMyNotifications(box) {
  const sub = await pushSubscription().catch(() => null);
  S.pushOn = !!sub;
  const cfg = S.cfg || {};
  let pushHtml;
  if (!cfg.push_enabled) pushHtml = `<span class="hint">${L("El servidor no tiene habilitadas las notificaciones push.")}</span>`;
  else if (!window.isSecureContext) pushHtml = `<span class="hint">${L("Requieren abrir la app por HTTPS (túnel o dominio).")}</span>`;
  else if (!pushSupported()) pushHtml = isIOS() && !isStandalone()
    ? `<span class="hint">${L("En iPhone/iPad: toca Compartir → «Agregar a pantalla de inicio», abre la app desde ahí y activa los avisos.")}</span>`
    : `<span class="hint">${L("Este navegador no admite notificaciones push.")}</span>`;
  else if (Notification.permission === "denied") pushHtml = `<span class="hint">${L("Bloqueaste las notificaciones para este sitio; actívalas en la configuración del navegador.")}</span>`;
  else pushHtml = sub ? `<span class="pill ok">${L("Activas en este dispositivo")}</span> <button class="btn sm" id="push-off">${L("Desactivar")}</button>`
    : `<button class="btn sm primary" id="push-on">${L("Activar en este dispositivo")}</button>`;
  box.innerHTML = `<h2 style="margin-top:0">${L("Mis notificaciones")}</h2>
    <p class="hint" style="margin-top:-4px">${L("Te avisamos cuando algo llega al mínimo, se agota o se va a acabar antes de tu próxima compra.")}</p>
    <table class="notification-options"><tbody>
      <tr><td><b>${L("Push")}</b><div class="hint">${L("Llegan al celular o la computadora aunque la app esté cerrada.")}</div></td><td class="num">${pushHtml}</td></tr>
      <tr><td><b>${L("Correo")}</b><div class="hint">${esc(S.me.user.email)}</div></td><td class="num">${cfg.smtp_enabled
        ? `<label class="row" style="justify-content:flex-end;color:var(--text)"><input type="checkbox" id="email-on" ${S.me.user.email_alerts ? "checked" : ""}> ${L("Recibir avisos")}</label>`
        : `<span class="hint">${L("El servidor no tiene correo configurado.")}</span>`}</td></tr>
    </tbody></table>
    ${(cfg.smtp_enabled || S.pushOn) ? `<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn sm" id="notif-test">${L("Enviarme una prueba")}</button></div>` : ""}`;
  const again = () => renderMyNotifications(box);
  if ($("#push-on", box)) $("#push-on", box).onclick = run(async () => { await enablePush(); toast(L("Avisos activados en este dispositivo")); again(); });
  if ($("#push-off", box)) $("#push-off", box).onclick = run(async () => { await disablePush(); toast(L("Avisos desactivados en este dispositivo")); again(); });
  if ($("#email-on", box)) $("#email-on", box).onchange = run(async (e) => {
    S.me = await api("/me", { method: "PUT", body: { email_alerts: e.target.checked } });
    toast(L(e.target.checked ? "Recibirás avisos por correo" : "Ya no recibirás avisos por correo"));
  });
  if ($("#notif-test", box)) $("#notif-test", box).onclick = run(async () => {
    const r = await api("/me/test-notification", { method: "POST" });
    const parts = [];
    if (r.push_devices) parts.push(L(r.push_devices === 1 ? "push a {a} de 1 dispositivo" : "push a {a} de {b} dispositivos", { a: r.push_sent, b: r.push_devices }));
    if (r.emailed) parts.push(L("correo"));
    toast(parts.length ? L("Prueba enviada: {what}", { what: parts.join(L(" y ")) }) : L("No hay canales activos para probar"));
  });
}

function fmtDate(s) {
  if (!s) return "";
  const d = new Date(s.endsWith("Z") || s.includes("+") ? s : s + "Z");
  return d.toLocaleString(LOCALES[LANG], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// ---------- Manual de uso (frontend/manual/<idioma>.md) ----------
const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Markdown mínimo para el manual: títulos, párrafos, listas, tablas, citas, código y enlaces. */
function md(src) {
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<i>$1</i>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, href) => href.startsWith("#")
      ? `<a href="#/ayuda" data-sec="${href.slice(1)}">${txt}</a>`
      : `<a href="${href}" target="_blank" rel="noopener">${txt}</a>`);
  const lines = src.replace(/\r/g, "").split("\n");
  let html = "", i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("```")) {
      const buf = []; i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++; html += `<pre>${esc(buf.join("\n"))}</pre>`; continue;
    }
    const h = l.match(/^(#{1,3}) (.+)/);
    if (h) { html += `<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`; i++; continue; }
    if (l.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      html += `<div class="table-wrap"><table><thead><tr>${cells(rows[0]).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${
        rows.slice(2).map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      continue;
    }
    if (l.startsWith(">")) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith(">")) buf.push(lines[i++].replace(/^>\s?/, ""));
      html += `<blockquote>${inline(buf.join(" "))}</blockquote>`; continue;
    }
    const list = l.match(/^(\d+\.|-) /);
    if (list) {
      const ordered = list[1] !== "-", items = [];
      while (i < lines.length && (/^(\d+\.|-) /.test(lines[i]) || /^ {2,}\S/.test(lines[i]))) {
        if (/^ {2,}\S/.test(lines[i])) items[items.length - 1] += " " + lines[i].trim();
        else items.push(lines[i].replace(/^(\d+\.|-) /, ""));
        i++;
      }
      html += `<${ordered ? "ol" : "ul"}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`;
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||>|```|\d+\. |- )/.test(lines[i])) buf.push(lines[i++]);
    html += `<p>${inline(buf.join(" "))}</p>`;
  }
  return html;
}

async function renderManual(el) {
  el.innerHTML = `<p class="hint">${L("Cargando…")}</p>`;
  const res = await fetch(`/static/manual/${LANG}.md`, { cache: "no-cache" }).catch(() => null);
  if (!res?.ok) { el.innerHTML = `<div class="card empty"><b>${L("No se pudo cargar el manual")}</b>${L("Revisa tu conexión e inténtalo de nuevo.")}</div>`; return; }
  const body = md(await res.text());
  const tmp = document.createElement("div"); tmp.innerHTML = body;
  const toc = [...tmp.querySelectorAll("h2")].map((h) => `<a href="#/ayuda" data-sec="${h.id}">${h.textContent}</a>`).join("");
  el.innerHTML = `<div class="manual-wrap"><nav class="manual-toc" aria-label="${L("Contenido")}"><b>${L("Contenido")}</b>${toc}</nav><article class="manual">${body}</article></div>`;
  el.onclick = (e) => {
    const a = e.target.closest("[data-sec]"); if (!a) return;
    e.preventDefault();
    document.getElementById(a.dataset.sec)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const sec = params().get("s");
  if (sec) document.getElementById(sec)?.scrollIntoView({ block: "start" });
}

async function viewHelp(el) { await renderManual(el); }

function renderPublicHelp() {
  document.title = `${L("Manual de uso")} · BienAbasto`;
  $("#app").innerHTML = `
  <div class="help-public">
    <header class="row between"><a href="#/" class="auth-logo-m" style="display:flex;margin:0;color:inherit;text-decoration:none"><img src="/static/icon.svg" alt=""> BienAbasto</a>
      <div class="row">${langSwitch()}<a class="btn sm" href="#/">${L("Entrar")}</a></div></header>
    <main id="help-view"></main>
  </div>`;
  renderManual($("#help-view")).catch((e) => toast(e.message, true));
}

// ---------- Arranque ----------
function renderReset(token) {
  $("#app").innerHTML = `
  <div class="auth" style="padding-top:10vh">
    <div class="auth-logo-m" style="display:flex"><img src="/static/icon.svg" alt=""> BienAbasto</div>
    <div><h2 class="auth-title">${L("Elige una contraseña nueva")}</h2>
      <form class="stack" id="reset-form">
        <label class="field">${L("Contraseña nueva")}<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
        <label class="field">${L("Repítela")}<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn primary lg">${L("Guardar y entrar")}</button>
        <a href="#/" class="hint" style="text-align:center">${L("Volver a iniciar sesión")}</a>
      </form></div></div>`;
  $("#reset-form").onsubmit = run(async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    if (f.password !== f.password2) return toast(L("Las contraseñas no coinciden"), true);
    const r = await api("/auth/reset", { method: "POST", body: { token, password: f.password } });
    S.token = r.token; localStorage.setItem("token", r.token);
    S.me = { user: r.user, workspace: r.workspace };
    history.replaceState(null, "", "/#/panel");
    toast(L("Contraseña actualizada"));
    await boot();
  });
}

async function boot() {
  const resetToken = location.hash.startsWith("#/reset") && params().get("token");
  if (resetToken) return renderReset(resetToken);
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* sin SW: la app funciona igual */ });
  }
  if (!S.token) return location.hash.startsWith("#/ayuda") ? renderPublicHelp() : renderAuth();
  try {
    if (!S.me) S.me = await api("/me");
    // Sincroniza el idioma: el elegido en este navegador manda; si nunca se eligió, se usa el de la cuenta
    if (S.me.user.lang && S.me.user.lang !== LANG) {
      if (!localStorage.getItem("lang")) { setLang(S.me.user.lang); S.me = await api("/me"); }
      else S.me = await api("/me", { method: "PUT", body: { lang: LANG } });
    }
    if (!S.cfg) S.cfg = await api("/config");
    S.pushOn = !!(await pushSubscription().catch(() => null));
  } catch (e) {
    if (S.token) connectionError(e);
    return;
  }
  await pollAlerts(false);
  try { S.pending = (await api("/dashboard")).shopping_pending; } catch (e) { /* noop */ }
  shell();
  clearInterval(boot._t);
  boot._t = setInterval(pollAlerts, 60000);
}
window.addEventListener("hashchange", () => (S.me && !location.hash.startsWith("#/reset") ? shell() : boot()));
boot();
