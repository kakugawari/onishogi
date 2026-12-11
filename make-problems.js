/* make-problems.js — 詰将棋の問題 (problems.js) を作る道具。アプリでは使わない
 * でたらめに駒を並べた局面を core.js の詰みの読みで解き、よい問題だけを残す:
 *   手数がちょうど 3〜9 手でいちばん短いと確かめられた・攻め方の手順のどの手にもほかに詰む王手が無い (余詰なし)・
 *   詰め上がりで攻め方の持ち駒が残らない (駒余りなし)・盤の攻め方の駒はどれを外しても詰まない (使わない駒なし)
 * 使い方: node make-problems.js 種 ほしい数 出力ファイル(jsonl) 時間ms 最小手数
 * 1 行ずつ {"sfen":..., "n":手数} を足す。できた問題は手で problems.js に写す */
// 読みの中の prove (玉方の番から「r 手以内で詰むか」) を使いたいので、core.js を読みこむときに入口を 1 つ足す
const S=(function(){const fs=require('fs');let src=fs.readFileSync(__dirname+'/core.js','utf8');
  src=src.replace('return {hash:','var __dbg={prove:function(o,r,ms){nodes=0;stopF=false;deadline=now()+ms;tgen=(tgen+1)&255;var s=prove(o,r);return {s:s};}};\nreturn {__dbg:__dbg,hash:');
  const m={exports:{}};new Function('module','exports','require',src)(m,m.exports,require);return m.exports;})();
const T=require('./tsume.js');
let seed=+process.argv[2]||1;const want=+process.argv[3]||200;const out=process.argv[4];
function rnd(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;}
function ri(n){return Math.floor(rnd()*n);}
const fs=require('fs');const MINN=+process.argv[6]||7;
function pick(a){return a[ri(a.length)];}
function mk(){
  const E=T.empty();const kr=ri(3),kc=pick([0,1,2,3,4,5,6,7,8,0,8,1,7]);
  E.b[kr*9+kc]=8+16;
  const near=(d)=>{for(let k=0;k<20;k++){const r=kr+ri(2*d+1)-d,c=kc+ri(2*d+1)-d;if(r<0||r>8||c<0||c>8)continue;const i=r*9+c;if(!E.b[i])return i;}return -1;};
  const nd=1+ri(4);for(let k=0;k<nd;k++){const i=near(2);if(i<0)continue;const p=pick([1,1,2,3,4,5,5,4,6,7,9])+16;if(!T.canPut(E,i,p))E.b[i]=p;}
  const na=2+ri(3);for(let k=0;k<na;k++){const i=near(3);if(i<0)continue;const p=pick([1,2,3,4,5,6,7,14,15,9,4,5]);if(!T.canPut(E,i,p))E.b[i]=p;}
  const nh=1+ri(3);for(let k=0;k<nh;k++){const t=pick([1,2,3,4,5,6,7,4,5]);T.handAdd(E,t,1);}
  return E;
}
function checks(){const r=[];for(const m of S.legalMoves()){S.play(m);if(S.inCheck())r.push(m);S.undo();}return r;}
// 攻め方の手順の各手で、ほかに r 手以内で詰む王手が無いか
function unique(pv,N){
  let ok=true,k=0;
  for(;k<pv.length;k++){
    if(k%2===0){const r=N-k;
      for(const m of checks()){if(m===pv[k])continue;S.play(m);
        let s;if(r===1){s=S.legalMoves().length===0?1:-1;}else{s=S.__dbg.prove(false,r-1,1500).s;}
        S.undo();if(s!==-1){ok=false;break;}}
      if(!ok)break;}
    S.play(pv[k]);
  }
  for(let j=0;j<k;j++)S.undo();
  return ok;
}
const res=[];const seen=new Set();let tries=0;const t0=Date.now();
while(res.length<want&&Date.now()-t0<(+process.argv[5]||600000)){
  tries++;const E=mk();if(T.problems(E).length)continue;const sf=T.toSfen(E);if(seen.has(sf))continue;seen.add(sf);
  S.setSfen(sf);if(S.inCheck())continue;
  let r=S.tsumeSolve(40);if(!r.plies||r.plies>9||r.plies<MINN)continue;
  r=S.tsumeSolve(1500);if(!r.exact||r.plies<3||r.plies>9||r.pv.length!==r.plies)continue;
  // 駒余り (詰め上がりで攻め方の持ち駒が残る) は外す
  for(const m of r.pv)S.play(m);let left=0;for(let t=1;t<8;t++)left+=S.hand[0][t];const mated=S.legalMoves().length===0;for(const m of r.pv)S.undo();
  if(left||!mated)continue;
  if(!unique(r.pv,r.plies))continue;
  // 使わない攻め方の駒が盤に無いか (どれを外しても N 手では詰まない)
  let need=true;for(let i=0;i<81&&need;i++){const p=E.b[i];if(!p||p>16||(p&15)===8)continue;const F=T.clone(E);F.b[i]=0;S.setSfen(T.toSfen(F));if(S.inCheck()){continue;}if(S.__dbg.prove(true,r.plies,1500).s!==-1)need=false;}
  S.setSfen(sf);if(!need)continue;
  res.push({sfen:sf,n:r.plies});fs.appendFileSync(out,JSON.stringify({sfen:sf,n:r.plies})+"\n");
}
console.error('tries',tries,'found',res.length,res.map(x=>x.n).join(','));
