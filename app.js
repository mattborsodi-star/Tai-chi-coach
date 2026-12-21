import {MOVES, CHECKS, RANGES, measure, evaluate, makeFlow, learnProfile, applyProfile} from './logic.js';
import {M as LESSON, R as REST} from './lesson-moves.js';

{
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const video = $('video'), canvas = $('overlay'), ctx = canvas.getContext('2d');
const stage = $('stage'), statusEl = $('status'), tipEl = $('tip');
const store = {get(k, d) { try { const v = localStorage.getItem('tcc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tcc.' + k, JSON.stringify(v)); return true; } catch { return false; } }};
const text = id => LESSON.find(m => m.id === id) || {};
const moveOf = id => MOVES.find(m => m.id === id) || MOVES[0];
const nameOf = id => text(id).name || moveOf(id).name;
// teacher profiles learned from recordings, kept on this device
let TP = (() => { const t = store.get('teacher', {}); return t && typeof t === 'object' ? t : {}; })();
let useTeacher = store.get('useTeacher', true);
const effMove = id => useTeacher && TP[id]?.profile ? applyProfile(moveOf(id), TP[id].profile) : moveOf(id);

// ---------- settings ----------
const S = {move: store.get('move', 'settle'), mode: store.get('mode', 'standing'), range: store.get('range', 'gentle'),
  level: store.get('level', 'gentle'), speak: store.get('speakOn', true), mirror: true};
const fromHash = () => { const h = location.hash.replace(/^#move-/, ''); if (MOVES.some(m => m.id === h)) S.move = h; };
fromHash();
for (const id of ['mode', 'range', 'level']) $(id).value = S[id];
$('speak').checked = S.speak;
if (store.get('safetyOk', false)) $('safety').hidden = true;
$('okSafety').onclick = () => { $('safety').hidden = true; store.set('safetyOk', true); };
for (const id of ['mode', 'range', 'level']) $(id).onchange = e => { S[id] = e.target.value; store.set(id, S[id]); resetMove(); renderMove(); };
$('speak').onchange = e => { S.speak = e.target.checked; store.set('speakOn', S.speak); if (S.speak) say('I will speak each step.', 'teach'); else try { speechSynthesis.cancel(); } catch {} };
$('mirror').onchange = e => { S.mirror = e.target.checked; applyMirror(); };
const opts = phase => ({level: S.level, range: S.range, seated: S.mode === 'seated', support: S.mode === 'support', phase});
function applyMirror() { stage.classList.toggle('mirror', S.mirror); $('mirror').checked = S.mirror; }
addEventListener('hashchange', () => { fromHash(); resetMove(); renderMove(); });

// ---------- animated reference figure (same drawing as the lesson app) ----------
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (p, q, t) => { const o = {}; for (const k in p) o[k] = Array.isArray(p[k]) ? [lerp(p[k][0], q[k][0], t), lerp(p[k][1], q[k][1], t)] : lerp(p[k], q[k], t); return o; };
const BASE = {dx: 0, sk: 0, tn: 0, ...REST};
function adj(p) {
  const g = S.range === 'gentle', vg = S.range === 'very', s = S.mode === 'seated', sup = S.mode === 'support', k = vg ? .35 : g ? .55 : 1, o = {...p};
  for (const a of ['le', 'lh', 're', 'rh']) o[a] = [lerp(REST[a][0], p[a][0], k), lerp(REST[a][1], p[a][1], k)];
  o.tn = p.tn * (vg ? .12 : g ? .5 : 1) * (s ? .7 : 1); o.dx = p.dx * (s ? .35 : sup ? .6 : 1) * (vg ? .35 : g ? .5 : 1); o.sk = s || vg ? 0 : p.sk * (g ? .5 : 1);
  return o;
}
function pts(p) {
  const s = S.mode === 'seated', hx = 100 + p.dx, hy = s ? 168 : 150 + p.sk;
  const tw = 1 - Math.abs(p.tn) * .28, sx = hx + p.tn * 6 + (s ? p.dx : 0), sy = hy - 62;
  const sh = [[sx - 22 * tw, sy], [sx + 22 * tw, sy]];
  const arm = a => [sx + p[a][0] * (Math.abs(p[a][0]) > 20 ? tw : 1), sy + p[a][1]];
  const legs = s ? {kl: [74, 172], kr: [126, 172], fl: [72, 240], fr: [128, 240], hl: [88, hy], hr: [112, hy]}
    : {hl: [hx - 11, hy], hr: [hx + 11, hy], kl: [lerp(hx - 11, 78, .5) - 4 - p.sk * .3, lerp(hy, 246, .5)], kr: [lerp(hx + 11, 122, .5) + 4 + p.sk * .3, lerp(hy, 246, .5)], fl: [78, 246], fr: [122, 246]};
  return {sh, sx, sy, hx, hy, le: arm('le'), lh: arm('lh'), re: arm('re'), rh: arm('rh'), head: [sx + p.tn * 3, sy - 24], ...legs};
}
const ln = (a, b, w = 7) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke-width="${w}"/>`;
function figure(p) {
  const q = pts(p), s = S.mode === 'seated', sup = S.mode === 'support';
  let chair = '';
  if (s) chair = `<g fill="#3a4541"><rect x="62" y="176" width="76" height="9" rx="3"/><rect x="66" y="185" width="6" height="64"/><rect x="128" y="185" width="6" height="64"/><rect x="66" y="104" width="68" height="8" rx="3" opacity=".55"/><rect x="66" y="104" width="6" height="74" opacity=".55"/><rect x="128" y="104" width="6" height="74" opacity=".55"/></g>`;
  if (sup) chair = `<g fill="#3a4541"><rect x="160" y="140" width="30" height="7" rx="3"/><rect x="162" y="140" width="5" height="110"/><rect x="183" y="140" width="5" height="110"/><rect x="160" y="180" width="30" height="5"/></g>`;
  return `<ellipse cx="100" cy="252" rx="70" ry="7" fill="#000" opacity=".28"/><line x1="10" y1="252" x2="190" y2="252" stroke="#3a4541" stroke-width="2"/>${chair}<g stroke="#eef0ee" stroke-linecap="round" fill="none">
   ${ln(q.hl, q.kl)}${ln(q.kl, q.fl)}${ln(q.hr, q.kr)}${ln(q.kr, q.fr)}${ln([q.hx, q.hy], [q.sx, q.sy], 9)}${ln(q.hl, q.hr, 8)}${ln(q.sh[0], q.sh[1], 8)}
   ${ln(q.sh[0], q.le)}${ln(q.le, q.lh, 6)}${ln(q.sh[1], q.re)}${ln(q.re, q.rh, 6)}${ln(q.fl, [q.fl[0] - 9, q.fl[1]], 6)}${ln(q.fr, [q.fr[0] + 9, q.fr[1]], 6)}</g>
   <circle cx="${q.head[0].toFixed(1)}" cy="${q.head[1].toFixed(1)}" r="14" fill="#eef0ee"/>
   <circle cx="${q.lh[0].toFixed(1)}" cy="${q.lh[1].toFixed(1)}" r="5" fill="#ff6a4d"/><circle cx="${q.rh[0].toFixed(1)}" cy="${q.rh[1].toFixed(1)}" r="5" fill="#ff6a4d"/>`;
}
const still = matchMedia('(prefers-reduced-motion: reduce)');
function animate(now) {
  for (const svg of [$('fig'), document.body.classList.contains('practice') ? $('hudFig') : null]) if (svg) {
    const ps = (text(S.move).poses || [BASE]).map(adj), n = ps.length, per = 4200;
    let p = ps[0];
    if (n > 1 && !still.matches) { const t = (now / per) % n, i = Math.floor(t), f = t - i, e = .5 - Math.cos(f * Math.PI) / 2; p = mix(ps[i], ps[(i + 1) % n], e); }
    else if (n > 1) p = ps[1];
    svg.innerHTML = figure(p);
  }
  requestAnimationFrame(animate);
}

// ---------- movement panel ----------
function renderMove() {
  const m = effMove(S.move), t = text(m.id), very = S.range === 'very';
  $('veryNote').hidden = !very;
  $('moves').innerHTML = MOVES.map(x => { const ps = text(x.id).poses || [BASE], p = adj(ps[Math.min(1, ps.length - 1)]);
    return `<button type="button" data-id="${x.id}" aria-pressed="${x.id === m.id}"><svg viewBox="30 70 140 190" aria-hidden="true">${figure(p)}</svg><span>${esc(nameOf(x.id))}</span></button>`; }).join('');
  const steps = (t.steps || []).map(s => `<li>${esc(s[0])}</li>`).join('');
  const adapt = S.mode === 'seated' ? t.seated : S.mode === 'support' ? t.support : null;
  const rangeNote = very ? t.very : S.range === 'gentle' ? t.gentle : null;
  $('ref').innerHTML = `<svg id="fig" viewBox="0 0 200 262" role="img" aria-label="${esc(nameOf(m.id))} reference figure"></svg><div><h3>${esc(nameOf(m.id))}</h3>
    <p class="note">${esc(t.why || '')}</p><ol>${steps}</ol>
    ${adapt ? `<p class="note"><b>${S.mode === 'seated' ? 'Seated' : 'With the chair'}:</b> ${esc(adapt)}</p>` : ''}
    ${rangeNote ? `<p class="note"><b>${very ? 'Very gentle' : 'Gentle'}:</b> ${esc(rangeNote)}</p>` : ''}
    <p class="note"><b>For the camera:</b> ${esc(m.look)}</p>
    ${m.learned ? `<p class="note"><b>Targets:</b> learned from ${esc(TP[m.id].by || 'the teacher')}\u2019s recording.</p>` : `<p class="note"><b>Targets:</b> built-in guesses. A teacher can record this move below.</p>`}</div>`;
  renderChecks(evaluate({}, m, opts()));
  $('moves').querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}
$('moves').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.move = b.dataset.id; store.set('move', S.move); history.replaceState(null, '', '#move-' + S.move); resetMove(); renderMove(); };

function fmt(v, id) { if (v == null) return ''; const u = CHECKS[id].unit; return u === '°' ? Math.round(v) + '°' : v.toFixed(2) + u; }
function renderChecks(res) {
  $('checks').innerHTML = res.map(r => {
    const cls = r.caution ? 'caution' : r.state;
    const word = r.state === 'unseen' ? 'not in view' : r.state === 'good' ? 'good' : r.caution ? 'take care' : 'adjust';
    return `<li class="${cls}"><span class="dot"></span><span>${esc(r.label)} <small>${fmt(r.value, r.id)}</small></span><small>${word}</small></li>`;
  }).join('');
}

// ---------- pose tracker ----------
let landmarker = null;
async function loadTracker() {
  try {
    const {FilesetResolver, PoseLandmarker} = await import(`${CDN}/vision_bundle.mjs`);
    const res = await fetch(MODEL);
    const total = +res.headers.get('content-length') || 5777746, reader = res.body.getReader(), parts = []; let got = 0;
    for (;;) { const {done, value} = await reader.read(); if (done) break; parts.push(value); got += value.length;
      statusEl.textContent = `Loading the pose tracker… ${Math.min(99, Math.round(got / total * 100))}%`; }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    statusEl.textContent = 'Starting the pose tracker…';
    const fs = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const make = delegate => PoseLandmarker.createFromOptions(fs, {baseOptions: {modelAssetBuffer: buf, delegate}, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5});
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }
    statusEl.textContent = 'Ready. Start the camera, or review a video you recorded.';
  } catch (err) {
    console.error(err);
    statusEl.textContent = 'The pose tracker could not load. Check you are online, then reload. A recent Chrome or Edge works best.';
  }
}

// ---------- speech ----------
let lastSpoken = '', spokeAt = 0;
// mode: 'teach' and 'urgent' interrupt; a plain tip (or true = urgent, for old calls) waits until nothing is being said.
function say(t, mode) {
  if (mode === true) mode = 'urgent';
  if (!S.speak || !('speechSynthesis' in window)) return;
  const now = performance.now();
  if (!mode && (t === lastSpoken && now - spokeAt < 20000 || speechSynthesis.speaking || now < quietUntil)) return;
  lastSpoken = t; spokeAt = now;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.rate = 0.85; speechSynthesis.speak(u); } catch {}
}
let quietUntil = 0;

// ---------- teacher: says each step in order, then gentle reminders ----------
let script = null;
function setHud() {
  if (!script) return;
  const t = text(script.id), steps = t.steps || [], i = Math.min(script.i, steps.length - 1);
  const r = round?.list ? round : null, k = r ? r.i : 0;
  $('moveName').textContent = r ? `Move ${k} of ${r.list.length} \u00b7 ${nameOf(script.id)}` : nameOf(script.id);
  if (script.demo) { $('stepText').textContent = 'Watch the figure first'; $('stepNum').textContent = 'Then it\u2019s your turn'; requestAnimationFrame(() => document.documentElement.style.setProperty('--hudH', ($('hud').offsetHeight + 10) + 'px')); return; }
  $('stepText').textContent = script.i >= steps.length ? (script.cue || steps[i]?.[0] || '') : steps[i]?.[0] || '';
  const ad = adapted(script.id), tag = S.range === 'very' ? 'Very gentle' : 'Seated';
  const nx = r && r.list[k] ? ` \u00b7 Next: ${nameOf(r.list[k])}` : '';
  $('stepNum').textContent = (script.i >= steps.length ? 'Keep going at your own pace' : `Step ${i + 1} of ${steps.length}`) + nx + (ad ? ` \u00b7 ${tag}: ${ad}` : '');
  requestAnimationFrame(() => document.documentElement.style.setProperty('--hudH', ($('hud').offsetHeight + 10) + 'px'));
}
function adapted(id) {
  const t = text(id);
  if (S.range === 'very' && t.very) return t.very;
  if (S.mode === 'seated' && t.seated) return t.seated;
  return null;
}
function startScript(id) {
  const now = performance.now(); script = {id, i: 0, at: now, cueAt: 0, cueN: 0, cue: null, demo: true, demoUntil: now + 7000};
  document.body.classList.add('demo');
  const r = round?.list ? `Move ${round.i} of ${round.list.length}. ` : '';
  say(`${r}${nameOf(id)}. ${text(id).why || ''} Watch the figure first.`, 'teach');
  quietUntil = now + 9000; setHud();
}
function endDemo() {
  const t = text(script.id), extra = adapted(script.id);
  script.demo = false; script.at = performance.now(); document.body.classList.remove('demo');
  say(`Your turn. ${extra ? extra + ' ' : ''}${t.steps?.[0]?.[0] || ''}`, 'teach'); quietUntil = performance.now() + 7000; setHud();
}
function stepScript(manual) {
  if (!script) return;
  if (script.demo) return endDemo();
  const steps = text(script.id).steps || [];
  script.i++; script.at = performance.now();
  if (script.i < steps.length) { say(steps[script.i][0], 'teach'); quietUntil = performance.now() + 6000; }
  else if (script.i === steps.length) { say(manual ? 'Keep going at your own pace.' : 'Now keep going at your own pace. I will remind you as you go.', 'teach'); script.cueAt = performance.now(); }
  setHud();
}
function tickScript(now) {
  if (!script || now < countUntil) return;
  if (script.demo) { if (now > script.demoUntil) endDemo(); return; }
  const t = text(script.id), steps = t.steps || [];
  if (script.i < steps.length) { if (now - script.at > Math.max(6, steps[script.i][1]) * 1000) stepScript(false); return; }
  if (now - script.cueAt > 18000 && t.cues?.length) {
    script.cue = t.cues[script.cueN++ % t.cues.length]; script.cueAt = now; setHud(); say(script.cue, 'teach'); quietUntil = now + 5000;
  }
}
function showTip(t, kind) { tipEl.style.display = 'block'; tipEl.textContent = t; tipEl.className = kind || ''; }

// ---------- per-movement live state ----------
let flow = null, ema = {}, offSince = {}, shown = null, shownAt = 0, goodSince = 0, neckBase = null, lastMoveAt = 0, prevPts = null, tempoAt = 0, breathAt = 0;
function resetMove() {
  flow = makeFlow(effMove(S.move), S.range); ema = {}; offSince = {}; shown = null; shownAt = 0; goodSince = 0; prevPts = null; lastMoveAt = performance.now(); tempoAt = 0;
  for (const id of ['phaseChip', 'repChip', 'holdChip']) $(id).textContent = '';
}
const praise = ['Lovely. Keep the breath slow and easy.', 'Good form. Let the shoulders stay soft.', 'Nicely done. Move as if through water.'];

// ---------- session record (live or video) ----------
let session = null;
const newSession = source => ({start: Date.now(), source, secs: 0, moves: {}});
function track(move, res, dt, rep, half, stopped) {
  if (!session) return;
  session.secs += dt;
  const s = session.moves[move.id] ??= {secs: 0, reps: 0, halves: [], stops: 0, checks: {}};
  s.secs += dt; if (rep) s.reps++; if (half) s.halves.push(half); if (stopped) s.stops++;
  for (const x of res) { if (x.state === 'unseen') continue; const c = s.checks[x.id] ??= {good: 0, n: 0, low: 0, high: 0, caution: 0};
    c.n += dt; if (x.state === 'good') c.good += dt; else c[x.state] += dt; if (x.caution) c.caution += dt; }
}

// One tip at a time: cautions first, then pace, then form, then flow. A form problem must last 1 s,
// and a tip stays at least 4 s unless a caution replaces it.
function feedback(res, now, move, info) {
  for (const r of res) { if (r.state === 'low' || r.state === 'high') offSince[r.id] ??= now; else delete offSince[r.id]; }
  if (res.some(r => ['torso', 'tilt'].includes(r.id) && r.state === 'unseen')) {
    goodSince = 0; $('holdChip').textContent = '';
    return showTip(S.mode === 'seated' ? 'I can\u2019t see you well. Make sure your head to hips are in view.' : 'I can\u2019t see you well. Step back so your whole body is in view.');
  }
  const off = res.filter(r => (r.state === 'low' || r.state === 'high') && (r.caution || now - offSince[r.id] > 1000)).sort((a, b) => (b.caution - a.caution) || (b.dev - a.dev));
  const caution = off.find(r => r.caution);
  let pick = null, kind = '';
  if (caution) { pick = caution.tip; kind = 'caution'; }
  else if (info.fast && now - tempoAt > 12000) { pick = 'Slow down a little, as if moving through water.'; tempoAt = now; }
  else if (off.length) pick = off[0].tip;
  else if (info.stopped) pick = 'Keep it flowing. There is no need to stop between moves.';
  else if (info.small && S.range !== 'very') pick = move.bigger;
  else if (S.range === 'very' && now - breathAt > 45000) { pick = 'Keep breathing softly. Don\u2019t hold your breath or brace your belly.'; breathAt = now; kind = 'good'; }
  if (move.kind === 'hold') {
    if (!off.length) { goodSince ||= now; const secs = Math.floor((now - goodSince) / 1000); $('holdChip').textContent = secs >= move.hold ? `${secs}s, well held` : `${secs}s of ${move.hold}s`; }
    else { goodSince = 0; $('holdChip').textContent = ''; }
  }
  if (!pick) {
    if (shown && shown !== 'ok' && now - shownAt < 2500) return;
    if (shown === 'ok' && now - shownAt < 7000) return;
    shown = 'ok'; shownAt = now; showTip(praise[Math.floor(now / 7000) % praise.length], 'good'); return;
  }
  if (pick === shown) return;
  if (kind !== 'caution' && now < quietUntil) return;
  if (kind !== 'caution' && shown && shown !== 'ok' && now - shownAt < 4000) return;
  shown = pick; shownAt = now; showTip(pick, kind); say(pick, kind === 'caution' ? 'urgent' : null);
}

// ---------- drawing ----------
const BONES = {torso: [[11, 23], [12, 24], [23, 24]], shoulders: [[11, 12], [7, 11], [8, 12]], arms: [[11, 13], [13, 15], [12, 14], [14, 16]], legs: [[23, 25], [25, 27], [24, 26], [26, 28]]};
function draw(I, res) {
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!I) return;
  const bad = new Set(res.filter(r => r.state === 'low' || r.state === 'high').map(r => CHECKS[r.id].part));
  const w = canvas.width, h = canvas.height, lw = Math.max(4, w / 110);
  ctx.lineCap = 'round';
  for (const [part, bones] of Object.entries(BONES)) {
    if (S.mode === 'seated' && part === 'legs') continue;
    for (const [a, b] of bones) {
      if ((I[a].visibility ?? 1) < 0.4 || (I[b].visibility ?? 1) < 0.4) continue;
      ctx.beginPath(); ctx.moveTo(I[a].x * w, I[a].y * h); ctx.lineTo(I[b].x * w, I[b].y * h);
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = lw + 4; ctx.stroke();
      ctx.strokeStyle = bad.has(part) ? '#ff6b4f' : '#7ee0b4'; ctx.lineWidth = lw; ctx.stroke();
    }
  }
}

// ---------- frame loop ----------
let startScriptAfterCount = false, teach = null;
let running = false, stream = null, lastTs = -1, lastFrame = 0, countUntil = 0, facing = 'user', wake = null, wasStopped = false;
function frame() {
  if (!running) return;
  const now = performance.now();
  if (landmarker && video.readyState >= 2 && !video.paused) {
    let ts = now; if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
    const dt = lastFrame ? Math.min(0.25, (now - lastFrame) / 1000) : 0; lastFrame = now;
    const r = landmarker.detectForVideo(video, ts);
    const I = r.landmarks?.[0], W = r.worldLandmarks?.[0], move = effMove(S.move);
    let res = evaluate({}, move, opts()), info = {};
    if (I && W) {
      const raw = measure(W, I, video.videoWidth / video.videoHeight);
      if (raw.neck != null && raw.hands != null && raw.hands < -0.6) neckBase = neckBase == null ? raw.neck : Math.max(neckBase * 0.998, raw.neck);
      raw.shrug = raw.neck == null ? null : neckBase ? raw.neck / neckBase : 1;
      for (const k in raw) ema[k] = raw[k] == null ? null : ema[k] == null ? raw[k] : ema[k] * 0.65 + raw[k] * 0.35;
      // how much the body is moving, in shoulder widths per second
      const sw = Math.abs(I[11].x - I[12].x) || 0.1, ptsNow = [15, 16, 23, 24, 0].map(i => [I[i].x, I[i].y]);
      if (prevPts && dt) { const sp = ptsNow.reduce((s, p, i) => s + Math.hypot(p[0] - prevPts[i][0], p[1] - prevPts[i][1]), 0) / sw / dt; if (sp > 0.25) lastMoveAt = now; }
      prevPts = ptsNow;
      const spec = flow.spec, st = spec ? flow.step(ema[spec.sig], now) : {phase: null};
      res = evaluate(ema, move, opts(st.phase));
      let stoppedNow = false;
      if (move.kind === 'flow') {
        info.fast = st.half != null && st.half < move.minHalf;
        info.stopped = flow.reps + flow.halves.length > 0 && now - lastMoveAt > 4000;
        stoppedNow = info.stopped && !wasStopped; wasStopped = info.stopped;
        info.small = flow.tooSmall(now);
        $('phaseChip').textContent = st.phase ? spec[st.phase] : '';
        const last = flow.halves.slice(-6), avg = last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0;
        $('repChip').textContent = `${flow.reps} reps${avg ? ` \u00b7 ${avg.toFixed(1)}s each way` : ''}`;
      }
      if (teach) { if (now > countUntil) teach.frames.push({t: now, v: {...ema}}); }
      else if (now > countUntil) track(move, res, dt, st.rep, st.half, stoppedNow);
    }
    if (startScriptAfterCount && now >= countUntil) { startScriptAfterCount = false; startScript(S.move); }
    tickScript(now);
    if (now < countUntil) { $('count').style.display = 'grid'; $('count').textContent = Math.ceil((countUntil - now) / 1000); tipEl.style.display = 'none'; }
    else {
      $('count').style.display = 'none';
      if (teach) showTip(I ? `Recording ${teach.by || 'the teacher'}. Do 3 to 5 slow repetitions, then press Finish.` : 'Looking for the teacher. Stand facing the camera with the whole body in view.', 'good');
      else if (I) feedback(res, now, move, info);
      else showTip(S.mode === 'seated' ? 'Looking for you. Sit facing the camera with your head to hips in view.' : 'Looking for you. Stand facing the camera with your whole body in view.');
    }
    renderChecks(res); draw(I, res);
  }
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(frame); else requestAnimationFrame(frame);
}
video.addEventListener('loadedmetadata', () => { if (video.videoWidth) stage.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`; });
async function begin(source, countdown) {
  $('empty').style.display = 'none'; $('stop').disabled = false; resetMove(); neckBase = null; lastFrame = 0; wasStopped = false;
  session = newSession(source); $('summary').hidden = true;
  countUntil = countdown ? performance.now() + 5000 : 0;
  if (source === 'live') { document.body.classList.add('practice'); startScriptAfterCount = !teach; }
  if (teach) { $('moveName').textContent = `Teaching the coach \u00b7 ${nameOf(teach.id)}`; $('stepText').textContent = 'Do 3 to 5 slow, relaxed repetitions'; $('stepNum').textContent = 'Press Finish when done'; say(`Recording ${nameOf(teach.id)}. After the countdown, do 3 to 5 slow repetitions, then press Finish.`, 'teach'); }
  if (countdown && !teach) say('Get into position. We start in five seconds.', 'teach');
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  if (!running) { running = true; frame(); }
}
function halt() {
  running = false; video.pause(); if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  video.srcObject = null; $('stop').disabled = true; $('flip').hidden = true; tipEl.style.display = 'none'; $('count').style.display = 'none';
  for (const id of ['phaseChip', 'repChip', 'holdChip']) $(id).textContent = '';
  ctx.clearRect(0, 0, canvas.width, canvas.height); $('empty').style.display = ''; endRound(false);
  document.body.classList.remove('practice', 'demo'); script = null; startScriptAfterCount = false;
  try { wake?.release(); } catch {} wake = null;
}
function finish() {
  if (teach) { const tc = teach; teach = null; session = null; halt(); return learnFrom(tc); }
  const s = session; session = null; halt();
  if (s && s.secs > 5) showSummary(s); else if (s) statusEl.textContent = 'That was too short to score. Practise a little longer next time.';
}
$('stop').onclick = finish;

async function openCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: facing, width: {ideal: 960}, height: {ideal: 720}}, audio: false});
  video.srcObject = stream; video.removeAttribute('src'); await video.play();
  S.mirror = facing === 'user'; applyMirror();
}
async function startLive() {
  if (!landmarker) { statusEl.textContent = 'Still loading the pose tracker, one moment…'; return false; }
  try {
    await openCamera(); await begin('live', true);
    const cams = navigator.mediaDevices.enumerateDevices ? (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput') : [];
    $('flip').hidden = cams.length < 2;
    statusEl.textContent = 'Live. Nothing is recorded or sent anywhere. Press Finish when you are done.';
    return true;
  } catch (err) {
    console.warn(err);
    $('emptyText').textContent = 'The camera could not start. Allow camera access for this page in your browser settings, or review a video you recorded instead.';
    statusEl.textContent = 'Camera blocked or unavailable.';
    return false;
  }
}
$('live').onclick = startLive;
$('flip').onclick = async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await openCamera(); } catch { statusEl.textContent = 'Could not switch camera.'; } };

