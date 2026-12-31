// 戦型の練習 (senkei.js) のテスト
const test = require('node:test'), assert = require('node:assert');
const S = require('./core.js'), K = require('./senkei.js');
const own = (d, side) => K.compile(S, d.id, side);
// 升の並び (goal: 自分から見た 81 マス) から「8八の駒」を取る
const at = (g, s) => g['abcdefghi'.indexOf(s[1]) * 9 + 9 - +s[0]];
const [P, L, N, G_, KIN, B, R, O] = [1, 2, 3, 4, 5, 6, 7, 8];

test('頼まれた戦型が先頭にあり、どの戦型も先手と後手の両方がある', () => {
  assert.deepEqual(K.LIST.slice(0, 3).map((d) => d.name), ['角換わり腰掛け銀', '雁木', '居飛車穴熊']);
  for (const d of K.LIST) { assert.equal(d.sides.length, 2); for (const s of [0, 1]) assert.ok(d.sides[s].length >= 1, d.name); }
  assert.equal(new Set(K.LIST.map((d) => d.id)).size, K.LIST.length);
});

test('どの手順も全部指せる手で、あなたの手にはぜんぶ ねらいがある', () => {
  let n = 0;
  for (const d of K.LIST) for (const side of [0, 1]) for (const line of own(d, side).lines) {
    S.reset(); assert.ok(line.t, d.name + ' の説明');
    line.ms.forEach((u, i) => {
      const m = K.find(S, u); assert.ok(m, `${d.name} ${line.key} ${i + 1} ${u}`);
      if (i % 2 === side) { const a = K.aim(d.id, side, u, K.PN[(m >> 17) & 15 || S.board[m & 255] & 15]); assert.ok(a && !/[{}]/.test(a) && a.length <= 32, `${d.name} ${line.key} ${i + 1} ${u} 「${a}」`); n++; }
      S.play(m);
    });
  }
  assert.ok(n > 500, String(n)); S.reset();
});

test('できあがりは、その戦型の形になっている (先手も後手も自分から見た向きで)', () => {
  const shape = {
    koshikake: (g) => at(g, '5f') === G_ && at(g, '7g') === G_ && at(g, '7h') === KIN && at(g, '3g') === N && (at(g, '4h') === KIN && at(g, '2i') === R || at(g, '5h') === KIN && at(g, '2h') === R) && !g.includes(B),
    gangi: (g) => at(g, '6g') === G_ && at(g, '4g') === G_ && at(g, '7h') === KIN && at(g, '5h') === KIN && at(g, '6i') === O && at(g, '7g') === B && at(g, '6f') === P,
    anaguma: (g) => at(g, '9i') === O && at(g, '9h') === L && at(g, '8h') === G_ && at(g, '7i') === KIN && at(g, '6g') === KIN && at(g, '2h') === R,
    yagura: (g) => at(g, '8h') === O && at(g, '7h') === KIN && at(g, '6g') === KIN && at(g, '7g') === G_,
    yokofu: (g) => at(g, '5h') === O && at(g, '2f') === R && at(g, '7h') === KIN,
    aigakari: (g) => at(g, '2f') === R && at(g, '7h') === KIN && at(g, '7f') === P && at(g, '3f') !== R,
    shiken: (g) => at(g, '6h') === R && at(g, '2h') === O && at(g, '3h') === G_ && at(g, '4i') === KIN && (at(g, '5h') === KIN || at(g, '4g') === KIN),
    sanken: (g) => at(g, '7h') === R && at(g, '2h') === O && at(g, '3h') === G_ && at(g, '4i') === KIN && (at(g, '5h') === KIN || at(g, '4g') === KIN),
    naka: (g) => at(g, '5h') === R && at(g, '2h') === O && at(g, '3h') === G_ && at(g, '5e') === P,
  };
  for (const d of K.LIST) for (const side of [0, 1]) for (const line of own(d, side).lines) assert.ok(shape[d.id](line.goal), `${d.name} ${side ? '後手' : '先手'} ${line.key}`);
  S.reset();
});

test('手をひっくり返すと、後手のマスの名前になる', () => {
  assert.equal(K.flip('7g7f'), '3c3d'); assert.equal(K.flip('P*8g'), 'P*2c'); assert.equal(K.flip('8h3c+'), '2b7g+');
  assert.equal(K.say('{5f}と{2i}', 0), '５六と２九'); assert.equal(K.say('{5f}と{2i}', 1), '５四と８一');
});

test('手順どおりに進むあいだは、いつも次の手が見つかる。ちがう順番でも同じ局面なら手順にもどる', () => {
  for (const d of K.LIST) for (const side of [0, 1]) {
    const C = own(d, side);
    C.lines.forEach((line, li) => { S.reset(); for (const u of line.ms) { const b = K.book(C, S, li); assert.equal(b.u, u); S.play(K.find(S, u)); } assert.ok(K.book(C, S, li)); });
  }
  const C = own(K.LIST[0], 0); S.reset(); S.play(K.find(S, '2g2f')); // ２六歩から始めても手順の中で、相手の返事も決まる
  for (const li of [0, 1, 2]) assert.equal(K.book(C, S, li).u, '8c8d'); S.reset(); assert.equal(K.book(C, S, 1).u, '7g7f');
  for (const u of '2g2f 8c8d 7g7f'.split(' ')) S.play(K.find(S, u)); // ２六歩から始めても
  assert.equal(K.book(C, S, 0).u, '8d8e'); S.reset();
});

test('相手が手順とちがう手を指しても、残りの手は指せる手だけが出て、組み終わるまで減っていく', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let off = 0, fin = 0;
  for (const d of K.LIST) for (const side of [0, 1]) for (let k = 0; k < 6; k++) {
    const C = own(d, side), li = k % C.lines.length, dev = 2 + rnd(12); S.reset();
    for (let ply = 0; ply < 70; ply++) {
      const legal = S.legalMoves(true); if (!legal.length) break;
      if (ply % 2 !== side) { const b = K.book(C, S, li); S.play(b && b.u && ply < dev ? K.find(S, b.u) : legal[rnd(legal.length)]); continue; }
      const b = K.book(C, S, li), p = K.pending(C, S, li);
      for (const u of p.us) assert.ok(K.find(S, u), u);
      assert.ok(p.left <= p.total);
      if (b && b.u) { S.play(K.find(S, b.u)); continue; }
      off++; if (!p.left) { fin++; break; }
      S.play(p.us.length ? K.find(S, p.us[0]) : legal[rnd(legal.length)]);
    }
  }
  assert.ok(off > 300 && fin > 10, `${off} ${fin}`); S.reset();
});

test('ねらいは 23 字まで (15px で 1 行。2 行になると、相手がちがう手を指したときの札からはみ出す)', () => {
  for (const d of K.LIST) for (const o of [d.aims, d.aimsG || {}]) for (const k in o) assert.ok(K.say(o[k], 0).length <= 23, `${d.name} ${k} ${o[k]}`);
});
