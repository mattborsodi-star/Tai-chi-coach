// Form checks for the 7 lesson movements. Pure functions, no DOM, so they can be tested.
// Every range and threshold here is a first guess (not from a teacher or physio) to be tuned.

const P = {nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28};

const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z});
const len = v => Math.hypot(v.x, v.y, v.z);
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2});
const dist = (a, b) => len(sub(a, b));
const deg = r => r * 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angle(a, b, c) {
  const u = sub(a, b), v = sub(c, b);
  return deg(Math.acos(clamp((u.x * v.x + u.y * v.y + u.z * v.z) / (len(u) * len(v) || 1), -1, 1)));
}
const yawOf = (l, r) => { const a = sub(r, l); return deg(Math.atan2(a.z, -a.x)); };
const shW = W => dist(W[P.lSh], W[P.rSh]) || 1;
const torsoLen = W => dist(mid(W[P.lSh], W[P.rSh]), mid(W[P.lHip], W[P.rHip])) || 1;
const height = (W, i) => (mid(W[P.lSh], W[P.rSh]).y - W[i].y) / torsoLen(W); // + is above the shoulders

const ARMS = [P.lSh, P.rSh, P.lEl, P.rEl, P.lWr, P.rWr];
const CORE = [P.lSh, P.rSh, P.lHip, P.rHip];
const LEGS = [P.lHip, P.rHip, P.lKn, P.rKn, P.lAn, P.rAn];

// Signals measured on every frame. W = world landmarks in metres (y down), I = image landmarks 0..1.
export const SIGNALS = {
  torso: {need: CORE, get: W => { const v = sub(mid(W[P.lSh], W[P.rSh]), mid(W[P.lHip], W[P.rHip])); return deg(Math.acos(clamp(-v.y / (len(v) || 1), -1, 1))); }},
  twist: {need: CORE, get: W => { const d = yawOf(W[P.lSh], W[P.rSh]) - yawOf(W[P.lHip], W[P.rHip]); return Math.abs(((d + 540) % 360) - 180); }},
  yaw: {need: CORE, get: W => yawOf(W[P.lSh], W[P.rSh])},
  tilt: {need: [P.lSh, P.rSh], get: (W, I, k) => Math.abs(deg(Math.atan2(I[P.rSh].y - I[P.lSh].y, Math.abs((I[P.rSh].x - I[P.lSh].x) * k) || 1e-6)))},
  hipLevel: {need: [P.lHip, P.rHip], get: (W, I, k) => Math.abs(deg(Math.atan2(I[P.rHip].y - I[P.lHip].y, Math.abs((I[P.rHip].x - I[P.lHip].x) * k) || 1e-6)))},
  leanSide: {need: CORE, get: W => Math.abs(mid(W[P.lSh], W[P.rSh]).x - mid(W[P.lHip], W[P.rHip]).x) / shW(W)},
  knee: {need: LEGS, get: W => (angle(W[P.lHip], W[P.lKn], W[P.lAn]) + angle(W[P.rHip], W[P.rKn], W[P.rAn])) / 2},
  width: {need: [P.lSh, P.rSh, P.lAn, P.rAn], get: W => dist(W[P.lAn], W[P.rAn]) / shW(W)},
  shift: {need: [...CORE, P.lAn, P.rAn], get: W => (mid(W[P.lHip], W[P.rHip]).x - mid(W[P.lAn], W[P.rAn]).x) / shW(W)},
  weight: {need: [...CORE, P.lAn, P.rAn], get: W => Math.abs(mid(W[P.lHip], W[P.rHip]).x - mid(W[P.lAn], W[P.rAn]).x) / shW(W)},
  elbow: {need: ARMS, get: W => (angle(W[P.lSh], W[P.lEl], W[P.lWr]) + angle(W[P.rSh], W[P.rEl], W[P.rWr])) / 2},
  match: {need: ARMS, get: W => Math.abs(angle(W[P.lSh], W[P.lEl], W[P.lWr]) - angle(W[P.rSh], W[P.rEl], W[P.rWr]))},
  hands: {need: [...CORE, P.lWr, P.rWr], get: W => (height(W, P.lWr) + height(W, P.rWr)) / 2},
  top: {need: [...CORE, P.lWr, P.rWr], get: W => Math.max(height(W, P.lWr), height(W, P.rWr))},
  low: {need: [...CORE, P.lWr, P.rWr], get: W => Math.min(height(W, P.lWr), height(W, P.rWr))},
  diff: {need: [...CORE, P.lWr, P.rWr], get: W => height(W, P.lWr) - height(W, P.rWr)},
  even: {need: [...CORE, P.lWr, P.rWr], get: W => Math.abs(height(W, P.lWr) - height(W, P.rWr))},
  apart: {need: [P.lSh, P.rSh, P.lWr, P.rWr], get: W => dist(W[P.lWr], W[P.rWr]) / shW(W)},
  reach: {need: [...CORE, P.lWr, P.rWr], get: W => { const s = mid(W[P.lSh], W[P.rSh]).z; return Math.max(s - W[P.lWr].z, s - W[P.rWr].z) / torsoLen(W); }},
  reachDiff: {need: [...CORE, P.lWr, P.rWr], get: W => (W[P.rWr].z - W[P.lWr].z) / torsoLen(W)},
  footLift: {need: [...CORE, P.lAn, P.rAn], get: W => Math.abs(W[P.lAn].y - W[P.rAn].y) / torsoLen(W)},
  head: {need: [P.nose, P.lEar, P.rEar], get: (W, I) => { const m = (I[P.lEar].x + I[P.rEar].x) / 2, d = Math.abs(I[P.lEar].x - I[P.rEar].x) || 1e-3; return (I[P.nose].x - m) / d; }},
  neck: {need: [P.lEar, P.rEar, P.lSh, P.rSh], get: (W, I, k) => { const e = (I[P.lEar].y + I[P.rEar].y) / 2, s = (I[P.lSh].y + I[P.rSh].y) / 2, w = Math.abs(I[P.lSh].x - I[P.rSh].x) * k || 1e-3; return (s - e) / w; }},
  // shrug is filled in by the app: neck now divided by the person's own relaxed neck length
  shrug: {need: [P.lEar, P.rEar, P.lSh, P.rSh], get: () => null},
};

