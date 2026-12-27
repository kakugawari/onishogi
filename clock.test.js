const test = require('node:test'), assert = require('node:assert');
const T = require('./clock.js');

test('持ち時間を使い切ると秒読みになり、秒読みは 1 手ごとにもどる', () => {
  const ck = T.make('10-30');
  assert.deepEqual(ck.t, [600000, 600000]);
  assert.equal(T.view(ck, 0, true).text, '10:00');
  assert.equal(T.use(ck, 0, 599000), false);
  assert.equal(T.view(ck, 0, true).text, '0:01');
  assert.equal(T.use(ck, 0, 3000), false); // 1 秒で持ち時間が終わり、秒読みを 2 秒使った
  assert.deepEqual([ck.t[0], ck.u, T.view(ck, 0, true).text, T.view(ck, 0, true).byo], [0, 28000, '28', true]);
  T.moved(ck);
  assert.equal(T.view(ck, 0, true).text, '30');
  assert.equal(T.use(ck, 0, 29950), false);
  assert.equal(T.view(ck, 0, true).text, '1'); // まだ切れていないうちは 0 と出さない
  assert.equal(T.use(ck, 0, 60), true);
  assert.equal(ck.t[1], 600000); // あいての時計は動かない
});
test('切れ負けは、持ち時間がなくなったら終わり', () => {
  const ck = T.make('10-0');
  assert.equal(T.use(ck, 1, 599999), false);
  assert.equal(T.view(ck, 1, true).text, '0:01');
  assert.equal(T.use(ck, 1, 1), true);
  assert.equal(T.view(ck, 1, true).text, '0:00');
});
test('水匠の考える時間は変わらない。切れ負けで残りが少ないときだけ短くなり、長い将棋でも切れない', () => {
  assert.equal(T.think(T.make('10-30'), 1, 3000), 3000);
  const b = T.make('10-30'); b.t[1] = 0; assert.equal(T.think(b, 1, 3000), 3000);
  const ck = T.make('10-0'); let n = 0;
  assert.equal(T.think(ck, 1, 3000), 3000);
  while (n < 300 && !T.use(ck, 1, Math.max(500, T.think(ck, 1, 3000)))) n++; // 1 手は短くても 0.5 秒
  assert.ok(n >= 250, `水匠が ${n} 手指せる`);
});
test('保存した時計を読みもどす。秒読みの途中はその手のはじめから。こわれた物は使わない', () => {
  assert.deepEqual(T.load({ id: '10-30', t: [0, 5000], u: 1200 }), { id: '10-30', t: [0, 5000], u: 30000 });
  for (const x of [null, {}, { id: 'x', t: [1, 1] }, { id: '10-30', t: [1] }, { id: '10-30', t: [1, null] }, { id: '10-0', t: [-1, 5] }]) assert.equal(T.load(x), null);
});
