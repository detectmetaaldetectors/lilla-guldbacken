// De sessie bij de goudwasgoot: één gewoon object dat alles bezit. Alleen opdrachten (`apply`) en vaste
// tijdstappen (`tick`) veranderen het, zodat opslaan en verder spelen precies hetzelfde geeft als doorspelen.
import { LOCATIONS } from '../data.js';
import { SLUICE, BULK, BUCKET_PANS } from './config.js';
import { makeRng, seedFrom } from './rng.js';
import { SIEVES, createRawBatch, wetBatch, breakClay, classify } from './batch.js';
import { addCounts, assertConserved } from './ledger.js';
import { newFlowState, computeFlow, driftRisk } from './flow.js';
import { newBed, bedState, feed, stepSediment, clearOutlet } from './sediment.js';
import {
  COMPONENTS, SIDES, SPILLING, newCleanup, startLift, liftStep, endLift, rinse, takeRejects, finishCleanup, takeConcentrate, hasLeftovers, returnResidue,
} from './cleanup.js';

export const PHASES = ['idle', 'placing', 'adjusting', 'preparing', 'feeding', 'rinsing', 'lifting', 'cleanup', 'concentrateReady'];

const VERSION = 1;
const FLOWING = ['adjusting', 'feeding', 'rinsing']; // hier stroomt het water en loopt de tijd
const SCOOP_GRAINS = 250;
const TX_KEEP = 64;
const TX_LENGTH = 100; // langere kenmerken en namen worden geweigerd, zodat het opslaan klein blijft
const DRIFT = { rate: 0.2, roll: 0.5, yaw: 1 }; // keer per seconde bij het grootste risico, en graden per keer

// kleinste en grootste waarde
const SITE = { depth: [0, 0.5], speed: [0, 3], drop: [0, 0.3] };
const SETUP = {
  zUp: [-0.15, 0.10], zDown: [-0.15, 0.10],
  roll: [-SLUICE.setup.rollMax, SLUICE.setup.rollMax], yaw: [0, SLUICE.setup.yawMax], divert: [0, 1],
};
const POUR_RATE = [0, 600];
const LIFT_ANGLE = [-90, 90];
const LIFT_TIME = 1; // hooguit zoveel seconden per opdracht

// grenzen voor opgeslagen gegevens: ruim boven wat spelen kan opleveren, zodat een kapot of
// aangepast bestand de goot nooit eindeloos kan laten rekenen
const SAVED_MAX = {
  Q: 0.2, // m³/s; de wildste beek met een golf erbij geeft minder dan 0,07
  pond: SLUICE.tuning.flow.pondMax * 1.01,
  count: 1e9, // korrels, vondsten, stappen (een jaar lang) en opdrachten
  rows: 20000, // vondsten in één lijst; een volle emmer heeft er hooguit 60
  bucket: BUCKET_PANS * BULK.reduce((sum, key) => sum + SLUICE.batch.bulk[key][1], 0), // korrels in een volle emmer
};

const clamp = (value, [lo, hi]) => Math.min(hi, Math.max(lo, value));
const within = (value, [lo, hi]) => Number.isFinite(value) && value >= lo && value <= hi;
const isWhole = (value, most) => Number.isInteger(value) && value >= 0 && value <= most;
const isSeed = (value) => isWhole(value, 0xffffffff);
const isTx = (value) => typeof value === 'string' && value.length > 0 && value.length <= TX_LENGTH;
const isSite = (site) => Object.entries(SITE).every(([key, range]) => within(site?.[key], range)) && site.depth > 0;
const pickSite = ({ depth, speed, drop }) => ({ depth: depth + 0, speed: speed + 0, drop: drop + 0 });
/** Hoogte van de bodem van de beek; het beekwater staat op 0. Geen kant van de goot kan daaronder liggen. */
const bedLevel = (site) => -site.depth;
const grainsOf = (grains) => BULK.reduce((sum, key) => sum + (grains[key] ?? 0), 0);

const noPour = () => ({ rate: 0, submerged: false, carry: 0 });
/** Waarom de emmer niet (meer) klaargemaakt kan worden, of niets als het wel kan. */
function notPreparable({ batch }) {
  if (!batch) return 'De emmer is leeg.';
  return grainsOf(batch.bulk) < grainsOf(batch.full) ? 'Uit deze emmer is al geschept.' : undefined;
}
const bucketEmpty = (session) => !session.batch || grainsOf(session.batch.bulk) === 0;

