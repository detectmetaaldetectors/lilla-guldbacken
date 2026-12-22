import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLeaf, coverAlpha } from '../tools/cover-pixels.mjs';

// Kleuren gemeten in het schilderij van Ädelfors.
const FERN = [120, 133, 56]; const MIST = [79, 106, 81]; const TRUNK = [84, 55, 42];

/** Een proefplaatje van w x h in één kleur, met vlakken in een andere kleur: [x0, y0, x1, y1, kleur]. */
function picture(w, h, base, patches = []) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([...base, 255], i * 4);
  for (const [x0, y0, x1, y1, col] of patches) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...col, 255], (y * w + x) * 4);
  return px;
}
const at = (a, w, x, y) => a[y * w + x];
const ALL = [[-5, -5], [105, -5], [105, 105], [-5, 105]]; // een gebied dat het hele proefplaatje dekt

test('isLeaf: varenblad, donker blad en rode bes zijn blad', () => {
  for (const c of [[120, 133, 56], [76, 90, 34], [47, 60, 37], [31, 46, 33], [128, 139, 53], [190, 40, 40]]) assert.equal(isLeaf(...c), true, c.join(','));
});

test('isLeaf: mist, donkere lucht, boomstam en zonnige lucht zijn geen blad', () => {
  for (const c of [[79, 106, 81], [90, 121, 101], [38, 69, 65], [51, 88, 83], [84, 55, 42], [98, 60, 45], [116, 89, 52], [196, 176, 117], [134, 128, 100]]) assert.equal(isLeaf(...c), false, c.join(','));
});

test('een vast voorwerp (stam, rots) dekt precies zijn omtrek', () => {
  const a = coverAlpha(picture(100, 100, MIST), 100, 100, [{ kind: 'solid', pts: [[20, 20], [60, 20], [60, 60], [20, 60]] }]);
  assert.equal(at(a, 100, 40, 40), 255);
  assert.equal(at(a, 100, 80, 80), 0);
  assert.equal(at(a, 100, 10, 40), 0);
});

test('een bladvoorwerp dekt alleen de bladkleur binnen zijn gebied, niet de mist ertussen', () => {
  const px = picture(100, 100, MIST, [[10, 10, 40, 90, FERN], [60, 10, 90, 90, FERN]]);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(a, 100, 25, 50), 255, 'het linkerblad');
  assert.equal(at(a, 100, 75, 50), 255, 'het rechterblad');
  assert.equal(at(a, 100, 50, 50), 0, 'de open ruimte tussen de bladen');
});

test('een boomstam achter de bladen telt niet als blad', () => {
  const px = picture(100, 100, MIST, [[10, 10, 90, 90, FERN], [40, 30, 70, 70, TRUNK]]);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(a, 100, 55, 50), 0);
  assert.equal(at(a, 100, 20, 50), 255);
});

test('bladkleur buiten het gebied van het voorwerp telt niet mee', () => {
  const px = picture(100, 100, FERN);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: [[0, 0], [50, 0], [50, 100], [0, 100]] }]);
  assert.equal(at(a, 100, 20, 50), 255);
  assert.equal(at(a, 100, 80, 50), 0);
});

test('een klein gaatje in het blad (een donker lijntje) wordt dichtgemaakt, een grote opening niet', () => {
  const px = picture(100, 100, MIST, [[5, 5, 95, 95, FERN], [30, 30, 33, 33, [20, 20, 20]], [50, 50, 70, 70, MIST]]);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(a, 100, 31, 31), 255, 'het gaatje van 3 bij 3');
  assert.equal(at(a, 100, 60, 60), 0, 'de opening van 20 bij 20');
});

test('een los spikkeltje bladkleur ver van het blad wordt weggehaald', () => {
  const px = picture(100, 100, MIST, [[5, 5, 40, 95, FERN], [80, 50, 82, 52, FERN]]);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(a, 100, 80, 50), 0);
  assert.equal(at(a, 100, 20, 50), 255);
});

test('blad tot aan de rand van het plaatje blijft ook aan de rand gedekt', () => {
  const a = coverAlpha(picture(100, 100, FERN), 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(a, 100, 0, 0), 255);
  assert.equal(at(a, 100, 99, 99), 255);
  assert.equal(at(a, 100, 0, 50), 255);
});

test('de rand van een voorwerp is zacht: tussen helemaal gedekt en helemaal vrij', () => {
  const a = coverAlpha(picture(100, 100, MIST), 100, 100, [{ kind: 'solid', pts: [[20, 20], [60, 20], [60, 60], [20, 60]] }]);
  const edge = [at(a, 100, 59, 40), at(a, 100, 60, 40)];
  assert.ok(edge.some((v) => v > 0 && v < 255), `geen zachte rand: ${edge}`);
});

test('de omtrek staat in de maten van het schilderij: bij een uitsnede schuift hij mee', () => {
  // het plaatje is de uitsnede vanaf (0, 30); het voorwerp ligt in het schilderij op y 50 tot 70
  const a = coverAlpha(picture(100, 100, MIST), 100, 100, [{ kind: 'solid', pts: [[20, 50], [60, 50], [60, 70], [20, 70]] }], 0, 30);
  assert.equal(at(a, 100, 40, 30), 255);
  assert.equal(at(a, 100, 40, 60), 0);
});

test('met een strengere kleurgrens (tone) telt zonnig gras niet meer als blad, een varen nog wel', () => {
  const GRASS = [159, 166, 86]; const FALUN_FERN = [137, 157, 61];
  assert.equal(isLeaf(...GRASS), true, 'zonder grens lijkt gras op blad');
  assert.equal(isLeaf(...GRASS, 0.5), false);
  assert.equal(isLeaf(...FALUN_FERN, 0.5), true);
  const px = picture(100, 100, GRASS, [[10, 10, 50, 90, FALUN_FERN]]);
  const a = coverAlpha(px, 100, 100, [{ kind: 'leaf', tone: 0.5, pts: ALL }]);
  assert.equal(at(a, 100, 30, 50), 255, 'de varen');
  assert.equal(at(a, 100, 75, 50), 0, 'het gras ernaast');
});

test('geel berkenblad tegen de blauwe lucht: soort warm dekt het blad, niet de lucht of de heuvels', () => {
  const BIRCH = [166, 141, 65]; const SKY = [203, 220, 223]; const HILL = [108, 133, 147];
  const px = picture(100, 100, SKY, [[10, 10, 50, 90, BIRCH], [60, 10, 95, 90, HILL]]);
  const warm = coverAlpha(px, 100, 100, [{ kind: 'warm', pts: ALL }]);
  assert.equal(at(warm, 100, 30, 50), 255, 'het gele blad');
  assert.equal(at(warm, 100, 55, 50), 0, 'de lucht');
  assert.equal(at(warm, 100, 80, 50), 0, 'de blauwe heuvel');
  const leaf = coverAlpha(px, 100, 100, [{ kind: 'leaf', pts: ALL }]);
  assert.equal(at(leaf, 100, 30, 50), 0, 'geel blad is geen groen blad: daarom is de soort warm nodig');
});
