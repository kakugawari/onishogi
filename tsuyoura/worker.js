// SPDX-License-Identifier: GPL-3.0-or-later
// つようら王 (やねうら王の WASM・1 スレッド) を画面とは別の糸で動かす。お試しページ (tsuyoura-test) の engine/worker.js に「とちゅうで止める」を足した物
//
// このエンジンは 1 スレッドなので、読みはじめると終わるまで "stop" を受け取れない。そこで画面と共有する旗 (SharedArrayBuffer) を見て、
// 旗が立ったら時計を進めて見せる。エンジンは読みながら 1000 局面ごとほどに時計を見るので、「時間を使いきった」と思ってすぐ手を返す (実測 2〜3 ms)。
// エンジンの中身 (engine/) は変えていない
let engine = null, flag = null, skew = 0;
const realNow = performance.now.bind(performance);
// 旗が立っているあいだは呼ぶたびに進む (読みはじめの時刻を取る前に旗が立っていても、次に見たときには過ぎている)
const now = () => { if (flag && Atomics.load(flag, 0)) skew += 1e5; return realNow() + skew; };
try { Object.defineProperty(performance, 'now', { value: now, configurable: true, writable: true }); } catch (e) { /* 止められないだけ */ }

const fail = (e) => postMessage({ type: 'error', message: String((e && e.message) || e) });
onmessage = async (ev) => {
  if (typeof ev.data === 'string') { if (engine) engine.postMessage(ev.data); return; }
  flag = ev.data.stop || null;
  try {
    const get = async (name) => {
      const r = await fetch('engine/' + name);
      if (!r.ok) throw new Error(name + ' が見つかりません (' + r.status + ')');
      return r.arrayBuffer();
    };
    const names = ['nn.bin', 'progress.bin', 'eval_options.txt'];
    const [wasm, ...files] = await Promise.all(['yaneuraou.wasm', ...names].map(get));
    importScripts('engine/yaneuraou.js');
    const m = await YaneuraOu({
      wasmBinary: wasm,
      locateFile: (n) => new URL('engine/' + n, location.href).href,
      onUsiLine: (l) => postMessage(l),
      printErr: () => {},
      onAbort: (r) => fail('エンジンが止まりました: ' + r)
    });
    m.FS.mkdir('/eval');
    names.forEach((n, i) => m.FS.writeFile('/eval/' + n, new Uint8Array(files[i])));
    engine = m;
    postMessage({ type: 'ready', canStop: !!flag && performance.now === now });
  } catch (e) { fail(e); }
};