/** Zo begint een goot: nog boven water. */
export const START_SETUP = Object.freeze({ zUp: 0.02, zDown: 0.02, roll: 0, yaw: 0, divert: 0, ballast: false });

/** Is dit een stand die een goot kan hebben? Over de draaiing gaat het niet: die geeft de stroming, niet de speler. */
export const isSetup = (setup) => ['zUp', 'zDown', 'roll', 'divert'].every((key) => within(setup?.[key], SETUP[key])) && typeof setup.ballast === 'boolean';

/** De opdrachten die een goot in deze stand zetten, recht in de stroming. Wat ergens niet kan, wordt gewoon geweigerd. */
export const setupCommands = ({ zUp, zDown, roll, divert, ballast }) => [
  { type: 'setHeights', zUp, zDown }, { type: 'setRoll', roll }, { type: 'setYaw', yaw: 0 }, { type: 'setDivert', divert }, { type: 'setBallast', on: ballast },
];

/** Een nieuwe sessie op een plek uit LOCATIONS. `seed` is een geheel getal van 0 tot 2^32. */
export function createSession({ id, loc, seed, site }) {
  if (typeof id !== 'string') throw new Error('Een sessie heeft een naam nodig');
  if (!Object.hasOwn(LOCATIONS, loc)) throw new Error(`Onbekende plek: ${loc}`);
  if (!isSeed(seed)) throw new Error(`Ongeldig zaad: ${seed}`);
  if (site !== undefined && !isSite(site)) throw new Error('Ongeldige werkplek');
  return {
    version: VERSION,
    id,
    loc,
    seed,
    phase: 'placing',
    site: site ? pickSite(site) : null,
    setup: { ...START_SETUP },
    flow: newFlowState(),
    batches: 0, // zoveel emmers zijn er gevuld
    lastFindId: 0,
    input: {}, // wat er per soort in de emmers zat
    batch: null, // de emmer; `full` is wat erin zat voor de eerste schep, `bulk` wat er nog in zit
    rejects: { gravel: 0, finds: [] }, // zeefbak
    scoop: null, // { full, bulk, count, finds }: `count` vondsten bij het scheppen, `finds` wat er nog in zit
    pour: noPour(),
    bed: newBed(),
    parcels: [], // de vondsten die nu in de goot liggen of onderweg zijn
    lost: { parcels: 0, tailings: {} }, // de uitloop in: aantal pakketjes, en het aantal vondsten per soort
    ...newCleanup(),
    rng: seed, // toestand van de generator
    ticks: 0,
    seq: 0, // aantal uitgevoerde opdrachten
    txDone: [],
  };
}

// ---- boekhouding ----

const asList = (counts) => Object.entries(counts).map(([type, count]) => ({ type, count }));

/** Waar elke vondst nu is, in de vorm die `assertConserved` wil. */
export function placesOf(session) {
  const inBox = (where) => session.parcels.filter((p) => p.where === where);
  return {
    bucket: [...(session.batch?.finds ?? []), ...(session.scoop?.finds ?? [])],
    transit: inBox('transit'),
    pockets: inBox('pocket'),
    rejects: session.rejects.finds,
    catchBucket: session.catchBucket.finds,
    concentrate: [...(session.concentrate?.finds ?? []), ...asList(session.taken.finds)],
    tailings: asList(session.lost.tailings),
    spilled: asList(session.spilled.finds),
    residue: COMPONENTS.flatMap((component) => session.parts[component].finds),
  };
}

/** Wat er in de emmers zat toen ze gevuld werden, opgeteld per soort. */
export function inputOf(session) {
  return asList(session.input);
}

// ---- scheppen en gieten ----

/**
 * Haalt n korrels uit `store` ({ full, bulk }), korrel voor korrel uit de soort die het verst achterloopt op
 * zijn aandeel in het geheel. Zo blijft het mengsel gelijk en gaat alles precies op.
 */
function takeGrains(store, n) {
  const { full, bulk } = store;
  const size = grainsOf(full);
  const taken = Object.fromEntries(BULK.map((key) => [key, 0]));
  let out = size - grainsOf(bulk);
  for (let i = 0; i < n; i++) {
    out++;
    let best = null;
    let most = -Infinity;
    for (const key of BULK) {
      const behind = full[key] * out - (full[key] - bulk[key]) * size;
      if (bulk[key] > 0 && behind > most) { best = key; most = behind; }
    }
    bulk[best]--;
    taken[best]++;
  }
  return taken;
}

