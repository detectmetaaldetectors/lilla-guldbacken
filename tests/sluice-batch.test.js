// Tests voor het begin van de sluicebox: toeval, ruw grind en boekhouding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FINDS, LOCATION_ORDER } from '../src/data.js';
import { SLUICE, BULK, PAN_UNITS, BUCKET_PANS } from '../src/sluice/config.js';
import { makeRng, seedFrom } from '../src/sluice/rng.js';
import { createRawBatch, wetBatch, breakClay, classify } from '../src/sluice/batch.js';
import { countByType, totals, assertConserved } from '../src/sluice/ledger.js';

const make = (extra = {}, table) => createRawBatch({ id: 'b1', loc: 'kiruna', seed: 7, ...extra }, table);
const OVERSIZE = ['nugget', 'fossil', 'coin', 'bead', 'meteorite', 'garnet', 'quartz', 'amethyst', 'copper', 'magnetite'];

test('dezelfde zaadwaarde geeft precies dezelfde emmer, een andere een andere', () => {
  assert.deepEqual(make(), make());
  const a = make(), b = make({ seed: 8 });
  assert.notDeepEqual([a.bulk, a.finds], [b.bulk, b.finds]); // inhoud vergelijken: `seed` zelf staat ook in de emmer
});

test('op elke plek: alleen bekende vondsten, hele aantallen, unieke nummers en een vaste plek in de emmer', () => {
  for (const loc of LOCATION_ORDER) {
    for (let seed = 0; seed < 50; seed++) {
      const batch = make({ loc, seed });
      assert.equal(batch.pans, BUCKET_PANS);
      for (const f of batch.finds) {
        assert.ok(Object.hasOwn(FINDS, f.type), f.type);
        assert.ok(Number.isInteger(f.count) && f.count >= 1, `${f.type}: ${f.count}`);
        assert.ok(f.order >= 0 && f.order < 1);
        assert.equal(typeof f.inClay, 'boolean');
        assert.equal(f.oversize, OVERSIZE.includes(f.type), f.type);
        if (f.type === 'dust') assert.ok(f.count <= 12);
        else assert.equal(f.count, 1);
      }
      assert.equal(new Set(batch.finds.map((f) => f.id)).size, batch.finds.length);
      for (const key of BULK) assert.ok(Number.isInteger(batch.bulk[key]), key);
    }
  }
});

test('zand, grind en stof per emmer blijven binnen de grenzen per pan-inhoud', () => {
  const ranges = { light: [760, 840], heavy: [40, 80], gravel: [80, 120], clay: [30, 50] };
  for (let seed = 0; seed < 50; seed++) {
    const batch = make({ seed });
    for (const [key, [lo, hi]] of Object.entries(ranges)) {
      assert.ok(batch.bulk[key] >= lo * BUCKET_PANS && batch.bulk[key] <= hi * BUCKET_PANS, key);
    }
    const dust = countByType(batch.finds).dust;
    assert.ok(dust >= 26 * BUCKET_PANS && dust <= 34 * BUCKET_PANS, `stof: ${dust}`);
  }
});

test('zonder goud in de tabel is er wel stof maar nooit een korrel', () => {
  const noGold = { finds: [3, 4], table: { quartz: 1 } };
  for (let seed = 0; seed < 50; seed++) {
    const counts = countByType(make({ seed }, noGold).finds);
    assert.ok(counts.dust > 0);
    assert.deepEqual(Object.keys(counts).sort(), ['dust', 'quartz']);
    assert.ok(counts.quartz >= 3 * BUCKET_PANS && counts.quartz <= 4 * BUCKET_PANS);
  }
});

test('een lege emmer bevat niets: geen vondsten en geen korrels', () => {
  const batch = make({ pans: 0 });
  assert.deepEqual(batch.finds, []);
  for (const key of BULK) assert.equal(batch.bulk[key], 0);
});

test('nat maken verhoogt het vocht, hooguit tot 1', () => {
  const batch = make();
  wetBatch(batch, 0.3);
  assert.equal(batch.moisture, 0.3);
  wetBatch(batch, 5);
  assert.equal(batch.moisture, 1);
});

test('zeven haalt al het grind en de te grote vondsten eruit, zonder iets kwijt te raken', () => {
  for (const sieve of ['sieve', 'xpsieve']) {
    const batch = make();
    const before = countByType(batch.finds);
    const gravel = batch.bulk.gravel;
    const { rejects } = classify(batch, sieve);
    assert.equal(batch.classified, true);
    assert.equal(batch.bulk.gravel, 0);
    assert.equal(rejects.gravel, gravel);
    assert.ok(rejects.finds.length > 0);
    assert.ok(batch.finds.every((f) => !f.oversize));
    assert.ok(rejects.finds.every((f) => f.oversize));
    assert.deepEqual(countByType([...batch.finds, ...rejects.finds]), before);
  }
});

test('zonder zeef blijft alles in de emmer', () => {
  const batch = make();
  const before = structuredClone(batch);
  const { rejects } = classify(batch, 'none');
  assert.deepEqual(rejects, { gravel: 0, finds: [] });
  assert.equal(batch.classified, true); // de stap is gedaan, ook al is er niets uit gehaald
  assert.deepEqual(batch, { ...before, classified: true });
});

test('droge klei breekt niet', () => {
  const batch = make();
  wetBatch(batch, 0.4);
  const before = structuredClone(batch);
  assert.equal(breakClay(batch, makeRng(1)), 0);
  assert.deepEqual(batch, before);
});

