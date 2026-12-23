// De goudpan in vijf echte stappen:
// 1 zeven, 2 onderdompelen en klei losmaken, 3 schudden (het goud zakt), 4 kantelen en spoelen
// (water en licht zand stromen over de voorrand), 5 rondjes draaien en het goud opzuigen.
import { FINDS, LIGHTS } from './data.js';
import { artImage } from './art.js';
import { PanWater, MAX_TILT, SIDE_TILT, DIP_TILT, V_FULL } from './water.js';

// Bijvullen in de beek: hoe lang het duurt (seconden) en onder welke vulling de pan het doet.
// Water scheppen doet de speler zelf (scoopWater): zo lang duurt het.
const DIP_TIME = 1.8;
const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

// De armen van de speler: twee tekeningen, passend bij de kleine en de grote pan.
// cx, cy, r = midden en straal van de pan in de tekening (1024 x 1024).
const ARMS = {
  klein: { img: 'arms-klein', cx: 512, cy: 511.5, r: 170 },
  groot: { img: 'arms-groot', cx: 512, cy: 514, r: 278 },
};
const SMALL_RATIO = 170 / 278; // kleine pan t.o.v. de grote
// Grote pan: meer grind per pan, dus meer van alles; zeven en wassen duren wat langer.
export const LARGE = { volume: 1.5, sieveSpeed: 0.75, washSpeed: 0.85, shakeSpeed: 0.8 };
const RAW_SAND = 330; // korrels licht zand in een gewone schep
const RAW_DUST = 30; // stof in een gewone schep, ongeveer
// Concentraat uit de goot: zoveel zie je in de pan per korrel uit de goot. Een gewone pan toont 330 korrels licht
// zand voor de ongeveer 800 die de goot in een pan-inhoud telt. `most` = hooguit; meer zwart zand past niet in het 3D-beeld.
const CONCENTRATE = {
  sand: { share: 0.4, most: 600 }, black: { share: 0.4, most: 200 },
  stones: { share: 0.06, most: 12 }, pebbles: { share: 0.03, most: 6 }, lumps: { share: 0.1, most: 6 },
};
// In een pan met werkzones ligt altijd minstens dit deel van een gewone schep aan licht zand. Anders kun je hem
// optillen voordat je stof kon vangen. Het hangt niet af van het stof: dat zou verraden of het erin zit.
const MIN_SAND = 0.4;
const shown = (kind, amount) => Math.min(CONCENTRATE[kind].most, Math.ceil(amount * CONCENTRATE[kind].share));

// XP-pan: vier werkzones. Hoeken in graden in de pan zelf, met de klok mee vanaf 12 uur
// (gemeten op de tekening pan-xp). Rond de pan liggen ze zo: grof, fijn, glad, snakeskin.
const ZONE_ORDER = ['coarse', 'fine', 'smooth', 'snake'];
const ZONE_CENTER = { coarse: 199, fine: 301, smooth: 8, snake: 86 };
const PERFECT_ORDER = ['coarse', 'fine', 'snake', 'smooth']; // 1, 2, 4, 3
function zoneAtDeg(a) {
  a = ((a % 360) + 360) % 360;
  if (a >= 128 && a < 270) return 'coarse';
  if (a >= 270 && a < 332) return 'fine';
  if (a >= 44 && a < 128) return 'snake';
  return 'smooth';
}
// Hoe snel iets (per seconde, bij vol kantelen) over de voorrand spoelt als die zone voorop ligt.
// 60 = meteen weg, zoals bij een gewone pan. Ribbels houden het zware spul vast.
const EXIT_RATE = {
  coarse: { sand: 60, black: 12, pebble: 60, grain: 0.8, flake: 0.25, picker: 0.1, nugget: 0.05, other: 0.4 },
  fine: { sand: 12, black: 20, pebble: 60, grain: 0.3, flake: 0.15, picker: 0.08, nugget: 0.05, other: 0.3 },
  snake: { sand: 0.4, black: 8, pebble: 60, grain: 0.3, flake: 0.15, picker: 0.08, nugget: 0.05, other: 0.3 },
  smooth: null, // glad: alles spoelt meteen weg, net als bij een gewone pan
};
function partClass(p) {
  if (p.kind === 'sand' || p.kind === 'black' || p.kind === 'pebble') return p.kind;
  if (p.type === 'flake' || p.type === 'grain' || p.type === 'picker' || p.type === 'nugget') return p.type;
  return p.type ? 'other' : 'sand';
}
// Goudstof (alleen de XP-pan): hoe snel los stof per zone wegspoelt, hoe snel snakeskin het vangt
// en hoeveel licht zand er hooguit nog mag zijn voordat snakeskin het stof kan vasthouden.
const DUST = { loose: { coarse: 0.015, fine: 0.015, snake: 0.01, smooth: 0.3 }, catch: 0.3, maxSand: 0.35, wrongOrder: 0.5 };
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
import * as audio from './audio.js';
import { t } from './i18n.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function pickWeighted(table) {
  const entries = Object.entries(table);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
  return entries[0][0];
}

function shapePoints(n, wobble) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 - wobble + Math.random() * wobble * 2;
    pts.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  return pts;
}

