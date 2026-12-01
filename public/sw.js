const CACHE = 'elbanna-shell-v14';
const SHELL = ['/', '/app.css?v=14', '/app.js?v=14', '/icons.js?v=14', '/pickers.js?v=14', '/vendor/vue.global.prod.js?v=14', '/vendor/qrcode.js?v=14',
  '/vendor/simplewebauthn.js?v=14', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/logo.png?v=14', '/sounds/chime.wav?v=14', '/sounds/bell.wav?v=14', '/sounds/pop.wav?v=14', '/sounds/soft.wav?v=14', '/sounds/alert.wav?v=14'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// network first with a short timeout, then the saved copy, then the app shell: the app opens with no internet at all
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
      if (res && res.ok) cache.put(r, res.clone());
      return res;
    } catch (err) {
      const m = await cache.match(r, { ignoreSearch: true });
      if (m) return m;
      if (r.mode === 'navigate') { const s = await cache.match('/'); if (s) return s; }
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) { d = { title: 'البنا', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'البنا', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png',
    vibrate: [200, 100, 200], tag: 'elbanna-' + Date.now(), renotify: true, silent: false, timestamp: Date.now(), data: { link: d.link || '/' }, dir: 'rtl', lang: 'ar' }));
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => (cs.length ? cs[0].focus() : self.clients.openWindow('/')))); });
self.addEventListener('pushsubscriptionchange', (e) => { e.waitUntil(self.registration.pushManager.getSubscription().then((s) => s && fetch('/api/me/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ subscription: s.toJSON() }) }).catch(() => {}))); });
