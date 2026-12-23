import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE, BULK, BUCKET_PANS } from '../src/sluice/config.js';
import { LOCATIONS } from '../src/data.js';
import { assertConserved } from '../src/sluice/ledger.js';
import { makeRng } from '../src/sluice/rng.js';
import { computeFlow } from '../src/sluice/flow.js';
import { bedState, stepSediment } from '../src/sluice/sediment.js';
import { siteFor, Z_DOWN } from '../tools/sluice-report.mjs';
import {
  PHASES, START_SETUP, setupCommands, createSession, apply, tick, serialize, restore, placesOf, inputOf,
} from '../src/sluice/session.js';

const LOC = Object.keys(LOCATIONS)[0];
const SITE = { depth: 0.2, speed: 0.8, drop: 0.05 };
const SECOND = 30; // stappen
const HEIGHTS = { type: 'setHeights', zUp: -0.04, zDown: -0.02 };

const sum = (grains) => BULK.reduce((total, key) => total + (grains[key] ?? 0), 0);
const check = (s) => assertConserved(inputOf(s), placesOf(s));
const fresh = (seed = 7) => createSession({ id: 'proef', loc: LOC, seed, site: SITE });
const viaJson = (s) => restore(JSON.parse(JSON.stringify(serialize(s))));

/** Alle korrels die nu ergens in de sessie zijn. */
function grainsIn(s) {
  const { cells, pockets, tailings, tailingsCleared } = s.bed;
  return [...cells, ...pockets, tailings, tailingsCleared, s.batch?.bulk ?? {}, s.scoop?.bulk ?? {}]
    .reduce((total, grains) => total + sum(grains), 0);
}

/** Voert een opdracht uit die moet lukken en controleert de boekhouding. */
function must(s, command) {
  assert.deepEqual(apply(s, command), { ok: true, events: [] }, `${command.type} moet lukken`);
  check(s);
}

/** Een geweigerde opdracht geeft een reden en laat alles zoals het was. */
function refused(s, command) {
  const before = serialize(s);
  const result = apply(s, command);
  assert.equal(result.ok, false, `${JSON.stringify(command)} moet geweigerd worden in ${s.phase}`);
  assert.ok(typeof result.reason === 'string' && result.reason.length > 0);
  assert.deepEqual(serialize(s), before);
}

/** Laat de tijd lopen en controleert elke 30 stappen de boekhouding. */
function run(s, steps) {
  const seen = { captured: 0, released: 0, lost: 0, moved: false };
  for (let left = steps; left > 0; left -= SECOND) {
    const now = tick(s, Math.min(SECOND, left));
    for (const key of ['captured', 'released', 'lost']) seen[key] += now[key];
    seen.moved ||= now.moved;
    check(s);
  }
  return seen;
}

/** Zoveel pakketjes gingen er ooit de goot in: wat er nog ligt en wat verloren is. */
const fedFinds = (s) => s.parcels.length + s.lost.parcels;

function play(s, script) {
  for (const step of script) {
    if (typeof step === 'number') run(s, step);
    else must(s, step);
  }
  return s;
}

const TO_PREPARING = [{ type: 'place', site: SITE }, HEIGHTS, { type: 'setBallast', on: true }, SECOND, { type: 'confirmSetup' }];
const TO_FEEDING = [...TO_PREPARING, { type: 'collect', pans: 1 }, { type: 'startFeeding' }];

// een hele beurt; een getal is een aantal stappen
const SCRIPT = [
  { type: 'place', site: { depth: 0.3, speed: 0.4, drop: 0.02 } },
  { type: 'place', site: SITE },
  { type: 'setHeights', zUp: -0.045, zDown: -0.01 },
  { type: 'setRoll', roll: 5.5 }, // zo scheef zonder ballast: de goot kan verschuiven
  { type: 'setYaw', yaw: 10 },
  { type: 'setDivert', divert: 0.5 },
  100,
  { type: 'setBallast', on: true },
  { type: 'setRoll', roll: 1 },
  { type: 'confirmSetup' },
  { type: 'collect', pans: 2, tx: 'emmer' },
  { type: 'wet', amount: 0.7 },
  { type: 'breakClay' },
  { type: 'classify', sieve: 'sieve' },
  { type: 'startFeeding' },
  { type: 'scoop', tx: 'schep-1' },
  { type: 'pour', rate: 47 },
  50,
  { type: 'pour', rate: 133, submerged: true }, // halverwege een schep
  25,
  { type: 'pour', rate: 0 },
  { type: 'setBallast', on: false },
  { type: 'setRoll', roll: 6 },
  95,
  { type: 'stopFeeding' },
  60,
  { type: 'clearOutlet', tx: 'vrij-1' },
  { type: 'resumeFeeding' },
  { type: 'pour', rate: 600 },
  25,
  { type: 'scoop', tx: 'schep-2' },
  { type: 'pour', rate: 88.8 },
  120,
  { type: 'stopFeeding' },
  150,
  { type: 'beginLift' },
];

test('een nieuwe sessie begint bij het kiezen van een plek', () => {
  const s = fresh();
  assert.equal(s.phase, 'placing');
  assert.ok(PHASES.includes(s.phase));
  check(s);
  assert.deepEqual(inputOf(s), []);
  assert.throws(() => createSession({ id: 'x', loc: 'nergens', seed: 1, site: SITE }));
  assert.throws(() => createSession({ id: 'x', loc: LOC, seed: NaN, site: SITE }));
  assert.throws(() => createSession({ id: 'x', loc: LOC, seed: 1, site: { depth: 0 } }));
});

