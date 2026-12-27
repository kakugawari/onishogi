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
      if ((m = line.match(/^(?:先手|下手)：(.*)$/))) { g.sente = m[1].trim(); continue; }
      if ((m = line.match(/^(?:後手|上手)：(.*)$/))) { g.gote = m[1].trim(); continue; }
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
    // 上の見出しは 1 行の表 (棋譜 | 先手 | 後手 | 対局日 | 結果)。前は表題・対局者・日付と結果を 3 段に重ねて 30mm ほど取っていた
    var tableY = iy, tableH = 9 * MM;
    var movesTop = tableY + tableH + 5 * MM, avail = ib - movesTop;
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
    if (wantGraph && ib - gTop >= 28 * MM) graph = { x: ix + 8 * MM, y: gTop + 5 * MM, w: iw - 8 * MM, h: Math.min(ib - gTop - 9 * MM, 60 * MM) };
    return { W: W, H: H, frame: { x: fx, y: fy, w: fw, h: fh }, inner: { x: ix, y: iy, w: iw, b: ib }, cols: cols, rows: rows, fs: fs, lh: lh,
      table: { x: ix, y: tableY, w: iw, h: tableH }, movesTop: movesTop, movesBottom: movesBottom, colW: iw / cols, graph: graph, graphLabelY: gTop };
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
    // 見出しの表: 棋譜 | 先手 あなた | 後手 水匠 | 対局日 | 結果 (時刻は出さない)
    var T = L.table, date = (String(g.date || '').match(/\d{4}[\/\-年]\d{1,2}[\/\-月]\d{1,2}日?/) || [g.date || ''])[0];
    var result = String(g.result || '').replace(/^まで/, '');
    var cells = [
      { w: 0.13, title: (g.title || '').trim() || '棋譜' },
      { w: 0.21, lab: opt.first ? '下手' : '先手', val: g.sente || '' },
      { w: 0.21, lab: opt.first ? '上手' : '後手', val: g.gote || '' },
      { w: 0.19, lab: '対局日', val: date, got: true },
      { w: 0.26, lab: '結果', val: result, got: true }
    ];
    ctx.fillStyle = '#EFEADC'; ctx.fillRect(T.x, T.y, T.w * cells[0].w, T.h);
    ctx.strokeStyle = '#2B2A26'; ctx.lineWidth = 0.8; ctx.strokeRect(T.x, T.y, T.w, T.h);
    var tx = T.x, mid = T.y + T.h / 2;
    cells.forEach(function (c, k) {
      var cw = T.w * c.w;
      if (k) { ctx.strokeStyle = '#A7A395'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(tx, T.y); ctx.lineTo(tx, T.y + T.h); ctx.stroke(); }
      ctx.textBaseline = 'middle';
      if (c.title) {
        var long = c.title.length > 3; ctx.font = '700 ' + (long ? 10 : 13) + 'px ' + MIN; ctx.fillStyle = '#1A1A18';
        spaced(ctx, c.title, tx + cw / 2, mid + 0.5, long ? 0.5 : 6, 'center');
      } else {
        ctx.font = '6.5px ' + GOT; ctx.fillStyle = '#807D72'; ctx.textAlign = 'left';
        var lw = ctx.measureText(c.lab).width; ctx.fillText(c.lab, tx + 2 * MM, mid + 0.5);
        ctx.font = (c.got ? '9px ' + GOT : '11px ' + MIN); ctx.fillStyle = '#1A1A18';
        var room = cw - 2 * MM - lw - 2.5 * MM - 1.5 * MM, v = c.val;
        while (v.length > 1 && ctx.measureText(v).width > room) v = v.slice(0, -1); // 長い名前は枠に収まるまで縮める
        if (v !== c.val) v = v.slice(0, -1) + '…';
        ctx.fillText(v, tx + 2 * MM + lw + 2.5 * MM, mid + 0.5);
      }
      tx += cw;
    });
    ctx.textBaseline = 'alphabetic';
    // 指し手: 列ごとに上から。先手・後手で字の濃さを少し変える (棋譜メーカーとおなじ)
    var n = g.moves.length;
    for (var c = 0; c < L.cols; c++) {
      var x = L.inner.x + c * L.colW, has = c * L.rows < n;
      if (has && c > 0) { ctx.strokeStyle = '#D8D4C6'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(x, L.movesTop); ctx.lineTo(x, L.movesTop + Math.min(L.rows, n - c * L.rows) * L.lh); ctx.stroke(); }
      for (var r = 0; r < L.rows; r++) {
        var i = c * L.rows + r; if (i >= n) break;
        var y = L.movesTop + r * L.lh, base = y + L.lh * 0.72, no = i + 1, sen = (no % 2 === 1) !== !!opt.first; // first: 1 = 駒落ち (上手 △ から)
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
      fill(gr.y, gr.h / 2, 'rgba(177,29,18,.18)'); fill(Y(50), gr.h / 2, 'rgba(31,95,208,.22)'); // あなた 赤 / 水匠 青
      path(); ctx.strokeStyle = '#5A3A10'; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.stroke();
    }
    // 右下の名入れ
    ctx.font = '700 6.5px ' + GOT; ctx.fillStyle = '#8A8574'; spaced(ctx, opt.app || 'VS水匠', f.x + f.w, H - 7 * MM, 1.5, 'right');
    return L;
  }

  var api = { parseKif: parseKif, layout: layout, draw: draw, W: W, H: H, MM: MM };
  root.KifuSheet = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
