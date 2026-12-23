// Tests voor de tekening van de goudwasgoot: hij tekent in elke fase zonder fout, verandert niets aan de sessie
// en ruimt zijn luisteraar op. Wat er op het scherm staat is hier niet te zien: het tekenvlak is nep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, installFakeDocument, fakeCanvas } from './helpers/fake-canvas.js';
import { SLUICE } from '../src/sluice/config.js';
import { newFlowState, computeFlow } from '../src/sluice/flow.js';
import { createSession, apply, tick, peekFlow, serialize } from '../src/sluice/session.js';
import { siteOf } from '../src/sluice/sites.js';

installFakeDom();
installFakeDocument();
globalThis.navigator ??= { hardwareConcurrency: 4 }; // oudere Node kent geen navigator
const { createView2d } = await import('../src/sluice/view2d.js');

const FRAME = 1 / 30;
const SITE = siteOf('adelfors', 'midden');
const LOOK = { pour: 0, submerged: false, fetch: null, lift: null, night: 0 };

/** Bevriest een object met alles wat erin zit: wie er dan nog in schrijft, krijgt een fout. */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function play(session, ...commands) {
  for (const command of commands) assert.equal(apply(session, command).ok, true, command.type);
}

/** Tekent een paar beelden van een bevroren kopie van de sessie en kijkt of die er daarna precies zo bij ligt. */
function drawUntouched(view, session, field, look, frames = 3) {
  const frozen = deepFreeze(structuredClone(session));
  const before = serialize(frozen);
  const flow = field && deepFreeze(structuredClone(field));
  for (let i = 0; i < frames; i++) view.draw(frozen, flow, deepFreeze({ ...LOOK, ...look }), FRAME);
  assert.deepEqual(serialize(frozen), before);
}

test('de tekening tekent elke fase zonder de sessie aan te raken, en ruimt zijn luisteraar op', () => {
  const canvas = fakeCanvas();
  const view = createView2d(canvas);
  assert.ok(canvas.listenerCount() > 0, 'de tekening luistert niet naar het tekenvlak');

  // nog nergens neergezet: er is geen plek en geen stromingsbeeld
  const session = createSession({ id: 'tekening', loc: 'adelfors', seed: 7 });
  view.draw(null, null, deepFreeze({ ...LOOK }), FRAME);
  drawUntouched(view, session, null, {});

  // een droge goot: de inloop ligt boven het water
  play(session, { type: 'place', site: SITE }, { type: 'setHeights', zUp: 0.005, zDown: -0.03 });
  assert.equal(peekFlow(session).dry, true);
  drawUntouched(view, session, peekFlow(session), { night: 0.6 });

  // voeren bij goede stroming, een paar seconden ver
  play(session, { type: 'setHeights', ...SITE.good }, { type: 'setBallast', on: true }, { type: 'setDivert', divert: 0.5 }, { type: 'confirmSetup' });
  play(session, { type: 'collect', pans: 2 }, { type: 'startFeeding' }, { type: 'scoop' }, { type: 'pour', rate: 150 });
  tick(session, 150);
  play(session, { type: 'scoop' }, { type: 'pour', rate: 150, submerged: true });
  const { field } = tick(session, 20);
  assert.equal(field.dry, false);
  assert.ok(session.bed.cells.some((cell) => cell.light > 0), 'er is niets onderweg');
  drawUntouched(view, session, field, { pour: 2, submerged: true }, 30);
  drawUntouched(view, session, field, { fetch: 0.5 });
  view.draw(deepFreeze(structuredClone(session)), deepFreeze(structuredClone(field)), deepFreeze({ ...LOOK }), 2.5); // een sprong in de tijd

  // tillen, scheef genoeg om te morsen
  play(session, { type: 'pour', rate: 0 }, { type: 'stopFeeding' }, { type: 'beginLift' });
  play(session, { type: 'lift', tilt: 20, roll: 0, overBucket: false, dt: 0.1 });
  drawUntouched(view, session, null, { lift: { tilt: 20, carry: 0.4 } });
  drawUntouched(view, session, null, { lift: { tilt: -25, carry: 1 }, night: 1 });

  // opruimen: één kant gespoeld, en daarna het concentraat
  play(session, { type: 'endLift' });
  drawUntouched(view, session, null, {});
  play(session, { type: 'rinse', component: 'riffles', side: 'top' });
  drawUntouched(view, session, null, {});
  play(session, { type: 'finishCleanup', id: 'partij-1' });
  drawUntouched(view, session, null, {});

  view.dispose();
  assert.equal(canvas.listenerCount(), 0);
});

/** Het stromingsbeeld van een goot op deze plek waar het water tot rust gekomen is, met de uitloop zoveel dicht. */
function settledFlow(setup, site, outletBlock) {
  const state = newFlowState();
  let field;
  for (let i = 0; i < 120; i++) field = computeFlow(state, setup, site, { fill: Array(SLUICE.pockets.count).fill(0), outletBlock, scoopBlock: 0 }, 0.1);
  return field;
}

test('water loopt op het scherm nergens bergop, hoe dicht de uitloop ook zit', () => {
  const TOLERANCE = 1; // punten
  /** Tekent de goot met deze hoogten en deze uitloop op een telefoonvlak; geeft hoe het getekende water erbij ligt. */
  const waterAt = (heights, block) => {
    const view = createView2d(fakeCanvas(370, 265));
    const session = createSession({ id: 'plas', loc: 'adelfors', seed: 3 });
    play(session, { type: 'place', site: SITE }, { type: 'setHeights', ...heights }, { type: 'setBallast', on: true });
    session.bed.tailings.light = Math.round(block * SLUICE.tuning.sediment.tailingsFull);
    view.draw(session, settledFlow(session.setup, session.site, block), LOOK, FRAME);
    const { water } = view.stats();
    view.dispose();
    return water;
  };

  // Ädelfors midden, goed afgesteld: bij 0,7 staat het water al vanaf het begin van de riffles tot de rand
  const blocked = [0.6, 0.7, 1].map((block) => [block, waterAt(SITE.good, block)]);
  for (const [block, water] of blocked) {
    // met de diepten van het model zelf zou het hier bergop lopen (helemaal dicht staat het overal tot de rand)
    if (block < 1) assert.ok(water.climbOfModel > 2 * TOLERANCE, `uitloop ${block}: deze stand loopt ook zonder ingrijpen niet bergop, de proef zegt dan niets`);
    assert.ok(water.climb <= TOLERANCE, `uitloop ${block}: het water loopt ${water.climb.toFixed(1)} punten bergop`);
  }
  // een stap dichter mag er nooit minder opgestuwd uitzien
  for (let n = 1; n < blocked.length; n++) {
    const [, less] = blocked[n - 1], [block, more] = blocked[n];
    more.depths.forEach((depth, i) => assert.ok(depth >= less.depths[i] - 1e-6, `uitloop ${block}, cel ${i}: ondieper dan bij een minder dichte uitloop`));
  }
  // een droge goot met de uitloop onder het beekwater: daar staat een plas stil water
  const drowned = waterAt({ zUp: 0.005, zDown: -0.03 }, 0);
  assert.ok(drowned.depths.at(-1) > 0.02 && drowned.depths[0] === 0, 'er hoort alleen bij de uitloop water te staan');
  assert.ok(drowned.climb <= TOLERANCE, `de plas loopt ${drowned.climb.toFixed(1)} punten bergop`);
});
