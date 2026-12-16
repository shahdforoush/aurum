import {
  store, today, isoDate, parseDate, fmtDate, validateProgram, weekInfo, resolveDay, nextDay,
  daysDoneInWeek, lastEntry, repRange, e1rm, decodeProgram, rpeFor, toRpe, formatLabel,
  blockLetter as L, slotKey, techLabel, resolveItem, pctTarget,
} from './store.js?v=7';
import { lineChart } from './chart.js?v=7';

const BUILT_IN = 'programs/return-to-training.json';
const $view = document.getElementById('view');
const $tabbar = document.getElementById('tabbar');
const $overlay = document.getElementById('overlay');
const $toast = document.getElementById('toast');

const ui = { tab: 'today', dayPick: null, programWeek: null, progressEx: null, lib: { q: '', type: '', muscle: '' }, swap: null, autoDone: null };
const RPE_OPTS = ['5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'];
const REASONS = ['Pain or discomfort', 'Equipment busy', 'Not available', 'Preference'];
const CAUTION_SHORT = { grip: 'Forearm', 'shoulder-ext': 'Shoulder', 'shoulder-stretch': 'Shoulder', overhead: 'Overhead', spine: 'Low back', knee: 'Knee', impact: 'Impact' };

// ---------- Utilities ----------
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const fmt = (n, d = 1) => (n === null || n === undefined || isNaN(n) ? '–' : (Math.round(n * 10 ** d) / 10 ** d).toString());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const roundTo = (x, step) => Math.round(x / step) * step;
const fmtSecs = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`);
const fmtClock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const isMain = s => !s.t || s.t === 'set';
const rpeOf = s => (s.rpe !== undefined && s.rpe !== '' ? s.rpe : s.rir !== undefined && s.rir !== '' && s.rir !== null ? String(10 - Number(s.rir)) : '');

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.classList.remove('show'), 2400);
}

const ICON = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/></svg>',
  program: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  library: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h4v15H5zM10 4.5h4v15h-4z"/><path d="M15.2 5.3l3.8-1 3 14.5-3.8 1z"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18l5-6 4 3 7-9"/><path d="M4 21h16"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  swap: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M7 5l12 7-12 7z"/></svg>',
  mark: '<svg class="mark" viewBox="0 0 64 64" fill="none" stroke="#E6D3A3" stroke-width="3" stroke-linecap="round"><rect x="1.5" y="1.5" width="61" height="61" rx="16" stroke-opacity=".35" stroke-width="1.5"/><path d="M18 22v20M46 22v20M12 27v10M52 27v10M18 32h28"/></svg>',
};

// ---------- Exercise library ----------
let LIB = null;
async function loadLibrary() {
  if (LIB) return LIB;
  let data = null;
  try {
    const r = await fetch('library/exercises.json');
    if (!r.ok) throw new Error();
    data = await r.json();
    localStorage.setItem('aurum.library', JSON.stringify(data));
  } catch {
    try { data = JSON.parse(localStorage.getItem('aurum.library')); } catch { data = null; }
  }
  if (data) { data.byId = Object.fromEntries(data.exercises.map(e => [e.id, e])); LIB = data; }
  return LIB;
}
const typeLabel = k => LIB?.types.find(t => t.key === k)?.label || cap(k);
const cautionsFor = ex => {
  const c = new Set(store.program?.cautions || []);
  return [...new Set((ex.flags || []).filter(f => c.has(f)).map(f => CAUTION_SHORT[f] || f))];
};

// ---------- Audio (rest alert) ----------
const audio = { ctx: null, nodes: [] };
function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!audio.ctx) {
    // "transient" asks iOS to briefly duck music instead of stopping it.
    try { if (navigator.audioSession) navigator.audioSession.type = 'transient'; } catch {}
    audio.ctx = new AC();
    const b = audio.ctx.createBuffer(1, 1, 22050), src = audio.ctx.createBufferSource();
    src.buffer = b; src.connect(audio.ctx.destination); src.start(0);
  }
  if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
}
['touchend', 'click'].forEach(ev => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));

function tones(at) {
  const ctx = audio.ctx, out = [];
  [[0, 880, 0.14], [0.22, 880, 0.14], [0.44, 1320, 0.34]].forEach(([dt, f, dur]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t0 = at + dt;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.6, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
    out.push(o);
  });
  return out;
}
function cancelChime() { audio.nodes.forEach(o => { try { o.stop(); } catch {} }); audio.nodes = []; }
function scheduleChime() {
  cancelChime();
  if (!store.state.restSound || !audio.ctx || audio.ctx.state !== 'running' || !rest.end) return;
  const secs = (rest.end - Date.now()) / 1000;
  if (secs > 0.2) audio.nodes = tones(audio.ctx.currentTime + secs);
}
function chimeNow() {
  if (!store.state.restSound) return;
  unlockAudio();
  if (audio.ctx) tones(audio.ctx.currentTime + 0.05);
}

// ---------- Screen wake lock ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && store.state.keepAwake && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      if (!wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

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
  if (rate === null) return 'Log your weight at each weekly check-in. Trends appear after two or three weeks.';
  if (rate > -0.5) return 'Losing under 0.5 lb/week. If this holds for 2 weeks, cut 150–250 kcal/day or add 2,000 steps/day.';
  if (rate < -2) return 'Losing over 2 lb/week. If strength is falling, add 150–200 kcal/day, mostly carbs around training.';
  return 'On track: 0.5–2 lb/week. Keep going.';
}
const elapsedMs = d => (d.pausedAt || Date.now()) - d.startedAt - (d.pausedMs || 0);

// ---------- Render root ----------
function render() {
  const p = store.program;
  if (!p) { $tabbar.classList.add('hidden'); $view.innerHTML = welcomeView(); keepAwake(false); return; }
  const draft = store.draft;
  if (ui.tab === 'session' && draft) {
    $tabbar.classList.add('hidden');
    $view.innerHTML = sessionView(p, draft);
    tickClock(); keepAwake(true);
    return;
  }
  if (ui.tab === 'session') ui.tab = 'today';
  keepAwake(false);
  $tabbar.classList.remove('hidden');
  if (ui.tab === 'library') ui.tab = 'programs';
  $tabbar.innerHTML = ['today', 'program', 'programs', 'progress', 'more'].map(t =>
    `<button class="tab ${ui.tab === t ? 'on' : ''}" data-act="tab" data-tab="${t}">${ICON[t === 'programs' ? 'library' : t]}<span>${t === 'program' ? 'Plan' : cap(t)}</span></button>`).join('');
  const views = { today: todayView, program: programView, programs: programsView, progress: progressView, more: moreView };
  $view.innerHTML = views[ui.tab](p);
  if (ui.tab === 'programs') loadCatalog('catalog-tab');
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
function blocksPreview(blocks) {
  return `<div class="bp">${blocks.map((b, bi) => {
    const fl = formatLabel(b.format, b.items.length);
    return `<div class="bp-row"><span class="bl">${L(bi)}</span><div><div class="small muted">${h(b.title)}${fl ? ` · ${fl}` : ''}</div>
      <div class="bp-names">${b.items.map(i => h(i.name)).join(' <span class="gold">+</span> ')}</div></div></div>`;
  }).join('')}</div>`;
}

function todayView(p) {
  const st = store.state, sessions = store.sessions, wk = weekInfo(p, st.week);
  const done = daysDoneInWeek(sessions, st.week);
  const day = (ui.dayPick && p.days.find(d => d.id === ui.dayPick)) || nextDay(p, sessions, st.week);
  const blocks = resolveDay(p, day, wk, st);
  const all = blocks.flatMap(b => b.items);
  const totalSets = all.reduce((a, i) => a + i.sets, 0);
  const draft = store.draft;
  const ci = store.checkins[today()];
  const bw = bodyweightSeries();
  const avg7 = avgBetween(bw, 7, 0);
  const weekMin = sessions.filter(s => s.week === st.week).reduce((a, s) => a + (num(s.minutes) || 0), 0);

  const resume = draft ? `<div class="card gold"><div class="row between"><div>
      <div class="eyebrow">In progress</div><h3>${h(p.days.find(d => d.id === draft.dayId)?.name)} · Week ${draft.week}</h3>
      <div class="muted small">${draft.pausedAt ? 'Paused' : 'Running'} · ${fmtClock(elapsedMs(draft))}</div></div>
      <button class="btn primary small" data-act="resume">Resume</button></div></div>` : '';

  return `
    <div class="eyebrow">Week ${st.week} of ${p.weeks.length} · ${h(wk.block)}</div>
    <h1 class="title">${h(day.name)}</h1>
    <p class="subtitle">${h(day.focus)}</p>
    ${resume}
    <div class="card ${draft ? '' : 'gold'}">
      <div class="row" style="gap:22px">
        <div class="stat"><div class="v num">${all.length}</div><div class="l">Exercises</div></div>
        <div class="stat"><div class="v num">${totalSets}</div><div class="l">Sets</div></div>
        <div class="stat"><div class="v num">${h(rpeFor({ kind: 'compound' }, wk) ?? '–')}</div><div class="l">RPE main</div></div>
      </div>
      ${wk.note ? `<div class="hint">${h(wk.note)}</div>` : ''}
      ${blocksPreview(blocks)}
      <div style="margin-top:14px">${draft ? '' : `<button class="btn primary" data-act="start" data-day="${day.id}">Start ${h(day.name)}</button>`}</div>
    </div>
    <div class="chips" style="margin-bottom:6px">
      ${p.days.map(d => `<button class="chip ${d.id === day.id ? 'on' : done.has(d.id) ? 'done' : ''}" data-act="pick-day" data-day="${d.id}">${done.has(d.id) ? '✓ ' : ''}${h(d.name)}</button>`).join('')}
    </div>

    ${checkinSection(p, ci)}

    <h2 class="section">This week</h2>
    <div class="card"><div class="row">
      <div class="stat"><div class="v num">${done.size}<span class="muted" style="font-size:16px"> / ${p.days.length}</span></div><div class="l">Sessions</div></div>
      <div class="stat"><div class="v num">${weekMin}</div><div class="l">Minutes</div></div>
      <div class="stat"><div class="v num">${fmt(avg7)}</div><div class="l">7-day avg ${h(p.units || 'lb')}</div></div>
    </div></div>
  `;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const lastCheckin = () => Object.keys(store.checkins).filter(d => store.checkins[d].saved).sort().pop() || null;
function periodStart(dow) { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() - dow + 7) % 7)); return isoDate(d); }
function checkinSection(p, ci) {
  const st = store.state;
  if (st.checkinDay === null || st.checkinDay === undefined) {
    return `<h2 class="section" id="checkin">Weekly check-in</h2><div class="card"><p class="muted small" style="margin-top:0">Pick the day you'll check in each week: your bodyweight and how the week felt.</p><button class="btn primary" data-act="ci-day-sheet">Choose check-in day</button></div>`;
  }
  const start = periodStart(st.checkinDay), last = lastCheckin();
  const doneThis = !!last && last >= start;
  const isDay = new Date().getDay() === st.checkinDay;
  const due = !doneThis && (!st.startedOn || start >= st.startedOn);
  if (isDay || due || ui.forceCheckin || ci?.saved) {
    const title = isDay || doneThis || ui.forceCheckin ? 'Weekly check-in' : `Check-in due <span class="muted small" style="font-weight:400">· ${DAYS[st.checkinDay]}</span>`;
    return `<h2 class="section" id="checkin">${title}</h2>${checkinCard(ci)}`;
  }
  const lc = last && store.checkins[last];
  return `<h2 class="section" id="checkin">Weekly check-in</h2><div class="card"><div class="row between"><div><div>Next: <span class="gold">${DAYS[st.checkinDay]}</span></div>
    <div class="muted small">${last ? `Last: ${fmtDate(last)}${num(lc.bw) !== null ? ` · ${fmt(num(lc.bw))} ${h(p.units || 'lb')}` : ''}` : 'No check-ins yet'}</div></div>
    <button class="link-btn" data-act="ci-now">Check in now</button></div></div>`;
}
function checkinDaySheet(first) {
  const cur = store.state.checkinDay;
  openSheet(`<h3>Weekly check-in day</h3><p class="muted">${first ? 'Pick the day you\'ll check in each week. You can also check in on any other day from the More tab.' : 'Change the day you check in each week.'}</p>
    <div class="chips" style="flex-wrap:wrap">${DAYS.map((d, i) => `<button class="chip ${cur === i ? 'on' : ''}" data-act="ci-day" data-v="${i}">${d}</button>`).join('')}</div>`);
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
      ${low >= 2 ? '<div class="hint">A tough week. Keep loads steady and aim for the low end of the RPE target.</div>' : ''}
    </div>`;
  }
  const c = ci || {};
  return `<div class="card stack">
    <label class="field"><span>Bodyweight (${h(store.program.units || 'lb')})</span>
      <input class="input num" type="number" inputmode="decimal" step="0.1" id="ci-bw" value="${h(c.bw ?? '')}" placeholder="e.g. 229.4"></label>
    ${RATINGS.map(([k, l]) => `<div><div class="row between small"><span>${l}</span><span class="muted">past week · 1 poor, 5 great</span></div>
      <div class="chips" style="margin-top:6px">${[1, 2, 3, 4, 5].map(n => `<button class="chip sm ${c[k] === n ? 'on' : ''}" data-act="rate" data-k="${k}" data-v="${n}">${n}</button>`).join('')}</div></div>`).join('')}
    <button class="btn primary" data-act="save-checkin">Save check-in</button>
  </div>`;
}

// ---------- Session: setup ----------
function newEntry(it, sessionId) {
  const last = lastEntry(store.sessions, it.id, sessionId);
  const lastMain = last ? last.entry.sets.filter(isMain) : [];
  const rows = [];
  const tgt = pctTarget(store.program, it, store.sessions);
  const work = tgt?.w ?? num(lastMain[0]?.w);
  (it.warmup || []).forEach((wu, j) => rows.push({ t: 'warm', n: 0, j: j + 1, pct: wu.pct, w: '', r: '', rpe: '', done: false, pw: work ? String(roundTo(work * wu.pct / 100, store.program.units === 'kg' ? 2.5 : 5)) : '', pr: String(wu.reps ?? '') }));
  for (let k = 0; k < it.sets; k++) {
    const ls = lastMain[k] || lastMain[lastMain.length - 1];
    rows.push({ t: 'set', n: k + 1, w: '', r: '', rpe: '', done: false, pw: tgt?.w != null ? String(tgt.w) : ls?.w ?? '', pr: ls?.r ?? '' });
  }
  const tq = it.technique;
  if (tq && it.sets) {
    for (let j = 0; j < (tq.drops || tq.extra || 1); j++) rows.push({ t: tq.type, n: it.sets, j: j + 1, w: '', r: '', rpe: '', done: false, pw: '', pr: '' });
  }
  return { sets: rows, pain: {} };
}

function startSession(dayId) {
  const p = store.program, st = store.state, wk = weekInfo(p, st.week);
  const day = p.days.find(d => d.id === dayId);
  const id = uid();
  const items = {}, entries = {};
  const blocks = resolveDay(p, day, wk, st).map(b => {
    const ids = [];
    for (const it of b.items) {
      if (items[it.id]) continue;
      items[it.id] = it; entries[it.id] = newEntry(it, id); ids.push(it.id);
    }
    return { title: b.title, format: b.format, rest: b.rest, notes: b.notes, ids };
  }).filter(b => b.ids.length);
  store.draft = { v: 2, id, dayId, week: st.week, startedAt: Date.now(), pausedMs: 0, pausedAt: null, blocks, items, entries, warmup: {}, cool: {}, warmOpen: true, coolOpen: false };
  ui.tab = 'session';
  ui.dayPick = null;
  render();
  window.scrollTo(0, 0);
}

// Drafts saved by the previous version of the app (flat item list, RIR).
function migrateDraft() {
  const d = store.draft;
  if (!d || d.v === 2) return;
  const items = {}, blocks = [];
  for (const it of d.items || []) {
    items[it.id] = { ...it, slot: it.id, rpe: it.rir ? toRpe(it.rir) : null };
    blocks.push({ title: it.isRehab ? 'Rehab' : cap(it.kind), format: 'straight', rest: null, notes: '', ids: [it.id] });
  }
  for (const e of Object.values(d.entries || {})) {
    e.sets = e.sets.map((s, k) => ({ ...s, t: 'set', n: k + 1, rpe: rpeOf(s) }));
  }
  store.draft = { ...d, v: 2, items, blocks, pausedMs: 0, pausedAt: null, cool: {}, warmOpen: true, coolOpen: false };
}

// ---------- Session: view ----------
function sessionCounts(d) {
  let done = 0, total = 0;
  for (const e of Object.values(d.entries)) for (const s of e.sets) if (isMain(s)) { total++; if (s.done) done++; }
  return { done, total };
}

function sessionView(p, d) {
  const day = p.days.find(x => x.id === d.dayId);
  const { done, total } = sessionCounts(d);
  const warm = dayWarmup(p, day).map(w => ({ k: w.phase, t: w.drill, dose: w.dose }));
  const cool = (p.stretching || []).map(w => ({ k: w.area, t: w.drill, dose: w.dose }));
  return `
    <div class="topbar">
      <button class="link-btn" data-act="cancel-session" style="color:var(--muted)">Cancel</button>
      <button class="clock-btn ${d.pausedAt ? 'paused' : ''}" data-act="pause" aria-label="Pause or resume the session timer">
        <span class="ct">${h(day?.name)} · W${d.week}</span>
        <span class="clock"><span id="clock">${fmtClock(elapsedMs(d))}</span> <span class="pi">${d.pausedAt ? ICON.play : ICON.pause}</span></span>
      </button>
      <button class="link-btn" data-act="finish-sheet">Finish</button>
    </div>
    <div class="row between" style="margin-bottom:6px">
      <p class="subtitle" style="margin:0">${h(day?.focus)}</p>
      <button class="link-btn small" data-act="reorder">Reorder</button>
    </div>
    <div class="row between small muted" style="margin-bottom:6px"><span id="sess-count">${done} / ${total} sets</span>${d.pausedAt ? '<span class="gold">Timer paused</span>' : ''}</div>
    <div class="bar" style="margin:0 0 16px"><div id="sess-bar" style="width:${total ? (done / total) * 100 : 0}%"></div></div>
    ${warm.length ? checkFold('warm', 'Warm-up', warm, d.warmup || {}, d.warmOpen !== false) : ''}
    ${d.blocks.map((b, bi) => blockView(p, d, b, bi)).join('')}
    ${cool.length ? checkFold('cool', 'Cool-down stretches', cool, d.cool || {}, !!d.coolOpen) : ''}
    <button class="btn primary" data-act="finish-sheet" style="margin-top:8px">Finish session</button>
    <div style="height:90px"></div>`;
}

const dayWarmup = (p, day) => (day?.warmup?.length ? day.warmup : p.warmup) || [];

function checkFold(key, title, list, state, open) {
  const n = list.filter((_, i) => state[i]).length;
  return `<details class="fold" data-fold="${key}" ${open ? 'open' : ''}>
    <summary><span>${title} <span class="muted small" id="${key}-count">${n}/${list.length}</span></span></summary>
    <div class="fold-body">${list.map((w, i) => `<div class="check-item ${state[i] ? 'on' : ''}" data-act="check" data-list="${key}" data-i="${i}">
      <div class="box">${state[i] ? ICON.check : ''}</div><div class="txt"><span class="muted small">${h(w.k)}</span><br>${h(w.t)}</div><div class="dose">${h(w.dose)}</div></div>`).join('')}
    </div></details>`;
}

function blockView(p, d, b, bi) {
  const multi = b.ids.length > 1;
  const fl = formatLabel(b.format, b.ids.length);
  const restTxt = b.rest ? `Rest ${fmtSecs(b.rest)}${multi ? ' per round' : ''}` : '';
  return `<section class="block ${multi ? 'multi' : ''}">
    <div class="block-head"><span class="bl">${L(bi)}</span><span class="bt">${h(b.title)}</span>${fl ? `<span class="tag gold">${fl}</span>` : ''}
      <span class="muted small" style="margin-left:auto">${restTxt}</span></div>
    ${b.notes ? `<div class="block-note">${h(b.notes)}</div>` : ''}
    <div class="block-body">${b.ids.map((id, ii) => exerciseCard(p, d, d.items[id], multi ? `${L(bi)}${ii + 1}` : L(bi))).join('')}</div>
  </section>`;
}

function exerciseCard(p, d, it, label) {
  const e = d.entries[it.id];
  const last = lastEntry(store.sessions, it.id, d.id);
  const [, hi] = repRange(it.reps);
  const load = it.track === 'load';
  const unitLbl = it.track === 'time' ? 'Sec' : 'Reps';
  const tgt = pctTarget(p, it, store.sessions);
  const target = `${it.sets} × ${h(it.reps)}${it.rpe ? ` · RPE ${h(it.rpe)}` : ''}${tgt ? ` · ${h(it.pct)}% ${tgt.w != null ? `≈ ${fmt(tgt.w)} ${h(p.units || 'lb')}` : '1RM'}` : ''}${it.tempo ? ` · tempo ${h(it.tempo)}` : ''}`;

  let hints = '';
  if (last) {
    const lp = last.entry.pain || {};
    const maxPain = Math.max(0, ...Object.values(lp).map(Number));
    const doneSets = last.entry.sets.filter(s => s.done && isMain(s));
    hints += `<div class="ex-note">Last · ${fmtDate(last.session.date)}: ${doneSets.map(s => (load ? `${fmt(num(s.w))}×${s.r}` : `${s.r}`) + (rpeOf(s) ? ` @${rpeOf(s)}` : '')).join(', ')}</div>`;
    if (maxPain >= 4) hints += `<div class="hint">Pain was ${maxPain}/10 last time. Hold the load or shorten the range.</div>`;
    else if (load && hi && doneSets.length >= it.sets && doneSets.every(s => num(s.r) >= hi)) hints += `<div class="hint">Top of the range last time: add 2.5–5% today.</div>`;
  }

  const rehab = it.isRehab ? (() => {
    const blk = p.rehab.find(r => r.id === it.rehabId);
    return `<div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap"><span class="muted small" style="margin-right:4px">Phase</span>
      ${blk.phases.map(ph => `<button class="chip sm ${ph.phase === it.phase.phase ? 'on' : ''}" data-act="rehab-phase-session" data-r="${blk.id}" data-ph="${ph.phase}">${ph.phase}</button>`).join('')}
      <span class="muted small">${h(it.phase.name)} · ${h(it.phase.dose)}</span></div>`;
  })() : '';

  const rows = e.sets.map((s, k) => setRow(it, e, s, k, load, hi)).join('');

  const painKeys = (it.pain || []).map(k => p.painKeys?.find(x => x.key === k) || { key: k, label: k });
  const pain = painKeys.length ? `<div class="pain"><div class="small muted" style="letter-spacing:.06em;text-transform:uppercase;font-size:11px">Pain 0–10</div>
    ${painKeys.map(pk => `<div class="pain-row"><span class="muted">${h(pk.label)}</span>
      <input type="range" min="0" max="10" step="1" value="${e.pain[pk.key] ?? 0}" data-bind="pain" data-ex="${h(it.id)}" data-pk="${pk.key}">
      <span class="val" id="pv-${h(it.id)}-${pk.key}">${e.pain[pk.key] ?? 0}</span></div>`).join('')}
    <div id="ph-${h(it.id)}">${painHint(it, e.pain)}</div></div>` : '';

  return `<div class="card ex-card">
    <div class="ex-head">
      <div class="row" style="gap:10px;align-items:flex-start">${label.length > 1 ? `<span class="xl">${label}</span>` : ''}
        <div><div class="ex-name">${h(it.name)}${it.priority && weekInfo(p, d.week).sets === 'plus' ? ' <span class="gold">★</span>' : ''}</div>
        ${it.alt ? `<div class="ex-alt">${h(it.alt)}</div>` : ''}
        ${it.swappedFrom ? `<div class="ex-alt gold">Swapped from ${h(it.swappedFrom)}</div>` : ''}</div></div>
      ${it.isRehab ? '<span class="tag gold">Rehab</span>' : `<button class="icon-btn" data-act="swap" data-id="${h(it.id)}" aria-label="Swap exercise">${ICON.swap}</button>`}
    </div>
    <div class="ex-target">${target}${it.technique ? ` · <span class="tech">${h(techLabel(it.technique))}</span>` : ''}</div>
    ${it.weekNote ? `<div class="ex-note gold">${h(it.weekNote)}</div>` : ''}
    ${it.notes ? `<div class="ex-note"><span class="gold">Coach:</span> ${h(it.notes)}</div>` : ''}
    ${tgt && tgt.w == null ? `<div class="ex-note faint">Log a set and the app will work out ${h(it.pct)}% for you.</div>` : ''}
    ${rehab}${hints}
    <div class="sets">
      <div class="set-row head ${load ? '' : 'no-load'}"><div>Set</div>${load ? `<div>${h(p.units || 'lb')}</div>` : ''}<div>${unitLbl}</div><div>RPE</div><div></div></div>
      ${rows}
    </div>
    ${pain}
  </div>`;
}

function subWeightHint(e, k) {
  const prev = e.sets[k - 1], s = e.sets[k];
  if (s.t === 'warm') return s.pw;
  const w = num(prev?.w) ?? num(prev?.pw);
  if (w === null) return '';
  return String(s.t === 'drop' ? roundTo(w * 0.8, 2.5) : w);
}

function setRow(it, e, s, k, load, hi) {
  const sub = !isMain(s);
  const prevMain = k > 0 && isMain(e.sets[k - 1]) ? e.sets[k - 1].w : '';
  const wPh = sub ? subWeightHint(e, k) : (s.pw !== '' ? s.pw : prevMain);
  const idx = sub ? `<span class="sub-l">${s.t === 'warm' ? 'W' : s.t === 'drop' ? 'D' : s.t === 'myo' ? 'M' : 'RP'}${s.j}</span>` : s.n;
  const ex = h(it.id);
  return `<div class="set-row ${load ? '' : 'no-load'} ${s.done ? 'done' : ''} ${sub ? 'sub' : ''}" id="row-${ex}-${k}">
    <div class="idx">${idx}</div>
    ${load ? `<input class="input" type="number" inputmode="decimal" step="0.5" data-bind="w" data-ex="${ex}" data-k="${k}" value="${h(s.w)}" placeholder="${h(wPh)}">` : ''}
    <input class="input" type="number" inputmode="numeric" data-bind="r" data-ex="${ex}" data-k="${k}" value="${h(s.r)}" placeholder="${h(s.t === 'warm' ? s.pr : sub ? '' : (s.pr || hi || ''))}">
    <select class="input" data-bind="rpe" data-ex="${ex}" data-k="${k}">
      <option value="">RPE</option>${RPE_OPTS.map(n => `<option value="${n}" ${String(s.rpe) === n ? 'selected' : ''}>${n}</option>`).join('')}
    </select>
    <button class="check ${s.done ? 'on' : ''}" data-act="set-done" data-ex="${ex}" data-k="${k}" aria-label="Set ${k + 1} done">${ICON.check}</button>
  </div>`;
}

function painHint(it, painObj) {
  const max = Math.max(0, ...Object.values(painObj || {}).map(Number));
  if (max > 5) return `<div class="hint stop">Stop this exercise today${it.swap ? `. Coach's swap: ${h(it.swap)}` : ''}. Tap ⇄ to pick a pain-free alternative, and log it for your coach.</div>`;
  if (max >= 4) return `<div class="hint">Pain 4–5: hold or cut the load 10–20%, shorten the range or slow the tempo.</div>`;
  return '';
}

function tickClock() {
  clearInterval(tickClock.t);
  const upd = () => {
    const d = store.draft, el = document.getElementById('clock');
    if (!d || !el) return clearInterval(tickClock.t);
    el.textContent = fmtClock(elapsedMs(d));
  };
  upd();
  tickClock.t = setInterval(upd, 1000);
}

function refreshCounts() {
  const d = store.draft; if (!d) return;
  const { done, total } = sessionCounts(d);
  const c = document.getElementById('sess-count'), b = document.getElementById('sess-bar');
  if (c) c.textContent = `${done} / ${total} sets`;
  if (b) b.style.width = `${total ? (done / total) * 100 : 0}%`;
}

function paintRow(ex, k, done) {
  const row = document.getElementById(`row-${ex}-${k}`);
  if (!row) return;
  row.classList.toggle('done', done);
  row.querySelector('.check')?.classList.toggle('on', done);
  const d = store.draft, e = d?.entries[ex];
  const next = e?.sets[k + 1];
  const inp = next && document.querySelector(`#row-${ex}-${k + 1} input[data-bind="w"]`);
  if (inp && !isMain(next)) inp.placeholder = subWeightHint(e, k + 1);
  else if (inp && next.pw === '' && isMain(e.sets[k])) inp.placeholder = e.sets[k].w;
}

