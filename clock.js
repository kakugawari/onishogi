/*
 * clock.js — 大会モードの時計 (持ち時間と秒読み)。DOM を触らない。ブラウザと node で動く。
 *
 * 持ち時間は、子どもの大会の決まりを調べて選んだ (2026-12-27 に見た要項):
 *   10分 + 30秒 = 小学生将棋名人戦 (東・西日本大会) / 15分 + 30秒 = 倉敷王将戦の県予選 (三重) /
 *   20分 + 30秒 = 倉敷王将戦の県大会 (岐阜) / 10分 切れ負け = テーブルマークこども大会 (トーナメント)
 *
 * 時計 ck = {id, t: [先手の残り, 後手の残り] (ミリ秒), u: いまの手の秒読みの残り (ミリ秒)}
 */
var Taikai=(function(){
"use strict";
var PLANS=[
  {id:"10-30",m:10,b:30,name:"10分",sub:"切れたら 1手30秒",ex:"小学生名人戦の形"},
  {id:"15-30",m:15,b:30,name:"15分",sub:"切れたら 1手30秒",ex:"倉敷王将戦の予選の形"},
  {id:"20-30",m:20,b:30,name:"20分",sub:"切れたら 1手30秒",ex:"倉敷王将戦の県大会の形"},
  {id:"10-0",m:10,b:0,name:"10分",sub:"切れたら負け",ex:"テーブルマーク大会の形"}];
function plan(id){return PLANS.filter(function(p){return p.id===id;})[0]||null;}
function make(id){var p=plan(id)||PLANS[0];return {id:p.id,t:[p.m*60000,p.m*60000],u:p.b*1000};}
// 保存してあった時計を読みもどす (こわれていたら null)。秒読みの途中だった手は、はじめから数え直す
function load(o){
  if(!o||!plan(o.id)||!Array.isArray(o.t)||o.t.length!==2||!o.t.every(function(x){return typeof x==="number"&&isFinite(x)&&x>=0;}))return null;
  return {id:o.id,t:o.t.slice(),u:plan(o.id).b*1000};
}
// c の側が ms だけ考えた。時間がなくなったら true
function use(ck,c,ms){
  if(!(ms>0))return false;
  if(ck.t[c]>0){ck.t[c]-=ms;if(ck.t[c]>0)return false;ms=-ck.t[c];ck.t[c]=0;ck.u=plan(ck.id).b*1000;}
  ck.u-=ms;if(ck.u<=0){ck.u=0;return true;}
  return false;
}
// 1 手指した: 秒読みは、次の手でまたはじめから
function moved(ck){ck.u=plan(ck.id).b*1000;}
// 見せる字。残り 0.1 秒でも「1」と出し、0 になったら時間切れ
function view(ck,c,active){
  var p=plan(ck.id),byo=ck.t[c]<=0&&p.b>0,s=Math.ceil((byo?(active?ck.u:p.b*1000):ck.t[c])/1000);
  return {byo:byo,s:s,text:byo?String(s):Math.floor(s/60)+":"+("0"+s%60).slice(-2),low:byo?s<=10:s<=(p.b?0:30)};
}
// 水匠が 1 手に使う時間。ふだんは ms のまま。切れ負けで残りが少なくなったときだけ短くする (時間切れで終わらないように)
function think(ck,c,ms){return plan(ck.id).b?ms:Math.min(ms,Math.max(100,Math.round(ck.t[c]/40)));}
function label(id){var p=plan(id);return p?p.name+(p.b?" 切れたら1手"+p.b+"秒":" 切れ負け"):"";}
return {PLANS:PLANS,plan:plan,make:make,load:load,use:use,moved:moved,view:view,think:think,label:label};
})();
if(typeof module!=="undefined")module.exports=Taikai;
