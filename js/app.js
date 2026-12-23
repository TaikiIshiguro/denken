const SUBJ = {
  riron: { n: '理論', min: 90, sel: true }, denryoku: { n: '電力', min: 90 },
  kikai: { n: '機械', min: 90, sel: true }, hoki: { n: '法規', min: 65 },
};
const EXAMS = 10, PASS = 60;
const app = document.getElementById('app');
const $ = (s, r = app) => r.querySelector(s), $$ = (s, r = app) => [...r.querySelectorAll(s)];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('denken3.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('denken3.' + k, JSON.stringify(v)); } catch { /* 保存不可の環境では履歴を残さない */ } },
  del(k) { try { localStorage.removeItem('denken3.' + k); } catch { /* 同上 */ } },
};
const cache = {};
const load = (s, e) => cache[s + e] ??= fetch(`data/${s}-${e}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(er => { delete cache[s + e]; throw er; });
const mmss = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const points = (s, no, k) => s !== 'hoki' ? 5 : no <= 10 ? 6 : no === 13 ? 7 : 6 + k;
const label = (q, k) => q.subs.length > 1 ? `${q.no}-${k + 1}` : `${q.no}`;
let S = null, tick = 0;

function dialog(title, html, buttons) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.innerHTML = `<h2>${title}</h2><div class="in">${html}</div><div class="ft">${buttons.map((b, i) => `<button class="btn ${b[1] || ''}" value="${i}">${b[0]}</button>`).join('')}</div>`;
    d.addEventListener('click', e => { if (e.target.value !== undefined && e.target.tagName === 'BUTTON') d.close(e.target.value); });
    d.addEventListener('close', () => { d.remove(); res(d.returnValue === '' ? -1 : +d.returnValue); });
    document.body.append(d); d.showModal();
  });
}
const fail = () => dialog('エラー', '問題データを読み込めませんでした。通信環境を確認して，もう一度お試しください。', [['閉じる']]);
const head = (t, pg = '', tm = '', bs = '') => `<header class="bar"><h1>${t}</h1><div class="tm">${tm}</div><div class="pg">${pg}</div><div class="bs">${bs}</div></header>`;

/* ---------- 採点 ---------- */
function grade(s, qs, ans) {
  const both = SUBJ[s].sel && [16, 17].every(i => ans[i]?.some(a => a));
  let score = 0; const cats = {};
  const rows = qs.map((q, i) => q.subs.map((u, k) => {
    const a = ans[i]?.[k] || 0, pt = points(s, q.no, k), sel = SUBJ[s].sel && q.no >= 17;
    const skip = sel && !both && !ans[i]?.some(x => x) && ans[33 - i]?.some(x => x);
    const ok = a === u.ans && !(sel && both), got = ok ? pt : 0;
    score += got;
    if (!skip) { const c = cats[q.cat] ??= [0, 0]; c[0] += got; c[1] += pt; }
    return { a, ans: u.ans, ok, pt, got, skip, hit: a === u.ans };
  }));
  // 選択問題をどちらも解答しなかった場合、配点は1問分だけ数える
  return { score, rows, both, cats };
}
function noteWrong(s, e, q, k, a, ok) {
  if (!a) return;
  const w = store.get('wrong', {}), key = `${s}-${e}-${q.no}-${k}`;
  if (ok) delete w[key]; else w[key] = 1;
  store.set('wrong', w);
}

/* ---------- トップ ---------- */
function top() {
  stop(); S = null;
  const h = store.get('history', []), r = store.get('resume', null);
  const best = {}; for (const x of h) { const k = x.s + x.e; best[k] = Math.max(best[k] ?? 0, x.score); }
  app.innerHTML = head('第三種電気主任技術者試験 CBT方式（模擬試験）') + `<main class="body"><div class="sheet">
  ${r ? `<div class="resume"><span>中断した試験があります：<b>${SUBJ[r.s].n} 第${r.e}回</b>（残り時間 ${mmss(r.left)}）</span><button class="btn" data-resume>再開する</button><button class="btn lt" data-drop>破棄する</button></div>` : ''}
  <h2>模擬試験</h2><p>科目と回を選択してください。本番と同じ試験時間・配点で，終了後に採点と解説を表示します。</p>
  <div class="scroll"><table class="gt"><tr><th scope="col">回</th>${Object.values(SUBJ).map(v => `<th scope="col">${v.n}<span class="m">（${v.min}分）</span></th>`).join('')}</tr>
  ${Array.from({ length: EXAMS }, (_, i) => `<tr><th scope="row">第${i + 1}回</th>${Object.keys(SUBJ).map(s => `<td><button class="btn" data-s="${s}" data-e="${i + 1}" aria-label="${SUBJ[s].n} 第${i + 1}回を受験">受験する</button><small>${best[s + (i + 1)] !== undefined ? `最高 ${best[s + (i + 1)]}点` : '未受験'}</small></td>`).join('')}</tr>`).join('')}</table></div>
  <h2>練習モード</h2><p>制限時間なしで，1問ごとに正解と解説を確認できます。</p>
  <div class="form"><label>科目<select id="ps">${Object.entries(SUBJ).map(([k, v]) => `<option value="${k}">${v.n}</option>`).join('')}</select></label>
  <label>出題範囲<select id="pe"><option value="0">全10回</option><option value="w">間違えた問題のみ</option>${Array.from({ length: EXAMS }, (_, i) => `<option value="${i + 1}">第${i + 1}回</option>`).join('')}</select></label>
  <label>分野<select id="pc"><option value="">すべて</option></select></label>
  <label>出題順<select id="po"><option value="">順番どおり</option><option value="r">ランダム</option></select></label>
  <button class="btn" data-practice>練習開始</button></div>
  <h2>成績履歴</h2>${h.length ? `<div class="scroll"><table class="gt"><tr><th>受験日時</th><th>科目</th><th>回</th><th>得点</th><th>判定</th><th>所要時間</th><th>詳細</th></tr>
  ${h.map((x, i) => `<tr><td>${new Date(x.t).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>${SUBJ[x.s].n}</td><td>第${x.e}回</td><td>${x.score}点</td><td>${judge(x.score)}</td><td>${mmss(x.sec)}</td><td><button class="btn sm" data-h="${i}">結果・解説</button></td></tr>`).reverse().join('')}</table></div><p><button class="btn lt" data-clear>履歴を削除</button></p>` : '<p>まだ受験履歴はありません。</p>'}
  <p class="fine">このサイトは個人が作成した非公式の模擬試験です。一般財団法人電気技術者試験センターとは関係ありません。成績はこのブラウザ内にのみ保存されます。法令に関する問題は，必ず最新の条文も確認してください。</p>
  </div></main>`;
  const cats = async () => {
    const s = $('#ps').value;
    try { const all = await Promise.all(Array.from({ length: EXAMS }, (_, i) => load(s, i + 1))); if ($('#ps')?.value !== s) return;
      $('#pc').innerHTML = '<option value="">すべて</option>' + [...new Set(all.flat().map(q => q.cat))].map(c => `<option>${c}</option>`).join(''); } catch { /* 開始時に再度読み込む */ }
  };
  $('#ps').onchange = cats; $('#ps').onfocus = cats; $('#pc').onfocus = () => { if ($('#pc').options.length < 2) cats(); }; cats();
  app.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.s) return notice(d.s, +d.e);
    if ('resume' in d) return begin(r.s, r.e, r);
    if ('drop' in d) { store.del('resume'); return top(); }
    if ('practice' in d) return practice();
    if (d.h) { const x = h[+d.h]; try { return result(x, await load(x.s, x.e)); } catch { return fail(); } }
    if ('clear' in d && await dialog('確認', '成績履歴をすべて削除します。削除した履歴は元に戻せません。', [['削除する'], ['キャンセル', 'lt']]) === 0) { store.del('history'); top(); }
  };
}
const judge = n => n >= PASS ? '<span class="mk ok">合格基準以上</span>' : '<span class="mk ng">合格基準未満</span>';

/* ---------- 注意事項 ---------- */
const alloc = s => s === 'hoki' ? '・A問題　10題（問1～問10）：1問題当たり6点<br>・B問題　3題（問11～問13）：問11，問12は(a)6点，(b)7点，計13点　問13は(a)7点，(b)7点，計14点'
  : `・A問題　14題（問1～問14）：1問題当たり5点<br>・B問題　${SUBJ[s].sel ? '4題（問15～問18）' : '3題（問15～問17）'}：1問題当たり(a)5点，(b)5点，計10点${SUBJ[s].sel ? '<br>※ 問17と問18は選択問題です。どちらか1問を選んで解答してください。両方に解答すると，問17と問18は採点されません。' : ''}`;
const howto = '・画面右側の選択肢をクリックして解答します。選択済みの選択肢をもう一度クリックすると，解答を取り消せます。<br>・「解答状況」で全問の状況を確認し，番号をクリックするとその問題へ移動します。<br>・「後で見直す」を押すと，解答状況の一覧に印が付きます。<br>・色を選ぶと問題の上に書き込みができ，「クリア」で消せます。矢印を選ぶと書き込みを終了します。<br>・問題欄と解答欄の境目をドラッグすると，表示の割合を変えられます。';
const hokiNote = '注1　問題文中に「電気設備技術基準」とあるのは，「電気設備に関する技術基準を定める省令」の略です。<br>注2　問題文中に「電気設備技術基準の解釈」とあるのは，「電気設備の技術基準の解釈」の略です。';
function notice(s, e) {
  const v = SUBJ[s];
  app.innerHTML = head(`第三種電気主任技術者試験 CBT方式（${v.n}　模擬試験 第${e}回）`, '', `残り時間 ${v.min}:00`) + `<main class="body"><div class="sheet"><p>試験を始める前に，次の内容をお読みください。</p>
  <h2>注意事項</h2><p>・「試験開始」を押すと，残り時間のカウントダウンが始まります。<br>・残り時間がなくなると，自動的に試験が終了します。<br>・「試験終了」を押して確認すると採点され，試験には戻れません。<br>・途中でページを閉じた場合は，トップ画面から再開できます。${store.get('resume', null) ? '<br><b>・中断中の試験があります。新しい試験を開始すると，中断中の解答は破棄されます。</b>' : ''}</p>
  <h2>問題数・配点</h2><p>${alloc(s)}<br>・試験時間　${v.min}分　／　合格基準　${PASS}点</p>${s === 'hoki' ? `<h2>問題説明</h2><p>${hokiNote}</p>` : ''}<h2>操作方法</h2><p>${howto}</p></div></main>
  <footer class="bar"><button class="btn lt" data-b>戻る</button><span class="sp"></span><button class="btn" data-g>試験開始</button></footer>`;
  app.onclick = ev => { const d = ev.target.dataset; if ('b' in d) top(); else if ('g' in d) begin(s, e); };
}

/* ---------- 試験・練習・解説 ---------- */
async function begin(s, e, r) {
  let qs; try { qs = await load(s, e); } catch { return fail(); }
  S = { mode: 'exam', s, qs, e, ans: r?.ans || qs.map(q => q.subs.map(() => 0)), chk: r?.chk || {}, i: r?.i || 0, left: r?.left ?? SUBJ[s].min * 60 };
  S.end = Date.now() + S.left * 1000; setup(); save();
  clearInterval(tick); tick = setInterval(() => {
    S.left = Math.max(0, Math.ceil((S.end - Date.now()) / 1000));
    const t = $('.tm'); if (t) { t.textContent = '残り時間 ' + mmss(S.left); t.classList.toggle('low', S.left <= 300); }
    if (S.left % 5 === 0) save();
    if (S.left <= 0) finish();
  }, 500);
}
function save() { if (S?.mode === 'exam') store.set('resume', { s: S.s, e: S.e, ans: S.ans, chk: S.chk, i: S.i, left: S.left }); }
function stop() { clearInterval(tick); $c?.remove(); $c = null; document.querySelectorAll('dialog').forEach(d => d.close()); }
async function practice() {
  const s = $('#ps').value, e = $('#pe').value, c = $('#pc').value, o = $('#po').value;
  let list = [];
  try { for (const n of e === '0' || e === 'w' ? Array.from({ length: EXAMS }, (_, i) => i + 1) : [+e]) (await load(s, n)).forEach(q => list.push({ ...q, e: n })); } catch { return fail(); }
  if (e === 'w') { const w = store.get('wrong', {}); list = list.filter(q => q.subs.some((_, k) => w[`${s}-${q.e}-${q.no}-${k}`])); }
  if (c) list = list.filter(q => q.cat === c);
  if (!list.length) return dialog('練習モード', '条件に合う問題がありません。', [['閉じる']]);
  if (o) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  S = { mode: 'practice', s, qs: list, ans: list.map(q => q.subs.map(() => 0)), chk: {}, open: {}, i: 0 }; setup();
}
function setup() {
  S.pages = S.qs.map((_, i) => i); if (S.mode === 'exam' && SUBJ[S.s].sel) S.pages.splice(16, 0, -1); // 選択問題の案内ページ
  S.ink = {}; S.pen = ''; S.zoom = 100; S.stat = false; S.rw = S.rw || 200; draw();
}
function choiceHTML(u, wide) {
  if (u.rows) return `<table class="tb"><tr><th></th>${u.head.map(h => `<th>${h}</th>`).join('')}</tr>${u.rows.map((r, i) => `<tr><td>(${i + 1})</td>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const len = u.list.map(x => x.replace(/<[^>]+>/g, '').length), short = Math.max(...len) <= (wide ? 12 : 7);
  return `<ol class="ch${short ? ' row' : ''}">${u.list.map((x, i) => `<li><b>(${i + 1})</b><span>${x}</span></li>`).join('')}</ol>`;
}
function paper(q, show) {
  const no = `<span class="qno">問${q.no}</span>`, fig = q.fig ? `<div class="figbox">${q.fig}</div>` : '';
  let h;
  if (q.type === 'A') {
    const u = q.subs[0], long = u.list && Math.max(...u.list.map(x => x.replace(/<[^>]+>/g, '').length)) > 24;
    const tl = x => x.replace(/<[^>]+>/g, '').length;
    const wide = u.rows && u.head.reduce((n, h, c) => n + Math.max(tl(h), ...u.rows.map(r => tl(r[c]))) + 2, 0) > 22; // 語が長い表は全幅で下に置く
    const two = fig || u.rows || (long && q.text.length > 260);
    h = wide ? `<p class="qt">${no}${q.text}</p>${fig}${choiceHTML(u)}` : two ? `<div class="two"><div><p class="qt">${no}${q.text}</p>${fig}</div><div>${choiceHTML(u)}</div></div>` : `<p class="qt">${no}${q.text}</p>${choiceHTML(u, true)}`;
  } else h = `<div class="two"><div><p class="qt">${S.mode !== 'practice' && SUBJ[S.s].sel && q.no >= 17 ? '（選択問題）<br>' : ''}${no}${q.text}</p>${fig}</div><div>${q.subs.map((u, k) => `<div class="sub"><p class="qt">(${'ab'[k]})　${u.text}</p>${u.fig ? `<div class="figbox">${u.fig}</div>` : ''}${choiceHTML(u)}</div>`).join('')}</div></div>`;
  if (show) h += `<section class="exp" aria-label="解説">${q.subs.map((u, k) => `<h3>${q.subs.length > 1 ? `(${'ab'[k]}) ` : ''}正解 (${u.ans})</h3><div>${u.ex}</div>`).join('')}</section>`;
  return h;
}
function draw() {
  const p = S.pages[S.i], q = S.qs[p], ex = S.mode === 'exam', pr = S.mode === 'practice', show = S.mode === 'review' || (pr && S.open[p]);
  const title = `第三種電気主任技術者試験 CBT方式（${SUBJ[S.s].n}　${ex ? `模擬試験 第${S.e}回` : pr ? `練習モード 第${q.e}回` : `解説 第${S.e}回`}）`;
  const nowrap = i => S.qs[i].subs.map((_, k) => `<button class="cell${S.ans[i][k] ? ' done' : ''}${i === p ? ' now' : ''}${S.chk[i] ? ' chk' : ''}" data-go="${S.pages.indexOf(i)}">${label(S.qs[i], k)}</button>`).join('');
  app.innerHTML = head(title, `${S.pages.length}ページ中${S.i + 1}ページ目`, ex ? `残り時間 ${mmss(S.left)}` : pr ? '制限時間なし' : '',
    `<button class="btn bl" data-c="note">注意事項</button><button class="btn" data-c="end">${ex ? '試験終了' : pr ? '練習終了' : '結果へ戻る'}</button>`) + `
  <main class="body"><div class="left"><div class="tools"><span class="zm"><button class="btn sm" data-c="out">縮小</button> <input type="range" min="50" max="200" step="10" value="${S.zoom}" aria-label="表示倍率"> <span class="z">${S.zoom} %</span> <button class="btn sm" data-c="in">拡大</button> <button class="btn sm" data-c="one">等倍</button> <button class="btn sm" data-c="fit">全体</button></span>
  ${[['', '矢印（書き込みを終了）', '➤'], ['r', '赤で書き込む', '<i style="background:#e11"></i>'], ['b', '青で書き込む', '<i style="background:#11f"></i>'], ['y', '黄で書き込む', '<i style="background:#ff3"></i>']].map(([k, n, x]) => `<button class="pen" data-pen="${k}" aria-pressed="${S.pen === k}" aria-label="${n}" title="${n}">${x}</button>`).join('')}<button class="btn sm" data-c="clr">クリア</button></div>
  <div class="view" tabindex="0" aria-label="問題"><div class="paper">${q ? paper(q, show) : '<p class="qt"><b>選択問題について</b></p><p class="qt">次の問17及び問18は選択問題です。問17又は問18のどちらかを選んで解答してください。<br>両方に解答すると，問17と問18は採点されません。</p>'}<svg class="ink" preserveAspectRatio="none" aria-hidden="true"></svg></div></div></div>
  <div class="split" role="separator" aria-label="表示割合の変更"></div><div class="right" style="width:${S.rw}px">${q ? q.subs.map((u, k) => { const a = S.ans[p][k];
    return `<fieldset class="g" style="border:0;padding:0;min-width:0"><h2><input type="checkbox" data-chk ${S.chk[p] ? 'checked' : ''} aria-label="後で見直す">問${label(q, k)}</h2>${q.subs.length > 1 ? `<p class="ab">(${'ab'[k]})</p>` : ''}<div class="o">${[1, 2, 3, 4, 5].map(n => `<label class="${show ? (n === u.ans ? 'c' : n === a ? 'x' : '') : ''}"><input type="radio" name="a${k}" value="${n}" data-k="${k}" ${a === n ? 'checked' : ''} ${show ? 'disabled' : ''}>(${n})</label>`).join('')}</div>${show ? `<p class="mk ${a === u.ans ? 'ok' : 'ng'}">${a ? (a === u.ans ? '○ 正解' : '× 不正解') : '― 未解答'}</p>` : ''}</fieldset>`; }).join('') + (pr && !show ? '<button class="btn" data-c="open">採点・解説</button>' : '') : ''}</div>
  ${S.stat ? `<div class="stat" role="region" aria-label="解答状況"><div class="ls">${S.pages.map(i => i < 0 ? '' : `<div class="rw">${nowrap(i)}</div>`).join('')}</div><div class="lg"><span class="cell"></span>未解答<span class="cell done"></span>解答ずみ<span class="cell chk"></span>チェックしたもの<span class="cell now"></span>解答中</div></div>` : ''}</main>
  <footer class="bar"><button class="btn" data-c="stat" aria-expanded="${S.stat}">解答状況</button><button class="btn lt" data-c="calc" aria-pressed="${!!$c}">電卓</button>${S.s === 'hoki' ? '<button class="btn gr" data-c="info">問題説明</button>' : ''}<span class="sp"></span>
  <button class="btn lt" data-c="chk" aria-pressed="${!!S.chk[p]}" ${q ? '' : 'disabled'}>後で見直す</button><button class="btn" data-c="prev" ${S.i ? '' : 'disabled'}>前の問題</button><button class="btn" data-c="next" ${S.i < S.pages.length - 1 ? '' : 'disabled'}>次の問題</button></footer>`;
  zoom(S.zoom); inkInit(); splitInit();
  $('.tools input').oninput = e => zoom(+e.target.value);
  app.onclick = click;
}
function zoom(z) {
  S.zoom = Math.min(200, Math.max(30, z));
  if (innerWidth > 820) $('.paper').style.zoom = S.zoom / 100;
  $('.tools .z').textContent = S.zoom + ' %'; $('.tools input').value = S.zoom;
}
const go = i => { S.i = Math.min(S.pages.length - 1, Math.max(0, i)); S.stat = false; save(); draw(); if (innerWidth <= 820) scrollTo(0, 0); };
async function click(e) {
  const t = e.target, p = S.pages[S.i];
  if (t.type === 'radio') { const k = +t.dataset.k, v = +t.value; S.ans[p][k] = S.ans[p][k] === v ? 0 : v; if (!S.ans[p][k]) t.checked = false; return save(); }
  if ('chk' in t.dataset) { S.chk[p] = t.checked; save(); $$('[data-chk]').forEach(x => x.checked = t.checked); $('[data-c=chk]').setAttribute('aria-pressed', t.checked); return; }
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.go) return go(+b.dataset.go);
  if ('pen' in b.dataset) { S.pen = b.dataset.pen; $$('.pen').forEach(x => x.setAttribute('aria-pressed', x === b)); $('.paper').classList.toggle('draw', !!S.pen); return; }
  switch (b.dataset.c) {
    case 'out': return zoom(S.zoom - 10); case 'in': return zoom(S.zoom + 10); case 'one': return zoom(100);
    case 'fit': { const v = $('.view'), w = $('.paper'); zoom(100); return zoom(Math.floor(100 * Math.min((v.clientWidth - 36) / w.offsetWidth, (v.clientHeight - 36) / w.offsetHeight))); }
    case 'clr': S.ink[p] = []; return inkDraw();
    case 'prev': return go(S.i - 1); case 'next': return go(S.i + 1);
    case 'chk': S.chk[p] = !S.chk[p]; save(); return draw();
    case 'stat': S.stat = !S.stat; return draw();
    case 'calc': calc(); return b.setAttribute('aria-pressed', !!$c);
    case 'info': return dialog('問題説明', hokiNote, [['閉じる']]);
    case 'note': return dialog('注意事項', `<p>${alloc(S.s)}</p><p>${howto}</p>`, [['閉じる']]);
    case 'open': S.open[p] = 1; S.qs[p].subs.forEach((u, k) => noteWrong(S.s, S.qs[p].e, S.qs[p], k, S.ans[p][k], S.ans[p][k] === u.ans)); return draw();
    case 'end': return end();
  }
}
async function end() {
  if (S.mode === 'review') return result(S.rec, S.qs);
  if (S.mode === 'practice') {
    const c = [0, 0]; S.qs.forEach((q, i) => S.open[i] && q.subs.forEach((u, k) => { c[1]++; if (S.ans[i][k] === u.ans) c[0]++; }));
    if (await dialog('練習終了', c[1] ? `採点した${c[1]}問中，${c[0]}問正解でした（正答率${Math.round(100 * c[0] / c[1])}%）。` : '練習を終了します。', [['終了する'], ['続ける', 'lt']]) === 0) top();
    return;
  }
  const sel = SUBJ[S.s].sel, both = sel && [16, 17].every(i => S.ans[i].some(a => a));
  let n = S.ans.filter((_, i) => !sel || i < 16).flat().filter(a => !a).length;
  if (sel) n += Math.min(...[16, 17].map(i => S.ans[i].filter(a => !a).length));
  const r = await dialog('試験終了の確認', `試験を終了します。一度終了すると試験には戻れません。${n ? `<br>未解答が <b>${n}</b> 箇所あります。` : ''}${both ? '<p class="warn">問17と問18の両方に解答しています。このまま終了すると，問17と問18は採点されません。</p>' : ''}`, [['終了する'], ['試験に戻る', 'lt']]);
  if (r === 0 && S?.mode === 'exam') finish();
}
function finish() {
  const g = grade(S.s, S.qs, S.ans), rec = { t: Date.now(), s: S.s, e: S.e, score: g.score, sec: SUBJ[S.s].min * 60 - S.left, ans: S.ans }, qs = S.qs;
  stop(); store.del('resume');
  store.set('history', [...store.get('history', []), rec].slice(-300));
  g.rows.forEach((r, i) => r.forEach((x, k) => noteWrong(rec.s, rec.e, qs[i], k, x.a, x.hit)));
  result(rec, qs);
}

/* ---------- 結果 ---------- */
function result(rec, qs) {
  stop(); const g = grade(rec.s, qs, rec.ans);
  app.innerHTML = head(`第三種電気主任技術者試験 CBT方式（${SUBJ[rec.s].n}　模擬試験 第${rec.e}回）`) + `<main class="body"><div class="sheet"><div class="score">得点<b>${g.score}</b>点</div>
  <p>${judge(g.score)}（合格基準 ${PASS}点 ／ 100点満点）　所要時間 ${mmss(rec.sec)}</p>${g.both ? '<p class="warn">選択問題の問17と問18の両方に解答したため，問17と問18は採点していません。</p>' : ''}
  <h2>分野別得点</h2><div class="scroll"><table class="gt"><tr><th>分野</th><th>得点</th><th>得点率</th></tr>${Object.entries(g.cats).map(([c, [a, b]]) => `<tr><td class="l">${c}</td><td>${a} / ${b}</td><td>${Math.round(100 * a / b)}%</td></tr>`).join('')}</table></div>
  <h2>問題別の結果</h2><div class="scroll"><table class="gt"><tr><th>問</th><th>分野</th><th>解答</th><th>正解</th><th>判定</th><th>得点</th><th>解説</th></tr>
  ${g.rows.map((r, i) => r.map((x, k) => `<tr><td>${label(qs[i], k)}</td><td class="l">${qs[i].cat}</td><td>${x.a ? `(${x.a})` : '―'}</td><td>(${x.ans})</td><td>${x.skip ? '選択なし' : x.ok ? '<span class="mk ok">○</span>' : `<span class="mk ng">${x.hit ? '採点対象外' : '×'}</span>`}</td><td>${x.skip ? '―' : `${x.got} / ${x.pt}`}</td><td><button class="btn sm" data-q="${i}" aria-label="問${label(qs[i], k)}の解説">解説</button></td></tr>`).join('')).join('')}</table></div></div></main>
  <footer class="bar"><span class="sp"></span><button class="btn" data-q="0">解説を順に見る</button><button class="btn" data-x>閉じる</button></footer>`;
  scrollTo(0, 0);
  app.onclick = e => { const d = e.target.dataset; if ('x' in d) return top(); if (d.q) { S = { mode: 'review', s: rec.s, e: rec.e, qs, ans: rec.ans, chk: {}, i: 0, rec }; setup(); go(+d.q); } };
}

/* ---------- 書き込み・分割線 ---------- */
const COL = { r: ['#e11', 3, 1], b: ['#11f', 3, 1], y: ['#ffef00', 16, .45] };
function inkDraw() {
  const v = $('.ink'), p = $('.paper'), b = p.getBoundingClientRect();
  v.setAttribute('viewBox', `0 0 1000 ${1000 * b.height / b.width}`);
  v.innerHTML = (S.ink[S.pages[S.i]] || []).map(l => `<polyline points="${l.p.join(' ')}" fill="none" stroke="${COL[l.c][0]}" stroke-width="${COL[l.c][1]}" stroke-opacity="${COL[l.c][2]}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
}
function inkInit() {
  const v = $('.ink'), id = S.pages[S.i]; $('.paper').classList.toggle('draw', !!S.pen); inkDraw(); let cur = null;
  const pt = e => { const b = v.getBoundingClientRect(); return `${((e.clientX - b.left) / b.width * 1000).toFixed(1)},${((e.clientY - b.top) / b.width * 1000).toFixed(1)}`; };
  v.onpointerdown = e => { if (!S.pen) return; v.setPointerCapture(e.pointerId); cur = { c: S.pen, p: [pt(e)] }; (S.ink[id] ??= []).push(cur); e.preventDefault(); };
  v.onpointermove = e => { if (cur) { cur.p.push(pt(e)); inkDraw(); } };
  v.onpointerup = v.onpointercancel = () => { cur = null; };
}
function splitInit() {
  const s = $('.split'), r = $('.right');
  s.onpointerdown = e => { s.setPointerCapture(e.pointerId); const x = e.clientX, w = r.offsetWidth; s.onpointermove = m => { S.rw = Math.min(innerWidth * .6, Math.max(120, w + x - m.clientX)); r.style.width = S.rw + 'px'; }; };
  s.onpointerup = () => { s.onpointermove = null; };
}

/* ---------- 電卓 ---------- */
let $c = null;
function calc() {
  if ($c) { $c.remove(); $c = null; return; }
  $c = document.createElement('div'); $c.className = 'calc'; $c.setAttribute('role', 'dialog'); $c.setAttribute('aria-label', '電卓');
  $c.innerHTML = `<div class="hd">電卓</div><output>0</output><div class="k"><button class="rt">√</button>${['±', 'AC', 'BS', '÷', 7, 8, 9, '×', 4, 5, 6, '−', 1, 2, 3, '+', 0, '00', '.', '='].map(k => `<button>${k}</button>`).join('')}</div>`;
  let cur = '0', acc = null, op = '', fresh = true;
  const fmt = v => !Number.isFinite(v) ? 'E' : Math.abs(v) >= 1e12 || (v && Math.abs(v) < 1e-9) ? v.toExponential(5) : String(+v.toPrecision(12)).slice(0, 13);
  const run = () => { const b = +cur; return op === '+' ? acc + b : op === '−' ? acc - b : op === '×' ? acc * b : acc / b; };
  $c.onclick = e => {
    const k = e.target.tagName === 'BUTTON' && e.target.textContent; if (!k) return;
    if (k === 'AC' || cur === 'E') { cur = '0'; acc = null; op = ''; fresh = true; if (k === 'AC') { $c.querySelector('output').textContent = cur; return; } }
    if (/^\d+$/.test(k)) { cur = fresh ? k : (cur + k).slice(0, 12); cur = cur.replace(/^(-?)0+(?=\d)/, '$1'); fresh = false; }
    else if (k === '.') { if (fresh) cur = '0'; if (!cur.includes('.')) cur += '.'; fresh = false; }
    else if (k === 'BS') { if (!fresh) cur = cur.length > 1 && cur !== '-0' ? cur.slice(0, -1).replace(/^-$/, '0') : '0'; }
    else if (k === '±') cur = cur.startsWith('-') ? cur.slice(1) : +cur ? '-' + cur : cur;
    else if (k === '√') { cur = fmt(Math.sqrt(+cur)); fresh = true; }
    else { if (op && acc !== null && !fresh) cur = fmt(run()); if (k === '=') { op = ''; acc = null; } else { op = k; acc = +cur; } fresh = true; }
    $c.querySelector('output').textContent = cur;
  };
  const h = $c.querySelector('.hd');
  h.onpointerdown = e => { h.setPointerCapture(e.pointerId); const b = $c.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top; h.onpointermove = m => { $c.style.left = Math.min(innerWidth - 60, Math.max(0, m.clientX - dx)) + 'px'; $c.style.top = Math.min(innerHeight - 40, Math.max(0, m.clientY - dy)) + 'px'; $c.style.bottom = 'auto'; }; };
  h.onpointerup = () => { h.onpointermove = null; };
  document.body.append($c);
}
addEventListener('pagehide', save);
top();