$('pick').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (!landmarker) { statusEl.textContent = 'Still loading the pose tracker, one moment…'; return; }
  halt(); video.src = URL.createObjectURL(file); S.mirror = false; applyMirror();
  video.onended = () => { video.onended = null; finish(); };
  try { await video.play(); await begin('video', false); statusEl.textContent = `Reviewing your video as ${nameOf(S.move)}. It stays on this device.`; }
  catch { statusEl.textContent = 'This video could not be played here. Try an MP4 or WebM file.'; }
};

// ---------- guided round (follows the lesson path) ----------
const ROUNDS = [
  {n: 'Standing well', moves: ['settle', 'open', 'close']},
  {n: 'Moving your weight', moves: ['settle', 'open', 'shift', 'close']},
  {n: 'Turning gently', moves: ['settle', 'open', 'shift', 'turn', 'close']},
  {n: 'Cloud hands', moves: ['settle', 'open', 'shift', 'cloud', 'close']},
  {n: 'Brush knee', moves: ['settle', 'open', 'shift', 'brush', 'close']},
  {n: 'All 7 beginner moves', moves: ['settle', 'open', 'shift', 'turn', 'cloud', 'brush', 'close']},
  {n: 'Intermediate', moves: ['settle', 'open', 'cloud', 'horse', 'monkey', 'close']},
  {n: 'Advanced (use support)', moves: ['settle', 'open', 'rooster', 'sparrow', 'close']},
];
$('roundSet').innerHTML = ROUNDS.map((r, i) => `<option value="${i}">${esc(r.n)}</option>`).join('');
$('roundSet').value = String(store.get('round', 0));
$('roundSet').onchange = e => store.set('round', +e.target.value);
let round = null;
function endRound(done) {
  if (!round) return; clearInterval(round.timer); round = null; $('round').textContent = 'Start practice';
  if (done) { const t = 'Round complete. Rest your hands on your belly, breathe, and notice how you feel.'; showTip(t, 'good'); say(t, true); }
}
$('round').onclick = async () => {
  if (round) return endRound(false);
  if (!running && !(await startLive())) return;
  const list = ROUNDS[+$('roundSet').value].moves; let i = 0, left = 0; round = {list, i: 0};
  const next = () => {
    if (i >= list.length) { endRound(true); setTimeout(() => { if (session) finish(); }, 6000); return; }
    const id = list[i++]; round.i = i; S.move = id; renderMove(); resetMove();
    const sum = (text(id).steps || []).reduce((a, s) => a + s[1], 0);
    left = 7 + (id === 'settle' ? 30 : Math.round(Math.min(90, Math.max(40, sum)) * (S.range === 'very' ? 0.7 : 1)));
    tipEl.style.display = 'none'; shown = null;
    if (performance.now() >= countUntil) startScript(id); else startScriptAfterCount = true;
  };
  Object.assign(round, {timer: setInterval(() => { if (performance.now() < countUntil) return; if (--left <= 0) next(); if (round) $('round').textContent = `Stop practice (${Math.max(left, 0)}s left on ${nameOf(S.move)})`; }, 1000)});
  round.next = next; next();
};
// big practice buttons
$('again').onclick = () => { if (!script) return; const st = text(script.id).steps || []; say(script.i < st.length ? st[script.i][0] : (script.cue || 'Keep going at your own pace.'), 'teach'); quietUntil = performance.now() + 5000; };
$('nextStep').onclick = () => stepScript(true);
$('nextMove').onclick = () => {
  if (round?.next) { round.next(); return; }
  const i = MOVES.findIndex(m => m.id === S.move), id = MOVES[(i + 1) % MOVES.length].id;
  S.move = id; store.set('move', id); renderMove(); resetMove(); tipEl.style.display = 'none'; shown = null; startScript(id);
};
$('stop2').onclick = finish;

