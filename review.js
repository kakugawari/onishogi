/*
 * review.js — 対局のふりかえり (形勢が大きく動いた「分かれ目」を探す)。DOM を触らない。ブラウザと node で動く。
 *
 * 評価の記録 (evals) は app.js の st.evals と同じ形: [{p: それまでの手数, ev: 「あなた」から見た評価}]。
 * 手数 p の局面であなたが指した手は moves[p]。指したあとの評価は p+1 の記録に入っている。
 */
var Review=(function(){
"use strict";
// 評価 → 勝つ見込み (0〜100。丸めない)。app.js の winPct と同じ式
function pct(ev){return 100/(1+Math.exp(-ev/600));}
// はじめの局面 (SFEN。null は平手) で、どちらが先に指すか
function firstSide(start){return start&&/^\S+ w /.test(start)?1:0;}
function sideAt(start,p){return (firstSide(start)+p)&1;}
// 分かれ目の候補: あなたの手のうち、勝つ見込みが大きく下がった手。下がり幅の大きい順
// 指す前の評価が無いとき (候補手の読みが出る前に指した) は、1 つ前の水匠の番の評価で代える
// n 手目 (終わった局面) の記録は「負け = 0%」と決めて足した点なので使わない
function forks(evals,n,me,start,opt){
  opt=opt||{};var E={},out=[];
  (evals||[]).forEach(function(e){if(e&&e.p<n&&typeof e.ev==="number")E[e.p]=e.ev;});
  for(var p=0;p<n;p++){
    if(sideAt(start,p)!==me)continue;
    var b=E[p]!=null?E[p]:E[p-1],a=E[p+1];if(b==null||a==null)continue;
    var loss=pct(b)-pct(a);if(loss>=(opt.min||6))out.push({p:p,before:b,after:a,loss:loss});
  }
  out.sort(function(x,y){return y.loss-x.loss||x.p-y.p;});
  return out.slice(0,opt.max||5);
}
// 読み直した結果で確かめる。a: 指す前の局面の読み / b: 指したあとの局面の読み (どちらも {ev: 手番の側から見た評価, pv, best})
// いい手が指した手と同じ、または下がり幅が小さければ、分かれ目ではない (ok:false)
function judge(played,a,b,min){
  var before=a.ev,after=-b.ev,loss=pct(before)-pct(after),best=a.pv&&a.pv[0]||a.best||null;
  return {before:before,after:after,loss:loss,best:best,pv:a.pv&&a.pv.length?a.pv:best?[best]:[],reply:b.pv||[],ok:!!best&&best!==played&&loss>=(min==null?8:min)};
}
return {pct:pct,firstSide:firstSide,sideAt:sideAt,forks:forks,judge:judge};
})();
if(typeof module!=="undefined")module.exports=Review;