test('natte klei is na drie keer breken helemaal los, zonder dat aantallen veranderen', () => {
  for (let seed = 0; seed < 50; seed++) {
    const batch = make({ seed });
    const rng = makeRng(seed);
    const before = countByType(batch.finds);
    const stuck = batch.finds.filter((f) => f.inClay).length;
    wetBatch(batch, 0.5);
    let freed = breakClay(batch, rng);
    assert.equal(freed, Math.round(stuck * 0.6));
    assert.equal(batch.finds.filter((f) => f.inClay).length, stuck - freed);
    assert.ok(batch.broken > 0 && batch.broken < 1);
    freed += breakClay(batch, rng);
    freed += breakClay(batch, rng);
    assert.equal(freed, stuck);
    assert.equal(batch.broken, 1);
    assert.ok(batch.finds.every((f) => !f.inClay));
    assert.deepEqual(countByType(batch.finds), before);
  }
});

test('de toevalsgenerator kan zijn toestand bewaren en terugzetten', () => {
  const rng = makeRng(123);
  rng.next();
  const state = rng.state;
  const first = Array.from({ length: 100 }, () => rng.next());
  rng.state = state;
  assert.deepEqual(Array.from({ length: 100 }, () => rng.next()), first);
  assert.ok(first.every((x) => x >= 0 && x < 1));
});

test('int blijft binnen de grenzen en pick kiest nooit iets zonder gewicht', () => {
  const rng = makeRng(5);
  const ints = new Set(Array.from({ length: 500 }, () => rng.int(2, 4)));
  assert.deepEqual([...ints].sort(), [2, 3, 4]);
  const picks = new Set(Array.from({ length: 500 }, () => rng.pick({ a: 3, b: 1, c: 0 })));
  assert.deepEqual([...picks].sort(), ['a', 'b']);
});

test('een tekst geeft altijd hetzelfde zaad', () => {
  assert.equal(seedFrom('kiruna:dag1'), seedFrom('kiruna:dag1'));
  assert.notEqual(seedFrom('kiruna:dag1'), seedFrom('kiruna:dag2'));
  assert.ok(Number.isInteger(seedFrom('')) && seedFrom('') >= 0);
});

test('de instellingen kennen elke vondst en een stap van een dertigste seconde', () => {
  assert.equal(SLUICE.TICK, 1 / 30);
  assert.equal(PAN_UNITS, 1000);
  assert.deepEqual(Object.keys(SLUICE.finds).sort(), Object.keys(FINDS).sort());
  assert.equal(SLUICE.pockets.count, 9);
  // alles van 6 mm en groter blijft in de zeef liggen
  for (const [type, f] of Object.entries(SLUICE.finds)) assert.equal(Boolean(f.oversize), f.d >= 0.006, type);
});

test('tellen per soort telt de pakketjes op', () => {
  assert.deepEqual(countByType([{ type: 'dust', count: 12 }, { type: 'dust', count: 3 }, { type: 'grain', count: 1 }]), { dust: 15, grain: 1 });
  assert.deepEqual(countByType([]), {});
});

test('totalen geven per soort en per plek het aantal, ontbrekende plekken zijn leeg', () => {
  const result = totals({ bucket: [{ type: 'dust', count: 5 }], tailings: [{ type: 'dust', count: 2 }, { type: 'grain', count: 1 }] });
  const empty = { bucket: 0, transit: 0, pockets: 0, rejects: 0, catchBucket: 0, concentrate: 0, tailings: 0, spilled: 0, residue: 0 };
  assert.deepEqual(result, {
    dust: { ...empty, bucket: 5, tailings: 2 },
    grain: { ...empty, tailings: 1 },
  });
});

test('de boekhouding zwijgt als alles klopt en meldt soort en aantallen als er iets mist of bij komt', () => {
  const input = [{ type: 'dust', count: 10 }, { type: 'grain', count: 1 }];
  const ok = { bucket: [{ type: 'dust', count: 4 }], pockets: [{ type: 'dust', count: 6 }], residue: [{ type: 'grain', count: 1 }] };
  assert.equal(assertConserved(input, ok), undefined);
  // een vondst kwijt
  assert.throws(() => assertConserved(input, { ...ok, pockets: [{ type: 'dust', count: 5 }] }), /dust.*10.*9/);
  // een vondst bijgemaakt, ook van een soort die nooit is ingevoerd
  assert.throws(() => assertConserved(input, { ...ok, spilled: [{ type: 'nugget', count: 1 }] }), /nugget.*0.*1/);
});

test('de boekhouding weigert gebroken en negatieve aantallen', () => {
  const input = [{ type: 'dust', count: 10 }];
  for (const [a, b] of [[10.5, -0.5], [11, -1]]) {
    assert.throws(() => assertConserved(input, { bucket: [{ type: 'dust', count: a }], tailings: [{ type: 'dust', count: b }] }), /dust/);
  }
  assert.throws(() => assertConserved([{ type: 'dust', count: -1 }], { bucket: [{ type: 'dust', count: -1 }] }), /dust/);
});

test('een onbekende zeef wordt geweigerd en verandert niets', () => {
  const batch = make();
  const before = structuredClone(batch);
  assert.throws(() => classify(batch, 'vergiet'), /vergiet/);
  assert.deepEqual(batch, before);
});
