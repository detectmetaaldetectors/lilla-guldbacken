import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE, PAN_UNITS } from '../src/sluice/config.js';
import { createSession, apply, tick, serialize } from '../src/sluice/session.js';
import { COMPONENTS, SIDES } from '../src/sluice/cleanup.js';
import { addCounts, countByType } from '../src/sluice/ledger.js';
import {
  SLUICE_VERSION, freshSluice, normalizeSluice, saveForm, nextId, storeConcentrate, rememberSetup, setupAt, startPanLoad, claimFind, claimDust, loseFind, loseDust,
  finishPanLoad, returnPanLoad, dropBatch, holdsFinds, holdsMaterial, discardSession, assertSluiceConserved,
} from '../src/sluice/store.js';
import { siteFor, Z_DOWN } from '../tools/sluice-report.mjs';

const SITE = { depth: 0.2, speed: 0.8, drop: 0.05 };
const viaJson = (data) => JSON.parse(JSON.stringify(data));

function must(session, command) {
  const result = apply(session, command);
  assert.ok(result.ok, `${command.type}: ${result.reason}`);
}

/** Een sessie die midden in het voeren zit. */
function feedingSession() {
  const s = createSession({ id: 'sessie-1', loc: 'adelfors', seed: 7, site: SITE });
  must(s, { type: 'place', site: SITE });
  must(s, { type: 'setHeights', zUp: -0.04, zDown: -0.02 });
  must(s, { type: 'setBallast', on: true });
  must(s, { type: 'confirmSetup' });
  must(s, { type: 'collect', pans: 2 });
  must(s, { type: 'wet', amount: 1 });
  for (let i = 0; i < SLUICE.batch.breakTimes; i++) must(s, { type: 'breakClay' });
  must(s, { type: 'classify', sieve: 'sieve' });
  must(s, { type: 'startFeeding' });
  must(s, { type: 'scoop' });
  must(s, { type: 'pour', rate: 20 }); // langzaam, zodat de schep na 300 stappen nog niet leeg is
  tick(s, 300);
  assert.equal(s.phase, 'feeding');
  assert.ok(s.scoop && s.batch.finds.length > 0);
  return s;
}

const batch = (id, change = {}) => ({
  id, loc: 'adelfors', sessionId: 'sessie-1', bulk: { light: 10, heavy: 20, gravel: 0, clay: 0 },
  finds: [{ id: 1, type: 'grain', count: 1 }, { id: 2, type: 'dust', count: 12 }], status: 'ready', blacksand: 0, washed: false, ...change,
});

/** Een partij die een gewone pan al helemaal gewassen heeft. */
const blackSand = (id, change = {}) => batch(id, {
  bulk: { light: 0, heavy: 0, gravel: 0, clay: 0 }, finds: [{ id: 2, type: 'dust', count: 12 }], status: 'blacksand', washed: true, ...change,
});

test('een lege goot heeft de afgesproken vorm', () => {
  assert.equal(SLUICE_VERSION, 1);
  assert.deepEqual(freshSluice(), {
    version: 1, owned: false, session: null, batches: [], panLoad: null, seq: 0, introSeen: false, hintsOff: false, trayChecked: false, setups: {},
    ledger: { taken: {}, claimed: {}, lost: {} }, stats: { rounds: 0, rawPans: 0, concentratePans: 0 },
  });
});

test('een lopende sessie komt precies terug', () => {
  const session = feedingSession();
  const sluice = { ...freshSluice(), owned: true, session };
  const { sluice: back, problems } = normalizeSluice(viaJson(saveForm(sluice)));
  assert.deepEqual(problems, []);
  assert.deepEqual(serialize(back.session), serialize(session));
  assert.equal(sluice.session, session); // opslaan laat de lopende sessie met rust
});

test('een beschadigde sessie valt weg met een melding en de rest blijft', () => {
  const batches = [batch('partij-2')];
  const saved = viaJson(saveForm({ ...freshSluice(), owned: true, session: feedingSession(), batches, seq: 2 }));
  saved.session.phase = 'vliegen';
  const { sluice, problems } = normalizeSluice(saved);
  assert.equal(sluice.session, null);
  assert.deepEqual(problems, ['session']);
  assert.equal(sluice.owned, true);
  assert.deepEqual(sluice.batches, batches);
});

test('alles buiten de sessie komt ongewijzigd terug', () => {
  const sluice = {
    ...freshSluice(), owned: true, introSeen: true, seq: 9, batches: [batch('partij-2'), blackSand('partij-3', { blacksand: 70 })],
    ledger: { taken: { grain: 3, dust: 24 }, claimed: { grain: 1 }, lost: { grain: 1 } },
    stats: { rounds: 2, rawPans: 12, concentratePans: 1 },
  };
  assert.deepEqual(normalizeSluice(viaJson(saveForm(sluice))), { sluice, problems: [] });
});

test('een partij met een onbekende vondst valt weg', () => {
  const good = batch('partij-1');
  const bad = batch('partij-2', { finds: [{ id: 1, type: 'diamant', count: 1 }] });
  const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [bad, good] });
  assert.deepEqual(sluice.batches, [good]);
  assert.deepEqual(problems, ['batch']);
});

test('elke andere fout in een partij laat die partij ook wegvallen', () => {
  const find = { id: 1, type: 'grain', count: 1 };
  const bulk = { light: 1, heavy: 1, gravel: 1, clay: 1 };
  const wrong = [
    null, 'x', batch(7), batch('p', { loc: 'maan' }), batch('p', { loc: 'constructor' }),
    batch('p', { bulk: null }), batch('p', { bulk: {} }), batch('p', { bulk: { ...bulk, heavy: -1 } }), batch('p', { bulk: { ...bulk, light: 1.5 } }),
    batch('p', { finds: null }), batch('p', { finds: [null] }), batch('p', { finds: [{ ...find, id: '1' }] }),
    batch('p', { blacksand: -1 }), batch('p', { blacksand: 1.5 }), batch('p', { blacksand: null }), batch('p', { washed: 'ja' }), batch('p', { washed: null }),
    batch('p', { finds: [{ ...find, count: 0 }] }), batch('p', { finds: [{ ...find, count: 2 }] }), // alleen stof komt met meer tegelijk
    batch('p', { finds: [{ ...find, type: 'toString' }] }),
  ];
  for (const one of wrong) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [one] });
    assert.deepEqual([sluice.batches, problems], [[], ['batch']], JSON.stringify(one));
  }
});

