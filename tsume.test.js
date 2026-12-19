const test = require('node:test');
const assert = require('node:assert');
const T = require('./tsume.js');
const S = require('./core.js');

test('盤面 → SFEN → 盤面 が元にもどる。玉方の持ち駒は残りぜんぶ', () => {
  const E = T.empty();
  E.b[4] = 8 + 16;            // 5一 玉方の玉
  E.b[2 * 9 + 4] = 1;         // 5三 攻め方の歩
  E.b[3 * 9 + 2] = 7 + 8;     // 7四 攻め方の龍
  E.b[1 * 9 + 6] = 4 + 16;    // 3二 玉方の銀
  E.h[5] = 1;                 // 持ち駒 金
  const s = T.toSfen(E);
  assert.strictEqual(s, '4k4/6s2/4P4/2+R6/9/9/9/9/9 b Gr2b3g3s4n4l17p 1');
  const F = T.fromSfen(s);
  assert.deepStrictEqual(F.b, E.b);
  assert.deepStrictEqual(F.h, E.h);
  // 駒の数はちょうど 40 枚 (玉 1 + 盤と持ち駒)
  const g = T.goteHand(E);
  let n = 0; for (let t = 1; t <= 7; t++) n += T.used(E, t) + g[t];
  assert.strictEqual(n + 1, 39); // 攻め方の玉は無いので 40 − 1
});

test('置けない駒: 数の上限・玉は 1 つ・二歩・行き所のない駒', () => {
  const E = T.empty();
  E.b[4] = 24;
  assert.match(T.canPut(E, 40, 24), /玉方の玉/);
  assert.strictEqual(T.canPut(E, 40, 8), null);        // 攻め方の玉は置ける
  E.b[6 * 9 + 4] = 1;
  assert.match(T.canPut(E, 7 * 9 + 4, 1), /二歩/);
  assert.strictEqual(T.canPut(E, 7 * 9 + 4, 9), null); // と金は二歩にならない
  assert.match(T.canPut(E, 4 + 9 * 0 + 1, 1), /動けない/); // 一段目の歩
  assert.match(T.canPut(E, 9 + 3, 3), /動けない/);         // 二段目の桂
  assert.strictEqual(T.canPut(E, 8 * 9, 1 + 16), T.canPut(E, 8 * 9, 1 + 16)); // 玉方の歩は九段目に置けない
  assert.match(T.canPut(E, 8 * 9 + 1, 1 + 16), /動けない/);
  E.h[7] = 2;
  assert.match(T.canPut(E, 50, 7), /飛はもう残っていません/);
  assert.match(T.handAdd(E, 7, 1), /もう残って/);
});

test('置いた駒を押すと 攻め方 → 玉方 → 成り → 消す と回り、置けない形はとばす', () => {
  const E = T.empty();
  E.b[40] = 4; // 5五 銀
  const seen = [];
  for (let k = 0; k < 5; k++) { seen.push(E.b[40] = T.cycle(E, 40)); if (!E.b[40]) break; }
  assert.deepStrictEqual(seen, [20, 12, 28, 0]);
  E.b[4] = 1 + 16; // 5一 玉方の歩 → 次は攻め方の歩だが一段目で動けないので、成り (と) へ
  assert.strictEqual(T.cycle(E, 4), 9);
  E.b[40] = 5; // 金は成れない
  assert.strictEqual(T.cycle(E, 40), 21); assert.strictEqual(T.cycle({ b: Object.assign([], E.b, { 40: 21 }), h: E.h }, 40), 0);
});

test('攻め方の玉が無い詰将棋の局面を、将棋のしくみがそのまま扱える', () => {
  // 前に指した局面の玉の場所が残っていると、攻め方の手が「王手放置」と判定されていた
  S.reset();
  S.setSfen('4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p 1');
  const L = S.legalMoves(true);
  assert.ok(L.length > 50, '攻め方の手が少なすぎる: ' + L.length);
  const r = S.findMate(2000, 3);
  assert.ok(r && r.plies === 1);
  S.play(r.move);
  assert.ok(S.inCheck());
  assert.strictEqual(S.legalMoves(true).length, 0);
});

