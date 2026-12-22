// QIZ48 サービスワーカー
// ・ゲーム本体（index.html）はネット優先：つながっていれば毎回最新版。
//   つながらないとき、または WAIT 秒たっても読みこめないとき（電波が弱いなど）は、保存しておいた版ですぐ始める。
//   そのあいだも裏で最新版の読みこみは続けて保存するので、次に開いたときは最新版になる
// ・アイコンやフォントは保存しておいた物を優先
const CACHE = 'qiz48-v5';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const WAIT = 4000;

self.addEventListener('install', e => {
  // no-store：ブラウザが 10分ほど おぼえている 古い物ではなく、いまサーバーにある物を保存する
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'no-store' })))).then(() => self.skipWaiting()));
});

// 新しい版に かわったら：前の QIZ48 の保存から フォントなどを 引っこしして、古い保存を消す（ほかの ゲームの 保存には さわらない）
async function moveOld() {
  const now = await caches.open(CACHE);
  for (const k of await caches.keys()) {
    if (k === CACHE || !k.startsWith('qiz48-')) continue;
    const old = await caches.open(k);
    for (const r of await old.keys()) if (!(await now.match(r))) await now.put(r, await old.match(r));
    await caches.delete(k);
  }
}

self.addEventListener('activate', e => {
  e.waitUntil(moveOld().catch(() => {}).then(() => self.clients.claim()));
});

const late = ms => new Promise(r => setTimeout(r, ms));

// ゲーム本体：ネットと時間切れの早いほう
function page(e) {
  let raw = null;
  const net = fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async res => {
    if (res.redirected) return Response.redirect(res.url, 302);
    raw = res;
    if (!res.ok) return null;                            // サーバーのエラー画面は保存しない
    const c = await caches.open(CACHE);
    await c.put('./index.html', res.clone());            // 最後まで読みこめたら保存
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  return Promise.race([net.catch(() => null), late(WAIT)]).then(async res => {
    if (res) return res;
    const saved = await caches.match('./index.html');
    if (saved) return saved;
    const r = await net.catch(() => null);               // 保存がない（はじめて）ときは待つ
    return r || raw || Response.error();
  });
}

// フォントの指定（CSS）：これが返ってこないとゲームが始まらないので、待つのは WAIT 秒まで
function fontCss(e) {
  const net = fetch(e.request).then(async res => {
    if (res.ok || res.type === 'opaque') { const c = await caches.open(CACHE); await c.put(e.request, res.clone()); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  return caches.match(e.request).then(hit => hit || Promise.race([net.catch(() => null), late(WAIT)])
    .then(res => res || new Response('', { headers: { 'Content-Type': 'text/css' } })));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // みんなのTOP（Firebase）の 通信は 保存しない（いつも 最新を とりに行く）
  if (/firestore\.googleapis\.com$|firebase|identitytoolkit|securetoken/.test(url.hostname)) return;

  if (req.mode === 'navigate') {
    if (/\/(index\.html)?$/.test(url.pathname)) e.respondWith(page(e));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com') { e.respondWith(fontCss(e)); return; }

  // それ以外（アイコン・フォントの本体など）：保存済み優先、なければ取りに行って保存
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
