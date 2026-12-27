/*
 * 機能ごとのブラウザの確認。browser-test.js から呼ばれる (これだけでは動かない)。
 *   ONLY=wakareme npm run test:ui          … その機能だけ流す
 *   SHOTS=out ONLY=wakareme npm run test:ui … 画面の絵も撮る
 */
const fs = require('node:fs'), path = require('node:path');
const S = require('./core.js');

const sq = (f, r) => S.SQ(r - 1, 9 - f);
// USI の手の並び → app.js が保存している数 (moves) に
function toMoves(line, start) {
  if (start) S.setSfen(start); else S.reset();
  const out = [];
  for (const u of line.split(' ')) {
    const to = sq(+u[2], 'abcdefghi'.indexOf(u[3]) + 1);
    const m = S.legalMoves(true).find((x) => ((x >> 8) & 255) === to && (u[1] === '*'
      ? ' PLNSGBR'[(x >> 17) & 15] === u[0]
      : !((x >> 17) & 15) && (x & 255) === sq(+u[0], 'abcdefghi'.indexOf(u[1]) + 1) && !!((x >> 16) & 1) === (u[4] === '+')));
    if (!m) throw new Error('指せない手 ' + u);
    out.push(m); S.play(m);
  }
  return out;
}
const cell = (f, r, flip) => `#board .cell[data-i="${flip ? (9 - r) * 9 + f - 1 : (r - 1) * 9 + 9 - f}"]`;

// iPhone 16 Plus の大きさ (430x932・上 59 / 下 34 の安全域つき) で開く。store は開く前に入れておく保存
async function open(kit, store) {
  const ctx = await kit.browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => kit.errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') kit.errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } }).catch(() => {});
  if (store) await p.addInitScript((s) => { if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1'); for (const k in s) localStorage.setItem(k, s[k]); }, store);
  await p.goto(kit.URL, { waitUntil: 'load' }); await kit.settle(p);
  let n = 0;
  p.shot = async (name) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); await p.waitForTimeout(250); await p.screenshot({ path: path.join(process.env.SHOTS, `${p.tag || ''}${String(++n).padStart(2, '0')}-${name}.png`) }); };
  return p;
}
const wait = (p, f, arg, t = 90000) => p.waitForFunction(f, arg, { timeout: t }).then(() => true).catch(() => false);
const board = () => [...document.querySelectorAll('#board .cell')].map((c) => c.textContent + (c.querySelector('.up') ? 'v' : '')).join(',');
// その要素が画面 (下から 22pt は空ける) と幅に収まり、上に何も重なっていないか
const fits = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { bottom: Math.round(r.bottom), h: Math.round(r.height), ok: r.height > 0 && r.top >= 59 && r.bottom <= innerHeight - 22 + 0.5 && r.left >= 0 && r.right <= innerWidth && !!t && (t === e || e.contains(t)) }; };

// ▲３三角成 (3 手目) で角をただで捨てた将棋。いまの公開版 (v41) が保存した形のまま
const LOST = '7g7f 3c3d 8h3c+ 2a3c 2g2f 8c8d 2f2e 8d8e 6i7h 7a6b';
const LOST_EV = [[0, 60], [1, 40], [2, 80], [3, -1300], [4, -1250], [5, -1350], [6, -1300], [7, -1400], [8, -1350], [9, -1450], [10, -9999]].map(([p, ev]) => ({ p, ev }));
const rec = (o) => Object.assign({ id: 1766000000000, date: '2026/12/20 10:00', side: '先手', opp: '水匠', result: '負け(投了)', tsume: false, n: 10, moves: toMoves(LOST), evals: LOST_EV, kif: '手合割：平手\n先手：あなた\n後手：水匠\n手数----指手---------消費時間--\n   1 ７六歩(77)   ( 0:00/00:00:00)\n  11 投了\n' }, o);