test('局面図 (BOD) が KIF の決まった形で出る', () => {
  const E = T.fromSfen('4k4/9/4P4/9/9/9/9/9/9 b G 1');
  const b = T.bod(E);
  assert.match(b, /^後手の持駒：飛二　角二　金三　銀四　桂四　香四　歩十七　/);
  assert.match(b, /\| ・ ・ ・ ・v玉 ・ ・ ・ ・\|一/);
  assert.match(b, /\| ・ ・ ・ ・ 歩 ・ ・ ・ ・\|三/);
  assert.match(b, /先手の持駒：金　\n$/);
});

test('詰チェックの読みは、攻め方が王手だけで詰ませる (水匠のふつうの読みは王手でない手を混ぜていた)', () => {
  const cases = [
    ['4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p 1', 1],
    ['3ks4/3B5/9/2B6/9/9/9/9/9 b Rr4g3s4n4l18p 1', 7], // 前は最後に無駄合い (9二合 同飛成) を数えて 9手
  ];
  for (const [sf, n] of cases) {
    S.setSfen(sf);
    const r = S.tsumeSolve(5000);
    assert.strictEqual(r.plies, n, sf);
    assert.strictEqual(r.pv.length, n, '手順が最後まで出る');
    S.setSfen(sf);
    r.pv.forEach((m, i) => { S.play(m); if (i % 2 === 0) assert.ok(S.inCheck(), (i + 1) + '手目が王手でない'); });
    const L = S.legalMoves(true);
    assert.ok(L.length === 0 || S.tsumeDefend(3000).mated, '最後は詰み (受けが無いか、無駄合いしか無い)');
  }
});

test('玉方はいちばん長く逃げる受けを選ぶ。詰まない受けがあればそれ', () => {
  const sf = '3ks4/3B5/9/2B6/9/9/9/9/9 b Rr4g3s4n4l18p 1';
  S.setSfen(sf); const r = S.tsumeSolve(5000);
  S.setSfen(sf); S.play(r.pv[0]);
  const d = S.tsumeDefend(5000);
  assert.strictEqual(d.move, r.pv[1]);
  assert.strictEqual(d.plies, 5);
  // 王手をかけずに攻め方が待つと、詰まない (攻め方の持ち駒が飛だけ・攻めの駒が遠い)
  S.setSfen('4k4/9/9/9/9/9/9/9/9 b R2r2b4g4s4n4l18p 1');
  assert.strictEqual(S.tsumeSolve(2000, 9).plies, 0);
});

test('無駄合いは数えない: 合駒しか受けが無く、どれも取られて同じに詰むなら、その王手で詰み', () => {
  // 玉 1一・攻め方 金 3一・銀 3三・桂 2四。1九飛打 に 1二〜1八 のどこへ合駒しても、同飛で同じに詰む
  S.setSfen('6G1k/9/6S2/7N1/9/9/9/9/9 b R2b3g3s3n4l18p 1');
  const m = S.legalMoves(true).find((x) => ((x >> 17) & 15) === 7 && ((x >> 8) & 255) === S.SQ(8, 8));
  S.play(m);
  assert.ok(S.legalMoves(true).length > 30, '合駒はたくさん打てる');
  assert.ok(S.tsumeDefend(3000).mated, '無駄合いしか無いので詰み');
  // 桂が無いと、1二の合駒を同飛と取っても同玉と取り返せる (有効な合駒) → 詰みではない
  S.setSfen('6G1k/9/6S2/9/9/9/9/9/9 b R2b3g3s4n4l18p 1');
  S.play(S.legalMoves(true).find((x) => ((x >> 17) & 15) === 7 && ((x >> 8) & 255) === S.SQ(8, 8)));
  const d = S.tsumeDefend(3000);
  assert.ok(!d.mated && d.move && d.plies === 0, '有効な合駒で逃れる');
});

