#!/usr/bin/env node
// Laat zien wat goede en slechte techniek met de goudwasgoot oplevert: speelt per scenario hele rondes
// en drukt af waar het goud, het stof en het zand gemiddeld terechtkomen.
//
// Gebruik: node tools/sluice-report.mjs [--seeds N] [--pans N] [--gevoeligheid]
import { pathToFileURL } from 'node:url';
import { SLUICE, BULK, BUCKET_PANS } from '../src/sluice/config.js';
import { createSession, apply, tick, placesOf, inputOf } from '../src/sluice/session.js';
import { bedState } from '../src/sluice/sediment.js';
import { COMPONENTS, SIDES } from '../src/sluice/cleanup.js';

const LOC = 'adelfors';
export const Z_DOWN = -0.008; // de uitloop net onder het beekwater
const RINSE_SECONDS = 30;
const COARSE_GOLD = ['grain', 'flake', 'picker', 'nugget'];
const DUST = ['dust'];

// zo hoort het; elk scenario verandert er één ding aan
export const GOOD = {
  pitch: 5, // helling in graden
  zUp: -0.03, roll: 0, divert: 0,
  prepare: true, // nat maken en de klei breken
  sieve: 'sieve',
  rate: 60, // korrels per seconde
  pile: 0, // hoop bij de uitloop aan het begin, als deel van een hoop die alles dichtzet
  lift: { tilt: 0, overBucket: true, seconds: 2 },
};

export const SCENARIOS = {
  'goed afgesteld': {},
  'te vlak': { pitch: 2 },
  'te steil': { pitch: 10 },
  'te weinig water': { zUp: -0.006 },
  'te veel water': { zUp: -0.045, divert: 1 },
  scheef: { roll: 5 },
  'uitloop verstopt': { pile: 0.8 },
  overladen: { rate: 600 },
  ongezeefd: { sieve: 'none' },
  'droog en ongebroken': { prepare: false },
  'slordig getild': { lift: { tilt: 25, overBucket: false, seconds: 3 } },
};

// één instelling tegelijk anders dan bij "goed afgesteld"
const SERIES = {
  helling: { key: 'pitch', values: [2, 3, 4, 5, 6, 7, 8, 10] },
  inlaatdiepte: { key: 'zUp', values: [-0.008, -0.010, -0.012, -0.015, -0.020, -0.025, -0.030, -0.035, -0.040, -0.045] },
  scheefstand: { key: 'roll', values: [0, 1, 2, 3, 4, 5, 6] },
  voersnelheid: { key: 'rate', values: [30, 60, 120, 250, 400, 600] },
};

const SERIES_COLUMNS = ['goudGevangenPct', 'stofGevangenPct', 'zandUitloopPct', 'piekVulgraad', 'zwartZandGevangenPct', 'concentraatKorrels'];

function must(session, command) {
  const result = apply(session, command);
  if (!result.ok) throw new Error(`${command.type}: ${result.reason}`);
  return result;
}

const unitsOf = (finds, types) => finds.reduce((sum, f) => sum + (!types || types.includes(f.type) ? f.count : 0), 0);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** Percentage, of null als er niets was om een deel van te nemen. */
const percent = (part, whole) => (whole > 0 ? (100 * part) / whole : null);

/** De werkplek met precies zoveel verval dat de goot met de inloop op `zUp` onder de helling `pitch` (graden) ligt. */
export function siteFor({ pitch, zUp }) {
  const drop = SLUICE.geometry.length * Math.sin((pitch * Math.PI) / 180) - zUp + Z_DOWN;
  return { depth: 0.12, speed: 0.6, drop };
}

/** Zoveel korrels liggen er aan het begin al bij de uitloop. */
const pileOf = (way) => Math.round(way.pile * SLUICE.tuning.sediment.tailingsFull);

/**
 * Een ronde tot en met het begin van het voeren. `way` mag ook een eigen `loc`, `site` en `zDown` hebben;
 * zonder eigen werkplek past het verval bij de helling.
 */
export function startRound(way, seed, pans) {
  const { loc = LOC, site = siteFor(way), zDown = Z_DOWN } = way;
  const s = createSession({ id: 'rapport', loc, seed, site });
  must(s, { type: 'place', site });
  must(s, { type: 'setHeights', zUp: way.zUp, zDown });
  must(s, { type: 'setRoll', roll: way.roll });
  must(s, { type: 'setDivert', divert: way.divert });
  must(s, { type: 'setBallast', on: true });
  must(s, { type: 'confirmSetup' });

  must(s, { type: 'collect', pans });
  if (way.prepare) {
    must(s, { type: 'wet', amount: 1 });
    for (let i = 0; i < SLUICE.batch.breakTimes; i++) must(s, { type: 'breakClay' });
  }
  must(s, { type: 'classify', sieve: way.sieve });

  // De enige ingreep buiten de opdrachten om: een hoop zand die er van eerder werk al lag.
  s.bed.tailings.light += pileOf(way);
  must(s, { type: 'startFeeding' });
  return s;
}

