// Tests voor het sediment in de goudwasgoot: meespoelen, blijven liggen, weer losraken en verloren gaan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SLUICE, BULK } from '../src/sluice/config.js';
import { makeRng } from '../src/sluice/rng.js';
import { assertConserved } from '../src/sluice/ledger.js';
import { newFlowState, computeFlow } from '../src/sluice/flow.js';
import { newBed, bedState, feed, stepSediment, clearOutlet, laneFill } from '../src/sluice/sediment.js';
import { createSession, apply, tick, serialize } from '../src/sluice/session.js';

const DT = SLUICE.TICK;
const { length: L, cells: CELLS } = SLUICE.geometry;
const { capacity } = SLUICE.pockets;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

const GOOD = { pitch: 5, zUp: -0.03, feedPerSecond: 60 };
const LITTLE = { pitch: 2, zUp: -0.008, feedPerSecond: 60 };
const MUCH = { pitch: 10, zUp: -0.045, divert: 1, feedPerSecond: 60 };
const OVERLOADED = { ...GOOD, feedPerSecond: 600 };
const UNSIEVED = { ...GOOD, gezeefd: false };

const sum = (list) => list.reduce((a, b) => a + b, 0);
const mean = (list) => sum(list) / list.length;
const grains = (box) => sum(BULK.map((key) => box[key] ?? 0));

/** Een goot met water, bodem en vondsten; `step` zet alles één tik verder. */
function makeBox({ pitch, zUp, divert = 0, roll = 0, yaw = 0, seed = 1 }) {
  const zDown = -0.008; // de uitloop ligt steeds 8 mm onder het beekwater
  const site = { depth: 0.12, speed: 0.6, drop: L * Math.sin((pitch * Math.PI) / 180) - zUp + zDown };
  const setup = { zUp, zDown, roll, yaw, divert, ballast: true };
  const box = { bed: newBed(), parcels: [], rng: makeRng(seed), flow: newFlowState(), setup, site };
  const water = () => computeFlow(box.flow, setup, site, { ...bedState(box.bed), scoopBlock: 0 }, DT);
  for (let i = 0; i < 150; i++) box.field = water(); // het water loopt al voor het voeren begint
  box.step = (change = (field) => field) => {
    box.field = water();
    return stepSediment(box.bed, box.parcels, change(box.field), box.rng, DT);
  };
  return box;
}

/** De vaste proefemmer, met de vondsten door elkaar. Met `klei` zit er klei in en zit een kwart van de vondsten vast. */
function testBucket(seed, gezeefd = true, klei = false) {
  const finds = [];
  const add = (type, parcels, count = 1) => {
    for (let i = 0; i < parcels; i++) finds.push({ id: finds.length + 1, type, count, inClay: klei && finds.length % 4 === 0 });
  };
  add('dust', 20, 10);
  add('grain', 40);
  add('flake', 12);
  add('picker', 4);
  const rng = makeRng(seed + 1000);
  const order = finds.map((find) => ({ find, at: rng.next() })).sort((a, b) => a.at - b.at).map(({ find }) => find);
  return { bulk: { light: 3000, heavy: 250, gravel: gezeefd ? 0 : 400, clay: klei ? 200 : 0 }, finds: order };
}

/** Alle korrels die ergens in of achter de goot liggen, per soort. */
function countGrains(bed) {
  const places = [...bed.cells, ...bed.pockets, bed.tailings, bed.tailingsCleared];
  return Object.fromEntries(BULK.map((key) => [key, sum(places.map((p) => p[key] ?? 0))]));
}

/** Alles heel, eindig en niet negatief, geen vak te vol, elke vondst op één plek. */
function assertSound({ bed, parcels }) {
  for (const place of [...bed.cells, ...bed.pockets, bed.tailings, bed.tailingsCleared]) {
    for (const key of BULK) {
      if (key in place) assert.ok(Number.isInteger(place[key]) && place[key] >= 0, `${key} = ${place[key]}`);
    }
  }
  for (const pocket of bed.pockets) assert.ok(grains(pocket) <= capacity);
  const inPockets = bed.pockets.flatMap((p, k) => p.finds.map((id) => `${id} in ${k}`)).sort();
  assert.deepEqual(inPockets, parcels.filter((p) => p.where === 'pocket').map((p) => `${p.id} in ${p.pocket}`).sort());
  for (const p of parcels) {
    assert.ok(['transit', 'pocket', 'tailings'].includes(p.where));
    if (p.where === 'transit') assert.ok(Number.isInteger(p.cell) && p.cell >= 0 && p.cell < CELLS && p.pocket === -1);
  }
}

