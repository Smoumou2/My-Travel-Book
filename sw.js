/* Hors ligne : l'application (pas les données) est gardée en cache. Les données sont sur l'appareil via localStorage et IndexedDB. */
const VERSION = "mtb-v2";
const SHELL = ["./", "index.html", "module.html", "config.js", "manifest.webmanifest", "css/base.css", "css/app.css", "vendor/firebase-app-compat.js", "vendor/firebase-auth-compat.js", "vendor/firebase-firestore-compat.js", "vendor/gsap.min.js", "js/backend.js",
  "js/sync.js", "js/ui.js", "js/carnet.js", "js/coffre.js", "js/urgence.js", "js/partage.js", "js/app.js", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin === location.origin) {
    // Réseau d'abord (pour les mises à jour), cache si hors ligne.
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
  } else if (u.hostname.endsWith("fonts.googleapis.com") || u.hostname.endsWith("fonts.gstatic.com")) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(x => { const c = x.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); return x; })));
  }
  // Firebase et services externes : jamais mis en cache.
});
