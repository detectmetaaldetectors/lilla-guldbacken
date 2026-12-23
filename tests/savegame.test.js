import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensurePets } from '../src/pets.js';
import { LIGHTS } from '../src/data.js';
import { freshSluice, saveForm } from '../src/sluice/store.js';
import { readSave, writeSave, keepCopy } from '../src/savegame.js';

const fresh = () => ensurePets({
  kr: 100, day: 1, loc: 'adelfors', pan: 'tin', pans: ['tin'], tools: [], inv: {}, owned: [],
  stats: { pans: 0, earned: 0, gold: 0 }, lampFuel: {}, stall: [], tool: 'pan', sluice: freshSluice(),
});
const read = (saved) => readSave(JSON.stringify(saved), fresh);

test('een oude spelstand zonder goot krijgt een lege goot en houdt al het andere', () => {
  const { state, problems } = read({
    kr: 4321, pans: ['tin', 'copper'], pan: 'copper', stats: { pans: 7, earned: 99, gold: 3 }, inv: { grain: 5 },
  });
  assert.deepEqual(problems, []);
  assert.equal(state.kr, 4321);
  assert.equal(state.pan, 'copper');
  assert.equal(state.stats.gold, 3);
  assert.equal(state.inv.grain, 5);
  assert.deepEqual(state.sluice, freshSluice());
  assert.equal(state.tool, 'pan');
});

test('een oude spelstand wordt aangevuld en hersteld zoals altijd', () => {
  const { state } = read({ loc: 'maan', pan: 'emmer', pans: ['tin', 'xp'], tools: ['stormlamp'], stats: { pans: 7 } });
  assert.equal(state.loc, 'adelfors');
  assert.equal(state.pan, 'tin');
  assert.deepEqual(state.stats, { pans: 7, earned: 0, gold: 0 });
  assert.equal(state.lampFuel.stormlamp, LIGHTS.stormlamp.pans);
  assert.deepEqual(state.tools, ['stormlamp', 'xpsieve']);
  assert.equal(state.pets.cat.name, 'Kanelbulle');
});

test('onleesbare tekst geeft een nieuw spel en meldt het', () => {
  // ook leesbare JSON die geen spelstand is, of waar het aanvullen op vastloopt
  for (const text of ['{kapot', 'null', '7', '[]', '{"tools":null}']) {
    const { state, problems } = readSave(text, fresh);
    assert.ok(problems.includes('unreadable'), text);
    assert.deepEqual(state, fresh(), text);
  }
});

test('geen spelstand is geen probleem', () => {
  assert.deepEqual(readSave(null, fresh), { state: fresh(), problems: [] });
});

test('een kapotte goot kost je de rest van het spel niet', () => {
  const { state, problems } = read({ kr: 4321, pans: ['tin', 'copper'], stats: { gold: 3 }, sluice: { ...freshSluice(), owned: true, session: { phase: 'vliegen' } } });
  assert.deepEqual(problems, ['session']);
  assert.deepEqual([state.kr, state.pans, state.stats.gold], [4321, ['tin', 'copper'], 3]);
  assert.equal(state.sluice.session, null);
  assert.equal(state.sluice.owned, true);
});

test('de goot als gereedschap kan alleen als je hem hebt', () => {
  assert.equal(read({ tool: 'sluice', sluice: { ...freshSluice(), owned: false } }).state.tool, 'pan');
  assert.equal(read({ tool: 'sluice', sluice: { ...freshSluice(), owned: true } }).state.tool, 'sluice');
  assert.equal(read({ tool: 'hamer', sluice: { ...freshSluice(), owned: true } }).state.tool, 'pan');
});

test('writeSave meldt een volle opslag', () => {
  const error = new Error('vol');
  assert.deepEqual(writeSave({ setItem() { throw error; } }, 'sleutel', { kr: 1 }), { ok: false, error });
  assert.equal(writeSave(null, 'sleutel', { kr: 1 }).ok, false); // geblokkeerde opslag

  const stored = {};
  assert.deepEqual(writeSave({ setItem(key, text) { stored[key] = text; } }, 'sleutel', { kr: 1 }), { ok: true });
  assert.deepEqual(JSON.parse(stored.sleutel), { kr: 1 });
});

/** Een opslag in het geheugen; schrijven naar `fullFor` mislukt. */
function memory(fullFor) {
  const stored = {};
  return { stored, setItem(key, text) { if (key === fullFor) throw new Error('vol'); stored[key] = text; } };
}

test('bij elke reparatie blijft de oude tekst bewaard', () => {
  for (const problem of ['unreadable', 'shape', 'session', 'batch', 'panLoad']) {
    const storage = memory();
    assert.equal(keepCopy(storage, 'kapot', '{oud', [problem]), true);
    assert.deepEqual(storage.stored, { kapot: '{oud' }, problem);
  }
});

test('zonder problemen of zonder tekst is er niets te bewaren', () => {
  for (const [raw, problems] of [['{}', []], [null, []], ['', ['unreadable']]]) {
    const storage = memory('kapot');
    assert.equal(keepCopy(storage, 'kapot', raw, problems), true);
    assert.deepEqual(storage.stored, {});
  }
});

test('lukt de kopie niet, dan mag alleen een onleesbare spelstand niet overschreven worden', () => {
  for (const storage of [memory('kapot'), null]) { // vol, of geblokkeerd
    assert.equal(keepCopy(storage, 'kapot', '{oud', ['unreadable']), false);
    for (const problem of ['shape', 'session', 'batch', 'panLoad']) assert.equal(keepCopy(storage, 'kapot', '{oud', [problem]), true, problem);
  }
});

test('een goot uit een nieuwer spel gaat ongewijzigd mee, en de rest van het spel werkt', () => {
  const sluice = { version: 2, owned: true, nieuw: { b: [1, 2], a: null } };
  const { state, problems } = read({ kr: 4321, tool: 'sluice', sluice });
  assert.deepEqual(problems, ['newer']);
  assert.deepEqual([state.kr, state.tool, state.sluice.owned], [4321, 'pan', false]);
  state.kr = 5;
  const storage = memory();
  writeSave(storage, 'sleutel', { ...state, sluice: saveForm(state.sluice) });
  const stored = JSON.parse(storage.stored.sleutel);
  assert.deepEqual([stored.kr, JSON.stringify(stored.sluice)], [5, JSON.stringify(sluice)]);
  // er is niets hersteld: dan is er ook geen kopie nodig
  assert.equal(keepCopy(storage, 'kapot', '{oud', problems), true);
  assert.equal(storage.stored.kapot, undefined);
});