// ---------- Rest logic ----------
function defaultRest(it) {
  const st = store.state;
  return it.kind === 'compound' ? st.restCompound : it.kind === 'isolation' ? st.restIsolation : 60;
}

/** What happens after a set is completed: a rest, or straight on to the next exercise or drop. */
function restAfter(d, id, k) {
  const it = d.items[id], rows = d.entries[id].sets, row = rows[k];
  const nx = rows[k + 1];
  if (row.t === 'warm') return { secs: nx?.t === 'warm' ? 45 : 90, msg: nx?.t === 'warm' ? '' : 'Warm-up done. Working sets next' };
  if (nx && (nx.t === 'drop' || nx.t === 'restpause' || nx.t === 'myo') && !nx.done) {
    if (nx.t === 'restpause') return { secs: 15, msg: 'Rest-pause: 15 s, then go again' };
    if (nx.t === 'myo') return { secs: 15, msg: 'Myo-reps: 3–5 deep breaths, then 3–5 reps' };
    return { secs: 0, msg: 'Drop set: cut the weight about 20% and go' };
  }
  const bi = d.blocks.findIndex(b => b.ids.includes(id)), b = d.blocks[bi];
  if (b && b.ids.length > 1) {
    const pos = b.ids.indexOf(id);
    for (let j = pos + 1; j < b.ids.length; j++) {
      const r2 = d.entries[b.ids[j]].sets.find(s => isMain(s) && s.n === row.n);
      if (r2 && !r2.done) return { secs: 0, msg: `Next: ${L(bi)}${j + 1} · ${d.items[b.ids[j]].name}` };
    }
  }
  return { secs: (b && b.ids.length === 1 && it.rest) || b?.rest || it.rest || defaultRest(it) };
}

