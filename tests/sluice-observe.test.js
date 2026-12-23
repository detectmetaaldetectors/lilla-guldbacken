import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCATIONS } from '../src/data.js';
import { SLUICE, BUCKET_PANS } from '../src/sluice/config.js';
import { mobility, bedState } from '../src/sluice/sediment.js';
import { COMPONENTS, SIDES } from '../src/sluice/cleanup.js';
import { assertConserved } from '../src/sluice/ledger.js';
import { createSession, apply, tick, serialize, restore, peekFlow, canApply, placesOf, inputOf } from '../src/sluice/session.js';
import { SITES, siteOf } from '../src/sluice/sites.js';
import { observe } from '../src/sluice/observe.js';
import { GOOD, SCENARIOS, startRound, playRound } from '../tools/sluice-report.mjs';

const SECOND = 30; // stappen
const WARNINGS = ['dry', 'packing', 'blowing', 'tilted', 'outlet'];
const SPOTS = Object.keys(SITES).flatMap((loc) => SITES[loc].map((spot) => ({ loc, spot, name: `${loc}, ${spot.id}` })));

function must(s, command) {
  const result = apply(s, command);
  assert.equal(result.ok, true, `${command.type}: ${result.reason}`);
}

/** Voert zoveel seconden en geeft het laatste stromingsbeeld. */
function feedFor(s, rate, seconds) {
  let field = null;
  for (let step = 0; step < seconds * SECOND; step++) {
    if (!s.scoop && canScoop(s)) { must(s, { type: 'scoop' }); must(s, { type: 'pour', rate }); }
    ({ field } = tick(s));
  }
  return field;
}
const canScoop = (s) => Object.values(s.batch.bulk).some((n) => n > 0);

/** Een ronde met deze instellingen, na 60 seconden voeren. */
function after60(change, seed = 1) {
  const way = { ...GOOD, ...change };
  const s = startRound(way, seed, BUCKET_PANS);
  const field = feedFor(s, way.rate, 60);
  return { s, field, seen: observe(s, field) };
}
const played = Object.fromEntries(Object.entries(SCENARIOS).map(([name, change]) => [name, after60(change)]));
const hintOf = (name) => played[name].seen.hint;
const atSpot = (loc, spot, good) => ({ loc, site: spot, zUp: good.zUp, zDown: good.zDown });
const spotOf = (loc, id) => SITES[loc].find((spot) => spot.id === id);

// ---- hints ----

test('goed afgesteld geeft geen waarschuwing', () => {
  assert.equal(hintOf('goed afgesteld'), null);
});

test('elke foute afstelling geeft haar eigen waarschuwing', () => {
  assert.ok(['dry', 'packing'].includes(hintOf('te weinig water')), hintOf('te weinig water'));
  assert.equal(hintOf('te vlak'), 'packing');
  assert.equal(hintOf('te steil'), 'blowing');
  assert.equal(hintOf('te veel water'), 'blowing');
  assert.equal(hintOf('scheef'), 'tilted');
  assert.equal(hintOf('uitloop verstopt'), 'outlet');
});

test('een inloop boven water geeft een droge goot', () => {
  const { s } = after60({});
  must(s, { type: 'setHeights', zUp: 0.02, zDown: 0.02 });
  const { field } = tick(s, 20 * SECOND);
  assert.equal(field.dry, true);
  const { hint, flow } = observe(s, field);
  assert.deepEqual([hint, flow], ['dry', 0]);
});

test('bij het naspoelen meldt de goot dat er nog zand wegloopt, tot het water schoon is', () => {
  const { s } = after60({});
  must(s, { type: 'pour', rate: 0 });
  must(s, { type: 'stopFeeding' });
  assert.equal(observe(s, tick(s).field).hint, 'clearing');
  assert.equal(observe(s, tick(s, 60 * SECOND).field).hint, null);
});

test('bij het tillen gaat de aanwijzing over het tillen', () => {
  const { s } = after60({ roll: 5 });
  must(s, { type: 'pour', rate: 0 });
  must(s, { type: 'stopFeeding' });
  must(s, { type: 'beginLift' });
  assert.equal(observe(s, null).hint, 'lift');
  assert.equal(observe(s, peekFlow(s)).hint, 'lift');
});

