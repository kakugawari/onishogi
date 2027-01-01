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
// ---- 詰将棋の読み (df-pn): 攻め方は王手だけ・玉方はすべての受け (水匠のふつうの読みは、王手でない手も混ぜて詰ませる) ----
// 2026-12 前は「深さを 1・3・5… と増やす読み」で、15 手をこえるとほとんど読み切れなかった (子どもに「長い手数が解けない」と言われた)。
// df-pn は「詰ませるのにあと何か所の受けをつぶせばよいか (証明数 pn)」「逃れるのにあと何か所か (反証数 dn)」を数えて、
// いちばん楽そうな枝から深く読む。手数を決めずに読むので長い詰みも見つかる。表 (置き換え表) は局面ごとに pn/dn と結果を覚え、
// 攻め方の持ち駒が多い局面は「少ない持ち駒で詰む局面が詰む」なら詰む (優越関係) として使い回す。
// 「いちばん短い手数」は、手数の上限 (残りの手数 r) を付けて読み直して確かめる: L 手で詰んだら L−2 手以内で読み、詰まなければ L が最短。
// 表の「詰む」は手数つき (len 手以内に詰む)、「詰まない」は上限つき (dr 手以内では詰まない) で覚えるので、上限を変えても使える。
// 無駄合いは前と同じ決まり: 玉方が打った合駒を攻め方が取ると、その局面と同じ手数 (r) 以内で詰むなら、その合駒は数えない。
// 読みでは打った合駒の子を「合駒の局面 (攻め方の番・r−1) か、取ったあとの局面 (玉方の番・r)」のどちらかが詰めばよい、とする
var PINF=1000000000,DBIG=30000,RMAX=255;
var DTB=20,DTS=1<<DTB,DTM=DTS-1;
var tK1=null,tK2,tHd,tPn,tDn,tR,tTy,tGn,tMv,tWk,tgen=0; // tTy: 1 読みかけ (r 手の上限で pn/dn) / 2 詰む (tR = 手数) / 3 詰まない (tR = この手数以内には) / 4 千日手が混ざった「詰まない」(この読みのあいだだけ)
function ttInit(){if(tK1)return;tK1=new Int32Array(DTS);tK2=new Int32Array(DTS);tHd=new Int32Array(DTS);tPn=new Int32Array(DTS);tDn=new Int32Array(DTS);
  tR=new Uint16Array(DTS);tTy=new Uint8Array(DTS);tGn=new Uint8Array(DTS);tMv=new Int32Array(DTS);tWk=new Int32Array(DTS);}
// 攻め方の持ち駒を 1 つの数に (歩 5bit・香桂銀金 3bit・角飛 2bit。それぞれの上に 1bit の見張り)。a ⊆ b は引き算 1 回で分かる
var HSH=[0,0,6,10,14,18,22,25],HW=[0,6,4,4,4,4,3,3],HGD=0;for(var t=1;t<8;t++)HGD|=1<<(HSH[t]+HW[t]-1);
function handPack(){var h=hand[0],v=0;for(var t=1;t<8;t++)v|=h[t]<<HSH[t];return v;}
function hsub(a,b){return (((b|HGD)-a)&HGD)===HGD;}
// 証明駒: 「この持ち駒があれば詰む」いちばん少ない攻め方の持ち駒。表に覚えると、持ち駒の種類がちがう局面 (合駒を取った先など) でも使い回せる
var HMK=[0];for(var t=1;t<8;t++)HMK.push(((1<<(HW[t]-1))-1)<<HSH[t]);
function hmax(a,b){var r=0;for(var t=1;t<8;t++){var x=a&HMK[t],y=b&HMK[t];r|=x>y?x:y;}return r;}
function hdrop(a,t){return a+(1<<HSH[t]);} // 攻め方が t を打った手: 打つ前はもう 1 枚いる
function hcap(a,t){return t&&(a&HMK[t])?a-(1<<HSH[t]):a;} // 攻め方が t を取った手: 取る前は 1 枚少なくてよい
function hdz(a,hp){var h=hand[1];for(var t=1;t<8;t++)if(!h[t])a=(a&~HMK[t])|(hp&HMK[t]);return a;} // 玉方が持っていない駒は減らさない (減らすと玉方が合駒に使える)
var BK1=0,BK2=0; // 持ち駒を除いた盤 (と手番) の鍵
// 鍵は盤と手番だけ (持ち駒は鍵に入れず、攻め方の持ち駒を別に覚えて優越関係で使う)。両方の持ち駒の合計 (= 盤にない駒) は同じ読みの中では変わらないので、
// 盤が同じなら玉方の持ち駒は攻め方の持ち駒で決まる。別の問題と表を共有しても混ざらないよう、合計も鍵に混ぜる
function bkey(){var x=h1,y=h2;for(var c=0;c<2;c++){var h=hand[c];for(var t=1;t<8;t++){var k=(c*8+t)*20+h[t];x^=HZ1[k];y^=HZ2[k];}}
  for(var t=1;t<8;t++){var k=t*20+hand[0][t]+hand[1][t],a=HZ1[k],b=HZ2[k];x^=(a<<7)|(a>>>25);y^=(b<<7)|(b>>>25);}BK1=x;BK2=y;}
