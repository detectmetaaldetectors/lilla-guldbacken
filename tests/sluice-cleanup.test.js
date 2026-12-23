import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE, BULK, BUCKET_PANS } from '../src/sluice/config.js';
import { LOCATIONS } from '../src/data.js';
import { assertConserved, countByType, totals } from '../src/sluice/ledger.js';
import {
  PHASES, createSession, apply, tick, serialize, restore, placesOf, inputOf,
} from '../src/sluice/session.js';
import { bedState } from '../src/sluice/sediment.js';
import { COMPONENTS, newCleanup, liftStep, liftSway, takePortion } from '../src/sluice/cleanup.js';
import { GOOD, siteFor, startRound, Z_DOWN } from '../tools/sluice-report.mjs';

const LOC = Object.keys(LOCATIONS)[0];
const SITE = { depth: 0.2, speed: 0.8, drop: 0.05 };
const SIDES = ['top', 'bottom'];
const GOLD = ['dust', 'grain', 'flake', 'picker', 'nugget'];
const LEVEL = { type: 'lift', tilt: 4, roll: -4, overBucket: true, dt: 1 };
const FINISH = { type: 'finishCleanup', id: 'c1' };

const sum = (bulk) => BULK.reduce((total, key) => total + bulk[key], 0);
const pieces = (finds) => finds.reduce((total, f) => total + f.count, 0);
const check = (s) => assertConserved(inputOf(s), placesOf(s));
const viaJson = (s) => restore(JSON.parse(JSON.stringify(serialize(s))));
const partsBulk = (s) => COMPONENTS.reduce((total, c) => total + sum(s.parts[c].bulk), 0);
const boxBulk = (s) => [...s.bed.cells, ...s.bed.pockets].reduce((total, c) => total + sum({ clay: 0, ...c }), 0);
const ids = (finds) => finds.map((f) => f.id);

function must(s, command) {
  const result = apply(s, command);
  assert.equal(result.ok, true, `${command.type}: ${result.reason}`);
  check(s);
  return result;
}

function refused(s, command) {
  const before = serialize(s);
  const result = apply(s, command);
  assert.equal(result.ok, false, `${JSON.stringify(command)} moet geweigerd worden in ${s.phase}`);
  assert.ok(result.reason.length > 0);
  assert.deepEqual(serialize(s), before);
}

/** Een sessie met een emmer die helemaal door de goot is gegaan, klaar om te tillen. */
function washed(seed, { sieve = 'sieve', change, seconds = 10, heights = {}, pans = 1 } = {}) {
  const s = createSession({ id: 'proef', loc: LOC, seed, site: SITE });
  must(s, { type: 'place', site: SITE });
  must(s, { type: 'setHeights', zUp: -0.04, zDown: -0.02, ...heights });
  must(s, { type: 'setBallast', on: true });
  must(s, { type: 'confirmSetup' });
  must(s, { type: 'collect', pans });
  change?.(s);
  must(s, { type: 'wet', amount: 1 });
  for (let i = 0; i < 3; i++) must(s, { type: 'breakClay' });
  must(s, { type: 'classify', sieve });
  must(s, { type: 'startFeeding' });
  while (sum(s.batch.bulk) > 0) {
    must(s, { type: 'scoop' });
    must(s, { type: 'pour', rate: 250 });
    while (s.scoop) tick(s, 5);
    check(s);
  }
  must(s, { type: 'stopFeeding' });
  tick(s, seconds * 30);
  check(s);
  return s;
}

const BASE = serialize(washed(3, { pans: 3, seconds: 2 })); // één keer rekenen, vaak gebruiken
const base = () => restore(BASE);

function play(s, ...commands) {
  for (const command of commands) must(s, command);
  return s;
}
const lifted = (s = base()) => play(s, { type: 'beginLift' });
const cleaning = (s = base()) => play(lifted(s), LEVEL, { type: 'endLift' });
const ALL_SIDES = COMPONENTS.flatMap((component) => SIDES.map((side) => ({ type: 'rinse', component, side })));

test('de hele keten: elke vondst is per soort terug te vinden', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = play(cleaning(washed(seed, { pans: 3, seconds: 2 })), ...ALL_SIDES, FINISH);
    assert.equal(s.phase, 'concentrateReady');
    const places = placesOf(s);
    const table = totals(places);
    for (const [type, fed] of Object.entries(countByType(inputOf(s)))) {
      const { concentrate, rejects, tailings, spilled, residue } = table[type];
      assert.equal(concentrate + rejects + tailings + spilled + residue, fed, `${type}, zaad ${seed}`);
    }
    assert.equal(places.residue.length + places.spilled.length, 0);
    assert.ok(s.concentrate.finds.length > 0);
    const { id, loc, sessionId, status } = s.concentrate;
    assert.deepEqual({ id, loc, sessionId, status }, { id: 'c1', loc: LOC, sessionId: 'proef', status: 'ready' });
    assert.deepEqual(Object.keys(s.concentrate.finds[0]), ['id', 'type', 'count']);
  }
});

