/* BienAbasto — SPA sin dependencias. */
"use strict";

const S = { token: localStorage.getItem("token"), me: null, cats: [], locs: [], items: [], alerts: [] };
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (x) => (x == null ? "" : Number.isInteger(+x) ? String(+x) : (+x).toLocaleString("es", { maximumFractionDigits: 3 }));
const T = (k) => (S.me?.workspace.terms || {})[k] || k;
const money = (x) => (x == null ? "" : `${S.me.workspace.currency}${(+x).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const LEVEL = { ok: "Bien", forecast: "Por agotarse", low: "Bajo mínimo", out: "Agotado", expiring: "Por vencer", expired: "Vencido" };
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const shortDate = (iso) => { if (!iso) return ""; const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? " " + y : ""}`; };
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fieldDefs = () => S.me?.workspace.field_defs || [];
const daysText = (n) => (n < 0 ? `venció hace ${-n} día${n === -1 ? "" : "s"}` : n === 0 ? "vence hoy" : n === 1 ? "vence mañana" : `vence en ${n} días`);

// ---------- API ----------
async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json" };
  if (S.token) headers.Authorization = "Bearer " + S.token;
  const res = await fetch("/api" + path, {
    method: opts.method || "GET", headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && !path.startsWith("/auth")) { logoutLocal(); throw new Error("Sesión expirada"); }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    let msg = data?.detail || "Error";
    if (Array.isArray(msg)) msg = "Revisa los datos: " + msg.map((d) => d.loc?.slice(-1)[0]).join(", ");
    throw new Error(msg);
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

// ---------- Auth ----------
function logoutLocal() {
  S.token = null; S.me = null;
  localStorage.removeItem("token");
  renderAuth();
}

async function renderAuth(mode = "login") {
  let profiles = {};
  try { [profiles, S.cfg] = await Promise.all([api("/profiles"), api("/config")]); } catch (e) { /* sin conexión */ }
  const signup = S.cfg?.signup_enabled !== false;
  if (mode === "new" && !signup) mode = "login";
  $("#app").innerHTML = `
  <div class="auth">
    <div class="brand" style="justify-content:center;font-size:20px;margin-bottom:12px">
      <img src="/static/icon.svg" alt=""> BienAbasto</div>
    <p class="sub" style="text-align:center">Lleva el control de lo que tienes y genera tu lista de compras automáticamente.</p>
    <div class="card">
      <div class="tabs">
        <button data-m="login" class="${mode === "login" ? "on" : ""}">Entrar</button>
        ${signup ? `<button data-m="new" class="${mode === "new" ? "on" : ""}">Crear espacio</button>` : ""}
        <button data-m="join" class="${mode === "join" ? "on" : ""}">Unirme</button>
      </div>
      <form class="stack" id="auth-form">
        ${mode !== "login" ? `<label>Tu nombre<input name="name" required autocomplete="name"></label>` : ""}
        <label>Correo<input name="email" type="email" required autocomplete="email"></label>
        <label>Contraseña<input name="password" type="password" required minlength="${mode === "login" ? 1 : 8}"
          autocomplete="${mode === "login" ? "current-password" : "new-password"}">
          ${mode !== "login" ? `<div class="hint">Mínimo 8 caracteres.</div>` : ""}</label>
        ${mode === "new" ? `
          <label>Nombre del espacio<input name="workspace_name" placeholder="Ej. Casa, Restaurante Centro" required></label>
          <div><label>¿Para qué lo usarás? <span class="hint">(ajusta términos y catálogos; podrás cambiarlo)</span></label>
          <div class="profiles" style="margin-top:6px">
            ${Object.entries(profiles).map(([k, p], i) => `<label><input type="radio" name="profile" value="${k}" ${k === "hogar" || (!profiles.hogar && i === 0) ? "checked" : ""}>${esc(p.label)}</label>`).join("")}
          </div></div>` : ""}
        ${mode === "join" ? `<label>Código de invitación<input name="join_code" required placeholder="Ej. A1B2C3" style="text-transform:uppercase"></label>
          <p class="hint">Pídele el código a quien administra el espacio (Ajustes → Miembros).</p>` : ""}
        <button class="btn primary" type="submit">${mode === "login" ? "Entrar" : mode === "new" ? "Crear y empezar" : "Unirme"}</button>
        ${mode === "login" ? `<button type="button" class="btn sm" id="forgot" style="align-self:center;border:0;background:none;color:var(--brand)">¿Olvidaste tu contraseña?</button>` : ""}
      </form>
    </div>
  </div>`;
  $$(".tabs button").forEach((b) => (b.onclick = () => renderAuth(b.dataset.m)));
  if ($("#forgot")) $("#forgot").onclick = run(async () => {
    if (!S.cfg?.smtp_enabled) return toast("Pide a quien administra el servidor que restablezca tu contraseña", true);
    const email = prompt("Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva:", $("#auth-form").email.value);
    if (!email?.trim()) return;
    await api("/auth/forgot", { method: "POST", body: { email } });
    toast("Si el correo está registrado, te llegará un enlace en unos minutos");
  });
  $("#auth-form").onsubmit = run(async (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.target));
    const r = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body });
    S.token = r.token;
    localStorage.setItem("token", r.token);
    S.me = { user: r.user, workspace: r.workspace };
    location.hash = mode === "new" ? "#/inventario" : "#/panel";
    await boot();
  });
}

// ---------- Shell ----------
const ROUTES = {
  panel: { ico: "◎", label: () => "Panel", view: viewPanel },
  inventario: { ico: "▦", label: () => T("items"), view: viewInventory },
  conteo: { ico: "✎", label: () => "Conteo", view: viewCount },
  compras: { ico: "☰", label: () => T("shopping_list"), view: viewShopping },
  historial: { ico: "↺", label: () => "Historial", view: viewHistory, hideM: true },
  ajustes: { ico: "⚙", label: () => "Ajustes", view: viewSettings },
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
          <span class="ico" aria-hidden="true">${r.ico}</span><span>${esc(r.label())}</span>
          ${k === "panel" && unseen ? `<span class="badge">${unseen}</span>` : ""}
          ${k === "compras" && S.pending ? `<span class="badge" style="background:var(--brand);color:var(--brand-ink)">${S.pending}</span>` : ""}
        </a>`).join("")}
      <div class="spacer"></div>
      <a href="#" id="logout" class="hide-m"><span class="ico">⎋</span><span>Salir</span></a>
    </nav>
    <main id="view"></main>
  </div>`;
  $("#logout").onclick = run(async (e) => { e.preventDefault(); await api("/auth/logout", { method: "POST" }).catch(() => {}); logoutLocal(); });
  const r = ROUTES[route] || ROUTES.panel;
  document.title = `${r.label()} · ${S.me.workspace.name}`;
  r.view($("#view")).catch((e) => toast(e.message, true));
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
      new Notification(`${S.me.workspace.name}: hay que reabastecer`, { body: fresh.map((a) => a.message).join("\n"), icon: "/static/icon.svg" });
    }
    const badge = $('nav a[href="#/panel"] .badge');
    const unseen = S.alerts.filter((a) => !a.seen).length;
    if (badge) badge.textContent = unseen;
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
  const ref = it.target_quantity || it.min_quantity * 2 || it.quantity || 1;
  const pct = Math.max(0, Math.min(100, (it.quantity / ref) * 100));
  return `<div class="bar ${it.status.level}"><i style="width:${pct}%"></i></div>`;
}

function expiryPill(st) {
  if (st.expiry_level === "expired") return `<span class="pill out" title="${num(st.expired_qty)} vencido">Vencido</span>`;
  if (st.expiry_level === "expiring") return `<span class="pill forecast">Vence ${shortDate(st.next_expiry)}</span>`;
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
  if (st.days_left != null) parts.push(`~${Math.max(0, Math.round(st.days_left))} días restantes`);
  if (st.reason && st.level !== "ok") parts.push(st.reason);
  if (st.next_expiry && st.expiry_level === "none") parts.push(`Vence ${shortDate(st.next_expiry)}`);
  return parts.filter(Boolean).map(esc).join(" · ");
}

