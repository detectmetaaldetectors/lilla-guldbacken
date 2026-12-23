import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LARGE, PANS } from '../src/data.js';
import { PAN_UNITS } from '../src/sluice/config.js';
import { createSession } from '../src/sluice/session.js';
import { freshSluice, saveForm, startPanLoad, returnPanLoad, discardSession, assertSluiceConserved } from '../src/sluice/store.js';
import { collectFromPan, losePanFind, losePanDust, endPan, beginConcentratePan, leaving } from '../src/sluice/handoff.js';

const NO_BULK = { light: 0, heavy: 0, gravel: 0, clay: 0 };
const FINDS = [{ id: 1, type: 'grain', count: 1 }, { id: 2, type: 'dust', count: 12 }, { id: 3, type: 'flake', count: 1 }];

/** Een goot met één partij in de rugzak. */
function withBatch(change = {}) {
  const batch = {
    id: 'partij-1', loc: 'adelfors', sessionId: 'sessie-1', bulk: { ...NO_BULK, heavy: 20 }, finds: structuredClone(FINDS),
    status: 'ready', blacksand: 0, washed: false, ...change,
  };
  const taken = {};
  for (const { type, count } of batch.finds) taken[type] = (taken[type] ?? 0) + count;
  return { ...freshSluice(), owned: true, batches: [batch], ledger: { taken, claimed: {}, lost: {} } };
}

/** Zet er een goot bij met een korrel zand in een vak, of een lege. */
function addSession(sluice, heavy) {
  sluice.session = createSession({ id: 'sessie-2', loc: 'adelfors', seed: 7 });
  sluice.session.bed.pockets[2].heavy = heavy;
}

test('gewoon gewassen telt alles, uit de goot alleen wat de boekhouding toekent', () => {
  const sluice = withBatch();
  assert.equal(collectFromPan(sluice, { fixed: false, type: 'grain', n: 1 }), 1);
  assert.equal(collectFromPan(sluice, { fixed: false, type: 'dust', n: 17 }), 17);
  assert.deepEqual(sluice.ledger.claimed, {});

  const grain = { fixed: true, type: 'grain', n: 1, src: 1 };
  const dust = { fixed: true, type: 'dust', n: 20, src: 'dust' };
  assert.equal(collectFromPan(sluice, grain), 0); // er ligt niets in de pan
  beginConcentratePan(sluice, 'partij-1', { pan: PANS.xp, large: false });
  assert.deepEqual([collectFromPan(sluice, grain), collectFromPan(sluice, grain)], [1, 0]);
  assert.deepEqual([losePanDust(sluice, 5), collectFromPan(sluice, dust), collectFromPan(sluice, dust)], [5, 7, 0]);
  assert.deepEqual([losePanFind(sluice, 3), losePanFind(sluice, 3)], [{ type: 'flake', count: 1 }, null]);
  assertSluiceConserved(sluice);
});

test('alleen het einde van een pan uit de goot raakt de boekhouding', () => {
  const sluice = withBatch();
  beginConcentratePan(sluice, 'partij-1', { pan: PANS.xp, large: false });
  assert.equal(endPan(sluice, { fixed: false }), null);
  assert.ok(sluice.panLoad);
  assert.deepEqual(endPan(sluice, { fixed: true }), { lost: { grain: 1, dust: 12, flake: 1 } });
  assert.deepEqual([sluice.panLoad, endPan(sluice, { fixed: true })], [null, { lost: {} }]);
  assertSluiceConserved(sluice);
});

test('hoeveel er in de pan gaat hangt van de maat af, en stof alleen in een pan met zones', () => {
  for (const [key, large, amount] of [['tin', false, PAN_UNITS], ['xp', false, PAN_UNITS], ['xp', true, PAN_UNITS * LARGE.volume]]) {
    const sluice = withBatch({ bulk: { ...NO_BULK, heavy: 5000 } });
    const { ok, load, reason } = beginConcentratePan(sluice, 'partij-1', { pan: PANS[key], large });
    assert.deepEqual([ok, reason, load], [true, null, sluice.panLoad]);
    assert.equal(load.bulk.heavy, amount);
    assert.equal(load.zones, key === 'xp');
    assert.deepEqual(beginConcentratePan(sluice, 'partij-1', { pan: PANS[key], large }), { ok: false, load: null, reason: 'busy' });
  }
  assert.equal(beginConcentratePan(withBatch(), 'partij-9', { pan: PANS.xp, large: false }).reason, 'unknown');
  const black = withBatch({ bulk: { ...NO_BULK }, finds: [], blacksand: 20, status: 'blacksand', washed: true });
  assert.equal(beginConcentratePan(black, 'partij-1', { pan: PANS.tin, large: false }).reason, 'blacksand');
});

test('vertrekken met iets in de goot vraagt eerst, en verandert dan nog niets', () => {
  const sluice = withBatch();
  addSession(sluice, 5);
  startPanLoad(sluice, 'partij-1', { capacity: PAN_UNITS, zones: true });
  const before = saveForm(sluice);
  assert.equal(leaving(sluice), 'ask');
  assert.equal(leaving(sluice), 'ask');
  assert.deepEqual(saveForm(sluice), before);

  discardSession(sluice); // de speler kiepte hem leeg: nu gaat ook de pan terug
  assert.deepEqual(leaving(sluice), { returned: true, kept: true });
  assert.deepEqual(sluice.batches[0].finds, FINDS);
  assertSluiceConserved(sluice);
});

test('vertrekken met een lege goot pakt hem in en legt de portie één keer terug', () => {
  const sluice = withBatch();
  addSession(sluice, 0);
  startPanLoad(sluice, 'partij-1', { capacity: PAN_UNITS, zones: true });
  assert.deepEqual(leaving(sluice), { returned: true, kept: true });
  assert.deepEqual([sluice.session, sluice.panLoad, sluice.batches.length], [null, null, 1]);
  assert.deepEqual(leaving(sluice), { returned: false, kept: false });
  assert.deepEqual(sluice.batches[0].finds, FINDS);
  assertSluiceConserved(sluice);
});

test('vertrekken zonder portie doet niets, en was alles opgeraapt dan is de partij op', () => {
  const none = withBatch();
  const before = saveForm(none);
  assert.deepEqual(leaving(none), { returned: false, kept: false });
  assert.deepEqual(saveForm(none), before);

  const done = withBatch({ bulk: { ...NO_BULK }, finds: [FINDS[0]] });
  beginConcentratePan(done, 'partij-1', { pan: PANS.xp, large: false });
  collectFromPan(done, { fixed: true, type: 'grain', n: 1, src: 1 });
  assert.deepEqual(leaving(done), { returned: true, kept: false });
  assert.equal(returnPanLoad(done), false);
});
