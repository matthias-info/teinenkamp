// Service worker: makes the calculator work offline, including the PDF export.
// Registered as sw.js?v=<version>, so every release installs its own complete copy of the app.

const PREFIX = "heizkosten-";
const VERSION = new URL(location.href).searchParams.get("v");
const CACHE = PREFIX + VERSION;
const PAGE = "rechner.html";

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const { files } = await (await fetch("version.json", { cache: "no-store" })).json();
    const cache = await caches.open(CACHE);
    await cache.addAll([
      new Request(PAGE, { cache: "reload" }),
      ...files.map(file => new Request(`${file}?v=${VERSION}`, { cache: "reload" })),
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

/** The page comes from the network (so a new release shows up at once), offline from the cache. */
async function respondPage(request) {
  try {
    return await fetch(request);
  } catch {
    return (await caches.match(PAGE)) ?? Response.error();
  }
}

/** Versioned files never change: cache first. Offline, any version of the file is better than none. */
async function respondAsset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch {
    return (await caches.match(request, { ignoreSearch: true })) ?? Response.error();
  }
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  const scope = new URL("./", location.href);
  if (request.method !== "GET" || !url.href.startsWith(scope.href)) return;   // e.g. address suggestions
  const path = url.pathname.slice(scope.pathname.length);
  if (request.mode === "navigate" && path === PAGE) event.respondWith(respondPage(request));
  else if (path.startsWith("assets/")) event.respondWith(respondAsset(request));
});