function itemRow(it) {
  const step = 1; // −/+ mueven de uno en uno; tocar la cantidad permite escribirla exacta
  return `<div class="card item" data-id="${it.id}">
    <div class="info" data-edit="${it.id}">
      <div class="name">${esc(it.name)} ${it.status.level !== "ok" ? statusPill(it.status) : ""} ${expiryPill(it.status)}</div>
      <div class="meta">${itemMeta(it)}</div>
      ${stockBar(it)}
    </div>
    <button class="btn icon" data-mv="out" data-id="${it.id}" data-step="${step}" aria-label="${esc(T("consume"))} ${esc(it.name)}" title="${esc(T("consume"))}">−</button>
    <button class="qty qty-btn" data-set="${it.id}" title="Escribir cantidad exacta" aria-label="Cantidad de ${esc(it.name)}: ${num(it.quantity)} ${esc(it.unit)}. Tocar para cambiar">${num(it.quantity)}<small>${esc(it.unit)}</small></button>
    <button class="btn icon" data-mv="in" data-id="${it.id}" data-step="${step}" aria-label="Agregar ${esc(it.name)}" title="Agregar">+</button>
  </div>`;
}

function bindItemRows(root, reload) {
  $$("[data-mv]", root).forEach((b) => (b.onclick = run(async () => {
    const it = S.items.find((i) => i.id === +b.dataset.id);
    // Para artículos con caducidad, agregar pide la fecha del lote
    if (b.dataset.mv === "in" && it?.track_expiry) return scanSheet(it, reload, { focusExpiry: true });
    b.disabled = true;
    await api(`/items/${b.dataset.id}/movements`, { method: "POST", body: { kind: b.dataset.mv, amount: +b.dataset.step } });
    await reload(); pollAlerts();
  })));
  $$("[data-set]", root).forEach((b) => (b.onclick = run(async () => {
    const it = S.items.find((i) => i.id === +b.dataset.set);
    const v = prompt(`¿Cuánto ${it.name} hay ahora? (${it.unit})`, num(it.quantity));
    if (v == null || v.trim() === "") return;
    const q = Number(v.replace(",", "."));
    if (!(q >= 0)) return toast("Cantidad inválida", true);
    await api(`/items/${it.id}/movements`, { method: "POST", body: { kind: "adjust", amount: q } });
    await reload(); pollAlerts();
  })));
  $$("[data-edit]", root).forEach((el) => (el.onclick = () => openItemModal(S.items.find((i) => i.id === +el.dataset.edit), reload)));
}

