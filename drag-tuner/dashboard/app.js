'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d = 0) => v == null ? '–' : v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d}).replace('-', '−').replace(/^−(0(\.0+)?)$/, '$1');
const signed = (v, d) => (v > 0 && num(v, d) !== num(0, d) ? '+' : '') + num(v, d);
const [RPM, MAP, TPS, LAMBDA, DS, MPH, OIL, FUEL, CLT, IAT, BATT] = Array(13).keys();
const IDLE = 0, RUN = 3, COAST = 4;
const STATE = ['Ready', 'Armed', 'Staged, on the trans brake', 'Running', 'Run over'];
const WHY = ['Following the plan', 'Lean', 'Rich', 'Wheelspin', 'Tire has grip', 'Boost below target', 'Boost above target', 'Sensor lost', 'Protecting the engine', 'Driver'];
const FAULT = {0: 'Lambda reading lost. Fuel trim is easing back to zero.', 1: 'Driveshaft reading lost. Slip control is off.', 2: 'Manifold pressure lost. Boost control and nitrous are off.', 3: 'Wheel speed lost. Distance is not available.', 4: 'Coolant is hot.', 5: 'Engine speed or throttle reading lost. The tuner has let go of everything.',
  8: 'Low oil pressure. Engine stop requested.', 9: 'Low fuel pressure. Engine stop requested.', 10: 'Too lean under load. Engine stop requested.', 11: 'Too much boost. Engine stop requested.', 12: 'Engine over-speed. Engine stop requested.'};

/* ---- the control core, compiled to WebAssembly ---- */
const bytes = Uint8Array.from(atob(WASM), c => c.charCodeAt(0));
function core() {
  const w = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const text = n => new TextDecoder().decode(new Uint8Array(w.memory.buffer, w.buf(), n));
  return {
    start: w.start, step: w.step, set: w.set,
    meta: () => JSON.parse(text(w.meta())), frame: s => JSON.parse(text(w.frame(s))),
    tune: () => JSON.parse(text(w.tune())), slip: () => JSON.parse(text(w.slip())), save: () => text(w.save()),
    load(s) {
      const b = new TextEncoder().encode(s);
      if (b.length >= w.buf_size() - 1) return 1;
      const m = new Uint8Array(w.memory.buffer, w.buf(), b.length + 1);
      m.set(b); m[b.length] = 0;
      return w.load();
    },
  };
}
const box = core(), ghost = core();
const meta = box.meta();
const pid = id => meta.params.findIndex(p => p.id === id), cid = id => meta.curves.findIndex(c => c.id === id);

/* ---- state ---- */
let live = null;            // null = demo car, else {ok, pin}
let hist = [], events = [], at = 0, follow = true, now = null, seq = 0;
let running = false, tune, view = 'run';

function take(f) {
  const was = now ? now.state : IDLE;
  if (f.seq < seq) seq = 0;
  if (f.state === RUN && was !== RUN) { hist = []; events = []; follow = true; }
  now = f;
  for (const e of f.events) if (e[0] > seq && (f.state >= RUN || e[2] > 0)) events.push(e);
  if (events.length > 400) events.splice(0, events.length - 400);
  seq = f.seq;
  if (f.state === RUN) { f.events = 0; hist.push(f); }
  if (follow) at = Math.max(0, hist.length - 1);
}
const shown = () => (now && now.state === RUN && follow) || !hist.length ? now : hist[at];

/* ---- demo car ---- */
const sceneNow = () => +$('scene').value, carNow = () => +$('car').value;
function rest() { box.start(carNow(), sceneNow(), 0); seq = 0; }
function finish() {
  running = false;
  slip = box.slip();
  learn = now.learn;
  rest();                   // disarmed again, so the tune can be edited
  $('go').textContent = 'Run it again';
  compare(); drawLearn(); lock();
}
let slip = null, learn = null, last = 0, owed = 0;
function simTick(n) {       // n steps of 5 ms
  for (; n > 0 && running; n -= 4) {
    box.step(4);
    take(box.frame(seq));
    if (now.state === COAST) finish();
  }
}
function run(instant) {
  rest(); now = null; hist = []; events = []; follow = true; running = true; last = performance.now(); owed = 0;
  lock();
  if (instant) { while (running) simTick(200); }
  else { simTick(400); requestAnimationFrame(loop); }
}
function loop(t) {
  if (!running) return;
  owed += Math.min(100, Math.max(0, t - last)); last = t;
  const n = Math.floor(owed / 20) * 4;
  owed -= n * 5;
  simTick(n);
  if (n) draw();
  if (running) requestAnimationFrame(loop);
}
function compare() {
  const names = ['Log only', 'Timed curves', 'Live correction'], res = names.map((_, m) => {
    ghost.start(carNow(), sceneNow(), 1);
    ghost.load(box.save()); ghost.set(-1, pid('MODE'), m);
    ghost.step(3600);
    return ghost.slip();
  });
  const top = Math.max(...res.map(r => r.s1320), 1), mode = +$('mode').value;
  $('bars').innerHTML = res.map((r, m) => `<div class="cmp"><span>${names[m]}</span><div>${r.s1320
    ? `<i class="${m === mode ? 'on' : ''}" style="width:${r.s1320 / top * (innerWidth < 600 ? 40 : 62)}%"></i><b>${num(r.s1320, 2)} s at ${num(r.mph1320)} mph</b>`
    : r.stopped ? '<b>Engine stopped to protect it</b>' : '<b>Did not finish in 15 s</b>'}</div></div>`).join('');
}