test('optillen verdeelt alles uit de goot over de vier onderdelen', () => {
  const s = base();
  const grains = boxBulk(s);
  const { light, heavy, gravel } = s.bed.pockets.reduce((a, p) => ({ light: a.light + p.light, heavy: a.heavy + p.heavy, gravel: a.gravel + p.gravel }));
  const caught = s.parcels.filter((p) => p.where === 'pocket');
  const loose = s.parcels.filter((p) => p.where === 'transit');
  const { tailings } = structuredClone(s.bed);
  lifted(s);
  const { channel, riffles, mesh, mat } = s.parts;
  assert.equal(partsBulk(s), grains);
  assert.deepEqual([riffles.bulk.heavy, riffles.bulk.gravel, riffles.bulk.light], [heavy, gravel, 0]);
  assert.ok(channel.bulk.light >= light);
  assert.deepEqual(ids(channel.finds), ids(loose).sort((a, b) => a - b));
  assert.deepEqual(ids(riffles.finds), ids(caught.filter((p) => p.type !== 'dust')).sort((a, b) => a - b));
  const dust = caught.filter((p) => p.type === 'dust').length;
  assert.ok(dust > 3);
  assert.equal(mesh.finds.length, Math.round(dust * 0.3));
  assert.equal(mat.finds.length, dust - mesh.finds.length);
  assert.equal(sum(mesh.bulk) + sum(mat.bulk), 0);
  assert.equal(boxBulk(s) + s.parcels.length + s.bed.pockets.flatMap((p) => p.finds).length, 0);
  assert.deepEqual(s.bed.tailings, tailings);
});

test('goud dat bij te weinig water op de inloop bleef liggen, gaat mee omhoog', () => {
  const s = washed(3, { seconds: 1, heights: { zUp: -0.002, zDown: -0.002 } });
  const loose = s.parcels.filter((p) => p.where === 'transit');
  assert.ok(loose.length > 0);
  const grains = boxBulk(s);
  lifted(s);
  assert.equal(s.parts.channel.finds.length, loose.length);
  assert.equal(partsBulk(s), grains);
  play(s, { type: 'endLift' }, ...ALL_SIDES, FINISH);
  assert.equal(sum(s.concentrate.bulk), grains);
  for (const { id } of loose) assert.ok(ids(s.concentrate.finds).includes(id));
});

test('netjes tillen morst niets, ook niet precies op 8 graden', () => {
  const s = lifted();
  const before = structuredClone(s.parts);
  for (const [tilt, roll] of [[4, 4], [-5, 0], [8, -8]]) must(s, { ...LEVEL, tilt, roll, overBucket: false });
  assert.deepEqual(s.parts, before);
  assert.equal(sum(s.spilled.bulk) + s.spilled.parcels + sum(s.catchBucket.bulk), 0);
});

test('scheef tillen naast de emmer is een geboekt verlies dat in het concentraat ontbreekt', () => {
  const finish = (s) => play(s, { type: 'endLift' }, ...ALL_SIDES, FINISH).concentrate;
  const neat = finish(lifted());
  const s = lifted();
  const mats = structuredClone([s.parts.mesh, s.parts.mat]);
  const tilted = { type: 'lift', tilt: -20, roll: 3, overBucket: false, dt: 1 };
  const held = { ...s.parts.riffles.bulk };
  must(s, tilted);
  assert.equal(held.heavy - s.parts.riffles.bulk.heavy, Math.floor(held.heavy * 0.2)); // (20 - 12) / 40
  play(s, tilted, tilted);
  assert.deepEqual([s.parts.mesh, s.parts.mat], mats);
  const sloppy = finish(s);
  assert.ok(s.spilled.parcels > 0 && sum(s.spilled.bulk) > 0);
  for (const key of BULK) assert.equal(sloppy.bulk[key] + s.spilled.bulk[key], neat.bulk[key], key);
  assert.equal(sloppy.finds.length + s.spilled.parcels, neat.finds.length);
  const [all, less] = [countByType(neat.finds), countByType(sloppy.finds)];
  for (const type of Object.keys(all)) assert.equal((less[type] ?? 0) + (s.spilled.finds[type] ?? 0), all[type], type);
});

test('scheef tillen boven de emmer kost niets', () => {
  const s = lifted();
  const grains = partsBulk(s);
  must(s, { type: 'lift', tilt: 0, roll: 90, overBucket: true, dt: 1 }); // ver genoeg om bijna alles te laten vallen
  for (const { bulk, finds } of [s.parts.channel, s.parts.riffles]) {
    assert.ok(BULK.every((key) => bulk[key] <= 1) && finds.length <= 1); // hooguit de laatste blijft hangen
  }
  play(s, { type: 'endLift' }, ...ALL_SIDES, FINISH);
  assert.equal(s.spilled.parcels + sum(s.spilled.bulk), 0);
  assert.equal(sum(s.concentrate.bulk), grains);
});

test('ook in heel kleine stapjes morst er wat, in hele korrels', () => {
  const s = lifted();
  const grains = partsBulk(s);
  const channel = sum(s.parts.channel.bulk);
  for (let i = 0; i < 120; i++) must(s, { type: 'lift', tilt: 14, roll: 0, overBucket: false, dt: 1 / 60 });
  const gone = channel - sum(s.parts.channel.bulk);
  assert.ok(Math.abs(gone / channel - (1 - 0.8 ** 2)) < 0.02, `${gone} van ${channel}`);
  assert.equal(partsBulk(s) + sum(s.spilled.bulk), grains);
  assert.ok(BULK.every((key) => Number.isInteger(s.spilled.bulk[key])));
});

test('hoeveel er morst hangt niet af van de grootte van de stapjes', () => {
  for (const tilt of [10, 14, 20, 33, 60]) {
    const held = { tilt, roll: 0, overBucket: false };
    const once = lifted();
    liftStep(once, { ...held, dt: 2 }); // een opdracht duurt hooguit 1 s, de rekenregel zelf niet
    for (const [steps, dt] of [[2, 1], [20, 0.1], [120, 1 / 60]]) {
      const s = lifted();
      for (let i = 0; i < steps; i++) must(s, { type: 'lift', ...held, dt });
      assert.ok(s.spilled.parcels > 0 || tilt < 20);
      for (const component of ['channel', 'riffles']) {
        for (const key of BULK) {
          const [a, b] = [s.parts[component].bulk[key], once.parts[component].bulk[key]];
          assert.ok(Math.abs(a - b) <= 1, `${tilt} graden, ${steps} stappen, ${component} ${key}: ${a} en ${b}`);
        }
        assert.deepEqual(s.parts[component].finds, once.parts[component].finds, `${tilt} graden, ${steps} stappen`);
      }
    }
  }
});

