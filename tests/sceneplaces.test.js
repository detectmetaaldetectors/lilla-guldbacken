import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEPTH, PLACES, SIT_SPOT, depthOf, coversOver, inside, hiddenAt, bodyOf } from '../src/sceneplaces.js';

const SQUARE = [[0, 0], [10, 0], [10, 10], [0, 10]];

test('diepte per dier: eland en rendier ver, uilen daarvoor, loopdieren in het midden, ijsvogel en huisdieren vooraan', () => {
  assert.equal(depthOf('moose'), 10);
  assert.equal(depthOf('reindeer'), 10);
  assert.equal(depthOf('owl'), 20);
  assert.equal(depthOf('snowyowl'), 20);
  assert.equal(depthOf('fox'), 30);
  assert.equal(depthOf('hare'), 30);
  assert.equal(depthOf('kingfisher'), 45);
  assert.equal(depthOf('cat'), 90);
  assert.equal(depthOf('dog'), 90);
  assert.deepEqual(DEPTH, { far: 10, owl: 20, ground: 30, kingfisher: 45, pet: 90 });
});

test('inside: een punt in een vierkant ligt erin, een punt ernaast niet', () => {
  assert.equal(inside(SQUARE, 5, 5), true);
  assert.equal(inside(SQUARE, 15, 5), false);
});

test('inside: een punt in de inham van een L-vorm ligt er niet in', () => {
  const L = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
  assert.equal(inside(L, 7, 7), false);
  assert.equal(inside(L, 2, 7), true);
});

test('coversOver geeft alleen de voorwerpen die dichterbij staan dan de gevraagde diepte', () => {
  const P = { cover: [{ name: 'a', z: 25, pts: SQUARE }, { name: 'b', z: 40, pts: SQUARE }] };
  assert.deepEqual(coversOver(P, 10).map((c) => c.name), ['a', 'b']);
  assert.deepEqual(coversOver(P, 30).map((c) => c.name), ['b']);
  assert.deepEqual(coversOver(P, 45), []);
  assert.deepEqual(coversOver({}, 10), []);
});

test('hiddenAt: een dier is alleen verborgen achter een voorwerp dat dichterbij staat', () => {
  const P = { cover: [{ name: 'a', z: 25, pts: SQUARE }, { name: 'b', z: 40, pts: SQUARE }] };
  assert.equal(hiddenAt(P, 'moose', 5, 5), true);
  assert.equal(hiddenAt(P, 'fox', 5, 5), true);
  assert.equal(hiddenAt(P, 'kingfisher', 5, 5), false);
  assert.equal(hiddenAt(P, 'fox', 50, 50), false);
  assert.equal(hiddenAt({ cover: [{ name: 'a', z: 25, pts: SQUARE }] }, 'fox', 5, 5), false);
});

test('bodyOf: de eland in de verte is klein, de vos op de voorgrond is 60 hoog', () => {
  const moose = bodyOf(PLACES.adelfors, 'moose');
  assert.ok(Math.abs(moose.h - 59.4) < 0.01);
  assert.deepEqual([moose.from, moose.to], [PLACES.adelfors.far[0], PLACES.adelfors.far[1]]);
  const fox = bodyOf(PLACES.adelfors, 'fox');
  assert.equal(fox.h, 60);
  assert.deepEqual([fox.from, fox.to], [PLACES.adelfors.ground[0], PLACES.adelfors.ground[1]]);
});

test('bodyOf: vogels vliegen over de hele breedte, de uil in de lucht en de ijsvogel boven het water', () => {
  const P = PLACES.adelfors; const [vx, , vw] = P.view;
  const owl = bodyOf(P, 'owl');
  assert.deepEqual(owl.from, [vx, P.sky[1] + 0.675 * P.sky[3]]);
  assert.deepEqual(owl.to, [vx + vw, P.sky[1] + 0.675 * P.sky[3]]);
  assert.equal(owl.h, 30);
  assert.equal(bodyOf(P, 'kingfisher').from[1], P.fly[0]);
  assert.equal(bodyOf(P, 'kingfisher').h, 20);
});

test('de zitplek van de kat is per plek bekend', () => {
  assert.deepEqual(SIT_SPOT, { adelfors: [628, 252, 64], falun: [668, 306, 62], lannavaara: [756, 344, 60], kiruna: [742, 392, 58] });
});
