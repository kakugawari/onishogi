/* kifu.js — 棋譜の読み書き (KIF・KI2・CSA・SFEN/USI) と局面図の字 (BOD)。DOM を触らない
 * 1 局は {header:{名前:値}, start: はじめの局面の SFEN, moves:[{m, usi, jp, kif, csa, sec, comment}], result:{word, winner}, comment, notes:[読みとばした所など]}
 * 指し手は kit.js / core.js の数。読むときは 1 手ずつ合法か確かめる (指せない手があればそこで止めて理由を notes に) */
var ShogiKifu=(function(K){
"use strict";
var S=K.core,NAME=K.NAME;
var ZEN="０１２３４５６７８９",KAN=["","一","二","三","四","五","六","七","八","九"];
var ONE={"歩":1,"香":2,"桂":3,"銀":4,"金":5,"角":6,"飛":7,"玉":8,"王":8,"と":9,"杏":10,"圭":11,"全":12,"馬":14,"龍":15,"竜":15};
var BODN=["","歩","香","桂","銀","金","角","飛","玉","と","杏","圭","全","","馬","龍"];
var CSAP={FU:1,KY:2,KE:3,GI:4,KI:5,KA:6,HI:7,OU:8,TO:9,NY:10,NK:11,NG:12,UM:14,RY:15};
var HANDI={"平手":"lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1",
  "香落ち":"lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "右香落ち":"1nsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "角落ち":"lnsgkgsnl/1r7/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "飛車落ち":"lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "飛香落ち":"lnsgkgsn1/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "二枚落ち":"lnsgkgsnl/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "三枚落ち":"lnsgkgsn1/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "四枚落ち":"1nsgkgsn1/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "五枚落ち":"2sgkgsn1/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "左五枚落ち":"1nsgkgs2/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "六枚落ち":"2sgkgs2/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "七枚落ち":"3gkgs2/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "八枚落ち":"3gkg3/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
  "十枚落ち":"4k4/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1"};
var ENDW=["投了","中断","千日手","詰み","不詰","持将棋","切れ負け","反則勝ち","反則負け","入玉勝ち","不戦勝","不戦敗","引き分け","封じ手"];
var CSAEND={TORYO:"投了",CHUDAN:"中断",SENNICHITE:"千日手",TSUMI:"詰み",FUZUMI:"不詰",KACHI:"入玉勝ち",HIKIWAKE:"引き分け",JISHOGI:"持将棋",TIME_UP:"切れ負け",ILLEGAL_MOVE:"反則負け","+ILLEGAL_ACTION":"反則負け","-ILLEGAL_ACTION":"反則負け",MATTA:"反則負け"};
var ENDCSA={"投了":"TORYO","中断":"CHUDAN","千日手":"SENNICHITE","詰み":"TSUMI","不詰":"FUZUMI","入玉勝ち":"KACHI","引き分け":"HIKIWAKE","持将棋":"JISHOGI","切れ負け":"TIME_UP","反則負け":"ILLEGAL_MOVE"};
function kanNum(s){ // 漢数字 (十八 など) → 数
  if(!s)return 1;if(/^\d+$/.test(s))return +s;var d="〇一二三四五六七八九",n=0,cur=0;
  for(var i=0;i<s.length;i++){var c=s[i];if(c==="十"){n+=(cur||1)*10;cur=0;}else{var k=d.indexOf(c);if(k<0)return 1;cur=k;}}return n+cur;}
function numKan(n){var d="〇一二三四五六七八九";if(n<=1)return "";if(n<10)return d[n];return (n>=20?d[Math.floor(n/10)]:"")+"十"+(n%10?d[n%10]:"");}
function z2h(s){return s.replace(/[０-９]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-0xFEE0);});}
function newGame(){return {header:{},start:K.START,moves:[],result:null,comment:"",notes:[]};}
function sideName(c,start){var handi=start!==K.START&&/ w /.test(start);return handi?(c?"上手":"下手"):(c?"後手":"先手");}