/* ---- drawing the run ---- */
const GAUGE = [
  [RPM, 'Engine', 'rpm', 0, 9000], [-1, 'Boost', 'psi', 1, 30, f => f.boostTarget], [LAMBDA, 'Lambda', 'λ', 3, [.6, 1.1], f => f.lambdaTarget],
  [DS, 'Driveshaft', 'rpm', 0, 9000, f => f.dsLimit], [FUEL, 'Fuel pressure', 'psi', 0, 100], [OIL, 'Oil pressure', 'psi', 0, 100]];
const get = (f, c) => c < 0 ? f.boost : f.ch[c];
function drawGauges(f) {
  $('gauges').innerHTML = GAUGE.map(([c, name, unit, d, r, tgt]) => {
    const v = get(f, c), [lo, hi] = Array.isArray(r) ? r : [0, r], pc = x => clamp((x - lo) / (hi - lo) * 100, 0, 100), t = tgt && tgt(f);
    return `<div class="g${v == null ? ' off' : ''}"><p>${name}</p><p><b>${v == null ? 'Lost' : num(v, d)}</b> ${v == null ? '' : unit}</p><div class="bar"><i style="width:${v == null ? 0 : pc(v)}%"></i>${t ? `<u style="left:${pc(t)}%"></u>` : ''}</div><p>${t ? (c === DS ? 'Limit ' : 'Target ') + num(t, d) : '&nbsp;'}</p></div>`;
  }).join('');
}
function drawActs(f) {
  const P = id => tune.param[pid(id)], add = P('FUEL_ADD_MAX') || 1, cut = P('FUEL_CUT_MAX') || 1, off = f.mode === 0;
  const span = add + cut, zero = cut / span * 100, w = Math.abs(f.fuel) / span * 100;
  const row = (name, val, left, width, note, mark) => `<div class="act"><span>${name}</span><div class="bar"><i style="left:${left}%;width:${width}%"></i>${mark == null ? '' : `<u style="left:${mark}%"></u>`}</div><b>${val}</b><small>${note}</small></div>`;
  const rm = P('RETARD_MAX') || 1;
  let h = row('Fuel', signed(f.fuel, 1) + '%', f.fuel < 0 ? zero - w : zero, w, off ? 'Log only: not touching it' : P('FUEL_EN') < .5 ? 'Turned off' : `Can remove ${num(cut)}% or add ${num(add)}%`, zero)
    + row('Timing', num(f.timing, 1) + '°', 0, clamp(-f.timing / rm * 100, 0, 100), off ? 'Log only: not touching it' : P('TIMING_EN') < .5 ? 'Turned off' : `Can pull up to ${num(rm)}°. Never adds timing`);
  if (P('BOOST_EN') > .5) h += row('Boost', num(f.duty) + '%', 0, clamp(f.duty, 0, 100), off ? 'Log only: the ECU runs the boost' : 'Solenoid duty');
  if (P('N2O_EN') > .5) h += row('Nitrous', num(f.n2o) + '%', 0, clamp(f.n2o, 0, 100), off ? 'Log only: nitrous stays off' : f.n2oArm ? 'Flowing' : 'Off until every condition is met');
  $('acts').innerHTML = h;
}
const ACT = ['', 'Fuel', 'Timing', 'Boost', 'Nitrous'], UNIT = ['', '%', '°', '%', '%'], DEC = [0, 1, 1, 0, 0];
let logKey = '';
function drawLog(t) {
  const key = events.length + ':' + (events[0] || [0])[0] + ':' + events.filter(e => e[1] <= t * 1000).length;
  if (key === logKey) return;
  logKey = key;
  $('log').innerHTML = events.map(e => {
    const later = e[1] > t * 1000 + 1 ? ' class="later"' : '', time = num(e[1] / 1000, 2) + ' s';
    if (e[2] === 0) return e[5] >= RUN ? `<tr${later}><td>${time}</td><td>${e[5] === RUN ? 'Launch' : 'Run over'}</td><td></td><td></td></tr>` : '';
    if (e[2] === 5) return `<tr${later}><td>${time}</td><td colspan="3"><b>${esc(FAULT[e[5]] || 'Fault')}</b></td></tr>`;
    const v = x => (e[2] === 1 ? signed : num)(x, DEC[e[2]]);
    return `<tr${later}><td>${time}</td><td>${ACT[e[2]] || ''}</td><td>${v(e[4])}${UNIT[e[2]]} to ${v(e[5])}${UNIT[e[2]]}</td><td>${WHY[e[3]] || ''}</td></tr>`;
  }).join('') || '<tr><td colspan="4">No adjustments yet.</td></tr>';
}
/* The track from above, with each correction drawn over the place it happened. */
function drawStrip() {
  const el = $('strip'), W = Math.max(300, el.clientWidth), track = tune.param[pid('TRACK_FT')], pad = W < 600 ? 58 : 76;
  const x = ft => pad + clamp(ft / track, 0, 1) * (W - pad - 34), cur = hist[at];
  const P = id => tune.param[pid(id)] > .5;
  const rows = [['Fuel', f => f.fuel, P('FUEL_EN') && Math.max(tune.param[pid('FUEL_ADD_MAX')], 1)], ['Timing', f => -f.timing, P('TIMING_EN') && Math.max(tune.param[pid('RETARD_MAX')], 1)],
    ['Boost', f => f.duty, P('BOOST_EN') && 100], ['Nitrous', f => f.n2o, P('N2O_EN') && 100]].filter(r => r[2]);
  const RH = 40, y0 = rows.length * RH + 8, H = y0 + 92, seen = hist.slice(0, at + 1);
  let s = '';
  rows.forEach(([name, val, max], i) => {
    const base = (i + 1) * RH, h = v => clamp(v / max, -.25, 1) * (RH - 8);
    const path = pts => pts.length < 2 ? '' : `M${x(pts[0].dist)} ${base}` + pts.map(f => `L${x(f.dist).toFixed(1)} ${(base - h(val(f))).toFixed(1)}`).join('') + `L${x(pts[pts.length - 1].dist)} ${base}Z`;
    s += `<text x="0" y="${base - 4}">${name}</text><path d="${path(hist)}" fill="#fff" opacity=".28"/><path d="${path(seen)}" fill="#fff"/><path d="M${pad} ${base}H${W - 34}" stroke="#fff" opacity=".5"/>`;
  });
  const marks = [0, 60, 330, 660, 1000, 1320].filter(m => m <= track && !(W < 600 && (m === 60 || m === 1000)));
  if (!marks.includes(track)) marks.push(track);
  s += `<rect x="${pad - 24}" y="${y0 + 8}" width="${W - pad + 24}" height="56" fill="#24272a"/><path d="M${pad - 24} ${y0 + 8}H${W}M${pad - 24} ${y0 + 64}H${W}" stroke="#fff" stroke-width="2"/>`
    + marks.map(m => `<path d="M${x(m)} ${y0 + 8}v56" stroke="#fff" opacity="${m && m !== track ? .35 : 1}" stroke-width="${m && m !== track ? 1 : 3}"/><text x="${x(m)}" y="${H - 8}" text-anchor="${m ? 'middle' : 'start'}">${m ? num(m) + ' ft' : 'Start'}</text>`).join('');
  if (!live && sceneNow() === 1) s += `<rect x="${x(25)}" y="${y0 + 10}" width="${x(260) - x(25)}" height="52" fill="#fff" opacity=".13"/>`;
  /* tire marks wherever the driveshaft was over its limit */
  let d = '';
  for (let i = 1; i < seen.length; i++) if (seen[i].dsLimit > 0 && seen[i].ch[DS] > seen[i].dsLimit * 1.03) for (const o of [22, 50]) d += `M${x(seen[i - 1].dist).toFixed(1)} ${y0 + o}H${x(seen[i].dist).toFixed(1)}`;
  s += `<path d="${d}" stroke="#08090a" stroke-width="6"/>`;
  s += `<g transform="translate(${x(cur ? cur.dist : 0)} ${y0 + 36})"><path d="M-46-17h12v6h-12zM-46 11h12v6h-12zM-12-14h8v4h-8zM-12 10h8v4h-8z" fill="#08090a"/><path d="M-50-9Q-51-12-46-12L-14-11Q-3-10-1 0Q-3 10-14 11L-46 12Q-51 12-50 9Z" fill="#e01b38"/><path d="M-24-8Q-19 0-24 8L-30 7V-7Z" fill="#cfe4f2"/><path d="M-42-7Q-44 0-42 7L-38 6V-6Z" fill="#cfe4f2"/><path d="M-16-3h10v6h-10z" fill="#7d0c1d"/></g>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Corrections along the track">${s}</svg>`;
}

