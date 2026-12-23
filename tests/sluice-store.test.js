import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE } from '../src/sluice/config.js';
import { createSession, apply, tick, serialize } from '../src/sluice/session.js';
import { SLUICE_VERSION, freshSluice, normalizeSluice, saveForm, nextId } from '../src/sluice/store.js';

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
  finds: [{ id: 1, type: 'grain', count: 1 }, { id: 2, type: 'dust', count: 12 }], status: 'ready', ...change,
});

test('een lege goot heeft de afgesproken vorm', () => {
  assert.equal(SLUICE_VERSION, 1);
  assert.deepEqual(freshSluice(), {
    version: 1, owned: false, session: null, batches: [], panLoad: null, seq: 0, introSeen: false,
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
    ...freshSluice(), owned: true, introSeen: true, seq: 9, batches: [batch('partij-2', { status: 'blacksand' })],
    ledger: { taken: { grain: 3, dust: 12 }, claimed: { grain: 1 }, lost: { grain: 1 } },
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
    batch('p', { finds: [{ ...find, count: 0 }] }), batch('p', { finds: [{ ...find, type: 'toString' }] }),
  ];
  for (const one of wrong) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), batches: [one] });
    assert.deepEqual([sluice.batches, problems], [[], ['batch']], JSON.stringify(one));
  }
});

test('een halve pan wordt niet hervat', () => {
  const panLoad = { ...batch('pan-4'), batchId: 'partij-3' };
  const { sluice, problems } = normalizeSluice({ ...freshSluice(), panLoad });
  assert.equal(sluice.panLoad, null);
  assert.deepEqual(problems, ['panLoad']);
});

test('een verkeerde versie of vorm geeft een lege goot, maar je houdt hem', () => {
  const broken = [
    { version: 9 }, { batches: 'nee' }, { ledger: null }, { stats: { rounds: 'veel' } }, { ledger: { taken: { diamant: 1 }, claimed: {}, lost: {} } },
  ];
  for (const change of broken) {
    const { sluice, problems } = normalizeSluice({ ...freshSluice(), owned: true, ...change });
    assert.deepEqual([sluice, problems], [{ ...freshSluice(), owned: true }, ['shape']], JSON.stringify(change));
  }
  assert.equal(normalizeSluice({ ...freshSluice(), owned: 'ja' }).sluice.owned, false);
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