var LP=1,LD=1,LL=0,LDR=0,LT=0,LM=0,LTN=false,LH=0; // 表を引いた結果 (pn, dn, 詰む手数, 詰まない上限, 種類, 手)
function look(k1,k2,hp,r){
  var b=k1&DTM&~7;LT=0;LM=0;LP=1;LD=1;LTN=false;
  for(var i=0;i<8;i++){var j=b+i,ty=tTy[j];if(!ty||tK1[j]!==k1||tK2[j]!==k2)continue;
    if(ty===2){if(tR[j]<=r&&hsub(tHd[j],hp)){LP=0;LD=PINF;LL=tR[j];LM=tMv[j];LH=tHd[j];LT=2;return;}}
    else if(ty===3||(ty===4&&tGn[j]===tgen)){if(tR[j]>=r&&hsub(hp,tHd[j])){LP=PINF;LD=0;LDR=tR[j];LT=3;LTN=ty===4;return;}}
    else if(ty===1&&tHd[j]===hp&&tR[j]===r){LP=tPn[j];LD=tDn[j];LM=tMv[j];LT=1;}
  }
}
function tclr(k1,k2,hp){var b=k1&DTM&~7;for(var i=0;i<8;i++){var j=b+i;if(tTy[j]===1&&tK1[j]===k1&&tK2[j]===k2&&tHd[j]===hp)tTy[j]=0;}}
function tstore(k1,k2,hp,ty,r,pn,dn,mv,wk){
  var b=k1&DTM&~7,vic=-1,vv=2147483647;
  for(var i=0;i<8;i++){var j=b+i,t=tTy[j];
    if(t&&tK1[j]===k1&&tK2[j]===k2&&tHd[j]===hp){
      if(ty===2){if(t===2){if(r<tR[j]){tR[j]=r;tMv[j]=mv;}if(wk>tWk[j])tWk[j]=wk;return;}if(t===1||t===4){vic=j;break;}}
      else if(ty===3||ty===4){if(t===3||(t===4&&ty===4)){if(r>tR[j])tR[j]=r;if(wk>tWk[j])tWk[j]=wk;return;}if(t===1||(t===4&&ty===3)){vic=j;break;}}
      else if(t===1){vic=j;break;}
    }
    var v=!t?-2:(t===4&&tGn[j]!==tgen)?-1:t===1?tWk[j]:tWk[j]*2+64;
    if(v<vv){vv=v;vic=j;}
  }
  tK1[vic]=k1;tK2[vic]=k2;tHd[vic]=hp;tTy[vic]=ty;tR[vic]=r;tPn[vic]=pn>PINF?PINF:pn;tDn[vic]=dn>PINF?PINF:dn;tMv[vic]=mv;tWk[vic]=wk;tGn[vic]=tgen;
}
// 読んでいる道すじの局面 (同じ局面にもどったら千日手 = 攻め方の詰みにはならない)
var pathM=new Map();
// 1 つの深さごとの作業場 (子の手・鍵・はじめの pn、打った合駒は「取る手」とその先の鍵も)
var FCAP=320,NCAP=3,FR=[];
function frame(p){var f=FR[p];if(f)return f;var I=function(){return new Int32Array(FCAP);};
  var J=function(){return new Int32Array(FCAP*NCAP);};
  f={n:0,dg:I(),ct:I(),ph:I(),aph:J(),mv:I(),k1:I(),k2:I(),hp:I(),f1:I(),f2:I(),ip:I(),cp:I(),cd:I(),nc:I(),cm:J(),a1:J(),a2:J(),ahp:J(),af1:J(),af2:J(),ap:J(),ad:J()};FR[p]=f;return f;}
var GB=new Int32Array(1500),NB=new Int32Array(1500),CB=new Int32Array(1500);
// 王手に対する受けの数 (はじめの pn)。同じマスへの合駒は 1 つと数える (無駄合いで pn がふくらまないように)
// 王手されている側の合駒は、玉から 8 方向に見て最初の駒が相手の駒のとき、その間のマスにしか意味がない (ほかのマスへの打ちは、指しても王手が残る)
var BLK=new Int32Array(N),BLKS=0;
function blkMark(){var k=king[side],me=side?16:0;BLKS++;
  for(var j=0;j<8;j++){var d=DIRS[j],to=k+d,q;while((q=board[to])===0)to+=d;
    if(q!==WALL&&!(q>me&&q<=me+15)){to=k+d;while(board[to]===0){BLK[to]=BLKS;to+=d;}}}}
function nEv(){var n=gen(NB,false,true),c=0,sq=0,s1=0,s2=0,s3=0;blkMark();
  for(var i=0;i<n;i++){var m=NB[i];if(((m>>17)&15)&&BLK[(m>>8)&255]!==BLKS)continue;make(m);if(legalAfter(m)){if((m>>17)&15){var to=(m>>8)&255,bit=to&31,w=to>>5;
        if(w===0){if(!(sq&(1<<bit))){sq|=1<<bit;c++;}}else if(w===1){if(!(s1&(1<<bit))){s1|=1<<bit;c++;}}else if(w===2){if(!(s2&(1<<bit))){s2|=1<<bit;c++;}}else{if(!(s3&(1<<bit))){s3|=1<<bit;c++;}}}
      else c++;}
    unmake(m);}
  return c;}
// 打った合駒 (いまの局面は攻め方の番) を、王手になる形で取る手 (3 つまで。成る手を先に)。どの駒で取ると詰むかは局面しだいなので、ぜんぶ候補にする
var CAPS=new Int32Array(8);
function capsOf(s){var n=gen(CB,true,true),c=0;
  for(var i=0;i<n&&c<NCAP;i++){var m=CB[i];if(((m>>8)&255)!==s)continue;make(m);if(legalAfter(m)&&inCheck())CAPS[c++]=m;unmake(m);}
  return c;}
// 打った合駒を取る手と、その先の鍵を用意する (読むときに初めて。使われない合駒のぶんは手間をかけない)
function capsFill(f,c){var m=f.mv[c];make(m);var nc=capsOf((m>>8)&255);f.nc[c]=nc;
  for(var j=0;j<nc;j++){var cm=CAPS[j],q=c*NCAP+j;f.cm[q]=cm;f.ap[q]=-1;make(cm);bkey();f.a1[q]=BK1;f.a2[q]=BK2;f.ahp[q]=handPack();f.af1[q]=h1;f.af2[q]=h2;unmake(cm);}
  unmake(m);}