async function wakareme(kit) {
  const { ok, section } = kit;
  section('分かれ目からもう一回');
  { // 指して負ける → 分かれ目を見る → そこから指す
    const p = await open(kit); p.tag = 'a';
    await p.tap('#segSide button[data-v="0"]'); await p.tap('#bStart');
    const mine = (n) => wait(p, (k) => /あなたの番|は/.test(document.getElementById('status').textContent) && document.querySelectorAll('#study .cand').length === 3 && JSON.parse(localStorage.getItem('onishogi') || '{"moves":[]}').moves.length === k, n);
    await mine(0); await p.tap(cell(7, 7)); await p.tap(cell(7, 6));
    await mine(2); await p.waitForTimeout(1200); await p.tap(cell(8, 8)); await p.tap(cell(3, 3)); await p.tap('#pY');
    const got = await mine(4);
    ok(await p.evaluate(() => !document.querySelector('.st-fork')), '対局のあいだは「分かれ目からもう一回」は出ない');
    await p.tap('#bResign'); await p.tap('#bResignYes');
    const f = await wait(p, () => !!document.querySelector('.st-fork'), null, 5000), ff = await p.evaluate(fits, '.st-fork');
    ok(got && f && ff.ok, `負けると、盤の下に「分かれ目からもう一回」が出る (高さ ${ff && ff.h}・下 ${ff && ff.bottom})`);
    const cb = await p.evaluate(fits, '#bResign');
    ok(cb.ok, `結果の帯が出ても、いちばん下のボタンが画面に収まる (下 ${cb.bottom} / 910)`);
    await p.waitForTimeout(600); await p.shot('負けたあと');
    await p.tap('#bEndOpen'); await p.waitForTimeout(200); const card = await p.evaluate(() => { const r = document.getElementById('endCard').getBoundingClientRect(); return { hid: document.getElementById('bEndFork').hidden, t: Math.round(r.top), b: Math.round(r.bottom) }; });
    ok(!card.hid && card.t >= 59 && card.b <= 898, `結果の札にも同じボタンがあり、札は画面に収まる (${card.t}〜${card.b})`);
    await p.shot('結果の札');
    const end = await p.evaluate(board);
    await p.tap('#bEndFork');
    await p.shot('さがしているところ');
    const seen = await wait(p, () => !!document.querySelector('#review .rv-row.good'));
    const v = await p.evaluate(() => ({ r: window.__app.review(), t: document.getElementById('review').innerText, hint: document.querySelectorAll('#board .cell.hint').length }));
    ok(seen && v.r.pts[0].p === 2 && /３三角成/.test(v.t) && v.r.pts[0].best !== '8h3c+' && v.r.pts[0].before > v.r.pts[0].after + 500 && v.hint >= 1,
      `角を捨てた 3 手目が分かれ目になり、指した手といい手が並ぶ (${v.t.replace(/\s+/g, ' ').slice(0, 90)})`);
    const fr = await p.evaluate(fits, '#review .rv-go'), fb = await p.evaluate(fits, '.rv-row.bad'), fg = await p.evaluate(fits, '.rv-row.good');
    ok(fr.ok && fb.ok && fg.ok && fb.h >= 44 && fg.h >= 44, `ふりかえりの行とボタンが画面に収まる (行 ${fb.h}pt・ボタンの下 ${fr.bottom})`);
    await p.shot('分かれ目');
    const b0 = await p.evaluate(board);
    await p.tap(cell(2, 7)); ok(await p.evaluate(() => !document.querySelector('#board .dest')), 'ふりかえりのあいだは、盤を押しても指せない');
    await p.tap('.rv-row.good'); const fp = await p.evaluate(fits, '#pvClose'); if (await p.evaluate(() => !document.getElementById('pvNext').disabled)) await p.tap('#pvNext'); const b1 = await p.evaluate(board); await p.shot('いい手のつづき');
    ok(fp.ok && await p.evaluate(() => scrollY + document.scrollingElement.scrollTop) === 0, `つづきを見ているあいだも、画面に収まる (下 ${fp.bottom})`);
    await p.tap('#pvClose'); const b2 = await p.evaluate(board);
    await p.tap('.rv-row.bad'); const m = await p.evaluate(() => document.getElementById('pvMove').textContent); await p.shot('指した手のつづき'); await p.tap('#pvClose');
    ok(b1 !== b0 && b2 === b0 && /３三角成/.test(m), `行を押すと盤でつづきを見られ、もどると分かれ目の局面 (${m})`);
    await p.tap('.rv-x'); await p.waitForTimeout(200);
    ok(await p.evaluate(board) === end && await p.evaluate(() => !document.getElementById('endBar').hidden && document.getElementById('review').hidden), '「とじる」で、終わった盤と結果にもどる');
    await p.tap('.st-fork'); await wait(p, () => !!document.querySelector('#review .rv-go')); await p.tap('#review .rv-go');
    const ask = await p.evaluate(() => document.getElementById('rvOv').classList.contains('on') && !document.getElementById('rvSave').hidden); await p.shot('保存するか聞く');
    await p.tap('#rvSave');
    const re = await wait(p, () => document.querySelectorAll('#study .cand').length === 3);
    const s = await p.evaluate(() => ({ g: JSON.parse(localStorage.getItem('onishogi')), k: JSON.parse(localStorage.getItem('onishogi_kifs')), turn: document.getElementById('botBar').classList.contains('turn') }));
    ok(ask && re && s.g.moves.length === 2 && !s.g.over && s.turn && s.k.length === 1 && s.k[0].moves.length === 4 && /負け/.test(s.k[0].result), `もとの将棋を保存してから、3 手目のあなたの番で指し直せる (手数 ${s.g.moves.length}・保存 ${s.k.length} 局)`);
    await p.shot('指し直し');
    await p.tap(cell(2, 7)); await p.tap(cell(2, 6));
    ok(await mine(4), '指し直した対局で、水匠がちゃんと応える');
    await p.reload(); await kit.settle(p); await p.tap('#bResume');
    ok(await wait(p, () => JSON.parse(localStorage.getItem('onishogi')).moves.length === 4 && document.querySelectorAll('#study .cand').length === 3), '開き直しても、指し直した対局の「つづきから」ができる');
    await p.context().close();
  }
  { // いまの版の保存 (棋譜・成績・設定・指しかけ) がある状態から開く
    const seed = { onishogi_kifs: JSON.stringify([rec({}), rec({ id: 1766000000001, result: '勝ち(投了)' }), rec({ id: 1766000000002, result: '詰将棋 負け(投了)', tsume: true, evals: [] })]),
      onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }),
      onishogi_pref: '{"side":1,"eng":0}', onishogi_q: '{"lv":9,"done":{"3":[0,1,2],"9":[4]}}', onishogi_tsume: '[{"id":1,"sfen":"4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p 1","n":1}]', onishogi_hidecand: '1' };
    const p = await open(kit, seed); p.tag = 'b';
    const same = await p.evaluate((s) => Object.keys(s).filter((k) => localStorage.getItem(k) !== s[k]), seed);
    ok(same.length === 0, `前の版の保存 (棋譜・指しかけ・詰将棋の記録・設定) は、開いてもそのまま残る ${same}`);
    const forkOf = async (i) => { await p.locator('#recList .recopen').nth(i).tap(); await p.waitForTimeout(150); const r = await p.evaluate(() => { const c = document.querySelector('#kifOv .card').getBoundingClientRect(); return { h: document.getElementById('bKifFork').hidden, t: Math.round(c.top), b: Math.round(c.bottom) }; }); return r; };
    await p.tap('#bRecs');
    const won = await forkOf(1); await p.tap('#bKifClose'); const ts = await forkOf(2); await p.tap('#bKifClose'); const lost = await forkOf(0);
    ok(won.h && ts.h && !lost.h && lost.t >= 59 && lost.b <= 898, `保存した棋譜は、負けた対局だけ「分かれ目からもう一回」が出て、札は画面に収まる (${lost.t}〜${lost.b})`);
    await p.shot('保存した棋譜から');
    await p.tap('#bKifFork'); const seen = await wait(p, () => !!document.querySelector('#review .rv-go'));
    const before = await p.evaluate(() => localStorage.getItem('onishogi'));
    ok(seen && before === seed.onishogi && (await p.evaluate(() => window.__app.review().pts[0].p)) === 2, '保存した棋譜からも分かれ目が見つかり、指しかけの対局は消えない');
    await p.tap('.rv-x'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => document.getElementById('recOv').classList.contains('on')) && await p.evaluate(() => localStorage.getItem('onishogi')) === seed.onishogi, 'とじると、保存した棋譜の一覧にもどる');
    await p.locator('#recList .recopen').first().tap(); await p.tap('#bKifFork'); await wait(p, () => !!document.querySelector('#review .rv-go')); await p.tap('#review .rv-go');
    ok(await p.evaluate(() => document.getElementById('rvOv').classList.contains('on') && /指しかけ/.test(document.getElementById('rvAskT').textContent)), '指しかけの対局があれば、消してよいか聞く');
    await p.shot('指しかけがあるとき');
    await p.tap('#rvNo'); await p.tap('.rv-x'); await p.tap('#bRecClose'); await p.tap('#bResume');
    ok(await wait(p, () => document.querySelector('#board .cell[data-i="52"] .koma') && JSON.parse(localStorage.getItem('onishogi')).moves.length === 2 && document.getElementById('botBar').classList.contains('turn')), '「やめる」と、指しかけの対局をつづきから指せる');
    await p.context().close();
  }
}

