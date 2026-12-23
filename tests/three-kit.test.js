// Het deel van src/three-kit.js dat geen WebGL nodig heeft: wie er in 3D mag tekenen, en de vaste ruis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fake-canvas.js';

installFakeDom();
const { claimContext, contextOwner, rng, vnoise } = await import('../src/three-kit.js');

test('wie in 3D gaat tekenen, laat de vorige eerst opruimen', () => {
  const log = [];
  const stopPan = claimContext('pan', () => log.push(`pan weg, daarna ${contextOwner()}`));
  assert.equal(contextOwner(), 'pan');
  const stopSluice = claimContext('sluice', () => log.push('goot weg'));
  assert.deepEqual(log, ['pan weg, daarna null']);
  assert.equal(contextOwner(), 'sluice');
  stopPan(); // de pan was al weg: dit raakt de goot niet
  assert.equal(contextOwner(), 'sluice');
  stopSluice();
  stopSluice();
  assert.deepEqual(log, ['pan weg, daarna null', 'goot weg']);
  assert.equal(contextOwner(), null);
});

test('vijftig keer wisselen: er is er steeds één, en elke tekening wordt één keer opgeruimd', () => {
  let alive = 0;
  let stop;
  for (let i = 0; i < 50; i++) {
    stop = claimContext(i % 2 ? 'sluice' : 'pan', () => { alive--; });
    alive++;
    assert.equal(alive, 1);
  }
  stop();
  assert.equal(alive, 0);
});

test('de ruis is bij hetzelfde getal steeds dezelfde', () => {
  const a = rng(11); const b = rng(11);
  for (let i = 0; i < 100; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
  assert.notEqual(rng(11)(), rng(12)());
  assert.equal(vnoise(0.3, 1.7, -2.4), vnoise(0.3, 1.7, -2.4));
  assert.ok(vnoise(0.3, 1.7, -2.4) >= 0 && vnoise(0.3, 1.7, -2.4) <= 1);
});