// Checks shown to the person. pad = how far the Gentle strictness widens a range.
export const CHECKS = {
  torso: {label: 'Spine upright', part: 'torso', pad: 5, unit: '°', high: 'Let your spine grow tall, as if a thread lifts the crown of your head.'},
  twist: {label: 'No twisting', part: 'torso', pad: 6, unit: '°', high: 'Turn your chest back to face the same way as your hips.'},
  tilt: {label: 'Shoulders level', part: 'shoulders', pad: 4, unit: '°', high: 'Let both shoulders settle to the same height.'},
  footLift: {label: 'Foot height', part: 'legs', pad: 0.05, unit: '', legs: true, high: 'Lower the foot a little.'},
  shrug: {label: 'Shoulders relaxed', part: 'shoulders', pad: 0.08, unit: '', low: 'Let your shoulders drop away from your ears.'},
  hipLevel: {label: 'Hips level', part: 'legs', pad: 4, unit: '°', legs: true, high: 'Keep your hips level as the weight moves.'},
  leanSide: {label: 'No side lean', part: 'torso', pad: 0.08, unit: '', high: 'Let your upper body ride on top of your hips. Don\u2019t lean sideways.'},
  knee: {label: 'Knees soft', part: 'legs', pad: 6, unit: '°', legs: true, low: 'Rise up a little. A small bend in the knees is plenty.', high: 'Unlock your knees a little, so they stay soft.'},
  width: {label: 'Stance width', part: 'legs', pad: 0.2, unit: '×', legs: true, low: 'Step your feet a little wider.', high: 'Bring your feet a little closer together.'},
  weight: {label: 'Weight centred', part: 'legs', pad: 0.1, unit: '', legs: true, high: 'Let your weight settle evenly between both feet.'},
  elbow: {label: 'Elbows soft', part: 'arms', pad: 15, unit: '°', low: 'Let your arms open out a little more, rounder and roomier.', high: 'Soften your elbows, keeping a gentle curve in the arms.'},
  match: {label: 'Arms even', part: 'arms', pad: 10, unit: '°', arms2: true, high: 'Let both arms mirror each other.'},
  even: {label: 'Hands level', part: 'arms', pad: 0.12, unit: '', arms2: true, high: 'Let both hands move together, at the same height.'},
  hands: {label: 'Hand height', part: 'arms', pad: 0.15, unit: '', low: 'Let your hands float a little higher.', high: 'Let your hands sink a little lower.'},
  top: {label: 'Upper hand height', part: 'arms', pad: 0.12, unit: '', low: 'Let the upper hand float a little higher.', high: 'Keep the upper hand a little lower.'},
  low: {label: 'Lower hand height', part: 'arms', pad: 0.12, unit: '', low: 'Let the lower hand stop a little higher.', high: 'Let the lower hand sink a little lower.'},
  apart: {label: 'Hands apart', part: 'arms', pad: 0.2, unit: '×', low: 'Let your hands drift a little further apart.', high: 'Bring your hands a little closer together.'},
};

