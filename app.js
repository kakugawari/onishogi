(function(){
"use strict";
var S=Shogi;
var NAME=["","歩","香","桂","銀","金","角","飛","玉","と","杏","圭","全","","馬","龍"];
var KIFN=["","歩","香","桂","銀","金","角","飛","玉","と","成香","成桂","成銀","","馬","龍"];
var ZEN="０１２３４５６７８９",KAN="〇一二三四五六七八九";
var USIR="abcdefghi",USIP=" PLNSGBR";
var AI_MS=3000; // 考える時間。強さはエンジンで選ぶ (前は 1・3・8 秒を選べたが、エンジンの選択と意味がかぶった)
var st={evals:[],player:0,level:1,eng:0,moves:[],kif:[],over:null,busy:false,start:null,tsume:null,clk:null,sk:null}; // sk: 戦型の練習 (下の「戦型の練習」)。 clk: 大会モードの時計 (clock.js。null ならふつうの対局)
// 詰将棋: st.start は始めの局面 (SFEN。null なら平手)、st.tsume は {sfen, n (水匠が読んだ詰みの手数), id (保存した問題)}
function posReset(){if(st.start)S.setSfen(st.start);else S.reset();}
function posCmd(key){return (st.start?"position sfen "+st.start:"position startpos")+(key?" moves "+key:"");}
var TS={reveal:false,none:null,busy:null,wait:null,tok:0,moreOn:false};
var ED={on:false,E:null,pick:0,id:null,res:null,busy:false,view:"edit",step:0,sel:-1,side:0,hsel:0}; // hsel: 盤へ置くためにえらんだ持ち駒の種類。side: 置く駒の向き (0 攻め方 / 1 玉方) // view: edit (駒を置く) / sol (詰チェックの手順を追う)。sel: 動かすためにえらんだマス // 盤面づくり (下の「詰将棋」のところ)
var sel=null,dests=[],legal=[],hintM=0,lastResult=null;
// 研究用の説明 (使う人に頼まれた): AI が読んだ評価と読み筋から、あなたの手の良し悪し・AI の予想手・読み筋を出す
var study={prev:null,expect:null,expectText:"",grade:"",read:"",ev:null,depth:0,rank:-1,candLoss:null};
function studyReset(){study={prev:null,expect:null,expectText:"",grade:"",read:"",ev:null,depth:0,rank:-1,candLoss:null};renderStudy(null);}
// 形勢の記録 (対局後のグラフ用)。AI が読むたびに「あなたから見た評価」を手数と一緒に持つ。詰みは ±3000 に丸める
function recordEval(r){var v=r.mate||Math.abs(r.score)>=29000?(r.score>0?-3000:3000):Math.max(-3000,Math.min(3000,-r.score));
  var p=st.moves.length;st.evals=st.evals.filter(function(e){return e.p<p;});st.evals.push({p:p,ev:v});}
// 勝つ見込みのグラフ (SVG)。0〜100% の線、50% に区切り線。上が金 (あなた)・下が赤 (AI)
function evalGraph(evals,n,opp){
  var W=340,H=130,L=30,R=8,T=10,B=22,iw=W-L-R,ih=H-T-B,N=Math.max(n||1,1);
  if(!evals||evals.length<1)return '<div class="eg-none">形勢の記録がありません</div>';
  var X=function(p){return L+iw*Math.min(p,N)/N;},Y=function(pc){return T+ih*(1-pc/100);};
  var pts=(evals[0].p===0?[]:[{p:0,pc:50}]).concat(evals.map(function(e){return {p:e.p,pc:winPct(e.ev)};}));
  var line=pts.map(function(q,i){return (i?"L":"M")+X(q.p).toFixed(1)+" "+Y(q.pc).toFixed(1);}).join(" ");
  var area=line+" L"+X(pts[pts.length-1].p).toFixed(1)+" "+Y(50)+" L"+X(0)+" "+Y(50)+" Z";
  var g='<svg class="eg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="形勢のグラフ (あなたの勝つ見込み)">';
  g+='<defs><clipPath id="egUp"><rect x="'+L+'" y="'+T+'" width="'+iw+'" height="'+(ih/2)+'"/></clipPath><clipPath id="egDn"><rect x="'+L+'" y="'+Y(50)+'" width="'+iw+'" height="'+(ih/2)+'"/></clipPath></defs>';
  [0,50,100].forEach(function(v){g+='<line class="eg-grid'+(v===50?' mid':'')+'" x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'"/><text class="eg-ax" x="'+(L-5)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+v+'%</text>';});
  var step=N>100?40:N>50?20:10;for(var t=step;t<N;t+=step)g+='<text class="eg-ax" x="'+X(t)+'" y="'+(H-6)+'" text-anchor="middle">'+t+'</text>';
  g+='<text class="eg-ax" x="'+X(N)+'" y="'+(H-6)+'" text-anchor="end">'+N+'手</text>';
  g+='<path class="eg-up" clip-path="url(#egUp)" d="'+area+'"/><path class="eg-dn" clip-path="url(#egDn)" d="'+area+'"/><path class="eg-line" d="'+line+'"/>';
  g+='<line class="eg-cross" x1="0" x2="0" y1="'+T+'" y2="'+(T+ih)+'" hidden/><circle class="eg-dot" r="4" hidden/></svg>';
  return '<div class="eg-wrap" data-pts=\''+JSON.stringify(pts)+'\' data-n="'+N+'" data-opp="'+esc(opp||aiName())+'"><div class="eg-head"><b>形勢グラフ</b><span class="eg-tip">指でなぞると手ごとの見込み</span></div>'+g+'</div>';
}
// グラフを指でなぞると、その手の見込みを出す
document.addEventListener("pointermove",egHover);document.addEventListener("pointerdown",egHover);
function egHover(e){
  var w=e.target.closest&&e.target.closest(".eg-wrap");if(!w)return;var svg=w.querySelector("svg"),b=svg.getBoundingClientRect();
  var W=340,L=30,R=8,T=10,ih=130-10-22,N=+w.dataset.n,pts=JSON.parse(w.dataset.pts);
  var p=Math.round((((e.clientX-b.left)*W/b.width)-L)/(W-L-R)*N);if(p<0||p>N)return;
  var q=pts[0];pts.forEach(function(x){if(x.p<=p)q=x;});
  var x=L+(W-L-R)*q.p/N,y=T+ih*(1-q.pc/100),c=svg.querySelector(".eg-cross"),d=svg.querySelector(".eg-dot");
  c.setAttribute("x1",x);c.setAttribute("x2",x);c.removeAttribute("hidden");d.setAttribute("cx",x);d.setAttribute("cy",y);d.removeAttribute("hidden");
  w.querySelector(".eg-tip").textContent=q.p+"手目 ・ あなた "+q.pc+"% / "+w.dataset.opp+" "+(100-q.pc)+"%";
}
// 手を「▲7六歩」の形にする (いまの局面から順に指して、あとで戻す)
function pvText(list,max){
  var out=[],played=0,prev=st.moves.length?mTo(st.moves[st.moves.length-1]):-1;
  for(var i=0;i<list.length&&i<(max||99);i++){var m=moveFromUsi(list[i]);if(!m)break;
    var to=mTo(m),mk=S.side===0?"▲":"△",d=to===prev?"同":ZEN[fileOf(to)]+KAN[rankOf(to)],t;
    if(mDrop(m))t=KIFN[mDrop(m)]+"打";else{t=KIFN[S.board[mFrom(m)]&15]+(mPro(m)?"成":"");}
    out.push(mk+d+t);S.play(m);played++;prev=to;}
  while(played--)S.undo();
  return out;
}
// 評価の下がり幅で、あなたの手を分ける (AI の予想手と同じなら「予想どおり」)
function gradeOf(loss){return loss<=60?["好手","g"]:loss<=180?["まずまず","n"]:loss<=450?["疑問手","q"]:loss<=1100?["悪手","b"]:["大悪手","bb"];}
// 評価値 → 勝つ見込み (将棋AI でよく使う 1/(1+e^(-評価/600)))
function winPct(ev){return Math.round(100/(1+Math.exp(-ev/600)));}
function formOf(v){var a=Math.abs(v),w=v>=0?"あなた":aiName();return a<200?"互角":(a<600?w+"がやや有利":a<1200?w+"が有利":a<2500?w+"が優勢":w+"が勝勢");}
// 評価 → 字 (詰みは手数で)
function evText(v){if(v==null)return "—";if(v>=29000)return "詰みあり "+(30000-v)+"手";if(v<=-29000)return "詰まされ "+(30000+v)+"手";return (v>0?"+":v<0?"−":"±")+Math.abs(Math.round(v));}
// 研究パネル: 形勢 (見込み %)・あなたの手の良し悪し・水匠の候補手 3 つ (押すと盤で読み筋を再生)
// 前は「まった・棋譜・投了」の大きなボタンがあり、読み筋は 1 本 6 手だけだった。ボタンを細い 1 行にして、空いた所を候補手にした (使う人に頼まれた)
var VIEW={hide:false};try{VIEW.hide=localStorage.getItem("onishogi_hidecand")==="1";}catch(e){}
function renderStudy(ev){
  if(ev!==undefined)study.ev=ev;
  var el=$("study");if(!el)return;
  if(tkOn()){ckPanel(el);return;}
  el.classList.remove("tk");el.classList.toggle("sk",!!st.sk&&!st.over);
  if(PV||RV||KI.on)return; // 再生中は盤が実際とちがうので、読み筋の字を作り直さない (作り直すと再生中の盤から数えてしまう)
  if(st.sk&&!st.over){skPanel(el);return;}
  var live=anaLive(),e=live.length?live[0].ev:study.ev,dep=live.length?ANA.depth:study.depth;
  var busy=strong()&&engNow().ana.on&&live.length;
  el.classList.toggle("ts",!!st.tsume);el.classList.toggle("over",!!st.over);
  var h='<div class="st-head"><b class="st-form">'+(st.tsume?"詰将棋"+(st.tsume.n?" "+st.tsume.n+"手詰":""):e==null?"形勢":formOf(e))+'</b><span class="st-ev">'+(busy?'<i class="dot" title="考え中"></i>':'')+(e==null?"":"評価 <b>"+evText(e)+"</b>"+(dep?" ・ 読み "+dep+"手":""))+'</span>'+(strong()&&!st.over&&!st.tsume?'<button class="st-eye">候補'+(VIEW.hide?"をみる":"をかくす")+'</button>':'')+'</div>';
  var pct=e==null?50:winPct(e);
  h+='<div class="st-pct"><span class="me">あなた <b>'+pct+'%</b></span><i class="st-bar"><b style="width:'+pct+'%"></b></i><span class="ai"><b>'+(100-pct)+'%</b> '+aiName()+'</span></div>';
  if(strong()||st.tsume){
    h+='<div class="st-cands">';
    if(st.over)h+=forkSrc()?'<button class="st-fork"><b>分かれ目からもう一回</b><small>形勢が大きく動いた所にもどって、指し直せます</small></button>':'<div class="st-ph">対局は終わりました</div>';
    else if(!myTurn())h+='<div class="st-ph">'+aiName()+'が考えています <span class="think"><i></i><i></i><i></i></span></div>';
    else if(st.tsume&&!live.length&&TS.none===curKey())h+='<div class="st-ph">王手の連続では詰みません ・ まったで戻せます</div>';
    else if(st.tsume&&!live.length&&TS.wait&&TS.wait.key===curKey())h+='<div class="st-ph st-wait"><b>'+(TS.wait.depth?TS.wait.depth+'手までは詰みなし':'まだ詰みが見つかりません')+'</b>'+(TS.moreOn?'<span class="think"><i></i><i></i><i></i></span><button class="st-stop">止める</button>':'<button class="st-more">もっと読む</button>')+'</div>';
    else if(!live.length)h+='<div class="st-ph">あなたの候補手を考えています <span class="think"><i></i><i></i><i></i></span></div>';
    else if(st.tsume&&!TS.reveal)h+='<div class="st-ph st-hid">答えはかくしてあります<button class="st-hint">ヒント</button></div>'; // 詰将棋は答えになるので、はじめはかくす。2026-12「まちがって押さないよう小さく」と言われ、枠いっぱいのボタンをやめて小さいボタンだけ押せるようにした
    else if(VIEW.hide&&!st.tsume)h+='<button class="st-ph st-reveal">'+aiName()+'の候補手はかくしてあります ・ 押すと見る</button>';
    else (study.shown=live.slice(),study.shownKey=curKey(),live).forEach(function(c,i){var t=pvText(c.pv,1)[0]||"",rest=pvText(c.pv,12).slice(1).join(" ");
      h+='<button class="cand'+(i===0?" best":"")+'" data-k="'+i+'"><i class="rk">'+(i+1)+'</i><b class="mv">'+t+'</b><span class="cv'+(c.ev<0?' neg':'')+'">'+evText(c.ev)+'</span><span class="cpv">'+rest+'</span><span class="go" aria-hidden="true">▶</span></button>';});
    h+='</div>';
  }else if(study.read)h+='<div class="st-line st-read"><em>'+aiName()+'の読み</em>'+study.read+'</div>';
  el.innerHTML=h;el.hidden=false;
}
function studyBeforeAiMove(r){
  recordEval(r);
  var big=Math.abs(r.score)>=29000,ev=big?null:-r.score,um=st.moves.length?st.moves[st.moves.length-1]:0;
  study.grade="";study.depth=r.depth||0;
  if(um&&study.prev!=null&&ev!=null){
    // 候補手 (水匠がその局面で読んだ 3 つ) に入っていれば、同じ読みの中の差で決める。入っていなければ、指す前と指したあとの評価の差
    var rk=study.rank,loss=rk>=0?study.candLoss:Math.max(0,study.prev-ev),g=rk===0?["最善手","g"]:gradeOf(loss),ut=st.kif.length?(S.side?"▲":"△")+st.kif[st.kif.length-1].replace(/\(.*\)/,""):"";
    var same=rk===0||(rk<0&&study.expect&&usi(um)===study.expect);
    // 1 行に収める (研究パネルの高さを変えないため)
    // 盤の下の 1 行 (#status) に、水匠の手のうしろへ続けて出す (研究パネルの場所を候補手に使うため)
    study.grade='<span class="gr"><b>'+ut+'</b>は<span class="st-g '+g[1]+'">'+(rk<0&&same?"予想どおり":g[0])+'</span><small>'+[rk>0?'候補'+(rk+1)+'位':'',loss>=1?'−'+Math.round(loss):'',!same&&study.expectText&&loss>60?'おすすめ '+study.expectText:''].filter(Boolean).join('・')+'</small></span>';
  }
  if(st.tsume&&um){
    // 詰将棋: 良し悪しの代わりに「まだ詰むか」を出す (評価の差は詰みの手数どうしでは意味がない)
    var rest=r.score<=-29000?30000+r.score:0,ut2=st.kif.length?"▲"+st.kif[st.kif.length-1].replace(/\(.*\)/,""):"";
    study.grade='<span class="gr"><b>'+ut2+'</b>'+(rest?'　<span class="st-g g">詰みが続く</span><small>'+['あと '+rest+'手',study.rank===0?'答えと同じ手':''].filter(Boolean).join('・')+'</small>':(r.tsTimeout?'　<span class="st-g">読み切れません</span><small>ヒントの「もっと読む」で続きを読めます</small>':'　<span class="st-g bb">詰みが見えません</span><small>まったで戻せます</small>'))+'</span>';
  }
  study.rank=-1;study.candLoss=null;
  study.read=r.pv&&r.pv.length?pvText(r.pv,6).join(" "):"";
  return ev;
}
function studyAfterAiMove(r){
  var big=Math.abs(r.score)>=29000;study.prev=big?null:-r.score;
  study.expect=r.pv&&r.pv[1]||null;study.expectText=study.expect?(pvText([study.expect],1)[0]||""):"";
}
// あなたが指す直前: 候補手の読みを控えておく (良し悪しを決めるのと、形勢グラフの点に使う)
function studySnap(m){
  var L=anaLive();study.rank=-1;study.candLoss=null;if(!L.length)return;
  var u=usi(m);study.prev=L[0].ev;study.expect=L[0].pv[0];study.expectText=pvText([study.expect],1)[0]||"";
  for(var i=0;i<L.length;i++)if(L[i].pv[0]===u){study.rank=i;study.candLoss=Math.max(0,L[0].ev-L[i].ev);break;}
  var v=Math.max(-3000,Math.min(3000,L[0].ev)),p=st.moves.length;st.evals=st.evals.filter(function(e){return e.p<p;});st.evals.push({p:p,ev:v});
}
var $=function(id){return document.getElementById(id);};
window.__app={engineId:function(){return engNow().id;}}; // テストから中をのぞく入口
var boardEl=$("board"),cells=[];

// ---------- sound ----------
var AC=null;
function ac(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}}if(AC&&AC.state==="suspended")AC.resume();return AC;}
function pachi(strong){
  var a=ac();if(!a)return;var t=a.currentTime;
  var len=0.09,buf=a.createBuffer(1,a.sampleRate*len|0,a.sampleRate),d=buf.getChannelData(0);
  for(var i=0;i<d.length;i++){var k=i/d.length;d[i]=(Math.random()*2-1)*Math.pow(1-k,6);}
  var src=a.createBufferSource();src.buffer=buf;
  var bp=a.createBiquadFilter();bp.type="bandpass";bp.frequency.value=strong?1800:2400;bp.Q.value=1.4;
  var g=a.createGain();g.gain.value=strong?1.0:0.7;
  src.connect(bp);bp.connect(g);g.connect(a.destination);src.start(t);
  var o=a.createOscillator(),og=a.createGain();o.type="sine";o.frequency.setValueAtTime(strong?190:240,t);o.frequency.exponentialRampToValueAtTime(90,t+0.08);
  og.gain.setValueAtTime(strong?0.5:0.3,t);og.gain.exponentialRampToValueAtTime(0.001,t+0.1);o.connect(og);og.connect(a.destination);o.start(t);o.stop(t+0.12);
}
function gong(win){
  var a=ac();if(!a)return;var t=a.currentTime;
  var fs=win?[523,659,784]:[220,207];
  fs.forEach(function(f,i){var o=a.createOscillator(),g=a.createGain();o.type="triangle";o.frequency.value=f;
    g.gain.setValueAtTime(0.0001,t+i*0.18);g.gain.exponentialRampToValueAtTime(0.25,t+i*0.18+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+i*0.18+0.9);
    o.connect(g);g.connect(a.destination);o.start(t+i*0.18);o.stop(t+i*0.18+1);});
}

// ---------- helpers ----------
function mFrom(m){return m&255;}function mTo(m){return (m>>8)&255;}function mPro(m){return (m>>16)&1;}function mDrop(m){return (m>>17)&15;}
function fileOf(s){return 9-S.COL[s];}function rankOf(s){return S.ROW[s]+1;}
function usi(m){var t=mTo(m),ts=fileOf(t)+USIR[S.ROW[t]];
  if(mDrop(m))return USIP[mDrop(m)]+"*"+ts;var f=mFrom(m);return fileOf(f)+USIR[S.ROW[f]]+ts+(mPro(m)?"+":"");}
function canPromoteMove(m){
  if(mDrop(m))return false;var p=S.board[mFrom(m)],t=p&15;if([1,2,3,4,6,7].indexOf(t)<0)return false;
  var c=p>16?1:0,r=S.ROW[mTo(m)],rf=S.ROW[mFrom(m)];return c===0?(r<=2||rf<=2):(r>=6||rf>=6);}
function kifMove(m){
  var to=mTo(m),prev=st.moves.length?mTo(st.moves[st.moves.length-1]):-1;
  var dest=(to===prev)?"同　":ZEN[fileOf(to)]+KAN[rankOf(to)];
  if(mDrop(m))return dest+KIFN[mDrop(m)]+"打";
  var f=mFrom(m),p=S.board[f],t=p&15,s=dest+KIFN[t];
  if(mPro(m))s+="成";else if(canPromoteMove(m))s+="不成";
  return s+"("+fileOf(f)+rankOf(f)+")";
}

// ---------- opening book (USI) ----------
var LINES=[{"n": "矢倉", "m": "7g7f 8c8d 6g6f 3c3d 6i7h 6a5b 5g5f 5c5d 3i4h 4a3b 4i5h 7a6b 7i6h 4c4d 5h6g 6b5c 6h7g 3a4b 2g2f 4b3c 5i6i 5a4a"}, {"n": "矢倉", "m": "7g7f 8c8d 7i6h 3c3d 6g6f 7a6b 5g5f 5c5d 3i4h 3a4b 4i5h 4a3b 6i7h 5a4a 5h6g 6a5b 6h7g 4b3c 5i6i 4c4d 2g2f 6b5c"}, {"n": "矢倉", "m": "7g7f 8c8d 7i6h 3c3d 6h7g 7a6b 2g2f 5c5d 3i4h 6b5c 6i7h 4a3b 5i6i 5a4a 2f2e 2b3c"}, {"n": "角換わり", "m": "7g7f 8c8d 2g2f 8d8e 8h7g 3c3d 7i8h 4a3b 6i7h 2b7g+ 8h7g 3a2b 3i3h 7a7b 4g4f 6c6d 3h4g 7b6c 5i6h 6a5b 2f2e 2b3c"}, {"n": "角換わり", "m": "2g2f 8c8d 7g7f 8d8e 8h7g 3c3d 7i8h 4a3b 6i7h 2b7g+ 8h7g 3a2b 3i3h 7a7b 4g4f 6c6d 3h4g 7b6c 5i6h 6a5b 2f2e 2b3c"}, {"n": "角換わり", "m": "2g2f 8c8d 2f2e 8d8e 7g7f 4a3b 8h7g 3c3d 7i8h 2b7g+ 8h7g 3a2b 3i3h 7a7b 4g4f 6c6d 3h4g 7b6c 5i6h 6a5b"}, {"n": "角換わり", "m": "2g2f 8c8d 7g7f 3c3d 8h2b+ 3a2b 7i8h 2b3c 3i3h 7a7b 4g4f 6a5b 3h4g 4a4b"}, {"n": "横歩取り", "m": "7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f 8f8d 3f2f 3a2b P*8g 5a5b"}, {"n": "横歩取り", "m": "2g2f 8c8d 2f2e 8d8e 7g7f 3c3d 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f 8f8d 3f2f 3a2b P*8g 5a5b"}, {"n": "相掛かり", "m": "2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d P*2c 2d2f 8e8f 8g8f 8b8f P*8g 8f8d 7g7f 3c3d"}, {"n": "相掛かり", "m": "2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d P*2c 2d2f 7a7b 3i3h 8e8f 8g8f 8b8f P*8g 8f8d"}, {"n": "対振り飛車", "m": "7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 3i4h 8b4b 5i6h 5a6b 6h7h 6b7b 5g5f 7b8b 4i5h 7a7b 3g3f 3a3b 1g1f 1c1d"}, {"n": "対振り飛車", "m": "2g2f 3c3d 7g7f 4c4d 3i4h 8b4b 5i6h 5a6b 6h7h 6b7b 5g5f 7b8b 4i5h 7a7b 2f2e 2b3c 3g3f 3a3b"}, {"n": "対振り飛車", "m": "7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 3i4h 8b3b 5i6h 5a6b 6h7h 6b7b 5g5f 7b8b 4i5h 7a7b 3g3f 4a5b"}, {"n": "対振り飛車", "m": "7g7f 3c3d 2g2f 5c5d 2f2e 8b5b 5i6h 5a6b 6h7h 6b7b 4i5h 7b8b 3i4h 7a7b 5g5f 5d5e"}, {"n": "対振り飛車", "m": "2g2f 3c3d 7g7f 5c5d 2f2e 8b5b 5i6h 5a6b 6h7h 6b7b 4i5h 7b8b 3i4h 7a7b"}, {"n": "対振り飛車", "m": "7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 3i4h 8b2b 5i6h 5a6b 6h7h 6b7b 5g5f 7b8b 4i5h 7a7b"}, {"n": "振り飛車", "m": "7g7f 8c8d 2h6h 3c3d 5i4h 6a5b 4h3h 5a4b 3h2h 4b3b 3i3h 7a6b 1g1f 1c1d 4g4f 6c6d"}, {"n": "振り飛車", "m": "7g7f 3c3d 6g6f 8c8d 2h6h 6a5b 5i4h 5a4b 4h3h 4b3b 3h2h 7a6b 3i3h 1c1d 1g1f 6c6d"}, {"n": "振り飛車", "m": "7g7f 8c8d 2h7h 3c3d 5i4h 7a6b 4h3h 5a4b 3h2h 4b3b 3i3h 6a5b 6g6f 6c6d"}, {"n": "振り飛車", "m": "5g5f 8c8d 2h5h 3c3d 5i4h 7a6b 4h3h 5a4b 3h2h 4b3b 3i3h 6a5b 7g7f 8d8e 8h7g 6c6d"}, {"n": "振り飛車", "m": "5g5f 3c3d 2h5h 8c8d 7g7f 8d8e 8h7g 7a6b 5i4h 5a4b 4h3h 4b3b 3h2h 6a5b"}, {"n": "", "m": "6g6f 8c8d 6i7h 3c3d 7g7f 7a6b 2g2f 5c5d 3i4h 6b5c"}, {"n": "", "m": "1g1f 8c8d 7g7f 3c3d 2g2f 8d8e"}, {"n": "", "m": "9g9f 8c8d 7g7f 3c3d 2g2f 8d8e"}, {"n": "", "m": "3g3f 8c8d 7g7f 3c3d 2g2f 8d8e"}, {"n": "", "m": "4g4f 8c8d 7g7f 3c3d 2g2f 8d8e"}, {"n": "", "m": "5g5f 3c3d 7g7f 8c8d 2g2f 8d8e"}, {"n": "", "m": "7g7f 3c3d 6g6f 8c8d 7i6h 6a5b 5g5f 5c5d 3i4h 4a3b"}, {"n": "", "m": "7g7f 5c5d 2g2f 8b5b 5i6h 5a6b 6h7h 6b7b"}];
var BOOK={};
function buildBook(){
  LINES.forEach(function(line){
    S.reset();var ms=line.m.split(" ");
    for(var i=0;i<ms.length;i++){
      var L=S.legalMoves(true),m=0;for(var j=0;j<L.length;j++)if(usi(L[j])===ms[i]){m=L[j];break;}
      if(!m){if(window.console)console.warn("book err",line.m,ms[i]);break;}
      if(line.n||i%2===1){var k=S.hash();(BOOK[k]=BOOK[k]||[]).push({m:m,n:line.n});}
      S.play(m);
    }
  });
  S.reset();
}
function bookMove(){
  if(st.moves.length>30)return null;
  var c=BOOK[S.hash()];if(!c)return null;
  var pick=c[Math.floor(Math.random()*c.length)];
  var L=S.legalMoves(true);return L.indexOf(pick.m)>=0?pick:null;
}

// ---------- worker ----------
var worker=null,wcb=null,useWorker=true;
function makeWorker(){
  try{
    // アーティファクトでは <script id="eng"> の字面から作っていた。分けたので worker.js (core.js を読む) から作る
    worker=new Worker("worker.js");
    worker.onmessage=function(e){var cb=wcb;wcb=null;if(cb)cb(e.data);};
    worker.onerror=function(){useWorker=false;worker=null;if(wcb){var cb=wcb;wcb=null;runLocal(cb.req,cb);} };
  }catch(e){useWorker=false;worker=null;}
}
var reqId=0;
function runLocal(req,cb){setTimeout(function(){var r=S.think(req.time);cb({id:req.id,r:r});},30);}
function askEngine(time,cb){
  if(strong()&&engNow().mod){++reqId;yoThink(engNow(),time,cb);return;}
  var req={id:++reqId,moves:st.moves.slice(),time:time,sfen:st.start};
  var handler=function(d){if(d.id!==reqId)return;cb(d.r);};handler.req=req;
  if(useWorker){if(!worker)makeWorker();}
  if(useWorker&&worker){wcb=handler;worker.postMessage(req);}else runLocal(req,handler);
}
function cancelEngine(){reqId++;if(worker){worker.terminate();worker=null;}wcb=null;ENGS.forEach(function(y){if(y.mod&&y.searching>0)yoSend(y,"stop");});anaStop();}

// ---------- YaneuraOu (USI) ----------
// あいてのエンジンは 2 つ (2026-12 使う人に頼まれた「相手をえらぶで足して」)。どちらもやねうら王で、頼み方 (USI) は同じ
//   YO (st.eng 0): 水匠5。いくつもの糸で考える (SharedArrayBuffer が要る)
//   TY (st.eng 2): つようら王11micro。1 つの糸 (tsuyoura/worker.js)。st.eng 1 は、エンジンが使えない端末の内蔵AI
// ana: 候補手の読み (あなたの番のあいだ) の様子。mb: はじめて使うときに取りにいく量
function mkEng(o){o.id="";o.mod=o.loading=o.info=o.full=null;o.waiters=[];o.searching=0;o.failed=false;o.q=Promise.resolve();o.ana={on:false,recv:false,wait:null,timer:0};return o;}
var YO=mkEng({name:"水匠",mb:60,boot:suBoot}),TY=mkEng({name:"つようら王",mb:6,boot:tyBoot}),ENGS=[YO,TY];
function strong(){return st.eng!==1;}
function engOf(e){return e===2?TY:YO;}
function engNow(){return engOf(st.eng);}
// えらんだあいて (0 / 2) が使えるならその番号、使えなければ内蔵AI (1)。つようら王は読み込みに失敗しても (はじめてなのに圏外など)、次に始めるときまた試す
function useEng(e){if(e===2){TY.failed=false;return yoUsable(TY)?2:1;}return e===0&&yoUsable(YO)?0:1;}
// やねうら王への頼みごとは 1 つずつ順に (読んでいる最中に setoption や次の go を送らない)
function yoQ(y,fn){var p=y.q.then(fn);y.q=p.catch(function(){});return p;}
// ---------- 候補手の読み (あなたの番のあいだ、水匠に 3 つ並べて読ませる) ----------
// 水匠の指し手は MultiPV 1 のまま (3 つ読ませると 1 つあたりの読みが浅くなり、弱くなる)。あなたの番のあいだだけ 3 つにする
var ANA_MS=30000,MPV=3,ANA={lines:[],depth:0,key:"",tm:0};
function curKey(){return st.moves.map(usi).join(" ");}
function anaLive(){return (strong()||!!st.tsume)&&!st.over&&myTurn()&&ANA.key===curKey()?ANA.lines.filter(Boolean):[];}
function anaHalt(y){var a=y.ana;if(!a.on)return Promise.resolve();a.on=false;clearTimeout(a.timer);yoSend(y,"stop");var w=a.wait;a.wait=null;return w;}
function anaStop(){ENGS.forEach(function(y){if(y.mod)yoQ(y,function(){return anaHalt(y);});});}
function anaStart(){
  if(st.tsume){tsHint();return;}
  var y=engNow(),a=y.ana;
  if(!strong()||st.over||!myTurn()||!yoUsable(y)||st.clk)return; // 大会モードでは候補手を読まない (見せないし、電池も使わない)
  if(!y.mod){yoLoad(y).then(function(){anaStart();},function(){});return;}
  var key=curKey();
  yoQ(y,function(){return anaHalt(y).then(function(){
    if(st.over||!myTurn()||curKey()!==key||engNow()!==y||!strong()||!y.mod)return;
    if(ANA.key!==key){ANA.lines=[];ANA.depth=0;}ANA.key=key;
    yoSend(y,"setoption name MultiPV value "+MPV);
    a.on=true;a.recv=true;a.wait=yoWait(y,"bestmove").then(function(){a.recv=false;if(a.on){a.on=false;clearTimeout(a.timer);anaDirty();}});
    yoSend(y,posCmd(key));yoSend(y,y.mod.anaGo||"go infinite");
    a.timer=setTimeout(function(){yoQ(y,function(){return anaHalt(y);}).then(anaDirty);},ANA_MS); // 電池のため 30 秒で止める (それまでの読みは残す)
    anaDirty();
  });});
}
// 詰将棋のヒント: 攻め方の番に、王手だけの詰み手順を読んでおく (水匠の候補手は王手でない手が混ざる)
function tsHint(){
  if(st.over||!myTurn())return;var key=curKey();if(ANA.key===key&&(ANA.lines.length||TS.none===key||(TS.wait&&TS.wait.key===key)))return;
  ANA.key=key;ANA.lines=[];ANA.depth=0;TS.none=null;TS.wait=null;TS.tok++;TS.moreOn=false;TS.busy=key;
  tsWork("solve",st.start,st.moves,TS_MS).then(function(r){
    if(curKey()!==key||!st.tsume)return;TS.busy=null;tsHintGot(key,r);renderStudy();});
}
// 読んだ結果を、詰みあり (答えの手順) / 読み切れない (「もっと読む」) / 詰まない に分ける
function tsHintGot(key,r){
  if(r.plies){TS.wait=null;ANA.lines=[{ev:30000-r.plies,pv:usiLine(st.start,st.moves,r.pv),depth:r.plies}];ANA.depth=r.plies;}
  else if(r.timeout){if(!TS.wait||TS.wait.key!==key)TS.wait={key:key,depth:0};TS.wait.depth=Math.max(TS.wait.depth,r.depth||0);}
  else{TS.wait=null;TS.none=key;}
}
// ヒントの「もっと読む」: 詰チェックと同じく 1.5 秒ずつ区切って、止めるか詰みが見つかるまで読みつづける。指すと止まる
function tsHintMore(){
  var key=curKey();if(!TS.wait||TS.wait.key!==key||st.over)return;
  var tok=++TS.tok;TS.moreOn=true;renderStudy();
  (function step(){tsWork("solve",st.start,st.moves,TS_STEP).then(function(r){
    if(TS.tok!==tok)return;
    if(curKey()!==key||!st.tsume||st.over){TS.moreOn=false;return;}
    tsHintGot(key,r);if(!TS.wait||TS.wait.key!==key){TS.moreOn=false;renderStudy();return;}
    renderStudy();step();});})();
}
function anaLine(y,l){
  if(!y.ana.recv||y!==engNow()||/ (lower|upper)bound/.test(l))return;
  var mp=l.match(/ multipv (\d+)/),dp=l.match(/ depth (\d+)/),sc=l.match(/ score (cp|mate) ([-+]?\d+)/),pv=l.match(/ pv (.+)$/);
  if(!sc||!pv)return;var k=mp?+mp[1]:1;if(k>MPV)return;var v=+sc[2];
  ANA.lines[k-1]={ev:sc[1]==="cp"?v:(v>0||sc[2]==="+0"?30000-v:-30000-v),pv:pv[1].trim().split(/\s+/),depth:dp?+dp[1]:0};
  if(k===1&&dp)ANA.depth=+dp[1];anaDirty();
}
// 読みは 1 秒に何十回も届くので、描き直しは 0.3 秒に 1 回にまとめる
function anaDirty(){if(ANA.tm)return;ANA.tm=setTimeout(function(){ANA.tm=0;renderStudy();},300);}
function yoUsable(y){
  if(y.failed||typeof WebAssembly!=="object")return false;
  return y===TY?typeof Worker!=="undefined":!!window.crossOriginIsolated&&typeof SharedArrayBuffer!=="undefined";
}
function yoSend(y,c){if(y.mod)y.mod.postMessage(c);}
function yoWait(y,tok){return new Promise(function(res){y.waiters.push({tok:tok,res:res});});}
function yoLine(y,l){
  if(l.indexOf("id name ")===0)y.id=l.slice(8); // テストで「水匠5 が入っているか」を見る
  if(l.indexOf("info ")===0&&l.indexOf(" score ")>0){
    var m=l.match(/ depth (\d+)/),sc=l.match(/ score (cp|mate) ([-+]?\d+)/);
    var pv=l.match(/ pv (.+)$/);
    if(sc&&pv&&!/ (lower|upper)bound/.test(l))y.full={kind:sc[1],v:+sc[2],pv:pv[1].trim().split(/\s+/),depth:m?+m[1]:0}; // 途中の読み (…bound) は手順が 1 手で切れることがある
    if(sc)y.info={depth:m?+m[1]:0,kind:sc[1],v:+sc[2],pv:pv?pv[1].trim().split(/\s+/):[]};
    anaLine(y,l);
  }
  for(var i=0;i<y.waiters.length;i++){if(l.indexOf(y.waiters[i].tok)===0){var w=y.waiters.splice(i,1)[0];w.res(l);break;}}
}
// 水匠: 直下の yaneuraou.halfkp.* (自分でいくつもの糸を起こす)
function suBoot(){return new Promise(function(res,rej){
  var sc=document.createElement("script");sc.src="yaneuraou.halfkp.js";
  sc.onerror=function(){rej(new Error("no engine file"));};
  sc.onload=function(){try{window.YaneuraOu_HalfKP({locateFile:function(p){return p;}}).then(function(m){m.addMessageListener(function(l){yoLine(YO,l);});res(m);},rej);}catch(e){rej(e);}};
  document.head.appendChild(sc);
});}
YO.opts=function(){return ["Threads value "+Math.max(1,Math.min(4,(navigator.hardwareConcurrency||2)-1)),"USI_Hash value 64","NetworkDelay value 0","NetworkDelay2 value 0"];};
// つようら王: 1 つの糸なので、読みはじめると "stop" を受け取れない。共有の旗を立てて止める (tsuyoura/worker.js)。
// 旗が使えない端末では止められないので、候補手の読みを 3 秒で切り上げる ("go infinite" は二度と返ってこないので使わない)
function tyBoot(){return new Promise(function(res,rej){
  var f=null,w=new Worker("tsuyoura/worker.js"),up=false;
  try{if(window.crossOriginIsolated)f=new Int32Array(new SharedArrayBuffer(4));}catch(e){}
  function bad(e){w.terminate();if(up)yoDead(TY);else rej(e);}
  w.onerror=function(e){bad(new Error(e.message||"worker"));};
  w.onmessage=function(e){var d=e.data;
    if(typeof d==="string")yoLine(TY,d);
    else if(d.type==="error")bad(new Error(d.message));
    else if(d.type==="ready"){up=true;res({anaGo:"go movetime "+(d.canStop?ANA_MS+5000:3000),postMessage:function(c){
      if(c==="stop"){if(f)Atomics.store(f,0,1);return;}
      if(f&&c.indexOf("go ")===0)Atomics.store(f,0,0);
      w.postMessage(c);}});}
  };
  w.postMessage({type:"init",stop:f});
});}
TY.opts=function(){return ["USI_Hash value 16","EvalDir value /eval","BookFile value no_book","NetworkDelay value 0","NetworkDelay2 value 0"];}; // 16MB は、使う人の iPhone で 1 局通して試した値
// 動いている途中でエンジンが止まった (メモリ不足など): 待っている物を null で返し、内蔵AI に代わる
function yoDead(y){y.mod=y.loading=null;y.failed=true;y.searching=0;y.ana.on=y.ana.recv=false;y.ana.wait=null;clearTimeout(y.ana.timer);y.q=Promise.resolve();var a=y.waiters;y.waiters=[];a.forEach(function(w){w.res(null);});}
function yoLoad(y){
  if(y.mod)return Promise.resolve();
  if(y.loading)return y.loading;
  y.loading=new Promise(function(res,rej){
    var tm=setTimeout(function(){rej(new Error("timeout"));},240000); // 水匠5 入りは 62MB あり、はじめて開くときは読み込みに時間がかかる
    y.boot().then(function(m){
      y.mod=m;var w=yoWait(y,"usiok");yoSend(y,"usi");return w;
    }).then(function(l){
      if(l==null)throw new Error("dead");
      y.opts().forEach(function(o){yoSend(y,"setoption name "+o);});
      var w=yoWait(y,"readyok");yoSend(y,"isready");return w;
    }).then(function(l){clearTimeout(tm);if(l==null)rej(new Error("dead"));else res();},function(e){clearTimeout(tm);rej(e);});
  });
  y.loading.catch(function(){y.failed=true;y.loading=null;});
  return y.loading;
}
function moveFromUsi(u){var L=S.legalMoves(true);for(var i=0;i<L.length;i++)if(usi(L[i])===u)return L[i];return 0;}
function yoScore(inf){return inf.kind==="cp"?inf.v:(inf.v>=0?30000-inf.v:-30000-inf.v);}
// ふりかえり用: 好きな局面を ms だけ読む → {ev: 手番の側から見た評価, pv, best (USI)}。alive() が false なら読まずに null
// only を渡すと、その手 (USI の並び) の中だけで読む
function yoRead(y,pos,ms,alive,only){return yoQ(y,function(){return anaHalt(y).then(function(){
  if(!alive())return null;
  if(!y.mod)throw new Error("dead");
  yoSend(y,"setoption name MultiPV value 1");y.info=y.full=null;y.searching++;
  var w=yoWait(y,"bestmove");yoSend(y,pos);yoSend(y,"go movetime "+ms+(only?" searchmoves "+only.join(" "):""));
  return w.then(function(l){if(l==null)throw new Error("dead");y.searching--;if(!alive())return null;
    var b=l.split(/\s+/)[1],mv=/^(resign|win|none)$/.test(b)?null:b,inf=y.full&&(!mv||y.full.pv[0]===mv)?y.full:y.info;
    return {ev:inf?yoScore(inf):b==="win"?30000:b==="resign"?-30000:0,pv:inf&&inf.pv.length&&(!mv||inf.pv[0]===mv)?inf.pv:mv?[mv]:[],best:mv,depth:inf?inf.depth:0};});
});});}
// エンジンが使えない端末では、内蔵AI で読む (手順は最善手 1 つだけ)
function readPos(start,moves,ms,alive){
  var y=engNow();if(strong()&&yoUsable(y))return yoLoad(y).then(function(){rvPanel();return yoRead(y,(start?"position sfen "+start:"position startpos")+(moves.length?" moves "+moves.map(usi).join(" "):""),ms,alive);}).catch(function(){return alive()?readLocal(start,moves,ms,alive):null;});
  return readLocal(start,moves,ms,alive);
}
function readLocal(start,moves,ms,alive){return tsWork("think",start,moves,ms).then(function(r){return alive()?{ev:r.score,pv:r.move?[usi(r.move)]:[],best:r.move?usi(r.move):null,depth:r.depth||0}:null;});}
function yoThink(y,time,cb){
  var id=reqId,pos=posCmd(curKey());
  yoQ(y,function(){return anaHalt(y).then(function(){
  if(id!==reqId)return;
  if(!y.mod){engOut(y);askEngine(time,cb);return;}
  yoSend(y,"setoption name MultiPV value 1");
  y.info=null;y.searching++;
  var w=yoWait(y,"bestmove");yoSend(y,pos);yoSend(y,"go movetime "+time);
  return w.then(function(l){
    if(l==null){if(id===reqId){engOut(y);askEngine(time,cb);}return;}
    y.searching--;if(id!==reqId)return;
    var inf=y.info||{depth:0,kind:"cp",v:0},r={pv:inf.pv||[],depth:inf.depth,score:yoScore(inf)},b=l.split(/\s+/)[1];
    if(inf.kind==="mate")r.mate=inf.v>0?inf.v:0;
    if(b==="resign"){r.move=0;r.resign=true;}
    else if(b==="win"){r.move=0;r.win=true;}
    else{r.move=moveFromUsi(b);if(!r.move){r.resign=true;}}
    cb(r);
  });
  });});
}
// あいての名前。やねうら王は評価関数の名前「水匠」「つようら王」で呼ぶ (使う人に頼まれた)
function aiName(){return strong()?engNow().name:"ふつうのAI";}
// エンジンが使えなかったので、この対局は内蔵AI に代わる
function engOut(y){st.eng=1;save();toast(y===TY?"つようら王を動かせないため、内蔵AI で指します":"この端末では水匠が使えないため、内蔵AI で指します");$("aiSide").textContent=sideLabel(st.player^1);$("aiName").textContent=aiName();}
function engineName(){return aiName();}

// ---------- board build ----------
function flip(){return st.player===1;}
function build(){
  boardEl.innerHTML="";cells=[];
  for(var i=0;i<81;i++){var d=document.createElement("div");d.className="cell";d.dataset.i=i;boardEl.appendChild(d);cells.push(d);}
  [[3,3],[3,6],[6,3],[6,6]].forEach(function(p){var s=document.createElement("div");s.className="star";s.style.left=(p[0]/9*100)+"%";s.style.top=(p[1]/9*100)+"%";boardEl.appendChild(s);});
  var fh="",rh="";for(var i=0;i<9;i++){fh+="<div>"+ZEN[flip()?i+1:9-i]+"</div>";rh+="<div>"+KAN[flip()?9-i:i+1]+"</div>";}
  $("files").innerHTML=fh;$("ranks").innerHTML=rh;
  var w=boardEl.getBoundingClientRect().width;boardEl.style.setProperty("--cell",(w/9)+"px");
}
function cellSq(i){var r=Math.floor(i/9),c=i%9;if(flip()){r=8-r;c=8-c;}return S.SQ(r,c);}
function sqCell(s){var r=S.ROW[s],c=S.COL[s];if(flip()){r=8-r;c=8-c;}return r*9+c;}
function komaHTML(p,mine){
  var t=p&15,nm=NAME[t];if(t===8)nm=(p>16?1:0)===st.player?"玉":"王";
  var cls="koma"+(mine?"":" up")+(t>8?" pro":"");
  return '<div class="'+cls+'"><span>'+nm+'</span></div>';
}
function render(movedSq){
  var g=skShown(); // 戦型の練習: つぎに指す手 (光らせる)
  var hist=PV?st.moves.concat(PV.ms.slice(0,PV.step)):st.moves,last=hist.length?hist[hist.length-1]:0;
  // 動かした跡の色: あなたが動かしたら青、AI なら赤 (使う人に頼まれた。黄色は盤と似て見えにくい)
  boardEl.classList.toggle("mv-me",!!last&&(S.side^1)===st.player);boardEl.classList.toggle("mv-ai",!!last&&(S.side^1)!==st.player);
  for(var i=0;i<81;i++){
    var s=cellSq(i),p=S.board[s],c=cells[i],cl="cell";
    if(last&&mTo(last)===s)cl+=" last";
    if(last&&!mDrop(last)&&mFrom(last)===s)cl+=" from";
    if(sel&&sel.sq===s)cl+=" sel";
    if(hintM&&(mTo(hintM)===s||(!mDrop(hintM)&&mFrom(hintM)===s)))cl+=" hint";
    if(g&&mTo(g)===s)cl+=" skto";else if(g&&!mDrop(g)&&mFrom(g)===s)cl+=" skfr";
    if(dests.indexOf(s)>=0){cl+=" dest";if(p)cl+=" cap";}
    if(movedSq===s)cl+=" moved";
    if(st.over&&st.over.winner>=0&&/詰み/.test(st.over.reason)&&p&&(p&15)===8&&(p>16?1:0)===(st.over.winner^1))cl+=" mated";
    c.className=cl;
    c.innerHTML=p?komaHTML(p,(p>16?1:0)===st.player):"";
  }
  renderHand($("handBot"),st.player,true);renderHand($("handTop"),st.player^1,false);
  $("youSide").textContent=st.tsume?"攻め方 ▲":sideLabel(st.player);$("aiSide").textContent=st.tsume?"玉方 △":sideLabel(st.player^1);var nm=RV&&RV.src.names||(KI.on?KI.G.names:null);$("aiName").textContent=nm?nm[st.player^1]||"あいて":aiName();$("youName").textContent=nm?nm[st.player]||"自分":"あなた";
  document.querySelector(".face.you").textContent=sideLabel(st.player)[0];document.querySelector(".face.oni").textContent=sideLabel(st.player^1)[0];
  // 手番の側の札を光らせる (どちらの番か分かりにくいと言われた)
  var mt=!st.over&&S.side===st.player,at=!st.over&&!mt;$("botBar").classList.toggle("turn",mt);$("topBar").classList.toggle("turn",at);
  $("bUndo").disabled=st.moves.length===0;
  if(!st.over||ED.on)$("endBar").hidden=true;
  $("bResign").querySelector(".lb").textContent=st.tsume?"メニュー":st.over?"もう一局":st.sk?"おわる":"投了";$("bResign").classList.toggle("again",!!st.over||!!st.tsume);document.querySelector(".ctrl").classList.toggle("tk",tkOn());$("bUndo").hidden=!!st.clk;document.querySelector(".ctrl").classList.toggle("ts",!!st.tsume); // 詰将棋では まった を大きく (2026-12 使う人に頼まれた) // 終わったあとは新しく始める入口にする
}
function renderHand(el,c,mine){
  var h=S.hand[c],html="";
  for(var t=7;t>=1;t--){if(!h[t])continue;
    var s=(mine||KI.on)&&c===S.side&&sel&&sel.drop===t?" sel":"";if(mine&&c===S.side){var g=skShown();if(g&&mDrop(g)===t)s+=" skfr";}
    html+='<div class="hk'+s+'" data-t="'+t+'">'+komaHTML(t+(c?16:0),mine)+(h[t]>1?'<div class="cnt">'+h[t]+'</div>':'')+'</div>';}
  el.innerHTML=html;
}
function sideLabel(c){return sideOf(c,st.tsume?null:st.start)+(c?" △":" ▲");}
function setStatus(html){$("status").innerHTML=html;}
function toast(t){var e=$("toast");e.textContent=t;e.classList.add("on");clearTimeout(toast.tm);toast.tm=setTimeout(function(){e.classList.remove("on");},1600);}

// ---------- game flow ----------
function save(){if(st.tsume||st.sk||ED.on||RV||KI.on)return; // 戦型の練習も残さない (指しかけの対局を上書きしないため)。 詰将棋は保存しない (指しかけの対局を上書きしないため)
  try{localStorage.setItem("onishogi",JSON.stringify({evals:st.evals,player:st.player,level:st.level,eng:st.eng,moves:st.moves,kif:st.kif,over:st.over,start:st.start||undefined,clk:st.clk||undefined}));}catch(e){}}
function load(){try{return JSON.parse(localStorage.getItem("onishogi")||"null");}catch(e){return null;}}
function myTurn(){return !st.over&&S.side===st.player;}
function newGame(player,level,eng,start,tsume,clk,sk){
  ckOff();st.sk=sk||null;edClose();pvClose();cancelEngine();st.start=start||null;st.tsume=tsume||null;TS.reveal=false;ANA.key=null;ANA.lines=[];ANA.depth=0;TS.none=null;TS.wait=null;TS.tok++;TS.moreOn=false; // 前の問題の読みを残さない (手順の鍵は手数だけなので、どの問題も始めは同じ鍵になる)
  posReset();st.recId=null;st.evals=[];st.player=player;st.level=level;st.eng=eng;st.moves=[];st.kif=[];st.over=null;st.busy=false;st.clk=clk||null;
  sel=null;dests=[];hintM=0;lastResult=null;$("info").textContent="";studyReset();
  if(st.clk)ckCard("start");
  build();afterMove(0,true);
}
function resume(g){
  ckOff();st.sk=null;edClose();pvClose();cancelEngine();ANA.key=null;ANA.lines=[];ANA.depth=0;TS.none=null;TS.wait=null;TS.tok++;TS.moreOn=false;st.start=g.start||null;st.tsume=null;st.recId=null;posReset();st.player=g.player;st.level=g.level;st.eng=useEng(g.eng);st.moves=[];st.kif=[];st.over=null;st.busy=false;
  sel=null;dests=[];hintM=0;studyReset();st.evals=Array.isArray(g.evals)?g.evals:[];
  for(var i=0;i<g.moves.length;i++){st.kif.push(kifMove(g.moves[i]));S.play(g.moves[i]);st.moves.push(g.moves[i]);}
  if(g.kif&&g.kif.length>=st.kif.length)st.kif=g.kif.slice();st.over=g.over||null;st.clk=Taikai.load(g.clk);if(tkOn()){ckCard("pause");if(strong())yoLoad(engNow()).catch(function(){});}build();afterMove(0,true);
}
function doMove(m){
  if(tkOn()&&ckTick())return; // 指す直前に時間が切れていた
  if(myTurn()&&strong())studySnap(m);if(st.sk&&myTurn())skBefore(m);anaStop();
  st.kif.push(kifMove(m));S.play(m);st.moves.push(m);if(st.clk)Taikai.moved(st.clk);
  sel=null;dests=[];hintM=0;
  pachi(!mDrop(m));
  afterMove(mTo(m));
}
function afterMove(movedSq,quiet){
  legal=S.legalMoves(true);
  if(!st.over){
    if(legal.length===0)st.over={winner:S.side^1,reason:"詰み"};
    else{var rs=S.repetitionStatus();
      if(rs){if(rs.draw)st.over={winner:-1,reason:"千日手"};else st.over={winner:rs.loser^1,reason:"連続王手の千日手"};}}
  }
  // 詰将棋: 攻め方は王手になる手だけ指せる。王手が 1 つも無ければ、詰ませられなかった
  if(st.tsume&&!st.over&&myTurn()){legal=legal.filter(givesCheck);if(!legal.length)st.over={winner:1,reason:"王手がかけられない"};}
  render(movedSq);
  save();
  var lastTxt=st.kif.length?((S.side^(st.kif.length>st.moves.length?1:0)?"▲":"△")+st.kif[st.kif.length-1].replace(/\(.*\)/,"")):"";
  // 終わったら: 札で盤を隠さない。最後の手と詰んだ玉を盤に残し、盤の下に結果の帯 (#endBar) を出す。札は「結果を見る」で開く
  // (前は 0.6 秒後に札が盤をおおい、最後の手が見えないまま「負け」と出て、余韻がないと言われた)
  if(st.tsume&&st.over&&!st.over.am)amCheck();
  qzButtons();
  if(st.over){ckWake(false);qzMark();anaStop();renderStudy();setStatus((lastTxt?"<b>"+lastTxt+"</b> ":"")+"まで "+st.moves.length+"手");endBar();if(!quiet&&!amWait()){var e0=endInfo();setTimeout(function(){gong(e0.win);},350);}return;}
  if(st.sk){skAfter(lastTxt);return;}
  if(myTurn()){setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+((!tkOn()&&study.grade)||(st.tsume?"王手をかけて、玉を詰ませてください":"あなたの番です")));anaStart();renderStudy();}
  else if(CK.card){CK.wait=function(){aiTurn(lastTxt);};renderStudy();setStatus(lastTxt?"<b>"+lastTxt+"</b>":"");} // 大会モード: 「おねがいします」「つづける」を押すまで、水匠も指さない
  else aiTurn(lastTxt);
}
function aiTurn(lastTxt){
  st.busy=true;renderStudy();
  setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+aiName()+'が考え中 <span class="think"><i></i><i></i><i></i></span>');
  var y=engNow();
  if(strong()&&!y.mod&&!st.tsume){
    setStatus(y.name+'を起こしています (はじめてのときは '+y.mb+'MB ほど読み込みます) <span class="think"><i></i><i></i><i></i></span>');
    var k0=curKey(),same=function(){return st.busy&&engNow()===y&&strong()&&!st.over&&!myTurn()&&curKey()===k0;}; // 待っているあいだに、まった・別の対局をしていないか
    yoLoad(y).then(function(){if(same())aiTurn(lastTxt);},function(){if(same()){engOut(y);aiTurn(lastTxt);}});
    return;
  }
  var bm=st.eng===1&&!st.tsume?bookMove():null;
  if(bm){setTimeout(function(){if(st.busy&&!myTurn()&&!st.over){st.busy=false;$("info").textContent=tkOn()?"":bm.n?"定跡("+bm.n+")":"定跡";study.prev=null;study.expect=null;study.grade="";study.read="";renderStudy(null);doMove(bm.m);}},700);return;}
  var t0=Date.now();
  (st.tsume?tsDefend:askEngine)(st.tsume?2000:st.sk?Math.min(AI_MS,SK_MS):st.clk?Taikai.think(st.clk,S.side,AI_MS):AI_MS,function(r){
    var wait=Math.max(0,500-(Date.now()-t0));
    setTimeout(function(){
      st.busy=false;if(st.over||myTurn())return;
      if(r.win){st.over={winner:st.player^1,reason:"入玉宣言"};afterMove(null);return;}
      if(st.tsume&&r.mated){st.over={winner:st.player,reason:"詰み (無駄合いしか無い)"};afterMove(null);return;} // 無駄合いは数えない決まり
      if(st.tsume&&!r.move){r.move=legal[0];r.resign=false;} // 詰将棋の玉方は投了しない (詰むまで逃げる)
      if(!r.move&&r.resign){st.over={winner:st.player,reason:"投了"};st.kif.push("投了");afterMove(null);return;}
      if(!r.move){st.over={winner:st.player,reason:"詰み"};afterMove(null);return;}
      lastResult=r;showInfo(r);var sev=studyBeforeAiMove(r);renderStudy(sev);
      if(!st.tsume){
      if(strong()&&r.score<=-29000){st.over={winner:st.player,reason:"投了"};st.kif.push("投了");afterMove(null);return;}
      if(st.eng===1&&r.score<-9000&&st.moves.length>40){st.over={winner:st.player,reason:"投了"};st.kif.push("投了");afterMove(null);return;}
      if(r.score<=-29000){st.over={winner:st.player,reason:"投了"};st.kif.push("投了");afterMove(null);return;}
      }
      doMove(r.move);studyAfterAiMove(r);
    },wait);
  });
}
// 詰将棋の玉方: 王手だけで攻められたとき、いちばん長く逃げる受け (詰まない受けがあればそれ)
function tsDefend(time,cb){
  var key=curKey();tsWork("defend",st.start,st.moves,time).then(function(r){if(curKey()!==key)return;
    var pv=r.move?usiLine(st.start,st.moves,[r.move].concat(r.pv)):[];
    // 読み切れなくても、問題の手数 (n) で詰むはずの残りの手数まで「詰みなし」と分かっていれば、その手では最短で詰まない
    var n=st.tsume&&st.tsume.n,left=n?n-st.moves.length:0,noShort=r.timeout&&n&&left>0&&(r.depth||0)>=left;
    cb({move:r.move,mated:!!r.mated,tsTimeout:!!r.timeout&&!noShort,pv:pv,depth:r.plies,score:r.plies?-(30000-r.plies):0});});
}
function showInfo(r){
  if(tkOn()){$("info").textContent="";return;}
  if(r.mate)$("info").textContent=aiName()+"「"+r.mate+"手で詰みが見えた」";
  else if(strong())$("info").textContent=""; // 評価と読みの深さは研究パネルの上に出す (「あなたから見て」の字はノイズと言われた)
  else if(r.score>=29000)$("info").textContent=aiName()+"「詰みが見えた」";
  else{var s=-r.score;$("info").textContent="読み "+r.depth+"手 ・ 評価 "+(s>0?"+":"")+s;}
}
// 終わった局面を最後の点に足す (勝ち 100% / 負け 0% / 引き分け 50%)
function finalEvals(){var o=st.over,a=st.evals.filter(function(e){return e.p<st.moves.length;});if(o)a.push({p:st.moves.length,ev:o.winner===-1?0:o.winner===st.player?9999:-9999});return a;}
// 終わったときの見出しと説明 (結果の帯と札で同じものを出す)
function endInfo(){
  var o=st.over,w=o.winner;
  if(st.tsume){var n=st.tsume.n,k=st.moves.length,win=w===0;
    var a=win&&o.am,pc=a&&a.t; // 駒が余った詰み (amCheck)。pc: 余った駒の名前
    if(a&&a.r==="wait")return {win:false,amari:true,t:"詰み",p:"持ち駒の"+pc+"が余りました ・ たしかめています"};
    if(a&&a.r==="ng")return {win:false,amari:true,t:"駒が余りました",p:k+"手で詰みましたが、"+pc+"が残りました。使い切る手順があります ・ まった"+(a.back>1?a.back+"回":"")+"で戻せます"};
    return {win:win,wrap:!!a,t:win?"詰み!":"詰みませんでした",p:win?k+"手で詰ませました"+(n?(k<=n?" ・ 最短の手数です":" ・ 最短は "+n+"手"):"")+(a?" ・ "+(a.r==="flaw"?"この問題は、正しく解いても"+pc+"が余ります":a.r==="ok"?"玉方の受けで"+pc+"が余りました (詰め方は合っています)":pc+"が余りました (使い切る詰め方があるかは読み切れませんでした)"):""):o.reason+" ・ まったで戻してやり直せます"};}
  return {win:w===st.player,draw:w===-1,t:w===-1?"引き分け":w===st.player?"勝ち!":"負け…",p:st.moves.length+"手 "+o.reason+(w===-1?"":w===st.player?" ・ "+aiName()+"に勝ちました":" ・ "+aiName()+"の勝ち")};
}
function endBar(){var e=endInfo();$("ebT").textContent=e.t;$("ebP").textContent=e.p;var b=$("endBar");b.className=(e.win?"win":e.draw?"draw":e.amari?"amari":"lose")+(e.wrap||e.amari?" wrap":"");b.hidden=false;}
// ---- 駒余り (2027-01「持ち駒は無くすというルールが反映されていないかも」と言われた) ----
// 詰め上がりで持ち駒が余ったら、解いた人の手のせいか (ほかに使い切る詰め方があったか) を裏の糸で見る (core.js の tsumeJudge)。
// st.over.am = {t: 余った駒, r: wait 見ている / ng ほかに使い切る詰め方があった (解けたことにしない) / flaw 問題そのものが余る / ok 玉方の受けで余った / unk 読み切れない, back: まったの回数}
// ng のほかは、正しく解いた人に「ちがう」と言わないよう、解けたことにする
function handNames(h){var s="";for(var t=7;t>=1;t--)if(h[t])s+=Tsume.NAME[t]+(h[t]>1?h[t]:"");return s;}
function amWait(){return !!(st.over&&st.over.am&&st.over.am.r==="wait");}
function amOk(){return !(st.over&&st.over.am&&(st.over.am.r==="wait"||st.over.am.r==="ng"));}
function amCheck(){
  var o=st.over,t=o.winner===0?handNames(S.hand[0]):"";if(!t)return;
  o.am={t:t,r:"wait",back:1};var n=st.moves.length;
  tsWork("judge",st.start,st.moves,TS_JUDGE).then(function(j){
    if(st.over!==o||!st.tsume)return; // まった・別の問題
    o.am.r=j.fault===true?"ng":j.fault===false?(j.flaw?"flaw":"ok"):"unk";if(j.fault===true)o.am.back=Math.floor((n-1-j.at)/2)+1;
    qzMark();qzButtons();endBar();var e=endInfo();gong(e.win);if($("endOv").classList.contains("on"))showEnd();});
}
function showEnd(){
  var e=endInfo();
  $("bAgain").textContent=st.tsume?"もう一度とく":"もう一局";$("bEndMenu").hidden=!st.tsume;
  $("endT").textContent=e.t;$("endT").style.color=e.win?"#c8372d":"#2a2018";$("endP").textContent=e.p;
  var b=$("bSave");b.disabled=false;b.textContent="棋譜を保存する";$("saveQ").textContent=st.tsume?"この手順を棋譜に保存しますか?":"この対局の棋譜を保存しますか?";
  $("endGraph").innerHTML=st.tsume?"":evalGraph(finalEvals(),st.moves.length);
  $("bEndFork").hidden=!forkSrc();
  $("endOv").classList.add("on");
}
$("bEndOpen").onclick=function(){ac();showEnd();};

