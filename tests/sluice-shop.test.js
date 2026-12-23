import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANS, sluicePrice } from '../src/data.js';
import { SLUICE } from '../src/sluice/config.js';

test('de goot kost evenveel als alle pannen samen', () => {
  assert.equal(sluicePrice(), Object.values(PANS).reduce((sum, pan) => sum + pan.price, 0));
  assert.equal(sluicePrice(), 8250); // met de prijzen van nu: zo valt een onbedoelde wijziging op
});

test('de tijd van een ronde staat in de instellingen', () => {
  const { setup, bucket, feedPerPan, cleanup } = SLUICE.time;
  const times = [setup, bucket, feedPerPan, cleanup];
  assert.ok(times.every((time) => time > 0));
  assert.ok(times.reduce((sum, time) => sum + time, 0) < 0.2);
});