test('alleen bij stromend water en bij het tillen is er een aanwijzing', () => {
  const { s: played60, field } = after60({ roll: 5 });
  const s = restore(serialize(played60));
  for (const pocket of s.bed.pockets) pocket.light = SLUICE.pockets.capacity; // dichtgepakt en scheef
  for (const phase of ['adjusting', 'preparing', 'feeding', 'rinsing', 'lifting']) {
    assert.ok(observe({ ...s, phase }, field).hint, phase);
  }
  for (const phase of ['placing', 'cleanup', 'concentrateReady', 'idle']) {
    assert.equal(observe({ ...s, phase }, field).hint, null, phase);
    assert.equal(observe({ ...s, phase }, null).hint, null, phase);
  }
});

test('een goot die gedraaid ligt, meldt dat zolang hij recht te leggen is', () => {
  const { s, field } = after60({});
  const turned = { ...s, setup: { ...s.setup, yaw: 3 } };
  for (const phase of ['adjusting', 'feeding', 'rinsing']) assert.equal(observe({ ...turned, phase }, field).hint, 'shifted', phase);
  assert.notEqual(observe({ ...turned, phase: 'preparing' }, field).hint, 'shifted'); // dan is de opstelling niet te veranderen
  assert.equal(observe({ ...turned, phase: 'lifting' }, field).hint, 'lift');
  assert.equal(observe(s, field).hint, null);
});

// ---- meters ----

test('alle meters blijven tussen 0 en 1', () => {
  const check = (name, { flow, load, bucket }) => {
    for (const [key, value] of Object.entries({ flow, load, bucket })) assert.ok(value >= 0 && value <= 1, `${name}, ${key}: ${value}`);
  };
  for (const [name, { seen }] of Object.entries(played)) check(name, seen);
  const s = createSession({ id: 'leeg', loc: 'adelfors', seed: 1 });
  const empty = observe(s, peekFlow(s)); // nog nergens neergezet: er is geen stroming
  check('leeg', empty);
  assert.deepEqual(empty, { flow: 0, load: 0, bucket: 0, level: 0, hint: null });
});

test('de meters volgen het water, de vakken, de emmer en de scheefstand', () => {
  const seen = (name) => played[name].seen;
  assert.ok(seen('te weinig water').flow < seen('goed afgesteld').flow);
  assert.ok(seen('goed afgesteld').flow < seen('te veel water').flow);
  assert.ok(seen('te vlak').load > seen('goed afgesteld').load);
  assert.equal(seen('scheef').level, 5);
  const s = startRound(GOOD, 1, 1);
  assert.equal(observe(s, null).bucket, 1);
  feedFor(s, 600, 5);
  assert.equal(observe(s, null).bucket, 0);
  const half = seen('goed afgesteld').bucket;
  assert.ok(half > 0.2 && half < 0.6, `${half}`); // 3600 van de ruim 5000 korrels zijn geschept
});

test('kijken verandert de sessie en het stromingsbeeld niet', () => {
  const { s, field } = played['goed afgesteld'];
  const before = [serialize(s), structuredClone(field)];
  observe(s, field);
  assert.deepEqual([serialize(s), field], before);
});

test('de beweeglijkheid volgt de losraakregel: boven 1 raakt een korrel los', () => {
  assert.equal(mobility('dust', 0), 0);
  // u*² = thetaC · g · d · (dichtheid / 1000 - 1)
  const critical = Math.sqrt(0.035 * 9.81 * 0.0002 * 18.3);
  assert.ok(Math.abs(mobility('dust', critical) - 1) < 1e-9);
  assert.ok(Math.abs(mobility('dust', 2 * critical) - 4) < 1e-9);
  assert.ok(mobility('nugget', 0.03) < mobility('light', 0.03));
});

// ---- vooruitkijken ----

test('peekFlow verandert de sessie niet', () => {
  const { s, field } = played['goed afgesteld'];
  const before = serialize(s);
  const seen = peekFlow(s);
  assert.deepEqual(serialize(s), before);
  assert.equal(seen.Q, field.Q); // het debiet loopt niet door
  must(s, { type: 'setHeights', zUp: s.setup.zUp, zDown: s.setup.zDown + 0.01 });
  assert.ok(peekFlow(s).pitch < seen.pitch); // maar de opstelling telt meteen
  assert.equal(peekFlow(createSession({ id: 'x', loc: 'adelfors', seed: 1 })), null);
});

