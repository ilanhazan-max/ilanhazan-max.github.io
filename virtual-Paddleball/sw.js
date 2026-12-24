// Service worker: פתיחה מהירה ומשחק יחיד גם בלי אינטרנט.
// "רשת קודם": כשיש אינטרנט תמיד נטענת הגרסה העדכנית (ונשמרת במטמון); בלי אינטרנט – העותק השמור.
// רק קבצים מהאתר עצמו נשמרים (לא שרת החיבור, לא Google ולא ספריות מאתרים אחרים).
const CACHE = 'vm-cache-1';
const SHELL = ['./', 'manifest.json', 'icon-192.png', 'icon-512.png', 'vendor/peerjs.min.js', 'vendor/qrcode.js', 'vendor/jsQR.js'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// שומרים עותק אחד לכל קובץ: גרסה חדשה (?v=...) מחליפה את הקודמת
async function store(req, res) {
  const c = await caches.open(CACHE);
  const u = new URL(req.url);
  if (u.searchParams.has('v')) {
    for (const k of await c.keys()) {
      const ku = new URL(k.url);
      if (ku.pathname === u.pathname && ku.search !== u.search) await c.delete(k);
    }
  }
  await c.put(req, res);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate';
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        // הדף נשמר בלי פרמטרים (?join=, ?brand=), כדי שיהיה עותק אחד שלו
        const key = isPage ? new Request(new URL('./', self.registration.scope).href) : req;
        e.waitUntil(store(key, res.clone()));
      }
      return res;
    } catch (err) {
      const hit = isPage ? await caches.match(new URL('./', self.registration.scope).href) : await caches.match(req);
      if (hit) return hit;
      throw err;
    }
  })());
});
