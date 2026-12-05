/* core.js — 将棋の決まりごとと「内蔵AI」(DOM を触らない。ブラウザ・ワーカー・node のどれでも動く)
 * もとはアーティファクトの <script id="eng"> の中身。app.js は画面と操作、worker.js はこれを読んで裏で考える */
var Shogi=(function(){
"use strict";
var W=11,WALL=64,N=143;
var FU=1,KY=2,KE=3,GI=4,KI=5,KA=6,HI=7,OU=8;
var DIRS=[-11,-10,1,12,11,10,-1,-12];
var ROW=new Int8Array(N),COL=new Int8Array(N),SQS=[];
for(var s=0;s<N;s++){var r=Math.floor(s/W)-2,c=s%W-1;ROW[s]=r;COL[s]=c;if(r>=0&&r<9&&c>=0&&c<9)SQS.push(s);}
function SQ(r,c){return (r+2)*W+c+1;}
var STEP=new Uint8Array(32),SLIDE=new Uint8Array(32);
var GOLD=1|2|4|16|64|128,SILV=1|2|8|32|128,ALL=255,DIAG=2|8|32|128,ORTH=1|4|16|64;
function rot(m){return ((m<<4)|(m>>4))&255;}
function setm(t,st,sl){STEP[t]=st|sl;SLIDE[t]=sl;STEP[t+16]=rot(st|sl);SLIDE[t+16]=rot(sl);}
setm(1,1,0);setm(2,0,1);setm(3,0,0);setm(4,SILV,0);setm(5,GOLD,0);setm(6,0,DIAG);setm(7,0,ORTH);setm(8,ALL,0);
setm(9,GOLD,0);setm(10,GOLD,0);setm(11,GOLD,0);setm(12,GOLD,0);setm(14,ALL,DIAG);setm(15,ALL,ORTH);
var PV=[0,90,315,405,495,540,855,990,0,540,540,540,540,0,945,1395];
var HV=[0,100,350,450,550,600,950,1100];
var ATW=[0,10,15,25,35,40,40,50,0,40,40,40,40,0,60,70];
function pst(t,rr,cc){
  var v=0;
  if(t===OU){
    if(rr===8)v+=30;else if(rr===7)v+=20;else if(rr<=5)v-=30+(5-rr)*12;
    if(cc===4)v-=15;else if(cc===1||cc===2||cc===6||cc===7)v+=10;
  }else if(t===KE){ if(rr<=1)v-=60; }
  else if(t===FU){ if(rr<=2)v+=10; }
  else if(t===GI){ if(rr<=3)v-=15;else if(rr===5)v+=15;else if(rr===4)v+=8; }
  else if(t===KI){ if(rr<=3)v-=15; }
  else if(t===HI){ if(rr<=2)v+=20; }
  return v;
}
var PST=new Int32Array(32*N);
for(var p=1;p<32;p++){var t=p&15;if(t===0||t===13)continue;var g=p>16;
  for(var i=0;i<SQS.length;i++){var q=SQS[i],rr=g?8-ROW[q]:ROW[q],cc=g?8-COL[q]:COL[q];
    var v=PV[t]+pst(t,rr,cc);PST[p*N+q]=g?-v:v;}}
var seed=0x2545F491|0;
function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed|0;}
var Z1=new Int32Array(32*N),Z2=new Int32Array(32*N),HZ1=new Int32Array(320),HZ2=new Int32Array(320);
for(var i=0;i<32*N;i++){Z1[i]=rnd();Z2[i]=rnd();}
for(var i=0;i<320;i++){HZ1[i]=rnd();HZ2[i]=rnd();}
var SIDE1=rnd(),SIDE2=rnd();

var board=new Int8Array(N),hand=[new Int8Array(8),new Int8Array(8)],side=0,king=[0,0],h1=0,h2=0,mat=0;
var HMAX=4096,hh1=new Int32Array(HMAX),hh2=new Int32Array(HMAX),hchk=new Uint8Array(HMAX),hlen=0;
var uCap=new Int8Array(HMAX),uMat=new Int32Array(HMAX),uH1=new Int32Array(HMAX),uH2=new Int32Array(HMAX),usp=0;
var game=[];

function HVS(c,t){return c?-HV[t]:HV[t];}
function recompute(){
  h1=0;h2=0;mat=0;king[0]=0;king[1]=0; // 詰将棋では攻め方の玉が無いことがある (前の局面の玉の場所を残さない)
  for(var i=0;i<SQS.length;i++){var q=SQS[i],p=board[q];if(p){h1^=Z1[p*N+q];h2^=Z2[p*N+q];mat+=PST[p*N+q];if((p&15)===OU)king[p>16?1:0]=q;}}
  for(var c=0;c<2;c++)for(var t=1;t<8;t++){var n=hand[c][t];h1^=HZ1[(c*8+t)*20+n];h2^=HZ2[(c*8+t)*20+n];mat+=n*HVS(c,t);}
  if(side){h1^=SIDE1;h2^=SIDE2;}
}
function reset(){
  board.fill(WALL);for(var i=0;i<SQS.length;i++)board[SQS[i]]=0;
  hand[0].fill(0);hand[1].fill(0);side=0;
  var back=[2,3,4,5,8,5,4,3,2];
  for(var c=0;c<9;c++){board[SQ(0,c)]=back[c]+16;board[SQ(8,c)]=back[c];board[SQ(2,c)]=FU+16;board[SQ(6,c)]=FU;}
  board[SQ(1,1)]=HI+16;board[SQ(1,7)]=KA+16;board[SQ(7,1)]=KA;board[SQ(7,7)]=HI;
  recompute();hlen=0;usp=0;game=[];
  hh1[0]=h1;hh2[0]=h2;hlen=1;hchk[0]=0;
}

var SF={p:1,l:2,n:3,s:4,g:5,b:6,r:7,k:8};
function setSfen(str){
  var parts=str.trim().split(/\s+/);
  board.fill(WALL);for(var i=0;i<SQS.length;i++)board[SQS[i]]=0;hand[0].fill(0);hand[1].fill(0);
  var rows=parts[0].split("/");
  for(var r=0;r<9;r++){var c=0,pr=false,row=rows[r];
    for(var i=0;i<row.length;i++){var ch=row[i];
      if(ch==="+"){pr=true;continue;}
      if(ch>="1"&&ch<="9"){c+=+ch;continue;}
      var lo=ch.toLowerCase(),t=SF[lo]+(pr?8:0);board[SQ(r,c)]=t+(ch===lo?16:0);c++;pr=false;}}
  side=parts[1]==="w"?1:0;
  if(parts[2]&&parts[2]!=="-"){var cnt=0;for(var i=0;i<parts[2].length;i++){var ch=parts[2][i];
    if(ch>="0"&&ch<="9"){cnt=cnt*10+(+ch);continue;}var lo=ch.toLowerCase();hand[ch===lo?1:0][SF[lo]]+=cnt||1;cnt=0;}}
  recompute();hlen=0;usp=0;game=[];hh1[0]=h1;hh2[0]=h2;hlen=1;hchk[0]=inCheck()?1:0;
}
function make(m){
  var from=m&255,to=(m>>8)&255,pro=(m>>16)&1,dr=(m>>17)&15,c=side,off=c?16:0,p,n,k;
  uCap[usp]=0;uMat[usp]=mat;uH1[usp]=h1;uH2[usp]=h2;
  if(dr){
    p=dr+off;n=hand[c][dr];k=(c*8+dr)*20+n;
    h1^=HZ1[k]^HZ1[k-1];h2^=HZ2[k]^HZ2[k-1];hand[c][dr]=n-1;mat-=HVS(c,dr);
    board[to]=p;h1^=Z1[p*N+to];h2^=Z2[p*N+to];mat+=PST[p*N+to];
  }else{
    p=board[from];var cap=board[to];
    if(cap){
      uCap[usp]=cap;h1^=Z1[cap*N+to];h2^=Z2[cap*N+to];mat-=PST[cap*N+to];
      var bt=cap&15;if(bt>8)bt-=8;n=hand[c][bt];k=(c*8+bt)*20+n;
      h1^=HZ1[k]^HZ1[k+1];h2^=HZ2[k]^HZ2[k+1];hand[c][bt]=n+1;mat+=HVS(c,bt);
    }
    h1^=Z1[p*N+from];h2^=Z2[p*N+from];mat-=PST[p*N+from];board[from]=0;
    var np=pro?p+8:p;board[to]=np;h1^=Z1[np*N+to];h2^=Z2[np*N+to];mat+=PST[np*N+to];
    if((p&15)===OU)king[c]=to;
  }
  side^=1;h1^=SIDE1;h2^=SIDE2;usp++;
  hh1[hlen]=h1;hh2[hlen]=h2;hchk[hlen]=0;hlen++;
}
function unmake(m){
  usp--;hlen--;side^=1;var c=side;
  var from=m&255,to=(m>>8)&255,pro=(m>>16)&1,dr=(m>>17)&15;
  if(dr){board[to]=0;hand[c][dr]++;}
  else{
    var np=board[to],p=pro?np-8:np;board[from]=p;var cap=uCap[usp];board[to]=cap;
    if(cap){var bt=cap&15;if(bt>8)bt-=8;hand[c][bt]--;}
    if((p&15)===OU)king[c]=from;
  }
  mat=uMat[usp];h1=uH1[usp];h2=uH2[usp];
}
function makeNull(){uMat[usp]=mat;uH1[usp]=h1;uH2[usp]=h2;usp++;side^=1;h1^=SIDE1;h2^=SIDE2;hh1[hlen]=h1;hh2[hlen]=h2;hchk[hlen]=0;hlen++;}
function unmakeNull(){usp--;hlen--;side^=1;mat=uMat[usp];h1=uH1[usp];h2=uH2[usp];}

function attacked(s,by){
  if(!s)return false; // 玉の無い側 (詰将棋の攻め方) は王手されない
  var lo=by?17:1,hi=by?31:15;
  for(var i=0;i<8;i++){
    var d=DIRS[i],t=s+d,p=board[t],bit=1<<((i+4)&7);
    if(p===0){t+=d;while((p=board[t])===0)t+=d;if(p>=lo&&p<=hi&&(SLIDE[p]&bit))return true;}
    else if(p>=lo&&p<=hi&&(STEP[p]&bit))return true;
  }
  if(by===0){if(board[s+21]===KE||board[s+23]===KE)return true;}
  else{if(board[s-21]===KE+16||board[s-23]===KE+16)return true;}
  return false;
}
function inCheck(){return attacked(king[side],side^1);}

function addM(list,n,from,to,p,c,full){
  var t=p&15;
  if(t===FU||t===KY||t===KE||t===GI||t===KA||t===HI){
    var r=ROW[to],rf=ROW[from];
    var zone=c===0?(r<=2||rf<=2):(r>=6||rf>=6);
    if(zone){
      var rr=c===0?r:8-r;
      var must=((t===FU||t===KY)&&rr===0)||(t===KE&&rr<=1);
      list[n++]=from|(to<<8)|(1<<16);
      if(!must&&(full||!(t===FU||t===KA||t===HI)))list[n++]=from|(to<<8);
      return n;
    }
  }
  list[n++]=from|(to<<8);return n;
}
function gen(list,capOnly,full){
  var n=0,c=side,off=c?16:0,lo=off+1,hi=off+15,elo=c?1:17,ehi=c?15:31;
  for(var i=0;i<81;i++){
    var s=SQS[i],p=board[s];if(p<lo||p>hi)continue;
    var t=p&15,to,q;
    if(t===KE){
      var d1=c?21:-21,d2=c?23:-23;
      to=s+d1;q=board[to];if(q===0?!capOnly:(q>=elo&&q<=ehi))n=addM(list,n,s,to,p,c,full);
      to=s+d2;q=board[to];if(q===0?!capOnly:(q>=elo&&q<=ehi))n=addM(list,n,s,to,p,c,full);
      continue;
    }
    var sl=SLIDE[p],st=STEP[p]&~sl;
    for(var j=0;j<8;j++){
      var bit=1<<j,d=DIRS[j];
      if(sl&bit){
        to=s+d;
        for(;;){q=board[to];
          if(q===0){if(!capOnly)n=addM(list,n,s,to,p,c,full);}
          else{if(q>=elo&&q<=ehi)n=addM(list,n,s,to,p,c,full);break;}
          to+=d;}
      }else if(st&bit){
        to=s+d;q=board[to];
        if(q===0){if(!capOnly)n=addM(list,n,s,to,p,c,full);}
        else if(q>=elo&&q<=ehi)n=addM(list,n,s,to,p,c,full);
      }
    }
  }
  if(!capOnly){
    var h=hand[c],pf=0,any=0;
    for(var t=1;t<8;t++)any|=h[t];
    if(any){
      for(var i=0;i<81;i++)if(board[SQS[i]]===FU+off)pf|=1<<COL[SQS[i]];
      for(var i=0;i<81;i++){
        var s=SQS[i];if(board[s]!==0)continue;
        var rr=c?8-ROW[s]:ROW[s];
        for(var t=1;t<8;t++){
          if(!h[t])continue;
          if(rr===0&&(t===FU||t===KY||t===KE))continue;
          if(rr===1&&t===KE)continue;
          if(t===FU&&((pf>>COL[s])&1))continue;
          list[n++]=(s<<8)|(t<<17);
        }
      }
    }
  }
  return n;
}
var HLV=8,hlBuf=[];for(var i=0;i<HLV;i++)hlBuf.push(new Int32Array(1500));var hlv=0;
function legalAfter(m){
  var me=side^1;
  if(attacked(king[me],side))return false;
  if(((m>>17)&15)===FU){
    var to=(m>>8)&255,front=me===0?to-11:to+11;
    if(king[side]===front&&hlv<HLV){if(!hasLegal())return false;}
  }
  return true;
}
function hasLegal(){
  var list=hlBuf[hlv++],n=gen(list,false,true),ok=false;
  for(var i=0;i<n&&!ok;i++){make(list[i]);if(legalAfter(list[i]))ok=true;unmake(list[i]);}
  hlv--;return ok;
}
function legalMoves(full){
  var list=new Int32Array(1500),n=gen(list,false,full!==false),out=[];
  for(var i=0;i<n;i++){make(list[i]);if(legalAfter(list[i]))out.push(list[i]);unmake(list[i]);}
  return out;
}
function perft(d){
  if(d===0)return 1;
  var list=new Int32Array(1500),n=gen(list,false,true),cnt=0;
  for(var i=0;i<n;i++){var m=list[i];make(m);if(legalAfter(m))cnt+=d===1?1:perft(d-1);unmake(m);}
  return cnt;
}
function play(m){make(m);hchk[hlen-1]=inCheck()?1:0;game.push(m);}
function undo(){if(!game.length)return 0;var m=game.pop();unmake(m);return m;}

var ATKD=[0,60,42,24,11,4,0,0,0],DEFD=[0,50,34,14,4,0,0,0,0];
var ATF=[0,4,5,8,10,8,6,7,0,10,10,10,10,0,10,12],DFF=[0,2,2,3,9,10,2,1,0,6,6,6,6,0,8,3];
var ATKT=new Int16Array(16*9),DEFT=new Int16Array(16*9);
for(var t=0;t<16;t++)for(var d=0;d<9;d++){ATKT[t*9+d]=(ATKD[d]*ATF[t]/10)|0;DEFT[t*9+d]=(DEFD[d]*DFF[t]/10)|0;}
function mob(s,p){var sl=SLIDE[p],n=0;for(var j=0;j<8;j++)if(sl&(1<<j)){var d=DIRS[j],t=s+d;while(board[t]===0){n++;t+=d;}if(board[t]!==WALL)n++;}return n;}
function evaluate(){
  var v=mat,k0=king[0],k1=king[1],r0=ROW[k0],c0=COL[k0],r1=ROW[k1],c1=COL[k1],ad0=0,ad1=0,df0=0,df1=0;
  for(var i=0;i<81;i++){
    var s=SQS[i],p=board[s];if(!p)continue;var t=p&15;if(t===OU)continue;
    var r=ROW[s],c=COL[s],da,db,x,y;
    if(p<16){
      x=r-r1;y=c-c1;da=Math.max(x<0?-x:x,y<0?-y:y);x=r-r0;y=c-c0;db=Math.max(x<0?-x:x,y<0?-y:y);
      ad0+=ATKT[t*9+da];v+=DEFT[t*9+db];if(db===1)df0++;
      if(SLIDE[p]&&t>=6)v+=mob(s,p)*2;
    }else{
      x=r-r0;y=c-c0;da=Math.max(x<0?-x:x,y<0?-y:y);x=r-r1;y=c-c1;db=Math.max(x<0?-x:x,y<0?-y:y);
      ad1+=ATKT[t*9+da];v-=DEFT[t*9+db];if(db===1)df1++;
      if(SLIDE[p]&&t>=6)v-=mob(s,p)*2;
    }
  }
  var e=hand[0],hp0=e[HI]*4+e[KA]*3+e[KI]*3+e[GI]*3+e[KE]*2+e[KY]*2+e[FU];
  e=hand[1];var hp1=e[HI]*4+e[KA]*3+e[KI]*3+e[GI]*3+e[KE]*2+e[KY]*2+e[FU];
  // attack strength grows with pieces in hand; weaker king shelter amplifies
  v+=ad0+((ad0*hp0)>>5)+hp0*4-((ad0*df1)>>4);
  v-=ad1+((ad1*hp1)>>5)+hp1*4-((ad1*df0)>>4);
  return (side===0?v:-v)+20;
}
var MATE=30000,INF=32000,MAXPLY=96;
var TTB=20,TTS=1<<TTB,TTM=TTS-1;
var ttK=new Int32Array(TTS),ttMv=new Int32Array(TTS),ttSc=new Int16Array(TTS),ttD=new Int8Array(TTS),ttF=new Uint8Array(TTS);
var LISTS=[],SCS=[];for(var i=0;i<MAXPLY+40;i++){LISTS.push(new Int32Array(1500));SCS.push(new Int32Array(1500));}
var killers=new Int32Array((MAXPLY+40)*2),hist=new Int32Array(32*N);
var nodes=0,stopF=false,deadline=0,rootBest=0,rootScore=0;
function now(){return Date.now();}

function repCheck(){
  var cur=hlen-1;
  for(var i=cur-4;i>=0;i-=2){
    if(hh1[i]===h1&&hh2[i]===h2){
      var meAll=true,opAll=true;
      for(var j=cur;j>i;j-=2){if(!hchk[j])meAll=false;if(!hchk[j-1])opAll=false;}
      if(meAll)return 10000;
      if(opAll)return -10000;
      return 0;
    }
  }
  return null;
}
function orderScore(list,sc,n,ttm,ply){
  var k1=killers[ply*2],k2=killers[ply*2+1],off=side?16:0;
  for(var i=0;i<n;i++){
    var m=list[i],v;
    if(m===ttm)v=100000000;
    else{
      var from=m&255,to=(m>>8)&255,dr=(m>>17)&15;
      if(dr){v=(m===k1)?900000:(m===k2)?800000:hist[(dr+off)*N+to];}
      else{
        var cap=board[to],p=board[from];
        if(cap)v=1000000+PV[cap&15]*16-(PV[p&15]>>3)+((m>>16)&1)*300;
        else if((m>>16)&1)v=850000+PV[(p&15)+8]-PV[p&15];
        else v=(m===k1)?900000:(m===k2)?800000:hist[p*N+to];
      }
    }
    sc[i]=v;
  }
}
function pick(list,sc,n,i){
  var b=i,bv=sc[i];for(var j=i+1;j<n;j++)if(sc[j]>bv){bv=sc[j];b=j;}
  if(b!==i){var t=list[i];list[i]=list[b];list[b]=t;t=sc[i];sc[i]=sc[b];sc[b]=t;}
  return list[i];
}
function qs(alpha,beta,ply,qd){
  if((++nodes&2047)===0&&now()>deadline)stopF=true;
  if(stopF)return 0;
  var chk=inCheck(),best,stand=0;
  if(ply>=MAXPLY+30)return evaluate();
  var list=LISTS[ply],sc=SCS[ply],n;
  if(!chk){
    stand=evaluate();if(stand>=beta)return stand;
    if(qd>=8)return stand;
    if(stand>alpha)alpha=stand;best=stand;
    n=gen(list,true,false);
  }else{
    if(qd>=8)return evaluate();
    best=-INF;n=gen(list,false,false);
  }
  orderScore(list,sc,n,0,ply);
  var legal=0;
  for(var i=0;i<n;i++){
    var m=pick(list,sc,n,i);
    if(!chk){var cap=board[(m>>8)&255];if(stand+PV[cap&15]+((m>>16)&1?400:0)+150<alpha)continue;}
    make(m);
    if(!legalAfter(m)){unmake(m);continue;}
    legal++;
    var v=-qs(-beta,-alpha,ply+1,qd+1);
    unmake(m);
    if(stopF)return 0;
    if(v>best){best=v;if(v>alpha){alpha=v;if(v>=beta)return v;}}
  }
  if(chk&&legal===0)return -MATE+ply;
  return best;
}
function search(depth,alpha,beta,ply,nullOk){
  if((++nodes&2047)===0&&now()>deadline)stopF=true;
  if(stopF)return 0;
  var chk=inCheck();hchk[hlen-1]=chk?1:0;
  if(ply>0){
    var rp=repCheck();if(rp!==null)return rp;
    var ma=-MATE+ply;if(alpha<ma)alpha=ma;var mb=MATE-ply-1;if(beta>mb)beta=mb;if(alpha>=beta)return alpha;
  }
  if(chk)depth++;
  if(depth<=0||ply>=MAXPLY)return qs(alpha,beta,ply,0);
  var idx=h1&TTM,ttm=0,pv=beta-alpha>1;
  if(ttK[idx]===h2){
    ttm=ttMv[idx];
    if(ply>0&&ttD[idx]>=depth){
      var s=ttSc[idx];if(s>MATE-300)s-=ply;else if(s<-MATE+300)s+=ply;
      var f=ttF[idx];
      if(f===1&&!pv)return s;
      if(f===2&&s>=beta)return s;
      if(f===3&&s<=alpha)return s;
    }
  }
  if(!chk&&nullOk&&!pv&&depth>=3&&ply>0){
    var ev=evaluate();
    if(ev>=beta){
      var R=2+(depth>>2);
      makeNull();var v=-search(depth-1-R,-beta,-beta+1,ply+1,false);unmakeNull();
      if(stopF)return 0;
      if(v>=beta)return v>MATE-300?beta:v;
    }
  }
  var list=LISTS[ply],sc=SCS[ply],n=gen(list,false,false);
  orderScore(list,sc,n,ttm,ply);
  var legal=0,best=-INF,bm=0,a0=alpha,off=side?16:0;
  for(var i=0;i<n;i++){
    var m=pick(list,sc,n,i);
    var to=(m>>8)&255,from=m&255,dr=(m>>17)&15;
    var cap=dr?0:board[to],quiet=!cap&&!((m>>16)&1);
    var pc=dr?dr+off:board[from];
    make(m);
    if(!legalAfter(m)){unmake(m);continue;}
    legal++;
    var gc=inCheck(),v;
    if(legal===1)v=-search(depth-1,-beta,-alpha,ply+1,true);
    else{
      var r=0;
      if(depth>=3&&legal>3&&quiet&&!chk&&!gc){r=1;if(legal>10)r++;if(depth>=7&&legal>20)r++;if(pv&&r>0)r--;}
      v=-search(depth-1-r,-alpha-1,-alpha,ply+1,true);
      if(v>alpha&&r>0&&!stopF)v=-search(depth-1,-alpha-1,-alpha,ply+1,true);
      if(v>alpha&&v<beta&&!stopF)v=-search(depth-1,-beta,-alpha,ply+1,true);
    }
    unmake(m);
    if(stopF)return 0;
    if(v>best){
      best=v;bm=m;
      if(v>alpha){
        alpha=v;
        if(ply===0){rootBest=m;rootScore=v;}
        if(v>=beta){
          if(quiet){
            if(killers[ply*2]!==m){killers[ply*2+1]=killers[ply*2];killers[ply*2]=m;}
            var hi=pc*N+to;hist[hi]+=depth*depth;if(hist[hi]>400000)for(var z=0;z<hist.length;z++)hist[z]>>=1;
          }
          break;
        }
      }
    }
  }
  if(legal===0)return -MATE+ply;
  var ss=best;if(ss>MATE-300)ss+=ply;else if(ss<-MATE+300)ss-=ply;
  if(ttK[idx]!==h2||ttD[idx]<=depth||best>=beta){
    ttK[idx]=h2;ttMv[idx]=bm;ttSc[idx]=ss;ttD[idx]=depth;ttF[idx]=best>=beta?2:best>a0?1:3;
  }
  return best;
}

var MB=MAXPLY+20;
function mateOr(d,k){
  if((++nodes&1023)===0&&now()>deadline)stopF=true;
  if(stopF)return 0;
  var list=LISTS[MB+k],n=gen(list,false,true);
  for(var i=0;i<n;i++){var m=list[i];make(m);
    if(legalAfter(m)&&inCheck()){
      var ok=d===1?!hasLegal():mateAnd(d-1,k+1);
      if(ok&&!stopF){unmake(m);return m;}
    }
    unmake(m);if(stopF)return 0;}
  return 0;
}
function mateAnd(d,k){
  if(stopF)return false;
  var list=LISTS[MB+k],n=gen(list,false,true);
  for(var i=0;i<n;i++){var m=list[i];make(m);
    if(legalAfter(m)){if(!mateOr(d-1,k+1)){unmake(m);return false;}}
    unmake(m);if(stopF)return false;}
  return true;
}
function findMate(ms,maxD){
  nodes=0;stopF=false;deadline=now()+ms;
  for(var d=1;d<=(maxD||9);d+=2){var m=mateOr(d,0);if(stopF)break;if(m)return {move:m,plies:d};}
  stopF=false;return null;
}
// ---- 詰将棋の読み: 攻め方は王手だけ・玉方はすべての受け (水匠のふつうの読みは、王手でない手も混ぜて詰ませる) ----
// 深さを 1・3・5…と増やす読み + 置き換え表。表は「この局面は d 手以内に詰む / 詰まない」を覚え、読みをまたいで使う
var TSB=20,TSS=1<<TSB,TSM=TSS-1,TMAX=63;
var tk1=new Int32Array(TSS),tk2=new Int32Array(TSS),tPr=new Uint8Array(TSS),tDis=new Uint8Array(TSS),tMv=new Int32Array(TSS);
var TL=[],TSC=[];for(var i=0;i<TMAX+40;i++){TL.push(new Int32Array(1500));TSC.push(new Int32Array(1500));}
function tget(){var i=h1&TSM;return tk1[i]===h1&&tk2[i]===h2?i:-1;}
function tput(pr,dis,mv){var i=h1&TSM;if(tk1[i]!==h1||tk2[i]!==h2){tk1[i]=h1;tk2[i]=h2;tPr[i]=0;tDis[i]=0;tMv[i]=0;}
  if(pr&&(!tPr[i]||pr<tPr[i]))tPr[i]=pr;if(dis>tDis[i])tDis[i]=dis;if(mv)tMv[i]=mv;}
function nReplies(k){var l=TL[k],n=gen(l,false,true),c=0;for(var i=0;i<n;i++){make(l[i]);if(legalAfter(l[i]))c++;unmake(l[i]);}return c;}
function tick(){if((++nodes&1023)===0&&now()>deadline)stopF=true;return stopF;}
// 無駄合い: 玉方が打った合駒を攻め方が取ると、打つ前と同じ手数で詰む (合駒のぶん 2 手のびるだけ)。手数に数えない。
// 取ると詰み方が変わる・取ると逃れる合駒は、ふつうの受けとして数える。動かす合駒 (移動合) はいつも数える。
// 受けが無駄合いしか無ければ、その局面は詰み
function futDrop(m){return (m>>17)&15;}
function futOk(to,d,k){ // 打った合駒を取って、そのまま d 手以内に詰むか
  if(k>TMAX+30)return false;
  var list=TL[k],n=gen(list,true,true);
  for(var i=0;i<n;i++){var m=list[i];if(((m>>8)&255)!==to)continue;make(m);
    var ok=legalAfter(m)&&inCheck()&&tAnd(d,k+1);unmake(m);if(ok)return true;if(stopF)return false;}
  return false;
}
// 攻め方の番: d 手以内 (d は奇数) に王手の連続で詰むか
function tOr(d,k){
  if(tick())return false;
  var e=tget();if(e>=0){if(tPr[e]&&tPr[e]<=d)return true;if(tDis[e]>=d)return false;}
  if(k>TMAX+30)return false;
  var hm=e>=0?tMv[e]:0,list=TL[k],sc=TSC[k],n=gen(list,false,true),c=0;
  for(var i=0;i<n;i++){var m=list[i];make(m);
    if(legalAfter(m)&&inCheck()){var r=nReplies(k+1);if(r===0){unmake(m);tput(1,0,m);return true;}list[c]=m;sc[c]=m===hm?-1:r;c++;}
    unmake(m);}
  for(var i=1;i<c;i++){var m=list[i],v=sc[i],j=i-1;while(j>=0&&sc[j]>v){list[j+1]=list[j];sc[j+1]=sc[j];j--;}list[j+1]=m;sc[j+1]=v;} // 受けの少ない王手から
  for(var i=0;i<c;i++){var m=list[i];make(m);var ok=tAnd(d-1,k+1);unmake(m);
    if(ok){tput(d,0,m);return true;}if(stopF)return false;}
  if(!stopF)tput(0,d,0);return false;
}
// 玉方の番 (王手されている): どう受けても d 手以内に詰むか (d は 0 から。0 は「無駄合いしか無い」)
function tAnd(d,k){
  if(tick())return false;
  var e=tget();if(e>=0){if(tPr[e]&&tPr[e]-1<=d)return true;if(tDis[e]&&tDis[e]-1>=d)return false;} // 玉方の番の表は d+1 で覚える (d=0 があるため)
  if(k>TMAX+30)return false;
  var hm=e>=0?tMv[e]:0,list=TL[k],sc=TSC[k],n=gen(list,false,true),c=0;
  for(var i=0;i<n;i++){var m=list[i];make(m);
    if(legalAfter(m)){list[c]=m;sc[c]=m===hm?-1:(m>>17)?3:((m>>8)&255)===king[side^1]?0:uCap[usp-1]?1:2;c++;} // 逃げる・取る・動いて合い・打って合い の順
    unmake(m);}
  if(!c)return true;
  for(var i=1;i<c;i++){var m=list[i],v=sc[i],j=i-1;while(j>=0&&sc[j]>v){list[j+1]=list[j];sc[j+1]=sc[j];j--;}list[j+1]=m;sc[j+1]=v;}
  for(var i=0;i<c;i++){var m=list[i];make(m);
    var ok=futDrop(m)&&futOk((m>>8)&255,d,k+1);
    if(!ok&&!stopF&&d>=2)ok=tOr(d-1,k+1);
    unmake(m);
    if(!ok){if(stopF)return false;tput(0,d+1,m);return false;}}
  tput(d+1,0,0);return true;
}
function orLen(k,maxD){for(var d=1;d<=maxD;d+=2){if(tOr(d,k))return d;if(stopF)return -1;}return 0;}
function andLen(k,maxD){for(var d=0;d<=maxD;d+=2){if(tAnd(d,k))return d;if(stopF)return -1;}return -2;} // -2 = 詰まない
// 玉方の番 (d 手で詰む局面): 無駄合いを除いて、いちばん長く逃げる受け。同じ長さなら、打つ合いより逃げる・取る手。無駄合いしか無ければ 0
function andPick(d,ml){
  var n=gen(ml,false,true),best=0,bl=-1,bs=9;
  for(var i=0;i<n;i++){var m=ml[i];make(m);if(legalAfter(m)){
      if(!(futDrop(m)&&futOk((m>>8)&255,d,2))){var l=orLen(2,Math.max(1,d-1)),s=(m>>17)?2:uCap[usp-1]?0:1;if(l>bl||(l===bl&&s<bs)){best=m;bl=l;bs=s;}}}
    unmake(m);if(stopF)break;}
  return {move:best,len:bl};
}
// 手順を取り出す: 攻め方はいちばん短く詰む王手、玉方は無駄合いを除いていちばん長く逃げる受け
function tsLine(L,pv){
  var ml=new Int32Array(1500);
  while(L>0&&!stopF){
    var n=gen(ml,false,true),pick=0;
    for(var i=0;i<n&&!pick;i++){var m=ml[i];make(m);if(legalAfter(m)&&inCheck()&&tAnd(L-1,1))pick=m;unmake(m);}
    if(!pick)break;make(pick);pv.push(pick);
    var a=andPick(L-1,ml);if(!a.move||a.len<=0)break;
    make(a.move);pv.push(a.move);L=a.len;
  }
  for(var i=pv.length-1;i>=0;i--)unmake(pv[i]);
  return pv;
}
// 攻め方の番で: {plies: 詰みの手数 (0 = 詰まない), pv: 手順, timeout: 読み切れなかった, depth: 詰みが無いと分かった手数}
function tsumeSolve(ms,maxD){
  nodes=0;stopF=false;deadline=now()+ms;maxD=Math.min(maxD||TMAX,TMAX);
  // 深さを 1・3・5… と増やす。区切って何度も呼んでも、表に残った「d 手では詰まない」で読んだ所まではすぐ通る
  var L=0,done=0;for(var d=1;d<=maxD;d+=2){if(tOr(d,0)){L=d;break;}if(stopF)break;done=d;}
  var to=stopF;if(!L)return {plies:0,pv:[],timeout:to,depth:done};
  stopF=false;deadline=now()+Math.max(1000,ms/2);
  var pv=tsLine(L,[]);stopF=false;return {plies:L,pv:pv,timeout:false};
}
// 玉方の番で: 無駄合いを除いていちばん長く逃げる受け。{move, plies: その手のあと詰むまでの手数 (0 = 逃れる), pv: そのあとの手順,
// mated: 無駄合いしか無い (= 詰み)}
function tsumeDefend(ms,maxD){
  nodes=0;stopF=false;deadline=now()+ms;maxD=Math.min(maxD||TMAX,TMAX);
  var ml=new Int32Array(1500),D=-2,done=-1;
  for(var d=0;d<=maxD-1;d+=2){if(tAnd(d,1)){D=d;break;}if(stopF){D=-1;break;}done=d;}
  if(D===-1){stopF=false;var L=legalMoves(true);return {move:L[0]||0,plies:0,pv:[],timeout:true,depth:done};} // depth: この手数以内には詰まないと分かった
  if(D===-2){ // 詰まない受けがある。それを選ぶ (無駄合いのつもりで打った合駒も、取っても詰まなければ逃れ)
    stopF=false;deadline=now()+ms;var n=gen(ml,false,true),pick=0;
    for(var i=0;i<n&&!pick;i++){var m=ml[i];make(m);if(legalAfter(m)&&orLen(1,maxD-1)===0&&!stopF)pick=m;unmake(m);}
    if(!pick){var L2=legalMoves(true);pick=L2[0]||0;}
    stopF=false;return {move:pick,plies:0,pv:[],timeout:false};}
  if(D===0){stopF=false;return {move:0,plies:0,pv:[],mated:true,timeout:false};} // 無駄合いしか無い
  var a=andPick(D,ml);if(!a.move){stopF=false;return {move:0,plies:0,pv:[],mated:true,timeout:false};}
  var pv=[];make(a.move);stopF=false;deadline=now()+Math.max(1000,ms/2);tsLine(a.len,pv);unmake(a.move);
  stopF=false;return {move:a.move,plies:a.len,pv:pv,timeout:false};
}
function think(ms,maxDepth,onInfo){
  maxDepth=maxDepth||64;nodes=0;stopF=false;var t0=now();deadline=t0+ms;
  killers.fill(0);for(var z=0;z<hist.length;z++)hist[z]>>=2;
  var moves=legalMoves(false);
  if(!moves.length)return {move:0,score:-MATE,depth:0,nodes:0};
  if(moves.length===1)return {move:moves[0],score:0,depth:0,nodes:0};
  var mt=findMate(ms*0.25,9);
  if(mt)return {move:mt.move,score:MATE-mt.plies,depth:mt.plies,nodes:nodes,time:now()-t0,mate:mt.plies};
  nodes=0;stopF=false;deadline=t0+ms;
  var best=moves[0],bestSc=0,dd=0;
  for(var d=1;d<=maxDepth;d++){
    rootBest=0;
    var sc=search(d,-INF,INF,0,false);
    if(stopF){if(rootBest)best=rootBest;break;}
    if(rootBest){best=rootBest;bestSc=rootScore;}else bestSc=sc;
    dd=d;
    if(onInfo)onInfo({depth:d,score:bestSc,move:best,nodes:nodes,time:now()-t0});
    if(Math.abs(bestSc)>MATE-300)break;
    if(now()-t0>ms*0.5)break;
  }
  return {move:best,score:bestSc,depth:dd,nodes:nodes,time:now()-t0};
}
function repetitionStatus(){
  var cur=hlen-1,occ=[];
  for(var i=cur;i>=0;i--)if(hh1[i]===h1&&hh2[i]===h2)occ.push(i);
  if(occ.length<4)return null;
  var i0=occ[occ.length-1],meAll=true,opAll=true;
  for(var j=cur;j>i0;j-=2){if(!hchk[j])meAll=false;if(j-1>i0&&!hchk[j-1])opAll=false;}
  if(meAll)return {loser:side^1};
  if(opAll)return {loser:side};
  return {draw:true};
}
return {hash:function(){return h1+":"+h2;},reset:reset,setSfen:setSfen,play:play,undo:undo,legalMoves:legalMoves,think:think,findMate:findMate,tsumeSolve:tsumeSolve,tsumeDefend:tsumeDefend,perft:perft,inCheck:inCheck,
  evaluate:evaluate,repetitionStatus:repetitionStatus,SQ:SQ,ROW:ROW,COL:COL,board:board,hand:hand,
  get side(){return side;},get game(){return game;},king:king,
  attacked:attacked};
})();
if(typeof module!=="undefined")module.exports=Shogi;
