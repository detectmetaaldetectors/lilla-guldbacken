import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PET_ITEMS, PET_SHOP, MYS_MAX, ensurePets, cleanName, adopt, buy, owns, itemCount, petNow, giveSnack,
  dayScore, nightly, mood, mysPoints, dogFindChance, rescueNugget,
} from '../src/pets.js';
import { FURNITURE } from '../src/data.js';

const base = (extra = {}) => ensurePets({ kr: 0, day: 1, owned: [], stall: [], ...extra });
const withDog = (extra = {}) => { const s = base(extra); adopt(s, 'Bamse'); return s; };
const CAT_THINGS = ['mouse', 'scratch', 'waterbowl', 'catbed'];

test('artikelen: prijzen en aantallen uit het ontwerp', () => {
  const p = (id) => [PET_ITEMS[id].price, PET_ITEMS[id].n];
  assert.deepEqual(p('catfood'), [40, 5]);
  assert.deepEqual(p('shrimp'), [30, 3]);
  assert.deepEqual(p('dogfood'), [90, 5]);
  assert.deepEqual(p('antler'), [45, 3]);
  assert.deepEqual(['mouse', 'scratch', 'waterbowl', 'catbed', 'brush'].map((k) => PET_ITEMS[k].price), [40, 120, 30, 70, 35]);
  assert.deepEqual(['ball', 'leash', 'dogbed', 'dogbowl'].map((k) => PET_ITEMS[k].price), [30, 80, 150, 30]);
  assert.equal(PET_SHOP.cat.length, 7);
  assert.equal(PET_SHOP.dog.length, 7);
  assert.equal(MYS_MAX, 23);
});

test('de kattenmand is geen meubel meer', () => {
  assert.equal(FURNITURE.length, 15);
  assert.ok(!FURNITURE.some((f) => f.id === 'catbed'));
});

test('ensurePets: nieuwe stand krijgt Kanelbulle met 7 porties en geen hond', () => {
  const s = base();
  assert.equal(s.pets.cat.name, 'Kanelbulle');
  assert.equal(s.pets.cat.happy, 60);
  assert.equal(s.pets.cat.food, 7);
  assert.equal(s.pets.dog, null);
});

test('ensurePets: mand uit owned wordt spullen van de kat', () => {
  const s = base({ owned: ['catbed', 'rug'] });
  assert.deepEqual(s.owned, ['rug']);
  assert.deepEqual(s.pets.cat.items, ['catbed']);
});

test('ensurePets: mand op de loppis-kraam gaat naar de kat', () => {
  const s = base({ stall: [{ id: 1, kind: 'furn', key: 'catbed', price: 42 }, { id: 2, kind: 'furn', key: 'rug', price: 36 }] });
  assert.deepEqual(s.stall.map((x) => x.key), ['rug']);
  assert.deepEqual(s.pets.cat.items, ['catbed']);
});

test('ensurePets: twee keer aanroepen verandert niets', () => {
  const s = base({ owned: ['catbed'] });
  s.pets.cat.food = 3; s.pets.cat.happy = 81;
  const before = JSON.stringify(s);
  ensurePets(s);
  assert.equal(JSON.stringify(s), before);
});

test('ensurePets: kapotte of halve opslag wordt aangevuld', () => {
  const s = ensurePets({ kr: 0, day: 4, pets: { cat: { name: 'Kanelbulle', happy: 50 } } });
  assert.equal(s.pets.cat.food, 0);
  assert.deepEqual(s.pets.cat.items, []);
  assert.equal(s.pets.dog, null);
  assert.deepEqual(s.owned, []);
});

test('cleanName: leeg wordt Bamse, lang wordt 16 tekens, tekens blijven staan', () => {
  assert.equal(cleanName('   '), 'Bamse');
  assert.equal(cleanName(undefined), 'Bamse');
  assert.equal(cleanName('x'.repeat(60)).length, 16);
  assert.equal(cleanName('  <b>Rex  '), '<b>Rex');
});

