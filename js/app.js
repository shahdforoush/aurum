import {
  store, today, isoDate, parseDate, fmtDate, validateProgram, weekInfo, resolveItem, nextDay,
  daysDoneInWeek, lastEntry, repRange, e1rm, encodeProgram, decodeProgram,
} from './store.js?v=3';
import { lineChart } from './chart.js?v=3';

const BUILT_IN = 'programs/return-to-training.json';
const $view = document.getElementById('view');
const $tabbar = document.getElementById('tabbar');
const $overlay = document.getElementById('overlay');
const $toast = document.getElementById('toast');

const ui = { tab: 'today', dayPick: null, programWeek: null, progressEx: null, rest: null };

// ---------- Utilities ----------
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const fmt = (n, d = 1) => (n === null || n === undefined || isNaN(n) ? '–' : (Math.round(n * 10 ** d) / 10 ** d).toString());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.classList.remove('show'), 2200);
}

const ICON = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/></svg>',
  program: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18l5-6 4 3 7-9"/><path d="M4 21h16"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  mark: '<svg class="mark" viewBox="0 0 64 64" fill="none" stroke="#E6D3A3" stroke-width="3" stroke-linecap="round"><rect x="1.5" y="1.5" width="61" height="61" rx="16" stroke-opacity=".35" stroke-width="1.5"/><path d="M18 22v20M46 22v20M12 27v10M52 27v10M18 32h28"/></svg>',
};

// ---------- Derived data ----------
function bodyweightSeries() {
  const c = store.checkins;
  return Object.keys(c).filter(d => num(c[d].bw) !== null).sort().map(d => ({ date: d, y: Number(c[d].bw) }));
}
function avgBetween(series, fromDaysAgo, toDaysAgo) {
  const now = parseDate(today()).getTime(), day = 864e5;
  const pts = series.filter(p => {
    const age = (now - parseDate(p.date).getTime()) / day;
    return age >= toDaysAgo && age < fromDaysAgo;
  });
  return pts.length ? pts.reduce((a, p) => a + p.y, 0) / pts.length : null;
}
function rollingAvg(series, window = 7) {
  return series.map(p => {
    const t = parseDate(p.date).getTime();
    const pts = series.filter(q => { const d = (t - parseDate(q.date).getTime()) / 864e5; return d >= 0 && d < window; });
    return { date: p.date, y: pts.reduce((a, q) => a + q.y, 0) / pts.length };
  });
}
function weightGuidance(rate) {
  if (rate === null) return 'Log your weight each morning. Trends appear after two weeks.';
  if (rate > -0.5) return 'Losing under 0.5 lb/week. If this holds for 2 weeks, cut 150–250 kcal/day or add 2,000 steps/day.';
  if (rate < -2) return 'Losing over 2 lb/week. If strength is falling, add 150–200 kcal/day, mostly carbs around training.';
  return 'On track: 0.5–2 lb/week. Keep going.';
}

// ---------- Render root ----------
function render() {
  const p = store.program;
  if (!p) { $tabbar.classList.add('hidden'); $view.innerHTML = welcomeView(); return; }
  const draft = store.draft;
  if (ui.tab === 'session' && draft) { $tabbar.classList.add('hidden'); $view.innerHTML = sessionView(p, draft); tickClock(); return; }
  if (ui.tab === 'session') ui.tab = 'today';
  $tabbar.classList.remove('hidden');
  $tabbar.innerHTML = ['today', 'program', 'progress', 'more'].map(t =>
    `<button class="tab ${ui.tab === t ? 'on' : ''}" data-act="tab" data-tab="${t}">${ICON[t]}<span>${t[0].toUpperCase() + t.slice(1)}</span></button>`).join('');
  const views = { today: todayView, program: programView, progress: progressView, more: moreView };
  $view.innerHTML = views[ui.tab](p);
}

// ---------- Welcome ----------
function welcomeView() {
  return `<div class="welcome">
    ${ICON.mark}
    <div class="eyebrow">Aurum</div>
    <h1 class="title">Your training,<br>in your pocket.</h1>
    <p class="subtitle">Open the program link from your coach, or import the program file they sent you.</p>
    <div class="stack">
      <button class="btn primary" data-act="import-sheet">Import program</button>
      <button class="btn ghost" data-act="load-builtin">Load sample program</button>
    </div>
    <p class="muted small" style="margin-top:22px">Everything you log stays on this phone. Tip: in Safari, tap Share → Add to Home Screen.</p>
  </div>`;
}

