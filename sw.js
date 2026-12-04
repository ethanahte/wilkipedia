// Wilkipedia's service worker: ONLY for the daily summary notification (migration 025, notify.js).
// It doesn't cache pages or work offline; every page still loads from the network as before.
// It must sit at the site root so its scope covers every page.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// A push from the daily-digest Edge Function: {title, body, url}
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Wilkipedia', {
    body: d.body || 'Something new on Wilkipedia.',
    icon: new URL('assets/icon.svg', self.registration.scope).href,
    badge: new URL('assets/icon.svg', self.registration.scope).href,
    tag: 'wilkipedia-daily',                 // a newer summary replaces the last one
    data: { url: d.url || '' },
  }));
});

// Tapping it opens the page it's about (an open Wilkipedia tab is reused)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '', self.registration.scope).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((t) => t.url.startsWith(self.registration.scope));
    if (tab) { await tab.focus(); return tab.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
