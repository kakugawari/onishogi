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

// はじめの画面の入口は、札やタブの中にある物がある (相手・手番 = 対局のタブの「変える」、保存した棋譜 = 棋譜のタブ)。そこまで行ってから押す
function nav(p) {
  const tap = p.tap.bind(p), HOME = { '#bStart': 'game', '#bTaikai': 'game', '#bResume': 'game', '#bCfg': 'game', '#bRecs': 'kifu', '#bMiru': 'kifu', '#bMiruList': 'kifu' };
  p.tap = async (sel, o) => {
    const at = await p.evaluate(() => ({ start: document.getElementById('startOv').classList.contains('on'), cfg: document.getElementById('cfgOv').classList.contains('on'), hd: document.getElementById('hdOv').classList.contains('on'), tab: document.querySelector('#startTabs .on').dataset.tab }));
    if (at.start && !at.hd) {
      const inCfg = /^#(segOpp|segSide|hdBtn)/.test(sel), tab = inCfg ? 'game' : HOME[sel];
      if (at.cfg && !inCfg && sel !== '#cfgClose') await tap('#cfgClose');
      if (tab && at.tab !== tab) await tap(`#startTabs button[data-tab="${tab}"]`);
      if (inCfg && !at.cfg) await tap('#bCfg');
    }
    return tap(sel, o);
  };
  return p;
}
// iPhone 16 Plus の大きさ (430x932・上 59 / 下 34 の安全域つき) で開く。store は開く前に入れておく保存
async function open(kit, store) {
  const ctx = await kit.browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => kit.errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') kit.errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } }).catch(() => {});
  if (store) await p.addInitScript((s) => { if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1'); for (const k in s) localStorage.setItem(k, s[k]); }, store);
  await p.goto(kit.URL, { waitUntil: 'load' }); await kit.settle(p); nav(p);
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

async function taikai(kit) {
  const { ok, section } = kit; section('大会モード'); const F = require('./kifu.js');
  const old = { onishogi_kifs: JSON.stringify([rec({})]), onishogi_pref: '{"side":1,"eng":0}', onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }) };
  const p = await open(kit, old); p.tag = 'f';
  const ck = () => p.evaluate(() => window.__app.clock()), set = (o) => p.evaluate((x) => window.__app.clock(x), o), save = () => p.evaluate(() => JSON.parse(localStorage.getItem('onishogi')));
  const turn = (n) => wait(p, (k) => { const c = window.__app.clock(); return JSON.parse(localStorage.getItem('onishogi')).moves.length === k && c && !c.busy && c.run; }, n);
  const mv = async (a, b) => { await p.tap(cell(...a)); await p.tap(cell(...b)); };
  await p.waitForTimeout(900);
  const f0 = await p.evaluate(fits, '#bTaikai'), f1 = await p.evaluate(fits, '#bStart'), one = await p.evaluate(() => { const a = document.getElementById('bTaikai'), b = document.getElementById('bStart'); return { top: Math.round(document.getElementById('startTabs').getBoundingClientRect().top), h: [a, b].every((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().height < 64), side: document.querySelector('#segSide .on').dataset.v, cont: document.getElementById('bResume').textContent }; });
  ok(f0.ok && f1.ok && one.h && one.top > 600, `「対局をはじめる」の横に「大会モード」があり、絵の駒を隠さない (タブの上 ${one.top}・高さ ${f0.h})`);
  ok(one.side === '1' && one.cont === 'つづきから', '前の版の設定と指しかけの対局は、そのまま'); await p.shot('はじめの画面');
  await p.tap('#bResume'); ok(await wait(p, () => document.querySelectorAll('#study .cand').length === 3) && await ck() === null, 'ふつうの対局には時計が出ず、候補手はいままでどおり出る');
  await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign');
  await p.tap('#segSide button[data-v="0"]'); await p.tap('#bTaikai'); await p.waitForTimeout(150); const fc = await p.evaluate(fits, '#tkClose'); await p.shot('持ち時間をえらぶ');
  ok(fc.ok && await p.locator('#tkList button').count() === 4 && await p.evaluate(() => document.querySelector('#tkList .on').dataset.id) === '10-30', `持ち時間を 4 つから選べて、札は画面に収まる (下 ${fc.bottom})`);
  await p.tap('#tkStart'); await p.waitForTimeout(700); const c0 = await ck(), card = await p.evaluate(() => document.getElementById('ckOv').innerText.replace(/\s+/g, ' ')); await p.shot('はじまる前');
  ok(c0.card === 'start' && !c0.run && c0.t[0] === 600000 && /先手/.test(card) && /10分 切れたら1手30秒/.test(card), `「おねがいします」を押すまで時計は動かない (${card})`);
  await p.tap('#ckGo'); await p.waitForTimeout(1500); const c1 = await ck(); await p.shot('大会モードの対局');
  // 形勢・候補手・良し悪しが、画面のどこにも出ていないこと
  const hint = () => { const v = (e) => e && e.getClientRects().length > 0, t = document.getElementById('app').innerText; return { t: t.replace(/\s+/g, ' '), bad: /%|評価|候補\d|読み \d|最善|好手|悪手|疑問手|まずまず|おすすめ|有利|優勢|勝勢|互角|詰みが見え|定跡/.test(t) || !!document.querySelector('#study .cand,#study .st-pct,#study .st-eye'), btns: [...document.querySelectorAll('.ctrl button')].filter(v).map((b) => b.textContent.trim()).join(',') }; };
  const h1 = await p.evaluate(hint), fp = await p.evaluate(fits, '#ckMe'), fa = await p.evaluate(fits, '#ckAi'), fb = await p.evaluate(fits, '#bResign');
  ok(c1.run && c1.t[0] < 599500 && c1.t[0] > 595000 && c1.t[1] === 600000, `あなたの番は、あなたの時計だけが減る (${Math.round(c1.t[0] / 100) / 10} 秒)`);
  ok(!h1.bad && h1.btns === '投了' && fp.ok && fa.ok && fb.ok && fp.h >= 90, `形勢・候補手・「まった」が出ない。時計とボタンは画面に収まる (${h1.btns}・時計 ${fp.h}pt・下 ${fb.bottom})`);
  await mv([7, 7], [7, 6]); await p.waitForTimeout(250); const h2 = await p.evaluate(hint); await p.shot('水匠の番'); const got = await turn(2), c2 = await ck(), h3 = await p.evaluate(hint);
  ok(got && !h2.bad && !h3.bad && c2.t[1] < 598000 && c2.t[1] > 590000, `水匠の番は水匠の時計が減り、いつもどおり 3 秒ほど考える (使った時間 ${Math.round((600000 - c2.t[1]) / 100) / 10} 秒)`);
  ok(/あなたの番です/.test(h3.t) && !(await p.evaluate(() => document.querySelector('#status .gr'))), `水匠が指したあとも、あなたの手の良し悪しは出ない (${await p.evaluate(() => document.getElementById('status').textContent)})`);
  { // 裏に回す → 時計が止まり、盤が見えない。閉じて開き直しても、残り時間のまま
    await set({ t: [75000, 500000] });
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => window.__hid, configurable: true }); window.__hid = true; document.dispatchEvent(new Event('visibilitychange')); });
    const a = await ck(); await p.waitForTimeout(1200); const b = await ck(); await p.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); });
    const seen = await p.evaluate(() => { const r = document.getElementById('board').getBoundingClientRect(), e = document.elementFromPoint(r.left + 40, r.top + 40), bg = getComputedStyle(document.getElementById('ckOv')).backgroundColor; return { cover: !!e.closest('#ckOv'), bg }; }); await p.shot('止まっているところ');
    ok(a.card === 'pause' && a.t[0] === b.t[0] && seen.cover && /^rgb\(/.test(seen.bg), `裏に回すと時計が止まり、もどっても「つづける」まで盤は見えない (残り ${Math.round(b.t[0] / 1000)} 秒)`);
    await p.reload(); await kit.settle(p); const lb = await p.evaluate(() => document.getElementById('bResume').textContent); await p.shot('つづきがあるとき'); await p.tap('#bResume'); await p.waitForTimeout(400); const c = await ck();
    ok(lb === '大会のつづき' && c.card === 'pause' && !c.run && Math.abs(c.t[0] - a.t[0]) < 1500 && Math.abs(c.t[1] - 500000) < 10, `閉じても「大会のつづき」から、同じ残り時間で指せる (${Math.round(c.t[0] / 1000)} 秒)`);
    await p.tap('#ckGo'); await turn(2); const h = await p.evaluate(hint); ok(!h.bad && h.btns === '投了', 'つづきから指しても、形勢と候補手は出ない');
  }
  { // 秒読み
    await set({ t: [900, 500000] }); await p.waitForTimeout(1300); const a = await ck(), t = await p.evaluate(() => ({ b: document.querySelector('#ckMe b').textContent, s: document.querySelector('#ckMe small').textContent, note: document.getElementById('ckNote').textContent, toast: document.getElementById('toast').classList.contains('on') })); await p.shot('秒読み');
    ok(a.t[0] === 0 && a.u > 28000 && a.run && /^(29|30)$/.test(t.b) && /秒読み/.test(t.s) && /なくなりました/.test(t.note) && !t.toast, `持ち時間がなくなると秒読みになり、時計に重ならずに知らせが出る (${t.b} ${t.s}・${t.note})`);
    await set({ u: 9400 }); await p.waitForTimeout(300); const low = await p.evaluate(() => document.getElementById('ckMe').className); await p.shot('残り10秒');
    ok(/low/.test(low), '残り 10 秒で時計が赤くなる');
    await mv([8, 8], [3, 3]); await p.waitForTimeout(100); await set({ u: 30000 }); await p.tap('#pY'); await turn(4); const b = await ck();
    ok(b.t[0] === 0 && b.u > 25000, `指すと、次の手の秒読みは 30 秒から (${Math.round(b.u / 100) / 10})`);
  }
  { // 時間切れ (成るか聞かれている最中でも切れる) → 結果 → グラフ → 分かれ目
    await p.tap('#bResign'); await set({ u: 500 }); const end = await wait(p, () => !!JSON.parse(localStorage.getItem('onishogi')).over, null, 5000); await p.waitForTimeout(800);
    const e = await p.evaluate(() => ({ t: document.getElementById('ebT').textContent, p: document.getElementById('ebP').textContent, r: document.getElementById('resignOv').classList.contains('on'), fork: !!document.querySelector('.st-fork'), pct: /%/.test(document.getElementById('study').innerText), btns: [...document.querySelectorAll('.ctrl button')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()).join(',') })); await p.shot('時間切れ');
    ok(end && /負け/.test(e.t) && /時間切れ/.test(e.p) && !e.r && e.fork && e.pct && e.btns === '棋譜,もう一局' && (await p.evaluate(fits, '#bResign')).ok, `秒読みが切れると負け。ここで形勢と「分かれ目からもう一回」が出る (${e.t} ${e.p}・${e.btns})`);
    await p.tap('#bEndOpen'); await p.waitForTimeout(200); await p.shot('結果'); const g = await p.evaluate(() => !!document.querySelector('#endGraph .eg-line') && !document.getElementById('bEndFork').hidden); await p.tap('#bSave'); await p.tap('#bEndKif');
    const kif = await p.evaluate(() => document.getElementById('kifText').value), G = F.parse(kif); await p.tap('#bPrint'); await p.waitForTimeout(500); await p.tap('#bPrintClose'); await p.tap('#bKifClose');
    ok(g && /持ち時間：10分 切れたら1手30秒/.test(kif) && /5 切れ負け/.test(kif) && /4手で後手の勝ち/.test(kif) && G.moves.length === 4 && !G.notes.length, '結果の札に形勢グラフが出て、棋譜には持ち時間と「切れ負け」が入る (ほかのソフトの形で読み直せる)');
    await p.tap('.st-fork'); const fk = await wait(p, () => window.__app.review() && window.__app.review().pts.length > 0), noCk = await ck(); await p.shot('分かれ目'); const at = await p.evaluate(() => window.__app.review().pts[0]);
    await p.tap('.rv-x'); await p.waitForTimeout(200); const again = await p.evaluate(() => /時間切れ/.test(document.getElementById('ebP').textContent) && !!document.querySelector('.st-fork'));
    await p.tap('.st-fork'); await wait(p, () => !!document.querySelector('#review .rv-go')); await p.tap('#review .rv-go'); if (await p.evaluate(() => document.getElementById('rvOv').classList.contains('on'))) await p.tap('#rvPlain');
    const cands = await wait(p, () => document.querySelectorAll('#study .cand').length === 3), s = await save();
    ok(fk && at.p === 2 && noCk === null && again && cands && s.moves.length === 2 && !s.clk && await ck() === null, `大会の将棋の分かれ目 (${at.p + 1}手目) から、時計なし・候補手ありで指し直せる`);
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#bRecs'); const row = await p.evaluate(() => document.getElementById('recList').innerText); await p.shot('保存した棋譜');
    ok(/負け\(時間切れ\)[\s\S]*4手 ・ 大会/.test(row) && /先手 ・ 10手(?! ・ 大会)/.test(row), '保存した棋譜に「大会」と出て、前の版の棋譜もそのまま並ぶ'); await p.tap('#bRecClose');
  }
  { // 後手: 「おねがいします」まで水匠は指さない。切れ負けの水匠の時計・投了
    await p.tap('#segSide button[data-v="1"]'); await p.tap('#bTaikai'); await p.tap('#tkList button[data-id="10-0"]'); await p.tap('#tkStart'); await p.waitForTimeout(4500); const a = await save(); await p.tap('#ckGo'); const y = await turn(1); await p.shot('後手の切れ負け');
    ok(a.moves.length === 0 && y && /切れたら負け/.test(await p.evaluate(() => document.getElementById('ckMe').innerText)), '後手でも「おねがいします」のあとに水匠が指しはじめる');
    await set({ t: [600000, 700] }); const over = await wait(p, () => { const o = JSON.parse(localStorage.getItem('onishogi')).over; return o && o.reason === '時間切れ' && o.winner === 0; }, null, 5000); ok(over, '切れ負けは、持ち時間がなくなったところで負け');
    await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#bTaikai'); ok(await p.evaluate(() => document.querySelector('#tkList .on').dataset.id) === '10-0', '前にえらんだ持ち時間を覚えている'); await p.tap('#tkClose');
    await p.tap('#hdBtn'); await p.tap('#hdList button[data-n="二枚落ち"]'); await p.tap('#bTaikai'); await p.tap('#tkStart'); await p.waitForTimeout(300); await p.tap('#ckGo'); const z = await turn(1), cz = await ck(); await p.shot('駒落ちの大会モード');
    ok(z && cz.t[1] < 600000 && cz.run, '駒落ちでも大会モードで指せる'); await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => /投了/.test(document.getElementById('ebP').textContent)) && await p.evaluate(() => { const c = window.__app.clock(); return !c.run; }), '投了でも終われて、時計は止まる');
    await p.tap('#bResign'); await p.tap('#segSide button[data-v="0"]'); await p.tap('#bStart'); ok(await wait(p, () => document.querySelectorAll('#study .cand').length === 3) && await ck() === null && await p.evaluate(() => document.getElementById('bUndo').getClientRects().length > 0), 'そのあと「対局をはじめる」と、いつもの対局 (候補手・まった あり)');
  }
  await p.context().close();
  { // 版を上げても、水匠 (62MB) を取り直さない: 前の版の入れ物から移す
    const q = await open(kit); q.tag = 'g';
    await q.evaluate(async () => { // 前の版 (v44) の入れ物に水匠が入っている端末をまねる
      const r = await navigator.serviceWorker.getRegistration(); await r.unregister(); for (const k of await caches.keys()) await caches.delete(k);
      const c = await caches.open('onishogi-v44'); await c.put(new Request(new URL('yaneuraou.halfkp.wasm', location.href)), new Response('mae-no-suisho', { headers: { 'x-old': '1' } })); await c.put('./core.js', new Response('old'));
    });
    await q.reload(); await kit.settle(q);
    const moved = await wait(q, async () => { const k = await caches.keys(); return !k.includes('onishogi-v44') && k.some((x) => x.startsWith('onishogi-engine')); }, null, 15000);
    const v = await q.evaluate(async () => { const r = await fetch('yaneuraou.halfkp.wasm'); return { x: r.headers.get('x-old'), t: (await r.text()).slice(0, 20), core: (await (await fetch('core.js')).text()).length > 1000, keys: await caches.keys() }; });
    ok(moved && v.x === '1' && v.t === 'mae-no-suisho' && v.core, `新しい版にしても、端末にある水匠をそのまま使う (取り直さない。${v.keys.join(' ')})`);
    await q.context().close();
  }
}

