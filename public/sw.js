// Hors connexion : pages publiques, styles et images. Jamais les commandes, comptes ou paiements.
const CACHE = "kodaticket-v4";
const PAGES = ["/", "/mes-tickets"];
// Sur l'ordinateur de développement, les fichiers changent sans changer de nom : le réseau passe d'abord.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const FILES = ["/icon.svg", "/images/logo.svg", "/images/nuit.svg", "/images/bus.svg"];

async function storePage(cache, path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok || res.redirected) return;
  const html = await res.clone().text();
  await cache.put(path, res);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? [])];
  await Promise.all(assets.map(async (a) => { if (!(await cache.match(a))) await cache.add(a).catch(() => {}); }));
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...PAGES.map((p) => storePage(cache, p)), ...FILES.map((f) => cache.add(f).catch(() => {}))]);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(e.request);
        // Rafraîchit la page visitée et complète celles qui manquent.
        e.waitUntil(Promise.all(PAGES.map(async (p) => {
          if (p === url.pathname || !(await cache.match(p))) await storePage(cache, p).catch(() => {});
        })));
        return res;
      } catch {
        return (await cache.match(PAGES.includes(url.pathname) ? url.pathname : "/mes-tickets")) ?? Response.error();
      }
    })());
  } else if (/^\/(_next\/static|images|icons)\/|^\/icon\.svg$/.test(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(e.request);
      const fresh = async () => {
        const res = await fetch(e.request);
        if (res.ok) await cache.put(e.request, res.clone());
        return res;
      };
      if (!hit) return fresh();
      if (LOCAL) return fresh().catch(() => hit);
      // Les fichiers _next/static ne changent jamais ; les images sont rafraîchies en arrière-plan.
      if (!url.pathname.startsWith("/_next/")) e.waitUntil(fresh().catch(() => {}));
      return hit;
    })());
  }
});
