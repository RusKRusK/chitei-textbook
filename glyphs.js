/* 地底語 グリフ定義 ─ Conlingo
 * 各グリフは「芯溝(spine)」y=0 にぶら下がる刻線で構成される。
 * 子音: 芯溝の「深側」(y>0) に垂れる / 母音: 「浅側」(y<0) に立つ
 * 子音は 調音位置 → 幹の形, 調音方法 → 先端の形 で規則的に合成される。
 */
(function (root) {
  const SW = 2.6; // stroke width

  // 調音位置: 幹の始点・終点
  const PLACE = {
    labial:  { name: '唇',   top: [16, 0], bot: [8, 26] },
    coronal: { name: '歯茎', top: [12, 0], bot: [12, 26] },
    palatal: { name: '硬口蓋', top: [12, 0], bot: [12, 26], bar: true },
    dorsal:  { name: '奥',   top: [8, 0],  bot: [16, 26] },
    glottal: { name: '喉',   top: [12, 10], bot: [12, 26] }
  };
  const MANNER = {
    stop:   { name: '破裂', mark: '足' },
    click:  { name: '破擦・吸着', mark: '環' }, // c は破擦音 [ts]、q は吸着音 [ǃ]。c は昔は吸着音で、環はその名残（world.md 3.8）
    nasal:  { name: '鼻',   mark: '笠' },
    fric:   { name: '摩擦', mark: '波' },
    approx: { name: '接近', mark: '鉤' }
  };

  const CONS = {
    p: ['stop', 'labial'], t: ['stop', 'coronal'], k: ['stop', 'dorsal'],
    c: ['click', 'coronal'], q: ['click', 'dorsal'],
    m: ['nasal', 'labial'], n: ['nasal', 'coronal'], 'ŋ': ['nasal', 'dorsal'],
    f: ['fric', 'labial'], s: ['fric', 'coronal'], 'ʃ': ['fric', 'palatal'],
    'χ': ['fric', 'dorsal'], h: ['fric', 'glottal'],
    w: ['approx', 'labial'], l: ['approx', 'coronal'], j: ['approx', 'palatal']
  };

  const f = n => +n.toFixed(2);

  function consonant(ph) {
    const [manner, place] = CONS[ph];
    const P = PLACE[place];
    const [tx, ty] = P.top, [bx, by] = P.bot;
    const strokes = [], rings = [];
    if (manner === 'fric') {
      // 波打つ幹
      const dx = bx - tx, dy = by - ty, len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len, off = 4.4;
      const pts = [0, .25, .5, .75, 1].map((t, i) => {
        const o = (i === 0 || i === 4) ? 0 : (i % 2 ? off : -off);
        return [tx + dx * t + nx * o, ty + dy * t + ny * o];
      });
      strokes.push('M' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join(' L'));
    } else {
      strokes.push(`M${tx} ${ty} L${bx} ${by}`);
    }
    if (P.bar) strokes.push('M6.5 10 H17.5');
    if (manner === 'stop') strokes.push(`M${bx - 7} ${by} H${bx + 7}`);
    if (manner === 'nasal') strokes.push(`M${bx - 7.5} ${by + 7} Q${bx} ${by - 7} ${bx + 7.5} ${by + 7}`);
    if (manner === 'click') rings.push([bx, by + 5, 5]);
    if (manner === 'approx') strokes.push(`M${bx} ${by} C${bx} ${by + 9} ${bx + 8} ${by + 9} ${bx + 8} ${by + 1}`);
    return { ph, kind: 'C', manner, place, w: 24, strokes, rings, dots: [] };
  }

  // 母音: 芯溝の上に立つ短い刻み。長母音は頂に刻み点。
  const VSHAPE = {
    a: { strokes: ['M10 0 V-12'], rings: [] },
    e: { strokes: ['M4 0 L10 -12 L16 0'], rings: [] },
    i: { strokes: ['M7 0 V-12', 'M13 0 V-12'], rings: [] },
    o: { strokes: ['M10 0 V-2'], rings: [[10, -7, 5]] },
    u: { strokes: ['M4 -12 Q10 12 16 -12'], rings: [] }
  };
  const LONG = { 'ā': 'a', 'ē': 'e', 'ī': 'i', 'ō': 'o', 'ū': 'u' };

  function vowel(ph) {
    const base = LONG[ph] || ph, s = VSHAPE[base];
    return {
      ph, kind: 'V', long: !!LONG[ph], base, w: 20,
      strokes: s.strokes.slice(), rings: s.rings.slice(),
      dots: LONG[ph] ? [[10, -17.5, 2.1]] : []
    };
  }

  // 数字（6進法 0〜5）: 芯溝を横切る刻み。浅側に短く(-6)、深側に長い(+10)ので、向きが分かる。
  // 1〜5 は刻みの本数（間隔4）。0 は芯溝にかかる環（空洞）。数字どうしの間は16あく。
  function digit(d) {
    if (d === 0) return { ph: 'd0', kind: 'D', value: 0, w: 18, strokes: [], rings: [[9, 3, 4.5]], dots: [] };
    const strokes = [];
    for (let i = 0; i < d; i++) strokes.push(`M${8 + i * 4} -6 V10`);
    return { ph: 'd' + d, kind: 'D', value: d, w: 16 + (d - 1) * 4, strokes, rings: [], dots: [] };
  }

  const ORDER_C = ['p', 't', 'k', 'c', 'q', 'm', 'n', 'ŋ', 'f', 's', 'ʃ', 'χ', 'h', 'w', 'l', 'j'];
  const ORDER_V = ['a', 'e', 'i', 'o', 'u', 'ā', 'ē', 'ī', 'ō', 'ū'];
  const ORDER_D = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5'];
  const GLYPHS = {};
  ORDER_C.forEach(p => GLYPHS[p] = consonant(p));
  ORDER_V.forEach(p => GLYPHS[p] = vowel(p));
  ORDER_D.forEach((p, i) => GLYPHS[p] = digit(i));

  // 整数 → 6進の桁の配列（大きい位から）
  function toBase6(n) {
    if (!Number.isInteger(n) || n < 0) throw new Error('非負の整数のみ');
    const ds = [];
    do { ds.unshift(n % 6); n = Math.floor(n / 6); } while (n > 0);
    return ds;
  }
  // 整数 → 数字グリフのキー列（wordSVG にそのまま渡せる）
  const numberTokens = n => toBase6(n).map(d => 'd' + d);

  /* ── 音韻 ── */
  const VOWELS = new Set(ORDER_V), CONSONANTS = new Set(ORDER_C);
  const CODA = new Set(['m', 'n', 'ŋ', 'l', 's']);

  // ローマ字入力 → 音素列。ng=ŋ, sh=ʃ, x/kh=χ, aa/a:=ā, s'h で s+h
  function tokenize(word) {
    let s = word.toLowerCase().normalize('NFC')
      .replace(/s'h/g, 's\u0001h').replace(/ng/g, 'ŋ').replace(/sh/g, 'ʃ')
      .replace(/kh/g, 'χ').replace(/x/g, 'χ').replace(/\u0001/g, '');
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let ch = s[i];
      if ('aeiou'.includes(ch) && (s[i + 1] === ch || s[i + 1] === ':')) {
        ch = { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū' }[ch]; i++;
      }
      if (VOWELS.has(ch) || CONSONANTS.has(ch)) out.push(ch);
      else if (ch !== "'") out.push({ bad: ch });
    }
    return out;
  }

  // 音節分け + 規則チェック:  音節 = (C)V(C), 末子音は m n ŋ l s のみ
  function syllabify(ph) {
    const errors = [];
    if (ph.some(p => typeof p !== 'string')) return { syll: [], errors: ['使えない文字が含まれています'] };
    const nuc = ph.map((p, i) => VOWELS.has(p) ? i : -1).filter(i => i >= 0);
    if (!nuc.length) return { syll: [], errors: ['母音がありません'] };
    const bounds = [0];
    for (let k = 0; k < nuc.length - 1; k++) {
      const a = nuc[k], b = nuc[k + 1], n = b - a - 1;
      if (n === 0) { errors.push('母音の連続（' + ph[a] + ph[b] + '）はできません'); bounds.push(b); }
      else if (n === 1) bounds.push(a + 1);
      else if (n === 2) {
        if (!CODA.has(ph[a + 1])) errors.push('「' + ph[a + 1] + '」は音節末に来られません');
        bounds.push(a + 2);
      } else { errors.push('子音が3つ以上連続しています'); bounds.push(b - 1); }
    }
    if (nuc[0] > 1) errors.push('語頭に子音の連続があります');
    const tail = ph.length - 1 - nuc[nuc.length - 1];
    if (tail > 1) errors.push('語末に子音の連続があります');
    if (tail === 1 && !CODA.has(ph[ph.length - 1])) errors.push('「' + ph[ph.length - 1] + '」は語末に来られません');
    bounds.push(ph.length);
    const syll = [];
    for (let i = 0; i < bounds.length - 1; i++) syll.push(ph.slice(bounds[i], bounds[i + 1]).join(''));
    return { syll, errors };
  }

  /* ── 描画 ── */
  function glyphSVG(g, x, opt) {
    const sw = (opt && opt.sw) || SW;
    let s = `<g transform="translate(${f(x)} 0)" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">`;
    g.strokes.forEach(d => s += `<path d="${d}"/>`);
    g.rings.forEach(([cx, cy, r]) => s += `<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
    g.dots.forEach(([cx, cy, r]) => s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor" stroke="none"/>`);
    return s + '</g>';
  }

  /* ── 字位置（仕様書 3.4）──
   * 重ね書き（stack）：音節ごとに字位置を1つ割り当てる。子音は字位置の起点に、母音は進む向きへ V_SHIFT ずらして置く。
   *   CV → 1つの字位置に子音（下）と母音（上）。末子音・語頭の母音もそれぞれ1つの字位置を取る。
   *   子音と母音が一直線に並ばないので、芯溝を横切る数字の刻みとまぎれない。
   * 横並び（linear）：1字ずつ並べる古い碑文の書き方。数字と、音節規則に合わない綴りもこれで書く。
   * 戻り値は字位置の配列 [{ w, parts: [{ g, dx }] }] */
  const SLOT_W = 28, V_SHIFT = 8;
  function layout(phonemes, opt) {
    const ph = phonemes.filter(p => GLYPHS[p]);
    const linear = () => ph.map(p => ({ w: GLYPHS[p].w, parts: [{ g: GLYPHS[p], dx: 0 }] }));
    if ((opt && opt.layout === 'linear') || !ph.length || ph.some(p => GLYPHS[p].kind === 'D')) return linear();
    const r = syllabify(ph);
    if (r.errors.length) return linear();
    const slots = [];
    r.syll.forEach(sy => {
      const t = tokenize(sy);
      const vi = t.findIndex(p => VOWELS.has(p));
      const onset = t.slice(0, vi), coda = t.slice(vi + 1);
      const parts = [];
      if (onset.length) parts.push({ g: GLYPHS[onset[0]], dx: 0 });
      parts.push({ g: GLYPHS[t[vi]], dx: V_SHIFT });
      slots.push({ w: SLOT_W, parts });
      coda.forEach(c => slots.push({ w: SLOT_W, parts: [{ g: GLYPHS[c], dx: 0 }] }));
    });
    return slots;
  }

  // 1語 = 連続した芯溝。戻り値 {w, svg}（原点=芯溝の始点）
  // opt.proper: 固有名詞の印（語頭で芯溝を斜めに横切る刻み）をつける
  // opt.layout: 'stack'（重ね書き。既定）か 'linear'（横並び。古い碑文）
  function wordSVG(phonemes, opt) {
    const sw = (opt && opt.sw) || SW;
    let x = 0, body = '';
    if (opt && opt.proper) {
      body += `<path d="M1 9 L7 -7" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/>`;
      x = 8;
    }
    layout(phonemes, opt).forEach(s => { s.parts.forEach(pt => { body += glyphSVG(pt.g, x + pt.dx, opt); }); x += s.w; });
    const spine = `<path d="M0 0 H${x}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/>`;
    return { w: x, svg: spine + body };
  }

  // 行: 起点の結び目 ◆ → 語 … → 文末の環 ○
  // words の要素: 音素の配列 / { ph: 音素の配列, proper: true } / ',' （節の区切り ◇）
  function lineSVG(words, opt) {
    const gap = (opt && opt.gap) || 14, sw = (opt && opt.sw) || SW;
    let x = 0, s = `<path d="M-9 0 L-5 -4 L-1 0 L-5 4 Z" fill="currentColor"/>`;
    x = 3;
    words.forEach((w, i) => {
      const last = i === words.length - 1;
      if (w === ',') {
        s += `<path d="M${x} 0 L${x + 4} -4 L${x + 8} 0 L${x + 4} 4 Z" fill="none" stroke="currentColor" stroke-width="${sw * .7}" stroke-linejoin="round"/>`;
        x += 8 + (last ? 0 : gap);
        return;
      }
      const r = Array.isArray(w) ? wordSVG(w, opt) : wordSVG(w.ph, Object.assign({}, opt, { proper: w.proper }));
      s += `<g transform="translate(${x} 0)">${r.svg}</g>`;
      x += r.w + (last ? 0 : gap);
    });
    s += `<path d="M${x} 0 H${x + 6}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/><circle cx="${x + 10}" cy="0" r="4" fill="none" stroke="currentColor" stroke-width="${sw}"/>`;
    return { w: x + 14, svg: s, x0: -10 };
  }

  const API = { GLYPHS, ORDER_C, ORDER_V, ORDER_D, CONS, PLACE, MANNER, CODA, tokenize, syllabify, toBase6, numberTokens, SLOT_W, V_SHIFT, layout, glyphSVG, wordSVG, lineSVG };
  if (typeof module !== 'undefined') module.exports = API; else root.Chitei = API;
})(typeof window !== 'undefined' ? window : globalThis);
