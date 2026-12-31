/* Service Worker for Bilingual Arabic-to-Persian Library (GitHub Pages subpath-safe) */
const SHELL_CACHE = "bilingual-lib-shell-v1";
const CATALOG_CACHE = "bilingual-lib-catalog-v1";
const RUNTIME_CACHE = "bilingual-lib-runtime-v1";
const ACTIVE_CACHES = new Set([SHELL_CACHE, CATALOG_CACHE, RUNTIME_CACHE]);

const TRUSTED_CDN_HOSTS = new Set([
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com"
]);

function resolveScopeUrl(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./pwa-192x192.png",
  "./pwa-512x512.png",
  "./pwa-maskable-512x512.png",
  "./apple-touch-icon.png"
];

async function cacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.allSettled(
    SHELL_ASSETS.map(async (relPath) => {
      const targetUrl = resolveScopeUrl(relPath);
      const response = await fetch(targetUrl, { cache: "reload" });
      if (response && response.ok) {
        await cache.put(targetUrl, response.clone());
      }
    })
  );
}

async function warmCatalogCache() {
  const cache = await caches.open(CATALOG_CACHE);
  const catalogUrl = resolveScopeUrl("./catalog/catalog.json");
  try {
    const response = await fetch(catalogUrl, { cache: "no-store" });
    if (response && response.ok) {
      await cache.put(catalogUrl, response.clone());
    }
  } catch {
    // Catalog will be cached on next successful network fetch.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([cacheShell(), warmCatalogCache()]).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function networkFirstCatalog(request, catalogUrl) {
  const cache = await caches.open(CATALOG_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(catalogUrl, response.clone());
      return response;
    }
    const cached = await cache.match(catalogUrl);
    return cached || response;
  } catch {
    const cached = await cache.match(catalogUrl);
    if (cached) return cached;
    return new Response(JSON.stringify({ books: [], chapters: [] }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  const indexUrl = resolveScopeUrl("./index.html");
  const rootUrl = resolveScopeUrl("./");
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(indexUrl, response.clone());
      return response;
    }
    const cached = (await cache.match(indexUrl)) || (await cache.match(rootUrl));
    return cached || response;
  } catch {
    const cached =
      (await cache.match(request)) ||
      (await cache.match(indexUrl)) ||
      (await cache.match(rootUrl));
    if (cached) return cached;
    return new Response("آفلاین — نسخه ذخیره‌شده برنامه در دسترس نیست.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

async function cacheFirstCdn(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && (response.status === 200 || response.type === "opaque")) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached || Response.error());

  return cached || networkPromise;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let reqUrl;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return;
  }
  if (reqUrl.protocol !== "http:" && reqUrl.protocol !== "https:") return;

  const scopeUrl = new URL(self.registration.scope);
  const catalogUrl = new URL("./catalog/catalog.json", self.registration.scope);

  if (reqUrl.origin === catalogUrl.origin && reqUrl.pathname === catalogUrl.pathname) {
    event.respondWith(networkFirstCatalog(request, catalogUrl.href));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (TRUSTED_CDN_HOSTS.has(reqUrl.hostname)) {
    event.respondWith(cacheFirstCdn(request));
    return;
  }

  if (reqUrl.origin === scopeUrl.origin && reqUrl.pathname.startsWith(scopeUrl.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
