/* 地底語の音声 ─ Conlingo
 * 地底語のローマ字 → IPA（docs/chitei-language.md 2.5）→ chimera（物理モデルの声）で波形を作る。
 * エンジンは voice-engine.js（tools/build-voice.js の生成物）が埋め込んだ WebAssembly。無ければ音が出ないだけで、
 * ほかは動く（ChiteiVoice.available が false）。
 * 生成は実時間の約 0.2 倍かかる（24 kHz）。ブラウザでは Web Worker で作り、画面を止めない。
 * 同じ文は一度だけ作る（prepare で先に作っておける）。
 * ブラウザでは window.ChiteiVoice、Node では module.exports。glyphs.js（Chitei.tokenize）を先に読み込む。
 */
(function (root) {
  const C = root.Chitei || (typeof require !== 'undefined' ? require('./glyphs.js') : null);
  /** 生成の標本化周波数（Hz）。16〜32 kHz は速さが同じ（実時間の約 0.2 倍：エンジンが内部で細かく計算し直す）。
   *  16 kHz では吸着音 q の鋭さが消えて低くこもる（弾く音の 2 kHz 以上が 2 %、48 kHz で 30 %）。24 kHz で 26 %。
   *  48 kHz は実時間の 1.2 倍かかり、待たせる */
  const RATE = 24000;

  /* ── ローマ字 → IPA ── */
  const LONG = { 'ā': 'aː', 'ē': 'eː', 'ī': 'iː', 'ō': 'oː', 'ū': 'uː' };
  // p t k は息を強く出さない（˭）。付けないと英語式の帯気音になり、t が c [ts] に近く聞こえる
  const MAP = { c: 'ts', q: 'ǃ', p: 'p˭', t: 't˭', k: 'k˭' };
  // 鼻音の同化（仕様書 2.5）：1語の中で、子音の前の m n ŋ は後ろの子音の位置に合わせて読む。綴りは変えない
  const NASAL_BEFORE = {};
  ['p', 'm', 'f', 'w'].forEach(c => { NASAL_BEFORE[c] = 'm'; });
  ['t', 'c', 'n', 's', 'ʃ', 'l', 'j'].forEach(c => { NASAL_BEFORE[c] = 'n'; });
  ['k', 'q', 'ŋ', 'χ'].forEach(c => { NASAL_BEFORE[c] = 'ŋ'; });
  const assimilate = ph => ph.map((p, i) => (p === 'm' || p === 'n' || p === 'ŋ') && NASAL_BEFORE[ph[i + 1]] || p);
  function wordIPA(word) {
    const ph = assimilate(C.tokenize(word.replace(/-/g, '')).filter(p => typeof p === 'string'));
    if (!ph.length) return '';
    // 強勢は語の最初の音節（＝語頭）に弱くつく
    return 'ˈ' + ph.map(p => LONG[p] || MAP[p] || p).join('');
  }
  // 文（語は空白区切り、形態素の - は無視）→ IPA
  // 長母音の長さの補正：chimera は ː の母音を固定の長さ（0.26 秒）にする一方、発話の最後の母音は規則で 1.4 倍に
  // 伸ばすので、最後に来た長母音が短母音と同じ長さに聞こえる。最後の母音が長母音なら ːː（0.43 秒）にする。
  // 母音が1つだけの発話（字の音・1音節の語）は強勢を付けない。強勢の分だけ短母音が伸び、長短の差が縮むため。
  // 測った長さ：a 0.32 秒・ā 0.53 秒、ka 0.43 秒・kā 0.64 秒（語の途中の長母音はもとから約 1.8 倍ある）
  // 語末の鼻音の後の語頭の k：chimera では鼻音の閉じ（唇・舌先）が解ける前に k の奥舌が閉じ、間に閉じ込めた空気が
  // 吸われて吸着音 q [ǃ] のように鳴る（*pun kelo*：k の破裂の鋭さが q とほぼ同じ。語の中は同化して ŋk なので鳴らない）。
  // 語境に声門の閉じ ʔ を挟んで、鼻音を解いてから k を閉じさせる。音素ではなく合成器の都合
  // 語頭の q [ǃ] の前も同じ：chimera は吸着音の舌の閉じを前の語の末の母音のうちから始め、母音が消えかける
  // （*pesal-we qum-mo* の e が他の e の半分ほどの大きさ）。ʔ を挟めば母音は元の大きさで、q の鋭さも落ちない
  const NASAL_END = /[mnŋ]$/;
  const catchAfter = (w, next) => next && (next.startsWith('ˈǃ') || (NASAL_END.test(w) && next.startsWith('ˈk')));
  function toIPA(text) {
    const words = text.trim().split(/\s+/).map(wordIPA).filter(Boolean);
    let ipa = words.map((w, i) => (catchAfter(w, words[i + 1]) ? w + 'ʔ' : w)).join(' ');
    ipa = ipa.replace(/([aeiou])ː(?=[^aeiou]*$)/, '$1ːː');
    if ((ipa.match(/[aeiou]/g) || []).length === 1) ipa = ipa.replace('ˈ', '');
    return ipa;
  }

  /* ── エンジン本体 ── Worker の中でも動くよう、外の変数を使わない1つの関数にする */
  function engineCore(b64, rate) {
    const RECORD = 272, BLOCK = 2048, F0 = 200, FEMALE = { female: 1, child: 0 };
    const KEYS = ['jaw', 'tbX', 'tbY', 'ttX', 'ttY', 'ttCurl', 'root', 'lipAp', 'lipProt', 'lipWidth', 'labiodental', 'velum', 'larynx', 'epilarynx', 'ventricular', 'lateral', 'dorsum',
      'abduction', 'closure', 'breath', 'f0', 'vibrato'];
    const KEY_INDEX = {}; KEYS.forEach((k, i) => { KEY_INDEX[k] = i; });
    const bin = typeof atob === 'function' ? Uint8Array.from(atob(b64), c => c.charCodeAt(0)) : Buffer.from(b64, 'base64');
    return WebAssembly.instantiate(bin, {}).then(({ instance }) => {
      const ex = instance.exports;
      if (ex.chimera_layout_version() !== 1 || ex.chimera_gesture_record_size() !== RECORD) throw new Error('chimera の版が合わない');
      const h = ex.engine_new(rate);
      ex.engine_set_body(h, FEMALE.female, FEMALE.child);
      const v = new Float64Array(ex.memory.buffer, ex.engine_values(h), 32);
      v.fill(NaN); v[0] = F0;
      ex.engine_set_source(h);
      // JSON で呼ぶ関数（tokenizeIpa, planUtterance）
      const call = (fn, args) => {
        const req = new TextEncoder().encode(JSON.stringify(Object.assign({ fn }, args)));
        const ptr = ex.chimera_alloc(req.length);
        new Uint8Array(ex.memory.buffer, ptr, req.length).set(req);
        const code = ex.chimera_call(ptr, req.length);
        ex.chimera_free(ptr, req.length);
        const res = JSON.parse(new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.chimera_result_ptr(), ex.chimera_result_len())));
        if (code !== 0) throw new Error(`chimera ${fn}: ${res.error}`);
        return res;
      };
      // 動きの予定 → エンジンの記録（chimera の src/wasm/wire.ts と同じ形、272 バイト）
      const write = gestures => {
        const at = ex.engine_records(h), n = gestures.length;
        const dv = new DataView(ex.memory.buffer, at, n * RECORD), bytes = new Uint8Array(ex.memory.buffer, at, n * RECORD);
        gestures.forEach((g, i) => {
          const o = i * RECORD, head = [g.t0, g.t1, g.rampIn, g.rampOut, g.strength, g.speed, g.releaseHold, g.tag];
          head.forEach((x, j) => dv.setFloat64(o + j * 8, x == null ? NaN : x, true));
          for (let k = 0; k < KEYS.length; k++) dv.setFloat64(o + 64 + k * 8, NaN, true);
          Object.keys(g.targets || {}).forEach(key => { const x = g.targets[key]; if (KEY_INDEX[key] !== undefined && x != null) dv.setFloat64(o + 64 + KEY_INDEX[key] * 8, x, true); });
          bytes[o + 240] = 255; // 名前は渡さない（表示用）
        });
        return n;
      };
      // IPA → 波形
      return ipa => {
        const segments = call('tokenizeIpa', { text: ipa });
        const plan = call('planUtterance', { segments, options: { body: FEMALE, t0: 0.05, f0: F0 } });
        ex.engine_schedule(h, write(plan.gestures), 0, 1);
        const total = Math.round((plan.end + 0.25) * rate), out = new Float32Array(total);
        for (let i = 0; i < total; i += BLOCK) {
          const m = Math.min(BLOCK, total - i);
          out.set(new Float32Array(ex.memory.buffer, ex.engine_render(h, m), m), i);
        }
        return out;
      };
    });
  }

  /* ── 生成の窓口：Worker（ブラウザ）か、その場（Node・Worker が使えないとき） ── */
  let synthIPA = null;
  const onThisThread = b64 => engineCore(b64, RATE).then(synth => ipa => Promise.resolve(synth(ipa)));
  // Worker で動かす。準備ができたら（エンジンを作れたら）解決し、できなければ失敗する
  function inWorker(b64) {
    return new Promise((resolve, reject) => {
      // file:// のページは Worker のファイルを読めないので、中身を文字列から作る
      const src = `const core = ${engineCore.toString()};
        let ready = null;
        onmessage = e => {
          const m = e.data;
          if (m.init) {
            ready = core(m.b64, m.rate);
            ready.then(() => postMessage({ ready: true }), err => postMessage({ failed: String(err && err.stack || err) }));
            return;
          }
          ready.then(synth => { const w = synth(m.ipa); postMessage({ id: m.id, w }, [w.buffer]); })
               .catch(err => postMessage({ id: m.id, error: String(err) }));
        };`;
      let worker;
      try { worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); } catch (e) { reject(e); return; }
      const waiting = new Map(); let next = 0;
      const timer = setTimeout(() => reject(new Error('Worker の準備が 10 秒で終わらない')), 10000);
      worker.onerror = e => { clearTimeout(timer); reject(new Error('Worker: ' + (e.message || 'error'))); };
      worker.onmessage = e => {
        const m = e.data;
        if (m.ready) { clearTimeout(timer); resolve(ipa => new Promise((ok, ng) => { const id = next++; waiting.set(id, { ok, ng }); worker.postMessage({ id, ipa }); })); return; }
        if (m.failed) { clearTimeout(timer); reject(new Error(m.failed)); return; }
        const p = waiting.get(m.id);
        if (!p) return;
        waiting.delete(m.id);
        m.error ? p.ng(new Error(m.error)) : p.ok(m.w);
      };
      worker.postMessage({ init: true, b64, rate: RATE });
    });
  }
  function start() {
    if (synthIPA) return synthIPA;
    const b64 = root.CHIMERA_WASM_B64;
    if (!b64) return (synthIPA = Promise.reject(new Error('voice-engine.js がない（node tools/build-voice.js）')));
    if (typeof Worker !== 'function' || typeof Blob !== 'function') return (synthIPA = onThisThread(b64));
    // Worker が使えなければ、画面と同じスレッドで作る（生成中は画面が少し止まる）
    return (synthIPA = inWorker(b64).catch(e => {
      if (root.console) console.warn('ChiteiVoice: Worker を使えないので画面のスレッドで作る:', e.message);
      return onThisThread(b64);
    }));
  }

  /* ── 生成の待ち行列 ──
   * エンジンは1つで、1文に 0.3 秒ほどかかる。Worker へは1文ずつ渡す（渡した分は取り消せないので）。
   * いま聞きたい文（urgent）は先頭に割り込み、画面を移ったら作り始めていない文は取り消せる（clear） */
  const jobs = [];
  let busy = false;
  function pump() {
    if (busy || !jobs.length) return;
    busy = true;
    const j = jobs.shift();
    start().then(synth => synth(j.ipa)).then(j.resolve, j.reject).then(() => { busy = false; pump(); });
  }
  function enqueue(key, urgent) {
    const ipa = toIPA(key);
    if (!ipa) return Promise.resolve(new Float32Array(0));
    return new Promise((resolve, reject) => {
      const j = { key, ipa, resolve, reject };
      urgent ? jobs.unshift(j) : jobs.push(j);
      pump();
    });
  }
  /** 地底語の文 → 波形（Float32Array、RATE Hz） */
  const synthesize = text => enqueue(text.trim(), true);
  /** 作り始めていない文をすべて取り消す（画面を移ったとき） */
  function clear() {
    while (jobs.length) { const j = jobs.shift(); cache.delete(j.key); j.reject(new Error('cancelled')); }
  }

  /* ── 再生（ブラウザ） ── */
  let ctx = null, current = null;
  const cache = new Map();
  /** 文の音声を作っておく（同じ文は一度だけ作る）。urgent なら列の先頭へ。Promise<AudioBuffer> */
  function prepare(text, urgent) {
    const key = text.trim();
    if (cache.has(key)) {
      // まだ列にあれば先頭へ
      const i = jobs.findIndex(j => j.key === key);
      if (urgent && i > 0) jobs.unshift(jobs.splice(i, 1)[0]);
      return cache.get(key);
    }
    const job = enqueue(key, urgent).then(w => {
      ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
      const b = ctx.createBuffer(1, Math.max(1, w.length), RATE);
      b.copyToChannel(w, 0);
      return b;
    });
    job.catch(() => cache.delete(key));
    cache.set(key, job);
    return job;
  }
  /** 読み上げる（前の音は止める）。終わったら解決する */
  async function speak(text) {
    const b = await prepare(text, true);
    ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    stop();
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(ctx.destination);
    current = src;
    src.start();
    return new Promise(r => { src.onended = () => { if (current === src) current = null; r(); }; });
  }
  function stop() { if (current) { try { current.stop(); } catch (e) { /* 止まっている */ } current = null; } }

  const API = {
    get available() { return !!root.CHIMERA_WASM_B64; },
    RATE, toIPA, synthesize, prepare, speak, stop, clear,
    /** ツールと試験用：任意の標本化周波数でエンジンを作る（b64, rate → Promise<ipa → Float32Array>） */
    _engineCore: engineCore
  };
  if (typeof module !== 'undefined') module.exports = API; else root.ChiteiVoice = API;
})(typeof window !== 'undefined' ? window : globalThis);