/* ---------- 局面図 (BOD) ---------- */
function handStr(c){var s=[];for(var t=7;t>=1;t--){var n=S.hand[c][t];if(n)s.push(NAME[t]+numKan(n));}return s.length?s.join("　"):"なし";}
// いまの局面を KIF の局面図に (opt.turn: 手番の行を付ける, opt.names:[先手,後手])
function toBod(opt){
  opt=opt||{};var L=[];
  L.push("後手の持駒："+handStr(1));
  L.push("  ９ ８ ７ ６ ５ ４ ３ ２ １");L.push("+---------------------------+");
  for(var r=1;r<=9;r++){var s="|";for(var f=9;f>=1;f--){var p=S.board[K.sq(f,r)];s+=p?((p>16?"v":" ")+BODN[p&15]):" ・";}L.push(s+"|"+KAN[r]);}
  L.push("+---------------------------+");
  L.push("先手の持駒："+handStr(0));
  if(opt.turn!==false)L.push(S.side?"後手番":"先手番");
  return L.join("\n");
}
// BOD の行 (lines のうち i から) を読む → {sfen, next} か null
function readBod(lines,i){
  var b=[],hand=[[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]],side=0,found=false,end=i;
  function hands(str,c){str=str.replace(/^.*?：/,"").trim();if(!str||str==="なし")return;
    str.split(/[\s　]+/).forEach(function(w){if(!w)return;var t=ONE[w[0]];if(t&&t<8)hand[c][t]+=kanNum(w.slice(1));});}
  for(var j=i;j<lines.length;j++){var l=lines[j];
    if(/^(後手|上手)の持駒/.test(l)){hands(l,1);end=j+1;continue;}
    if(/^(先手|下手)の持駒/.test(l)){hands(l,0);end=j+1;continue;}
    if(/^\|/.test(l)){var row=[],body=l.replace(/^\|/,"").replace(/\|.*$/,"");
      for(var k=0;k+1<body.length+1&&row.length<9;k+=2){var a=body[k],c=body[k+1];if(c===undefined)break;
        if(c==="・"||c===" "&&a===" "){row.push(0);continue;}var t=ONE[c];row.push(t?t+(a==="v"?16:0):0);}
      while(row.length<9)row.push(0);b.push(row);found=true;end=j+1;continue;}
    if(/^\s*９ ８|^\+-+\+/.test(l)){end=j+1;continue;}
    if(/^(後手番|上手番)/.test(l)){side=1;end=j+1;continue;}
    if(/^(先手番|下手番)/.test(l)){side=0;end=j+1;continue;}
    if(/^手数＝/.test(l)){end=j+1;continue;}
    if(found&&b.length>=9)break;
    if(/^\s*$/.test(l)&&!found)continue;
    if(found)break;
  }
  if(b.length!==9)return null;
  var E={b:[].concat.apply([],b),h:hand,side:side};
  return {sfen:K.fromSnap(E),next:end};
}