/** Deel van de emmer dat al geschept is. */
const scoopedShare = ({ full, bulk }) => 1 - grainsOf(bulk) / grainsOf(full);

/** Zoveel vondsten horen nog in de schep: ze gaan er gelijk verdeeld over de inhoud uit. */
function findsDue({ full, bulk, count }) {
  const size = grainsOf(full);
  const poured = size - grainsOf(bulk);
  return count - Math.floor((2 * count * poured + size) / (2 * size));
}

/** Giet één stap lang uit de schep in de inloop. */
function pourStep(session) {
  const { scoop, pour } = session;
  if (!(pour.rate > 0)) return;
  const amount = pour.carry + pour.rate * SLUICE.TICK;
  const whole = Math.floor(amount);
  pour.carry = amount - whole;
  const grains = takeGrains(scoop, Math.min(whole, grainsOf(scoop.bulk)));
  const leaving = scoop.finds.splice(0, scoop.finds.length - findsDue(scoop));
  // `order` is de plek in de emmer en telt in de goot niet meer
  const finds = leaving.map(({ id, type, count, inClay, oversize }) => ({ id, type, count, inClay, oversize }));
  feed(session.bed, session.parcels, { ...grains, finds });
  if (grainsOf(scoop.bulk) === 0) {
    session.scoop = null;
    session.pour = noPour();
  }
}

// ---- opdrachten ----

/** Zet waarden van de opstelling, als ze allemaal binnen hun bereik liggen. */
function changeSetup(session, command, keys) {
  if (!keys.every((key) => within(command[key], SETUP[key]))) return 'Die stand kan niet.';
  for (const key of keys) session.setup[key] = command[key] + 0; // + 0 maakt van -0 een gewone 0
}

const ADJUSTABLE = FLOWING;
const PREPARABLE = ['preparing', 'feeding', 'rinsing']; // een volgende emmer mag ook tijdens het werk