test('dezelfde opdrachten en stappen geven dezelfde uitkomst', () => {
  const a = serialize(play(fresh(), SCRIPT));
  assert.equal(a.phase, 'lifting');
  assert.deepEqual(serialize(play(fresh(), SCRIPT)), a);
  assert.notDeepEqual(serialize(play(fresh(8), SCRIPT)).input, a.input);
});

test('300 losse stappen zijn gelijk aan 300 stappen in één keer', () => {
  const start = [...TO_FEEDING, { type: 'scoop' }, { type: 'pour', rate: 71 }];
  const a = play(fresh(), start);
  const b = play(fresh(), start);
  tick(a, 300);
  for (let i = 0; i < 300; i++) tick(b, 1);
  assert.ok(a.parcels.length > 0);
  assert.deepEqual(serialize(a), serialize(b));
});

test('opslaan en herstellen na elke opdracht en midden in elke schep verandert de uitkomst niet', () => {
  const expected = serialize(play(fresh(), SCRIPT));
  let s = fresh();
  const reload = () => {
    const saved = serialize(s);
    s = viaJson(s);
    assert.ok(s, 'een geldige sessie moet te herstellen zijn');
    assert.deepEqual(serialize(s), saved);
  };
  for (const step of SCRIPT) {
    if (typeof step === 'number') {
      for (let left = step; left > 0; left -= 7) { tick(s, Math.min(7, left)); check(s); reload(); }
    } else must(s, step);
    reload();
  }
  assert.deepEqual(serialize(s), expected);
});

test('wat is opgeslagen verandert niet mee en is gewone JSON', () => {
  const s = play(fresh(), [...TO_FEEDING, { type: 'scoop' }, { type: 'pour', rate: 100 }, 20]);
  const saved = serialize(s);
  const text = JSON.stringify(saved);
  assert.deepEqual(JSON.parse(text), saved);
  const copy = restore(saved);
  run(s, 60);
  run(copy, 90);
  assert.equal(JSON.stringify(saved), text);
});

test('herstellen van kapotte gegevens geeft null', () => {
  const s = play(fresh(), [
    ...TO_PREPARING, { type: 'collect', pans: 2 }, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' },
    { type: 'scoop', tx: 'a' }, { type: 'pour', rate: 200 }, 60, { type: 'scoop' }, { type: 'pour', rate: 60 }, 60,
  ]);
  const good = serialize(s);
  assert.ok(restore(good));
  assert.ok(good.parcels.length > 0 && good.batch.finds.length > 0 && good.bed.pockets.some((p) => p.finds.length > 0));

  const broken = {
    'andere versie': (d) => { d.version = 2; },
    'onbekende plek': (d) => { d.loc = 'nergens'; },
    'onbekende fase': (d) => { d.phase = 'x'; },
    'onbekend veld': (d) => { d.extra = 1; },
    'onbekende vondst in de emmer': (d) => { d.batch.finds[0][1] = 'diamant'; },
    'geërfde naam als vondst': (d) => { d.batch.finds[0][1] = 'constructor'; },
    'onbekende vondst in de goot': (d) => { d.parcels[0][1] = 'diamant'; },
    'vondst bijgekomen': (d) => { d.batch.finds[0][2] += 1; },
    'vondst verdwenen': (d) => { d.parcels.pop(); },
    'vondst dubbel': (d) => { d.parcels.push([...d.parcels[0]]); },
    'zelfde nummer twee keer': (d) => { d.batch.finds[0][0] = d.batch.finds[1][0]; },
    'halve vondst': (d) => { d.parcels[0][2] = 0.5; },
    'vak kent de vondst niet': (d) => { d.bed.pockets.find((p) => p.finds.length > 0).finds.pop(); },
    'zUp is geen getal': (d) => { d.setup.zUp = NaN; },
    'zUp te hoog': (d) => { d.setup.zUp = 0.2; },
    'roll te scheef': (d) => { d.setup.roll = 7; },
    'ballast is tekst': (d) => { d.setup.ballast = 'ja'; },
    'beek te snel': (d) => { d.site.speed = 4; },
    'plek weg': (d) => { d.site = null; },
    'negatief debiet': (d) => { d.flow.Q = -1; },
    'oneindig debiet': (d) => { d.flow.Q = Infinity; },
    'onmogelijk debiet': (d) => { d.flow.Q = 1e300; },
    'iets te veel debiet': (d) => { d.flow.Q = 0.21; },
    'te veel water achter de schep': (d) => { d.flow.pond = SLUICE.tuning.flow.pondMax * 1.1; },
    'onmogelijk veel korrels in een cel': (d) => { d.bed.cells[3].light = 1e15; },
    'onmogelijk veel korrels in de uitloop': (d) => { d.bed.tailings.light = 1e15; },
    'onmogelijk veel korrels opzij gezet': (d) => { d.bed.tailingsCleared.light = 1e15; },
    'onmogelijk veel grind in de zeefbak': (d) => { d.rejects.gravel = 1e15; },
    'emmer groter dan een emmer': (d) => { d.batch.full.light = 7000; },
    'onmogelijk veel tijd': (d) => { d.ticks = 1e15; },
    'onmogelijk veel opdrachten': (d) => { d.seq = 1e15; },
    'onmogelijk veel emmers': (d) => { d.batches = 1e15; },
    'onmogelijk veel vondsten': (d) => { d.input.dust += 1e15; d.lost.tailings.dust = (d.lost.tailings.dust ?? 0) + 1e15; },
    'onmogelijk veel pakketjes': (d) => { d.lastFindId += 1e15; d.lost.parcels += 1e15; },
    'te lange lijst vondsten': (d) => {
      for (let i = 1; i <= 20001; i++) d.parcels.push([d.lastFindId + i, 'dust', 1, 0, 0]);
      d.lastFindId += 20001;
      d.input.dust += 20001;
    },
    'negatieve korrels': (d) => { d.bed.cells[3].light = -1; },
    'halve korrels': (d) => { d.bed.tailings.light = 0.5; },
    'te vol vak': (d) => { d.bed.pockets[0].light = SLUICE.pockets.capacity + 1; },
    'cel te weinig': (d) => { d.bed.cells.pop(); },
    'onbekende vondst verloren': (d) => { d.lost.tailings.diamant = 1; },
    'te veel pakketjes verloren': (d) => { d.lost.parcels += 1; },
    'restteller te groot': (d) => { d.bed.rest[0].light = 1; },
    'gieten zonder schep': (d) => { d.scoop = null; },
    'te snel gieten': (d) => { d.pour.rate = 601; },
    'kapotte generator': (d) => { d.rng = 1.5; },
    'negatieve tijd': (d) => { d.ticks = -1; },
    'te veel verwerkte opdrachten': (d) => { d.txDone = Array.from({ length: 65 }, (_, i) => `t${i}`); },
  };
  for (const [name, spoil] of Object.entries(broken)) {
    const data = structuredClone(good);
    spoil(data);
    assert.equal(restore(data), null, name);
  }

  // elk veld dat ontbreekt of leeg is, ook dieper
  const parts = (d) => [d, d.site, d.setup, d.flow, d.batch, d.batch.bulk, d.scoop, d.pour, d.rejects, d.lost, d.bed, d.bed.cells[0], d.bed.pockets[0]];
  parts(good).forEach((part, i) => {
    for (const key of Object.keys(part)) {
      const missing = structuredClone(good);
      delete parts(missing)[i][key];
      assert.equal(restore(missing), null, `${key} ontbreekt`);
      if (part[key] === null) continue; // mag leeg zijn, zoals het concentraat
      const empty = structuredClone(good);
      parts(empty)[i][key] = null;
      assert.equal(restore(empty), null, `${key} is null`);
    }
  });

  const loop = {};
  loop.self = loop;
  for (const nonsense of [undefined, null, 0, 'tekst', [], {}, () => 1, loop, 10n]) assert.equal(restore(nonsense), null);
});

