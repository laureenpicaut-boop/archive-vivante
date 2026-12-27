// Garde l'app disponible hors connexion. Ne met en cache que les fichiers de l'app, jamais tes données.
const VERSION = "av-essai-1";
const FILES = [
  "./", "index.html", "style.css", "app.js", "db.js", "manifest.webmanifest",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "vendor/tesseract.min.js", "vendor/worker.min.js",
  "vendor/core/tesseract-core-relaxedsimd-lstm.wasm.js", "vendor/core/tesseract-core-simd-lstm.wasm.js",
  "vendor/core/tesseract-core-lstm.wasm.js",
  "vendor/lang/fra.traineddata.gz", "vendor/lang/eng.traineddata.gz",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
