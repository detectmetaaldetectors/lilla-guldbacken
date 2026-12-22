import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEPTH, COVER_Z, PLACES, SIT_SPOT, depthOf, coversOver, inside, hiddenAt, bodyOf } from '../src/sceneplaces.js';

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

test('bodyOf: een plek kan de uil een eigen hoogte geven (owl: van, tot), bijvoorbeeld laag over de toendra', () => {
  const P = { ...PLACES.adelfors, owl: [236, 262] };
  assert.equal(bodyOf(P, 'owl').from[1], 249);
  assert.equal(bodyOf(P, 'snowyowl').to[1], 249);
});

test('de zitplek van de kat is per plek bekend', () => {
  assert.deepEqual(SIT_SPOT, { adelfors: [628, 252, 64], falun: [668, 306, 62], lannavaara: [756, 344, 60], kiruna: [742, 392, 58] });
});

/* ---- de gegevens per plek: klopt wat de speler te zien krijgt? ---- */
// Een plek doet mee zodra hij voorwerpen heeft. Per dier 41 meetpunten langs de route; het meetpunt is
// het midden van het lijf (bij loopdieren de voeten min de halve hoogte, bij vogels de vlieglijn zelf).
const PHONE = 2.63; // de smalste strook: breedte gedeeld door hoogte
const FLYERS = ['kingfisher', 'owl', 'snowyowl'];
function samples(P, kind) {
  const { from, to, h } = bodyOf(P, kind); const up = FLYERS.includes(kind) ? 0 : h / 2;
  return Array.from({ length: 41 }, (_, i) => { const k = i / 40; return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k - up]; });
}
// het stuk van het schilderij dat op de smalste telefoon te zien is (links en rechts valt er wat af)
function phoneRange(P) {
  const [vx, , vw, vh] = P.view; const w = Math.min(vw, vh * PHONE);
  return [vx + (vw - w) / 2, vx + (vw + w) / 2];
}
const onPhone = (P, pts) => { const [a, b] = phoneRange(P); return pts.filter(([x]) => x >= a && x <= b); };

for (const [loc, P] of Object.entries(PLACES)) {
  if (!P.cover.length) continue;
  // de ijsvogel vliegt vooraan (net als de kat en de hond lopen): die hoeft nergens achterlangs
  const behind = P.animals.filter((k) => depthOf(k) < DEPTH.kingfisher);

  for (const kind of behind) {
    test(`${loc}: ${kind} gaat ergens achterlangs, ook op een smalle telefoon`, () => {
      const seen = onPhone(P, samples(P, kind));
      assert.ok(seen.some(([x, y]) => hiddenAt(P, kind, x, y)), 'nergens verborgen binnen het telefoonbeeld');
    });
  }

  for (const kind of P.animals) {
    test(`${loc}: ${kind} is op een smalle telefoon minstens de helft van de route te zien`, () => {
      const seen = onPhone(P, samples(P, kind));
      assert.ok(seen.length > 0, 'de route ligt buiten het telefoonbeeld');
      const shown = seen.filter(([x, y]) => !hiddenAt(P, kind, x, y)).length;
      assert.ok(shown >= seen.length / 2, `maar ${shown} van de ${seen.length} meetpunten zichtbaar`);
    });
  }

  for (const kind of P.animals.filter((k) => !FLYERS.includes(k))) {
    test(`${loc}: ${kind} loopt niet over de zittende kat of hond heen`, () => {
      const [cx, by, ph] = SIT_SPOT[loc]; const { from, to, h } = bodyOf(P, kind);
      const pets = { x0: cx - 1.5 * ph, x1: cx + 0.3 * ph, y0: by - 1.2 * ph, y1: by };
      for (let i = 0; i <= 40; i++) {
        const x = from[0] + (to[0] - from[0]) * (i / 40); const y = from[1] + (to[1] - from[1]) * (i / 40);
        const apart = x + h < pets.x0 || x - h > pets.x1 || y < pets.y0 || y - h > pets.y1;
        // een dier dat op dat punt achter een voorwerp zit (een huis), is niet te zien en loopt dus nergens overheen
        assert.ok(apart || hiddenAt(P, kind, x, y - h / 2), `bij x ${x.toFixed(0)} raakt het dier de huisdieren`);
      }
    });
  }

  test(`${loc}: elk voorwerp heeft een naam, een geldige diepte en soort, en een omtrek binnen het schilderij`, () => {
    const [vx, vy, vw, vh] = P.view;
    for (const c of P.cover) {
      assert.ok(c.name, 'voorwerp zonder naam');
      assert.ok(COVER_Z.includes(c.z), `${c.name}: diepte ${c.z} bestaat niet`);
      assert.ok(['solid', 'leaf', 'warm'].includes(c.kind), `${c.name}: soort ${c.kind} bestaat niet`);
      assert.ok(c.pts.length >= 3, `${c.name}: te weinig punten`);
      for (const [x, y] of c.pts) assert.ok(x >= vx - 60 && x <= vx + vw + 60 && y >= vy - 60 && y <= vy + vh + 60, `${c.name}: punt ${x},${y} ligt buiten het schilderij`);
    }
  });
}

/* ---- wat de onafhankelijke controle van 22-12 vond ---- */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { restPoint } from '../src/sceneplaces.js';

test('bij elke plek en elke diepte hoort een maskerplaatje, en het is een gewoon stilstaand plaatje', () => {
  for (const [loc, P] of Object.entries(PLACES)) {
    for (const z of new Set(P.cover.map((c) => c.z))) {
      const file = fileURLToPath(new URL(`../src/assets/game/cover-${loc}-${z}.webp`, import.meta.url));
      assert.ok(existsSync(file), `cover-${loc}-${z}.webp ontbreekt: draai node tools/cover-masks.mjs ${loc}`);
      // een animatie-webp (ANMF) kan niet elk programma lezen
      assert.ok(!readFileSync(file).subarray(0, 96).includes('ANMF'), `cover-${loc}-${z}.webp is als animatie opgeslagen`);
    }
  }
});

test('een loopdier houdt alleen stil op een plek waar het te zien is', () => {
  let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [loc, P] of Object.entries(PLACES)) {
    for (const kind of P.animals.filter((k) => depthOf(k) === DEPTH.ground)) {
      const { from, to, h } = bodyOf(P, kind);
      for (let i = 0; i < 200; i++) {
        const s = restPoint(P, kind, rnd);
        assert.ok(s >= 0.4 && s <= 0.9, `${loc} ${kind}: rustpunt ${s} buiten de route`);
        const x = from[0] + (to[0] - from[0]) * s; const y = from[1] + (to[1] - from[1]) * s;
        assert.ok(!hiddenAt(P, kind, x, y - h / 2), `${loc} ${kind}: houdt stil achter een voorwerp bij x ${x.toFixed(0)}`);
      }
    }
  }
});

test('in Lannavaara staan de berkenstammen naast het huisje voor de rendieren', () => {
  const P = PLACES.lannavaara;
  assert.equal(hiddenAt(P, 'reindeer', 569, 200), true, 'de rechterstam');
  assert.equal(hiddenAt(P, 'reindeer', 545, 195), true, 'de linkerstam');
  assert.equal(hiddenAt(P, 'hare', 569, 200), false, 'de haas loopt ervoor langs');
});