/* ---- charts ---- */
const CHARTS = [['Driveshaft', 'rpm', f => f.ch[DS], f => f.dsLimit || null, 0, 0], ['Boost', 'psi', f => f.boost, f => f.boostTarget || null, 1, 0], ['Lambda', 'λ', f => f.ch[LAMBDA], f => f.lambdaTarget, 3, null]];
const ticks = (lo, hi, n) => { const r = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(r)), s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= r); const a = []; for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) a.push(+v.toFixed(6)); return a; };
$('charts').innerHTML = CHARTS.map((c, i) => `<div class="chart"><p><b>${c[0]}</b><span id="cv${i}"></span></p><svg id="ch${i}" role="img" aria-label="${c[0]} during the run"></svg></div>`).join('');
function drawChart(i) {
  const [name, unit, get, tgt, dec, zero] = CHARTS[i], el = $('ch' + i), W = el.clientWidth, H = 190, L = 46, B = 24;
  if (!W) return;
  if (hist.length < 2) { el.innerHTML = `<text x="0" y="90">Nothing recorded yet.</text>`; return; }
  const vals = hist.flatMap(f => [get(f), tgt(f)]).filter(v => v != null), T = hist[hist.length - 1].t;
  let lo = zero ?? Math.min(...vals), hi = Math.max(...vals);
  if (zero == null) { lo -= .02; hi += .02; } else hi = hi * 1.05 || 1;
  if (name === 'Boost' && !tune.param[pid('BOOST_EN')]) { lo = -5; hi = Math.max(5, hi); }
  const x = t => L + t / T * (W - L - 6), y = v => 8 + (hi - v) / (hi - lo) * (H - B - 8);
  const line = g => { let d = '', up = true; for (const f of hist) { const v = g(f); if (v == null) up = true; else { d += (up ? 'M' : 'L') + x(f.t).toFixed(1) + ' ' + y(clamp(v, lo, hi)).toFixed(1); up = false; } } return d; };
  const grid = ticks(lo, hi, 5).map(v => `<path d="M${L} ${y(v)}H${W}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${num(v, zero == null ? 2 : 0)}</text>`).join('')
    + ticks(0, T, W < 420 ? 4 : 6).map(v => `<text x="${x(v)}" y="${H - 5}" text-anchor="${v ? 'middle' : 'start'}">${num(v)}${v ? '' : ' s'}</text>`).join('')
    + `<path d="${line(tgt)}" fill="none" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="6 4"/><path d="${line(get)}" fill="none" stroke="var(--read)" stroke-width="2" stroke-linejoin="round"/>`;
  const f = hist[at], v = get(f), t = tgt(f);
  el.innerHTML = grid + `<path d="M${x(f.t)} 4V${H - B}" stroke="var(--ink)"/>` + (v == null ? '' : `<circle cx="${x(f.t)}" cy="${y(clamp(v, lo, hi))}" r="5" fill="var(--read)" stroke="var(--bg)" stroke-width="2"/>`);
  $('cv' + i).textContent = `${num(f.t, 2)} s: ${v == null ? 'lost' : num(v, dec) + ' ' + unit}${t ? `, ${name === 'Driveshaft' ? 'limit' : 'target'} ${num(t, dec)}` : ''}`;
}
CHARTS.forEach((_, i) => {
  const move = e => {
    if (running || hist.length < 2) return;
    const r = $('ch' + i).getBoundingClientRect(), t = clamp((e.clientX - r.left - 46) / (r.width - 52), 0, 1) * hist[hist.length - 1].t;
    let k = hist.findIndex(f => f.t >= t); if (k < 0) k = hist.length - 1;
    go(k);
  };
  $('ch' + i).addEventListener('pointermove', move); $('ch' + i).addEventListener('pointerdown', move);
});
function go(k) { at = k; follow = k >= hist.length - 1; draw(); }