// ---------- Today ----------
function todayView(p) {
  const st = store.state, sessions = store.sessions, wk = weekInfo(p, st.week);
  const done = daysDoneInWeek(sessions, st.week);
  const day = (ui.dayPick && p.days.find(d => d.id === ui.dayPick)) || nextDay(p, sessions, st.week);
  const items = day.items.map(i => resolveItem(p, i, wk, st)).filter(Boolean);
  const totalSets = items.reduce((a, i) => a + i.sets, 0);
  const draft = store.draft;
  const ci = store.checkins[today()];
  const bw = bodyweightSeries();
  const avg7 = avgBetween(bw, 7, 0);

  const resume = draft ? `<div class="card gold"><div class="row between"><div>
      <div class="eyebrow">In progress</div><h3>${h(p.days.find(d => d.id === draft.dayId)?.name)} · Week ${draft.week}</h3>
      <div class="muted small">Started ${new Date(draft.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div></div>
      <button class="btn primary small" data-act="resume">Resume</button></div></div>` : '';

  return `
    <div class="eyebrow">Week ${st.week} of ${p.weeks.length} · ${h(wk.block)}</div>
    <h1 class="title">${h(day.name)}</h1>
    <p class="subtitle">${h(day.focus)}</p>
    ${resume}
    <div class="card ${draft ? '' : 'gold'}">
      <div class="row" style="gap:22px">
        <div class="stat"><div class="v num">${items.length}</div><div class="l">Exercises</div></div>
        <div class="stat"><div class="v num">${totalSets}</div><div class="l">Sets</div></div>
        <div class="stat"><div class="v num">${h(wk.rirCompound)}</div><div class="l">RIR main</div></div>
      </div>
      ${wk.note ? `<div class="hint">${h(wk.note)}</div>` : ''}
      <div style="margin-top:14px">${draft ? '' : `<button class="btn primary" data-act="start" data-day="${day.id}">Start ${h(day.name)}</button>`}</div>
    </div>
    <div class="chips" style="margin-bottom:6px">
      ${p.days.map(d => `<button class="chip ${d.id === day.id ? 'on' : done.has(d.id) ? 'done' : ''}" data-act="pick-day" data-day="${d.id}">${done.has(d.id) ? '✓ ' : ''}${h(d.name)}</button>`).join('')}
    </div>

    <h2 class="section">Morning check-in</h2>
    ${checkinCard(ci)}

    <h2 class="section">This week</h2>
    <div class="card"><div class="row">
      <div class="stat"><div class="v num">${done.size}<span class="muted" style="font-size:16px"> / ${p.days.length}</span></div><div class="l">Sessions</div></div>
      <div class="stat"><div class="v num">${fmt(avg7)}</div><div class="l">7-day avg ${h(p.units || 'lb')}</div></div>
      <div class="stat"><div class="v num">${p.goals?.targetWeight ?? '–'}</div><div class="l">Goal</div></div>
    </div></div>
  `;
}

const RATINGS = [
  ['sleep', 'Sleep quality'], ['stress', 'Calm (low stress)'], ['energy', 'Energy'], ['soreness', 'Freshness (low soreness)'],
];
function checkinCard(ci) {
  if (ci && ci.saved && !ui.editCheckin) {
    const low = RATINGS.filter(([k]) => num(ci[k]) !== null && ci[k] <= 2).length;
    return `<div class="card"><div class="row between"><div>
      <div><span class="num" style="font-size:22px;font-weight:650">${fmt(num(ci.bw))}</span> <span class="muted">${h(store.program.units || 'lb')}</span></div>
      <div class="muted small">${RATINGS.map(([k, l]) => `${l.split(' ')[0]} ${ci[k] ?? '–'}`).join(' · ')}</div></div>
      <button class="link-btn" data-act="edit-checkin">Edit</button></div>
      ${low >= 2 ? '<div class="hint">Low readiness today. Keep loads steady and stay at the top of the RIR range.</div>' : ''}
    </div>`;
  }
  const c = ci || {};
  return `<div class="card stack">
    <label class="field"><span>Bodyweight (${h(store.program.units || 'lb')})</span>
      <input class="input num" type="number" inputmode="decimal" step="0.1" id="ci-bw" value="${h(c.bw ?? '')}" placeholder="e.g. 229.4"></label>
    ${RATINGS.map(([k, l]) => `<div><div class="row between small"><span>${l}</span><span class="muted">1 poor · 5 great</span></div>
      <div class="chips" style="margin-top:6px">${[1, 2, 3, 4, 5].map(n => `<button class="chip sm ${c[k] === n ? 'on' : ''}" data-act="rate" data-k="${k}" data-v="${n}">${n}</button>`).join('')}</div></div>`).join('')}
    <button class="btn primary" data-act="save-checkin">Save check-in</button>
  </div>`;
}

// ---------- Session ----------
function startSession(dayId) {
  const p = store.program, st = store.state, wk = weekInfo(p, st.week);
  const day = p.days.find(d => d.id === dayId);
  const sessions = store.sessions;
  const items = day.items.map(i => resolveItem(p, i, wk, st)).filter(Boolean).map(i => ({ ...i, block: undefined, blockGate: i.block?.gate }));
  const entries = {};
  for (const it of items) {
    const last = lastEntry(sessions, it.id);
    entries[it.id] = {
      sets: Array.from({ length: it.sets }, (_, k) => {
        const ls = last?.entry.sets[k] || last?.entry.sets[last.entry.sets.length - 1];
        return { w: '', r: '', rir: '', done: false, pw: ls?.w ?? '', pr: ls?.r ?? '' };
      }),
      pain: {},
    };
  }
  store.draft = { id: uid(), dayId, week: st.week, startedAt: Date.now(), items, entries, warmup: {} };
  ui.tab = 'session';
  ui.dayPick = null;
  render();
  window.scrollTo(0, 0);
}

function sessionView(p, d) {
  const day = p.days.find(x => x.id === d.dayId);
  const sessions = store.sessions;
  const warm = p.warmup || [];
  const warmDone = Object.values(d.warmup).filter(Boolean).length;
  return `
    <div class="topbar">
      <button class="link-btn" data-act="cancel-session" style="color:var(--muted)">Cancel</button>
      <div class="t">${h(day?.name)} · W${d.week} <span class="clock" id="clock"></span></div>
      <button class="link-btn" data-act="finish-sheet">Finish</button>
    </div>
    <p class="subtitle" style="margin-bottom:14px">${h(day?.focus)}</p>
    ${warm.length ? `<details class="fold" ${warmDone < warm.length && warmDone === 0 ? 'open' : ''}>
      <summary><span>Warm-up <span class="muted small">${warmDone}/${warm.length}</span></span></summary>
      <div class="fold-body">${warm.map((w, i) => `<div class="check-item ${d.warmup[i] ? 'on' : ''}" data-act="warm" data-i="${i}">
        <div class="box">${d.warmup[i] ? ICON.check : ''}</div><div class="txt"><span class="muted small">${h(w.phase)}</span><br>${h(w.drill)}</div><div class="dose">${h(w.dose)}</div></div>`).join('')}
      </div></details>` : ''}
    ${d.items.map(it => exerciseCard(p, d, it, sessions)).join('')}
    <button class="btn primary" data-act="finish-sheet" style="margin-top:8px">Finish session</button>
    <div style="height:70px"></div>`;
}

