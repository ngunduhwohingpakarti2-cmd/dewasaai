const CACHE = "dewasaai-v56";
const ASSETS = ["/", "/style.css", "/app.js", "/scene-splitter.js", "/manifest.webmanifest", "/webgpu-test.js", "/local-model-download.js"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== "dewasaai-small-sd-model-v1").map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  const refresh = event.request.mode === "navigate" || ["/app.js", "/scene-splitter.js", "/style.css", "/local-model-download.js"].includes(url.pathname);
  if (refresh) {
    event.respondWith(fetch(event.request).then((response) => {
      if (response && response.ok) caches.open(CACHE).then((cache) => cache.put(event.request, response.clone()));
      return response;
    }).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});