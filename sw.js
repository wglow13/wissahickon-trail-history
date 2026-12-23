/* Once the page has saved its files (see save() in app.js), this answers from the phone, with or without a signal. */
const CACHE = 'wissahickon-trail';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const home = new URL('./', self.location.href), u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(home.href)) return;
  const name = u.href.slice(home.href.length).replace(/[?#].*$/, '') || 'index.html';
  if (name === 'files.json' || name === 'sw.js' || (u.search && name !== 'index.html')) return; // these check for a newer version
  e.respondWith(caches.open(CACHE).then(c => c.match(new URL(name, home).href)).then(hit => hit || fetch(e.request)));
});