// 13 手目 (飛車を取られる ▲９六歩) と 19 手目 (角をただで捨てる ▲５二角) が悪い手の将棋
const TAIKAI = '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d P*2c 9g9f 1c1d 2d2h 9c9d 8h2b+ 3a2b B*5b 6a5b 2h2f 7a6b';
const SJIS = 'juiNh4qEgUaVvY7oDQqQ5o7ogUaC0ILIDQqM447ogUaCoIKigsSCrYLxDQqO6JCULS0tLY53jugtLS0tLS0tLS2PwZTvjp6K1C0tDQogICAxIIJWmFqV4Cg3NykgICAoIDA6MDMvMDA6MDA6MDMpDQogICAyIIJSjmyV4CgzMykgICAoIDA6MDIvMDA6MDA6MDIpDQogICAzIIJSjk+KcJCsKDg4KQ0KICAgNCCTr4FAjGooMjEpDQogICA1IJOKl7kNCg=='; // Shift_JIS の KIF (4 手・先手 ひな)
async function miru(kit) {
  const { ok, section } = kit; section('棋譜をみてもらう');
  const kifu = require('./kifu.js'), K = require('./kit.js');
  const kif = kifu.writeKif(kifu.fromMoves(K.START, toMoves(TAIKAI), { 先手: 'ひな', 後手: 'あいて<b>くん' }));
  { // 貼る → 確かめる → みてもらう → 悪かった手 → 一覧から見直す
    const keep = { onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }), onishogi_kifs: JSON.stringify([rec({})]) };
    const p = await open(kit, keep); p.tag = 'c';
    await p.tap('#startTabs button[data-tab="kifu"]'); await p.waitForTimeout(800); const f0 = await p.evaluate(fits, '#bMiruList'), top = await p.evaluate(() => Math.round(document.getElementById('startTabs').getBoundingClientRect().top));
    ok(f0.ok && top > 600, `はじめの札に「棋譜」のタブがあり、絵の駒を隠さない (タブの上 ${top}・下 ${f0.bottom})`); await p.shot('棋譜のタブ');
    await p.tap('#bMiru'); await p.waitForTimeout(200); await p.shot('棋譜を入れる'); const f1 = await p.evaluate(fits, '#impClose'); ok(f1.ok, `入れ方の札が画面に収まる (下 ${f1.bottom})`);
    await p.tap('#impGo'); const m1 = await p.evaluate(() => document.getElementById('impMsg').textContent);
    await p.fill('#impText', 'こんにちは'); await p.tap('#impGo'); const m2 = await p.evaluate(() => document.getElementById('impMsg').textContent);
    ok(/貼って/.test(m1) && /見つかりません/.test(m2), 'からっぽ・棋譜でない字は、そう言ってくれる');
    await p.fill('#impText', '手数----指手---------消費時間--\n   1 ７六歩(77)\n   2 ５五歩(53)\n'); await p.tap('#impGo');
    const bad = await p.evaluate(() => ({ k: window.__app.ki(), t: document.getElementById('kiMoves').innerText })); await p.shot('読めない手');
    ok(bad.k && bad.k.n === 1 && /2手目/.test(bad.t) && /盤で入れられます/.test(bad.t), `読めない手があれば、そこまで入れて知らせる (${bad.t.replace(/\s+/g, ' ')})`);
    await p.tap('#kiClose'); await p.tap('#bMiru'); await p.fill('#impText', kif); await p.tap('#impGo');
    const k = await p.evaluate(() => ({ k: window.__app.ki(), t: document.getElementById('kiSide').innerText })); await p.shot('読みこんだところ');
    const f2 = await p.evaluate(fits, '#kiGo'); ok(k.k.n === 22 && /ひな/.test(k.t) && /あいて<b>くん/.test(k.t) && f2.ok, `KIF を貼ると 22 手ぜんぶ入り、名前も出る。ボタンが画面に収まる (下 ${f2.bottom})`);
    const lw = await p.evaluate(() => { const e = document.getElementById('youName'), t = e.textContent; e.textContent = 'とてもながいなまえのひなちゃんとおともだち'; const r = Math.round(document.getElementById('handBot').getBoundingClientRect().width); e.textContent = t; return r; });
    ok(lw >= 150, `名前が長くても、持ち駒の場所が残る (幅 ${lw}pt)`);
    await p.tap('#kiGo'); await p.waitForTimeout(5000); await p.shot('みているところ');
    const done = await wait(p, () => window.__app.review() && !window.__app.review().busy);
    const v = await p.evaluate(() => ({ r: window.__app.review(), t: document.getElementById('review').innerText }));
    ok(done && v.r.an === 23 && v.r.pts.some((x) => x.p === 12) && v.r.pts.some((x) => x.p === 18) && v.r.pts.every((x) => x.p % 2 === 0) && v.r.p === v.r.pts[0].p,
      `ひな (先手) の悪かった手が見つかる (${v.r.pts.map((x) => (x.p + 1) + '手目 いい手 ' + x.best).join(' / ')})`);
    const fr = await p.evaluate(fits, '.rv-step .rv-go'), fg = await p.evaluate(fits, '.rv-row.good'), fx = await p.evaluate(fits, '.rv-x'); ok(fr.ok && fg.ok && fx.ok && fg.h >= 38, `結果の画面が収まる (行 ${fg.h}pt・下 ${fr.bottom})`); await p.shot('悪かった手');
    await p.tap('.rv-nav[data-j="1"]'); const p2 = await p.evaluate(() => window.__app.review().p); await p.shot('次の悪かった手');
    await p.tap('.rv-row.good'); const fp = await p.evaluate(fits, '#pvClose'); ok(fp.ok, `つづきを見ているあいだも、画面に収まる (下 ${fp.bottom})`); await p.shot('いい手のつづき'); await p.tap('#pvClose');
    await p.tap('.rv-step [data-s="1"]'); const p3 = await p.evaluate(() => window.__app.review().p); await p.shot('あいての手');
    const bx = await p.locator('.rg').boundingBox(); await p.touchscreen.tap(bx.x + bx.width * 0.99, bx.y + 30); const p4 = await p.evaluate(() => window.__app.review().p); await p.shot('おわり');
    ok(p2 === v.r.pts[1].p && p3 === p2 + 1 && p4 === 22, `▶ で次の悪かった手、› で 1 手ずつ、グラフを押すとその手へとぶ (${p2 + 1}手目 → ${p3} → ${p4})`);
    await p.tap('.rv-x'); await p.waitForTimeout(200); await p.tap('#bMiruList'); await p.shot('みてもらった棋譜');
    const same = await p.evaluate((s) => Object.keys(s).filter((k) => localStorage.getItem(k) !== s[k]), keep);
    ok(same.length === 0 && await p.evaluate(() => !localStorage.getItem('onishogi_kin') && JSON.parse(localStorage.getItem('onishogi_miru')).length === 1), '指しかけの対局・保存した棋譜はそのままで、みてもらった結果が残る');
    await p.reload(); await kit.settle(p); await p.tap('#bMiruList'); await p.tap('#miruList .recopen');
    const again = await p.evaluate(() => window.__app.review()); ok(!again.busy && JSON.stringify(again.pts.map((x) => [x.p, x.best])) === JSON.stringify(v.r.pts.map((x) => [x.p, x.best])), '開き直しても、みてもらった結果をすぐ見られる (読み直さない)');
    await p.tap('.rv-step .rv-go'); const ask = await p.evaluate(() => /指しかけ/.test(document.getElementById('rvAskT').textContent) && document.getElementById('rvOv').classList.contains('on')); await p.tap('#rvPlain');
    ok(ask && await wait(p, (n) => JSON.parse(localStorage.getItem('onishogi')).moves.length === n && document.querySelectorAll('#study .cand').length === 3, v.r.pts[0].p) && await p.evaluate(() => document.getElementById('youName').textContent) === 'あなた', '悪かった手の所から、水匠と指せる');
    await p.context().close();
  }
  { // 盤で入れる (紙の棋譜)。先手も後手も自分で動かす
    const p = await open(kit); p.tag = 'd';
    await p.tap('#startTabs button[data-tab="kifu"]'); await p.tap('#bMiru'); await p.tap('#impBoard'); await p.shot('盤で入れる');
    const mv = async (a, b) => { await p.tap(cell(...a)); await p.tap(cell(...b)); }, n = () => p.evaluate(() => window.__app.ki().n);
    await p.tap(cell(3, 3)); const t0 = await p.evaluate(() => document.getElementById('toast').textContent); await mv([7, 7], [7, 6]); await mv([3, 3], [3, 4]); await mv([8, 8], [2, 2]); await p.tap('#pY'); await mv([3, 1], [2, 2]);
    await p.locator('#handBot .hk').first().tap(); const drops = await p.locator('#board .dest').count(); await p.tap(cell(5, 5));
    await p.locator('#handTop .hk').first().tap(); const drops2 = await p.locator('#board .dest').count(); await p.shot('あいての持ち駒'); await p.tap(cell(5, 4));
    const a = await n(), tx = await p.evaluate(() => document.getElementById('kiMoves').innerText.replace(/\s+/g, ' ')); await p.shot('入れているところ');
    ok(/先手の番/.test(t0) && drops > 40 && drops2 > 40 && a === 6 && /５五角打/.test(tx) && /５四角打/.test(tx), `両方の駒を動かして入れられる。取る・成る・打つも (${tx})`);
    await p.tap('#kiUndo'); const b = await n(); await p.reload(); await kit.settle(p); await p.tap('#bMiru'); const more = await p.evaluate(() => document.getElementById('impMore').textContent); await p.shot('つづきがあるとき'); await p.tap('#impMore');
    ok(b === 5 && /5手/.test(more) && await n() === 5, `1 手もどせて、とちゅうで閉じても続きから入れられる (${more})`);
    await p.tap('#kiSide button[data-v="1"]'); const fl = await p.evaluate(() => document.querySelector('#board .cell[data-i="80"]').textContent + document.getElementById('files').textContent[0]);
    ok(fl === '香１', '「後手」をえらぶと、盤が後手から見た向きになる'); await p.tap('#kiSide button[data-v="0"]');
    await p.tap('#kiGo'); await wait(p, () => window.__app.review() && window.__app.review().an >= 2); await p.tap('.rv-x'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => document.getElementById('startOv').classList.contains('on') && !!localStorage.getItem('onishogi_kin')), 'みている途中でやめても、入れた棋譜は残る');
    await p.tap('#bMiru'); await p.setInputFiles('#impFile', { name: 'a.kif', mimeType: 'text/plain', buffer: Buffer.from(SJIS, 'base64') });
    ok(await wait(p, () => window.__app.ki() && window.__app.ki().n === 4 && /ひな/.test(document.getElementById('kiSide').innerText), null, 5000), 'Shift_JIS のファイルからも読める');
    await p.context().close();
  }
}

