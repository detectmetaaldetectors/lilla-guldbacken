import test from 'node:test';
import assert from 'node:assert/strict';
import { SLUICE } from '../src/sluice/config.js';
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
const FULL_BUCKET = SMALL.pans * Object.values(SLUICE.batch.bulk).reduce((sum, [, most]) => sum + most, 0); // korrels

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
    const { zwartZandGevangenPct: heavy, concentraatKorrels: grains } = row;
    assert.ok(heavy >= 0 && heavy <= 100, `${row.scenario}: ${heavy}% zwart zand`);
    assert.ok(grains >= 0 && grains <= FULL_BUCKET, `${row.scenario}: ${grains} korrels in het concentraat`);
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
    if (row === good) continue;
    const text = `${row.scenario}: ${dust(row)} tegen ${dust(good)}`;
    // gevangen stof zit in het gaas en de mat en valt er bij het tillen niet uit: slordig tillen kost alleen grover goud
    if (row.scenario === 'slordig getild') assert.equal(dust(row), dust(good), text);
    else assert.ok(dust(row) < dust(good) + 1, text); // 1 punt speling voor het toeval van zes zaden
  }
});

test('elke slechte techniek is op minstens één kolom 10 procentpunt slechter', () => {
  for (const row of rows) {
    if (row === good) continue;
    const worse = Object.entries(BETTER).map(([column, sign]) => sign * (good[column] - row[column]));
    assert.ok(Math.max(...worse) >= 10, `${row.scenario} is hooguit ${Math.max(...worse).toFixed(1)} punt slechter`);
  }
});

test('hoe schever, hoe meer zand er vastpakt en hoe minder stof er blijft liggen', () => {
  const [level, , two, , , five] = [0, 1, 2, 3, 4, 5].map((roll) => at('scheefstand', roll));
  between(two, dust(level) - 6, 100); // een beetje scheef maakt nog weinig uit
  between(five, dust(level) - 25, dust(level) - 5);
  assert.ok(five.piekVulgraad >= 1.3 * level.piekVulgraad && five.zandUitloopPct < 97, `vulgraad ${five.piekVulgraad}, zand ${five.zandUitloopPct}`);
  assert.ok(five.goudGevangenPct >= 94, `grof goud ${five.goudGevangenPct}`);
  for (let roll = 1; roll <= 6; roll++) {
    const [less, more] = [at('scheefstand', roll - 1), at('scheefstand', roll)];
    // bij 1 graad schuurt de diepe baan het bed iets verder uit dan waterpas, en pakt er nog niets vast
    assert.ok(more.zandUitloopPct <= less.zandUitloopPct + 1, `zand bij ${roll} graden`);
    assert.ok(dust(more) <= dust(less) + 10, `stof bij ${roll} graden`); // het zand is vloeiend, stof heeft bij zes zaden veel toeval
  }
});

test('de gevoeligheid heeft vier reeksen, en goed afgesteld zit in alle vier', () => {
  const values = (reeks) => sweep.filter((row) => row.reeks === reeks).map((row) => row.waarde);
  assert.deepEqual(values('helling'), [2, 3, 4, 5, 6, 7, 8, 10]);
  assert.deepEqual(values('inlaatdiepte'), [-0.008, -0.01, -0.012, -0.015, -0.02, -0.025, -0.03, -0.035, -0.04, -0.045]);
  assert.deepEqual(values('scheefstand'), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(values('voersnelheid'), [30, 60, 120, 250, 400, 600]);
  for (const row of [at('helling', 5), at('inlaatdiepte', -0.03), at('scheefstand', 0), at('voersnelheid', 60)]) {
    assert.deepEqual(Object.keys(row), ['reeks', 'waarde', 'goudGevangenPct', 'stofGevangenPct', 'zandUitloopPct', 'piekVulgraad', 'zwartZandGevangenPct', 'concentraatKorrels']);
    for (const key of Object.keys(row).slice(2)) assert.equal(row[key], good[key], key);
  }
  assert.equal(dust(at('scheefstand', 5)), dust(scenario('scheef')));
  assert.equal(dust(at('voersnelheid', 600)), dust(scenario('overladen')));
});

test('de percentages van de gevoeligheid liggen tussen 0 en 100, en het zand past in een emmer', () => {
  for (const row of sweep) {
    for (const key of Object.keys(row).slice(2)) {
      const most = key === 'concentraatKorrels' ? FULL_BUCKET : 100;
      assert.ok(row[key] >= 0 && row[key] <= most, `${row.reeks} ${row.waarde}, ${key}: ${row[key]}`);
    }
  }
});

test('zwart zand en een bed van zand blijven achter de riffles liggen', () => {
  // het zand hangt nauwelijks van het zaad af: de grenzen zijn de doelen zelf
  const check = (name, { heavy: [lo, hi], grains: [least, most] }) => {
    const { zwartZandGevangenPct, concentraatKorrels } = scenario(name);
    assert.ok(zwartZandGevangenPct >= lo && zwartZandGevangenPct <= hi, `${name}: ${zwartZandGevangenPct}% zwart zand, niet tussen ${lo} en ${hi}`);
    assert.ok(concentraatKorrels >= least && concentraatKorrels <= most, `${name}: ${concentraatKorrels} korrels, niet tussen ${least} en ${most}`);
  };
  const { zwartZandGevangenPct: heavy, concentraatKorrels: grains } = good;
  const packedHeavy = scenario('te vlak').zwartZandGevangenPct;
  check(GOOD, { heavy: [60, 90], grains: [250, 700] });
  for (const name of ['te vlak', 'te weinig water']) check(name, { heavy: [85, 100], grains: [3 * grains, FULL_BUCKET] });
  for (const name of ['te steil', 'te veel water']) check(name, { heavy: [0, 30], grains: [0, 150] });
  check('scheef', { heavy: [heavy, packedHeavy], grains: [1.3 * grains, FULL_BUCKET] });
  check('ongezeefd', { heavy: [50, 100], grains: [2 * grains, FULL_BUCKET] });
  // te snel voeren kost zwart zand; na het naspoelen ligt er bij hetzelfde water ongeveer hetzelfde bed
  check('overladen', { heavy: [50, 100], grains: [0.7 * grains, 1.3 * grains] });
});

test('hoe steiler, hoe minder zwart zand er blijft liggen', () => {
  const heavy = (pitch) => at('helling', pitch).zwartZandGevangenPct;
  for (const [less, more] of [[2, 3], [3, 4]]) assert.ok(heavy(more) <= heavy(less) + 1, `${more} graden: ${heavy(more)}%`);
  for (const [less, more] of [[4, 5], [5, 6], [6, 7], [7, 8], [8, 10]]) assert.ok(heavy(more) <= heavy(less) - 4, `${more} graden: ${heavy(more)}%`);
});

test('hard voeren kost stof', () => {
  // deze zes zaden geven 8,7 punten en zeven andere reeksen 9,6 of meer: krapper dan de andere grenzen
  between(at('voersnelheid', 600), 0, dust(at('voersnelheid', 60)) - 8);
});

test('te weinig water: het zand blijft liggen, de goot loopt vol en vangt veel minder stof', () => {
  const row = scenario('te weinig water');
  assert.ok(row.zandUitloopPct < 85 && row.piekVulgraad > 80, `zand ${row.zandUitloopPct}, vulgraad ${row.piekVulgraad}`);
  between(row, 0, dust(good) - 10);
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