/** Speelt één hele ronde en geeft de kolommen van het rapport. */
export function playRound(way, seed, pans) {
  const s = startRound(way, seed, pans);
  const { light: sandFed, heavy: heavyFed } = s.batch.bulk;

  let peakFill = 0;
  const step = () => {
    tick(s);
    peakFill = Math.max(peakFill, mean(bedState(s.bed).fill));
  };
  while (apply(s, { type: 'scoop' }).ok) { // tot de emmer leeg is
    must(s, { type: 'pour', rate: way.rate });
    while (s.scoop) step();
  }
  must(s, { type: 'stopFeeding' });
  for (let i = 0; i < Math.round(RINSE_SECONDS / SLUICE.TICK); i++) step();
  const sandOut = s.bed.tailings.light + s.bed.tailingsCleared.light - pileOf(way);

  must(s, { type: 'beginLift' });
  const { tilt, overBucket, seconds } = way.lift;
  for (let i = 0; i < seconds; i++) must(s, { type: 'lift', tilt, roll: 0, overBucket, dt: 1 });
  must(s, { type: 'endLift' });
  for (const component of COMPONENTS) for (const side of SIDES) must(s, { type: 'rinse', component, side });
  if (s.rejects.finds.length > 0) must(s, { type: 'takeRejects' });
  must(s, { type: 'finishCleanup', id: 'concentraat' });
  const { concentrate } = must(s, { type: 'takeConcentrate' }).events[0];

  const input = inputOf(s);
  const { spilled, residue } = placesOf(s);
  const gold = [...COARSE_GOLD, ...DUST];
  return {
    goudGevangenPct: percent(unitsOf(concentrate.finds, COARSE_GOLD), unitsOf(input, COARSE_GOLD)),
    stofGevangenPct: percent(unitsOf(concentrate.finds, DUST), unitsOf(input, DUST)),
    zandUitloopPct: percent(sandOut, sandFed),
    piekVulgraad: 100 * peakFill,
    zwartZandGevangenPct: percent(concentrate.bulk.heavy, heavyFed),
    concentraatKorrels: BULK.reduce((sum, key) => sum + concentrate.bulk[key], 0),
    gemorstPct: percent(unitsOf(spilled), unitsOf(input)),
    goudInResiduPct: percent(unitsOf(residue, gold), unitsOf(input, gold)),
    duurSeconden: s.ticks * SLUICE.TICK, // de tijd loopt hier alleen bij het voeren en naspoelen
  };
}

/** Gemiddelde op één decimaal. Een emmer zonder grof goud telt voor die kolom niet mee. */
function average(values) {
  const known = values.filter((value) => value !== null);
  return known.length > 0 ? Math.round(mean(known) * 10) / 10 : 0;
}

/** De gemiddelde kolommen over `seeds` emmers van `pans` pannen, met de zaden vanaf `firstSeed`. */
function playRounds(change, { seeds, pans, firstSeed }) {
  const way = { ...GOOD, ...change };
  const rounds = Array.from({ length: seeds }, (_, i) => playRound(way, firstSeed + i, pans));
  return Object.fromEntries(Object.keys(rounds[0]).map((key) => [key, average(rounds.map((round) => round[key]))]));
}

/** Per scenario één rij met gemiddelden; elk scenario krijgt dezelfde emmers. */
export function report({ seeds = 40, pans = BUCKET_PANS, firstSeed = 1 } = {}) {
  return Object.entries(SCENARIOS).map(([scenario, change]) => ({ scenario, ...playRounds(change, { seeds, pans, firstSeed }) }));
}

/**
 * Hoe de vangst verandert als er steeds maar één instelling anders is: de helling of scheefstand (graden), de diepte
 * van de inloop (m) of de voersnelheid (korrels per seconde).
 */
export function sensitivity({ seeds = 20, pans = BUCKET_PANS, firstSeed = 1 } = {}) {
  return Object.entries(SERIES).flatMap(([reeks, { key, values }]) => values.map((waarde) => {
    const row = playRounds({ [key]: waarde }, { seeds, pans, firstSeed });
    return { reeks, waarde, ...Object.fromEntries(SERIES_COLUMNS.map((column) => [column, row[column]])) };
  }));
}

const cell = (key, value) => (key === 'waarde' || typeof value === 'string' ? String(value) : value.toFixed(1));

/** De rijen als tekst, met rechte kolommen. */
function asTable(rows) {
  const keys = Object.keys(rows[0]);
  const lines = [keys, ...rows.map((row) => keys.map((key) => cell(key, row[key])))];
  const widths = keys.map((_, k) => Math.max(...lines.map((line) => line[k].length)));
  return lines.map((line) => line.map((text, k) => (k === 0 ? text.padEnd(widths[k]) : text.padStart(widths[k]))).join('  ')).join('\n');
}

const USAGE = `Gebruik: node tools/sluice-report.mjs [--seeds N] [--pans 1-${BUCKET_PANS}] [--gevoeligheid]`;

function readOptions(args) {
  const most = { seeds: Infinity, pans: BUCKET_PANS };
  const options = {};
  let withSeries = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--gevoeligheid') { withSeries = true; continue; }
    const key = args[i].replace(/^--/, '');
    const value = Number(args[i + 1]);
    if (!args[i].startsWith('--') || !Object.hasOwn(most, key) || !Number.isInteger(value) || value < 1 || value > most[key]) throw new Error(USAGE);
    options[key] = value;
    i++;
  }
  return { options, withSeries };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { options, withSeries } = readOptions(process.argv.slice(2));
    console.log(asTable(report(options)));
    if (withSeries) console.log(`\n${asTable(sensitivity(options))}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