test('een kapotte halve pan valt weg met een melding', () => {
  const good = { ...batch('pan-4'), batchId: 'partij-3', zones: true, from: 'bulk' };
  const wrong = [
    { ...good, batchId: 7 }, { ...good, zones: 'ja' }, { ...good, sessionId: null }, { ...good, finds: null }, { ...good, loc: 'maan' },
    { ...good, finds: [...good.finds, good.finds[0]] }, { ...good, from: 'emmer' }, { ...good, washed: 1 },
  ];
  for (const panLoad of [7, ...wrong]) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), panLoad });
    assert.deepEqual([sluice.panLoad, sluice.batches, problems], [null, [], ['panLoad']], JSON.stringify(panLoad));
  }
  // de partij waar hij uit kwam heeft dezelfde vondsten nog, of komt uit een andere sessie
  for (const change of [{}, { finds: [], sessionId: 'sessie-9' }]) {
    const kept = batch('partij-3', change);
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [kept], panLoad: good });
    assert.deepEqual([sluice.batches, problems], [[kept], ['panLoad']]);
    assertSluiceConserved(sluice);
  }
});

test('een verkeerde versie of vorm geeft een lege goot, maar je houdt hem', () => {
  const broken = [
    { version: 0 }, { version: 1.5 }, { version: '2' }, { version: undefined }, { batches: 'nee' }, { batches: undefined }, { ledger: null }, { ledger: undefined },
    { stats: { rounds: 'veel' } }, { ledger: { taken: { diamant: 1 }, claimed: {}, lost: {} } },
  ];
  for (const change of broken) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), owned: true, ...change });
    assert.deepEqual([sluice, problems], [{ ...freshSluice(), owned: true }, ['shape']], JSON.stringify(change));
  }
  assert.equal(normalizeSluice({ ...freshSluice(), owned: 'ja' }).sluice.owned, false);
});

test('een stand van een latere bouw met dezelfde versie komt heel terug', () => {
  const sluice = {
    ...freshSluice(), owned: true, introSeen: true, seq: 9, session: feedingSession(), batches: [batch('partij-2'), blackSand('partij-3', { blacksand: 70 })],
    ledger: { taken: { grain: 1, dust: 24 }, claimed: {}, lost: {} }, stats: { rounds: 2, rawPans: 12, concentratePans: 1 },
  };
  const saved = viaJson(saveForm(sluice));
  delete saved.stats.rawPans; // deze teller bestond toen nog niet
  delete saved.introSeen;
  saved.stats.emmers = 4; // en deze kennen wij nog niet
  saved.kleur = 'groen';
  const { sluice: back, problems } = normalizeSluice(saved);
  assert.deepEqual(problems, []);
  assert.deepEqual(saveForm(back), saveForm({ ...sluice, introSeen: false, stats: { ...sluice.stats, rawPans: 0 } }));
  const { stats, ...without } = saved;
  assert.deepEqual(normalizeSluice(without).sluice.stats, freshSluice().stats);
});

test('een stand uit een nieuwer spel blijft zoals hij is, en de goot is er dan even niet', () => {
  const saved = { version: 2, owned: true, partijen: [{ nummer: 1, goud: [3, 4] }], batches: 'anders', seq: 88 };
  const text = JSON.stringify(saved);
  const { sluice, problems } = normalizeSluice(JSON.parse(text));
  assert.deepEqual(problems, ['newer']);
  assert.deepEqual([sluice.owned, sluice.session, sluice.batches], [false, null, []]);
  nextId(sluice, 'tx'); // spelen met de lege goot raakt hem niet aan
  assert.equal(JSON.stringify(saveForm(sluice)), text);
  const again = normalizeSluice(JSON.parse(JSON.stringify(saveForm(sluice))));
  assert.deepEqual(again.problems, ['newer']);
  assert.equal(JSON.stringify(saveForm(again.sluice)), text);
});

test('een bevestigde stand blijft per plek bewaard, zonder de draaiing', () => {
  const sluice = freshSluice();
  const setup = { zUp: -0.03, zDown: -0.01, roll: 1, yaw: 4, divert: 0.5, ballast: true };
  const { yaw, ...kept } = setup;
  assert.equal(setupAt(sluice, 'adelfors', 'midden'), null);
  rememberSetup(sluice, 'adelfors', 'midden', setup);
  rememberSetup(sluice, 'kiruna', 'diep', { ...setup, roll: 0 });
  rememberSetup(sluice, 'adelfors', 'grot', setup); // die plek is er niet
  setup.zUp = 0; // de goot verandert daarna nog
  assert.deepEqual(sluice.setups, { adelfors: { midden: kept }, kiruna: { diep: { ...kept, roll: 0 } } });
  const { sluice: back, problems } = reload(sluice);
  assert.deepEqual([back.setups, problems], [sluice.setups, []]);
  assert.deepEqual(setupAt(back, 'adelfors', 'midden'), kept);
  assert.equal(setupAt(back, 'adelfors', 'diep'), null);
});

test('een onmogelijke of onbekende stand valt stil weg', () => {
  const good = { zUp: -0.03, zDown: -0.01, roll: 1, divert: 0.5, ballast: true };
  const wrong = [null, 7, {}, { ...good, zUp: -9 }, { ...good, roll: 'scheef' }, { ...good, divert: 2 }, { ...good, ballast: 1 }];
  for (const setup of wrong) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), setups: { adelfors: { diep: setup, midden: good } } });
    assert.deepEqual([sluice.setups, problems], [{ adelfors: { midden: good } }, []], JSON.stringify(setup));
  }
  for (const setups of [undefined, null, 'x', [good], { maan: { midden: good } }, { adelfors: 3 }, { adelfors: { grot: good, constructor: good } }]) {
    assert.deepEqual(normalizeSluice({ ...freshSluice(), setups }), { sluice: freshSluice(), problems: [] }, JSON.stringify(setups));
  }
  const extra = normalizeSluice({ ...freshSluice(), setups: { adelfors: { midden: { ...good, yaw: 3 } } } }).sluice;
  assert.deepEqual(extra.setups.adelfors.midden, good);
});

