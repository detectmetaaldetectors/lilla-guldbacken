// Tests voor de stroming door de goudwasgoot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE } from '../src/sluice/config.js';
import { newFlowState, computeFlow, sampleFlow, driftRisk } from '../src/sluice/flow.js';

const { length: L, wall, zones, riffleHeight } = SLUICE.geometry;
const DT = SLUICE.TICK;
const sinDeg = (deg) => Math.sin((deg * Math.PI) / 180);
const SITE = { depth: 0.12, speed: 0.6, drop: 0.10 };
const Z_UP = -0.03, Z_DOWN = Z_UP + SITE.drop - L * sinDeg(5); // samen met SITE een helling van 5 graden
/** Werkplek waar de standaardopstelling precies deze helling krijgt: zelfde hoogtes, ander verval in de beek. */
const siteAt = (deg, extra = {}) => ({ ...SITE, drop: L * sinDeg(deg) + Z_DOWN - Z_UP, ...extra });

const makeSetup = (extra = {}) => ({
  zUp: Z_UP, zDown: Z_DOWN, roll: 0, yaw: 0, divert: 0, ballast: true, ...extra,
});
const makeBed = (extra = {}) => ({ fill: Array(9).fill(0), outletBlock: 0, scoopBlock: 0, ...extra });

/** Laat de goot een aantal seconden lopen en geeft het laatste stromingsbeeld. */
function run(setup = makeSetup(), bed = makeBed(), seconds = 5, state = newFlowState(), site = SITE) {
  let field;
  for (let i = 0; i < Math.round(seconds / DT); i++) field = computeFlow(state, setup, site, bed, DT);
  return field;
}

const inRiffles = (field) => field.cells.filter((c) => c.s > zones.riffles[0] && c.s < zones.riffles[1]);
const mean = (list, key) => list.reduce((sum, item) => sum + item[key], 0) / list.length;