test('ook met de grootste toegestane waarden rekent een herstelde sessie snel door', () => {
  const data = serialize(play(fresh(), [...TO_FEEDING, { type: 'scoop' }, { type: 'pour', rate: 600, submerged: true }]));
  const most = 1e9;
  Object.assign(data.setup, { zUp: 0.1, zDown: -0.15, roll: 6, yaw: 60, divert: 1, ballast: false });
  data.site = { depth: 0.5, speed: 3, drop: 0.3 };
  data.flow = { Q: 0.2, pond: SLUICE.tuning.flow.pondMax };
  for (const cell of data.bed.cells) for (const key of BULK) cell[key] = most;
  for (const key of BULK) { data.bed.tailings[key] = most; data.bed.tailingsCleared[key] = most; }
  for (const key of ['ticks', 'seq']) data[key] = most;
  const rows = 20000;
  for (let i = 1; i <= rows; i++) data.parcels.push([data.lastFindId + i, 'dust', 1, 0, i % SLUICE.geometry.cells]);
  data.lastFindId += rows;
  data.input.dust += rows;
  for (const [zUp, zDown] of [[0.1, -0.15], [-0.15, 0.1], [0.1, 0.1], [-0.15, -0.15]]) {
    Object.assign(data.setup, { zUp, zDown });
    const s = restore(data);
    assert.ok(s, 'de grootste toegestane waarden zijn geldig');
    const begin = performance.now();
    tick(s, 30);
    assert.ok(performance.now() - begin < 3000, 'één seconde rekenen duurt te lang');
    check(s);
  }
});