function afterSetDone(d, id, k) {
  const r = restAfter(d, id, k);
  if (r.msg) toast(r.msg);
  if (r.secs > 0) startRest(r.secs);
  else stopRest();
}

// ---------- Rest timer ----------
const rest = { end: 0, total: 0, t: null, goT: null };
function startRest(secs) {
  clearTimeout(rest.goT);
  rest.total = secs;
  rest.end = Date.now() + secs * 1000;
  document.getElementById('rest-pill')?.remove();
  scheduleChime();
  clearInterval(rest.t);
  rest.t = setInterval(tickRest, 250);
  tickRest();
}
function adjustRest(delta) {
  if (!rest.end) return;
  rest.end = Math.max(Date.now() + 1000, rest.end + delta * 1000);
  rest.total = Math.max(1, rest.total + delta);
  scheduleChime();
  tickRest();
}
function stopRest() {
  rest.end = 0;
  cancelChime();
  clearInterval(rest.t); clearTimeout(rest.goT);
  document.getElementById('rest-pill')?.remove();
}
function tickRest() {
  if (!rest.end) return;
  const leftMs = rest.end - Date.now();
  if (leftMs <= 0) return restDone();
  let pill = document.getElementById('rest-pill');
  if (!pill) {
    pill = document.createElement('div');
    pill.id = 'rest-pill'; pill.className = 'rest-pill';
    pill.innerHTML = `<button class="rp-b" data-act="rest-adj" data-d="-15">−15</button>
      <div class="rt"><span class="lbl">Rest</span><span class="num" id="rest-left"></span></div>
      <button class="rp-b" data-act="rest-adj" data-d="15">+15</button>
      <button class="rp-b x" data-act="rest-skip" aria-label="Skip rest">✕</button>
      <i class="rest-prog"><b id="rest-prog"></b></i>`;
    document.body.appendChild(pill);
  }
  const left = Math.ceil(leftMs / 1000);
  document.getElementById('rest-left').textContent = fmtSecs(left).replace(/s$/, ' s');
  document.getElementById('rest-prog').style.width = `${Math.max(0, Math.min(100, (1 - leftMs / (rest.total * 1000)) * 100))}%`;
}
function restDone() {
  clearInterval(rest.t);
  rest.end = 0;
  if (audio.nodes.length) audio.nodes = []; else chimeNow();
  navigator.vibrate?.([200, 100, 200]);
  let pill = document.getElementById('rest-pill');
  if (!pill) { pill = document.createElement('div'); pill.id = 'rest-pill'; document.body.appendChild(pill); }
  pill.className = 'rest-pill go';
  pill.innerHTML = `<button class="rp-go" data-act="rest-skip">Rest done · Go</button>`;
  clearTimeout(rest.goT);
  rest.goT = setTimeout(() => document.getElementById('rest-pill')?.remove(), 8000);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (rest.end) { if (audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {}); scheduleChime(); tickRest(); }
  if (ui.tab === 'session' && store.draft) keepAwake(true);
});