// 相手をえらぶ (水匠 / つようら王)
async function aite(kit) {
  const { ok, section } = kit; section('相手をえらぶ (つようら王)'); const F = require('./kifu.js');
  const old = { onishogi_kifs: JSON.stringify([rec({})]), onishogi_pref: '{"side":0,"eng":0,"hd":null}', onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }) };
  const p = await open(kit, old); p.tag = 'h';
  const reqs = []; p.on('request', (r) => { if (/tsuyoura\/engine\/|halfkp\.wasm/.test(r.url())) reqs.push(r.url().replace(/.*\//, '')); });
  const nm = (q = p) => q.evaluate(() => document.getElementById('aiName').textContent), save = (q = p) => q.evaluate(() => JSON.parse(localStorage.getItem('onishogi')));
  const turn = (n, q = p) => wait(q, (k) => JSON.parse(localStorage.getItem('onishogi')).moves.length === k && document.querySelectorAll('#study .cand').length === 3, n);
  const mv = async (a, b, q = p) => { await q.tap(cell(...a)); await q.tap(cell(...b)); };
  { // えらぶ所
    await p.waitForTimeout(900);
    const s0 = await p.evaluate(() => ({ on: document.querySelector('#segOpp .on').textContent, top: Math.round(document.getElementById('startTabs').getBoundingClientRect().top), cr: document.getElementById('credit').textContent, r: document.getElementById('bResume').textContent }));
    const fs0 = await Promise.all(['#bCfg', '#bStart', '#bTaikai', '#bResume', '#bLic'].map((x) => p.evaluate(fits, x))); await p.shot('はじめの画面 水匠');
    await p.tap('#bCfg'); await p.waitForTimeout(150); fs0.push(...await Promise.all(['#segOpp button[data-v="0"]', '#segOpp button[data-v="2"]', '#hdBtn', '#cfgClose'].map((x) => p.evaluate(fits, x)))); await p.shot('相手と手番をえらぶ'); await p.tap('#cfgClose');
    ok(s0.on === '水匠' && /水匠5/.test(s0.cr) && s0.r === 'つづきから', `前の版から来た人は、相手が「水匠」のまま。指しかけの対局も残る (${s0.on}・${s0.r})`);
    ok(fs0.every((f) => f && f.ok) && fs0[6].h >= 44 && s0.top >= 600, `相手をえらぶ 2 つのボタンと、ほかのボタンが画面に収まり、絵の駒を隠さない (タブの上 ${s0.top}・高さ ${fs0[6].h}・下 ${fs0[3].bottom})`);
    const hs = []; for (const t of ['senkei', 'tsume', 'kifu', 'game']) { await p.tap(`#startTabs button[data-tab="${t}"]`); await p.waitForTimeout(80); hs.push(await p.evaluate(() => Math.round(document.getElementById('startTabs').getBoundingClientRect().top))); if (t !== 'game') await p.shot('タブ ' + t); }
    ok(new Set(hs).size === 1, `対局・戦型・詰将棋・棋譜のタブを切りかえても、高さが変わらない (${hs})`);
    await p.tap('#segOpp button[data-v="2"]'); const s1 = await p.evaluate(() => ({ on: document.querySelector('#segOpp .on').textContent, cr: document.getElementById('credit').textContent, note: document.getElementById('engNote').textContent, font: document.fonts.check('18px StartUI', '相手つようら王') })); await p.shot('はじめの画面 つようら王');
    ok(s1.on === 'つようら王' && /11micro/.test(s1.cr) && !s1.note && reqs.length === 0, `「つようら王」をえらべる。えらんだだけでは何も取りにいかない (${s1.cr})`);
    await p.tap('#bLic'); await p.waitForTimeout(200); await p.shot('エンジンとライセンス'); const got = [];
    for (let i = 0; i < await p.locator('#licList button').count(); i++) { await p.locator('#licList button').nth(i).tap(); await wait(p, () => document.getElementById('licText').textContent.length > 300, null, 8000); got.push(await p.evaluate(() => document.getElementById('licText').textContent.length)); if (i === 2) await p.shot('加えた変更'); const f = await p.evaluate(fits, '#licClose'); if (!f.ok) got.push(-1); await p.tap('#licClose'); }
    await p.tap('#licClose');
    ok(got.length === 5 && got.every((n) => n > 300) && await p.evaluate(() => !document.getElementById('licOv').classList.contains('on')), `ライセンス (GPLv3・MIT)・ソース・加えた変更を、アプリの中で読める (字の数 ${got})`);
  }
  { // 対局
    await p.tap('#bStart'); await p.waitForTimeout(250); await p.shot('はじめたところ'); const t0 = await turn(0), id = await p.evaluate(() => window.__app.engineId());
    ok(t0 && await nm() === 'つようら王' && /SFNN/.test(id), `つようら王と対局が始まり、候補手が 3 つ出る (${id})`);
    ok(['nn.bin', 'progress.bin', 'yaneuraou.wasm'].every((f) => reqs.includes(f)) && !reqs.some((f) => /halfkp/.test(f)), `始めたときに、つようら王だけを取りにいく (水匠の 62MB は取らない。${reqs.join(' ')})`);
    await p.waitForTimeout(2500); const d1 = await p.evaluate(() => (document.querySelector('.st-ev').textContent.match(/読み (\d+)手/) || [])[1]); await p.shot('つようら王との対局');
    const c = await p.evaluate(() => [...document.querySelectorAll('#study .cand')].map((b) => b.querySelector('.mv').textContent + b.querySelector('.cv').textContent)), sp = await p.evaluate(() => { const e = document.querySelector('.st-pct'), a = e.querySelector('.ai').getBoundingClientRect(), b = e.querySelector('.st-bar').getBoundingClientRect(); return { h: Math.round(a.height), bar: Math.round(b.width), r: a.right <= innerWidth - 10, t: e.innerText.replace(/\s+/g, ' ') }; });
    ok(+d1 >= 12 && new Set(c.map((x) => x.slice(0, 4))).size === 3, `候補手は読みを止めずに深くなる (読み ${d1}手・${c.join(' / ')})`);
    ok(sp.h < 30 && sp.bar > 90 && sp.r && /つようら王/.test(sp.t), `見込みの棒の横の名前が折り返さない (${sp.t}・棒 ${sp.bar}pt)`);
    const a = Date.now(); await mv([7, 7], [7, 6]); await wait(p, () => JSON.parse(localStorage.getItem('onishogi')).moves.length === 2); const ms = Date.now() - a; await p.shot('つようら王が指した');
    ok(ms > 2500 && ms < 6000, `指すと候補手の読みがすぐ止まり、つようら王が 3 秒ほど考えて指す (${ms} ms)`);
    await turn(2); const gr = await p.evaluate(() => (document.querySelector('#status .gr') || {}).innerText || ''); ok(/７六歩は/.test(gr), `あなたの手の良し悪しも出る (${gr.replace(/\s+/g, ' ')})`);
    await p.locator('#study .cand').nth(1).tap(); const pv = await p.evaluate(() => document.getElementById('pvCount').textContent); await p.tap('#pvClose'); ok(/^1 \/ \d/.test(pv), `候補手を押すと、読み筋を盤で追える (${pv})`);
    await p.waitForTimeout(500); const b = Date.now(); await p.tap('#bUndo'); const u = await turn(0); ok(u && Date.now() - b < 4000, `「まった」もすぐ効く (${Date.now() - b} ms)`);
    await mv([7, 7], [7, 6]); await p.waitForTimeout(400); await p.tap('#bUndo'); ok(await turn(0), 'つようら王が考えている最中の「まった」でも、もとにもどる'); await mv([7, 7], [7, 6]); await turn(2);
    await p.reload(); await kit.settle(p); const s = await save(); await p.tap('#bResume');
    ok(s.eng === 2 && await turn(2) && await nm() === 'つようら王' && await p.evaluate(() => document.querySelector('#segOpp .on').textContent) === 'つようら王', '閉じて開き直しても、つようら王との対局の「つづきから」。えらんだ相手も覚えている');
    await p.waitForTimeout(1000); await mv([8, 8], [3, 3]); if (await p.evaluate(() => document.getElementById('proOv').classList.contains('on'))) await p.tap('#pY'); await turn(4);
  }
  { // 負け → 結果 → 保存 → 分かれ目 (つようら王が読む) → 指し直し
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(700); const e = await p.evaluate(() => document.getElementById('ebP').textContent); await p.shot('負けたあと'); await p.tap('#bEndOpen'); await p.tap('#bSave'); await p.tap('#bEndKif');
    const kif = await p.evaluate(() => document.getElementById('kifText').value), k = await p.evaluate(() => JSON.parse(localStorage.getItem('onishogi_kifs'))); await p.tap('#bPrint'); await p.waitForTimeout(500); await p.shot('印刷用'); await p.tap('#bPrintClose'); await p.tap('#bKifClose');
    ok(/つようら王の勝ち/.test(e) && /後手：つようら王/.test(kif) && F.parse(kif).moves.length === 4 && k.length === 2 && k[0].opp === 'つようら王' && k[1].opp === '水匠', '結果と棋譜に「つようら王」と入り、前の棋譜は「水匠」のまま');
    await p.tap('.st-fork'); const f = await wait(p, () => window.__app.review() && window.__app.review().pts.length > 0), n1 = await nm(); await p.shot('分かれ目'); await p.tap('#review .rv-go'); if (await p.evaluate(() => document.getElementById('rvOv').classList.contains('on'))) await p.tap('#rvPlain');
    ok(f && n1 === 'つようら王' && await turn(2) && (await save()).eng === 2, '「分かれ目からもう一回」は、つようら王が読んで、つようら王と指し直せる');
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#bRecs'); const row = await p.evaluate(() => document.getElementById('recList').innerText); await p.shot('保存した棋譜');
    ok(/4手 ・ つようら王/.test(row) && /10手(?! ・ つようら王)/.test(row), '保存した棋譜の一覧で、つようら王との対局が分かる');
    await p.locator('#recList .recopen').nth(0).tap(); await p.tap('#bKifFork'); await wait(p, () => !!document.querySelector('#review .rv-go')); const n2 = await nm(); await p.tap('.rv-x'); await p.waitForTimeout(150);
    await p.locator('#recList .recopen').nth(1).tap(); await p.tap('#bKifFork'); await wait(p, () => !!document.querySelector('#review .rv-go')); const n3 = await nm(); await p.tap('.rv-x'); await p.tap('#bRecClose');
    ok(n2 === 'つようら王' && n3 === '水匠', `保存した棋譜の分かれ目は、その対局の相手が読む (${n2}・${n3})`);
  }
  { // 棋譜をみてもらう: 読むのは水匠。ここから指すと、えらんだ相手と
    const K = require('./kit.js'); await p.evaluate(() => window.__app.miruTime(150, 400));
    await p.tap('#startTabs button[data-tab="kifu"]'); await p.tap('#bMiru'); await p.fill('#impText', F.writeKif(F.fromMoves(K.START, toMoves(TAIKAI), { 先手: 'ひな', 後手: 'あいて' }))); await p.tap('#impGo'); await p.tap('#kiGo');
    const done = await wait(p, () => window.__app.review() && !window.__app.review().busy), id = await p.evaluate(() => window.__app.engineId()), v = await p.evaluate(() => window.__app.review()); await p.shot('棋譜をみてもらう');
    ok(done && /Suisho5/.test(id) && v.pts.length > 0, `「棋譜をみてもらう」は、つようら王をえらんでいても水匠がみる (悪かった手 ${v.pts.length})`);
    await p.tap('.rv-step .rv-go'); if (await p.evaluate(() => document.getElementById('rvOv').classList.contains('on'))) await p.tap('#rvPlain');
    const n = await save(); ok(await turn(v.p) && await nm() === 'つようら王' && n.eng === 2, 'その局面から、えらんでいる相手 (つようら王) と指せる');
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#startTabs button[data-tab="game"]');
  }
  { // 駒落ち・大会モード
    await p.tap('#hdBtn'); await p.waitForTimeout(100); const note = await p.evaluate(() => document.getElementById('hdNote').textContent); await p.shot('駒落ちをえらぶ'); await p.tap('#hdList button[data-n="二枚落ち"]'); await p.tap('#bStart');
    ok(/^つようら王が駒を/.test(note) && await turn(1), '駒落ち (二枚落ち) でも、つようら王が上手で先に指す'); await p.shot('二枚落ち'); await mv([7, 7], [7, 6]); ok(await turn(3), '駒落ちのつづきも指せる');
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign');
    await p.tap('#segSide button[data-v="1"]'); await p.tap('#bTaikai'); await p.tap('#tkStart'); await p.waitForTimeout(300); await p.tap('#ckGo');
    const go = await wait(p, () => { const c = window.__app.clock(); return c && !c.busy && JSON.parse(localStorage.getItem('onishogi')).moves.length === 1; }), ck = await p.evaluate(() => window.__app.clock()), t = await p.evaluate(() => { const v = (e) => e.scrollWidth <= e.clientWidth; return { t: document.getElementById('ckAi').innerText.replace(/\s+/g, ' '), fit: v(document.getElementById('ckAi')), bad: /%|評価|候補\d|読み \d/.test(document.getElementById('app').innerText) }; }); await p.shot('大会モード');
    ok(go && /つようら王/.test(t.t) && t.fit && !t.bad && ck.t[0] < 598500 && ck.t[0] > 590000, `大会モードでもつようら王と指せる。時計が減り、形勢と候補手は出ない (つようら王の残り ${Math.round(ck.t[0] / 100) / 10} 秒)`);
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign');
  }
  { // 水匠にもどす。そのあとまたつようら王
    await p.tap('#segOpp button[data-v="0"]'); await p.tap('#segSide button[data-v="0"]'); await p.tap('#bStart'); const a = await turn(0) && await nm() === '水匠' && /Suisho5/.test(await p.evaluate(() => window.__app.engineId())); await mv([2, 7], [2, 6]); const b = await turn(2);
    ok(a && b && (await save()).eng === 0, '「水匠」にもどすと、いままでどおり水匠と指せる');
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign'); await p.tap('#segOpp button[data-v="2"]'); await p.tap('#bStart'); ok(await turn(0) && await nm() === 'つようら王', 'つようら王へ、何度でも切りかえられる');
  }
  { // 1 局さいごまで (こちらは決まった順のでたらめな手)。指せない手が返らない・終わりまで止まらない
    await p.evaluate(() => window.__app.think(150)); let n = 0, r = 7, err = '';
    for (;;) {
      const g = await p.waitForFunction((k) => { const s = JSON.parse(localStorage.getItem('onishogi')); return (s.over || s.moves.length >= k) && { over: s.over, n: s.moves.length }; }, n, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => null);
      if (!g) { err = '止まった ' + n; break; } if (g.over || g.n > 240) { n = g.n; err = g.over ? '' : '長すぎ'; break; }
      const L = await p.evaluate(() => window.__app.tsume().legal); if (!L.length) { await p.waitForTimeout(50); continue; }
      r = (r * 1103515245 + 12345) % 2147483648; const u = L[r % L.length];
      if (u[1] === '*') await p.tap(`#handBot .hk[data-t="${' PLNSGBR'.indexOf(u[0])}"]`); else await p.tap(cell(+u[0], 'abcdefghi'.indexOf(u[1]) + 1));
      await p.tap(cell(+u[2], 'abcdefghi'.indexOf(u[3]) + 1)); if (await p.evaluate(() => document.getElementById('proOv').classList.contains('on'))) await p.tap(u[4] ? '#pY' : '#pN');
      n = g.n + 2;
    }
    const o = (await save()).over; await p.waitForTimeout(500); await p.shot('終局'); ok(!err && o && o.winner === 1, `でたらめに指すと、つようら王が ${n} 手で勝って終わる (${o && o.reason}${err})`);
  }
  { // 取った物は端末に残り、圏外でも指せる
    await p.context().setOffline(true); await p.reload().catch(() => {}); await kit.settle(p); await p.evaluate(() => { if (!document.getElementById('startOv').classList.contains('on')) document.getElementById('bResign').click(); }); await p.tap('#bStart');
    ok(await turn(0) && await nm() === 'つようら王', '一度遊べば、ネットにつながらなくてもつようら王と指せる'); await p.context().close();
  }
  { // はじめてなのに圏外: 内蔵AI に代わり、つながってから始め直すと使える
    const before = kit.errors.length, q = await open(kit); await q.waitForTimeout(500); await q.context().setOffline(true); await q.tap('#segOpp button[data-v="2"]'); await q.tap('#bStart'); await q.tap(cell(7, 7)); await q.tap(cell(7, 6));
    const x = await wait(q, () => { const s = JSON.parse(localStorage.getItem('onishogi')); return s.eng === 1 && s.moves.length === 2; }, null, 30000), t = await nm(q); await q.context().setOffline(false);
    await q.tap('#bResign'); await q.tap('#bResignYes'); await q.waitForTimeout(300); await q.tap('#bResign'); await q.tap('#bStart'); const y = await turn(0, q) && await nm(q) === 'つようら王';
    kit.errors.splice(before, kit.errors.length, ...kit.errors.slice(before).filter((m) => !/Failed to load resource|ERR_INTERNET|Failed to fetch/.test(m))); // 圏外にしたための知らせは数えない
    ok(x && t === 'ふつうのAI' && y, `はじめてなのに圏外なら内蔵AI で指せて (${t})、つながってから始め直すとつようら王になる`); await q.context().close();
  }
  { // サービスワーカーが使えない (水匠が動かない) 端末でも、つようら王は動く
    const ctx = await kit.browser.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), q = nav(await ctx.newPage()); await q.goto(kit.URL, { waitUntil: 'load' }); await q.waitForTimeout(500);
    const n0 = await q.evaluate(() => document.getElementById('engNote').textContent); await q.tap('#segOpp button[data-v="2"]'); const n1 = await q.evaluate(() => document.getElementById('engNote').textContent); await q.tap('#bStart'); const a = await turn(0, q); await q.waitForTimeout(3500); await mv([7, 7], [7, 6], q); const b = await turn(2, q);
    ok(/つようら王は使えます/.test(n0) && !n1 && a && b && await nm(q) === 'つようら王', `水匠が動かない端末でも、つようら王とは指せる (${n0})`); await ctx.close();
  }
}

// 戦型の練習と、はじめの画面の整理 (2026-12)
async function senkei(kit) {
  const { ok, section } = kit; section('戦型の練習'); const K = require('./senkei.js');
  const old = { onishogi_kifs: JSON.stringify([rec({})]), onishogi_pref: '{"side":1,"eng":0,"hd":null}', onishogi: JSON.stringify({ evals: [], player: 0, level: 1, eng: 0, moves: toMoves('2g2f 8c8d'), kif: ['２六歩(27)', '８四歩(83)'], over: null }) };
  const sk = (q) => q.evaluate(() => window.__app.senkei());
  const mine = (q, n, t) => wait(q, (k) => { const s = window.__app.senkei(); return s && (s.stop === 'fin' || s.over || (s.mine && s.g && s.n >= k)); }, n, t || 60000);
  // USI のとおりに指で指す
  const play = async (q, u, side) => {
    const f = (x) => cell(+x[0], 'abcdefghi'.indexOf(x[1]) + 1, side === 1);
    if (u[1] === '*') await q.tap(`#handBot .hk[data-t="${' PLNSGBR'.indexOf(u[0])}"]`); else await q.tap(f(u));
    await q.tap(f(u.slice(2, 4))); if (await q.evaluate(() => document.getElementById('proOv').classList.contains('on'))) await q.tap(u[4] ? '#pY' : '#pN');
  };
  // 光っているマス (動かす駒・行き先) が、案内の手と合っているか
  const glow = (q) => q.evaluate(() => ({ to: [...document.querySelectorAll('#board .cell.skto')].map((c) => +c.dataset.i), fr: [...document.querySelectorAll('#board .cell.skfr')].map((c) => +c.dataset.i), hand: [...document.querySelectorAll('#handBot .hk.skfr')].map((c) => +c.dataset.t) }));
  const idx = (x, side) => { const r = 'abcdefghi'.indexOf(x[1]), c = 9 - +x[0]; return side ? 80 - (r * 9 + c) : r * 9 + c; };
  const lit = (g, u, side) => g.to.length === 1 && g.to[0] === idx(u.slice(2), side) && (u[1] === '*' ? g.fr.length === 0 && g.hand[0] === ' PLNSGBR'.indexOf(u[0]) : g.fr.length === 1 && g.fr[0] === idx(u, side));
  // 盤の下の板: 字が切れない・板と下のボタンが画面に収まる
  const panel = (q) => q.evaluate(() => { const e = document.getElementById('study'), r = e.getBoundingClientRect(), c = document.querySelector('.ctrl').getBoundingClientRect(), cut = [...e.querySelectorAll('.sk-card,.sk-card *,.sk-foot *,.st-form,.st-ev,.sk-note,.rv-btns button,.sk-cands .cand')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map((x) => x.textContent);
    const card = e.querySelector('.sk-card'), kr = card && card.getBoundingClientRect(), out = [...e.children].filter((x) => x.getBoundingClientRect().bottom > r.bottom + 0.5).length + (card ? [...card.children].filter((x) => x.offsetHeight && (x.getBoundingClientRect().bottom > kr.bottom || x.getBoundingClientRect().top < kr.top)).length : 0); return { cut, out, h: Math.round(r.height), gap: Math.round(c.top - r.bottom), bottom: Math.round(c.bottom), ok: !cut.length && !out && c.top >= r.bottom && c.bottom <= innerHeight - 21.5 }; });
  const start = async (q, id, side, free) => { if (await q.evaluate(() => document.getElementById('tabSenkei').hidden)) await q.tap('#startTabs button[data-tab="senkei"]'); await q.tap('#bSenkei'); await q.tap(`#skList button[data-id="${id}"]`); await q.tap(`#segSkSide button[data-v="${side}"]`); await q.tap(`#segSkOpp button[data-v="${free ? 1 : 0}"]`); await q.tap('#skStart'); };

  const p = await open(kit, old); p.tag = 'i';
  { // はじめの画面: 対局の区画は 3 段だけ。前からの入口はどれも残っている
    await p.waitForTimeout(900);
    const a = await p.evaluate(() => { const v = (e) => e.getClientRects().length > 0, g = document.getElementById('tabGame'), rows = [...new Set([...g.querySelectorAll('button')].filter(v).map((b) => Math.round(b.getBoundingClientRect().top)))];
      return { rows: rows.length, btn: [...g.querySelectorAll('button')].filter(v).length, cfg: document.getElementById('bCfg').innerText.replace(/\s+/g, ' '), tabs: [...document.querySelectorAll('#startTabs button')].map((b) => b.textContent.trim()).join('・'), top: Math.round(document.getElementById('startTabs').getBoundingClientRect().top), cont: document.getElementById('bResume').textContent, cut: [...document.querySelectorAll('.startBottom button')].filter((b) => v(b) && b.scrollWidth > b.clientWidth).map((b) => b.textContent) }; }); await p.shot('はじめの画面');
    ok(a.rows === 3 && a.btn === 4 && a.tabs === '対局・戦型・詰将棋・棋譜' && !a.cut.length && a.top >= 625, `対局の区画は 3 段・ボタン 4 つ (前は 4 段・10 個)。タブは ${a.tabs}。絵の駒がもっと見える (タブの上 ${a.top}。前は 604)`);
    ok(/水匠/.test(a.cfg) && /後手/.test(a.cfg) && a.cont === 'つづきから', `えらんでいる相手と手番が 1 行で出る。前の版の設定と指しかけの対局はそのまま (${a.cfg})`);
    const seen = []; await p.tap('#bCfg'); await p.waitForTimeout(150); for (const s of ['#segOpp button[data-v="0"]', '#segOpp button[data-v="2"]', '#segSide button[data-v="0"]', '#segSide button[data-v="1"]', '#segSide button[data-v="2"]', '#hdBtn', '#cfgClose']) seen.push([s, await p.evaluate(fits, s)]); await p.shot('相手と手番を変える'); await p.tap('#segSide button[data-v="2"]'); await p.tap('#cfgClose'); const c2 = await p.evaluate(() => document.getElementById('cfgSide').textContent);
    for (const [t, l] of [['game', ['#bStart', '#bTaikai', '#bResume']], ['senkei', ['#bSenkei']], ['tsume', ['#segTsN button[data-v="3"]', '#segTsN button[data-v="9"]', '#bTsQ', '#bTsMake', '#bTsList']], ['kifu', ['#bMiru', '#bMiruList', '#bRecs']]]) { await p.tap(`#startTabs button[data-tab="${t}"]`); await p.waitForTimeout(80); for (const s of l) seen.push([s, await p.evaluate(fits, s)]); await p.shot('タブ ' + t); }
    ok(seen.every((x) => x[1] && x[1].ok) && c2 === 'ふりごま', `前からの入口 (相手 2 つ・手番 4 つ・大会モード・つづきから・詰将棋・棋譜・保存した棋譜) に全部たどり着ける ${seen.filter((x) => !x[1] || !x[1].ok).map((x) => x[0])}`);
    await p.tap('#segSide button[data-v="1"]'); await p.tap('#cfgClose');
  }
  { // 戦型をえらぶ札
    await p.tap('#startTabs button[data-tab="senkei"]'); await p.tap('#bSenkei'); await p.waitForTimeout(200); const f = await p.evaluate(fits, '#skClose'), n = await p.evaluate(() => [...document.querySelectorAll('#skList button b')].map((b) => b.textContent)); await p.shot('戦型をえらぶ');
    ok(f.ok && n.length === 9 && n[0] === '角換わり腰掛け銀' && n[1] === '雁木' && n[2] === '居飛車穴熊', `9 つの戦型から選べて、札が画面に収まる (${n.join('・')}・下 ${f.bottom})`);
    const bad = []; for (const d of K.LIST) { await p.tap(`#skList button[data-id="${d.id}"]`); for (const s of [0, 1]) { await p.tap(`#segSkSide button[data-v="${s}"]`); const g = await p.evaluate(() => ({ n: document.querySelectorAll('#skGoal i').length, k: document.getElementById('skGoal').textContent.length, t: document.getElementById('skDesc').textContent })), b = await p.evaluate(fits, '#skBack'); if (!b.ok || g.n !== 45 || g.k < 15 || /[{}]/.test(g.t)) bad.push(d.name + s); } if (d.id === 'gangi') await p.shot('雁木のくわしい札'); await p.tap('#skBack'); }
    ok(!bad.length, `どの戦型も、できあがりの形の絵と説明が出て、画面に収まる ${bad}`); await p.tap('#skClose');
  }
  { // 角換わり腰掛け銀 (先手) を、光るマスのとおりに最後まで
    await start(p, 'koshikake', 0, false); await mine(p, 0); const s0 = await sk(p), g0 = await glow(p), pa = await panel(p); await p.waitForTimeout(400); await p.shot('練習のはじめ');
    ok(s0.g === '7g7f' && lit(g0, '7g7f', 0) && /角の通り道/.test(s0.t) && pa.ok, `はじめの手 ▲７六歩が盤で光り、ねらいが出る (${s0.t}・板 ${pa.h}pt)`);
    const cands = await wait(p, () => document.querySelectorAll('#study .sk-cands .cand').length === 3); ok(cands && (await panel(p)).ok, '水匠の候補手も 3 つ出る'); await p.shot('候補手つき');
    await p.locator('#study .sk-cands .cand').nth(1).tap(); const pv = await p.evaluate(() => ({ on: !document.getElementById('pvBar').hidden, glow: document.querySelectorAll('.skto').length })); await p.tap('#pvClose'); ok(pv.on && pv.glow === 0 && lit(await glow(p), '7g7f', 0), '候補手を押すと読み筋を盤で追えて、もどるとまた光る');
    const bad = []; let steps = 0;
    for (;;) { const ok1 = await mine(p, steps * 2), s = await sk(p); if (!ok1 || s.stop === 'fin') { if (!ok1) bad.push('止まった ' + s.n); break; } const g = await glow(p), q = await panel(p); if (s.off || s.g !== s.ms[s.n] || !lit(g, s.g, 0) || !q.ok) bad.push(JSON.stringify([s.n, s.g, g, q])); if (s.n === 10) await p.shot('銀で取り返す'); if (s.g === '4g5f') await p.shot('腰掛け銀'); await play(p, s.g, 0); steps++; if (steps > 30) break; }
    const e = await sk(p), q = await panel(p), done = await p.evaluate(() => JSON.parse(localStorage.getItem('onishogi_senkei'))); await p.waitForTimeout(500); await p.shot('できあがり');
    ok(!bad.length && e.stop === 'fin' && e.full && steps === 19 && q.ok, `光るマスのとおりに指すと ${steps} 手で「できあがり」になる ${bad.slice(0, 2)}`);
    ok(done.done.koshikake0.n === 1 && await p.evaluate(() => localStorage.getItem('onishogi')) === old.onishogi, '組めた回数を覚える。練習のあいだ、指しかけの対局は変わらない');
    p.once('dialog', (d) => d.dismiss()); await p.tap('.sk-go'); const no = await p.evaluate(() => localStorage.getItem('onishogi')) === old.onishogi && (await sk(p)).stop === 'fin';
    p.once('dialog', (d) => d.accept()); await p.tap('.sk-go'); const go = await wait(p, () => !window.__app.senkei() && document.querySelectorAll('#study .cand .cpv').length === 3 && JSON.parse(localStorage.getItem('onishogi')).moves.length === 38); await p.shot('つづきを対局');
    ok(no && go, '「つづきを対局」は、指しかけの対局があれば聞いてから。そのあとは、いつもの対局になる');
    await p.tap('#bResign'); await p.tap('#bResignYes'); await p.waitForTimeout(300); await p.tap('#bResign');
  }
  { // ちがう手を指したとき・まった・手順から外れたあと
    await p.tap('#startTabs button[data-tab="senkei"]'); const last = await p.evaluate(() => document.getElementById('bSkLast').textContent); await p.tap('#bSkLast'); await mine(p, 0); const s = await sk(p); ok(/角換わり腰掛け銀/.test(last) && s.id === 'koshikake' && s.line === 'k2', `前の戦型は「${last}」からすぐ始められ、まだ組んでいない形になる`);
    await play(p, '9g9f', 0); await p.waitForTimeout(1200); const m = await sk(p), t = await p.evaluate(() => document.getElementById('study').innerText), q = await panel(p); await p.shot('ちがう手');
    ok(m.stop === 'miss' && m.n === 1 && /お手本/.test(t) && /７六歩/.test(t) && q.ok, 'お手本とちがう手を指すと、相手は待って、お手本の手を教えてくれる');
    await p.tap('.sk-back'); await mine(p, 0); ok((await sk(p)).n === 0 && lit(await glow(p), '7g7f', 0), '「1手もどす」で、もとの局面にもどる');
    await play(p, '7i6h', 0); await p.waitForTimeout(150); const fm = await p.evaluate(() => document.querySelector('.sk-note').textContent), fq = await panel(p); await p.shot('あとで使う手'); ok(/６八銀もあとで使う手/.test(fm) && fq.ok, `形に使う手を早く指したときは、そう教える (${fm})`); await p.tap('.sk-back'); await mine(p, 0);
    await play(p, '2g2f', 0); await mine(p, 2); const tr = await sk(p); ok(!tr.off && tr.stop === '' && tr.n === 2, '順番がちがうだけの手 (▲２六歩から) は、まちがいにしない');
    await p.tap('#bUndo'); await mine(p, 0); await play(p, '1g1f', 0); await p.waitForTimeout(200); await p.tap('.sk-on'); const seen = {}, bad = [];
    for (let i = 0; i < 9; i++) { if (!await mine(p, 2 + i * 2, 90000)) { bad.push('止まった'); break; } const x = await sk(p); if (x.stop) break; seen[x.by] = (seen[x.by] || 0) + 1; if (!lit(await glow(p), x.g, 0) || !(await panel(p)).ok || !x.t) bad.push(JSON.stringify([x, await panel(p)])); if (i === 1) await p.shot('手順から外れたあと'); await play(p, x.g, 0); }
    ok(!bad.length && (seen.plan || 0) + (seen.book || 0) >= 3, `「このまま進む」と、外れたあとも毎回つぎの手を案内する (形の手 ${seen.plan || 0}・水匠の最善手 ${seen.eng || 0}・手順にもどった ${seen.book || 0}) ${bad.slice(0, 2)}`);
    await p.tap('#bResign'); ok(await p.evaluate(() => document.getElementById('startOv').classList.contains('on')) && !(await sk(p)), '「おわる」で、はじめの画面にもどる');
  }
  { // 後手の雁木: 盤は後手から。お手本をかくして、思い出して指す
    await p.evaluate(() => window.__app.skWait(60)); await start(p, 'gangi', 1, false); await mine(p, 1); const s = await sk(p); await p.waitForTimeout(500); await p.shot('後手の雁木');
    ok(s.n === 1 && s.g === '3c3d' && lit(await glow(p), '3c3d', 1) && await p.evaluate(() => document.querySelector('.face.you').textContent) === '後', '後手では、相手が先に指し、盤は後手から見た向きで光る');
    await p.tap('.sk-eye'); const h = await p.evaluate(() => ({ g: document.querySelectorAll('.skto,.skfr').length, t: document.getElementById('study').innerText })), q = await panel(p); await p.shot('お手本をかくす');
    ok(h.g === 0 && !/[▲△]/.test(h.t) && /思い出して/.test(h.t) && q.ok, 'お手本をかくすと、光も答えの字も出ない'); await play(p, '3c3d', 1); await mine(p, 3); await play(p, '1c1d', 1); await p.waitForTimeout(200); const m = await sk(p); ok(m.stop === 'miss', 'かくしていても、ちがう手は教えてくれる'); await p.tap('.sk-back'); await mine(p, 3); await p.tap('.sk-eye');
    await p.reload(); await kit.settle(p); ok(await p.evaluate((o) => document.getElementById('bResume').style.display !== 'none' || !!JSON.parse(localStorage.getItem('onishogi')).over, 0), '練習の途中で閉じても、対局の記録はこわれない');
  }
  { // 全部の戦型・全部の手順を、画面のとおりに指して最後まで (先手も後手も)。本数が多いので 3 画面で手分けする
    const bad = [], done = {}; let lines = 0, moves = 0, long = ''; const jobs = []; for (const d of K.LIST) for (const side of [0, 1]) jobs.push([d, side]);
    await Promise.all([0, 1, 2].map(async () => {
      const q = await open(kit); await q.evaluate(() => window.__app.skWait(5));
      for (let job; (job = jobs.shift());) for (let [d, side] = job, i = 0; i < d.sides[side].length; i++) {
        await start(q, d.id, side, false); let k = 0, s;
        for (;;) { const got = await mine(q, side + k * 2, 30000); s = await sk(q); if (!got || s.stop) { if (!got) bad.push(d.name + side + ' 止まった ' + s.n); break; } const g = await glow(q), r = await panel(q); if (s.g !== s.ms[s.n] || !s.t || s.off || !lit(g, s.g, side) || !r.ok) bad.push(JSON.stringify([d.name, side, s.n, s.g, s.t, g, r])); if (s.t.length > long.length) long = s.t; await play(q, s.g, side); k++; moves++; if (k > 40) { bad.push('長すぎ'); break; } }
        if (!(s.stop === 'fin' && s.full && (await panel(q)).ok)) bad.push(d.name + side + s.line + ' できあがらない'); lines++;
        if (i === 0) { await q.waitForTimeout(150); await q.shot(`${d.name} ${side ? '後手' : '先手'}`); } await q.tap('#bResign');
      }
      Object.assign(done, await q.evaluate(() => JSON.parse(localStorage.getItem('onishogi_senkei')).done)); await q.context().close();
    }));
    ok(!bad.length && Object.keys(done).length === 18, `9 つの戦型・先手と後手の ${lines} 本を、${moves} 手ぜんぶ画面のとおりに指してできあがる (いちばん長い説明「${long}」) ${bad.slice(0, 3)}`);
    await p.evaluate((d) => { const o = JSON.parse(localStorage.getItem('onishogi_senkei')); o.done = d; localStorage.setItem('onishogi_senkei', JSON.stringify(o)); }, done); await p.reload(); await kit.settle(p); if (await p.evaluate(() => document.getElementById('tabSenkei').hidden)) await p.tap('#startTabs button[data-tab="senkei"]');
    await p.tap('#bSenkei'); await p.waitForTimeout(150); const f = await p.evaluate(fits, '#skClose'); await p.shot('星がついた'); ok(f.ok, `星がついても、えらぶ札が画面に収まる (下 ${f.bottom})`); await p.tap('#skClose');
  }
  { // 相手が自由に指す: 手順と違う手を指されても、案内がとぎれない (角換わり・雁木・穴熊)
    await p.evaluate(() => window.__app.think(500)); const res = [], bad = [];
    for (const [id, side] of [['koshikake', 0], ['gangi', 0], ['gangi', 1], ['anaguma', 0], ['anaguma', 1]]) {
      await start(p, id, side, true); const c = { book: 0, plan: 0, eng: 0 }; let k = 0, s, off = 0;
      for (;;) { const got = await mine(p, side + k * 2, 60000); s = await sk(p); if (!got) { bad.push(id + side + ' 止まった ' + JSON.stringify(s)); break; } if (s.stop || s.over) break; c[s.by]++; if (s.off) off++; const q = await panel(p); if (!s.t || !lit(await glow(p), s.g, side) || !q.ok) bad.push(JSON.stringify([id, side, s.n, s.g, s.t, q])); if (s.off === 'opp' && off === 2) await p.shot('相手がちがう手 ' + id + side); await play(p, s.g, side); k++; if (k > 32) { bad.push(id + ' 終わらない'); break; } }
      await p.waitForTimeout(200); res.push(`${K.get(id).name}${side ? '後手' : '先手'} ${k}手 (手順 ${c.book}・形 ${c.plan}・水匠 ${c.eng}${s.full ? '・完成' : ''})`); if (!off) res.push('外れなかった'); await p.shot('自由に指す おわり ' + id + side); await p.tap('#bResign'); if (s.over) await p.waitForTimeout(200);
    }
    ok(!bad.length, `相手が自由に指しても、毎回つぎの手を案内して終わりまで行く: ${res.join(' / ')} ${bad.slice(0, 2)}`);
  }
  await p.context().close();
  { // つようら王でも・水匠が使えない端末でも
    const q = await open(kit); await q.tap('#segOpp button[data-v="2"]'); await q.tap('#cfgClose'); await q.evaluate(() => { window.__app.skWait(5); window.__app.think(400); }); await start(q, 'gangi', 0, true); let k = 0, s, off = 0;
    for (; k < 14; k++) { if (!await mine(q, k * 2, 60000)) break; s = await sk(q); if (s.stop) break; if (s.off) off++; await play(q, s.g, 0); } ok(k >= 12 && off > 0 && await q.evaluate(() => document.getElementById('aiName').textContent) === 'つようら王', `つようら王が相手でも、外れたあとの案内が出る (${k} 手・外れたあと ${off} 手)`); await q.context().close();
    const ctx = await kit.browser.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), z = nav(await ctx.newPage()); await z.goto(kit.URL, { waitUntil: 'load' }); await z.waitForTimeout(500); await z.evaluate(() => window.__app.skWait(5)); await start(z, 'anaguma', 0, true); let j = 0, o2 = 0;
    for (; j < 9; j++) { if (!await mine(z, j * 2, 60000)) break; const x = await sk(z); if (x.stop) break; if (x.off) o2++; await play(z, x.g, 0); } ok(j >= 8 && o2 > 0, `エンジンが使えない端末でも、内蔵AI で案内がつづく (${j} 手・外れたあと ${o2} 手)`); await ctx.close();
  }
}

// ---------------------------------------------------------------- 駒余り (2027-01「持ち駒は無くすというルールが反映されていないかも」)
async function amari(kit) {
  const { ok } = kit; kit.section('詰将棋の駒余り');
  const AM = '4k4/9/4P4/9/9/9/9/9/9 b GP2r2b3g4s4n4l16p 1';      // 1手詰だが、正しく詰めても歩が余る (自作でやりがちな形)
  const OK3 = '4k4/2R6/9/9/9/9/9/9/9 b RN2b4g4s3n4l18p 1';        // 3手詰。正解は 5二飛打 6一玉 7三桂打。6二飛成でも詰むが桂が余る
  const T = (p) => p.evaluate(() => window.__app.tsume());
  const tap1 = async (p, u) => { // 詰将棋は先手の向き
    const r = (c) => 'abcdefghi'.indexOf(c) + 1;
    if (u[1] === '*') await p.tap('#handBot .hk[data-t="' + ' PLNSGBR'.indexOf(u[0]) + '"]'); else await p.tap(cell(+u[0], r(u[1])));
    await p.tap(cell(+u[2], r(u[3]))); await p.waitForTimeout(80);
    if (await p.locator('#proOv.on').count()) await p.tap(u.endsWith('+') ? '#pY' : '#pN');
  };
  const bar = (p) => p.evaluate(() => { const b = document.getElementById('endBar'), r = b.getBoundingClientRect(), s = document.getElementById('ebP'); return { on: !b.hidden, c: b.className, t: document.getElementById('ebT').textContent, p: s.textContent, l: r.left, r: r.right, b: r.bottom, cut: s.scrollWidth > s.clientWidth + 1, next: !document.getElementById('bEndNext').hidden, low: Math.round(document.getElementById('bUndo').getBoundingClientRect().bottom) }; });
  const ended = (p) => wait(p, () => !document.getElementById('endBar').hidden && !/たしかめています/.test(document.getElementById('ebP').textContent), null, 20000);
  const mine = (p, n) => wait(p, (k) => { const t = window.__app.tsume(); return t.moves === k && !t.over && t.legal.length > 0 && !/考え中/.test(t.status); }, n, 20000);
  // 前の版 (v48) で保存した問題 (am が無い) がある状態から
  const recs = [{ id: 1, sfen: AM, n: 1, date: '2026/12/20' }, { id: 2, sfen: OK3, n: 3, date: '2026/12/21' }, { id: 3, sfen: '4k4/9/9/9/9/9/9/9/9 b -', n: null, date: '2026/12/22' }];
  const p = await open(kit, { onishogi_tsume: JSON.stringify(recs), onishogi_tab: 'tsume', onishogi: '{"keep":1}', onishogi_q: '{"lv":3,"done":{"3":[0,1],"9":[4]}}' }); p.tag = 'a';
  {
    await p.tap('#bTsList');
    const got = await wait(p, () => { const a = JSON.parse(localStorage.getItem('onishogi_tsume')); return a[0].am === true && a[1].am === false; }, null, 20000); await p.waitForTimeout(200);
    const v = await p.evaluate(() => ({ b: [...document.querySelectorAll('#tsList .tsr')].map((e) => { const t = e.querySelector('.tsam'); return t && !t.hidden && t.getBoundingClientRect().width > 0 ? t.textContent : ''; }), a: JSON.parse(localStorage.getItem('onishogi_tsume')), w: [...document.querySelectorAll('.tsr')].some((e) => e.scrollWidth > e.clientWidth + 1) }));
    await p.shot('一覧に札');
    ok(got && v.b.join('|') === '駒が余ります||' && v.a.length === 3 && v.a.every((x, i) => x.id === recs[i].id && x.sfen === recs[i].sfen && x.n === recs[i].n && x.date === recs[i].date) && !v.w, `前の版で保存した問題は消えず、一覧で駒が余る問題だけに札が出る (${JSON.stringify(v.b)})`);
    // 余る問題を正しく解く: 「ちがう」とは言わない
    await p.locator('#tsList .tsgo').nth(0).tap(); await mine(p, 0); await tap1(p, 'G*5b'); await ended(p); await p.waitForTimeout(900); const b = await bar(p); await p.shot('問題のほうが余る');
    ok(/win/.test(b.c) && b.t === '詰み!' && /1手で詰ませました/.test(b.p) && /この問題は、正しく解いても歩が余ります/.test(b.p) && b.low <= 910 && !b.cut && b.r <= 430 && b.b < 900, `駒が余る問題でも、正しく解いた人には「詰み!」。問題のほうが余ると知らせる (${b.p})`);
  }
  { // 手数どおりでも、使い切らない詰め方は正解にしない。まったで戻って、使い切れば正解
    await p.tap('#bResign'); await p.tap('#tsHome'); await p.tap('#bTsList'); await p.locator('#tsList .tsgo').nth(1).tap(); await mine(p, 0);
    await tap1(p, 'R*5b'); const r1 = await mine(p, 2); await tap1(p, '7b6b+'); const e1 = await ended(p); await p.waitForTimeout(900); const b = await bar(p), mated = await p.evaluate(() => document.querySelectorAll('#board .cell.mated').length); await p.shot('駒が余りました');
    ok(r1 && e1 && /amari/.test(b.c) && b.t === '駒が余りました' && /3手で詰みましたが、桂が残りました/.test(b.p) && /まったで戻せます/.test(b.p) && mated === 1 && b.low <= 910 && !b.cut && b.r <= 430 && b.b < 900, `3手で詰ませても桂が余ると「駒が余りました」(${b.p})`);
    await p.tap('#bEndOpen'); await p.waitForTimeout(300); const card = await p.evaluate(() => ({ t: document.getElementById('endT').textContent, b: Math.round(document.querySelector('#endOv .card').getBoundingClientRect().bottom) })); await p.shot('駒が余りました 札');
    ok(card.t === '駒が余りました' && card.b <= 898, '「結果を見る」の札も同じ見出しで、画面に収まる'); await p.evaluate(() => document.getElementById('endOv').classList.remove('on'));
    await p.tap('#bUndo'); const u = await mine(p, 2), t = await T(p); await tap1(p, 'N*7c'); await ended(p); await p.waitForTimeout(900); const g = await bar(p); await p.shot('使い切って詰み');
    ok(u && !t.over && /win/.test(g.c) && g.t === '詰み!' && g.p === '3手で詰ませました ・ 最短の手数です', `まったで 1 手もどして使い切ると「詰み!」(${g.p})`);
    // たしかめている途中で、まったをしても、あとから札が出ない
    await p.tap('#bUndo'); await mine(p, 2); await p.evaluate(() => { const b = document.getElementById('bUndo'); new MutationObserver((l, o) => { if (!document.getElementById('endBar').hidden) { o.disconnect(); b.click(); } }).observe(document.getElementById('endBar'), { attributes: true }); });
    await tap1(p, '7b6b+'); await p.waitForTimeout(1500); const z = await T(p), zb = await bar(p);
    ok(z.moves === 2 && !z.over && !zb.on, 'たしかめている途中で「まった」をしても、あとから結果の帯が出ない');
  }
  { // つくる人への知らせ
    await p.tap('#bResign'); await p.tap('#tsHome'); await p.tap('#bTsMake'); await p.evaluate((s) => window.__app.edSet(s), AM); await p.tap('#edCheck');
    await wait(p, () => /詰みあり/.test(document.getElementById('edMsg').textContent)); const m = await p.evaluate(() => document.getElementById('edMsg').innerText), f = await p.evaluate(fits, '#edClear'), o = await p.evaluate(() => { const a = document.querySelector('.ed-am').getBoundingClientRect(); return { l: a.left, r: a.right, sw: document.documentElement.scrollWidth }; }); await p.shot('つくる 駒が余る');
    ok(/詰みあり 1手/.test(m) && /駒が余ります \(歩\)/.test(m) && /使い切って詰む形にすると完成です/.test(m) && f.ok && o.l >= 0 && o.r <= 430 && o.sw <= 430, `「詰チェック」で、つくる人に駒が余ると知らせる。ボタンは画面に収まる (${m.replace(/\s+/g, ' ')})`);
    await p.tap('#edSave'); const s1 = await p.evaluate(() => ({ t: document.getElementById('toast').textContent, a: JSON.parse(localStorage.getItem('onishogi_tsume')) }));
    ok(/保存しました ・ 駒が余ります/.test(s1.t) && s1.a.length === 4 && s1.a[0].am === true && s1.a[0].n === 1, `余る問題も保存でき、知らせが出る (${s1.t})`);
    await p.tap('#edCheck'); await p.evaluate((s) => window.__app.edSet(s), OK3); await p.tap('#edCheck'); await wait(p, () => /詰みあり 3手/.test(document.getElementById('edMsg').textContent)); const m2 = await p.evaluate(() => ({ t: document.getElementById('edMsg').innerText, s: window.__app.tsume().sol })); await p.shot('つくる 余らない');
    ok(!/余ります/.test(m2.t) && m2.s.length === 3 && /桂打/.test(m2.s[2]), `使い切る問題では知らせは出ず、手順も使い切る詰め方 (${m2.s.join(' ')})`);
    ok(await p.evaluate(() => localStorage.getItem('onishogi')) === '{"keep":1}', '指しかけの対局は変わらない');
  }
  { // 入っている問題 (3手詰 第18問): 遠回りして角が余る詰みは「解いた」に入らない。まったで戻って使い切れば入る
    await p.evaluate(() => { const q = JSON.parse(localStorage.getItem('onishogi_q')); q.done['3'] = Array.from({ length: 17 }, (x, i) => i); localStorage.setItem('onishogi_q', JSON.stringify(q)); }); await p.reload(); await kit.settle(p); await p.tap('#bTsQ');
    const t = await T(p), done = () => p.evaluate(() => JSON.parse(localStorage.getItem('onishogi_q')).done['3'].length); let on = t.st.q.i === 17 && await mine(p, 0);
    await tap1(p, 'R*8b'); on = (await mine(p, 2)) && on; await tap1(p, 'R*7b'); on = (await mine(p, 4)) && on; await tap1(p, '7b6b+'); await ended(p); await p.waitForTimeout(900); const b = await bar(p), d = await done(); await p.shot('遠回りして余る');
    ok(on && b.t === '駒が余りました' && /5手で詰みましたが、角が/.test(b.p) && /まった2回で戻せます/.test(b.p) && d === 17 && !b.next && b.low <= 910 && !b.cut, `遠回りして角が余った詰みは「解いた」に入らず「つぎへ」も出ない (${b.p})`);
    await p.tap('#bUndo'); await mine(p, 4); await p.tap('#bUndo'); await mine(p, 2); await tap1(p, 'R*8a'); await ended(p); await p.waitForTimeout(900); const g = await bar(p), d2 = await done();
    ok(g.t === '詰み!' && g.next && d2 === 18, `言われた回数だけ「まった」をして使い切ると「詰み!」。解いた記録に足され「つぎへ」が出る (${d} → ${d2})`);
  }
  { // 合駒で受かるのに「詰み!」と言わない (前は、取ると同玉と取り返せる合駒まで無駄合いと見ていた)
    await p.tap('#bResign'); await p.tap('#tsHome'); await p.tap('#bTsMake'); await p.evaluate(() => window.__app.edSet('3B5/k8/9/2R6/9/9/9/9/9 b GP 1')); await p.tap('#edGo'); await mine(p, 0);
    await tap1(p, 'G*8c'); await mine(p, 2); await tap1(p, '7d7a'); const on = await mine(p, 4), t = await T(p); await p.shot('合駒で受かる');
    ok(on && !t.over && /8一|８一/.test(t.status), `合駒で受かる形では「詰み!」と言わず、玉方が合駒を打つ (${t.status})`);
  }
  await p.context().close();
}

module.exports = { wakareme, miru, komaochi, taikai, aite, senkei, amari };
// 道具 (機能の名前ではないので、数えるときに出てこないように)
for (const [k, v] of Object.entries({ open, nav, wait, cell, fits, board, toMoves, rec })) Object.defineProperty(module.exports, k, { value: v, enumerable: false });