// ---------- summary ----------
const pct = c => c.n ? Math.round(c.good / c.n * 100) : 0;
function analyse(s) {
  const bars = [], good = [], tryNext = [];
  const ms = Object.entries(s.moves).filter(([, m]) => m.secs >= 3);
  for (const [id, m] of ms) {
    const mv = effMove(id), name = nameOf(id), multi = ms.length > 1;
    for (const [cid, c] of Object.entries(m.checks)) {
      const p = pct(c), ch = CHECKS[cid];
      bars.push(`<div class="bar ${p < 60 ? 'low' : ''}"><span>${esc((multi ? name + ': ' : '') + ch.label)}</span><div><i style="width:${p}%"></i></div><b>${p}%</b></div>`);
      if (p >= 85) good.push(`${ch.label}${multi ? ' in ' + name : ''}`);
      else if (p < 70) {
        const cap = c.caution > 0.3 * (c.n - c.good);
        const careTip = cap ? evaluate({[cid]: c.high >= c.low ? 1e6 : -1e6}, mv, {range: 'very'}).find(x => x.id === cid)?.tip : null;
        tryNext.push({p, caution: cap, t: `${name}: ${careTip || (c.low > c.high ? ch.low : ch.high)}`});
      }
    }
    if (mv.kind === 'flow' && m.halves.length >= 2) {
      const avg = m.halves.reduce((a, b) => a + b, 0) / m.halves.length;
      if (avg < mv.minHalf) tryNext.push({p: 50, caution: false, t: `${name}: slow down. You took about ${avg.toFixed(1)}s each way; try ${Math.ceil(mv.minHalf + 1)}s or more.`});
      else good.push(`Slow, steady pace in ${name}, about ${avg.toFixed(1)}s each way`);
    }
    if (m.stops >= 2) tryNext.push({p: 55, caution: false, t: `${name}: keep it flowing. You paused ${m.stops} times.`});
  }
  tryNext.sort((a, b) => (b.caution - a.caution) || (a.p - b.p));
  return {bars, good, tryNext: tryNext.slice(0, 3), moves: ms};
}
let pending = null;
function showSummary(s) {
  const a = analyse(s); pending = {s, a, feel: null, pain: null};
  const reps = a.moves.reduce((n, [, m]) => n + m.reps, 0);
  $('sumTitle').textContent = s.source === 'video' ? 'How the video went' : 'Today\u2019s practice';
  $('sumStats').innerHTML = `<div><span class="big">${Math.max(1, Math.round(s.secs / 60))}</span><small>minutes</small></div><div><span class="big">${a.moves.length}</span><small>movements</small></div><div><span class="big">${reps}</span><small>repetitions counted</small></div>`;
  $('sumBars').innerHTML = a.bars.join('') || '<p class="privacy">Not enough tracking to score. Try more light, or step back so you are fully in view.</p>';
  $('sumGood').innerHTML = (a.good.length ? a.good : ['Showing up and practising. That counts.']).slice(0, 4).map(t => `<li>${esc(t)}</li>`).join('');
  $('sumTry').innerHTML = (a.tryNext.length ? a.tryNext.map(x => x.t) : ['Nothing stood out. Keep going at this pace.']).map(t => `<li>${esc(t)}</li>`).join('');
  for (const g of ['feel', 'pain']) for (const b of $(g).children) b.setAttribute('aria-pressed', 'false');
  $('feelNote').hidden = true; $('saved').textContent = ''; $('save').disabled = false;
  $('summary').hidden = false; $('summary').scrollIntoView({behavior: still.matches ? 'auto' : 'smooth', block: 'start'});
}
for (const g of ['feel', 'pain']) $(g).onclick = e => {
  const b = e.target.closest('button'); if (!b || !pending) return;
  for (const x of $(g).children) x.setAttribute('aria-pressed', String(x === b));
  pending[g] = b.dataset.v;
  const sore = pending.pain === 'sore', worse = pending.feel === 'worse';
  $('feelNote').hidden = !(sore || worse);
  $('feelNote').textContent = sore ? 'Rest today. If the pain is sharp, new or doesn\u2019t settle, contact your surgeon, doctor or physio. Next time try Very gentle or Seated.'
    : 'Thanks for noting it. Next time try a smaller range or fewer repetitions, and mention it to your physio if it keeps happening.';
};

