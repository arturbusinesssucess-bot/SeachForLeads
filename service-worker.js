const CACHE_NAME = "sfl-pwa-v122";
const APP_SHELL = [
  "/app/",
  "/app/app.css?v=azul-20261216",
  "/app/app.js?v=interior-20261216",
  "/app/feedback-dialog.js?v=feedback-300",
  "/public/app-feedback.v1.css?v=feedback-20261216",
  "/app/toast.js?v=app-toast-20261214",
  "/app/search-trial.js?v=interior-20261216",
  "/app/whatsapp-message.js?v=1","/app/follow-up.js?v=card-20261216","/public/follow-up.v1.css?v=1",
  "/public/whatsapp-message.v1.css?v=1",
  "/app/settings.js?v=feedback-20261216",
  "/app/crm-views.js?v=fluid-20261216",
  "/app/analytics.js?v=cards-20261216",
  "/public/app-selects.v1.js?v=char-limits-20261213",
  "/app/usage.js?v=trial-banner-removed-20261212",
  "/app/notifications.js?v=app-presence-20261213",
  "/app/presence.js?v=app-presence-20261213",
  "/app/mobile-navigation-runtime.js?v=feedback-20261216",
  "/app/app-loading.js?v=app-loading-skeleton-v2",
  "/public/app-loading.v1.css",
  "/public/view-skeletons.v1.css",
  "/public/dashboard-shell.v1.css?v=lead-drawer-20261215",
  "/public/app-icons/icons.css?v=duotone-filled-20261212",
  "/public/app-icons/sprite.svg?v=heroicons-1",
  "/public/app-shell.v4.css?v=2",
  "/public/app-cards.v1.css?v=busca-mobile-20261216",
  "/app/rail-signout.js?v=1",
  "/app/activity-card.js",
  "/public/app-icons/duotone-filled/sprite.svg?v=duotone-filled-20261212b",
  "/public/app-icons/duotone-filled/icons.css?v=duotone-filled-20261212",
  "/public/app-icons/duotone-filled-app.css?v=duotone-filled-20261212",
  "/public/neon-auth-client.v1.js",
  "/public/app-mobile.v1.css?v=mobile-more-20261127",
  "/public/app-toast.v1.css?v=app-toast-20261214",
  "/public/search-form-redesign.v1.css?v=only-new-20261215",
  "/public/app-referrals.v1.js?v=app-toast-20261214",
  "/public/mobile-glass-restore.v1.css?v=lead-drawer-20261215",
  "/public/mobile-polish.v1.css?v=mobile-polish-20261215",
  "/public/liquid-glass-tab-bar.v1.css?v=app-presence-20261213",
  "/public/crm-views.v1.css?v=facebook-20261216",
  "/public/typeset.v1.css",
  "/public/number-cards.v1.css",
  "/styles.css",
  "/firebase-config.js",
  "/manifest.webmanifest",
  "/public/brand-cat-v1-192.png",
  "/public/brand-cat-v1-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("sfl-pwa-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isAppRequest = url.origin === self.location.origin;
  // Administrative sessions and APIs must never use an offline cache/fallback.
  if (isAppRequest && (/^\/admin(?:\/|$|\.html)/.test(url.pathname) || url.pathname.startsWith('/api/'))) return;
  if (request.headers?.has('authorization')) return;
  const isManifest = isAppRequest && url.pathname === "/manifest.webmanifest";
  const isFirebaseModule = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");

  if (request.mode === "navigate" && isAppRequest) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(request) || await cache.match("/app/") || Response.error();
      }
    })());
    return;
  }

  if (!isAppRequest && !isFirebaseModule) return;
  if (isAppRequest && !["script", "style", "image", "font"].includes(request.destination) && !isManifest) return;

  // Mutable app modules must refresh together with HTML and CSS on every device.
  // Versioned Firebase CDN modules and static images can remain cache-first.
  if (isManifest || (isAppRequest && ["script", "style"].includes(request.destination))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return await cache.match(request) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return Response.error();
    }
  })());
});