// ---------- input ----------
function movesFrom(s){return legal.filter(function(m){return !mDrop(m)&&mFrom(m)===s;});}
function movesDrop(t){return legal.filter(function(m){return mDrop(m)===t;});}
function clearSel(){sel=null;dests=[];render();}
boardEl.addEventListener("click",function(e){
  ac();if(PV){pvGo(PV.step+1);return;} // 再生中は盤を押すと 1 手すすむ
  if(KI.on){var ck=e.target.closest(".cell");if(ck)kiCell(+ck.dataset.i);return;} // 棋譜を入れる
  if(ED.on){var c0=e.target.closest(".cell");if(c0)edTap(+c0.dataset.i);return;} // 盤面づくり
  var c=e.target.closest(".cell");if(!c||!myTurn()||st.busy)return;
  var s=cellSq(+c.dataset.i),p=S.board[s],mine=p&&(p>16?1:0)===st.player;
  if(sel&&dests.indexOf(s)>=0){
    var cand=(sel.drop?movesDrop(sel.drop):movesFrom(sel.sq)).filter(function(m){return mTo(m)===s;});
    if(cand.length===1){doMove(cand[0]);}
    else askPromote(cand);
    return;
  }
  if(mine){
    if(sel&&sel.sq===s){clearSel();return;}
    var ms=movesFrom(s);sel={sq:s};dests=ms.map(mTo);hintM=0;render();if(st.tsume&&!ms.length)toast("その駒では王手になりません");return;
  }
  clearSel();
});
function handTap(e){
  if(KI.on){kiHand(e,st.player);return;}
  ac();var h=e.target.closest(".hk");if(ED.on||PV||!h||!myTurn()||st.busy)return;
  var t=+h.dataset.t;if(sel&&sel.drop===t){clearSel();return;}
  sel={drop:t};dests=movesDrop(t).map(mTo);hintM=0;render();if(st.tsume&&!dests.length)toast("その駒を打っても王手になりません");
}
$("handBot").addEventListener("click",handTap);
function askPromote(cand){
  var pro=cand.filter(mPro)[0],non=cand.filter(function(m){return !mPro(m);})[0];
  var p=S.board[mFrom(pro)];
  $("proCard").innerHTML='<button id="pY">'+komaHTML(p+8,true)+'<small>成る</small></button><button id="pN">'+komaHTML(p,true)+'<small>成らない</small></button>';
  $("proOv").classList.add("on");
  $("pY").onclick=function(){$("proOv").classList.remove("on");(KI.on?kiPlay:doMove)(pro);};
  $("pN").onclick=function(){$("proOv").classList.remove("on");(KI.on?kiPlay:doMove)(non);};
}
$("proOv").addEventListener("click",function(e){if(e.target===this){this.classList.remove("on");clearSel();}});