// ---------- history (on this device only) ----------
const HKEY = 'history';
const loadH = () => { const h = store.get(HKEY, []); return Array.isArray(h) ? h : []; };
$('save').onclick = () => {
  if (!pending) return;
  const {s, a, feel, pain} = pending, h = loadH();
  h.push({at: s.start, src: s.source, secs: Math.round(s.secs), range: S.range, mode: S.mode, feel, pain,
    moves: Object.fromEntries(a.moves.map(([id, m]) => [id, {secs: Math.round(m.secs), reps: m.reps,
      pace: m.halves.length ? +(m.halves.reduce((x, y) => x + y, 0) / m.halves.length).toFixed(1) : null,
      form: Object.fromEntries(Object.entries(m.checks).map(([c, v]) => [c, pct(v)]))}])),
    tips: a.tryNext.map(x => x.t)});
  const ok = store.set(HKEY, h.slice(-300));
  $('saved').textContent = ok ? ' Saved on this device.' : ' This browser would not save it (private mode?).';
  $('save').disabled = true; pending = null; renderHistory();
};
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function renderHistory() {
  const h = loadH(), today = new Date(); today.setHours(12, 0, 0, 0);
  const days = [...Array(14)].map((_, i) => { const d = new Date(today); d.setDate(d.getDate() - 13 + i); return d; });
  const mins = days.map(d => h.filter(x => dayKey(x.at) === dayKey(d)).reduce((m, x) => m + x.secs / 60, 0));
  const max = Math.max(10, ...mins);
  $('days').innerHTML = mins.map((m, i) => `<div class="${m ? '' : 'zero'}" style="height:${Math.max(2, m / max * 100)}%" title="${days[i].toDateString()}: ${Math.round(m)} min"></div>`).join('');
  $('dayLabels').innerHTML = days.map((d, i) => `<span>${i % 2 ? '' : d.getDate()}</span>`).join('');
  let streak = 0; for (let i = 13; i >= 0; i--) { if (mins[i]) streak++; else if (i < 13) break; }
  const week = mins.slice(7).reduce((a, b) => a + b, 0);
  $('histStats').innerHTML = `<div><span class="big">${h.length}</span><small>sessions saved</small></div><div><span class="big">${Math.round(week)}</span><small>minutes in the last 7 days</small></div><div><span class="big">${streak}</span><small>day streak</small></div>`;
  const feelW = {better: 'felt better', same: 'felt the same', worse: 'felt worse'}, painW = {none: 'no discomfort', mild: 'a little discomfort', sore: 'sore'};
  $('log').innerHTML = h.slice(-8).reverse().map(x => {
    const names = Object.keys(x.moves || {}).map(nameOf).join(', ');
    const forms = Object.values(x.moves || {}).flatMap(m => Object.values(m.form || {})), avg = forms.length ? Math.round(forms.reduce((a, b) => a + b, 0) / forms.length) : null;
    const d = new Date(x.at);
    return `<li><b>${esc(d.toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'}))}, ${esc(d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}))}</b> · ${Math.max(1, Math.round(x.secs / 60))} min${avg != null ? ` · ${avg}% good form` : ''}
      <small>${esc(names || 'No movements tracked')}${x.feel ? ' · ' + (feelW[x.feel] || '') : ''}${x.pain ? ' · ' + (painW[x.pain] || '') : ''} · ${esc(RANGES[x.range]?.name || '')}</small></li>`;
  }).join('') || '<li class="privacy">No sessions yet. Finish a practice and save it to see it here.</li>';
}
$('copy').onclick = async () => {
  const lines = loadH().map(x => `${new Date(x.at).toLocaleString()} | ${Math.round(x.secs / 60)} min | ${RANGES[x.range]?.name || ''} ${x.mode} | feel: ${x.feel || '-'} | discomfort: ${x.pain || '-'}\n` +
    Object.entries(x.moves || {}).map(([id, m]) => `  ${nameOf(id)}: ${m.reps} reps${m.pace ? `, ${m.pace}s each way` : ''}; ` + Object.entries(m.form || {}).map(([c, p]) => `${CHECKS[c]?.label || c} ${p}%`).join(', ')).join('\n'));
  try { await navigator.clipboard.writeText(lines.join('\n') || 'No sessions yet.'); $('histMsg').textContent = 'Copied. You can paste it into a message to your physio.'; }
  catch { $('histMsg').textContent = 'Copying is blocked in this browser.'; }
};
let clearArmed = 0;
$('clear').onclick = () => {
  if (Date.now() - clearArmed > 5000) { clearArmed = Date.now(); $('clear').textContent = 'Tap again to clear everything'; setTimeout(() => { $('clear').textContent = 'Clear history'; }, 5000); return; }
  store.set(HKEY, []); clearArmed = 0; $('clear').textContent = 'Clear history'; $('histMsg').textContent = 'History cleared.'; renderHistory();
};

