// Tests voor de besturing van de goudwasgoot, zonder scherm en met een nagemaakte klok: wat een opdracht kost, wat er
// gebeurt zolang een knop vastgehouden wordt, en wanneer er opgeslagen wordt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE, BULK, BUCKET_PANS } from '../src/sluice/config.js';
import { COMPONENTS, SIDES, liftSway } from '../src/sluice/cleanup.js';
import { createSession, apply, tick, serialize } from '../src/sluice/session.js';
import { siteOf } from '../src/sluice/sites.js';
import { freshSluice, nextId, setupAt } from '../src/sluice/store.js';
import { makeController } from '../src/sluice/controller.js';

const FRAME = SLUICE.TICK;
const SITE = siteOf('adelfors', 'midden');
const newSession = () => createSession({ id: 'sessie-1', loc: 'adelfors', seed: 7 });
const grainsOf = (grains) => BULK.reduce((sum, key) => sum + grains[key], 0);

const SETTING = [{ type: 'place', site: SITE }, { type: 'setHeights', ...SITE.good }, { type: 'setBallast', on: true }];
const FILLING = [{ type: 'confirmSetup' }, { type: 'collect', pans: BUCKET_PANS }];
const FEEDING = [...SETTING, ...FILLING, { type: 'startFeeding' }];
const LIFTING = [...SETTING, { type: 'beginLift' }];

/** Een controller met een eigen spelstand en klok. Tussen twee opdrachten uit `commands` zit steeds genoeg tijd. */
function game(...commands) {
  const state = { loc: 'adelfors', tools: ['sieve'], tool: 'sluice', sluice: { ...freshSluice(), owned: true, session: newSession() } };
  const count = { time: 0, days: 0, lamp: 0, saves: 0 };
  let time = 0; // ms
  const controller = makeController({
    getState: () => state,
    save: () => { count.saves++; },
    advanceTime: (days) => { count.time++; count.days += days; },
    useLamp: () => { count.lamp++; },
    now: () => time,
  });
  const log = []; // elke aangenomen opdracht met het moment erbij, in seconden
  controller.on('command', ({ command }) => log.push({ ...command, at: time / 1000 }));
  const wait = (ms) => { time += ms; };
  /** Laat de lus lopen; geeft wat het laatste beeld opleverde. */
  const run = (seconds) => {
    let last;
    for (let i = Math.round(seconds / FRAME); i > 0; i--) { time += FRAME * 1000; last = controller.frame(FRAME); }
    return last;
  };
  for (const command of commands) {
    wait(400);
    assert.equal(controller.send(command).ok, true, command.type);
  }
  wait(400);
  log.length = 0;
  Object.assign(count, { time: 0, days: 0, lamp: 0, saves: 0 });
  return { state, controller, count, log, wait, run, get session() { return state.sluice.session; } };
}
const typesOf = (log) => log.map(({ type }) => type);

test('een hele ronde via de controller geeft dezelfde sessie als via de sessie zelf', () => {
  const pouring = Array.from({ length: 8 }, (_, i) => [{ type: 'scoop' }, { type: 'pour', rate: 400, submerged: i % 2 === 1 }, 1]).flat();
  const lifting = Array.from({ length: 30 }, (_, i) => ({ type: 'lift', tilt: 14, roll: 0, overBucket: i >= 20, dt: 0.1 }));
  const rinsing = COMPONENTS.flatMap((component) => SIDES.map((side) => ({ type: 'rinse', component, side })));
  const script = [ // een getal is zoveel seconden wachten
    ...SETTING, 3, ...FILLING, { type: 'wet', amount: 1 }, { type: 'breakClay' }, { type: 'classify', sieve: 'sieve' },
    { type: 'startFeeding' }, 1, ...pouring, { type: 'pour', rate: 0 }, { type: 'stopFeeding' }, 4,
    { type: 'beginLift' }, 1, ...lifting, { type: 'endLift' }, 1, ...rinsing, { type: 'finishCleanup', id: 'partij-1' },
  ];
  const played = game();
  const own = { ...freshSluice(), session: newSession() };
  for (const step of script) {
    if (typeof step === 'number') {
      played.run(step);
      tick(own.session, Math.round(step / FRAME));
      continue;
    }
    played.wait(400);
    const wanted = apply(own.session, { ...step, tx: nextId(own, 'tx') });
    assert.deepEqual(played.controller.send(step), wanted);
  }
  assert.equal(played.session.phase, 'concentrateReady');
  assert.ok(grainsOf(played.session.concentrate.bulk) > 0, 'er is niets gevangen');
  assert.deepEqual(serialize(played.session), serialize(own.session));
});