function expand(isOr,f){
  var n=gen(GB,false,true),c=0;if(!isOr)blkMark();
  for(var i=0;i<n&&c<FCAP;i++){var m=GB[i];if(!isOr&&((m>>17)&15)&&BLK[(m>>8)&255]!==BLKS)continue;make(m);
    if(legalAfter(m)&&(!isOr||inCheck())){
      var cpc=uCap[usp-1]&15;f.ct[c]=((m>>17)&15)|((cpc>8?cpc-8:cpc)<<4);f.mv[c]=m;f.dg[c]=!isOr&&c>0&&((m>>17)&15)&&((f.mv[c-1]>>17)&15)&&((f.mv[c-1]>>8)&255)===((m>>8)&255)?1:0;bkey();f.k1[c]=BK1;f.k2[c]=BK2;f.hp[c]=handPack();f.f1[c]=h1;f.f2[c]=h2;f.cp[c]=-1;f.nc[c]=0;
      if(isOr)f.ip[c]=nEv();
      else{f.ip[c]=1;if((m>>17)&15)f.nc[c]=-1;}
      c++;}
    unmake(m);}
  f.n=c;
}
var RP=0,RD=0,RH=0; // mid の結果 (RH: 詰んだときの証明駒)
// 攻め方の手 (ct: 打った駒 | 取った駒<<4) の前の証明駒
function hpar(P,ct){var d=ct&15;return d?hdrop(P,d):hcap(P,ct>>4);}
function tick(){if((++nodes&1023)===0&&now()>deadline)stopF=true;return stopF;}
function mid(isOr,r,thpn,thdn,ply){
  bkey();var k1=BK1,k2=BK2,hp=handPack(),w0=nodes,me1=h1,me2=h2;
  if(tick()){RP=1;RD=1;return;}
  var f=frame(ply);expand(isOr,f);var n=f.n,i;
  if(isOr){
    if(!n){tstore(k1,k2,hp,3,DBIG,PINF,0,0,1);RP=PINF;RD=0;return;} // 王手が無い: 何手あっても詰まない
    for(i=0;i<n;i++)if(f.ip[i]===0){var m0=f.mv[i];make(m0);var P0=hdz(0,handPack());unmake(m0);P0=hpar(P0,f.ct[i]);tstore(k1,k2,P0,2,1,0,PINF,m0,1);RH=P0;RP=0;RD=PINF;return;} // 1 手詰
  }else if(!n){var P0=hdz(0,hp);tstore(k1,k2,P0,2,0,0,PINF,0,1);RH=P0;RP=0;RD=PINF;return;} // 受けが無い: 詰んでいる
  pathM.set(me1,me2);
  var pn=0,dn=0,bi=0,bsub=0,taint=false,len=0,lmv=0,dr=0,ph=0;
  for(;;){
    var v1=PINF+1,v2=PINF+1,bp2=0,bcp=0,bcd=0,bsd=0;
    pn=isOr?PINF:0;dn=isOr?0:PINF;len=isOr?DBIG:-1;lmv=0;dr=isOr?DBIG:0;taint=false;ph=0;
    var prv=false; // 同じマスへの合駒は、前の駒が無駄合いと分かってから次の駒を読む (どれも取られて詰むことが多いので、はじめから全部は広げない)
    for(i=0;i<n;i++){
      if(f.dg[i]&&!prv)continue;
      var pc,dc,lc=-1,drc=0,pa=PINF,da=0,la=-1,dra=0;
      // 子 (手を指したあと)。攻め方の番の子は玉方の番 (r−1)、玉方の番の子は攻め方の番 (r−1。1 より小さいと詰められない)
      if(!isOr&&r-1<1){pc=PINF;dc=0;drc=r-1;}
      else if(pathM.get(f.f1[i])===f.f2[i]){pc=PINF;dc=0;drc=DBIG;taint=true;}
      else{look(f.k1[i],f.k2[i],f.hp[i],r-1);
        if(LT){pc=LP;dc=LD;if(LT===2){lc=LL;f.ph[i]=LH;}else if(LT===3){drc=LDR;if(LTN)taint=true;}f.cp[i]=pc;f.cd[i]=dc;}
        else if(f.cp[i]>=0){pc=f.cp[i];dc=f.cd[i];}else{pc=f.ip[i];dc=1;}}
      if(!isOr&&f.nc[i]<0)capsFill(f,i);
      var cp=pc,cd=dc,sub=-1,sd=dc,cl=-1,cdr=drc+1,p2=PINF,nc=isOr?0:f.nc[i],cph=pc===0?f.ph[i]:-1; // sub: 読む先 (−1 = 合駒の局面、j = j 番目の取る手の先)。p2: 2 番目に小さい pn
      if(pc===0)cl=lc+1;
      for(var j=0;j<nc;j++){var q=i*NCAP+j,pa,da,dra=0; // 打った合駒を取った先 (玉方の番・r のまま)
        if(pathM.get(f.af1[q])===f.af2[q]){pa=PINF;da=0;dra=DBIG;taint=true;}
        else{look(f.a1[q],f.a2[q],f.ahp[q],r);
          if(LT){pa=LP;da=LD;if(LT===2){if(cl<0||LL<cl)cl=LL;f.aph[q]=LH;}else if(LT===3){dra=LDR;if(LTN)taint=true;}f.ap[q]=pa;f.ad[q]=da;}
          else if(f.ap[q]>=0){pa=f.ap[q];da=f.ad[q];}else{pa=1;da=1;}}
        if(pa===0&&cph<0)cph=hcap(f.aph[q],f.ct[i]&15); // 取った先の証明駒から、取った合駒のぶんを引く
        if(pa<=cp){p2=cp;cp=pa;sub=j;sd=da;}else if(pa<p2)p2=pa;
        if(da>cd)cd=da;if(da===0&&dra<cdr)cdr=dra;
      }
      prv=cp===0;
      if(isOr){
        if(cp<pn)pn=cp;dn+=cd;if(dn>PINF)dn=PINF;
        if(cp===0&&lc+1<len){len=lc+1;lmv=f.mv[i];ph=hpar(f.ph[i],f.ct[i]);}
        if(cd===0&&drc+1<dr)dr=drc+1;
        if(cp<v1){v2=v1;v1=cp;bi=i;bcp=cp;bcd=cd;}else if(cp<v2)v2=cp;
      }else{
        pn+=cp;if(pn>PINF)pn=PINF;if(cd<dn)dn=cd;
        if(cp===0){if(cl>len){len=cl;lmv=f.mv[i];}ph=hmax(ph,cph);}
        if(cd===0&&cdr>dr)dr=cdr;
        if(cd<v1){v2=v1;v1=cd;bi=i;bcp=cp;bcd=cd;bsub=sub;bp2=p2;bsd=sd;}else if(cd<v2)v2=cd;
      }
    }
    if(pn===0||dn===0||pn>=thpn||dn>=thdn||stopF)break;
    var m=f.mv[bi],ctp,ctd;
    if(isOr){ctp=v2>=PINF?thpn:Math.min(thpn,Math.ceil(v2*1.25));ctd=thdn>=PINF?PINF:thdn-dn+bcd;
      make(m);mid(false,r-1,ctp,ctd,ply+1);unmake(m);f.cp[bi]=RP;f.cd[bi]=RD;if(!RP)f.ph[bi]=RH;}
    else{ctd=v2>=PINF?thdn:Math.min(thdn,Math.ceil(v2*1.25));ctp=thpn>=PINF?PINF:thpn-pn+bcp;
      if(!f.nc[bi]){make(m);mid(true,r-1,ctp,ctd,ply+1);unmake(m);f.cp[bi]=RP;f.cd[bi]=RD;if(!RP)f.ph[bi]=RH;}
      else{ // 合駒の局面と取った先のうち、いちばん楽な所を読む (その中の OR なので、しきいは 2 番目の pn と、残りの dn から)
        var sp=Math.min(ctp,bp2>=PINF?PINF:bp2+1),sdd=ctd;
        if(bsub<0){make(m);mid(true,r-1,sp,sdd,ply+1);unmake(m);f.cp[bi]=RP;f.cd[bi]=RD;if(!RP)f.ph[bi]=RH;}
        else{var q=bi*NCAP+bsub,cm=f.cm[q];make(m);make(cm);mid(false,r,sp,sdd,ply+2);unmake(cm);unmake(m);f.ap[q]=RP;f.ad[q]=RD;if(!RP)f.aph[q]=RH;}
      }
    }
  }
  pathM.delete(me1);
  var wk=nodes-w0;
  if(pn===0){if(!isOr)ph=hdz(ph,hp);tclr(k1,k2,hp);tstore(k1,k2,ph,2,len<0?0:len,0,PINF,lmv,wk);RH=ph;}
  else if(dn===0)tstore(k1,k2,hp,taint?4:3,dr<r?r:dr,PINF,0,0,wk);
  else tstore(k1,k2,hp,1,r,pn,dn,f.mv[bi],wk);
  RP=pn;RD=dn;
}
// いまの局面を r 手以内で読む。1 = 詰む (PL 手), −1 = 詰まない (PDR 手以内では), 0 = 時間切れ
var PL=0,PDR=0;
function prove(isOr,r){
  ttInit();bkey();var k1=BK1,k2=BK2,hp=handPack();pathM.clear();
  for(var g=0;g<100000;g++){
    look(k1,k2,hp,r);if(LT===2){PL=LL;return 1;}if(LT===3){PDR=LDR;return -1;}
    if(stopF)return 0;
    mid(isOr,r,PINF,PINF,0);
    if(stopF&&RP!==0&&RD!==0)return 0;
  }
  return 0;
}
function isDrop(m){return (m>>17)&15;}
// 時間を区切って読む (区切りで止まったら 0。全体の締め切りは変えない)
function proveIn(isOr,r,slice){var dl=deadline;deadline=Math.min(dl,now()+slice);var s=prove(isOr,r);if(stopF&&now()<dl)stopF=false;deadline=dl;return s;}
// 玉方の番 (D 手以内に詰むと分かった局面): 無駄合いを除いて、いちばん長く逃げる受け。同じ長さなら、合駒 (無駄合いでない物) を先に、次に取る・逃げる手 (2026-12「合駒がない」と子どもに言われた。前は合駒をいちばんあと)。無駄合いしか無ければ move 0
// 長さは表に覚えた「詰む手数」(見つけた詰みの手数なので、ほんとうの手数以上) から始めて、長い順に「2 手短く詰まないか」を確かめる。
// 確かめきれない (時間の区切り) ときはその手数のまま (長い詰みで 1 手ごとに全部を読み直すと、時間がいくらあっても足りなかった)
function andPick(D){
  var L=legalMoves(true),cand=[];
  for(var i=0;i<L.length&&!stopF;i++){var m=L[i];make(m);
    if(D-1>=1){var l=prove(true,D-1)===1?PL:-1;if(l>=0)cand.push({m:m,l:l,s:isDrop(m)?-1:uCap[usp-1]?0:1,ok:false});}
    unmake(m);}
  for(var guard=0;guard<200&&!stopF;guard++){
    cand.sort(function(a,b){return b.l-a.l||a.s-b.s;});
    var c0=null;for(var i=0;i<cand.length;i++)if(cand[i].l>=0){c0=cand[i];break;}
    if(!c0)break;var m=c0.m;make(m);
    if(!c0.ok&&c0.l>=3){var p=proveIn(true,c0.l-2,300);if(p===1){c0.l=PL;unmake(m);continue;}} // もっと短く詰む: 手数を直して並べ直す
    c0.ok=true;
    var fut=false;
    if(isDrop(m)){ // 無駄合い (取ると D 手以内に詰む合駒) なら選ばない。選びそうな合駒だけ調べる
      var to=(m>>8)&255,cl=gen(CB,true,true),cs=[];
      for(var j=0;j<cl;j++){var c=CB[j];if(((c>>8)&255)!==to)continue;make(c);if(legalAfter(c)&&inCheck())cs.push(c);unmake(c);}
      for(var j=0;j<cs.length&&!fut;j++){make(cs[j]);bkey();look(BK1,BK2,handPack(),D);if(LT===2)fut=true;unmake(cs[j]);}
      for(var j=0;j<cs.length&&!fut&&!stopF;j++){make(cs[j]);if(proveIn(false,D,400)===1)fut=true;unmake(cs[j]);}}
    unmake(m);
    if(!fut)return {move:m,len:c0.l};
    c0.l=-1;
  }
  if(D>0&&!stopF&&L.length&&proveIn(false,0,300)===-1){ // 取るとそこで詰み上がりになる合駒ばかりではない: 有効な合駒があるので、まだ詰みではない
    var bm=0,bl=-1;for(var i=0;i<L.length&&!stopF;i++){make(L[i]);var l=prove(true,D+1)===1?PL:-1;unmake(L[i]);if(l>bl){bl=l;bm=L[i];}}
    if(bm)return {move:bm,len:bl};}
  return {move:0,len:-1};
}
// 手順を取り出す: 攻め方は詰みが分かっている王手のうち表の手数がいちばん短い物 (同じなら受けの少ない物)、玉方は andPick
function tsLine(L,pv){
  var base=pv.length;ttInit();
  while(L>0&&!stopF){
    var pick=0,pl=PINF,pc=PINF,LM0=legalMoves(true);
    for(var i=0;i<LM0.length;i++){var m=LM0[i];make(m);
      if(inCheck()){bkey();look(BK1,BK2,handPack(),L-1);if(LT===2){var ne=nEv();if(LL<pl||(LL===pl&&ne<pc)){pick=m;pl=LL;pc=ne;}}}
      unmake(m);}
    for(var i=0;i<LM0.length&&!pick&&!stopF;i++){var m=LM0[i];make(m);if(inCheck()&&prove(false,L-1)===1){pick=m;pl=PL;}unmake(m);}
    if(!pick)break;make(pick);pv.push(pick);
    if(pl<=0)break; // 詰み (受けが無いか、無駄合いしか無い)
    var a=andPick(pl);if(!a.move||a.len<=0)break;
    make(a.move);pv.push(a.move);L=a.len;
  }
  for(var i=pv.length-1;i>=base;i--)unmake(pv[i]);
  return pv;
}
// 見つけた詰み (表に残った証明の木) の中で、攻め方はいちばん短く・玉方はいちばん長く (無駄合いは除く) 指したときの手数と手順を数える。
// 表の「詰む手数」は何回も読んだ結果の寄せ集めで、たどると手順と手数が合わないことがあったので、木をたどって数え直す。
// B は手数の上限。上限を下げながら王手を比べる (よい手が見つかったら、それより短くないと要らない)。結果は (局面, B) ごとに覚える
var VM=null,VI=0;
function vKey(B){return h1+","+h2+","+B;}
function vOr(B){
  if(B<1||stopF)return PINF;var k=vKey(B),e=VM.get(k);if(e)return e.v;
  if(((++VI)&255)===0&&now()>deadline)stopF=true;
  var L=legalMoves(true),cs=[],best=PINF,bm=0,cb=0;
  for(var i=0;i<L.length;i++){var m=L[i];make(m);if(inCheck()){bkey();look(BK1,BK2,handPack(),B-1);if(LT===2)cs.push({m:m,l:LL,n:nEv()});}unmake(m);}
  if(!cs.length)for(var i=0;i<L.length&&!cs.length&&!stopF;i++){var m=L[i];make(m);if(inCheck()&&proveIn(false,B-1,300)===1)cs.push({m:m,l:PL,n:0});unmake(m);}
  cs.sort(function(a,b){return a.l-b.l||a.n-b.n;});
  for(var i=0;i<cs.length&&!stopF;i++){if(cs[i].l+1>=best&&best<=B)continue; // 表の手数が今の答え以上の王手は見ない (表の手数は、その王手の木の手数以上)
    make(cs[i].m);var v=vAnd(B-1);unmake(cs[i].m);if(v<PINF&&v+1<best){best=v+1;bm=cs[i].m;cb=B-1;}}
  if(!stopF)VM.set(k,{v:best,m:bm,b:cb});return best;
}
// 打った合駒を、王手になる形で取ったあと、何手で詰むか (いちばん短い取り方。B 手以内で詰まなければ PINF)
function capLen(m,B){var to=(m>>8)&255,cl=gen(CB,true,true),cs=[],best=PINF;
  for(var j=0;j<cl;j++){var c=CB[j];if(((c>>8)&255)!==to)continue;make(c);if(legalAfter(c)&&inCheck())cs.push(c);unmake(c);}
  for(var j=0;j<cs.length&&best>0&&!stopF;j++){make(cs[j]);var d=best<PINF?best-2:B;while(d>=0&&!stopF&&prove(false,d)===1){best=PL;d=PL-2;}unmake(cs[j]);}
  return best;}
