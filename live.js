// 公開ページそのものを iPhone 16 Plus の大きさで動かして見る (main には入れない)
const { chromium } = require('playwright'), BF = require('./browser-features.js'); let bad = 0;
(async () => {
  const browser = await chromium.launch(), errors = [], URL = 'https://kakugawari.github.io/onishogi/';
  const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK ' : 'NG ') + m); };
  const settle = async (p) => { for (let i = 0; i < 80; i++) { try { if (await p.evaluate(() => window.crossOriginIsolated && !!window.__app)) break; } catch (e) {} await p.waitForTimeout(250); } await p.waitForTimeout(600); };
  const r = await fetch(URL + 'sw.js?x=' + Date.now(), { cache: 'no-store' }); const v = (await r.text()).match(/VERSION = '(v\d+)'/)[1]; ok(v === 'v49', '公開ページの版 ' + v);
  await BF.amari({ browser, URL, settle, ok, section: (t) => console.log('== ' + t), errors });
  ok(!errors.length, 'エラーなし ' + errors.slice(0, 3)); await browser.close(); console.log(bad ? 'NG' : 'ぜんぶ OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('NG ' + e.stack); process.exit(1); });