// ---------- Sheets ----------
function openSheet(html) {
  $overlay.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div><div class="sheet"><div class="grab"></div>${html}</div>`;
}
const closeSheet = () => { $overlay.innerHTML = ''; ui.swap = null; };

function finishSheet() {
  const d = store.draft;
  const secs = Math.round(elapsedMs(d) / 1000);
  const mins = Math.max(1, Math.round(secs / 60));
  const { done } = sessionCounts(d);
  openSheet(`<h3>Finish session</h3><p class="muted">${done} sets logged · session time <span class="gold num">${fmtClock(secs * 1000)}</span></p>
    <div class="stack">
      <div><div class="row between small"><span>Session effort (RPE)</span><span class="muted">1 easy · 10 max</span></div>
        <div class="chips" style="margin-top:8px">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button class="chip sm ${d.rpe === n ? 'on' : ''}" data-act="rpe" data-v="${n}">${n}</button>`).join('')}</div></div>
      <label class="field"><span>Duration (min)</span><input class="input num" id="fin-min" type="number" inputmode="numeric" value="${d.minutes ?? mins}" data-auto="${mins}"></label>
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
    </div>
    <div id="catalog"></div>`);
  loadCatalog();
}

// General programs the coach has published for everyone.
async function loadCatalog(target = 'catalog') {
  let list = [];
  try { const r = await fetch('programs/index.json', { cache: 'no-store' }); if (r.ok) list = await r.json(); } catch {}
  const el = document.getElementById(target);
  if (!el || !Array.isArray(list) || !list.length) return;
  el.innerHTML = target === 'catalog-tab' ? `<h2 class="section">From your coach's library</h2><div class="stack">` : `<h3 style="margin-top:22px">Programs from your coach</h3><div class="stack">${list.map(x => `<button class="btn ghost" style="justify-content:space-between;text-align:left" data-act="load-catalog" data-file="${h(x.file)}"><span>${h(x.title)}<br><span class="muted small">${h(x.subtitle || '')}</span></span></button>`).join('')}</div>`;
}