test('normalizeSluice gooit nooit', () => {
  for (const raw of [undefined, null, 7, 'x', [], { version: 9 }, { batches: 'nee' }, { ledger: null }]) {
    assert.equal(normalizeSluice(raw).sluice.version, 1);
  }
  for (const raw of [undefined, null, 7, 'x', []]) assert.deepEqual(normalizeSluice(raw), { sluice: freshSluice(), problems: [] });
});

test('een nieuw nummer is nooit al gebruikt', () => {
  const sluice = freshSluice();
  assert.deepEqual([nextId(sluice, 'partij'), nextId(sluice, 'tx'), sluice.seq], ['partij-1', 'tx-2', 2]);

  const saved = viaJson(saveForm({ ...freshSluice(), batches: [batch('partij-12', { sessionId: 'sessie-14' })], seq: 3 }));
  assert.equal(normalizeSluice(saved).sluice.seq, 14);
  assert.equal(normalizeSluice({ ...saved, seq: 40 }).sluice.seq, 40);
  assert.equal(normalizeSluice({ ...saved, seq: 'kapot' }).sluice.seq, 14);

  const session = feedingSession();
  must(session, { type: 'pour', rate: 0, tx: 'tx-21' });
  assert.equal(normalizeSluice(viaJson(saveForm({ ...freshSluice(), session }))).sluice.seq, 21);
});

// ---- concentraat, goudpan en boekhouding ----

const noSand = { light: 0, heavy: 0, gravel: 0, clay: 0 };
const reload = (sluice) => normalizeSluice(viaJson(saveForm(sluice)));
const isDust = (find) => find.type === 'dust';
const dustIn = (finds) => countByType(finds).dust ?? 0;
const PAN = { capacity: PAN_UNITS, zones: false };
const XP_PAN = { capacity: PAN_UNITS, zones: true };

/** Een goot met deze partijen in de rugzak en een kloppende boekhouding. */
function sluiceWith(...batches) {
  const sluice = { ...freshSluice(), owned: true, seq: 100, batches };
  for (const { finds } of batches) addCounts(sluice.ledger.taken, finds);
  assertSluiceConserved(sluice);
  return sluice;
}

/** `count` vondsten, om en om stof en korrels. */
const mixedFinds = (count) => Array.from({ length: count }, (_, i) => ({ id: i + 1, type: i % 2 ? 'grain' : 'dust', count: i % 2 ? 1 : 12 }));

/** Speelt een hele goede ronde en eindigt met een concentraat dat klaarstaat. */
function playRound(sluice, seed, { rinse = true } = {}) {
  const site = siteFor({ pitch: 5, zUp: -0.03 });
  const s = createSession({ id: nextId(sluice, 'sessie'), loc: 'adelfors', seed, site });
  sluice.session = s;
  must(s, { type: 'place', site });
  must(s, { type: 'setHeights', zUp: -0.03, zDown: Z_DOWN });
  must(s, { type: 'setBallast', on: true });
  must(s, { type: 'confirmSetup' });
  must(s, { type: 'collect', pans: 6 });
  must(s, { type: 'wet', amount: 1 });
  for (let i = 0; i < SLUICE.batch.breakTimes; i++) must(s, { type: 'breakClay' });
  must(s, { type: 'classify', sieve: 'sieve' });
  must(s, { type: 'startFeeding' });
  while (apply(s, { type: 'scoop' }).ok) {
    must(s, { type: 'pour', rate: 60 });
    while (s.scoop) tick(s);
  }
  must(s, { type: 'stopFeeding' });
  tick(s, Math.round(5 / SLUICE.TICK));
  must(s, { type: 'beginLift' });
  must(s, { type: 'lift', tilt: 0, roll: 0, overBucket: true, dt: 1 });
  must(s, { type: 'endLift' });
  if (rinse) {
    for (const component of COMPONENTS) for (const side of SIDES) must(s, { type: 'rinse', component, side });
    if (s.rejects.finds.length > 0) must(s, { type: 'takeRejects' });
  }
  must(s, { type: 'finishCleanup', id: nextId(sluice, 'partij') });
  assert.equal(s.phase, 'concentrateReady');
}

test('na een reparatie klopt de boekhouding weer', () => {
  const bad = batch('partij-2', { finds: [{ id: 1, type: 'grain', count: 2 }, { id: 2, type: 'diamant', count: 1 }] });
  const saved = { ...freshSluice(), batches: [batch('partij-1'), bad], ledger: { taken: { grain: 3, dust: 12 }, claimed: {}, lost: {} } };
  const first = normalizeSluice(viaJson(saved));
  assert.deepEqual([first.sluice.batches.map((b) => b.id), first.problems], [['partij-1'], ['batch']]);
  assert.deepEqual(first.sluice.ledger, { taken: { grain: 3, dust: 12 }, claimed: {}, lost: { grain: 2 } });
  assertSluiceConserved(first.sluice);

  const five = batch('partij-1', { finds: [1, 2, 3, 4, 5].map((id) => ({ id, type: 'grain', count: 1 })) });
  const second = normalizeSluice({ ...freshSluice(), batches: [five] });
  assert.deepEqual([second.sluice.ledger.taken, second.sluice.batches, second.problems], [{ grain: 5 }, [five], []]);
  assertSluiceConserved(second.sluice);

  const third = normalizeSluice({ ...freshSluice(), ledger: { taken: { grain: -3, dust: 'x' } } });
  assert.deepEqual([third.sluice.ledger, third.problems], [freshSluice().ledger, []]);
  assertSluiceConserved(third.sluice);
});

test('de keuze voor de aanwijzingen blijft bewaard, en ontbreekt zonder bezwaar in een oudere stand', () => {
  assert.equal(reload({ ...freshSluice(), hintsOff: true }).sluice.hintsOff, true);
  const { hintsOff, ...older } = freshSluice();
  assert.equal(hintsOff, false);
  const { sluice, problems } = normalizeSluice({ ...older, owned: true });
  assert.deepEqual([sluice.hintsOff, sluice.owned, problems], [false, true, []]);
  assert.equal(normalizeSluice({ ...freshSluice(), hintsOff: 'ja' }).sluice.hintsOff, false);
});

