/* kit.js — 将棋の道具箱 (DOM を触らない。ブラウザ・ワーカー・node のどれでも動く)
 * 土台 (決まりごと) は core.js (VS水匠と同じ)。ここではその上に
 *   ・局面と指し手の読み書き (SFEN・USI・日本語の符号)
 *   ・局面のようす (王手・詰み・千日手・入玉宣言) と、指せない手の理由 (二歩・打ち歩詰め・行き所のない駒…)
 *   ・詰検査 (詰むか・何手か・最短か・余詰・駒余り・不要駒・はじめから王手でないか)
 * をまとめる。マスの番号は core.js と同じ (SQ(段-1, 9-筋))。指し手は core.js の数 (from | to<<8 | 成<<16 | 打つ駒<<17) */
var ShogiKit=(function(S){
"use strict";
var NAME=["","歩","香","桂","銀","金","角","飛","玉","と","成香","成桂","成銀","","馬","龍"];
var CSA=["","FU","KY","KE","GI","KI","KA","HI","OU","TO","NY","NK","NG","","UM","RY"];
var USIP=" PLNSGBRK",SFC=" plnsgbrk";
var ZEN="０１２３４５６７８９",KAN=["","一","二","三","四","五","六","七","八","九"];
var MAXN=[0,18,4,4,4,4,2,2,2];
var START="lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";

function sq(f,r){return S.SQ(r-1,9-f);}
function fileOf(s){return 9-S.COL[s];}
function rankOf(s){return S.ROW[s]+1;}
function base(t){return t>8?t-8:t;}
function mv(from,to,pro,dr){return from|(to<<8)|((pro?1:0)<<16)|((dr||0)<<17);}
function mFrom(m){return m&255;}function mTo(m){return (m>>8)&255;}function mPro(m){return (m>>16)&1;}function mDrop(m){return (m>>17)&15;}

/* ---------- 局面 ---------- */
// いまの局面を SFEN に (手数は n、省けば 1)
function toSfen(n){
  var rows=[];
  for(var r=1;r<=9;r++){var s="",e=0;
    for(var f=9;f>=1;f--){var p=S.board[sq(f,r)];if(!p){e++;continue;}if(e){s+=e;e=0;}
      var t=p&15,g=p>16;if(t>8){s+="+";t-=8;}var ch=SFC[t];s+=g?ch:ch.toUpperCase();}
    if(e)s+=e;rows.push(s);}
  var h="";
  for(var c=0;c<2;c++)for(var t=7;t>=1;t--){var k=S.hand[c][t];if(!k)continue;var ch=SFC[t];if(!c)ch=ch.toUpperCase();h+=(k>1?k:"")+ch;}
  return rows.join("/")+" "+(S.side?"w":"b")+" "+(h||"-")+" "+(n||1);
}
// "startpos" / "sfen ..." / "position ... moves ..." / SFEN そのもの → {sfen, moves:[USI]}
function parsePosition(str){
  var s=String(str||"").trim().replace(/^position\s+/,"");
  var moves=[],mi=s.search(/(^|\s)moves(\s|$)/);
  if(mi>=0){moves=s.slice(mi).replace(/^\s*moves/,"").trim().split(/\s+/).filter(Boolean);s=s.slice(0,mi).trim();}
  if(/^startpos$/.test(s)||s==="")s=START;
  s=s.replace(/^sfen\s+/,"");
  var parts=s.split(/\s+/);
  if(parts.length<2)parts.push("b");if(parts.length<3)parts.push("-");if(parts.length<4)parts.push("1");
  return {sfen:parts.slice(0,4).join(" "),moves:moves};
}
// SFEN の形を見る (読めないときは理由の字)
function sfenError(sfen){
  var parts=String(sfen).trim().split(/\s+/),rows=(parts[0]||"").split("/");
  if(rows.length!==9)return "盤の段が9つではありません";
  for(var r=0;r<9;r++){var n=0,pr=false;
    for(var i=0;i<rows[r].length;i++){var ch=rows[r][i];
      if(ch==="+"){if(pr)return "＋が続いています";pr=true;continue;}
      if(/[1-9]/.test(ch)){if(pr)return "＋のあとに駒がありません";n+=+ch;continue;}
      var lo=ch.toLowerCase();if(SFC.indexOf(lo)<1)return "知らない駒の字「"+ch+"」があります";
      if(pr&&"gk".indexOf(lo)>=0)return "金と玉は成れません";n++;pr=false;}
    if(n!==9)return (r+1)+"段目のマスの数が"+n+"です";}
  if(parts[1]&&parts[1]!=="b"&&parts[1]!=="w")return "手番は b か w です";
  if(parts[2]&&parts[2]!=="-"&&!/^(\d*[PLNSGBRplnsgbr])+$/.test(parts[2]))return "持ち駒の書き方が読めません";
  return null;
}
function setPos(sfen){S.setSfen(sfen);}

/* ---------- 指し手の読み書き ---------- */
function usiSq(s){return fileOf(s)+String.fromCharCode(96+rankOf(s));}
function toUsi(m){
  if(mDrop(m))return USIP[mDrop(m)]+"*"+usiSq(mTo(m));
  return usiSq(mFrom(m))+usiSq(mTo(m))+(mPro(m)?"+":"");
}
function parseUsiSq(a,b){var f=+a,r=b.charCodeAt(0)-96;if(!(f>=1&&f<=9&&r>=1&&r<=9))return -1;return sq(f,r);}
// USI → 指し手 (形が読めなければ -1)。合法かどうかは見ない
function usiToMove(u){
  u=String(u).trim();var m;
  if((m=/^([PLNSGBR])\*([1-9])([a-i])$/.exec(u)))return mv(0,parseUsiSq(m[2],m[3]),0,USIP.indexOf(m[1]));
  if((m=/^([1-9])([a-i])([1-9])([a-i])(\+?)$/.exec(u))){var a=parseUsiSq(m[1],m[2]),b=parseUsiSq(m[3],m[4]);return mv(a,b,m[5]==="+",0);}
  return -1;
}
function legal(){return S.legalMoves(true);}
function isLegal(m){var L=legal();for(var i=0;i<L.length;i++)if(L[i]===m)return true;return false;}
function sqJp(s){return ZEN[fileOf(s)]+KAN[rankOf(s)];}
function pieceAt(s){return S.board[s];}
// その手で 成る/成らない を選べたか (選べたときだけ「成」「不成」を書く)
function promoChoice(m){if(mDrop(m))return false;var o=m^(1<<16),L=legal();for(var i=0;i<L.length;i++)if(L[i]===o)return true;return false;}
function canPromoteType(t){return t>=1&&t<=7&&t!==5;}
// 日本語の符号 (いまの局面で、指す前に呼ぶ)。prevTo は前の手の行き先 (同 にする)。
// 同じ駒が何枚も行けるときは 上・引・寄・右・左・直・打 を付ける (日本将棋連盟の棋譜の書き方にそって)
function toJp(m,prevTo,noMark){
  var to=mTo(m),dr=mDrop(m),me=S.side,mark=noMark?"":(me?"△":"▲");
  var dest=prevTo===to?"同":sqJp(to);
  if(dr){
    var amb=false,L=legal();
    for(var i=0;i<L.length;i++){var x=L[i];if(mDrop(x)||mTo(x)!==to)continue;if((S.board[mFrom(x)]&15)===dr){amb=true;break;}}
    return mark+dest+(prevTo===to?"　":"")+NAME[dr]+(amb?"打":"");
  }
  var from=mFrom(m),p=S.board[from],t=p&15,nm=NAME[t];
  var word=jpRel(m,from,to,p);
  var sfx=mPro(m)?"成":(promoChoice(m)?"不成":"");
  return mark+dest+(prevTo===to&&nm.length===1&&!word&&!sfx?"　":"")+nm+word+sfx;
}
function jpRel(m,from,to,p){
  var me=S.side,L=legal(),group=[from],seen={};seen[from]=1;
  for(var i=0;i<L.length;i++){var x=L[i];if(mDrop(x)||mTo(x)!==to)continue;var f=mFrom(x);if(seen[f])continue;if(S.board[f]===p){seen[f]=1;group.push(f);}}
  if(group.length<2)return "";
  var t=p&15,big=t===14||t===15;
  function fwd(f){var d=S.ROW[f]-S.ROW[to];return me?-d:d;} // 前へ進むと正
  function vw(f){var d=fwd(f);return d>0?"上":d<0?"引":"寄";}
  function xr(f){var c=S.COL[f];return me?-c:c;} // 大きいほど (指す側から見て) 右
  function side(set){var xs=set.map(xr),x=xr(from),mx=Math.max.apply(null,xs),mn=Math.min.apply(null,xs);
    if(x===mx&&xs.filter(function(a){return a===mx;}).length===1)return "右";
    if(x===mn&&xs.filter(function(a){return a===mn;}).length===1)return "左";return "";}
  var v=vw(from),sameV=group.filter(function(f){return vw(f)===v;});
  if(sameV.length===1)return v;                                  // 上・引・寄 だけで決まる
  if(!big&&S.COL[from]===S.COL[to]&&fwd(from)===1)return "直";    // 金・銀・成駒がまっすぐ前へ
  var h=side(group);if(h)return h;                               // 右・左 だけで決まる
  h=side(sameV);return h?h+v:v;                                  // 右上・左引 など
}
// KIF の指し手 (７六歩(77)・同　歩(76)・５五角打)
function toKif(m,prevTo){
  var to=mTo(m),dr=mDrop(m);
  var dest=prevTo===to?"同　":sqJp(to);
  if(dr)return dest+NAME[dr]+"打";
  var from=mFrom(m),t=S.board[from]&15;
  return dest+NAME[t]+(mPro(m)?"成":promoChoice(m)?"不成":"")+"("+fileOf(from)+rankOf(from)+")";
}
// CSA の指し手 (+7776FU)
function toCsa(m){
  var c=S.side?"-":"+",to=mTo(m),dr=mDrop(m);
  if(dr)return c+"00"+fileOf(to)+rankOf(to)+CSA[dr];
  var from=mFrom(m),t=S.board[from]&15;if(mPro(m))t+=8;
  return c+fileOf(from)+rankOf(from)+fileOf(to)+rankOf(to)+CSA[t];
}

/* ---------- 局面のようす ---------- */
function oppAttacked(){return S.attacked(S.king[S.side^1],S.side);} // 手番でない側の玉に利いているか
// 入玉宣言 (27点法): 宣言する側 = 手番の側
function nyugyoku(){
  var c=S.side,k=S.king[c],res={ok:false,points:0,count:0,need:c?27:28,kingIn:false,check:S.inCheck()};
  if(!k)return res;
  function inCamp(s){var r=S.ROW[s];return c?r>=6:r<=2;}
  res.kingIn=inCamp(k);
  for(var r=1;r<=9;r++)for(var f=1;f<=9;f++){var s=sq(f,r),p=S.board[s];if(!p||(p>16?1:0)!==c||(p&15)===8||!inCamp(s))continue;
    res.count++;var b=base(p&15);res.points+=(b===6||b===7)?5:1;}
  for(var t=1;t<8;t++)res.points+=S.hand[c][t]*((t===6||t===7)?5:1);
  res.ok=res.kingIn&&!res.check&&res.count>=10&&res.points>=res.need;
  return res;
}
// {side, check, legal (指せる手の数), mate, noMoves, repetition:{draw}|{loser}|null, nyugyoku}
function status(){
  var L=legal(),ck=S.inCheck(),rep=S.repetitionStatus();
  return {side:S.side,check:ck,legal:L.length,mate:L.length===0&&ck,noMoves:L.length===0,repetition:rep,nyugyoku:nyugyoku()};
}
// 駒の動き (成りを除いて、盤の上で from から to へ行けるか。間の駒も見る)
var STEPS={ // [段の増え方, 筋の増え方] 先手から見て。段は上が小さい
  1:[[-1,0]],3:[[-2,-1],[-2,1]],4:[[-1,-1],[-1,0],[-1,1],[1,-1],[1,1]],
  5:[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,0]],8:[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]};
var SLIDES={2:[[-1,0]],6:[[-1,-1],[-1,1],[1,-1],[1,1]],7:[[-1,0],[1,0],[0,-1],[0,1]]};
function moveDirs(t){
  if(t>=9&&t<=12)t=5;
  if(t===14)return {st:[[-1,0],[1,0],[0,-1],[0,1]],sl:SLIDES[6]};
  if(t===15)return {st:[[-1,-1],[-1,1],[1,-1],[1,1]],sl:SLIDES[7]};
  return {st:STEPS[t]||[],sl:SLIDES[t]||[]};
}
function reach(from,to){
  var p=S.board[from];if(!p)return false;var g=p>16,d=moveDirs(p&15),fr=S.ROW[from],fc=S.COL[from],tr=S.ROW[to],tc=S.COL[to];
  var sg=g?-1:1;
  for(var i=0;i<d.st.length;i++){var a=d.st[i];if(fr+a[0]*sg===tr&&fc+a[1]*sg===tc)return true;}
  for(var i=0;i<d.sl.length;i++){var a=d.sl[i],r=fr,c=fc;
    for(;;){r+=a[0]*sg;c+=a[1]*sg;if(r<0||r>8||c<0||c>8)break;if(r===tr&&c===tc)return true;if(S.board[S.SQ(r,c)])break;}}
  return false;
}
// 指せない手の理由 (指せる手なら null)。m は usiToMove などで作った手
function whyIllegal(m){
  if(m<0)return "手の形が読めません";
  var to=mTo(m),dr=mDrop(m),me=S.side,q=S.board[to];
  if(isLegal(m))return null;
  if(dr){
    if(!S.hand[me][dr])return NAME[dr]+"を持っていません";
    if(q)return "駒のあるマスには打てません";
    var rr=me?10-rankOf(to):rankOf(to);
    if((dr===1||dr===2)&&rr===1||dr===3&&rr<=2)return "行き所のない駒になるので打てません";
    if(dr===1){for(var r=1;r<=9;r++){var p=S.board[sq(fileOf(to),r)];if(p===(me?17:1))return "二歩です (同じ筋に歩があります)";}}
  }else{
    var from=mFrom(m),p=S.board[from];
    if(!p)return "動かす駒がありません";
    if((p>16?1:0)!==me)return "相手の駒は動かせません";
    if(q&&(q>16?1:0)===me)return "自分の駒のあるマスには行けません";
    if(!reach(from,to))return NAME[p&15]+"はそこへ動けません";
    var t=p&15,r1=me?10-rankOf(to):rankOf(to),r0=me?10-rankOf(from):rankOf(from);
    if(mPro(m)){if(!canPromoteType(t))return "その駒は成れません";if(r1>3&&r0>3)return "敵陣に入る・出る手でないと成れません";}
    else if((t===1||t===2)&&r1===1||t===3&&r1<=2)return "成らないと行き所のない駒になります";
  }
  // 形は正しい: 指してみて、自分の玉に利いていないか・打ち歩詰めでないか
  var pre=S.inCheck();S.play(m);var self=S.attacked(S.king[me],me^1),why=null;
  if(self)why=pre?"王手を外していません (王手放置)":"自分の玉が取られる手です";
  else if(dr===1&&S.inCheck()&&S.legalMoves(true).length===0)why="打ち歩詰めです (歩を打って詰ますのは反則)";
  S.undo();
  return why||"指せない手です";
}

/* ---------- 詰検査 ---------- */
// 81 マスの配列 b (b[(段-1)*9+(9-筋)]) と持ち駒 h[c][t] で扱う
function snap(){var b=[];for(var r=1;r<=9;r++)for(var f=9;f>=1;f--)b.push(S.board[sq(f,r)]);return {b:b,h:[Array.from(S.hand[0]),Array.from(S.hand[1])],side:S.side};}
function fromSnap(E){
  var rows=[];for(var r=0;r<9;r++){var s="",e=0;for(var c=0;c<9;c++){var p=E.b[r*9+c];if(!p){e++;continue;}if(e){s+=e;e=0;}var t=p&15,g=p>16;if(t>8){s+="+";t-=8;}var ch=SFC[t];s+=g?ch:ch.toUpperCase();}if(e)s+=e;rows.push(s);}
  var h="";for(var c=0;c<2;c++)for(var t=7;t>=1;t--){var k=E.h[c][t];if(!k)continue;var ch=SFC[t];if(!c)ch=ch.toUpperCase();h+=(k>1?k:"")+ch;}
  return rows.join("/")+" "+(E.side?"w":"b")+" "+(h||"-")+" 1";
}
function countType(E,t){var n=E.h[0][t]+E.h[1][t];for(var i=0;i<81;i++)if(E.b[i]&&base(E.b[i]&15)===t)n++;return n;}
function leftover(E,t){var n=E.h[0][t];for(var i=0;i<81;i++)if(E.b[i]&&base(E.b[i]&15)===t)n++;return Math.max(0,MAXN[t]-n);}
// 盤を 180 度まわして先手・後手を入れかえる (後手が攻め方の詰将棋を先手の形にする)
function flip(E){var b=new Array(81).fill(0);for(var i=0;i<81;i++){var p=E.b[i];if(p)b[80-i]=p>16?p-16:p+16;}return {b:b,h:[E.h[1].slice(),E.h[0].slice()],side:E.side^1};}
// 局面の形の問題 (二歩・行き所のない駒・駒の数・玉の数)。{ng:[...], warn:[...]}
function shapeProblems(E){
  var ng=[],kings=[0,0];
  for(var i=0;i<81;i++){var p=E.b[i];if(!p)continue;var t=p&15,g=p>16,r=Math.floor(i/9),rr=g?8-r:r;
    if(t===8)kings[g?1:0]++;
    if((t===1||t===2)&&rr===0||t===3&&rr<=1)ng.push(ZEN[9-i%9]+KAN[r+1]+"の"+NAME[t]+"は行き所がありません");}
  for(var g=0;g<2;g++)for(var c=0;c<9;c++){var n=0;for(var r=0;r<9;r++)if(E.b[r*9+c]===(g?17:1))n++;if(n>1)ng.push((g?"玉方":"攻め方")+"の歩が"+ZEN[9-c]+"筋に"+n+"枚 (二歩)");}
  for(var t=1;t<=8;t++){var n=t===8?kings[0]+kings[1]:countType(E,t);if(n>MAXN[t])ng.push(NAME[t]+"が"+n+"枚あります (多すぎ)");}
  return {ng:ng,kings:kings};
}
function now(){return typeof performance!=="undefined"?performance.now():Date.now();}
function goteChecked(){return S.attacked(S.king[1],0);}
function attackerChecks(){var r=[],L=legal();for(var i=0;i<L.length;i++){S.play(L[i]);if(goteChecked())r.push(L[i]);S.undo();}return r;}
// 詰将棋を確かめる。opt: {ms: 解く時間, altMs: 余詰・不要駒 1 つあたりの時間, keepGoteHand: 玉方の持ち駒をそのまま使う}, onProgress(text, 割合)
function tsumeCheck(input,opt,onProgress){
  opt=opt||{};var ms=opt.ms||6000,altMs=opt.altMs||500;var prog=onProgress||function(){};
  var items=[],rep={items:items,verdict:"",plies:0,pv:[],pvJp:[],pvUsi:[],sfen:""};
  function add(level,key,text){items.push({level:level,key:key,text:text});}
  var pos=parsePosition(input),err=sfenError(pos.sfen);
  if(err){add("ng","sfen","局面が読めません: "+err);rep.verdict="ng";return rep;}
  S.setSfen(pos.sfen);
  for(var i=0;i<pos.moves.length;i++){var m=usiToMove(pos.moves[i]);if(!isLegal(m)){add("ng","sfen",(i+1)+"手目 "+pos.moves[i]+" が指せません");rep.verdict="ng";return rep;}S.play(m);}
  var E=snap();
  if(E.side===1){E=flip(E);add("info","flip","後手が攻め方の局面だったので、盤をまわして先手の形で調べました");}
  var sh=shapeProblems(E);
  if(sh.kings[1]!==1){add("ng","king",sh.kings[1]?"玉方の玉が2枚あります":"玉方の玉がありません");}
  sh.ng.forEach(function(t){add("ng","shape",t);});
  if(sh.kings[0])add("info","sogyoku","攻め方にも玉があります (双玉)");
  // 玉方の持ち駒は「残り全部」
  var lo=[0,0,0,0,0,0,0,0];for(var t=1;t<8;t++)lo[t]=leftover({b:E.b,h:[E.h[0],[0,0,0,0,0,0,0,0]]},t);
  if(!opt.keepGoteHand){var diff=false;for(var t=1;t<8;t++)if(E.h[1][t]!==lo[t])diff=true;
    if(diff){var had=E.h[1].some(function(x){return x>0;});E.h[1]=lo.slice();add("info","gotehand",had?"玉方の持ち駒を詰将棋の決まりどおり「残りの駒全部」にして調べました":"玉方の持ち駒は「残りの駒全部」として調べました");}}
  rep.sfen=fromSnap(E);
  if(items.some(function(x){return x.level==="ng";})){rep.verdict="ng";return rep;}
  S.setSfen(rep.sfen);S.resetTT();
  if(goteChecked()){add("ng","incheck","はじめから玉方の玉に王手がかかっています (ありえない局面)");rep.verdict="ng";return rep;}
  add("ok","incheck","はじめは王手がかかっていません");
  if(sh.kings[0]&&S.inCheck())add("warn","selfcheck","攻め方の玉に王手がかかっています");
  prog("詰みを読んでいます",0.05);
  var t0=now(),r=S.tsumeSolve(ms,opt.maxPlies);
  rep.solveMs=Math.round(now()-t0);
  if(!r.plies){
    if(r.timeout)add("unknown","mate","読みきれませんでした ("+r.depth+"手までは詰みなし)");
    else add("ng","mate","詰みません (王手の連続では詰まない)");
    rep.verdict=r.timeout?"unknown":"ng";rep.noMateDepth=r.depth;return rep;}
  rep.plies=r.plies;rep.pv=r.pv.slice();
  var prev=-1;for(var k=0;k<r.pv.length;k++){rep.pvJp.push(toJp(r.pv[k],prev));rep.pvUsi.push(toUsi(r.pv[k]));prev=mTo(r.pv[k]);S.play(r.pv[k]);}
  // 詰め上がり
  var endLegal=legal().length,endChk=S.inCheck(),left=0,leftS="";for(var t=7;t>=1;t--){if(S.hand[0][t]){left+=S.hand[0][t];leftS+=NAME[t]+(S.hand[0][t]>1?S.hand[0][t]:"");}}
  for(var k=r.pv.length-1;k>=0;k--)S.undo();
  add("ok","mate","詰みます ("+r.plies+"手詰)");
  if(r.exact)add("ok","shortest","これより短い詰みはありません");
  else add("unknown","shortest","もっと短い詰みが無いかは読みきれていません");
  if(endChk&&endLegal===0)add("ok","end","詰め上がりは本当に詰んでいます");
  else if(endChk)add("ok","end","詰め上がりは無駄合いしか無い形です (無駄合いは数えません)");
  else add("ng","end","手順の最後が王手になっていません");
  if(left)add("ng","amari","駒が余ります (詰め上がりに "+leftS+")");else add("ok","amari","駒は余りません");
  // 王手の連続か
  var allChk=true;for(var k=0;k<r.pv.length;k++){S.play(r.pv[k]);if(k%2===0&&!goteChecked())allChk=false;}for(var k=r.pv.length-1;k>=0;k--)S.undo();
  if(!allChk)add("ng","oute","攻め方の手に王手でない手があります");
  // 余詰 (本手順の攻め方の各手で、ほかの王手でも残りの手数以内に詰むか)
  var yz=[],yzLast=[],yzUnk=[],N=r.plies;prev=-1;
  for(var k=0;k<r.pv.length;k++){
    if(k%2===0){var rem=N-k,cs=attackerChecks();
      prog("余詰を調べています ("+(k+1)+"手目)",0.15+0.55*k/Math.max(1,N));
      for(var j=0;j<cs.length;j++){var m=cs[j];if(m===r.pv[k])continue;var jp=toJp(m,prev);S.play(m);
        var s=S.proveWithin(false,rem-1,altMs);S.undo();
        if(s.s===1)(k===N-1?yzLast:yz).push((k+1)+"手目 "+jp+(k===N-1?"":" ("+(s.len+1)+"手で詰み)"));
        else if(s.s===0)yzUnk.push((k+1)+"手目 "+jp);}
    }
    prev=mTo(r.pv[k]);S.play(r.pv[k]);
  }
  for(var k=r.pv.length-1;k>=0;k--)S.undo();
  rep.yozume=yz;rep.yozumeLast=yzLast;rep.yozumeUnknown=yzUnk;
  if(yz.length)add("ng","yozume","余詰があります: "+yz.join("、"));
  else if(yzUnk.length)add("unknown","yozume","余詰が無いか読みきれない手があります: "+yzUnk.slice(0,4).join("、")+(yzUnk.length>4?" ほか":""));
  else add("ok","yozume","余詰はありません (本手順)");
  if(yzLast.length)add("note","yozumeLast","最後の手はほかでも詰みます (最終手の余詰・非限定。ふつうは傷にしません): "+yzLast.join("、"));
  // 不要駒 (盤の攻め方の駒で、取り除いても同じ手数以内に詰むもの)
  var fuyo=[],fuyoUnk=[],pcs=[];for(var i=0;i<81;i++){var p=E.b[i];if(p&&p<16&&(p&15)!==8)pcs.push(i);}
  for(var a=0;a<pcs.length;a++){var i=pcs[a],p=E.b[i];prog("使わない駒が無いか調べています",0.7+0.28*a/Math.max(1,pcs.length));
    var F={b:E.b.slice(),h:[E.h[0].slice(),E.h[1].slice()],side:0};F.b[i]=0;F.h[1][base(p&15)]++;
    S.setSfen(fromSnap(F));if(goteChecked())continue;
    var s=S.proveWithin(true,N,Math.max(altMs*3,1500));var nm=ZEN[9-i%9]+KAN[Math.floor(i/9)+1]+NAME[p&15];
    if(s.s===1)fuyo.push(nm);else if(s.s===0)fuyoUnk.push(nm);}
  S.setSfen(rep.sfen);
  rep.fuyo=fuyo;
  if(fuyo.length)add("warn","fuyo","無くても詰む駒があります (不要駒): "+fuyo.join("、"));
  else if(fuyoUnk.length)add("unknown","fuyo","無くても詰むか読みきれない駒: "+fuyoUnk.join("、"));
  else add("ok","fuyo","盤の攻め方の駒はどれも要ります");
  prog("おわり",1);
  var lv=items.map(function(x){return x.level;});
  rep.verdict=lv.indexOf("ng")>=0?"ng":lv.indexOf("unknown")>=0?"unknown":lv.indexOf("warn")>=0?"warn":"ok";
  return rep;
}

return {NAME:NAME,CSA:CSA,START:START,ZEN:ZEN,KAN:KAN,MAXN:MAXN,
  sq:sq,fileOf:fileOf,rankOf:rankOf,mv:mv,mFrom:mFrom,mTo:mTo,mPro:mPro,mDrop:mDrop,
  toSfen:toSfen,parsePosition:parsePosition,sfenError:sfenError,setPos:setPos,
  toUsi:toUsi,usiToMove:usiToMove,legal:legal,isLegal:isLegal,promoChoice:promoChoice,canPromoteType:canPromoteType,
  toJp:toJp,toKif:toKif,toCsa:toCsa,sqJp:sqJp,
  status:status,nyugyoku:nyugyoku,whyIllegal:whyIllegal,reach:reach,
  snap:snap,fromSnap:fromSnap,flip:flip,shapeProblems:shapeProblems,leftover:leftover,
  tsumeCheck:tsumeCheck,core:S};
})(typeof Shogi!=="undefined"?Shogi:require("./core.js"));
if(typeof module!=="undefined")module.exports=ShogiKit;
