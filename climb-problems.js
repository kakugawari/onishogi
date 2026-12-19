/* climb-problems.js — 9手詰の問題を山登りで探す道具 (アプリでは使わない。2026-12 9手詰を増やすときに作った)
 * でたらめな局面から 駒を動かす・足す・消す・成る・玉を動かす・持ち駒を増減 をくり返し、詰みの手数 (30 ミリ秒の読み) を 9 に近づける。
 * 詰め上がりに持ち駒が余るときは 0.5 点下げる。9 になったら make-problems.js の check() (はじめに短い時間でふるい、通りそうなら 1.5 秒) を通ったものだけ残す。
 * 使い方: node climb-problems.js 種 出力ファイル(jsonl) 時間ms 。できた問題は problems.js の 9手の後ろに足す (左右を返して同じ形は外す) */
const R=__dirname+'/';
const {check}=require(R+'make-problems.js');
const T=require(R+'tsume.js');
const fs=require('fs');
// core を別に読む (make-problems.js と同じ物は内部なので、ここでもう一つ)
const S=(function(){let src=fs.readFileSync(R+'core.js','utf8');const m={exports:{}};new Function('module','exports','require',src)(m,m.exports,require);return m.exports;})();
let seed=+process.argv[2]||1;const out=process.argv[3];const MS=+process.argv[4]||600000;const TARGET=9;
const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const ri=(n)=>Math.floor(rnd()*n),pick=(a)=>a[ri(a.length)];
const gic=()=>S.attacked(S.king[1],0);
function score(E){if(T.problems(E).length)return -1;if(T.kingAt(E,false)>=0)return -1;const sf=T.toSfen(E);S.setSfen(sf);if(gic())return -1;
  const r=S.tsumeSolve(30);if(!r.plies)return 0;if(r.plies!==r.pv.length)return r.plies-0.5;
  for(const m of r.pv)S.play(m);let left=0;for(let t=1;t<8;t++)left+=S.hand[0][t];for(const m of r.pv)S.undo();return left?r.plies-0.5:r.plies;}
function kpos(E){return T.kingAt(E,true);}
function near(E,d){const k=kpos(E),kr=Math.floor(k/9),kc=k%9;for(let t=0;t<20;t++){const r=kr+ri(2*d+1)-d,c=kc+ri(2*d+1)-d;if(r<0||r>8||c<0||c>8)continue;const i=r*9+c;if(!E.b[i])return i;}return -1;}
function mutate(E0){const E=T.clone(E0);const op=ri(9);
  const pcs=[];for(let i=0;i<81;i++)if(E.b[i]&&(E.b[i]&15)!==8)pcs.push(i);
  if(op<=1&&pcs.length){const i=pick(pcs);const p=E.b[i];E.b[i]=0;const j=near(E,3);if(j<0||T.canPut(E,j,p))return null;E.b[j]=p;}
  else if(op===2&&pcs.length){E.b[pick(pcs)]=0;}
  else if(op===3){const j=near(E,3);if(j<0)return null;const p=pick([1,2,3,4,5,6,7,14,15,9,4,5]);if(T.canPut(E,j,p))return null;E.b[j]=p;}
  else if(op===4){const j=near(E,2);if(j<0)return null;const p=pick([1,1,2,3,4,5,5,4,6,7,9])+16;if(T.canPut(E,j,p))return null;E.b[j]=p;}
  else if(op===5){const t=pick([1,2,3,4,5,6,7,4,5]);if(T.used(E,t)>=T.MAX[t])return null;E.h[t]++;}
  else if(op===6){const ts=[1,2,3,4,5,6,7].filter(t=>E.h[t]>0);if(!ts.length)return null;E.h[pick(ts)]--;}
  else if(op===7){const k=kpos(E);const kr=Math.floor(k/9),kc=k%9;const r=kr+ri(3)-1,c=kc+ri(3)-1;if(r<0||r>8||c<0||c>8)return null;const j=r*9+c;if(E.b[j])return null;E.b[k]=0;E.b[j]=24;}
  else if(op===8&&pcs.length){const i=pick(pcs);const p=E.b[i];const t=p&15;let q;if(t>8)q=p-8;else if([1,2,3,4,6,7].includes(t))q=p+8;else return null;E.b[i]=0;if(T.canPut(E,i,q)){E.b[i]=p;return null;}E.b[i]=q;}
  else return null;
  return E;}
function start(){const E=T.empty();const kr=ri(3),kc=pick([0,1,2,3,4,5,6,7,8,0,8,1,7]);E.b[kr*9+kc]=24;
  for(let k=0;k<1+ri(3);k++){const i=near(E,2);if(i>=0){const p=pick([1,2,3,4,5,4,5,6,7])+16;if(!T.canPut(E,i,p))E.b[i]=p;}}
  for(let k=0;k<2+ri(3);k++){const i=near(E,3);if(i>=0){const p=pick([1,2,3,4,5,6,7,14,15,4,5]);if(!T.canPut(E,i,p))E.b[i]=p;}}
  for(let k=0;k<1+ri(3);k++)T.handAdd(E,pick([1,2,3,4,5,6,7,4,5]),1);return E;}
const seen=new Set();let found=0,tried9=0;const t0=Date.now();const why={};
while(Date.now()-t0<MS){
  let E=start(),s=score(E);let stall=0;
  for(let it=0;it<400&&stall<120;it++){
    const F=mutate(E);if(!F){stall++;continue;}const f=score(F);if(f<0||f>TARGET+0.1){stall++;continue;}
    // 詰む手数が伸びるほどよい。同じなら受け入れ (さまよう)。詰まないのは、いまも詰まないときだけ
    if(f>=s&&(f>0||s===0)){if(f>s)stall=0;else stall++;E=F;s=f;}else stall++;
    if(s===TARGET){const sf=T.toSfen(E);if(seen.has(sf)){stall+=5;continue;}seen.add(sf);tried9++;
      let c=check(sf,150);if(c.ok||c.timeout)c=check(sf);if(c.ok){found++;fs.appendFileSync(out,JSON.stringify({sfen:sf,n:c.n})+"\n");break;}
      why[c.why]=(why[c.why]||0)+1;}
  }
}
console.error('found',found,'tried9',tried9,JSON.stringify(why));