// ---------- 大会モード (2026-12 使う人に頼まれた: 持ち時間の時計つきで、形勢と候補の手は終わるまで出ない。本番と同じように自分だけで考える練習) ----------
// 時計そのものは clock.js。ここは 0.1 秒ごとに進める所と、見せる所。終わったあとは、いつもの結果・グラフ・分かれ目にそのままつながる
// 裏に回す・閉じる → 時計を止め、盤をかくす札 (#ckOv) を出す (盤が見えたままだと、止めて考えられてしまう)
var CK={tm:0,last:0,card:"",wait:null,beep:0,lock:null},TK_KEY="onishogi_taikai";
function tkOn(){return !!st.clk&&!st.over&&!RV&&!KI.on&&!ED.on;}
// 時計が動くのは、あなたの番と、水匠が考えているあいだ (はじめて開いたときの 60MB の読み込みは数えない)
function ckRun(){return tkOn()&&!CK.card&&(myTurn()||(st.busy&&(!strong()||!!engNow().mod)));}
function ckOff(){clearInterval(CK.tm);CK.tm=0;CK.card="";CK.wait=null;st.clk=null;ckWake(false);$("ckOv").classList.remove("on");}
function ckGo(){CK.card="";CK.last=performance.now();$("ckOv").classList.remove("on");clearInterval(CK.tm);if(!tkOn())return;CK.tm=setInterval(ckTick,100);ckWake(true);var f=CK.wait;CK.wait=null;if(f)f();}
// 進める。時間がなくなったら true
function ckTick(){
  var now=performance.now(),dt=Math.min(2000,now-CK.last),c=S.side,ck=st.clk;CK.last=now; // 端末が止まっていた時間は数えない
  if(!tkOn()){clearInterval(CK.tm);CK.tm=0;return false;}
  if(!ckRun())return false;
  var main=ck.t[c]>0;if(Taikai.use(ck,c,dt)){ckOut(c);return true;}
  if(c===st.player){
    if(main&&ck.t[c]<=0)beep(660,.5); // 知らせの字は時計の下 (ckDraw)。下に浮かぶ札 (toast) は時計に重なった
    var v=Taikai.view(ck,c,true);if(v.s!==CK.beep){CK.beep=v.s;if((v.byo||v.low)&&(v.s===10||v.s<=5))beep(v.s<=5?1175:880,.09);}
  }
  ckDraw();return false;
}
function ckOut(c){
  cancelEngine();st.busy=false;["proOv","resignOv"].forEach(function(id){$(id).classList.remove("on");});sel=null;dests=[];
  st.over={winner:c^1,reason:"時間切れ"};st.kif.push("切れ負け");afterMove(null);
}
function beep(f,len){var a=ac();if(!a)return;var t=a.currentTime,o=a.createOscillator(),g=a.createGain();o.type="triangle";o.frequency.value=f;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.3,t+.01);g.gain.setValueAtTime(.3,t+len);g.gain.exponentialRampToValueAtTime(.0001,t+len+.05);o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+len+.08);}
// 研究パネルの場所に、時計を 2 つ
function ckPanel(el){
  if(!el.classList.contains("tk")||!$("ckMe")){
    el.className="tk";el.hidden=false;var f=function(id,c,n){return '<div class="ck '+c+'" id="'+id+'"><em>'+n+'</em><b></b><small></small></div>';};
    el.innerHTML='<div class="ck-row">'+f("ckMe","me","あなた")+f("ckAi","ai",aiName())+'</div><div class="ck-note" id="ckNote"></div>';
  }
  ckDraw();
}
function ckDraw(){
  if(!tkOn()||!$("ckMe"))return;var ck=st.clk,p=Taikai.plan(ck.id),n=$("ckNote"),nb=ck.t[st.player]<=0&&p.b>0;
  if(n.classList.contains("byo")!==nb||!n.textContent){n.classList.toggle("byo",nb);n.textContent=nb?"持ち時間がなくなりました ・ 1手"+p.b+"秒までに指します":"形勢と候補の手は、対局が終わると見られます";}
  [["ckMe",st.player],["ckAi",st.player^1]].forEach(function(x){
    var e=$(x[0]),v=Taikai.view(ck,x[1],S.side===x[1]),on=S.side===x[1],cl="ck "+(x[0]==="ckMe"?"me":"ai")+(on?" on":"")+(v.byo?" byo":"")+(on&&v.low?" low":""),t=v.byo?"秒読み ・ 1手"+p.b+"秒":p.b?"切れたら 1手"+p.b+"秒":"切れたら負け";
    if(e.className!==cl)e.className=cl;if(e.children[1].textContent!==v.text)e.children[1].textContent=v.text;if(e.children[2].textContent!==t)e.children[2].textContent=t;
  });
}
// はじまる前と、止まっているときの札。盤は見えない
function ckCard(kind){
  CK.card=kind;var hd=hdName(st.start),me=sideOf(st.player,st.start),a=kind==="start";
  $("ckT").textContent=a?"大会モード":"時計を止めています";
  $("ckP").innerHTML=a?"<b>"+(hd?hd+" ・ "+aiName()+"から指します":(pick.side===2?"ふりごまの結果、":"")+"あなたは"+me+"です")+"</b>持ち時間 "+Taikai.label(st.clk.id)
    :"<b>あなたの残り "+Taikai.view(st.clk,st.player,false).text.replace(/^(\d+)$/,"1手$1秒")+"</b>盤は、つづけると見えます";
  $("ckGo").textContent=a?"おねがいします":"つづける";$("ckOv").classList.add("on");
}
$("ckGo").onclick=function(){ac();ckGo();};
function ckHide(){if(!tkOn()||CK.card)return;ckTick();if(!tkOn())return;Taikai.moved(st.clk);ckCard("pause");ckWake(false);save();} // 秒読みの途中なら、その手は数え直し
document.addEventListener("visibilitychange",function(){if(document.hidden)ckHide();});
window.addEventListener("pagehide",ckHide);
// 長く考えても画面が消えないように
function ckWake(on){try{
  if(!on){if(CK.lock){CK.lock.release();CK.lock=null;}return;}
  if(navigator.wakeLock&&!CK.lock)navigator.wakeLock.request("screen").then(function(w){if(tkOn()&&!CK.card&&!CK.lock)CK.lock=w;else w.release();},function(){});
}catch(e){}}
// 持ち時間をえらぶ札
var tkId=Taikai.PLANS[0].id;try{if(Taikai.plan(localStorage.getItem(TK_KEY)))tkId=localStorage.getItem(TK_KEY);}catch(e){}
function tkMark(){$("tkList").innerHTML=Taikai.PLANS.map(function(p){return '<button data-id="'+p.id+'"'+(p.id===tkId?' class="on"':'')+'><b>'+p.name+'</b><span>'+p.sub+'<small>'+p.ex+'</small></span></button>';}).join("");}
$("bTaikai").onclick=function(){ac();if(pick.side===3&&!pick.hd){hdOpen();return;}tkMark();$("tkOv").classList.add("on");};
$("tkList").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;tkId=b.dataset.id;tkMark();});
$("tkClose").onclick=function(){$("tkOv").classList.remove("on");};
$("tkStart").onclick=function(){ac();try{localStorage.setItem(TK_KEY,tkId);}catch(e){}startGame(Taikai.make(tkId));};
window.__app.clock=function(o){if(o&&st.clk){if(o.t)st.clk.t=o.t.slice();if(o.u!=null)st.clk.u=o.u;}return st.clk?{id:st.clk.id,t:st.clk.t.slice(),u:st.clk.u,run:ckRun(),card:CK.card,busy:st.busy}:null;}; // テスト用

