import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE } from '../src/sluice/config.js';
import { apply, createSession, serialize } from '../src/sluice/session.js';
import { makeRunner } from '../src/sluice/runner.js';
import { GOOD, startRound } from '../tools/sluice-report.mjs';

const { TICK } = SLUICE;
const { maxSteps, maxCatchUp } = SLUICE.runner;

const must = (s, command) => assert.equal(apply(s, command).ok, true, command.type);

/** Een goot waar net een schep in gegoten wordt. */
function feeding() {
  const s = startRound(GOOD, 5, 2);
  must(s, { type: 'scoop' });
  must(s, { type: 'pour', rate: 60 });
  return s;
}

test('de uitkomst hangt niet af van de beeldsnelheid', () => {
  /** Speelt 20 seconden in `fps` beelden per seconde; op hele seconden komen er opdrachten. */
  const played = (fps) => {
    const s = feeding();
    const runner = makeRunner();
    let steps = 0;
    for (let second = 0; second < 20; second++) {
      if (second === 6) { must(s, { type: 'scoop' }); must(s, { type: 'pour', rate: 90 }); }
      if (second === 12) must(s, { type: 'setRoll', roll: 3 });
      if (second === 15) must(s, { type: 'stopFeeding' });
      for (let i = 0; i < fps; i++) steps += runner.advance(s, 1 / fps).steps;
    }
    assert.equal(steps, 600, `${fps} beelden per seconde`);
    return serialize(s);
  };
  const expected = played(30);
  assert.equal(expected.ticks, 600);
  assert.deepEqual(played(60), expected);
  assert.deepEqual(played(11), expected);
});

test('na lang wegblijven haalt de goot niets in', () => {
  const s = feeding();
  const runner = makeRunner();
  const { steps } = runner.advance(s, 30);
  assert.ok(steps > 0 && steps <= maxSteps && steps * TICK <= maxCatchUp, `${steps} stappen`);
  assert.equal(s.ticks, steps);
  assert.equal(runner.advance(s, 1 / 30).steps, 1);
});

test('zonder tijd gebeurt er niets', () => {
  const s = feeding();
  const before = serialize(s);
  const runner = makeRunner();
  for (const seconds of [0, -1, NaN]) {
    const { steps, field, summary } = runner.advance(s, seconds);
    assert.deepEqual([steps, field, summary], [0, null, { captured: 0, released: 0, lost: 0, moved: false }]);
  }
  assert.deepEqual(serialize(s), before);
  assert.equal(runner.advance(s, TICK).steps, 1); // en er blijft geen schuld staan
});

test('elke beurt geeft het laatste stromingsbeeld en wat er gebeurde', () => {
  const s = feeding();
  const runner = makeRunner();
  let captured = 0;
  for (let i = 0; i < 150; i++) {
    const { field, summary } = runner.advance(s, TICK * 2);
    assert.equal(field.Q, s.flow.Q);
    assert.ok(!('field' in summary));
    captured += summary.captured;
  }
  assert.ok(captured > 0);
});

test('in een fase zonder stromend water loopt er geen tijd', () => {
  const site = { depth: 0.2, speed: 0.6, drop: 0.05 };
  const s = createSession({ id: 'stil', loc: 'adelfors', seed: 1, site });
  const { steps, field } = makeRunner().advance(s, 0.2);
  assert.deepEqual([steps, field, s.ticks], [0, null, 0]);
});