function draw() {
  const f = shown();
  if (!f || view !== 'run') return;
  const past = now && now.state !== RUN && hist.length;
  $('state').textContent = past ? (at >= hist.length - 1 ? (slip && slip.stopped && !live ? 'Stopped to protect the engine' : 'Run over') : 'Looking back at the run') : STATE[f.state] || '';
  $('et').textContent = num(f.t, 2); $('mph').textContent = num(f.ch[MPH]); $('ft').textContent = num(f.dist);
  $('fault').textContent = Object.keys(FAULT).filter(b => f.faults >> b & 1).map(b => FAULT[b]).join(' ');
  const s = $('scrub');
  s.max = Math.max(0, hist.length - 1); s.value = at; s.disabled = running || hist.length < 2;
  s.setAttribute('aria-valuetext', num(f.t, 2) + ' seconds');
  drawStrip(); drawGauges(f); drawActs(f); drawLog(hist.length ? hist[at].t + .02 : 1e9);
  if (!(now.state === RUN && follow) || hist.length % 5 === 0) CHARTS.forEach((_, i) => drawChart(i));
}

/* ---- tune ---- */
let undo = [], pick = cid('DS');
const locked = () => live ? !live.ok || !now || now.state !== IDLE : running;
function say(t) { $('saved').textContent = t; }
function lock() {
  const l = locked();
  document.querySelectorAll('#tune input,#tune select,#load').forEach(e => e.disabled = l);
  $('undo').disabled = l || !undo.length;
  if (l) say(live && !live.ok ? 'Not connected to the box.' : live ? 'Locked while the car is armed.' : 'Locked during the run.');
  else if (/^(Locked|Not connected)/.test($('saved').textContent)) say('');
}
async function post(path, body) {
  const send = () => fetch(path, {method: 'POST', headers: {'X-TopDawg': live.pin || '1'}, body});
  let r = await send();
  if (r.status === 401) { live.pin = await askPin(); if (live.pin) r = await send(); if (r.status === 401) live.pin = ''; }
  return {ok: r.ok, text: await r.text()};
}
function askPin() {
  return new Promise(done => {
    const f = document.createElement('form');
    f.className = 'row';
    f.innerHTML = '<label>PIN <input type="password" autocomplete="off"></label><button>Unlock changes</button>';
    f.onsubmit = e => { e.preventDefault(); const v = f.querySelector('input').value.replace(/[^\x21-\x7e]/g, ''); f.remove(); done(v); };
    $('saved').after(f); f.querySelector('input').focus();
  });
}
const valueOf = (c, i) => c < 0 ? tune.param[i] : tune.curve[c][i];
async function change(c, i, v, keep = true) {
  const old = valueOf(c, i);
  if (!Number.isFinite(v)) { say('Enter a number.'); drawTune(); return; }
  if (v === old) return;
  const m = c < 0 ? meta.params[i] : meta.curves[c];
  let ok, text = '';
  if (live) { try { ({ok, text} = await post('/set', `${c} ${i} ${v}`)); await new Promise(r => setTimeout(r, 120)); tune = await (await fetch('/tune')).json(); } catch { ok = false; text = 'The box did not answer.'; } }
  else { ok = box.set(c, i, v); tune = box.tune(); }
  const got = valueOf(c, i);
  if (!ok) say(text || 'Not saved. Times must rise from left to right, starting at 0.');
  else if (Math.abs(got - v) > 1e-3) say(`${m.label} was set to ${num(got, got % 1 ? 2 : 0)}, the nearest value allowed.`);
  else say(`${m.label} saved.`);
  if (ok && keep) undo.push([c, i, old]);
  drawTune();
  if (!live && ok) { store(); $('mode').value = tune.param[pid('MODE')]; compare(); }
}
function drawTune() {
  const hold = document.activeElement && document.activeElement.id;
  const groups = [...new Set(meta.params.map(p => p.group))];
  $('params').innerHTML = groups.map(g => `<fieldset><legend>${esc(g)}</legend>${meta.params.map((p, i) => {
    if (p.group !== g) return '';
    const v = tune.param[i], opts = p.label.match(/^(.*?) \((0 .*)\)$/), id = 'p' + i;
    if (opts) return `<label class="p"><span>${esc(opts[1])}</span><div><select id="${id}">${opts[2].split(', ').map(o => { const n = o[0], t = o.slice(2); return `<option value="${n}"${+n === Math.round(v) ? ' selected' : ''}>${esc(t[0].toUpperCase() + t.slice(1))}</option>`; }).join('')}</select></div></label>`;
    if (p.id.endsWith('_EN')) return `<label class="p"><span>${esc(p.label)}</span><div><input type="checkbox" id="${id}"${v > .5 ? ' checked' : ''}></div></label>`;
    return `<label class="p"><span>${esc(p.label)}<small>${num(p.min, p.min % 1 ? 1 : 0)} to ${num(p.max, p.max % 1 ? 1 : 0)}</small></span><div><input type="number" step="any" min="${p.min}" max="${p.max}" id="${id}" value="${+v.toFixed(3)}">${esc(p.unit)}</div></label>`;
  }).join('')}</fieldset>`).join('');
  $('pick').innerHTML = meta.curves.map((c, i) => c.id === 'TIME' ? '' : `<button type="button" class="quiet" data-c="${i}" aria-pressed="${i === pick}">${esc(c.label.replace(' (0 = off)', ''))}</button>`).join('');
  const m = meta.curves[pick];
  $('points').innerHTML = [0, pick].map(c => `<tr><th>${c ? esc(m.label) + ', ' + esc(m.unit) : 'Time, s'}</th>${tune.curve[c].map((v, k) => `<td><input type="number" step="any" id="c${c}_${k}" value="${+v.toFixed(3)}" aria-label="${c ? 'Value' : 'Time'} ${k + 1}"${c || k ? '' : ' readonly'}></td>`).join('')}</tr>`).join('');
  if (document.activeElement !== $('file')) $('file').value = live ? '' : box.save();
  if (live) fetch('/save').then(r => r.text()).then(t => { $('file').value = t; }).catch(() => {});
  drawCurve(); lock();
  if (hold && $(hold)) $(hold).focus();
}
let drag = null;
function drawCurve() {
  const el = $('curve'), W = el.clientWidth;
  if (!W) return;
  const m = meta.curves[pick], X = tune.curve[0], Y = tune.curve[pick], H = 240, L = 50, T = X[7] * 1.04;
  let hi = drag ? drag.hi : Math.max(...Y) * 1.3 || (m.max - m.min) / 2, lo = m.min;
  if (m.id === 'LAMBDA') { lo = .7; hi = 1; }
  hi = Math.min(hi, m.max);
  const x = t => L + t / T * (W - L - 14), y = v => 12 + (hi - v) / (hi - lo) * (H - 40);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(m.label)}">` + ticks(lo, hi, 4).map(v => `<path d="M${L} ${y(v)}H${W}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${num(v, hi <= 2 ? 2 : 0)}</text>`).join('')
    + ticks(0, T, 6).map(v => `<text x="${x(v)}" y="${H - 6}" text-anchor="middle">${num(v)}${v ? '' : ' s'}</text>`).join('')
    + (hist.length > 1 && m.id === 'DS' ? `<path d="${hist.map((f, i) => (i ? 'L' : 'M') + x(Math.min(f.t, T)).toFixed(1) + ' ' + y(clamp(f.ch[DS] || 0, lo, hi)).toFixed(1)).join('')}" fill="none" stroke="var(--soft)" stroke-width="1.5"/><text x="${W - 4}" y="${H - 34}" text-anchor="end">Thin line: last run</text>` : '')
    + `<path d="${X.map((t, k) => (k ? 'L' : 'M') + x(t) + ' ' + y(Y[k])).join('')}" fill="none" stroke="var(--read)" stroke-width="2"/>`
    + X.map((t, k) => `<circle data-k="${k}" cx="${x(t)}" cy="${y(Y[k])}" r="7" fill="var(--read)" stroke="var(--bg)" stroke-width="2"/><circle data-k="${k}" cx="${x(t)}" cy="${y(Y[k])}" r="20" fill="transparent"/>`).join('') + '</svg>';
  drawCurve.un = py => clamp(hi - (py - 12) / (H - 40) * (hi - lo), m.min, m.max);
  drawCurve.hi = hi;
}
$('curve').addEventListener('pointerdown', e => {
  const k = e.target.dataset && e.target.dataset.k;
  if (k == null || locked()) return;
  drag = {k: +k, hi: drawCurve.hi, old: tune.curve[pick][k]};
  $('curve').setPointerCapture(e.pointerId); e.preventDefault();
});
$('curve').addEventListener('pointermove', e => {
  if (!drag) return;
  const step = {LAMBDA: .005, DS: 10}[meta.curves[pick].id] || .5, r = $('curve').getBoundingClientRect();
  tune.curve[pick][drag.k] = +(Math.round(drawCurve.un(e.clientY - r.top) / step) * step).toFixed(3);
  $(`c${pick}_${drag.k}`).value = tune.curve[pick][drag.k]; drawCurve();
});
function drop(e) {
  if (!drag) return;
  const {k, old} = drag, v = tune.curve[pick][k];
  drag = null; tune.curve[pick][k] = old;
  if (e.type === 'pointercancel') drawTune(); else change(pick, k, v);
  drawCurve();
}
$('curve').addEventListener('pointerup', drop); $('curve').addEventListener('pointercancel', drop);
function drawLearn() {
  const l = learn || (now && now.learn), any = l && l.some(v => Math.abs(v) >= .1);
  $('learn').innerHTML = any ? `<tr><th>From, s</th>${tune.curve[0].map(t => `<td>${num(t, 1)}</td>`).join('')}</tr><tr><th>Fuel, %</th>${l.map(v => `<td><b>${signed(v, 1)}</b></td>`).join('')}</tr>` : '<tr><td>Nothing yet. Make a run in live correction with fuel trim on.</td></tr>';
}
$('tune').addEventListener('change', e => {
  const id = e.target.id, p = /^p(\d+)$/.exec(id), c = /^c(\d+)_(\d)$/.exec(id);
  if (!p && !c) return;
  const v = e.target.type === 'checkbox' ? +e.target.checked : e.target.value.trim() === '' ? NaN : +e.target.value;
  p ? change(-1, +p[1], v) : change(+c[1], +c[2], v);
});
$('pick').addEventListener('click', e => { const c = e.target.dataset.c; if (c) { pick = +c; drawTune(); } });
$('undo').addEventListener('click', async () => { const u = undo.pop(); if (u) { await change(...u, false); say('Undone.'); lock(); } });
$('load').addEventListener('click', async () => {
  const text = $('file').value;
  if (live) { try { const r = await post('/load', text); say(r.text); tune = await (await fetch('/tune')).json(); } catch { say('The box did not answer.'); } }
  else {
    const bad = box.load(text);
    say(bad ? `Not loaded. Line ${bad} is not right.` : 'Tune loaded.');
    if (bad) return;
    tune = box.tune(); $('mode').value = tune.param[pid('MODE')]; store(); compare();
  }
  undo = []; drawTune();
});
async function copy(text, tell) { try { await navigator.clipboard.writeText(text); tell('Copied.'); } catch { tell('Your browser blocked copying. Select the text and copy it by hand.'); } }
$('copy').addEventListener('click', () => copy($('file').value, say));
const KEY = 'topdawg-tune-';
function store() { try { localStorage.setItem(KEY + carNow(), box.save()); } catch {} }
function loadCar() {
  box.start(carNow(), sceneNow(), 1);
  try { const s = localStorage.getItem(KEY + carNow()); if (s) box.load(s); } catch {}
  tune = box.tune(); undo = []; $('mode').value = tune.param[pid('MODE')];
}

/* ---- harness ---- */
const COLOR = {RED: '#d3202f', BLK: '#1a1a1a', PNK: '#f08cb4', ORG: '#f07c1e', BRN: '#7a4a24', WHT: '#fff', YEL: '#f5d21f', GRY: '#9a9ea2', GRN: '#1f9a4a', TAN: '#d2b48c', BLU: '#2a62c9', PPL: '#7b3fa8', BARE: '#c9c9c9'};
const cname = {RED: 'red', BLK: 'black', PNK: 'pink', ORG: 'orange', BRN: 'brown', WHT: 'white', YEL: 'yellow', GRY: 'gray', GRN: 'green', TAN: 'tan', BLU: 'blue', PPL: 'purple', BARE: 'bare drain'};
const H = HARNESS, dev = r => r.split('.')[0], isBox = r => dev(r) in H.connectors, isSplice = r => H.parts[dev(r)] && H.parts[dev(r)].zone === 'splice';
const colour = c => c.split('/').map(k => cname[k]).join(' with ') + (c.includes('/') ? ' stripe' : '');
const place = r => { const [d, p] = r.split('.'); if (isBox(r)) return `${d} pin ${p}`; const x = H.parts[d]; return x.pins.length === 1 ? x.name : `${x.name}, ${p.replace(/-$/, '−')}`; };
const swatch = w => { const [a, b] = w.color.split('/').map(k => COLOR[k]); return `<div class="wire"><i style="background:${b ? `repeating-linear-gradient(115deg,${a} 0 12px,${b} 12px 17px)` : a}"></i>${w.id}, ${colour(w.color)}, ${w.awg} AWG, ${w.ft} ft</div>`; };
const POWER = 'power';
let plug = 'J1';
/* Everything a splice feeds, apart from the wire we arrived on. */
const beyond = (ref, from) => H.wires.filter(w => w !== from && (w.from === ref || w.to === ref)).map(w => [w, w.from === ref ? w.to : w.from]);
function pinRow(j, n) {
  const p = H.connectors[j].pins[n], ref = `${j}.${n}`, w = H.wires.find(w => w.from === ref || w.to === ref);
  if (!w) return {text: 'spare', html: `<div class="pin spare"><b>${n}</b><p>${esc(p.name)}<small>${esc(p.use)}</small></p></div>`};
  const end = w.from === ref ? w.to : w.from;
  let to = esc(place(end)), extra = w.note || '', list = [];
  if (isSplice(end)) { list = beyond(end, w); to += `<small>${list.map(([v, e]) => `${v.id} to ${esc(place(e))}`).join('<br>')}</small>`; }
  const text = [ref, p.name, p.use, w.id, colour(w.color), place(end), ...list.flatMap(([v, e]) => [v.id, place(e)])].join(' ');
  return {text, html: `<div class="pin"><b>${n}</b><p>${esc(p.name)}<small>${esc(p.use)}</small></p>${swatch(w)}<p class="to">${to}${extra ? `<small>${esc(extra)}</small>` : ''}</p></div>`};
}
const wideRow = w => ({text: [w.id, place(w.from), place(w.to), colour(w.color), w.fuse || ''].join(' '), html: `<div class="pin wide"><p>${esc(place(w.from))}</p>${swatch(w)}<p class="to">${esc(place(w.to))}${w.fuse ? `<small>Protected by ${w.fuse}, ${H.fuses[w.fuse].amps} A</small>` : ''}</p></div>`});
function drawPins() {
  const q = $('find').value.trim().toLowerCase();
  const rows = j => j === POWER ? H.wires.filter(w => !isBox(w.from) && !isBox(w.to)).map(wideRow) : Object.keys(H.connectors[j].pins).map(n => pinRow(j, n));
  const names = {...Object.fromEntries(Object.entries(H.connectors).map(([j, c]) => [j, `${j}: ${c.title}`])), [POWER]: 'Away from the box'};
  $('plug').innerHTML = Object.entries(names).map(([j, t]) => `<button type="button" class="quiet" data-j="${j}" aria-pressed="${!q && j === plug}">${t}</button>`).join('');
  const c = H.connectors[plug];
  if (q) {
    const hits = Object.keys(names).map(j => [names[j], rows(j).filter(r => q.split(/\s+/).every(t => r.text.toLowerCase().includes(t)))]).filter(h => h[1].length);
    $('plugnote').textContent = hits.length ? '' : 'Nothing matches. Try a part name, a wire number such as W12, or a color.';
    $('pins').innerHTML = hits.map(([t, r]) => `<h3>${t}</h3>${r.map(x => x.html).join('')}`).join('<br>');
  } else {
    $('plugnote').textContent = c ? `Deutsch ${c.series}. Harness plug ${c.plug}, wedge ${c.wedge}, box side ${c.box}. Confirm part numbers and keying with your supplier before ordering.` : 'Power, relays and the far side of each splice.';
    $('pins').innerHTML = rows(plug).map(x => x.html).join('');
  }
}
$('plug').addEventListener('click', e => { const j = e.target.dataset.j; if (j) { plug = j; $('find').value = ''; drawPins(); } });
$('find').addEventListener('input', drawPins);
function drawHarness() {
  const lab = (x, y, t, s, a = 'middle') => `<text class="t" x="${x}" y="${y}" text-anchor="${a}">${t}</text><text x="${x}" y="${y + 17}" text-anchor="${a}">${s}</text>`;
  const loom = (d, w = 7) => `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="var(--bg)" stroke-width="1.2" stroke-dasharray="3 5"/>`;
  const plugAt = (x, y, t) => `<rect x="${x - 17}" y="${y - 12}" width="34" height="24" rx="4" fill="var(--red)"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="fill:#fff;font-weight:700">${t}</text>`;
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="var(--read)" stroke="var(--bg)" stroke-width="2"/>`;
  $('map').innerHTML = `<svg viewBox="0 0 1000 400" role="img" aria-label="Car from above. The box sits in the cabin with branches to the engine bay, front wheel, ECU, driveshaft and battery.">
  <path d="M42 200Q40 92 78 84L280 76Q420 66 560 78L820 88Q930 98 950 200Q930 302 820 312L560 322Q420 334 280 324L78 316Q40 308 42 200Z" fill="var(--fill)" stroke="var(--line)" stroke-width="2"/>
  <path d="M592 112Q640 200 592 288L540 272Q566 200 540 128Z M262 120Q236 200 262 280L300 268Q286 200 300 132Z" fill="light-dark(#cfe0ea,#3c4a54)"/>
  ${[[120, 52], [120, 316], [790, 62], [790, 314]].map(([x, y]) => `<rect x="${x}" y="${y}" width="${x < 500 ? 104 : 86}" height="${x < 500 ? 32 : 24}" rx="7" fill="var(--soft)"/>`).join('')}
  <path d="M110 200H470" stroke="var(--line)" stroke-width="12"/><rect x="640" y="146" width="150" height="108" rx="8" fill="var(--bg)" stroke="var(--line)" stroke-width="2"/><text x="715" y="205" text-anchor="middle">Engine</text>
  ${loom('M468 180V128H620Q680 128 720 124H740')}${loom('M740 124H838V92', 5)}${loom('M468 236V300H610', 5)}${loom('M420 236V268H330V212', 5)}${loom('M420 180V112H110V150', 7)}
  <rect x="396" y="178" width="96" height="60" rx="6" fill="var(--ink)"/><text x="444" y="213" text-anchor="middle" style="fill:var(--bg);font-weight:700">Box</text>
  ${plugAt(420, 172, 'J1')}${plugAt(468, 172, 'J2')}${plugAt(444, 246, 'J3')}
  ${dot(740, 124)}${dot(838, 90)}${dot(610, 300)}${dot(330, 210)}${dot(110, 152)}
  ${lab(712, 32, 'Engine bay, 10 ft', 'Pressure, temp and lambda sensors, solenoids')}${lab(990, 362, 'Front wheel, 13 ft', 'Speed sensor', 'end')}
  <path d="M838 100V350" stroke="var(--soft)" stroke-dasharray="3 4"/>
  ${lab(620, 350, 'ECU, 3 ft', 'CAN, tach, trims, stop')}${lab(330, 350, 'Driveshaft, 6 ft', 'Speed sensor, trans brake')}<path d="M330 220V334" stroke="var(--soft)" stroke-dasharray="3 4"/>
  ${lab(20, 20, 'Battery, 14 ft', 'Main fuse and disconnect', 'start')}<path d="M110 44V142" stroke="var(--soft)" stroke-dasharray="3 4"/>
  ${lab(400, 32, 'Cabin', 'Switches, relays, display')}</svg>`;
  $('wires').innerHTML = '<thead><tr><th>Wire</th><th>From</th><th>To</th><th>Color</th><th>AWG</th><th>Feet</th><th>Fuse</th></tr></thead>' + H.wires.map(w => `<tr><td>${w.id}</td><td>${esc(place(w.from))}</td><td>${esc(place(w.to))}</td><td>${colour(w.color)}</td><td>${w.awg}</td><td>${w.ft}</td><td>${w.fuse || ''}</td></tr>`).join('');
  $('fuses').innerHTML = '<thead><tr><th>Fuse</th><th>Amps</th><th>Feeds</th></tr></thead>' + Object.entries(H.fuses).map(([k, f]) => `<tr><td>${k}</td><td>${f.amps}</td><td>${esc(f.name)}</td></tr>`).join('');
  drawPins();
}
$('csv').addEventListener('click', () => copy(CSV, t => { $('copied').textContent = t; }));