// per opdracht: in welke fasen hij mag, en wat hij doet. `run` geeft een reden (tekst) terug als het niet kan
// en verandert dan niets. Een object dat hij teruggeeft, komt bij de uitkomst.
const COMMANDS = {
  place: {
    phases: ['idle', 'placing', 'adjusting'],
    run(session, { site }) {
      if (!isSite(site)) return 'Op deze plek kan de goot niet staan.';
      // In deze fasen is er deze ronde nog niets gevoerd: wat er in de goot ligt is een restant en verhuist mee.
      // De hoop bij de uitloop blijft op de oude plek achter.
      clearOutlet(session.bed);
      session.site = pickSite(site);
      // De enige opdracht die zelf een waarde bijstelt: waar de beek ondieper is, komt de goot op de bodem te liggen.
      for (const key of ['zUp', 'zDown']) session.setup[key] = Math.max(session.setup[key], bedLevel(site));
      session.flow = newFlowState();
      returnResidue(session);
      session.phase = 'adjusting';
    },
  },
  setHeights: {
    phases: ADJUSTABLE,
    run(session, command) {
      const tooDeep = (height) => Number.isFinite(height) && height < bedLevel(session.site);
      if (tooDeep(command.zUp) || tooDeep(command.zDown)) return 'Zo diep is de beek hier niet.';
      return changeSetup(session, command, ['zUp', 'zDown']);
    },
  },
  setRoll: { phases: ADJUSTABLE, run: (session, command) => changeSetup(session, command, ['roll']) },
  setYaw: { phases: ADJUSTABLE, run: (session, command) => changeSetup(session, command, ['yaw']) },
  setDivert: { phases: ADJUSTABLE, run: (session, command) => changeSetup(session, command, ['divert']) },
  setBallast: {
    phases: ADJUSTABLE,
    run(session, { on }) {
      if (typeof on !== 'boolean') return 'Ballast ligt er wel of niet.';
      session.setup.ballast = on;
    },
  },
  confirmSetup: {
    phases: ['adjusting'],
    run(session) {
      if (session.setup.zUp >= 0) return 'De inloop ligt boven het water.';
      session.phase = 'preparing';
    },
  },
  collect: {
    phases: PREPARABLE,
    run(session, { pans }) {
      if (!Number.isInteger(pans) || pans < 1 || pans > BUCKET_PANS) return `Een emmer is 1 tot ${BUCKET_PANS} pannen grind.`;
      if (!bucketEmpty(session) || session.scoop) return 'Er is nog grind over.';
      const number = session.batches + 1;
      const batch = createRawBatch({ id: `${session.id}-${number}`, loc: session.loc, seed: seedFrom(`${session.seed}:${number}`), pans });
      for (const find of batch.finds) find.id += session.lastFindId; // elk nummer komt maar één keer voor
      addCounts(session.input, batch.finds);
      session.lastFindId += batch.finds.length;
      session.batches = number;
      session.batch = { ...batch, full: { ...batch.bulk } };
    },
  },
  wet: {
    phases: PREPARABLE,
    run(session, { amount }) {
      const reason = notPreparable(session);
      if (reason) return reason;
      if (!within(amount, [0, 1])) return 'Zoveel water kan niet.';
      wetBatch(session.batch, amount);
    },
  },
  breakClay: {
    phases: PREPARABLE,
    run(session) {
      const reason = notPreparable(session);
      if (reason) return reason;
      if (session.batch.moisture < SLUICE.batch.wetForBreaking) return 'De klei is nog te droog om te breken.';
      const rng = makeRng(session.rng);
      breakClay(session.batch, rng);
      session.rng = rng.state;
    },
  },
  classify: {
    phases: PREPARABLE,
    run(session, { sieve }) {
      const reason = notPreparable(session);
      if (reason) return reason;
      if (!SIEVES.includes(sieve)) return 'Die zeef is er niet.';
      const { rejects } = classify(session.batch, sieve);
      session.rejects.gravel += rejects.gravel;
      session.rejects.finds.push(...rejects.finds);
      session.batch.full = { ...session.batch.bulk };
    },
  },
  startFeeding: {
    phases: ['preparing'],
    run(session) {
      // van de vorige keer kan er nog grind in de schep zitten
      if (bucketEmpty(session) && !session.scoop) return 'De emmer is leeg.';
      session.phase = 'feeding';
    },
  },
  scoop: {
    phases: ['feeding'],
    run(session) {
      if (session.scoop) return 'Er zit nog grind in de schep.';
      if (bucketEmpty(session)) return 'De emmer is leeg.';
      const { batch } = session;
      const full = takeGrains(batch, Math.min(SCOOP_GRAINS, grainsOf(batch.bulk)));
      const share = scoopedShare(batch);
      const finds = batch.finds.filter((f) => f.order < share).sort((a, b) => a.order - b.order || a.id - b.id);
      batch.finds = batch.finds.filter((f) => f.order >= share);
      session.scoop = { full, bulk: { ...full }, count: finds.length, finds };
    },
  },
  pour: {
    phases: ['feeding'],
    run(session, { rate, submerged = false }) {
      if (!within(rate, POUR_RATE) || typeof submerged !== 'boolean') return 'Zo kun je niet gieten.';
      if (rate > 0 && !session.scoop) return 'De schep is leeg.';
      session.pour.rate = rate + 0;
      session.pour.submerged = rate > 0 && submerged;
    },
  },
  stopFeeding: {
    phases: ['feeding'],
    run(session) {
      if (session.pour.rate > 0) return 'Je bent nog aan het gieten.';
      session.phase = 'rinsing';
    },
  },
  resumeFeeding: { phases: ['rinsing'], run(session) { session.phase = 'feeding'; } },
  clearOutlet: { phases: ['feeding', 'rinsing'], run(session) { clearOutlet(session.bed); } },
  beginLift: {
    // voor het voeren kan er nog een restant in de goot liggen; een emmer die al klaarstaat blijft staan
    phases: ['adjusting', 'preparing', 'rinsing'],
    run(session) {
      startLift(session);
      session.flow = newFlowState();
    },
  },
  lift: {
    phases: ['lifting'],
    run(session, { tilt, roll, overBucket, dt }) {
      if (!within(tilt, LIFT_ANGLE) || !within(roll, LIFT_ANGLE) || typeof overBucket !== 'boolean') return 'Zo kun je de goot niet houden.';
      if (!within(dt, [0, LIFT_TIME]) || dt === 0) return 'Zo lang kan een tilstap niet duren.';
      liftStep(session, { tilt, roll, overBucket, dt });
    },
  },
  endLift: { phases: ['lifting'], run(session) { endLift(session); } },
  resumeCleanup: {
    phases: ['idle'],
    run(session) {
      if (!hasLeftovers(session)) return 'Er ligt niets meer om op te ruimen.';
      session.phase = 'cleanup'; // kanten die al gespoeld zijn, blijven gespoeld
    },
  },
  rinse: {
    phases: ['cleanup'],
    run(session, { component, side }) {
      if (!COMPONENTS.includes(component) || !SIDES.includes(side)) return 'Dat onderdeel is er niet.';
      return rinse(session, component, side);
    },
  },
  takeRejects: {
    phases: ['cleanup', 'concentrateReady'],
    run(session) {
      if (session.rejects.finds.length === 0) return 'Er liggen geen vondsten in de zeefbak.';
      takeRejects(session);
    },
  },
  finishCleanup: {
    phases: ['cleanup'],
    run(session, { id }) {
      if (!isTx(id)) return 'Het concentraat heeft een naam nodig.';
      finishCleanup(session, { id });
    },
  },
  takeConcentrate: {
    phases: ['concentrateReady'],
    run: (session) => ({ events: [{ type: 'concentrate', concentrate: takeConcentrate(session) }] }),
  },
};