test('vasthouden schept vanzelf en stopt bij loslaten', () => {
  const { controller, session, log, run } = game(...FEEDING);
  assert.equal(controller.hold('feed', true), true);
  run(6);
  assert.deepEqual(typesOf(log), ['scoop', 'pour', 'scoop', 'pour']);
  for (const i of [0, 2]) {
    assert.ok(Math.abs(log[i + 1].at - log[i].at - 0.5) < FRAME / 2, 'de schep is een halve seconde onderweg');
    assert.equal(log[i + 1].rate, 60);
  }
  for (let i = 0; i < 300 && log.at(-1).type !== 'scoop'; i++) run(FRAME);
  const { fetch, pour } = controller.look();
  assert.ok(fetch !== null && pour === 0, 'de schep is onderweg');
  controller.hold('feed', false);
  const before = log.length;
  run(3);
  assert.equal(log.length, before);
  assert.equal(session.pour.rate, 0);

  // en midden in het gieten houdt het meteen op
  controller.hold('feed', true);
  run(1);
  assert.equal(session.pour.rate, 60);
  controller.hold('feed', false);
  assert.equal(session.pour.rate, 0);
});

test('is de emmer leeg, dan laat de knop zichzelf los', () => {
  const { controller, session, run } = game(...FEEDING);
  let released = 0;
  controller.on('release', () => { released++; });
  controller.setPace(2);
  controller.hold('feed', true);
  run(40);
  assert.equal(grainsOf(session.batch.bulk), 0);
  assert.equal(session.scoop, null);
  assert.equal(released, 1);
  assert.equal(controller.hold('feed', true), false);
});

test('een ander tempo en de schep in het water tellen meteen, en elke emmer begint weer rustig', () => {
  const { controller, session, run, wait } = game(...SETTING, { type: 'confirmSetup' });
  controller.setPace(2);
  controller.send({ type: 'collect', pans: BUCKET_PANS });
  assert.equal(controller.pace(), 0);
  controller.send({ type: 'startFeeding' });
  wait(400);
  controller.hold('feed', true);
  run(1);
  controller.setPace(1);
  assert.equal(session.pour.rate, 150);
  controller.setDip(true);
  assert.equal(session.pour.submerged, true);
  assert.deepEqual(controller.look(), { pour: 2, submerged: true, fetch: null, lift: null });
});

test('tijd en lamp tellen één keer per echte handeling', () => {
  const { controller, state, count } = game(...SETTING, { type: 'confirmSetup' });
  const collect = { type: 'collect', pans: BUCKET_PANS };
  assert.equal(controller.send(collect).ok, true);
  assert.deepEqual(count, { time: 1, days: SLUICE.time.bucket, lamp: 1, saves: 1 });
  assert.equal(controller.send(collect).ok, false); // er zit nog grind in de emmer
  state.sluice.seq -= 2; // het kenmerk van de eerste keer komt nog eens langs
  const { ok, repeated } = controller.send(collect);
  assert.deepEqual({ ok, repeated }, { ok: true, repeated: true });
  assert.deepEqual(count, { time: 1, days: SLUICE.time.bucket, lamp: 1, saves: 1 });
});

test('na een fasewissel telt een tik even niet', () => {
  const { controller, session, wait, log } = game(...SETTING, ...FILLING);
  const { seq } = session;
  assert.equal(controller.send({ type: 'startFeeding' }).ok, true);
  wait(100);
  assert.equal(controller.send({ type: 'stopFeeding' }).ok, false);
  assert.equal(controller.hold('feed', true), false);
  assert.equal(session.phase, 'feeding');
  assert.equal(session.seq, seq + 1);
  wait(300);
  assert.equal(controller.send({ type: 'stopFeeding' }).ok, true);
  assert.deepEqual(typesOf(log), ['startFeeding', 'stopFeeding']);
});

test('tillen stuurt elke tiende seconde één opdracht, de eerste twee seconden naast de emmer', () => {
  const { controller, count, log, run } = game(...LIFTING);
  controller.setTilt(5);
  controller.hold('lift', true);
  run(3);
  assert.equal(log.length, 30);
  log.forEach(({ type, overBucket, tilt, dt }, i) => {
    assert.equal(type, 'lift');
    assert.equal(overBucket, i >= 20);
    assert.equal(tilt, 5 + liftSway(i * 0.1));
    assert.equal(dt, 0.1);
  });
  assert.equal(count.saves, 0);
  controller.hold('lift', false);
  assert.equal(count.saves, 1);
});