/** Alles wat gevoerd is, is terug te vinden: vondsten per soort en korrels per soort. Geeft hoeveel klei zand werd. */
function assertAllThere(box, fed, fedFinds) {
  assertSound(box);
  const at = (where) => box.parcels.filter((p) => p.where === where);
  assertConserved(fedFinds, { transit: at('transit'), pockets: at('pocket'), tailings: at('tailings') });
  // een klont die breekt wordt één korrel zand: klei min één, licht zand plus één
  const now = countGrains(box.bed);
  const broken = fed.clay - now.clay;
  const freed = fedFinds.filter((f) => f.inClay).length - box.parcels.filter((p) => p.inClay).length;
  assert.ok(broken >= 0 && broken <= freed, `${broken} klonten weg bij ${freed} losgekomen vondsten`);
  assert.deepEqual(now, { light: fed.light + broken, heavy: fed.heavy, gravel: fed.gravel, clay: fed.clay - broken });
  return broken;
}

/** Voert de proefemmer in gelijkmatig tempo, laat 30 s doorstromen en telt waar alles ligt. */
function run({ feedPerSecond, seconds = 30, seed = 1, gezeefd = true, klei = false, check, ...setup }) {
  const box = makeBox({ ...setup, seed });
  const { bulk, finds } = testBucket(seed, gezeefd, klei);
  const total = grains(bulk);
  const fed = { light: 0, heavy: 0, gravel: 0, clay: 0, finds: 0 };
  const feedSteps = Math.ceil(total / feedPerSecond / DT);
  const fedFinds = [];
  let peakFill = 0;
  for (let i = 1; i <= feedSteps + Math.round(seconds / DT); i++) {
    if (i <= feedSteps) {
      const part = i / feedSteps;
      const amount = {};
      for (const key of BULK) {
        amount[key] = Math.floor(bulk[key] * part) - fed[key];
        fed[key] += amount[key];
      }
      amount.finds = finds.slice(fed.finds, Math.floor(finds.length * part));
      fed.finds += amount.finds.length;
      fedFinds.push(...amount.finds.map(({ type, count, inClay }) => ({ type, count, inClay })));
      feed(box.bed, box.parcels, amount);
    }
    box.step();
    peakFill = Math.max(peakFill, ...bedState(box.bed).fill);
    if (check && i % 30 === 0) check(box, fed, fedFinds);
  }
  const { bed, parcels } = box;
  const share = (type, where) => {
    const all = parcels.filter((p) => p.type === type);
    return sum(all.filter((p) => p.where === where).map((p) => p.count)) / sum(all.map((p) => p.count));
  };
  const caught = (...types) => parcels.filter((p) => p.where === 'pocket' && types.includes(p.type));
  return {
    kept: Object.fromEntries(['dust', 'grain', 'flake', 'picker'].map((type) => [type, share(type, 'pocket')])),
    lost: Object.fromEntries(['dust', 'grain', 'flake', 'picker'].map((type) => [type, share(type, 'tailings')])),
    tailings: Object.fromEntries(['light', 'heavy'].map((key) => [key, bed.tailings[key] / bulk[key]])),
    inPockets: Object.fromEntries(['light', 'heavy', 'gravel'].map((key) => [key, sum(bed.pockets.map((p) => p[key]))])),
    inPocketsOf: (...types) => caught(...types).map((p) => p.pocket),
    fill: bedState(bed).fill,
    peakFill,
  };
}

// de proeven over 20 zaden worden door meer tests gebruikt en maar één keer gedaan
const done = new Map();
function average(scenario) {
  if (!done.has(scenario)) done.set(scenario, SEEDS.map((seed) => run({ ...scenario, seed })));
  const runs = done.get(scenario);
  return Object.assign((pick) => mean(runs.map(pick)), { runs });
}