/**
 * Voert een opdracht uit: { ok: true, events } of { ok: false, reason, events }. Een geweigerde opdracht verandert
 * niets. Een `tx` die al verwerkt is, geeft { ok: true, repeated: true, events } en verandert ook niets.
 * `takeConcentrate` geeft het concentraat mee in `events`; `rinse` meldt `already: true` bij een kant die al gespoeld is.
 */
export function apply(session, command) {
  const refuse = (reason) => ({ ok: false, reason, events: [] });
  const type = command?.type;
  if (typeof type !== 'string' || !Object.hasOwn(COMMANDS, type)) return refuse('Onbekende opdracht.');
  const { tx } = command;
  if (tx !== undefined && !isTx(tx)) return refuse('Ongeldig kenmerk bij de opdracht.');
  if (session.txDone.includes(tx)) return { ok: true, repeated: true, events: [] };
  const { phases, run } = COMMANDS[type];
  if (!phases.includes(session.phase)) return refuse('Dat kan nu niet.');
  const { phase } = session;
  const outcome = run(session, command);
  if (typeof outcome === 'string') return refuse(outcome);
  session.seq++;
  if (tx !== undefined) session.txDone = [...session.txDone, tx].slice(-TX_KEEP);
  // gaat er hier iets mis, dan is dat een fout in het programma en niet in de opdracht
  if (session.phase !== phase) assertConserved(inputOf(session), placesOf(session));
  return { ok: true, events: [], ...outcome };
}

// ---- tijd ----

/** Zonder ballast kan de goot een beetje verschuiven. Trekt alleen als er risico is. */
function drift(session, field, rng) {
  const { setup } = session;
  const risk = driftRisk(field, setup);
  if (!(risk > 0) || rng.next() >= 1 - Math.exp(-risk * DRIFT.rate * SLUICE.TICK)) return;
  const sign = rng.next() < 0.5 ? -1 : 1;
  setup.roll = clamp(setup.roll + sign * DRIFT.roll, SETUP.roll);
  setup.yaw = clamp(setup.yaw + sign * DRIFT.yaw, SETUP.yaw);
}

/** Vondsten die de uitloop in gingen, zijn alleen nog een telling: zo groeit het opslaan niet eindeloos. */
function tallyLost(session) {
  const gone = session.parcels.filter((p) => p.where === 'tailings');
  addCounts(session.lost.tailings, gone);
  session.lost.parcels += gone.length;
  session.parcels = session.parcels.filter((p) => p.where !== 'tailings');
}

/** Wat de stroming van de goot moet weten: het bed, en of er een schep in de weg zit. */
function obstacles({ bed, pour }) {
  return { ...bedState(bed), scoopBlock: pour.rate > 0 && pour.submerged ? 1 : 0 };
}

/**
 * Laat de tijd `steps` vaste stappen lopen. Doet niets in een fase zonder stromend water.
 * Geeft hoeveel pakketjes er gevangen, losgeraakt en verloren zijn, en of er een korrel of vondst van zijn
 * plaats kwam. Wat onderweg stil bleef liggen telt daarvoor niet mee. `field` is het stromingsbeeld van de laatste
 * stap, of null als er geen stap was; het hoort niet bij de sessie en wordt niet opgeslagen.
 */
export function tick(session, steps = 1) {
  const summary = { captured: 0, released: 0, lost: 0, moved: false, field: null };
  if (!FLOWING.includes(session.phase)) return summary;
  const rng = makeRng(session.rng);
  for (let i = 0; i < steps; i++) {
    const field = computeFlow(session.flow, session.setup, session.site, obstacles(session), SLUICE.TICK);
    drift(session, field, rng);
    pourStep(session);
    const events = stepSediment(session.bed, session.parcels, field, rng, SLUICE.TICK);
    for (const key of ['captured', 'released', 'lost']) summary[key] += events[key].length;
    summary.moved ||= events.moved;
    if (events.lost.length > 0) tallyLost(session);
    session.ticks++;
    summary.field = field;
  }
  session.rng = rng.state;
  return summary;
}

