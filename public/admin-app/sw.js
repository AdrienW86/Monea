/* global self */
/*
 * Service worker de l'administration MONÉA (portée /admin).
 * - Notifications push : affichage et ouverture de la bonne page.
 * - Page hors connexion minimale (aucune donnée de gestion n'est mise en cache :
 *   rendez-vous et messages restent toujours à jour et jamais stockés sur l'appareil).
 */
const OFFLINE = "monea-admin-offline-v1";
const OFFLINE_HTML = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hors connexion</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#fff8f2;color:#171311;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px"><div><img src="/admin-app/icon-192.png" width="72" height="72" alt="" style="border-radius:18px"><h1 style="font-weight:500">Pas de connexion</h1><p>L'espace de gestion MONÉA a besoin d'Internet.<br>Réessayez dès que le réseau revient.</p><button onclick="location.reload()" style="border:0;border-radius:99px;background:#ae403c;color:#fff;padding:12px 22px;font:inherit">Réessayer</button></div></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE)
      .then((cache) => cache.put("/admin-app/offline", new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } })))
      .then(() => cache_icon())
      .then(() => self.skipWaiting()),
  );
});

function cache_icon() {
  return caches.open(OFFLINE).then((cache) => cache.add("/admin-app/icon-192.png").catch(() => undefined));
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== OFFLINE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/admin-app/icon-192.png") {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
    return;
  }
  // Navigation dans l'admin : réseau uniquement, page d'attente si hors ligne.
  if (request.mode === "navigate" && url.pathname.startsWith("/admin")) {
    event.respondWith(fetch(request).catch(() => caches.match("/admin-app/offline")));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "MONÉA";
  const url = typeof data.url === "string" && data.url.startsWith("/admin") ? data.url : "/admin/messages";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/admin-app/icon-192.png",
      badge: "/admin-app/icon-192.png",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      renotify: Boolean(data.tag),
      data: { url },
      lang: "fr",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/admin/messages", self.location.origin);
  if (target.origin !== self.location.origin || !target.pathname.startsWith("/admin")) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).pathname.startsWith("/admin")) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target.href);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
