// src/questions/*.mjs から data/*.json を生成し、同時に内容を検証する
import fs from 'node:fs';
import { rich, f } from './lib.mjs';
const SUBJ = { riron: [14, 4], denryoku: [14, 3], kikai: [14, 4], hoki: [10, 3] };
const KANA = 'ｱｲｳｴｵ';
const rng = seed => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };
const only = process.argv[2]; const errs = []; const seen = new Map(); const pos = {};
const TAIL = { n: 'として，最も近いものを次の(1)～(5)のうちから一つ選べ。', t: 'として，正しいものを次の(1)～(5)のうちから一つ選べ。', f: 'に関する記述として，誤っているものを次の(1)～(5)のうちから一つ選べ。', x: 'に関する記述として，不適切なものを次の(1)～(5)のうちから一つ選べ。', s: 'に関する記述として，正しいものを次の(1)～(5)のうちから一つ選べ。' };
function text(t, ch) {
  t = t.replace(/@([ntfxs])\b/, (_, k) => TAIL[k]);
  if (ch && ch.kind === 'table' && /^ア/.test(ch.head[0]) && !t.includes('選べ')) t += `\n　上記の記述中の空白箇所(ｱ)～(${KANA[ch.head.length - 1]})に当てはまる組合せとして，正しいものを次の(1)～(5)のうちから一つ選べ。`;
  if (ch && !t.includes('選べ')) throw new Error('設問の結びがない');
  return rich(t);
}
function choices(ch, seed) {
  if (ch.kind === 'num') {
    const all = [ch.v, ...ch.ds]; if (all.length !== 5) throw new Error('選択肢が5個でない');
    const ord = all.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    for (let i = 1; i < 5; i++) { const [a, b] = [ord[i - 1].v, ord[i].v]; if (!(Math.abs(b - a) > 0.025 * Math.max(Math.abs(a), Math.abs(b)))) throw new Error(`選択肢が近すぎる ${a} ${b}`); }
    const list = ord.map(o => f(o.v, ch.sig)); if (new Set(list).size !== 5) throw new Error('選択肢重複');
    // 近年の本試験と同様、数値の選択肢は昇順と順不同を混在させ、正答位置の偏りを抑える
    const r = rng(seed + 'n'); for (let k = 0; k < 9; k++) r();
    let ix = [0, 1, 2, 3, 4];
    if (r() < 0.68) for (let i = 4; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }
    const at = ix.findIndex(i => ord[i].i === 0); if (at === 2 && r() < 0.45) { const j = r() < 0.7 ? 4 : 0; [ix[2], ix[j]] = [ix[j], ix[2]]; }
    return { list: ix.map(i => rich(list[i])), ans: ix.findIndex(i => ord[i].i === 0) + 1, map: ix.map(i => ord[i].i) };
  }
  const rows = ch.kind === 'table' ? ch.rows : ch; if (rows.length !== 5) throw new Error('選択肢が5個でない');
  if (ch.kind === 'table') rows.forEach(r => { if (r.length !== ch.head.length) throw new Error('列数不一致 ' + r); });
  if (new Set(rows.map(String)).size !== 5) throw new Error('選択肢重複');
  const r = rng(seed), map = [0, 1, 2, 3, 4]; for (let k = 0; k < 9; k++) r();
  for (let i = 4; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [map[i], map[j]] = [map[j], map[i]]; }
  const out = { ans: map.indexOf(0) + 1, map };
  if (ch.kind === 'table') { out.head = ch.head.map(h => /^[アイウエオ]$/.test(h) ? `(${KANA['アイウエオ'.indexOf(h)]})` : rich(h)); out.rows = map.map(i => rows[i].map(rich)); }
  else out.list = map.map(i => rich(rows[i]));
  return out;
}
fs.mkdirSync('data', { recursive: true });
for (const [s, [na, nb]] of Object.entries(SUBJ)) {
  if (only && only !== s) continue;
  const files = fs.readdirSync('src/questions').filter(n => n.startsWith(s + '-')).sort(); const exams = [];
  for (const n of files) exams.push(...(await import('../src/questions/' + n)).default);
  if (exams.length !== 10) errs.push(`${s}: 回数が${exams.length}`);
  pos[s] = [0, 0, 0, 0, 0];
  exams.forEach((ex, e) => {
    const nA = ex.filter(q => q.type === 'A').length; if (nA !== na || ex.length !== na + nb) errs.push(`${s}第${e + 1}回: A${nA} 計${ex.length}`);
    const out = ex.map((q, i) => {
      const id = `${s}第${e + 1}回問${i + 1}`;
      try {
        const key = q.text + (q.subs[0].text || '') + JSON.stringify(q.subs[0].ch); if (seen.has(key)) throw new Error('重複 ' + seen.get(key)); seen.set(key, id);
        return { no: i + 1, type: q.type, cat: q.cat, text: q.type === 'A' ? text(q.text, q.subs[0].ch) : text(q.text), fig: q.fig, subs: q.subs.map((u, k) => {
          const c = choices(u.ch, id + k); pos[s][c.ans - 1]++;
          if (!u.ex) throw new Error('解説なし');
          // 選択肢番号の置換は数式（$…$）の外側だけで行う
          const ex2 = u.ex.split('$').map((t, j) => j % 2 ? t : t.replace(/\{([1-5])\}/g, (_, d) => `(${c.map.indexOf(+d - 1) + 1})`)).join('$'); delete c.map;
          return { ...(u.text ? { text: text(u.text, u.ch) } : {}), ...(u.fig ? { fig: u.fig } : {}), ...c, ex: rich(ex2) };
        }) };
      } catch (er) { errs.push(`${id}: ${er.message}`); return null; }
    });
    out.forEach(q => q && [q.text, ...q.subs.flatMap(u => [u.text || '', u.ex, ...(u.list || u.rows.flat())])].forEach(h => {
      const m = h.replace(/<[^>]+>/g, '').match(/.{0,12}([{}$]|sqrt|undefined|NaN).{0,12}/); if (m) errs.push(`${s}第${e + 1}回問${q.no}: 数式の変換もれ ${m[0]}`);
    }));
    fs.writeFileSync(`data/${s}-${e + 1}.json`, JSON.stringify(out));
  });
}
console.log('正答位置の分布', JSON.stringify(pos)); console.log(errs.length ? errs.join('\n') : 'OK'); process.exit(errs.length ? 1 : 0);