/**
 * Het stromingsbeeld bij de opstelling van nu, zonder dat er tijd loopt: het debiet blijft wat het was.
 * Geeft null zolang de goot nog nergens staat.
 */
export function peekFlow(session) {
  return session.site && computeFlow(session.flow, session.setup, session.site, obstacles(session), 0);
}

// ---- opslaan en herstellen ----
// Vondsten worden als korte rijtjes bewaard: er kunnen er honderden zijn.
//   emmer, schep en zeefbak: [nummer, soort, aantal, inKlei, order]
//   goot: [nummer, soort, aantal, inKlei, cel] onderweg, met het vak erbij als het gevangen is
//   onderdelen, opvangemmer en concentraat: [nummer, soort, aantal]

const copy = (data) => JSON.parse(JSON.stringify(data));
const packHead = ({ id, type, count, inClay }) => [id, type, count, inClay ? 1 : 0];
const packLoose = (find) => [...packHead(find), find.order];
const packStore = (store) => ({ ...store, finds: store.finds.map(({ id, type, count }) => [id, type, count]) });
const packParcel = (p) => [...packHead(p), p.cell, ...(p.where === 'pocket' ? [p.pocket] : [])];

/** De sessie als gewoon object, geschikt voor JSON en los van de sessie zelf. */
export function serialize(session) {
  const { batch, scoop, rejects, parcels, parts, catchBucket, concentrate } = session;
  return copy({
    ...session,
    batch: batch && { ...batch, finds: batch.finds.map(packLoose) },
    rejects: { ...rejects, finds: rejects.finds.map(packLoose) },
    scoop: scoop && { ...scoop, finds: scoop.finds.map(packLoose) },
    parcels: parcels.map(packParcel),
    parts: Object.fromEntries(COMPONENTS.map((component) => [component, packStore(parts[component])])),
    catchBucket: packStore(catchBucket),
    concentrate: concentrate && packStore(concentrate),
  });
}

function need(condition) {
  if (!condition) throw new Error('Ongeldige opgeslagen sessie');
}

/** Een object met precies deze velden, elk goedgekeurd door zijn eigen controle. */
function needShape(data, checks) {
  need(data !== null && typeof data === 'object' && !Array.isArray(data));
  const keys = Object.keys(checks);
  need(Object.keys(data).length === keys.length && keys.every((key) => Object.hasOwn(data, key)));
  for (const key of keys) need(checks[key](data[key]));
}

const shape = (checks) => (data) => { needShape(data, checks); return true; };
const listOf = (length, check) => (data) => Array.isArray(data) && data.length === length && data.every((item) => check(item));
const range = (limits) => (value) => within(value, limits);
const ranges = (table) => Object.fromEntries(Object.entries(table).map(([key, limits]) => [key, range(limits)]));
const every = (keys, check) => Object.fromEntries(keys.map((key) => [key, check]));
const isCount = (value) => isWhole(value, SAVED_MAX.count);
const isText = (value) => typeof value === 'string';
const isFlag = (value) => typeof value === 'boolean';
const isRest = (value) => within(value, [0, 1]) && value < 1;
const isLoc = (value) => isText(value) && Object.hasOwn(LOCATIONS, value);
const isFindType = (value) => isText(value) && Object.hasOwn(SLUICE.finds, value);
/** Een telling per soort: { soort: aantal }. */
const isTally = (value) => shape(every(Object.keys(value), isCount))(value) && Object.keys(value).every(isFindType);
const later = () => true; // wordt hieronder apart nagekeken

const IN_POCKET = ['light', 'heavy', 'gravel'];
const grains = shape(every(BULK, isCount));
const { cells: CELLS, lanes: LANES } = SLUICE.geometry;
const POCKETS = SLUICE.pockets;
const isStore = shape({ bulk: grains, finds: later });
const isSides = (value) => Array.isArray(value) && value.every((side) => SIDES.includes(side)) && new Set(value).size === value.length;