/* ---- the real thing: served by the topdawg program ---- */
async function connect() {
  let m;
  try { const r = await fetch('/meta', {signal: AbortSignal.timeout(1500)}); m = r.ok && /json/.test(r.headers.get('content-type')) && await r.json(); } catch {}
  if (!m || !m.channels) return false;
  Object.assign(meta, m);
  running = false; live = {ok: false, pin: ''};
  hist = []; events = []; now = null; seq = 0; learn = null; slip = null;
  $('demo').hidden = true; $('compare').hidden = true;
  tune = await (await fetch('/tune')).json();
  const link = t => { $('link').hidden = !t; $('link').textContent = t; };
  let heard = 0;
  const es = new EventSource('/live');
  es.onmessage = e => {
    const f = JSON.parse(e.data), was = now && now.state;
    heard = performance.now();
    if (!live.ok) { live.ok = true; link(''); lock(); }
    take(f);
    if (was !== f.state) { lock(); drawLearn(); }
    draw();
  };
  setInterval(() => { if (live.ok && performance.now() - heard > 1000) { live.ok = false; link('No data from the tuner. The readings below are old.'); lock(); } }, 250);
  link('Connecting to the tuner.');
  /* The display fills in the box's tune over its first seconds. */
  setTimeout(async () => { try { tune = await (await fetch('/tune')).json(); if (view === 'tune') drawTune(); } catch {} }, 4000);
  return true;
}