/** Loopt alle getallen in een object na: eindig en niet negatief (vak -1 betekent: geen vak). */
function assertSound(value, path = 'field') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} = ${value}`);
    if (!path.endsWith('.pocket')) assert.ok(value >= 0, `${path} = ${value}`);
  } else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) assertSound(inner, `${path}.${key}`);
  }
}

test('standaard: er stroomt een vlotte, dunne laag water over het vangbed', () => {
  const field = run();
  assert.ok(field.Q > 0);
  assert.equal(field.dry, false);
  assert.equal(field.overflow, 0);
  assert.ok(Math.abs(field.pitch - 5) < 1e-9);
  for (const c of inRiffles(field)) {
    assert.ok(c.u > 0.5 && c.u < 1.5, `u = ${c.u} bij s = ${c.s}`);
    assert.ok(c.h > 0.015 && c.h < 0.05, `h = ${c.h} bij s = ${c.s}`);
  }
});

test('het veld heeft 45 cellen, 9 vakken en 3 banen, en elke cel weet in welk vak hij ligt', () => {
  const field = run();
  assert.equal(field.cells.length, 45);
  assert.equal(field.pockets.length, 9);
  assert.equal(field.bands.length, 3);
  assert.deepEqual([...new Set(field.cells.map((c) => c.pocket))], [0, -1, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(field.cells[0].pocket, 0);
  assert.equal(field.cells.at(-1).pocket, -1);
  assert.ok(field.cells[0].w > field.cells.at(-1).w); // de inloop is breder
});

test('door elke cel gaat hetzelfde water zolang er niets over de rand loopt', () => {
  const field = run();
  for (const c of field.cells) assert.ok(Math.abs(c.u * c.h * c.w - field.Q) < 1e-12);
});

test('inloop boven water: de goot is droog en alle getallen blijven eindig', () => {
  const field = run(makeSetup({ zUp: 0.01 }));
  assert.equal(field.Q, 0);
  assert.equal(field.dry, true);
  assertSound(field);
  assert.ok(field.cells.every((c) => c.u === 0 && c.uStar === 0));
  assert.ok(inRiffles(field).filter((c) => c.s < 0.8).every((c) => c.h === 0)); // alleen bij de uitloop staat nog beekwater
});

test('inloop boven water en uitloop eronder: in het verdronken deel staat stil water', () => {
  const field = run(makeSetup({ zUp: 0.01, zDown: -0.04 }));
  assert.equal(field.Q, 0);
  assert.equal(field.dry, true);
  assertSound(field);
  assert.ok(field.cells.every((c) => c.u === 0 && c.uStar === 0));
  assert.ok(field.cells.slice(-3).every((c) => c.h > 0));
  assert.ok(field.cells.filter((c) => c.s < 0.5).every((c) => c.h === 0));
  assert.equal(field.overflow, 0);
  const p = sampleFlow(field, field.cells.at(-1).s, 0, 0.5);
  assert.ok(Math.abs(p.depth - field.cells.at(-1).h) < 1e-12);
  // net wel of net geen water over de inlooprand: de plas springt niet
  const [just, none] = [-1e-6, 0].map((zUp) => run(makeSetup({ zUp, zDown: -0.04 })).cells.at(-1).h);
  assert.ok(Math.abs(just - none) < 1e-4);
});

test('til je de inloop uit het water, dan loopt de goot leeg en valt hij echt droog', () => {
  const state = newFlowState();
  run(makeSetup(), makeBed(), 5, state);
  const field = run(makeSetup({ zUp: 0.01 }), makeBed(), 10, state);
  assert.equal(field.Q, 0);
  assert.equal(field.dry, true);
});

test('meer verval in de beek: steiler stroomt sneller en trekt harder aan de bodem, vlakker juist minder', () => {
  const [flat, normal, steep] = [2, 5, 9].map((deg) => inRiffles(run(makeSetup(), makeBed(), 5, newFlowState(), siteAt(deg))));
  normal.forEach((c, i) => {
    assert.ok(steep[i].u > c.u && steep[i].uStar > c.uStar, `steil bij s = ${c.s}`);
    assert.ok(flat[i].u < c.u && flat[i].uStar < c.uStar, `vlak bij s = ${c.s}`);
  });
});

test('omleidstenen geven meer water, scheef op de stroom geeft minder', () => {
  const base = run().Q;
  assert.ok(run(makeSetup({ divert: 1 })).Q > base);
  assert.ok(run(makeSetup({ yaw: 45 })).Q < base);
});

test('een halfdichte uitloop stuwt het water op: dieper, trager en minder trek aan de bodem in de laatste vakken', () => {
  const open = run();
  const blocked = run(makeSetup(), makeBed({ outletBlock: 0.8 }));
  for (const i of [7, 8]) {
    assert.ok(blocked.pockets[i].h > open.pockets[i].h, `diepte vak ${i}`);
    assert.ok(blocked.pockets[i].u < open.pockets[i].u, `snelheid vak ${i}`);
    assert.ok(blocked.pockets[i].uStarPocket < open.pockets[i].uStarPocket, `trek aan de bodem vak ${i}`);
  }
  assert.ok(blocked.Q <= open.Q);
});

test('een verdronken uitloop: het laatste vak staat dieper, stroomt trager en trekt minder aan de bodem', () => {
  const free = run();
  const drowned = run(makeSetup({ zDown: -0.06 }));
  const lastCells = (field) => field.cells.filter((c) => c.pocket === 8);
  lastCells(free).forEach((c, i) => {
    const d = lastCells(drowned)[i];
    assert.ok(d.h > c.h && d.u < c.u && d.uStar < c.uStar, `bij s = ${c.s}`);
  });
});

test('bij gelijkmatige stroming hoort de bodemsnelheid bij diepte en helling', () => {
  for (const c of inRiffles(run())) assert.ok(Math.abs(c.uStar - Math.sqrt(9.81 * c.h * sinDeg(5))) < 1e-9);
});

test('zonder bekend verval rekent de goot met verval 0', () => {
  const at = (drop) => run(makeSetup(), makeBed(), 1, newFlowState(), { depth: 0.12, speed: 0.6, drop });
  assert.deepEqual(at(undefined), at(0));
  assert.deepEqual(at(NaN), at(0));
});

test('wat niet binnen de wanden past loopt over de rand, en nooit meer dan er door de goot gaat', () => {
  const field = run(makeSetup(), makeBed({ outletBlock: 1 }));
  assert.ok(field.overflow > 0 && field.overflow < field.Q);
  for (const c of field.cells) {
    assert.ok(c.h <= wall);
    assert.ok(c.u * c.h * c.w <= field.Q + 1e-12);
  }
});

test('een schep in de inloop houdt water tegen; na het weghalen komt er een golf die weer uitdooft', () => {
  const state = newFlowState();
  const steady = run(makeSetup(), makeBed(), 10, state).Q;
  const held = run(makeSetup(), makeBed({ scoopBlock: 1 }), 2, state).Q;
  assert.ok(held < 0.5 * steady);
  assert.ok(state.pond > 0);
  let peak = 0;
  for (let i = 0; i < 1.5 / DT; i++) {
    peak = Math.max(peak, computeFlow(state, makeSetup(), SITE, makeBed(), DT).Q);
    assert.ok(state.pond >= 0);
  }
  assert.ok(peak > 1.1 * steady, `piek ${peak} bij evenwicht ${steady}`);
  const after = run(makeSetup(), makeBed(), 10, state).Q;
  assert.ok(Math.abs(after - steady) < 0.001 * steady);
  assert.ok(state.pond >= 0 && state.pond < 1e-6);
});

test('een half ingestoken schep blijft water tegenhouden zolang hij er zit, en geeft daarna nog een golf', () => {
  const free = run(makeSetup(), makeBed(), 10).Q;
  for (const scoopBlock of [0.25, 0.5, 0.75, 1]) {
    const state = newFlowState();
    run(makeSetup(), makeBed(), 10, state);
    const held = run(makeSetup(), makeBed({ scoopBlock }), 60, state).Q;
    assert.ok(Math.abs(held - free * (1 - 0.75 * scoopBlock)) < 0.001 * free, `schep ${scoopBlock}: ${held}`);
    assert.ok(state.pond > 0 && state.pond <= SLUICE.tuning.flow.pondMax);
    let peak = 0;
    for (let i = 0; i < 3 / DT; i++) {
      peak = Math.max(peak, computeFlow(state, makeSetup(), SITE, makeBed(), DT).Q);
      assert.ok(state.pond >= 0);
    }
    assert.ok(peak > 1.02 * free && peak < 2 * free, `schep ${scoopBlock}: piek ${peak}`);
  }
});

test('een golf is eindig: een uur lang tegenhouden geeft geen vloedgolf', () => {
  const state = newFlowState();
  const steady = run(makeSetup(), makeBed(), 10, state).Q;
  run(makeSetup(), makeBed({ scoopBlock: 1 }), 3600, state);
  assert.ok(state.pond <= SLUICE.tuning.flow.pondMax);
  let peak = 0;
  for (let i = 0; i < 3 / DT; i++) peak = Math.max(peak, computeFlow(state, makeSetup(), SITE, makeBed(), DT).Q);
  assert.ok(peak < 2 * steady);
});

test('scheef gelegd: de lage baan krijgt het meeste water, de hoge het minste', () => {
  const share = (roll) => run(makeSetup({ roll })).bands.map((b) => b.share);
  const right = share(5), left = share(-5);
  assert.ok(right[2] > right[1] && right[1] > right[0]);
  assert.ok(left[0] > left[1] && left[1] > left[2]);
  for (const list of [right, left, share(0)]) assert.ok(Math.abs(list.reduce((a, b) => a + b, 0) - 1) < 1e-12);
});

test('een vol vak beschut niet meer', () => {
  const empty = run().pockets;
  const full = run(makeSetup(), makeBed({ fill: Array(9).fill(1) })).pockets;
  full.forEach((p, i) => {
    assert.ok(p.bedFactor > empty[i].bedFactor && p.bedFactor <= 1);
    assert.ok(p.uStarPocket > empty[i].uStarPocket);
  });
});

test('onmogelijke opstelling, een uur lang: alles eindig, niets negatief, niet boven de wand', () => {
  const setup = makeSetup({ zDown: Z_UP, roll: 6, yaw: 60, ballast: false });
  const state = newFlowState();
  const bed = makeBed({ outletBlock: 1 });
  const site = { ...SITE, drop: 0 }; // helling 0
  for (let i = 0; i < 3600 / DT; i++) {
    const field = computeFlow(state, setup, site, bed, DT);
    if (i % 3000 === 0) {
      assertSound(field);
      assertSound(state, 'state');
      assert.ok(field.cells.every((c) => c.h <= wall));
    }
  }
});

test('rare invoer geeft nooit een oneindig of negatief getal', () => {
  const setups = [makeSetup({ zUp: -9, zDown: 9 }), makeSetup({ zUp: 0, zDown: -50, roll: 90, yaw: -400, divert: 7 }), makeSetup({ zUp: -1e-9 })];
  const beds = [makeBed(), makeBed({ fill: Array(9).fill(3), outletBlock: 5, scoopBlock: 2 }), makeBed({ fill: Array(9).fill(-1), outletBlock: -2, scoopBlock: -2 })];
  for (const setup of setups) for (const bed of beds) for (const speed of [-3, 0, 1e9]) for (const drop of [-1e9, NaN, 1e9]) for (const dt of [0, DT, 100]) {
    const state = newFlowState();
    for (let i = 0; i < 5; i++) {
      const field = computeFlow(state, setup, { depth: 0, speed, drop }, bed, dt);
      assertSound(field);
      assertSound(state, 'state');
      for (const x of [-1, 0, 0.05]) for (const key of ['u', 'v', 'w', 'depth', 'turbulence']) {
        assert.ok(Number.isFinite(sampleFlow(field, 0.5, x, 0.2)[key]), key);
      }
    }
  }
});

test('proefpunten: de hoofdstroom gaat overal naar de uitloop en alles blijft binnen twee keer de snelheid ter plaatse', () => {
  for (const field of [run(), run(makeSetup({ roll: 6 })), run(makeSetup(), makeBed({ outletBlock: 0.8 })), run(makeSetup({ zDown: -0.06 }))]) {
    for (let s = 0; s <= L; s += 0.005) for (const x of [-0.17, -0.08, 0, 0.04, 0.11]) for (let hRel = 0; hRel <= 1; hRel += 0.1) {
      const p = sampleFlow(field, s, x, hRel);
      if (hRel >= 0.5) assert.ok(p.u >= 0, `u = ${p.u} bij s = ${s}`);
      const cell = field.cells[Math.min(44, Math.floor(s / 0.02))];
      for (const key of ['u', 'v', 'w']) assert.ok(Math.abs(p[key]) <= 2 * cell.u, `${key} = ${p[key]} bij s = ${s}`);
      assert.ok(p.depth >= 0 && p.depth <= wall && p.turbulence >= 0);
    }
  }
});

test('achter elke riffle draait het water bij de bodem terug, en omhoog tegen de riffle aan', () => {
  const field = run();
  for (let i = 0; i < 8; i++) {
    const s0 = zones.riffles[0] + i * 0.075;
    const p = sampleFlow(field, s0 + 0.0375, 0, 0.06);
    assert.equal(p.pocket, i + 1);
    assert.ok(p.u < 0, `u = ${p.u} in vak ${i + 1}`);
    assert.ok(p.u > -0.5 * mean(field.cells, 'u')); // zwak
    const mid = (0.5 * riffleHeight) / p.depth;
    assert.ok(sampleFlow(field, s0 + 0.019, 0, mid).w > 0);
    assert.ok(sampleFlow(field, s0 + 0.056, 0, mid).w < 0);
  }
});

test('in een vol vak is er geen terugstroming meer', () => {
  const field = run(makeSetup(), makeBed({ fill: Array(9).fill(1) }));
  assert.ok(sampleFlow(field, 0.35, 0, 0.5).u > 0);
  for (let s = 0.24; s < 0.84; s += 0.005) for (const hRel of [0.02, 0.06, 0.1, 0.2]) {
    assert.ok(sampleFlow(field, s, 0, hRel).u >= 0);
  }
});

test('proefpunten verlopen vloeiend: een klein stukje verder is nooit een sprong', () => {
  // ongelijk gevulde vakken en een scheve goot, zodat elke grens echt iets kan laten springen
  const field = run(makeSetup({ roll: 4 }), makeBed({ fill: [1, 0, 1, 0, 0.5, 0, 1, 0, 1], outletBlock: 0.2 }));
  const keys = ['u', 'v', 'w', 'depth', 'turbulence'];
  assert.ok(sampleFlow(field, 0.35, 0, 0.5).depth > 0);
  const near = (a, b, where) => keys.forEach((key) => assert.ok(Math.abs(a[key] - b[key]) < 0.01, `${key} springt bij ${where}`));
  const step = 0.0001;
  for (const x of [-0.1, 0, 0.06]) for (const hRel of [0.05, 0.15, 0.3, 0.8]) {
    for (let s = 0; s < L; s += step) near(sampleFlow(field, s, x, hRel), sampleFlow(field, s + step, x, hRel), `s = ${s}`);
  }
  for (let hRel = 0.02; hRel < 1; hRel += 0.001) near(sampleFlow(field, 0.35, 0, hRel), sampleFlow(field, 0.35, 0, hRel + 0.001), `hRel = ${hRel}`);
  for (let x = -0.11; x < 0.11; x += step) near(sampleFlow(field, 0.35, x, 0.3), sampleFlow(field, 0.35, x + step, 0.3), `x = ${x}`);
});

test('in de toelopende inloop buigt het water naar het midden', () => {
  const field = run();
  assert.ok(sampleFlow(field, 0.08, 0.1, 0.6).v < 0);
  assert.ok(sampleFlow(field, 0.08, -0.1, 0.6).v > 0);
  assert.ok(Math.abs(sampleFlow(field, 0.5, 0.1, 0.6).v) < 1e-9);
});

test('zonder water staat elk proefpunt stil', () => {
  const field = run(makeSetup({ zUp: 0.01, roll: 5 }));
  for (const s of [0.9, 5]) { // stilstaand beekwater bij de uitloop
    const p = sampleFlow(field, s, 0.05, 0.5);
    for (const key of ['u', 'v', 'w', 'turbulence']) assert.equal(p[key], 0, key);
  }
  for (const s of [-1, 0, 0.3, 0.7]) for (const hRel of [0, 0.2, 1]) {
    const p = sampleFlow(field, s, 0.05, hRel);
    for (const key of ['u', 'v', 'w', 'depth', 'turbulence']) assert.equal(p[key], 0, key);
  }
});

test('zonder ballast kan een scheve of te snel doorstroomde goot verschuiven, met ballast nooit', () => {
  const risk = (extra, slope = 5, speed = 0.6) => {
    const setup = makeSetup(extra);
    return driftRisk(run(setup, makeBed(), 5, newFlowState(), siteAt(slope, { speed })), setup);
  };
  assert.equal(risk({ ballast: true, roll: 6 }, 12, 2), 0);
  assert.equal(risk({ ballast: false, zUp: -0.015 }), 0); // rustig water
  assert.ok(risk({ ballast: false }) > 0); // ook een goed afgestelde goot heeft ballast nodig
  assert.ok(risk({ ballast: false, roll: 5 }) > 0);
  assert.ok(risk({ ballast: false, roll: -5 }) > 0);
  assert.ok(risk({ ballast: false, roll: 6 }) > risk({ ballast: false, roll: 5 }));
  assert.ok(risk({ ballast: false }, 12, 2) > 0); // snel water
  assert.ok(risk({ ballast: false, roll: 6 }, 12, 9) <= 1);
});

test('zelfde toestand en zelfde stappen geven precies hetzelfde beeld, ook na bewaren en terugzetten', () => {
  const state = newFlowState();
  run(makeSetup(), makeBed({ scoopBlock: 0.5 }), 1, state);
  const copy = JSON.parse(JSON.stringify(state));
  assert.deepEqual(run(makeSetup(), makeBed(), 1, state), run(makeSetup(), makeBed(), 1, copy));
});