const SAVED = {
  version: (value) => value === VERSION,
  id: isText,
  loc: isLoc,
  seed: isSeed,
  phase: (value) => PHASES.includes(value),
  site: later,
  setup: shape({ ...ranges(SETUP), ballast: isFlag }),
  flow: shape({ Q: range([0, SAVED_MAX.Q]), pond: range([0, SAVED_MAX.pond]) }),
  batches: isCount,
  lastFindId: isCount,
  input: isTally,
  batch: later,
  rejects: shape({ gravel: isCount, finds: later }),
  scoop: later,
  pour: shape({ rate: range(POUR_RATE), submerged: isFlag, carry: isRest }),
  bed: shape({
    cells: listOf(CELLS, grains),
    rest: listOf(CELLS, shape(every(BULK, isRest))),
    restCaught: listOf(CELLS, shape(every(IN_POCKET, isRest))),
    pockets: listOf(POCKETS.count, shape({ ...every(IN_POCKET, isCount), finds: Array.isArray })),
    restReleased: listOf(POCKETS.count, shape(every(IN_POCKET, isRest))),
    tailings: grains,
    tailingsCleared: grains,
  }),
  parcels: later,
  lost: shape({ parcels: isCount, tailings: isTally }),
  parts: shape(every(COMPONENTS, isStore)),
  rinsed: shape(every(COMPONENTS, isSides)),
  spillRest: shape(every(SPILLING, shape(every([...BULK, 'finds'], isRest)))),
  catchBucket: isStore,
  spilled: shape({ bulk: grains, parcels: isCount, finds: isTally }),
  concentrate: later,
  taken: shape({ parcels: isCount, finds: isTally }),
  rng: isSeed,
  ticks: isCount,
  seq: isCount,
  txDone: (value) => Array.isArray(value) && value.length <= TX_KEEP && value.every(isTx),
};
const SAVED_BATCH = {
  id: isText, loc: isLoc, seed: isSeed,
  pans: (value) => Number.isInteger(value) && value >= 1 && value <= BUCKET_PANS,
  moisture: range([0, 1]), broken: range([0, 1]), classified: isFlag,
  bulk: grains, full: grains, finds: later,
};

const SAVED_CONCENTRATE = {
  id: isTx, loc: isLoc, sessionId: isText, bulk: grains, finds: later, status: (value) => value === 'ready',
};

function unpackFind([id, type, count]) {
  need(isCount(id) && id > 0 && isFindType(type) && isCount(count) && count > 0);
  return { id, type, count };
}

function unpackHead(row) {
  const find = unpackFind(row);
  need(row[3] === 0 || row[3] === 1);
  return { ...find, inClay: row[3] === 1, oversize: Boolean(SLUICE.finds[find.type].oversize) };
}

function unpackPlain(row) {
  need(Array.isArray(row) && row.length === 3);
  return unpackFind(row);
}

function unpackLoose(row) {
  need(Array.isArray(row) && row.length === 5 && isRest(row[4]));
  return { ...unpackHead(row), order: row[4] };
}

function unpackParcel(row) {
  need(Array.isArray(row) && (row.length === 5 || row.length === 6));
  const caught = row.length === 6;
  const cell = row[4];
  const pocket = caught ? row[5] : -1;
  need(isCount(cell) && cell < CELLS);
  need(!caught || (isCount(pocket) && pocket < POCKETS.count));
  const head = unpackHead(row);
  return { ...head, where: caught ? 'pocket' : 'transit', cell, pocket, band: head.id % LANES };
}

function unpackList(rows, unpack) {
  need(Array.isArray(rows) && rows.length <= SAVED_MAX.rows);
  return rows.map((row) => unpack(row));
}

const unpackStore = (data) => ({ ...data, finds: unpackList(data.finds, unpackPlain) });

function unpackConcentrate(data) {
  if (data === null) return null;
  needShape(data, SAVED_CONCENTRATE);
  return unpackStore(data);
}

/** Controleert { full, bulk }: er zat iets in en er kan niet meer in zitten dan toen. */
function needStore({ full, bulk }) {
  need(grainsOf(full) > 0 && BULK.every((key) => bulk[key] <= full[key]));
}

function unpackBatch(data) {
  if (data === null) return null;
  needShape(data, SAVED_BATCH);
  needStore(data);
  need(grainsOf(data.full) <= SAVED_MAX.bucket);
  const batch = { ...data, finds: unpackList(data.finds, unpackLoose) };
  need(batch.finds.every((f) => f.order >= scoopedShare(batch)));
  return batch;
}