/** Deel van de korrels op een onderdeel dat bij het tillen naast de emmer viel. */
function spiltShare(component, tilt, seconds) {
  const s = lifted();
  const held = sum(s.parts[component].bulk);
  liftStep(s, { tilt, roll: 0, overBucket: false, dt: seconds });
  return (held - sum(s.parts[component].bulk)) / held;
}

test('schever of langer kost meer, en los zand in de goot valt eerder dan wat achter de riffles zit', () => {
  for (const component of ['channel', 'riffles']) {
    const byTilt = [8, 14, 18, 25, 35].map((tilt) => spiltShare(component, tilt, 2));
    const byTime = [0.5, 1, 2, 4].map((seconds) => spiltShare(component, 18, seconds));
    for (const shares of [byTilt, byTime]) shares.slice(1).forEach((share, i) => assert.ok(share > shares[i], `${component}: ${shares}`));
  }
  for (const tilt of [10, 12, 15, 20, 25, 30]) {
    const [channel, riffles] = [spiltShare('channel', tilt, 2), spiltShare('riffles', tilt, 2)];
    assert.ok(channel > 1.25 * riffles, `${tilt} graden: ${channel} en ${riffles}`);
  }
  assert.ok(spiltShare('channel', 12, 3) > 0.2);
  assert.equal(spiltShare('riffles', 12, 3), 0);
});

test('het lichtste valt het eerst: zwart zand na licht zand, en een goudklomp als allerlaatste', () => {
  const types = Object.keys(SLUICE.finds);
  assert.deepEqual([...SLUICE.tuning.cleanup.findOrder].sort(), [...types].sort());
  assert.deepEqual([...SLUICE.tuning.cleanup.grainOrder].sort(), [...BULK].sort());
  for (const component of ['channel', 'riffles']) {
    const s = newCleanup();
    // van elke soort twee; de zwaarste hebben de laagste nummers
    const finds = [...types, ...types].map((type) => ({ type, count: 1 })).sort((a, b) => (b.type === 'nugget') - (a.type === 'nugget'));
    finds.forEach((find, i) => { find.id = i + 1; });
    s.parts[component] = { bulk: { light: 60, heavy: 40, gravel: 10, clay: 5 }, finds };
    const gone = [];
    let last = s.parts[component];
    for (let i = 0; i < 4000 && last.finds.length > 0; i++) {
      last = structuredClone(last);
      liftStep(s, { tilt: 20, roll: 0, overBucket: i % 2 === 0, dt: 1 / 60 }); // hooguit één vondst per stap
      const now = s.parts[component];
      if (now.bulk.heavy < 40) assert.equal(now.bulk.light, 0);
      const left = new Set(ids(now.finds));
      gone.push(...last.finds.filter((f) => !left.has(f.id)));
      assert.deepEqual(ids(now.finds), [...left].sort((a, b) => a - b)); // wat blijft ligt nog op nummer
      last = now;
    }
    const SMALL = ['dust', 'flake', 'grain', 'picker'];
    const rank = ({ type }) => (SMALL.includes(type) ? SMALL.indexOf(type) : SMALL.length); // daarna alles van 6 mm of groter
    // vlak voor het einde blijft het laatste stuk lang hangen; wat er dan nog ligt is een goudklomp
    assert.ok(gone.length >= finds.length - 1, `${component}: ${gone.length} van ${finds.length}`);
    assert.deepEqual(gone.map(rank), [...gone.map(rank)].sort((a, b) => a - b));
    assert.ok([...gone, ...last.finds].slice(-2).every((f) => f.type === 'nugget'));
    for (const type of types) {
      const same = ids(gone.filter((f) => f.type === type));
      assert.deepEqual(same, [...same].sort((a, b) => a - b), type);
    }
  }
});

test('even te scheef tillen kost weinig grof goud, lang en ver te scheef veel', (t) => {
  // hele rondes zoals "goed afgesteld" in het rapport, tot vlak voor het tillen
  const site = siteFor({ pitch: 5, zUp: -0.03 });
  const rounds = Array.from({ length: 20 }, (_, i) => {
    const s = createSession({ id: 'tillen', loc: 'adelfors', seed: i + 1, site });
    play(s, { type: 'place', site }, { type: 'setHeights', zUp: -0.03, zDown: Z_DOWN }, { type: 'setBallast', on: true }, { type: 'confirmSetup' });
    play(s, { type: 'collect', pans: 6 }, { type: 'wet', amount: 1 }, { type: 'breakClay' }, { type: 'breakClay' }, { type: 'breakClay' });
    play(s, { type: 'classify', sieve: 'sieve' }, { type: 'startFeeding' });
    while (sum(s.batch.bulk) > 0) {
      play(s, { type: 'scoop' }, { type: 'pour', rate: 60 });
      while (s.scoop) tick(s);
    }
    must(s, { type: 'stopFeeding' });
    tick(s, 900);
    return serialize(s);
  });
  const coarse = (finds) => pieces(finds.filter((f) => ['grain', 'flake', 'picker', 'nugget'].includes(f.type)));
  /** Percentage van het grove goud uit de emmer dat in 3 s naast de opvangemmer valt, gemiddeld. */
  const lost = (tilt) => {
    const shares = rounds.map((saved) => {
      const s = lifted(restore(saved));
      const held = coarse([...s.parts.channel.finds, ...s.parts.riffles.finds]);
      for (let i = 0; i < 3; i++) must(s, { type: 'lift', tilt, roll: 0, overBucket: false, dt: 1 });
      const fell = coarse(placesOf(s).spilled);
      assert.ok(fell <= held);
      return (100 * fell) / coarse(inputOf(s));
    });
    return shares.reduce((a, b) => a + b, 0) / shares.length;
  };
  // bij de afstelling ligt elke waarde minstens 4 punten binnen deze grenzen, ook bij twee andere reeksen van 20 zaden
  for (const [tilt, lo, hi] of [[8, 0, 0], [10, 0, 8], [12, 0, 15], [15, 10, 30], [20, 30, 55], [25, 50, 80]]) {
    const share = lost(tilt);
    t.diagnostic(`${tilt} graden: ${share.toFixed(1)}% grof goud weg`);
    assert.ok(share >= lo && share <= hi, `${tilt} graden: ${share.toFixed(1)}%, niet tussen ${lo} en ${hi}`);
  }
});