// ---------- 戦型の練習 (2026-12 使う人に頼まれた「やりたい戦型を選んで、どこに打てばいいのかを教えてほしい」) ----------
// 手順の表と計算は senkei.js。ここは対局 (st.sk) の中での出しかた: つぎに指すマスを盤で光らせ、ねらいを盤の下に出す
// 手順の中にいるあいだは手順の手。相手 (か自分) が手順から外れたら、形を作る残りの手を水匠に読ませ、形勢を損ねなければその手、損ねるなら水匠の最善手を案内する (skGuide)
// st.sk = {C (手順の表), li (いまの手順), free (相手が自由に指す), g (案内 {m, t: ねらい, by}), off ("" / opp / me: 手順から外れた), stop ("" / miss: お手本とちがう手 / fin: できあがり), miss, hit}
var SK_KEY="onishogi_senkei",SK_MS=1500,SK_READ=700,SK_LOSS=120,SK_MAX=60,SK_WAIT=650; // SK_LOSS: 形を作る手を出してよい損 (評価)。SK_MAX: この手数を過ぎたら序盤は終わり
var SKP={last:null,hide:false,done:{}};try{var sk0=JSON.parse(localStorage.getItem(SK_KEY)||"null");if(sk0){SKP.last=sk0.last&&Senkei.get(sk0.last.id)?sk0.last:null;SKP.hide=!!sk0.hide;SKP.done=sk0.done||{};}}catch(e){}
function skSave(){try{localStorage.setItem(SK_KEY,JSON.stringify(SKP));}catch(e){}}
function skDone(id,side){return SKP.done[id+side]||{n:0,l:[]};}
function skKoma(m){return Senkei.PN[mDrop(m)||S.board[mFrom(m)]&15]||"";}
function skShown(){var k=st.sk;return k&&k.g&&!st.over&&!PV&&!k.stop&&!SKP.hide&&myTurn()?k.g.m:0;}
function skLegal(u){for(var i=0;i<legal.length;i++)if(usi(legal[i])===u)return legal[i];return 0;}
function skStart(id,side,free){
  var C=Senkei.compile(S,id,side),d=skDone(id,side),n=C.lines.length,li=d.n%n;
  for(var i=0;i<n;i++)if(d.l.indexOf(C.lines[i].key)<0){li=i;break;} // まだ組んでいない形から
  SKP.last={id:id,side:side,free:free};skSave();
  ["startOv","skOv"].forEach(function(x){$(x).classList.remove("on");});
  var eng=useEng(pick.eng);if(eng!==1)yoLoad(engOf(eng)).then(function(){renderStudy();},function(){});
  newGame(side,1,eng,null,null,null,{C:C,li:li,free:!!free,g:null,off:"",stop:"",miss:null,hit:false});
}
// 指す直前: お手本の手か、手順のほかの手か (指したあとの局面が手順の表にあるか)、ちがう手かを見る。手順から外れたあとは止めない
function skBefore(m){
  var k=st.sk,g=k.g;k.hit=false;k.miss=null;
  if(k.off||!g||g.m===m){k.hit=!!g&&g.m===m;return;}
  S.play(m);var in_=!!Senkei.book(k.C,S,k.li);S.undo();if(in_){k.hit=true;return;}
  k.miss={form:Senkei.pending(k.C,S,k.li).us.indexOf(usi(m))>=0,t:pvText([usi(m)],1)[0],g:pvText([usi(g.m)],1)[0],aim:g.t,rank:study.rank,loss:study.candLoss};k.stop="miss";
}
function skAfter(lastTxt){
  var k=st.sk,L=k.C.lines[k.li],b;k.g=null;
  if(myTurn()){
    b=Senkei.book(k.C,S,k.li);
    if(b&&b.u){
      k.off="";if(b.line!==k.li)k.li=b.line;
      var m=skLegal(b.u);k.g={m:m,by:"book",t:Senkei.aim(k.C.id,k.C.side,b.u,skKoma(m))};
      setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+"あなたの番です");anaStart();render(st.moves.length?mTo(st.moves[st.moves.length-1]):null);renderStudy();return;
    }
    if(!k.off)k.off="opp";
    if(Senkei.pending(k.C,S,k.li).left===0||st.moves.length>=SK_MAX){skFinish(lastTxt);return;}
    setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+(study.grade||"あなたの番です"));renderStudy();skGuide();return;
  }
  if(k.stop==="miss"){setStatus("<b>"+k.miss.t+"</b>　お手本とちがう手です");renderStudy();return;}
  b=Senkei.book(k.C,S,k.li);
  if(!k.off&&!b)k.off="me";
  if(b&&b.u&&b.line!==k.li){k.li=b.line;L=k.C.lines[k.li];}
  if(b?!!b.end||b.ply>L.last:Senkei.pending(k.C,S,k.li).left===0){skFinish(lastTxt);return;}
  if(b&&b.u&&!(k.free&&st.moves.length>=L.fix)){ // 相手も手順どおりに指す
    k.off="";st.busy=true;study.grade="";renderStudy();setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+(k.hit&&SKP.hide?"正解":"")+"");
    var key=curKey();setTimeout(function(){if(st.sk!==k||!st.busy||st.over||myTurn()||curKey()!==key)return;st.busy=false;study.prev=null;study.expect=null;doMove(moveFromUsi(b.u));},SK_WAIT);return;
  }
  aiTurn(lastTxt);
}
// 手順から外れたとき: まずいちばんいい手を読み、形を作る残りの手も読んで、損が SK_LOSS までなら形の手を出す
function skGuide(){
  var k=st.sk,key=curKey(),ps=Senkei.pending(k.C,S,k.li).us.slice(0,4),alive=function(){return st.sk===k&&!st.over&&!k.stop&&myTurn()&&curKey()===key;};
  function put(u,by){
    var m=u&&skLegal(u);if(!alive())return;
    k.g=m?{m:m,by:by,t:by==="plan"?skAim(u,m):"形はひと休み。いまはこの手が大事です"}:null;
    if(!m){skFinish("");return;}
    if(!PV){if(!sel)render(st.moves.length?mTo(st.moves[st.moves.length-1]):null);renderStudy();}
    anaStart();
  }
  skRead(null,alive).then(function(a){
    if(!a||!alive())return;if(!a.best){put(null);return;}
    if(!ps.length||ps.indexOf(a.best)>=0){put(a.best,ps.length?"plan":"eng");return;}
    skRead(ps,alive).then(function(p){if(!p||!alive())return;if(p.best&&a.ev-p.ev<=SK_LOSS)put(p.best,"plan");else put(a.best,"eng");});
  });
}
function skAim(u,m){ // PV で盤が動いていても困らないよう、駒は手順の表から
  var x=st.sk.C.lines[st.sk.li].plan.filter(function(p){return p.u===u;})[0];return Senkei.aim(st.sk.C.id,st.sk.C.side,u,x?Senkei.PN[x.p]:"")||"形を作る手です";}
// いまの局面を読む。only を渡すと、その手の中だけで
function skRead(only,alive){
  var y=engNow(),ms=only?SK_READ*.7|0:SK_READ,mv=st.moves.slice();
  if(strong()&&yoUsable(y))return yoLoad(y).then(function(){return yoRead(y,posCmd(mv.map(usi).join(" ")),ms,alive,only);}).catch(function(){return alive()?skLocal(mv,only,ms,alive):null;});
  return skLocal(mv,only,ms,alive);
}
function skLocal(mv,only,ms,alive){ // エンジンが使えない端末では内蔵AI。手ごとに、指したあとの局面を読む
  if(!only)return readLocal(null,mv,ms,alive);
  var out=null;return only.reduce(function(q,u){return q.then(function(){if(!alive())return null;return readLocal(null,mv.concat(skLegal(u)),ms/2|0,alive).then(function(r){if(r&&(!out||-r.ev>out.ev))out={ev:-r.ev,best:u,pv:[u]};});});},Promise.resolve()).then(function(){return alive()?out:null;});
}
function skFinish(lastTxt){
  var k=st.sk,L=k.C.lines[k.li],id=k.C.id+k.C.side,d=skDone(k.C.id,k.C.side);
  k.full=!k.off||Senkei.pending(k.C,S,k.li).left===0;k.stop="fin";k.g=null;st.busy=true; // busy: 「つづきを対局」を押すまで、盤を押しても指せない
 
  if(k.full){d={n:d.n+1,l:d.l.indexOf(L.key)<0?d.l.concat(L.key):d.l};SKP.done[id]=d;skSave();setTimeout(function(){if(st.sk===k&&k.stop==="fin")gong(true);},300);}
  render(st.moves.length?mTo(st.moves[st.moves.length-1]):null);setStatus((lastTxt?"<b>"+lastTxt+"</b>　":"")+(k.full?"形ができました":"序盤はここまで"));anaStart();renderStudy();
}
// 盤の下の板
function skPanel(el){
  var k=st.sk,D=Senkei.get(k.C.id),L=k.C.lines[k.li],live=anaLive(),e=live.length?live[0].ev:study.ev,think='<span class="think"><i></i><i></i><i></i></span>',h,sd=k.C.side;
  if(live.length)study.ev=e;
  var pn=Senkei.pending,tot=L.plan.length,did=k.stop==="fin"&&k.full?tot:tot-(k.off?pn(k.C,S,k.li).left:L.plan.filter(function(x){return x.ply>=st.moves.length;}).length);did=Math.max(0,did);
  h='<div class="st-head"><b class="st-form">'+D.name+'</b><span class="st-ev">'+Senkei.say(L.t,sd)+'</span></div>';
  h+='<div class="sk-prog"><i><b style="width:'+Math.round(100*did/tot)+'%"></b></i><span>'+did+' / '+tot+'手</span></div>';
  if(k.stop==="fin"){
    h+='<div class="sk-card fin"><b>'+(k.full?"できあがり!":"序盤はここまで")+'</b><p>'+(k.full?D.name+"の形になりました。":"戦いが始まって、形はここまでです。")+'ここからは自分の力で指してみよう</p></div>';
    h+='<div class="rv-btns"><button class="sk-again">もう一回練習</button><button class="rv-go sk-go">つづきを対局</button></div>';
  }else if(k.stop==="miss"){
    var M=k.miss,good=M.rank>=0&&M.loss!=null&&M.loss<=60;
    h+='<div class="sk-card miss"><small>お手本</small><b>'+M.g+'</b><p>'+M.aim+'</p></div><div class="sk-note">'+(M.form?M.t+"もあとで使う手。いまはお手本が先です":good?aiName()+"の見立てでは、"+M.t+"もいい手です":"もどして、お手本の手を指してみよう")+'</div>';
    h+='<div class="rv-btns"><button class="sk-on">このまま進む</button><button class="rv-go sk-back">1手もどす</button></div>';
  }else{
    var why=k.off==="opp"?"相手が手順とちがう手を指しました":k.off==="me"?"手順とちがう道です":"";
    if(!myTurn())h+='<div class="sk-card wait"><p>'+(k.hit&&SKP.hide?"<b>正解!</b> ":"")+"相手の番です "+think+'</p></div>';
    else if(!k.g)h+='<div class="sk-card wait"><small>'+why+'</small><p>'+aiName()+(waking()?"を起こしています ":"がいい手をさがしています ")+think+'</p></div>';
    else if(SKP.hide)h+='<div class="sk-card quiz"><small>'+why+'</small><p>つぎの手を思い出して、指してみよう</p></div>';
    else h+='<div class="sk-card'+(k.g.by==="eng"?" eng":"")+'">'+(why?'<small>'+why+(k.g.by==="eng"?" ・ "+aiName()+"のおすすめ":"")+'</small>':'')+'<b>'+pvText([usi(k.g.m)],1)[0]+'</b><p>'+k.g.t+'</p></div>';
    var pc=e==null?null:winPct(e);
    h+='<div class="sk-foot"><span>'+(pc==null?"形勢 —":"形勢 <b>"+pc+"%</b> "+formOf(e))+'</span><button class="sk-eye">'+(SKP.hide?"お手本をみる":"お手本をかくす")+'</button></div>';
    if(!SKP.hide){study.shown=live.slice();study.shownKey=curKey();
      h+='<div class="sk-cands"><small>'+aiName()+'の候補</small>'+(myTurn()&&live.length?live.map(function(c,i){return '<button class="cand" data-k="'+i+'">'+(pvText(c.pv,1)[0]||"")+'</button>';}).join(""):'<span>'+(myTurn()&&strong()?think:"")+'</span>')+'</div>';}
  }
  el.innerHTML=h;el.hidden=false;
}
$("study").addEventListener("click",function(e){
  var k=st.sk,b=e.target.closest("button");if(!k||!b||PV)return;
  if(b.classList.contains("sk-eye")){SKP.hide=!SKP.hide;skSave();render(st.moves.length?mTo(st.moves[st.moves.length-1]):null);renderStudy();}
  else if(b.classList.contains("sk-back"))$("bUndo").click();
  else if(b.classList.contains("sk-on")){k.stop="";k.off="me";afterMove(0,true);}
  else if(b.classList.contains("sk-again"))skStart(k.C.id,k.C.side,k.free);
  else if(b.classList.contains("sk-go")){ // ふつうの対局になる (ここからは保存もする)
    var g=load();if(g&&g.moves&&g.moves.length&&!g.over&&!confirm("指しかけの対局があります。消して、ここから対局しますか?"))return;
    anaStop();st.sk=null;st.busy=false;study.grade="";afterMove(0,true);toast("ここから"+aiName()+"との対局です");}
});
// 練習をやめる: 盤を空けて、指しかけの対局の「つづきから」がいままでどおり使えるようにする
function skLeave(){pvClose();cancelEngine();st.sk=null;st.moves=[];st.kif=[];st.over=null;st.busy=false;st.start=null;st.evals=[];sel=null;dests=[];hintM=0;legal=[];posReset();studyReset();build();render();setStatus("");}

