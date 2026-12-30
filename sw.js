/* sw.js — 2 つの役目
 * 1. やねうら王 (wasm・いくつもの糸で考える) は SharedArrayBuffer を使う。それには、ページに
 *    「よその物を読み込まない」しるし (COOP/COEP) が要る。GitHub Pages はこのしるしを付けられないので、
 *    ここで返す物すべてに付ける (付けたあと 1 回だけ読み込み直す作りは app.js のいちばん下)
 * 2. ネットにつながっていれば最新を取りにいき、つながらないときだけ取っておいた物を出す
 *    (キャッシュ優先にすると「直したのに古い画面が出る」。CLAUDE.md の落とし穴の表)
 * 中身を変えたら VERSION を上げる (水匠とつようら王は ENGINE・ENGINE2 の入れ物に分けてあり、VERSION を上げても取り直さない) */
const VERSION = 'v48';
const CACHE = 'onishogi-' + VERSION;
// 水匠 (62MB) は別の入れ物に分け、アプリを直しても取り直さない (2026-12)。水匠そのものを替えたときだけ、この名前を変える
const ENGINE = 'onishogi-engine-suisho5-762';
const isEngine = (url) => /\/yaneuraou\.halfkp\.wasm$/.test(new URL(url).pathname);
// つようら王 (約 6MB) も同じ。はじめて相手にえらんで始めたときに取り、あとは手もとの物を使う。中身を替えたら名前を変える
const ENGINE2 = 'onishogi-engine-tsuyoura-11micro';
const isEngine2 = (url) => /\/tsuyoura\/engine\/(yaneuraou\.(js|wasm)|nn\.bin|progress\.bin|eval_options\.txt)$/.test(new URL(url).pathname);
const boxOf = (url) => isEngine(url) ? ENGINE : isEngine2(url) ? ENGINE2 : CACHE;
const CORE = ['./', './index.html', './styles.css', './core.js', './kifu-sheet.js', './tsume.js', './problems.js', './kit.js', './kifu.js', './review.js', './clock.js', './senkei.js', './app.js', './worker.js', './yaneuraou.halfkp.js', './yaneuraou.halfkp.worker.js', './tsuyoura/worker.js', './tsuyoura/SOURCE.txt', './tsuyoura/engine/yaneuraou-changes.patch', './tsuyoura/engine/LICENSE-GPL-3.0.txt', './tsuyoura/engine/LICENSE-eval.txt', './YANEURAOU-LICENSE.md', './manifest.json', './apple-touch-icon.png', './icon-192.png', './board.jpg', './title.webp', './piece.png', './fonts/zen-antique-j14-400-normal.woff2', './fonts/zen-antique-j19-400-normal.woff2', './fonts/zen-antique-j25-400-normal.woff2', './fonts/zen-antique-j37-400-normal.woff2', './fonts/zen-antique-j9-400-normal.woff2', './fonts/zen-antique-75-400-normal.woff2', './fonts/zen-antique-82-400-normal.woff2', './fonts/zen-antique-84-400-normal.woff2', './fonts/zen-antique-92-400-normal.woff2', './fonts/zen-antique-102-400-normal.woff2', './fonts/zen-antique-104-400-normal.woff2', './fonts/zen-antique-105-400-normal.woff2', './fonts/zen-antique-107-400-normal.woff2', './fonts/zen-antique-109-400-normal.woff2', './fonts/zen-antique-115-400-normal.woff2', './fonts/zen-antique-116-400-normal.woff2', './fonts/zen-antique-117-400-normal.woff2', './fonts/zen-antique-118-400-normal.woff2', './fonts/zen-antique-119-400-normal.woff2', './fonts/zen-antique-79-400-normal.woff2', './fonts/zen-antique-80-400-normal.woff2', './fonts/zen-antique-94-400-normal.woff2', './fonts/zen-antique-97-400-normal.woff2', './fonts/zen-antique-98-400-normal.woff2', './fonts/zen-antique-113-400-normal.woff2', './fonts/zen-antique-114-400-normal.woff2', './fonts/zen-antique-j20-400-normal.woff2', './fonts/zen-antique-j12-400-normal.woff2', './fonts/zen-antique-j29-400-normal.woff2', './fonts/zen-antique-j110-400-normal.woff2', './fonts/zen-antique-j24-400-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
// v45 までは水匠も版ごとの入れ物に入っていた。古い入れ物を消す前に移す (移せなければ、次に使うとき取り直すだけ)
async function keepEngine(olds) {
  const eng = await caches.open(ENGINE);
  if ((await eng.keys()).length) return;
  for (const k of olds) {
    const c = await caches.open(k);
    for (const req of await c.keys()) {
      if (!isEngine(req.url)) continue;
      const hit = await c.match(req);
      if (hit && hit.ok) { await eng.put(req, hit); return; }
    }
  }
}
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const olds = (await caches.keys()).filter((k) => k.startsWith('onishogi-') && k !== CACHE && k !== ENGINE && k !== ENGINE2);
    await keepEngine(olds.slice().reverse()).catch(() => {});
    await Promise.all(olds.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// しるしを付けた写しを作る (中身はそのまま)
function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    // やねうら王 (水匠5 入り 62MB) は、いちど取ったら手もとのものを使う (開くたびに取り直さない)。中身を替えたら ENGINE の名前を変える
    if (boxOf(req.url) !== CACHE) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return isolate(hit);
    }
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const copy = res.clone(); caches.open(boxOf(req.url)).then((c) => c.put(req, copy)).catch(() => {}); }
      return isolate(res);
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match('./index.html') : null);
      if (hit) return isolate(hit);
      throw err;
    }
  })());
});
