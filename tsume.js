/* tsume.js — 詰将棋の盤面づくり (DOM を触らない。ブラウザと node で動く)
 * 盤は 81 マスの配列 b (b[r*9+c]。r=0 が一段目、c=0 が 9 筋)。駒の数は core.js と同じ (歩1 香2 桂3 銀4 金5 角6 飛7 玉8、成りは +8、後手は +16)
 * h は攻め方 (先手) の持ち駒。玉方 (後手) の持ち駒は、詰将棋の決まりどおり「残りの駒ぜんぶ」を自動で入れる */
var Tsume=(function(){
"use strict";
var MAX=[0,18,4,4,4,4,2,2,2];
var NAME=["","歩","香","桂","銀","金","角","飛","玉","と","成香","成桂","成銀","","馬","龍"];
var SF=" plnsgbrk";
var PROMO=[0,1,1,1,1,0,1,1,0]; // 成れる駒
function empty(){return {b:new Array(81).fill(0),h:[0,0,0,0,0,0,0,0,0]};}
function clone(E){return {b:E.b.slice(),h:E.h.slice()};}
function base(p){var t=p&15;return t>8?t-8:t;}
function gote(p){return p>16;}
// その種類の駒をいくつ使っているか (盤の上ぜんぶ + 攻め方の持ち駒)。skip のマスは数えない (置きかえるとき)
function used(E,t,skip){var n=t===8?0:E.h[t];for(var i=0;i<81;i++)if(i!==skip&&E.b[i]&&base(E.b[i])===t)n++;return n;}
function goteHand(E){var g=[0,0,0,0,0,0,0,0,0];for(var t=1;t<=7;t++)g[t]=Math.max(0,MAX[t]-used(E,t));return g;}
function kingAt(E,g){for(var i=0;i<81;i++)if(E.b[i]&&(E.b[i]&15)===8&&gote(E.b[i])===g)return i;return -1;}
// 行き所のない駒 (攻め方の歩・香は一段目、桂は二段目まで。玉方は逆)
function dead(p,i){if(!p)return false;var t=p&15,r=Math.floor(i/9),g=gote(p);if(g)r=8-r;return (t===1||t===2)&&r===0||t===3&&r<=1;}
function nifu(E,i,p){if((p&15)!==1)return false;var c=i%9;for(var r=0;r<9;r++){var j=r*9+c;if(j!==i&&E.b[j]===p)return true;}return false;}
// i に p を置けるか。置けないときは理由の字を返す
function canPut(E,i,p){
  if(!p)return null;var t=base(p);
  if(t===8){var k=kingAt(E,gote(p));if(k>=0&&k!==i)return (gote(p)?"玉方":"攻め方")+"の玉はもう置いてあります";}
  else if(used(E,t,i)+1>MAX[t])return NAME[t]+"はもう残っていません";
  if(dead(p,i))return "その"+NAME[p&15]+"は動けないので置けません";
  if(nifu(E,i,p))return "二歩になるので置けません";
  return null;
}
// 置いてある駒をもう一度押したとき: 攻め方 → 玉方 → (成れる駒なら) 攻め方の成り → 玉方の成り → 消す。置けない形はとばす
function cycle(E,i){
  var p=E.b[i];if(!p)return 0;var t=base(p);
  var L=[t,t+16];if(PROMO[t])L.push(t+8,t+24);L.push(0);
  var k=L.indexOf(p);
  for(var n=1;n<=L.length;n++){var q=L[(k+n)%L.length];if(!q||!canPut(E,i,q))return q;}
  return 0;
}
// 攻め方の持ち駒を 1 つ増やす / 減らす
function handAdd(E,t,d){
  if(d>0&&used(E,t)+1>MAX[t])return NAME[t]+"はもう残っていません";
  E.h[t]=Math.max(0,E.h[t]+d);return null;
}
// はじめる前の確かめ (玉方の玉に王手がかかっているかは、将棋のしくみで別に見る)
function problems(E){
  var a=[];if(kingAt(E,true)<0)a.push("玉方の玉を置いてください");
  var n=0;for(var i=0;i<81;i++)if(E.b[i]&&!gote(E.b[i]))n++;for(var t=1;t<=7;t++)n+=E.h[t];
  if(!n)a.push("攻め方の駒 (盤か持ち駒) を置いてください");
  return a;
}
function toSfen(E){
  var rows=[];
  for(var r=0;r<9;r++){var s="",e=0;
    for(var c=0;c<9;c++){var p=E.b[r*9+c];if(!p){e++;continue;}if(e){s+=e;e=0;}
      var t=p&15,ch=SF[t>8?t-8:t];if(t>8)s+="+";s+=gote(p)?ch:ch.toUpperCase();}
    if(e)s+=e;rows.push(s);}
  var gh=goteHand(E),hs="",order=[7,6,5,4,3,2,1];
  order.forEach(function(t){if(E.h[t])hs+=(E.h[t]>1?E.h[t]:"")+SF[t].toUpperCase();});
  order.forEach(function(t){if(gh[t])hs+=(gh[t]>1?gh[t]:"")+SF[t];});
  return rows.join("/")+" b "+(hs||"-")+" 1";
}
function fromSfen(s){
  var E=empty(),parts=String(s||"").trim().split(/\s+/),rows=(parts[0]||"").split("/");if(rows.length!==9)return null;
  for(var r=0;r<9;r++){var c=0,pr=false,row=rows[r];
    for(var i=0;i<row.length;i++){var ch=row[i];
      if(ch==="+"){pr=true;continue;}
      if(ch>="1"&&ch<="9"){c+=+ch;continue;}
      var lo=ch.toLowerCase(),t=SF.indexOf(lo);if(t<1||c>8)return null;
      E.b[r*9+c]=t+(pr?8:0)+(ch===lo?16:0);c++;pr=false;}}
  if(parts[2]&&parts[2]!=="-"){var cnt=0;for(var j=0;j<parts[2].length;j++){var h=parts[2][j];
    if(h>="0"&&h<="9"){cnt=cnt*10+(+h);continue;}if(h===h.toUpperCase()){var u=SF.indexOf(h.toLowerCase());if(u>0&&u<8)E.h[u]+=cnt||1;}cnt=0;}}
  return E;
}
// KIF の局面図 (BOD)。棋譜の頭に付ける
var ZEN="０１２３４５６７８９",KAN="〇一二三四五六七八九",BODN=["","歩","香","桂","銀","金","角","飛","玉","と","杏","圭","全","","馬","龍"];
function kanNum(n){return n<10?KAN[n]:"十"+(n%10?KAN[n%10]:"");}
function handText(h){var s="";[7,6,5,4,3,2,1].forEach(function(t){if(h[t])s+=BODN[t]+(h[t]>1?kanNum(h[t]):"")+"　";});return s||"なし";}
function bod(E){
  var out="後手の持駒："+handText(goteHand(E))+"\n  ９ ８ ７ ６ ５ ４ ３ ２ １\n+---------------------------+\n";
  for(var r=0;r<9;r++){var s="|";for(var c=0;c<9;c++){var p=E.b[r*9+c];s+=p?(gote(p)?"v":" ")+BODN[p&15]:" ・";}out+=s+"|"+KAN[r+1]+"\n";}
  return out+"+---------------------------+\n先手の持駒："+handText(E.h)+"\n";
}
return {MAX:MAX,NAME:NAME,empty:empty,clone:clone,base:base,used:used,goteHand:goteHand,kingAt:kingAt,dead:dead,nifu:nifu,canPut:canPut,cycle:cycle,handAdd:handAdd,problems:problems,toSfen:toSfen,fromSfen:fromSfen,bod:bod};
})();
if(typeof module!=="undefined")module.exports=Tsume;
