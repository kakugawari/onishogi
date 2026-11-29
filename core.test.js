const test = require('node:test');
const assert = require('node:assert');
const S = require('./core.js');

test('初期局面から指せる手の数が正しい (perft 1〜3 手: 30 / 900 / 25470)', () => {
  S.reset();
  assert.strictEqual(S.perft(1), 30);
  assert.strictEqual(S.perft(2), 900);
  assert.strictEqual(S.perft(3), 25470);
});

test('1 手詰めを見つけて、指すと相手の手が 0 になる (頭金)', () => {
  // 後手玉 5一、先手の歩 5三、持ち駒に金
  S.setSfen('4k4/9/4P4/9/9/9/9/9/4K4 b G 1');
  const r = S.findMate(2000, 3);
  assert.ok(r && r.plies === 1, '1 手詰めが見つからない');
  S.play(r.move);
  assert.strictEqual(S.legalMoves(true).length, 0);
  assert.ok(S.inCheck());
});

test('二歩・行き所のない駒は打てない', () => {
  S.setSfen('4k4/9/9/9/9/9/4P4/9/4K4 b PN 1');
  const drops = S.legalMoves(true).filter((m) => (m >> 17) & 15);
  const col = (m) => S.COL[(m >> 8) & 255], row = (m) => S.ROW[(m >> 8) & 255];
  assert.ok(!drops.some((m) => ((m >> 17) & 15) === 1 && col(m) === 4), '歩のある筋に歩を打てた');
  assert.ok(!drops.some((m) => ((m >> 17) & 15) === 1 && row(m) === 0), '1 段目に歩を打てた');
  assert.ok(!drops.some((m) => ((m >> 17) & 15) === 3 && row(m) <= 1), '1・2 段目に桂を打てた');
});

test('内蔵AI は短い時間でも合法手を返す', () => {
  S.reset();
  const r = S.think(300);
  assert.ok(S.legalMoves(true).includes(r.move));
});
