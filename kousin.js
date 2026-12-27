// 公開中の版 (main) で遊んだ端末が、新しい版になるとき。水匠を取り直した回数をサーバーで数える
const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
let root=process.argv[2],hits=0;const NEW=process.argv[3];
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(root,u);if(!fs.existsSync(f)){s.writeHead(404);return s.end();}
 if(u.endsWith('.wasm'))hits++;s.writeHead(200,{'content-type':T[path.extname(f)]||'text/plain','vary':'Accept-Encoding','cache-control':'max-age=600'});fs.createReadStream(f).pipe(s);}).listen(8199,async()=>{
 const b=await chromium.launch(),x=await b.newContext({viewport:{width:430,height:932}}),p=await x.newPage();p.on('pageerror',e=>console.log('PAGEERROR',e.message));
 const go=async()=>{await p.goto('http://localhost:8199/').catch(()=>{});for(let i=0;i<60;i++){try{if(await p.evaluate(()=>window.crossOriginIsolated))break;}catch(e){}await p.waitForTimeout(250);}await p.waitForTimeout(800);};
 const cands=()=>p.waitForFunction(()=>document.querySelectorAll('#study .cand').length===3,null,{timeout:60000}).then(()=>true,()=>false);
 const keys=()=>p.evaluate(async()=>{const o={};for(const k of await caches.keys())o[k]=(await (await caches.open(k)).keys()).filter(r=>/wasm$/.test(r.url)).length;return JSON.stringify(o);});
 await go();await p.click('#segSide button[data-v="0"]');await p.click('#bStart');console.log('old: cands',await cands());await p.waitForTimeout(4000);
 await p.click('#board .cell[data-i="56"]');await p.click('#board .cell[data-i="47"]');await p.waitForFunction(()=>JSON.parse(localStorage.onishogi).moves.length===2,null,{timeout:60000});
 const ls=await p.evaluate(()=>JSON.stringify(localStorage));console.log('old wasm hits',hits,await keys());
 const h0=hits;root=NEW;await go();await p.waitForTimeout(4000);await go();
 console.log('new caches',await keys());console.log('localStorage same',await p.evaluate(()=>JSON.stringify(localStorage))===ls);
 await p.click('#bResume');const c=await cands();console.log('new: resume cands',c,'wasm re-downloads',hits-h0);
 await x.setOffline(true);await go();await p.click('#bResume');console.log('offline resume cands',await cands());
 const good=c&&hits===h0;console.log(good?'OK':'NG');process.exit(good?0:1);});
