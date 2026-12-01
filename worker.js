/* worker.js — 「内蔵AI」を画面とは別の糸で考えさせる (考えているあいだも画面が止まらないように) */
importScripts("core.js");
onmessage=function(e){var d=e.data;if(d.sfen)Shogi.setSfen(d.sfen);else Shogi.reset(); // 詰将棋は好きな局面から
  for(var i=0;i<d.moves.length;i++)Shogi.play(d.moves[i]);var r=Shogi.think(d.time);postMessage({id:d.id,r:r});};