test('of de zeefbak al bekeken is, blijft bewaard en ontbreekt zonder bezwaar in een oudere stand', () => {
  assert.equal(reload({ ...freshSluice(), trayChecked: true }).sluice.trayChecked, true);
  const { trayChecked, ...older } = freshSluice();
  assert.equal(trayChecked, false);
  const { sluice, problems } = normalizeSluice({ ...older, owned: true });
  assert.deepEqual([sluice.trayChecked, sluice.owned, problems], [false, true, []]);
  assert.equal(normalizeSluice({ ...freshSluice(), trayChecked: 1 }).sluice.trayChecked, false);
});

test('dubbele nummers en een onbekende status vallen weg', () => {
  const grain = { id: 7, type: 'grain', count: 1 };
  const first = batch('partij-1');
  const twice = normalizeSluice({ ...freshSluice(), batches: [first, batch('partij-1', { finds: [grain] })] });
  assert.deepEqual([twice.sluice.batches, twice.problems], [[first], ['batch']]);
  for (const bad of [batch('partij-1', { finds: [grain, grain] }), batch('partij-1', { status: 'vol' })]) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [bad] });
    assert.deepEqual([sluice.batches, problems], [[], ['batch']]);
  }
});

test('een leeg concentraat komt niet in de rugzak', () => {
  const sluice = freshSluice();
  playRound(sluice, 1, { rinse: false });
  assert.deepEqual(storeConcentrate(sluice), { empty: true });
  assert.deepEqual([sluice.batches, sluice.session.phase], [[], 'idle']);
  assert.equal(holdsFinds(sluice), true); // alles ligt nog op de onderdelen
  assertSluiceConserved(sluice);
});

test('het concentraat komt één keer in de rugzak', () => {
  const sluice = freshSluice();
  assert.equal(storeConcentrate(sluice), null); // nog geen sessie
  playRound(sluice, 1);
  const { id, finds, bulk } = viaJson(sluice.session.concentrate);
  const stored = storeConcentrate(sluice);
  assert.equal(storeConcentrate(sluice), null);
  assert.deepEqual(sluice.batches, [{ id, loc: 'adelfors', sessionId: sluice.session.id, bulk, finds, status: 'ready', blacksand: 0, washed: false }]);
  assert.equal(sluice.batches[0], stored);
  assert.ok(finds.length > 0);
  assert.deepEqual([sluice.ledger.taken, sluice.stats.rounds], [countByType(finds), 1]);
  assertSluiceConserved(sluice);
});

test('een concentraat met een naam die al bestaat krijgt een eigen nummer', () => {
  const sluice = freshSluice();
  playRound(sluice, 1);
  sluice.batches = [batch(sluice.session.concentrate.id, { finds: [] })];
  storeConcentrate(sluice);
  assert.equal(new Set(sluice.batches.map((b) => b.id)).size, 2);
  assert.deepEqual(reload(sluice).problems, []);
});

test('een portie verlaat de partij één keer', () => {
  const before = batch('partij-1', { bulk: { light: 1200, heavy: 300, gravel: 0, clay: 0 }, finds: mixedFinds(20) });
  for (const zones of [true, false]) {
    const sluice = sluiceWith(structuredClone(before));
    const { ok, load } = startPanLoad(sluice, 'partij-1', { capacity: PAN_UNITS, zones });
    assert.ok(ok);
    assert.equal(load, sluice.panLoad);
    assert.deepEqual(Object.keys(load).sort(), ['batchId', 'bulk', 'finds', 'from', 'id', 'loc', 'sessionId', 'washed', 'zones']);
    assert.deepEqual(startPanLoad(sluice, 'partij-1', { capacity: PAN_UNITS, zones }), { ok: false, reason: 'busy' });
    const [rest] = sluice.batches;
    assert.equal(load.bulk.light + load.bulk.heavy, PAN_UNITS);
    for (const key of Object.keys(noSand)) assert.equal(rest.bulk[key] + load.bulk[key], before.bulk[key]);
    assert.deepEqual([...rest.finds, ...load.finds].sort((a, b) => a.id - b.id), before.finds);
    assertSluiceConserved(sluice);
  }
  assert.deepEqual(startPanLoad(sluiceWith(), 'partij-1', PAN), { ok: false, reason: 'unknown' });
});

test('een vondst telt één keer', () => {
  const sluice = sluiceWith(batch('partij-1'));
  assert.equal(claimFind(sluice, 1), null); // nog niets in de pan
  startPanLoad(sluice, 'partij-1', PAN);
  assert.deepEqual(claimFind(sluice, 1), { type: 'grain', count: 1 });
  assert.equal(claimFind(sluice, 1), null);
  assert.equal(claimFind(sluice, 2), null); // het stof bleef in de partij
  assert.equal(claimFind(sluice, 99), null);
  assert.deepEqual(sluice.ledger.claimed, { grain: 1 });
  assertSluiceConserved(sluice);
});

test('stof wordt per eenheid verdeeld', () => {
  const finds = [{ id: 1, type: 'dust', count: 10 }, { id: 2, type: 'grain', count: 1 }, { id: 3, type: 'dust', count: 10 }];
  const sluice = sluiceWith(batch('partij-1', { finds }));
  assert.equal(claimDust(sluice, 5), 0); // nog niets in de pan
  startPanLoad(sluice, 'partij-1', XP_PAN);
  for (const wrong of [0, -4, 1.5, NaN, undefined]) assert.equal(claimDust(sluice, wrong), 0);
  assert.equal(claimDust(sluice, 13), 13);
  assert.deepEqual(sluice.panLoad.finds, [{ id: 2, type: 'grain', count: 1 }, { id: 3, type: 'dust', count: 7 }]);
  assertSluiceConserved(sluice);
  assert.equal(claimDust(sluice, 99), 7);
  assert.equal(claimDust(sluice, 1), 0);
  assert.deepEqual(sluice.ledger.claimed, { dust: 20 });
  assertSluiceConserved(sluice);
});