function exerciseCard(p, d, it, sessions) {
  const e = d.entries[it.id];
  const last = lastEntry(sessions, it.id);
  const [, hi] = repRange(it.reps);
  const load = it.track === 'load';
  const unitLbl = it.track === 'time' ? 'Sec' : 'Reps';
  const target = `${it.sets} × ${h(it.reps)}${it.rir ? ` · RIR ${h(it.rir)}` : ''}`;

  let hints = '';
  if (last) {
    const lp = last.entry.pain || {};
    const maxPain = Math.max(0, ...Object.values(lp).map(Number));
    const doneSets = last.entry.sets.filter(s => s.done);
    hints += `<div class="ex-note">Last · ${fmtDate(last.session.date)}: ${doneSets.map(s => load ? `${fmt(num(s.w))}×${s.r}` : `${s.r}`).join(', ')}</div>`;
    if (maxPain >= 4) hints += `<div class="hint">Pain was ${maxPain}/10 last time. Hold the load or shorten the range.</div>`;
    else if (load && hi && doneSets.length >= it.sets && doneSets.every(s => num(s.r) >= hi)) hints += `<div class="hint">Top of the range last time: add 2.5–5% today.</div>`;
  }

  const rehab = it.isRehab ? (() => {
    const blk = p.rehab.find(r => r.id === it.rehabId);
    return `<div class="row" style="margin-top:10px;gap:6px"><span class="muted small" style="margin-right:4px">Phase</span>
      ${blk.phases.map(ph => `<button class="chip sm ${ph.phase === it.phase.phase ? 'on' : ''}" data-act="rehab-phase-session" data-r="${blk.id}" data-ph="${ph.phase}">${ph.phase}</button>`).join('')}
      <span class="muted small">${h(it.phase.name)} · ${h(it.phase.dose)}</span></div>`;
  })() : '';

  const rows = e.sets.map((s, k) => `
    <div class="set-row ${load ? '' : 'no-load'} ${s.done ? 'done' : ''}">
      <div class="idx">${k + 1}</div>
      ${load ? `<input class="input" type="number" inputmode="decimal" step="0.5" data-bind="w" data-ex="${h(it.id)}" data-k="${k}" value="${h(s.w)}" placeholder="${h(s.pw)}">` : ''}
      <input class="input" type="number" inputmode="numeric" data-bind="r" data-ex="${h(it.id)}" data-k="${k}" value="${h(s.r)}" placeholder="${h(s.pr || hi || '')}">
      <select class="input" data-bind="rir" data-ex="${h(it.id)}" data-k="${k}">
        <option value="">RIR</option>${[0, 1, 2, 3, 4, 5].map(n => `<option value="${n}" ${String(s.rir) === String(n) ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
      <button class="check ${s.done ? 'on' : ''}" data-act="set-done" data-ex="${h(it.id)}" data-k="${k}" aria-label="Set ${k + 1} done">${ICON.check}</button>
    </div>`).join('');

  const painKeys = (it.pain || []).map(k => p.painKeys?.find(x => x.key === k) || { key: k, label: k });
  const pain = painKeys.length ? `<div class="pain"><div class="small muted" style="letter-spacing:.06em;text-transform:uppercase;font-size:11px">Pain 0–10</div>
    ${painKeys.map(pk => `<div class="pain-row"><span class="muted">${h(pk.label)}</span>
      <input type="range" min="0" max="10" step="1" value="${e.pain[pk.key] ?? 0}" data-bind="pain" data-ex="${h(it.id)}" data-pk="${pk.key}">
      <span class="val" id="pv-${h(it.id)}-${pk.key}">${e.pain[pk.key] ?? 0}</span></div>`).join('')}
    <div id="ph-${h(it.id)}">${painHint(it, e.pain)}</div></div>` : '';

  return `<div class="card">
    <div class="ex-head"><div><div class="ex-name">${h(it.name)}${it.priority && weekInfo(p, d.week).sets === 'plus' ? ' <span class="gold">★</span>' : ''}</div>
      ${it.alt ? `<div class="ex-alt">${h(it.alt)}</div>` : ''}</div>
      <span class="tag ${it.kind === 'compound' || it.isRehab ? 'gold' : ''}">${h(it.isRehab ? 'Rehab' : it.kind)}</span></div>
    <div class="ex-target">${target}</div>
    ${it.notes ? `<div class="ex-note">${h(it.notes)}</div>` : ''}
    ${rehab}${hints}
    <div class="sets">
      <div class="set-row head ${load ? '' : 'no-load'}"><div>Set</div>${load ? `<div>${h(p.units || 'lb')}</div>` : ''}<div>${unitLbl}</div><div>RIR</div><div></div></div>
      ${rows}
    </div>
    ${pain}
  </div>`;
}

function painHint(it, painObj) {
  const max = Math.max(0, ...Object.values(painObj || {}).map(Number));
  if (max > 5) return `<div class="hint stop">Stop this exercise today${it.swap ? `. Swap: ${h(it.swap)}` : ' and use a pain-free substitute'}. Log it for your coach.</div>`;
  if (max >= 4) return `<div class="hint">Pain 4–5: hold or cut the load 10–20%, shorten the range or slow the tempo.</div>`;
  return '';
}

function tickClock() {
  clearInterval(tickClock.t);
  const upd = () => {
    const d = store.draft, el = document.getElementById('clock');
    if (!d || !el) return clearInterval(tickClock.t);
    const s = Math.floor((Date.now() - d.startedAt) / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  upd();
  tickClock.t = setInterval(upd, 1000);
}

// ---------- Rest timer ----------
function startRest(seconds) {
  ui.rest = Date.now() + seconds * 1000;
  clearInterval(startRest.t);
  const upd = () => {
    const left = Math.round((ui.rest - Date.now()) / 1000);
    let pill = document.getElementById('rest-pill');
    if (left <= 0 || !ui.rest) {
      pill?.remove(); clearInterval(startRest.t);
      if (ui.rest && left <= 0) { ui.rest = null; navigator.vibrate?.(200); toast('Rest done'); }
      return;
    }
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'rest-pill'; pill.className = 'rest-pill'; pill.dataset.act = 'rest-stop';
      document.body.appendChild(pill);
    }
    pill.innerHTML = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} <span class="x">+30</span>`;
  };
  upd();
  startRest.t = setInterval(upd, 500);
}

// ---------- Sheets ----------
function openSheet(html) {
  $overlay.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div><div class="sheet"><div class="grab"></div>${html}</div>`;
}
const closeSheet = () => { $overlay.innerHTML = ''; };

function finishSheet() {
  const d = store.draft;
  const mins = Math.max(1, Math.round((Date.now() - d.startedAt) / 60000));
  const doneSets = Object.values(d.entries).reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
  openSheet(`<h3>Finish session</h3><p class="muted">${doneSets} sets logged.</p>
    <div class="stack">
      <div><div class="row between small"><span>Session effort (RPE)</span><span class="muted">1 easy · 10 max</span></div>
        <div class="chips" style="margin-top:8px">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button class="chip sm ${d.rpe === n ? 'on' : ''}" data-act="rpe" data-v="${n}">${n}</button>`).join('')}</div></div>
      <label class="field"><span>Duration (min)</span><input class="input num" id="fin-min" type="number" inputmode="numeric" value="${d.minutes ?? mins}"></label>
      <label class="field"><span>Notes for your coach</span><textarea class="input" id="fin-notes" placeholder="Anything that felt off, swaps you made…">${h(d.notes || '')}</textarea></label>
      <button class="btn primary" data-act="save-session">Save session</button>
    </div>`);
}