test('morsen naast en boven de emmer door elkaar: elke korrel en vondst is terug te vinden', () => {
  const s = lifted();
  const grains = partsBulk(s);
  for (let i = 0; i < 40; i++) {
    must(s, { type: 'lift', tilt: 9 + i, roll: -i, overBucket: i % 3 === 0, dt: 0.1 });
    assert.equal(partsBulk(s) + sum(s.spilled.bulk) + sum(s.catchBucket.bulk), grains);
  }
  assert.ok(s.spilled.parcels > 0 && s.catchBucket.finds.length > 0);
});

test('elke kant geeft zijn helft één keer af', () => {
  for (const order of [SIDES, [...SIDES].reverse()]) {
    const s = cleaning();
    for (const component of COMPONENTS) {
      const start = structuredClone(s.parts[component]);
      for (const side of order) {
        const round = side === 'top' ? Math.ceil : Math.floor;
        const before = structuredClone(s.catchBucket);
        assert.deepEqual(must(s, { type: 'rinse', component, side }), { ok: true, events: [] });
        for (const key of BULK) assert.equal(s.catchBucket.bulk[key] - before.bulk[key], round(start.bulk[key] / 2));
        const expected = ids(start.finds).filter((_, i) => (i % 2 === 0) === (side === 'top'));
        assert.deepEqual(ids(s.catchBucket.finds).filter((id) => !ids(before.finds).includes(id)), expected);
        const after = structuredClone([s.parts, s.catchBucket]);
        assert.deepEqual(must(s, { type: 'rinse', component, side }), { ok: true, events: [], already: true });
        assert.deepEqual([s.parts, s.catchBucket], after);
      }
    }
    assert.equal(partsBulk(s), 0);
    assert.deepEqual(placesOf(s).residue, []);
  }
});

const withoutMat = () => play(cleaning(), ...ALL_SIDES.filter((c) => c.component !== 'mat'), FINISH);

test('stof in een mat die niet gespoeld is blijft achter en is niet verloren', () => {
  const clean = play(cleaning(), ...ALL_SIDES, FINISH);
  const s = withoutMat();
  const { residue, concentrate, spilled } = placesOf(s);
  assert.ok(residue.length > 0 && residue.every((f) => f.type === 'dust'));
  assert.equal(spilled.length, 0);
  assert.ok(!residue.some(({ id }) => ids(concentrate).includes(id)));
  assert.equal(concentrate.length + residue.length, clean.concentrate.finds.length);
});

