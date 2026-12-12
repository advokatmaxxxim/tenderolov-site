// Service worker сайту (PWA, крок 2.9): тримає в кеші оболонку – сторінку, стилі, модулі, шрифти, значки й довідники,
// щоб сайт з початкового екрана відкривався швидко і без мережі показував бодай оболонку.
// Дані (Supabase, Prozorro) – завжди з мережі, їх не чіпаємо. VERSION і FILES підставляє scripts/build-site.mjs.
const VERSION = '30658663f4a7';
const FILES = ["app.js?v=30658663f4a7","card.js?v=30658663f4a7","cloud-config.js?v=30658663f4a7","cloud.js?v=30658663f4a7","criteria.js?v=30658663f4a7","data/codes.json?v=30658663f4a7","data/dk021.json?v=30658663f4a7","data/methods.json?v=30658663f4a7","delete-account.html","export.js?v=30658663f4a7","faq.html","fonts/FixelDisplay-Bold.woff2","fonts/FixelText-Regular.woff2","fonts/FixelText-SemiBold.woff2","fonts/ibm-plex-mono-cyrillic-400-normal.woff2","fonts/ibm-plex-mono-latin-400-normal.woff2","fonts/source-serif-4-cyrillic-600-normal.woff2","fonts/source-serif-4-latin-600-normal.woff2","help.js?v=30658663f4a7","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-32.png","icons/icon-512.png","icons/mark.svg","icons/maskable-512.png","index.html","legal.css?v=30658663f4a7","legal.js?v=30658663f4a7","manifest.webmanifest","names.js?v=30658663f4a7","native.js?v=30658663f4a7","og.png","privacy.html","search-forms.js?v=30658663f4a7","share.js?v=30658663f4a7","style.css?v=30658663f4a7","terms.html","tools.js?v=30658663f4a7","vendor/supabase-2.117.2.js?v=30658663f4a7"];
const CACHE = `tenderolov-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...FILES])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tenderolov-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Ключ кешу сторінки: './' для застосунку (корінь сайту чи index.html), інакше – адреса сторінки без параметрів. */
function pageKey(url, scope = self.registration?.scope ?? self.location.href) {
  const base = new URL('./', scope).pathname;
  if (url.pathname === base || url.pathname === base + 'index.html') return './';
  return url.origin + url.pathname;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, Prozorro, Google – без кешу
  if (req.mode === 'navigate') {
    // сторінка – спершу з мережі (щоб нова версія підхоплювалась одразу), без мережі – з кешу.
    // Кожна сторінка – під своєю адресою: застосунок – './', правові сторінки й FAQ – своїми іменами
    // (інакше відкрита політика підмінила б застосунок у кеші й без мережі відкривалася б замість нього).
    const key = pageKey(url);
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key, { ignoreSearch: true }).then((hit) => hit || caches.match('./'))));
    return;
  }
  // файли з версією в адресі (?v=…) не змінюються – з кешу, решта – з мережі з кешем як запасом
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && url.search.includes('v=')) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