test('buy: voer kopen betaalt en vult de voorraad', () => {
  const s = base({ kr: 40 });
  assert.equal(buy(s, 'catfood'), true);
  assert.equal(s.pets.cat.food, 12);
  assert.equal(s.kr, 0);
});

test('buy: te weinig geld koopt niets', () => {
  const s = base({ kr: 39 });
  assert.equal(buy(s, 'catfood'), false);
  assert.equal(s.pets.cat.food, 7);
  assert.equal(s.kr, 39);
});

test('buy: snacks komen in de voorraad', () => {
  const s = base({ kr: 30 });
  assert.equal(buy(s, 'shrimp'), true);
  assert.equal(s.pets.cat.snacks, 3);
});

test('buy: spullen koop je maar één keer', () => {
  const s = base({ kr: 100 });
  assert.equal(buy(s, 'mouse'), true);
  assert.equal(buy(s, 'mouse'), false);
  assert.equal(s.kr, 60);
  assert.ok(owns(s, 'cat', 'mouse'));
});

test('buy: hondenspullen kan niet zonder hond', () => {
  const s = base({ kr: 500 });
  assert.equal(buy(s, 'dogfood'), false);
  assert.equal(buy(s, 'ball'), false);
  assert.equal(s.kr, 500);
});

test('buy: onbekend artikel doet niets', () => {
  const s = base({ kr: 500 });
  assert.equal(buy(s, 'unicorn'), false);
  assert.equal(s.kr, 500);
});

test('buy: de borstel telt voor kat en hond', () => {
  const s = withDog({ kr: 35 });
  assert.equal(buy(s, 'brush'), true);
  assert.equal(itemCount(s, 'cat'), 1);
  assert.equal(itemCount(s, 'dog'), 1);
  assert.equal(buy(s, 'brush'), false);
});

test('adopt: hond komt met 5 porties en tevredenheid 60', () => {
  const s = base();
  assert.equal(adopt(s, '  Rex '), true);
  assert.equal(s.pets.dog.name, 'Rex');
  assert.equal(s.pets.dog.food, 5);
  assert.equal(s.pets.dog.happy, 60);
  assert.equal(adopt(s, 'Tweede'), false);
  assert.equal(s.pets.dog.name, 'Rex');
});

test('dayScore: alles goed is 100, niets is 0', () => {
  const s = base({ kr: 1000 });
  for (const k of [...CAT_THINGS, 'brush', 'shrimp']) buy(s, k);
  petNow(s, 'cat'); giveSnack(s, 'cat');
  assert.equal(dayScore(s, 'cat', true), 100);
  const e = base();
  assert.equal(dayScore(e, 'cat', false), 0);
  assert.equal(dayScore(e, 'cat', true), 40);
});

test('nightly: schuift 40% naar de dagscore en rondt richting de dagscore', () => {
  const s = base({ kr: 1000 });
  for (const k of [...CAT_THINGS, 'brush', 'shrimp']) buy(s, k);
  petNow(s, 'cat'); giveSnack(s, 'cat');
  const [r] = nightly(s);
  assert.deepEqual([r.who, r.fed, r.before, r.happy], ['cat', true, 60, 76]);
  assert.equal(s.pets.cat.happy, 76);
  assert.equal(s.pets.cat.food, 6);
});

test('nightly: 99 met een perfecte dag wordt 100', () => {
  const s = base({ kr: 1000 });
  for (const k of [...CAT_THINGS, 'brush', 'shrimp']) buy(s, k);
  s.pets.cat.happy = 99; petNow(s, 'cat'); giveSnack(s, 'cat');
  nightly(s);
  assert.equal(s.pets.cat.happy, 100);
});

test('nightly: zonder eten en aandacht zakt 60 naar 36', () => {
  const s = base();
  s.pets.cat.food = 0;
  const [r] = nightly(s);
  assert.equal(r.fed, false);
  assert.equal(s.pets.cat.happy, 36);
  assert.equal(s.pets.cat.food, 0);
});

