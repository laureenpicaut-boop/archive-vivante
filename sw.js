// Garde l'app disponible hors connexion. Ne met en cache que les fichiers de l'app, jamais tes données.
// Changer VERSION à chaque mise en ligne : l'app se met alors à jour à la prochaine ouverture avec du réseau.
const VERSION = "av-14";
const FILES = [
  "./", "index.html", "style.css", "app.js", "db.js", "projets.js", "veille.js", "manifest.webmanifest",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "vendor/tesseract.min.js", "vendor/worker.min.js",
  "vendor/core/tesseract-core-relaxedsimd-lstm.wasm.js", "vendor/core/tesseract-core-simd-lstm.wasm.js",
  "vendor/core/tesseract-core-lstm.wasm.js",
  "vendor/lang/fra.traineddata.gz", "vendor/lang/eng.traineddata.gz",
  "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
  "vendor/fonts/eb-garamond-latin-400-normal.woff2", "vendor/fonts/eb-garamond-latin-400-italic.woff2",
  "vendor/fonts/eb-garamond-latin-600-normal.woff2", "vendor/fonts/inter-latin-400-normal.woff2",
  "vendor/fonts/inter-latin-600-normal.woff2", "vendor/fonts/ibm-plex-mono-latin-400-normal.woff2",
  "vendor/fonts/ibm-plex-mono-latin-600-normal.woff2",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Fichiers de l'app : d'abord le cache ; les autres fichiers de l'app (polices des PDF, etc.) sont gardés au premier usage.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // La veille change tous les jours : d'abord le réseau, le cache seulement hors connexion.
  if (new URL(e.request.url).pathname.includes("/veille/")) {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || Response.error())));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});
