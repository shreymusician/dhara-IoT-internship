// Shows push notifications when the app is closed or in the background, and opens
// the right page when one is tapped. It stores nothing and caches nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {
    // an empty or unreadable push still shows a plain alert below
  }
  event.waitUntil(
    (async () => {
      // If the app is on the screen it plays its own sound and shows the new item.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some((window) => window.visibilityState === 'visible')) return;
      await self.registration.showNotification(data.title || 'DHARA', {
        body: data.message || '',
        icon: '/icons/dhara-192.png',
        badge: '/icons/favicon-48.png',
        vibrate: [120, 60, 120],
        data: { link: data.link || '/notifications' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.link || '/notifications', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((window) => window.url.startsWith(self.location.origin));
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(target);
      } else {
        await self.clients.openWindow(target);
      }
    })(),
  );
});
