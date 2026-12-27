/* kifu.js (棋譜の読み書き) と kit.js のテスト。将棋の道具箱のテストから、棋譜にかかわる物を移した */
const test = require('node:test'), assert = require('node:assert');
const K = require('./kit.js'), F = require('./kifu.js'), S = K.core;
function randomGame(seed, n) { let x = seed; const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; S.setSfen(K.START); const ms = []; for (let i = 0; i < n; i++) { const L = K.legal(); if (!L.length) break; const m = L[Math.floor(rnd() * L.length)]; ms.push(m); S.play(m); } return ms; }
test('でたらめに指した 40 局が、KIF・KI2・CSA・USI で書いて読んでも同じ手順になる', () => {
  for (let s = 1; s <= 40; s++) { const G = F.fromMoves(K.START, randomGame(s, 120), { 先手: 'A', 後手: 'B' }), want = G.moves.map((e) => e.usi).join(' ');
    for (const w of [F.writeKif, F.writeKi2, F.writeCsa, F.writeUsi]) { const H = F.parse(w(G)); assert.equal(H.moves.map((e) => e.usi).join(' '), want); assert.deepEqual(H.notes, []); } }
});
test('KIF: 名前・同・打・コメント・投了・時間・BOM・改行の種類', () => {
  const G = F.parse('\ufeff手合割：平手\r\n先手：ひな\r\n後手：たろう\r\n手数----指手---------消費時間--\r\n   1 ７六歩(77)   ( 0:03/00:00:03)\r\n*感想\r\n   2 ３四歩(33)\r\n   3 ２二角成(88)\r\n   4 同　銀(31)\r\n   5 ４五角打\r\n   6 投了\r\n');
  assert.deepEqual(G.moves.map((e) => e.usi), ['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e']); assert.equal(G.header['先手'], 'ひな'); assert.equal(G.result.winner, 0);
});
test('KIF: 駒落ち・指せない手で止まる・変化は読みとばす・CSA', () => {
  const k = F.parse('手合割：二枚落ち\n上手：先生\n下手：ひな\n   1 ６二銀(71)\n   2 ７六歩(77)\n'); assert.equal(k.start, F.HANDI['二枚落ち']); assert.equal(k.moves.length, 2); assert.equal(k.header['下手'], 'ひな');
  const b = F.parse('   1 ７六歩(77)\n   2 ７五歩(77)\n'); assert.equal(b.moves.length, 1); assert.match(b.notes[0], /2手目/);
  assert.equal(F.parse('   1 ７六歩(77)\n   2 ３四歩(33)\n\n変化：2手\n   2 ８四歩(83)\n').moves.length, 2);
  assert.equal(F.parse('V2.2\nPI\n+\n+7776FU,T12\n-3334FU,T3\n%TORYO').moves.length, 2);
  assert.equal(F.parse('こんにちは').moves.length, 0);
});