test('het hardste water dat de goot kan krijgen blijft ruim onder de grens van het opslaan', () => {
  const s = play(fresh(), [
    { type: 'place', site: { depth: 0.5, speed: 3, drop: 0.3 } }, { type: 'setHeights', zUp: -0.15, zDown: -0.15 }, { type: 'setDivert', divert: 1 },
    { type: 'setBallast', on: true }, 90, { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' }, { type: 'scoop' },
    { type: 'pour', rate: 10, submerged: true }, 150, { type: 'pour', rate: 0 },
  ]);
  assert.ok(s.flow.pond > SLUICE.tuning.flow.pondMax * 0.99);
  let highest = 0;
  for (let i = 0; i < 90; i++) { tick(s); highest = Math.max(highest, s.flow.Q); assert.ok(viaJson(s)); }
  assert.ok(highest > 0.05 && highest < 0.1, `${highest} m³/s`);
});

test('een fout in het programma heet geen verkeerde zeef', () => {
  const s = play(fresh(), [...TO_PREPARING, { type: 'collect', pans: 1 }]);
  s.batch.finds = null;
  assert.throws(() => apply(s, { type: 'classify', sieve: 'sieve' }), TypeError);
});

test('bij elke wisseling van fase wordt nagerekend of er geen vondst kwijt is', () => {
  const s = play(fresh(), [...TO_FEEDING, { type: 'scoop' }, { type: 'pour', rate: 300 }, 90]);
  const pocket = s.bed.pockets.find((p) => p.finds.length > 0);
  const id = pocket.finds.pop();
  s.parcels = s.parcels.filter((p) => p.id !== id);
  assert.equal(apply(s, { type: 'setRoll', roll: 1 }).ok, true); // zonder andere fase wordt er niet gerekend
  assert.equal(apply(s, { type: 'scoop' }).ok, true);
  assert.throws(() => apply(s, { type: 'stopFeeding' }), /Boekhouding/);
});

test('opdrachten in de verkeerde fase worden geweigerd en veranderen niets', () => {
  const s = fresh();
  for (const type of ['confirmSetup', 'collect', 'startFeeding', 'scoop', 'pour', 'stopFeeding', 'resumeFeeding', 'clearOutlet', 'beginLift']) {
    refused(s, { type, pans: 1, rate: 10 });
  }
  refused(s, HEIGHTS);
  must(s, { type: 'place', site: SITE });
  refused(s, { type: 'collect', pans: 1 });
  refused(s, { type: 'confirmSetup' }); // de goot staat nog boven water
  must(s, { type: 'setHeights', zUp: 0, zDown: -0.05 });
  refused(s, { type: 'confirmSetup' });
  must(s, HEIGHTS);
  must(s, { type: 'confirmSetup' });

  refused(s, { type: 'place', site: SITE });
  refused(s, HEIGHTS);
  for (const command of [{ type: 'startFeeding' }, { type: 'wet', amount: 1 }, { type: 'breakClay' }, { type: 'classify', sieve: 'none' }]) refused(s, command);
  must(s, { type: 'collect', pans: 1 });
  refused(s, { type: 'collect', pans: 1 });
  refused(s, { type: 'breakClay' }); // nog droog
  refused(s, { type: 'classify', sieve: 'theezeef' });
  must(s, { type: 'startFeeding' });

  refused(s, { type: 'startFeeding' });
  refused(s, { type: 'pour', rate: 10 }); // niets in de schep
  must(s, { type: 'scoop' });
  refused(s, { type: 'scoop' }); // de schep is al vol
  must(s, { type: 'pour', rate: 10 });
  refused(s, { type: 'stopFeeding' });
  refused(s, { type: 'beginLift' });
  must(s, { type: 'pour', rate: 0 });
  refused(s, { type: 'beginLift' });
  must(s, { type: 'stopFeeding' });
  refused(s, { type: 'scoop' });
  refused(s, { type: 'collect', pans: 1 }); // er zit nog grind in de emmer
  must(s, { type: 'beginLift' });
  assert.equal(s.flow.Q, 0);
  refused(s, { type: 'resumeFeeding' });
});

test('waarden buiten het bereik en onzin worden geweigerd', () => {
  const s = fresh();
  for (const site of [undefined, null, {}, { ...SITE, depth: 0 }, { ...SITE, depth: 0.6 }, { ...SITE, speed: -1 }, { ...SITE, speed: 3.1 }, { ...SITE, drop: 0.31 }, { ...SITE, drop: NaN }]) {
    refused(s, { type: 'place', site });
  }
  for (const nonsense of [undefined, null, 'scoop', {}, { type: 'vliegen' }, { type: 'constructor' }]) refused(s, nonsense);
  must(s, { type: 'place', site: SITE });
  const wrong = [
    ['setHeights', { zUp: -0.16, zDown: 0 }], ['setHeights', { zUp: 0, zDown: 0.11 }], ['setHeights', { zUp: NaN, zDown: 0 }], ['setHeights', { zUp: 0 }],
    ['setRoll', { roll: 6.1 }], ['setRoll', { roll: '2' }], ['setYaw', { yaw: -1 }], ['setYaw', { yaw: 61 }], ['setDivert', { divert: 1.1 }],
    ['setDivert', { divert: Infinity }], ['setBallast', { on: 1 }], ['setBallast', {}], ['setRoll', { roll: 1, tx: 5 }], ['setRoll', { roll: 1, tx: '' }],
  ];
  for (const [type, values] of wrong) refused(s, { type, ...values });
  must(s, HEIGHTS);
  must(s, { type: 'confirmSetup' });
  for (const pans of [undefined, 0, 1.5, BUCKET_PANS + 1, NaN]) refused(s, { type: 'collect', pans });
  must(s, { type: 'collect', pans: BUCKET_PANS });
  for (const amount of [undefined, NaN, -0.1, 1.1]) refused(s, { type: 'wet', amount });
  must(s, { type: 'startFeeding' });
  must(s, { type: 'scoop' });
  for (const rate of [undefined, NaN, -1, 601]) refused(s, { type: 'pour', rate });
  refused(s, { type: 'pour', rate: 10, submerged: 'ja' });
});

const SHALLOW = { ...SITE, depth: 0.03 };

test('de goot kan niet dieper liggen dan de bodem van de beek', () => {
  const s = play(fresh(), [{ type: 'place', site: SHALLOW }]);
  for (const [zUp, zDown] of [[-0.031, 0], [0, -0.031], [-0.05, -0.05]]) refused(s, { type: 'setHeights', zUp, zDown });
  must(s, { type: 'setHeights', zUp: -0.03, zDown: -0.03 }); // op de bodem mag wel
  assert.ok(viaJson(s));
  must(s, { type: 'place', site: SITE });
  must(s, { type: 'setHeights', zUp: -0.05, zDown: -0.05 });
});

test('op een ondiepere plek komt de goot op de bodem te liggen', () => {
  const heights = ({ setup }) => [setup.zUp, setup.zDown];
  const s = play(fresh(), [{ type: 'place', site: SITE }, { type: 'setHeights', zUp: -0.05, zDown: -0.02 }]);
  const before = { ...s.setup };
  must(s, { type: 'place', site: SHALLOW });
  assert.deepEqual(s.setup, { ...before, zUp: -0.03 }); // alleen wat te diep lag gaat omhoog
  assert.ok(viaJson(s));
  must(s, { type: 'place', site: { ...SITE, depth: 0.01 } });
  assert.deepEqual(heights(s), [-0.01, -0.01]);
  must(s, { type: 'place', site: SITE });
  assert.deepEqual(heights(s), [-0.01, -0.01]); // en op een diepere plek zakt hij niet vanzelf
});

test('een opgeslagen goot onder de bodem van de beek is ongeldig', () => {
  const good = serialize(play(fresh(), [{ type: 'place', site: SITE }, { type: 'setHeights', zUp: -0.05, zDown: -0.05 }]));
  assert.ok(restore(good));
  for (const key of ['zUp', 'zDown']) {
    const data = structuredClone(good);
    Object.assign(data.setup, { zUp: -0.02, zDown: -0.02, [key]: -0.05 });
    data.site.depth = 0.03;
    assert.equal(restore(data), null, key);
  }
});

test('in een ondiepe beek is er minder water te krijgen dan in een diepe', () => {
  /** Het meeste debiet dat met welke hoogte van de inloop ook te halen is. */
  const most = (depth, divert) => {
    let best = 0;
    for (let mm = 0; mm <= 150; mm += 5) {
      const s = play(fresh(), [{ type: 'place', site: { ...SITE, depth } }, { type: 'setDivert', divert }]);
      if (!apply(s, { type: 'setHeights', zUp: -mm / 1000, zDown: -0.008 }).ok) continue;
      tick(s, 150);
      best = Math.max(best, s.flow.Q);
    }
    return best;
  };
  assert.ok(most(0.03, 0) < 0.7 * most(0.12, 0), 'zonder omleidstenen');
  assert.ok(most(0.03, 1) < 0.95 * most(0.12, 1), 'met omleidstenen');
});

test('dezelfde tx twee keer heeft maar één effect', () => {
  const s = play(fresh(), TO_PREPARING);
  const twice = (command) => {
    must(s, command);
    const before = serialize(s);
    assert.deepEqual(apply(s, command), { ok: true, repeated: true, events: [] });
    assert.deepEqual(serialize(s), before);
  };
  refused(s, { type: 'scoop', tx: 'schep' }); // geweigerd telt niet als verwerkt
  twice({ type: 'collect', pans: 1, tx: 'emmer' });
  must(s, { type: 'startFeeding' });
  twice({ type: 'scoop', tx: 'schep' });
  must(s, { type: 'pour', rate: 600 });
  run(s, 300);
  assert.ok(sum(s.bed.tailings) > 0);
  twice({ type: 'clearOutlet', tx: 'vrij' });
  assert.equal(apply(s, { type: 'scoop', tx: 'schep' }).repeated, true); // ook later nog
  assert.equal(s.scoop, null);

  for (let i = 0; i < 70; i++) must(s, { type: 'setRoll', roll: 1, tx: `r${i}` });
  assert.equal(s.txDone.length, 64);
  assert.equal(s.txDone[0], 'r6');
});

test('de hele emmer gaat schep voor schep de goot in, zonder verschil in korrels of vondsten', () => {
  const s = play(fresh(), [...TO_PREPARING, { type: 'collect', pans: 1 }, { type: 'startFeeding' }]);
  const total = sum(s.batch.bulk);
  const start = { ...s.batch.bulk };
  const finds = s.batch.finds.length;
  let taken = 0;
  while (sum(s.batch.bulk) > 0) {
    const expected = Math.min(250, sum(s.batch.bulk));
    must(s, { type: 'scoop' });
    assert.equal(sum(s.scoop.bulk), expected);
    taken += expected;
    for (const key of BULK) { // naar verhouding uit de emmer
      assert.ok(Math.abs(start[key] - s.batch.bulk[key] - (start[key] * taken) / total) <= 1.5, key);
    }
    assert.ok(s.scoop.finds.every((f) => f.order < taken / total));
    assert.ok(s.batch.finds.every((f) => f.order >= taken / total));
    must(s, { type: 'pour', rate: 300 });
    run(s, 30);
    assert.equal(s.scoop, null);
    assert.equal(s.pour.rate, 0);
    assert.equal(grainsIn(s), total);
  }
  assert.equal(s.batch.finds.length, 0);
  assert.equal(fedFinds(s), finds);

  // lege emmer: scheppen en gieten voegen niets toe
  refused(s, { type: 'scoop' });
  refused(s, { type: 'pour', rate: 100 });
  must(s, { type: 'pour', rate: 0 });
  run(s, 60);
  assert.equal(grainsIn(s), total);
  assert.equal(fedFinds(s), finds);
});

test('gieten volgt het tempo, mengt gelijkmatig en spreidt de vondsten over de schep', () => {
  // een emmer waarvan de eerste schep genoeg vondsten heeft om de spreiding te zien
  let s;
  for (let seed = 1; !(s?.scoop.count >= 4); seed++) {
    assert.ok(seed < 200, 'geen emmer met een rijke eerste schep');
    s = play(fresh(seed), [...TO_FEEDING, { type: 'scoop' }]);
  }
  must(s, { type: 'pour', rate: 40 });
  const { full, count } = s.scoop;
  for (let second = 1; second <= 6; second++) {
    tick(s, SECOND);
    const poured = 250 - sum(s.scoop.bulk);
    assert.ok(Math.abs(poured - 40 * second) <= 1, `${poured} korrels na ${second} s`);
    for (const key of BULK) assert.ok(Math.abs(full[key] - s.scoop.bulk[key] - (full[key] * poured) / 250) <= 1.5, key);
    assert.ok(Math.abs(fedFinds(s) - (count * poured) / 250) <= 0.5);
  }
  // ook een tempo van minder dan één korrel per stap komt uit, al wordt het elke stap opnieuw doorgegeven
  const slow = play(fresh(), [...TO_FEEDING, { type: 'scoop' }]);
  for (let i = 0; i < 300; i++) { apply(slow, { type: 'pour', rate: 7 }); tick(slow); }
  assert.ok(Math.abs(250 - sum(slow.scoop.bulk) - 70) <= 1);
});

test('een schep onder water houdt de stroom tegen zolang er gegoten wordt', () => {
  const start = [...TO_FEEDING, 60, { type: 'scoop' }];
  const free = play(fresh(), [...start, { type: 'pour', rate: 20 }, 60]);
  const blocked = play(fresh(), [...start, { type: 'pour', rate: 20, submerged: true }, 60]);
  assert.ok(blocked.flow.Q < free.flow.Q * 0.5);
  assert.ok(blocked.flow.pond > 0);
  play(blocked, [{ type: 'pour', rate: 0 }, 300]);
  assert.ok(Math.abs(blocked.flow.Q - free.flow.Q) < free.flow.Q * 0.02);
});

test('een volgende emmer mag pas als alles op is, en krijgt nieuwe nummers', () => {
  const s = play(fresh(), [...TO_PREPARING, { type: 'collect', pans: 1 }, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' }]);
  const rejected = structuredClone(s.rejects);
  assert.ok(rejected.gravel > 0);
  while (sum(s.batch.bulk) > 0) {
    must(s, { type: 'scoop' });
    refused(s, { type: 'collect', pans: 1 });
    play(s, [{ type: 'pour', rate: 600 }, 30]);
  }
  const first = inputOf(s).reduce((total, f) => total + f.count, 0);
  const highest = s.lastFindId;
  assert.ok(highest >= Math.max(...s.parcels.map((p) => p.id), ...s.rejects.finds.map((f) => f.id)));
  must(s, { type: 'collect', pans: 1 });
  assert.ok(inputOf(s).reduce((total, f) => total + f.count, 0) > first);
  assert.ok(s.batch.finds.every((f) => f.id > highest));
  assert.deepEqual(s.rejects, rejected);
  play(s, [{ type: 'scoop' }, { type: 'pour', rate: 600 }, 60]);
  assert.ok(viaJson(s));
});

test('een volgende emmer mag je tijdens het voeren en doorspoelen klaarmaken, tot de eerste schep', () => {
  const PREPARE = [{ type: 'wet', amount: 0.8 }, { type: 'breakClay' }, { type: 'classify', sieve: 'sieve' }];
  for (const phase of ['feeding', 'rinsing']) {
    const s = play(fresh(), TO_FEEDING);
    while (sum(s.batch.bulk) > 0) {
      play(s, [{ type: 'scoop' }]);
      for (const command of PREPARE) refused(s, command); // deze emmer is al aangebroken
      play(s, [{ type: 'pour', rate: 600 }, 30]);
    }
    for (const command of PREPARE) refused(s, command); // en nu is hij op
    if (phase === 'rinsing') must(s, { type: 'stopFeeding' });
    must(s, { type: 'collect', pans: 2 });
    const stuck = s.batch.finds.filter((f) => f.inClay).length;
    play(s, PREPARE);
    assert.equal(s.phase, phase);
    assert.ok(s.batch.finds.filter((f) => f.inClay).length < stuck);
    assert.equal(s.batch.bulk.gravel, 0);
    assert.ok(s.rejects.gravel > 0);
    assert.ok(viaJson(s));
    if (phase === 'rinsing') must(s, { type: 'resumeFeeding' });
    must(s, { type: 'scoop' });
    assert.equal(sum(s.scoop.bulk), 250);
    assert.equal(s.scoop.bulk.gravel, 0);
    for (const command of PREPARE) refused(s, command);
    must(s, { type: 'stopFeeding' });
    for (const command of PREPARE) refused(s, command);
  }
});

// een steile, snelle goot waar vondsten uit wegspoelen
const STEEP = [
  { type: 'place', site: { depth: 0.4, speed: 2, drop: 0.12 } }, { type: 'setHeights', zUp: -0.05, zDown: -0.05 }, { type: 'setBallast', on: true },
  { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' }, { type: 'scoop' }, { type: 'pour', rate: 600 }, 13, { type: 'scoop' }, { type: 'pour', rate: 600 }, 13, { type: 'stopFeeding' },
];

test('verloren vondsten opgeteld bewaren verandert niets aan wat er nog in de goot ligt', () => {
  const s = play(fresh(), STEEP);
  // hetzelfde water en sediment, maar dan met alle verloren vondsten nog als pakketje in de lijst
  const { bed, parcels, flow } = structuredClone(s);
  const rng = makeRng(s.rng);
  const lostBefore = s.lost.parcels;
  const tally = { ...s.lost.tailings };
  for (let i = 0; i < 900; i++) {
    const field = computeFlow(flow, s.setup, s.site, { ...bedState(bed), scoopBlock: 0 }, SLUICE.TICK);
    stepSediment(bed, parcels, field, rng, SLUICE.TICK);
  }
  run(s, 900);
  const gone = parcels.filter((p) => p.where === 'tailings');
  assert.ok(gone.length > 0 && s.parcels.length > 0);
  assert.deepEqual(s.parcels, parcels.filter((p) => p.where !== 'tailings'));
  assert.deepEqual(s.bed, bed);
  assert.equal(s.rng, rng.state);
  assert.equal(s.lost.parcels - lostBefore, gone.length);
  for (const { type, count } of gone) tally[type] = (tally[type] ?? 0) + count;
  assert.deepEqual(s.lost.tailings, tally);
});

test('de tijd vertelt wat er gebeurde: gevangen, losgeraakt, verloren en of er iets bewoog', () => {
  const nothing = { captured: 0, released: 0, lost: 0, moved: false };
  /** De tellingen, zonder het stromingsbeeld. */
  const counts = ({ field, ...summary }) => summary;
  const s = fresh();
  assert.deepEqual(tick(s, 50), { ...nothing, field: null });
  play(s, TO_PREPARING.slice(0, 3));
  assert.deepEqual(counts(tick(s, 50)), nothing); // wel water, nog geen grind
  play(s, [{ type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' }]);
  assert.deepEqual(tick(s, 0), { ...nothing, field: null });

  const steep = fresh();
  const seen = { captured: 0, released: 0, lost: 0 };
  let moved = false;
  for (const step of [...STEEP, 900]) {
    if (typeof step !== 'number') { must(steep, step); continue; }
    const now = run(steep, step);
    for (const key of Object.keys(seen)) seen[key] += now[key];
    moved ||= now.moved;
  }
  assert.equal(moved, true);
  assert.ok(seen.lost > 0 && seen.captured > 0);
  assert.equal(seen.lost, steep.lost.parcels);
  assert.equal(seen.captured - seen.released, steep.parcels.filter((p) => p.where === 'pocket').length);
  must(steep, { type: 'beginLift' });
  assert.deepEqual(tick(steep, 50), { ...nothing, field: null });

  // in één keer of stap voor stap telt hetzelfde op
  const [once, apart] = [play(fresh(), STEEP), play(fresh(), STEEP)];
  const total = { ...nothing };
  for (let i = 0; i < 200; i++) {
    const now = tick(apart);
    for (const key of ['captured', 'released', 'lost']) total[key] += now[key];
    total.moved ||= now.moved;
  }
  assert.deepEqual(counts(tick(once, 200)), total);
});

test('er beweegt alleen iets als er echt iets van zijn plaats komt', () => {
  /** Een pan grind door een goot met de inloop op deze hoogte, tot alles gegoten is. */
  const fed = (zUp) => {
    const s = play(fresh(), [
      { type: 'place', site: { depth: 0.12, speed: 0.6, drop: 0.07 } }, { type: 'setHeights', zUp, zDown: -0.008 }, { type: 'setBallast', on: true },
      { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' },
    ]);
    while (sum(s.batch.bulk) > 0) {
      play(s, [{ type: 'scoop' }, { type: 'pour', rate: 120 }]);
      while (s.scoop) assert.equal(run(s, SECOND).moved, true); // zolang er grind bij komt beweegt er wat
    }
    return s;
  };
  const onTheWay = (s) => s.bed.cells.reduce((total, cell) => total + sum(cell), 0);
  const still = (s) => {
    const before = structuredClone([s.bed.cells, s.bed.pockets, s.bed.tailings, s.parcels]);
    assert.equal(tick(s, 300).moved, false);
    assert.deepEqual([s.bed.cells, s.bed.pockets, s.bed.tailings, s.parcels], before);
  };

  const good = fed(-0.03);
  assert.equal(tick(good).moved, true);
  run(good, 200 * SECOND);
  assert.equal(onTheWay(good), 0);
  still(good); // alles is de goot uit of ligt vast

  const choked = fed(-0.004);
  run(choked, 60 * SECOND);
  assert.ok(onTheWay(choked) > 0 && choked.flow.Q > 0);
  still(choked);

  // uit het water getild terwijl er nog grind in de inloop ligt
  const dry = play(fresh(), [...TO_FEEDING, { type: 'setHeights', zUp: 0.02, zDown: 0.02 }, 300, { type: 'scoop' }, { type: 'pour', rate: 600 }, SECOND]);
  assert.equal(dry.flow.Q, 0);
  assert.equal(dry.scoop, null);
  assert.equal(onTheWay(dry), 250);
  still(dry);
});

test('buiten de fasen met stromend water doet de tijd niets', () => {
  const s = fresh();
  const still = () => {
    const before = serialize(s);
    tick(s, 100);
    assert.deepEqual(serialize(s), before, s.phase);
  };
  still();
  play(s, TO_PREPARING);
  still();
  play(s, [{ type: 'collect', pans: 1 }, { type: 'startFeeding' }, 30, { type: 'stopFeeding' }]);
  const { ticks } = s;
  tick(s, 10);
  assert.equal(s.ticks, ticks + 10);
  must(s, { type: 'beginLift' });
  still();
});

test('zonder ballast schuift een scheve goot weg, met ballast blijft hij liggen', () => {
  const start = [{ type: 'place', site: SITE }, HEIGHTS, { type: 'setRoll', roll: 6 }, { type: 'setYaw', yaw: 1 }];
  const loose = play(fresh(), [...start, { type: 'setBallast', on: false }]);
  const heavy = play(fresh(), [...start, { type: 'setBallast', on: true }]);
  const rng = heavy.rng;
  let moved = 0;
  for (let i = 0; i < 1800; i++) {
    const { roll, yaw } = loose.setup;
    tick(loose);
    tick(heavy);
    if (loose.setup.roll !== roll || loose.setup.yaw !== yaw) moved++;
    assert.ok(Math.abs(loose.setup.roll) <= 6 && loose.setup.yaw >= 0 && loose.setup.yaw <= 60);
  }
  assert.ok(moved >= 1 && moved <= 30, `${moved} keer verschoven`); // hooguit 0,2 keer per seconde verwacht
  assert.deepEqual([heavy.setup.roll, heavy.setup.yaw], [6, 1]);
  assert.equal(heavy.rng, rng); // en er is niets getrokken
});

test('ook een goed afgestelde goot verschuift zonder ballast tijdens een ronde, en met ballast nooit', (t) => {
  // zoals "goed afgesteld" in het rapport: 5 graden helling, in 120 s een hele emmer erdoor
  const site = siteFor({ pitch: 5, zUp: -0.03 });
  const shifted = (ballast) => Array.from({ length: 20 }, (_, i) => {
    const s = play(createSession({ id: 'ballast', loc: 'adelfors', seed: i + 1, site }), [
      { type: 'place', site }, { type: 'setHeights', zUp: -0.03, zDown: Z_DOWN }, { type: 'setBallast', on: ballast }, { type: 'confirmSetup' },
      { type: 'collect', pans: BUCKET_PANS }, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' },
    ]);
    for (let step = 0; step < 120 * SECOND; step++) {
      if (!s.scoop && sum(s.batch.bulk) > 0) play(s, [{ type: 'scoop' }, { type: 'pour', rate: 60 }]);
      tick(s);
    }
    check(s);
    return s.setup.roll !== 0 || s.setup.yaw !== 0;
  }).filter(Boolean).length;
  const loose = shifted(false);
  t.diagnostic(`zonder ballast ${loose} van de 20 verschoven`);
  assert.ok(loose >= 10, `maar ${loose} van de 20`);
  assert.equal(shifted(true), 0);
});

test('na 10 minuten voeren past de sessie in 60 kB', (t) => {
  const s = play(fresh(), [...TO_PREPARING, { type: 'collect', pans: 6 }, { type: 'startFeeding' }]);
  let buckets = 1;
  let halfway;
  // de omvang zonder de rijtjes van vondsten die er nu zijn
  const frame = () => {
    const saved = serialize(s);
    for (const pocket of saved.bed.pockets) pocket.finds = [];
    return JSON.stringify({ ...saved, parcels: [], batch: null, scoop: null }).length;
  };
  for (let second = 0; second < 600; second++) {
    if (!s.scoop) {
      if (sum(s.batch.bulk) === 0) { must(s, { type: 'collect', pans: 6 }); buckets++; }
      must(s, { type: 'scoop', tx: `schep-${second}` });
      must(s, { type: 'pour', rate: 125 });
    }
    if (second % 60 === 59) must(s, { type: 'clearOutlet', tx: `vrij-${second}` });
    run(s, SECOND);
    if (second === 299) halfway = frame();
  }
  const size = Buffer.byteLength(JSON.stringify(serialize(s)));
  t.diagnostic(`${size} bytes na ${buckets} emmers en ${s.parcels.length} vondsten in de goot, ${s.lost.parcels} verloren; zonder vondsten ${halfway} en ${frame()}`);
  assert.equal(s.parcels.length, s.parcels.filter((p) => p.where === 'transit' || p.where === 'pocket').length);
  assert.equal(serialize(s).parcels.length, s.parcels.length);
  assert.ok(s.lost.parcels > 0);
  assert.ok(Math.abs(frame() - halfway) < 500, 'de rest groeit niet mee met het aantal emmers');
  assert.ok(buckets > 1);
  assert.ok(size < 60000, `${size} bytes`);
  assert.ok(viaJson(s));
});

test('een bewaarde stand komt terug met gewone opdrachten, ook na een verschoven goot', () => {
  const saved = { zUp: -0.04, zDown: -0.02, roll: 2, divert: 0.5, ballast: true };
  const s = fresh();
  must(s, { type: 'place', site: SITE });
  must(s, { type: 'setYaw', yaw: 7 });
  for (const command of setupCommands(saved)) must(s, command);
  assert.deepEqual(s.setup, { ...saved, yaw: 0 });

  // is de beek hier intussen ondieper, dan wordt alleen de hoogte geweigerd
  const shallow = fresh();
  must(shallow, { type: 'place', site: { ...SITE, depth: 0.03 } });
  const refusals = setupCommands(saved).filter((command) => !apply(shallow, command).ok).map(({ type }) => type);
  assert.deepEqual(refusals, ['setHeights']);
  assert.deepEqual(shallow.setup, { ...saved, zUp: START_SETUP.zUp, zDown: START_SETUP.zDown, yaw: 0 });
  assert.deepEqual(fresh().setup, START_SETUP);
});