/* ---------- 読む ---------- */
// 指し手の字 (同　歩(76)・７六歩(77)・５五角打・▲７六歩 (KI2)) を、いまの局面の合法手にする。prevTo は前の手の行き先
function norm(s){return s.replace(/[▲△☗☖]/g,"").replace(/[\s　]/g,"").replace(/竜/g,"龍").replace(/王/g,"玉").replace(/成銀/g,"全").replace(/成桂/g,"圭").replace(/成香/g,"杏");}
function resolveJp(tok,prevTo){
  var t=z2h(norm(tok)),m=/\((\d)(\d)\)$/.exec(t),from=m?K.sq(+m[1],+m[2]):0;t=t.replace(/\(\d\d\)$/,"");
  var L=K.legal(),cand=[];
  for(var i=0;i<L.length;i++){var x=L[i];
    if(from){if(K.mDrop(x)||K.mFrom(x)!==from)continue;
      var want=/不成$/.test(t)?0:/成$/.test(t)?1:0,dest=t.replace(/(不成|成)$/,"");
      var d=dest.startsWith("同")?prevTo:destSq(dest);if(K.mTo(x)!==d||K.mPro(x)!==want)continue;
      // 不成も成も書いていない: 成れる手でも成らない方
      cand.push(x);continue;}
    var jp=z2h(norm(K.toJp(x,prevTo,true)));
    if(jp===t||jp.replace(/^同/,"同")===t)cand.push(x);}
  if(!from&&!cand.length){ // 打・上・引などを省いた書き方 (KIF の打 なし など): 行き先と駒と成だけで 1 つに決まれば使う
    for(var i=0;i<L.length;i++){var x=L[i],jp=z2h(norm(K.toJp(x,prevTo,true))).replace(/(打|上|引|寄|右|左|直)+/g,"");if(jp===t.replace(/(打|上|引|寄|右|左|直)+/g,""))cand.push(x);}
    if(cand.length>1)cand=[];}
  return cand.length===1?cand[0]:0;
}
function destSq(d){var m=/^([1-9])([一二三四五六七八九1-9])/.exec(d);if(!m)return -1;var r=KAN.indexOf(m[2]);if(r<0)r=+m[2];return K.sq(+m[1],r);}
function secOf(str){var m=/\(\s*(\d+):(\d+)\s*\//.exec(str);return m?(+m[1])*60+(+m[2]):null;}
function pushMove(G,m,prevTo,sec){var e={m:m,usi:K.toUsi(m),jp:K.toJp(m,prevTo),kif:K.toKif(m,prevTo),csa:K.toCsa(m),sec:sec,comment:""};S.play(m);G.moves.push(e);return e;}
function setStart(G,sfen){G.start=sfen;S.setSfen(sfen);}
function parseKif(text){
  var G=newGame(),lines=text.replace(/\r/g,"").split("\n"),i=0,inMoves=false,prevTo=-1,stop=false,last=null,bodDone=false;
  setStart(G,K.START);
  for(;i<lines.length;i++){var l=lines[i].replace(/同[ \u3000]+/g,"同");
    if(/^#/.test(l))continue;
    if(/^\*/.test(l)){var c=l.replace(/^\*/,"");if(last)last.comment+=(last.comment?"\n":"")+c;else G.comment+=(G.comment?"\n":"")+c;continue;}
    if(/^変化：/.test(l)){G.notes.push("変化 (別の手順) は読みとばしました");break;}
    if(!inMoves&&!bodDone&&/^(後手|上手)の持駒|^\s*９ ８|^\+-{5,}/.test(l)){var r=readBod(lines,i);if(r){setStart(G,r.sfen);bodDone=true;i=r.next-1;continue;}}
    var h=/^([^：\s]{1,12})：(.*)$/.exec(l);
    if(h&&!/^\s*\d/.test(l)&&!inMoves){var k=h[1],v=h[2].trim();
      if(k==="手合割"){var hs=HANDI[v.replace(/\s/g,"")];if(hs&&!bodDone)setStart(G,hs);else if(!hs&&!bodDone)G.notes.push("手合割「"+v+"」は知らないので平手で読みました");}
      G.header[k]=v;continue;}
    if(/^手数-+指手/.test(l)){inMoves=true;continue;}
    var mm=/^\s*(\d+)\s+(\S+)(.*)$/.exec(l);
    if(mm){inMoves=true;if(stop)continue;var tok=mm[2],rest=mm[3];
      var endw=null;for(var e=0;e<ENDW.length;e++)if(tok.indexOf(ENDW[e])===0){endw=ENDW[e];break;}
      if(endw){G.result={word:endw};stop=true;continue;}
      var mvv=resolveJp(tok,prevTo);
      if(!mvv){G.notes.push(mm[1]+"手目「"+tok+"」が指せない (読めない) ので、そこまでにしました");stop=true;continue;}
      last=pushMove(G,mvv,prevTo,secOf(rest));prevTo=K.mTo(mvv);continue;}
    if(/^まで\d+手/.test(l)){if(!G.result){var mw=/(千日手|持将棋|中断|詰み)/.exec(l);if(mw)G.result={word:mw[1]};else if(/勝ち/.test(l))G.result={word:"勝ち"};}continue;}
    // KI2: 1 行にいくつも ▲７六歩 △３四歩
    if(/[▲△☗☖]/.test(l)&&!/^(先手|後手)/.test(l)){var toks=l.match(/[▲△☗☖][^▲△☗☖\s]+/g)||[];
      for(var q=0;q<toks.length&&!stop;q++){var mv2=resolveJp(toks[q],prevTo);if(!mv2){G.notes.push((G.moves.length+1)+"手目「"+toks[q]+"」が指せない (読めない) ので、そこまでにしました");stop=true;break;}
        last=pushMove(G,mv2,prevTo,null);prevTo=K.mTo(mv2);}
      inMoves=true;continue;}
    var ew=/^\s*(?:まで.*?)?(投了|中断|千日手|詰み|持将棋)/.exec(l);if(ew&&inMoves&&!G.result)G.result={word:ew[1]};
  }
  finish(G);return G;
}
function parseCsa(text){
  var G=newGame(),parts=[];text.replace(/\r/g,"").split("\n").forEach(function(l){if(/^'/.test(l))parts.push(l);else l.split(",").forEach(function(x){parts.push(x);});});
  var rows=[],hands=[[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]],place=[],pi=null,side=null,started=false,prevTo=-1,last=null,stop=false,allRest=-1;
  function begin(){if(started)return;started=true;var b,sd=side==null?0:side;
    if(rows.length===9){b=[];rows.forEach(function(r){b=b.concat(r);});}
    else{S.setSfen(K.START);var E=K.snap();b=E.b;
      if(pi!==null){for(var k=0;k+4<=pi.length;k+=4){var f=+pi[k],r=+pi[k+1];b[(r-1)*9+(9-f)]=0;}}
      else if(!place.length)b=b;else b=new Array(81).fill(0);}
    place.forEach(function(x){if(x.f)b[(x.r-1)*9+(9-x.f)]=x.p;else hands[x.c][x.p]++;});
    if(allRest>=0){for(var t=1;t<8;t++){var n=hands[0][t]+hands[1][t];for(var i=0;i<81;i++){var p=b[i];if(p&&((p&15)>8?(p&15)-8:p&15)===t)n++;}hands[allRest][t]+=Math.max(0,K.MAXN[t]-n);}}
    setStart(G,K.fromSnap({b:b,h:hands,side:sd}));}
  for(var i=0;i<parts.length;i++){var l=parts[i].trim();if(!l)continue;
    if(l[0]==="'"){var c=l.replace(/^'\*?/,"");if(last)last.comment+=(last.comment?"\n":"")+c;else G.comment+=(G.comment?"\n":"")+c;continue;}
    if(/^V/.test(l))continue;
    if(/^N\+/.test(l)){G.header["先手"]=l.slice(2);continue;}if(/^N-/.test(l)){G.header["後手"]=l.slice(2);continue;}
    if(/^\$/.test(l)){var kv=/^\$([^:]+):(.*)$/.exec(l);if(kv){var nm={EVENT:"棋戦",SITE:"場所",START_TIME:"開始日時",END_TIME:"終了日時",TIME_LIMIT:"持ち時間",OPENING:"戦型"}[kv[1]]||kv[1];G.header[nm]=kv[2];}continue;}
    if(/^PI/.test(l)){pi=l.slice(2);continue;}
    if(/^P[1-9]/.test(l)){var row=[],body=l.slice(2);for(var k=0;k<9;k++){var cell=body.substr(k*3,3);var t=CSAP[cell.slice(1)];row.push(t?t+(cell[0]==="-"?16:0):0);}rows.push(row);continue;}
    if(/^P[+-]/.test(l)){var cc=l[1]==="+"?0:1,body2=l.slice(2);for(var k=0;k+4<=body2.length;k+=4){var f=+body2[k],r=+body2[k+1],code=body2.substr(k+2,2);
        if(code==="AL"){allRest=cc;continue;}var t=CSAP[code];if(!t)continue;if(f===0)place.push({c:cc,p:t});else place.push({f:f,r:r,p:t+(cc?16:0)});}continue;}
    if(l==="+"||l==="-"){if(!started)side=l==="+"?0:1;continue;}
    if(/^[+-]\d{4}[A-Z]{2}/.test(l)){begin();if(stop)continue;
      var cs=l[0]==="+"?0:1,f0=+l[1],r0=+l[2],f1=+l[3],r1=+l[4],code=l.substr(5,2),t=CSAP[code],to=K.sq(f1,r1),m;
      if(cs!==S.side){G.notes.push((G.moves.length+1)+"手目の手番が合わないので、そこまでにしました");stop=true;continue;}
      if(f0===0)m=K.mv(0,to,0,t);else{var from=K.sq(f0,r0),p=S.board[from],pro=t>8&&(p&15)<=8?1:0;m=K.mv(from,to,pro,0);}
      if(!K.isLegal(m)){G.notes.push((G.moves.length+1)+"手目 "+l.slice(0,7)+" が指せないので、そこまでにしました ("+K.whyIllegal(m)+")");stop=true;continue;}
      last=pushMove(G,m,prevTo,null);prevTo=to;continue;}
    if(/^T\d+/.test(l)){if(last)last.sec=+l.slice(1);continue;}
    if(/^%/.test(l)){begin();var w=CSAEND[l.slice(1)]||l.slice(1);if(!G.result)G.result={word:w};stop=true;continue;}
  }
  begin();finish(G);return G;
}
function parseUsiText(text){
  var G=newGame(),pos=K.parsePosition(text.trim().split("\n")[0]);var err=K.sfenError(pos.sfen);
  if(err){G.notes.push("局面が読めません: "+err);finish(G);return G;}
  setStart(G,pos.sfen);var prevTo=-1;
  for(var i=0;i<pos.moves.length;i++){var u=pos.moves[i];if(u==="resign"){G.result={word:"投了"};break;}var m=K.usiToMove(u);
    if(!K.isLegal(m)){G.notes.push((i+1)+"手目 "+u+" が指せないので、そこまでにしました ("+K.whyIllegal(m)+")");break;}pushMove(G,m,prevTo,null);prevTo=K.mTo(m);}
  finish(G);return G;
}
// 勝ち負けを決める (投了などの字と手番から)
function finish(G){
  S.setSfen(G.start);for(var i=0;i<G.moves.length;i++)S.play(G.moves[i].m);
  var st=K.status();G.endSide=S.side;
  if(!G.result&&st.mate)G.result={word:"詰み"};
  if(G.result&&G.result.word==="勝ち")G.result.word=st.mate?"詰み":"投了";
  if(G.result){var w=G.result.word,loser=null;
    if(w==="投了"||w==="詰み"||w==="切れ負け"||w==="反則負け")loser=S.side;
    else if(w==="反則勝ち"||w==="入玉勝ち")loser=S.side^1;
    if(loser!==null)G.result.winner=loser^1;}
}
function detect(text){
  var t=text.replace(/^﻿/,"");
  if(/^\s*(position|startpos|sfen)\b/.test(t)||/^\s*[lnsgkbrpLNSGKBRP1-9+]+(\/[lnsgkbrpLNSGKBRP1-9+]+){8}\s+[bw]/.test(t))return "usi";
  if(/(^|\n)(V2|PI|P1|N[+-]|[+-]\d{4}[A-Z]{2})/.test(t))return "csa";
  return "kif";
}
function parse(text){var f=detect(text),G=f==="usi"?parseUsiText(text):f==="csa"?parseCsa(text):parseKif(text);G.format=f;return G;}

/* ---------- 書く ---------- */
function handiName(sfen){for(var k in HANDI)if(HANDI[k]===sfen)return k;return null;}
function hms(s){s=s||0;var h=Math.floor(s/3600),m=Math.floor(s/60)%60,x=s%60;return (h<10?"0":"")+h+":"+(m<10?"0":"")+m+":"+(x<10?"0":"")+x;}
function resultLine(G){
  if(!G.result)return "";var n=G.moves.length,w=G.result.word;
  if(G.result.winner!=null)return "まで"+n+"手で"+sideName(G.result.winner,G.start)+"の"+(w==="反則負け"?"反則勝ち":w==="切れ負け"?"勝ち":"勝ち");
  if(w==="千日手")return "まで"+n+"手で千日手";if(w==="持将棋"||w==="引き分け")return "まで"+n+"手で持将棋";
  return "まで"+n+"手で"+w;
}
function writeKif(G){
  var L=["# KIF形式棋譜ファイル (将棋の道具箱)"],hd=G.header||{};
  ["開始日時","終了日時","棋戦","場所","持ち時間","戦型"].forEach(function(k){if(hd[k])L.push(k+"："+hd[k]);});
  var hn=handiName(G.start);
  if(hn)L.push("手合割："+hn);else{S.setSfen(G.start);L.push(toBod({turn:true}));}
  var handi=hn&&hn!=="平手";
  L.push((handi?"下手":"先手")+"："+(hd["先手"]||hd["下手"]||""));L.push((handi?"上手":"後手")+"："+(hd["後手"]||hd["上手"]||""));
  if(G.comment)G.comment.split("\n").forEach(function(c){L.push("*"+c);});
  L.push("手数----指手---------消費時間--");
  var tot=[0,0];S.setSfen(G.start);var first=S.side;
  for(var i=0;i<G.moves.length;i++){var e=G.moves[i],c=(first+i)&1,s=e.sec||0;tot[c]+=s;
    var mvs=e.kif,pad=mvs.replace(/[^\x00-\x7f]/g,"  ").length;
    L.push(pad4(i+1)+" "+mvs+" ".repeat(Math.max(1,14-pad))+"("+pad2s(Math.floor(s/60))+":"+(s%60<10?"0":"")+(s%60)+"/"+hms(tot[c])+")");
    if(e.comment)e.comment.split("\n").forEach(function(c2){L.push("*"+c2);});}
  if(G.result){L.push(pad4(G.moves.length+1)+" "+G.result.word);var rl=resultLine(G);if(rl)L.push(rl);}
  return L.join("\n")+"\n";
}
function pad4(n){n=String(n);return "    ".slice(n.length)+n;}
function pad2s(n){n=String(n);return n.length<2?" "+n:n;}
function writeKi2(G){
  var L=[],hd=G.header||{},hn=handiName(G.start);
  if(hn)L.push("手合割："+hn);else{S.setSfen(G.start);L.push(toBod({turn:true}));}
  L.push("先手："+(hd["先手"]||""));L.push("後手："+(hd["後手"]||""));
  var row=[];for(var i=0;i<G.moves.length;i++){var j=G.moves[i].jp;row.push(j+"　".repeat(Math.max(0,7-j.length)));if(row.length===6){L.push(row.join("").trimEnd());row=[];}}
  if(row.length)L.push(row.join("").trimEnd());
  var rl=resultLine(G);if(rl)L.push(rl);
  return L.join("\n")+"\n";
}
function writeCsa(G){
  var L=["V2.2"],hd=G.header||{};
  L.push("N+"+(hd["先手"]||hd["下手"]||""));L.push("N-"+(hd["後手"]||hd["上手"]||""));
  if(hd["棋戦"])L.push("$EVENT:"+hd["棋戦"]);if(hd["開始日時"])L.push("$START_TIME:"+hd["開始日時"]);
  if(G.start===K.START)L.push("PI");
  else{S.setSfen(G.start);for(var r=1;r<=9;r++){var s="P"+r;for(var f=9;f>=1;f--){var p=S.board[K.sq(f,r)];s+=p?((p>16?"-":"+")+K.CSA[p&15]):" * ";}L.push(s);}
    for(var c=0;c<2;c++){var h="";for(var t=7;t>=1;t--)for(var n=0;n<S.hand[c][t];n++)h+="00"+K.CSA[t];if(h)L.push("P"+(c?"-":"+")+h);}}
  S.setSfen(G.start);L.push(S.side?"-":"+");
  if(G.comment)G.comment.split("\n").forEach(function(c){L.push("'"+c);});
  for(var i=0;i<G.moves.length;i++){var e=G.moves[i];L.push(e.csa);if(e.sec!=null)L.push("T"+e.sec);if(e.comment)e.comment.split("\n").forEach(function(c){L.push("'"+c);});}
  if(G.result)L.push("%"+(ENDCSA[G.result.word]||"CHUDAN"));
  return L.join("\n")+"\n";
}
function writeUsi(G){
  var head=G.start===K.START?"position startpos":"position sfen "+G.start;
  return head+(G.moves.length?" moves "+G.moves.map(function(e){return e.usi;}).join(" "):"");
}
// 盤で指した手から 1 局を作る (start: SFEN, ms: 指し手の数の並び)
function fromMoves(start,ms,header){var G=newGame();G.header=header||{};setStart(G,start);var prev=-1;for(var i=0;i<ms.length;i++){pushMove(G,ms[i],prev,null);prev=K.mTo(ms[i]);}finish(G);return G;}
// i 手目のあとの局面にする
function goTo(G,i){S.setSfen(G.start);for(var k=0;k<i&&k<G.moves.length;k++)S.play(G.moves[k].m);}

return {parse:parse,parseKif:parseKif,parseCsa:parseCsa,parseUsi:parseUsiText,detect:detect,
  writeKif:writeKif,writeKi2:writeKi2,writeCsa:writeCsa,writeUsi:writeUsi,toBod:toBod,readBod:readBod,
  fromMoves:fromMoves,goTo:goTo,HANDI:HANDI,handiName:handiName,sideName:sideName,resultLine:resultLine,numKan:numKan};
})(typeof ShogiKit!=="undefined"?ShogiKit:require("./kit.js"));
if(typeof module!=="undefined")module.exports=ShogiKifu;