test('nightly: een week zonder voer daalt, maar nooit onder 0', () => {
  const s = withDog();
  s.pets.cat.food = 0; s.pets.dog.food = 0;
  let prev = 60;
  for (let i = 0; i < 7; i++) {
    nightly(s); s.day++;
    for (const who of ['cat', 'dog']) {
      assert.ok(s.pets[who].happy >= 0);
      assert.equal(s.pets[who].food, 0);
    }
    assert.ok(s.pets.cat.happy <= prev);
    prev = s.pets.cat.happy;
  }
  assert.equal(s.pets.cat.happy, 1); // 60, 36, 21, 12, 7, 4, 2, 1
});

test('nightly: aaien van gisteren telt vandaag niet meer', () => {
  const s = base();
  petNow(s, 'cat');
  s.day++;
  assert.equal(dayScore(s, 'cat', true), 40);
});

test('nightly: hond en kat krijgen elk een regel', () => {
  const s = withDog();
  assert.deepEqual(nightly(s).map((r) => r.who), ['cat', 'dog']);
  assert.equal(s.pets.dog.food, 4);
});

test('petNow: alleen de eerste aai van de dag telt', () => {
  const s = base();
  assert.equal(petNow(s, 'cat'), true);
  assert.equal(petNow(s, 'cat'), false);
  s.day++;
  assert.equal(petNow(s, 'cat'), true);
  assert.equal(petNow(s, 'dog'), false);
});

test('giveSnack: één per dag, en alleen als er snacks zijn', () => {
  const s = base({ kr: 30 });
  assert.equal(giveSnack(s, 'cat'), 'none');
  buy(s, 'shrimp');
  assert.equal(giveSnack(s, 'cat'), 'ok');
  assert.equal(giveSnack(s, 'cat'), 'done');
  assert.equal(s.pets.cat.snacks, 2);
  assert.equal(giveSnack(s, 'dog'), 'none');
});

test('mood: blij vanaf 70, sip onder 30', () => {
  assert.equal(mood({ happy: 70 }), 'happy');
  assert.equal(mood({ happy: 69 }), 'ok');
  assert.equal(mood({ happy: 36 }), 'ok'); // één nacht zonder voer vanaf 60 is nog niet sip
  assert.equal(mood({ happy: 30 }), 'ok');
  assert.equal(mood({ happy: 29 }), 'sad');
});

test('mysPoints: 15 meubels en twee blije dieren is 23, zonder hond 19', () => {
  const all = FURNITURE.map((f) => f.id);
  const s = withDog({ owned: all });
  s.pets.cat.happy = 100; s.pets.dog.happy = 100;
  assert.equal(mysPoints(s), 23);
  const z = base({ owned: all });
  z.pets.cat.happy = 100;
  assert.equal(mysPoints(z), 19);
  z.pets.cat.happy = 74;
  assert.equal(mysPoints(z), 17);
});

test('dogFindChance: 0 zonder hond of onder 50, 10% vanaf 50, 20% vanaf 75', () => {
  assert.equal(dogFindChance(base()), 0);
  const s = withDog();
  s.pets.dog.happy = 49; assert.equal(dogFindChance(s), 0);
  s.pets.dog.happy = 50; assert.equal(dogFindChance(s), 0.1);
  s.pets.dog.happy = 74; assert.equal(dogFindChance(s), 0.1);
  s.pets.dog.happy = 75; assert.equal(dogFindChance(s), 0.2);
});

test('rescueNugget: vanaf 75, één keer per dag', () => {
  const s = withDog();
  s.pets.dog.happy = 74; assert.equal(rescueNugget(s), false);
  s.pets.dog.happy = 75; assert.equal(rescueNugget(s), true);
  assert.equal(rescueNugget(s), false);
  s.day++;
  assert.equal(rescueNugget(s), true);
  assert.equal(rescueNugget(base()), false);
});

test('ensurePets: een kapot kraam-item gooit de spelstand niet weg', () => {
  const s = ensurePets({ kr: 5, day: 2, owned: ['rug'], stall: [null, { id: 2, kind: 'furn', key: 'catbed', price: 42 }, 'x'] });
  assert.equal(s.kr, 5);
  assert.deepEqual(s.pets.cat.items, ['catbed']);
  assert.equal(s.stall.some((x) => x && x.key === 'catbed'), false);
});