// Range settings, as in the lesson app. k scales how big the movement should be.
export const RANGES = {full: {k: 1, name: 'Full'}, gentle: {k: 0.6, name: 'Gentle'}, very: {k: 0.35, name: 'Very gentle'}};

// Always-on limits in Very gentle. These become cautions and come before any other tip.
export const CARE = {
  torso: {max: 7, tip: 'Come back upright. Leaning or bending forward squeezes the belly, so keep the spine tall.'},
  twist: {max: 10, tip: 'Keep your chest facing forward. Avoid twisting through the middle for now.'},
  knee: {min: 158, tip: 'Rise up a little. In Very gentle, keep the knee bend small and easy.'},
};

const upright = {torso: [0, 10], tilt: [0, 6], shrug: [0.82, 9]};
const legsSoft = {knee: [150, 178]};

// Each movement: checks that apply the whole time, two end positions (a and b) on one signal
// that make one repetition, and checks that apply only at an end position.
// thr(k) gives the [a, b] thresholds for range scale k; two-sided phases use [-t, t].
export const MOVES = [
  {id: 'settle', name: 'Settle and breathe', kind: 'hold', hold: 30,
    always: {...upright, twist: [0, 15], knee: [160, 178], width: [0.5, 1.25], weight: [0, 0.25], elbow: [145, 180], hands: [-1.45, -0.75], match: [0, 20]},
    look: 'Stand still, facing the camera, arms hanging.'},
  {id: 'open', name: 'Opening', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 15], ...legsSoft, width: [0.5, 1.4], even: [0, 0.3]},
    phase: {sig: 'top', thr: k => [-0.75, -0.75 + 0.45 * k], a: 'Arms low', b: 'Arms up'},
    at: {b: {elbow: [130, 180], top: [-1, 0.2], apart: [0.5, 1.5]}},
    very: {top: {max: -0.35, tip: 'In Very gentle, raise your arms only to chest height.'}},
    bigger: 'Let the arms float a little higher, only as far as is comfortable.',
    look: 'Face the camera. Arms float up in front and sink back down.'},
  {id: 'shift', name: 'Shifting weight', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 15], leanSide: [0, 0.18], hipLevel: [0, 7], knee: [145, 178], width: [0.7, 1.7]},
    phase: {sig: 'shift', two: true, thr: k => 0.25 * k, a: 'Weight on one foot', b: 'Weight on the other foot'},
    bigger: 'Let the weight travel a little further toward each foot, if that feels steady.',
    look: 'Face the camera, feet a little wider than hips, and pour your weight side to side.'},
  {id: 'turn', name: 'Turning the waist', kind: 'flow', minHalf: 1.5,
    always: {...upright, leanSide: [0, 0.2], knee: [150, 178], width: [0.5, 1.4]},
    phase: {sig: 'yaw', two: true, thr: k => 28 * k, a: 'Turned one way', b: 'Turned the other way'},
    veryPhase: {sig: 'head', two: true, thr: () => 0.25, a: 'Head turned one way', b: 'Head turned the other way'},
    bigger: 'Let the turn be a touch bigger, only if it stays easy.',
    look: 'Face the camera and turn gently side to side. In Very gentle, turn only the head and eyes.'},
  {id: 'cloud', name: 'Cloud hands', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 40], leanSide: [0, 0.18], knee: [145, 178], width: [0.7, 1.7], top: [-1.2, 0.35]},
    phase: {sig: 'diff', two: true, thr: k => 0.15 + 0.35 * k, a: 'Left hand up', b: 'Right hand up'},
    very: {top: {max: -0.3, tip: 'In Very gentle, keep the upper hand no higher than your chest.'}},
    bigger: 'Let the upper hand drift a little higher and the lower hand a little lower.',
    look: 'Face the camera. One hand at face height, one low, swapping as you shift.'},
  {id: 'brush', name: 'Brush knee', kind: 'flow', minHalf: 2,
    always: {...upright, leanSide: [0, 0.2], knee: [140, 178], top: [-1, 0.1]},
    phase: {sig: 'reach', thr: k => [0.35, 0.35 + 0.4 * k], a: 'Weight back', b: 'Push forward'},
    at: {b: {elbow: [120, 178], top: [-0.6, 0.05]}},
    very: {low: {min: -1.25, tip: 'No reaching down. Let the brushing hand stop at the top of your thigh.'},
      top: {max: -0.15, tip: 'In Very gentle, push only to chest height.'}},
    bigger: 'Let the push travel a little further forward, with the weight, not the shoulder.',
    look: 'Face the camera at a slight angle. Push forward as the weight moves forward.'},
  {id: 'horse', name: 'Part the wild horse\u2019s mane', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 35], leanSide: [0, 0.2], knee: [145, 178], width: [0.7, 1.7], top: [-1.2, 0.35]},
    phase: {sig: 'diff', two: true, thr: k => 0.2 + 0.4 * k, a: 'Left hand rising', b: 'Right hand rising'},
    very: {top: {max: -0.3, tip: 'In Very gentle, keep both hands no higher than your chest.'}},
    bigger: 'Let the rising hand sweep a little higher, to eye height, if it feels easy.',
    look: 'Face the camera. One hand sweeps up and forward while the other presses down.'},
  {id: 'monkey', name: 'Repulse the monkey', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 30], leanSide: [0, 0.2], knee: [150, 178], top: [-1.2, 0.25]},
    phase: {sig: 'reachDiff', two: true, thr: k => 0.15 + 0.3 * k, a: 'Left hand forward', b: 'Right hand forward'},
    very: {top: {max: -0.05, tip: 'In Very gentle, keep both hands below shoulder height.'}},
    bigger: 'Let the forward hand reach a little further, with a soft elbow.',
    look: 'Face the camera at a slight angle. One hand pushes forward as the other draws back.'},
  {id: 'rooster', name: 'Golden rooster', kind: 'flow', minHalf: 2,
    always: {...upright, twist: [0, 15], leanSide: [0, 0.3], top: [-1.3, 0.2]},
    phase: {sig: 'footLift', thr: k => [0.04, 0.04 + 0.3 * k], a: 'Both feet down', b: 'Foot lifted'},
    veryPhase: {sig: 'footLift', thr: () => [0.03, 0.07], a: 'Both heels down', b: 'Heel lifted'},
    very: {footLift: {max: 0.1, tip: 'In Very gentle, lift only the heel and keep the toes on the floor. Raising the knee works the belly.'}},
    bigger: 'If you are steady and holding support, let the foot lift a little more.',
    look: 'Stand side-on to a chair, facing the camera, and hold the chair.'},
  {id: 'sparrow', name: 'Grasp the sparrow\u2019s tail', kind: 'flow', minHalf: 2,
    always: {...upright, twist: [0, 30], leanSide: [0, 0.2], knee: [140, 178], top: [-1.2, 0.1]},
    phase: {sig: 'reach', thr: k => [0.35, 0.35 + 0.4 * k], a: 'Hands back', b: 'Press or push forward'},
    at: {b: {elbow: [110, 178]}},
    very: {top: {max: -0.1, tip: 'In Very gentle, keep the hands at chest height or lower.'}},
    bigger: 'Let the press and push travel a little further, moving from the legs.',
    look: 'Face the camera at a slight angle. The hands roll back, then press and push forward.'},
  {id: 'close', name: 'Closing', kind: 'flow', minHalf: 2.5,
    always: {...upright, twist: [0, 15], knee: [155, 178], width: [0.5, 1.3], even: [0, 0.3]},
    phase: {sig: 'apart', thr: k => [1.3, 1.3 + 1.2 * k], a: 'Hands gathered', b: 'Arms wide'},
    at: {a: {hands: [-1.2, -0.45]}},
    bigger: 'Let the arms float a little wider, only as far as is comfortable.',
    look: 'Face the camera. Arms float out to the sides and gather in front of the belly.'},
];

