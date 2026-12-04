/* Veloquid service worker. Deliberately minimal:
 * - caches only the offline page and its icon, never pages, API responses or any financial data;
 * - network-first for navigations, falling back to the offline page only when the network fails;
 * - shows Web Push notifications and opens the app at a whitelisted in-app route. */
const CACHE = "veloquid-shell-v1";
const SHELL = ["/offline.html", "/icons/icon-192.png"];
const ROUTES = ["#dashboard", "#transactions", "#budgets", "#planner", "#accounts", "#bankconnections"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const path of SHELL) {
        try {
          const response = await fetch(path, { cache: "reload", credentials: "same-origin" });
          if (response.ok && !response.redirected) await cache.put(path, response);
        } catch (e) { /* the offline page is best-effort */ }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return; // everything else goes straight to the network
  event.respondWith(
    fetch(request).catch(async () => (await caches.match("/offline.html")) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })),
  );
});

function parse(event) {
  try {
    const data = event.data ? event.data.json() : {};
    const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
    return {
      title: text(data.title, 80) || "Veloquid",
      body: text(data.body, 200),
      route: ROUTES.includes(data.route) ? data.route : "#dashboard",
      tag: /^[A-Za-z0-9:_-]{1,64}$/.test(data.tag || "") ? data.tag : undefined,
    };
  } catch (e) {
    return { title: "Veloquid", body: "", route: "#dashboard", tag: undefined };
  }
}

self.addEventListener("push", (event) => {
  const note = parse(event);
  event.waitUntil(
    self.registration.showNotification(note.title, {
      body: note.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: note.tag,
      renotify: Boolean(note.tag),
      data: { route: note.route },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const route = ROUTES.includes(event.notification.data && event.notification.data.route) ? event.notification.data.route : "#dashboard";
  const target = "/accounts" + route;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        try {
          const focused = await client.focus();
          await (focused || client).navigate(target);
          return;
        } catch (e) { /* fall through to opening a new window */ }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