function inDisk(rMax) {
  const a = Math.random() * TAU; const r = Math.sqrt(Math.random()) * rMax;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

// Hoe snel het grind door de zeef valt (kleiner = langzamer; 1 was de oude snelheid).
const SIEVE_PACE = 0.45;
// Tikken in de laatste stap (bij vol kantelen): hoe ver het goud per tik naar de getikte rand loopt,
// en hoe ver het zwarte zand daarbij de andere kant op achterblijft.
const TAP_HOP = 0.09;
const TAP_LAG = 0.03;

// Hoe makkelijk iets meespoelt (1 = licht zand) en hoe diep het wil zakken bij schudden (0 = bodem).
// Goud: hoe kleiner, hoe makkelijker het meespoelt (korrel < flake < picker < klompje).
const MOBILITY = { gold_grain: 0.35, gold_flake: 0.22, gold_picker: 0.12, gold_nugget: 0.05, gem: 0.4, ore: 0.3, relic: 0.25 };
// Zwart zand is heel fijn: elke korrel in de simulatie is een plukje van een paar spikkels.
// sp = [dx, dy, grootte] per spikkel, in pan-eenheden rond de korrel.
function blackGrain(x, y, i, z = Math.random(), k = rand(0.7, 1.3)) {
  const sp = [];
  for (let j = 0; j < 9; j++) { const a = Math.random() * TAU; const r = Math.sqrt(Math.random()) * 0.04; sp.push([Math.cos(a) * r, Math.sin(a) * r, rand(0.5, 1)]); }
  return { x, y, z, kind: 'black', c: i % 2 ? '#24211e' : '#34302b', s: rand(1.3, 2.1), w: 0.3, k, fall: null, a: 1, sp };
}
const BIG_RELICS = ['fossil', 'meteorite'];

// Optillen kan pas als het lichte zand vrijwel helemaal weg is (deel van wat erin zat).
const READY_SAND = 0.04;
// Hoe snel zand bij schudden van de wand terugzakt naar de bodem (deel per seconde bij stevig schudden).
const SETTLE = 0.1;
// Betere pannen spoelen sneller, maar niet in verhouding: het verschil met de eerste pan telt voor ruim de helft.
const washPower = (w) => 1 + (w - 1) * 0.55;

export class Pan {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.stage = 'empty';
    this.grains = []; this.pebbles = []; this.finds = []; this.stones = []; this.lumps = []; this.roots = [];
    this.fx = []; this.floaters = []; this.plume = []; this.sed = 0;
    this.water = new PanWater(); this.dip = 0; this.flow = 0;
    this.time = 0;
    this.shake = 0; this.tilt = 0; this.touchTilt = 0; this.holdShake = false; this.holdTilt = false; this.holdSieve = false; this.holdKnead = false;
    this.sensorTilt = 0;
    this.spin = 0; this.swirlAngle = 0; this.energy = 0; this.dir = 1; this.swirlTotal = 0;
    this.sieveEnergy = 0;
    this.rot = 0; this.rotTarget = 0; this.dust = null; this.dustPend = null; this.tapKick = 0;
    this.sensorSide = 0; this.touchSide = 0; this.side = 0;
    this.zoneTime = { coarse: 0, fine: 0, smooth: 0, snake: 0 }; this.zoneOrder = []; this.snakeSpecks = [];
    this.wobX = 0; this.wobY = 0;
    this.pointer = null;
    this.running = false;
    this.fixed = false; this.emptyLoad = false; // fixed: er ligt een vaste lading uit de goot in de pan
    this.collected = 0; // hoe vaak er uit deze pan is opgeraapt
    this._hintT = 0;
    this.bindPointer();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
  }

  get opts() { return this.hooks.getOptions(); }
  get phase() { return this.stage; }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cx = this.w / 2;
    this.cy = this.h * 0.47;
    this._needView = true;
    // grote pan: handen net binnen het beeld; kleine pan is kleiner (zelfde handen)
    const outer = Math.min(this.w * 0.37, this.h * 0.46);
    this.Rl = Math.max(46, outer / 1.12);
  }

  // Tijdens een pan blijft de maat die je schepte gelden, ook als je in de winkel van pan wisselt.
  // XP-pan met werkzones (vast vanaf het scheppen, net als de maat)
  get zones() { return this.stage !== 'empty' && this.panZones !== undefined ? this.panZones : !!this.opts.pan?.zones; }
  get large() { return this.stage !== 'empty' && this.panLarge !== undefined ? this.panLarge : !!this.opts.large; }
  // Straal van de pan die je nu gebruikt; de zeef is altijd even groot als de grote pan.
  get Rp() { return this.large ? this.Rl : this.Rl * SMALL_RATIO; }
  get R() { return this.stage === 'sieve' || this.stage === 'stones' ? this.Rl : this.Rp; }
  // Vondsten, kiezels en klei blijven goed zichtbaar, ook in de kleine pan.
  get unitP() { return Math.max(this.Rp / 150, 0.8); }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** 3D-weergave aan (een Pan3DView) of uit (null): dan tekent de pan weer in 2D. */
  setView(view) { this.view = view || null; this._needView = true; }

  stop() { this.running = false; cancelAnimationFrame(this.raf); audio.setSwirl(0); audio.setPour(0); }

  setStage(s) {
    if (s === this.stage) return;
    this.stage = s;
    this.hooks.onPhase?.(s);
  }

  // ---------- Stap 0: grind scheppen ----------
  scoop() {
    if (this.stage !== 'empty') return;
    const o = this.opts; const loc = o.location;
    this.setupPan(o);
    if (this.panZones) { const pool = randInt(26, 34); this.dust = { pool, loose: pool, held: 0 }; } else this.dust = null;
    this.makeSnakeSpecks();
    const vol = this.panLarge ? LARGE.volume : 1;
    this.addSand(loc.sand, Math.round(RAW_SAND * vol), Math.round(34 * vol));
    this.addStones(Math.round(randInt(5, 8) * vol));
    this.addPebbles(randInt(2, 4) + (this.large ? randInt(1, 2) : 0));
    // vondsten
    const n = Math.round((randInt(loc.finds[0], loc.finds[1]) + o.pan.bonus) * vol);
    this.finds = []; this.sieveFinds = [];
    let hasGold = false;
    for (let i = 0; i < n; i++) {
      const type = pickWeighted(loc.table);
      if (FINDS[type].kind === 'gold') hasGold = true;
      this.addFind(type);
    }
    if (!hasGold) this.finds.push(this.makeFind('grain'));
    // in het donker helpt een lamp: je ziet net iets meer (en met UV lichten edelstenen op)
    const L = this.lightNow(o);
    if (L) {
      if (Math.random() < L.find) this.finds.push(this.makeFind(pickWeighted(loc.table)));
      if (L.gem && Math.random() < L.gem) {
        const gems = Object.keys(loc.table).filter((k) => FINDS[k].kind === 'gem');
        const g = this.makeFind(gems.length ? gems[randInt(0, gems.length - 1)] : 'quartz');
        g.s *= 0.8; g.uv = true; // klein, maar onder UV goed te zien
        this.finds.push(g);
      }
    }
    this.panLight = L;
    // een tevreden hond snuffelt af en toe iets extra's op
    if (o.dogFind && Math.random() < o.dogFind) { this.finds.push(this.makeFind(pickWeighted(loc.table))); this.hooks.onDogFind?.(); }
    this.addLumps(randInt(3, 5) + (this.large ? 1 : 0));
    // soms zit een vondst verstopt in een kleiklont
    if (this.finds.length > 1 && Math.random() < 0.6) {
      const f = this.finds[0]; f.inLump = true; this.lumps[0].hide = f;
    }
    this.addRoots(randInt(1, 2));
    this.startSieving();
  }

  /** De maat en de zones van de pan, vast tot hij weer leeg is. */
  setupPan(o) {
    this.fixed = false; this.emptyLoad = false; this.collected = 0;
    this.panLarge = !!o.large;
    this.panZones = !!o.pan.zones;
    this.rot = 0; this.rotTarget = 0;
    this.zoneTime = { coarse: 0, fine: 0, smooth: 0, snake: 0 }; this.zoneOrder = [];
    this.dustPend = null; this.touchSide = 0; this.side = 0;
  }

  makeSnakeSpecks() {
    this.snakeSpecks = Array.from({ length: 30 }, () => ({ a: rand(52, 120) * Math.PI / 180, r: rand(0.66, 0.9), s: rand(0.7, 1.2), tw: Math.random() * TAU }));
  }

  addSand(colors, sand, black) {
    this.grains = [];
    for (let i = 0; i < sand; i++) {
      const [x, y] = inDisk(0.82);
      this.grains.push({ x, y, z: Math.random(), kind: 'sand', c: colors[i % colors.length], s: rand(1.6, 3.3), w: 1, k: rand(0.7, 1.3), fall: null, a: 1 });
    }
    for (let i = 0; i < black; i++) {
      const [x, y] = inDisk(0.8);
      this.grains.push(blackGrain(x, y, i));
    }
    this.initialSand = sand;
  }

  // grote stenen blijven in de zeef liggen
  addStones(n) {
    this.stones = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisk(0.68);
      const g = randInt(100, 150);
      this.stones.push({ x, y, s: rand(15, 22) * (this.Rl / 150), c: `rgb(${g},${g - 6},${g - 14})`, pts: shapePoints(10, 0.15), rot: Math.random() * TAU, out: null });
    }
  }

  // middelgrote steentjes vallen door de zeef en moet je later uit de pan tikken
  addPebbles(n) {
    this.pebbles = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisk(0.7);
      const g = randInt(95, 140);
      this.pebbles.push({ x, y, z: rand(0.3, 0.9), s: rand(7, 10) * this.unitP, c: `rgb(${g},${g - 8},${g - 16})`, pts: shapePoints(9, 0.18), rot: Math.random() * TAU, out: null, w: 0.3 });
    }
  }

  // kleiklonten en wortels voor stap 2
  addLumps(n) {
    this.lumps = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisk(0.62);
      this.lumps.push({ x, y, s: rand(13, 19) * this.unitP, hp: 3, pts: shapePoints(10, 0.2), hit: 0, hide: null });
    }
  }

  addRoots(n) {
    this.roots = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = inDisk(0.5);
      this.roots.push({ x, y, a: Math.random() * TAU, len: rand(0.35, 0.55), out: null, bends: [rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)] });
    }
  }

  /** Legt een nieuwe vondst in de pan of in de zeef. */
  addFind(type) {
    const f = this.makeFind(type);
    // grote schatten en klompjes blijven in de zeef liggen, onder de modder
    if (BIG_RELICS.includes(type) || type === 'nugget') {
      if (type === 'nugget') f.dirt = 1;
      f.mudS = Math.max(f.s * 1.5, rand(11, 14) * (this.Rl / 150)); // de modderklont eromheen lijkt op een kleine steen
      this.sieveFinds.push(f);
    } else this.finds.push(f);
    return f;
  }

  resetWash() {
    this.lostThisPan = 0;
    this.warnedLoss = false;
    clearTimeout(this._washT); this._washT = null;
    this.water.fill(0); this.dip = 0; this.dipIn = 0; this._scoopAt = null; this._dryT = 0; this._dryAt = -99;
    this.shake = 0; this.tilt = 0; this.touchTilt = 0; this.energy = 0; this.swirlTotal = 0;
  }

  startSieving() {
    this.resetWash();
    audio.scoop();
    this.splash(this.cx, this.cy, 14, '#b89c74');
    this.setStage('sieve');
  }

  // ---------- Een portie concentraat uit de goot ----------
  /**
   * Vult de lege pan met precies deze vondsten [{ id, type, count }] en dit zand { light, heavy, gravel, clay }.
   * Er komt niets bij: geen geluk, geen lamp, geen hond. Geeft false als dat niet kan; dan verandert er niets.
   */
  loadConcentrate({ finds, bulk }) {
    if (this.stage !== 'empty') return false;
    const single = finds.filter((f) => f.type !== 'dust');
    if (single.some((f) => f.count > 1)) return false; // alleen stof komt met meer tegelijk
    const o = this.opts;
    this.setupPan(o);
    this.fixed = true;
    // zonder werkzones vang je geen stof: dan hoort het ook niet in de lading
    const pool = this.panZones ? finds.reduce((sum, f) => sum + (f.type === 'dust' ? f.count : 0), 0) : 0;
    this.dust = pool > 0 ? { pool, loose: pool, held: 0 } : null;
    this.makeSnakeSpecks();
    this.emptyLoad = !single.length && !pool && Object.values(bulk).every((n) => n === 0);
    const minSand = this.panZones && !this.emptyLoad ? Math.ceil(MIN_SAND * RAW_SAND * (this.panLarge ? LARGE.volume : 1)) : 0;
    this.addSand(o.location.sand, Math.max(minSand, shown('sand', bulk.light)), shown('black', bulk.heavy));
    this.addStones(shown('stones', bulk.gravel));
    this.addPebbles(shown('pebbles', bulk.gravel));
    this.finds = []; this.sieveFinds = [];
    // de goot heeft de vondsten al schoon gespoeld: in de zeef zie je meteen wat het is
    for (const f of single) Object.assign(this.addFind(f.type), { src: f.id, clean: true, dirt: 0 });
    this.panLight = this.lightNow(o);
    this.addLumps(shown('lumps', bulk.clay));
    this.addRoots(bulk.clay > 0 ? randInt(1, 2) : 0);
    if (this.emptyLoad) {
      // niets te wassen: meteen naar het einde
      this.resetWash();
      this.setStage('reveal');
      this.checkDone();
    } else this.startSieving();
    return true;
  }

  /** Haalt de pan meteen leeg en meldt niets: wie dit roept, regelt zelf wat er met de inhoud gebeurt. */
  abandon() {
    for (const timer of [this._st, this._sk, this._washT, this._doneT]) clearTimeout(timer);
    this.resetWash();
    this.clearPan();
    this.sieveFinds = [];
    this.fixed = false;
    this.pointer = null; this.holdTilt = false; this.holdShake = false; this.holdSieve = false; this.holdKnead = false;
    this.stage = 'empty';
  }

  clearPan() {
    this.grains = []; this.pebbles = []; this.finds = []; this.stones = []; this.lumps = []; this.roots = [];
    this.dust = null; this.dustPend = null; this.touchSide = 0;
  }

  /** Het einde van elke pan: leegmaken en melden. Een vaste lading meldt alles in onDone, ook als alles wegspoelde. */
  finish(washedOut) {
    const zones = this.panZones ? Object.values(this.zoneTime).filter((v) => v > 1.5).length : 0;
    this.clearPan();
    this.setStage('empty');
    const done = { lost: this.lostThisPan, large: this.panLarge, zones };
    if (this.fixed) {
      this.hooks.onDone?.({ ...done, fixed: true, empty: this.emptyLoad, washedOut, collected: this.collected });
      if (this.stage === 'empty') this.fixed = false; // onDone kan de pan al opnieuw gevuld hebben
      return;
    }
    if (washedOut) this.hooks.onWashedOut?.();
    this.hooks.onDone?.(washedOut ? { ...done, washedOut } : done);
  }

  /** Meldt wat er is opgeraapt; `src` is het nummer van het pakketje bij een vaste lading. */
  collect(type, n, src) {
    this.collected++;
    this.hooks.onCollect?.(type, n, src);
  }

  makeFind(type) {
    const f = FINDS[type];
    const [x, y] = inDisk(0.7);
    const big = type === 'nugget' || type === 'meteorite';
    let mob = MOBILITY[f.kind] ?? 0.3;
    if (f.kind === 'gold') mob = MOBILITY['gold_' + type] ?? MOBILITY.gold_nugget;
    return {
      type, x, y, z: rand(0.2, 1), s: rand(f.size[0], f.size[1]) * this.unitP,
      rot: Math.random() * TAU, pts: shapePoints(big ? 11 : type === 'picker' ? 9 : 7, type === 'flake' ? 0.45 : 0.25),
      exposure: 0, taken: null, lost: null, glint: Math.random() * TAU, w: mob,
      target: f.kind === 'gold' ? 0 : f.kind === 'gem' ? 0.35 : 0.25, gold: f.kind === 'gold',
    };
  }

  // ---------- Invoer ----------
  bindPointer() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      audio.unlock();
      c.setPointerCapture?.(e.pointerId);
      const p = this.local(e);
      this.pointer = { id: e.pointerId, x: p.x, y: p.y, sx: p.x, sy: p.y, moved: 0 };
    });
    c.addEventListener('pointermove', (e) => {
      const pr = this.pointer;
      if (!pr || pr.id !== e.pointerId) return;
      const p = this.local(e);
      const dx = p.x - pr.x; const dy = p.y - pr.y;
      const d = Math.hypot(dx, dy);
      pr.moved += d;
      const R = this.R;
      if (this.stage === 'sieve') {
        this.sieveEnergy = Math.min(2, this.sieveEnergy + (d / R) * 1.3);
      } else if (this.stage === 'stones') {
        // over een modderige steen wrijven spoelt de modder eraf: dan zie je of het een klompje is
        for (const f of this.sieveFinds) {
          if (f.type !== 'nugget' || f.taken || f.discarded || !(f.dirt > 0)) continue;
          const [fx, fy] = this.toScreen(f.x, f.y);
          if (Math.hypot(fx - p.x, fy - p.y) < f.s * 2.4 + 18) {
            f.dirt = Math.max(0, f.dirt - (d / R) * 1.6);
            if (Math.random() < 0.3) this.splash(fx, fy, 1, '#9fc7d6');
          }
        }
      } else if (this.stage === 'soak') {
        // over een kleiklont wrijven maakt hem los
        for (const l of this.lumps) {
          if (l.hp <= 0) continue;
          const [lx, ly] = this.toScreen(l.x, l.y);
          if (Math.hypot(lx - p.x, ly - p.y) < l.s * 1.6) { l.rub = (l.rub || 0) + d / R; if (l.rub > 0.5) { l.rub = 0; this.hitLump(l); } }
        }
      } else if (this.stage === 'pan' || this.stage === 'ready') {
        // heen en weer = schudden, omhoog = kantelen (de voorrand gaat het water in)
        if (Math.abs(dx) > Math.abs(dy) * 1.2) this.shake = Math.min(1.6, this.shake + (Math.abs(dx) / R) * 1.5);
        else {
          const flat = this.touchTilt === 0;
          this.touchTilt = clamp(this.touchTilt - (dy / R) * 1.4, 0, 1);
          // omlaag vegen terwijl de pan al vlak ligt = water scheppen (één keer per veeg)
          if (flat && dy > 0) { pr.down = (pr.down || 0) + dy; if (pr.down > R * 0.3) { pr.down = -1e9; this.scoopWater(); } } else if (dy < 0) pr.down = 0;
        }
      } else if (this.stage === 'reveal') {
        // zijwaarts vegen kantelt de pan naar links of rechts (zoals de telefoon kantelen);
        // met tikken loopt het goud dan naar de hoge rand, weg van het zwarte zand
        this.touchSide = clamp(this.touchSide + (dx / R) * 1.6, -1, 1);
      }
      pr.x = p.x; pr.y = p.y;
    });
    const end = (e) => {
      const pr = this.pointer;
      if (!pr || pr.id !== e.pointerId) return;
      this.pointer = null;
      this.touchTilt = 0; // loslaten: de pan komt weer plat
      // behalve de zijwaartse kanteling in de laatste stap: die blijft staan tot je op de pan tikt
      if (this.stage !== 'reveal') this.touchSide = 0;
      if (pr.moved < 14) this.tap(pr.sx, pr.sy);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', () => { this.pointer = null; this.touchTilt = 0; });
  }

  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // Pan-coördinaten (eenheidscirkel) naar het scherm, met kanteling en schudden.
  get sy() { return 1 - this.tilt * 0.28; }
  get pcx() { return this.cx + this.wobX; }
  get sx() { return 1 - Math.abs(this.side || 0) * 0.08; }
  get pcy() { return this.cy + this.wobY - this.tilt * this.R * 0.1; }
  toScreen(x, y) {
    if (this.view) return this.view.project(this, x, y);
    if (this.rot) { const c = Math.cos(this.rot); const s = Math.sin(this.rot); const rx = x * c - y * s; y = x * s + y * c; x = rx; }
    return [this.pcx + x * this.R * this.sx, this.pcy + y * this.R * this.sy];
  }

  tap(x, y) {
    const near = (list, ok, minR, fac) => {
      let best = null; let bd = Infinity;
      for (const it of list) {
        if (!ok(it)) continue;
        const [px, py] = this.toScreen(it.x, it.y);
        const d = Math.hypot(px - x, py - y);
        if (d < Math.max(minR, it.s * fac) && d < bd) { bd = d; best = it; }
      }
      return best;
    };
    if (this.stage === 'empty') {
      if (Math.hypot(x - this.cx, y - this.cy) < this.R * 1.1) this.hooks.onEmptyTap?.();
      return;
    }
    if (this.stage === 'stones' || this.stage === 'sieve') {
      // een bijzondere vondst ziet eruit als een modderige steen tot je hem oppakt
      const f = this.stage === 'stones' && near(this.sieveFinds, (s) => !s.taken && !s.discarded, 26, 2.2);
      if (f) {
        // een klompje dat nog onder de modder zit, lijkt een steen: dan gooi je het weg
        if (f.type === 'nugget' && f.dirt > 0.6) this.discardNugget(f);
        else this.take(f, f.clean ? '' : t('pan.notStone'));
        this.checkStones();
        return;
      }
      const s = near(this.stones, (s) => !s.out, 26, 1.4);
      if (s && this.stage === 'stones') { this.toss(s); this.checkStones(); }
      return;
    }
    if (this.stage === 'soak') {
      const r = near(this.roots.map((rt) => ({ ...rt, s: 30, ref: rt })), (rt) => !rt.ref.out, 34, 1);
      if (r) { this.pullRoot(r.ref); return; }
      const l = near(this.lumps, (l) => l.hp > 0, 26, 1.6);
      if (l) this.hitLump(l);
      return;
    }
    if (this.stage === 'pan' || this.stage === 'ready') {
      // onder water en zand kun je niets pakken, alleen kiezels eruit pikken
      const p = near(this.pebbles, (p) => !p.out, 26, 1.8);
      if (p) { this.toss(p); return; }
      if (this.zones) this.tapZone(x, y);
      return;
    }
    if (this.stage === 'reveal') {
      if (this.dustPend && this.dustPend.sep >= 1 && this.nearDustLine(x, y)) { this.collectDust(); return; }
      const f = near(this.finds, (f) => !f.taken && !f.lost && f.exposure > 0.7, 28, 2.4);
      if (f) { this.take(f); return; }
      // tik op de pan: weer plat leggen na het opzij vegen
      if (this.touchSide) { this.touchSide = 0; return; }
      const hidden = near(this.finds, (f) => !f.taken && !f.lost, 30, 2.4);
      if (hidden) this.hooks.onCovered?.();
    }
  }

  toss(s) {
    const [px, py] = this.toScreen(s.x, s.y);
    const ang = Math.atan2(py - this.cy, px - this.cx) + rand(-0.4, 0.4);
    s.out = { x: px, y: py, vx: Math.cos(ang) * 420, vy: Math.sin(ang) * 420 - 240, t: 0 };
    audio.thud();
    audio.buzz(8);
  }

  /** Ligt er nog iets in de zeef: stenen, vondsten? */
  get sieveLeft() {
    return { stones: this.stones.some((s) => !s.out), finds: (this.sieveFinds || []).some((f) => !f.taken && !f.discarded) };
  }

  tossAllStones() {
    for (const f of this.sieveFinds) {
      if (f.taken || f.discarded || f.clean) continue; // een schone vondst raap je zelf op
      if (f.type === 'nugget' && f.dirt > 0.6) this.discardNugget(f); else this.take(f);
    }
    for (const s of this.stones) if (!s.out) this.toss(s);
    this.checkStones();
  }

  // Een klompje dat je niet herkende, vliegt samen met de stenen weg.
  discardNugget(f) {
    f.discarded = true;
    const m = f.mud || { pts: shapePoints(10, 0.15), rot: 0, s: f.mudS || f.s * 1.5, c: '#86705a' };
    const stone = { x: f.x, y: f.y, s: m.s, c: m.c, pts: m.pts, rot: m.rot, out: null };
    this.stones.push(stone);
    this.toss(stone);
    // de hond kan het klompje terugbrengen: dan is het niet verloren
    if (this.hooks.onNuggetLost?.() === true) this.collect('nugget', 1, f.src);
    else { this.lostThisPan++; this.reportLost(f); }
  }

  /** Een vondst uit een vaste lading is voorgoed weg: dat wordt meteen gemeld, met het nummer van het pakketje. */
  reportLost(f) {
    if (this.fixed) this.hooks.onLost?.(f.src);
  }

  checkStones() {
    if (this.stage !== 'stones') return;
    const left = this.sieveLeft;
    if (!left.stones && !left.finds) {
      clearTimeout(this._st);
      this._st = setTimeout(() => this.fillPan(), 500);
    } else if (this.fixed) this.hooks.onSieve?.(left);
  }

  fillPan() {
    // het gezeefde grind gaat de pan in, onder water
    for (const g of this.grains) { const [x, y] = inDisk(0.8); g.x = x; g.y = y; g.fall = null; g.a = 1; }
    this.splash(this.cx, this.cy, 22, '#9fc7d6');
    audio.scoop();
    this.water.fill(1);
    this.setStage('soak');
    this.checkSoak(); // zonder klei en wortels valt er niets te kneden
  }

  hitLump(l) {
    if (l.hp <= 0) return;
    l.hp--; l.hit = 0.25;
    const [x, y] = this.toScreen(l.x, l.y);
    this.splash(x, y, 8, '#7a5a3a');
    audio.thud();
    audio.buzz(6);
    if (l.hp <= 0) {
      // de klei valt uit elkaar in zand
      for (let i = 0; i < 14; i++) this.grains.push({ x: l.x + rand(-0.06, 0.06), y: l.y + rand(-0.06, 0.06), z: Math.random(), kind: 'sand', c: '#8f6e4c', s: rand(1.6, 3), w: 1, k: rand(0.7, 1.3), fall: null, a: 1 });
      this.initialSand += 14;
      if (l.hide) { l.hide.inLump = false; l.hide.x = l.x; l.hide.y = l.y; l.hide.z = 0.9; }
    }
    this.checkSoak();
  }

  pullRoot(r) {
    const [x, y] = this.toScreen(r.x, r.y);
    r.out = { x, y, vx: rand(-150, 150), vy: -380, t: 0 };
    audio.thud();
    this.checkSoak();
  }

  kneadStep() {
    const l = this.lumps.find((q) => q.hp > 0);
    if (l) this.hitLump(l);
    else { const r = this.roots.find((q) => !q.out); if (r) this.pullRoot(r); }
  }

  checkSoak() {
    if (this.stage === 'soak' && this.lumps.every((l) => l.hp <= 0) && this.roots.every((r) => r.out)) {
      clearTimeout(this._sk);
      this._sk = setTimeout(() => this.setStage('pan'), 400);
    }
  }

  liftPan() {
    if (this.stage !== 'ready') return;
    // het laatste lichte zand is weg; alleen zwart zand en een lepel water blijven
    for (const g of this.grains) if (g.kind === 'sand') g.fadeOut = true;
    for (const g of this.grains) if (g.kind === 'black') { const [x, y] = inDisk(0.45); g.x = x; g.y = y; g.z = 1; }
    for (const f of this.finds) {
      if (f.taken || f.lost) continue;
      const [x, y] = inDisk(0.4); f.x = x; f.y = y; f.z = 0.5; f.exposure = 0;
      // het zware zwarte zand ligt bovenop het goud; je moet het eerst opzij draaien
      for (let i = 0; i < 6; i++) {
        this.grains.push(blackGrain(x + rand(-0.06, 0.06), y + rand(-0.06, 0.06), i, 1, rand(0.6, 1.1)));
      }
    }
    this.tilt = 0; this.touchTilt = 0; this.shake = 0;
    this.water.fill(0.1); this.dip = 0;
    this.swirlTotal = 0;
    this.rotTarget = this.rot + angDiff(0, this.rot);
    if (this.zones && this.dust) this.startDust();
    this.setStage('reveal');
    this.checkWashedOut();
  }

  take(f, prefix = '') {
    const [x, y] = this.toScreen(f.x, f.y);
    f.taken = { x, y, t: 0 };
    const info = FINDS[f.type];
    audio.plink(f.type === 'nugget' || info.price >= 100 ? 'rare' : info.kind === 'gold' ? 'gold' : 'gem');
    audio.buzz(info.price >= 100 ? [10, 40, 20] : 12);
    this.floaters.push({ x, y: y - 10, text: `${prefix}+ ${t(`find.${f.type}`)}`, t: 0, rare: info.price >= 100 });
    this.collect(f.type, 1, f.src);
    this.checkDone();
  }

  takeAll() {
    if (this.stage !== 'reveal') return;
    const open = this.finds.filter((f) => !f.taken && !f.lost && f.exposure > 0.7);
    const dustReady = this.dustPend && this.dustPend.sep >= 1;
    if (!open.length && !dustReady) { this.hooks.onCovered?.(); return; }
    for (const f of open) this.take(f);
    if (dustReady) this.collectDust();
  }

  /** Is er nog iets te halen? Vondsten in de pan, of goudstof (XP-pan) dat nog gevangen kan worden. */
  nothingLeft() {
    if (!this.finds.every((f) => f.taken || f.lost)) return false;
    if (this.stage === 'reveal') return !this.dustPend;
    return !(this.zones && this.dust); // bij de XP-pan kan er nog stof in de pan zitten
  }

  // Alles is weggespoeld en er is niets opgeraapt: de ronde eindigt, zodat je opnieuw kunt scheppen.
  checkWashedOut() {
    if (this._washT || !['pan', 'ready', 'reveal'].includes(this.stage)) return;
    if (!this.nothingLeft() || this.finds.some((f) => f.taken)) return;
    this._washT = setTimeout(() => {
      this._washT = null;
      if (!['pan', 'ready', 'reveal'].includes(this.stage) || !this.nothingLeft()) return;
      this.holdTilt = false; this.holdShake = false;
      this.finish(true);
    }, 900);
  }

  checkDone() {
    if (this.stage === 'reveal' && !this.dustPend && this.finds.every((f) => f.taken || f.lost)) {
      this.touchSide = 0; // alles is eruit: de pan komt weer recht
      clearTimeout(this._doneT);
      this._doneT = setTimeout(() => this.finish(false), 750);
    }
  }

  splash(x, y, n, c) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU; const v = rand(40, 160);
      this.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rand(0.4, 0.8), t: 0, c, s: rand(1.5, 3.5) });
    }
  }

  /** De lamp die nu helpt: in het donker, of overdag alleen de UV-lamp (mineralen lichten op). */
  lightNow(o = this.opts) {
    if (!o.light) return null;
    if ((o.night || 0) >= 0.3) return { key: o.light, ...LIGHTS[o.light] };
    if (o.light === 'uvlamp') return { key: 'uvlamp', uvDay: true, find: 0, dust: 0, gem: 0, glint: false };
    return null;
  }

  // ---------- XP-pan: zones en goudstof ----------
  zoneAtTop() { return zoneAtDeg(-this.rot * 180 / Math.PI); }
  zoneTarget() { return zoneAtDeg(-this.rotTarget * 180 / Math.PI); }
  setZone(key) {
    const want = -ZONE_CENTER[key] * Math.PI / 180;
    this.rotTarget = this.rot + angDiff(want, this.rot);
  }
  /** Draai een zone verder: dir +1 = met de klok mee (↷), -1 = tegen de klok in (↶). */
  turnStep(dir) {
    const cur = zoneAtDeg(-this.rotTarget * 180 / Math.PI);
    this.setZone(ZONE_ORDER[(ZONE_ORDER.indexOf(cur) - dir + 4) % 4]);
  }
  /** Tik op een zone van de rand: die zone draait naar boven. */
  tapZone(x, y) {
    if (this.view) {
      const q = this.view.unproject(this, x, y);
      if (q && q.r >= 0.6 && q.r <= 1.12) this.setZone(zoneAtDeg(q.deg));
      return;
    }
    const dx = x - this.pcx; const dy = (y - this.pcy) / this.sy;
    const r = Math.hypot(dx, dy) / this.R;
    if (r < 0.6 || r > 1.12) return;
    this.setZone(zoneAtDeg(Math.atan2(dx, -dy) * 180 / Math.PI - this.rot * 180 / Math.PI));
  }
  // Het stof zit los in het zand en spoelt makkelijk weg. Snakeskin vangt het, maar pas als het
  // meeste lichte zand weg is (eerst grof, dan fijn). De gladde zone spoelt los stof snel weg.
  updateDust(f, sand, dt) {
    const zk = this.zoneAtTop();
    this.zoneTime[zk] += dt * f;
    if (this.zoneTime[zk] > 0.4 && !this.zoneOrder.includes(zk)) this.zoneOrder.push(zk);
    const D = this.dust;
    D.loose *= Math.exp(-DUST.loose[zk] * f * dt);
    if (zk === 'snake' && f > 0.05 && sand <= DUST.maxSand) {
      const mv = D.loose * (1 - Math.exp(-DUST.catch * (1 - 0.6 * f) * dt));
      D.loose -= mv; D.held += mv;
    }
    if (zk === 'smooth') D.held *= Math.exp(-(f > 0.8 ? 0.1 : 0.01) * f * dt);
  }
  /** Hoe vol snakeskin glinstert, van 0 tot 1. Een vaste lading met één stofje glinstert niet als een volle pan. */
  get dustGlow() {
    const { held, pool } = this.dust;
    return Math.min(1, held / (this.fixed ? Math.max(pool, RAW_DUST) : pool));
  }
  startDust() {
    const D = this.dust;
    const perfect = PERFECT_ORDER.every((z, i) => this.zoneOrder[i] === z);
    // alleen stof dat snakeskin echt vasthoudt, blijft over; los stof spoelt bij het optillen weg
    const lamp = this.panLight?.dust || 0; // met een hoofdlamp zie je meer glinsterend stof
    // een vaste lading geeft wat er gevangen is, afgerond: geen straf, geen extra, en één stofje telt ook
    const n = this.fixed ? Math.min(D.pool, Math.round(D.held)) : Math.round(D.held * (perfect ? 1 : DUST.wrongOrder) * (1 + lamp));
    this.dustResult = { n, perfect, order: [...this.zoneOrder] };
    if (this.fixed && n < D.pool) this.hooks.onDustLost?.(D.pool - n); // wat nu niet gevangen is, is weg
    if (n < (this.fixed ? 1 : 2)) return;
    const line = [];
    const cnt = Math.min(110, Math.max(36, Math.round(n * 3.6)));
    for (let i = 0; i < cnt; i++) {
      const u = (i / (cnt - 1)) * 2 - 1;
      // hx, hy = waar het stof begint (onder het zwarte zand); u en rr = zijn plek in het randje
      const hx = u * 0.42 + rand(-0.012, 0.012); const hy = 0.16 + 0.09 * u * u + rand(-0.018, 0.018);
      line.push({ x: hx, y: hy, hx, hy, u, rr: 0.41 + rand(-0.015, 0.015), s: rand(0.7, 1.25), c: Math.random() < 0.5 ? '#f4c84a' : '#ffe08a', tw: Math.random() * TAU });
    }
    const cover = [];
    for (let i = 0; i < 90; i++) {
      const u = rand(-1.05, 1.05);
      const hx = u * 0.42 + rand(-0.03, 0.03); const hy = 0.16 + 0.09 * u * u + rand(-0.05, 0.05);
      // het zwarte zand blijft liggen: het schuift hooguit een klein stukje van de getikte rand af
      cover.push({ hx, hy, dx: -rand(0.01, 0.06), dy: rand(-0.02, 0.03), s: rand(0.6, 1.1), c: i % 2 ? '#24211e' : '#34302b' });
    }
    this.dustPend = { n, sep: 0, line, cover, lastTap: -9, run: 0, loose: false, sideS: 0 };
    this.hooks.onDustFound?.(n);
  }
  /** Eén tik tegen de rand (sensor of knop). Snelle tikjes achter elkaar schudden het goud los. */
  registerTap() {
    if (this.stage !== 'reveal') return false;
    // Je tikt tegen de hoge rand van de schuine pan. Bij elke tik loopt het zware goud een stukje
    // naar die rand toe; het zwarte zand trilt alleen wat en blijft achter. Niets gaat over de rand.
    const tilted = Math.min(1, Math.abs(this.side) / 0.35);
    const tapS = -Math.sign(this.side || 0); // de kant waartegen getikt wordt
    for (const g of this.grains) {
      if (g.fadeOut || g.kind !== 'black') continue;
      // het zwarte zand schuift hooguit tot de lage kant van de bodem, niet de wand op
      g.x += (g.x * -tapS < 0.3 ? -tapS * TAP_LAG * tilted * g.k : 0) + rand(-0.006, 0.006);
      g.y += rand(-0.006, 0.006);
      const r = Math.hypot(g.x, g.y);
      if (r > 0.9) { g.x *= 0.9 / r; g.y *= 0.9 / r; }
    }
    for (const fd of this.finds) {
      if (fd.taken || fd.lost || fd.inLump) continue;
      fd.x += tapS * TAP_HOP * tilted * (fd.gold ? 1 : 0.5) + rand(-0.004, 0.004);
      fd.y += rand(-0.004, 0.004);
      const r = Math.hypot(fd.x, fd.y);
      // goud is zwaar en blijft op de vlakke bodem; mineralen zijn lichter en komen een stuk de wand op
      // (elk stukje stopt op zijn eigen plek langs die rand, zodat ze niet op een hoopje komen)
      const lim = fd.gold ? 0.36 : 0.74;
      if (r > lim) { fd.y = clamp(fd.y, -lim * 0.95, lim * 0.95); fd.x = Math.sign(fd.x || tapS) * Math.sqrt(lim * lim - fd.y * fd.y); }
    }
    this.tapKick = 1;
    const D = this.dustPend;
    if (!D || D.sep >= 1) { audio.thud(); return true; }
    const gap = this.time - D.lastTap;
    D.lastTap = this.time;
    D.run = gap < 0.45 ? D.run + 1 : 1;
    // gekanteld tikken scheidt het goud; plat tikken helpt maar een beetje
    // (drie reeksen van een stuk of tien snelle tikjes met de pan schuin zijn genoeg)
    D.sep = Math.min(1, D.sep + (gap < 0.45 ? 0.036 : 0.02) * (0.25 + 0.75 * tilted));
    const [x, y] = this.toScreen(0, 0.2);
    this.splash(x + rand(-40, 40), y, 3, '#2a2622');
    audio.thud();
    audio.buzz(6);
    if (D.sep >= 1 && !D.loose) { D.loose = true; audio.chime(); this.hooks.onDustLoose?.(); }
    return true;
  }
  nearDustLine(x, y) {
    return this.dustPend.line.some((p) => { const [px, py] = this.toScreen(p.x, p.y); return Math.hypot(px - x, py - y) < 26; });
  }
  collectDust() {
    const D = this.dustPend;
    if (!D || D.sep < 1) return;
    const [x, y] = this.toScreen(0, 0.2);
    this.collect('dust', D.n, this.fixed ? 'dust' : undefined);
    this.floaters.push({ x, y: y - 10, text: `+ ${D.n} ${t('find.dust')}`, t: 0, rare: true });
    audio.plink('rare');
    audio.buzz([10, 40, 20]);
    this.dustPend = null; this.touchSide = 0;
    this.checkDone();
  }

  // Meters voor het scherm: hoe goed het goud gezakt is en hoeveel licht zand er nog is.
  meters() {
    const gold = this.finds.filter((f) => f.gold && !f.taken && !f.lost && !f.inLump);
    const settled = gold.length ? 1 - gold.reduce((s, f) => s + f.z, 0) / gold.length : 1;
    const sand = this.grains.filter((g) => g.kind === 'sand').length;
    return { settled: clamp(settled, 0, 1), sand: clamp(sand / (this.initialSand || 1), 0, 1), tilt: this.tilt, dust: this.dustPend ? this.dustPend.sep : null,
      water: clamp(this.water.frac, 0, 1), dry: (this._thinT || 0) > 0.9 };
  }


  /** De speler schept nieuw water (telefoon naar je toe kantelen, omlaag vegen of de waterknop). */
  scoopWater() {
    if ((this.stage !== 'pan' && this.stage !== 'ready') || this.dip > 0 || this.water.frac >= 0.97) return false;
    this._scoopAt = this.time;
    return true;
  }

  // Het water in de pan volgt de stand van de pan (dezelfde hoeken als waarmee de pan getekend wordt).
  stepWater(dt, shake, filling = false) {
    const rx = -(this.tilt || 0) * MAX_TILT - this.dipTilt * DIP_TILT;
    const rz = -(this.side || 0) * SIDE_TILT - ((this.wobX || 0) / (this.Rl || 1)) * 0.25;
    this.water.step(dt, rx, rz, shake, this.time, filling);
  }

  // Bijvullen in twee bewegingen die in elkaar overlopen (elk 0..1):
  // de voorrand gaat schuin naar beneden, en de pan zakt tot die rand net onder water is.
  get dipTilt() { const p = this.dip || 0; return p > 0 ? smooth(0, 0.3, p) * (1 - smooth(0.62, 0.92, p)) : 0; }
  get dipLow() { const p = this.dip || 0; return p > 0 ? smooth(0.05, 0.38, p) * (1 - smooth(0.7, 1, p)) : 0; }

  // ---------- Natuurkunde ----------
  update(dt) {
    this.time += dt;
    const o = this.opts;
    const st = this.stage;
    const sensorShake = this.sensorShake || 0;
    this.sensorShake = 0;
    // de pan draait rustig naar de gekozen zone
    if (this.rot !== this.rotTarget) {
      const d = angDiff(this.rotTarget, this.rot);
      this.rot = Math.abs(d) < 1e-3 ? this.rotTarget : this.rot + d * Math.min(1, dt * 7);
    }

    if (st === 'sieve') {
      if (this.holdSieve) this.sieveEnergy = Math.min(1.4, this.sieveEnergy + dt * 3);
      this.sieveEnergy = Math.min(2, this.sieveEnergy + sensorShake);
      this.sieveEnergy *= Math.exp(-dt * 2.5);
      const E = this.sieveEnergy;
      const speed = (o.xpSieve ? 3.0 : o.sieve ? 2.2 : 1.2) * SIEVE_PACE * E * (this.large ? LARGE.sieveSpeed : 1);
      let fallen = 0;
      for (const g of this.grains) {
        if (g.fall === null && Math.random() < speed * dt * 0.9) g.fall = 0;
        if (g.fall !== null) { g.fall += dt; fallen++; }
        else { g.x += (Math.random() - 0.5) * E * 0.01; g.y += (Math.random() - 0.5) * E * 0.01; }
      }
      // bij het zeven spoelt de modder langzaam van een klompje af
      const frac = this.grains.length ? fallen / this.grains.length : 1;
      for (const f of this.sieveFinds) if (f.type === 'nugget' && !f.taken) f.dirt = Math.min(f.dirt, 1 - 0.38 * Math.min(1, frac / 0.93));
      this.wobX = Math.sin(this.time * 28) * Math.min(5, E * 4);
      this.wobY = 0;
      if (frac > 0.93) {
        for (const g of this.grains) if (g.fall === null) g.fall = 0;
        this.setStage('stones');
        this.checkStones(); // een lege zeef is meteen klaar
      }
    } else if (st === 'soak') {
      this.wobX = 0; this.wobY = 0;
      if (this.holdKnead) { this._kn = (this._kn || 0) + dt; if (this._kn > 0.28) { this._kn = 0; this.kneadStep(); } }
      for (const l of this.lumps) l.hit = Math.max(0, l.hit - dt);
    } else if (st === 'pan' || st === 'ready') {
      // schudden
      if (this.holdShake) this.shake = Math.min(1.3, this.shake + dt * 3.5);
      this.shake = Math.min(1.6, this.shake + sensorShake);
      this.shake *= Math.exp(-dt * 2.6);
      const S = this.shake;
      // kantelen
      const target = Math.max(this.touchTilt, this.holdTilt ? 1 : 0, this.sensorTilt || 0);
      // kantelen gaat rustig (zo komt het water als een straaltje, niet als een golf); terug gaat vlot
      this.tilt += (target - this.tilt) * Math.min(1, dt * (target > this.tilt ? 3.5 : 6));
      const T = this.tilt;
      // Water scheppen: de speler laat de voorrand schuin in de beek zakken (scoopWater). Het water
      // loopt er rustig in en de pan komt weer recht omhoog. Het gebeurt nooit vanzelf.
      if (this.dip > 0) {
        // zonder 3D-beeld is het zakken niet te zien: dan gaat bijvullen vlot
        this.dip = Math.min(1, this.dip + dt / (this.view ? DIP_TIME : 0.6));
        const k = smooth(0.3, 0.88, this.dip);
        this.water.v = this._dipV0 + (V_FULL - this._dipV0) * k;
        // het water loopt het hardst naar binnen halverwege: dan klinkt het zachte geklok
        this.dipIn = Math.sin(Math.PI * k);
        if (this.dip >= 1) { this.dip = 0; this.dipIn = 0; this.water.fill(1); }
      } else if (this._scoopAt != null) {
        // gevraagd om te scheppen: begin zodra de pan vlak ligt (binnen anderhalve seconde, anders vervalt het)
        if (this.time - this._scoopAt > 1.5 || this.water.frac >= 0.97) this._scoopAt = null;
        else if (target < 0.1 && T < 0.2) { this._scoopAt = null; this.dip = 0.001; this._dipV0 = this.water.v; this.dipIn = 0; }
      }
      this.stepWater(dt, S, this.dip > 0);
      // Het zand spoelt alleen mee met water dat echt over de rand stroomt: geen water, geen spoelen.
      const f = this.dip > 0 ? 0 : clamp(this.water.flow, 0, 1);
      // gekanteld, maar er komt geen water meer: na een seconde een hint (hooguit eens per 25 seconden)
      this._dryT = target > 0.2 && T > 0.2 && this.dip === 0 && this.water.flow < 0.03 ? (this._dryT || 0) + dt : 0;
      // gekanteld en er komt nog maar een dun straaltje: de waterknop gaat knipperen
      this._thinT = target > 0.2 && T > 0.2 && this.dip === 0 && this.water.flow < 0.1 ? (this._thinT || 0) + dt : 0;
      if (this._dryT > 1.1 && this.time - (this._dryAt ?? -99) > 25) { this._dryAt = this.time; this.hooks.onDry?.(); }
      this.wobX = Math.sin(this.time * 32) * Math.min(7, S * 5);
      this.wobY = 0;
      const wash = 0.55 * washPower(o.pan.wash) * (this.large ? LARGE.washSpeed : 1);
      const zonesOn = this.zones;
      const uvGems = this.lightNow(o)?.key === 'uvlamp';
      // het water stroomt op het scherm naar boven; in de (gedraaide) pan is dat een andere richting
      const sinR = Math.sin(this.rot); const cosR = Math.cos(this.rot);
      const strat = 0.65 * (o.pan.riffles ? 1.2 : 1) * (this.large ? LARGE.shakeSpeed : 1);

      const move = (p, isFind) => {
        const target = p.kind === 'sand' ? 1 : p.kind === 'black' ? 0.15 : p.target ?? 0.5;
        if (S > 0.02) {
          p.z += (target - p.z) * Math.min(1, S * dt * strat * (p.kind === 'sand' ? 1.2 : 1.5));
          p.x += (Math.random() - 0.5) * S * 0.012;
          p.y += (Math.random() - 0.5) * S * 0.012;
          // schudden laat wat tegen de wand ligt heel langzaam terugzakken: pas na lang schudden ligt het weer op de bodem
          const rs = Math.hypot(p.x, p.y);
          if (rs > 0.3) { const kk = 1 - ((rs - 0.3) / rs) * Math.min(1, S * dt * SETTLE); p.x *= kk; p.y *= kk; }
        }
        if (f > 0) {
          const mob = (p.w ?? 1) * (0.12 + 0.88 * p.z * p.z) * (p.k || 1);
          const v = f * mob * wash * dt;
          p.x -= v * sinR; p.y -= v * cosR;
          p.x += (Math.random() - 0.5) * f * 0.01;
          // wegspoelen van de bovenlaag woelt alles een beetje om
          const mixTo = p.kind === 'sand' ? 0.45 : 0.4;
          p.z += (mixTo - p.z) * f * dt * (isFind ? 0.35 : 0.7);
        }
        const r2 = p.x * p.x + p.y * p.y;
        if (r2 > 0.92 * 0.92) {
          const r = Math.sqrt(r2);
          if (f > 0.05 && p.x * sinR + p.y * cosR < -0.3) {
            // het water tilt het zand langs de wand omhoog: het gaat pas bij de rand zelf de pan uit,
            // eroverheen en niet eronderdoor
            if (r < 1) return false;
            // over de voorrand weggespoeld; bij de XP-pan houden de ribbels zwaar spul vast
            const rates = zonesOn ? EXIT_RATE[zoneAtDeg(Math.atan2(p.x, -p.y) * 180 / Math.PI)] : null;
            const rate = rates ? rates[partClass(p)] : 60;
            if (rate >= 60 || Math.random() < 1 - Math.exp(-rate * f * dt)) return true;
            p.x /= r; p.y /= r;
            return false;
          }
          // zand dat tegen de rand lag, glijdt rustig terug langs de wand (niet met een sprong)
          const back = Math.max(0.92, r - dt * 0.3);
          p.x *= back / r; p.y *= back / r;
        }
        return false;
      };

      const keep = [];
      for (const g of this.grains) {
        if (move(g, false)) { this.sed = Math.min(1, this.sed + 0.05); continue; }
        keep.push(g);
      }
      this.grains = keep;
      for (const p of this.pebbles) {
        if (p.out) continue;
        p.kind = 'pebble'; p.target = 0.6;
        if (move(p, true)) { const [x, y] = this.toScreen(p.x, p.y); p.out = { x, y, vx: rand(-60, 60), vy: -200, t: 0 }; }
      }
      for (const fd of this.finds) {
        if (fd.taken || fd.lost || fd.inLump) continue;
        if (move(fd, true)) {
          // onder UV zie je de mineralen oplichten, dus je laat ze minder snel wegspoelen
          if (uvGems && FINDS[fd.type].kind === 'gem' && Math.random() < 0.75) { fd.x *= 0.8; fd.y *= 0.8; continue; }
          const [x, y] = this.toScreen(fd.x, fd.y);
          fd.lost = { x, y, t: 0 };
          this.lostThisPan++;
          this.reportLost(fd);
          this.floaters.push({ x, y: y + 10, text: t('pan.lost', { name: t(`find.${fd.type}`) }), t: 0, lost: true });
          if (!this.warnedLoss) { this.warnedLoss = true; this.hooks.onLoss?.(fd.type); }
          this.checkWashedOut();
        }
      }
      // water stroomt over de voorrand
      this.flow = f;
      this.sed *= Math.exp(-dt * 1.1);
      if (!this.view && f > 0.08) {
        const R = this.R; const u = R / 130;
        this._pl = (this._pl || 0) + dt * (10 + 26 * f);
        while (this._pl >= 1) {
          this._pl--;
          const a = -Math.PI / 2 + rand(-0.62, 0.62);
          const x = this.pcx + Math.cos(a) * R * 1.02; const y = this.pcy + Math.sin(a) * R * 1.02 * this.sy;
          this.plume.push({ x, y, vx: Math.cos(a) * rand(4, 16) * u, vy: -rand(26, 58) * u * (0.6 + 0.6 * f), r0: R * rand(0.05, 0.09), r1: R * rand(0.16, 0.3), life: rand(1.5, 2.6), t: 0, sed: this.sed, ph: Math.random() * TAU });
          // een enkel schuimvlokje dat met de stroom meedrijft
          if (Math.random() < 0.35) this.plume.push({ x: x + rand(-6, 6) * u, y, vx: Math.cos(a) * rand(6, 20) * u, vy: -rand(34, 70) * u, r0: rand(0.8, 1.6), r1: 0, life: rand(0.7, 1.3), t: 0, fleck: true, ph: Math.random() * TAU });
        }
      }
      audio.setSwirl(Math.min(1, S * 0.7 + this.water.slosh * 0.5));
      // bij het vullen hoor je alleen een zacht stroompje, geen plons
      audio.setPour(this.dip > 0 ? 0.16 * (this.dipIn || 0) : this.water.flow);
      const m = this.meters();
      if (zonesOn && this.dust) this.updateDust(f, m.sand, dt);
      const ready = m.sand < READY_SAND && !this.pebbles.some((p) => !p.out);
      if (ready && st === 'pan') this.setStage('ready');
      else if (!ready && st === 'ready') this.setStage('pan');
    } else if (st === 'reveal') {
      this.energy *= Math.exp(-dt * 1.8);
      const E = this.energy;
      // links/rechts kantelen (telefoon of zijwaarts vegen) zet de pan alleen schuin: er glijdt niets
      // vanzelf. Pas het tikken tegen de hoge rand scheidt het goud van het zwarte zand.
      const wantSide = Math.abs(this.touchSide) > Math.abs(this.sensorSide) ? this.touchSide : this.sensorSide;
      this.side += (wantSide - this.side) * Math.min(1, dt * 6);
      this.spin += ((this.dir || 1) * E * 3 - this.spin) * Math.min(1, dt * 5);
      this.swirlAngle += this.spin * dt;
      this.wobX = Math.cos(this.swirlAngle * 1.3) * Math.min(5, E * 3);
      this.wobY = Math.sin(this.swirlAngle * 1.3) * Math.min(5, E * 3);
      this.tapKick *= Math.exp(-dt * 14);
      this.wobY += Math.sin(this.time * 70) * 3 * this.tapKick;
      this.wobX += this.side * 7; // de pan helt zichtbaar over
      // sideS = de kant waartegen getikt wordt (de hoge rand)
      if (this.dustPend) this.dustPend.sideS += ((Math.abs(this.side) > 0.12 ? -Math.sign(this.side) : this.dustPend.sideS) - this.dustPend.sideS) * Math.min(1, dt * 3);
      // stopt het tikken, dan zakt het stof langzaam terug tussen het zwarte zand
      const D = this.dustPend;
      if (D && D.sep < 1 && this.time - D.lastTap > 1.5) D.sep = Math.max(0, D.sep - 0.015 * dt);
      if (D) {
        // het goudstof loopt met het tikken naar de getikte rand en verzamelt zich daar als een randje
        const e = D.sep * D.sep * (3 - 2 * D.sep);
        const s = Math.abs(D.sideS) > 0.05 ? D.sideS : 1;
        for (const p of D.line) {
          const a = p.u * 0.8; // een boogje langs de rand van de vlakke bodem
          p.x = p.hx + (s * Math.cos(a) * p.rr - p.hx) * e;
          p.y = p.hy + (Math.sin(a) * p.rr - p.hy) * e;
        }
      }
      for (const g of this.grains) {
        if (g.fadeOut) { g.a -= dt * 1.6; continue; }
        const r = Math.hypot(g.x, g.y); let th = Math.atan2(g.y, g.x);
        th += this.spin * dt * (0.4 + 0.6 * r);
        const nr = Math.min(0.9, r + E * dt * 0.22 * g.k);
        g.x = Math.cos(th) * nr; g.y = Math.sin(th) * nr;
      }
      this.grains = this.grains.filter((g) => !g.fadeOut || g.a > 0);
      for (const fd of this.finds) {
        if (fd.taken || fd.lost) continue;
        const r = Math.hypot(fd.x, fd.y); let th = Math.atan2(fd.y, fd.x);
        th += this.spin * dt * 0.2;
        const nr = Math.max(0.08, r - E * dt * 0.03);
        fd.x = Math.cos(th) * nr; fd.y = Math.sin(th) * nr;
      }
      audio.setSwirl(Math.min(0.6, E * 0.5));
      if (this.swirlTotal > 2.5 && !this._allBtn) { this._allBtn = true; this.hooks.onPhase?.('reveal'); }
    } else {
      this.wobX = 0; this.wobY = 0;
      audio.setSwirl(0);
    }
    if (st !== 'reveal') {
      this._allBtn = false;
      // de zijwaartse kanteling hoort alleen bij de laatste stap: daarbuiten staat de pan altijd recht
      this.touchSide = 0;
      this.side = Math.abs(this.side) < 1e-3 ? 0 : this.side + (0 - this.side) * Math.min(1, dt * 6);
    }
    if (st !== 'pan' && st !== 'ready') this.tilt += (0 - this.tilt) * Math.min(1, dt * 6);

    // hoeveel ligt er nog bovenop elke vondst?
    if (st === 'reveal') {
      for (const fd of this.finds) {
        if (fd.taken || fd.lost || fd.inLump) continue;
        const [fx, fy] = this.toScreen(fd.x, fd.y);
        const rr = (fd.s + 8) * (fd.s + 8);
        let cover = 0;
        for (const g of this.grains) {
          if (g.fadeOut) continue;
          const [gx, gy] = this.toScreen(g.x, g.y);
          const dx = gx - fx; const dy = gy - fy;
          if (dx * dx + dy * dy < rr) cover++;
        }
        const t = cover === 0 ? 1 : cover <= 2 ? 0.5 : 0;
        fd.exposure += (t - fd.exposure) * Math.min(1, dt * 4);
      }
    }

    for (const list of [this.stones, this.pebbles, this.roots]) {
      for (const p of list) {
        if (!p.out) continue;
        p.out.t += dt; p.out.x += p.out.vx * dt; p.out.y += p.out.vy * dt; p.out.vy += 900 * dt;
      }
    }
    this.pebbles = this.pebbles.filter((p) => !p.out || p.out.t < 1.2);
    for (const fd of this.finds) { if (fd.taken) fd.taken.t += dt; if (fd.lost) fd.lost.t += dt; }
    if (this.sieveFinds) for (const fd of this.sieveFinds) if (fd.taken) fd.taken.t += dt;
    for (const e of this.fx) { e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 300 * dt; }
    if (st !== 'pan' && st !== 'ready') {
      this.flow = 0; this.dip = 0; this.sed *= Math.exp(-dt * 1.1);
      if (st === 'soak' || st === 'reveal') this.stepWater(dt, 0);
      audio.setPour(0);
    }
    for (const e of this.plume) { e.t += dt; e.x += (e.vx + Math.sin(this.time * 1.7 + e.ph) * 5) * dt; e.y += e.vy * dt; e.vx *= Math.exp(-dt * 0.5); e.vy *= Math.exp(-dt * 0.35); }
    if (this.plume.length) this.plume = this.plume.filter((e) => e.t < e.life);
    this.fx = this.fx.filter((e) => e.t < e.life);
    for (const fl of this.floaters) fl.t += dt;
    this.floaters = this.floaters.filter((fl) => fl.t < 1.6);

    this._hintT += dt;
    if (this._hintT > 0.25) {
      this._hintT = 0;
      this.hooks.onMeter?.(this.meters());
    }
  }

  // ---------- Tekenen ----------
  draw() {
    if (this.view) {
      try {
        if (this._needView) { this._needView = false; this.view.resize(this); }
        this.view.render(this);
        this.drawOverlay();
        return;
      } catch (err) {
        // 3D lukt niet op dit toestel: verder in 2D
        console.warn('3D-pan uitgezet:', err);
        const v = this.view; this.view = null; this.hooks.onViewFailed?.(v);
      }
    }
    const { ctx, w, h, R } = this;
    const o = this.opts;
    const pan = o.pan;
    const night = o.night || 0;
    const st = this.stage;
    ctx.clearRect(0, 0, w, h);

    // de beek
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, o.water?.[0] || '#3f7f8f');
    bg.addColorStop(1, o.water?.[1] || '#24505c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 40; i++) {
      const x = (i * 97.3) % w; const y = (i * 61.7 + (i % 3) * 23) % h;
      ctx.fillStyle = i % 2 ? '#2b4e4f' : '#5c7a6f';
      ctx.beginPath(); ctx.ellipse(x, y, 6 + (i % 5) * 3, 4 + (i % 4) * 2, i, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = '#d8f1f5';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = h + 20 - ((i * 53 + this.time * 22) % (h + 40)); // de beek stroomt van je af
      ctx.beginPath();
      for (let x = -10; x <= w + 10; x += 12) {
        const yy = y + Math.sin(x * 0.03 + this.time * 1.5 + i) * 4;
        if (x === -10) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();

    this.drawPlume();
    if (st === 'sieve' || st === 'stones') this.drawSieve();
    else this.drawPan(pan, st);

    // vliegende stenen, wortels, spatjes
    for (const s of [...this.stones, ...this.pebbles]) {
      if (!s.out) continue;
      ctx.save(); ctx.translate(s.out.x, s.out.y); ctx.rotate(s.rot + s.out.t * 8);
      ctx.fillStyle = s.c; poly(ctx, s.pts, s.s); ctx.fill(); ctx.restore();
    }
    for (const r of this.roots) if (r.out) this.drawRoot(r, r.out.x, r.out.y, r.out.t * 6);
    for (const e of this.fx) {
      ctx.globalAlpha = 1 - e.t / e.life;
      ctx.fillStyle = e.c;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.s, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // gepakte vondsten vliegen naar je flesje
    for (const fd of [...this.finds, ...(this.sieveFinds || [])]) {
      if (!fd.taken) continue;
      const k = Math.min(1, fd.taken.t / 0.6);
      const e = 1 - Math.pow(1 - k, 3);
      const x = fd.taken.x + (w - 34 - fd.taken.x) * e;
      const y = fd.taken.y + (20 - fd.taken.y) * e - Math.sin(k * Math.PI) * 40;
      if (k < 1) { ctx.globalAlpha = 1 - k * 0.5; this.drawFind(fd, x, y, 1 + (1 - k) * 0.6); ctx.globalAlpha = 1; }
    }
    // weggespoelde vondsten drijven weg
    for (const fd of this.finds) {
      if (!fd.lost || fd.lost.t > 1.2) continue;
      ctx.globalAlpha = 1 - fd.lost.t / 1.2;
      this.drawFind(fd, fd.lost.x + Math.sin(fd.lost.t * 6) * 6, fd.lost.y - fd.lost.t * 60, 1);
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = 'center';
    for (const fl of this.floaters) {
      const k = fl.t / 1.6;
      ctx.globalAlpha = 1 - k;
      ctx.font = `700 ${fl.rare ? 18 : 15}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30,25,15,0.8)';
      // tekst binnen het beeld houden, ook bij lange namen
      const half = Math.min(w / 2 - 4, ctx.measureText(fl.text).width / 2 + 6);
      const fx = clamp(fl.x, half, w - half);
      ctx.strokeText(fl.text, fx, fl.y - k * 40);
      ctx.fillStyle = fl.lost ? '#cfe3ea' : fl.rare ? '#ffe17a' : '#fff6d8';
      ctx.fillText(fl.text, fx, fl.y - k * 40);
    }
    ctx.globalAlpha = 1;

    if (night > 0) {
      const L = this.lightNow(o);
      // met een lamp is het om de pan minder donker
      ctx.fillStyle = `rgba(15,25,60,${night * (L ? (L.key === 'stormlamp' ? 0.28 : 0.24) : 0.38)})`;
      ctx.fillRect(0, 0, w, h);
      if (L) this.drawLight(L, night);
    } else {
      const L = this.lightNow(o);
      if (L?.uvDay) this.drawLight(L, 0.45);
    }
    if (st === 'empty') {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t('pan.empty'), this.cx, this.cy + 5);
    }
  }

  // Wat over de voorrand spoelt: een troebele wolk zand die met de beek wegdrijft en uitwaaiert,
  // met hier en daar een schuimvlokje. Wordt onder de pan getekend, op het beekwater.
  drawPlume() {
    if (!this.plume.length) return;
    const { ctx } = this;
    const sand = this.opts.location?.sand?.[0] || '#b89c74';
    const n = parseInt(sand.slice(1), 16); const sr = (n >> 16) & 255; const sg = (n >> 8) & 255; const sb = n & 255;
    for (const e of this.plume) {
      const k = e.t / e.life;
      if (e.fleck) {
        ctx.globalAlpha = 0.75 * Math.sin(Math.PI * Math.min(1, k * 1.1));
        ctx.fillStyle = '#f2fbff';
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r0, 0, TAU); ctx.fill();
        continue;
      }
      const r = e.r0 + (e.r1 - e.r0) * (1 - Math.pow(1 - k, 2));
      const fade = Math.sin(Math.PI * Math.pow(k, 0.6));
      // helder water dat wegstroomt is licht; met zand erin kleurt de wolk naar het zand
      const m = Math.min(1, e.sed * 1.4);
      const cr = Math.round(205 + (sr - 205) * m); const cg = Math.round(232 + (sg - 232) * m); const cb = Math.round(240 + (sb - 240) * m);
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${(0.1 + 0.34 * m) * fade})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Bovenop het 3D-beeld: spatten, vondsten die naar je flesje vliegen, glinsters en tekst.
  drawOverlay() {
    const { ctx, w, h } = this;
    const st = this.stage;
    ctx.clearRect(0, 0, w, h);
    for (const e of this.fx) {
      ctx.globalAlpha = 1 - e.t / e.life;
      ctx.fillStyle = e.c;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.s, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (st === 'stones' || st === 'sieve') {
      for (const fd of this.sieveFinds || []) {
        if (fd.type !== 'nugget' || fd.taken || fd.discarded) continue;
        const a = clamp((0.85 - (fd.dirt ?? 0)) / 0.5, 0, 1);
        if (a <= 0) continue;
        const [fx, fy] = this.toScreen(fd.x, fd.y);
        const tw = (Math.sin(this.time * 5 + fd.glint) + 1) / 2;
        star(ctx, fx + fd.s * 0.6, fy - fd.s * 0.9, (5 + fd.s) * (0.5 + tw * 0.6) * a, `rgba(255,248,210,${0.85 * a * (0.4 + tw * 0.6)})`);
      }
    }
    if (st === 'reveal') {
      const loupe = this.opts.loupe || !!this.lightNow()?.glint;
      for (const fd of this.finds) {
        if (fd.taken || fd.lost) continue;
        if (!(fd.exposure > 0.7 || (loupe && fd.exposure > 0.35))) continue;
        const [px, py] = this.toScreen(fd.x, fd.y);
        const tw = (Math.sin(this.time * 4 + fd.glint) + 1) / 2;
        const strength = fd.exposure > 0.7 ? 0.9 : 0.4;
        star(ctx, px + fd.s * 0.4, py - fd.s * 0.6, (3 + fd.s * 0.9) * (0.5 + tw * 0.7), `rgba(255,250,220,${strength * (0.4 + tw * 0.6)})`);
      }
      const D = this.dustPend;
      if (D && D.sep >= 1) {
        for (const p of D.line) {
          const tw = (Math.sin(this.time * 4 + p.tw) + 1) / 2;
          if (tw > 0.9) { const [px, py] = this.toScreen(p.x, p.y); star(ctx, px, py, 5 * tw, 'rgba(255,250,220,0.85)'); }
        }
      }
    }
    for (const fd of [...this.finds, ...(this.sieveFinds || [])]) {
      if (!fd.taken) continue;
      const k = Math.min(1, fd.taken.t / 0.6);
      const e = 1 - Math.pow(1 - k, 3);
      const x = fd.taken.x + (w - 34 - fd.taken.x) * e;
      const y = fd.taken.y + (20 - fd.taken.y) * e - Math.sin(k * Math.PI) * 40;
      if (k < 1) { ctx.globalAlpha = 1 - k * 0.5; this.drawFind(fd, x, y, 1 + (1 - k) * 0.6); ctx.globalAlpha = 1; }
    }
    for (const fd of this.finds) {
      if (!fd.lost || fd.lost.t > 1.2) continue;
      ctx.globalAlpha = 1 - fd.lost.t / 1.2;
      this.drawFind(fd, fd.lost.x + Math.sin(fd.lost.t * 6) * 6, fd.lost.y - fd.lost.t * 60, 1);
      ctx.globalAlpha = 1;
    }
    this.drawFloaters();
    if (st === 'empty') {
      ctx.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,30,25,0.55)';
      ctx.strokeText(t('pan.empty'), this.cx, this.cy + 5);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(t('pan.empty'), this.cx, this.cy + 5);
    }
  }

  drawFloaters() {
    const { ctx, w } = this;
    ctx.textAlign = 'center';
    for (const fl of this.floaters) {
      const k = fl.t / 1.6;
      ctx.globalAlpha = 1 - k;
      ctx.font = `700 ${fl.rare ? 18 : 15}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30,25,15,0.8)';
      const half = Math.min(w / 2 - 4, ctx.measureText(fl.text).width / 2 + 6);
      const fx = clamp(fl.x, half, w - half);
      ctx.strokeText(fl.text, fx, fl.y - k * 40);
      ctx.fillStyle = fl.lost ? '#cfe3ea' : fl.rare ? '#ffe17a' : '#fff6d8';
      ctx.fillText(fl.text, fx, fl.y - k * 40);
    }
    ctx.globalAlpha = 1;
  }

  // Licht van de lamp over de pan: een warme gloed (stormlamp) of een lichtbundel (hoofdlamp, UV violet).
  drawLight(L, night) {
    const { ctx, R } = this;
    const x = this.pcx; const y = this.pcy;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (L.key === 'stormlamp') {
      const g = ctx.createRadialGradient(x - R * 0.9, y + R * 0.9, R * 0.1, x - R * 0.5, y + R * 0.5, R * 1.9);
      g.addColorStop(0, `rgba(255,170,70,${0.32 * night})`); g.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h);
    } else {
      const uv = L.key === 'uvlamp';
      const g = ctx.createRadialGradient(x, y - R * 0.1, R * 0.15, x, y, R * 1.25);
      g.addColorStop(0, uv ? `rgba(170,140,255,${0.26 * night})` : `rgba(255,250,225,${0.26 * night})`);
      g.addColorStop(0.7, uv ? `rgba(140,110,255,${0.12 * night})` : `rgba(255,245,210,${0.1 * night})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h);
      // met UV lichten edelstenen in de pan violet op
      if (uv && ['pan', 'ready', 'reveal'].includes(this.stage)) {
        for (const fd of this.finds) {
          if (fd.taken || fd.lost || fd.inLump || FINDS[fd.type].kind !== 'gem') continue;
          if (this.stage === 'reveal' && fd.exposure < 0.15) continue;
          const [px, py] = this.toScreen(fd.x, fd.y);
          const tw = (Math.sin(this.time * 3 + fd.glint) + 1) / 2;
          const gg = ctx.createRadialGradient(px, py, 0, px, py, fd.s * 3.2 + 6);
          gg.addColorStop(0, `rgba(200,120,255,${(0.55 + 0.3 * tw) * night})`); gg.addColorStop(1, 'rgba(200,120,255,0)');
          ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(px, py, fd.s * 3.2 + 6, 0, TAU); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  drawSieve() {
    const { ctx, R } = this;
    const x = this.pcx; const y = this.pcy;
    // emmer eronder
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x + 8, y + 14, R * 1.08, R * 1.05, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5d6b73';
    ctx.beginPath(); ctx.arc(x, y + 6, R * 1.0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#26333a';
    ctx.beginPath(); ctx.arc(x, y + 6, R * 0.92, 0, TAU); ctx.fill();
    const sieveImg = artImage(this.opts.xpSieve ? 'sieve-xp' : 'sieve-top');
    if (sieveImg) {
      // geschilderde zeef: houten ring met gaas, de gaatjes zijn doorzichtig
      ctx.drawImage(sieveImg, x - R * 1.18, y - R * 1.18, R * 2.36, R * 2.36);
    } else {
      // houten rand
      ctx.lineWidth = R * 0.1;
      ctx.strokeStyle = '#b07d48';
      ctx.beginPath(); ctx.arc(x, y, R * 0.97, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#8a5d30';
      ctx.beginPath(); ctx.arc(x, y, R * 1.02, 0, TAU); ctx.stroke();
    }
    // gaas
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, R * 0.92, 0, TAU); ctx.clip();
    if (!sieveImg) {
      ctx.strokeStyle = 'rgba(190,200,205,0.55)';
      ctx.lineWidth = 1;
      const step = Math.max(6, R / 14);
      for (let i = -R; i <= R; i += step) {
        ctx.beginPath(); ctx.moveTo(x + i, y - R); ctx.lineTo(x + i, y + R); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - R, y + i); ctx.lineTo(x + R, y + i); ctx.stroke();
      }
    }
    // grind (vallend grind krimpt en verdwijnt door het gaas)
    for (const g of this.grains) {
      const k = g.fall === null ? 1 : 1 - g.fall / 0.35;
      if (k <= 0) continue;
      const [gx, gy] = this.toScreen(g.x, g.y);
      ctx.globalAlpha = k;
      ctx.fillStyle = g.c;
      ctx.fillRect(gx - (g.s * k) / 2, gy - (g.s * k) / 2 + (1 - k) * 6, g.s * k, g.s * k);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    for (const s of this.stones) {
      if (s.out) continue;
      const [sx, sy] = this.toScreen(s.x, s.y);
      this.drawStone(s, sx, sy);
    }
    // een bijzondere vondst in de zeef zit onder de modder en lijkt op een steen
    for (const fd of this.sieveFinds || []) {
      if (fd.taken || fd.discarded) continue;
      if (fd.clean) {
        const [x, y] = this.toScreen(fd.x, fd.y);
        this.drawFind(fd, x, y, 1.25);
        continue;
      }
      if (!fd.mud) fd.mud = { pts: shapePoints(10, 0.15), rot: Math.random() * TAU, s: fd.mudS || fd.s * 1.5, c: '#86705a' };
      const [fx, fy] = this.toScreen(fd.x, fd.y);
      this.drawStone(fd.mud, fx, fy);
      // een klompje komt tevoorschijn naarmate de modder eraf spoelt
      if (fd.type === 'nugget') {
        const a = clamp((0.85 - (fd.dirt ?? 0)) / 0.5, 0, 1);
        if (a > 0) {
          const { ctx } = this;
          ctx.globalAlpha = a; this.drawFind(fd, fx, fy, 1.25); ctx.globalAlpha = 1;
          const tw = (Math.sin(this.time * 5 + fd.glint) + 1) / 2;
          star(ctx, fx + fd.s * 0.6, fy - fd.s * 0.6, (5 + fd.s) * (0.5 + tw * 0.6) * a, `rgba(255,248,210,${0.85 * a * (0.4 + tw * 0.6)})`);
        }
      }
    }
  }

  drawStone(s, x, y) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(s.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; poly(ctx, s.pts, s.s, 2, 3); ctx.fill();
    ctx.fillStyle = s.c; poly(ctx, s.pts, s.s); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.ellipse(-s.s * 0.3, -s.s * 0.35, s.s * 0.35, s.s * 0.2, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  drawRoot(r, x, y, rot = 0) {
    const { ctx, R } = this;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(r.a + rot);
    ctx.strokeStyle = '#5b3d22'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    const L = r.len * R;
    ctx.beginPath(); ctx.moveTo(-L / 2, 0);
    r.bends.forEach((b, i) => ctx.lineTo(-L / 2 + ((i + 1) * L) / 4, b * 14));
    ctx.lineTo(L / 2, 0);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.15, 12); ctx.moveTo(-L * 0.2, 0); ctx.lineTo(-L * 0.3, -10); ctx.stroke();
    ctx.restore();
  }

  drawPan(pan, st) {
    const { ctx, R } = this;
    const x = this.pcx; const y = this.pcy; const sy = this.sy;
    const T = this.tilt;

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(x + 6, y + 12 + T * R * 0.15, R * 1.12, R * 1.1 * sy, 0, 0, TAU); ctx.fill();

    const img = artImage('pan-' + pan.key);
    if (img) {
      // geschilderde pan, platgedrukt als hij gekanteld wordt
      ctx.save();
      ctx.translate(x, y); ctx.scale(1, sy); ctx.rotate(this.rot);
      ctx.drawImage(img, -R * 1.12, -R * 1.12, R * 2.24, R * 2.24);
      ctx.restore();
    } else {
      const rim = ctx.createRadialGradient(x - R * 0.4, y - R * 0.5, R * 0.2, x, y, R * 1.12);
      rim.addColorStop(0, shade(pan.rim, 40)); rim.addColorStop(1, pan.rim);
      ctx.fillStyle = rim;
      ctx.beginPath(); ctx.ellipse(x, y, R * 1.1, R * 1.1 * sy, 0, 0, TAU); ctx.fill();
      const bowl = ctx.createRadialGradient(x - R * 0.25, y - R * 0.3, R * 0.05, x, y, R);
      bowl.addColorStop(0, pan.bowl[0]); bowl.addColorStop(1, pan.bowl[1]);
      ctx.fillStyle = bowl;
      ctx.beginPath(); ctx.ellipse(x, y, R, R * sy, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
      for (const k of [0.35, 0.62, 0.86]) { ctx.beginPath(); ctx.ellipse(x, y, R * k, R * k * sy, 0, 0, TAU); ctx.stroke(); }
    }
    if (pan.riffles && !img) {
      ctx.strokeStyle = 'rgba(0,0,0,0.38)'; ctx.lineWidth = 3;
      for (const k of [0.7, 0.78, 0.86]) { ctx.beginPath(); ctx.ellipse(x, y, R * k, R * k * sy, 0, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    }

    // alles in de pan, van onder naar boven
    // Vondsten blijven onzichtbaar onder water en zand; pas als de pan is opgetild en het zwarte
    // zand opzij is gedraaid komen ze tevoorschijn.
    if (st === 'reveal') {
      for (const fd of this.finds) {
        if (fd.taken || fd.lost || fd.exposure < 0.3) continue;
        const [px, py] = this.toScreen(fd.x, fd.y);
        ctx.globalAlpha = clamp((fd.exposure - 0.3) / 0.4, 0, 1);
        this.drawFind(fd, px, py, 1);
      }
      ctx.globalAlpha = 1;
      const D = this.dustPend;
      if (D) {
        const e = D.sep * D.sep * (3 - 2 * D.sep);
        for (const p of D.line) {
          const [px, py] = this.toScreen(p.x, p.y);
          ctx.globalAlpha = 0.25 + 0.75 * e;
          ctx.fillStyle = p.c;
          ctx.beginPath(); ctx.arc(px, py, p.s * 0.6, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    const items = [];
    for (const g of this.grains) items.push(g);
    for (const p of this.pebbles) if (!p.out) items.push(p);
    if (st !== 'reveal') items.sort((a, b) => a.z - b.z);
    for (const it of items) {
      const [px, py] = this.toScreen(it.x, it.y);
      if (it.pts) this.drawStone(it, px, py);
      else if (it.sp) {
        // zwart zand: een plukje fijne spikkels in plaats van één dikke korrel
        ctx.globalAlpha = Math.max(0, it.a) * 0.9;
        ctx.fillStyle = it.c;
        const u = R * this.sx; const v = R * sy;
        const cR = Math.cos(this.rot); const sR = Math.sin(this.rot);
        for (const q of it.sp) {
          const ox = q[0] * cR - q[1] * sR; const oy = q[0] * sR + q[1] * cR;
          ctx.fillRect(px + ox * u - q[2] / 2, py + oy * v - q[2] / 2, q[2], q[2]);
        }
      } else {
        ctx.globalAlpha = Math.max(0, it.a);
        const dz = st === 'reveal' ? 0 : (1 - it.z) * 45;
        ctx.fillStyle = dz ? shadeRgb(it.c, -dz) : it.c;
        ctx.fillRect(px - it.s / 2, py - (it.s * sy) / 2, it.s, it.s * sy);
      }
    }
    ctx.globalAlpha = 1;

    // zwart zand dat bij het tikken opzij schuift, en daarna glinstert de gouden lijn
    if (st === 'reveal' && this.dustPend) {
      const D = this.dustPend; const e = D.sep * D.sep * (3 - 2 * D.sep);
      for (const c of D.cover) {
        // het zwarte zand schuift naar de kant waar je de pan heen kantelt
        const sd = Math.abs(D.sideS) > 0.05 ? D.sideS : (c.hx < 0 ? -0.6 : 0.6);
        const [px, py] = this.toScreen(c.hx + sd * c.dx * e, c.hy + c.dy * e);
        ctx.fillStyle = c.c; ctx.fillRect(px - c.s / 2, py - c.s / 2, c.s, c.s);
      }
      if (D.sep >= 1) {
        for (const p of D.line) {
          const tw = (Math.sin(this.time * 4 + p.tw) + 1) / 2;
          if (tw > 0.9) { const [px, py] = this.toScreen(p.x, p.y); star(ctx, px, py, 5 * tw, 'rgba(255,250,220,0.85)'); }
        }
      }
    }
    // stof dat snakeskin vasthoudt, glinstert tussen de schubben
    if (this.dust && this.dust.held > 0.5 && (st === 'pan' || st === 'ready')) {
      const cnt = Math.ceil(this.snakeSpecks.length * this.dustGlow);
      for (let i = 0; i < cnt; i++) {
        const sp = this.snakeSpecks[i];
        const [px, py] = this.toScreen(Math.sin(sp.a) * sp.r, -Math.cos(sp.a) * sp.r);
        const tw = (Math.sin(this.time * 3 + sp.tw) + 1) / 2;
        ctx.fillStyle = `rgba(250,212,90,${0.6 + tw * 0.4})`;
        ctx.fillRect(px - sp.s / 2, py - (sp.s * sy) / 2, sp.s, sp.s * sy);
        if (tw > 0.93) star(ctx, px, py, 3, 'rgba(255,250,220,0.8)');
      }
    }

    // glinsters
    if (st === 'reveal') {
      const loupe = this.opts.loupe || !!this.lightNow()?.glint;
      for (const fd of this.finds) {
        if (fd.taken || fd.lost) continue;
        // met de loep zie je een vonkje zodra het zwarte zand een beetje opzij ligt
        if (!(fd.exposure > 0.7 || (loupe && fd.exposure > 0.35))) continue;
        const [px, py] = this.toScreen(fd.x, fd.y);
        const tw = (Math.sin(this.time * 4 + fd.glint) + 1) / 2;
        const strength = fd.exposure > 0.7 ? 0.9 : 0.4;
        star(ctx, px + fd.s * 0.4, py - fd.s * 0.4, (3 + fd.s * 0.9) * (0.5 + tw * 0.7), `rgba(255,250,220,${strength * (0.4 + tw * 0.6)})`);
      }
    }

    // klei en wortels
    if (st === 'soak') {
      for (const l of this.lumps) {
        if (l.hp <= 0) continue;
        const [lx, ly] = this.toScreen(l.x, l.y);
        const sc = (0.55 + 0.15 * l.hp) * (1 + l.hit * 0.6);
        ctx.save(); ctx.translate(lx, ly);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; poly(ctx, l.pts, l.s * sc, 2, 3); ctx.fill();
        ctx.fillStyle = '#7c5a3c'; poly(ctx, l.pts, l.s * sc); ctx.fill();
        ctx.fillStyle = '#946d4a'; ctx.beginPath(); ctx.ellipse(-l.s * 0.25 * sc, -l.s * 0.3 * sc, l.s * 0.35 * sc, l.s * 0.2 * sc, -0.4, 0, TAU); ctx.fill();
        for (let i = 0; i < 3 - l.hp; i++) { ctx.strokeStyle = '#4f3622'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-l.s * 0.4 * sc, (i - 1) * 4); ctx.lineTo(l.s * 0.3 * sc, (i - 1) * 4 + 3); ctx.stroke(); }
        ctx.restore();
      }
      for (const r of this.roots) {
        if (r.out) continue;
        const [rx, ry] = this.toScreen(r.x, r.y);
        this.drawRoot(r, rx, ry);
      }
    }

    // water in de pan
    if (st !== 'empty') {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(x, y, R * 0.99, R * 0.99 * sy, 0, 0, TAU); ctx.clip();
      const clay = st === 'soak' ? this.lumps.filter((l) => l.hp > 0).length / Math.max(1, this.lumps.length) : 0;
      let wa = st === 'reveal' ? 0.1 : 0.26;
      ctx.fillStyle = clay > 0 ? `rgba(120,90,60,${0.25 + clay * 0.3})` : `rgba(110,170,190,${wa})`;
      ctx.fillRect(x - R, y - R, R * 2, R * 2);
      // bij kantelen stroomt het water naar de voorrand (boven) en over de rand
      if (T > 0.05) {
        const lineY = y - R * sy + R * 2 * sy * (0.75 - T * 0.55);
        const grad = ctx.createLinearGradient(0, y - R * sy, 0, lineY);
        grad.addColorStop(0, `rgba(80,150,180,${0.25 + T * 0.4})`);
        grad.addColorStop(1, 'rgba(80,150,180,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x - R, y - R * sy, R * 2, lineY - (y - R * sy));
        // stroomdraden: het water trekt in smalle banen naar de voorrand en versnelt daar
        const top = y - R * sy; const span = Math.max(12, lineY - top);
        ctx.lineCap = 'round';
        for (let i = 0; i < 11; i++) {
          const lane = ((i * 0.6180339) % 1) * 2 - 1;
          const u = (this.time * (0.35 + 0.5 * T) * (0.8 + 0.4 * ((i * 0.37) % 1)) + i * 0.273) % 1;
          const e = u * u; // langzaam beginnen, snel over de rand
          const yy = lineY - span * e;
          const xx = x + lane * R * 0.72 * (1 - 0.3 * e) + Math.sin(this.time * 2 + i) * R * 0.012;
          const len = span * (0.07 + 0.16 * u);
          ctx.strokeStyle = `rgba(235,250,255,${Math.sin(Math.PI * u) * (0.12 + 0.4 * T)})`;
          ctx.lineWidth = 1 + 1.2 * u;
          ctx.beginPath(); ctx.moveTo(xx, yy); ctx.quadraticCurveTo(xx - lane * R * 0.02, yy - len * 0.5, xx - lane * R * 0.05, yy - len); ctx.stroke();
        }
        // de waterlijn in de pan: waar het water zich terugtrekt
        ctx.strokeStyle = `rgba(235,250,255,${0.1 + T * 0.22})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x - R * 0.82, lineY);
        ctx.quadraticCurveTo(x, lineY + R * 0.05 * sy + Math.sin(this.time * 2.4) * 1.5, x + R * 0.82, lineY); ctx.stroke();
        // een dunne, glanzende laag water over de voorrand
        const lip = ctx.createLinearGradient(0, top, 0, top + R * 0.2 * sy);
        lip.addColorStop(0, `rgba(240,252,255,${0.2 + 0.4 * T})`); lip.addColorStop(1, 'rgba(240,252,255,0)');
        ctx.fillStyle = lip;
        ctx.fillRect(x - R, top, R * 2, R * 0.2 * sy);
      }
      ctx.strokeStyle = 'rgba(235,250,255,0.25)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a = this.swirlAngle + this.time * 0.3 + i * 2.1;
        ctx.beginPath(); ctx.ellipse(x, y, R * (0.55 + i * 0.15), R * (0.55 + i * 0.15) * sy, 0, a, a + 0.9); ctx.stroke();
      }
      ctx.restore();
    }
    // de voorrand in het beekwater
    if (T > 0.05) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.7, T * 0.8);
      ctx.strokeStyle = '#cdeef7'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(x, y, R * 1.12, R * 1.12 * sy, 0, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
      ctx.restore();
    }

    this.drawArms();
  }

  // De armen liggen over de pan; de handen volgen de rand, ook als de pan kantelt.
  drawArms() {
    const { ctx } = this;
    const a = ARMS[this.large ? 'groot' : 'klein'];
    const img = artImage(a.img);
    if (!img) return;
    const k = (this.R * 1.12) / a.r;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 10; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 6;
    ctx.drawImage(img, this.pcx - a.cx * k, this.pcy - a.cy * k, 1024 * k, 1024 * k);
    ctx.restore();
  }

  drawFind(f, x, y, scale) {
    const { ctx } = this;
    const info = FINDS[f.type];
    const s = Math.max(f.s, 1.05) * scale; // de kleinste korrel blijft net zichtbaar
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.rot);
    const img = artImage('find-' + f.type);
    if (img) {
      // geschilderde vondst; even groot als de oude getekende versie
      const k = (f.type === 'fossil' ? 2.9 : 2.3) * s / Math.max(img.naturalWidth, img.naturalHeight);
      const w = img.naturalWidth * k; const h = img.naturalHeight * k;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    if (f.type === 'coin') {
      ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
      ctx.fillStyle = info.color; ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(80,40,10,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, TAU); ctx.stroke();
    } else if (f.type === 'bead') {
      ctx.fillStyle = info.color; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f0d070'; ctx.fillRect(-s, -s * 0.18, s * 2, s * 0.36);
      ctx.fillStyle = '#1c1a18'; ctx.beginPath(); ctx.arc(0, 0, s * 0.28, 0, TAU); ctx.fill();
    } else if (f.type === 'fossil') {
      ctx.fillStyle = info.color; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.4, s * 0.55, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6f6252'; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * s * 0.35, -s * 0.45); ctx.lineTo(i * s * 0.35, s * 0.45); ctx.stroke(); }
    } else {
      ctx.fillStyle = shade(info.color, -45); poly(ctx, f.pts, s, 1, 1.5); ctx.fill();
      ctx.fillStyle = info.color; poly(ctx, f.pts, s); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,240,0.55)';
      ctx.beginPath(); ctx.ellipse(-s * 0.25, -s * 0.3, s * 0.35, s * 0.18, -0.6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
}

function poly(ctx, pts, s, ox = 0, oy = 0) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * s + ox, y * s + oy) : ctx.moveTo(x * s + ox, y * s + oy)));
  ctx.closePath();
}

function star(ctx, x, y, r, c) {
  ctx.save();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.restore();
}

function shade(h, amt) {
  const n = parseInt(h.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amt, 0, 255); const g = clamp(((n >> 8) & 255) + amt, 0, 255); const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

const _shadeCache = new Map();
function shadeRgb(hex, amt) {
  const key = hex + Math.round(amt / 5);
  let v = _shadeCache.get(key);
  if (!v) { v = hex.startsWith('#') ? shade(hex, Math.round(amt / 5) * 5) : hex; _shadeCache.set(key, v); }
  return v;
}
