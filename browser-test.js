/*
 * ブラウザで実際に動かして確かめるテスト。
 *
 *   npm i -D playwright && npm run test:ui
 *
 * 画面まわりの不具合は node のテストでは捕まらない。ここでは本物の
 * ブラウザを立ち上げ、指の操作をそのまま再現して確かめる。
 *
 * ★ アプリを作ったら「ここにアプリごとの確認を足す」に書き足すこと。
 *   直した不具合には、かならず見張り役をここに置く。
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');

const PORT = Number(process.env.PORT || 8123);
const URL = `http://localhost:${PORT}/`;
const ROOT = __dirname;
const features = require('./browser-features.js'); // 機能ごとの確認 (ふりかえり など)
const CHROMIUM = process.env.CHROMIUM_PATH;   // 手元の Chromium を使いたいとき

let passed = 0;
let failed = 0;

function ok(condition, message) {
  if (condition) {
    passed++;
    console.log('  \x1b[32m✓\x1b[0m ' + message);
  } else {
    failed++;
    console.log('  \x1b[31m✗ FAIL\x1b[0m ' + message);
  }
}

function skip(message) {
  console.log('  \x1b[90m- とばした: ' + message + '\x1b[0m');
}

// 鬼しょうぎは、はじめて開くと sw.js が COOP/COEP のしるしを付けたあと 1 回だけ自動で読み込み直す (やねうら王のため)。
// その最中にページを調べると「Execution context was destroyed」で落ちる (GitHub Actions の速い機械で踏んだ。手もとはたまたま通った)。
// 開いたら、しるしが付いて (crossOriginIsolated) 落ち着くまで待つ
async function settle(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try {
      await page.waitForLoadState('load');
      if (await page.evaluate(() => window.crossOriginIsolated)) { await page.waitForTimeout(200); return true; }
    } catch (e) { /* 読み込み直しの最中 */ }
    await page.waitForTimeout(200);
  }
  return false;
}

function section(name) {
  console.log('\n' + name);
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      http.get(URL, (res) => { res.resume(); resolve(); })
        .on('error', () => {
          if (Date.now() - started > 10000) reject(new Error('サーバーが起動しない'));
          else setTimeout(tick, 100);
        });
    };
    tick();
  });
}

/**
 * 何かした直後に、その要素が本来の場所からどれだけずれるかを
 * 1 フレームずつ測る。「置いた瞬間に一瞬とぶ」たぐいの不具合はこれで見つかる。
 *
 * @returns {Promise<number>} 最大のずれ (px)
 */
function measureJump(page, selector, act) {
  return page.evaluate(async ({ sel, code }) => {
    const before = document.querySelector(sel).getBoundingClientRect();
    // eslint-disable-next-line no-new-func
    new Function(code)();
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector(sel);
      if (!el) { worst = Infinity; break; }
      const now = el.getBoundingClientRect();
      worst = Math.max(worst, Math.abs(now.left - before.left), Math.abs(now.top - before.top));
    }
    return Math.round(worst);
  }, { sel: selector, code: act });
}