test('een nieuwe goot is leeg', () => {
  const bed = newBed();
  assert.equal(bed.cells.length, 45);
  assert.equal(bed.pockets.length, 9);
  assert.deepEqual(bedState(bed), { fill: Array(9).fill(0), outletBlock: 0, load: Array(45).fill(0) });
});

test('voeren legt korrels en vondsten in de inloop', () => {
  const bed = newBed(), parcels = [];
  feed(bed, parcels, { light: 5, heavy: 2, gravel: 1, clay: 3, finds: [{ id: 7, type: 'grain', count: 1, inClay: false }] });
  feed(bed, parcels, { light: 1, heavy: 0, gravel: 0, clay: 0, finds: [] });
  assert.deepEqual(bed.cells[0], { light: 6, heavy: 2, gravel: 1, clay: 3 });
  assert.equal(bedState(bed).load[0], 12);
  assert.deepEqual(parcels, [{ id: 7, type: 'grain', count: 1, inClay: false, where: 'transit', cell: 0, pocket: -1, band: 1 }]);
});

test('behoud: op elk moment is alles wat gevoerd is terug te vinden, ook als er klei breekt', () => {
  let broken = 0;
  for (const scenario of [GOOD, LITTLE, { ...MUCH, gezeefd: false }]) {
    for (const seed of SEEDS.slice(0, 5)) {
      let last = 0;
      run({ ...scenario, seed, klei: true, check: (...args) => { last = assertAllThere(...args); } });
      broken += last;
    }
  }
  assert.ok(broken > 0, 'er brak geen enkele klont');
});

test('zelfde zaad geeft precies dezelfde uitkomst', () => {
  const play = () => {
    const box = makeBox({ ...GOOD, seed: 9 });
    feed(box.bed, box.parcels, { ...testBucket(9).bulk, finds: testBucket(9).finds });
    for (let i = 0; i < 300; i++) box.step();
    return { bed: box.bed, parcels: box.parcels, state: box.rng.state };
  };
  assert.deepEqual(play(), play());
});

test('niets beweegt stroomopwaarts', () => {
  const box = makeBox({ ...MUCH, seed: 4 });
  const { bulk, finds } = testBucket(4);
  feed(box.bed, box.parcels, { ...bulk, finds });
  let before = new Map();
  for (let i = 0; i < 600; i++) {
    box.step();
    for (const p of box.parcels) {
      const at = p.where === 'tailings' ? CELLS : p.cell;
      assert.ok(at >= (before.get(p.id) ?? 0), `vondst ${p.id} ging terug`);
      before.set(p.id, at);
    }
  }
});

test('goede opstelling: het goud blijft liggen en het lichte zand spoelt weg', () => {
  const good = average(GOOD);
  assert.ok(good((r) => r.kept.grain) >= 0.85, `korrels ${good((r) => r.kept.grain)}`);
  assert.ok(good((r) => r.kept.dust) >= 0.4, `stof ${good((r) => r.kept.dust)}`);
  assert.ok(good((r) => r.tailings.light) >= 0.8, `licht zand ${good((r) => r.tailings.light)}`);
});

test('te weinig stroming: de vakken pakken dicht met zand en vangen minder stof', () => {
  const little = average(LITTLE), good = average(GOOD);
  assert.ok(little((r) => 1 - r.tailings.light) > 0.5, `licht zand gebleven ${little((r) => 1 - r.tailings.light)}`);
  for (const k of [0, 1, 2]) assert.ok(little((r) => r.fill[k]) >= 0.9, `vak ${k}: ${little((r) => r.fill[k])}`);
  assert.ok(little((r) => r.kept.dust) < good((r) => r.kept.dust), `stof ${little((r) => r.kept.dust)}`);
});

test('te veel stroming: meer stof en zwart zand spoelen de goot uit', () => {
  const much = average(MUCH), good = average(GOOD);
  assert.ok(much((r) => r.lost.dust) > good((r) => r.lost.dust));
  assert.ok(much((r) => r.tailings.heavy) > good((r) => r.tailings.heavy));
});

test('overladen: te snel voeren kost stof en vlokken en vult de vakken verder', () => {
  const over = average(OVERLOADED), good = average(GOOD);
  assert.ok(over((r) => r.kept.dust) < good((r) => r.kept.dust), `stof ${over((r) => r.kept.dust)}`);
  assert.ok(over((r) => r.kept.flake) < good((r) => r.kept.flake), `vlokken ${over((r) => r.kept.flake)}`);
  assert.ok(over((r) => r.peakFill) > good((r) => r.peakFill));
});

