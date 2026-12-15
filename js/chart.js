// Minimal SVG line chart. series: [{ points: [{x, y}], cls: 'line' | 'line alt' | 'none', dots, gold }]
export function lineChart(series, { height = 160, goal = null, yMin = null, yMax = null } = {}) {
  const W = 340, H = height, padL = 34, padR = 8, padT = 10, padB = 20;
  const all = series.flatMap(s => s.points);
  if (!all.length) return '';
  let lo = yMin ?? Math.min(...all.map(p => p.y)), hi = yMax ?? Math.max(...all.map(p => p.y));
  if (goal !== null && yMin === null) { lo = Math.min(lo, goal); }
  if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
  const span = hi - lo; if (yMin === null) lo -= span * 0.08; if (yMax === null) hi += span * 0.08;
  const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x));
  const sx = x => padL + (x1 === x0 ? (W - padL - padR) / 2 : ((x - x0) / (x1 - x0)) * (W - padL - padR));
  const sy = y => padT + (1 - (y - lo) / (hi - lo)) * (H - padT - padB);
  const r = n => Math.round(n * 10) / 10;
  const ticks = [lo, (lo + hi) / 2, hi];
  const date = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  ticks.forEach(t => {
    svg += `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${r(sy(t))}" y2="${r(sy(t))}"/>`;
    svg += `<text class="axis" x="${padL - 6}" y="${r(sy(t)) + 3}" text-anchor="end">${Math.round(t)}</text>`;
  });
  if (goal !== null && goal >= lo && goal <= hi) svg += `<line class="goal" x1="${padL}" x2="${W - padR}" y1="${r(sy(goal))}" y2="${r(sy(goal))}"/>`;
  svg += `<text class="axis" x="${padL}" y="${H - 4}">${date(x0)}</text><text class="axis" x="${W - padR}" y="${H - 4}" text-anchor="end">${date(x1)}</text>`;
  for (const s of series) {
    const pts = s.points.slice().sort((a, b) => a.x - b.x);
    if (s.cls !== 'none' && pts.length > 1) svg += `<polyline class="${s.cls}" points="${pts.map(p => `${r(sx(p.x))},${r(sy(p.y))}`).join(' ')}"/>`;
    if (s.dots) pts.forEach(p => { svg += `<circle class="dot ${s.gold ? 'gold' : ''}" cx="${r(sx(p.x))}" cy="${r(sy(p.y))}" r="2.6"/>`; });
  }
  return svg + '</svg>';
}