// ---- 戦型をえらぶ札 ----
var skId=null,skPk={side:0,opp:0};
function skTab(){var l=SKP.last,b=$("bSkLast");b.hidden=!l;if(l)b.textContent=Senkei.get(l.id).name+(l.side?" (後手)":" (先手)")+"をもう一回";}
function skStars(id){var n=skDone(id,0).n+skDone(id,1).n;return n?'<i>'+(n>5?"★"+n:"★★★★★".slice(0,n))+'</i>':"";}
function skOpen(){
  $("skPick").hidden=false;$("skOne").hidden=true;
  var kind="";$("skList").innerHTML=Senkei.LIST.map(function(d){var t=d.kind!==kind?'<h3>'+(kind=d.kind)+'</h3>':'';return t+'<button data-id="'+d.id+'"><b>'+d.name+'</b>'+skStars(d.id)+'</button>';}).join("");
  $("skOv").classList.add("on");
}
function skMark(){
  var d=Senkei.get(skId);seg.segSkSide();seg.segSkOpp();$("skName").textContent=d.name;$("skYomi").textContent=d.yomi||"";$("skDesc").textContent=Senkei.say(d.desc,skPk.side);
  var C=Senkei.compile(S,skId,skPk.side),dn=skDone(skId,skPk.side),L=C.lines.filter(function(x){return dn.l.indexOf(x.key)<0;})[0]||C.lines[dn.n%C.lines.length];
  posReset();st.moves.forEach(function(m){S.play(m);}); // 表を作るのに盤を使ったので、もとにもどす
  $("skGoal").innerHTML=L.goal.slice(36).map(function(p){return '<i>'+(p?NAME[p]:"")+'</i>';}).join("");
}
$("bSenkei").onclick=function(){ac();skOpen();};
$("bSkLast").onclick=function(){ac();var l=SKP.last;if(l)skStart(l.id,l.side,l.free);};
$("skList").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();skId=b.dataset.id;var l=SKP.last;if(l){skPk.side=l.side;skPk.opp=l.free?1:0;}$("skPick").hidden=true;$("skOne").hidden=false;skMark();});
$("skBack").onclick=function(){ac();skOpen();};
$("skClose").onclick=function(){$("skOv").classList.remove("on");};
$("skStart").onclick=function(){ac();skStart(skId,skPk.side,!!skPk.opp);};
window.__app.skWait=function(ms){SK_WAIT=ms;}; // テストで相手の手を早くする
window.__app.senkei=function(){var k=st.sk;return k?{id:k.C.id,side:k.C.side,line:k.C.lines[k.li].key,ms:k.C.lines[k.li].ms,g:k.g&&usi(k.g.m),by:k.g&&k.g.by,t:k.g&&k.g.t,off:k.off,stop:k.stop,full:k.full,n:st.moves.length,mine:myTurn(),busy:st.busy,over:!!st.over}:null;}; // テスト用

// ---------- 読み筋の再生 (候補手を押すと、盤の上で 1 手ずつ) ----------
// 盤そのものを読み筋どおりに指して見せ、もどるで元に戻す。再生中は指せない (盤を押すと 1 手すすむ)
var PV=null;
function pvOpen(k){
  // 押した行に出ていた読み筋を使う (読みは 0.3 秒ごとに入れかわるので、いまの読みを使うと押した手と別の手が再生されることがあった)
  var L=study.shownKey===curKey()&&myTurn()?study.shown||[]:[];if(PV||!L[k]||st.busy)return;
  pvStart(L[k].pv,L[k].ev,"候補"+(k+1)+"の読み筋 ・ 評価 "+evText(L[k].ev),k);
}
function pvStart(pv,ev,label,k){
  var list=pv.slice(0,20),tx=pvText(list,20),ms=[];
  for(var i=0;i<tx.length;i++){var m=moveFromUsi(list[i]);if(!m)break;ms.push(m);S.play(m);}
  for(var j=0;j<ms.length;j++)S.undo();
  if(!ms.length)return;
  sel=null;dests=[];hintM=0;
  PV={ms:ms,tx:tx.slice(0,ms.length),step:0,k:k,ev:ev,label:label,status:$("status").innerHTML};
  document.body.classList.add("pv");$("pvBar").hidden=false;
  [].forEach.call(document.querySelectorAll("#study .cand"),function(b){b.classList.toggle("on",+b.dataset.k===k);});
  pvGo(1);
}
function pvGo(n){
  if(!PV)return;n=Math.max(0,Math.min(PV.ms.length,n));
  while(PV.step<n){S.play(PV.ms[PV.step]);PV.step++;}
  while(PV.step>n){S.undo();PV.step--;}
  render(PV.step?mTo(PV.ms[PV.step-1]):null);
  $("pvMove").textContent=PV.step?PV.tx[PV.step-1]:"いまの局面";
  $("pvCount").textContent=PV.step+" / "+PV.ms.length+"手";
  $("pvPrev").disabled=PV.step===0;$("pvFirst").disabled=PV.step===0;$("pvNext").disabled=PV.step===PV.ms.length;
  setStatus(PV.label);
  if(PV.step)pachi(!mDrop(PV.ms[PV.step-1]));
}
function pvClose(){
  if(!PV)return;var stt=PV.status;
  while(PV.step>0){S.undo();PV.step--;}
  PV=null;document.body.classList.remove("pv");$("pvBar").hidden=true;
  if(RV)hintM=RV.hint||0;
  render();setStatus(stt);if(RV)rvPanel();else renderStudy();
}
$("pvFirst").onclick=function(){pvGo(0);};
$("pvPrev").onclick=function(){if(PV)pvGo(PV.step-1);};
$("pvNext").onclick=function(){if(PV)pvGo(PV.step+1);};
$("pvClose").onclick=pvClose;
$("study").addEventListener("click",function(e){
  ac();
  if(e.target.closest(".st-fork")){rvFromEnd();return;}
  if(e.target.closest(".st-hint")){TS.reveal=true;renderStudy();return;}
  if(e.target.closest(".st-more")){ac();tsHintMore();return;}
  if(e.target.closest(".st-stop")){ac();TS.tok++;TS.moreOn=false;renderStudy();return;}
  if(e.target.closest(".st-eye")||e.target.closest(".st-reveal")){VIEW.hide=!VIEW.hide;try{localStorage.setItem("onishogi_hidecand",VIEW.hide?"1":"0");}catch(x){}renderStudy();return;}
  var c=e.target.closest(".cand");if(c){if(PV&&PV.k===+c.dataset.k){pvClose();return;}if(PV)pvClose();pvOpen(+c.dataset.k);}
});

// ---------- 分かれ目からもう一回 (2026-12 使う人に頼まれた: 負けた将棋で形勢が大きく動いた場面にもどり、いい手を見て、そこから指し直す) ----------
// 候補は対局中の評価の記録 (st.evals) から review.js が選び、水匠が「指す前」と「指したあと」を読み直して確かめてから見せる
// RV = {src, snap (もとの st), pts (確かめた分かれ目), i, busy, tok, hint}。src = {moves, evals, player, start, n, end (いま終わった対局か), rec}
var RV=null,RV_MS=1500,RV_MAX=3,rvTok=0,kifRec=null;
function forkSrc(){ // いま終わった対局。負けか引き分けで、候補があるときだけ
  var o=st.over;if(!o||st.tsume||st.sk||o.winner===st.player||RV)return null;
  return forkOk({moves:st.moves.slice(),evals:st.evals.slice(),player:st.player,start:st.start,eng:st.eng===2?2:0,end:true});
}
function forkRec(r){ // 保存した棋譜
  if(!r||r.tsume||!Array.isArray(r.moves)||/^勝ち/.test(r.result||""))return null;
  return forkOk({moves:r.moves.slice(),evals:r.evals||[],player:r.side==="後手"?1:0,start:r.start||null,eng:r.opp===TY.name?2:0,rec:r.id});
}
function forkOk(src){src.cands=Review.forks(src.evals,src.moves.length,src.player,src.start);return src.cands.length?src:null;}
function rvFromEnd(){var s=forkSrc();if(!s)return;$("endOv").classList.remove("on");$("kifOv").classList.remove("on");rvOpen(s);}
function rvOpen(src){
  pvClose();cancelEngine();
  RV={src:src,snap:Object.assign({},st),pts:[],i:0,busy:true,tok:++rvTok,hint:0};
  ["startOv","recOv","kifOv","endOv"].forEach(function(id){$(id).classList.remove("on");});
  st.start=src.start;st.tsume=null;st.clk=null;st.player=src.player;st.eng=src.full?src.saved?src.eng||0:miruEng():useEng(src.eng||0);st.over=null;st.busy=true;st.evals=[];sel=null;dests=[];hintM=0; // busy: 盤を押しても指せない
  document.body.classList.add("rv");$("review").hidden=false;$("info").textContent="";
  if(src.full){build();rvFullStart();return;}
  rvGoto(src.cands[0].p);build();render();rvPanel();
  rvCheck(src.cands.slice(),RV.tok,null);
}
function waking(){return strong()&&yoUsable(engNow())&&!engNow().mod;}
function rvGoto(p){posReset();st.moves=RV.src.moves.slice(0,p);st.kif=[];st.moves.forEach(function(m){S.play(m);});}
// 候補を 1 つずつ読み直す。はじめの 1 つが見つかったらすぐ見せ、残りは見せながら探す
function rvCheck(list,tok,weak){
  var alive=function(){return !!RV&&RV.tok===tok;},src=RV.src;
  if(src.full){RV.left=list.length;if(!list.length){rvFullDone();return;}rvPanel();}
  if(!list.length||(!src.full&&RV.pts.length>=RV_MAX)){if(!RV.pts.length&&weak)RV.pts=[weak];RV.busy=false;if(RV.pts[0]&&RV.pts[0]===weak)rvShow(0);else rvPanel();return;}
  var c=list.shift(),before=src.moves.slice(0,c.p),after=src.moves.slice(0,c.p+1);
  readPos(src.start,before,RV_MS,alive).then(function(a){return a&&readPos(src.start,after,RV_MS,alive).then(function(b){return b&&{a:a,b:b};});}).then(function(r){
    if(!r||!alive())return;
    var j=Review.judge(usi(src.moves[c.p]),r.a,r.b);j.p=c.p;
    if(src.full){src.an[c.p]={ev:r.a.ev,pv:r.a.pv.slice(0,10)};src.an[c.p+1]={ev:r.b.ev,pv:r.b.pv.slice(0,10)};if(j.ok)RV.pts.push(j);rvCheck(list,tok,null);return;}
    if(j.ok){RV.pts.push(j);if(RV.pts.length===1)rvShow(0);else rvPanel();}
    else if(j.best&&j.best!==usi(src.moves[c.p])&&j.loss>=3&&(!weak||j.loss>weak.loss))weak=j; // どれも小さいときは、いちばん大きい物を 1 つだけ
    rvCheck(list,tok,weak);
  });
}
function rvShow(i){
  if(!RV||!RV.pts[i])return;if(PV)pvClose();RV.i=i;var d=RV.pts[i];
  rvGoto(d.p);RV.hint=hintM=moveFromUsi(d.best);render();
  setStatus((d.p+1)+"手目 ・ ここで形勢が大きく動きました");rvPanel();
}
function rvPct(v){return Math.round(Review.pct(v));}
function rvPanel(){
  if(!RV||PV)return;if(RV.src.full){rvFullPanel($("review"));return;}
  var el=$("review"),d=RV.pts[RV.i],n=RV.pts.length,think='<span class="think"><i></i><i></i><i></i></span>',h;
  if(!d){
    setStatus(RV.busy?aiName()+(waking()?"を起こしています ":"が見直しています ")+think:"ふりかえり");
    h='<div class="rv-wait">'+(RV.busy?'分かれ目をさがしています':'大きな分かれ目は見つかりませんでした。<br>少しずつ差がついた将棋です')+'</div><div class="rv-btns"><button class="rv-x">とじる</button></div>';
  }else{
    var played=usi(RV.src.moves[d.p]),bad=[played].concat(d.reply),tb=pvText(bad,12),tg=pvText(d.pv,12);
    h='<div class="rv-head'+(n>1?"":" one")+'"><button class="rv-nav" data-d="-1" aria-label="前の分かれ目"'+(RV.i>0?"":" disabled")+'>◀</button><div><b>分かれ目'+(n>1?" "+(RV.i+1)+" / "+n:"")+'</b><small>'+(d.p+1)+"手目 ・ % は勝つ見込み"+(RV.busy?" ・ ほかもさがしています":"")+'</small></div><button class="rv-nav" data-d="1" aria-label="次の分かれ目"'+(RV.i<n-1?"":" disabled")+'>▶</button></div>';
    h+=rvRow("bad","指した手",tb,rvPct(d.after))+rvRow("good","いい手",tg,rvPct(d.before));
    h+='<div class="rv-btns"><button class="rv-go">ここから指す</button><button class="rv-x">とじる</button></div>';
  }
  el.innerHTML=h;
}
function rvRow(c,name,t,pc){return '<button class="rv-row '+c+'" data-k="'+c+'"><em>'+name+'</em><b class="mv">'+(t[0]||"")+'</b><span class="pc">'+pc+'%</span><span class="cpv">'+t.slice(1).join(" ")+'</span><span class="go" aria-hidden="true">▶</span></button>';}
$("review").addEventListener("click",function(e){
  ac();if(!RV)return;var b=e.target.closest("button");if(!b||b.disabled)return;var d=RV.src.full?RV.busy?null:rvPair(RV.p):RV.pts[RV.i];
  if(b.classList.contains("rv-x")){rvClose();return;}
  if(b.dataset.s){rvAt(RV.p+(+b.dataset.s));return;}
  if(b.dataset.j){var P=RV.p,J=+b.dataset.j,L=RV.pts.map(function(x){return x.p;}).filter(function(x){return J>0?x>P:x<P;});if(L.length)rvAt(J>0?L[0]:L[L.length-1]);return;}
  if(b.classList.contains("rv-nav")){rvShow(RV.i+(+b.dataset.d));return;}
  if(b.classList.contains("rv-go")){rvAsk();return;}
  var k=b.dataset.k;if(!k||!d||PV)return;
  var P0=RV.src.full?RV.p:d.p,sg=Review.sideAt(RV.src.start,P0)===RV.src.player?1:-1; // 見込みはいつも自分の側から
  if(k==="good")pvStart(d.pv,d.before,"いい手のつづき ・ 勝つ見込み "+rvPct(sg*d.before)+"%",-1);
  else pvStart([usi(RV.src.moves[P0])].concat(d.reply),d.after,"指した手のつづき ・ 勝つ見込み "+rvPct(sg*d.after)+"%",-1);
});
// もとの画面にもどす (対局の途中だった物も、もとのまま)
function rvLeave(){
  pvClose();cancelEngine();awake(false);var v=RV;RV=null;hintM=0;sel=null;dests=[];
  document.body.classList.remove("rv");$("review").hidden=true;$("rvOv").classList.remove("on");
  Object.assign(st,v.snap);st.busy=false;posReset();st.moves.forEach(function(m){S.play(m);});studyReset();build();
  return v;
}
function rvClose(){
  if(!RV)return;var v=rvLeave();
  if(st.moves.length||st.start)afterMove(0,true);else{render();setStatus("");}
  if(v.src.end)return;openStart();if(v.src.saved)miruOpen();else if(!v.src.full)openRecs();
}
// 指し直す前の確かめ: もとの対局をまだ保存していない / 別の指しかけの対局がある ときだけ聞く
function rvAsk(){
  if(!RV)return;var v=RV,g=load(),lost=v.src.end&&!v.snap.recId,other=!v.src.end&&g&&g.moves&&g.moves.length&&!g.over;
  if(!lost&&!other){rvPlay(false);return;}
  $("rvAskT").textContent=lost?"もとの将棋を棋譜に保存しますか?":"指しかけの対局があります";
  $("rvAskP").textContent=lost?"保存しないと、もとの将棋は消えます"+(loadRecs().length>=REC_MAX?"。棋譜がいっぱいなので、いちばん古い 1 局を消して保存します":""):"ここから指すと、指しかけの対局は消えます";
  $("rvSave").hidden=!lost;$("rvPlain").textContent=lost?"保存しないで指す":"消して、ここから指す";
  $("rvOv").classList.add("on");
}
function rvPlay(keep){
  if(!RV||!(RV.src.full||RV.pts[RV.i]))return;var s=RV.src,p=s.full?RV.p:RV.pts[RV.i].p;rvLeave();
  if(keep&&!saveCurrent()){afterMove(0,true);return;} // 保存できなかったら、もとの対局を消さずに終わりの画面へもどる
  resume({player:s.player,level:1,eng:s.full?pick.eng:s.eng||0,moves:s.moves.slice(0,p),kif:null,over:null,evals:s.evals.filter(function(e){return e.p<=p;}),start:s.start});
  toast((p+1)+"手目から、"+aiName()+"と指し直します");
}
$("rvSave").onclick=function(){ac();rvPlay(true);};
$("rvPlain").onclick=function(){ac();rvPlay(false);};
$("rvNo").onclick=function(){$("rvOv").classList.remove("on");};
$("bEndFork").onclick=function(){ac();rvFromEnd();};
$("bKifFork").onclick=function(){ac();var s=kifRec?forkRec(kifRec):forkSrc();if(s)rvOpen(s);};
// ---------- 棋譜をみてもらう (2026-12 使う人に頼まれた: 大会の棋譜を入れると、水匠が悪かった手と、かわりの手を教えてくれる) ----------
// ①入れる: 盤で 1 手ずつ動かす (紙の棋譜) か、字を貼る・ファイル (KIF・KI2・CSA。kifu.js)。どちらも同じ画面 (KI) に入り、盤で確かめて直せる
// ②みてもらう: 全部の局面を SCAN_MS ずつ読み (rvScan)、大きく下がった手だけ読み直して確かめる (rvCheck)。できたら onishogi_miru に残す
var KI={on:false,G:null,snap:null},KI_KEY="onishogi_kin",MIRU_KEY="onishogi_miru",MIRU_MAX=30,SCAN_MS=400;
// 棋譜をみるのは水匠 (対局のあいてに何をえらんでいても)。水匠が使えない端末ではつようら王、それも使えなければ内蔵AI
function miruEng(){return yoUsable(YO)?0:useEng(2);}
function kiDraft(){try{var g=JSON.parse(localStorage.getItem(KI_KEY)||"null");return g&&Array.isArray(g.moves)&&g.moves.length?g:null;}catch(e){return null;}}
function kiSave(){try{var G=KI.G;if(G.moves.length)localStorage.setItem(KI_KEY,JSON.stringify(G));else localStorage.removeItem(KI_KEY);}catch(e){}}
function miruLoad(){try{var a=JSON.parse(localStorage.getItem(MIRU_KEY)||"[]");return Array.isArray(a)?a:[];}catch(e){return [];}}
function miruSave(a){try{localStorage.setItem(MIRU_KEY,JSON.stringify(a));return true;}catch(e){return false;}}
function sideOf(c,start){var h=start&&Review.firstSide(start)===1;return h?(c?"上手":"下手"):(c?"後手":"先手");}
$("bMiru").onclick=function(){ac();var d=kiDraft();$("impMore").hidden=!d;if(d)$("impMore").textContent="入力のつづき ("+d.moves.length+"手)";$("impText").value="";$("impMsg").textContent="";$("impOv").classList.add("on");};
$("impClose").onclick=function(){$("impOv").classList.remove("on");};
$("impBoard").onclick=function(){ac();if(kiDraft()&&!confirm("入力のとちゅうの棋譜があります。消して、はじめから入れますか?"))return;kiOpen({start:null,moves:[],me:0,names:["",""],notes:[]});};
$("impMore").onclick=function(){ac();var d=kiDraft();if(d)kiOpen(d);};
$("impPaste").onclick=function(){ac();var t=$("impText");
  if(navigator.clipboard&&navigator.clipboard.readText)navigator.clipboard.readText().then(function(s){if(s){t.value=s;$("impMsg").textContent="";}else t.focus();},function(){t.focus();$("impMsg").textContent="上のわくを長押しして「ペースト」をえらんでください";});
  else{t.focus();$("impMsg").textContent="上のわくを長押しして「ペースト」をえらんでください";}};
// ファイルは UTF-8 か Shift_JIS (大会の棋譜ソフトに多い)
$("impFile").onchange=function(){var f=this.files&&this.files[0];this.value="";if(!f)return;
  f.arrayBuffer().then(function(b){var s;try{s=new TextDecoder("utf-8",{fatal:true}).decode(b);}catch(e){s=new TextDecoder("shift_jis").decode(b);}$("impText").value=s;impRead();}).catch(function(){$("impMsg").textContent="ファイルを開けませんでした";});};
