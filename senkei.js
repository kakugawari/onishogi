/*
 * 戦型の練習 (2026-12 使う人に頼まれた「角換わりとか居飛車穴熊とか、やりたい戦型を選んで、どこに打てばいいのかを教えてほしい」)。
 * 手順の表と、いまの局面で「次に指す手」をさがす計算。DOM を触らない (senkei.test.js)。
 *   手順 (lines) は▲△の両方の手。同じ手順を、先手の練習にも後手の練習にも使う (side で「あなたの手」が決まる)
 *   ねらい (aims) は先手から見た向きで書く。後手のときは手も { } の中のマスもひっくり返す
 *   鍵の頭に駒の名前を付けると (銀8h7g)、その駒のときだけ。aimsG は後手の練習のときだけ先に見る
 * 手順は 1 手ずつ水匠5 で確かめてある。直したら senkei.test.js と、CLAUDE.md「戦型の練習」の確かめ方をもう一度
 */
(function (root) {
  'use strict';
  var EDGE1 = '端の歩。おたがいに突いて、形をととのえる', EDGE9 = '端の歩。玉の逃げ道を広げておく';
  var LIST = [
    {
      id: 'koshikake', name: '角換わり腰掛け銀', yomi: 'かくがわりこしかけぎん', kind: '居飛車',
      desc: '角を交換して、銀を{5f}にすえる。攻めと守りのバランスがいい戦型です',
      sides: [['k1', 'k2', 'k3'], ['k1', 'k2', 'k3']],
      aims: {
        '7g7f': '角の通り道をあける', '2g2f': '飛車の前の歩を進める', '2f2e': '歩をのばして、相手に受けさせる',
        '角8h7g': '角を上がって、相手の飛車先の歩を受ける', '7i6h': '角を取られたとき、銀で取り返せるようにする',
        '6i7h': '金を上がって、飛車先を守る', '6h7g': '銀で取り返す。前に出た銀が守りの中心になる',
        '3i3h': '右の銀を出す。{4g}から{5f}へ向かう', '4g4f': '銀が進む道をつくる', '3h4g': '銀を前へ。つぎは{5f}をめざす',
        '9g9f': EDGE9, '1g1f': EDGE1, '5i6h': '玉を、飛車からはなれた方へ動かす', '3g3f': '桂がはねる道をあける',
        '2i3g': '桂をはねる。{4e}へ跳ぶ攻めができる', '4i4h': '金を上がる。飛車を{2i}に引く準備', '2h2i': '飛車を引いて、下の段を守る。角を打たれるすきが減る',
        '4g5f': '歩の上に銀が座った。これが「腰掛け銀」', '6g6f': '{6e}に歩や銀が来るのをふせぐ', '6h7i': '玉をもう一つ奥へ',
        '4i5h': '金を玉に近づけて、守りを固める', '玉7i8h': '玉がいちばん安全なマスに入った'
      },
      aimsG: {
        '8h3c+': '角を交換する。ここから「角換わり」になる', '7i6h': '銀を上がって、{7g}へ出る準備', '7i8h': '銀を上がって、{7g}へ出る準備',
        '6h7g': '銀を{7g}へ。飛車先がしっかり守れる', '銀8h7g': '銀を{7g}へ。飛車先がしっかり守れる',
        '3i3h': '銀を出す。{4g}から{5f}へ向かう', '3i4h': '銀を出す。{4g}から{5f}へ向かう', '4h4g': '銀を前へ。つぎは{5f}をめざす',
        '5i6i': '玉を囲いの方へ寄せる', '6i7i': '玉をもう一つ奥へ', '2i3g': '桂をはねて、攻めにも守りにも使えるようにする'
      }
    },
    {
      id: 'gangi', name: '雁木', yomi: 'がんぎ', kind: '居飛車',
      desc: '角道を止めて、2枚の銀を{6g}と{4g}に開いて構えます。相手の形に合わせやすい戦型です',
      sides: [['g1', 'g2', 'g3'], ['h1', 'h2']],
      aims: {
        '7g7f': '角の通り道をあける', '6g6f': '角道を止めて、角交換をさける。雁木の第一歩', '7i6h': '左の銀を{6g}へ運ぶ',
        '6h6g': '雁木でいちばん大事な銀。{6g}にすえる', '8h7g': '角を上がって、相手の飛車先の歩を受ける', '6i7h': '金を上がって、角の頭を守る',
        '3i4h': '右の銀も上がる', '2g2f': '飛車の前の歩を進めて、攻めの用意', '5g5f': '5筋の歩を突いて、銀や角を動きやすくする', '4g4f': '銀が{4g}へ上がる道をつくる',
        '4h4g': '2枚の銀が左右に開いた。「ツノ銀」の形', '4i5h': '金を上がる。2枚の金で玉のまわりを守る', '5i6i': '玉を金のそばへ寄せる',
        '3g3f': '桂がはねる道をあける', '2i3g': '桂をはねる。いつでも攻められる形', '1g1f': EDGE1, '9g9f': EDGE9
      },
      aimsG: { '7i6h': '銀を{6g}へ運ぶ', '3i4h': 'もう1枚の銀も上がる' }
    },
    {
      id: 'anaguma', name: '居飛車穴熊', yomi: 'いびしゃあなぐま', kind: '居飛車',
      desc: '相手が振り飛車のときの戦型。玉をすみに入れて、金と銀でふたをします。とても固い囲いです',
      sides: [['a1', 'a2'], ['b1', 'b2']],
      aims: {
        '7g7f': '角の通り道をあける', '2g2f': '飛車の前の歩を進める', '3i4h': '銀を上がる。あとで{5g}から攻めに使う',
        '5i6h': '玉を囲いの方へ動かす', '6h7h': '玉をもう一つ奥へ', '5g5f': '銀が{5g}へ上がる場所をつくる', '4i5h': '金を玉の方へ寄せる',
        '2f2e': '歩をのばして、相手の角に受けさせる', '8h7g': '角を上がって、玉の通り道をあける', '7h8h': '角がいたマスへ玉を進める',
        '6g6f': '角交換をさける歩。{6g}に金も上がれる', '9i9h': '香を上がって、玉が入る穴をあける', '8h9i': '玉をいちばんすみへ。「穴熊」に入った',
        '7i8h': '銀でふたをする。王手がかかりにくくなった', '5h6g': '金を上がって、上からの攻めにそなえる', '6i7i': '金も玉のそばへ。がっちり固まった',
        '4h5g': '銀を前へ。ここから攻めの用意', '9g9f': '端の歩を受けて、端からの攻めにそなえる'
      }
    },
    {
      id: 'yagura', name: '矢倉', yomi: 'やぐら', kind: '居飛車',
      desc: '金2枚と銀で玉を守る、昔からある囲い。上からの攻めに強い形です',
      sides: [['y1', 'y2'], ['y1', 'y2']],
      aims: {
        '7g7f': '角の通り道をあける', '7i6h': '銀を{7g}へ運ぶ', '6h7g': '矢倉の主役の銀。飛車先をしっかり守る', '2g2f': '飛車の前の歩を進める',
        '3i4h': 'もう1枚の銀も上がる', '6i7h': '金を上がって、銀をうしろから支える', '5g5f': '5筋の歩を突いて、銀や角を動きやすくする', '5i6i': '玉を囲いの方へ寄せる',
        '4i5h': 'もう1枚の金も近づける', '6g6f': '金が{6g}へ上がる場所をつくる', '5h6g': '金を{6g}へ。金と銀が並んだ、矢倉の形',
        '8h7i': '角を引く。玉が{8h}へ入れるようになる', '3g3f': '歩を突いて、角や桂の道をあける', '角7i6h': '角をもう一つ動かして、玉の通り道をあける',
        '6i7i': '玉を進める', '7i8h': '玉が矢倉に入った。「入城」という'
      }
    },
    {
      id: 'yokofu', name: '横歩取り', yomi: 'よこふどり', kind: '居飛車',
      desc: '飛車で相手の歩を取りにいく、はげしい戦型。飛車と角が大きく動きます',
      sides: [['x1', 'x2'], ['x1', 'x2']],
      aims: {
        '7g7f': '角の通り道をあける', '2g2f': '飛車の前の歩を進める', '2f2e': '歩をさらに進めて、飛車で攻める用意',
        '6i7h': '先に金で{8g}を守る。これを忘れると危ない', '2e2d': '歩をぶつけて、飛車先の歩を交換する', '2h2d': '飛車で歩を取る',
        '8g8f': '相手の歩を取る', '2d3d': '横の歩を取った。これが「横歩取り」', '3d3f': '飛車を引く。{7f}の歩も守っている',
        '3f2f': '相手の飛車が{2d}へ回るのをふせぐ', 'P*8g': '歩を打って、相手の飛車を止める', '5i5h': '玉をまん中に。左右の攻めにそなえる「中住まい」',
        '3i3h': '銀を上がって、陣地のすきを減らす', '3i4h': '銀を上がって、陣地のすきを減らす', '9g9f': EDGE9, '1g1f': EDGE1
      },
      aimsG: {
        '7g7f': '角の通り道をあける。横の歩は、わざと取らせる', '8h7g': '角を{7g}へ。よく指される「３三角」の形', '2d2f': '飛車を引く。いつでも横に動ける位置',
        '7i8h': '銀を上がって、角がいたマスのすきをうめる'
      }
    },
    {
      id: 'aigakari', name: '相掛かり', yomi: 'あいがかり', kind: '居飛車',
      desc: 'おたがいに飛車の前の歩をのばす戦型。角道をあけるのは、あとまわしです',
      sides: [['i1', 'i2'], ['i1', 'i2']],
      aims: {
        '2g2f': '飛車の前の歩を進める', '2f2e': '歩をさらに進めて、飛車で攻める用意', '6i7h': '先に金で{8g}を守る。これを忘れると危ない',
        '2e2d': '歩をぶつけて、飛車先の歩を交換する', '2h2d': '飛車で歩を取る。持ち駒に歩ができる', '2d2f': '飛車を引く。横にも動けるいい位置',
        '3i3h': '銀を上がって、飛車がいたあたりを守る', '9g9f': EDGE9, '1g1f': EDGE1, '5i6h': '玉を、飛車からはなれた方へ動かす', '7g7f': '角の通り道をあける',
        '8g8f': '相手の歩を取る', 'P*8g': '歩を打って、相手の飛車を追い返す', '3g3f': '桂がはねる道をあける', '2i3g': '桂をはねる。いつでも攻められる形',
        '4g4f': '銀が前へ出る道をつくる', '3h4g': '銀を前へ。攻めにも守りにも使える'
      }
    },
    {
      id: 'shiken', name: '四間飛車', yomi: 'しけんびしゃ', kind: '振り飛車',
      desc: '飛車を横へ動かして、玉を「美濃囲い」に入れます。玉が固くて、わかりやすい戦型です',
      sides: [['s1'], ['a1']],
      aims: {
        '7g7f': '角の通り道をあける', '6g6f': '角道を止めて、角交換をさける', '2h6h': '飛車を横へ。左から4つめの筋だから「四間飛車」',
        '3i3h': '銀を{3h}へ。美濃囲いのかなめになる', '7i7h': '残った銀も使えるようにする', '5i4h': '玉を飛車と反対の方へ動かす',
        '4h3i': '玉をもう一つ進める', '3i2h': '玉が囲いに入った', '4h3h': '玉をもう一つ進める', '3h2h': '玉が囲いに入った', '1g1f': '端の歩。玉の逃げ道を広げておく',
        '9g9f': '端の歩。おたがいに突いて、形をととのえる',
        '8h7g': '角を上がって、相手の飛車先の歩を受ける', '6i5h': '金を玉に近づける。「美濃囲い」のできあがり', '7h6g': '銀を{6g}へ。飛車と力を合わせる',
        '4g4f': '囲いを上へのばす準備', '3g3f': '桂がはねる道をあける', '5g5f': '5筋の歩を突いて、銀や角を動きやすくする',
        '5h4g': '金を{4g}へ。上にも強い「高美濃囲い」', '2g2f': '歩を突いて、玉のまわりを広くする'
      }
    },
    {
      id: 'sanken', name: '三間飛車', yomi: 'さんけんびしゃ', kind: '振り飛車',
      desc: '飛車を角のとなりの筋へ動かします。軽い動きでさばいていく戦型です',
      sides: [['t1'], ['a2']],
      aims: {
        '7g7f': '角の通り道をあける', '6g6f': '角道を止めて、角交換をさける', '2h7h': '飛車を横へ。左から3つめの筋だから「三間飛車」',
        '5i4h': '玉を飛車と反対の方へ動かす', '4h3h': '玉をもう一つ進める', '3h2h': '玉を{2h}へ。ここが美濃囲いの玉のマス', '3i3h': '銀を{3h}へ。美濃囲いのかなめになる',
        '1g1f': '端の歩。玉の逃げ道を広げておく', '7i6h': '残った銀を{6g}へ運ぶ', '8h7g': '角を上がって、相手の飛車先の歩を受ける',
        '6h6g': '銀を{6g}へ。{7f}の歩を守る', '6i5h': '金を玉に近づける。「美濃囲い」のできあがり', '4g4f': '囲いを上へのばす準備',
        '5g5f': '5筋の歩を突いて、銀や角を動きやすくする', '3g3f': '桂がはねる道をあける', '5h4g': '金を{4g}へ。上にも強い「高美濃囲い」', '2g2f': '歩を突いて、玉のまわりを広くする'
      }
    },
    {
      id: 'naka', name: '中飛車', yomi: 'なかびしゃ', kind: '振り飛車',
      desc: '飛車をまん中へ。5筋の歩をのばして、まん中から攻める戦型です',
      sides: [['n1', 'n2'], ['m1', 'm2']],
      aims: {
        '5g5f': 'まん中の歩を突く。中飛車の第一歩', '7g7f': '角の通り道をあける', '8h7g': '角を上がって、相手の飛車先の歩を受ける',
        '5f5e': '歩を{5e}へ。まん中に大きな場所を取る', '2h5h': '飛車をまん中へ。これが「中飛車」', '5i4h': '玉を飛車のわきから囲いの方へ動かす',
        '4h3h': '玉をもう一つ進める', '3h2h': '玉を{2h}へ。ここが美濃囲いの玉のマス', '3i3h': '銀を{3h}へ。玉のとなりを固める「美濃囲い」', '1g1f': '端の歩。玉の逃げ道を広げておく',
        '9g9f': '端の歩。おたがいに突いて、形をととのえる',
        '7i6h': '残った銀を前へ', '6h5g': '銀を{5g}へ。飛車の前で攻めの用意', '5g6f': '銀を{6f}へ。{5e}の歩をしっかり守る', '6i7h': '金を上がって、飛車先を守る',
        '銀5g5f': '銀を{5f}へ。{5e}の歩を支える'
      }
    }
  ];
  // 手順。t: 練習中に出す説明 (相手の形)、fix: 「自由に指す」のとき、相手がここまでは手順どおりに指す (その戦型にならないと練習にならないため)
  var LINES = {
    k1: { fix: 13, t: ['新しい形 (金{4h}・飛車{2i})', '新しい形 (金{4h}・飛車{2i})'], m: '7g7f 8c8d 2g2f 8d8e 8h7g 3c3d 7i6h 4a3b 6i7h 2b7g+ 6h7g 3a2b 3i3h 7a6b 4g4f 6c6d 3h4g 6b6c 9g9f 9c9d 1g1f 1c1d 5i6h 5a4b 3g3f 7c7d 2i3g 8a7c 4i4h 6a6b 2h2i 8b8a 4g5f 6c5d 6g6f 2b3c 6h7i 4b3a' },
    k2: { fix: 12, t: ['新しい形。順番ちがい', '新しい形。順番ちがい'], m: '7g7f 8c8d 2g2f 4a3b 6i7h 8d8e 8h7g 3c3d 7i6h 2b7g+ 6h7g 3a4b 3i3h 7a7b 9g9f 9c9d 4g4f 6c6d 3h4g 7b6c 5i6h 4b3c 1g1f 1c1d 3g3f 5a4b 4i4h 7c7d 2i3g 6a6b 2h2i 8a7c 4g5f 8b8a 6g6f 6c5d 6h7i' },
    k3: { fix: 13, t: ['昔からの形 (金{5h})', '昔からの形 (金{5h})'], m: '7g7f 8c8d 2g2f 8d8e 8h7g 3c3d 7i6h 4a3b 6i7h 2b7g+ 6h7g 3a2b 3i3h 7a7b 4g4f 6c6d 3h4g 7b6c 1g1f 1c1d 9g9f 9c9d 4g5f 6c5d 4i5h 6a5b 5i6h 5a4a 6h7i 4a3a 3g3f 7c7d 2i3g 2b3c 6g6f 8a7c 7i8h 3a2b' },
    g1: { fix: 8, t: ['相手は矢倉のような守り', '相手は矢倉のような守り'], m: '7g7f 3c3d 6g6f 8c8d 7i6h 7a6b 6h6g 8d8e 8h7g 4a3b 6i7h 3a4b 3i4h 5a4a 2g2f 5c5d 4g4f 6a5b 4h4g 7c7d 4i5h 4c4d 5i6i 4b3c 3g3f 2b3a 2i3g 1c1d 1g1f 9c9d 9g9f' },
    g2: { fix: 8, t: ['相手は腰掛け銀', '相手は腰掛け銀'], m: '7g7f 3c3d 6g6f 8c8d 7i6h 6c6d 6h6g 7a7b 6i7h 7b6c 3i4h 6c5d 2g2f 5a4b 4g4f 4b3b 4h4g 8d8e 8h7g 6a5b 4i5h 7c7d 5i6i 8a7c 3g3f 5b6c 2i3g' },
    g3: { fix: 10, t: ['相手は銀が早く出てくる', '相手は銀が早く出てくる'], m: '7g7f 3c3d 6g6f 8c8d 7i6h 7a6b 6h6g 7c7d 6i7h 6b7c 3i4h 7c6d 5g5f 8d8e 8h7g 4a3b 2g2f 3a4b 4g4f 5a4a 4h4g 4c4d 4i5h 4b4c 5i6i 5c5d 3g3f 6a5b 2i3g' },
    h1: { fix: 7, t: ['', '相手は矢倉'], m: '7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 3i4h 3a4b 6i7h 4b4c 5i6i 4a3b 5g5f 7a6b 4i5h 6c6d 3g3f 6b6c 7i6h 6a5b 6h7g 7c7d 6g6f 5a4a 5h6g 8a7c 8h7i 1c1d 1g1f 9c9d 9g9f 8c8d' },
    h2: { fix: 7, t: ['', '相手は腰掛け銀'], m: '2g2f 3c3d 7g7f 4c4d 3i4h 3a4b 2f2e 2b3c 6i7h 4b4c 5i6i 4a3b 4i5h 7a6b 3g3f 6c6d 4g4f 6b6c 4h4g 6a5b 9g9f 9c9d 4g5f 5a4a 1g1f 1c1d 7i6h 7c7d 6g6f 8a7c 6h6g 8c8d' },
    a1: { fix: 6, t: ['相手は四間飛車', '相手は居飛車穴熊'], m: '7g7f 3c3d 2g2f 4c4d 3i4h 8b4b 5i6h 5a6b 6h7h 3a3b 5g5f 6b7b 4i5h 7b8b 2f2e 2b3c 8h7g 7a7b 7h8h 3b4c 6g6f 5c5d 9i9h 4a5b 8h9i 6c6d 7i8h 7c7d 5h6g 5b6c 6i7i 8c8d 4h5g 9c9d 9g9f' },
    a2: { fix: 6, t: ['相手は三間飛車', '相手は居飛車穴熊'], m: '7g7f 3c3d 2g2f 4c4d 3i4h 8b3b 5i6h 5a6b 6h7h 6b7b 5g5f 3a4b 4i5h 7b8b 2f2e 2b3c 8h7g 7a7b 7h8h 4b4c 9i9h 4a5b 8h9i 5c5d 7i8h 6c6d 6g6f 7c7d 5h6g 5b6c 6i7i 8c8d 4h5g' },
    b1: { fix: 7, t: ['', '相手は四間飛車'], m: '7g7f 8c8d 6g6f 3c3d 2h6h 7a6b 3i3h 5a4b 7i7h 4b3b 5i4h 5c5d 4h3i 6a5b 1g1f 1c1d 3i2h 8d8e 8h7g 2b3c 6i5h 3b2b 7h6g 4c4d 5g5f 1a1b 4g4f 2b1a 3g3f 3a2b 2i3g 5b4c 5h4g 4a3a 2g2f 6b5c' },
    b2: { fix: 7, t: ['', '相手は三間飛車'], m: '7g7f 8c8d 2h7h 3c3d 6g6f 7a6b 5i4h 5a4b 4h3h 4b3b 3h2h 5c5d 3i3h 6a5b 1g1f 1c1d 7i6h 8d8e 8h7g 2b3c 6h6g 3b2b 6i5h 4c4d 4g4f 1a1b 6g5f 2b1a 3g3f 3a2b 5h4g 5b4c 2i3g 4a3a 2g2f 6b5c' },
    y1: { fix: 8, t: ['相手も矢倉 (相矢倉)', '相手も矢倉 (相矢倉)'], m: '7g7f 8c8d 7i6h 3c3d 6h7g 7a6b 2g2f 3a4b 3i4h 4a3b 6i7h 5a4a 5g5f 5c5d 5i6i 6a5b 4i5h 4c4d 6g6f 4b3c 5h6g 2b3a 8h7i 5b4c 3g3f 7c7d 7i6h 3a4b 6i7i 4a3a 7i8h 3a2b' },
    y2: { fix: 8, t: ['5筋を先に突く相矢倉', '5筋を先に突く相矢倉'], m: '7g7f 8c8d 7i6h 3c3d 6h7g 7a6b 5g5f 5c5d 3i4h 3a4b 4i5h 6a5b 6i7h 4a3b 5i6i 5a4a 6g6f 4c4d 5h6g 4b3c 8h7i 2b3a 3g3f 5b4c 7i6h 3a4b 6i7i 4a3a 7i8h 3a2b' },
    x1: { fix: 16, t: ['玉はまん中、銀は{3h}', '玉はまん中、銀は{3h}'], m: '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f 8f8d 3f2f 3a2b P*8g 5a5b 5i5h 7a7b 3i3h 9c9d 9g9f 1c1d 1g1f' },
    x2: { fix: 16, t: ['玉はまん中、銀は{4h}', '玉はまん中、銀は{4h}'], m: '2g2f 3c3d 7g7f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f 3a2b P*8g 8f8d 3f2f 5a5b 5i5h 7a6b 3i4h 1c1d 1g1f' },
    i1: { fix: 10, t: ['すぐに飛車先の歩を交換', 'すぐに飛車先の歩を交換'], m: '2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d P*2c 2d2f 7a7b 3i3h 6c6d 9g9f 9c9d 5i6h 3c3d 7g7f 8e8f 8g8f 8b8f P*8g 8f8d 1g1f 1c1d 3g3f 7b6c 2i3g' },
    i2: { fix: 14, t: ['銀を上がってから歩を交換', '銀を上がってから歩を交換'], m: '2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 3i3h 7a7b 9g9f 9c9d 2e2d 2c2d 2h2d P*2c 2d2f 3c3d 7g7f 8e8f 8g8f 8b8f P*8g 8f8d 5i6h 5a4b 1g1f 1c1d 4g4f 6c6d 3h4g 7b6c 3g3f 7c7d 2i3g 8a7c' },
    s1: { fix: 8, t: ['相手は居飛車', '相手は居飛車'], m: '7g7f 3c3d 6g6f 8c8d 2h6h 7a6b 3i3h 5a4b 7i7h 4b3b 5i4h 5c5d 4h3i 1c1d 1g1f 6a5b 3i2h 8d8e 8h7g 7c7d 6i5h 3a4b 7h6g 6b5c 4g4f 9c9d 3g3f' },
    t1: { fix: 8, t: ['相手は居飛車', '相手は居飛車'], m: '7g7f 3c3d 6g6f 8c8d 2h7h 7a6b 5i4h 5a4b 4h3h 4b3b 3h2h 5c5d 3i3h 6a5b 1g1f 1c1d 7i6h 8d8e 8h7g 7c7d 6h6g 6b5c 6i5h 3a4b 4g4f' },
    n1: { fix: 8, t: ['相手が飛車先の歩をのばす', '相手が飛車先の歩をのばす'], m: '5g5f 8c8d 7g7f 8d8e 8h7g 3c3d 5f5e 7a6b 2h5h 5a4b 5i4h 4b3b 4h3h 1c1d 1g1f 6a5b 3h2h 7c7d 3i3h 3a4b 7i6h 9c9d 6h5g 6c6d 6i7h' },
    n2: { fix: 8, t: ['相手が先に角道をあける', '相手が先に角道をあける'], m: '5g5f 3c3d 2h5h 8c8d 5f5e 8d8e 7g7f 7a6b 8h7g 5a4b 5i4h 4b3b 4h3h 6a5b 3h2h 7c7d 3i3h 1c1d 1g1f 3a4b 7i6h 6c6d 6h5g' },
    m1: { fix: 7, t: ['', '相手は銀を早く出す'], m: '7g7f 3c3d 2g2f 5c5d 2f2e 8b5b 5i6h 5d5e 3i4h 2b3c 3g3f 3a4b 4h3g 4b5c 3g4f 5c4d 6h7h 5a6b 4i5h 6b7b 6g6f 7b8b 8h7g 7a7b 9g9f 9c9d' },
    m2: { fix: 9, t: ['', '相手は居飛車穴熊'], m: '7g7f 3c3d 2g2f 5c5d 2f2e 8b5b 5i6h 5d5e 3i4h 2b3c 6h7h 3a4b 4i5h 5a6b 6g6f 4b5c 5h6g 6b7b 8h7g 7b8b 7h8h 7a7b 9i9h 5c5d 8h9i 9c9d' }
  };

  function sqFlip(s) { return (10 - +s[0]) + 'ihgfedcba'['abcdefghi'.indexOf(s[1])]; }
  function flip(u) { return u[1] === '*' ? u.slice(0, 2) + sqFlip(u.slice(2)) : sqFlip(u) + sqFlip(u.slice(2)) + u.slice(4); }
  var ZEN = '０１２３４５６７８９', KAN = '〇一二三四五六七八九';
  function say(t, side) { return t.replace(/\{(\d[a-i])\}/g, function (_, s) { if (side) s = sqFlip(s); return ZEN[+s[0]] + KAN['abcdefghi'.indexOf(s[1]) + 1]; }); }
  function get(id) { return LIST.filter(function (x) { return x.id === id; })[0] || null; }
  // その手のねらい。piece は駒の名前 (歩・銀…)
  function aim(id, side, u, piece) {
    var d = get(id), v = side ? flip(u) : u, g = side && d.aimsG || {};
    return say(g[piece + v] || g[v] || d.aims[piece + v] || d.aims[v] || '', side);
  }
  var PN = ['', '歩', '香', '桂', '銀', '金', '角', '飛', '玉'];
  function usi(S, m) {
    var t = (m >> 8) & 255, f = m & 255, d = (m >> 17) & 15, n = function (s) { return (9 - S.COL[s]) + 'abcdefghi'[S.ROW[s]]; };
    return d ? ' PLNSGBR'[d] + '*' + n(t) : n(f) + n(t) + ((m >> 16) & 1 ? '+' : '');
  }
  function sq(S, s) { return S.SQ('abcdefghi'.indexOf(s[1]), 9 - +s[0]); }
  function find(S, u) { var L = S.legalMoves(true); for (var i = 0; i < L.length; i++) if (usi(S, L[i]) === u) return L[i]; return 0; }
  // 手順を盤で 1 度たどり、局面 → 次の手 の表を作る。S は使い終わったら呼んだ側で元に戻す
  function compile(S, id, side) {
    var d = get(id), C = { id: id, side: side, lines: [], at: {} };
    d.sides[side].forEach(function (key, li) {
      var ms = LINES[key].m.split(' '), L = { key: key, t: LINES[key].t[side], fix: LINES[key].fix, ms: ms, plan: [], last: -1 };
      S.reset();
      ms.forEach(function (u, ply) {
        var k = S.hash(), m = find(S, u); if (!m) throw new Error('指せない手 ' + key + ' ' + (ply + 1) + ' ' + u);
        (C.at[k] = C.at[k] || []).push({ line: li, ply: ply, u: u });
        if (ply % 2 === side) {
          var dr = (m >> 17) & 15, p = dr || S.board[m & 255] & 15, cap = !!S.board[(m >> 8) & 255];
          L.plan.push({ u: u, p: p, ply: ply, sp: !!dr || cap || !!((m >> 16) & 1) }); L.last = ply; // sp: 取る手・打つ手は、手順から外れたら使わない
        }
        S.play(m);
      });
      // ７六歩と２六歩は、どちらから指しても同じ局面になる。逆から始めても手順の中とみなす
      if (/^(7g7f \S+ 2g2f|2g2f \S+ 7g7f)$/.test(ms.slice(0, 3).join(' '))) {
        var end = S.hash(); S.reset();
        [ms[2], ms[1], ms[0]].forEach(function (u, ply) { var k = S.hash(); (C.at[k] = C.at[k] || []).push({ line: li, ply: ply, u: u }); S.play(find(S, u)); });
        S.reset(); ms.forEach(function (u) { S.play(find(S, u)); }); if (S.hash() !== end) throw new Error('盤がもどらない ' + key);
      }
      L.end = S.hash(); C.at[L.end] = C.at[L.end] || []; // 終わりの局面も「手順の中」
      L.goal = side ? goalOf(S, 1) : goalOf(S, 0);
      C.lines.push(L);
    });
    return C;
  }
  // できあがりの形 (自分の駒だけ・自分から見た向き。上の段から 81 マス)
  function goalOf(S, side) {
    var o = [];
    for (var r = 0; r < 9; r++) for (var c = 0; c < 9; c++) { var p = S.board[side ? S.SQ(8 - r, 8 - c) : S.SQ(r, c)]; o.push(p && (p > 16 ? 1 : 0) === side ? p & 15 : 0); }
    return o;
  }
  // いまの局面 (S) で、手順に書いてある次の手。li の手順を先に見る。無ければ null。局面が手順の中なのに次の手が無い (終わり) なら {end: true}
  function book(C, S, li) {
    var a = C.at[S.hash()]; if (!a) return null; if (!a.length) return { end: true };
    return a.filter(function (x) { return x.line === li; })[0] || a[0];
  }
  // 手順から外れたとき: 自分の形を作る手のうち、いま指せる物 (手順の順)。left は、まだ残っている手の数
  function pending(C, S, li) {
    var L = C.lines[li], side = C.side, at = {}, out = [], left = 0, legal = S.legalMoves(true).map(function (m) { return usi(S, m); });
    for (var r = 0; r < 9; r++) for (var c = 0; c < 9; c++) { var s = S.SQ(r, c), p = S.board[s]; if (p && (p > 16 ? 1 : 0) === side) at[s] = p & 15; }
    L.plan.forEach(function (x) {
      if (x.sp) return; var f = sq(S, x.u), t = sq(S, x.u.slice(2)); if (at[f] !== x.p) return;
      left++; if (legal.indexOf(x.u) >= 0) out.push(x.u);
      delete at[f]; at[t] = x.p; // 動かしたつもりで次を見る (玉が 2 回動く手順など)
    });
    return { us: out, left: left, total: L.plan.length };
  }
  var api = { LIST: LIST, LINES: LINES, get: get, flip: flip, say: say, aim: aim, usi: usi, find: find, compile: compile, book: book, pending: pending, PN: PN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Senkei = api;
})(typeof self !== 'undefined' ? self : this);