test('de tijd geeft het laatste stromingsbeeld, en dat wordt niet opgeslagen', () => {
  const s = startRound(GOOD, 1, 1);
  assert.equal(tick(s, 0).field, null);
  const { field } = tick(s, 10);
  assert.equal(field.Q, s.flow.Q);
  assert.equal(field.cells.length, SLUICE.geometry.cells);
  assert.ok(!('field' in serialize(s)));
});

test('canApply verandert niets en zegt hetzelfde als apply', () => {
  const site = siteOf('adelfors', 'midden');
  const commands = [
    { type: 'place', site }, { type: 'setHeights', zUp: -0.03, zDown: -0.01 }, { type: 'setHeights', zUp: -0.149, zDown: -0.149 },
    { type: 'setRoll', roll: 2 }, { type: 'setYaw', yaw: 5 }, { type: 'setDivert', divert: 1 }, { type: 'setBallast', on: true },
    { type: 'confirmSetup' }, { type: 'collect', pans: 2 }, { type: 'wet', amount: 1 }, { type: 'breakClay' },
    { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' }, { type: 'scoop', tx: 'nieuw' }, { type: 'scoop', tx: 'al-gedaan' },
    { type: 'pour', rate: 60 }, { type: 'stopFeeding' }, { type: 'resumeFeeding' }, { type: 'clearOutlet' }, { type: 'beginLift' },
    { type: 'lift', tilt: 20, roll: 0, overBucket: false, dt: 1 }, { type: 'endLift' }, { type: 'resumeCleanup' },
    { type: 'rinse', component: 'mat', side: 'top' }, { type: 'takeRejects' }, { type: 'finishCleanup', id: 'c' }, { type: 'takeConcentrate' },
    { type: 'onzin' },
  ];
  const adjusting = createSession({ id: 'a', loc: 'adelfors', seed: 1, site });
  must(adjusting, { type: 'place', site });
  const feeding = startRound(GOOD, 2, 1);
  must(feeding, { type: 'scoop', tx: 'al-gedaan' });
  must(feeding, { type: 'pour', rate: 60 });
  tick(feeding, 50);
  const cleaning = restore(serialize(feeding));
  for (const command of [{ type: 'pour', rate: 0 }, { type: 'stopFeeding' }, { type: 'beginLift' }, { type: 'endLift' }]) must(cleaning, command);

  const accepted = new Set();
  for (const s of [adjusting, feeding, cleaning]) {
    for (const command of commands) {
      const before = serialize(s);
      const said = canApply(s, command);
      assert.deepEqual(serialize(s), before, `${command.type} in ${s.phase}`);
      const { ok, reason } = apply(restore(before), command);
      assert.deepEqual(said, { ok, reason }, `${command.type} in ${s.phase}`);
      if (ok) accepted.add(command.type);
    }
  }
  assert.ok(accepted.size >= 12, [...accepted].join(', '));
});

test('canApply weigert netjes als er geen kopie te maken is', () => {
  const s = createSession({ id: 'a', loc: 'adelfors', seed: 1 });
  s.lastFindId = 5; // vijf vondsten die nergens zijn
  assert.equal(restore(serialize(s)), null);
  const { ok, reason } = canApply(s, { type: 'place', site: siteOf('adelfors', 'midden') });
  assert.equal(ok, false);
  assert.equal(typeof reason, 'string');
});

// ---- werkplekken ----

test('elke plek heeft drie werkplekken die de sessie aanneemt', () => {
  assert.deepEqual(Object.keys(SITES), Object.keys(LOCATIONS));
  for (const loc of Object.keys(SITES)) {
    assert.deepEqual(SITES[loc].map((spot) => spot.id), ['ondiep', 'midden', 'diep']);
    const [shallow, middle, deep] = SITES[loc];
    assert.ok(shallow.depth < middle.depth && middle.depth < deep.depth);
    assert.ok(shallow.speed > middle.speed && middle.speed > deep.speed);
    for (const spot of SITES[loc]) {
      assert.equal(siteOf(loc, spot.id), spot);
      const s = createSession({ id: 'plek', loc, seed: 1 });
      must(s, { type: 'place', site: spot });
      assert.deepEqual(s.site, { depth: spot.depth, speed: spot.speed, drop: spot.drop });
      must(s, { type: 'setHeights', ...spot.good });
      must(s, { type: 'confirmSetup' });
    }
  }
  assert.equal(new Set(SPOTS.map(({ spot: { depth, speed, drop } }) => `${depth} ${speed} ${drop}`)).size, SPOTS.length);
  assert.equal(siteOf('adelfors', 'nergens'), null);
  assert.equal(siteOf('nergens', 'midden'), null);
});

test('op elke werkplek is een goede afstelling te vinden', () => {
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  for (const { loc, spot, name } of SPOTS) {
    for (const height of [spot.good.zUp, spot.good.zDown]) {
      assert.ok(Math.abs(height / 0.005 - Math.round(height / 0.005)) < 1e-9, `${name}: ${height} is geen veelvoud van 5 mm`);
      assert.ok(height >= -spot.depth, `${name}: ${height} ligt onder de bodem`);
    }
    const rounds = [1, 2, 3].map((seed) => playRound({ ...GOOD, ...atSpot(loc, spot, spot.good) }, seed, BUCKET_PANS));
    const dust = mean(rounds.map((round) => round.stofGevangenPct));
    const coarse = mean(rounds.map((round) => round.goudGevangenPct).filter((value) => value !== null));
    assert.ok(dust >= 75, `${name}: ${dust}% stof`);
    assert.ok(coarse >= 97, `${name}: ${coarse}% grof goud`);
  }
});

test('goed afgesteld waarschuwt de goot op geen enkele werkplek', () => {
  for (const { loc, spot, name } of SPOTS) {
    const { hint } = after60(atSpot(loc, spot, spot.good)).seen;
    assert.ok(!WARNINGS.includes(hint), `${name}: ${hint}`);
  }
});

test('de hoogtes van de middelste plek zijn te veel voor de ondiepe en te weinig voor de diepe', () => {
  for (const loc of Object.keys(SITES)) {
    const { good } = spotOf(loc, 'midden');
    assert.equal(after60(atSpot(loc, spotOf(loc, 'ondiep'), good)).seen.hint, 'blowing', loc);
    assert.equal(after60(atSpot(loc, spotOf(loc, 'diep'), good)).seen.hint, 'packing', loc);
  }
});

test('de emmermeter telt ook wat nog in de schep zit', () => {
  const s = startRound(GOOD, 1, 1);
  const left = () => observe(s, null).bucket;
  must(s, { type: 'scoop' });
  assert.equal(left(), 1); // geschept is nog niet gevoerd
  must(s, { type: 'pour', rate: 150 });
  tick(s, 30);
  const half = left();
  assert.ok(half < 1 && half > 0.8, String(half));
  while (canScoop(s) || s.scoop) feedFor(s, 150, 1);
  assert.equal(left(), 0);
});

test('vier emmers achter elkaar zonder optillen: eerst de hoop, dan de aanwijzingen, en één concentraat', () => {
  for (const { loc, spot, name } of SPOTS) {
    const s = startRound({ ...GOOD, ...atSpot(loc, spot, spot.good) }, 1, BUCKET_PANS);
    const blocked = [];
    const hints = new Set();
    for (let bucket = 1; bucket <= 4; bucket++) {
      if (bucket > 1) {
        must(s, { type: 'collect', pans: BUCKET_PANS });
        must(s, { type: 'wet', amount: 1 });
        for (let i = 0; i < SLUICE.batch.breakTimes; i++) must(s, { type: 'breakClay' });
        must(s, { type: 'classify', sieve: 'sieve' });
      }
      while (canScoop(s) || s.scoop) hints.add(observe(s, feedFor(s, 150, 1)).hint);
      blocked.push(bedState(s.bed).outletBlock);
    }
    const { outletButton, outlet } = SLUICE.hints;
    assert.ok(blocked[0] < outletButton && blocked[1] >= outletButton, `${name}: ${blocked}`);
    assert.ok(blocked[2] < outlet && blocked[3] > outlet, `${name}: ${blocked}`);
    assert.ok(hints.has('packing') && hints.has('outlet'), `${name}: ${[...hints]}`);
    must(s, { type: 'clearOutlet' });
    assert.equal(bedState(s.bed).outletBlock, 0);

    for (const type of ['stopFeeding', 'beginLift', 'endLift']) must(s, { type });
    for (const component of COMPONENTS) for (const side of SIDES) must(s, { type: 'rinse', component, side });
    must(s, { type: 'finishCleanup', id: 'partij-1' });
    assert.equal(s.batches, 4);
    assertConserved(inputOf(s), placesOf(s));
  }
});
