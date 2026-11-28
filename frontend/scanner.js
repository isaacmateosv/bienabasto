/* Lector de códigos de barras / QR.
 *
 * 1. Usa BarcodeDetector nativo si el navegador lo trae (Chrome/Edge en Android, etc.).
 * 2. Si no (Safari/iOS, Firefox), carga ZXing desde jsDelivr sólo cuando se necesita.
 * 3. Siempre ofrece escribir el código a mano; los lectores USB/Bluetooth que
 *    "teclean" el código y pulsan Enter funcionan en ese mismo campo.
 *
 * La cámara exige contexto seguro: HTTPS (túnel/dominio) o http://localhost.
 */
"use strict";

window.Scanner = (() => {
  const ZXING_URL = "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js";
  let zxingPromise = null;
  // Trasera en celulares; en computadoras usa la webcam. Más resolución = códigos pequeños legibles.
  const VIDEO = { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } };

  /** Enfoque continuo si la cámara lo permite (muchas webcams lo traen apagado o fijo). */
  function tuneFocus(stream) {
    const track = stream.getVideoTracks()[0];
    const caps = track?.getCapabilities?.() || {};
    if (caps.focusMode?.includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  }

  function loadZXing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    zxingPromise ||= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = ZXING_URL;
      s.crossOrigin = "anonymous";
      s.onload = () => (window.ZXing ? resolve(window.ZXing) : reject(new Error(L("No se pudo cargar el lector (¿sin internet?)"))));
      s.onerror = () => { zxingPromise = null; reject(new Error(L("No se pudo cargar el lector (¿sin internet?)"))); };
      document.head.appendChild(s);
    });
    return zxingPromise;
  }

  async function nativeDetector() {
    if (!("BarcodeDetector" in window)) return null;
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      return formats.length ? new window.BarcodeDetector({ formats }) : null;
    } catch (_) { return null; }
  }

  /** Abre el lector. opts: { title, hint, onCode(code) } */
  function open(opts = {}) {
    const root = document.createElement("div");
    root.className = "backdrop scanner";
    const camOk = window.isSecureContext && navigator.mediaDevices?.getUserMedia;
    root.innerHTML = `
      <div class="card modal" role="dialog" aria-modal="true" aria-label="${L("Escanear código")}">
        <div class="row between"><h3 style="margin:0">${opts.title || L("Escanear código")}</h3>
          <button class="btn sm" data-close aria-label="${L("Cerrar")}">✕</button></div>
        ${camOk ? `<div class="scan-view"><video playsinline muted></video><div class="scan-frame"></div>
          <div class="scan-status">${L("Iniciando cámara…")}</div></div>`
        : `<p class="hint" style="margin-top:12px">${L("La cámara sólo funciona con HTTPS o en localhost. Ábrela con el túnel o tu dominio para escanear; mientras, escribe el código.")}</p>`}
        ${opts.hint ? `<p class="hint">${opts.hint}</p>` : ""}
        <form class="row" data-manual style="margin-top:12px">
          <input name="code" placeholder="${L("…o escribe / usa un lector USB")}" autocomplete="off" inputmode="numeric" style="flex:1">
          <button class="btn primary">${L("Usar")}</button></form>
      </div>`;
    document.body.appendChild(root);

    const video = root.querySelector("video");
    const status = root.querySelector(".scan-status");
    let stream = null, timer = null, reader = null, done = false;

    const stop = () => {
      done = true;
      clearInterval(timer);
      try { reader?.reset(); } catch (_) { /* noop */ }
      stream?.getTracks().forEach((t) => t.stop());
    };
    const close = () => { stop(); root.remove(); document.removeEventListener("keydown", onKey); };
    const found = (code) => {
      if (done || !code) return;
      code = String(code).trim();
      navigator.vibrate?.(60);
      close();
      opts.onCode?.(code);
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    root.addEventListener("click", (e) => { if (e.target === root || e.target.closest("[data-close]")) close(); });
    root.querySelector("[data-manual]").onsubmit = (e) => { e.preventDefault(); found(e.target.code.value); };
    if (!camOk) { root.querySelector("[data-manual] input").focus(); return { close }; }

    (async () => {
      try {
        const detector = await nativeDetector();
        if (detector) {
          stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: false });
          tuneFocus(stream);
          if (done) return stop();
          video.srcObject = stream;
          await video.play();
          status.textContent = L("Apunta al código");
          timer = setInterval(async () => {
            if (done || video.readyState < 2) return;
            try {
              const codes = await detector.detect(video);
              if (codes.length) found(codes[0].rawValue);
            } catch (_) { /* cuadro no listo */ }
          }, 200);
        } else {
          status.textContent = L("Cargando lector…");
          const ZXing = await loadZXing();
          if (done) return;
          reader = new ZXing.BrowserMultiFormatReader();
          await reader.decodeFromConstraints({ video: VIDEO }, video, (res) => {
            if (res) found(res.getText());
          });
          if (done) return stop();
          status.textContent = L("Apunta al código");
        }
      } catch (err) {
        const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
        status.textContent = denied ? L("Permiso de cámara denegado. Actívalo en el navegador o escribe el código.")
          : err && err.name === "NotFoundError" ? L("No se encontró una cámara. Escribe el código.")
          : (err && err.message) || L("No se pudo abrir la cámara.");
        status.classList.add("err");
      }
    })();
    return { close };
  }

  /** Busca nombre/marca en Open Food Facts (sólo productos de consumo). */
  async function lookupProduct(code) {
    if (!/^\d{8,14}$/.test(code)) return null;
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_es,brands,quantity`);
    if (!res.ok) return null;
    const j = await res.json();
    if (j.status !== 1 || !j.product) return null;
    const p = j.product;
    const name = (p.product_name_es || p.product_name || "").trim();
    return name ? { name, brand: (p.brands || "").split(",")[0].trim(), quantity: p.quantity || "" } : null;
  }

  return { open, lookupProduct };
})();
