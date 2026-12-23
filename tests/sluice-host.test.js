// Tests voor het tekenvlak van de goudwasgoot: er staat meteen een tekening, en na het opruimen blijft er niets achter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, installFakeDocument, fakeCanvas } from './helpers/fake-canvas.js';

installFakeDom();
installFakeDocument();
globalThis.navigator ??= { hardwareConcurrency: 4 }; // oudere Node kent geen navigator
const { makeHost } = await import('../src/sluice/host.js');

/** Een element waar precies genoeg aan zit om er een tekenvlak in te zetten. */
function fakeRoot() {
  let canvas = null;
  return {
    set innerHTML(html) { canvas = html.includes('<canvas') ? fakeCanvas() : null; },
    querySelector: (selector) => (selector === 'canvas' ? canvas : null),
  };
}

test('het tekenvlak staat er meteen, tekent in 2D en ruimt zichzelf op', () => {
  const root = fakeRoot();
  const host = makeHost({ root, wantsThree: () => false, onFallback() {} });
  const canvas = root.querySelector('canvas');
  assert.ok(canvas, 'er is geen tekenvlak');
  assert.equal(host.kind(), '2d');
  assert.ok(canvas.listenerCount() > 0);

  const look = { pour: 0, submerged: false, fetch: null, lift: null, night: 0.6 };
  const seen = [];
  const view = host.view();
  const { draw } = view;
  view.draw = (...args) => { seen.push(args); draw(...args); };
  host.resize();
  host.draw(null, null, look, 1 / 30);
  assert.deepEqual(seen, [[null, null, look, 1 / 30]]);

  host.swap(); // er is nog maar één soort tekening
  assert.equal(host.view(), view);

  host.dispose();
  assert.equal(root.querySelector('canvas'), null);
  assert.equal(canvas.listenerCount(), 0);
});