// 無駄合いは「取ると、ほかの受けで逃げるより長くならない合駒」(取ったあとの手数 <= ほかの受けの手数 V)。
// 2027-01 前は上限 B と比べていたので、取ると同玉と取り返せるような有効な合駒まで数えず、詰んでいないのに「詰み!」と言うことがあった。
// 取ったあとが長い合駒から順に見て、V より長ければふつうの受けとして数える (V もその長さまでのばす)
var VX=0;
function vAnd(B){
  if(stopF)return PINF;var k=vKey(B),e=VM.get(k);if(e)return e.v;
  var L=legalMoves(true),worst=0,wm=0,ws=9,wb=B-1,F=[];
  for(var i=0;i<L.length&&!stopF;i++){var m=L[i];make(m);var v=-1;
    if(isDrop(m)){var to=(m>>8)&255,cl=gen(CB,true,true),cs=[],fut=false;
      for(var j=0;j<cl;j++){var c=CB[j];if(((c>>8)&255)!==to)continue;make(c);if(legalAfter(c)&&inCheck())cs.push(c);unmake(c);}
      for(var j=0;j<cs.length&&!fut;j++){make(cs[j]);bkey();look(BK1,BK2,handPack(),B);if(LT===2)fut=true;unmake(cs[j]);}
      if(!fut){bkey();look(BK1,BK2,handPack(),B-1);if(LT!==2)for(var j=0;j<cs.length&&!fut&&!stopF;j++){make(cs[j]);if(proveIn(false,B,200)===1)fut=true;unmake(cs[j]);}} // 表に無いときだけ読む
      if(fut){unmake(m);F.push(m);continue;}}
    v=vOr(B-1);var sc=isDrop(m)?-1:uCap[usp-1]?0:1;unmake(m);
    if(v>=PINF){worst=PINF;wm=0;break;}
    if(v+1>worst||(v+1===worst&&sc<ws)){worst=v+1;wm=m;ws=sc;}}
  if(worst<B&&F.length&&!stopF){var G=[]; // 上限より短いときだけ、無駄合いと見た合駒を見直す
    for(var i=0;i<F.length&&!stopF;i++){make(F[i]);var c=capLen(F[i],B);unmake(F[i]);if(c>worst)G.push({m:F[i],c:c});}
    G.sort(function(a,b){return b.c-a.c;});
    if(G.length&&VX>=8)stopF=true;VX++;
    for(var i=0;i<G.length&&!stopF;i++){if(G[i].c<=worst)break;make(G[i].m);var b=prove(true,B+1)===1?PL:-1,v=b<0?PINF:vOr(b);unmake(G[i].m);
      if(v>=PINF){worst=PINF;wm=0;break;}if(v+1>worst){worst=v+1;wm=G[i].m;wb=b;}}
    VX--;}
  if(!stopF)VM.set(k,{v:worst,m:wm,b:wb});return worst;
}
// 覚えた木をたどって手順を出す (攻め方の番、上限 b から)
function vWalk(b,pv){var n0=pv.length;
  for(;;){var e=VM.get(vKey(b));if(!e||!e.m)break;pv.push(e.m);make(e.m);b=e.b; // 王手
    var e2=VM.get(vKey(b));if(!e2||!e2.m)break;pv.push(e2.m);make(e2.m);b=e2.b;} // 受け (無駄合いしか無ければ詰み)
  for(var i=pv.length-1;i>=n0;i--)unmake(pv[i]);return pv;}