$("impGo").onclick=function(){ac();impRead();};
function impRead(){
  var s=$("impText").value;if(!s.trim()){$("impMsg").textContent="棋譜を貼ってから押してください";return;}
  var G;try{G=ShogiKifu.parse(s);}catch(e){G=null;}
  posReset();st.moves.forEach(function(m){S.play(m);}); // 読むのに盤を使ったので、もとにもどす
  if(!G||(!G.moves.length&&!G.notes.length)){$("impMsg").textContent="棋譜が見つかりませんでした。KIF・KI2・CSA の形が読めます";return;}
  if(!G.moves.length){$("impMsg").textContent=G.notes[0];return;}
  var h=G.header||{},nm=function(a,b){return String(h[a]||h[b]||"").trim().slice(0,20);};
  kiOpen({start:G.start===ShogiKit.START?null:G.start,moves:G.moves.map(function(e){return e.m;}),me:0,names:[nm("先手","下手"),nm("後手","上手")],notes:G.notes.slice(0,2)});
}
function kiOpen(G){
  pvClose();cancelEngine();["startOv","impOv"].forEach(function(id){$(id).classList.remove("on");});
  KI.snap=Object.assign({},st);KI.on=true;KI.G=G;
  st.start=G.start;st.tsume=null;st.clk=null;st.player=G.me;st.eng=miruEng();st.over=null;st.busy=false;st.evals=[];st.kif=[];st.moves=G.moves.slice();
  document.body.classList.add("ki");$("kin").hidden=false;$("info").textContent="";
  posReset();st.moves.forEach(function(m){S.play(m);});build();kiShow();
}
function kiShow(moved){
  sel=null;dests=[];hintM=0;legal=S.legalMoves(true);KI.G.moves=st.moves.slice();kiSave();render(moved);
  var n=st.moves.length,c=S.side,end=!legal.length;
  setStatus(end?"<b>"+n+"手で詰み</b>":"<b>"+(n+1)+"手目</b>　"+(c?"△":"▲")+sideOf(c,st.start)+"の番 ・ 駒を動かして入れます");
  [].forEach.call($("kiSide").children,function(b){var v=+b.dataset.v;b.classList.toggle("on",v===st.player);b.innerHTML=(v?"△":"▲")+sideOf(v,st.start)+"<small>"+esc(KI.G.names[v]||(v===st.player?"この手をみてもらう":"あいて"))+"</small>";});
  var L=kiList(),h=(KI.G.notes||[]).map(function(t){return '<p class="ki-note">'+esc(t)+(/そこまで/.test(t)?"。つづきは盤で入れられます":"")+'</p>';}).join("");
  h+=L.length?L.map(function(t,i){return '<span'+(i===n-1?' class="now"':'')+'><i>'+(i+1)+'</i>'+t+'</span>';}).join(""):'<p class="ki-ph">紙の棋譜を見ながら、1 手ずつ駒を動かします。<br>先手も後手も、両方の手を入れてください</p>';
  $("kiMoves").innerHTML=h;$("kiMoves").scrollTop=1e6;
  $("kiUndo").disabled=!n;$("kiGo").disabled=!n;
}
// いままでの手を「▲７六歩」の形に
function kiList(){var ms=st.moves,us=ms.map(usi);posReset();st.moves=[];var t=pvText(us,9999);st.moves=ms;posReset();ms.forEach(function(m){S.play(m);});return t;}
function kiPlay(m){pachi(!mDrop(m));S.play(m);st.moves.push(m);if(KI.G.notes&&KI.G.notes.length)KI.G.notes=[];kiShow(mTo(m));}
function kiCell(i){
  var s=cellSq(i),p=S.board[s];
  if(sel&&dests.indexOf(s)>=0){var cand=(sel.drop?movesDrop(sel.drop):movesFrom(sel.sq)).filter(function(m){return mTo(m)===s;});if(cand.length===1)kiPlay(cand[0]);else askPromote(cand);return;}
  if(p&&(p>16?1:0)===S.side){if(sel&&sel.sq===s){clearSel();return;}sel={sq:s};dests=movesFrom(s).map(mTo);render();return;}
  if(p&&!sel)toast((S.side?"△":"▲")+sideOf(S.side,st.start)+"の番です");
  clearSel();
}
function kiHand(e,c){ac();var h=e.target.closest(".hk");if(!h||c!==S.side)return;var t=+h.dataset.t;if(sel&&sel.drop===t){clearSel();return;}sel={drop:t};dests=movesDrop(t).map(mTo);render();}
$("handTop").addEventListener("click",function(e){if(KI.on)kiHand(e,st.player^1);});
$("kiSide").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();st.player=KI.G.me=+b.dataset.v;build();kiShow();});
$("kiUndo").onclick=function(){ac();if(!st.moves.length)return;S.undo();st.moves.pop();KI.G.notes=[];kiShow();};
$("kiClose").onclick=function(){kiLeave();if(st.moves.length||st.start)afterMove(0,true);openStart();};
function kiLeave(){KI.on=false;sel=null;dests=[];document.body.classList.remove("ki");$("kin").hidden=true;$("proOv").classList.remove("on");
  Object.assign(st,KI.snap);st.busy=false;posReset();st.moves.forEach(function(m){S.play(m);});studyReset();build();render();setStatus("");}
$("kiGo").onclick=function(){ac();var G=KI.G;if(!G.moves.length)return;kiLeave();
  rvOpen({full:true,moves:G.moves.slice(),evals:[],player:G.me,start:G.start,names:G.names,an:[],cands:[]});};

// ---- ふりかえり (全部の手) ----
var wakeL=null;
function awake(on){ // 読んでいるあいだ、画面が消えないように
  try{if(on&&navigator.wakeLock)navigator.wakeLock.request("screen").then(function(w){if(RV&&RV.busy)wakeL=w;else w.release();},function(){});else if(!on&&wakeL){wakeL.release();wakeL=null;}}catch(e){}
}
function meEv(p,e){return Review.sideAt(RV.src.start,p)===RV.src.player?e:-e;}
function rvFullStart(){
  var src=RV.src;RV.p=0;
  if(src.pts){RV.pts=src.pts.slice();RV.busy=false;rvAt(RV.pts.length?RV.pts[0].p:0);return;} // 前にみてもらった棋譜
  awake(true);RV.stage="scan";rvAt(0);rvScan(0,RV.tok);
}
function rvScan(p,tok){
  var alive=function(){return !!RV&&RV.tok===tok;},src=RV.src,n=src.moves.length;
  if(p>n){
    src.evals=src.an.map(function(a,i){return {p:i,ev:meEv(i,a.ev)};});
    src.cands=Review.forks(src.evals,n+1,src.player,src.start,{min:6,max:8});RV.stage="check";RV.todo=src.cands.length;rvPanel();
    rvCheck(src.cands.slice(),tok,null);return;
  }
  var ms=src.moves.slice(0,p);
  if(p===n){rvGoto(n);var none=!S.legalMoves(true).length;if(none){src.an[p]={ev:-30000,pv:[]};rvScan(p+1,tok);return;}}
  readPos(src.start,ms,SCAN_MS,alive).then(function(r){if(!r||!alive())return;src.an[p]={ev:r.ev,pv:r.pv.slice(0,10)};
    if(!PV){RV.p=p;rvGoto(p);render(p?mTo(src.moves[p-1]):null);rvPanel();}
    rvScan(p+1,tok);});
}
// 全部読み終わった: 手の順に並べ、残しておく
function rvFullDone(){
  var src=RV.src,d=new Date(),pad=function(n){return ("0"+n).slice(-2);};RV.busy=false;awake(false);
  RV.pts.sort(function(a,b){return a.p-b.p;});src.evals=src.an.map(function(a,i){return {p:i,ev:meEv(i,a.ev)};});
  src.pts=RV.pts;
  var a=miruLoad();a.unshift({id:Date.now(),date:d.getFullYear()+"/"+pad(d.getMonth()+1)+"/"+pad(d.getDate())+" "+pad(d.getHours())+":"+pad(d.getMinutes()),me:src.player,eng:st.eng===2?2:undefined,start:src.start,names:src.names,moves:src.moves,an:src.an.map(function(x){return [Math.round(x.ev),x.pv.join(" ")];}),pts:RV.pts.map(function(x){return x.p;})});
  var cut=a.length>MIRU_MAX;if(cut)a.length=MIRU_MAX;
  if(miruSave(a)){try{localStorage.removeItem(KI_KEY);}catch(e){}if(cut)toast("いちばん古い 1 局を消して残しました");}else toast("結果を残せませんでした");
  rvAt(RV.pts.length?RV.pts[0].p:0);
}
// p 手目までの局面を見せる。その次の手 (moves[p]) と、水匠のいい手を並べる
function rvAt(p){
  if(!RV)return;if(PV)pvClose();var src=RV.src;p=Math.max(0,Math.min(src.moves.length,p));RV.p=p;rvGoto(p);
  var a=src.an[p];RV.hint=hintM=!RV.busy&&p<src.moves.length&&a&&a.pv[0]?moveFromUsi(a.pv[0]):0;render(p?mTo(src.moves[p-1]):null);rvPanel();
}
function rvPt(p){for(var i=0;i<RV.pts.length;i++)if(RV.pts[i].p===p)return i;return -1;}
function rvPair(p){var src=RV.src,a=src.an[p],b=src.an[p+1];return a&&b&&p<src.moves.length?Review.judge(usi(src.moves[p]),a,b):null;}
function rvFullPanel(el){
  var src=RV.src,n=src.moves.length,p=RV.p,me=src.player,mine=Review.sideAt(src.start,p)===me,h,think='<span class="think"><i></i><i></i><i></i></span>';
  if(RV.busy){
    var done=RV.stage==="scan"?src.an.length:n+1,pc=RV.stage==="scan"?Math.round(85*done/(n+1)):85+Math.round(15*(RV.todo-(RV.left==null?RV.todo:RV.left))/Math.max(1,RV.todo));
    setStatus(aiName()+(waking()?"を起こしています ":"がみています ")+think);
    h=rvGraph()+'<div class="rv-prog"><b>'+(RV.stage==="scan"?Math.max(0,done-1)+" / "+n+"手":"悪い手をたしかめています")+'</b><i class="st-bar"><b style="width:'+pc+'%"></b></i><small>みているあいだは、この画面のままにしてください</small></div><div class="rv-btns"><button class="rv-x">やめる</button></div>';
    el.innerHTML=h;return;
  }
  var i=rvPt(p),N=RV.pts.length,d=rvPair(p),big=d&&d.loss>=20,prev=RV.pts.filter(function(x){return x.p<p;}).length,next=RV.pts.filter(function(x){return x.p>p;}).length;
  setStatus(p?"<b>"+rvLast(p)+"</b> まで ・ "+p+"手":"はじめの局面");
  h=rvGraph()+'<div class="rv-head"><button class="rv-nav" data-j="-1" aria-label="前の悪かった手"'+(prev?"":" disabled")+'>◀</button><div><b>'+(i>=0?(p+1)+'手目 <em class="'+(big?"bb":"q")+'">'+(big?"悪手":"疑問手")+'</em>':N?"悪かった手 "+N+"つ":"大きな悪い手はありません")+'</b><small>'+(i>=0?"悪かった手 "+(i+1)+" / "+N+" ・ % は勝つ見込み":N?"◀ ▶ で見られます":"とてもいい将棋です")+'</small></div><button class="rv-nav" data-j="1" aria-label="次の悪かった手"'+(next?"":" disabled")+'>▶</button></div>';
  if(d){
    var tb=pvText([usi(src.moves[p])].concat(d.reply),12),tg=pvText(d.pv,12),same=d.best===usi(src.moves[p]);
    h+=rvRow(i>=0?"bad":"pl",mine?"指した手":"あいての手",tb,rvPct(mine?d.after:-d.after));
    h+=same?'<div class="rv-row good same"><em>いい手</em><span>'+aiName()+'も同じ手です</span></div>':rvRow("good","いい手",tg,rvPct(mine?d.before:-d.before));
  }else h+='<div class="rv-row pl same"><em></em><span>ここで棋譜は終わりです</span></div><div class="rv-row pl same" style="visibility:hidden"></div>';
  h+='<div class="rv-btns rv-step"><button data-s="-1" aria-label="1手もどす"'+(p>0?"":" disabled")+'>‹</button><button data-s="1" aria-label="1手すすめる"'+(p<n?"":" disabled")+'>›</button><button class="rv-go"'+(d?"":" disabled")+'>ここから指す</button><button class="rv-x">とじる</button></div>';
  el.innerHTML=h;
}
function rvLast(p){var u=usi(RV.src.moves[p-1]);rvGoto(p-1);var t=pvText([u],1)[0]||"";rvGoto(p);return t;}
// 見込みのグラフ (押す・なぞると、その手へとぶ)。悪かった手に印
var RG={W:380,H:66,L:4,R:4,T:5,B:5};
function rvGraph(){
  var src=RV.src,n=Math.max(1,src.moves.length),X=function(p){return RG.L+(RG.W-RG.L-RG.R)*p/n;},Y=function(v){return RG.T+(RG.H-RG.T-RG.B)*(1-v/100);};
  var q=src.an.map(function(a,i){return [X(i),Y(Review.pct(meEv(i,a.ev)))];}),line=q.map(function(a,i){return (i?"L":"M")+a[0].toFixed(1)+" "+a[1].toFixed(1);}).join(" ");
  var g='<svg class="rg" viewBox="0 0 '+RG.W+' '+RG.H+'" preserveAspectRatio="none" role="img" aria-label="勝つ見込みのグラフ"><rect class="rg-bg" width="'+RG.W+'" height="'+RG.H+'" rx="8"/><line class="rg-mid" x1="0" x2="'+RG.W+'" y1="'+Y(50)+'" y2="'+Y(50)+'"/>';
  if(q.length)g+='<path class="rg-area" d="'+line+' L'+q[q.length-1][0].toFixed(1)+' '+Y(0)+' L'+X(0)+' '+Y(0)+' Z"/><path class="rg-line" d="'+line+'"/>';
  RV.pts.forEach(function(d){if(q[d.p+1])g+='<circle class="rg-pt" cx="'+q[d.p+1][0]+'" cy="'+q[d.p+1][1]+'" r="4.5"/>';});
  if(!RV.busy)g+='<line class="rg-now" x1="'+X(RV.p)+'" x2="'+X(RV.p)+'" y1="0" y2="'+RG.H+'"/>';
  return g+'</svg>';
}
var rgDrag=false;
function rgMove(e){if(!RV||!RV.src.full||RV.busy||PV)return;var g=$("review").querySelector(".rg");if(!g)return;var b=g.getBoundingClientRect(),n=RV.src.moves.length;
  var p=Math.max(0,Math.min(n,Math.round(((e.clientX-b.left)*RG.W/b.width-RG.L)/(RG.W-RG.L-RG.R)*n)));if(p!==RV.p)rvAt(p);}
$("review").addEventListener("pointerdown",function(e){if(e.target.closest(".rg")){rgDrag=true;try{$("review").setPointerCapture(e.pointerId);}catch(x){}rgMove(e);}});
$("review").addEventListener("pointermove",function(e){if(rgDrag)rgMove(e);});
["pointerup","pointercancel"].forEach(function(t){$("review").addEventListener(t,function(){rgDrag=false;});});
// みてもらった棋譜の一覧
function miruOpen(){
  var a=miruLoad();$("miruNote").textContent=a.length?a.length+" / "+MIRU_MAX+" 局 ・ 押すと、もう一度見られます":"まだありません";
  $("miruList").innerHTML=a.map(function(r){var nm=r.names||[];return '<div class="rec" data-id="'+r.id+'"><button class="recopen"><b>'+(nm[0]||nm[1]?esc(nm[0]||"？")+" − "+esc(nm[1]||"？"):"入れた棋譜")+'</b><span>'+esc(r.date)+' ・ '+sideOf(r.me,r.start)+' ・ '+r.moves.length+'手 ・ 悪かった手 '+r.pts.length+'つ</span></button><button class="recdel" aria-label="消す">消す</button></div>';}).join("");
  $("miruOv").classList.add("on");
}
$("bMiruList").onclick=function(){ac();miruOpen();};
$("miruClose").onclick=function(){$("miruOv").classList.remove("on");openStart();};
$("miruList").addEventListener("click",function(e){
  var row=e.target.closest(".rec");if(!row)return;var id=+row.dataset.id,a=miruLoad(),r=a.filter(function(x){return x.id===id;})[0];if(!r)return;ac();
  if(e.target.closest(".recdel")){if(!confirm(r.date+" にみてもらった棋譜を消しますか?"))return;miruSave(a.filter(function(x){return x.id!==id;}));miruOpen();return;}
  $("miruOv").classList.remove("on");
  var an=r.an.map(function(x){return {ev:x[0],pv:x[1]?x[1].split(" "):[]};}),src={full:true,saved:true,moves:r.moves.slice(),player:r.me,eng:r.eng,start:r.start||null,names:r.names||["",""],an:an,cands:[],pts:[]};
  src.evals=an.map(function(x,i){return {p:i,ev:Review.sideAt(src.start,i)===src.player?x.ev:-x.ev};});
  src.pts=r.pts.filter(function(p){return an[p+1];}).map(function(p){var j=Review.judge(usi(src.moves[p]),an[p],an[p+1]);j.p=p;return j;});
  rvOpen(src);
});
window.__app.miruTime=function(a,b){SCAN_MS=a;RV_MS=b;};
window.__app.ki=function(){return KI.on?{n:st.moves.length,side:S.side,notes:KI.G.notes}:null;};

window.__app.review=function(){return RV?{p:RV.p,n:RV.src.moves.length,an:(RV.src.an||[]).length,pts:RV.pts.map(function(d){return {p:d.p,best:d.best,before:d.before,after:d.after};}),i:RV.i,busy:RV.busy,cands:RV.src.cands.map(function(c){return c.p;})}:null;};

// ---------- buttons ----------
$("bUndo").onclick=function(){
  if(!st.moves.length||st.clk)return; // 大会では「まった」は反則
  if(st.sk)st.sk.stop="";
  cancelEngine();st.busy=false;
  if(st.over){st.over=null;if(st.kif[st.kif.length-1]==="投了")st.kif.pop();}
  var n=0;
  do{S.undo();st.moves.pop();st.kif.pop();n++;}while(st.moves.length&&S.side!==st.player);
  if(S.side!==st.player&&st.moves.length===0){ /* AI is sente: let AI move again */ }
  sel=null;dests=[];hintM=0;$("info").textContent="";studyReset();st.evals=st.evals.filter(function(e){return e.p<=st.moves.length;});
  afterMove(0,true);
};
function hdName(sfen){var n=sfen&&ShogiKifu.handiName(sfen);return n&&n!=="平手"?n:"";}
function startBod(){posReset();var b=ShogiKifu.toBod();st.moves.forEach(function(m){S.play(m);});return b+"\n";}
function kifText(){
  var d=new Date(),pad=function(n){return ("0"+n).slice(-2);};
  var sst=st.tsume?null:st.start,out="# ---- VS水匠 "+(st.tsume?"詰将棋":"棋譜ファイル")+" ----\n開始日時："+d.getFullYear()+"/"+pad(d.getMonth()+1)+"/"+pad(d.getDate())+"\n"+(st.clk?"持ち時間："+Taikai.label(st.clk.id)+"\n":"")+(st.tsume?Tsume.bod(Tsume.fromSfen(st.start)):st.start&&!hdName(st.start)?startBod():"手合割："+(st.start?hdName(st.start):"平手")+"\n")+sideOf(0,sst)+"："+(st.player?engineName():"あなた")+"\n"+sideOf(1,sst)+"："+(st.player?"あなた":engineName())+"\n手数----指手---------消費時間--\n";
  st.kif.forEach(function(k,i){out+=("   "+(i+1)).slice(-4)+" "+k+"   ( 0:00/00:00:00)\n";});
  if(st.over){
    var w=st.over.winner;
    if(w===-1)out+="まで"+st.moves.length+"手で千日手\n";
    else{if(st.over.reason==="詰み")out+="まで"+st.moves.length+"手で"+sideOf(w,sst)+"の勝ち\n";
      else out+="まで"+st.moves.length+"手で"+sideOf(w,sst)+"の勝ち\n";}
  }
  return out;
}
// 印刷用の画像 (A4。棋譜メーカーの組み方を kifu-sheet.js に移した)。開いている棋譜の中身を控えておく
var printSrc=null;
function openKif(t,rec){var kt=typeof t==="string"?t:kifText();
  printSrc=rec?{kif:rec.kif,evals:rec.evals||[],n:rec.n,me:sideOf(rec.side==="後手"?1:0,rec.start),opp:rec.opp,date:rec.date,first:Review.firstSide(rec.start)}:{kif:kt,evals:st.over?finalEvals():st.evals.slice(),n:st.moves.length,me:sideOf(st.player,st.tsume?null:st.start),opp:aiName(),first:st.tsume?0:Review.firstSide(st.start)};
  kifRec=rec||null;$("bKifFork").hidden=!(rec?forkRec(rec):forkSrc());
  $("kifText").value=kt;$("kifGraph").innerHTML=rec?(rec.tsume?"":evalGraph(rec.evals,rec.n,rec.opp)):(st.over&&!st.tsume?evalGraph(finalEvals(),st.moves.length):"");$("kifOv").classList.add("on");}