test('wat in de pan verloren gaat is meteen geboekt en komt niet terug', () => {
  for (const zones of [false, true]) {
    const grains = [1, 3, 4].map((id) => ({ id, type: 'grain', count: 1 }));
    const sluice = sluiceWith(batch('partij-1', { finds: [grains[0], { id: 2, type: 'dust', count: 12 }, grains[1], grains[2]] }));
    assert.equal(loseFind(sluice, 1), null); // er ligt nog niets in de pan
    startPanLoad(sluice, 'partij-1', { capacity: PAN_UNITS, zones });
    assert.deepEqual(loseFind(sluice, 1), { type: 'grain', count: 1 });
    assert.equal(loseFind(sluice, 1), null); // twee keer melden boekt één keer
    assert.equal(claimFind(sluice, 1), null);
    assert.ok(claimFind(sluice, 3));
    assert.equal(loseFind(sluice, 3), null); // opgeraapt is niet verloren
    assert.deepEqual([sluice.ledger.lost, sluice.ledger.claimed], [{ grain: 1 }, { grain: 1 }]);
    assertSluiceConserved(sluice);
    const { sluice: back } = reload(sluice); // herladen doet hetzelfde als teruggeven
    returnPanLoad(sluice);
    for (const one of [sluice, back]) {
      assert.deepEqual(one.batches[0].finds.map(({ id }) => id), [2, 4]);
      assert.deepEqual(one.ledger.lost, { grain: 1 });
      assertSluiceConserved(one);
    }
  }
});

test('verloren stof wordt per eenheid geboekt, nooit meer dan er lag', () => {
  const sluice = sluiceWith(batch('partij-1', { finds: [{ id: 1, type: 'dust', count: 12 }, { id: 2, type: 'dust', count: 8 }] }));
  assert.equal(loseDust(sluice, 5), 0);
  startPanLoad(sluice, 'partij-1', XP_PAN);
  for (const n of [-1, 1.5, NaN, undefined]) assert.equal(loseDust(sluice, n), 0);
  assert.equal(loseDust(sluice, 15), 15);
  assert.equal(claimDust(sluice, 20), 5);
  assert.equal(loseDust(sluice, 15), 0);
  assert.deepEqual([sluice.ledger.lost, sluice.ledger.claimed], [{ dust: 15 }, { dust: 5 }]);
  assertSluiceConserved(sluice);
});

test('aan het eind is alles opgeraapt of verloren', () => {
  for (const pan of [PAN, XP_PAN]) {
    const sluice = sluiceWith(batch('partij-1', { finds: mixedFinds(20) }));
    const { load } = startPanLoad(sluice, 'partij-1', pan);
    const all = [...load.finds];
    const half = all.slice(0, all.length / 2);
    for (const { id } of half) assert.ok(claimFind(sluice, id));
    const other = countByType(all.slice(all.length / 2));
    assert.deepEqual(finishPanLoad(sluice), { lost: other });
    assert.equal(sluice.panLoad, null);
    assert.deepEqual([sluice.ledger.claimed, sluice.ledger.lost], [countByType(half), other]);
    assert.equal(sluice.stats.concentratePans, 1);
    assertSluiceConserved(sluice);
    assert.deepEqual(finishPanLoad(sluice), { lost: {} }); // er ligt niets meer in de pan
    assert.equal(sluice.stats.concentratePans, 1);
  }
});

test('de XP-pan maakt een partij helemaal op', () => {
  const sluice = sluiceWith(batch('partij-1'));
  startPanLoad(sluice, 'partij-1', XP_PAN);
  assert.deepEqual(sluice.batches, []);
  finishPanLoad(sluice);
  assert.deepEqual(sluice.batches, []);
});

test('een gewone pan laat het stof in het zwarte zand', () => {
  // ook met meer zwart zand dan er in de pan past, en met het stof vooraan, komt elke korrel aan de beurt
  for (const bulk of [{ light: 1500, heavy: 80, gravel: 10, clay: 5 }, { ...noSand, heavy: 1900 }, noSand]) {
    const finds = mixedFinds(40);
    const sluice = sluiceWith(batch('partij-1', { bulk, finds }));
    let pans = 0;
    while (sluice.batches[0].status === 'ready') {
      assert.ok(++pans < 10, 'er komt geen eind aan de partij');
      const { load } = startPanLoad(sluice, 'partij-1', PAN);
      assert.equal(load.finds.some(isDust), false);
      for (const { id } of [...load.finds]) claimFind(sluice, id);
      finishPanLoad(sluice);
      assert.equal(dustIn(sluice.batches[0].finds), dustIn(finds));
      assertSluiceConserved(sluice);
    }
    assert.deepEqual(sluice.batches[0], blackSand('partij-1', { finds: finds.filter(isDust), blacksand: bulk.heavy }));
    assert.deepEqual(sluice.ledger.claimed, { grain: 20 });
    assert.deepEqual(startPanLoad(sluice, 'partij-1', PAN), { ok: false, reason: 'blacksand' });
    const { ok, load } = startPanLoad(sluice, 'partij-1', XP_PAN);
    assert.ok(ok && dustIn(load.finds) > 0);
    assertSluiceConserved(sluice);
  }
});

test('zwart zand zonder stof blijft ook bewaard', () => {
  const sluice = sluiceWith(batch('partij-1', { finds: [{ id: 1, type: 'grain', count: 1 }] }));
  startPanLoad(sluice, 'partij-1', PAN);
  finishPanLoad(sluice);
  assert.deepEqual(sluice.batches, [blackSand('partij-1', { finds: [], blacksand: 20 })]);
  assertSluiceConserved(sluice);
});

/** Wast een partij met de gewone pan tot er alleen zwart zand over is, en geeft het aantal pannen. */
function washAll(sluice) {
  let pans = 0;
  while (sluice.batches[0].status === 'ready') {
    assert.ok(++pans < 10, 'er komt geen eind aan de partij');
    startPanLoad(sluice, sluice.batches[0].id, PAN);
    for (const { id } of [...sluice.panLoad.finds]) claimFind(sluice, id);
    finishPanLoad(sluice);
    assertSluiceConserved(sluice);
  }
  return pans;
}

test('gewassen zwart zand komt niet terug in het ongewassen zand', () => {
  const sluice = sluiceWith(batch('partij-1', { bulk: { ...noSand, heavy: 1500 }, finds: mixedFinds(40) }));
  startPanLoad(sluice, 'partij-1', PAN);
  finishPanLoad(sluice);
  const [{ bulk, blacksand, washed, status }] = sluice.batches;
  assert.deepEqual([bulk.heavy, blacksand, washed, status], [500, 1000, true, 'ready']);
  assert.equal(washAll(sluice), 1); // de tweede portie is de laatste
  assert.deepEqual(sluice.batches, [blackSand('partij-1', { finds: mixedFinds(40).filter(isDust), blacksand: 1500 })]);
});