test('grof goud ligt vooraan, stof verder naar achteren', () => {
  const { runs } = average(GOOD);
  const coarse = runs.flatMap((r) => r.inPocketsOf('grain', 'picker'));
  assert.ok(coarse.filter((k) => k < 3).length > coarse.length / 2);
  assert.ok(mean(runs.flatMap((r) => r.inPocketsOf('dust'))) > mean(runs.flatMap((r) => r.inPocketsOf('grain'))));
});

test('ongezeefd: grind neemt de plaats in de vakken in en er blijft minder stof liggen', () => {
  const unsieved = average(UNSIEVED), good = average(GOOD);
  assert.ok(unsieved((r) => r.inPockets.gravel) > 0);
  assert.ok(unsieved((r) => r.kept.dust) < good((r) => r.kept.dust), `stof ${unsieved((r) => r.kept.dust)}`);
});

test('golf: dubbel water spoelt meer los dan gewoon water, en elke vondst blijft op precies één plek', () => {
  let calm = 0, surge = 0;
  for (const seed of SEEDS) {
    const box = makeBox({ ...GOOD, seed });
    const { bulk, finds } = testBucket(seed);
    // eerst rustig vangen
    for (let i = 0; i < 1650; i++) {
      const part = (n) => Math.floor((n * (i + 1)) / 1650) - Math.floor((n * i) / 1650);
      const at = Math.floor((finds.length * i) / 1650);
      feed(box.bed, box.parcels, { light: part(bulk.light), heavy: part(bulk.heavy), gravel: 0, clay: 0, finds: finds.slice(at, at + part(finds.length)) });
      box.step();
    }
    /** 3 s water vanuit precies deze toestand; geeft het aantal vondsten dat losraakte. */
    const flush = (waterFactor) => {
      const { bed, parcels } = structuredClone({ bed: box.bed, parcels: box.parcels });
      const rng = makeRng(box.rng.state);
      const water = { Q: waterFactor * box.field.Q, pond: 0 };
      const from = new Map();
      for (let i = 0; i < 90; i++) {
        // zonder tijd in de stroming blijft het debiet staan
        const field = computeFlow(water, box.setup, box.site, { ...bedState(bed), scoopBlock: 0 }, 0);
        const pocketOf = new Map(parcels.map((p) => [p.id, p.pocket]));
        for (const id of stepSediment(bed, parcels, field, rng, DT).released) from.set(id, pocketOf.get(id));
        assertSound({ bed, parcels });
      }
      assert.equal(parcels.length, finds.length);
      for (const [id, pocket] of from) {
        const p = parcels.find((q) => q.id === id);
        if (p.where === 'pocket') assert.ok(p.pocket >= pocket);
      }
      return from.size;
    };
    calm += flush(1);
    surge += flush(2);
  }
  assert.ok(surge > calm, `golf ${surge}, gewoon water ${calm}`);
});

test('beschut bed: een vol vak spoelt uit tot een bed dat blijft liggen, en dubbel water schuurt het dieper uit', () => {
  const box = makeBox(GOOD);
  for (const pocket of box.bed.pockets) Object.assign(pocket, { light: capacity - 40, heavy: 40 });
  /** Zoveel minuten schoon water met dit debiet; geeft wat er dan in de vakken ligt. */
  const rinse = (Q, minutes) => {
    for (let i = 0; i < (minutes * 60) / DT; i++) {
      // zonder tijd in de stroming blijft het debiet staan
      box.field = computeFlow({ Q, pond: 0 }, box.setup, box.site, { ...bedState(box.bed), scoopBlock: 0 }, 0);
      stepSediment(box.bed, box.parcels, box.field, box.rng, DT);
      assertSound(box);
    }
    return box.bed.pockets.map(({ light, heavy }) => ({ light, heavy }));
  };
  const { Q } = box.field;
  const bed = rinse(Q, 3);
  bed.forEach((pocket, k) => {
    const left = grains(pocket) / capacity;
    assert.ok(left > 0.04 && left < 0.6, `vak ${k} ligt nog ${left} vol`);
    // licht zand ligt bovenop en gaat het eerst
    assert.ok(pocket.heavy / grains(pocket) > 2 * (40 / capacity), `vak ${k}: ${pocket.heavy} zwart, ${pocket.light} licht`);
  });
  assert.deepEqual(rinse(Q, 5), bed); // het bed loopt niet leeg
  const scoured = rinse(2 * Q, 3);
  scoured.forEach((pocket, k) => assert.ok(grains(pocket) < 0.7 * grains(bed[k]), `vak ${k}: ${grains(pocket)} van ${grains(bed[k])}`));
  assert.deepEqual(countGrains(box.bed), { light: 9 * (capacity - 40), heavy: 9 * 40, gravel: 0, clay: 0 });
});