// 攻め方の番で、B 手以内の詰みの手数と手順 (数えきれなければ null)
function vLine(B){
  VM=new Map();VI=0;VX=0;var v=vOr(B);if(stopF||v>=PINF){VM=null;return null;}
  var pv=vWalk(B,[]);VM=null;
  return pv.length===v?{plies:v,pv:pv}:null;
}
// 玉方の番で (D 手以内に詰む): いちばん長く逃げる受けと、そのあとの手数・手順 (数えきれなければ null)
function vDef(D){
  VM=new Map();VI=0;VX=0;var v=vAnd(D);if(stopF||v>=PINF){VM=null;return null;}
  var e=VM.get(vKey(D)),m=e?e.m:0,pv=[];if(m){make(m);vWalk(D-1,pv);unmake(m);}VM=null;
  return m&&pv.length!==v-1?null:{move:m,plies:m?v-1:0,pv:pv};
}
// ---- 駒余り (2027-01「持ち駒は無くすというルールが反映されていないかも」と言われた) ----
// 詰将棋の決まり: 攻め方はいちばん短く・玉方はいちばん長く指して、詰め上がりに攻め方の持ち駒が残らない。
// 同じ手数の受けがいくつもあるときは、駒が余らない受けが本手順 (余るほうは「同手数駒余り」で、傷にしない)。
// だから「その局面から、どちらも最善 (手数) で、駒を使い切って詰め上がる手順が 1 つでもあるか」= z を見る。v は手数、m は手、b はその先の上限。
// 無駄合いの扱いは vAnd と同じ。時間が切れたら null (分からない)。結果は (局面, 上限) ごとに覚える
var AMM=null;
function handSum(){var h=hand[0],n=0;for(var t=1;t<8;t++)n+=h[t];return n;}
// 読みの手数 (prove) は無駄合いの見かたがゆるく、ほんとうの手数以下になるので、それを下の限りに使って、ほんとうの手数を全部の受けで数える
function aKey(){return h1+","+h2;}
// 攻め方の番 (読みでは L 手で詰む局面)
function aOr(L){
  if(stopF)return null;var k=aKey(),e=AMM.get(k);if(e)return e;
  var ms=legalMoves(true),best=null,cs=[],b=L-1;
  for(var i=0;i<ms.length;i++){make(ms[i]);if(inCheck())cs.push(ms[i]);unmake(ms[i]);}
  for(;b<RMAX&&!stopF;b+=2){ // 短く詰む王手から。見つけた手数までの王手はぜんぶ見る
    for(var i=0;i<cs.length;i++){var m=cs[i];if(!m)continue;make(m);var r=null,ok=prove(false,b)===1;if(ok){cs[i]=0;r=aAnd(PL);}unmake(m);
      if(stopF)return null;if(!ok)continue;if(!r)return null;
      if(!best||r.v+1<best.v||(r.v+1===best.v&&r.z&&!best.z))best={v:r.v+1,z:r.z,m:m};
      if(best.z&&best.v<=b+1)break;}
    if(best&&best.v<=b+1)break;if(!best&&b>L+20)break;}
  if(stopF)return null;if(!best)best={v:PINF,z:false,m:0};
  AMM.set(k,best);return best;
}
// 玉方の番 (読みでは D 手で詰む局面)
function aAnd(D){
  if(stopF)return null;var k=aKey(),e=AMM.get(k);if(e)return e;
  if(((++VI)&63)===0&&now()>deadline){stopF=true;return null;}
  var L=legalMoves(true),best={v:0,z:false,m:0},dr=[];
  var see=function(m,B){make(m);var r=prove(true,B)===1?aOr(aTight()):null;unmake(m);if(!r)return false; // 受け m のあと
    if(r.v+1>best.v||(r.v+1===best.v&&r.z&&!best.z))best={v:r.v+1,z:r.z,m:m};return true;};
  for(var i=0;i<L.length;i++){var m=L[i];
    if(isDrop(m)){make(m);var c=capLen(m,D);unmake(m);if(stopF)return null;dr.push({m:m,c:c});continue;}
    if(!see(m,D-1))return null;}
  dr.sort(function(a,b){return b.c-a.c;});
  for(var i=0;i<dr.length;i++){if(dr[i].c<=best.v&&!(dr[i].c===PINF))break;
    if(!see(dr[i].m,D+1))return null;}
  if(!best.m)best.z=handSum()===0; // 受けが無いか、無駄合いしか無い: 詰め上がり
  AMM.set(k,best);return best;
}
function aTight(){var l=PL;while(l>1&&!stopF&&prove(true,l-2)===1)l=PL;return l;}
// 覚えた手順を出す
function aWalk(){var pv=[];
  for(;;){var e=AMM.get(aKey());if(!e||!e.m)break;pv.push(e.m);make(e.m);}
  for(var i=pv.length-1;i>=0;i--)unmake(pv[i]);return pv;}