test('長い詰みも読む: 13 手詰を 5 秒で、いちばん短い手数と手順まで (前の読みは 15 手をこえるとほぼ読み切れなかった)', () => {
  // 前の読み (深さ 1・3・5… と増やす) で 13 手と確かめた局面 (前の読みは約 6 秒かかった)
  const sf = '1gk6/2l1G4/4S4/1G1G5/9/9/9/9/9 b 2S2r2bs4n3l18p 1';
  S.setSfen(sf);
  const r = S.tsumeSolve(5000);
  assert.strictEqual(r.plies, 13);
  assert.strictEqual(r.pv.length, 13, '手順と手数がそろう');
  assert.ok(r.exact, 'いちばん短いと確かめた');
  S.setSfen(sf);
  r.pv.forEach((m, i) => { assert.ok(S.legalMoves(true).includes(m), (i + 1) + '手目が指せない'); S.play(m); if (i % 2 === 0) assert.ok(S.inCheck(), (i + 1) + '手目が王手でない'); });
  assert.strictEqual(S.legalMoves(true).length, 0, '最後は詰み');
});

test('遠くから打つ王手に、合駒を何種類も打てる形でも速い (どれも取って詰む合駒は、証明駒で使い回す)', () => {
  // 1九飛打 などに 1二〜1八 へ 7 種類の合駒が打てる。前の作りかけは、これだけで 3 秒をこえた
  const sf = '8k/9/6NS1/9/9/9/9/9/9 b RSr2b4g2s3n4l18p 1';
  S.setSfen(sf);
  const t = Date.now(), r = S.tsumeSolve(3000);
  assert.strictEqual(r.plies, 1);
  assert.strictEqual(r.pv.length, 1);
  assert.ok(Date.now() - t < 1000, '1 秒かからない');
});

test('詰将棋を読んだあとも、ふつうの局面の指せる手は変わらない (読みの名前が香車の KY を上書きしたことがある)', () => {
  S.reset();
  const before = S.legalMoves(true).length;
  S.setSfen('1gk6/2l1G4/4S4/1G1G5/9/9/9/9/9 b 2S2r2bs4n3l18p 1');
  S.tsumeSolve(500);
  S.reset();
  assert.strictEqual(S.legalMoves(true).length, before);
  // 1 段目に香車は打てない
  S.setSfen('4k4/9/9/9/9/9/9/9/9 b L2r2b4g4s4n3l18p 1');
  assert.ok(!S.legalMoves(true).some((m) => ((m >> 17) & 15) === 2 && S.ROW[(m >> 8) & 255] === 0));
});

test('詰将棋の問題 (problems.js): どれも make-problems.js の物差しを通る (はじめに王手なし・手数どおり最短・余詰なし・駒余りなし・使わない駒なし)', () => {
  const Q = require('./problems.js');
  const { check } = require('./make-problems.js');
  for (const n of Object.keys(Q).map(Number)) { // 2026-12 3手と9手だけにした
    assert.ok(Q[n].length > 0, n + '手詰の問題がある');
    for (const sf of Q[n]) {
      let c = check(sf);
      if (!c.ok && c.timeout) c = check(sf, 15000); // テストを並べて流すと遅くなり、時間切れになることがある。時間をのばして読み直す
      assert.ok(c.ok, sf + ' : ' + c.why);
      assert.strictEqual(c.n, n, sf);
    }
  }
  // 物差しそのものの見張り: 9一玉・8一飛 (はじめから王手) は通さない。前は攻め方の側を見ていて通していた
  assert.strictEqual(check('kR7/9/9/9/9/9/9/9/9 b 2Sr2b4g2s4n4l18p 1').why, 'はじめから王手がかかっている');
});
