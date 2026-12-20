/* Service worker: notificaciones push y caché básica para abrir la app sin conexión. */
const CACHE = "bienabasto-v4";
const SHELL = ["/", "/static/app.js", "/static/i18n.js", "/static/scanner.js", "/static/styles.css", "/static/icon.svg", "/static/manifest.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("bienabasto-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Red primero para la interfaz (siempre la versión nueva); caché sólo si no hay conexión.
// La API nunca se cachea.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(async () => {
      const cache = await caches.open(CACHE);
      const match = await cache.match(e.request, { ignoreSearch: true });
      return match || (e.request.mode === "navigate" ? cache.match("/") : Response.error());
    })
  );
});

self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_) { data = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || "BienAbasto", {
    body: data.body || "",
    icon: "/static/icon.svg",
    badge: "/static/icon.svg",
    tag: data.tag || "bienabasto",
    renotify: true,
    data: { url: data.url || "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(e.notification.data && e.notification.data.url || "/", location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
    for (const w of wins) {
      if (new URL(w.url).origin === location.origin) { w.navigate(target); return w.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
