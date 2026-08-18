const CACHE_NAME = "roster-viewer-v1.1.2";

const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=1.1.2",
  "./app.js?v=1.1.2",
  "./manifest.webmanifest?v=1.1.2",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Only manage this GitHub Pages app's own files.
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME)
            .then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);

        if (cached) return cached;

        // Navigation fallback when fully offline.
        if (request.mode === "navigate") {
          return (
            await caches.match("./index.html")
            || await caches.match("./")
          );
        }

        throw new Error("Offline and resource not cached");
      })
  );
});
