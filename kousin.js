// 公開中の版 (main) で遊んだ端末が、新しい版になるとき。エンジンを取り直した回数・記録が残るか・つようら王の量をサーバーで数える
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright'),BF=require(path.join(process.argv[3],'browser-features.js'));
let root=process.argv[2],hits={},bytes={};const NEW=process.argv[3];
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(root,u);if(!fs.existsSync(f)){s.writeHead(404);return s.end();}
 hits[u]=(hits[u]||0)+1;bytes[u]=fs.statSync(f).size;s.writeHead(200,{'content-type':T[path.extname(f)]||'text/plain','cache-control':'max-age=600'});fs.createReadStream(f).pipe(s);}).listen(8199,async()=>{
 const b=await chromium.launch(),x=await b.newContext({viewport:{width:430,height:932}}),p=await x.newPage();let bad=0;p.on('pageerror',e=>{bad++;console.log('PAGEERROR',e.message);});
 const ck=(c,m)=>{if(!c)bad++;console.log((c?'OK ':'NG ')+m);};
 const go=async()=>{await p.goto('http://localhost:8199/').catch(()=>{});for(let i=0;i<60;i++){try{if(await p.evaluate(()=>window.crossOriginIsolated))break;}catch(e){}await p.waitForTimeout(250);}await p.waitForTimeout(800);};
 const cands=()=>p.waitForFunction(()=>document.querySelectorAll('#study .cand').length===3,null,{timeout:60000}).then(()=>true,()=>false);
 const W='/yaneuraou.halfkp.wasm',ty=()=>Object.keys(hits).filter(k=>/tsuyoura\/engine\/(yaneuraou\.|nn|prog|eval_o)/.test(k));
 await go();await p.click('#segSide button[data-v="0"]');await p.click('#bStart');ck(await cands(),'前の版で水匠と対局');await p.waitForTimeout(4000);
 await p.click('#board .cell[data-i="56"]');await p.click('#board .cell[data-i="47"]');await p.waitForFunction(()=>JSON.parse(localStorage.onishogi).moves.length===2,null,{timeout:60000});
 // 棋譜・みてもらった棋譜・詰将棋・設定も入れておく
 await p.evaluate(r=>{localStorage.onishogi_kifs=JSON.stringify([r,Object.assign({},r,{id:2,clk:'10-30'})]);localStorage.onishogi_miru=JSON.stringify([{id:5,date:'2026/12/27 10:00',me:0,start:null,names:['ひな',''],moves:r.moves,an:r.moves.concat(0).map(()=>[10,'2g2f']),pts:[2]}]);localStorage.onishogi_tsume='[{"id":1,"sfen":"4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p 1","n":1}]';localStorage.onishogi_q='{"lv":9,"done":{"3":[0,1,2],"9":[4]}}';localStorage.onishogi_taikai='15-30';localStorage.onishogi_hidecand='0';},BF.rec({}));
 const ls=await p.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));const h0=hits[W];console.log('前の版: 水匠を取った回数',h0);
 root=NEW;await go();await p.waitForTimeout(4000);await go();
 ck(await p.evaluate(()=>!!document.getElementById('tabSenkei')),'新しい版になった (戦型のタブがある)');ck(await p.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()))===ls,'記録・設定・指しかけがそのまま');
 ck(await p.evaluate(()=>document.querySelector('#segOpp .on').textContent)==='水匠'&&hits[W]===h0&&ty().length===0,'相手は水匠のまま。水匠を取り直さず、つようら王もまだ取らない');
 await p.click('#bResume');ck(await cands()&&hits[W]===h0,'指しかけの対局をつづきから水匠と指せる');
 await p.click('#board .cell[data-i="61"]');await p.click('#board .cell[data-i="52"]').catch(()=>{});await p.waitForTimeout(500);
 await go();await p.click('#startTabs button[data-tab="kifu"]');await p.click('#bRecs');ck(await p.locator('#recList .rec').count()===2,'保存した棋譜 2 局が並ぶ');await p.click('#bRecClose');await p.click('#startTabs button[data-tab="kifu"]');await p.click('#bMiruList');await p.click('#miruList .recopen');ck(await p.evaluate(()=>window.__app.review().n===10),'前にみてもらった棋譜が開く');await p.click('.rv-x');await p.waitForTimeout(200);await p.evaluate(()=>document.getElementById('miruClose').click());await p.click('#startTabs button[data-tab="game"]');
 await p.click('#bCfg');await p.click('#segOpp button[data-v="2"]');await p.click('#cfgClose');await p.click('#bStart');ck(await cands(),'つようら王と対局');const t=ty();ck(t.length===5&&t.every(k=>hits[k]===1),'つようら王は 1 回だけ取る: '+t.map(k=>k.split('/').pop()+' '+bytes[k]).join(', ')+' 合計 '+(t.reduce((a,k)=>a+bytes[k],0)/1e6).toFixed(2)+'MB');
 await p.waitForTimeout(1500);await go();await p.click('#bStart');ck(await cands()&&ty().every(k=>hits[k]===1),'次からは取り直さない');
 // もう一度 版が上がっても取り直さない
 const v=fs.readFileSync(path.join(NEW,'sw.js'),'utf8');fs.writeFileSync(path.join(NEW,'sw.js'),v.replace(/const VERSION = 'v\d+'/,"const VERSION = 'v999'"));await go();await p.waitForTimeout(3000);await go();const ks=await p.evaluate(()=>caches.keys());await p.click('#bStart');ck(await cands()&&ks.includes('onishogi-v999')&&ty().every(k=>hits[k]===1)&&hits[W]===h0,'次に版が上がっても、どちらのエンジンも取り直さない ('+ks+')');
 await x.setOffline(true);await go();await p.click('#bStart');ck(await cands(),'圏外でつようら王');await p.click('#bResign');await p.click('#bResignYes');await p.waitForTimeout(300);await p.click('#bResign');await p.click('#bCfg');await p.click('#segOpp button[data-v="0"]');await p.click('#cfgClose');await p.click('#bStart');ck(await cands(),'圏外で水匠');
 await go();await p.click('#startTabs button[data-tab="senkei"]');await p.click('#bSenkei');await p.click('#skList button[data-id="gangi"]');await p.click('#skStart');await p.waitForTimeout(600);ck(await p.evaluate(()=>document.querySelectorAll('.skto').length===1),'圏外でも戦型の練習ができる');
 console.log(bad?'NG':'ぜんぶ OK');process.exit(bad?1:0);});