// ---------- teach the coach ----------
$('teachMove').innerHTML = MOVES.map(m => `<option value="${m.id}">${esc(nameOf(m.id))}</option>`).join('');
$('teachMove').value = S.move;
$('teacherName').value = store.get('teacherName', '');
$('teacherName').oninput = e => store.set('teacherName', e.target.value);
$('useTeacher').checked = useTeacher;
$('useTeacher').onchange = e => { useTeacher = e.target.checked; store.set('useTeacher', useTeacher); resetMove(); renderMove(); };
const saveTP = () => store.set('teacher', TP);
function renderLearned() {
  const ids = MOVES.map(m => m.id).filter(id => TP[id]?.profile);
  $('learned').innerHTML = ids.map(id => { const x = TP[id], p = x.profile;
    return `<li style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span><b>${esc(nameOf(id))}</b><small style="display:block;color:var(--soft);font-size:14px">${esc(x.by || 'Teacher')} \u00b7 ${esc(new Date(x.at).toLocaleDateString())}${p.pace ? ` \u00b7 ${p.pace}s each way` : ''}</small></span><button type="button" data-del="${id}">Remove</button></li>`; }).join('')
    || '<li class="privacy">None yet. Every movement uses built-in guesses.</li>';
}
$('learned').onclick = e => { const id = e.target.closest('[data-del]')?.dataset.del; if (!id) return; delete TP[id]; saveTP(); renderLearned(); resetMove(); renderMove(); };
function startTeach(source) {
  const id = $('teachMove').value; S.move = id; renderMove();
  teach = {id, by: $('teacherName').value.trim(), frames: [], source};
  $('teachResult').innerHTML = '';
}
$('teachLive').onclick = async () => {
  if (!landmarker) { $('teachMsg').textContent = 'Still loading the pose tracker, one moment…'; return; }
  startTeach('live'); if (!(await startLive())) teach = null;
};
$('teachPick').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (!landmarker) { $('teachMsg').textContent = 'Still loading the pose tracker, one moment…'; return; }
  halt(); startTeach('video'); video.src = URL.createObjectURL(file); S.mirror = false; applyMirror();
  video.onended = () => { video.onended = null; finish(); };
  try { await video.play(); await begin('video', false); $('teachMsg').textContent = 'Learning from the video…'; stage.scrollIntoView({block: 'start'}); }
  catch { teach = null; $('teachMsg').textContent = 'This video could not be played here. Try an MP4 or WebM file.'; }
};
function learnFrom(tc) {
  const r = learnProfile(moveOf(tc.id), tc.frames);
  $('teach').scrollIntoView({behavior: still.matches ? 'auto' : 'smooth', block: 'start'});
  if (r.error) { $('teachMsg').textContent = r.error; return; }
  const p = r.profile, rows = Object.entries(p.ranges).map(([id, v]) => `<li>${esc(CHECKS[id].label)}: ${fmt(v[0], id)} to ${fmt(v[1], id)}</li>`).join('');
  TP[tc.id] = {by: tc.by, at: Date.now(), profile: p}; saveTP(); renderLearned(); resetMove(); renderMove();
  $('teachMsg').textContent = `Learned ${nameOf(tc.id)} from ${tc.by || 'the teacher'}: ${p.secs}s, ${p.reps != null ? p.reps + ' repetitions, ' : ''}${p.pace ? p.pace + 's each way' : 'held still'}. Saved on this device.`;
  $('teachResult').innerHTML = `<ul style="padding-left:20px;margin:6px 0">${rows}</ul>`;
}
// share as a file or text
const packTP = () => JSON.stringify({app: 'tai-chi-coach', kind: 'teacher', v: 1, moves: TP});
$('tExport').onclick = () => {
  if (!Object.keys(TP).length) { $('shareMsg').textContent = 'Nothing recorded yet.'; return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([packTP()], {type: 'application/json'}));
  a.download = `tai-chi-teacher-${($('teacherName').value.trim() || 'recordings').replace(/[^\w-]+/g, '-')}.json`; document.body.append(a); a.click(); a.remove();
  $('shareMsg').textContent = 'File saved. Send it by message or email, then load it on the other phone.';
};
$('tCopy').onclick = async () => {
  if (!Object.keys(TP).length) { $('shareMsg').textContent = 'Nothing recorded yet.'; return; }
  try { await navigator.clipboard.writeText(packTP()); $('shareMsg').textContent = 'Copied. Paste it into a message, then paste it here on the other phone.'; }
  catch { $('shareMsg').textContent = 'Copying is blocked here. Use Download file instead.'; }
};
function importTP(txt) {
  let d; try { d = JSON.parse(txt); } catch { $('shareMsg').textContent = 'That doesn\u2019t look like shared recordings.'; return; }
  if (d?.app !== 'tai-chi-coach' || d.kind !== 'teacher' || typeof d.moves !== 'object') { $('shareMsg').textContent = 'That doesn\u2019t look like shared recordings.'; return; }
  let n = 0;
  for (const [id, x] of Object.entries(d.moves)) {
    if (!MOVES.some(m => m.id === id) || typeof x?.profile?.ranges !== 'object') continue;
    const clean = {}; for (const [c, r] of Object.entries(x.profile.ranges)) if (CHECKS[c] && Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)) clean[c] = r;
    const at = {}; for (const ph of ['a', 'b']) { const src = x.profile.at?.[ph]; if (src && typeof src === 'object') { at[ph] = {}; for (const [c, r] of Object.entries(src)) if (CHECKS[c] && Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)) at[ph][c] = r; } }
    const ph = x.profile.phase, okPh = ph && Number.isFinite(ph.A) && Number.isFinite(ph.B) ? {A: ph.A, B: ph.B} : null;
    const num = v => Number.isFinite(v) ? v : null;
    TP[id] = {by: String(x.by || '').slice(0, 60), at: num(x.at) || Date.now(), profile: {v: 1, ranges: clean, at, phase: okPh, minHalf: num(x.profile.minHalf), pace: num(x.profile.pace), reps: num(x.profile.reps), secs: num(x.profile.secs), frames: num(x.profile.frames)}};
    n++;
  }
  saveTP(); renderLearned(); resetMove(); renderMove();
  $('shareMsg').textContent = n ? `Loaded ${n} movement${n > 1 ? 's' : ''}.` : 'No movements found in that.';
}
$('tImport').onclick = () => importTP($('tImportText').value);
$('tImportFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importTP(await f.text()); };

renderLearned();
resetMove(); renderMove(); renderHistory(); requestAnimationFrame(animate); loadTracker();
}