function sessionDetailSheet(id) {
  const s = store.sessions.find(x => x.id === id), p = store.program;
  if (!s) return;
  const day = p.days.find(d => d.id === s.dayId);
  openSheet(`<h3>${h(day?.name || s.dayId)} · Week ${s.week}</h3>
    <p class="muted">${fmtDate(s.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${s.seconds ? fmtClock(s.seconds * 1000) : `${s.minutes} min`} · RPE ${s.rpe ?? '–'}</p>
    ${s.items.map(it => {
      const e = s.entries[it.id]; if (!e) return '';
      const sets = e.sets.filter(x => x.done);
      if (!sets.length) return '';
      const pain = Object.entries(e.pain || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${v}/10`).join(', ');
      return `<div class="list-item" style="padding:10px 0"><div><div>${it.label ? `<span class="xl sm">${h(it.label)}</span> ` : ''}${h(it.name)}</div>
        ${it.swappedFrom ? `<div class="small gold">Swapped from ${h(it.swappedFrom)}${it.swapReason ? ` · ${h(it.swapReason)}` : ''}</div>` : ''}
        ${pain ? `<div class="small stop">Pain: ${h(pain)}</div>` : ''}</div>
        <div class="meta num" style="white-space:normal;text-align:right">${sets.map(x => (isMain(x) ? '' : '↳') + (x.w !== '' && x.w !== undefined ? `${fmt(num(x.w))}×${x.r}` : x.r) + (rpeOf(x) ? ` @${rpeOf(x)}` : '')).join('<br>')}</div></div>`;
    }).join('')}
    ${s.notes ? `<div class="hint" style="margin-top:12px">${h(s.notes)}</div>` : ''}
    <button class="btn ghost danger" style="margin-top:16px" data-act="delete-session" data-id="${s.id}">Delete session</button>`);
}

// ---------- Swap ----------
function originalItem(d, slot) {
  const p = store.program, day = p.days.find(x => x.id === d.dayId), wk = weekInfo(p, d.week);
  return resolveDay(p, day, wk, { ...store.state, swaps: {} }).flatMap(b => b.items).find(i => i.slot === slot);
}

async function openSwap(id) {
  const lib = await loadLibrary();
  if (!lib) return toast('The exercise library needs a connection the first time.');
  const it = store.draft.items[id];
  const orig = lib.byId[it.slot] || lib.byId[it.id];
  ui.swap = { id, q: '', muscle: (lib.byId[it.id] || orig)?.muscle || '', reason: '', keep: true };
  swapSheet();
}

function swapSheet() {
  const s = ui.swap, d = store.draft, it = d.items[s.id];
  const ex = LIB.byId[it.id];
  openSheet(`<h3>Swap exercise</h3>
    <p class="muted">${h(it.name)}${ex ? ` · ${h(ex.muscle)}` : ''} · ${it.sets} × ${h(it.reps)}</p>
    ${it.swap ? `<div class="hint" style="margin-bottom:10px">Coach's suggestion: ${h(it.swap)}</div>` : ''}
    ${it.swappedFrom ? `<button class="btn ghost" data-act="swap-restore" style="margin-bottom:10px">Back to ${h(it.swappedFrom)}</button>` : ''}
    <div class="small muted" style="margin:4px 0 6px">Why are you swapping?</div>
    <div class="chips" id="swap-reasons">${REASONS.map(r => `<button class="chip sm ${s.reason === r ? 'on' : ''}" data-act="swap-reason" data-v="${h(r)}">${h(r)}</button>`).join('')}</div>
    <label class="toggle-row"><input type="checkbox" id="swap-keep" ${s.keep ? 'checked' : ''}><span>Use this swap in future sessions too</span></label>
    <input class="input" id="swap-q" placeholder="Search exercises" autocomplete="off" value="${h(s.q)}">
    <div class="chips scroll" id="swap-muscles" style="margin:10px -18px 4px">${['', ...LIB.muscles].map(m => `<button class="chip sm ${s.muscle === m ? 'on' : ''}" data-act="swap-muscle" data-v="${h(m)}">${m ? h(m) : 'All'}</button>`).join('')}</div>
    <div id="swap-list">${swapList()}</div>
    <div class="divider"></div>
    <div class="small muted" style="margin-bottom:6px">Not in the list?</div>
    <div class="row"><input class="input" id="swap-custom" placeholder="Exercise name" autocomplete="off" style="flex:1"><button class="btn small primary" data-act="swap-custom">Use</button></div>`);
  document.querySelector('#swap-muscles .chip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function swapList() {
  const s = ui.swap, d = store.draft, it = d.items[s.id];
  const ref = LIB.byId[it.id] || LIB.byId[it.slot];
  const used = new Set(Object.keys(d.items));
  const q = s.q.trim().toLowerCase();
  const refTypes = new Set(ref?.type || []);
  let list = LIB.exercises.filter(e => !used.has(e.id) && e.id !== it.slot);
  if (s.muscle) list = list.filter(e => e.muscle === s.muscle);
  if (q) list = list.filter(e => `${e.name} ${e.muscle} ${e.equip}`.toLowerCase().includes(q));
  const score = e => (cautionsFor(e).length ? 4 : 0) + (e.type.some(t => refTypes.has(t)) ? 0 : 2) + (e.kind === (ref?.kind || it.kind) ? 0 : 1);
  list.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
  if (!list.length) return '<div class="empty">No matches. Try All, or add your own below.</div>';
  return `<div class="list" style="margin-top:6px">${list.slice(0, 80).map(e => libRow(e, 'swap-pick')).join('')}</div>`;
}

function libRow(e, act) {
  return `<button class="list-item list-btn" data-act="${act}" data-ex="${h(e.id)}">
    <div><div>${h(e.name)}</div><div class="muted small">${h(e.muscle)} · ${h(e.equip)} · ${e.type.map(typeLabel).join(', ')}</div></div>
  </button>`;
}

function replaceDraftItem(d, oldId, ni) {
  for (const b of d.blocks) b.ids = b.ids.map(x => (x === oldId ? ni.id : x));
  delete d.items[oldId]; delete d.entries[oldId];
  d.items[ni.id] = ni; d.entries[ni.id] = newEntry(ni, d.id);
}

function doSwap(ex, restoring = false) {
  const s = ui.swap, d = store.draft, old = d.items[s.id];
  if (d.entries[s.id].sets.some(x => x.done) && !confirm(`You've logged sets of ${old.name}. Swapping removes them. Continue?`)) return;
  const wk = weekInfo(store.program, d.week);
  let ni;
  if (restoring) ni = originalItem(d, old.slot) || old;
  else {
    const kind = ex.kind || old.kind;
    ni = { ...old, id: ex.id, name: ex.name, alt: '', notes: ex.cue || '', swap: '', kind, track: ex.track || old.track,
      rpe: rpeFor({ kind }, wk), swappedFrom: old.swappedFrom || old.name, swapReason: s.reason || '' };
  }
  replaceDraftItem(d, s.id, ni);
  store.draft = d;
  const key = slotKey(d.dayId, old.slot);
  if (s.keep) {
    const swaps = { ...(store.state.swaps || {}) };
    if (restoring) delete swaps[key];
    else swaps[key] = { id: ni.id, name: ni.name, kind: ni.kind, track: ni.track, reason: s.reason || '', date: today() };
    store.patchState({ swaps });
  }
  closeSheet();
  keepScroll(render);
  toast(restoring ? `Back to ${ni.name}` : `Swapped to ${ni.name}${s.keep ? ' (saved)' : ' (today only)'}`);
}

