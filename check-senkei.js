/*
 * 戦型の手順 (senkei.js の LINES) を、水匠5 で 1 手ずつ確かめる道具 (アプリでは使わない)。
 *   node check-senkei.js 1500 g1 g2   … 1 手 1.5 秒ずつ・手順 g1 と g2 だけ (名前を省くと全部。24 本で 15 分ほど)
 * それぞれの手について「いちばんいい手の評価」と「その手を指したときの評価」を読み、先手から見た評価と損 (**-N) を出す
 */
const { fork } = require('node:child_process'), K = require('./senkei.js'), ms = +process.argv[2] || 1500, names = process.argv.slice(3);
async function engine() {
  const e = await require('./yaneuraou.halfkp.js')(); let ls = [], cb = null;
  e.addMessageListener((l) => { ls.push(l); if (cb && l.startsWith(cb.t)) { const c = cb; cb = null; c.r(ls); ls = []; } });
  const ask = (t, ...c) => new Promise((r) => { cb = { t, r }; c.forEach((x) => e.postMessage(x)); });
  await ask('usiok', 'usi'); await ask('readyok', 'setoption name Threads value 1', 'setoption name USI_Hash value 64', 'setoption name NetworkDelay value 0', 'setoption name NetworkDelay2 value 0', 'isready');
  return async (moves, only) => {
    const o = await ask('bestmove', 'position startpos' + (moves.length ? ' moves ' + moves.join(' ') : ''), 'go movetime ' + ms + (only ? ' searchmoves ' + only : '')); let r = null;
    for (const l of o) { const s = l.match(/ score (cp|mate) ([-+]?\d+)/), p = l.match(/ pv (.+)$/); if (s && p && !/bound/.test(l)) r = { ev: s[1] === 'cp' ? +s[2] : 30000 * Math.sign(+s[2]), pv: p[1].trim().split(/\s+/) }; }
    return r;
  };
}
if (process.env.SENKEI_WORKER) (async () => {
  const go = await engine(); process.on('disconnect', () => process.exit(0));
  process.on('message', async (j) => { const a = await go(j.ms.slice(0, j.i)), u = j.ms[j.i], b = !u || a.pv[0] === u ? a : await go(j.ms.slice(0, j.i), u); process.send({ j, best: a.pv[0], loss: a.ev - b.ev, ev: b.ev }); });
  process.send({});
})(); else {
  const jobs = [], out = {}; for (const k of names.length ? names : Object.keys(K.LINES)) { const m = K.LINES[k].m.split(' '); out[k] = []; for (let i = 0; i <= m.length; i++) jobs.push({ k, ms: m, i }); }
  let left = jobs.length;
  for (let w = 0; w < 3; w++) { const c = fork(__filename, process.argv.slice(2), { env: { ...process.env, SENKEI_WORKER: '1' } });
    c.on('message', (d) => {
      if (d.j) { const { k, i, ms: m } = d.j; out[k][i] = m[i] ? `${i + 1}${i % 2 ? '△' : '▲'}${m[i]}(${(i % 2 ? -1 : 1) * d.ev}${d.loss > 50 ? ` **-${d.loss} ${d.best}` : ''})` : 'おわり ' + (i % 2 ? -1 : 1) * d.ev; if (--left === 0) { for (const n in out) console.log('== ' + n + ' ' + K.LINES[n].t.filter(Boolean)[0] + '\n' + out[n].join(' ') + '\n'); process.exit(0); } }
      const j = jobs.shift(); if (j) c.send(j);
    }); }
}