export const LEVELS = {gentle: 1, standard: 0, precise: -0.5};

// Measure every signal for one frame. Returns {name: number|null}.
export function measure(W, I, aspect, minVis = 0.5) {
  const out = {};
  for (const [id, s] of Object.entries(SIGNALS)) {
    out[id] = s.need.every(i => (I[i].visibility ?? 1) >= minVis) ? s.get(W, I, aspect) : null;
  }
  return out;
}

export function phaseSpec(move, range) {
  const p = range === 'very' && move.veryPhase ? move.veryPhase : move.phase;
  if (!p) return null;
  const t = p.thr(RANGES[range]?.k ?? 1);
  return {...p, A: p.two ? -t : t[0], B: p.two ? t : t[1]};
}

// Which end position a value is at, or null in between. Hysteresis keeps it from flickering.
export function phaseOf(value, spec, prev) {
  if (value == null || !spec) return prev ?? null;
  const h = Math.abs(spec.B - spec.A) * 0.1;
  if (value <= spec.A + (prev === 'a' ? h : 0)) return 'a';
  if (value >= spec.B - (prev === 'b' ? h : 0)) return 'b';
  return null;
}

// Compare signals to a movement. Returns [{id, label, value, lo, hi, state, dev, tip, caution}].
export function evaluate(values, move, {level = 'standard', seated = false, support = false, range = 'full', phase = null} = {}) {
  const want = {...move.always, ...(phase && move.at?.[phase])};
  const caps = range === 'very' ? {...CARE, ...move.very} : {};
  for (const id of Object.keys(caps)) if (!want[id]) want[id] = [-1e9, 1e9];
  const res = [];
  for (const [id, r] of Object.entries(want)) {
    const c = CHECKS[id];
    if (!c || (seated && c.legs) || (support && c.arms2)) continue;
    const pad = c.pad * (LEVELS[level] ?? 0);
    let lo = r[0] === 0 || r[0] < -1e8 ? r[0] : r[0] - pad, hi = r[1] > 1e8 ? r[1] : r[1] + pad;
    const k = caps[id];
    if (k?.max != null) hi = Math.min(hi, k.max);
    if (k?.min != null) lo = Math.max(lo, k.min);
    if (lo >= hi) lo = hi - 1e-3;
    const v = values[id];
    let state = 'good', dev = 0;
    if (v == null) state = 'unseen';
    else if (v < lo) { state = 'low'; dev = (lo - v) / c.pad; }
    else if (v > hi) { state = 'high'; dev = (v - hi) / c.pad; }
    let tip = state === 'low' ? c.low : state === 'high' ? c.high : null, caution = false;
    if (k && ((state === 'high' && k.max != null) || (state === 'low' && k.min != null))) { tip = k.tip; caution = true; }
    if (id === 'twist' && move.id === 'turn' && range === 'very' && state === 'high') tip = 'Keep the body facing forward. Turn only your head and eyes.';
    if (r[0] < -1e8 && r[1] > 1e8 && !caution) continue; // a cap that is not hit is not listed
    res.push({id, label: c.label, value: v, lo, hi, state, dev, tip, caution});
  }
  return res;
}