// ---------- 保存した棋譜 (使う人に頼まれた。投了などで終わったら保存するか聞く) ----------
var REC_KEY="onishogi_kifs",REC_MAX=50;
function loadRecs(){try{var a=JSON.parse(localStorage.getItem(REC_KEY)||"[]");return Array.isArray(a)?a:[];}catch(e){return [];}}
function saveRecs(a){try{localStorage.setItem(REC_KEY,JSON.stringify(a));return true;}catch(e){return false;}}
function resultText(){var o=st.over;if(!o)return "";var w=o.winner;if(!amOk())return "駒余り("+o.reason+")";return w===-1?"引き分け":(w===st.player?"勝ち":"負け")+"("+o.reason+")";}
function saveCurrent(){
  var d=new Date(),pad=function(n){return ("0"+n).slice(-2);};
  var rec={id:Date.now(),date:d.getFullYear()+"/"+pad(d.getMonth()+1)+"/"+pad(d.getDate())+" "+pad(d.getHours())+":"+pad(d.getMinutes()),
    side:st.player?"後手":"先手",opp:aiName(),result:(st.tsume?"詰将棋 ":"")+resultText(),tsume:!!st.tsume,start:st.tsume?undefined:st.start||undefined,n:st.moves.length,moves:st.moves.slice(),evals:finalEvals(),kif:kifText(),clk:st.clk?st.clk.id:undefined};
  var a=loadRecs();a.unshift(rec);var cut=a.length>REC_MAX;if(cut)a.length=REC_MAX;
  if(!saveRecs(a)){toast("保存できませんでした");return false;}
  st.recId=rec.id;toast(cut?"保存しました (古いものを 1 つ消しました)":"保存しました");return true;
}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function openRecs(){
  var a=loadRecs(),el=$("recList");
  $("recNote").textContent=a.length?a.length+" / "+REC_MAX+" 局 ・ 押すと棋譜が開きます":"まだありません。対局が終わったときに保存できます";
  el.innerHTML=a.map(function(r){return '<div class="rec" data-id="'+r.id+'"><button class="recopen"><b>'+esc(r.result)+'</b><span>'+esc(r.date)+' ・ '+(hdName(r.start)||esc(r.side))+' ・ '+r.n+'手'+(r.opp===TY.name?' ・ '+TY.name:'')+(r.clk?' ・ 大会':'')+'</span></button><button class="recdel" aria-label="消す">消す</button></div>';}).join("");
  $("recOv").classList.add("on");
}
$("recList").addEventListener("click",function(e){
  var row=e.target.closest(".rec");if(!row)return;var id=+row.dataset.id,a=loadRecs(),r=a.filter(function(x){return x.id===id;})[0];if(!r)return;
  if(e.target.closest(".recdel")){if(!confirm(r.date+" の棋譜を消しますか?"))return;saveRecs(a.filter(function(x){return x.id!==id;}));openRecs();return;}
  openKif(r.kif,r);
});
$("bRecs").onclick=function(){openRecs();};
$("bRecClose").onclick=function(){$("recOv").classList.remove("on");$("bRecs").lastChild.textContent="保存した棋譜 ("+loadRecs().length+")";};
$("bSave").onclick=function(){if(this.disabled)return;if(saveCurrent()){this.disabled=true;this.textContent="保存しました";$("saveQ").textContent="「保存した棋譜」から見られます";}};
$("bKif").onclick=openKif;$("bEndKif").onclick=function(){$("endOv").classList.remove("on");openKif();};
$("bKifClose").onclick=function(){$("kifOv").classList.remove("on");};
var printBlob=null;
function makeSheet(src){
  var g=KifuSheet.parseKif(src.kif);if(src.date)g.date=src.date;
  var S2=2.5,cv=document.createElement("canvas");cv.width=Math.round(KifuSheet.W*S2);cv.height=Math.round(KifuSheet.H*S2);
  var ctx=cv.getContext("2d");ctx.scale(S2,S2);KifuSheet.draw(ctx,g,{evals:src.evals,n:src.n,me:src.me,opp:src.opp,first:src.first});
  return {cv:cv,g:g};
}
$("bPrint").onclick=function(){
  if(!printSrc)return;var r=makeSheet(printSrc),box=$("printBox");
  if(!r.g.moves.length){toast("まだ指し手がありません");return;}
  var img=new Image();img.src=r.cv.toDataURL("image/png");img.alt="A4の棋譜 (長押しで保存できます)";
  box.innerHTML="";box.appendChild(img);printBlob=null;
  var sh=$("bShare");sh.hidden=true;
  r.cv.toBlob(function(b){printBlob=b;try{var f=new File([b],"kifu.png",{type:"image/png"});sh.hidden=!(navigator.canShare&&navigator.canShare({files:[f]}));}catch(e){}});
  $("printOv").classList.add("on");
};
// 共有: iPhone では共有の画面から「プリント」「"ファイル"に保存」が選べる
$("bShare").onclick=function(){if(!printBlob)return;var f=new File([printBlob],"kifu.png",{type:"image/png"});navigator.share({files:[f],title:"棋譜"}).catch(function(){});};
$("bPrintClose").onclick=function(){$("printOv").classList.remove("on");};
$("bCopy").onclick=function(){
  var t=$("kifText").value;
  var ok=function(){toast("コピーしました");};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok,fallback);else fallback();
  function fallback(){var a=$("kifText");a.removeAttribute("readonly");a.select();try{document.execCommand("copy");ok();}catch(e){toast("コピーできませんでした");}a.setAttribute("readonly","");}
};
$("bEndClose").onclick=function(){$("endOv").classList.remove("on");};
$("bAgain").onclick=function(){$("endOv").classList.remove("on");if(st.tsume){tsRestart();return;}openStart();};
$("bEndMenu").onclick=function(){$("endOv").classList.remove("on");openStart();};
// 投了: 「新しく」の代わり (使う人に頼まれた)。押しまちがえないよう確かめてから。終わったあとは「もう一局」
$("bResign").onclick=function(){ac();if(st.tsume){$("tsMenuOv").classList.add("on");return;}if(st.over||st.sk){openStart();return;}$("resignOv").classList.add("on");};
$("bResignNo").onclick=function(){$("resignOv").classList.remove("on");};
$("bResignYes").onclick=function(){$("resignOv").classList.remove("on");if(st.over)return;
  cancelEngine();st.busy=false;st.over={winner:st.player^1,reason:"投了"};st.kif.push("投了");afterMove(null);};

// 駒落ち (2026-12 使う人に頼まれた「二枚落ちや四枚落ちなどで、水匠に本気で勝ちにいける」)。水匠が上手で、駒を落として先に指す
var HD=[["香落ち","香 1 枚"],["角落ち","角"],["飛車落ち","飛車"],["飛香落ち","飛車と香"],["二枚落ち","飛車と角"],["四枚落ち","飛・角・香 2 枚"],["六枚落ち","四枚落ち + 桂 2 枚"],["八枚落ち","六枚落ち + 銀 2 枚"],["十枚落ち","玉と歩だけ"]];
var pick={side:0,eng:0,hd:null};
function seg(id,key,P){var el=$(id);P=P||pick;el.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;P[key]=+b.dataset.v;mark();});
  function mark(){[].forEach.call(el.children,function(b){b.classList.toggle("on",+b.dataset.v===P[key]);});}mark();seg[id]=mark;}
seg("segSide","side");seg("segSkSide","side",skPk);seg("segSkOpp","opp",skPk);$("segSkSide").addEventListener("click",function(){ac();skMark();});
$("segSide").addEventListener("click",function(e){var b=e.target.closest("button");if(b&&b.dataset.v==="3"){ac();hdOpen();}cfgMark();});
function hdMark(){$("hdBtn").innerHTML=(pick.hd||"駒落ち")+"<small>"+(pick.hd?"あいてが先":"勝ちにいく")+"</small>";}
function hdOpen(){$("hdNote").textContent=engOf(pick.eng).name+"が駒を落として、先に指します。下へいくほど、勝ちやすくなります";$("hdList").innerHTML=HD.map(function(h){return '<button data-n="'+h[0]+'"'+(h[0]===pick.hd?' class="on"':'')+'><b>'+h[0]+'</b><small>'+h[1]+'</small></button>';}).join("");$("hdOv").classList.add("on");}
$("hdList").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();pick.hd=b.dataset.n;pick.side=3;hdMark();seg.segSide();cfgMark();$("hdOv").classList.remove("on");});
$("hdClose").onclick=function(){$("hdOv").classList.remove("on");if(!pick.hd){pick.side=0;seg.segSide();cfgMark();}};
// 相手をえらぶ (2026-12 使う人に頼まれた「相手をえらぶで足して」): 水匠 / つようら王。題字の下の版と、使えない端末での断り書きも合わせる
seg("segOpp","eng");
$("segOpp").addEventListener("click",function(){ac();oppMark();cfgMark();});
// 対局のタブには えらんだ物だけを 1 行で出し、変えるときは札 (#cfgOv) を開く (2026-12「タイトルの下側が混雑してきた」と言われた)
function cfgMark(){$("cfgOpp").textContent=engOf(pick.eng).name;$("cfgSide").textContent=["先手","後手","ふりごま",pick.hd||"駒落ち"][pick.side];}
$("bCfg").onclick=function(){ac();$("cfgOv").classList.add("on");};
$("cfgClose").onclick=function(){$("cfgOv").classList.remove("on");};
function oppMark(){
  seg.segOpp();var y=engOf(pick.eng);
  $("credit").textContent=y===TY?"つようら王11micro (MIT) / やねうら王 V10.00β (GPLv3)":"水匠5 (たややん) / やねうら王 V7.62 (GPLv3)";
  $("engNote").textContent=(y===TY?typeof Worker!=="undefined"&&typeof WebAssembly==="object":yoUsable(YO))?"":"この端末では"+y.name+"が使えないため、内蔵AI で指します"+(y===YO&&yoUsable(TY)?" (つようら王は使えます)":"");
}
// 使っているエンジンとライセンス (GPLv3・MIT)。文はアプリの中で開く (ホーム画面から開いたとき、外へ出ると戻るボタンが無い)
$("bLic").onclick=function(){ac();licShow(null);$("licOv").classList.add("on");};
function licShow(b){$("licList").hidden=!!b;$("licText").hidden=!b;$("licT").textContent=b?b.dataset.t:"使っているエンジン";$("licClose").textContent=b?"もどる":"とじる";if(!b)return;
  var p=$("licText");p.textContent="読み込んでいます";p.scrollTop=0;fetch(b.dataset.f).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(t){p.textContent=t;},function(){p.textContent="開けませんでした。ネットにつながっているときに、もう一度開いてください";});}
$("licList").addEventListener("click",function(e){var b=e.target.closest("button");if(b){ac();licShow(b);}});
$("licClose").onclick=function(){if($("licText").hidden)$("licOv").classList.remove("on");else licShow(null);};
function openStart(){
  if(st.sk)skLeave();
  var inGame=st.moves.length>0&&!st.over,g=load(),saved=!inGame&&st.moves.length===0&&g&&g.moves&&g.moves.length&&!g.over;
  var b=$("bResume");b.style.display=(inGame||saved)?"block":"none";b.textContent=inGame?(st.tsume?"詰将棋にもどる":"対局にもどる"):g&&Taikai.load(g.clk)?"大会のつづき":"つづきから";var nts="保存した詰将棋 ("+tsLoad().length+")";$("bTsList").textContent=nts;$("bMiruList").textContent="みてもらった棋譜 ("+miruLoad().length+")";startTab(START.tab);
  oppMark();skTab();
  hdMark();seg.segSide();cfgMark();$("bRecs").lastChild.textContent="保存した棋譜 ("+loadRecs().length+")";$("startOv").classList.add("on");
}
// 対局をはじめる。clk を渡すと大会モード (先手・後手・ふりごま・駒落ちは、どちらも上でえらんだ物)
function startGame(clk){if(pick.side===3&&!pick.hd){hdOpen();return;}var hd=pick.side===3?pick.hd:null,side=hd?0:pick.side===2?(Math.random()<.5?0:1):pick.side;
  try{localStorage.setItem("onishogi_pref",JSON.stringify(pick));}catch(e){}
  $("startOv").classList.remove("on");$("tkOv").classList.remove("on");var eng=useEng(pick.eng);
  if(eng!==1)yoLoad(engOf(eng)).catch(function(){});
  newGame(side,1,eng,hd?ShogiKifu.HANDI[hd]:null,null,clk);
  if(!clk)toast(hd?hd+" ・ "+aiName()+"から指します":side===0?"あなたは先手です":"あなたは後手です");}
$("bStart").onclick=function(){ac();startGame(null);};
$("bResume").onclick=function(){ac();$("startOv").classList.remove("on");if(st.moves.length&&!st.over)return;var g=load();if(g)resume(g);};

// ---------- 詰将棋 (盤面を自分で作って、水匠を玉方にして解く) ----------
function givesCheck(m){S.play(m);var c=S.inCheck();S.undo();return c;}
var TS_KEY="onishogi_tsume",TS_MAX=100,TS_DRAFT="onishogi_tsume_draft";
function tsLoad(){try{var a=JSON.parse(localStorage.getItem(TS_KEY)||"[]");return Array.isArray(a)?a:[];}catch(e){return [];}}
function tsSaveAll(a){try{localStorage.setItem(TS_KEY,JSON.stringify(a));return true;}catch(e){return false;}}
function tsRestart(){if(!st.tsume)return;var t=st.tsume;tsStart(t.sfen,t.n,t.id,t.q);}
function tsStart(sfen,n,id,q){
  edClose();$("startOv").classList.remove("on");$("tsOv").classList.remove("on");
  var eng=yoUsable(YO)?0:1;if(eng===0)yoLoad(YO).catch(function(){}); // 詰将棋の玉方は、いままでどおり水匠の名で (読みは core.js の詰将棋の読み)
  newGame(0,1,eng,sfen,{sfen:sfen,n:n||null,id:id||null,q:q||null});
  qzButtons();
}
// ---------- 詰将棋の問題 (2026-12 使う人に頼まれた「3・5・7・9手詰くらいの問題を出してほしい」→ のちに「3手と9手に特化して」。problems.js の TSQ。自作の問題) ----------
// えらんだ手数と、解いた問題の番号を onishogi_q に覚える。「詰将棋を解く」「つぎの問題」は、その手数でまだ解いていない問題を順に出す
var QZ={lv:3,done:{}};try{var q0=JSON.parse(localStorage.getItem("onishogi_q")||"null");if(q0){if(TSQ[q0.lv])QZ.lv=q0.lv;QZ.done=q0.done||{};}}catch(e){}
function qzSave(){try{localStorage.setItem("onishogi_q",JSON.stringify(QZ));}catch(e){}}
function qzDone(lv){return QZ.done[lv]||(QZ.done[lv]=[]);}
function qzPick(lv,after){var a=TSQ[lv]||[],d=qzDone(lv),n=a.length;if(!n)return -1;
  if(d.length>=n){QZ.done[lv]=[];d=QZ.done[lv];toast(lv+"手詰をぜんぶ解きました! もう一度はじめから");}
  for(var k=1;k<=n;k++){var i=((after==null?-1:after)+k)%n;if(d.indexOf(i)<0)return i;}return 0;}
function qzStart(lv,i){var a=TSQ[lv];if(!a||i<0)return;QZ.lv=lv;
  // 念のため、はじめから玉方の玉に王手がかかっている問題はとばす (2026-12 問題集にまちがって入っていた)
  for(var k=0;k<a.length;k++){S.setSfen(a[i]);if(!S.attacked(S.king[1],0))break;i=(i+1)%a.length;}
  qzSave();
  tsStart(a[i],lv,null,{lv:lv,i:i});toast(lv+"手詰 ・ 第"+(i+1)+"問 (全"+a.length+"問)");}
function qzNext(){var q=st.tsume&&st.tsume.q,lv=q?q.lv:QZ.lv;qzStart(lv,qzPick(lv,q?q.i:null));}
// 解けたら覚える (最短の手数でなくても、詰ませたら解いたことにする)
function qzMark(){var q=st.tsume&&st.tsume.q;if(!q||!st.over||st.over.winner!==0||!amOk())return;var d=qzDone(q.lv);if(d.indexOf(q.i)<0){d.push(q.i);qzSave();}}
function qzButtons(){var q=!!(st.tsume&&st.tsume.q),won=q&&st.over&&st.over.winner===0&&amOk();
  $("bNextQ").hidden=!q;$("tsNext").hidden=!q;$("bEndNext").hidden=!won;}
(function(){var el=$("segTsN");function mark(){[].forEach.call(el.children,function(b){b.classList.toggle("on",+b.dataset.v===QZ.lv);});}
  el.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();QZ.lv=+b.dataset.v;qzSave();mark();});mark();})();
$("bTsQ").onclick=function(){ac();qzStart(QZ.lv,qzPick(QZ.lv,null));};
$("bNextQ").onclick=function(){$("endOv").classList.remove("on");qzNext();};
$("tsNext").onclick=function(){$("tsMenuOv").classList.remove("on");qzNext();};
$("bEndNext").onclick=function(){ac();qzNext();};
// はじめる前の確かめ。だめなら理由の字を返す
function tsProblem(E){
  var a=Tsume.problems(E);if(a.length)return a[0];
  S.setSfen(Tsume.toSfen(E));
  if(S.attacked(S.king[1],0))return "玉方の玉に、はじめから王手がかかっています";
  var L=S.legalMoves(true).filter(givesCheck);if(!L.length)return "攻め方に王手になる手がありません";
  return null;
}
// 詰みを読む (5 秒)。水匠 (やねうら王) のふつうの読みは王手でない手も混ぜて詰ませるので、
// 詰将棋は core.js の「攻め方は王手だけ」の読みを裏の糸で使う。{mate: 手数 (0 = 見つからない), pv: 手順 (USI), timeout}
var TS_JUDGE=3000,TS_MS=5000,tsWk=null,tsId=0,tsCb={};
function tsWork(op,sfen,moves,time){
  return new Promise(function(res){var id=++tsId,req={id:id,op:op,sfen:sfen,moves:moves.slice(),time:time};
    var done=function(r){r.pv=r.pv||[];res(r);};
    if(typeof Worker!=="undefined"&&tsWk!==false){
      try{if(!tsWk){tsWk=new Worker("worker.js");tsWk.onmessage=function(e){var f=tsCb[e.data.id];delete tsCb[e.data.id];if(f)f(e.data.r);};
          tsWk.onerror=function(){tsWk=false;var a=tsCb;tsCb={};Object.keys(a).forEach(function(k){a[k]({move:0,plies:0,pv:[],timeout:true});});};}
        tsCb[id]=done;tsWk.postMessage(req);return;}catch(e){tsWk=false;}
    }
    setTimeout(function(){if(sfen)S.setSfen(sfen);else S.reset();for(var i=0;i<moves.length;i++)S.play(moves[i]);
      var r=op==="think"?S.think(time):op==="defend"?S.tsumeDefend(time):op==="judge"?S.tsumeJudge(moves.slice(),time):S.tsumeSolve(time);if(st.start||sfen)S.setSfen(st.start||sfen);else S.reset();for(var j=0;j<st.moves.length;j++)S.play(st.moves[j]);done(r);},30);
  });
}
// 手 (数) の並びを、その局面から USI の字に
function usiLine(sfen,moves,pv){S.setSfen(sfen);moves.forEach(function(m){S.play(m);});var o=[];for(var i=0;i<pv.length;i++){o.push(usi(pv[i]));S.play(pv[i]);}
  S.setSfen(st.start||sfen);st.moves.forEach(function(m){S.play(m);});return o;}