test('opslaan gebeurt na elke opdracht behalve tillen, en elke vijf seconden alleen als er iets veranderde', () => {
  const still = game(...SETTING, ...FILLING); // geen stromend water
  let told = 0;
  still.controller.on('saved', () => { told++; });
  still.run(12);
  assert.equal(still.count.saves, 0);
  still.controller.send({ type: 'wet', amount: 1 });
  assert.equal(still.count.saves, 1);
  assert.equal(told, 1);
  still.controller.send({ type: 'stopFeeding' }); // geweigerd
  assert.equal(still.count.saves, 1);

  const water = game(...FEEDING); // alleen water: daar valt niets aan te bewaren
  water.run(12);
  assert.equal(water.count.saves, 0);
  water.controller.send({ type: 'scoop' });
  water.controller.send({ type: 'pour', rate: 30 }); // één schep duurt ruim acht seconden
  water.count.saves = 0;
  water.run(4.9);
  assert.equal(water.count.saves, 0);
  water.run(0.2);
  assert.equal(water.count.saves, 1);

  const lift = game(...LIFTING);
  lift.controller.hold('lift', true);
  lift.run(12);
  assert.equal(lift.count.saves, 0);
});

test('de tik meldt wat er gebeurde', () => {
  const { controller, run } = game(...FEEDING);
  const ticks = [];
  controller.on('tick', (summary) => ticks.push(summary));
  controller.hold('feed', true);
  run(3);
  const last = ticks.at(-1);
  assert.equal(last.moved, true);
  assert.equal(last.pour.rate, 60);
  assert.ok(last.Q > 0);
  for (const key of ['captured', 'released', 'lost']) assert.ok(Number.isInteger(last[key]), key);

  const dry = game({ type: 'place', site: SITE }); // zoals hij neergezet wordt: nog boven water
  const heard = [];
  const listen = (summary) => heard.push(summary);
  dry.controller.on('tick', listen);
  const { steps, changed } = dry.run(2);
  assert.deepEqual({ steps, changed }, { steps: 1, changed: false });
  assert.equal(heard.length, 60);
  assert.ok(heard.every(({ moved, Q }) => moved === false && Q === 0));
  dry.controller.off('tick', listen);
  dry.run(1);
  assert.equal(heard.length, 60);
});

test('een knop herhaalt bij vasthouden', () => {
  const { controller, log, run } = game({ type: 'place', site: SITE });
  controller.hold('repeat', true, { type: 'setDivert', divert: 0.5 });
  run(0.3);
  assert.equal(log.length, 0);
  run(0.1);
  assert.equal(log.length, 1);
  run(2);
  assert.ok(log.length >= 12 && log.length <= 14, `${log.length} keer`);
  controller.hold('repeat', false);
  const before = log.length;
  run(1);
  assert.equal(log.length, before);

  // kan het niet verder, dan houdt het vanzelf op
  let tries = 0;
  controller.hold('repeat', true, () => ++tries < 3);
  run(3);
  assert.equal(tries, 3);
});

test('op een bekende werkplek ligt de goot weer zoals hij was bevestigd', () => {
  const { controller, state, session, wait } = game();
  assert.deepEqual(controller.putDown('midden'), { ok: true, kept: false });
  wait(400);
  controller.send({ type: 'setHeights', ...SITE.good });
  controller.send({ type: 'setBallast', on: true });
  assert.equal(setupAt(state.sluice, 'adelfors', 'midden'), null);
  controller.send({ type: 'confirmSetup' });
  assert.deepEqual(setupAt(state.sluice, 'adelfors', 'midden'), { ...SITE.good, roll: 0, divert: 0, ballast: true });

  state.sluice.session = newSession();
  assert.notEqual(state.sluice.session, session);
  wait(400);
  assert.deepEqual(controller.putDown('midden'), { ok: true, kept: true });
  assert.equal(state.sluice.session.setup.zUp, SITE.good.zUp);
  assert.equal(state.sluice.session.setup.ballast, true);
});

test('na het zeven wacht de zeefbak tot er in gekeken is, ook na een volgende emmer', () => {
  const { controller, state } = game(...SETTING, ...FILLING, { type: 'wet', amount: 1 });
  assert.equal(controller.trayWaiting(), false);
  controller.send({ type: 'classify', sieve: 'sieve' });
  assert.equal(controller.trayWaiting(), true);
  controller.checkTray();
  assert.equal(controller.trayWaiting(), false);
  assert.equal(state.sluice.trayChecked, true);
  controller.send({ type: 'classify', sieve: 'sieve' });
  assert.equal(state.sluice.trayChecked, false);
});

test('is de goot intussen ingepakt, dan laat de controller los en meldt hij dat', () => {
  const { controller, state, run } = game(...FEEDING);
  const heard = [];
  controller.on('session', () => heard.push('session'));
  controller.hold('feed', true);
  run(1);
  state.sluice.session = null;
  const { steps, summary } = run(FRAME);
  assert.deepEqual({ steps, summary }, { steps: 0, summary: null });
  assert.deepEqual(heard, ['session']);
  assert.equal(controller.field(), null);
  assert.deepEqual(controller.look(), { pour: 0, submerged: false, fetch: null, lift: null });
  assert.equal(controller.can({ type: 'wet', amount: 1 }), false);
  assert.equal(controller.send({ type: 'wet', amount: 1 }).ok, false);
});
