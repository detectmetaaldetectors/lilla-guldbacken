// Kleine geluidjes, gemaakt in de browser zelf (geen geluidsbestanden nodig).

let ctx = null;
let master = null;
let water = null;
let waterGain = null;
let muted = false;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  return ctx;
}

export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
}

let vibrate = true;
export function setVibrate(v) { vibrate = v; }
/** Korte tril-feedback, als de telefoon dat kan en de speler het aan heeft staan. */
export function buzz(pattern) {
  if (!vibrate) return;
  try { navigator.vibrate?.(pattern); } catch { /* niet ondersteund */ }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.8;
}

function noiseBuffer(seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.04 * w) / 1.04; // bruinige ruis, zachter dan wit
    d[i] = last * 3.2;
  }
  return buf;
}

function startWater() {
  if (water || !ensure()) return;
  water = ctx.createBufferSource();
  water.buffer = noiseBuffer(3);
  water.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  bp.Q.value = 0.7;
  waterGain = ctx.createGain();
  waterGain.gain.value = 0;
  water.connect(bp).connect(waterGain).connect(master);
  water.start();
}

/** Hoe hard het water klotst in de pan (0..1). */
export function setSwirl(amount) {
  if (!ctx) return;
  startWater();
  const v = Math.min(0.55, amount * 0.45);
  waterGain.gain.setTargetAtTime(v, ctx.currentTime, 0.08);
}

// Water dat uit de pan in de beek valt: een dun straaltje klinkt hoog en zacht,
// een volle straal voller en lager. Gemaakt van dezelfde ruis, met een eigen filter.
let pour = null; let pourGain = null; let pourFilter = null; let pourSet = -1; let nextDrip = 0;
function startPour() {
  if (pour || !ensure()) return;
  pour = ctx.createBufferSource();
  pour.buffer = noiseBuffer(2.3);
  pour.loop = true;
  pourFilter = ctx.createBiquadFilter();
  pourFilter.type = 'bandpass';
  pourFilter.frequency.value = 2600;
  pourFilter.Q.value = 0.9;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 500;
  pourGain = ctx.createGain();
  pourGain.gain.value = 0;
  pour.connect(pourFilter).connect(hp).connect(pourGain).connect(master);
  pour.start();
}

/** Hoeveel water er over de rand stroomt (0 = niets, 1 = volle straal). */
export function setPour(amount) {
  if (!ctx) return;
  let a = Math.max(0, Math.min(1.2, amount));
  if (a < 0.03) a = 0; // een laatste dun laagje maakt geen geluid
  if (a === 0 && !pour) return;
  startPour();
  const t = ctx.currentTime;
  if (Math.abs(a - pourSet) > 0.01 || (a === 0 && pourSet !== 0)) {
    pourSet = a;
    pourGain.gain.setTargetAtTime(a === 0 ? 0 : 0.04 + 0.3 * Math.min(1, a), t, 0.07);
    pourFilter.frequency.setTargetAtTime(3000 - 1500 * Math.min(1, a), t, 0.1);
  }
  // losse druppels: vooral bij een dun straaltje, als de straal uiteenvalt
  if (a > 0.01 && t >= nextDrip) {
    nextDrip = t + (0.05 + Math.random() * 0.22) / (0.4 + a);
    drip(0.35 + 0.65 * (1 - Math.min(1, a)));
  }
}

/** Eén druppel die in het water valt: een kort, snel stijgend toontje. */
export function drip(vol = 0.5) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  const f0 = 700 + Math.random() * 900;
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f0 * (1.5 + Math.random() * 0.5), t + 0.05);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.035 * vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.09);
}

function tone(freq, start, dur, type = 'sine', vol = 0.25) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export function plink(kind = 'gold') {
  if (!ensure()) return;
  const t = ctx.currentTime;
  if (kind === 'nugget' || kind === 'rare') {
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.08, 0.6, 'sine', 0.18));
  } else if (kind === 'gold') {
    tone(1318 + Math.random() * 200, t, 0.35, 'sine', 0.2);
    tone(2637, t + 0.02, 0.2, 'sine', 0.05);
  } else {
    tone(660 + Math.random() * 120, t, 0.25, 'triangle', 0.15);
  }
}

export function coins() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.06, 0.25, 'triangle', 0.12));
}

export function thud() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(180, t);
  o.frequency.exponentialRampToValueAtTime(60, t + 0.15);
  g.gain.setValueAtTime(0.3, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.25);
}

export function scoop() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(0.5);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.5, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  s.connect(f).connect(g).connect(master);
  s.start(t);
}

export function purr() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lg = ctx.createGain();
  const g = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.value = 55;
  lfo.frequency.value = 24;
  lg.gain.value = 0.08;
  lfo.connect(lg).connect(g.gain);
  g.gain.setValueAtTime(0.06, t);
  g.gain.linearRampToValueAtTime(0, t + 1.2);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 300;
  o.connect(f).connect(g).connect(master);
  o.start(t); lfo.start(t);
  o.stop(t + 1.3); lfo.stop(t + 1.3);
}

/** Een kort, vriendelijk blafje (twee korte stoten die in toon zakken). */
export function woof() {
  if (!ensure()) return;
  const t0 = ctx.currentTime;
  for (const [dt, f0] of [[0, 420], [0.16, 380]]) {
    const t = t0 + dt;
    const o = ctx.createOscillator(); const g = ctx.createGain(); const f = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.11);
    f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(f).connect(g).connect(master);
    o.start(t); o.stop(t + 0.15);
  }
}

export function chime() {
  if (!ensure()) return;
  const t = ctx.currentTime;
  [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.12, 0.9, 'sine', 0.12));
}
