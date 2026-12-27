/* review.js — ふりかえり (分かれ目さがし) のテスト */
const test = require('node:test'), assert = require('node:assert');
const R = require('./review.js');

test('分かれ目: 自分の手だけを、見込みの下がり幅の大きい順に出す', () => {
  // 先手 (0) の手は p=0,2,4…。p=2 で +200→-900、p=6 で -800→-2000、p=5 (相手の手) の動きは数えない
  const ev = [[0, 50], [1, 40], [2, 200], [3, -900], [4, -850], [5, -850], [6, -100], [7, -2000]].map(([p, ev]) => ({ p, ev }));
  const f = R.forks(ev, 10, 0, null);
  assert.deepEqual(f.map((x) => x.p), [6, 2]);
  assert.ok(f[0].loss > f[1].loss && f[1].loss > 30);
});

test('分かれ目: 指す前の読みが無ければ 1 つ前の評価で代え、終わった局面の点 (負け 0%) は使わない', () => {
  const ev = [{ p: 1, ev: 30 }, { p: 3, ev: -1200 }, { p: 5, ev: -9999 }];
  const f = R.forks(ev, 5, 0, null);
  assert.deepEqual(f.map((x) => [x.p, x.before, x.after]), [[2, 30, -1200]]);
});

test('分かれ目: 後手・記録なし・大きく動かない将棋', () => {
  assert.deepEqual(R.forks([{ p: 1, ev: 0 }, { p: 2, ev: -700 }], 4, 1, null).map((x) => x.p), [1]);
  assert.deepEqual(R.forks([], 40, 0, null), []);
  assert.deepEqual(R.forks(undefined, 40, 0, null), []);
  assert.deepEqual(R.forks([{ p: 0, ev: 0 }, { p: 1, ev: -60 }, { p: 2, ev: -60 }, { p: 3, ev: -120 }], 6, 0, null), []);
});

test('後手から始まる局面 (駒落ちなど) では、手番の数え方が入れかわる', () => {
  const s = 'lnsgkgsnl/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1';
  assert.equal(R.sideAt(s, 0), 1); assert.equal(R.sideAt(s, 1), 0); assert.equal(R.sideAt(null, 0), 0);
  assert.deepEqual(R.forks([{ p: 1, ev: 900 }, { p: 2, ev: -200 }], 5, 0, s).map((x) => x.p), [1]);
});

test('確かめ: いい手が指した手と同じ・下がり幅が小さいときは分かれ目にしない', () => {
  const a = { ev: 300, pv: ['7g7f', '3c3d'] }, b = { ev: 800, pv: ['2b3c'] };
  const j = R.judge('8h3c+', a, b);
  assert.ok(j.ok); assert.equal(j.best, '7g7f'); assert.equal(j.after, -800); assert.deepEqual(j.reply, ['2b3c']);
  assert.equal(R.judge('7g7f', a, b).ok, false);
  assert.equal(R.judge('8h3c+', a, { ev: -280, pv: [] }).ok, false);
});
