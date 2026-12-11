/* make-problems.js — 詰将棋の問題 (problems.js) を作る・確かめる道具。アプリでは使わない
 * でたらめに駒を並べた局面を core.js の詰みの読みで解き、check() を通った局面だけを残す。
 * check() は 読みが時間切れのときも通さない (timeout:true。重い所では時間をのばして読み直す)。tsume.test.js でも problems.js の全問に使う (問題集を手で直したときも同じ物差しで見る)
 * 使い方: node make-problems.js 種 ほしい数 出力ファイル(jsonl) 時間ms 最小手数
 * 1 行ずつ {"sfen":..., "n":手数} を足す。できた問題は problems.js に写す */
const fs=require('fs');
// 読みの中の prove (玉方の番から「r 手以内で詰むか」) を使いたいので、core.js を読みこむときに入口を 1 つ足す
const S=(function(){let src=fs.readFileSync(__dirname+'/core.js','utf8');
  src=src.replace('return {hash:','var __dbg={prove:function(o,r,ms){nodes=0;stopF=false;deadline=now()+ms;tgen=(tgen+1)&255;var s=prove(o,r);return {s:s};},reset:function(){ttInit();tTy.fill(0);tgen=0;}};\nreturn {__dbg:__dbg,hash:');
  const m={exports:{}};new Function('module','exports','require',src)(m,m.exports,require);return m.exports;})();
const T=require('./tsume.js');

// 玉方の玉に王手がかかっているか。S.inCheck() は「手番の側 (攻め方。玉が無い)」を見るので使えない
// (2026-12 これを取りちがえて、はじめから王手がかかった問題が 134 問中 62 問入った)
function goteInCheck(){return S.attacked(S.king[1],0);}
// 攻め方の王手 (指したあと玉方の玉に利いている手) だけ
function checks(){const r=[];for(const m of S.legalMoves()){S.play(m);if(goteInCheck())r.push(m);S.undo();}return r;}
// 攻め方の手順の各手で、ほかに残りの手数以内で詰む王手が無いか (余詰なし)。読みきれないときも「ある」とみなす
function unique(pv,N,ms){
  let ok=true,k=0;unique.to=false;
  for(;k<pv.length;k++){
    if(k%2===0){const r=N-k;
      for(const m of checks()){if(m===pv[k])continue;S.play(m);
        const s=r===1?(S.legalMoves().length===0?1:-1):S.__dbg.prove(false,r-1,ms).s;
        S.undo();if(s!==-1){ok=false;if(s===0)unique.to=true;break;}}
      if(!ok)break;}
    S.play(pv[k]);
  }
  for(let j=0;j<k;j++)S.undo();
  return ok;
}
// よい問題か。{ok:true,n} か {ok:false,why}
function check(sf,ms){
  ms=ms||1500;
  S.__dbg.reset(); // 読みの表を空にしてから見る (前に見た局面の読みが残っていると、同じ局面でも答えが変わることがあった)
  const E=T.fromSfen(sf);if(!E)return {ok:false,why:'SFEN が読めない'};
  if(T.toSfen(E)!==sf)return {ok:false,why:'玉方の持ち駒が「残りぜんぶ」でない'};
  if(T.problems(E).length)return {ok:false,why:T.problems(E)[0]};
  if(T.kingAt(E,false)>=0)return {ok:false,why:'攻め方の玉がある'};
  for(let i=0;i<81;i++){const p=E.b[i];if(!p)continue;const F=T.clone(E);F.b[i]=0;const w=T.canPut(F,i,p);if(w)return {ok:false,why:w};} // 行き所のない駒・二歩・駒の数
  S.setSfen(sf);
  if(S.side!==0)return {ok:false,why:'攻め方の手番でない'};
  if(goteInCheck())return {ok:false,why:'はじめから王手がかかっている'};
  const r=S.tsumeSolve(ms);
  if(!r.plies)return {ok:false,why:'詰まない'};
  if(r.plies<3||r.plies>9||r.pv.length!==r.plies)return {ok:false,why:'手数がちょうどでない ('+r.plies+')'};
  if(!r.exact)return {ok:false,why:'いちばん短いか読みきれない',timeout:true};
  // 駒余り (詰め上がりで攻め方の持ち駒が残る) と、詰め上がりが本当に詰みか
  for(const m of r.pv)S.play(m);let left=0;for(let t=1;t<8;t++)left+=S.hand[0][t];const mated=S.legalMoves().length===0&&goteInCheck();for(const m of r.pv)S.undo();
  if(!mated)return {ok:false,why:'手順の最後が詰みでない'};
  if(left)return {ok:false,why:'駒が余る'};
  // 手順の攻め方の手はすべて王手
  let allChk=true;for(let k=0;k<r.pv.length;k++){S.play(r.pv[k]);if(k%2===0&&!goteInCheck())allChk=false;}for(const m of r.pv)S.undo();
  if(!allChk)return {ok:false,why:'王手でない手がある'};
  if(!unique(r.pv,r.plies,ms))return unique.to?{ok:false,why:'余詰が無いか読みきれない',timeout:true}:{ok:false,why:'余詰がある'};
  // 使わない攻め方の駒が盤に無いか (どれを外しても その手数では詰まない)
  for(let i=0;i<81;i++){const p=E.b[i];if(!p||p>16)continue;const F=T.clone(E);F.b[i]=0;S.setSfen(T.toSfen(F));
    if(goteInCheck())continue;const s=S.__dbg.prove(true,r.plies,ms).s;
    if(s!==-1){S.setSfen(sf);return s===0?{ok:false,why:'使わない駒が無いか読みきれない',timeout:true}:{ok:false,why:'使わない駒がある'};}}
  S.setSfen(sf);
  return {ok:true,n:r.plies};
}
module.exports={check:check};

