// 問題記述用の補助関数（数式→MathML、回路図DSL→SVG、選択肢の生成）
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- 数式 ---------- */
const FUNCS = ['sin', 'cos', 'tan', 'log', 'ln', 'exp', 'max', 'min'];
export function math(src) {
  let i = 0;
  const arg = () => {
    if (src[i] === '{') { i++; const r = seq(); i++; return `<mrow>${r}</mrow>`; }
    return atom();
  };
  const atom = () => {
    const c = src[i];
    if (c === '{') {
      const a = arg();
      if (src[i] === '/' && src[i + 1] === '{') { i++; return `<mfrac>${a}${arg()}</mfrac>`; }
      return a;
    }
    if (c === '"') { const e = src.indexOf('"', i + 1); const t = src.slice(i + 1, e); i = e + 1; return `<mtext>${esc(t)}</mtext>`; }
    if (/[0-9]/.test(c)) { const m = /^[0-9]+([.  ][0-9]+)*/.exec(src.slice(i))[0]; i += m.length; return `<mn>${m}</mn>`; }
    if (/[a-zA-Z]/.test(c)) {
      const rest = src.slice(i);
      for (const [k, f] of [['sqrt', a => `<msqrt>${a}</msqrt>`], ['dot', a => `<mover accent="true">${a}<mo>˙</mo></mover>`], ['bar', a => `<mover accent="true">${a}<mo stretchy="true">¯</mo></mover>`]])
        if (rest.startsWith(k + '{')) { i += k.length; return f(arg()); }
      for (const f of FUNCS) if (rest.startsWith(f)) { i += f.length; return `<mi mathvariant="normal">${f}</mi><mspace width="0.12em"/>`; }
      i++; return `<mi>${c}</mi>`;
    }
    i++;
    if (/[α-ωΑ-ΩΔΦΩ∞]/.test(c)) return `<mi>${c}</mi>`;
    if (c === ' ') return '';
    if (c === '-') return '<mo>−</mo>';
    if (/[（）()|]/.test(c)) return `<mo stretchy="false">${c}</mo>`;
    return `<mo>${esc(c)}</mo>`;
  };
  const seq = () => {
    let out = '';
    while (i < src.length && src[i] !== '}') {
      let a = atom(), sub = null, sup = null;
      while (src[i] === '_' || src[i] === '^' || src[i] === "'") {
        const k = src[i++];
        if (k === '_') sub = arg(); else if (k === '^') sup = arg(); else sup = '<mo>′</mo>';
      }
      if (sub && sup) a = `<msubsup><mrow>${a}</mrow>${sub}${sup}</msubsup>`;
      else if (sub) a = `<msub><mrow>${a}</mrow>${sub}</msub>`;
      else if (sup) a = `<msup><mrow>${a}</mrow>${sup}</msup>`;
      out += a;
    }
    return out;
  };
  const r = seq();
  if (i < src.length) throw new Error('数式の括弧不整合: ' + src);
  return `<math>${r}</math>`;
}
const HALF = { ア: 'ｱ', イ: 'ｲ', ウ: 'ｳ', エ: 'ｴ', オ: 'ｵ' };
export function rich(s) {
  s = String(s);
  if ((s.match(/\$/g) || []).length % 2) throw new Error('$の数が不正: ' + s.slice(0, 80));
  if (/undefined|NaN|Infinity/.test(s)) throw new Error('値が不正: ' + s.slice(0, 120));
  return s.split('$').map((p, k) => k % 2 ? math(p) : esc(p)
    .replace(/\[([アイウエオ])\]/g, (_, c) => `<span class="blank">(${HALF[c]})</span>`)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')).join('');
}

/* ---------- 数値 ---------- */
export function f(v, sig = 3) {
  if (typeof v === 'string') return v;
  if (v === 0) return '0';
  const a = Math.abs(v), e = Math.floor(Math.log10(a) + 1e-12);
  if (a < 1e-3 || a >= 1e7) { let m = (v / 10 ** e).toFixed(sig - 1); let ee = e; if (Math.abs(+m) >= 10) { m = (v / 10 ** (e + 1)).toFixed(sig - 1); ee++; } return `${m.replace('-', '−')}×10${sup(ee)}`; }
  const d = Math.max(0, sig - 1 - e), p = 10 ** (sig - 1 - e);
  let t = (Math.round(v * p * (1 + 1e-12)) / p).toFixed(d);
  if (a >= 1000) { let [q, r] = t.split('.'); q = q.replace(/\B(?=(\d{3})+$)/g, ' '); t = r ? q + '.' + r : q; }
  return t.replace('-', '−');
}
export const sup = n => String(n).replace(/[-0-9]/g, c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
export const rt = Math.sqrt, PI = Math.PI, r3 = Math.sqrt(3);
export const par = (...r) => 1 / r.reduce((a, b) => a + 1 / b, 0);

/* ---------- 選択肢 ---------- */
export const N = (v, ds, sig = 3) => ({ kind: 'num', v, ds, sig });       // 数値（昇順に並べる）
export const T = (head, ...rows) => ({ kind: 'table', head: head.split('|'), rows: rows.map(r => r.split('|')) }); // 組合せ（先頭が正解）
export const Q = (cat, text, ch, ex, fig) => ({ type: 'A', cat, text, subs: [{ ch, ex }], fig });
export const B = (cat, text, a, b, fig) => ({ type: 'B', cat, text, subs: [a, b].map(([text, ch, ex, fig]) => ({ text, ch, ex, fig })), fig });

/* ---------- 図 ---------- */
const U = 44, wid = s => [...s.replace(/[_{}]/g, '')].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 14 : 7.6), 0);
const lab = (x, y, s, anchor = 'middle') => {
  if (!s) return '';
  let out = '', re = /_(\{[^}]*\}|.)|([^_]+)/g, m, prev = false;
  while ((m = re.exec(s))) {
    if (m[1]) { out += `<tspan dy="4" font-size="10">${esc(m[1].replace(/[{}]/g, ''))}</tspan>`; prev = true; }
    else { out += `<tspan${prev ? ' dy="-4"' : ''}>${esc(m[2])}</tspan>`; prev = false; }
  }
  return `<text x="${x}" y="${y}" text-anchor="${anchor}">${out}</text>`;
};
export function ckt(src) {
  let o = '', X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
  const bb = (x, y) => { X0 = Math.min(X0, x); Y0 = Math.min(Y0, y); X1 = Math.max(X1, x); Y1 = Math.max(Y1, y); };
  const r1 = n => Math.round(n * 10) / 10;
  const text = (x, y, s, an = 'middle') => { const w = wid(s); const l = an === 'middle' ? x - w / 2 : an === 'end' ? x - w : x; bb(l, y - 12); bb(l + w, y + 5); o += lab(r1(x), r1(y), s, an); };
  const arrow = (x1, y1, x2, y2, both) => {
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const head = (x, y, s) => `<path class="s" d="M${r1(x)} ${r1(y)}L${r1(x - s * ux * 9 - uy * 4)} ${r1(y - s * uy * 9 + ux * 4)}L${r1(x - s * ux * 9 + uy * 4)} ${r1(y - s * uy * 9 - ux * 4)}Z"/>`;
    bb(x1, y1); bb(x2, y2);
    o += `<path d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}"/>` + head(x2, y2, 1) + (both ? head(x1, y1, -1) : '');
  };
  for (const raw of src.split(';')) {
    const tk = raw.trim().split(/\s+/); if (!tk[0]) continue;
    const k = tk.shift(), num = []; 
    const need = { w: 99, p: 99, P: 99, d: 2, o: 2, t: 2, b: 4, c: 3, g: 2, n: 2, a: 4, aa: 4, q: 6, OP: 2, TR: 2 }[k] ?? 4;
    while (tk.length && num.length < need && /^-?\d*\.?\d+$/.test(tk[0])) num.push(+tk.shift());
    let s = tk.join(' '); const v = num.map(n => n * U);
    if (num.length < Math.min(need, 2) || (need < 99 && num.length !== need)) throw new Error('図の引数不正: ' + raw);
    if ('wpP'.includes(k)) {
      for (let j = 0; j < v.length; j += 2) bb(v[j], v[j + 1]);
      o += `<path${k === 'p' ? ' stroke-dasharray="4 3"' : ''} d="M${v.map((n, j) => (j && j % 2 === 0 ? 'L' : '') + r1(n)).join(' ')}${k === 'P' ? 'Z' : ''}"/>`; continue;
    }
    if (k === 'c') v[2] = num[2]; // 円の半径はpx指定
    const [x, y, x2, y2] = v;
    if (k === 'd') { bb(x, y); o += `<circle class="s" cx="${x}" cy="${y}" r="3"/>`; if (s) text(x, y - 8, s); continue; }
    if (k === 'o') { bb(x - 4, y - 4); bb(x + 4, y + 4); o += `<circle class="f" cx="${x}" cy="${y}" r="3.5"/>`; if (s) text(x, y - 8, s); continue; }
    if (k === 't') { text(x, y + 5, s); continue; }
    if (k === 'b') { bb(x, y); bb(x + x2, y + y2); o += `<rect class="f" x="${x}" y="${y}" width="${x2}" height="${y2}"/>`; const ls = s.split('/n'); ls.forEach((l, j) => text(x + x2 / 2, y + y2 / 2 + 5 + (j - (ls.length - 1) / 2) * 16, l)); continue; }
    if (k === 'c') { bb(x - x2, y - x2); bb(x + x2, y + x2); o += `<circle class="f" cx="${x}" cy="${y}" r="${x2}"/>`; if (s) text(x, y + 5, s); continue; }
    if (k === 'g') { bb(x - 10, y + 18); bb(x + 10, y); o += `<path d="M${x} ${y}v8M${x - 10} ${y + 8}h20M${x - 6} ${y + 12}h12M${x - 3} ${y + 16}h6"/>`; if (s) text(x + 14, y + 16, s, 'start'); continue; }
    if (k === 'n') { bb(x - 8, y - 8); bb(x + 8, y + 8); o += `<circle class="f" cx="${x}" cy="${y}" r="8"/>`; if (s) { const [a, b] = s.split(' '); text(x - 15, y - 6, a); if (b) text(x + 14, y + 20, b); } continue; }
    if (k === 'q') { bb(x, y); bb(v[4], v[5]); bb((x + v[4]) / 2 / 2 + x2 / 2, (y + v[5]) / 4 + y2 / 2); o += `<path d="M${x} ${y}Q${x2} ${y2} ${v[4]} ${v[5]}"/>`; continue; }
    if (k === 'OP') { // 出力端(x+2,y+1) 反転(x,y+.5) 非反転(x,y+1.5)
      bb(x, y); bb(x + 2 * U, y + 2 * U); o += `<path class="f" d="M${x} ${y}L${x + 2 * U} ${y + U}L${x} ${y + 2 * U}Z"/>`; text(x + 11, y + U / 2 + 5, '−'); text(x + 11, y + 1.5 * U + 5, '+'); continue;
    }
    if (k === 'TR') { // ベース(x,y) コレクタ(x+1,y-1) エミッタ(x+1,y+1)
      bb(x, y - U); bb(x + U, y + U); const h = U / 2;
      o += `<circle class="f" cx="${x + 26}" cy="${y}" r="19"/><path d="M${x} ${y}h18M${x + 18} ${y - 12}v24M${x + 18} ${y - 6}L${x + U - 9} ${y - 15}L${x + U} ${y - 15}V${y - U}"/>`; arrow(x + 18, y + 6, x + U - 9, y + 15); o += `<path d="M${x + U - 9} ${y + 15}H${x + U}V${y + U}"/>`; continue;
    }
    if (k === 'a' || k === 'aa') { arrow(x, y, x2, y2, k === 'aa'); }
    else {
      const L = Math.hypot(x2 - x, y2 - y), an = Math.atan2(y2 - y, x2 - x) * 180 / Math.PI, m = L / 2;
      bb(x, y); bb(x2, y2); bb((x + x2) / 2 - 12, (y + y2) / 2 - 12); bb((x + x2) / 2 + 12, (y + y2) / 2 + 12);
      const ln = h => `M0 0H${r1(m - h)}M${r1(m + h)} 0H${r1(L)}`;
      let g;
      switch (k) {
        case 'R': g = `<path d="${ln(16)}"/><rect class="f" x="${m - 16}" y="-6" width="32" height="12"/>`; break;
        case 'Z': g = `<path d="${ln(18)}"/><rect class="f" x="${m - 18}" y="-9" width="36" height="18"/>`; break;
        case 'L': g = `<path d="${ln(18)}M${m - 18} 0${'a6 6 0 0 1 12 0'.repeat(3)}"/>`; break;
        case 'C': g = `<path d="${ln(3)}"/><path stroke-width="2.4" d="M${m - 3} -11v22M${m + 3} -11v22"/>`; break;
        case 'E': g = `<path d="${ln(3)}M${m - 3} -13v26"/><path stroke-width="3.5" d="M${m + 3} -7v14"/>`; break;
        case 'AC': g = `<path d="${ln(12)}"/><circle class="f" cx="${m}" cy="0" r="12"/><path d="M${m - 7} 0q3.5 -8 7 0t7 0"/>`; break;
        case 'I': g = `<path d="${ln(12)}"/><circle class="f" cx="${m}" cy="0" r="12"/><path d="M${m - 7} 0h12"/><path class="s" d="M${m + 8} 0l-8 -4v8z"/>`; break;
        case 'S': g = `<path d="${ln(14)}M${m - 14} 0L${m + 11} -11"/><circle class="f" cx="${m - 14}" cy="0" r="2.5"/><circle class="f" cx="${m + 14}" cy="0" r="2.5"/>`; break;
        case 'D': case 'TH': g = `<path d="M0 0H${r1(L)}M${m + 8} -8v16${k === 'TH' ? `M${m + 8} 0l8 11` : ''}"/><path class="s" d="M${m + 8} 0l-15 -8v16z"/>`; break;
        case 'ZD': g = `<path d="M0 0H${r1(L)}M${m + 4} -10l4 3v14l4 3"/><path class="s" d="M${m + 8} 0l-15 -8v16z"/>`; break;
        case 'A': case 'V': case 'W': g = `<path d="${ln(12)}"/><circle class="f" cx="${m}" cy="0" r="12"/><g transform="rotate(${-an} ${m} 0)"><text x="${m}" y="5" text-anchor="middle">${k}</text></g>`; break;
        default: throw new Error('未知の素子 ' + k);
      }
      o += `<g transform="translate(${x} ${y})${an ? ` rotate(${r1(an)})` : ''}">${g}</g>`;
    }
    if (s) {
      const near = s[0] === '<'; if (near) s = s.slice(1).trim();
      const cx = (x + x2) / 2, cy = (y + y2) / 2, off = k === 'a' || k === 'aa' ? 6 : 17;
      if (Math.abs(x2 - x) >= Math.abs(y2 - y)) text(cx, near ? cy + off + 12 : cy - off, s);
      else text(cx + (near ? -off - 2 : off + 2), cy + 5, s, near ? 'end' : 'start');
    }
  }
  const M = 8, W = Math.ceil(X1 - X0 + 2 * M), H = Math.ceil(Y1 - Y0 + 2 * M);
  return `<svg class="fig" width="${W}" height="${H}" viewBox="${r1(X0 - M)} ${r1(Y0 - M)} ${W} ${H}" role="img" aria-label="問題の図">${o}</svg>`;
}
