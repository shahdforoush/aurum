// Local persistence and program helpers. All data stays on the device.

const K = {
  program: 'aurum.program',
  state: 'aurum.state',
  sessions: 'aurum.sessions',
  checkins: 'aurum.checkins',
  waist: 'aurum.waist',
  draft: 'aurum.draft',
};

const read = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const store = {
  get program() { return read(K.program, null); },
  set program(p) { write(K.program, p); },

  get state() {
    return { week: 1, rehabPhase: {}, restCompound: 150, restIsolation: 75, warmupDone: {}, ...read(K.state, {}) };
  },
  patchState(patch) { write(K.state, { ...this.state, ...patch }); },

  get sessions() { return read(K.sessions, []); },
  addSession(s) { const all = this.sessions; all.push(s); write(K.sessions, all); },
  deleteSession(id) { write(K.sessions, this.sessions.filter(s => s.id !== id)); },

  get checkins() { return read(K.checkins, {}); },
  setCheckin(date, data) { const c = this.checkins; c[date] = { ...(c[date] || {}), ...data }; write(K.checkins, c); },

  get waist() { return read(K.waist, {}); },
  setWaist(date, v) { const w = this.waist; if (v === null) delete w[date]; else w[date] = v; write(K.waist, w); },

  get draft() { return read(K.draft, null); },
  set draft(d) { d ? write(K.draft, d) : localStorage.removeItem(K.draft); },

  exportAll() {
    return {
      app: 'aurum', exportedAt: new Date().toISOString(),
      programId: this.program?.id, programTitle: this.program?.title,
      state: this.state, sessions: this.sessions, checkins: this.checkins, waist: this.waist,
    };
  },
  importAll(data) {
    if (!data || data.app !== 'aurum') throw new Error('Not an Aurum backup file.');
    if (data.state) write(K.state, data.state);
    if (data.sessions) write(K.sessions, data.sessions);
    if (data.checkins) write(K.checkins, data.checkins);
    if (data.waist) write(K.waist, data.waist);
  },
  resetAll() { Object.values(K).forEach(k => localStorage.removeItem(k)); },
};

// ---------- Dates ----------
export const today = () => isoDate(new Date());
export function isoDate(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export const parseDate = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const fmtDate = (s, opts = { month: 'short', day: 'numeric' }) => parseDate(s).toLocaleDateString(undefined, opts);

// ---------- Program helpers ----------
export function validateProgram(p) {
  if (!p || typeof p !== 'object') throw new Error('Program file is empty or unreadable.');
  if (!Array.isArray(p.days) || !p.days.length) throw new Error('Program has no training days.');
  if (!Array.isArray(p.weeks) || !p.weeks.length) throw new Error('Program has no week plan.');
  if (!p.title) throw new Error('Program has no title.');
  return p;
}

export const weekInfo = (p, w) => p.weeks.find(x => x.week === w) || p.weeks[p.weeks.length - 1];

export function setsFor(item, wk) {
  const base = item.sets || 3;
  switch (wk.sets) {
    case 'two': return Math.min(2, base);
    case 'half': return Math.max(1, Math.ceil(base / 2));
    case 'plus': return base + (item.priority ? 1 : 0);
    default: return base;
  }
}

export const rirFor = (item, wk) =>
  item.kind === 'compound' ? wk.rirCompound : item.kind === 'isolation' ? wk.rirIsolation : null;

/** Resolve a day item into a concrete exercise for the given week. */
export function resolveItem(p, item, wk, state) {
  if (item.rehab) {
    const block = p.rehab.find(r => r.id === item.rehab);
    if (!block) return null;
    const phaseN = state.rehabPhase[block.id] || 1;
    const ph = block.phases.find(x => x.phase === phaseN) || block.phases[0];
    return {
      id: `rehab-${block.id}-p${ph.phase}`, rehabId: block.id, isRehab: true,
      name: ph.exercise, alt: block.title, block, phase: ph,
      sets: wk.deload ? Math.max(1, Math.ceil(ph.sets / 2)) : ph.sets, reps: ph.reps, kind: 'rehab',
      track: ph.track, notes: ph.notes, pain: [block.painKey],
    };
  }
  return { ...item, sets: setsFor(item, wk), rir: rirFor(item, wk) };
}

/** Next day to train in the current week. */
export function nextDay(p, sessions, week) {
  const done = new Set(sessions.filter(s => s.week === week).map(s => s.dayId));
  return p.days.find(d => !done.has(d.id)) || p.days[0];
}

export const daysDoneInWeek = (sessions, week) => new Set(sessions.filter(s => s.week === week).map(s => s.dayId));

export function lastEntry(sessions, exId, beforeId) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const s = sessions[i];
    if (s.id === beforeId) continue;
    const e = s.entries?.[exId];
    if (e && e.sets?.some(x => x.done)) return { session: s, entry: e };
  }
  return null;
}

export const repRange = reps => {
  const m = String(reps).match(/(\d+)\s*[–-]\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  const n = String(reps).match(/\d+/);
  return n ? [Number(n[0]), Number(n[0])] : [null, null];
};

export const e1rm = (w, r) => (w > 0 && r > 0 ? w * (1 + Math.min(r, 15) / 30) : 0);

// ---------- Share-link encoding (program travels in the URL fragment, never sent to a server) ----------
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function streamBytes(stream) { return new Uint8Array(await new Response(stream).arrayBuffer()); }

export async function encodeProgram(p) {
  const json = new TextEncoder().encode(JSON.stringify(p));
  if ('CompressionStream' in window) {
    const z = await streamBytes(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw')));
    return 'z.' + b64url(z);
  }
  return 'j.' + b64url(json);
}

export async function decodeProgram(code) {
  // Pasted links can pick up spaces, line breaks or %-encoding; keep only base64url characters.
  code = String(code).trim();
  try { code = decodeURIComponent(code); } catch {}
  const start = code.search(/[zj]\./);
  if (start < 0) throw new Error('That doesn’t look like a program link.');
  const kind = code.slice(start, start + 2);
  const body = code.slice(start + 2).replace(/[^A-Za-z0-9_-]/g, '');
  let bytes;
  try { bytes = unb64url(body); } catch { throw new Error('That program link is damaged. Ask your coach to resend it.'); }
  if (kind === 'z.') bytes = await streamBytes(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
  else if (kind !== 'j.') throw new Error('Unrecognised program link.');
  return validateProgram(JSON.parse(new TextDecoder().decode(bytes)));
}