if(require.main===module){
  let seed=+process.argv[2]||1;const want=+process.argv[3]||200;const out=process.argv[4];const MS=+process.argv[5]||600000;const MINN=+process.argv[6]||3;
  const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const ri=(n)=>Math.floor(rnd()*n),pick=(a)=>a[ri(a.length)];
  const mk=()=>{
    const E=T.empty();const kr=ri(3),kc=pick([0,1,2,3,4,5,6,7,8,0,8,1,7]);E.b[kr*9+kc]=8+16;
    const near=(d)=>{for(let k=0;k<20;k++){const r=kr+ri(2*d+1)-d,c=kc+ri(2*d+1)-d;if(r<0||r>8||c<0||c>8)continue;const i=r*9+c;if(!E.b[i])return i;}return -1;};
    const big=MINN>=7;
    const nd=(big?1:0)+ri(4);for(let k=0;k<nd;k++){const i=near(2);if(i<0)continue;const p=pick([1,1,2,3,4,5,5,4,6,7,9])+16;if(!T.canPut(E,i,p))E.b[i]=p;}
    const na=(big?2:1)+ri(big?3:4);for(let k=0;k<na;k++){const i=near(3);if(i<0)continue;const p=pick([1,2,3,4,5,6,7,14,15,9,4,5]);if(!T.canPut(E,i,p))E.b[i]=p;}
    const nh=(big?1:0)+ri(big?3:4);for(let k=0;k<nh;k++)T.handAdd(E,pick([1,2,3,4,5,6,7,4,5]),1);
    return E;
  };
  const seen=new Set();let tries=0,found=0;const t0=Date.now();
  while(found<want&&Date.now()-t0<MS){
    tries++;const E=mk();if(T.problems(E).length)continue;const sf=T.toSfen(E);if(seen.has(sf))continue;seen.add(sf);
    S.setSfen(sf);if(goteInCheck())continue;
    const r=S.tsumeSolve(40);if(!r.plies||r.plies>9||r.plies<MINN)continue; // 速いふるい
    const c=check(sf);if(!c.ok)continue;
    found++;fs.appendFileSync(out,JSON.stringify({sfen:sf,n:c.n})+"\n");
  }
  console.error('tries',tries,'found',found);
}
