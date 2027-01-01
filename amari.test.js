// 詰将棋の駒余り (持ち駒を使い切る決まり) の見張り。全問を指すので時間がかかり、tsume.test.js と並べて流せるよう分けてある
const test = require('node:test');
const assert = require('node:assert');
const T = require('./tsume.js');
const S = require('./core.js');

// ---- 駒余り (2027-01「持ち駒は無くすというルールが反映されていないかも」) ----
const find = (drop, from, to, pro) => S.legalMoves(true).find((m) => ((m >> 17) & 15) === drop && ((m >> 8) & 255) === S.SQ(to[1] - 1, 9 - to[0]) && (drop || ((m & 255) === S.SQ(from[1] - 1, 9 - from[0]) && !!((m >> 16) & 1) === !!pro)));
const play = (list) => list.map(([d, f, t, p]) => { const m = find(d, f, t, p); assert.ok(m, '指せない手 ' + t); S.play(m); return m; });
const full = (s) => T.toSfen(T.fromSfen(s));

test('駒余り: 正しく詰めても持ち駒が残る問題は amari が true、使い切る手順があれば false で、手順もそれになる', () => {
  for (const [s, n, am] of [['4k4/9/4P4/9/9/9/9/9/9 b GP 1', 1, true], ['4k4/9/4P4/9/9/9/9/9/9 b G 1', 1, false], ['4k4/2R6/9/9/9/9/9/9/9 b RN 1', 3, false], ['7k1/9/7P1/9/9/9/9/9/9 b 2GS 1', 1, true]]) {
    S.setSfen(full(s)); const r = S.tsumeSolve(3000);
    assert.strictEqual(r.plies, n, s); assert.strictEqual(r.amari, am, s); assert.strictEqual(!!r.left, am, s);
    r.pv.forEach((m) => S.play(m)); assert.strictEqual(S.hand[0].some((x) => x), am, '手順の終わりの持ち駒 ' + s);
  }
});

test('駒余り: 使い切る詰め方があったのに余らせたら fault、正しく解いた人には fault と言わない', () => {
  const start = full('4k4/2R6/9/9/9/9/9/9/9 b RN 1');
  S.setSfen(start); let L = play([[7, null, [5, 2]], [0, [5, 1], [6, 1]], [0, [7, 2], [6, 2], 1]]); // ６二飛成: 桂が余る
  const h = S.hash(); assert.deepStrictEqual(S.tsumeJudge(L, 3000), { fault: true, at: 2, flaw: false }); assert.strictEqual(S.hash(), h, '局面はもとのまま');
  S.setSfen(start); L = play([[7, null, [5, 2]], [0, [5, 1], [6, 1]], [3, null, [7, 3]]]); // ７三桂打: 使い切る
  assert.strictEqual(S.tsumeJudge(L, 3000).fault, false);
  S.setSfen(full('4k4/9/4P4/9/9/9/9/9/9 b GP 1')); L = play([[5, null, [5, 2]]]); // 問題のほうが余る
  assert.deepStrictEqual(S.tsumeJudge(L, 3000), { fault: false, at: -1, flaw: true });
  const Q = require('./problems.js'); S.setSfen(Q[3][17]); // 第18問: ２手目のあと７二飛打と遠回り → 角が余る
  L = play([[7, null, [8, 2]], [0, [8, 1], [7, 1]], [7, null, [7, 2]], [0, [7, 1], [6, 1]], [0, [7, 2], [6, 2], 1]]);
  assert.deepStrictEqual(S.tsumeJudge(L, 3000), { fault: true, at: 2, flaw: false });
});

test('入っている問題は、正しい手とアプリの受けで指すと、どれも書いた手数で駒を使い切って終わる', () => {
  const Q = require('./problems.js');
  for (const n of [3, 9]) Q[n].forEach((sf, i) => {
    S.setSfen(sf); const L = [];
    for (;;) { const r = S.tsumeSolve(3000); S.play(r.pv[0]); L.push(r.pv[0]); if (!S.legalMoves(true).length) break; const d = S.tsumeDefend(2000); if (d.mated) break; S.play(d.move); L.push(d.move); }
    assert.strictEqual(L.length, n, n + '手 第' + (i + 1) + '問'); assert.ok(!S.hand[0].some((x) => x), n + '手 第' + (i + 1) + '問 で余った');
  });
});

test('取ると同玉と取り返せる合駒は、無駄合いにしない (前は、詰んでいないのに「詰み」と言っていた)', () => {
  S.setSfen(full('3B5/k8/9/2R6/9/9/9/9/9 b GP 1'));
  play([[5, null, [8, 3]], [0, [9, 2], [9, 1]], [0, [7, 4], [7, 1], 0]]); // ７一飛不成: ８一合 同飛 同玉
  const d = S.tsumeDefend(3000);
  assert.ok(!d.mated && d.move && ((d.move >> 17) & 15), '合駒で受かる');
  S.play(d.move); const r = S.tsumeSolve(3000); assert.strictEqual(r.plies, d.plies, '手数がそろう');
});