test('klei: een vondst in een klont gaat met de klont verloren, tenzij die onderweg breekt', () => {
  let lostInClay = 0, freed = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const box = makeBox({ ...GOOD, seed });
    feed(box.bed, box.parcels, { light: 0, heavy: 0, gravel: 0, clay: 1, finds: [{ id: 1, type: 'grain', count: 1, inClay: true }] });
    const [p] = box.parcels;
    let lost = [];
    for (let i = 0; i < 900 && p.where === 'transit'; i++) lost = box.step().lost;
    assertSound(box);
    if (p.inClay) {
      assert.notEqual(p.where, 'pocket'); // in een klont wordt goud niet gevangen
      if (p.where === 'tailings') { lostInClay++; assert.deepEqual(lost, [1]); }
    } else freed++;
    const { light, clay } = countGrains(box.bed);
    assert.equal(light + clay, 1); // een gebroken klont wordt zand, er verdwijnt niets
  }
  assert.ok(lostInClay > 0, 'geen enkele klont haalde de uitloop');
  assert.ok(freed > 0, 'geen enkele klont brak');
});

test('zwart zand neemt in een vol vak de plaats in van licht zand', () => {
  const box = makeBox(GOOD);
  box.bed.pockets[0].light = capacity;
  feed(box.bed, box.parcels, { light: 0, heavy: 100, gravel: 0, clay: 0, finds: [] });
  // zonder losspoelen, zodat alleen het verdringen te zien is
  const still = (field) => ({ ...field, pockets: field.pockets.map((p) => ({ ...p, uStarPocket: 0 })) });
  for (let i = 0; i < 60; i++) {
    box.step(still);
    assert.equal(grains(box.bed.pockets[0]), capacity);
  }
  assert.ok(box.bed.pockets[0].heavy > 0);
  assert.deepEqual(countGrains(box.bed), { light: capacity, heavy: 100, gravel: 0, clay: 0 });
});

test('in een vol vak past geen goud meer', () => {
  const box = makeBox(GOOD);
  for (const pocket of box.bed.pockets) pocket.gravel = capacity; // grof grind blijft liggen
  feed(box.bed, box.parcels, { light: 0, heavy: 0, gravel: 0, clay: 0, finds: testBucket(1).finds });
  for (let i = 0; i < 300; i++) assert.deepEqual(box.step().captured, []);
});

test('uitloop: de hoop maakt hem dicht en opzij scheppen maakt hem weer vrij', () => {
  const bed = newBed();
  bed.tailings.light = 1000;
  const low = bedState(bed).outletBlock;
  bed.tailings.gravel = 2000;
  const high = bedState(bed).outletBlock;
  assert.ok(low > 0 && high > low && high < 1);
  bed.tailings.light = 1e6;
  assert.equal(bedState(bed).outletBlock, 1);
  clearOutlet(bed);
  assert.equal(bedState(bed).outletBlock, 0);
  bed.tailings.light = 3;
  clearOutlet(bed);
  assert.deepEqual(bed.tailingsCleared, { light: 1000003, heavy: 0, gravel: 2000, clay: 0 });
});

test('de hele emmer in twee seconden en dan tien minuten water: de boekhouding klopt', () => {
  const total = grains(testBucket(1, false, true).bulk);
  const result = run({ ...GOOD, gezeefd: false, klei: true, feedPerSecond: total / 2, seconds: 600, check: assertAllThere });
  assert.ok(result.fill.every((f) => Number.isFinite(f) && f >= 0 && f <= 1));
  assert.equal(result.lost.grain + result.kept.grain, 1);
});