function importSheet() {
  openSheet(`<h3>Import program</h3><p class="muted">Paste the link from your coach, or choose the program file (.json).</p>
    <div class="stack">
      <input class="input" id="imp-link" placeholder="Paste program link" autocomplete="off">
      <button class="btn primary" data-act="import-link">Import from link</button>
      <label class="btn ghost" style="cursor:pointer">Choose file<input type="file" accept=".json,application/json" id="imp-file" hidden></label>
      <button class="btn ghost" data-act="load-builtin">Load sample program</button>
    </div>`);
}

function sessionDetailSheet(id) {
  const s = store.sessions.find(x => x.id === id), p = store.program;
  if (!s) return;
  const day = p.days.find(d => d.id === s.dayId);
  openSheet(`<h3>${h(day?.name || s.dayId)} · Week ${s.week}</h3>
    <p class="muted">${fmtDate(s.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${s.minutes} min · RPE ${s.rpe ?? '–'}</p>
    ${s.items.map(it => {
      const e = s.entries[it.id]; if (!e) return '';
      const sets = e.sets.filter(x => x.done);
      if (!sets.length) return '';
      const pain = Object.entries(e.pain || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${v}/10`).join(', ');
      return `<div class="list-item" style="padding:10px 0"><div><div>${h(it.name)}</div>${pain ? `<div class="small stop">Pain: ${h(pain)}</div>` : ''}</div>
        <div class="meta num">${sets.map(x => (x.w !== '' ? `${fmt(num(x.w))}×${x.r}` : x.r) + (x.rir !== '' ? `@${x.rir}` : '')).join('  ')}</div></div>`;
    }).join('')}
    ${s.notes ? `<div class="hint" style="margin-top:12px">${h(s.notes)}</div>` : ''}
    <button class="btn ghost danger" style="margin-top:16px" data-act="delete-session" data-id="${s.id}">Delete session</button>`);
}

// ---------- Program ----------
function programView(p) {
  const st = store.state;
  const w = ui.programWeek || st.week;
  const wk = weekInfo(p, w);
  const setsTxt = { two: '2 sets per exercise', base: 'Standard sets', half: 'Half sets (deload)', plus: '+1 set on ★ priority lifts' }[wk.sets] || '';
  return `
    <div class="eyebrow">Program</div>
    <h1 class="title">${h(p.title)}</h1>
    <p class="subtitle">${h(p.subtitle || '')}</p>
    <div class="chips scroll" style="margin-bottom:12px">
      ${p.weeks.map(x => `<button class="chip ${x.week === w ? 'on' : ''} ${x.week === st.week && x.week !== w ? 'done' : ''}" data-act="prog-week" data-w="${x.week}">W${x.week}</button>`).join('')}
    </div>
    <div class="card">
      <div class="row between"><h3>Week ${w} · ${h(wk.block)}</h3>${w === st.week ? '<span class="tag gold">Current</span>' : `<button class="link-btn" data-act="set-week" data-w="${w}">Make current</button>`}</div>
      <div class="muted small">${setsTxt} · RIR ${h(wk.rirCompound)} main / ${h(wk.rirIsolation)} accessories</div>
      ${wk.note ? `<div class="hint">${h(wk.note)}</div>` : ''}
    </div>
    ${p.days.map(day => `<details class="fold"><summary><span>${h(day.name)} <span class="muted small" style="font-weight:400">· ${h(day.focus)}</span></span></summary>
      <div class="fold-body"><table class="simple">${day.items.map(i => resolveItem(p, i, wk, st)).filter(Boolean).map(it =>
        `<tr><td>${h(it.name)}${it.priority && wk.sets === 'plus' ? ' <span class="gold">★</span>' : ''}${it.notes ? `<div class="muted small">${h(it.notes)}</div>` : ''}</td>
         <td class="num">${it.sets} × ${h(it.reps)}${it.rir ? `<br><span class="small">RIR ${h(it.rir)}</span>` : ''}</td></tr>`).join('')}</table></div></details>`).join('')}

    <h2 class="section">Rehab</h2>
    ${(p.rehab || []).map(r => {
      const cur = st.rehabPhase[r.id] || 1;
      return `<details class="fold"><summary><span>${h(r.title)} <span class="muted small" style="font-weight:400">· phase ${cur}</span></span></summary><div class="fold-body">
        <div class="chips" style="margin-bottom:10px">${r.phases.map(ph => `<button class="chip sm ${ph.phase === cur ? 'on' : ''}" data-act="rehab-phase" data-r="${r.id}" data-ph="${ph.phase}">${ph.phase} · ${h(ph.name)}</button>`).join('')}</div>
        <table class="simple">${r.phases.map(ph => `<tr><td><span class="${ph.phase === cur ? 'gold' : ''}">${h(ph.exercise)}</span><div class="muted small">${h(ph.notes || '')}</div></td><td>${h(ph.dose)}<br><span class="small">wk ${h(ph.weeks)}</span></td></tr>`).join('')}</table>
        <div class="hint">${h(r.gate)}</div></div></details>`;
    }).join('')}

    <h2 class="section">Warm-up & mobility</h2>
    <details class="fold"><summary>Warm-up (8–10 min)</summary><div class="fold-body"><table class="simple">
      ${(p.warmup || []).map(w => `<tr><td><span class="muted small">${h(w.phase)}</span><br>${h(w.drill)}</td><td>${h(w.dose)}</td></tr>`).join('')}</table></div></details>
    <details class="fold"><summary>Stretching (after training)</summary><div class="fold-body"><table class="simple">
      ${(p.stretching || []).map(w => `<tr><td><span class="muted small">${h(w.area)}</span><br>${h(w.drill)}</td><td>${h(w.dose)}</td></tr>`).join('')}</table></div></details>

    <h2 class="section">Guidelines</h2>
    ${(p.guide || []).map(g => `<details class="fold"><summary>${h(g.title)}</summary><div class="fold-body">
      ${g.items.map(x => `<div class="check-item"><div class="txt">${h(x)}</div></div>`).join('')}</div></details>`).join('')}
  `;
}

// ---------- Progress ----------
function progressView(p) {
  const units = p.units || 'lb';
  const bw = bodyweightSeries();
  const avg = rollingAvg(bw);
  const cur = avgBetween(bw, 7, 0), prev = avgBetween(bw, 14, 7);
  const rate = cur !== null && prev !== null ? cur - prev : null;
  const start = p.goals?.startWeight, goal = p.goals?.targetWeight;
  const pct = start && goal && cur !== null ? Math.max(0, Math.min(100, ((start - cur) / (start - goal)) * 100)) : 0;
  const sessions = store.sessions;
  const cutoff = Date.now() - 90 * 864e5;
  const bwRecent = bw.filter(x => parseDate(x.date).getTime() >= cutoff);
  const avgRecent = avg.filter(x => parseDate(x.date).getTime() >= cutoff);

  // exercise histories
  const exMap = new Map();
  for (const s of sessions) for (const it of s.items) {
    const e = s.entries[it.id];
    if (it.track === 'load' && e?.sets.some(x => x.done && num(x.w))) exMap.set(it.id, it.name);
  }
  const exIds = [...exMap.keys()];
  const exSel = ui.progressEx && exMap.has(ui.progressEx) ? ui.progressEx : exIds[0];
  const exPts = exSel ? sessions.filter(s => s.entries[exSel]?.sets.some(x => x.done)).map(s => ({
    date: s.date, y: Math.max(...s.entries[exSel].sets.filter(x => x.done).map(x => e1rm(num(x.w), num(x.r)))),
    best: s.entries[exSel].sets.filter(x => x.done).sort((a, b) => e1rm(num(b.w), num(b.r)) - e1rm(num(a.w), num(a.r)))[0],
  })) : [];

  const painPts = key => sessions.map(s => ({ date: s.date, y: Math.max(0, ...Object.values(s.entries).map(e => Number(e.pain?.[key] ?? 0))) }));
  const hasPain = sessions.some(s => Object.values(s.entries).some(e => Object.keys(e.pain || {}).length));
  const waist = store.waist; const waistDates = Object.keys(waist).sort();

  return `
    <div class="eyebrow">Progress</div>
    <h1 class="title">Bodyweight</h1>
    <p class="subtitle">${h(p.goals?.summary || '')}</p>
    <div class="card">
      <div class="row">
        <div class="stat"><div class="v num">${fmt(cur)}</div><div class="l">7-day avg</div></div>
        <div class="stat"><div class="v num">${rate === null ? '–' : (rate > 0 ? '+' : '') + fmt(rate)}</div><div class="l">${units} / week</div></div>
        <div class="stat"><div class="v num">${cur !== null && goal ? fmt(Math.max(0, cur - goal)) : '–'}</div><div class="l">To goal</div></div>
      </div>
      ${start && goal ? `<div class="bar"><div style="width:${pct}%"></div></div><div class="row between small muted" style="margin-top:6px"><span>${start}</span><span>${goal} ${units}</span></div>` : ''}
      <div style="margin-top:12px">${bwRecent.length >= 2 ? lineChart([
        { points: bwRecent.map(x => ({ x: parseDate(x.date).getTime(), y: x.y })), cls: 'none', dots: true },
        { points: avgRecent.map(x => ({ x: parseDate(x.date).getTime(), y: x.y })), cls: 'line' },
      ], { goal, height: 170 }) + '<div class="legend"><span><i class="dot"></i>Daily</span><span><i></i>7-day average</span></div>' : '<div class="empty">Log your weight in the morning check-in to see your trend.</div>'}</div>
      <div class="hint">${h(weightGuidance(rate))}</div>
    </div>

    <h2 class="section">Waist</h2>
    <div class="card">
      <div class="row"><input class="input num" type="number" inputmode="decimal" step="0.1" id="waist-in" placeholder="Waist at navel (in)" style="flex:1">
      <button class="btn primary small" data-act="save-waist">Log</button></div>
      ${waistDates.length ? `<table class="simple" style="margin-top:10px">${waistDates.slice(-5).reverse().map(d => `<tr><td>${fmtDate(d)}</td><td class="num">${fmt(waist[d])} in</td></tr>`).join('')}</table>` : '<div class="muted small" style="margin-top:8px">Measure weekly, same day, same time.</div>'}
    </div>

    <h2 class="section">Strength</h2>
    <div class="card">
      ${exIds.length ? `<select class="input" data-act-change="progress-ex">${exIds.map(id => `<option value="${h(id)}" ${id === exSel ? 'selected' : ''}>${h(exMap.get(id))}</option>`).join('')}</select>
        <div style="margin-top:12px">${exPts.length >= 2 ? lineChart([{ points: exPts.map(x => ({ x: parseDate(x.date).getTime(), y: x.y })), cls: 'line', dots: true, gold: true }], { height: 150 }) : ''}</div>
        <table class="simple" style="margin-top:8px">${exPts.slice(-5).reverse().map(x => `<tr><td>${fmtDate(x.date)}</td><td class="num">${fmt(num(x.best.w))} × ${x.best.r} · e1RM ${fmt(x.y, 0)}</td></tr>`).join('')}</table>
        <div class="muted small" style="margin-top:8px">e1RM = estimated one-rep max from your best set (Epley).</div>`
      : '<div class="empty">Finish a session to start tracking strength.</div>'}
    </div>

    ${hasPain ? `<h2 class="section">Pain trend</h2><div class="card">
      ${lineChart((p.painKeys || []).map((pk, i) => ({ points: painPts(pk.key).map(x => ({ x: parseDate(x.date).getTime(), y: x.y })), cls: i ? 'line alt' : 'line', dots: true, gold: !i })), { height: 130, yMin: 0, yMax: 10 })}
      <div class="legend">${(p.painKeys || []).map((pk, i) => `<span><i class="${i ? 'alt' : ''}"></i>${h(pk.label)}</span>`).join('')}</div>
      <div class="muted small" style="margin-top:8px">Highest pain per session (0–10). Aim to stay at 3 or below.</div></div>` : ''}

    <h2 class="section">Sessions</h2>
    ${sessions.length ? `<div class="list">${sessions.slice().reverse().slice(0, 30).map(s => `
      <button class="list-item list-btn" data-act="session-detail" data-id="${s.id}">
        <div><div>${h(p.days.find(d => d.id === s.dayId)?.name || s.dayId)} <span class="muted small">· W${s.week}</span></div>
        <div class="muted small">${fmtDate(s.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div></div>
        <div class="meta num">${s.minutes} min · RPE ${s.rpe ?? '–'}</div></button>`).join('')}</div>`
      : '<div class="card empty">No sessions yet.</div>'}
  `;
}

// ---------- More ----------
function moreView(p) {
  const st = store.state;
  return `
    <div class="eyebrow">More</div>
    <h1 class="title">Settings</h1>
    <p class="subtitle">Everything you log is stored on this phone only.</p>

    <h2 class="section">Program</h2>
    <div class="card">
      <h3>${h(p.title)}</h3><div class="muted small">${h(p.subtitle || '')}${p.coach ? ` · Coach: ${h(p.coach)}` : ''}</div>
      <div class="divider"></div>
      <div class="row between"><span>Current week</span>
        <div class="row" style="gap:8px"><button class="chip sm" data-act="week-step" data-d="-1">−</button>
        <span class="num" style="min-width:56px;text-align:center;font-weight:600">${st.week} / ${p.weeks.length}</span>
        <button class="chip sm" data-act="week-step" data-d="1">+</button></div></div>
      <div class="divider"></div>
      <button class="btn ghost" data-act="import-sheet">Replace program</button>
    </div>

    <h2 class="section">Rest timer</h2>
    <div class="card stack">
      ${[['restCompound', 'Main lifts', [90, 120, 150, 180]], ['restIsolation', 'Accessories', [45, 60, 75, 90]]].map(([k, l, opts]) =>
        `<div><div class="small muted">${l}</div><div class="chips" style="margin-top:6px">${opts.map(o => `<button class="chip sm ${st[k] === o ? 'on' : ''}" data-act="rest-set" data-k="${k}" data-v="${o}">${o >= 60 ? `${Math.floor(o / 60)}:${String(o % 60).padStart(2, '0')}` : `${o}s`}</button>`).join('')}</div></div>`).join('')}
    </div>

    <h2 class="section">Your data</h2>
    <div class="card stack">
      <button class="btn primary" data-act="export">Send my log to coach</button>
      <label class="btn ghost" style="cursor:pointer">Restore from backup<input type="file" accept=".json,application/json" id="restore-file" hidden></label>
      <button class="btn ghost danger" data-act="reset">Erase everything</button>
    </div>

    <h2 class="section">Install</h2>
    <div class="card small muted">In Safari, tap <span class="gold">Share</span> → <span class="gold">Add to Home Screen</span>. Aurum then opens full-screen and works offline. Keep it installed so iOS doesn't clear your data.</div>
  `;
}

// ---------- Actions ----------
async function loadProgram(p, source) {
  validateProgram(p);
  const cur = store.program;
  if (cur && cur.id !== p.id && !confirm(`Replace “${cur.title}” with “${p.title}”? Your logged history is kept.`)) return false;
  store.program = p;
  if (!cur || cur.id !== p.id) store.patchState({ week: 1, rehabPhase: {} });
  closeSheet();
  ui.tab = 'today';
  toast(`${p.title} loaded${source ? ` from ${source}` : ''}`);
  render();
  return true;
}

async function exportData() {
  const data = JSON.stringify(store.exportAll(), null, 2);
  const name = `aurum-log-${today()}.json`;
  const file = new File([data], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Training log' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function saveSession() {
  const d = store.draft, p = store.program;
  const minutes = num(document.getElementById('fin-min')?.value) ?? Math.round((Date.now() - d.startedAt) / 60000);
  const notes = document.getElementById('fin-notes')?.value || '';
  const entries = {};
  for (const [id, e] of Object.entries(d.entries)) {
    const sets = e.sets.filter(s => s.done).map(({ w, r, rir, done }) => ({ w, r, rir, done }));
    if (sets.length || Object.keys(e.pain).length) entries[id] = { sets, pain: e.pain };
  }
  if (!Object.keys(entries).length && !confirm('No sets were ticked. Save anyway?')) return;
  store.addSession({ id: d.id, date: isoDate(new Date(d.startedAt)), dayId: d.dayId, week: d.week, minutes, rpe: d.rpe ?? null, notes, items: d.items.map(({ id, name, track, kind }) => ({ id, name, track, kind })), entries });
  store.draft = null;
  ui.rest = null; document.getElementById('rest-pill')?.remove();
  closeSheet();
  const st = store.state;
  if (d.week === st.week && daysDoneInWeek(store.sessions, st.week).size >= p.days.length && st.week < p.weeks.length) {
    store.patchState({ week: st.week + 1 });
    toast(`Week ${st.week} complete. On to week ${st.week + 1}.`);
  } else toast('Session saved');
  ui.tab = 'today';
  render();
  window.scrollTo(0, 0);
}

function updateDraft(fn) { const d = store.draft; if (!d) return; fn(d); store.draft = d; }

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act;
  const p = store.program;
  switch (a) {
    case 'tab': ui.tab = el.dataset.tab; ui.programWeek = null; render(); window.scrollTo(0, 0); break;
    case 'pick-day': ui.dayPick = el.dataset.day; render(); break;
    case 'start': if (!store.draft) startSession(el.dataset.day); break;
    case 'resume': ui.tab = 'session'; render(); window.scrollTo(0, 0); break;
    case 'cancel-session':
      if (confirm('Discard this session? Logged sets will be lost.')) { store.draft = null; ui.tab = 'today'; render(); }
      break;
    case 'warm': updateDraft(d => { d.warmup[el.dataset.i] = !d.warmup[el.dataset.i]; }); keepScroll(render); break;
    case 'set-done': {
      const { ex, k } = el.dataset;
      let nowDone = false, item;
      updateDraft(d => {
        const s = d.entries[ex].sets[k];
        item = d.items.find(i => i.id === ex);
        s.done = !s.done; nowDone = s.done;
        const prevW = k > 0 ? d.entries[ex].sets[k - 1].w : '';
        if (s.done) { if (s.w === '') s.w = s.pw !== '' ? s.pw : prevW; if (s.r === '') s.r = s.pr !== '' ? s.pr : (repRange(item.reps)[1] ?? ''); }
      });
      keepScroll(render);
      if (nowDone) {
        const st = store.state;
        startRest(item.kind === 'compound' ? st.restCompound : item.kind === 'isolation' ? st.restIsolation : 60);
      }
      break;
    }
    case 'rest-stop': ui.rest = ui.rest ? ui.rest + 30000 : null; break;
    case 'rehab-phase-session': {
      const { r, ph } = el.dataset;
      store.patchState({ rehabPhase: { ...store.state.rehabPhase, [r]: Number(ph) } });
      // swap the rehab item in the current draft
      updateDraft(d => {
        const wk = weekInfo(p, d.week);
        d.items = d.items.map(it => {
          if (it.rehabId !== r) return it;
          const ni = resolveItem(p, { rehab: r }, wk, store.state);
          const res = { ...ni, block: undefined, blockGate: ni.block?.gate };
          if (!d.entries[res.id]) {
            const last = lastEntry(store.sessions, res.id);
            d.entries[res.id] = { sets: Array.from({ length: res.sets }, (_, k) => { const ls = last?.entry.sets[k]; return { w: '', r: '', rir: '', done: false, pw: ls?.w ?? '', pr: ls?.r ?? '' }; }), pain: {} };
          }
          return res;
        });
      });
      keepScroll(render);
      break;
    }
    case 'finish-sheet': finishSheet(); break;
    case 'rpe': updateDraft(d => {
      d.rpe = Number(el.dataset.v);
      d.minutes = num(document.getElementById('fin-min')?.value); d.notes = document.getElementById('fin-notes')?.value;
    }); finishSheet(); break;
    case 'save-session': saveSession(); break;
    case 'close-sheet': closeSheet(); break;
    case 'rate': {
      const c = store.checkins[today()] || {};
      const bw = document.getElementById('ci-bw')?.value;
      store.setCheckin(today(), { [el.dataset.k]: Number(el.dataset.v), ...(bw !== undefined ? { bw: num(bw) } : {}), saved: !!c.saved });
      keepScroll(render); break;
    }
    case 'save-checkin': {
      const bw = num(document.getElementById('ci-bw')?.value);
      store.setCheckin(today(), { bw, saved: true });
      ui.editCheckin = false; toast('Check-in saved'); keepScroll(render); break;
    }
    case 'edit-checkin': ui.editCheckin = true; keepScroll(render); break;
    case 'prog-week': ui.programWeek = Number(el.dataset.w); keepScroll(render); break;
    case 'set-week': store.patchState({ week: Number(el.dataset.w) }); toast(`Week ${el.dataset.w} is now current`); keepScroll(render); break;
    case 'week-step': {
      const w = Math.min(p.weeks.length, Math.max(1, store.state.week + Number(el.dataset.d)));
      store.patchState({ week: w }); keepScroll(render); break;
    }
    case 'rehab-phase': store.patchState({ rehabPhase: { ...store.state.rehabPhase, [el.dataset.r]: Number(el.dataset.ph) } }); keepScroll(render); break;
    case 'rest-set': store.patchState({ [el.dataset.k]: Number(el.dataset.v) }); keepScroll(render); break;
    case 'save-waist': {
      const v = num(document.getElementById('waist-in')?.value);
      if (v === null) return toast('Enter a waist measurement');
      store.setWaist(today(), v); toast('Waist logged'); keepScroll(render); break;
    }
    case 'session-detail': sessionDetailSheet(el.dataset.id); break;
    case 'delete-session':
      if (confirm('Delete this session permanently?')) { store.deleteSession(el.dataset.id); closeSheet(); render(); }
      break;
    case 'import-sheet': importSheet(); break;
    case 'import-link': {
      const v = document.getElementById('imp-link').value.replace(/\s+/g, '');
      if (!v) { toast('Paste the program link first'); break; }
      try {
        const short = v.match(/[?&]p=([a-z0-9-]+)/i);
        if (short && !/#program=|%23program/i.test(v)) {
          const res = await fetch(`programs/${short[1]}.json`, { cache: 'no-store' });
          if (!res.ok) throw new Error('Program not found');
          await loadProgram(await res.json(), 'link');
        } else {
          const code = v.split(/#program=|%23program%3D/i).pop();
          await loadProgram(await decodeProgram(code), 'link');
        }
      } catch (err) { toast(err.message || 'That link could not be read'); }
      break;
    }
    case 'load-builtin':
      try { await loadProgram(await (await fetch(BUILT_IN)).json()); } catch (err) { toast('Could not load the sample program'); }
      break;
    case 'export': exportData(); break;
    case 'reset':
      if (confirm('Erase the program and every log on this phone? This cannot be undone.')) { store.resetAll(); ui.tab = 'today'; render(); }
      break;
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  const bind = el.dataset.bind;
  if (!bind) return;
  const { ex, k, pk } = el.dataset;
  updateDraft(d => {
    if (bind === 'pain') d.entries[ex].pain[pk] = Number(el.value);
    else d.entries[ex].sets[k][bind] = el.value;
  });
  if (bind === 'pain') {
    document.getElementById(`pv-${ex}-${pk}`).textContent = el.value;
    const d = store.draft;
    document.getElementById(`ph-${ex}`).innerHTML = painHint(d.items.find(i => i.id === ex), d.entries[ex].pain);
  }
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.actChange === 'progress-ex') { ui.progressEx = el.value; keepScroll(render); return; }
  if (el.id === 'imp-file' || el.id === 'restore-file') {
    const f = el.files?.[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (el.id === 'imp-file') await loadProgram(data, 'file');
      else { store.importAll(data); toast('Backup restored'); render(); }
    } catch (err) { toast(err.message || 'That file could not be read'); }
  }
});

function keepScroll(fn) { const y = window.scrollY; fn(); window.scrollTo(0, y); }

// ---------- Boot ----------
async function loadFromHash() {
  const m = location.hash.match(/#program=(.+)$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  try { await loadProgram(await decodeProgram(m[1]), 'link'); } catch (err) { toast(err.message || 'That program link could not be read'); }
}
window.addEventListener('hashchange', loadFromHash);

// Short links: ?p=<name> loads programs/<name>.json hosted alongside the app.
async function loadFromQuery() {
  const name = new URLSearchParams(location.search).get('p');
  if (!name) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (!/^[a-z0-9-]+$/i.test(name)) return toast('That program link is not valid');
  try {
    const res = await fetch(`programs/${name}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Program not found');
    await loadProgram(await res.json(), 'link');
  } catch (err) { toast(err.message || 'That program could not be loaded'); }
}

async function boot() {
  await loadFromQuery();
  await loadFromHash();
  if (store.draft) ui.tab = 'session';
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
