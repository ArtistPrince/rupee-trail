// Shows reminders. It keeps no copy of your payments on the device.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* show a plain reminder */ }
  e.waitUntil(self.registration.showNotification(m.title || 'My Expense Diary', { body: m.body || 'You have a reminder.', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: typeof m.url === 'string' && m.url.startsWith('/') ? m.url : '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((all) => (all[0] ? all[0].navigate(url).then((c) => c.focus()) : self.clients.openWindow(url))));
});