test('zonder water of heel scheef: er raakt niets zoek en niets wordt oneindig', () => {
  for (const setup of [{ pitch: 5, zUp: 0.01 }, { ...GOOD, roll: 6 }, { ...LITTLE, roll: -6 }, { ...LITTLE, pitch: 0 }]) {
    const box = makeBox(setup);
    const { bulk, finds } = testBucket(1, false);
    feed(box.bed, box.parcels, { ...bulk, clay: 50, finds });
    for (let i = 0; i < 900; i++) box.step();
    assertSound(box);
    assert.deepEqual(countGrains(box.bed), { ...bulk, clay: 50 });
    assert.equal(box.parcels.length, finds.length);
    if (setup.zUp > 0) assert.ok(box.parcels.every((p) => p.where === 'transit' && p.cell === 0));
  }
});

test('een uur lang een onmogelijke opstelling met een dichte uitloop: geen onzin en niets zoek', () => {
  const box = makeBox({ pitch: 0, zUp: -0.03, roll: 6, yaw: 60 });
  const pile = SLUICE.tuning.sediment.tailingsFull;
  box.bed.tailings.gravel = pile; // de uitloop zit al dicht
  const { bulk, finds } = testBucket(1, false, true);
  const fedFinds = finds.map(({ type, count, inClay }) => ({ type, count, inClay }));
  feed(box.bed, box.parcels, { ...bulk, finds });
  for (let i = 1; i <= 3600 / DT; i++) {
    box.step();
    if (i % 900 !== 0) continue;
    assertAllThere(box, { ...bulk, gravel: bulk.gravel + pile }, fedFinds);
    assert.equal(bedState(box.bed).outletBlock, 1);
    const numbers = [box.field.Q, ...box.field.cells.flatMap((c) => [c.h, c.u, c.uStar]), ...box.field.pockets.map((p) => p.uStarPocket),
      ...[...box.bed.rest, ...box.bed.restCaught, ...box.bed.restReleased].flatMap((rest) => Object.values(rest))];
    assert.ok(numbers.every((n) => Number.isFinite(n) && n >= 0));
  }
});