function modal(html, onMount) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="backdrop"><div class="card modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const close = () => (root.innerHTML = "");
  $(".backdrop", root).onclick = (e) => { if (e.target.classList.contains("backdrop")) close(); };
  document.addEventListener("keydown", function k(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", k); } });
  onMount?.(root, close);
  if (!root.contains(document.activeElement)) $("input,select", root)?.focus();
  return close;
}

function openItemModal(it, reload, preset = {}) {
  const isNew = !it;
  it = it || { name: "", unit: S.me.workspace.units[0] || "pz", quantity: 0, min_quantity: 1, target_quantity: 0, pack_size: 1, custom: {}, ...preset };
  const opt = (list, sel) => `<option value="">—</option>` + list.map((o) => `<option value="${o.id}" ${o.id === sel ? "selected" : ""}>${esc(o.name)}</option>`).join("");
  const units = [...new Set([...(S.me.workspace.units || []), it.unit])];
  const defs = fieldDefs();
  const defKeys = new Set(defs.map((d) => d.key));
  const custom = Object.entries(it.custom || {}).filter(([k]) => !defKeys.has(k));  // campos libres
  modal(`
    <h3>${isNew ? "Nuevo" : "Editar"}: ${esc(T("item").toLowerCase())}</h3>
    <form class="form" id="item-form">
      <label class="full">Nombre<input name="name" value="${esc(it.name)}" required></label>
      <label>${esc(T("category"))}<select name="category_id">${opt(S.cats, it.category_id)}</select></label>
      <label>${esc(T("location"))}<select name="location_id">${opt(S.locs, it.location_id)}</select></label>
      <label>Unidad<input name="unit" list="units" value="${esc(it.unit)}" required><datalist id="units">${units.map((u) => `<option value="${esc(u)}">`).join("")}</datalist></label>
      <label>Existencia actual<input name="quantity" type="number" step="any" min="0" value="${it.quantity}"></label>
      <label>Mínimo (punto de reorden)<input name="min_quantity" type="number" step="any" min="0" value="${it.min_quantity}">
        <div class="hint">Al llegar aquí se agrega a la lista.</div></label>
      <label>Nivel ideal<input name="target_quantity" type="number" step="any" min="0" value="${it.target_quantity}">
        <div class="hint">Cuánto quieres tener tras ${esc(T("restock").toLowerCase())}. 0 = el doble del mínimo.</div></label>
      <label>Se compra en múltiplos de<input name="pack_size" type="number" step="any" min="0.0001" value="${it.pack_size}">
        <div class="hint">Ej. 12 si viene por docena.</div></label>
      <label>${esc(T("supplier"))}<input name="supplier" value="${esc(it.supplier || "")}"></label>
      <label>Costo unitario<input name="unit_cost" type="number" step="any" min="0" value="${it.unit_cost ?? ""}"></label>
      <label>Días de entrega<input name="lead_time_days" type="number" min="0" value="${it.lead_time_days ?? ""}" placeholder="${S.me.workspace.default_lead_time_days} (general)"></label>
      <label>Código de barras / SKU<span class="row" style="flex-wrap:nowrap;margin-top:4px">
        <input name="code" value="${esc(it.code || "")}" style="margin:0">
        <button type="button" class="btn icon" id="scan-code" title="Escanear" aria-label="Escanear código">📷</button>
        <button type="button" class="btn icon" id="lookup" title="Buscar nombre del producto (Open Food Facts)" aria-label="Buscar nombre por código">🔎</button></span></label>
      ${defs.map((d) => fieldInput(d, (it.custom || {})[d.key])).join("")}
      <label class="full">Notas<textarea name="notes" rows="2">${esc(it.notes || "")}</textarea></label>
      <div class="full card" style="padding:12px;box-shadow:none">
        <label class="row" style="color:var(--text)"><input type="checkbox" name="track_expiry" ${it.track_expiry ? "checked" : ""}>
          <b>Controlar caducidad</b> <span class="hint">· por lote; se usa primero lo que vence antes</span></label>
        ${isNew ? `<div class="form" id="initial-exp" style="margin-top:10px;${it.track_expiry ? "" : "display:none"}">
          <label>Caducidad de lo que tienes<input name="initial_expires_on" type="date"></label>
          <label>Lote (opcional)<input name="initial_lot"></label></div>` : ""}
        ${!isNew && it.track_expiry ? `<div id="batches" style="margin-top:10px"><span class="hint">Cargando lotes…</span></div>` : ""}
        ${!isNew && !it.track_expiry ? `<div class="hint" style="margin-top:6px">Al activarlo, lo que ya tienes queda como un lote «sin fecha» que puedes fechar después.</div>` : ""}
      </div>
      <div class="full"><label>Otros datos <span class="hint">(libres, sólo para este ${esc(T("item").toLowerCase())}; los campos fijos se definen en Ajustes)</span></label>
        <div id="custom" class="stack" style="margin-top:6px">${custom.map(([k, v]) => customRow(k, v)).join("")}</div>
        <button type="button" class="btn sm" id="add-custom" style="margin-top:6px">+ Dato</button></div>
    </form>
    ${!isNew && it.status ? `<p class="hint">Consumo promedio: ${num(it.status.daily_rate)} ${esc(it.unit)}/día${it.status.days_left != null ? ` · alcanza para ~${Math.round(it.status.days_left)} días` : " · aún sin historial suficiente para pronosticar"}</p>` : ""}
    <div class="actions">
      ${!isNew ? `<button class="btn danger" id="del" type="button">Eliminar</button><button class="btn" id="hist" type="button">Historial</button><span class="grow"></span>` : ""}
      <button class="btn" type="button" id="cancel">Cancelar</button>
      <button class="btn primary" type="submit" form="item-form">Guardar</button>
    </div>`, (root, close) => {
    $("#cancel", root).onclick = close;
    const form = $("#item-form", root);
    const lookup = run(async (auto = false) => {
      const code = form.code.value.trim();
      if (!code) return auto || toast("Escribe o escanea un código primero");
      const p = await Scanner.lookupProduct(code).catch(() => null);
      if (!p) return auto || toast("No se encontró en Open Food Facts");
      const name = [p.name, p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? p.brand : "", p.quantity].filter(Boolean).join(" ");
      if (!form.name.value.trim() || confirm(`¿Usar el nombre «${name}»?`)) form.name.value = name;
      toast("Datos del producto cargados");
    });
    $("#lookup", root).onclick = () => lookup(false);
    $("#scan-code", root).onclick = () => Scanner.open({ title: "Escanear código del artículo", onCode: (code) => {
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
      const custom = {};
      $$("#custom .row", root).forEach((r) => { const [k, v] = $$("input", r).map((i) => i.value.trim()); if (k) custom[k] = v; });
      $$("[data-fk]", root).forEach((i) => { custom[i.dataset.fk] = i.type === "checkbox" ? i.checked : i.value; });
      const body = {
        name: f.name, code: f.code || null, unit: f.unit, supplier: f.supplier || null, notes: f.notes || null,
        category_id: f.category_id ? +f.category_id : null, location_id: f.location_id ? +f.location_id : null,
        quantity: +f.quantity || 0, min_quantity: +f.min_quantity || 0, target_quantity: +f.target_quantity || 0,
        pack_size: +f.pack_size || 1, unit_cost: f.unit_cost === "" ? null : +f.unit_cost,
        lead_time_days: f.lead_time_days === "" ? null : +f.lead_time_days, custom,
        track_expiry: !!form.track_expiry.checked,
        initial_expires_on: f.initial_expires_on || null, initial_lot: f.initial_lot || null,
      };
      await api(isNew ? "/items" : `/items/${it.id}`, { method: isNew ? "POST" : "PUT", body });
      close(); toast("Guardado"); await reload(); pollAlerts();
    });
    if (!isNew) {
      $("#del", root).onclick = run(async () => {
        if (!confirm(`¿Eliminar "${it.name}"? Se conserva su historial.`)) return;
        await api(`/items/${it.id}`, { method: "DELETE" }); close(); toast("Eliminado"); await reload(); pollAlerts();
      });
      $("#hist", root).onclick = () => { close(); location.hash = `#/historial?item=${it.id}`; };
    }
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
  if (!bs.length) { box.innerHTML = `<span class="hint">No hay existencia registrada en lotes.</span>`; return; }
  box.innerHTML = `<table><thead><tr><th class="num">Cantidad</th><th>Caduca</th><th class="hide-sm">Lote</th><th></th></tr></thead><tbody>
    ${bs.map((b) => `<tr><td class="num">${num(b.quantity)} ${esc(it.unit)}</td>
      <td><input type="date" value="${b.expires_on || ""}" data-bexp="${b.id}" aria-label="Caducidad del lote" style="width:auto">
        ${b.days != null ? `<div class="hint" style="color:${b.days < 0 ? "var(--out)" : b.days <= S.me.workspace.expiry_warning_days ? "var(--forecast)" : "inherit"}">${daysText(b.days)}</div>` : `<div class="hint">sin fecha</div>`}</td>
      <td class="hide-sm"><input value="${esc(b.lot || "")}" data-blot="${b.id}" placeholder="—" aria-label="Lote" style="width:100px"></td>
      <td class="num"><button type="button" class="btn sm danger" data-bdis="${b.id}" title="Desechar este lote (merma)">Desechar</button></td></tr>`).join("")}
  </tbody></table>`;
  const refresh = async () => { await renderBatches(box, it, onChange); await onChange?.(); };
  $$("[data-bexp]", box).forEach((i) => (i.onchange = run(async () => {
    await api(`/batches/${i.dataset.bexp}`, { method: "PATCH", body: i.value ? { expires_on: i.value } : { clear_expiry: true } });
    toast("Caducidad actualizada"); await refresh();
  })));
  $$("[data-blot]", box).forEach((i) => (i.onchange = run(async () => {
    await api(`/batches/${i.dataset.blot}`, { method: "PATCH", body: { lot: i.value } }); toast("Lote actualizado");
  })));
  $$("[data-bdis]", box).forEach((b) => (b.onclick = run(async () => {
    const row = bs.find((x) => x.id === +b.dataset.bdis);
    if (!confirm(`¿Desechar ${num(row.quantity)} ${it.unit} de ${it.name}? Se registra como merma.`)) return;
    await api(`/batches/${row.id}/discard`, { method: "POST" }); toast("Lote desechado"); await refresh();
  })));
}

const customRow = (k, v) => `<div class="row"><input placeholder="Campo" value="${esc(k)}" style="flex:1"><input placeholder="Valor" value="${esc(v)}" style="flex:2"><button type="button" class="btn sm" data-rm aria-label="Quitar">✕</button></div>`;

// ---------- Escaneo de códigos ----------
// "Seguir escaneando": por defecto activo al comprar, inactivo en el inventario
const keepScanning = (mode) => {
  const v = localStorage.getItem("scan-continuous-" + mode);
  return v === null ? mode === "shopping" : v === "1";
};

function startScan(reload, mode = "inventory") {
  Scanner.open({
    title: mode === "shopping" ? "Escanea lo que vas comprando" : `Escanear ${T("item").toLowerCase()}`,
    hint: mode === "shopping" ? "Cada código escaneado se marca como comprado en la lista." : "",
    onCode: run(async (code) => {
      let item = null;
      try { item = await api(`/items/by-code/${encodeURIComponent(code)}`); } catch (e) { if (!/coincidencias/i.test(e.message)) throw e; }
      if (!item) return unknownCode(code, reload, mode);
      if (mode === "shopping") return shoppingScan(item, reload);
      scanSheet(item, reload);
    }),
  });
}

function continuousToggle(mode) {
  return `<label class="row" style="color:var(--text);margin-top:12px"><input type="checkbox" id="cont" ${keepScanning(mode) ? "checked" : ""}> Seguir escaneando después</label>`;
}
function bindContinuous(root, mode) {
  $("#cont", root).onchange = (e) => localStorage.setItem("scan-continuous-" + mode, e.target.checked ? "1" : "0");
}

function scanSheet(item, reload, opts = {}) {
  const st = item.status;
  modal(`
    <h3 style="margin-bottom:4px">${esc(item.name)} ${st.level !== "ok" ? statusPill(st) : ""} ${expiryPill(st)}</h3>
    <div class="hint">Hay <b>${num(item.quantity)} ${esc(item.unit)}</b>${item.min_quantity ? ` · mínimo ${num(item.min_quantity)}` : ""}${item.code ? ` · ${esc(item.code)}` : ""}${st.next_expiry ? ` · el más próximo vence ${shortDate(st.next_expiry)}` : ""}</div>
    <div class="sheet-qty">
      <button class="btn icon" type="button" data-d="-1" aria-label="Menos">−</button>
      <input id="amt" type="number" step="any" min="0" inputmode="decimal" value="${opts.focusExpiry && item.pack_size > 1 ? item.pack_size : 1}" aria-label="Cantidad">
      <button class="btn icon" type="button" data-d="1" aria-label="Más">+</button>
    </div>
    ${item.track_expiry ? `<div class="form" style="margin-bottom:12px">
      <label>Caduca (para «Agregar»)<input id="exp" type="date" min="${todayISO()}"></label>
      <label>Lote (opcional)<input id="lot"></label></div>` : ""}
    <div class="sheet-actions">
      <button class="btn" data-k="out">${esc(T("consume"))}</button>
      <button class="btn primary" data-k="in">Agregar</button>
      <button class="btn" data-k="adjust" title="La cantidad escrita pasa a ser la existencia">Hay esto</button>
    </div>
    <button class="btn sm danger" data-k="waste" style="margin-top:8px" title="Se tiró, venció o se echó a perder: no cuenta como consumo">Registrar merma</button>
    ${continuousToggle("inventory")}
    <div class="actions"><button class="btn sm" id="edit">Editar ${esc(T("item").toLowerCase())}</button><span class="grow"></span><button class="btn" id="cancel">Cerrar</button></div>`,
  (root, close) => {
    const amt = $("#amt", root);
    if (opts.focusExpiry && $("#exp", root)) $("#exp", root).focus(); else amt.select();
    $$("[data-d]", root).forEach((b) => (b.onclick = () => { amt.value = Math.max(0, (+amt.value || 0) + +b.dataset.d); }));
    bindContinuous(root, "inventory");
    $("#cancel", root).onclick = close;
    $("#edit", root).onclick = () => { close(); openItemModal(item, reload); };
    $$("[data-k]", root).forEach((b) => (b.onclick = run(async () => {
      const q = +amt.value;
      if (!(q >= 0) || (q === 0 && b.dataset.k !== "adjust")) return toast("Cantidad inválida", true);
      const body = { kind: b.dataset.k, amount: q };
      if (b.dataset.k === "in" && $("#exp", root)) {
        body.expires_on = $("#exp", root).value || null;
        body.lot = $("#lot", root).value || null;
        if (!body.expires_on && !confirm("¿Agregar sin fecha de caducidad? Podrás fecharlo después en la ficha.")) return;
      }
      const r = await api(`/items/${item.id}/movements`, { method: "POST", body });
      close(); toast(`${item.name}: ahora hay ${num(r.quantity)} ${item.unit}`);
      await reload?.(); pollAlerts();
      if (keepScanning("inventory")) startScan(reload, "inventory");
    })));
  });
}

async function shoppingScan(item, reload) {
  let sl = await api("/shopping");
  let line = sl.lines.find((l) => l.item_id === item.id);
  if (!line) {
    const qty = item.status.suggested || item.pack_size || 1;
    sl = await api("/shopping/lines", { method: "POST", body: { item_id: item.id, quantity: qty } });
    line = sl.lines.find((l) => l.item_id === item.id);
  }
  if (line && !line.checked) await api(`/shopping/lines/${line.id}`, { method: "PATCH", body: { checked: true } });
  toast(`✓ ${item.name} en el carrito`);
  await reload?.();
  if (keepScanning("shopping")) setTimeout(() => startScan(reload, "shopping"), 400);
}

async function unknownCode(code, reload, mode) {
  const items = (await api("/items")).filter((i) => !i.code);
  modal(`
    <h3>Código no registrado</h3>
    <p>El código <b class="code" style="font-size:15px">${esc(code)}</b> no pertenece a ningún ${esc(T("item").toLowerCase())}.</p>
    <div class="stack">
      <button class="btn primary" id="create">+ Crear ${esc(T("item").toLowerCase())} nuevo con este código</button>
      ${items.length ? `<div class="row"><select id="assign" style="flex:1"><option value="">Asignarlo a uno existente…</option>
        ${items.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join("")}</select>
        <button class="btn" id="do-assign">Asignar</button></div>` : ""}
    </div>
    <div class="actions"><button class="btn" id="cancel">Cancelar</button></div>`,
  (root, close) => {
    $("#cancel", root).onclick = close;
    $("#create", root).onclick = () => { close(); openItemModal(null, reload, { code }); };
    if ($("#do-assign", root)) $("#do-assign", root).onclick = run(async () => {
      const it = items.find((i) => i.id === +$("#assign", root).value);
      if (!it) return toast("Elige un " + T("item").toLowerCase());
      const updated = await api(`/items/${it.id}`, { method: "PUT", body: { ...it, code } });
      close(); toast(`Código asignado a ${it.name}`);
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
  if (!pushSupported()) throw new Error(window.isSecureContext ? "Este navegador no admite notificaciones push" : "Las notificaciones requieren HTTPS (túnel o dominio)");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Permiso de notificaciones denegado");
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
    <h1>Hola, ${esc(S.me.user.name.split(" ")[0])}</h1>
    <p class="sub">Así está tu inventario de ${esc(S.me.workspace.name)}.</p>
    <div class="stats">
      <a class="card stat out" href="#/inventario?f=out" style="text-decoration:none;color:inherit"><div class="n">${c.out}</div><div class="l">Agotados</div></a>
      <a class="card stat low" href="#/inventario?f=low" style="text-decoration:none;color:inherit"><div class="n">${c.low}</div><div class="l">Bajo mínimo</div></a>
      <a class="card stat forecast" href="#/inventario?f=forecast" style="text-decoration:none;color:inherit"><div class="n">${c.forecast}</div><div class="l">Por agotarse</div></a>
      <a class="card stat ok" href="#/inventario" style="text-decoration:none;color:inherit"><div class="n">${c.ok}<span style="font-size:15px;color:var(--muted)"> / ${d.total}</span></div><div class="l">En buen nivel</div></a>
      <a class="card stat" href="#/compras" style="text-decoration:none;color:inherit"><div class="n">${d.shopping_pending}</div><div class="l">En ${esc(T("shopping_list").toLowerCase())}</div></a>
      ${c.expired || c.expiring ? `<a class="card stat ${c.expired ? "out" : "forecast"}" href="#/inventario?f=exp" style="text-decoration:none;color:inherit"><div class="n">${c.expired + c.expiring}</div><div class="l">${c.expired ? `Con vencidos (${c.expired})` : "Por vencer"}</div></a>` : ""}
      ${d.inventory_value ? `<div class="card stat"><div class="n" style="font-size:22px">${money(d.inventory_value)}</div><div class="l">Valor del inventario</div></div>` : ""}
    </div>
    ${pushSupported() && S.cfg?.push_enabled && Notification.permission === "default" && !localStorage.getItem("push-dismissed") ? `
      <div class="card row between" style="margin-top:12px"><span>¿Quieres que te avisemos en este dispositivo cuando algo se esté acabando, aunque la app esté cerrada?</span>
      <span class="row"><button class="btn sm" id="notif-no">Ahora no</button><button class="btn sm primary" id="notif">Activar avisos</button></span></div>` : ""}
    ${d.expiring.length ? `<h2>Por vencer</h2>
      <p class="hint" style="margin-top:-6px">Lotes vencidos o que vencen en los próximos ${S.me.workspace.expiry_warning_days} días. Úsalos primero o deséchalos.</p>
      <div class="list">${d.expiring.map((e) => `<div class="card line">
        <div class="grow"><div class="name">${esc(e.name)} <span class="pill ${e.days < 0 ? "out" : "forecast"}">${e.days < 0 ? "Vencido" : shortDate(e.expires_on)}</span></div>
          <div class="hint">${num(e.quantity)} ${esc(e.unit)} · ${daysText(e.days)}${e.lot ? ` · lote ${esc(e.lot)}` : ""}</div></div>
        ${e.days >= 0 ? `<button class="btn sm" data-use="${e.batch_id}" data-item="${e.item_id}">${esc(T("consume"))} 1</button>` : ""}
        <button class="btn sm danger" data-discard="${e.batch_id}" data-label="${esc(`${num(e.quantity)} ${e.unit} de ${e.name}`)}">Desechar</button></div>`).join("")}</div>` : ""}
    <div class="row between"><h2>Requieren atención</h2>${d.attention.length ? `<a class="btn sm primary" href="#/compras">Ver ${esc(T("shopping_list").toLowerCase())} →</a>` : ""}</div>
    <div class="list" id="att">${d.attention.length ? d.attention.map(itemRow).join("") : d.total ? `<div class="card empty"><b>Todo en orden ✓</b>No hay nada que ${esc(T("restock").toLowerCase())} por ahora.</div>` : `<div class="card empty"><b>Aún no tienes ${esc(T("items").toLowerCase())}</b>Empieza agregando lo que tienes.<br><br><a class="btn primary" href="#/inventario">Ir a ${esc(T("items").toLowerCase())}</a></div>`}</div>
    ${S.alerts.length ? `<h2>Avisos</h2><div class="card"><table><tbody>${S.alerts.slice(0, 15).map((a) => `<tr><td><span class="pill ${a.kind}">${LEVEL[a.kind] || a.kind}</span></td><td>${esc(a.message)}</td><td class="num hint">${fmtDate(a.created_at)}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  bindItemRows(el, () => viewPanel(el));
  $$("[data-use]", el).forEach((b) => (b.onclick = run(async () => {
    await api(`/items/${b.dataset.item}/movements`, { method: "POST", body: { kind: "out", amount: 1, batch_id: +b.dataset.use } });
    toast("Registrado"); pollAlerts(); viewPanel(el);
  })));
  $$("[data-discard]", el).forEach((b) => (b.onclick = run(async () => {
    if (!confirm(`¿Desechar ${b.dataset.label}? Se registra como merma.`)) return;
    await api(`/batches/${b.dataset.discard}/discard`, { method: "POST" });
    toast("Desechado"); pollAlerts(); viewPanel(el);
  })));
  if ($("#notif")) $("#notif").onclick = run(async () => { await enablePush(); toast("Avisos activados en este dispositivo"); viewPanel(el); });
  if ($("#notif-no")) $("#notif-no").onclick = () => { localStorage.setItem("push-dismissed", "1"); viewPanel(el); };
  if (S.alerts.some((a) => !a.seen)) { api("/alerts/seen", { method: "POST" }).then(() => { S.alerts.forEach((a) => (a.seen = true)); $('nav a[href="#/panel"] .badge')?.remove(); }); }
}

function params() { return new URLSearchParams(location.hash.split("?")[1] || ""); }

async function viewInventory(el) {
  await loadCatalogs();
  const p = params();
  const state = { q: "", f: p.get("f") || "", cat: "", loc: "" };
  el.innerHTML = `
    <div class="row between"><div><h1>${esc(T("items"))}</h1><p class="sub">Usa − / + al consumir o reponer; toca un renglón para editarlo.</p></div>
      <span class="row"><button class="btn" id="scan" title="Escanear código de barras">📷 Escanear</button><button class="btn primary" id="new">+ Nuevo</button></span></div>
    <div class="toolbar">
      <input id="q" type="search" placeholder="Buscar…" aria-label="Buscar">
      <select id="f" aria-label="Estado"><option value="">Todos</option>${["ok", "forecast", "low", "out"].map((k) => `<option value="${k}" ${state.f === k ? "selected" : ""}>${LEVEL[k]}</option>`).join("")}<option value="need" ${state.f === "need" ? "selected" : ""}>Requieren atención</option><option value="exp" ${state.f === "exp" ? "selected" : ""}>Por vencer o vencidos</option><option value="tracked" ${state.f === "tracked" ? "selected" : ""}>Con control de caducidad</option></select>
      <select id="cat" aria-label="${esc(T("category"))}"><option value="">${esc(T("categories"))}: todas</option>${S.cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <select id="loc" aria-label="${esc(T("location"))}"><option value="">${esc(T("locations"))}: todas</option>${S.locs.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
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
      ? `<div class="card empty"><b>Sin resultados</b>Prueba con otros filtros.</div>`
      : `<div class="card empty"><b>Agrega tu primer ${esc(T("item").toLowerCase())}</b>Indica cuánto tienes y el mínimo; la app arma la lista de compras por ti.<br><br><button class="btn primary" id="new2">+ Nuevo</button> <a class="btn" href="#/ajustes">Importar CSV</a></div>`;
    bindItemRows(listEl, reload);
    if ($("#new2", el)) $("#new2", el).onclick = () => openItemModal(null, reload);
  };
  const reload = async () => { S.items = await api("/items"); draw(); };
  $("#q", el).oninput = (e) => { state.q = e.target.value; draw(); };
  ["f", "cat", "loc"].forEach((k) => ($("#" + k, el).onchange = (e) => { state[k] = e.target.value; draw(); }));
  $("#new", el).onclick = () => openItemModal(null, reload);
  $("#scan", el).onclick = () => startScan(reload, "inventory");
  await reload();
  $("#q", el).focus();
}

async function viewCount(el) {
  await loadCatalogs();
  S.items = await api("/items");
  const groups = {};
  S.items.forEach((i) => (groups[locName(i.location_id) || "Sin " + T("location").toLowerCase()] ||= []).push(i));
  el.innerHTML = `
    <h1>Conteo rápido</h1>
    <p class="sub">Recorre tus ${esc(T("locations").toLowerCase())} y anota cuánto hay de cada cosa. Lo que baje se registra como consumo para mejorar el pronóstico.</p>
    ${S.items.length ? `<form id="count-form">
      ${Object.entries(groups).sort().map(([g, items]) => `
        <div class="group-title">${esc(g)}</div>
        <div class="card" style="padding:0"><table><tbody>
        ${items.map((i) => `<tr><td>${esc(i.name)}<div class="hint">mín. ${num(i.min_quantity)} ${esc(i.unit)}</div></td>
          <td class="num"><input class="count-input" type="number" step="any" min="0" inputmode="decimal" data-id="${i.id}" data-orig="${i.quantity}" value="${i.quantity}" aria-label="${esc(i.name)}"> <span class="hint">${esc(i.unit)}</span></td></tr>`).join("")}
        </tbody></table></div>`).join("")}
      <div class="row sticky-bar" style="justify-content:flex-end">
        <span class="hint" id="changed-n"></span>
        <button class="btn primary" type="submit">Guardar conteo</button></div>
    </form>` : `<div class="card empty"><b>No hay nada que contar todavía</b><a href="#/inventario">Agrega ${esc(T("items").toLowerCase())}</a></div>`}`;
  const form = $("#count-form", el);
  if (!form) return;
  const changed = () => $$(".count-input", el).filter((i) => i.value !== "" && +i.value !== +i.dataset.orig);
  form.oninput = (e) => {
    e.target.closest("tr")?.classList.toggle("changed", e.target.value !== "" && +e.target.value !== +e.target.dataset.orig);
    const n = changed().length; $("#changed-n", el).textContent = n ? `${n} cambio(s)` : "";
  };
  form.onsubmit = run(async (ev) => {
    ev.preventDefault();
    const counts = changed().map((i) => ({ item_id: +i.dataset.id, quantity: +i.value }));
    if (!counts.length) return toast("No hay cambios");
    const r = await api("/count", { method: "POST", body: { counts } });
    toast(`Conteo guardado (${r.updated})`); pollAlerts(); viewCount(el);
  });
}

async function viewShopping(el) {
  const [sl, items] = await Promise.all([api("/shopping"), api("/items"), loadCatalogs()]);
  S.items = items;
  const draw = (sl) => {
    setPending(sl.lines.length);
    const open = sl.lines.filter((l) => !l.checked), done = sl.lines.filter((l) => l.checked);
    const groups = {};
    open.forEach((l) => (groups[l.supplier || "Sin " + T("supplier").toLowerCase()] ||= []).push(l));
    const line = (l) => `<div class="card line ${l.checked ? "checked" : ""}">
      <input type="checkbox" data-chk="${l.id}" ${l.checked ? "checked" : ""} aria-label="Comprado: ${esc(l.name)}">
      <div class="grow"><div class="name">${esc(l.name)}</div>
        <div class="hint">${l.source === "manual" ? "Agregado a mano" : esc(l.reason || "")}${l.stock != null ? ` · hay ${num(l.stock)}` : ""}${l.est_cost ? ` · ${money(l.est_cost)}` : ""}</div>
        ${l.checked && l.track_expiry ? `<label class="hint row" style="margin-top:4px;flex-wrap:nowrap">Caduca <input type="date" data-lexp="${l.id}" value="${l.expires_on || ""}" min="${todayISO()}" style="width:auto;padding:3px 6px"></label>` : ""}</div>
      <input class="q" type="number" step="any" min="0.0001" value="${l.quantity}" data-q="${l.id}" aria-label="Cantidad de ${esc(l.name)}">
      <span class="hint" style="min-width:40px">${esc(l.unit || "")}</span>
      <button class="btn sm" data-del="${l.id}" aria-label="Quitar ${esc(l.name)}" title="Quitar">✕</button></div>`;
    el.innerHTML = `
      <div class="row between"><div><h1>${esc(T("shopping_list"))}</h1>
        <p class="sub">Se arma sola con lo que está bajo mínimo o por agotarse. Palomea lo que compres y al final pulsa «Terminar».</p></div>
        <div class="row"><button class="btn sm" id="scan">📷 Escanear</button><button class="btn sm" id="copy">Copiar texto</button>${S.cfg?.smtp_enabled ? `<button class="btn sm" id="mail">Enviar por correo</button>` : ""}<button class="btn sm" id="reset" title="Descarta tus cambios y vuelve a la sugerencia">Recalcular</button></div></div>
      <form class="row" id="add" style="margin-bottom:6px">
        <input name="label" list="all-items" placeholder="Agregar algo más a la lista…" class="grow" style="flex:1;min-width:180px" required>
        <datalist id="all-items">${S.items.map((i) => `<option value="${esc(i.name)}">`).join("")}</datalist>
        <input name="quantity" type="number" step="any" min="0.0001" value="1" style="width:90px" aria-label="Cantidad">
        <button class="btn">Agregar</button></form>
      ${sl.lines.length ? "" : `<div class="card empty" style="margin-top:12px"><b>No falta nada 🎉</b>Cuando algo llegue a su mínimo aparecerá aquí automáticamente.</div>`}
      ${Object.entries(groups).sort().map(([g, ls]) => `<div class="group-title">${esc(g)}</div><div class="list">${ls.map(line).join("")}</div>`).join("")}
      ${done.length ? `<div class="group-title">En el carrito (${done.length})</div><div class="list">${done.map(line).join("")}</div>` : ""}
      ${sl.lines.length ? `<div class="card row between sticky-bar">
        <span>${done.length} de ${sl.lines.length} listos${sl.est_total ? ` · estimado ${money(sl.est_total)}` : ""}</span>
        <button class="btn primary" id="complete" ${done.length ? "" : "disabled"}>Terminar y sumar al inventario</button></div>` : ""}
      <h2>Compras anteriores</h2><div id="history" class="list"><span class="hint">Cargando…</span></div>`;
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
    $("#reset", el).onclick = run(async () => { if (confirm("¿Descartar tus cambios en las cantidades sugeridas?")) draw(await api("/shopping/reset", { method: "POST" })); });
    $("#scan", el).onclick = () => startScan(async () => draw(await api("/shopping")), "shopping");
    if ($("#mail", el)) $("#mail", el).onclick = run(async () => {
      const all = S.me.workspace && confirm("¿Enviarla a todos los miembros del espacio? (Cancelar = sólo a mí)");
      const r = await api("/shopping/email", { method: "POST", body: { to: all ? "all" : "me" } });
      toast(`Lista enviada a ${r.sent_to} correo(s)`);
    });
    $("#copy", el).onclick = run(async () => {
      const txt = `${T("shopping_list")} – ${S.me.workspace.name}\n` + Object.entries(groups).sort().map(([g, ls]) => `\n${g}:\n` + ls.map((l) => `- ${l.name}: ${num(l.quantity)} ${l.unit || ""}`.trim()).join("\n")).join("\n");
      await navigator.clipboard.writeText(txt); toast("Lista copiada; pégala en WhatsApp, notas, correo…");
    });
    if ($("#complete", el)) $("#complete", el).onclick = run(async () => {
      draw(await api("/shopping/complete", { method: "POST" }));
      toast("¡Listo! Inventario actualizado"); pollAlerts();
    });
    api("/shopping/history").then((h) => {
      const hEl = $("#history", el); if (!hEl) return;
      hEl.innerHTML = h.length ? h.map((s) => `<details class="card"><summary>${fmtDate(s.completed_at)} · ${s.lines.length} ${esc(T("items").toLowerCase())}${s.est_total ? ` · ${money(s.est_total)}` : ""}</summary>
        <ul>${s.lines.map((l) => `<li>${esc(l.name)}: ${num(l.quantity)} ${esc(l.unit || "")}</li>`).join("")}</ul></details>`).join("") : `<span class="hint">Aún no hay compras registradas.</span>`;
    });
  };
  draw(sl);
}

async function viewHistory(el) {
  const p = params();
  const itemId = p.get("item");
  const mvs = await api("/movements" + (itemId ? `?item_id=${encodeURIComponent(itemId)}&limit=300` : "?limit=200"));
  const KIND = { in: ["Entrada", "ok"], out: [T("consume"), "low"], adjust: ["Ajuste", "forecast"], waste: ["Merma", "out"] };
  el.innerHTML = `<h1>Historial${itemId && mvs[0] ? `: ${esc(mvs[0].item_name)}` : ""}</h1>
    <p class="sub">Todos los movimientos de existencias. ${itemId ? `<a href="#/historial">Ver todos</a>` : ""}</p>
    ${mvs.length ? `<div class="card" style="padding:0;overflow:auto"><table>
      <thead><tr><th>Fecha</th><th>${esc(T("item"))}</th><th>Tipo</th><th class="num">Cambio</th><th class="num">Queda</th><th class="hide-sm">Quién</th><th class="hide-sm">Nota</th></tr></thead>
      <tbody>${mvs.map((m) => `<tr><td class="hint">${fmtDate(m.created_at)}</td><td><a href="#/historial?item=${m.item_id}">${esc(m.item_name)}</a></td>
        <td><span class="pill ${KIND[m.kind][1]}">${esc(KIND[m.kind][0])}</span></td>
        <td class="num">${m.delta > 0 ? "+" : ""}${num(m.delta)}</td><td class="num">${num(m.quantity_after)}</td>
        <td class="hide-sm">${esc(m.user_name || "")}</td><td class="hide-sm hint">${esc([m.note, m.expires_on && `caduca ${shortDate(m.expires_on)}`, m.lot && `lote ${m.lot}`].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="card empty"><b>Sin movimientos</b></div>`}`;
}

async function viewSettings(el) {
  await loadCatalogs();
  const ws = S.me.workspace, isOwner = S.me.user.role === "owner";
  const [members, profiles] = await Promise.all([api("/members"), api("/profiles")]);
  const termKeys = [["item", "Artículo (singular)"], ["items", "Artículos (plural)"], ["category", "Categoría"], ["categories", "Categorías"],
    ["location", "Ubicación"], ["locations", "Ubicaciones"], ["supplier", "Proveedor"], ["shopping_list", "Lista de compras"],
    ["restock", "Verbo reabastecer"], ["consume", "Verbo consumir"]];
  const chips = (list, kind) => `<div class="chips">${list.map((c) => `<span class="chip">${esc(c.name)}<button data-rn="${kind}:${c.id}" title="Renombrar" aria-label="Renombrar ${esc(c.name)}">✎</button><button data-rm="${kind}:${c.id}" title="Eliminar" aria-label="Eliminar ${esc(c.name)}">×</button></span>`).join("")}</div>
    <form class="row" data-add="${kind}" style="margin-top:8px"><input name="name" placeholder="Agregar…" required style="flex:1"><button class="btn sm">Agregar</button></form>`;
  el.innerHTML = `
    <h1>Ajustes</h1><p class="sub">Adapta la app a tu forma de trabajar.</p>
    ${isOwner ? `
    <form class="card" id="ws-form">
      <h2 style="margin-top:0">General</h2>
      <div class="form">
        <label>Nombre del espacio<input name="name" value="${esc(ws.name)}" required></label>
        <label>Moneda<input name="currency" value="${esc(ws.currency)}" maxlength="5"></label>
        <label>Cada cuántos días ${esc(T("restock").toLowerCase())}<input name="coverage_days" type="number" min="0" value="${ws.coverage_days}">
          <div class="hint">La lista cubrirá lo que consumes en este periodo.</div></label>
        <label>Días de entrega (general)<input name="default_lead_time_days" type="number" min="0" value="${ws.default_lead_time_days}">
          <div class="hint">Tiempo entre pedir y recibir. 0 si compras tú mismo.</div></label>
        <label>Días para calcular consumo<input name="forecast_window_days" type="number" min="1" value="${ws.forecast_window_days}"></label>
        <label>Avisar caducidad con<input name="expiry_warning_days" type="number" min="0" value="${ws.expiry_warning_days ?? 3}">
          <div class="hint">Días de anticipación antes de que venza un lote.</div></label>
        <label class="full">Unidades disponibles<input name="units" value="${esc((ws.units || []).join(", "))}"><div class="hint">Separadas por coma.</div></label>
      </div>
      <h2>Avisos externos</h2>
      <label>Webhook (opcional)<input name="webhook_url" type="url" value="${esc(ws.webhook_url || "")}" placeholder="https://…">
        <div class="hint">Recibe un POST JSON por cada aviso. Compatible con Slack, Discord, ntfy.sh, n8n, Zapier, Make…</div></label>
      <h2>Terminología</h2>
      <div class="row" style="margin-bottom:10px"><span class="hint">Cargar plantilla:</span>
        ${Object.entries(profiles).map(([k, p]) => `<button type="button" class="btn sm" data-profile="${k}">${esc(p.label)}</button>`).join("")}</div>
      <div class="form">${termKeys.map(([k, l]) => `<label>${l}<input name="t_${k}" value="${esc(ws.terms[k] || "")}"></label>`).join("")}</div>
      <div class="actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
        ${ws.webhook_url ? `<button type="button" class="btn" id="test-hook">Probar webhook</button>` : ""}
        <button class="btn primary">Guardar ajustes</button></div>
    </form>` : `<div class="card hint">Sólo quien administra el espacio puede cambiar los ajustes generales.</div>`}
    ${isOwner ? `<div class="card" style="margin-top:14px" id="fields-card"></div>` : ""}
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${esc(T("categories"))}</h2>${chips(S.cats, "categories")}
      <h2>${esc(T("locations"))}</h2>${chips(S.locs, "locations")}</div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">Miembros</h2>
      <table><tbody>${members.map((m) => `<tr><td>${esc(m.name)}</td><td class="hint">${esc(m.email)}</td><td>${m.role === "owner" ? "Administrador" : "Miembro"}</td></tr>`).join("")}</tbody></table>
      ${isOwner ? `<p>Para invitar a alguien, comparte este código; lo usará en «Unirme»:</p>
        <div class="row"><span class="code">${esc(ws.join_code)}</span><button class="btn sm" id="rotate">Generar otro</button></div>` : ""}</div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">Importar / exportar</h2>
      <p class="hint">CSV con columnas: name, code, category, location, unit, quantity, min_quantity, target_quantity, pack_size, lead_time_days, supplier, unit_cost, notes, track_expiry${fieldDefs().length ? `, y una por cada campo propio (${fieldDefs().map((d) => esc(d.label)).join(", ")})` : ""}. Si el nombre ya existe se actualiza.</p>
      <div class="row"><button class="btn" id="export">Exportar CSV</button>
        <label class="btn" style="color:var(--text)">Importar CSV<input type="file" id="import" accept=".csv,text/csv" hidden></label></div></div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">Mi cuenta</h2>
      <form class="form" id="pw-form">
        <label>Contraseña actual<input name="current" type="password" required autocomplete="current-password"></label>
        <label>Nueva contraseña<input name="new" type="password" required minlength="8" autocomplete="new-password"></label>
        <div class="row" style="align-items:flex-end"><button class="btn">Cambiar contraseña</button></div>
      </form>
      <h2>Sesiones y dispositivos</h2>
      <p class="hint" style="margin-top:-6px">Navegadores y apps de escritorio (barra de menú de macOS, bandeja de Windows) conectados a tu cuenta.</p>
      <div id="sessions"><span class="hint">Cargando…</span></div>
      <div class="row between" style="margin-top:14px"><span class="hint">Sesión: ${esc(S.me.user.email)}</span><button class="btn danger" id="logout2">Cerrar sesión</button></div></div>`;
  renderSessions($("#sessions", el));
  // La tarjeta de notificaciones va primero: es lo que cada persona ajusta para sí misma
  el.querySelector(".sub").insertAdjacentHTML("afterend", `<div class="card" id="my-notif" style="margin-bottom:14px">
    <h2 style="margin-top:0">Mis notificaciones</h2><div class="hint">Cargando…</div></div>`);
  renderMyNotifications($("#my-notif", el));
  if ($("#fields-card", el)) renderFieldEditor($("#fields-card", el));

  const reloadMe = async () => { const r = await api("/me"); S.me = r; };
  if (isOwner) {
    $("#ws-form", el).onsubmit = run(async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const terms = {}; termKeys.forEach(([k]) => { if (f["t_" + k]?.trim()) terms[k] = f["t_" + k].trim(); });
      const r = await api("/workspace", { method: "PUT", body: {
        name: f.name, currency: f.currency || "$", coverage_days: +f.coverage_days, default_lead_time_days: +f.default_lead_time_days,
        forecast_window_days: +f.forecast_window_days || 30, webhook_url: f.webhook_url || null, terms,
        expiry_warning_days: f.expiry_warning_days === "" ? 3 : +f.expiry_warning_days,
        units: f.units.split(",").map((u) => u.trim()).filter(Boolean),
      } });
      S.me = { user: S.me.user, workspace: r.workspace }; toast("Ajustes guardados"); shell();
    });
    $$("[data-profile]", el).forEach((b) => (b.onclick = run(async () => {
      if (!confirm(`¿Usar la terminología y unidades de «${profiles[b.dataset.profile].label}»? No se borra ningún dato.`)) return;
      const r = await api(`/workspace/apply-profile/${b.dataset.profile}`, { method: "POST" });
      S.me = { user: S.me.user, workspace: r.workspace }; toast("Plantilla aplicada"); shell();
    })));
    $("#rotate", el).onclick = run(async () => { if (!confirm("El código anterior dejará de funcionar. ¿Continuar?")) return; await api("/workspace/rotate-code", { method: "POST" }); await reloadMe(); viewSettings(el); });
    if ($("#test-hook", el)) $("#test-hook", el).onclick = run(async () => { await api("/workspace/test-webhook", { method: "POST" }); toast("Mensaje de prueba enviado"); });
  }
  $$("[data-add]", el).forEach((f) => (f.onsubmit = run(async (ev) => { ev.preventDefault(); await api(`/${f.dataset.add}`, { method: "POST", body: { name: f.name.value } }); viewSettings(el); })));
  $$("[data-rm]", el).forEach((b) => (b.onclick = run(async () => {
    const [k, id] = b.dataset.rm.split(":");
    if (!confirm("¿Eliminar? Los artículos asignados quedarán sin asignar.")) return;
    await api(`/${k}/${id}`, { method: "DELETE" }); viewSettings(el);
  })));
  $$("[data-rn]", el).forEach((b) => (b.onclick = run(async () => {
    const [k, id] = b.dataset.rn.split(":");
    const cur = (k === "categories" ? S.cats : S.locs).find((x) => x.id === +id);
    const name = prompt("Nuevo nombre", cur?.name || ""); if (!name?.trim()) return;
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
    toast(`Importados: ${r.created} nuevos, ${r.updated} actualizados`); pollAlerts(); e.target.value = "";
  });
  $("#logout2", el).onclick = run(async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); logoutLocal(); });
  $("#pw-form", el).onsubmit = run(async (ev) => {
    ev.preventDefault();
    await api("/me/password", { method: "POST", body: Object.fromEntries(new FormData(ev.target)) });
    ev.target.reset(); toast("Contraseña actualizada; se cerraron tus otras sesiones");
  });
}

function describeAgent(ua) {
  if (!ua) return "Navegador";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return os ? `${br} en ${os}` : br;
}

async function renderSessions(box) {
  const rows = await api("/me/sessions");
  box.innerHTML = `<table><tbody>${rows.map((s) => `<tr>
    <td>${s.device_name ? `🖥️ <b>${esc(s.device_name)}</b><div class="hint">App de escritorio</div>` : `🌐 ${esc(describeAgent(s.user_agent))}`}
      ${s.current ? ` <span class="pill ok">Esta sesión</span>` : ""}</td>
    <td class="hint">Último uso: ${fmtDate(s.last_seen || s.created_at)}</td>
    <td class="num">${s.current ? "" : `<button class="btn sm danger" data-revoke="${s.id}">Cerrar</button>`}</td></tr>`).join("")}</tbody></table>`;
  $$("[data-revoke]", box).forEach((b) => (b.onclick = run(async () => {
    if (!confirm("¿Cerrar esa sesión? Tendrá que volver a iniciar sesión.")) return;
    await api(`/me/sessions/${b.dataset.revoke}`, { method: "DELETE" }); toast("Sesión cerrada"); renderSessions(box);
  })));
}

const FIELD_TYPES = { text: "Texto", number: "Número", date: "Fecha", select: "Lista de opciones", bool: "Sí / No" };

function renderFieldEditor(box) {
  let defs = fieldDefs().map((d) => ({ ...d }));
  const row = (d, i) => `<div class="card field-row" data-i="${i}" style="padding:10px;box-shadow:none">
    <div class="form" style="grid-template-columns:2fr 1.3fr auto">
      <label>Nombre<input data-p="label" value="${esc(d.label)}" placeholder="Ej. Marca, Lote, Talla" required></label>
      <label>Tipo<select data-p="type">${Object.entries(FIELD_TYPES).map(([k, v]) => `<option value="${k}" ${d.type === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <div class="row" style="align-self:end;flex-wrap:nowrap">
        <button type="button" class="btn icon" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">↑</button>
        <button type="button" class="btn icon" data-mv="1" ${i === defs.length - 1 ? "disabled" : ""} aria-label="Bajar">↓</button>
        <button type="button" class="btn icon danger" data-del aria-label="Quitar campo">✕</button></div>
      ${d.type === "select" ? `<label class="full">Opciones<input data-p="options" value="${esc((d.options || []).join(", "))}" placeholder="Separadas por coma: Ambiente, Refrigerado, Congelado"></label>` : ""}
      <label class="row full" style="color:var(--text)"><input type="checkbox" data-p="show_in_list" ${d.show_in_list ? "checked" : ""}> Mostrar en la lista de ${esc(T("items").toLowerCase())}</label>
    </div></div>`;
  const read = () => $$(".field-row", box).forEach((r) => {
    const d = defs[+r.dataset.i];
    $$("[data-p]", r).forEach((inp) => {
      const p = inp.dataset.p;
      d[p] = p === "show_in_list" ? inp.checked : p === "options" ? inp.value.split(",").map((o) => o.trim()).filter(Boolean) : inp.value;
    });
  });
  const draw = () => {
    box.innerHTML = `<h2 style="margin-top:0">Campos de los ${esc(T("items").toLowerCase())}</h2>
      <p class="hint" style="margin-top:-4px">Datos extra que lleva cada ${esc(T("item").toLowerCase())} en este espacio. Se validan según su tipo, se pueden buscar y salen en el CSV.
        La caducidad no va aquí: se activa por ${esc(T("item").toLowerCase())} con «Controlar caducidad» y se lleva por lote.</p>
      <div class="stack">${defs.length ? defs.map(row).join("") : `<div class="hint">Aún no hay campos propios.</div>`}</div>
      <div class="row between" style="margin-top:12px">
        <button type="button" class="btn sm" id="f-add">+ Campo</button>
        <button type="button" class="btn primary" id="f-save">Guardar campos</button></div>`;
    $("#f-add", box).onclick = () => { read(); defs.push({ label: "", type: "text", options: [], show_in_list: false }); draw(); $$(".field-row input", box).slice(-2)[0]?.focus(); };
    $$(".field-row", box).forEach((r) => {
      const i = +r.dataset.i;
      $('[data-p="type"]', r).onchange = () => { read(); draw(); };
      $("[data-del]", r).onclick = () => {
        read();
        if (defs[i].key && !confirm(`¿Quitar «${defs[i].label}»? Los valores ya capturados se conservan como datos libres.`)) return;
        defs.splice(i, 1); draw();
      };
      $$("[data-mv]", r).forEach((b) => (b.onclick = () => { read(); const j = i + +b.dataset.mv; [defs[i], defs[j]] = [defs[j], defs[i]]; draw(); }));
    });
    $("#f-save", box).onclick = run(async () => {
      read();
      const r = await api("/workspace", { method: "PUT", body: { field_defs: defs } });
      S.me = { user: S.me.user, workspace: r.workspace };
      defs = fieldDefs().map((d) => ({ ...d })); draw(); toast("Campos guardados");
    });
  };
  draw();
}

async function renderMyNotifications(box) {
  const sub = await pushSubscription().catch(() => null);
  S.pushOn = !!sub;
  const cfg = S.cfg || {};
  let pushHtml;
  if (!cfg.push_enabled) pushHtml = `<span class="hint">El servidor no tiene habilitadas las notificaciones push.</span>`;
  else if (!window.isSecureContext) pushHtml = `<span class="hint">Requieren abrir la app por HTTPS (túnel o dominio).</span>`;
  else if (!pushSupported()) pushHtml = isIOS() && !isStandalone()
    ? `<span class="hint">En iPhone/iPad: toca Compartir → «Agregar a pantalla de inicio», abre la app desde ahí y activa los avisos.</span>`
    : `<span class="hint">Este navegador no admite notificaciones push.</span>`;
  else if (Notification.permission === "denied") pushHtml = `<span class="hint">Bloqueaste las notificaciones para este sitio; actívalas en la configuración del navegador.</span>`;
  else pushHtml = sub ? `<span class="pill ok">Activas en este dispositivo</span> <button class="btn sm" id="push-off">Desactivar</button>`
    : `<button class="btn sm primary" id="push-on">Activar en este dispositivo</button>`;
  box.innerHTML = `<h2 style="margin-top:0">Mis notificaciones</h2>
    <p class="hint" style="margin-top:-4px">Te avisamos cuando algo llega al mínimo, se agota o se va a acabar antes de tu próxima compra.</p>
    <table><tbody>
      <tr><td><b>Push</b><div class="hint">Llegan al celular o la computadora aunque la app esté cerrada.</div></td><td class="num">${pushHtml}</td></tr>
      <tr><td><b>Correo</b><div class="hint">${esc(S.me.user.email)}</div></td><td class="num">${cfg.smtp_enabled
        ? `<label class="row" style="justify-content:flex-end;color:var(--text)"><input type="checkbox" id="email-on" ${S.me.user.email_alerts ? "checked" : ""}> Recibir avisos</label>`
        : `<span class="hint">El servidor no tiene correo configurado.</span>`}</td></tr>
    </tbody></table>
    ${(cfg.smtp_enabled || S.pushOn) ? `<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn sm" id="notif-test">Enviarme una prueba</button></div>` : ""}`;
  const again = () => renderMyNotifications(box);
  if ($("#push-on", box)) $("#push-on", box).onclick = run(async () => { await enablePush(); toast("Avisos activados en este dispositivo"); again(); });
  if ($("#push-off", box)) $("#push-off", box).onclick = run(async () => { await disablePush(); toast("Avisos desactivados en este dispositivo"); again(); });
  if ($("#email-on", box)) $("#email-on", box).onchange = run(async (e) => {
    S.me = await api("/me", { method: "PUT", body: { email_alerts: e.target.checked } });
    toast(e.target.checked ? "Recibirás avisos por correo" : "Ya no recibirás avisos por correo");
  });
  if ($("#notif-test", box)) $("#notif-test", box).onclick = run(async () => {
    const r = await api("/me/test-notification", { method: "POST" });
    const parts = [];
    if (r.push_devices) parts.push(`push a ${r.push_sent}/${r.push_devices} dispositivo(s)`);
    if (r.emailed) parts.push("correo");
    toast(parts.length ? `Prueba enviada: ${parts.join(" y ")}` : "No hay canales activos para probar");
  });
}

function fmtDate(s) {
  if (!s) return "";
  const d = new Date(s.endsWith("Z") || s.includes("+") ? s : s + "Z");
  return d.toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// ---------- Arranque ----------
function renderReset(token) {
  $("#app").innerHTML = `
  <div class="auth">
    <div class="brand" style="justify-content:center;font-size:20px;margin-bottom:12px"><img src="/static/icon.svg" alt=""> BienAbasto</div>
    <div class="card"><h3 style="margin-top:0">Elige una contraseña nueva</h3>
      <form class="stack" id="reset-form">
        <label>Contraseña nueva<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
        <label>Repítela<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn primary">Guardar y entrar</button>
        <a href="#/" class="hint" style="text-align:center">Volver a iniciar sesión</a>
      </form></div></div>`;
  $("#reset-form").onsubmit = run(async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    if (f.password !== f.password2) return toast("Las contraseñas no coinciden", true);
    const r = await api("/auth/reset", { method: "POST", body: { token, password: f.password } });
    S.token = r.token; localStorage.setItem("token", r.token);
    S.me = { user: r.user, workspace: r.workspace };
    history.replaceState(null, "", "/#/panel");
    toast("Contraseña actualizada");
    await boot();
  });
}

async function boot() {
  const resetToken = location.hash.startsWith("#/reset") && params().get("token");
  if (resetToken) return renderReset(resetToken);
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* sin SW: la app funciona igual */ });
  }
  if (!S.token) return renderAuth();
  try {
    if (!S.me) S.me = await api("/me");
    if (!S.cfg) S.cfg = await api("/config");
    S.pushOn = !!(await pushSubscription().catch(() => null));
  } catch (e) { return; }
  await pollAlerts(false);
  try { S.pending = (await api("/dashboard")).shopping_pending; } catch (e) { /* noop */ }
  shell();
  clearInterval(boot._t);
  boot._t = setInterval(pollAlerts, 60000);
}
window.addEventListener("hashchange", () => (S.me && !location.hash.startsWith("#/reset") ? shell() : boot()));
boot();