// Rep counter and tempo for flowing movements. Feed it one frame at a time (t in ms).
export function makeFlow(move, range) {
  const spec = phaseSpec(move, range);
  const f = {spec, phase: null, last: null, lastAt: 0, reps: 0, halves: [], amp: [Infinity, -Infinity], ampSince: 0};
  f.step = (value, t) => {
    if (!spec || value == null) return {phase: f.phase, rep: false, half: null};
    if (!f.ampSince) f.ampSince = t;
    f.amp = [Math.min(f.amp[0], value), Math.max(f.amp[1], value)];
    const ph = phaseOf(value, spec, f.phase);
    let rep = false, half = null;
    if (ph && ph !== f.last) {
      if (f.last) { half = (t - f.lastAt) / 1000; f.halves.push(half); if (ph === 'a') { f.reps++; rep = true; } }
      f.last = ph; f.lastAt = t; f.amp = [value, value]; f.ampSince = t;
    }
    f.phase = ph;
    return {phase: ph, rep, half};
  };
  // true when the person has been moving for a while but has not reached the other end
  f.tooSmall = t => {
    if (!spec) return false;
    const span = Math.abs(spec.B - spec.A), got = f.amp[1] - f.amp[0];
    return t - f.ampSince > 9000 && got > 0.25 * span && got < 0.8 * span;
  };
  return f;
}

// Which movement a recorded frame looks most like, among those given.
export function closestMove(values, moves, opts) {
  let best = moves[0], bestScore = Infinity;
  for (const m of moves) {
    const sc = evaluate(values, m, opts).reduce((s, x) => s + (x.state === 'unseen' ? 0.5 : Math.min(x.dev, 4)), 0);
    if (sc < bestScore) { bestScore = sc; best = m; }
  }
  return best;
}