test('ook een paar lichte korrels in heel veel zwart zand gaan op', () => {
  const sluice = sluiceWith(batch('partij-1', { bulk: { ...noSand, light: 3, heavy: 2500 }, finds: mixedFinds(6) }));
  assert.equal(washAll(sluice), 3);
  assert.deepEqual(sluice.batches, [blackSand('partij-1', { finds: mixedFinds(6).filter(isDust), blacksand: 2500 })]);
  assert.deepEqual(sluice.ledger.claimed, { grain: 3 });
});

test('een partij zonder zand en zonder stof blijft na een gewone pan toch als zwart zand staan', () => {
  const grain = { id: 1, type: 'grain', count: 1 };
  const dust = { id: 2, type: 'dust', count: 12 };
  const steps = [[grain], [grain, dust]].map((finds) => {
    const sluice = sluiceWith(batch('partij-1', { bulk: noSand, finds }));
    const seen = [];
    const look = () => seen.push(sluice.batches.map((b) => ({ ...b, finds: b.finds.filter((find) => !isDust(find)) })));
    startPanLoad(sluice, 'partij-1', PAN);
    look(); // ook midden in de pan is er geen verschil
    finishPanLoad(sluice);
    look();
    assert.deepEqual(sluice.batches[0].finds, finds.filter(isDust));
    assertSluiceConserved(sluice);
    return seen;
  });
  assert.deepEqual(steps[0], steps[1]);
  assert.deepEqual(steps[0][1], [blackSand('partij-1', { finds: [] })]);
});

test('de XP-pan haalt het stof uit het zwarte zand', () => {
  const finds = [1, 2, 3, 4].map((id) => ({ id, type: 'dust', count: 5 }));
  const sluice = sluiceWith(blackSand('partij-1', { finds, blacksand: 1500 }));
  const { load } = startPanLoad(sluice, 'partij-1', XP_PAN);
  assert.deepEqual([load.bulk, load.finds, load.from], [{ ...noSand, heavy: 1000 }, finds.slice(0, 3), 'blacksand']);
  assert.equal(claimDust(sluice, 15), 15);
  finishPanLoad(sluice);
  assert.deepEqual(sluice.batches, [blackSand('partij-1', { finds: finds.slice(3), blacksand: 500 })]);
  assertSluiceConserved(sluice);
  const last = startPanLoad(sluice, 'partij-1', XP_PAN).load;
  assert.deepEqual([last.bulk, last.finds], [{ ...noSand, heavy: 500 }, finds.slice(3)]);
  assert.deepEqual(finishPanLoad(sluice), { lost: { dust: 5 } });
  assert.deepEqual([sluice.batches, sluice.ledger], [[], { taken: { dust: 20 }, claimed: { dust: 15 }, lost: { dust: 5 } }]);
  assertSluiceConserved(sluice);
});

test('de XP-pan laat het gewassen zand met rust zolang er ongewassen zand is', () => {
  const sluice = sluiceWith(batch('partij-1', { bulk: { ...noSand, light: 1200 }, blacksand: 300, washed: true }));
  for (const left of [200, 0]) {
    assert.equal(startPanLoad(sluice, 'partij-1', XP_PAN).load.from, 'bulk');
    finishPanLoad(sluice);
    assert.deepEqual([sluice.batches[0].bulk.light, sluice.batches[0].blacksand], [left, 300]);
  }
  assert.equal(sluice.batches[0].status, 'blacksand');
  assertSluiceConserved(sluice);
});

test('een leeg zwart zand kan met de XP-pan worden opgeruimd', () => {
  const sluice = sluiceWith(blackSand('partij-1', { finds: [] }));
  const { ok, load } = startPanLoad(sluice, 'partij-1', XP_PAN);
  assert.deepEqual([ok, load.bulk, load.finds], [true, noSand, []]);
  assert.deepEqual(finishPanLoad(sluice), { lost: {} });
  assert.deepEqual(sluice.batches, []);
});

test('herladen midden in een pan geeft het ongeraapte terug', () => {
  for (const pan of [PAN, XP_PAN]) {
    const sluice = freshSluice();
    playRound(sluice, 2);
    const before = viaJson(storeConcentrate(sluice));
    const { load } = startPanLoad(sluice, before.id, pan);
    const claimed = load.finds.slice(0, 3).map((find) => find.id);
    assert.equal(claimed.length, 3);
    for (const id of claimed) assert.ok(claimFind(sluice, id));
    const { sluice: back, problems } = reload(sluice);
    assert.deepEqual(problems, []);
    assert.equal(back.panLoad, null);
    assert.deepEqual(back.batches, [{ ...before, finds: before.finds.filter((find) => !claimed.includes(find.id)) }]);
    assertSluiceConserved(back);
    assert.deepEqual(reload(back).sluice, back); // nog eens herladen verandert niets
  }
});

test('teruggeven legt alles terug waar het vandaan kwam', () => {
  const dust = [1, 2, 3].map((id) => ({ id, type: 'dust', count: 5 }));
  const big = { bulk: { ...noSand, light: 900, heavy: 600 }, finds: mixedFinds(9) };
  const cases = [
    // [partij, pan, is de partij weg zolang de portie in de pan ligt]
    [batch('partij-1'), XP_PAN, true],
    [batch('partij-1'), PAN, false],
    [batch('partij-1', { bulk: noSand, finds: [{ id: 1, type: 'grain', count: 1 }] }), PAN, false],
    [batch('partij-1', big), XP_PAN, false],
    [batch('partij-1', { ...big, blacksand: 400, washed: true }), PAN, false],
    [batch('partij-1', { blacksand: 400, washed: true }), XP_PAN, false],
    [blackSand('partij-1', { finds: dust, blacksand: 1500 }), XP_PAN, false],
    [blackSand('partij-1', { finds: dust, blacksand: 20 }), XP_PAN, true],
    [blackSand('partij-1', { finds: [] }), XP_PAN, true],
  ];
  for (const [before, pan, gone] of cases) {
    const sluice = sluiceWith(structuredClone(before));
    assert.equal(returnPanLoad(sluice), false);
    assert.ok(startPanLoad(sluice, 'partij-1', pan).ok);
    assert.equal(sluice.batches.length === 0, gone);
    assertSluiceConserved(sluice);
    const { sluice: back, problems } = reload(sluice); // herladen doet hetzelfde
    assert.equal(returnPanLoad(sluice), true);
    assert.deepEqual([sluice.batches, sluice.panLoad], [[before], null]);
    assert.deepEqual([back.batches, problems], [[before], []]);
    assert.equal(returnPanLoad(sluice), false);
    assertSluiceConserved(sluice);
  }
});

