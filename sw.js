// QIZ48 サービスワーカー
// ・ゲーム本体（index.html）はネット優先：つながっていれば毎回最新版、つながらなければ保存しておいた版
// ・アイコンやフォントは保存しておいた物を優先
const CACHE = 'qiz48-v4';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  // みんなのTOP（Firebase）の 通信は 保存しない（いつも 最新を とりに行く）
  const host = new URL(req.url).hostname;
  if (/firestore\.googleapis\.com$|firebase|identitytoolkit|securetoken/.test(host)) return;

  // ゲーム本体：ネット優先
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // それ以外（アイコン・Googleフォントなど）：保存済み優先、なければ取りに行って保存
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }))
  );
});