function tsSolve(sfen,ms){return tsWork("solve",sfen,[],ms||TS_MS).then(function(r){return {mate:r.plies,pv:usiLine(sfen,[],r.pv),timeout:r.timeout,depth:r.depth||0,exact:r.exact!==false,amari:r.amari,left:r.left};});}
// 詰チェックの答え (読み筋) を盤で追えるように、指し手と字にしておく。指せない手が来たらそこまで
function solOf(sf,r){
  var o={sfen:sf,mate:r.mate,exact:r.exact!==false,timeout:!!r.timeout,depth:r.depth||0,amari:r.amari,left:r.left?handNames(r.left):"",ms:[],tx:[]};if(!r.mate)return o;
  S.setSfen(sf);for(var i=0;i<(r.pv||[]).length;i++){var m=moveFromUsi(r.pv[i]);if(!m)break;o.ms.push(m);S.play(m);}
  S.setSfen(sf);o.tx=pvText(r.pv.slice(0,o.ms.length),99);return o;
}
// ---- 盤面づくり ----
var PAL=[8,7,6,5,4,3,2,1];
function edOpen(E,id,n,am){
  ckOff();pvClose();cancelEngine();$("startOv").classList.remove("on");$("tsOv").classList.remove("on");$("tsMenuOv").classList.remove("on");
  st.sk=null;st.player=0;st.moves=[];st.kif=[];st.over=null;st.busy=false;st.tsume=null;st.clk=null;st.start=null;st.evals=[];sel=null;dests=[];hintM=0;legal=[];studyReset();
  if(!E){try{E=Tsume.fromSfen(localStorage.getItem(TS_DRAFT)||"");}catch(e){}}
  if(!E){E=Tsume.empty();E.b[4]=24;} // はじめは玉方の玉 (5一) だけ
  ED.on=true;ED.E=E;ED.id=id||null;ED.pick=0;ED.res=n?{sfen:Tsume.toSfen(E),mate:n,exact:am!=null,amari:am,left:"",ms:[],tx:[]}:null;ED.step=0;ED.view="edit";ED.sel=-1;ED.hsel=0;
  document.body.classList.add("edit");$("editPanel").hidden=false;$("info").textContent="";
  build();edRender();
}
function edClose(){if(!ED.on)return;if(ED.busy){ED.more=(ED.more||0)+1;edBusy(false);}ED.on=false;document.body.classList.remove("edit");$("editPanel").hidden=true;}
function edSol(){if(!ED.E)return null;var sf=Tsume.toSfen(ED.E);return ED.res&&ED.res.sfen===sf&&ED.res.ms.length?ED.res:null;}
function solView(){return ED.view==="sol"&&!!edSol();}
function edRender(){
  var E=ED.E,sf=Tsume.toSfen(E),sol=solView()?edSol():null;S.setSfen(sf);
  if(!sol){ED.step=0;ED.view="edit";}else ED.sel=-1;
  if(sol)ED.hsel=0;
  sel=ED.sel>=0?{sq:cellSq(ED.sel)}:ED.hsel?{drop:ED.hsel}:null; // 動かすためにえらんだ駒・持ち駒を青く
  if(ED.step){for(var j=0;j<ED.step;j++)S.play(sol.ms[j]);st.moves=sol.ms.slice(0,ED.step);render(mTo(sol.ms[ED.step-1]));st.moves=[];} // 手順を追っているあいだは、その局面を見せる (動かした跡も)
  else render();
  sel=null;
  $("aiName").textContent="玉方";$("aiSide").textContent="持ち駒は残りの駒ぜんぶ";$("youSide").textContent=sol?"攻め方 (あなた)":"持ち駒は、駒をえらんでここを押す";
  // 駒をえらんでいるあいだ、置き先になる駒台を青く (自分の駒台 = 持ち駒にする・玉方の駒台 = 盤から外す)
  var bp=ED.sel>=0?Tsume.base(E.b[ED.sel]):ED.pick>0?ED.pick:0;
  $("botBar").classList.toggle("drop",!sol&&bp>0&&bp<8);$("topBar").classList.toggle("drop",!sol&&ED.sel>=0);
  $("botBar").classList.remove("turn");$("topBar").classList.remove("turn"); // つくっている最中は手番が無い
  setStatus(sol?(ED.step?"詰み手順 "+ED.step+" / "+sol.ms.length+"手":"詰み手順")+" ・ ▶ か盤を押すと進む":ED.sel>=0?"動かす先のマス・駒台を押す (もう一度押すと向きと成り)":ED.hsel?"持ち駒の"+Tsume.NAME[ED.hsel]+"を置くマスを押す":"駒をえらんでマスへ・盤の駒は押して動かせる");
  // 詰チェックで詰んだら、駒を置く物 (駒の列・持ち駒) はしまって手順を追う画面にする。「なおす」でもどる
  $("editPanel").classList.toggle("sol",!!sol);$("edCheck").querySelector(".lb").textContent=sol?"なおす":"詰チェック";$("edCheck").classList.toggle("fix",!!sol);
  var sb=$("edSol");sb.hidden=!sol;
  if(sol){$("solMove").textContent=ED.step?sol.tx[ED.step-1]:"問題の局面";$("solCount").textContent=(ED.step?ED.step+" / "+sol.ms.length+"手":sol.ms.length+"手の手順")+(sol.ms.length<sol.mate?" (読めた所まで)":"");
    $("solFirst").disabled=$("solPrev").disabled=ED.step===0;$("solNext").disabled=ED.step>=sol.ms.length;}
  [].forEach.call($("edPal").children,function(b){if(b.dataset.t)b.classList.toggle("on",+b.dataset.t===ED.pick);});
  // 置く駒の向き: 攻め方 (青・▲) / 玉方 (赤・△)。玉方のときは駒の列を逆さに見せる
  $("edPal").classList.toggle("gote",ED.side===1);$("edSide").innerHTML=ED.side?"<span>△</span>玉方":"<span>▲</span>攻め方";
  var m=$("edMsg");m.hidden=false;if(ED.busy)return;
  if(ED.res&&ED.res.sfen===sf)m.innerHTML=ED.res.mate?'<b class="ok">詰みあり '+ED.res.mate+'手</b> <small>'+(ED.res.exact?'王手の連続で読みました':'見つけた詰みの手数です。もっと短い詰みがあるかは読み切れていません'+(ED.res.ms.length!==ED.res.mate?'。手順は一例で、玉方のいちばん長い逃げ方とは限りません':''))+'・無駄合いは数えません</small>'+amNote(ED.res):ED.res.timeout?'<b class="ng">'+(ED.res.depth?ED.res.depth+'手までは詰みなし':'まだ詰みが見つかりません')+'</b><button class="ed-more">もっと読む</button>':'<b class="ng">王手の連続では詰みません</b>';
  else m.innerHTML='<small>できたら「詰チェック」で詰むか確かめられます</small>';
  try{localStorage.setItem(TS_DRAFT,sf);}catch(e){}
}
// 詰チェックの答えに足す、駒余りの知らせ (つくる人へ)
function amNote(r){
  if(r.amari===true)return '<span class="ed-am"><b>駒が余ります'+(r.left?" ("+r.left+")":"")+'</b><small>使い切って詰む形にすると完成です</small></span>';
  if(r.left)return '<span class="ed-am"><b>この手順では '+r.left+' が余ります</b><small>使い切る手順があるかは読み切れていません</small></span>';
  return "";
}
function edTap(i){
  var E=ED.E,p=E.b[i],k=ED.pick,err=null;
  if(ED.busy)return;
  if(solView()){var so=edSol();if(ED.step<so.ms.length)edGo(ED.step+1);else toast("⏮ で問題の局面にもどります");return;} // 手順を追っているあいだは、盤を押すと 1 手すすむ
  if(k===-1&&p){E.b[i]=0;ED.sel=-1;edRender();return;} // 「消す」をえらんでいれば消す
  if(ED.hsel){ // 持ち駒をえらんでいる: 空いたマスへ置く (向きは切りかえのとおり)。駒のあるマスならそちらをえらぶ
    var t=ED.hsel;ED.hsel=0;
    if(p){ED.sel=i;edRender();return;}
    var q1=t+(ED.side?16:0);E.h[t]--;err=Tsume.canPut(E,i,q1);if(err){E.h[t]++;ED.hsel=t;toast(err);return;}
    E.b[i]=q1;pachi(true);edRender();return;
  }
  if(ED.sel>=0){ // 盤の駒をえらんでいる: 同じマスなら向き・成りを変える、空いたマスへは動かす、ほかの駒ならそちらをえらぶ
    var f=ED.sel,q0=E.b[f];
    if(f===i){E.b[i]=Tsume.cycle(E,i);if(!E.b[i])ED.sel=-1;pachi(false);}
    else if(!p){E.b[f]=0;err=Tsume.canPut(E,i,q0);if(err){E.b[f]=q0;toast(err);return;}E.b[i]=q0;ED.sel=-1;pachi(true);}
    else ED.sel=i;
    edRender();return;
  }
  if(p){ED.sel=i;edRender();return;} // 盤の駒を押すとえらぶ (次に押したマスへ動かす)
  if(k>0){
    var q=k+(ED.side?16:0); // 向きは「攻め方 / 玉方」の切りかえで決める
    err=Tsume.canPut(E,i,q);if(err){toast(err+(/二歩|動けない/.test(err)&&!Tsume.canPut(E,i,q^16)?" (左の「"+(ED.side?"攻め方":"玉方")+"」に切りかえると置けます)":""));return;}
    E.b[i]=q;pachi(true);edRender();return;
  }
  if(k!==-1)toast("下の駒をえらんでから、マスを押してください");
}
$("edPal").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();ED.sel=-1;ED.hsel=0;
  if(b.id==="edSide"){ED.side^=1;edRender();return;} // 攻め方 ⇄ 玉方 (使う人に頼まれた。前は二歩などのとき自動で向きを変えず、玉方に置けなかった)
  var t=+b.dataset.t;ED.pick=ED.pick===t?0:t;edRender();});
// 持ち駒 (使う人に頼まれた。前は盤の下の「あなたの持ち駒」の欄で ＋/− していた):
// 盤の駒か下の駒の列をえらんでから自分の駒台を押すと持ち駒になる。玉方の駒台を押すと盤から外す (外した駒は玉方の持ち駒になる)
// 持ち駒を押すとえらび、空いたマスを押すと盤へ置く。「消す」をえらんで持ち駒を押すと 1 つ減る
function edStand(g,t){
  if(!ED.on||ED.busy||solView())return;
  var E=ED.E;
  if(ED.sel>=0){
    var f=ED.sel,b=Tsume.base(E.b[f]);
    if(g===0){if(b===8){toast("玉は持ち駒にできません");return;}E.b[f]=0;E.h[b]++;}
    else E.b[f]=0;
    ED.sel=-1;pachi(true);edRender();return;
  }
  if(g===0&&ED.pick>0){if(ED.pick===8){toast("玉は持ち駒にできません");return;}var err=Tsume.handAdd(E,ED.pick,1);if(err)toast(err);else pachi(true);edRender();return;}
  if(g===0&&t){if(ED.pick===-1)Tsume.handAdd(E,t,-1);else ED.hsel=ED.hsel===t?0:t;edRender();return;}
  toast(g===0?"盤の駒か下の駒をえらんでから押すと、持ち駒になります":"盤の駒をえらんでから押すと、盤から外せます");
}
$("botBar").addEventListener("click",function(e){if(!ED.on)return;ac();var h=e.target.closest(".hk");edStand(0,h?+h.dataset.t:0);});
$("topBar").addEventListener("click",function(e){if(!ED.on)return;ac();edStand(1,0);});
function edGo(n){var so=edSol();if(!so)return;n=Math.max(0,Math.min(so.ms.length,n));var fw=n>ED.step;ED.step=n;edRender();if(fw&&n)pachi(!mDrop(so.ms[n-1]));}
$("solFirst").onclick=function(){edGo(0);};$("solPrev").onclick=function(){edGo(ED.step-1);};$("solNext").onclick=function(){edGo(ED.step+1);};
$("edBack").onclick=function(){edClose();openStart();};
$("edClear").onclick=function(){if(ED.busy)return;if(!confirm("盤の駒と持ち駒を全部消しますか?"))return;ED.E=Tsume.empty();ED.E.b[4]=24;ED.pick=0;ED.sel=-1;ED.hsel=0;ED.view="edit";edRender();};
function edBusy(on,msg){ED.busy=on;if(msg)$("edMsg").hidden=false;[].forEach.call(document.querySelectorAll("#editPanel .ed-btns button, #editPanel .ed-main button"),function(b){b.disabled=on;});if(msg)$("edMsg").innerHTML=msg;}
// 「もっと読む」: 5 秒で読み切れなかったら、止めるまで読みつづける (255 手まで)。1.5 秒ずつ区切って、そのたびに「N手までは詰みなし」を出す。
// 読んだ所は裏の糸の表に残るので、区切っても最初からにはならない。「止める」は次の区切りを待たずにすぐもどす
var TS_STEP=1500;
function moreMsg(d){return '<b>'+(d?d+'手までは詰みなし':'読んでいます')+'</b><span class="think"><i></i><i></i><i></i></span><button class="ed-stop">止める</button>';}
function edMore(){
  var sf=Tsume.toSfen(ED.E),tok=ED.more=(ED.more||0)+1,res=ED.res;if(!res||res.sfen!==sf)return;
  edBusy(true,moreMsg(res.depth));
  (function step(){tsSolve(sf,TS_STEP).then(function(r){
    if(ED.more!==tok)return; // 止めた・盤を変えた
    if(!ED.on||Tsume.toSfen(ED.E)!==sf){ED.more=tok+1;edBusy(false);return;}
    if(r.mate||!r.timeout){ED.more=tok+1;ED.res=solOf(sf,r);amKeep(sf,r.amari);ED.step=0;ED.view=ED.res.ms.length?"sol":"edit";edBusy(false);edRender();return;}
    res.depth=Math.max(res.depth||0,r.depth);$("edMsg").innerHTML=moreMsg(res.depth);step();
  },function(){if(ED.more!==tok)return;ED.more=tok+1;edBusy(false);edRender();toast("調べられませんでした");});})();
}
$("edMsg").addEventListener("click",function(e){
  if(e.target.closest(".ed-more")){ac();edMore();}
  else if(e.target.closest(".ed-stop")){ac();ED.more=(ED.more||0)+1;edBusy(false);edRender();}
});
$("edCheck").onclick=function(){
  if(ED.busy)return;
  if(solView()){ED.view="edit";ED.step=0;edRender();return;} // 「なおす」: 駒を置く画面にもどる
  ED.sel=-1;ED.hsel=0;
  if(edSol()){ED.view="sol";ED.step=0;edRender();return;} // 同じ局面をもう調べてあれば、読み直さない
  var err=tsProblem(ED.E);edRender();if(err){toast(err);return;}
  var sf=Tsume.toSfen(ED.E);
  edBusy(true,'王手の連続で詰むかを読んでいます <span class="think"><i></i><i></i><i></i></span>');
  ED.step=0;tsSolve(sf).then(function(r){ED.res=solOf(sf,r);amKeep(sf,r.amari);ED.view=ED.res.ms.length?"sol":"edit";},function(){ED.res=null;toast("調べられませんでした");}).then(function(){edBusy(false);if(ED.on)edRender();});
};
$("edSave").onclick=function(){
  var err=Tsume.problems(ED.E)[0];if(err){toast(err);return;}
  var sf=Tsume.toSfen(ED.E),n=ED.res&&ED.res.sfen===sf?ED.res.mate||null:null,am=n&&ED.res.amari!=null?ED.res.amari:undefined,a=tsLoad(),d=new Date(),pad=function(x){return ("0"+x).slice(-2);};
  var date=d.getFullYear()+"/"+pad(d.getMonth()+1)+"/"+pad(d.getDate()),old=ED.id&&a.filter(function(x){return x.id===ED.id;})[0];
  if(old){old.sfen=sf;old.n=n;old.am=am;old.date=date;}else{ED.id=Date.now();a.unshift({id:ED.id,sfen:sf,n:n,am:am,date:date});if(a.length>TS_MAX)a.length=TS_MAX;}
  toast(tsSaveAll(a)?(old?"上書きしました":"保存しました")+(am?" ・ 駒が余ります":""):"保存できませんでした");
};
$("edGo").onclick=function(){
  var err=tsProblem(ED.E);edRender();if(err){toast(err);return;}
  var sf=Tsume.toSfen(ED.E),n=ED.res&&ED.res.sfen===sf?ED.res.mate:null;
  if(ED.res&&ED.res.sfen===sf&&!n&&!confirm("王手の連続で詰む手順が見つかりませんでした。それでもはじめますか?"))return;
  tsStart(sf,n,ED.id);
};
// ---- 保存した詰将棋の一覧 ----
// 駒が余る問題には札を出す。問題は消さず、いままでどおり解ける。前の版で保存した問題は am (true 余る / false 余らない) が無いので、
// 一覧を開いたときに裏で 1 題ずつ調べて覚える (読み切れなければ何も出さず、次に開いたときにまた調べる)
var AMQ={tok:0,seen:{}};
function amKeep(sf,am){if(am==null)return;var a=tsLoad(),ch=false;a.forEach(function(x){if(x.sfen===sf&&x.am!==am){x.am=am;ch=true;}});if(ch)tsSaveAll(a);}
function amMark(){var a=tsLoad();[].forEach.call(document.querySelectorAll("#tsList .tsr"),function(el){var r=a.filter(function(x){return x.id===+el.dataset.id;})[0],b=el.querySelector(".tsam");if(r&&b)b.hidden=r.am!==true;});}
function amScan(){
  var tok=++AMQ.tok;
  (function next(){
    if(tok!==AMQ.tok||!$("tsOv").classList.contains("on"))return;
    var r=tsLoad().filter(function(x){return x.am==null&&!AMQ.seen[x.sfen];})[0];if(!r)return;AMQ.seen[r.sfen]=1;
    S.setSfen(r.sfen);var bad=S.king[1]===0||S.attacked(S.king[1],0);posReset();st.moves.forEach(function(m){S.play(m);});if(bad){next();return;} // 詰将棋になっていない局面は見ない
    tsWork("solve",r.sfen,[],1000).then(function(x){if(x.plies)amKeep(r.sfen,x.amari);amMark();next();});
  })();
}
function miniBoard(sfen){
  var E=Tsume.fromSfen(sfen);if(!E)return "";var h='<div class="mini">';
  for(var i=0;i<81;i++){var p=E.b[i];h+='<i'+(p>16?' class="g"':'')+'>'+(p?NAME[p&15]:"")+'</i>';}
  return h+'</div>';
}
function handLine(sfen){var E=Tsume.fromSfen(sfen),s="";if(!E)return "";[7,6,5,4,3,2,1].forEach(function(t){if(E.h[t])s+=Tsume.NAME[t]+(E.h[t]>1?E.h[t]:"");});return s||"なし";}
function tsOpenList(){
  var a=tsLoad();
  $("tsNote").textContent=a.length?a.length+" 題 ・ 「とく」で解く・「なおす」で盤面を直す":"まだありません。「詰将棋をつくる」で作って保存できます";
  $("tsList").innerHTML=a.map(function(r){return '<div class="tsr" data-id="'+r.id+'">'+miniBoard(r.sfen)+'<div class="tsi"><b>'+(r.n?r.n+"手詰":"手数は未確認")+'<em class="tsam"'+(r.am===true?"":" hidden")+'>駒が余ります</em></b><span>持ち駒 '+esc(handLine(r.sfen))+'</span><span>'+esc(r.date||"")+'</span><div class="tsb"><button class="tsgo">とく</button><button class="tsed">なおす</button><button class="tsdel">消す</button></div></div></div>';}).join("");
  $("tsOv").classList.add("on");AMQ.seen={};amScan();
}
$("tsList").addEventListener("click",function(e){
  var row=e.target.closest(".tsr");if(!row)return;var id=+row.dataset.id,a=tsLoad(),r=a.filter(function(x){return x.id===id;})[0];if(!r)return;ac();
  if(e.target.closest(".tsgo"))tsStart(r.sfen,r.n,r.id);
  else if(e.target.closest(".tsed"))edOpen(Tsume.fromSfen(r.sfen),r.id,r.n,r.am);
  else if(e.target.closest(".tsdel")){if(!confirm("この詰将棋を消しますか?"))return;tsSaveAll(a.filter(function(x){return x.id!==id;}));tsOpenList();}
});
$("bTsMake").onclick=function(){ac();edOpen();};
$("bTsList").onclick=function(){ac();tsOpenList();};
// はじめの札のタブ: 対局 / 詰将棋 (使う人がくれた見本の画面に合わせた)。えらんだタブは覚える
var START={tab:"game"};try{START.tab={tsume:"tsume",kifu:"kifu",senkei:"senkei"}[localStorage.getItem("onishogi_tab")]||"game";}catch(e){}
function startTab(t){START.tab=t;try{localStorage.setItem("onishogi_tab",t);}catch(e){}
  [].forEach.call($("startTabs").children,function(b){var on=b.dataset.tab===t;b.classList.toggle("on",on);b.setAttribute("aria-selected",on?"true":"false");});
  $("tabGame").hidden=t!=="game";$("tabTsume").hidden=t!=="tsume";$("tabKifu").hidden=t!=="kifu";$("tabSenkei").hidden=t!=="senkei";}
$("startTabs").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;ac();startTab(b.dataset.tab);});
$("bTsClose").onclick=function(){$("tsOv").classList.remove("on");openStart();};
// 詰将棋のメニュー (投了のボタンの代わり)
$("tsAgain").onclick=function(){$("tsMenuOv").classList.remove("on");tsRestart();};
$("tsEdit").onclick=function(){$("tsMenuOv").classList.remove("on");var t=st.tsume;if(t)edOpen(Tsume.fromSfen(t.sfen),t.id,t.n,(tsLoad().filter(function(x){return x.id===t.id&&x.sfen===t.sfen;})[0]||{}).am);};
$("tsHome").onclick=function(){$("tsMenuOv").classList.remove("on");openStart();};
$("tsCont").onclick=function(){$("tsMenuOv").classList.remove("on");};
window.__app.tsume=function(){return {step:ED.step,sol:edSol()?edSol().tx:null,ed:ED.on,sfen:ED.on?Tsume.toSfen(ED.E):null,st:st.tsume,moves:st.moves.length,over:st.over,legal:legal.map(usi),cands:anaLive().map(function(c){return c.pv[0];}),status:$("status").textContent};};
window.__app.tsTime=function(a,b){TS_MS=a;TS_STEP=b;}; // テストで「5 秒で読み切れない」を作る
window.__app.think=function(ms){AI_MS=ms;}; // テストで 1 局を早く終わらせる
window.__app.edSet=function(sfen){ED.E=Tsume.fromSfen(sfen);edRender();};

window.addEventListener("resize",function(){var w=boardEl.getBoundingClientRect().width;boardEl.style.setProperty("--cell",(w/9)+"px");});

// init
try{var pf=JSON.parse(localStorage.getItem("onishogi_pref")||"null");if(pf){pick.side=pf.side;pick.eng=pf.eng===2?2:0;if(HD.some(function(h){return h[0]===pf.hd;}))pick.hd=pf.hd;else if(pick.side===3)pick.side=0;}}catch(e){}
buildBook();S.reset();build();render();setStatus("");
openStart();
if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost")){
  navigator.serviceWorker.register("sw.js").then(function(reg){
    if(window.crossOriginIsolated)return;
    var reload=function(){try{if(sessionStorage.getItem("coiReload"))return;sessionStorage.setItem("coiReload","1");}catch(e){return;}location.reload();};
    if(navigator.serviceWorker.controller)reload();
    else navigator.serviceWorker.addEventListener("controllerchange",reload);
  }).catch(function(){});
}
if(window.crossOriginIsolated){try{sessionStorage.removeItem("coiReload");}catch(e){}}
})();
