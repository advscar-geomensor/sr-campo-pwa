const CACHE_VERSION = "sr-campo-shell-v3";
const CDN_CACHE = "sr-campo-cdn-v1";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/logo-samuel-reis.svg",
  "./assets/icon-app.svg",
  "./css/fonts.css",
  "./css/theme.css",
  "./css/layout.css",
  "./js/utm-math.js",
  "./js/utm-zone-manager.js",
  "./js/offline-store.js",
  "./js/offline-box-downloader.js",
  "./js/kml-importer.js",
  "./js/earth-viewer.js",
  "./js/camera-stamp.js",
  "./js/environmental-tools.js",
  "./js/field-nav.js",
  "./js/report-generator.js",
  "./js/project-store.js",
  "./js/export-bundle.js",
  "./js/page-projects.js",
  "./js/page-kml.js",
  "./js/page-croqui.js",
  "./js/page-vistoria.js",
  "./js/page-gps.js",
  "./js/page-offline.js",
  "./js/page-export.js",
  "./js/app.js",
];

const TILE_HOSTS = [
  "server.arcgisonline.com",
  "tile.opentopomap.org",
  "a.tile.opentopomap.org",
  "b.tile.opentopomap.org",
  "c.tile.opentopomap.org",
  "tile.openstreetmap.org",
];

const CDN_HOSTS = [
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION && k !== CDN_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetched = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || fetched;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/geo/tile") || TILE_HOSTS.includes(url.hostname)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request, CDN_CACHE));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
  }
});