// はやい見かた: 手数 L が正しいと分かっているとき、読みの手数だけをたどって「使い切る手順があるか」だけを見る (攻め方は 1 手に 1 枚しか打てないので、
// 持ち駒が多すぎる枝はすぐ捨てられる)。合駒の数えかたがあやしい局面に当たったら ZU を立て、答え (無い) は信じない
var ZU=false;
function zOr(L){
  if(stopF||handSum()>(L+1)/2)return false;var k="z"+vKey(L),e=AMM.get(k);if(e)return e.z;
  var ms=legalMoves(true),z=false,zm=0;
  for(var i=0;i<ms.length&&!z&&!stopF;i++){var m=ms[i];make(m);if(inCheck()&&prove(false,L-1)===1&&zAnd(L-1)){z=true;zm=m;}unmake(m);}
  if(!stopF)AMM.set(k,{z:z,m:zm});return z;
}
function zAnd(D){
  if(stopF)return false;var k="z"+vKey(D),e=AMM.get(k);if(e)return e.z;
  var L=legalMoves(true),z=false,zm=0,g=[],ok=D===0;
  if(D===0)z=handSum()===0;
  else for(var i=0;i<L.length&&!stopF;i++){var m=L[i];make(m);
    if((!isDrop(m)||capLen(m,D)>D)){var lg=prove(true,D-1)===1&&!(D>=3&&prove(true,D-3)===1);if(lg){ok=true;g.push({m:m,s:isDrop(m)?-1:uCap[usp-1]?0:1});}}unmake(m);}
  if(!ok)ZU=true;
  g.sort(function(a,b){return a.s-b.s;});
  for(var i=0;i<g.length&&!z&&!stopF;i++){make(g[i].m);if(zOr(D-1)){z=true;zm=g[i].m;}unmake(g[i].m);}
  if(!stopF)AMM.set(k,{z:z,m:zm});return z;
}
function zWalk(L){var pv=[],b=L;for(;b>0;b--){var e=AMM.get("z"+vKey(b));if(!e||!e.m)break;pv.push(e.m);make(e.m);}
  for(var i=pv.length-1;i>=0;i--)unmake(pv[i]);return pv;}