function unpackScoop(data) {
  if (data === null) return null;
  needShape(data, { full: grains, bulk: grains, count: isCount, finds: later });
  needStore(data);
  need(grainsOf(data.full) <= SCOOP_GRAINS && grainsOf(data.bulk) > 0);
  const scoop = { ...data, finds: unpackList(data.finds, unpackLoose) };
  need(scoop.finds.length === findsDue(scoop));
  return scoop;
}

const isEmpty = ({ bulk, finds }) => grainsOf(bulk) === 0 && finds.length === 0;

/** Ligt bij het opruimen alles waar het in deze fase kan liggen? */
function needCleanup(session) {
  const { phase, bed, parcels, parts, rinsed, spillRest, catchBucket, concentrate } = session;
  if (['idle', 'lifting', 'cleanup', 'concentrateReady'].includes(phase)) { // de goot is opgetild
    need(parcels.length === 0 && [...bed.cells, ...bed.pockets].every((c) => grainsOf(c) === 0));
  } else {
    need(COMPONENTS.every((c) => isEmpty(parts[c])));
  }
  need(phase === 'lifting' || SPILLING.every((c) => Object.values(spillRest[c]).every((rest) => rest === 0)));
  // wat gespoeld is blijft gelden tot de goot weer in de beek ligt: het opruimen kan nog verdergaan
  need(['cleanup', 'concentrateReady', 'idle'].includes(phase) || COMPONENTS.every((c) => rinsed[c].length === 0));
  need(COMPONENTS.every((c) => rinsed[c].length < SIDES.length || isEmpty(parts[c])));
  need(['lifting', 'cleanup'].includes(phase) || isEmpty(catchBucket));
  need((concentrate !== null) === (phase === 'concentrateReady'));
  need(!concentrate || (concentrate.sessionId === session.id && concentrate.loc === session.loc));
}

/** Klopt alles onderling: fase, schep, nummers, vakken en boekhouding? */
function needConsistent(session) {
  const { phase, site, batch, scoop, pour, bed, parcels, rejects } = session;
  need(site === null ? ['idle', 'placing'].includes(phase) : isSite(site));
  need(site === null || Math.min(session.setup.zUp, session.setup.zDown) >= bedLevel(site));
  need((batch === null) === (session.batches === 0) && (!batch || batch.loc === session.loc));
  need(pour.rate === 0 || (scoop !== null && phase === 'feeding'));

  needCleanup(session);

  const cleaned = [...COMPONENTS.map((c) => session.parts[c]), session.catchBucket, session.concentrate];
  const ids = [batch, scoop, rejects, ...cleaned].flatMap((place) => place?.finds ?? []).concat(parcels).map((f) => f.id);
  need(new Set(ids).size === ids.length && ids.every((id) => id <= session.lastFindId));
  // elk uitgedeeld nummer is er nog, is verloren of is met een concentraat meegegaan
  need(ids.length + session.lost.parcels + session.spilled.parcels + session.taken.parcels === session.lastFindId);

  bed.pockets.forEach((pocket, k) => {
    need(grainsOf(pocket) <= POCKETS.capacity);
    const caught = parcels.filter((p) => p.where === 'pocket' && p.pocket === k).map((p) => p.id);
    const listed = new Set(pocket.finds);
    need(pocket.finds.length === caught.length && caught.every((id) => listed.has(id)));
  });
  assertConserved(inputOf(session), placesOf(session));
}

/** Maakt een sessie van opgeslagen gegevens, of geeft null als er iets niet klopt. */
export function restore(data) {
  try {
    const saved = copy(data);
    needShape(saved, SAVED);
    if (saved.site !== null) needShape(saved.site, ranges(SITE));
    const session = {
      ...saved,
      batch: unpackBatch(saved.batch),
      rejects: { ...saved.rejects, finds: unpackList(saved.rejects.finds, unpackLoose) },
      scoop: unpackScoop(saved.scoop),
      parcels: unpackList(saved.parcels, unpackParcel),
      parts: Object.fromEntries(COMPONENTS.map((c) => [c, unpackStore(saved.parts[c])])),
      catchBucket: unpackStore(saved.catchBucket),
      concentrate: unpackConcentrate(saved.concentrate),
    };
    needConsistent(session);
    return session;
  } catch {
    return null;
  }
}

/** Zou `apply` deze opdracht nu aannemen? Probeert het op een kopie, dus de sessie zelf verandert nooit. */
export function canApply(session, command) {
  const trial = restore(serialize(session));
  if (!trial) return { ok: false, reason: 'De goot is niet te kopiëren.' };
  const { ok, reason } = apply(trial, command);
  return { ok, reason };
}