// ---------- Reorder ----------
function reorderSheet() {
  const d = store.draft;
  const arrows = (act, a, b, i, n) => `<button class="icon-btn" data-act="${act}" ${a} data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
    <button class="icon-btn" data-act="${act}" ${a} data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>`;
  openSheet(`<h3>Reorder</h3><p class="muted">Move whole blocks, or exercises inside a superset. Letters update as you go.</p>
    <div class="reorder">${d.blocks.map((b, bi) => {
      const fl = formatLabel(b.format, b.ids.length);
      return `<div class="ro-block">
        <div class="ro-row"><span class="bl">${L(bi)}</span>
          <div class="ro-t"><div>${h(b.title)}${fl ? ` <span class="muted small">· ${fl}</span>` : ''}</div>${b.ids.length === 1 ? `<div class="muted small">${h(d.items[b.ids[0]].name)}</div>` : ''}</div>
          ${arrows('ro-block', `data-b="${bi}"`, null, bi, d.blocks.length)}</div>
        ${b.ids.length > 1 ? b.ids.map((id, ii) => `<div class="ro-row sub"><span class="xl sm">${L(bi)}${ii + 1}</span>
          <div class="ro-t small">${h(d.items[id].name)}</div>${arrows('ro-item', `data-b="${bi}" data-i="${ii}"`, null, ii, b.ids.length)}</div>`).join('') : ''}
      </div>`;
    }).join('')}</div>
    <button class="btn primary" data-act="close-sheet" style="margin-top:14px">Done</button>`);
}
const move = (arr, i, dlt) => { const j = i + dlt; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };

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
      <div class="muted small">${setsTxt} · RPE ${h(rpeFor({ kind: 'compound' }, wk) ?? '–')} main / ${h(rpeFor({ kind: 'isolation' }, wk) ?? '–')} accessories</div>
      ${wk.note ? `<div class="hint">${h(wk.note)}</div>` : ''}
    </div>
    ${p.days.map(day => {
      const blocks = resolveDay(p, day, wk, st);
      return `<details class="fold"><summary><span>${h(day.name)} <span class="muted small" style="font-weight:400">· ${h(day.focus)}</span></span></summary>
      <div class="fold-body">${day.warmup?.length ? `<div class="pb"><div class="pb-head"><span>Warm-up</span></div><table class="simple">${day.warmup.map(w => `<tr><td><span class="muted small">${h(w.phase)}</span><br>${h(w.drill)}</td><td>${h(w.dose)}</td></tr>`).join('')}</table></div>` : ''}${blocks.map((b, bi) => {
        const fl = formatLabel(b.format, b.items.length), multi = b.items.length > 1;
        return `<div class="pb"><div class="pb-head"><span class="bl">${L(bi)}</span><span>${h(b.title)}</span>${fl ? `<span class="tag gold">${fl}</span>` : ''}
          ${b.rest ? `<span class="muted small" style="margin-left:auto">Rest ${fmtSecs(b.rest)}</span>` : ''}</div>
          <table class="simple">${b.items.map((it, ii) => `<tr><td>${multi ? `<span class="xl sm">${L(bi)}${ii + 1}</span> ` : ''}${h(it.name)}${it.priority && wk.sets === 'plus' ? ' <span class="gold">★</span>' : ''}
            ${it.swappedFrom ? `<div class="small gold">Swapped from ${h(it.swappedFrom)} · <button class="link-btn small" data-act="unswap" data-key="${h(slotKey(day.id, it.slot))}">Restore</button></div>` : ''}
            ${it.notes ? `<div class="muted small">${h(it.notes)}</div>` : ''}
            ${it.technique ? `<div class="small gold">${h(cap(techLabel(it.technique)))}</div>` : ''}</td>
           <td class="num">${it.sets} × ${h(it.reps)}${it.rpe ? `<br><span class="small">RPE ${h(it.rpe)}</span>` : ''}</td></tr>`).join('')}</table></div>`;
      }).join('')}</div></details>`;
    }).join('')}

    ${p.rehab?.length ? '<h2 class="section">Rehab</h2>' : ''}
    ${(p.rehab || []).map(r => {
      const cur = st.rehabPhase[r.id] || 1;
      return `<details class="fold"><summary><span>${h(r.title)} <span class="muted small" style="font-weight:400">· phase ${cur}</span></span></summary><div class="fold-body">
        <div class="chips" style="margin-bottom:10px">${r.phases.map(ph => `<button class="chip sm ${ph.phase === cur ? 'on' : ''}" data-act="rehab-phase" data-r="${r.id}" data-ph="${ph.phase}">${ph.phase} · ${h(ph.name)}</button>`).join('')}</div>
        <table class="simple">${r.phases.map(ph => `<tr><td><span class="${ph.phase === cur ? 'gold' : ''}">${h(ph.exercise)}</span><div class="muted small">${h(ph.notes || '')}</div></td><td>${h(ph.dose)}<br><span class="small">wk ${h(ph.weeks)}</span></td></tr>`).join('')}</table>
        <div class="hint">${h(r.gate)}</div></div></details>`;
    }).join('')}

    <h2 class="section">Warm-up & mobility</h2>
    <details class="fold"><summary>${p.days.some(d => d.warmup?.length) ? 'General warm-up (days without their own)' : 'Warm-up (5–10 min)'}</summary><div class="fold-body"><table class="simple">
      ${(p.warmup || []).map(w => `<tr><td><span class="muted small">${h(w.phase)}</span><br>${h(w.drill)}</td><td>${h(w.dose)}</td></tr>`).join('')}</table></div></details>
    <details class="fold"><summary>Stretching (after training)</summary><div class="fold-body"><table class="simple">
      ${(p.stretching || []).map(w => `<tr><td><span class="muted small">${h(w.area)}</span><br>${h(w.drill)}</td><td>${h(w.dose)}</td></tr>`).join('')}</table></div></details>

    <h2 class="section">Guidelines</h2>
    ${(p.guide || []).map(g => `<details class="fold"><summary>${h(g.title)}</summary><div class="fold-body">
      ${g.items.map(x => `<div class="check-item"><div class="txt">${h(x)}</div></div>`).join('')}</div></details>`).join('')}
  `;
}

// ---------- Library ----------
function libraryView() {
  if (!LIB) {
    loadLibrary().then(() => { if (ui.tab === 'library') render(); });
    return '<div class="eyebrow">Library</div><h1 class="title">Exercises</h1><div class="empty">Loading…</div>';
  }
  const f = ui.lib;
  return `
    <div class="eyebrow">Library</div>
    <h1 class="title">Exercises</h1>
    <p class="subtitle">${LIB.exercises.length} exercises by type and main muscle. ⚠ marks ones that load an area your program protects.</p>
    <input class="input" id="lib-q" placeholder="Search" autocomplete="off" value="${h(f.q)}">
    <div class="chips scroll" style="margin-top:12px">${[{ key: '', label: 'All types' }, ...LIB.types].map(t => `<button class="chip sm ${f.type === t.key ? 'on' : ''}" data-act="lib-type" data-v="${t.key}">${h(t.label)}</button>`).join('')}</div>
    <div class="chips scroll" style="margin-top:8px">${['', ...LIB.muscles].map(m => `<button class="chip sm ${f.muscle === m ? 'on' : ''}" data-act="lib-muscle" data-v="${h(m)}">${m ? h(m) : 'All muscles'}</button>`).join('')}</div>
    <div id="lib-list">${libList()}</div>`;
}

function libList() {
  const f = ui.lib, q = f.q.trim().toLowerCase();
  const list = LIB.exercises.filter(e => (!f.type || e.type.includes(f.type)) && (!f.muscle || e.muscle === f.muscle) &&
    (!q || `${e.name} ${e.muscle} ${e.equip}`.toLowerCase().includes(q)));
  if (!list.length) return '<div class="card empty" style="margin-top:14px">No exercises match.</div>';
  return LIB.muscles.map(m => {
    const g = list.filter(e => e.muscle === m).sort((a, b) => a.name.localeCompare(b.name));
    return g.length ? `<h2 class="section">${h(m)} <span style="font-weight:400">· ${g.length}</span></h2><div class="list">${g.map(e => libRow(e, 'lib-detail')).join('')}</div>` : '';
  }).join('');
}

function libDetailSheet(id) {
  const e = LIB.byId[id]; if (!e) return;
  const c = new Set(store.program?.cautions || []);
  const track = { load: 'Weight × reps', reps: 'Reps', time: 'Time' }[e.track] || e.track;
  openSheet(`<h3>${h(e.name)}</h3>
    <div class="chips" style="margin:8px 0 12px">${e.type.map(t => `<span class="tag gold">${h(typeLabel(t))}</span>`).join('')}</div>
    <table class="simple">
      <tr><td>Main muscle</td><td>${h(e.muscle)}</td></tr>
      <tr><td>Equipment</td><td>${h(e.equip)}</td></tr>
      <tr><td>Movement</td><td>${h(cap(e.kind))}</td></tr>
      <tr><td>Logged as</td><td>${h(track)}</td></tr>
    </table>
    ${e.cue ? `<div class="hint" style="margin-top:12px">${h(e.cue)}</div>` : ''}
    ${(e.flags || []).map(f => `<div class="hint ${c.has(f) ? 'stop' : ''}" style="background:${c.has(f) ? '' : 'var(--surface-2)'};color:${c.has(f) ? '' : 'var(--muted)'}">${c.has(f) ? '⚠ Caution for your program: ' : ''}${h(LIB.flags[f] || f)}</div>`).join('')}`);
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

  const mainDone = e => (e?.sets || []).filter(x => x.done && isMain(x));
  const exMap = new Map();
  for (const s of sessions) for (const it of s.items) {
    if (it.track === 'load' && mainDone(s.entries[it.id]).some(x => num(x.w))) exMap.set(it.id, it.name);
  }
  const exIds = [...exMap.keys()];
  const exSel = ui.progressEx && exMap.has(ui.progressEx) ? ui.progressEx : exIds[0];
  const exPts = exSel ? sessions.filter(s => mainDone(s.entries[exSel]).length).map(s => {
    const sets = mainDone(s.entries[exSel]);
    return {
      date: s.date, y: Math.max(...sets.map(x => e1rm(num(x.w), num(x.r)))),
      best: sets.slice().sort((a, b) => e1rm(num(b.w), num(b.r)) - e1rm(num(a.w), num(a.r)))[0],
    };
  }) : [];

  const painPts = key => sessions.map(s => ({ date: s.date, y: Math.max(0, ...Object.values(s.entries).map(e => Number(e.pain?.[key] ?? 0))) }));
  const hasPain = sessions.some(s => Object.values(s.entries).some(e => Object.keys(e.pain || {}).length));
  const waist = store.waist; const waistDates = Object.keys(waist).sort();
  const durLabel = s => (s.seconds ? fmtClock(s.seconds * 1000) : `${s.minutes} min`);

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
      ], { goal, height: 170 }) + '<div class="legend"><span><i class="dot"></i>Check-ins</span><span><i></i>Average</span></div>' : '<div class="empty">Log your weight in the weekly check-in to see your trend.</div>'}</div>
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
        <table class="simple" style="margin-top:8px">${exPts.slice(-5).reverse().map(x => `<tr><td>${fmtDate(x.date)}</td><td class="num">${fmt(num(x.best.w))} × ${x.best.r}${rpeOf(x.best) ? ` @${rpeOf(x.best)}` : ''} · e1RM ${fmt(x.y, 0)}</td></tr>`).join('')}</table>
        <div class="muted small" style="margin-top:8px">e1RM = estimated one-rep max from your best set (Epley). Drop sets are left out.</div>`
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
        <div class="meta num">${durLabel(s)} · RPE ${s.rpe ?? '–'}</div></button>`).join('')}</div>`
      : '<div class="card empty">No sessions yet.</div>'}
  `;
}

// ---------- More ----------
function moreView(p) {
  const st = store.state;
  const onOff = (k, v) => `<div class="chips"><button class="chip sm ${v ? 'on' : ''}" data-act="toggle-set" data-k="${k}" data-v="1">On</button><button class="chip sm ${!v ? 'on' : ''}" data-act="toggle-set" data-k="${k}" data-v="0">Off</button></div>`;
  const swaps = Object.entries(st.swaps || {});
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
      ${swaps.length ? `<div class="divider"></div><div class="small muted" style="margin-bottom:4px">Your saved swaps</div>
        ${swaps.map(([k, s]) => `<div class="row between small" style="padding:6px 0"><span>${h(p.days.find(d => d.id === k.split('/')[0])?.name || '')}: ${h(s.name)}${s.reason ? ` <span class="muted">· ${h(s.reason)}</span>` : ''}</span>
          <button class="link-btn small" data-act="unswap" data-key="${h(k)}">Restore</button></div>`).join('')}` : ''}
      <div class="divider"></div>
      <button class="btn ghost" data-act="tab" data-tab="programs">Manage programs</button>
    </div>

    <h2 class="section">Weekly check-in</h2>
    <div class="card stack">
      <div class="row between"><span>Check-in day</span><button class="link-btn" data-act="ci-day-sheet">${st.checkinDay === null || st.checkinDay === undefined ? 'Choose' : DAYS[st.checkinDay]}</button></div>
      <button class="btn ghost" data-act="ci-now">Check in now</button>
      <div class="muted small">You can check in on any day. Your coach sees it in the log you send.</div>
    </div>

    <h2 class="section">Rest timer</h2>
    <div class="card stack">
      ${[['restCompound', 'Main lifts', [90, 120, 150, 180]], ['restIsolation', 'Accessories', [45, 60, 75, 90]]].map(([k, l, opts]) =>
        `<div><div class="small muted">${l} <span class="faint">(when the coach hasn't set a rest)</span></div><div class="chips" style="margin-top:6px">${opts.map(o => `<button class="chip sm ${st[k] === o ? 'on' : ''}" data-act="rest-set" data-k="${k}" data-v="${o}">${fmtSecs(o)}</button>`).join('')}</div></div>`).join('')}
      <div class="divider"></div>
      <div class="row between"><span>Sound when rest ends</span>${onOff('restSound', st.restSound)}</div>
      <button class="btn ghost small" data-act="test-sound" style="width:100%">Test sound</button>
      <div class="row between"><span>Keep screen on in workouts</span>${onOff('keepAwake', st.keepAwake)}</div>
      <div class="muted small">The alert plays while Aurum is open on screen. iPhone pauses web apps in the background, so keep the screen on. If the ring switch is on silent, the sound may be muted.</div>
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
  if (cur && cur.id !== p.id && store.draft) { toast('Finish or cancel your workout first'); return false; }
  if (cur && cur.id !== p.id && !confirm(`Switch from “${cur.title}” to “${p.title}”? Your logs and progress in each program are kept.`)) return false;
  if (cur && cur.id !== p.id) switchState(cur.id, p.id);
  else if (!cur) store.patchState({ week: 1, rehabPhase: {}, swaps: {} });
  store.program = p;
  store.saveMyProgram(p);
  closeSheet();
  ui.tab = 'today';
  toast(`${p.title} loaded${source ? ` from ${source}` : ''}`);
  render();
  if (store.state.checkinDay === null || store.state.checkinDay === undefined) checkinDaySheet(true);
  return true;
}