test('wat achterbleef ligt bij de volgende keer weer in de goot', () => {
  const s = withoutMat();
  const left = ids(placesOf(s).residue);
  const [event] = must(s, { type: 'takeConcentrate' }).events;
  assert.equal(s.phase, 'idle');
  assert.deepEqual(ids(placesOf(s).residue), left);
  refused(s, { type: 'place', site: {} });
  must(s, { type: 'place', site: SITE });
  assert.equal(s.phase, 'adjusting');
  assert.deepEqual(placesOf(s).residue, []);
  assert.deepEqual(ids(placesOf(s).pockets), left);
  assert.deepEqual(s.bed.pockets[0].finds, left);
  assert.ok(viaJson(s));
  play(s, { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' }, { type: 'scoop' }, { type: 'pour', rate: 250 });
  tick(s, 300);
  check(s);
  play(cleaning(play(s, { type: 'stopFeeding' })), ...ALL_SIDES, { type: 'finishCleanup', id: 'c2' });
  const again = ids(s.concentrate.finds);
  assert.ok(left.some((id) => again.includes(id)));
  assert.ok(!event.concentrate.finds.some(({ id }) => again.includes(id)));
  assert.ok(viaJson(s));
});

/** Voert opdrachten uit; met `reload` wordt er na elke opdracht opgeslagen en hersteld. */
function playSaved(s, commands, reload) {
  for (const command of commands) {
    must(s, command);
    if (!reload) continue;
    const saved = serialize(s);
    s = viaJson(s);
    assert.ok(s, `herstellen na ${command.type}`);
    assert.deepEqual(serialize(s), saved);
  }
  return s;
}

test('wat bij het opruimen vergeten is, kan er daarna alsnog uit', () => {
  const RESUME = [
    { type: 'resumeCleanup' }, { type: 'rinse', component: 'mat', side: 'top' }, { type: 'rinse', component: 'mat', side: 'bottom' },
    { type: 'takeRejects' }, { type: 'finishCleanup', id: 'c2' },
  ];
  const s = play(withoutMat(), { type: 'takeConcentrate' });
  const { residue, rejects } = placesOf(s);
  const stranded = [...residue, ...rejects].map(({ id, type, count }) => ({ id, type, count })).sort((a, b) => a.id - b.id);
  assert.ok(residue.length > 0 && rejects.length > 0);
  const start = serialize(s);

  must(s, { type: 'resumeCleanup' });
  assert.equal(s.phase, 'cleanup');
  for (const command of ALL_SIDES.filter((c) => c.component !== 'mat')) assert.equal(must(s, command).already, true); // al gespoeld
  for (const command of RESUME.slice(1)) assert.equal(must(s, command).already, undefined);
  assert.deepEqual(must(s, { type: 'takeConcentrate' }).events[0].concentrate.finds, stranded);
  assert.equal(s.phase, 'idle');
  refused(s, { type: 'resumeCleanup' }); // nu is alles op

  const script = [...RESUME, { type: 'takeConcentrate' }, { type: 'place', site: SITE }];
  assert.deepEqual(serialize(playSaved(restore(start), script, true)), serialize(playSaved(restore(start), script, false)));
});

test('een onderdeel dat half gespoeld is, geeft later alleen zijn andere helft nog af', () => {
  const s = play(cleaning(), ALL_SIDES[0], FINISH, { type: 'takeConcentrate' }, { type: 'resumeCleanup' });
  const left = structuredClone(s.parts.channel);
  assert.ok(sum(left.bulk) > 0);
  assert.equal(must(s, ALL_SIDES[0]).already, true);
  must(s, ALL_SIDES[1]);
  assert.deepEqual(s.catchBucket, left);
  // een nieuwe ronde begint weer met kanten die nog niet gespoeld zijn
  play(s, { type: 'finishCleanup', id: 'c2' }, { type: 'takeConcentrate' }, { type: 'place', site: SITE });
  assert.ok(COMPONENTS.every((c) => s.rinsed[c].length === 0));
});

test('verder opruimen kan alleen als er nog iets ligt en de goot nergens staat', () => {
  const RESUME = { type: 'resumeCleanup' };
  refused(play(cleaning(), { type: 'takeRejects' }, ...ALL_SIDES, FINISH, { type: 'takeConcentrate' }), RESUME); // niets over
  must(play(cleaning(), ...ALL_SIDES, FINISH, { type: 'takeConcentrate' }), RESUME); // alleen nog de zeefbak

  const s = createSession({ id: 'proef', loc: LOC, seed: 3, site: SITE });
  const refusedIn = [];
  const not = (state) => { refused(state, RESUME); refusedIn.push(state.phase); };
  not(s);
  for (const command of [
    { type: 'place', site: SITE }, { type: 'setHeights', zUp: -0.04, zDown: -0.02 }, { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' },
  ]) not(play(s, command));
  const t = base();
  not(t);
  for (const command of [{ type: 'beginLift' }, { type: 'endLift' }, FINISH]) not(play(t, command));
  assert.deepEqual(PHASES.filter((phase) => !refusedIn.includes(phase)), ['idle']);
});

test('een goot die met resten opnieuw geplaatst is, kan zonder nieuwe emmer weer omhoog', () => {
  const ROUND = [{ type: 'beginLift' }, { type: 'endLift' }, ...ALL_SIDES, { type: 'finishCleanup', id: 'c2' }];
  const placed = play(withoutMat(), { type: 'takeConcentrate' }, { type: 'place', site: SITE });
  const start = serialize(placed);
  const left = placesOf(placed).pockets.map((f) => f.id);
  assert.ok(left.length > 0);
  for (const before of [[], [{ type: 'confirmSetup' }], [{ type: 'confirmSetup' }, { type: 'collect', pans: 1 }]]) {
    const s = playSaved(restore(start), [...before, ...ROUND], true);
    assert.deepEqual(ids(s.concentrate.finds), left);
    if (before.length < 2) continue;

    // de emmer die al klaarstond is nog heel en kan de volgende ronde gewoon de goot in
    const filled = play(restore(start), ...before).batch;
    assert.deepEqual(s.batch, filled);
    const count = filled.finds.length;
    play(s, { type: 'takeConcentrate' }, { type: 'place', site: SITE }, { type: 'confirmSetup' }, { type: 'startFeeding' });
    const { parcels } = s.lost;
    while (sum(s.batch.bulk) > 0) {
      play(s, { type: 'scoop' }, { type: 'pour', rate: 600 });
      while (s.scoop) tick(s);
    }
    assert.equal(s.parcels.length + s.lost.parcels - parcels, count);
    check(s);
  }
});

test('de hoop bij de uitloop blijft achter als een nieuwe ronde begint', () => {
  const s = play(cleaning(), ...ALL_SIDES, FINISH, { type: 'takeConcentrate' });
  const pile = { ...s.bed.tailings };
  const cleared = { ...s.bed.tailingsCleared };
  const lost = structuredClone(s.lost);
  assert.ok(bedState(s.bed).outletBlock > 0);
  must(s, { type: 'place', site: SITE });
  assert.equal(bedState(s.bed).outletBlock, 0);
  for (const key of BULK) assert.equal(s.bed.tailingsCleared[key], cleared[key] + pile[key], key);
  assert.deepEqual(s.lost, lost);
  assert.ok(viaJson(s));
});

test('tot het voeren mag de goot met zijn resten nog naar een andere plek', () => {
  const s = play(withoutMat(), { type: 'takeConcentrate' }, { type: 'place', site: SITE });
  const pockets = structuredClone(s.bed.pockets);
  assert.ok(pockets[0].finds.length > 0);
  const other = { depth: 0.3, speed: 0.5, drop: 0.03 };
  must(s, { type: 'place', site: other });
  assert.deepEqual(s.site, other);
  assert.deepEqual(s.bed.pockets, pockets);
  tick(s, 30); // ook als het water al even stroomde
  const grains = boxBulk(s) + sum(s.bed.tailings) + sum(s.bed.tailingsCleared);
  must(s, { type: 'place', site: SITE });
  assert.equal(boxBulk(s) + sum(s.bed.tailingsCleared), grains);
  play(s, { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' }, { type: 'scoop' }, { type: 'pour', rate: 250 });
  tick(s, 5);
  refused(s, { type: 'place', site: other });
  play(s, { type: 'pour', rate: 0 }, { type: 'stopFeeding' });
  refused(s, { type: 'place', site: other });
});

test('achtergebleven grind vult de vakken van voren af aan, de rest komt op de inloop', () => {
  const s = play(cleaning(), FINISH, { type: 'takeConcentrate' }); // niets gespoeld
  const { capacity } = SLUICE.pockets;
  s.parts.channel.bulk.light += capacity * 9;
  s.parts.channel.bulk.clay += 5;
  const total = partsBulk(s);
  const clay = COMPONENTS.reduce((n, c) => n + s.parts[c].bulk.clay, 0);
  must(s, { type: 'place', site: SITE });
  for (const { light, heavy, gravel } of s.bed.pockets) assert.equal(light + heavy + gravel, capacity);
  assert.equal(s.bed.cells[0].clay, clay);
  assert.equal(sum(s.bed.cells[0]), total - 9 * capacity);
  assert.equal(partsBulk(s), 0);
  assert.ok(viaJson(s));
});

test('een emmer zonder goud geeft een concentraat zonder goud en zonder stof', () => {
  const change = (s) => {
    s.batch.finds = s.batch.finds.filter((f) => !GOLD.includes(f.type));
    s.batch.finds.forEach((f, i) => { f.id = i + 1; });
    s.lastFindId = s.batch.finds.length;
    s.input = countByType(s.batch.finds);
  };
  const s = play(cleaning(washed(3, { change, sieve: 'none' })), ...ALL_SIDES, FINISH);
  assert.ok(sum(s.concentrate.bulk) > 0);
  assert.ok(s.concentrate.finds.every((f) => !GOLD.includes(f.type)));
  assert.ok(viaJson(s));
});

test('de vondsten uit de zeefbak gaan één keer mee, voor of na het afronden', () => {
  assert.ok(BASE.rejects.finds.length > 0);
  const before = play(cleaning(), { type: 'takeRejects', tx: 'bak' }, ...ALL_SIDES, FINISH);
  const after = play(cleaning(), ...ALL_SIDES, FINISH, { type: 'takeRejects', tx: 'bak' });
  assert.deepEqual(before.concentrate, after.concentrate);
  for (const s of [before, after]) {
    assert.deepEqual(placesOf(s).rejects, []);
    for (const [id] of BASE.rejects.finds) assert.ok(ids(s.concentrate.finds).includes(id));
    assert.equal(apply(s, { type: 'takeRejects', tx: 'bak' }).repeated, true);
    refused(s, { type: 'takeRejects' });
  }
});

test('het concentraat komt er precies één keer uit en blijft geteld', () => {
  const s = play(cleaning(), ...ALL_SIDES, FINISH);
  const expected = structuredClone(s.concentrate);
  const take = { type: 'takeConcentrate', tx: 'pak' };
  assert.deepEqual(must(s, take).events, [{ type: 'concentrate', concentrate: expected }]);
  assert.equal(s.concentrate, null);
  assert.deepEqual(countByType(placesOf(s).concentrate), countByType(expected.finds));
  assert.deepEqual(apply(s, take), { ok: true, repeated: true, events: [] });
  refused(s, { type: 'takeConcentrate' });
  assert.ok(viaJson(s));
});

test('grind dat bij het tillen nog in de schep zat, kan de volgende keer gewoon de goot in', () => {
  const s = createSession({ id: 'proef', loc: LOC, seed: 3, site: SITE });
  play(s, { type: 'place', site: SITE }, { type: 'setHeights', zUp: -0.04, zDown: -0.02 }, { type: 'confirmSetup' }, { type: 'collect', pans: 1 }, { type: 'startFeeding' });
  for (;;) {
    must(s, { type: 'scoop' });
    if (sum(s.batch.bulk) === 0) break;
    must(s, { type: 'pour', rate: 600 });
    tick(s, 30);
  }
  play(s, { type: 'stopFeeding' }, { type: 'beginLift' }, { type: 'endLift' }, ...ALL_SIDES, FINISH, { type: 'takeConcentrate' });
  play(s, { type: 'place', site: SITE }, { type: 'confirmSetup' }, { type: 'startFeeding' }, { type: 'pour', rate: 600 });
  tick(s, 30);
  assert.equal(s.scoop, null);
  check(s);
});

test('porties: alles komt er precies één keer uit en geen portie is te groot', () => {
  const concentrate = play(cleaning(), { type: 'takeRejects' }, ...ALL_SIDES, FINISH).concentrate;
  const original = structuredClone(concentrate);
  for (const capacity of [1, 7, 333, 1000, 1e6]) {
    let rest = concentrate;
    const bulk = Object.fromEntries(BULK.map((key) => [key, 0]));
    const finds = [];
    for (let i = 1; rest.status !== 'empty'; i++) {
      const total = sum(rest.bulk);
      const share = Math.min(capacity, total) / total;
      const result = takePortion(rest, capacity, { id: `p${i}` });
      assert.deepEqual(Object.keys(result.portion), ['id', 'bulk', 'finds']);
      assert.equal(result.portion.id, `p${i}`);
      assert.equal(sum(result.portion.bulk), Math.min(capacity, total));
      for (const key of BULK) {
        assert.ok(Math.abs(result.portion.bulk[key] - rest.bulk[key] * share) < 1, key);
        assert.ok(result.rest.bulk[key] >= 0);
        bulk[key] += result.portion.bulk[key];
      }
      finds.push(...result.portion.finds);
      rest = result.rest;
    }
    assert.deepEqual(bulk, original.bulk);
    assert.deepEqual(finds, original.finds); // in volgorde van nummer
    assert.deepEqual(concentrate, original);
  }
});

test('porties van een leeg concentraat, en van een met alleen vondsten', () => {
  const none = Object.fromEntries(BULK.map((key) => [key, 0]));
  const empty = { id: 'c', loc: LOC, sessionId: 's', bulk: none, finds: [], status: 'ready' };
  assert.deepEqual(takePortion(empty, 100, { id: 'p' }), { portion: { id: 'p', bulk: none, finds: [] }, rest: { ...empty, status: 'empty' } });
  const finds = [{ id: 4, type: 'grain', count: 1 }, { id: 9, type: 'dust', count: 12 }];
  const { portion, rest } = takePortion({ ...empty, finds }, 100, { id: 'p' });
  assert.deepEqual(portion.finds, finds);
  assert.deepEqual([rest.finds, rest.status], [[], 'empty']);
  for (const capacity of [undefined, NaN, 0, -1, 1.5]) assert.throws(() => takePortion(empty, capacity, { id: 'p' }));
});

test('opslaan en herstellen tijdens het tillen en na elke spoelbeurt verandert niets', () => {
  const script = [
    { type: 'beginLift' },
    ...Array.from({ length: 9 }, (_, i) => ({ type: 'lift', tilt: 6 + i * 2, roll: -9, overBucket: i % 2 === 0, dt: 0.13 })),
    { type: 'endLift' }, ...ALL_SIDES.slice(0, 7), { type: 'takeRejects' }, FINISH, { type: 'takeConcentrate' },
    { type: 'place', site: SITE },
  ];
  const expected = serialize(play(base(), ...script));
  let s = base();
  for (const command of script) {
    must(s, command);
    const saved = serialize(s);
    s = viaJson(s);
    assert.ok(s, `herstellen na ${command.type}`);
    assert.deepEqual(serialize(s), saved);
  }
  assert.deepEqual(serialize(s), expected);
});

test('dezelfde tx twee keer heeft maar één effect', () => {
  const s = lifted();
  const twice = (command) => {
    must(s, command);
    const before = serialize(s);
    assert.deepEqual(apply(s, command), { ok: true, repeated: true, events: [] });
    assert.deepEqual(serialize(s), before);
  };
  twice({ type: 'lift', tilt: 30, roll: 0, overBucket: true, dt: 0.5, tx: 'til' });
  twice({ type: 'endLift', tx: 'neer' });
  twice({ type: 'rinse', component: 'mat', side: 'top', tx: 'mat' });
  twice({ ...FINISH, tx: 'klaar' });
});

test('verkeerde fase of onzin wordt geweigerd en verandert niets', () => {
  const RINSE = ALL_SIDES[0];
  const AFTER = [LEVEL, { type: 'endLift' }, RINSE, { type: 'takeRejects' }, FINISH, { type: 'takeConcentrate' }];
  const not = (s, allowed) => { for (const command of AFTER) if (!allowed.includes(command.type)) refused(s, command); };
  const s = base();
  not(s, []);
  lifted(s);
  not(s, ['lift', 'endLift']);
  refused(s, { type: 'beginLift' });
  refused(s, { type: 'place', site: SITE });
  const wrong = [{ tilt: 91 }, { tilt: NaN }, { roll: -90.5 }, { roll: '3' }, { overBucket: 1 }, { overBucket: undefined }, { dt: 0 }, { dt: 1.01 }, { dt: NaN }, { dt: -1 }];
  for (const values of wrong) refused(s, { ...LEVEL, ...values });
  must(s, { type: 'endLift' });
  not(s, ['rinse', 'takeRejects', 'finishCleanup']);
  for (const values of [{ component: 'emmer' }, { component: 'constructor' }, { component: undefined }, { side: 'left' }, { side: undefined }]) refused(s, { ...RINSE, ...values });
  for (const id of [undefined, '', 5, 'x'.repeat(101)]) refused(s, { type: 'finishCleanup', id });
  must(s, FINISH);
  not(s, ['takeRejects', 'takeConcentrate']);
  refused(s, { type: 'place', site: SITE });
  must(s, { type: 'takeConcentrate' });
  not(s, []);
});

test('kapotte gegevens van het opruimen geven null', () => {
  const tilting = lifted();
  must(tilting, { type: 'lift', tilt: 15, roll: 0, overBucket: true, dt: 1 });
  must(tilting, { type: 'lift', tilt: 15, roll: 0, overBucket: false, dt: 1 });
  const states = {
    lifting: serialize(tilting),
    cleanup: serialize(play(cleaning(), ALL_SIDES[7], ALL_SIDES[0])), // mat onder, goot boven
    ready: serialize(withoutMat()),
    idle: serialize(play(withoutMat(), { type: 'takeConcentrate' })),
  };
  for (const [name, data] of Object.entries(states)) assert.ok(restore(data), name);
  const broken = [
    ['lifting', 'onbekend onderdeel', (d) => { d.parts.emmer = d.parts.mat; }],
    ['lifting', 'onderdeel weg', (d) => { delete d.parts.mesh; }],
    ['lifting', 'halve korrel', (d) => { d.parts.channel.bulk.light += 0.5; }],
    ['lifting', 'negatieve korrels', (d) => { d.catchBucket.bulk.light = -1; }],
    ['lifting', 'te veel korrels', (d) => { d.spilled.bulk.light = 1e15; }],
    ['lifting', 'te veel pakketjes gemorst', (d) => { d.spilled.parcels += 1; }],
    ['lifting', 'onbekende soort gemorst', (d) => { d.spilled.finds.diamant = 1; }],
    ['lifting', 'restteller te groot', (d) => { d.spillRest.channel.light = 1; }],
    ['lifting', 'restteller van een onderdeel dat niet morst', (d) => { d.spillRest.mat = d.spillRest.channel; }],
    ['lifting', 'al gespoeld', (d) => { d.rinsed.mat = ['top']; }],
    ['lifting', 'vondst dubbel', (d) => { d.catchBucket.finds.push([...d.parts.mat.finds[0]]); }],
    ['lifting', 'zelfde nummer', (d) => { d.parts.mat.finds[0][0] = d.parts.mat.finds[1][0]; }],
    ['lifting', 'onbekende vondst', (d) => { d.parts.mat.finds[0][1] = 'diamant'; }],
    ['lifting', 'rijtje te lang', (d) => { d.parts.mat.finds[0].push(0); }],
    ['lifting', 'nog zand in de goot', (d) => { d.bed.cells[2].light = 1; }],
    ['lifting', 'verkeerde fase', (d) => { d.phase = 'rinsing'; }],
    ['cleanup', 'onbekende kant', (d) => { d.rinsed.mat = ['left']; }],
    ['cleanup', 'kant twee keer gespoeld', (d) => { d.rinsed.mat = ['bottom', 'bottom']; }],
    ['cleanup', 'helemaal gespoeld en toch niet leeg', (d) => { d.rinsed.mat = ['bottom', 'top']; }],
    ['cleanup', 'concentraat te vroeg', (d) => { d.concentrate = structuredClone(states.ready.concentrate); d.concentrate.finds = []; }],
    ['ready', 'geen concentraat', (d) => { d.concentrate = null; }],
    ['ready', 'concentraat van een andere sessie', (d) => { d.concentrate.sessionId = 'x'; }],
    ['ready', 'concentraat van een andere plek', (d) => { d.concentrate.loc = 'nergens'; }],
    ['ready', 'concentraat zonder naam', (d) => { d.concentrate.id = ''; }],
    ['ready', 'verkeerde stand', (d) => { d.concentrate.status = 'empty'; }],
    ['ready', 'extra veld', (d) => { d.concentrate.extra = 1; }],
    ['ready', 'vondst bijgekomen', (d) => { d.concentrate.finds[0][2]++; }],
    ['ready', 'zand in de opvangemmer', (d) => { d.catchBucket.bulk.light = 1; }],
    ['idle', 'te weinig pakketjes meegenomen', (d) => { d.taken.parcels -= 1; }],
    ['idle', 'telling klopt niet', (d) => { d.taken.finds.dust += 1; }],
  ];
  for (const [state, name, spoil] of broken) {
    const data = structuredClone(states[state]);
    spoil(data);
    assert.equal(restore(data), null, `${state}: ${name}`);
  }
  for (const key of ['parts', 'rinsed', 'spillRest', 'catchBucket', 'spilled', 'taken', 'concentrate']) {
    const data = structuredClone(states.ready);
    delete data[key];
    assert.equal(restore(data), null, `${key} ontbreekt`);
    data[key] = null;
    assert.equal(restore(data), null, `${key} is null`);
  }
});

test('een hele ronde met morsen en resten: alle korrels zijn terug te vinden', () => {
  const s = base();
  const grains = boxBulk(s);
  play(s, { type: 'beginLift' }, { type: 'lift', tilt: 17, roll: 0, overBucket: false, dt: 1 }, { type: 'lift', tilt: 17, roll: 0, overBucket: true, dt: 1 }, { type: 'endLift' });
  play(s, ...ALL_SIDES.slice(0, 1), FINISH);
  assert.ok(partsBulk(s) > 0);
  assert.equal(partsBulk(s) + sum(s.concentrate.bulk) + sum(s.spilled.bulk), grains);
  assert.equal(pieces(inputOf(s)), Object.values(placesOf(s)).reduce((n, finds) => n + pieces(finds), 0));
});

test('zonder bijsturen kost het tillen wat grof goud, recht gehouden niets', () => {
  const { carry, dt } = SLUICE.lift;
  const COARSE = ['grain', 'flake', 'picker', 'nugget'];
  const coarse = (finds) => finds.reduce((sum, { type, count }) => sum + (COARSE.includes(type) ? count : 0), 0);
  /** Tilt de goot tot boven de emmer; `steer` maakt van het deinen de stand waarin hij hangt. */
  const share = (box, steer) => {
    const s = restore(box);
    const before = coarse(COMPONENTS.flatMap((component) => s.parts[component].finds));
    for (let i = 0; i < Math.round(carry / dt); i++) {
      assert.ok(apply(s, { type: 'lift', tilt: steer(liftSway(i * dt)), roll: 0, overBucket: false, dt }).ok);
    }
    return coarse(placesOf(s).spilled) / before;
  };
  const lost = [];
  for (let seed = 1; seed <= 20; seed++) {
    const s = startRound(GOOD, seed, BUCKET_PANS);
    while (apply(s, { type: 'scoop' }).ok) {
      apply(s, { type: 'pour', rate: 150 });
      while (s.scoop) tick(s, 30);
    }
    for (const type of ['stopFeeding', 'beginLift']) assert.ok(apply(s, { type }).ok);
    const box = serialize(s);
    lost.push(share(box, (sway) => sway));
    assert.equal(share(box, (sway) => Math.max(-5, Math.min(5, sway))), 0, `zaadje ${seed}`);
  }
  const mean = lost.reduce((sum, value) => sum + value, 0) / lost.length;
  assert.ok(mean >= 0.05 && mean <= 0.1, `gemiddeld ${(100 * mean).toFixed(1)}%`);
});

test('het deinen begint waterpas en blijft bij te sturen', () => {
  assert.equal(liftSway(0), 0);
  for (let t = 0; t < 10; t += 0.1) assert.ok(Math.abs(liftSway(t)) <= SLUICE.lift.sway);
});
