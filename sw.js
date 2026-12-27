self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) { payload = { body: event.data ? event.data.text() : '' }; }
  const title = payload.title || 'Taskspace';
  event.waitUntil(self.registration.showNotification(title, {
    body: payload.body || 'มีการแจ้งเตือนใหม่ใน Taskspace', icon: '/favicon.svg', badge: '/favicon.svg',
    tag: payload.tag || ('taskspace-push-' + (payload.id || title)), renotify: false,
    data: { url: payload.url || '/notifications.html', taskId: payload.taskId || null }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || '/notifications.html', self.location.origin).href;
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) { if ('focus' in client) { await client.focus(); if ('navigate' in client) await client.navigate(target); return; } }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