/** Speelt een kleine emmer door een goot die waterpas ligt en geeft een vingerafdruk van de hele sessie. */
function levelPrint({ zUp, drop, change = [] }) {
  const site = { depth: 0.12, speed: 0.6, drop };
  const s = createSession({ id: 'waterpas', loc: 'adelfors', seed: 7, site });
  const play = (...commands) => { for (const command of commands) assert.equal(apply(s, command).ok, true, command.type); };
  play({ type: 'place', site }, { type: 'setHeights', zUp, zDown: -0.008 }, ...change, { type: 'setBallast', on: true }, { type: 'confirmSetup' });
  play({ type: 'collect', pans: 2 }, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' });
  while (apply(s, { type: 'scoop' }).ok) {
    play({ type: 'pour', rate: 60 });
    while (s.scoop) tick(s);
  }
  tick(s, 300);
  return createHash('sha256').update(JSON.stringify(serialize(s))).digest('hex');
}

// Eerst opgenomen met versie e83e310, van voordat scheef liggen iets met het zand deed, en opnieuw toen er een beschut
// bed in de vakken kwam: met `shelter` op 0 geeft de goot nog precies de oude vingerafdrukken. Alleen opnieuw opnemen als de
// afstelling in config.js of de vorm van de sessie met opzet verandert, nooit om een wijziging aan de banen goed te praten.
const LEVEL = {
  ondiep: [{ zUp: -0.03, drop: 0.1 }, 'b6178eae47f2cab4cea7a85c8d2e443767eabc0a055a122c62ae66caa5e84aa5'],
  // hier staat het water tot de rand: dan komt de diepte van een baan een haartje onder het gemiddelde uit
  'zonder verval': [{ zUp: -0.03, drop: 0 }, '682b3b7431391c5702b4399d88d4479f5679119251a02146e4566ca818989b5c'],
  'te veel water': [{ zUp: -0.045, drop: 0.045, change: [{ type: 'setDivert', divert: 1 }] }, '628a85999e6e10223d0c51471ad86876c9e9eb4d9ec8125b968eb100579eb8a4'],
};

for (const [name, [setup, expected]] of Object.entries(LEVEL)) {
  test(`een goot die waterpas ligt rekent precies zoals voordat scheef liggen iets met het zand deed: ${name}`, () => {
    assert.equal(levelPrint(setup), expected);
  });
}

const TILTED = { ...GOOD, roll: 5 };
const TILTED_BACK = { ...GOOD, roll: -5 };

test('scheef: aan de hoge kant pakt het zand vast en er spoelt minder weg dan waterpas', () => {
  const level = average(GOOD), tilted = average(TILTED);
  const packed = (r) => r.inPockets.light;
  assert.ok(tilted(packed) > 2 * level(packed), `${tilted(packed)} tegen ${level(packed)} korrels`);
  assert.ok(tilted((r) => r.tailings.light) < level((r) => r.tailings.light) - 0.03, `${tilted((r) => r.tailings.light)}`);
  assert.ok(tilted((r) => r.kept.dust) < level((r) => r.kept.dust), `stof ${tilted((r) => r.kept.dust)}`);
});

test('scheef naar links of naar rechts maakt voor het zand niets uit en voor het stof alleen toeval', () => {
  const right = average(TILTED), left = average(TILTED_BACK);
  assert.ok(right((r) => r.inPockets.light) > 2 * average(GOOD)((r) => r.inPockets.light));
  for (const key of ['light', 'heavy']) {
    assert.ok(Math.abs(right((r) => r.inPockets[key]) - left((r) => r.inPockets[key])) <= 2, key);
  }
  assert.ok(Math.abs(right((r) => r.kept.dust) - left((r) => r.kept.dust)) < 0.12, `${right((r) => r.kept.dust)} en ${left((r) => r.kept.dust)}`);
});

test('behoud in een scheve goot: een hele emmer lang is alles terug te vinden', () => {
  let checks = 0;
  for (const setup of [TILTED, TILTED_BACK, { ...GOOD, roll: 6, gezeefd: false }, { ...LITTLE, roll: 6 }, { ...MUCH, roll: -6 }]) {
    const { inPockets } = run({ ...setup, klei: true, check: (...args) => { assertAllThere(...args); checks++; } });
    if (setup === TILTED) assert.ok(inPockets.light > 200, `er pakt nauwelijks zand vast: ${inPockets.light}`);
  }
  assert.ok(checks > 100);
});

test('laneFill volgt de scheefstand', () => {
  const { lanes: LANES } = SLUICE.geometry;
  /** Een hele proefemmer door de goot; geeft de vulling van elk vak per baan en van het vak als geheel. */
  const lanesAfter = (setup) => {
    const box = makeBox(setup);
    const { bulk, finds } = testBucket(1);
    feed(box.bed, box.parcels, { ...bulk, finds });
    for (let i = 0; i < 900; i++) box.step();
    return { lanes: laneFill(box.bed, box.field), fill: bedState(box.bed).fill };
  };

  const level = lanesAfter(GOOD);
  assert.equal(level.lanes.length, SLUICE.pockets.count);
  assert.ok(level.fill.some((f) => f > 0), 'er bleef niets liggen');
  level.lanes.forEach((lanes, k) => assert.deepEqual(lanes, Array(LANES).fill(level.fill[k])));

  // een positieve roll legt de kant met positieve x laag: baan 0 is dan de hoge kant
  const tilted = lanesAfter(TILTED);
  const higher = tilted.lanes.filter((lanes) => lanes[0] > lanes[LANES - 1]).length;
  assert.ok(higher > SLUICE.pockets.count / 2, `de hoge kant is maar in ${higher} vakken voller`);
  tilted.lanes.forEach((lanes, k) => {
    assert.ok(lanes.every((f) => f >= 0 && f <= 1), `vak ${k}: ${lanes}`);
    assert.ok(Math.abs(mean(lanes) - tilted.fill[k]) < 1e-9, `vak ${k}: ${mean(lanes)} tegen ${tilted.fill[k]}`);
  });
  // de andere kant op ligt de andere baan hoog
  const back = lanesAfter(TILTED_BACK);
  assert.ok(back.lanes.filter((lanes) => lanes[LANES - 1] > lanes[0]).length > SLUICE.pockets.count / 2);
});