test('een partij van alleen de XP-pan is weg als alles is opgeraapt', () => {
  const sluice = sluiceWith(batch('partij-1', { bulk: noSand, finds: [{ id: 1, type: 'grain', count: 1 }] }));
  startPanLoad(sluice, 'partij-1', XP_PAN);
  claimFind(sluice, 1);
  returnPanLoad(sluice);
  assert.deepEqual(sluice.batches, []);
});

test('herladen midden in een XP-pan met zwart zand geeft het ongeraapte één keer terug', () => {
  const finds = [1, 2, 3].map((id) => ({ id, type: 'dust', count: 10 }));
  for (const blacksand of [0, 20, 1500]) {
    const sluice = sluiceWith(blackSand('partij-1', { finds, blacksand }));
    startPanLoad(sluice, 'partij-1', XP_PAN);
    assert.equal(claimDust(sluice, 13), 13);
    const { sluice: back, problems } = reload(sluice);
    assert.deepEqual(problems, []);
    assert.deepEqual(back.batches, [blackSand('partij-1', { blacksand, finds: [{ id: 2, type: 'dust', count: 7 }, finds[2]] })]);
    assertSluiceConserved(back);
    assert.deepEqual(reload(back).sluice, back);
  }
});

test('een oude partij zonder zwart-zandvelden blijft', () => {
  const { blacksand, washed, ...old } = batch('partij-1');
  const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [old] });
  assert.deepEqual([sluice.batches, problems], [[{ ...old, blacksand: 0, washed: false }], []]);
  // zwart zand van toen lag nog bij het ongewassen zand: dat wast een gewone pan nog een keer
  const black = { ...old, finds: [{ id: 2, type: 'dust', count: 12 }], bulk: { ...noSand, heavy: 20 }, status: 'blacksand' };
  const again = normalizeSluice({ ...freshSluice(), batches: [black] });
  assert.deepEqual([again.sluice.batches, again.problems], [[{ ...black, status: 'ready', blacksand: 0, washed: false }], []]);
});

test('na het teruggeven is aan de partij niet te zien of er stof in zit', () => {
  const grain = { id: 1, type: 'grain', count: 1 };
  for (const heavy of [0, 20]) {
    const left = [[grain], [grain, { id: 2, type: 'dust', count: 12 }]].map((finds) => {
      const sluice = sluiceWith(batch('partij-1', { bulk: { ...noSand, heavy }, finds }));
      startPanLoad(sluice, 'partij-1', PAN);
      claimFind(sluice, 1);
      returnPanLoad(sluice);
      return sluice.batches.map((b) => ({ ...b, finds: null }));
    });
    assert.equal(left[0].length, 1);
    assert.deepEqual(left[0], left[1]);
  }
});

test('een partij met alleen stof staat eerst gewoon als concentraat in de rugzak', () => {
  const sluice = freshSluice();
  playRound(sluice, 1);
  const { concentrate, parts } = sluice.session;
  // alsof alleen de mat gespoeld is: de rest ligt nog op een onderdeel
  parts.channel.finds = concentrate.finds.filter((find) => !isDust(find));
  concentrate.finds = concentrate.finds.filter(isDust);
  concentrate.bulk = { ...noSand };
  const stored = storeConcentrate(sluice);
  const dust = viaJson(stored.finds);
  assert.ok(dust.length > 0);
  assert.equal(stored.status, 'ready');
  assert.equal(reload(sluice).sluice.batches[0].status, 'ready');
  const { ok, load } = startPanLoad(sluice, stored.id, PAN);
  assert.deepEqual([ok, load.bulk, load.finds], [true, noSand, []]);
  assert.deepEqual(finishPanLoad(sluice), { lost: {} });
  assert.deepEqual([stored.status, stored.washed, stored.finds], ['blacksand', true, dust]);
  assert.deepEqual(sluice.batches, [stored]);
  assertSluiceConserved(sluice);
});

test('een status die niet bij de partij past wordt hersteld', () => {
  const repairs = [
    [blackSand('partij-1', { washed: false }), 'ready'],
    [blackSand('partij-1', { status: 'ready' }), 'blacksand'],
  ];
  for (const [stored, status] of repairs) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [stored] });
    assert.deepEqual([sluice.batches, problems], [[{ ...stored, status }], []]);
  }
});

test('een partij die in de pan zit kan niet worden weggegooid', () => {
  const big = { bulk: { ...noSand, light: 1500 }, finds: mixedFinds(10) };
  const cases = [
    [batch('partij-1', big), PAN, true],
    [batch('partij-1', big), XP_PAN, true],
    [batch('partij-1'), XP_PAN, false], // de hele partij ligt in de pan
  ];
  for (const [before, pan, stays] of cases) {
    const sluice = sluiceWith(before, batch('partij-2'));
    startPanLoad(sluice, 'partij-1', pan);
    const during = viaJson(sluice);
    assert.equal(dropBatch(sluice, 'partij-1'), null);
    assert.deepEqual(viaJson(sluice), during);
    assertSluiceConserved(sluice);
    assert.deepEqual(dropBatch(sluice, 'partij-2'), { grain: 1, dust: 12 }); // een andere partij mag wel weg
    finishPanLoad(sluice);
    const dropped = dropBatch(sluice, 'partij-1');
    assert.equal(Object.keys(dropped).length > 0, stays);
    assert.deepEqual(sluice.batches, []);
    assertSluiceConserved(sluice);
  }
});