async function komaochi(kit) {
  const { ok, section } = kit; section('駒落ち'); const F = require('./kifu.js');
  const old = { onishogi_kifs: JSON.stringify([rec({})]), onishogi_pref: '{"side":1,"eng":0}', onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }) };
  const p = await open(kit, old); p.tag = 'e';
  ok(await p.evaluate(() => document.querySelector('#segSide .on').dataset.v) === '1', '前の版で「後手」をえらんでいた設定は、そのまま');
  await p.tap('#hdBtn'); await p.waitForTimeout(150); const fc = await p.evaluate(fits, '#hdClose'); await p.shot('駒落ちをえらぶ');
  await p.tap('#hdClose'); const back = await p.evaluate(() => document.querySelector('#segSide .on').dataset.v);
  ok(fc.ok && back === '0' && await p.locator('#hdList button').count() === 9, `「駒落ち」を押すと 9 種類から選べ、札は画面に収まる (下 ${fc.bottom})。選ばずにとじたら先手`);
  const start = async (n) => { await p.tap('#hdBtn'); await p.tap(`#hdList button[data-n="${n}"]`); await p.tap('#bStart'); };
  const turn = (n) => wait(p, (k) => JSON.parse(localStorage.getItem('onishogi')).moves.length === k && document.querySelectorAll('#study .cand').length === 3, n);
  await p.tap('#hdBtn'); await p.tap('#hdList button[data-n="二枚落ち"]'); await p.shot('えらんだところ'); const lb = await p.evaluate(() => { const e = document.getElementById('hdBtn'); return { t: e.innerText, over: e.scrollWidth > e.clientWidth }; });
  await p.tap('#bStart'); const go = await turn(1); await p.shot('二枚落ち');
  const s = await p.evaluate(() => ({ st: document.getElementById('status').textContent, faces: document.querySelector('.face.oni').textContent + document.querySelector('.face.you').textContent, side: document.getElementById('youSide').textContent + document.getElementById('aiSide').textContent, r: document.querySelector('#board .cell[data-i="10"]').textContent, b: document.querySelector('#board .cell[data-i="16"]').textContent, big: document.querySelector('#board .cell[data-i="70"]').textContent, ai: document.getElementById('board').classList.contains('mv-ai'), turn: document.getElementById('botBar').classList.contains('turn') }));
  ok(/二枚落ち/.test(lb.t) && !lb.over && go && !/飛/.test(s.r) && !/角/.test(s.b) && s.big === '飛' && s.ai && s.turn && s.faces === '上下' && /下手 ▲上手 △/.test(s.side) && /△/.test(s.st),
    `二枚落ち: 水匠 (上手) は飛車と角がなく、先に指して、あなたの番になる (${s.st.trim()}・顔 ${s.faces})`);
  await p.tap(cell(7, 7)); await p.tap(cell(7, 6)); await turn(3); await p.waitForTimeout(800); const g = await p.evaluate(() => document.getElementById('status').textContent);
  ok(/△.*▲７六歩は/.test(g), `水匠の手は △、あなたの手は ▲ で出る (${g})`);
  await p.reload(); await kit.settle(p); await p.tap('#bResume'); ok(await turn(3) && await p.evaluate(() => document.getElementById('youSide').textContent) === '下手 ▲', '開き直しても「つづきから」で駒落ちのまま指せる');
  await p.tap('#bUndo'); ok(await turn(1), '「まった」で、あなたの番までもどる'); await p.tap(cell(7, 7)); await p.tap(cell(7, 6)); await turn(3); await p.waitForTimeout(1200);
  await p.tap(cell(8, 8)); await p.tap(cell(3, 3)); if (await p.evaluate(() => document.getElementById('proOv').classList.contains('on'))) await p.tap('#pY'); await turn(5);
  await p.tap('#bResign'); await p.tap('#bResignYes'); const ls = await p.evaluate(() => document.getElementById('status').textContent); await p.waitForTimeout(700); await p.tap('#bEndOpen'); await p.shot('結果'); await p.tap('#bSave'); await p.tap('#bEndKif');
  const kif = await p.evaluate(() => document.getElementById('kifText').value), G = F.parse(kif);
  ok(/手合割：二枚落ち\n下手：あなた\n上手：水匠/.test(kif) && /5手で上手の勝ち/.test(kif) && G.moves.length === 5 && !G.notes.length && G.start === F.HANDI['二枚落ち'] && /▲投了/.test(ls), '棋譜に「手合割：二枚落ち」と上手・下手が入り、ほかのソフトの形で読み直せる');
  await p.tap('#bPrint'); await p.waitForTimeout(600); await p.shot('印刷用'); await p.tap('#bPrintClose'); await p.tap('#bKifClose');
  await p.tap('.st-fork'); const fk = await wait(p, () => window.__app.review() && window.__app.review().pts.length > 0); await p.shot('分かれ目');
  const fp = await p.evaluate(() => window.__app.review().pts[0]); await p.tap('#review .rv-go'); if (await p.evaluate(() => document.getElementById('rvOv').classList.contains('on'))) await p.tap('#rvPlain');
  ok(fk && fp.p === 3 && await turn(3) && await p.evaluate(() => !!JSON.parse(localStorage.getItem('onishogi')).start), `駒落ちの負けた将棋でも、分かれ目 (${fp.p + 1}手目) から指し直せる`);
  await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#bRecs'); const row = await p.evaluate(() => document.getElementById('recList').innerText); await p.shot('保存した棋譜');
  ok(/二枚落ち ・ 5手/.test(row) && /先手 ・ 10手/.test(row), '保存した棋譜の一覧に「二枚落ち」と出て、前の版の棋譜もそのまま並ぶ'); await p.tap('#bRecClose');
  for (const n of ['香落ち', '六枚落ち', '十枚落ち']) { await start(n); const y = await turn(1); ok(y, `${n}でも水匠が先に指して始まる`); if (n === '十枚落ち') await p.shot(n); await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(200); await p.tap('#bResign'); }
  await p.tap('#segSide button[data-v="0"]'); await p.tap('#bStart'); ok(await turn(0) && await p.evaluate(() => document.querySelector('#board .cell[data-i="10"]').textContent) === '飛', '「先手」にもどすと、ふつうの平手で始まる');
  await p.context().close();
}

module.exports = { wakareme, miru, komaochi };
// 道具 (機能の名前ではないので、数えるときに出てこないように)
for (const [k, v] of Object.entries({ open, wait, cell, fits, board, toMoves, rec })) Object.defineProperty(module.exports, k, { value: v, enumerable: false });
Object.assign(module.exports, require('./extra-features.js'));
