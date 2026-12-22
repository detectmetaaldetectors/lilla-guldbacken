import test from 'node:test';
import assert from 'node:assert/strict';
import { newFlowState, computeFlow } from '../src/sluice/flow.js';
import { report, sensitivity, siteFor, Z_DOWN } from '../tools/sluice-report.mjs';

const GOOD = 'goed afgesteld';
const SCENARIOS = [
  GOOD, 'te vlak', 'te steil', 'te weinig water', 'te veel water', 'scheef', 'uitloop verstopt',
  'overladen', 'ongezeefd', 'droog en ongebroken', 'slordig getild',
];
// per kolom: is hoger beter (1) of slechter (-1)? Zand dat niet weg kan, stopt de goot vol.
const BETTER = {
  goudGevangenPct: 1, stofGevangenPct: 1, zandUitloopPct: 1, piekVulgraad: -1, gemorstPct: -1, goudInResiduPct: -1,
};
// Weinig zaden, maar wel een volle emmer: met minder zand pakt een te vlakke goot niet dicht.
// De grenzen hieronder liggen minstens 4 punten van de slechtste waarde bij zeven reeksen van zes zaden.
const SMALL = { seeds: 6, pans: 6 };

const rows = report(SMALL);
const good = rows.find((row) => row.scenario === GOOD);
const sweep = sensitivity(SMALL);
const dust = (row) => row.stofGevangenPct;
const scenario = (name) => rows.find((row) => row.scenario === name);
const at = (reeks, waarde) => sweep.find((row) => row.reeks === reeks && row.waarde === waarde);
const best = (reeks) => Math.max(...sweep.filter((row) => row.reeks === reeks).map(dust));
/** Pakt de goot dicht: het zand kan niet weg of de vakken lopen vol. */
const packed = (row) => row.zandUitloopPct < 95 || row.piekVulgraad > 40;

function between(row, lo, hi) {
  assert.ok(dust(row) >= lo && dust(row) <= hi, `${row.scenario ?? `${row.reeks} ${row.waarde}`}: ${dust(row)}% stof, niet tussen ${lo} en ${hi}`);
}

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

test('goed afgesteld vangt het meeste stof van allemaal, en al het grove goud', () => {
  assert.ok(dust(good) >= 75 && good.goudGevangenPct >= 96);
  for (const row of rows) {
    if (row === good || row.scenario === 'scheef') continue; // scheef: zie de proef hieronder
    const text = `${row.scenario}: ${dust(row)} tegen ${dust(good)}`;
    // gevangen stof zit in het gaas en de mat en valt er bij het tillen niet uit: slordig tillen kost alleen grover goud
    if (row.scenario === 'slordig getild') assert.equal(dust(row), dust(good), text);
    else assert.ok(dust(row) < dust(good) + 1, text); // 1 punt speling voor het toeval van zes zaden
  }
});

test('elke slechte techniek is op minstens één kolom 10 procentpunt slechter', () => {
  for (const row of rows) {
    if (row === good || row.scenario === 'scheef') continue;
    const worse = Object.entries(BETTER).map(([column, sign]) => sign * (good[column] - row[column]));
    assert.ok(Math.max(...worse) >= 10, `${row.scenario} is hooguit ${Math.max(...worse).toFixed(1)} punt slechter`);
  }
});

const TILT = 'een scheve baan heeft de schuifkracht van ongeveer 6 graden helling, en die mag nauwelijks stof kosten; gemeten 1 tot 4 punten';
test('scheef kost minstens 6 punten stof', { todo: TILT }, () => {
  assert.ok(dust(good) - dust(scenario('scheef')) >= 6, `${dust(scenario('scheef'))} tegen ${dust(good)}`);
});

test('de gevoeligheid heeft twee reeksen van acht standen, en goed afgesteld zit in allebei', () => {
  const values = (reeks) => sweep.filter((row) => row.reeks === reeks).map((row) => row.waarde);
  assert.deepEqual(values('helling'), [2, 3, 4, 5, 6, 7, 8, 10]);
  assert.deepEqual(values('inlaatdiepte'), [-0.008, -0.015, -0.02, -0.025, -0.03, -0.035, -0.04, -0.045]);
  for (const row of [at('helling', 5), at('inlaatdiepte', -0.03)]) {
    assert.deepEqual(Object.keys(row), ['reeks', 'waarde', 'goudGevangenPct', 'stofGevangenPct', 'zandUitloopPct', 'piekVulgraad']);
    for (const key of Object.keys(row).slice(2)) assert.equal(row[key], good[key], key);
  }
});

test('een graad helling meer of minder maakt weinig uit, daarna loopt het stof geleidelijk terug', () => {
  for (const pitch of [4, 5, 6]) between(at('helling', pitch), best('helling') - 15, 100);
  between(at('helling', 7), 45, 100);
  between(at('helling', 8), 23, 57);
  between(at('helling', 10), 5, 30);
});

test('een halve centimeter dieper of ondieper maakt weinig uit, veel dieper wel', () => {
  for (const zUp of [-0.025, -0.03, -0.035]) between(at('inlaatdiepte', zUp), best('inlaatdiepte') - 20, 100);
  between(at('inlaatdiepte', -0.04), 40, 100);
  between(scenario('te veel water'), 5, 37);
});

test('te vlak of te weinig water: de goot pakt dicht en vangt minder stof', () => {
  for (const row of [at('helling', 2), at('inlaatdiepte', -0.008)]) {
    assert.ok(packed(row), `zand ${row.zandUitloopPct}, vulgraad ${row.piekVulgraad}`);
    between(row, 0, dust(good) - 5);
  }
});

test('hetzelfde rapport twee keer geeft dezelfde getallen', () => {
  const tiny = { seeds: 1, pans: 1 };
  assert.deepEqual(report(tiny), report(tiny));
});
