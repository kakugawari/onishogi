/*
 * kifu-sheet.js — 棋譜を A4 の用紙 (印刷用の画像) に清書する。DOM を触らないので node でテストできる。
 *
 * 組み方は「棋譜メーカー」(kakugawari/kifu-maker) をもとにした:
 *   二重罫の外枠・表題・対局者・日付と結果・指し手 4 列 x 30 行 (121 手からは 5 列。もっと長ければ行を増やして字を縮める)。
 * 棋譜メーカーは html2canvas (外のライブラリ) と Google の書体で画像にしていたが、鬼しょうぎは
 * やねうら王のために外の読み込みをしるし (COEP) で縛っている。そこで Canvas に直に描く。
 * 鬼しょうぎでは、指し手の下に形勢グラフ (勝つ見込み) も描く (棋譜メーカーには無い)。
 *
 * 寸法は pt (1/72 インチ)。A4 = 595.28 x 841.89pt。描くときは 1pt を Canvas の 1 単位にする (呼ぶ側が scale する)。
 * だから字の大きさも 'px' で書く ('pt' と書くと Canvas は 1.333 倍に読み、字が列からはみ出した)
 */
(function (root) {
  'use strict';
  var MM = 72 / 25.4, W = 595.28, H = 841.89;
  var MIN = '"Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif JP","Noto Serif CJK JP",serif';
  var GOT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';

  // KIF を読む (棋譜メーカーの parseKif とおなじ。投了などは指し手に入れず結果にまわす)
  function parseKif(text) {
    var g = { sente: '', gote: '', date: '', result: '', title: '', moves: [] };
    var terminals = ['投了', '中断', '千日手', '詰み', '持将棋', '切れ負け', '反則勝ち', '反則負け', '入玉宣言'];
    var lines = String(text || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], m;
      if (!line.trim() || /^[#＃*＊]/.test(line.trim())) continue;
      if (/^変化：/.test(line.trim())) break;
      if ((m = line.match(/^棋戦：(.*)$/))) { g.title = m[1].trim(); continue; }
      if ((m = line.match(/^先手：(.*)$/))) { g.sente = m[1].trim(); continue; }
      if ((m = line.match(/^後手：(.*)$/))) { g.gote = m[1].trim(); continue; }
      if ((m = line.match(/^(?:開始日時|対局日)：(.*)$/))) { if (!g.date) g.date = m[1].trim(); continue; }
      if ((m = line.match(/^まで(.*)$/))) { g.result = 'まで' + m[1].trim(); continue; }
      m = line.match(/^\s*(\d+)\s+(.+)$/);
      if (!m) continue;
      var mv = m[2].replace(/\(\s*\d+:\d+.*$/, '').replace(/\(\d+\)/g, '').trim();
      if (!mv) continue;
      if (terminals.some(function (t) { return mv.indexOf(t) === 0; })) { if (!g.result) g.result = g.moves.length + '手 ' + mv; continue; }
      g.moves.push(mv);
    }
    return g;
  }

  // 置き場所を決める (描く前に全部決めるので、はみ出さないことをテストで確かめられる)
  function layout(nMoves, wantGraph) {
    var fx = 15 * MM, fy = 15 * MM, fw = W - 30 * MM, fh = H - 15 * MM - 14 * MM;
    var ix = fx + 11 * MM, iw = fw - 22 * MM, iy = fy + 7 * MM, ib = fy + fh - 8 * MM;
    var titleY = iy + 15, ruleY = titleY + 2.5 * MM + 4, playersY = ruleY + 6 * MM + 10, subY = playersY + 2.5 * MM + 9;
    var movesTop = subY + 5 * MM, avail = ib - movesTop;
    // ふつうは 4 列 x 30 行 (120 手)。長いと 5 列、それでも入らなければ 6 列にして字を縮める (棋譜メーカーは 7.5pt で止めていて、230 手を超えるとはみ出した)
    var cols, rows, fs;
    for (cols = nMoves <= 120 ? 4 : 5; cols <= 6; cols++) {
      rows = Math.max(30, Math.ceil(nMoves / cols));
      fs = Math.min(11.5 * Math.min(1, 30 / rows), avail / (rows * 1.5));
      if (fs >= 7.5) break;
    }
    if (cols > 6) { cols = 6; rows = Math.max(30, Math.ceil(nMoves / cols)); fs = Math.min(11.5, avail / (rows * 1.5)); }
    var lh = fs * 1.5, movesBottom = movesTop + rows * lh;
    var graph = null, gTop = movesBottom + 7 * MM;
    if (wantGraph && ib - gTop >= 28 * MM) graph = { x: ix + 8 * MM, y: gTop + 5 * MM, w: iw - 8 * MM, h: Math.min(ib - gTop - 9 * MM, 44 * MM) };
    return { W: W, H: H, frame: { x: fx, y: fy, w: fw, h: fh }, inner: { x: ix, y: iy, w: iw, b: ib }, cols: cols, rows: rows, fs: fs, lh: lh,
      titleY: titleY, ruleY: ruleY, playersY: playersY, subY: subY, movesTop: movesTop, movesBottom: movesBottom, colW: iw / cols, graph: graph, graphLabelY: gTop };
  }

  function spaced(ctx, t, x, y, sp, align) {
    var chars = Array.from(t), ws = chars.map(function (c) { return ctx.measureText(c).width; });
    var tot = ws.reduce(function (a, b) { return a + b; }, 0) + sp * Math.max(0, chars.length - 1);
    var cx = align === 'center' ? x - tot / 2 : align === 'right' ? x - tot : x;
    ctx.textAlign = 'left';
    chars.forEach(function (c, i) { ctx.fillText(c, cx, y); cx += ws[i] + sp; });
    return tot;
  }
  function winPct(ev) { return 100 / (1 + Math.exp(-ev / 600)); }

  /*
   * g: parseKif の結果。opt: { evals:[{p,ev}] (ev はあなたから見た評価), n, me:'先手'|'後手', opp:'水匠', app:'鬼しょうぎ' }
   */
  function draw(ctx, g, opt) {
    opt = opt || {};
    var evals = opt.evals || [], L = layout(g.moves.length, evals.length > 0);
    ctx.fillStyle = '#FDFCF7'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    // 外枠: 二重罫
    var f = L.frame;
    ctx.strokeStyle = '#2B2A26'; ctx.lineWidth = 1.05; ctx.strokeRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = '#A7A395'; ctx.lineWidth = 0.4; ctx.strokeRect(f.x + 1.8 * MM, f.y + 1.8 * MM, f.w - 3.6 * MM, f.h - 3.6 * MM);
    var cx = W / 2;
    // 表題
    var title = (g.title || '').trim() || '棋譜', long = title.length > 6;
    ctx.fillStyle = '#1A1A18'; ctx.font = '700 ' + (long ? 13.5 : 15) + 'px ' + MIN;
    spaced(ctx, title, cx, L.titleY, long ? 13.5 * 0.25 : 15, 'center');
    ctx.strokeStyle = '#6B6A62'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(cx - 11 * MM, L.ruleY); ctx.lineTo(cx + 11 * MM, L.ruleY); ctx.stroke();
    // 対局者
    var lab = function (t) { ctx.font = '7.5px ' + GOT; ctx.fillStyle = '#807D72'; return t; };
    var nm = function () { ctx.font = '12.5px ' + MIN; ctx.fillStyle = '#1A1A18'; };
    lab(); var lw = ctx.measureText('先手').width + 7; nm();
    var sW = ctx.measureText(g.sente || '　　　　').width, gW = ctx.measureText(g.gote || '　　　　').width;
    var gap = 14 * MM, vsW = 16, total = lw + sW + gap + vsW + gap + lw + gW, x0 = cx - total / 2, py = L.playersY;
    lab(); ctx.textAlign = 'left'; ctx.fillText('先手', x0, py); nm(); ctx.fillText(g.sente || '', x0 + lw, py);
    ctx.font = '8px ' + MIN; ctx.fillStyle = '#A7A395'; ctx.fillText('▲△', x0 + lw + sW + gap, py);
    var x2 = x0 + lw + sW + gap + vsW + gap; lab(); ctx.fillText('後手', x2, py); nm(); ctx.fillText(g.gote || '', x2 + lw, py);
    // 日付・結果
    var sub = [g.date, g.result].filter(Boolean).join('　|　');
    if (sub) { ctx.font = '8.5px ' + GOT; ctx.fillStyle = '#6B6A62'; spaced(ctx, sub, cx, L.subY, 1, 'center'); }
    // 指し手: 列ごとに上から。先手・後手で字の濃さを少し変える (棋譜メーカーとおなじ)
    var n = g.moves.length;
    for (var c = 0; c < L.cols; c++) {
      var x = L.inner.x + c * L.colW, has = c * L.rows < n;
      if (has && c > 0) { ctx.strokeStyle = '#D8D4C6'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(x, L.movesTop); ctx.lineTo(x, L.movesTop + Math.min(L.rows, n - c * L.rows) * L.lh); ctx.stroke(); }
      for (var r = 0; r < L.rows; r++) {
        var i = c * L.rows + r; if (i >= n) break;
        var y = L.movesTop + r * L.lh, base = y + L.lh * 0.72, no = i + 1, sen = no % 2 === 1;
        ctx.strokeStyle = '#C9C4B4'; ctx.lineWidth = 0.5; ctx.setLineDash([0.6, 1.4]);
        ctx.beginPath(); ctx.moveTo(x + 4 * MM, y + L.lh); ctx.lineTo(x + L.colW - 4 * MM, y + L.lh); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '8px ' + GOT; ctx.fillStyle = '#9A968A'; ctx.textAlign = 'right';
        ctx.fillText(String(no), x + 4 * MM + 19.2, base - (L.fs - 8) * 0.18);
        ctx.font = L.fs + 'px ' + MIN; ctx.fillStyle = sen ? '#1A1A18' : '#3A3A34';
        spaced(ctx, (sen ? '▲' : '△') + g.moves[i], x + 4 * MM + 24, base, L.fs * 0.1, 'left');
      }
    }
    // 形勢グラフ (上ほど あなた有利)
    if (L.graph) {
      var gr = L.graph, N = Math.max(opt.n || n, 1);
      ctx.font = '700 8.5px ' + GOT; ctx.fillStyle = '#3A3A34'; ctx.textAlign = 'left'; ctx.fillText('形勢グラフ', L.inner.x, L.graphLabelY + 9);
      ctx.font = '7px ' + GOT; ctx.fillStyle = '#807D72';
      ctx.fillText('勝つ見込み ・ 上ほど ' + (opt.me ? 'あなた (' + opt.me + ')' : 'あなた') + ' 有利 / 下ほど ' + (opt.opp || '水匠') + ' 有利', L.inner.x + 54, L.graphLabelY + 9);
      var X = function (p) { return gr.x + gr.w * Math.min(p, N) / N; }, Y = function (pc) { return gr.y + gr.h * (1 - pc / 100); };
      ctx.lineWidth = 0.5;
      [0, 50, 100].forEach(function (v) {
        ctx.strokeStyle = v === 50 ? '#A8987E' : '#D9CCB4'; ctx.setLineDash(v === 50 ? [2, 2] : []);
        ctx.beginPath(); ctx.moveTo(gr.x, Y(v)); ctx.lineTo(gr.x + gr.w, Y(v)); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '6.5px ' + GOT; ctx.fillStyle = '#8A7A65'; ctx.textAlign = 'right'; ctx.fillText(v + '%', gr.x - 3, Y(v) + 2.5);
      });
      var step = N > 100 ? 40 : N > 50 ? 20 : 10; ctx.textAlign = 'center';
      for (var t = step; t < N; t += step) ctx.fillText(String(t), X(t), gr.y + gr.h + 9);
      ctx.textAlign = 'right'; ctx.fillText(N + '手', X(N), gr.y + gr.h + 9);
      var pts = [{ p: 0, pc: 50 }].concat(evals.map(function (e) { return { p: e.p, pc: winPct(e.ev) }; }));
      var path = function () { ctx.beginPath(); pts.forEach(function (q, k) { if (k) ctx.lineTo(X(q.p), Y(q.pc)); else ctx.moveTo(X(q.p), Y(q.pc)); }); };
      var fill = function (clipY, clipH, col) { ctx.save(); ctx.beginPath(); ctx.rect(gr.x, clipY, gr.w, clipH); ctx.clip(); path(); ctx.lineTo(X(pts[pts.length - 1].p), Y(50)); ctx.lineTo(X(0), Y(50)); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore(); };
      fill(gr.y, gr.h / 2, 'rgba(31,95,208,.22)'); fill(Y(50), gr.h / 2, 'rgba(177,29,18,.18)');
      path(); ctx.strokeStyle = '#5A3A10'; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.stroke();
    }
    // 右下の名入れ
    ctx.font = '700 6.5px ' + GOT; ctx.fillStyle = '#8A8574'; spaced(ctx, opt.app || '鬼しょうぎ', f.x + f.w, H - 7 * MM, 1.5, 'right');
    return L;
  }

  var api = { parseKif: parseKif, layout: layout, draw: draw, W: W, H: H, MM: MM };
  root.KifuSheet = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