async function run() {
  let chromium;
  let devices;
  try {
    ({ chromium, devices } = require('playwright'));
  } catch (e) {
    console.error('playwright が必要です:  npm i -D playwright');
    process.exit(1);
  }

  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], {
    stdio: 'ignore'
  });
  await waitForServer();

  const browser = await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  const errors = [];

  const kit = { browser, URL, settle, ok, section, errors };
  try {
    // ONLY=wakareme npm run test:ui のように、機能の名前を渡すとそれだけ流す (SHOTS=フォルダ で画面の絵も撮る)
    if (process.env.ONLY) {
      for (const k of process.env.ONLY.split(',')) await features[k](kit);
      section('エラー'); ok(errors.length === 0, errors.length ? '画面のエラー: ' + errors.join(' / ') : 'JS エラーなし');
      console.log(`\n${passed} 件合格 / ${failed} 件失敗`); process.exitCode = failed ? 1 : 0; return;
    }
    // ------------------------------------------------ スマホで開く
    section('スマホで開く');
    const context = await browser.newContext({ ...devices['iPhone 13'] });
    const phone = await context.newPage();
    phone.on('pageerror', (e) => errors.push('スマホ: ' + e.message));
    phone.on('console', (m) => { if (m.type() === 'error') errors.push('スマホ: ' + m.text()); });
    await phone.goto(URL, { waitUntil: 'load' }); await settle(phone);
    ok(true, 'ページが開く');

    const fit = await phone.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      title: document.title.trim(),
      painted: document.body.innerText.trim().length + document.querySelectorAll('canvas, svg, img').length
    }));
    ok(fit.wide <= 1, 'スマホ幅で横スクロールが出ない');
    ok(fit.title.length > 0, `ページの名前 (title) がある (${fit.title})`);
    ok(fit.painted > 0, '画面に何か出ている (真っ白ではない)');

    // ホーム画面から開いたとき、時計や電池の帯の下まで描く指定がそろっている
    // (無いと、画面のいちばん上が theme-color の板になる。帯そのものは実機でしか見られない)
    const bar = await phone.evaluate(() => {
      const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
      return {
        capable: meta('apple-mobile-web-app-capable'),
        style: meta('apple-mobile-web-app-status-bar-style'),
        cover: /viewport-fit=cover/.test(meta('viewport')),
        theme: meta('theme-color')
      };
    });
    ok(bar.capable === 'yes' && bar.style === 'black-translucent' && bar.cover,
      `ホーム画面から開くと帯の下まで描く指定がある (${JSON.stringify(bar)})`);
    ok(/^#[0-9a-f]{6}$/i.test(bar.theme), `帯の色 (theme-color) が決めてある (${bar.theme})`);

    // ------------------------------------------------ ここにアプリごとの確認を足す
    section('アプリの操作 (鬼しょうぎ)');
    // はじめは「対局はじめ」の札が出ている
    ok(await phone.evaluate(() => document.getElementById('startOv').classList.contains('on')), 'はじめに「対局はじめ」の札が出る');
    // 強さを選ぶ札は無い (強いAIと指したいと言われた)。あいては水匠とつようら王から (browser-features.js の aite)
    ok(await phone.locator('#segLv').count() === 0 && await phone.locator('#segEng').count() === 0, 'あいての強さを選ぶ札が無い');
    // 先手で始める
    await phone.locator('#bCfg').tap(); await phone.locator('#segSide button[data-v="0"]').tap(); await phone.locator('#cfgClose').tap();
    await phone.locator('#bStart').tap();
    await phone.waitForFunction(() => !document.getElementById('startOv').classList.contains('on'));
    // ▲7六歩: 7 筋 7 段の歩 (盤の 7 段目・左から 3 つめ) → 6 段目へ。指で触って指す
    const cellAt = (r, c) => `#board .cell[data-i="${r * 9 + c}"]`;
    // 手番の側の札が光る (どちらの番か分かりにくいと言われた)
    const turnOf = () => { const vis = (id) => getComputedStyle(document.querySelector('#' + id + ' .tag')).display !== 'none'; return { me: document.getElementById('botBar').classList.contains('turn') && vis('botBar') && !vis('topBar'), ai: document.getElementById('topBar').classList.contains('turn') && vis('topBar') && !vis('botBar') }; };
    const t0 = await phone.evaluate(turnOf);
    await phone.locator(cellAt(6, 2)).tap();
    const dests = await phone.locator('#board .cell.dest').count();
    const dcol = await phone.evaluate(() => { const rgb = (t) => t.match(/[\d.]+/g).map(Number); const d = rgb(getComputedStyle(document.querySelector('#board .cell.dest'), '::after').backgroundColor), sl = rgb(getComputedStyle(document.querySelector('#board .cell.sel')).backgroundColor); return { d, sl }; });
    ok(dcol.d[0] > dcol.d[2] + 100 && dcol.sl[0] > dcol.sl[2] + 100, `えらんだ駒と行ける所の印は赤 (あなたの色) (印 ${dcol.d.slice(0, 3)}・えらんだ所 ${dcol.sl.slice(0, 3)})`);
    await phone.locator(cellAt(5, 2)).tap();
    const t1 = await phone.evaluate(turnOf);
    const trailOf = () => { const c = document.querySelector('#board .cell.last'); if (!c) return null; const m = getComputedStyle(c).backgroundColor.match(/[\d.]+/g).map(Number); return { r: m[0], b: m[2], a: m[3] }; };
    const tr1 = await phone.evaluate(trailOf);
    ok(t0.me && !t0.ai && !t1.me && t1.ai, `手番の側の札だけに「手番」が出る (あなたの番: あなた ${t0.me}・AI ${t0.ai} / 指した直後: あなた ${t1.me}・AI ${t1.ai})`);
    await phone.waitForFunction(() => /あなたの番/.test(document.getElementById('status').textContent) && document.getElementById('kifText') !== null && document.querySelectorAll('#board .cell.last').length === 1, null, { timeout: 30000 });
    const s1 = await phone.evaluate(() => ({ st: document.getElementById('status').textContent, pawn: (document.querySelector('#board .cell[data-i="47"] .koma') || {}).textContent }));
    ok(dests === 1 && s1.pawn === '歩', `歩に触ると行き先が 1 つ出て、指すと 7 筋の歩が 1 つ進む (${s1.pawn})`);
    ok(/△/.test(s1.st) && /あなたの番/.test(s1.st), `AI が応えて、またあなたの番になる (${s1.st.trim()})`);
    const t2 = await phone.evaluate(turnOf);
    const tr2 = await phone.evaluate(trailOf);
    ok(tr1 && tr1.r > tr1.b && tr1.a >= 0.35 && tr2 && tr2.b > tr2.r && tr2.a >= 0.35, `動かした跡は、あなたが赤・水匠が青で、濃い (あなた rgb ${tr1 && tr1.r}/${tr1 && tr1.b} 濃さ ${tr1 && tr1.a}・AI ${tr2 && tr2.r}/${tr2 && tr2.b} 濃さ ${tr2 && tr2.a})`);
    ok(t2.me && !t2.ai, 'AI が指したあと、「手番」があなたに戻る');
    // 下のボタンは字だけ (漢字 1 字の飾りはやめた)。「新しく」は「投了」に替えた
    const labels = await phone.$$eval('.ctrl button', (bs) => bs.map((b) => b.textContent.trim()));
    ok(labels.join(',') === 'まった,棋譜,投了', `下のボタンは「まった・棋譜・投了」(ヒントは水匠の読みがあるので外した。${labels.join('・')})`);
    // 盤と駒は使う人がくれた絵 (board.jpg / piece.png)。読めなければ盤が真っ黒・駒が字だけになるので、無ければ落とす
    const imgs = await phone.evaluate(async () => { const ok = async (u) => { const i = new Image(); i.src = u; try { await i.decode(); return i.naturalWidth; } catch (e) { return 0; } }; return { b: await ok('board.jpg'), p: await ok('piece.png'), bg: getComputedStyle(document.getElementById('boardWrap')).backgroundImage }; });
    ok(imgs.b === 780 && imgs.p > 0 && /board\.jpg/.test(imgs.bg), `盤と駒の絵が読める (盤 ${imgs.b}px・駒 ${imgs.p}px)`);
    // 駒の字は Zen Antique (使う人が選んだ)。読めなければ明朝に戻ってしまうので、字の形が読めたかを見る
    const kf = await phone.evaluate(async () => { await document.fonts.ready; const k = document.querySelector('#board .koma'); return { fam: getComputedStyle(k).fontFamily, ok: (await document.fonts.load("40px Koma", "歩香桂銀金角飛玉王と杏圭全馬龍先後"), [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Koma').every((f) => f.status === 'loaded')) }; });
    ok(/Koma/.test(kf.fam) && kf.ok, `駒の字の書体 (Zen Antique) が読める (${kf.fam.split(',')[0]})`);
    // 顔は駒の形で、中の字は先手「先」・後手「後」(あなたは先手で始めた)
    const fc = await phone.evaluate(() => ({ you: document.querySelector('.face.you').textContent, ai: document.querySelector('.face.oni').textContent }));
    ok(fc.you === '先' && fc.ai === '後', `顔の駒の字が手番どおり (あなた ${fc.you} / AI ${fc.ai})`);
    // あなたの色は赤・水匠は青: 顔の駒 (2026-12 使う人に頼まれた。前は逆)
    const blue = await phone.evaluate(() => { const rgb = (t) => (t.match(/rgb\(([^)]+)\)/) || [, '0,0,0'])[1].split(',').map(Number); const f = rgb(getComputedStyle(document.querySelector('.face.you'), '::before').backgroundImage); return { b: f[2], r: f[0] }; });
    ok(blue.r > blue.b + 60, `あなたの顔の駒は赤 (r ${blue.r} / b ${blue.b})`);
    // 持ち駒の数の札: 自分の側は右上、AI の側は右下。駒に隠れず、いちばん上に見えている
    const badge = await phone.evaluate(() => { const put = (id, up) => { document.getElementById(id).insertAdjacentHTML('beforeend', '<div class="hk" data-test="1"><div class="koma' + (up ? ' up' : '') + '"><span>歩</span></div><div class="cnt">2</div></div>'); const hk = document.querySelector('#' + id + ' [data-test]'), c = hk.querySelector('.cnt').getBoundingClientRect(), k = hk.querySelector('.koma').getBoundingClientRect(); const top = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2); const v = { onTop: top && top.classList.contains('cnt'), upper: c.top < k.top + k.height / 2 }; hk.remove(); return v; };
      return { me: put('handBot', false), ai: put('handTop', true) }; });
    ok(badge.me.onTop && badge.me.upper && badge.ai.onTop && !badge.ai.upper, `持ち駒の数の札が見える (自分は右上 ${badge.me.onTop}/${badge.me.upper}・AI は右下 ${badge.ai.onTop}/${!badge.ai.upper})`);
    // 王手の大きな字は出さない (品がないと言われた)
    ok(await phone.locator('#oute').count() === 0, '王手の大きな字の札が無い');
    // 投了: 確かめの札 →「つづける」なら何も起きない →「投了する」で負けの札、棋譜の最後が投了、ボタンは「もう一局」
    await phone.locator('#bResign').tap();
    const asked = await phone.evaluate(() => document.getElementById('resignOv').classList.contains('on'));
    await phone.locator('#bResignNo').tap();
    const kept = await phone.evaluate(() => !document.getElementById('resignOv').classList.contains('on') && document.getElementById('bResign').textContent.trim() === '投了' && !document.getElementById('endOv').classList.contains('on'));
    await phone.locator('#bResign').tap();
    await phone.locator('#bResignYes').tap();
    // 終わっても札で盤を隠さない: 盤の下に結果の帯が出て、札は「結果を見る」で開く (最後の手を見る余韻のため。使う人に頼まれた)
    await phone.waitForFunction(() => !document.getElementById('endBar').hidden, null, { timeout: 5000 });
    await phone.waitForTimeout(1200);
    const eb = await phone.evaluate(() => { const b = document.getElementById('endBar').getBoundingClientRect(), bd = document.getElementById('board').getBoundingClientRect();
      return { ov: document.getElementById('endOv').classList.contains('on'), t: document.getElementById('ebT').textContent, below: b.top >= bd.bottom - 1, cls: document.getElementById('endBar').className }; });
    ok(!eb.ov && /負け/.test(eb.t) && eb.below && eb.cls === 'lose', `終わっても 1 秒たって札は出ず、盤の下に結果の帯 (${eb.t})。盤は隠れない`);
    await phone.locator('#bEndOpen').tap();
    await phone.waitForFunction(() => document.getElementById('endOv').classList.contains('on'), null, { timeout: 5000 });
    const rs = await phone.evaluate(() => ({ t: document.getElementById('endT').textContent, p: document.getElementById('endP').textContent, b: document.getElementById('bResign').textContent.trim(), ic: !!document.querySelector('#bResign svg') }));
    ok(asked && kept && /負け/.test(rs.t) && /投了/.test(rs.p) && rs.b === 'もう一局' && rs.ic, `投了は確かめてから。投了すると負けの札が出て、ボタンは「もう一局」になる (${rs.t} ${rs.p} / ${rs.b})`);
    // 終わると形勢グラフが出る (AI が読んだ評価 + 終わった局面の点)。線が引けていて、最後は負けなので 0%
    const eg = await phone.evaluate(() => { const w = document.querySelector('#endGraph .eg-wrap'); if (!w) return null; const pts = JSON.parse(w.dataset.pts); return { line: (w.querySelector('.eg-line').getAttribute('d') || '').split('L').length, last: pts[pts.length - 1].pc, n: pts.length }; });
    ok(eg && eg.line >= 2 && eg.last === 0, `対局が終わると形勢グラフが出る (点 ${eg && eg.n}・最後 ${eg && eg.last}%)`);
    // 終わったら棋譜を保存するか聞く → 保存すると「保存した棋譜」に入り、開くと棋譜が出る・消せる
    const asks = await phone.evaluate(() => /保存しますか/.test(document.getElementById('saveQ').textContent) && !document.getElementById('bSave').disabled);
    await phone.locator('#bSave').tap();
    const saved = await phone.evaluate(() => { const a = JSON.parse(localStorage.getItem('onishogi_kifs') || '[]'); return { n: a.length, kif: a[0] && /投了/.test(a[0].kif), dis: document.getElementById('bSave').disabled }; });
    ok(asks && saved.n === 1 && saved.kif && saved.dis, `終わると棋譜を保存するか聞き、保存できる (${saved.n} 局・2 度は押せない ${saved.dis})`);
    await phone.locator('#bEndClose').tap();
    await phone.locator('#bResign').tap();
    ok(await phone.evaluate(() => document.getElementById('startOv').classList.contains('on')), '終わったあと「もう一局」を押すと、はじめの札が出る');
    await phone.locator('#startTabs button[data-tab="kifu"]').tap(); await phone.locator('#bRecs').tap();
    const rows = await phone.locator('#recList .rec').count();
    await phone.locator('#recList .recopen').first().tap();
    const opened = await phone.evaluate(() => document.getElementById('kifOv').classList.contains('on') && /投了/.test(document.getElementById('kifText').value) && !!document.querySelector('#kifGraph .eg-line'));
    // 印刷用の画像 (A4): 保存した棋譜から作れる。A4 の比で、指し手が描かれていて、長押しで保存できる (全体の長押しを止めている指定を画像だけ外す)
    await phone.locator('#bPrint').tap();
    const pr = await phone.waitForFunction(() => { const im = document.querySelector('#printBox img'); return im && im.complete && im.naturalWidth > 0 && document.getElementById('printOv').classList.contains('on'); }, null, { timeout: 10000 }).then(() => true).catch(() => false);
    const prInfo = await phone.evaluate(async () => {
      const im = document.querySelector('#printBox img'), c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, Math.round(c.height * 0.5)).data; let dark = 0;
      for (let i = 0; i < d.length; i += 16) if (d[i] + d[i + 1] + d[i + 2] < 200) dark++;
      // -webkit-touch-callout は chromium が読まずに捨てるので、styles.css の字面で見る
      const css = await (await fetch('styles.css')).text();
      const o = document.getElementById('printOv').getBoundingClientRect(), r = document.querySelector('#printOv .card').getBoundingClientRect();
      return { w: im.naturalWidth, h: im.naturalHeight, dark, callout: /#printBox img\{[^}]*-webkit-touch-callout:default/.test(css), inside: r.top >= o.top && r.bottom <= o.bottom };
    });
    ok(pr && Math.abs(prInfo.h / prInfo.w - 297 / 210) < 0.01 && prInfo.w >= 1400 && prInfo.dark > 500 && prInfo.callout && prInfo.inside,
      `「印刷用の画像にする」で A4 の棋譜の画像ができる (${prInfo.w}x${prInfo.h}・字の点 ${prInfo.dark}・長押しで保存 ${prInfo.callout}・札が画面の中 ${prInfo.inside})`);
    await phone.locator('#bPrintClose').tap();
    await phone.locator('#bKifClose').tap();
    phone.once('dialog', (d) => d.accept());
    await phone.locator('#recList .recdel').first().tap();
    const left = await phone.evaluate(() => ({ rows: document.querySelectorAll('#recList .rec').length, n: JSON.parse(localStorage.getItem('onishogi_kifs') || '[]').length }));
    ok(rows === 1 && opened && left.rows === 0 && left.n === 0, `「保存した棋譜」に並び、押すと棋譜が開き、消せる (並び ${rows}・開く ${opened}・消したあと ${left.n})`);
    await phone.locator('#bRecClose').tap();
    // やねうら王: GitHub Pages は COOP/COEP を付けられないので、sw.js が付けて 1 回だけ読み込み直す。そのあと やねうら王 が指す
    {
      const yctx = await browser.newContext({ viewport: { width: 430, height: 932 } });
      const yp = await yctx.newPage();
      yp.on('pageerror', (e) => errors.push('やねうら王: ' + e.message));
      await yp.goto(URL, { waitUntil: 'load' }); await settle(yp);
      await yp.waitForFunction(() => window.crossOriginIsolated, null, { timeout: 15000 }).catch(() => {});
      const iso = await yp.evaluate(() => window.crossOriginIsolated && typeof SharedArrayBuffer === 'function');
      ok(iso, 'サービスワーカーのおかげで、やねうら王に要るしくみ (SharedArrayBuffer) が使える');
      // 画面に収まる (対象の iPhone 16 Plus 430x932 で): 安全域 (上 59・下 34) を足しても、いちばん下のボタンが画面の中
      const fitSafe = await yp.evaluate(() => { document.body.style.paddingTop = '61px'; document.body.style.paddingBottom = '22px';
      const r = document.getElementById('bResign').getBoundingClientRect(), b = document.getElementById('boardWrap').getBoundingClientRect(); const v = { bottom: Math.round(r.bottom), H: innerHeight - 22, board: Math.round(b.width) };
      document.body.style.paddingTop = ''; document.body.style.paddingBottom = ''; return v; });
      ok(fitSafe.bottom <= fitSafe.H, `上下の安全域を足しても、ボタンが画面に収まり、下から 22pt は空ける (ホームに戻るしぐさとぶつからないように。いちばん下 ${fitSafe.bottom} / 画面 ${fitSafe.H}・盤の幅 ${fitSafe.board})`);
      await yp.click('#bCfg'); await yp.click('#segSide button[data-v="1"]'); await yp.click('#cfgClose');
      await yp.click('#bStart');
      const got = await yp.waitForFunction(() => document.querySelectorAll('#board .cell.last').length > 0 && /読み \d+手/.test(document.getElementById('study').innerText), null, { timeout: 60000 }).then(() => true).catch(() => false);
      const head = await yp.evaluate(() => (document.querySelector('#study .st-head') || {}).innerText || '');
      ok(got, `後手を選ぶと、やねうら王が先に 1 手指す (${head.replace(/\s+/g, ' ').trim()})`);
      ok(!/あなたから見て/.test(await yp.evaluate(() => document.getElementById('app').innerText)), '評価の横に「あなたから見て」の字が無い (ノイズと言われた)');
      const eid = await yp.evaluate(() => window.__app.engineId());
      ok(/^Suisho5\+YaneuraOu/.test(eid), `あいては水匠5 入りのやねうら王 (名乗り ${eid}。前は水匠ペティットの KP256)`);
      // はじめの札に書いた版が、エンジンの名乗りと合っている (エンジンを替えたら書き直すのを忘れないように)
      const cr = await yp.evaluate(() => document.querySelector('#startOv .credit').textContent);
      const ver = (eid.match(/ (\d+)\.(\d+) /) || []).slice(1).join('.');
      ok(ver && cr.includes('V' + ver) && cr.includes('水匠5'), `はじめの札の版がエンジンと合っている (札「${cr}」・名乗り ${ver})`);
      const nm = await yp.evaluate(() => ({ n: document.getElementById('aiName').textContent, app: document.getElementById('app').innerText }));
      ok(nm.n === '水匠' && !/やねうら王/.test(nm.app), `鬼で対局すると、あいては「水匠」とだけ出る (やねうら王の字はタイトルの札だけ。名前 ${nm.n})`);
      // 研究パネル: あなたの番のあいだ、水匠が候補手を 3 つ読む (MultiPV)。それぞれに評価と、その先の読み筋
      const c3 = await yp.waitForFunction(() => document.querySelectorAll('#study .cand').length === 3, null, { timeout: 60000 }).then(() => true).catch(() => false);
      await yp.waitForTimeout(1500);
      const cands = await yp.$$eval('#study .cand', (bs) => bs.map((b) => ({ mv: b.querySelector('.mv').textContent, cv: b.querySelector('.cv').textContent, pv: b.querySelector('.cpv').textContent })));
      const distinct = new Set(cands.map((c) => c.mv)).size;
      ok(c3 && distinct === 3 && cands.every((c) => /^△/.test(c.mv) && /^[+−±]\d+|詰/.test(c.cv) && (c.pv.match(/[▲△]/g) || []).length >= 4),
        `あなたの番に、水匠の候補手が 3 つ並ぶ (ちがう手・評価つき・先の読み筋 4 手以上。${cands.map((c) => c.mv + c.cv).join(' / ')})`);
      const sd = await yp.evaluate(() => { const e = document.getElementById('study'); document.body.style.paddingTop = '61px'; document.body.style.paddingBottom = '22px';
        const v = { rowH: Math.round(document.querySelector('#study .cand').getBoundingClientRect().height), t: e.innerText, bottom: Math.round(document.getElementById('bResign').getBoundingClientRect().bottom), H: innerHeight - 22 };
        document.body.style.paddingTop = ''; document.body.style.paddingBottom = ''; return v; });
      ok(sd.rowH >= 44, `候補手の行は、空いた高さを使って大きく出る (1 行 ${sd.rowH}pt。前は 32pt)`);
      ok(/あなた\s*\d+%/.test(sd.t) && /\d+%\s*水匠/.test(sd.t) && sd.bottom <= sd.H, `形勢 (見込みの % つき) が出て、下のボタンは安全域の上に収まる (ボタンの下 ${sd.bottom} / ${sd.H})`);
      // 候補を押すと、盤の上で読み筋を 1 手ずつ再生する。再生中は指せず、もどると元の盤
      const before = await yp.evaluate(() => [...document.querySelectorAll('#board .cell')].map((c) => c.textContent + (c.querySelector('.up') ? 'v' : '')).join(','));
      // 押す直前に、押す行の手を読む (候補の順位は読みが深まると入れかわる。1.5 秒前に読んだ並びと比べると、まれに落ちた)
      const mvAtTap = await yp.evaluate(() => { const b = document.querySelector('#study .cand[data-k="1"]'); const t = b.querySelector('.mv').textContent; b.click(); return t; });
      const pv1 = await yp.evaluate(() => ({ bar: !document.getElementById('pvBar').hidden, ctrl: getComputedStyle(document.querySelector('.ctrl')).display, cnt: document.getElementById('pvCount').textContent, mv: document.getElementById('pvMove').textContent, b: [...document.querySelectorAll('#board .cell')].map((c) => c.textContent + (c.querySelector('.up') ? 'v' : '')).join(','), pv: document.body.classList.contains('pv') }));
      await yp.click('#pvNext'); await yp.click('#board .cell[data-i="40"]');
      const pv3 = await yp.evaluate(() => document.getElementById('pvCount').textContent);
      ok(pv1.bar && pv1.pv && pv1.ctrl === 'none' && /^1 \//.test(pv1.cnt) && pv1.mv === mvAtTap && pv1.b !== before && /^3 \//.test(pv3),
        `候補を押すと、その手を盤で指して見せる。▶ と盤を押すと 1 手ずつすすむ (${pv1.mv} ${pv1.cnt} → ${pv3})`);
      await yp.click('#pvClose');
      const back = await yp.evaluate(() => ({ b: [...document.querySelectorAll('#board .cell')].map((c) => c.textContent + (c.querySelector('.up') ? 'v' : '')).join(','), bar: document.getElementById('pvBar').hidden, ctrl: getComputedStyle(document.querySelector('.ctrl')).display, st: document.getElementById('status').textContent }));
      ok(back.b === before && back.bar && back.ctrl !== 'none' && /あなたの番/.test(back.st), '「もどる」で実際の局面にもどり、下のボタンも戻る');
      // かくす: 対局に集中したいとき候補手を隠せる。開き直しても覚えている
      await yp.click('#study .st-eye');
      const hid = await yp.evaluate(() => ({ n: document.querySelectorAll('#study .cand').length, r: !!document.querySelector('#study .st-reveal'), ls: localStorage.getItem('onishogi_hidecand') }));
      await yp.click('#study .st-reveal');
      const shown = await yp.evaluate(() => document.querySelectorAll('#study .cand').length);
      ok(hid.n === 0 && hid.r && hid.ls === '1' && shown === 3, `「候補をかくす」で候補手を隠せて、押すとまた見える (隠す ${hid.n}・見せる ${shown})`);
      // 指すと、候補手の読みは止まり、水匠が応える。高さは変わらない (下のボタンが動かない)
      const y0 = await yp.evaluate(() => Math.round(document.querySelector('.ctrl').getBoundingClientRect().top));
      const best = cands[0].mv;
      await yp.click('#board .cell[data-i="60"]'); await yp.click('#board .cell[data-i="51"]');
      await yp.waitForTimeout(300);
      const mid = await yp.evaluate(() => ({ ph: /考えています/.test(document.getElementById('study').innerText), y: Math.round(document.querySelector('.ctrl').getBoundingClientRect().top) }));
      const again = await yp.waitForFunction(() => document.querySelectorAll('#study .cand').length === 3 && !!document.querySelector('#status .gr'), null, { timeout: 60000 }).then(() => true).catch(() => false);
      const after = await yp.evaluate(() => ({ g: (document.querySelector('#status .gr') || {}).innerText || '', y: Math.round(document.querySelector('.ctrl').getBoundingClientRect().top), n: document.querySelectorAll('#board .cell.last').length }));
      ok(mid.ph && again && /△７四歩は/.test(after.g) && mid.y === y0 && after.y === y0,
        `指すと水匠が考え、応えたあと、あなたの手の良し悪しと新しい候補手が出る。下のボタンは動かない (${after.g.replace(/\s+/g, ' ')} / 最善は ${best} / ボタンの上 ${y0}→${mid.y}→${after.y})`);
      await yctx.close();
    }

    for (const k of Object.keys(features)) await features[k](kit);

    // ------------------------------------------------ 詰将棋 (盤面を自分で作って、水匠を玉方にして解く)
    section('詰将棋');
    {
      {
        // はじめの札: 題字は「VS水匠」、対局 / 詰将棋 のタブ (使う人がくれた見本に合わせた)
        const sctx = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });
        const sp = await sctx.newPage(); await sp.goto(URL, { waitUntil: 'load' }); await settle(sp);
        const h = () => sp.evaluate(() => ({ t: document.title, h1: document.querySelector('#startOv h1').textContent, app: document.querySelector('meta[name=apple-mobile-web-app-title]').content,
          game: !document.getElementById('tabGame').hidden, ts: !document.getElementById('tabTsume').hidden, acc: !!document.getElementById('tsAcc'), tabH: Math.round(document.querySelector('#startTabs button').getBoundingClientRect().height), card: Math.round(document.getElementById('startCard').getBoundingClientRect().top) }));
        const a = await h(); await sp.locator('#startTabs button[data-tab="tsume"]').tap(); const b = await h();
        await sp.reload(); await settle(sp); const c = await h();
        await sp.locator('#startTabs button[data-tab="game"]').tap();
        ok(a.t === 'VS水匠' && a.h1 === 'VS水匠' && a.app === 'VS水匠' && a.game && !a.ts && !a.acc && a.tabH >= 50 && !b.game && b.ts && Math.abs(b.card - a.card) <= 2 && c.ts,
          `はじめの札は「VS水匠」。対局 / 詰将棋のタブで切りかわり、札の位置は動かず、えらんだタブを覚える。対局のタブの下に詰将棋のボタンは無い (タブの高さ ${a.tabH}・札の上 ${a.card}→${b.card})`);
        // えらんだタブは白地に その色の字 (対局 赤・詰将棋 青)。下の区画のふちも同じ色。区画の高さはそろえる
        // (前は赤・青でぬりつぶしていて「色味がきつい」と言われた)
        const tc = await sp.evaluate(() => { const g = (q, k) => getComputedStyle(document.querySelector(q))[k];
          return { tab: g('#startTabs button.on', 'color'), bg: g('#startTabs button.on', 'backgroundColor'), seg: g('#segSide button.on', 'backgroundColor'), segOff: g('#segSide button:not(.on)', 'backgroundColor'), edge: g('#tabGame', 'borderTopColor'),
            h: Math.round(document.getElementById('startCard').getBoundingClientRect().height) }; });
        await sp.locator('#startTabs button[data-tab="tsume"]').tap();
        const tc2 = await sp.evaluate(() => ({ tab: getComputedStyle(document.querySelector('#startTabs button.on')).color, bg: getComputedStyle(document.querySelector('#startTabs button.on')).backgroundColor, edge: getComputedStyle(document.querySelector('#tabTsume')).borderTopColor, h: Math.round(document.getElementById('startCard').getBoundingClientRect().height) }));
        await sp.locator('#startTabs button[data-tab="game"]').tap();
        ok(tc.tab === 'rgb(200, 57, 44)' && tc.bg === 'rgb(255, 255, 255)' && tc.edge === tc.tab && tc.bg !== tc.seg && tc.bg !== tc.segOff && tc2.tab === 'rgb(42, 91, 191)' && tc2.bg === 'rgb(255, 255, 255)' && tc2.edge === tc2.tab && Math.abs(tc.h - tc2.h) <= 1,
          `えらんだタブは白地にその色の字 (対局 ${tc.tab}・詰将棋 ${tc2.tab})、下の区画のふちと同じ色。先手/後手 のボタン (${tc.seg}) とちがう。札の高さ ${tc.h}/${tc2.h}`);
        // はじめの画面は使う人がくれた絵 (水のガラスの駒) を敷き、タブと区画は駒の「匠」の字 (上から 約 600pt) より下に置く。実機の安全域 (上 59・下 34) を差し込んでも見る
        const bg = await sp.evaluate(async () => { const ov = document.getElementById('startOv'), c = document.getElementById('startCard');
          const top = () => Math.round(document.getElementById('startTabs').getBoundingClientRect().top), bot = () => Math.round(document.querySelector('.tabp:not([hidden])').getBoundingClientRect().bottom);
          const a = { img: getComputedStyle(ov).backgroundImage, t: top(), b: bot() };
          c.style.setProperty('padding-top', '93px', 'important'); c.style.setProperty('padding-bottom', '36px', 'important');
          a.t2 = top(); a.b2 = bot(); c.style.removeProperty('padding-top'); c.style.removeProperty('padding-bottom');
          const im = new Image(); im.src = 'title.webp'; await im.decode().catch(() => {}); a.w = im.naturalWidth; a.h = im.naturalHeight; return a; });
        ok(/title\.webp/.test(bg.img) && bg.w === 1290 && bg.h === 2796 && bg.t >= 600 && bg.t2 >= 600 && bg.b2 <= 932 - 34,
          `はじめの画面に絵 (title.webp ${bg.w}x${bg.h}) を敷き、タブは駒の字の下 (上 ${bg.t}・安全域を入れて ${bg.t2})、区画は画面の中 (下 ${bg.b2})`);
        // 区画の字 (タブ・ボタン・説明) も Zen Antique (StartUI)。「字が貧相」と言われた
        const uf = await sp.evaluate(async () => { await document.fonts.ready; const b = document.getElementById('bStart');
          await document.fonts.load('20px StartUI', b.textContent); return { fam: getComputedStyle(b).fontFamily, ok: document.fonts.check('20px StartUI', b.textContent) }; });
        ok(/^"?StartUI/.test(uf.fam) && uf.ok, `区画のボタンの字は Zen Antique (StartUI) で読みこまれる (${uf.fam})`);
        // はじめの画面の動き: 光・泡・星の層は押すのをじゃましない (pointer-events none)。動きを減らす設定では出さない
        const fx = await sp.evaluate(() => { const t = document.querySelector('#startOv .tfx'); return { pe: getComputedStyle(t).pointerEvents, spk: t.querySelectorAll('.spk').length, bub: t.querySelectorAll('.bub').length,
          an: getComputedStyle(t.querySelector('.bub')).animationName, z: +getComputedStyle(document.getElementById('startCard')).zIndex }; });
        await sp.emulateMedia({ reducedMotion: 'reduce' });
        const fxr = await sp.evaluate(() => getComputedStyle(document.querySelector('#startOv .tfx')).display);
        await sp.emulateMedia({ reducedMotion: 'no-preference' });
        ok(fx.pe === 'none' && fx.spk === 7 && fx.bub >= 10 && fx.an === 'tBub' && fx.z >= 1 && fxr === 'none',
          `はじめの画面の動き (星 ${fx.spk}・泡 ${fx.bub}) は押すのをじゃませず、動きを減らす設定では消える (${fxr})`);
        // 題字の書体は Zen Antique (使う人が選んだ)。4 字とも同じ書体の woff2 が読みこまれている
        const tf = await sp.evaluate(async () => { await document.fonts.load('44px VSTitle', 'VS水匠'); await document.fonts.ready;
          return { fam: getComputedStyle(document.querySelector('#startOv h1')).fontFamily, n: [...document.fonts].filter(f => f.family.replace(/["']/g, '') === 'VSTitle' && f.status === 'loaded').length }; });
        ok(/^"?VSTitle/.test(tf.fam) && tf.n === 3, `題字は Zen Antique (VSTitle) で、V・S / 水 / 匠 の 3 つの woff2 が読みこまれる (${tf.fam}・${tf.n})`);
        // 色: あなたは赤、水匠は青 (使う人に頼まれた)
        const col = await sp.evaluate(() => { const c = (sel) => getComputedStyle(document.querySelector(sel), '::before').backgroundImage; return { you: c('.face.you'), ai: c('.face.oni') }; });
        ok(/232, 80, 63/.test(col.you) && /79, 142, 240/.test(col.ai), `顔の色: あなたは赤・水匠は青`);
        // 詰将棋の問題 (使う人に頼まれた「3・5・7・9手詰くらいの問題を出してほしい」): 手数をえらんで「詰将棋を解く」でその手数の問題。
        // 攻め方は王手だけ指せる。メニューの「つぎの問題」で同じ手数の別の問題。えらんだ手数は覚える
        await sp.goto(URL, { waitUntil: 'load' }); await settle(sp);
        await sp.locator('#startTabs button[data-tab="tsume"]').tap();
        await sp.locator('#segTsN button[data-v="9"]').tap();
        const qn = await sp.evaluate(() => ({ n3: TSQ[3].length, n9: TSQ[9].length, segs: [...document.querySelectorAll('#segTsN button')].map(b => b.dataset.v).join(',') }));
        await sp.locator('#bTsQ').tap(); await sp.waitForTimeout(300);
        const q1 = await sp.evaluate(() => { const t = window.__app.tsume(); return { q: t.st && t.st.q, n: t.st && t.st.n, start: document.getElementById('startOv').classList.contains('on'), legal: t.legal.length, status: t.status }; });
        await sp.locator('#bResign').tap(); const nx = await sp.evaluate(() => !document.getElementById('tsNext').hidden);
        await sp.locator('#tsNext').tap(); await sp.waitForTimeout(300);
        const q2 = await sp.evaluate(() => { const t = window.__app.tsume(); return { q: t.st && t.st.q, n: t.st && t.st.n }; });
        await sp.reload(); await settle(sp); await sp.locator('#startTabs button[data-tab="tsume"]').tap();
        const lv = await sp.evaluate(() => document.querySelector('#segTsN button.on') && document.querySelector('#segTsN button.on').dataset.v);
        ok(qn.segs === '3,9' && qn.n3 >= 20 && qn.n9 >= 60 && q1.q && q1.q.lv === 9 && q1.n === 9 && !q1.start && q1.legal > 0 && nx && q2.q && q2.q.lv === 9 && q2.q.i !== q1.q.i && lv === '9',
          `手数は 3手詰・9手詰の 2 つ。「9手詰」をえらんで「詰将棋を解く」で 9手詰の問題が出て、「つぎの問題」で別の問題になる。手数は覚える (問題の数 3手 ${qn.n3}・9手 ${qn.n9}。${q1.status})`);
        await sctx.close();
      }
      const tctx = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });
      const tp = await tctx.newPage();
      tp.on('pageerror', (e) => errors.push('詰将棋: ' + e.message));
      await tp.goto(URL, { waitUntil: 'load' }); await settle(tp);
      await tp.evaluate(() => localStorage.setItem('onishogi', '{"keep":1}')); // 指しかけの対局 (詰将棋で上書きしないか見る)
      const cell = (i) => tp.locator('#board .cell').nth(i);
      const T = () => tp.evaluate(() => window.__app.tsume());
      await tp.locator('#startTabs button[data-tab="tsume"]').tap(); // 詰将棋のボタンは詰将棋のタブの中
      await tp.locator('#bTsMake').tap();
      const ed = await tp.evaluate(() => ({ edit: document.body.classList.contains('edit'), ctrl: getComputedStyle(document.querySelector('.ctrl')).display, panel: !document.getElementById('editPanel').hidden, sf: window.__app.tsume().sfen }));
      ok(ed.edit && ed.ctrl === 'none' && ed.panel && /^4k4\//.test(ed.sf), `「詰将棋をつくる」で盤面づくりになる (玉方の玉 5一 だけ。${ed.sf})`);
      // 駒をえらんでマスを押すと置ける。もう一度押すと 玉方 → 成り → … と回る
      await tp.locator('#edPal button[data-t="4"]').tap(); await cell(40).tap();
      const s1 = (await T()).sfen; await cell(40).tap(); const selOn = await tp.evaluate(() => document.querySelectorAll('#board .cell.sel').length);
      await cell(40).tap(); const s2 = (await T()).sfen; await cell(40).tap(); const s3 = (await T()).sfen;
      ok(selOn === 1 && /\/4S4\//.test(s1) && /\/4s4\//.test(s2) && /\/4\+S4\//.test(s3), `銀を置いて押すとえらばれ、もう一度押すと 攻め方 → 玉方 → 成銀 (${[s1, s2, s3].map((s) => s.split('/')[4]).join(' → ')})`);
      // えらんだ駒は、空いたマスを押すとそこへ動く
      await cell(41).tap();
      const mv = await tp.evaluate(() => ({ sf: window.__app.tsume().sfen, sel: document.querySelectorAll('#board .cell.sel').length }));
      ok(mv.sf.split('/')[4] === '5+S3' && mv.sel === 0, `盤の駒を押してから別のマスを押すと、そこへ動く (五段目 ${mv.sf.split('/')[4]})`);
      await tp.locator('#edPal button[data-t="-1"]').tap(); await cell(41).tap();
      // 二歩は置けない
      await tp.locator('#edPal button[data-t="1"]').tap(); await cell(6 * 9 + 2).tap(); await cell(5 * 9 + 2).tap();
      const nifu = await tp.evaluate(() => ({ sf: window.__app.tsume().sfen, t: document.getElementById('toast').textContent }));
      ok((nifu.sf.split(' ')[0].match(/P/g) || []).length === 1 && /二歩/.test(nifu.t), `二歩になる所には置けない (${nifu.t})`);
      // 「攻め方 / 玉方」の切りかえ: 玉方にすると同じ筋に玉方の歩を置ける (使う人が二歩で止められた)
      await tp.locator('#edSide').tap(); await cell(5 * 9 + 2).tap();
      const gs = await tp.evaluate(() => ({ sf: window.__app.tsume().sfen, lb: document.getElementById('edSide').textContent, rot: getComputedStyle(document.querySelector('#edPal button[data-t="1"]')).transform }));
      await tp.locator('#edSide').tap();
      const back = await tp.evaluate(() => document.getElementById('edSide').textContent);
      ok(/玉方/.test(gs.lb) && gs.sf.split('/')[5] === '2p6' && gs.sf.split('/')[6] === '2P6' && gs.rot !== 'none' && /攻め方/.test(back),
        `「攻め方 / 玉方」を切りかえると、玉方の駒を置ける (六段目 ${gs.sf.split('/')[5]}・駒の列は逆さ)`);
      await tp.locator('#edPal button[data-t="-1"]').tap(); await cell(5 * 9 + 2).tap(); await tp.locator('#edPal button[data-t="-1"]').tap();
      // 持ち駒 (使う人に頼まれた): 駒をえらんでから自分の駒台を押すと持ち駒になる。持ち駒を押してマスを押すと盤へ。玉方の駒台を押すと盤から外す
      const hand = () => T().then((t) => t.sfen.split(' ')[2]);
      await tp.locator('#edPal button[data-t="5"]').tap();
      const drop = await tp.evaluate(() => document.getElementById('botBar').classList.contains('drop'));
      await tp.locator('#botBar').tap(); await tp.locator('#botBar').tap(); const h1 = await hand();
      await tp.locator('#edPal button[data-t="5"]').tap();
      await tp.locator('#edPal button[data-t="4"]').tap(); await cell(40).tap(); await tp.locator('#edPal button[data-t="4"]').tap();
      await cell(40).tap(); await tp.locator('#botBar').tap(); const h2 = await hand(), b2 = (await T()).sfen.split('/')[4];
      await tp.locator('#handBot .hk[data-t="5"]').tap(); await cell(41).tap(); const h3 = await hand(), b3 = (await T()).sfen.split('/')[4];
      await cell(41).tap(); await tp.locator('#topBar').tap(); const b4 = (await T()).sfen.split('/')[4];
      await tp.locator('#edPal button[data-t="-1"]').tap(); await tp.locator('#handBot .hk[data-t="4"]').tap(); await tp.locator('#edPal button[data-t="-1"]').tap();
      const hd = (await T()).sfen;
      ok(drop && /^2G/.test(h1) && /^2GS/.test(h2) && b2 === '9' && /^GS/.test(h3) && b3 === '5G3' && b4 === '9' && / b G2r2b3g4s4n4l17p 1$/.test(hd),
        `駒をえらんで駒台を押すと持ち駒、持ち駒を押してマスを押すと盤へ、玉方の駒台で盤から外す (${[h1, h2, h3, hd.split(' ')[2]].join(' → ')})`);
      const noWin = await tp.evaluate(() => !document.querySelector('#edHand,.ed-hand'));
      ok(noWin, '「あなたの持ち駒」の欄は無い');
      // 盤面づくりの画面が、安全域を足しても収まる
      const fitE = await tp.evaluate(() => { document.body.style.paddingTop = '61px'; document.body.style.paddingBottom = '22px';
        const v = { b: Math.round(document.getElementById('edGo').getBoundingClientRect().bottom), h: Math.round(document.getElementById('edPal').getBoundingClientRect().bottom), H: innerHeight - 22 };
        document.body.style.paddingTop = ''; document.body.style.paddingBottom = ''; return v; });
      ok(fitE.b <= fitE.H && fitE.h < fitE.b, `盤面づくりのボタンが安全域の上に収まる (はじめる の下 ${fitE.b} / ${fitE.H})`);
      // 5 手詰 (水匠で確かめた): 調べると「詰みあり 5手」
      const P5 = '5Rg1k/9/9/9/9/9/9/9/9 b R2b3g4s4n4l18p 1';
      await tp.evaluate((s) => window.__app.edSet(s), P5);
      // 主役は「詰チェック」と「解いてみる」: 大きく並べ、盤のすぐ下に置く。メニュー・保存・全部消すは小さく、全部消すは赤で見分ける
      const lay = await tp.evaluate(() => { const R = (id) => document.getElementById(id).getBoundingClientRect(), cs = (id) => getComputedStyle(document.getElementById(id));
        return { ch: Math.round(R('edCheck').height), gh: Math.round(R('edGo').height), bh: Math.round(R('edBack').height), gap: Math.round(R('edCheck').top - document.getElementById('edMsg').getBoundingClientRect().bottom),
          back: cs('edBack').color, clr: cs('edClear').color, chkBg: cs('edCheck').backgroundImage, goBg: cs('edGo').backgroundImage }; });
      ok(lay.ch >= 56 && lay.gh >= 56 && lay.bh <= 40 && lay.gap <= 16 && lay.back !== lay.clr && lay.chkBg !== lay.goBg,
        `詰チェックと解いてみるは大きく (${lay.ch}/${lay.gh}pt)、盤の下の説明のすぐ下 (すき間 ${lay.gap}pt)。メニュー・保存・全部消すは小さく (${lay.bh}pt)、全部消すは色がちがう`);
      await tp.locator('#edCheck').tap();
      const solved = await tp.waitForFunction(() => !document.getElementById('edSol').hidden || document.querySelector('#edMsg:not([hidden]) .ng'), null, { timeout: 240000 }).then(() => true).catch(() => false);
      const msg = await tp.locator('#editPanel').innerText();
      ok(solved && /詰みあり 5手/.test(msg) && /王手の連続で読みました/.test(msg), `「詰チェック」で王手の連続の詰みを読む (${msg.replace(/\s+/g, ' ')})`);
      // 詰チェックの手順を ◀ ▶ で追える。盤を押しても 1 手すすむ。⏮ で問題の局面にもどる
      const boardOf = () => tp.evaluate(() => [...document.querySelectorAll('#board .cell')].map((c) => c.textContent + (c.querySelector('.up') ? 'v' : '')).join(','));
      const b0 = await boardOf();
      const sol0 = await T();
      const sv = await tp.evaluate(() => ({ pal: getComputedStyle(document.getElementById('edPal')).display, hand: 'none', btn: document.getElementById('edCheck').textContent }));
      ok(sv.pal === 'none' && sv.hand === 'none' && sv.btn === 'なおす', `詰んだら、駒の列と持ち駒の欄はしまい、ボタンは「なおす」になる (${JSON.stringify(sv)})`);
      await tp.locator('#solNext').tap();
      const q1 = await tp.evaluate(() => ({ m: document.getElementById('solMove').textContent, c: document.getElementById('solCount').textContent, last: document.querySelectorAll('#board .cell.last').length }));
      const b1 = await boardOf();
      await cell(0).tap(); await tp.locator('#solNext').tap(); await tp.locator('#solNext').tap(); await tp.locator('#solNext').tap();
      const q5 = await tp.evaluate(() => ({ c: document.getElementById('solCount').textContent, next: document.getElementById('solNext').disabled }));
      await tp.locator('#solPrev').tap();
      const q4 = await tp.evaluate(() => document.getElementById('solCount').textContent);
      await tp.locator('#solFirst').tap();
      const bBack = await boardOf(), sfBack = (await T()).sfen;
      await tp.locator('#edCheck').tap();
      const ev = await tp.evaluate(() => ({ pal: getComputedStyle(document.getElementById('edPal')).display, sol: document.getElementById('edSol').hidden, btn: document.getElementById('edCheck').textContent }));
      await tp.locator('#edCheck').tap();
      const sv2 = await tp.evaluate(() => ({ sol: document.getElementById('edSol').hidden, busy: /読んで/.test(document.getElementById('edMsg').textContent) }));
      ok(ev.pal !== 'none' && ev.sol && ev.btn === '詰チェック' && !sv2.sol && !sv2.busy, '「なおす」で駒を置く画面にもどり、変えずに「詰チェック」を押すと読み直さずに手順へもどる');
      const fitS = await tp.evaluate(() => { document.body.style.paddingTop = '61px'; document.body.style.paddingBottom = '22px';
        const v = { b: Math.round(document.getElementById('edGo').getBoundingClientRect().bottom), H: innerHeight - 22 };
        document.body.style.paddingTop = ''; document.body.style.paddingBottom = ''; return v; });
      ok(fitS.b <= fitS.H, `手順の列が出ても、下のボタンが安全域の上に収まる (はじめる の下 ${fitS.b} / ${fitS.H})`);
      ok(sol0.sol && sol0.sol.length === 5 && /^▲/.test(q1.m) && /^1 \/ 5手/.test(q1.c) && q1.last === 1 && b1 !== b0 && /^5 \/ 5手/.test(q5.c) && q5.next && /^4 \//.test(q4) && bBack === b0 && sfBack === P5,
        `詰チェックのあと、手順を ◀ ▶ と盤のタップで 1 手ずつ追え、⏮ で問題にもどる (${sol0.sol && sol0.sol.join(' ')})`);
      await tp.locator('#edSave').tap();
      const saved = await tp.evaluate(() => JSON.parse(localStorage.getItem('onishogi_tsume') || '[]'));
      ok(saved.length === 1 && saved[0].n === 5 && saved[0].sfen.startsWith('5Rg1k'), `「保存」で問題が残る (${saved.length} 題・${saved[0] && saved[0].n}手詰)`);
      await tp.locator('#edGo').tap();
      await tp.waitForFunction(() => window.__app.tsume().cands.length > 0 && document.querySelector('#study .st-hint'), null, { timeout: 60000 }).catch(() => {});
      const t0 = await T();
      const hidden = await tp.evaluate(() => ({ hint: !!document.querySelector('#study .st-hint'), cand: document.querySelectorAll('#study .cand').length, st: document.getElementById('status').textContent, menu: document.querySelector('#bResign .lb').textContent }));
      ok(t0.st && t0.st.n === 5 && hidden.hint && hidden.cand === 0 && /王手をかけて/.test(hidden.st) && hidden.menu === 'メニュー',
        `「はじめる」で詰将棋になり、答え (水匠の候補手) ははじめ隠れている (${hidden.st})`);
      // 2026-12「ヒント・答えを見るをまちがって押さないよう小さく、そのかわり まった を大きく」と言われた
      const sz = await tp.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const h = r('#study .st-hint'), b = r('#study .st-hid'), u = r('#bUndo'), k = r('#bKif'); return { hw: h.width, hh: h.height, bw: b.width, bh: b.height, bx: b.left, by: b.top, uw: u.width, uh: u.height, kw: k.width, kh: k.height }; });
      await tp.touchscreen.tap(sz.bx + 20, sz.by + 20); await tp.waitForTimeout(200);
      const still = await tp.evaluate(() => ({ hint: !!document.querySelector('#study .st-hint'), cand: document.querySelectorAll('#study .cand').length }));
      ok(sz.hw < sz.bw / 3 && sz.hh <= 36 && still.hint && still.cand === 0 && sz.uw > sz.kw * 1.6 && sz.uh >= 60,
        `詰将棋のヒントは小さいボタンだけ (${Math.round(sz.hw)}x${Math.round(sz.hh)} / 枠 ${Math.round(sz.bw)}x${Math.round(sz.bh)})・枠の端を押しても答えは出ない・まった は大きい (${Math.round(sz.uw)}x${Math.round(sz.uh)} / 棋譜 ${Math.round(sz.kw)}x${Math.round(sz.kh)})`);
      // 攻め方は王手になる手だけ指せる
      const allChecks = await tp.evaluate(() => window.__app.tsume().legal.length);
      ok(allChecks > 0 && allChecks < 30, `指せるのは王手になる手だけ (${allChecks} 手)`);
      const play = async (u) => {
        const ci = (f, r) => 'abcdefghi'.indexOf(r) * 9 + (9 - (+f));
        if (u[1] === '*') { await tp.locator('#handBot .hk[data-t="' + ' PLNSGBR'.indexOf(u[0]) + '"]').tap(); await cell(ci(u[2], u[3])).tap(); }
        else { await cell(ci(u[0], u[1])).tap(); await cell(ci(u[2], u[3])).tap(); if (await tp.locator('#proOv.on').count()) await tp.locator(u.endsWith('+') ? '#pY' : '#pN').tap(); }
      };
      // まちがった王手 (1三飛打) を指すと、水匠が逃げて「詰みが見えません」と出る
      await play('R*1c');
      const wrong = await tp.waitForFunction(() => /詰みが見えません/.test(document.getElementById('status').textContent), null, { timeout: 60000 }).then(() => true).catch(() => false);
      ok(wrong, `詰まない王手を指すと「詰みが見えません・まったで戻せます」と出る (${await tp.locator('#status').innerText()})`);
      await tp.locator('#bUndo').tap();
      const back0 = await T();
      ok(back0.moves === 0 && !back0.over, '「まった」で問題の局面にもどる');
      // ヒントを開き、水匠の答えどおりに指すと詰む
      await tp.waitForFunction(() => window.__app.tsume().cands.length > 0 && document.querySelector('#study .st-hint'), null, { timeout: 60000 }).catch(() => {});
      await tp.locator('#study .st-hint').tap();
      const shown = await tp.evaluate(() => document.querySelectorAll('#study .cand').length);
      ok(shown >= 1, `ヒントを押すと水匠の答え (候補手) が見える (${shown} つ)`);
      for (let k = 0; k < 12; k++) {
        const t = await T(); if (t.over) break;
        if (t.moves % 2 === 0) {
          const has = await tp.waitForFunction(() => window.__app.tsume().cands.length > 0 || window.__app.tsume().over, null, { timeout: 60000 }).then(() => true).catch(() => false);
          if (!has) break;
          await tp.waitForTimeout(800);
          const c = (await T()).cands[0]; if (c) await play(c);
        }
        await tp.waitForTimeout(600);
      }
      await tp.waitForFunction(() => !document.getElementById('endBar').hidden, null, { timeout: 20000 }).catch(() => {});
      // 詰ませた局面: 札で隠さず、詰んだ玉が光る
      const mt = await tp.evaluate(() => ({ n: document.querySelectorAll('#board .cell.mated').length, k: (document.querySelector('#board .cell.mated') || {}).textContent, ov: document.getElementById('endOv').classList.contains('on'), t: document.getElementById('ebT').textContent }));
      ok(mt.n === 1 && /玉|王/.test(mt.k) && !mt.ov && mt.t === '詰み!', `詰ませると、盤を隠さずに詰んだ玉が光り、下に「詰み!」の帯 (${mt.n} マス・${mt.k})`);
      await tp.locator('#bEndOpen').tap();
      await tp.waitForFunction(() => document.getElementById('endOv').classList.contains('on'), null, { timeout: 5000 }).catch(() => {});
      const end = await tp.evaluate(() => ({ t: document.getElementById('endT').textContent, p: document.getElementById('endP').textContent, menu: !document.getElementById('bEndMenu').hidden, again: document.getElementById('bAgain').textContent }));
      ok(end.t === '詰み!' && /5手で詰ませました/.test(end.p) && /最短/.test(end.p) && end.menu && end.again === 'もう一度とく', `詰ませると「詰み!」と手数が出る (${end.p})`);
      await tp.locator('#bEndKif').tap();
      const kif = await tp.locator('#kifText').inputValue();
      ok(/後手の持駒：.*\n.*\n\+-+\+\n\| ・ ・ ・ ・ ・ 飛v金 ・v玉\|一/.test(kif) && /まで5手で先手の勝ち/.test(kif), '棋譜に詰将棋の局面図 (BOD) と手順が入る');
      await tp.locator('#bKifClose').tap();
      const keep = await tp.evaluate(() => localStorage.getItem('onishogi'));
      ok(keep === '{"keep":1}', '詰将棋は、指しかけの対局の保存を上書きしない');
      // 保存した詰将棋の一覧から解き直せる
      await tp.locator('#bResign').tap(); await tp.locator('#tsHome').tap(); // 詰将棋のメニュー → はじめの札
      await tp.locator('#bTsList').tap();
      const list = await tp.evaluate(() => ({ n: document.querySelectorAll('#tsList .tsr').length, t: document.querySelector('#tsList .tsr') ? document.querySelector('#tsList .tsr').innerText : '', mini: document.querySelectorAll('#tsList .mini i').length }));
      await tp.locator('#tsList .tsgo').first().tap();
      const again = await T();
      ok(list.n === 1 && /5手詰/.test(list.t) && list.mini === 81 && again.st && again.moves === 0, `「保存した詰将棋」に小さな盤つきで並び、「とく」で解き直せる (${list.t.replace(/\s+/g, ' ')})`);
      // 詰将棋のメニュー: 盤面をなおす
      await tp.locator('#bResign').tap(); await tp.locator('#tsEdit').tap();
      const re = await T();
      ok(re.ed && re.sfen === P5, '詰将棋の「メニュー」から盤面をなおせる');
      // 読み切れなかったら「もっと読む」。止めるまで「N手までは詰みなし」を出しながら読みつづけ、「止める」ですぐもどる
      await tp.evaluate(() => { window.__app.tsTime(30, 300); window.__app.edSet('9/9/9/9/4k4/9/9/9/9 b RB 1'); }); // 真ん中の玉は読み切るのに時間がかかる。端の玉 (4k4…) は新しい読みだとすぐ「詰みません」と分かってしまう
      await tp.locator('#edCheck').tap();
      await tp.waitForSelector('#edMsg .ed-more', { timeout: 20000 }).catch(() => {});
      const m0 = await tp.locator('#edMsg').innerText();
      await tp.locator('#edMsg .ed-more').tap();
      await tp.waitForTimeout(1500);
      const m1 = await tp.evaluate(() => ({ t: document.getElementById('edMsg').innerText, stop: !!document.querySelector('#edMsg .ed-stop'), dis: document.getElementById('edGo').disabled && document.getElementById('edBack').disabled }));
      await tp.locator('#edMsg .ed-stop').tap();
      const m2 = await tp.evaluate(() => ({ more: !!document.querySelector('#edMsg .ed-more'), dis: document.getElementById('edGo').disabled || document.getElementById('edBack').disabled, t: document.getElementById('edMsg').innerText }));
      ok(/もっと読む/.test(m0) && m1.stop && m1.dis && /手までは詰みなし/.test(m1.t) && m2.more && !m2.dis,
        `5秒で読み切れないと「もっと読む」。押すと「N手までは詰みなし」を出しつづけ、「止める」ですぐもどる (${m0.replace(/\s+/g, ' ')} → ${m1.t.replace(/\s+/g, ' ')} → ${m2.t.replace(/\s+/g, ' ')})`);
      // 読みつづけて詰みが見つかれば、そのまま手順の画面へ
      await tp.evaluate(() => { window.__app.tsTime(5, 40); window.__app.edSet('3ks4/3B5/9/2B6/9/9/9/9/9 b Rr4g3s4n4l18p 1'); });
      await tp.locator('#edCheck').tap();
      const gotMore = await tp.waitForSelector('#edMsg .ed-more', { timeout: 20000 }).then(() => true).catch(() => false);
      if (gotMore) await tp.locator('#edMsg .ed-more').tap();
      const found = await tp.waitForFunction(() => !document.getElementById('edSol').hidden, null, { timeout: 30000 }).then(() => true).catch(() => false);
      const fm = await tp.locator('#edMsg').innerText();
      ok(found && /詰みあり 7手/.test(fm), `「もっと読む」で詰みが見つかると、手順の画面になる (${gotMore ? '' : '5ミリ秒で読み切れてしまった・'}${fm.replace(/\s+/g, ' ')})`);
      // 解いてみる のヒントも、読み切れなければ「もっと読む」。止めるとすぐもどる
      await tp.locator('#edCheck').tap(); // なおす
      await tp.evaluate(() => { window.__app.tsTime(30, 300); window.__app.edSet('9/9/9/9/4k4/9/9/9/9 b RB 1'); }); // 読み切るのに時間のかかる局面 (真ん中の玉)。すぐ読み切れる局面だと、押した直後に「詰みません」まで進んでしまう
      await tp.locator('#edGo').tap();
      const hm0 = await tp.waitForSelector('#study .st-more', { timeout: 20000 }).then(() => true).catch(() => false);
      const hs0 = await tp.locator('#study .st-cands').innerText();
      if (hm0) await tp.locator('#study .st-more').tap();
      await tp.waitForTimeout(1200);
      const hs1 = await tp.evaluate(() => ({ t: document.querySelector('#study .st-cands').innerText, stop: !!document.querySelector('#study .st-stop') }));
      if (hs1.stop) await tp.locator('#study .st-stop').tap();
      const hs2 = await tp.evaluate(() => ({ t: document.querySelector('#study .st-cands').innerText, more: !!document.querySelector('#study .st-more') }));
      ok(hm0 && /手までは詰みなし|まだ詰みが見つかりません/.test(hs0) && hs1.stop && /手までは詰みなし/.test(hs1.t) && hs2.more,
        `解いてみる のヒントも、読み切れなければ「もっと読む」。押すと読みつづけ、「止める」でもどる (${hs0.replace(/\s+/g, ' ')} → ${hs1.t.replace(/\s+/g, ' ')} → ${hs2.t.replace(/\s+/g, ' ')})`);
      // 読みつづけて詰みが見つかると、ヒントに答えが出る
      await tp.locator('#bResign').tap(); await tp.locator('#tsEdit').tap();
      await tp.evaluate(() => { window.__app.tsTime(5, 40); window.__app.edSet('3ks4/3B5/9/2B6/9/9/9/9/9 b Rr4g3s4n4l18p 1'); });
      await tp.locator('#edGo').tap();
      const hm1 = await tp.waitForSelector('#study .st-more', { timeout: 20000 }).then(() => true).catch(() => false);
      if (hm1) await tp.locator('#study .st-more').tap();
      const hf = await tp.waitForFunction(() => window.__app.tsume().cands.length > 0, null, { timeout: 30000 }).then(() => true).catch(() => false);
      ok(hf, `ヒントの「もっと読む」で詰みが見つかると、答えが出る (${hm1 ? 'もっと読むを押した' : 'はじめの読みで見つかった'})`);
      await tctx.close();
    }

    // ------------------------------------------------ 明るい画面・暗い画面
    section('明るい画面と暗い画面');
    for (const scheme of ['light', 'dark']) {
      const themed = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
      const page = await themed.newPage();
      page.on('pageerror', (e) => errors.push(scheme + ': ' + e.message));
      await page.goto(URL, { waitUntil: 'load' }); await settle(page);
      const colors = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        fg: getComputedStyle(document.body).color
      }));
      ok(colors.bg !== colors.fg, `${scheme}: 文字と背景の色が違う (${colors.bg} / ${colors.fg})`);
      await themed.close();
    }

    // ------------------------------------------------ アイコン (用意していれば)
    {
      const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      const list = (swText.match(/const CORE = \[([^\]]*)\]/) || [, ''])[1].match(/'[^']+'/g) || [];
      const dup = list.filter((x, i) => list.indexOf(x) !== i);
      ok(list.length > 5 && dup.length === 0, `sw.js の先読みの一覧に同じ物が無い (同じ物が 2 つあると先読みが失敗して水匠が動かない。${dup.join(' ') || 'なし'})`);
    }
    section('アイコン');
    const desk = await browser.newPage();
    await desk.goto(URL); await settle(desk);
    const apple = await desk.evaluate(() =>
      document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'));
    // 対象は iPhone のホーム画面から開く使い方なので、無ければとばさずに落とす
    // (とばしにしていたら、れんだメーターでアイコンが無いまま公開した。CLAUDE.md の落とし穴)
    ok(!!apple, 'ホーム画面用のアイコン (apple-touch-icon) の指定がある');
    if (apple) {
      // iOS は SVG のアイコンを使えない
      ok(apple.endsWith('.png'), `ホーム画面用アイコンが PNG (${apple})`);
      const res = await desk.request.get(URL + apple.replace('./', ''));
      ok(res.ok(), `${apple} が配信される`);
    }

    // ------------------------------------------------ 更新とオフライン (sw.js があれば)
    section('更新とオフライン');
    if (!fs.existsSync(path.join(ROOT, 'sw.js'))) {
      skip('サービスワーカーはまだ無い (オフライン対応するときに用意する)');
    } else {
      const swCtx = await browser.newContext();
      const swPage = await swCtx.newPage();
      await swPage.goto(URL, { waitUntil: 'load' }); await settle(swPage);
      ok(await swPage.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active).catch(() => false)),
        'サービスワーカーが動く');
      await swPage.waitForTimeout(800);

      // 直したものが 1 回のリロードで出るか (キャッシュ優先だと古い画面が出る)
      const indexPath = path.join(ROOT, 'index.html');
      const original = fs.readFileSync(indexPath, 'utf8');
      // 画面を JS で描くアプリもあるので、<h1> ではなく <title> を書き換えて見る
      const marker = original.match(/<title[^>]*>([^<]*)<\/title>/);
      fs.writeFileSync(indexPath, original.replace(marker[0], '<title>こうしんかくにん</title>'));
      await swPage.reload();
      await swPage.waitForTimeout(400);
      const title = await swPage.title();
      fs.writeFileSync(indexPath, original);
      ok(title.trim() === 'こうしんかくにん', `直したものが 1 回のリロードで出る (${title.trim()})`);

      await swPage.reload();
      await swPage.waitForTimeout(500);
      await swCtx.setOffline(true);
      await swPage.reload().catch(() => {});
      await swPage.waitForTimeout(400);
      // 画面が絵だけで字が無いアプリもあるので、字の量ではなくページの名前で見る (はんにんダンスで踏んだ)
      ok(await swPage.evaluate(() => document.title.length > 0 && document.body.children.length > 0).catch(() => false),
        'ネットにつながらなくても開ける');
      await swCtx.setOffline(false);
    }

    section('エラー');
    ok(errors.length === 0, errors.length ? '画面のエラー: ' + errors.join(' / ') : 'JS エラーなし');
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${passed} 件合格 / ${failed} 件失敗`);
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
