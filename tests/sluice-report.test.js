import test from 'node:test';
import assert from 'node:assert/strict';
import { newFlowState, computeFlow } from '../src/sluice/flow.js';
import { report, siteFor, Z_DOWN } from '../tools/sluice-report.mjs';

const GOOD = 'goed afgesteld';
const SCENARIOS = [
  GOOD, 'te vlak', 'te steil', 'te weinig water', 'te veel water', 'scheef', 'uitloop verstopt',
  'overladen', 'ongezeefd', 'droog en ongebroken', 'slordig getild',
];
// per kolom: is hoger beter (1) of slechter (-1)? Zand dat niet weg kan, stopt de goot vol.
const BETTER = {
  goudGevangenPct: 1, stofGevangenPct: 1, zandUitloopPct: 1, piekVulgraad: -1, gemorstPct: -1, goudInResiduPct: -1,
};
// met een veel kleinere emmer raakt de goot bij te weinig water niet vol, en dan blijft juist veel stof liggen
const SMALL = { seeds: 10, pans: 5 };

const rows = report(SMALL);
const good = rows.find((row) => row.scenario === GOOD);

test('het rapport heeft alle elf scenario\'s', () => {
  assert.deepEqual(rows.map((row) => row.scenario), SCENARIOS);
});

test('alle percentages liggen tussen 0 en 100', () => {
  for (const row of rows) {
    for (const column of Object.keys(BETTER)) {
      assert.ok(row[column] >= 0 && row[column] <= 100, `${row.scenario}, ${column}: ${row[column]}`);
    }
    assert.ok(Number.isFinite(row.duurSeconden) && row.duurSeconden > 30, `${row.scenario}: ${row.duurSeconden} s`);
  }
});

test('de goot ligt echt onder de helling van het scenario, hoe diep de inloop ook ligt', () => {
  for (const [pitch, zUp] of [[5, -0.03], [2, -0.03], [10, -0.03], [5, -0.008], [5, -0.045]]) {
    const setup = { zUp, zDown: Z_DOWN, roll: 0, yaw: 0, divert: 0, ballast: true };
    const bed = { fill: Array(9).fill(0), outletBlock: 0, scoopBlock: 0 };
    const field = computeFlow(newFlowState(), setup, siteFor({ pitch, zUp }), bed, 1);
    assert.ok(Math.abs(field.pitch - pitch) < 1e-9, `${field.pitch} in plaats van ${pitch} graden`);
  }
});

test('goed afgesteld vangt het meeste stof van allemaal', () => {
  for (const row of rows) {
    if (row === good) continue;
    const text = `${row.scenario}: ${row.stofGevangenPct} tegen ${good.stofGevangenPct}`;
    // gevangen stof zit in het gaas en de mat en valt er bij het tillen niet uit: slordig tillen kost alleen grover goud
    if (row.scenario === 'slordig getild') assert.equal(row.stofGevangenPct, good.stofGevangenPct, text);
    else assert.ok(row.stofGevangenPct < good.stofGevangenPct, text);
  }
});

test('elke slechte techniek is op minstens één kolom 10 procentpunt slechter', () => {
  for (const row of rows) {
    if (row === good) continue;
    const worse = Object.entries(BETTER).map(([column, sign]) => sign * (good[column] - row[column]));
    assert.ok(Math.max(...worse) >= 10, `${row.scenario} is hooguit ${Math.max(...worse).toFixed(1)} punt slechter`);
  }
});

test('hetzelfde rapport twee keer geeft dezelfde getallen', () => {
  const tiny = { seeds: 1, pans: 1 };
  assert.deepEqual(report(tiny), report(tiny));
});
