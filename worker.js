/* worker.js — 「内蔵AI」を画面とは別の糸で考えさせる (考えているあいだも画面が止まらないように) */
importScripts("core.js");
onmessage=function(e){var d=e.data;if(d.sfen)Shogi.setSfen(d.sfen);else Shogi.reset(); // 詰将棋は好きな局面から
  for(var i=0;i<d.moves.length;i++)Shogi.play(d.moves[i]);
  // 詰将棋の読み (攻め方は王手だけ)。solve = 攻め方の番で手順を、defend = 玉方の番でいちばん長く逃げる受けを、judge = 詰め上がりで余った駒が解いた人の手のせいかを
  var r=d.op==="solve"?Shogi.tsumeSolve(d.time,d.maxD):d.op==="defend"?Shogi.tsumeDefend(d.time,d.maxD):d.op==="judge"?Shogi.tsumeJudge(d.moves,d.time):Shogi.think(d.time);
  postMessage({id:d.id,r:r});};
