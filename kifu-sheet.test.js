// 印刷用の棋譜 (A4) の読み方と組み方のテスト
const test = require('node:test');
const assert = require('node:assert');
const K = require('./kifu-sheet.js');

const KIF = `# ---- 鬼しょうぎ 棋譜ファイル ----
開始日時：2026/11/29
手合割：平手
先手：あなた
後手：水匠
手数----指手---------消費時間--
   1 ７六歩(77)   ( 0:00/00:00:00)
   2 ３四歩(33)   ( 0:00/00:00:00)
   3 ２二角成(88)   ( 0:00/00:00:00)
   4 同　銀(31)   ( 0:00/00:00:00)
   5 投了   ( 0:00/00:00:00)
まで4手で後手の勝ち
`;

test('鬼しょうぎの KIF を読める (移動元と消費時間を消し、投了は指し手に入れない)', () => {
  const g = K.parseKif(KIF);
  assert.deepStrictEqual(g.moves, ['７六歩', '３四歩', '２二角成', '同　銀']);
  assert.strictEqual(g.sente, 'あなた');
  assert.strictEqual(g.gote, '水匠');
  assert.strictEqual(g.date, '2026/11/29');
  assert.strictEqual(g.result, 'まで4手で後手の勝ち');
});

// 長さがちがっても、指し手とグラフが外枠の中に収まる (描く前に置き場所を決めるので、ここで確かめられる)
for (const n of [1, 40, 120, 121, 150, 230, 300, 400]) {
  test(`${n} 手: 指し手が外枠の中に収まり、全部の手に場所がある`, () => {
    const L = K.layout(n, true);
    assert.ok(L.cols * L.rows >= n, `${L.cols}列 x ${L.rows}行`);
    assert.ok(L.movesBottom <= L.inner.b + 0.01, `指し手の下 ${L.movesBottom.toFixed(1)} / 枠の中 ${L.inner.b.toFixed(1)}`);
    assert.ok(L.fs >= (n <= 300 ? 7.5 : 6), `字の大きさ ${L.fs.toFixed(2)}pt`);
    if (L.graph) assert.ok(L.graph.y + L.graph.h + 10 <= L.inner.b && L.graph.y > L.movesBottom, 'グラフも枠の中で、指し手と重ならない');
  });
}
test('ふつうの長さ (120 手まで) なら、形勢グラフの場所がある', () => {
  for (const n of [1, 80, 120, 150]) assert.ok(K.layout(n, true).graph, `${n} 手`);
  assert.strictEqual(K.layout(80, false).graph, null, 'グラフの記録が無ければ描かない');
});
test('駒落ちの KIF (下手・上手) も読める', () => {
  const g = K.parseKif('手合割：二枚落ち\n下手：あなた\n上手：水匠\n   1 ６二銀(71)\n   2 ７六歩(77)\nまで2手で下手の勝ち\n');
  assert.strictEqual(g.sente, 'あなた'); assert.strictEqual(g.gote, '水匠'); assert.strictEqual(g.moves.length, 2);
});
