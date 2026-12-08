/* Offline Service Worker for Patrick's European Portuguese (pt-PT) Learning Hub */
const SHELL_CACHE = "pt-studio-shell-v3";
const AUDIO_CACHE = "pt-studio-audio-v1";
const MAX_CACHED_CLIPS = 500;

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./hub/styles.css",
  "./hub/tree.js",
  "./hub/app.js",
  "./hub/fsrs.js",
  "./hub/qr.js",
  "./hub/icon.svg",
  "./hub/icon-192.png",
  "./hub/icon-512.png",
  "./hub/art/tree_desktop.webp",
  "./hub/art/tree_mobile.webp",
  "./hub/art/cat_roots.webp",
  "./hub/art/cat_stories.webp",
  "./hub/art/cat_grammar.webp",
  "./hub/art/cat_sounds.webp",
  "./hub/art/cat_bridge.webp",
  "./hub/art/cat_cards.webp",
  "./hub/art/cat_courtyard.webp",
  "./hub/data/pack1.js",
  "./hub/data/pack2.js",
  "./hub/data/pack3.js",
  "./hub/data/pack4.js",
  "./hub/data/pack5.js",
  "./hub/data/core_library.js",
  "./hub/data/meta_guides.js",
  "./hub/data/guides_content.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== AUDIO_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  // Never intercept HTTP byte-range audio streaming (206 Partial Content for mobile/Safari)
  if (req.headers.has("range")) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Always let large .m4a tracks stream straight from the server
  if (url.pathname.endsWith(".m4a")) return;

  // Instant cache-first for individual flashcard .mp3 clips
  if (url.pathname.includes("/audio/clips/")) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              cache.put(req, clone).then(() => {
                cache.keys().then((keys) => {
                  if (keys.length > MAX_CACHED_CLIPS) {
                    cache.delete(keys[0]);
                  }
                });
              });
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // App shell & bundled study data: cache-first with background refresh
  event.respondWith(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => null);
        return cached || netPromise;
      })
    )
  );
});