/* ---- pages ---- */
function show() {
  view = ['run', 'tune', 'harness', 'install'].find(v => '#' + v === location.hash) || 'run';
  for (const v of ['run', 'tune', 'harness', 'install']) $(v).hidden = v !== view;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
  if (view === 'tune') { drawTune(); drawLearn(); }
  if (view === 'run') draw();
}
addEventListener('hashchange', show);
const ro = new ResizeObserver(() => { if (view === 'run') { draw(); CHARTS.forEach((_, i) => hist.length > 1 && drawChart(i)); } if (view === 'tune') drawCurve(); });
ro.observe(document.body);
$('scrub').addEventListener('input', e => go(+e.target.value));
$('demo').addEventListener('submit', e => { e.preventDefault(); if (!running) { $('go').textContent = 'Running'; run(false); } });
$('car').addEventListener('change', () => { running = false; loadCar(); run(true); settle(); });
$('scene').addEventListener('change', () => { running = false; run(true); settle(); });
$('mode').addEventListener('change', () => { running = false; rest(); box.set(-1, pid('MODE'), +$('mode').value); tune = box.tune(); store(); run(true); settle(); });
/* Rest on the moment the tuner worked hardest, not on the finish line. */
function settle() {
  let k = 0;
  hist.forEach((f, i) => { if (f.t > .3 && Math.abs(f.timing) + Math.abs(f.fuel) / 2 > Math.abs(hist[k].timing) + Math.abs(hist[k].fuel) / 2 + .01) k = i; });
  at = now.stop || slip.stopped ? hist.length - 1 : k || hist.length - 1;
  draw(); CHARTS.forEach((_, i) => drawChart(i));
}
loadCar(); run(true); drawHarness(); show(); settle();
if (/^http/.test(location.protocol) && /^(localhost|[\d.]+|\[)/.test(location.hostname)) connect().then(ok => { if (ok) show(); });
}