// ---------- learning from a teacher's recording ----------
const quant = (arr, q) => { const a = arr.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); if (!a.length) return null; const i = (a.length - 1) * q, lo = Math.floor(i); return a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * (i - lo); };
const NOLEARN = new Set(['shrug']); // measured against the person's own relaxed shoulders instead

// frames: [{t: ms, v: {signal: value}}] from one recording of one movement.
// Returns {profile} or {error}. A profile holds the teacher's own ranges, phase thresholds and pace.
export function learnProfile(move, frames) {
  const seen = frames.filter(f => f.v.torso != null);
  if (seen.length < 90) return {error: 'Not enough of the teacher was in view. Record again with the whole body visible for at least 10 seconds.'};
  const prof = {v: 1, frames: seen.length, secs: Math.round((seen.at(-1).t - seen[0].t) / 1000), ranges: {}, at: {}, phase: null, minHalf: null};
  const rangeOf = (id, fs) => {
    const c = CHECKS[id], vals = fs.map(f => f.v[id]); const lo = quant(vals, 0.05), hi = quant(vals, 0.95);
    if (lo == null || vals.filter(v => v != null).length < 20) return null;
    const def = move.always[id] || move.at?.a?.[id] || move.at?.b?.[id] || [0, 1];
    return [def[0] === 0 ? 0 : +(lo - c.pad * 0.5).toFixed(3), +(hi + c.pad * 0.5).toFixed(3)];
  };
  for (const id of Object.keys(move.always)) if (!NOLEARN.has(id)) { const r = rangeOf(id, seen); if (r) prof.ranges[id] = r; }
  // a straighter knee than the teacher's is fine for smaller ranges, as long as it isn't locked
  if (prof.ranges.knee) prof.ranges.knee[1] = Math.max(prof.ranges.knee[1], 178);
  const p = move.phase;
  if (p) {
    const vals = seen.map(f => f.v[p.sig]), lo = quant(vals, 0.05), hi = quant(vals, 0.95);
    if (lo == null) return {error: 'Could not follow the movement. Record again facing the camera.'};
    let A, B;
    if (p.two) { const t = 0.6 * Math.min(Math.abs(lo), Math.abs(hi)); A = -t; B = t; if (t < 0.02 || lo > 0 || hi < 0) return {error: 'The movement didn\u2019t go clearly to both sides. Record again with 3 to 5 full repetitions.'}; }
    else { const span = hi - lo; A = lo + 0.3 * span; B = hi - 0.3 * span; if (span <= 0) return {error: 'The movement was too small to learn from. Record again with 3 to 5 full repetitions.'}; }
    prof.phase = {A: +A.toFixed(3), B: +B.toFixed(3)};
    // which frames are at each end, for the end-position checks, and the teacher's pace
    const spec = {...p, A, B}, f = {last: null, lastAt: 0, ph: null}, halves = [], ends = {a: [], b: []};
    for (const fr of seen) {
      const ph = phaseOf(fr.v[p.sig], spec, f.ph); f.ph = ph;
      if (ph) ends[ph].push(fr);
      if (ph && ph !== f.last) { if (f.last) halves.push((fr.t - f.lastAt) / 1000); f.last = ph; f.lastAt = fr.t; }
    }
    if (halves.length < 3) return {error: 'I counted fewer than 2 repetitions. Record again with 3 to 5 slow repetitions.'};
    prof.reps = Math.floor(halves.length / 2);
    prof.pace = +quant(halves, 0.5).toFixed(1);
    prof.minHalf = +(prof.pace * 0.6).toFixed(1);
    for (const ph of ['a', 'b']) if (move.at?.[ph]) {
      prof.at[ph] = {};
      for (const id of Object.keys(move.at[ph])) { const r = rangeOf(id, ends[ph]); if (r) prof.at[ph][id] = r; }
    }
  }
  return {profile: prof};
}

// A copy of the movement that uses the teacher's profile. Very gentle limits still apply in evaluate.
export function applyProfile(move, prof) {
  if (!prof) return move;
  const m = {...move, always: {...move.always, ...prof.ranges}, at: {...move.at}, learned: true};
  for (const ph of Object.keys(prof.at || {})) m.at[ph] = {...(move.at?.[ph] || {}), ...prof.at[ph]};
  if (prof.phase && move.phase) {
    const {A, B} = prof.phase;
    m.phase = {...move.phase, thr: move.phase.two ? k => B * Math.max(0.35, k) : k => [A, A + (B - A) * Math.max(0.35, k)]};
  }
  if (prof.minHalf) m.minHalf = prof.minHalf;
  return m;
}