test('weggooien wordt geboekt', () => {
  const sluice = sluiceWith(batch('partij-1'), batch('partij-2'));
  assert.deepEqual(dropBatch(sluice, 'partij-1'), { grain: 1, dust: 12 });
  assert.deepEqual(dropBatch(sluice, 'partij-1'), {});
  assert.deepEqual(sluice.batches.map((b) => b.id), ['partij-2']);
  assert.deepEqual(sluice.ledger.lost, { grain: 1, dust: 12 });
  assertSluiceConserved(sluice);
  assert.deepEqual([holdsFinds(sluice), discardSession(sluice)], [false, {}]);

  // emmer, schep en goot: alles wat er nog is, en niet wat de uitloop al in ging
  sluice.session = feedingSession();
  const { input, lost } = sluice.session;
  assert.equal(holdsFinds(sluice), true);
  const counts = discardSession(sluice);
  for (const type of Object.keys(input)) assert.equal((counts[type] ?? 0) + (lost.tailings[type] ?? 0), input[type], type);
  assert.deepEqual([sluice.session, holdsFinds(sluice)], [null, false]);
  assertSluiceConserved(sluice);
});

test('een concentraat dat al in de rugzak zit telt niet mee in de goot', () => {
  const sluice = freshSluice();
  playRound(sluice, 3);
  const ready = countByType(sluice.session.concentrate.finds);
  const other = viaJson(sluice);
  assert.equal(holdsFinds(sluice), true);
  storeConcentrate(sluice);
  assert.deepEqual([holdsFinds(sluice), discardSession(sluice), sluice.ledger.lost], [false, {}, {}]);
  assertSluiceConserved(sluice);
  // en als het nog klaarstaat, gaat het wel verloren
  assert.deepEqual(discardSession(other), ready);
  assertSluiceConserved(other);
});

test('drie rondes met van alles door elkaar blijven kloppen', () => {
  let sluice = freshSluice();
  const check = () => assertSluiceConserved(sluice);
  for (const seed of [4, 5, 6]) {
    playRound(sluice, seed);
    check();
    const { id } = storeConcentrate(sluice);
    check();
    for (const zones of [false, true]) {
      const { ok, load } = startPanLoad(sluice, id, { capacity: 40, zones });
      assert.ok(ok);
      check();
      const coarse = load.finds.find((find) => !isDust(find));
      if (coarse) assert.ok(claimFind(sluice, coarse.id));
      claimDust(sluice, 5);
      check();
      if (seed === 5) {
        const back = reload(sluice);
        assert.deepEqual(back.problems, []);
        sluice = back.sluice;
      } else {
        finishPanLoad(sluice);
      }
      check();
    }
    if (seed === 4) { // met de gewone pan door de rest heen, en dan de XP-pan in het zwarte zand
      while (startPanLoad(sluice, id, PAN).ok) {
        finishPanLoad(sluice);
        check();
      }
      assert.equal(sluice.batches[0].status, 'blacksand');
      assert.ok(sluice.batches[0].blacksand > 0);
      assert.equal(startPanLoad(sluice, id, XP_PAN).load.from, 'blacksand');
      assert.ok(claimDust(sluice, 7) > 0);
      check();
      finishPanLoad(sluice);
      assert.deepEqual(sluice.batches, []);
      check();
    }
    if (seed === 6) {
      dropBatch(sluice, id);
      check();
    }
  }
  discardSession(sluice);
  check();
  assert.equal(sluice.stats.rounds, 3);
  assert.ok(Object.keys(sluice.ledger.claimed).length > 0);
});

test('een goot waar nog zand in ligt is niet leeg', () => {
  const sluice = freshSluice();
  assert.equal(holdsMaterial(sluice), false);
  sluice.session = feedingSession();
  assert.equal(holdsMaterial(sluice), true);

  const done = freshSluice();
  playRound(done, 1);
  assert.equal(holdsMaterial(done), true); // het concentraat staat nog klaar
  storeConcentrate(done);
  assert.ok(done.session.bed.tailings.light > 0 && done.session.rejects.gravel > 0);
  assert.equal(holdsMaterial(done), false); // de hoop bij de uitloop en de uitgezeefde stenen tellen niet mee
});

test('elke plek waar zand kan liggen telt mee, ook zonder vondsten', () => {
  const places = {
    emmer: (s) => { s.batch = { bulk: { light: 0, heavy: 0, gravel: 1, clay: 0 }, finds: [] }; },
    schep: (s) => { s.scoop = { bulk: { light: 1, heavy: 0, gravel: 0, clay: 0 }, finds: [] }; },
    goot: (s) => { s.bed.cells[3].clay = 1; },
    vak: (s) => { s.bed.pockets[2].heavy = 1; },
    opvangemmer: (s) => { s.catchBucket.bulk.light = 1; },
    onderdeel: (s) => { s.parts.mat.bulk.heavy = 1; },
    concentraat: (s) => { s.concentrate = { bulk: { light: 1, heavy: 0, gravel: 0, clay: 0 }, finds: [] }; },
    zeefbak: (s) => { s.rejects.finds.push({ id: 1, type: 'nugget', count: 1 }); },
  };
  for (const [name, put] of Object.entries(places)) {
    const session = createSession({ id: 'sessie-1', loc: 'adelfors', seed: 7 });
    const sluice = { ...freshSluice(), session };
    assert.equal(holdsMaterial(sluice), false, name);
    put(session);
    assert.equal(holdsMaterial(sluice), true, name);
    assert.equal(holdsFinds(sluice), name === 'zeefbak', name);
  }
});

test('een goot met alleen zand leegkiepen boekt niets', () => {
  const sluice = { ...freshSluice(), session: createSession({ id: 'sessie-1', loc: 'adelfors', seed: 7 }) };
  sluice.session.bed.pockets[2].heavy = 5;
  assert.deepEqual(discardSession(sluice), {});
  assert.deepEqual([sluice.session, sluice.ledger], [null, freshSluice().ledger]);
  assertSluiceConserved(sluice);
});

test('de controle ziet een vondst die kwijt of dubbel is', () => {
  const sluice = sluiceWith(batch('partij-1'));
  sluice.ledger.lost.grain = 1;
  assert.throws(() => assertSluiceConserved(sluice), /grain/);
  sluice.batches = [];
  assert.throws(() => assertSluiceConserved(sluice), /dust/);
});