// 手順の終わりに攻め方の持ち駒に残る駒 (種類ごとの数)。無ければ null
function leftOf(pv){for(var i=0;i<pv.length;i++)make(pv[i]);var h=Array.from(hand[0]),n=handSum();for(var i=pv.length-1;i>=0;i--)unmake(pv[i]);return n?h:null;}
// 詰将棋を指し終えた局面で (ms: はじめからの指し手。S.play で指してある): 駒が余ったのは、解いた人の手のせいか。
// 解く人の番の局面ごとに「使い切る最善の手順があったのに、その手でなくなった (か、手数がのびた)」かを、終わりのほうから見る。
// fault: true (ほかに使い切る詰め方があった) / false (解いた人の手はどれも正しい) / null (読み切れない)。flaw: 問題そのものが、正しく詰めても駒が余る
function tsumeJudge(list,time){
  nodes=0;stopF=false;deadline=now()+time;tgen=(tgen+1)&255;AMM=new Map();VI=0;ttInit();
  var n=list.length,fault=false,at=-1,z0=null,unk=false;
  var exact=function(){for(var d=1;d<=RMAX;d+=2){var s=prove(true,d);if(s===1)return PL;if(s===0)return 0;if(PDR>=RMAX)return -1;}return -1;};
  for(var i=n-1;i>=0;i--){undo();if(side!==0||fault)continue;
    var L=exact(),a=L>0?aOr(L):null,b=null;
    if(stopF||(L>0&&!a)){unk=true;continue;}
    if(i===0)z0=L>0&&a.z;
    if(L<0||!a.z)continue; // この番では、もう使い切る最善の手順は無い
    play(list[i]);var s2=prove(false,a.v-1);if(s2===1)b=aAnd(PL);undo();
    if(stopF||(s2===1&&!b)){unk=true;continue;}
    if(s2!==1||!b.z||b.v+1>a.v){fault=true;at=i;}}
  AMM=null;stopF=false;for(var i=0;i<n;i++)play(list[i]);
  return {fault:fault?true:unk?null:false,at:at,flaw:!fault&&!unk&&z0===false};
}
// 攻め方の番で: {plies: 詰みの手数 (0 = 詰まない), pv: 手順, timeout: 読み切れなかった, depth: 詰みが無いと分かった手数}
function tsumeSolve(ms,maxD){
  nodes=0;stopF=false;var t0=now();deadline=t0+ms;tgen=(tgen+1)&255;
  var cap=Math.min(maxD||RMAX,RMAX);if(!(cap&1))cap--;
  // まず手数の上限を 1・3・5… と上げて読む (短い詰みは速く、いちばん短い手数がそのまま分かる)。時間の 2 割まで
  var L=0,done=0;deadline=t0+ms*0.2;
  for(var d=1;d<=cap;d+=2){var s=prove(true,d);if(s===1){L=PL;break;}if(s===0)break;done=d;if(PDR>=cap){done=cap;break;}}
  stopF=false;deadline=t0+ms;
  if(!L&&done<cap){ // 上限を外して (cap 手まで) 深く読む
    var s=prove(true,cap);
    if(s===1)L=PL;else if(s===-1)done=cap;
  }
  var to=stopF,ex=true;
  if(L>done+2){ // 見つかった手数より 2 手短く詰まないか確かめる (時間の半分まで足す)
    stopF=false;deadline=Math.max(t0+ms,now()+ms*0.2);
    while(L-2>done&&!stopF){var s2=prove(true,L-2);if(s2===1)L=PL;else{if(s2===-1)done=L-2;break;}}
    ex=L-2<=done;
  }
  if(!L)return {plies:0,pv:[],timeout:to&&done<cap,depth:done};
  stopF=false;deadline=now()+Math.max(1000,ms*0.3);
  var v=vLine(L);stopF=false; // 見つけた詰みの木をたどって、手数と手順をそろえて出す
  if(!v&&ex)v={plies:-1,pv:[]}; // 手順と手数がそろわない: 下で全部の受けを数え直す
  if(v){ // amari: 駒が余る問題か (null = 分からない)。left: 手順の終わりに残る駒 (種類ごとの数。無ければ null)
    var xe=ex&&v.plies===L,lf=leftOf(v.pv),am=lf?null:xe?false:null;
    if(ex&&(lf||!xe)){ // この手順では余るか、合駒の数えかたで手数がのびた: 全部の受けで数え直す (同じ手数で使い切る手順があれば、それが本手順)
      if(xe){deadline=now()+Math.max(300,ms*0.6);AMM=new Map();ZU=false;var z=zOr(L),p1=z?zWalk(L):null;AMM=null;var st=stopF;stopF=false;
        if(z&&p1.length===L)return {plies:L,pv:p1,timeout:false,exact:true,amari:false,left:null};
        if(!ZU)return {plies:L,pv:v.pv,timeout:false,exact:true,amari:st?null:true,left:lf};}
      deadline=now()+Math.max(300,ms*0.3);AMM=new Map();VI=0;var a=aOr(L),p2=a&&a.m?aWalk():null;AMM=null;stopF=false;
      if(p2&&p2.length===a.v){xe=true;am=!a.z;if(a.z||a.v!==v.plies){v={plies:a.v,pv:p2};lf=leftOf(p2);}}}
    if(v.plies>0)return {plies:v.plies,pv:v.pv,timeout:false,exact:xe,amari:am,left:lf};}
  deadline=now()+Math.max(800,ms*0.2);var pv=tsLine(L,[]);stopF=false; // 数えきれないとき (まれ): 表をたどった手順
  return {plies:L,pv:pv,timeout:false,exact:false,amari:null,left:leftOf(pv)};
}
// 玉方の番で: 無駄合いを除いていちばん長く逃げる受け。{move, plies: その手のあと詰むまでの手数 (0 = 逃れる), pv: そのあとの手順,
// mated: 無駄合いしか無い (= 詰み)}
function tsumeDefend(ms,maxD){
  nodes=0;stopF=false;var t0=now();deadline=t0+ms;tgen=(tgen+1)&255;
  var cap=Math.min(maxD||RMAX,RMAX)-1;if(cap&1)cap--;
  var D=-1,done=-1;deadline=t0+ms*0.2;
  for(var d=0;d<=cap;d+=2){var s=prove(false,d);if(s===1){D=PL;break;}if(s===0)break;done=d;if(PDR>=cap){D=-2;break;}}
  stopF=false;deadline=t0+ms;
  if(D===-1&&done<cap){
    var s=prove(false,cap);
    if(s===1){D=PL;while(D-2>done&&!stopF){var s2=prove(false,D-2);if(s2===1)D=PL;else{if(s2===-1)done=D-2;break;}}}
    else if(s===-1)D=-2;
  }else if(D===-1&&done>=cap)D=-2;
  var L=legalMoves(true);
  if(D===-1){ // 読み切れない: 表で「詰みにくい」(dn が小さい) 受けを選ぶ
    stopF=false;var pick=L[0]||0,bd=PINF+1;
    for(var i=0;i<L.length;i++){make(L[i]);bkey();look(BK1,BK2,handPack(),cap-1);unmake(L[i]);var v=LT===3?-1:LT?LD:PINF;if(v<bd){bd=v;pick=L[i];}}
    return {move:pick,plies:0,pv:[],timeout:true,depth:done};} // depth: この手数以内には詰まないと分かった
  if(D===-2){ // 詰まない受けがある。それを選ぶ (無駄合いのつもりで打った合駒も、取っても詰まなければ逃れ)
    stopF=false;deadline=now()+ms;var pick=0;
    for(var i=0;i<L.length&&!pick;i++){make(L[i]);bkey();look(BK1,BK2,handPack(),cap-1);if(LT===3)pick=L[i];unmake(L[i]);}
    for(var i=0;i<L.length&&!pick&&!stopF;i++){make(L[i]);if(prove(true,cap-1)===-1)pick=L[i];unmake(L[i]);}
    if(!pick)pick=L[0]||0;
    stopF=false;return {move:pick,plies:0,pv:[],timeout:false};}
  if(D===0){stopF=false;return {move:0,plies:0,pv:[],mated:true,timeout:false};} // 無駄合いしか無い
  stopF=false;deadline=now()+Math.max(1000,ms*0.4);
  var w=vDef(D);stopF=false;
  if(w){if(!w.move)return {move:0,plies:0,pv:[],mated:true,timeout:false};if(w.plies+1!==D||leftOf([w.move].concat(w.pv))){ // 駒が余る受けか、手数が読みとちがう: 全部の受けで数え直す。同じ手数で余らない受けがあれば、それが本手順
      deadline=now()+Math.max(600,ms*0.3);AMM=new Map();VI=0;var a=aAnd(D),p2=a&&a.m?aWalk():null;AMM=null;stopF=false;
      if(p2&&p2.length===a.v&&(a.z||a.v!==w.plies+1))return {move:p2[0],plies:a.v-1,pv:p2.slice(1),timeout:false};}
    return {move:w.move,plies:w.plies,pv:w.pv,timeout:false};}
  deadline=now()+Math.max(1000,ms*0.3); // 数えきれないとき (まれ): 表の手数で選ぶ
  var a=andPick(D);if(!a.move){stopF=false;return {move:0,plies:0,pv:[],mated:true,timeout:false};}
  var pv=[];make(a.move);tsLine(a.len,pv);unmake(a.move);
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
return {hash:function(){return h1+":"+h2;},reset:reset,setSfen:setSfen,play:play,undo:undo,legalMoves:legalMoves,think:think,findMate:findMate,tsumeSolve:tsumeSolve,tsumeDefend:tsumeDefend,tsumeJudge:tsumeJudge,perft:perft,inCheck:inCheck,
  evaluate:evaluate,repetitionStatus:repetitionStatus,SQ:SQ,ROW:ROW,COL:COL,board:board,hand:hand,
  get side(){return side;},get game(){return game;},king:king,
  attacked:attacked};
})();
if(typeof module!=="undefined")module.exports=Shogi;