// Each program keeps its own week, rehab phases and swaps.
function switchState(fromId, toId) {
  const st = store.state, by = { ...(st.byProgram || {}) };
  by[fromId] = { week: st.week, rehabPhase: st.rehabPhase, swaps: st.swaps };
  store.patchState({ byProgram: by, ...(by[toId] || { week: 1, rehabPhase: {}, swaps: {} }) });
}

// ---------- Programs ----------
function programsView(p) {
  const st = store.state;
  const others = Object.values(store.myPrograms).filter(x => x.id !== p.id);
  return `
    <div class="eyebrow">Programs</div>
    <h1 class="title">Your programs</h1>
    <p class="subtitle">Every program your coach has given you. Switch any time: each keeps its own week and swaps, and your log is kept.</p>
    <div class="card gold"><div class="row between"><div><div class="eyebrow">Active</div><h3>${h(p.title)}</h3>
      <div class="muted small">${h(p.subtitle || '')}${p.subtitle ? ' · ' : ''}Week ${st.week} of ${p.weeks.length}</div></div>
      <button class="btn small" data-act="tab" data-tab="program">View plan</button></div></div>
    ${others.length ? `<h2 class="section">On this phone</h2><div class="card" style="padding:0"><div class="list">${others.map(x => {
      const wk = st.byProgram?.[x.id]?.week;
      return `<div class="list-item"><div><div>${h(x.title)}</div><div class="muted small">${h(x.subtitle || '')}${wk ? `${x.subtitle ? ' · ' : ''}paused at week ${wk}` : ''}</div></div>
        <div class="row" style="gap:10px"><button class="btn small primary" data-act="switch-prog" data-id="${h(x.id)}">Switch</button><button class="link-btn small" data-act="remove-prog" data-id="${h(x.id)}">Remove</button></div></div>`;
    }).join('')}</div></div>` : ''}
    <div id="catalog-tab"></div>
    <h2 class="section">Add a program</h2>
    <div class="card stack"><button class="btn ghost" data-act="import-sheet">Paste a link from your coach</button></div>`;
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
  const autoSecs = Math.round(elapsedMs(d) / 1000);
  const minEl = document.getElementById('fin-min');
  const minutes = num(minEl?.value) ?? Math.max(1, Math.round(autoSecs / 60));
  const seconds = minEl && minEl.value === minEl.dataset.auto ? autoSecs : minutes * 60;
  const notes = document.getElementById('fin-notes')?.value || '';
  const entries = {};
  for (const [id, e] of Object.entries(d.entries)) {
    const sets = e.sets.filter(s => s.done).map(({ t, n, j, w, r, rpe, done }) => ({ t, n, j, w, r, rpe, done }));
    if (sets.length || Object.keys(e.pain).length) entries[id] = { sets, pain: e.pain };
  }
  if (!Object.keys(entries).length && !confirm('No sets were logged. Save anyway?')) return;
  const items = d.blocks.flatMap((b, bi) => b.ids.map((id, ii) => {
    const it = d.items[id];
    return { id, name: it.name, track: it.track, kind: it.kind, label: b.ids.length > 1 ? `${L(bi)}${ii + 1}` : L(bi), block: b.title, swappedFrom: it.swappedFrom, swapReason: it.swapReason };
  }));
  store.addSession({ id: d.id, date: isoDate(new Date(d.startedAt)), dayId: d.dayId, week: d.week, minutes, seconds, rpe: d.rpe ?? null, notes, items, entries });
  store.draft = null;
  stopRest();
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
  if (!el || el.disabled) return;
  const a = el.dataset.act;
  const p = store.program;
  switch (a) {
    case 'tab': ui.tab = el.dataset.tab; ui.programWeek = null; render(); window.scrollTo(0, 0); break;
    case 'pick-day': ui.dayPick = el.dataset.day; render(); break;
    case 'start': if (!store.draft) startSession(el.dataset.day); break;
    case 'resume': ui.tab = 'session'; render(); window.scrollTo(0, 0); break;
    case 'cancel-session':
      if (confirm('Discard this session? Logged sets will be lost.')) { store.draft = null; stopRest(); ui.tab = 'today'; render(); }
      break;
    case 'pause': {
      updateDraft(d => {
        if (d.pausedAt) { d.pausedMs = (d.pausedMs || 0) + (Date.now() - d.pausedAt); d.pausedAt = null; }
        else d.pausedAt = Date.now();
      });
      keepScroll(render);
      toast(store.draft.pausedAt ? 'Session timer paused' : 'Session timer running');
      break;
    }
    case 'check': {
      const { list, i } = el.dataset;
      let on = false;
      updateDraft(d => { const key = list === 'warm' ? 'warmup' : 'cool'; d[key] = d[key] || {}; d[key][i] = !d[key][i]; on = d[key][i]; });
      el.classList.toggle('on', on);
      el.querySelector('.box').innerHTML = on ? ICON.check : '';
      const d = store.draft, st = list === 'warm' ? d.warmup : d.cool;
      const total = (list === 'warm' ? dayWarmup(p, p.days.find(x => x.id === d.dayId)) : p.stretching).length;
      document.getElementById(`${list}-count`).textContent = `${Object.values(st).filter(Boolean).length}/${total}`;
      break;
    }
    case 'set-done': {
      const ex = el.dataset.ex, k = Number(el.dataset.k);
      if (ui.autoDone && ui.autoDone.key === `${ex}:${k}` && Date.now() - ui.autoDone.t < 800) break;
      let nowDone = false;
      updateDraft(d => {
        const e = d.entries[ex], s = e.sets[k], it = d.items[ex];
        s.done = !s.done; nowDone = s.done;
        if (s.done) {
          if (s.w === '' && it.track === 'load') s.w = isMain(s) ? (s.pw !== '' ? s.pw : (k > 0 && isMain(e.sets[k - 1]) ? e.sets[k - 1].w : '')) : subWeightHint(e, k);
          if (s.r === '' && isMain(s)) s.r = s.pr !== '' ? s.pr : String(repRange(it.reps)[1] ?? '');
          if (s.r === '' && s.t === 'warm') s.r = s.pr;
        }
      });
      keepScroll(render);
      if (nowDone) afterSetDone(store.draft, ex, k);
      break;
    }
    case 'rest-adj': adjustRest(Number(el.dataset.d)); break;
    case 'rest-skip': stopRest(); break;
    case 'swap': openSwap(el.dataset.id); break;
    case 'swap-reason': {
      ui.swap.reason = ui.swap.reason === el.dataset.v ? '' : el.dataset.v;
      document.querySelectorAll('#swap-reasons .chip').forEach(c => c.classList.toggle('on', c.dataset.v === ui.swap.reason));
      break;
    }
    case 'swap-muscle': {
      ui.swap.muscle = el.dataset.v;
      document.querySelectorAll('#swap-muscles .chip').forEach(c => c.classList.toggle('on', c.dataset.v === ui.swap.muscle));
      document.getElementById('swap-list').innerHTML = swapList();
      break;
    }
    case 'swap-pick': doSwap(LIB.byId[el.dataset.ex]); break;
    case 'swap-restore': doSwap(null, true); break;
    case 'swap-custom': {
      const name = document.getElementById('swap-custom').value.trim();
      if (!name) { toast('Type the exercise name first'); break; }
      const old = store.draft.items[ui.swap.id];
      const id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (store.draft.items[id]) { toast('That exercise is already in this session'); break; }
      doSwap({ id, name, kind: old.kind, track: old.track });
      break;
    }
    case 'unswap': {
      const swaps = { ...(store.state.swaps || {}) };
      delete swaps[el.dataset.key];
      store.patchState({ swaps });
      toast('Restored the coach’s exercise for future sessions');
      keepScroll(render);
      break;
    }
    case 'reorder': reorderSheet(); break;
    case 'ro-block': updateDraft(d => move(d.blocks, Number(el.dataset.b), Number(el.dataset.d))); render(); reorderSheet(); break;
    case 'ro-item': updateDraft(d => move(d.blocks[Number(el.dataset.b)].ids, Number(el.dataset.i), Number(el.dataset.d))); render(); reorderSheet(); break;
    case 'rehab-phase-session': {
      const { r, ph } = el.dataset;
      store.patchState({ rehabPhase: { ...store.state.rehabPhase, [r]: Number(ph) } });
      updateDraft(d => {
        const oldId = Object.keys(d.items).find(id => d.items[id].rehabId === r);
        if (!oldId) return;
        const ni = resolveItem(p, { rehab: r }, weekInfo(p, d.week), store.state);
        if (ni.id !== oldId) replaceDraftItem(d, oldId, ni);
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
    case 'close-sheet': closeSheet(); if (ui.tab === 'session') keepScroll(render); break;
    case 'rate': {
      const c = store.checkins[today()] || {};
      const bw = document.getElementById('ci-bw')?.value;
      store.setCheckin(today(), { [el.dataset.k]: Number(el.dataset.v), ...(bw !== undefined ? { bw: num(bw) } : {}), saved: !!c.saved });
      keepScroll(render); break;
    }
    case 'save-checkin': {
      const bw = num(document.getElementById('ci-bw')?.value);
      store.setCheckin(today(), { bw, saved: true });
      ui.editCheckin = false; ui.forceCheckin = false; toast('Check-in saved'); keepScroll(render); break;
    }
    case 'edit-checkin': ui.editCheckin = true; keepScroll(render); break;
    case 'ci-day': {
      const v = Number(el.dataset.v);
      store.patchState({ checkinDay: v, startedOn: store.state.startedOn || today() });
      closeSheet(); toast(`Weekly check-in: ${DAYS[v]}`); keepScroll(render); break;
    }
    case 'ci-day-sheet': checkinDaySheet(store.state.checkinDay === null || store.state.checkinDay === undefined); break;
    case 'ci-now':
      ui.forceCheckin = true; ui.tab = 'today'; render();
      document.getElementById('checkin')?.scrollIntoView({ block: 'start' }); break;
    case 'switch-prog': { const np = store.myPrograms[el.dataset.id]; if (np) await loadProgram(np, ''); break; }
    case 'remove-prog': {
      const x = store.myPrograms[el.dataset.id];
      if (x && confirm(`Remove “${x.title}” from this phone? Your logged sessions stay in your history.`)) {
        store.removeMyProgram(x.id);
        const by = { ...(store.state.byProgram || {}) }; delete by[x.id]; store.patchState({ byProgram: by });
        keepScroll(render);
      }
      break;
    }
    case 'prog-week': ui.programWeek = Number(el.dataset.w); keepScroll(render); break;
    case 'set-week': store.patchState({ week: Number(el.dataset.w) }); toast(`Week ${el.dataset.w} is now current`); keepScroll(render); break;
    case 'week-step': {
      const w = Math.min(p.weeks.length, Math.max(1, store.state.week + Number(el.dataset.d)));
      store.patchState({ week: w }); keepScroll(render); break;
    }
    case 'rehab-phase': store.patchState({ rehabPhase: { ...store.state.rehabPhase, [el.dataset.r]: Number(el.dataset.ph) } }); keepScroll(render); break;
    case 'rest-set': store.patchState({ [el.dataset.k]: Number(el.dataset.v) }); keepScroll(render); break;
    case 'toggle-set': store.patchState({ [el.dataset.k]: el.dataset.v === '1' }); keepScroll(render); break;
    case 'test-sound': { const was = store.state.restSound; if (!was) store.patchState({ restSound: true }); chimeNow(); if (!was) store.patchState({ restSound: false }); break; }
    case 'lib-type': ui.lib.type = el.dataset.v; keepScroll(render); break;
    case 'lib-muscle': ui.lib.muscle = el.dataset.v; keepScroll(render); break;
    case 'lib-detail': libDetailSheet(el.dataset.ex); break;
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
    case 'load-catalog': {
      const f = el.dataset.file;
      if (!/^[a-z0-9-]+\.json$/i.test(f)) break;
      try { await loadProgram(await (await fetch(`programs/${f}`, { cache: 'no-store' })).json(), 'library'); } catch { toast('Could not load that program'); }
      break;
    }
    case 'load-builtin':
      try { await loadProgram(await (await fetch(BUILT_IN, { cache: 'no-store' })).json()); } catch (err) { toast('Could not load the sample program'); }
      break;
    case 'export': exportData(); break;
    case 'reset':
      if (confirm('Erase the program and every log on this phone? This cannot be undone.')) { store.resetAll(); stopRest(); ui.tab = 'today'; render(); }
      break;
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'swap-q' && ui.swap) { ui.swap.q = el.value; document.getElementById('swap-list').innerHTML = swapList(); return; }
  if (el.id === 'lib-q') { ui.lib.q = el.value; document.getElementById('lib-list').innerHTML = libList(); return; }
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
    document.getElementById(`ph-${ex}`).innerHTML = painHint(d.items[ex], d.entries[ex].pain);
  }
});

document.addEventListener('change', async e => {
  const el = e.target;
  const bind = el.dataset.bind;
  // A set counts as done once its weight and reps (or just reps/time) are filled in.
  if ((bind === 'w' || bind === 'r') && store.draft) {
    const ex = el.dataset.ex, k = Number(el.dataset.k);
    const d = store.draft, it = d.items[ex], s = d.entries[ex]?.sets[k];
    if (!it || !s) return;
    s[bind] = el.value;
    const complete = it.track === 'load' ? s.w !== '' && s.r !== '' : s.r !== '';
    if (complete && !s.done) {
      s.done = true;
      store.draft = d;
      ui.autoDone = { key: `${ex}:${k}`, t: Date.now() };
      paintRow(ex, k, true);
      refreshCounts();
      afterSetDone(d, ex, k);
    }
    return;
  }
  if (el.id === 'swap-keep' && ui.swap) { ui.swap.keep = el.checked; return; }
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

// Remember whether the warm-up / cool-down panels are open ('toggle' doesn't bubble, so listen in capture).
document.addEventListener('toggle', e => {
  const key = e.target?.dataset?.fold;
  if (!key || !store.draft) return;
  updateDraft(d => { d[key === 'warm' ? 'warmOpen' : 'coolOpen'] = e.target.open; });
}, true);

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

// A client who already has the program keeps their history, but picks up the coach's new structure.
async function refreshBuiltIn() {
  const p = store.program;
  if (!p || p.schema >= 2 || !String(p.id).startsWith('rtt-4day-fb-v1')) return;
  try {
    const np = await (await fetch(BUILT_IN, { cache: 'no-store' })).json();
    if (np.schema >= 2) store.program = { ...np, id: p.id, client: p.client, coach: p.coach };
  } catch {}
}

async function boot() {
  migrateDraft();
  await refreshBuiltIn();
  if (store.program && !store.myPrograms[store.program.id]) store.saveMyProgram(store.program);
  await loadFromQuery();
  await loadFromHash();
  if (store.draft) ui.tab = 'session';
  render();
  loadLibrary();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
