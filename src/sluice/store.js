// De goudwasgoot in de spelstand: van wie hij is, de lopende sessie, de partijen concentraat en de boekhouding.
// Alleen regels: opslaan zelf gebeurt elders, en nummers komen uit de teller `seq`.
import { FINDS, LOCATIONS } from '../data.js';
import { BULK } from './config.js';
import { apply, placesOf, serialize, restore, isSetup } from './session.js';
import { siteOf } from './sites.js';
import { COMPONENTS, takePortion } from './cleanup.js';
import { countByType, addCounts } from './ledger.js';

export const SLUICE_VERSION = 1;

/** Een goot die nog niet gekocht is. `session` is tijdens het spelen de lopende sessie zelf. */
export function freshSluice() {
  return {
    version: SLUICE_VERSION,
    owned: false,
    session: null,
    batches: [], // partijen concentraat in de rugzak
    panLoad: null, // de portie die nu in de goudpan ligt
    seq: 0, // laatst uitgedeelde nummer
    introSeen: false,
    hintsOff: false, // de speler wil geen aanwijzingen bij de goot
    trayChecked: false, // na het zeven is er al in de zeefbak gekeken
    setups: {}, // hoe de goot er het laatst bij lag, per plek en werkplek: { adelfors: { midden: { zUp, ... } } }
    ledger: { taken: {}, claimed: {}, lost: {} }, // aantallen per soort: uit de goot, opgeraapt, verloren
    stats: { rounds: 0, rawPans: 0, concentratePans: 0 },
  };
}

/** Een nieuw kenmerk dat in deze spelstand nog niet voorkwam. */
export function nextId(sluice, prefix) {
  return `${prefix}-${++sluice.seq}`;
}

/** Een kopie die geschikt is voor JSON en los staat van de goot zelf. */
export function saveForm(sluice) {
  if (sluice.newer) return JSON.parse(JSON.stringify(sluice.newer)); // uit een nieuwer spel: blijf eraf
  return JSON.parse(JSON.stringify({ ...sluice, session: sluice.session && serialize(sluice.session) }));
}

// ---- de stand per werkplek ----

/** Onthoudt hoe de speler de goot op deze werkplek liet staan. */
export function rememberSetup(sluice, loc, spot, { zUp, zDown, roll, divert, ballast }) {
  if (siteOf(loc, spot)) sluice.setups[loc] = { ...sluice.setups[loc], [spot]: { zUp, zDown, roll, divert, ballast } };
}

/** De stand die hier onthouden is, of null als de goot hier nog niet stond. */
export const setupAt = (sluice, loc, spot) => sluice.setups[loc]?.[spot] ?? null;

// ---- partijen en boekhouding ----
// Een partij is { id, loc, sessionId, bulk, finds, status, blacksand, washed }. `bulk` is het ongewassen zand,
// `blacksand` het zwarte zand dat een gewone pan al gewassen heeft: dat gaat nooit terug bij het ongewassen zand.
// `washed` zegt of er al een portie door een gewone pan is gegaan.

const isDust = (find) => find.type === 'dust';
const byId = (a, b) => a.id - b.id;
const noBulk = () => Object.fromEntries(BULK.map((key) => [key, 0]));
const hasNoBulk = (bulk) => BULK.every((key) => bulk[key] === 0);

/**
 * Heeft een gewone pan al het zand gewassen, dan is de partij zwart zand. Hoeveel het is en of er stof in zit, telt
 * niet mee. Zonder gewone pan blijft het concentraat, ook als er alleen stof in zit: anders verraadt de naam dat.
 */
function updateStatus(batch) {
  batch.status = batch.washed && hasNoBulk(batch.bulk) && batch.finds.every(isDust) ? 'blacksand' : 'ready';
}

const batchOf = (sluice, id) => sluice.batches.find((batch) => batch.id === id);

function removeBatch(sluice, id) {
  sluice.batches = sluice.batches.filter((batch) => batch.id !== id);
}

/** Boekt vondsten als verloren en geeft de aantallen per soort. */
function bookLost(sluice, finds) {
  addCounts(sluice.ledger.lost, finds);
  return countByType(finds);
}

/** Alle vondsten die uit de goot zijn en nog opgeraapt kunnen worden, per soort geteld. */
const presentIn = ({ batches, panLoad }) => countByType([...batches, panLoad].flatMap((part) => part?.finds ?? []));

/** Per soort wat er volgens de boekhouding uit de goot kwam, en wat daarvan terug te vinden is. */
function balance(sluice) {
  const { taken, claimed, lost } = sluice.ledger;
  const present = presentIn(sluice);
  const types = new Set([taken, claimed, lost, present].flatMap((counts) => Object.keys(counts)));
  return [...types].map((type) => ({
    type, taken: taken[type] ?? 0, found: (present[type] ?? 0) + (claimed[type] ?? 0) + (lost[type] ?? 0),
  }));
}

/** Gooit een fout als er buiten de goot een vondst kwijt of bijgekomen is. */
export function assertSluiceConserved(sluice) {
  for (const { type, taken, found } of balance(sluice)) {
    if (taken !== found) throw new Error(`Boekhouding: ${type}: uit de goot ${taken}, geteld ${found}`);
  }
}

/**
 * Haalt het concentraat uit de goot en legt het als partij in de rugzak. Geeft die partij, null als er geen
 * concentraat klaarstaat, of { empty: true } als er niets in zat: dan komt er niets in de rugzak.
 */
export function storeConcentrate(sluice) {
  const { session } = sluice;
  if (session?.phase !== 'concentrateReady') return null;
  const { ok, events } = apply(session, { type: 'takeConcentrate', tx: nextId(sluice, 'tx') });
  if (!ok || events.length === 0) return null;
  const { id, loc, sessionId, bulk, finds } = events[0].concentrate;
  if (hasNoBulk(bulk) && finds.length === 0) return { empty: true };
  const used = batchOf(sluice, id) || sluice.panLoad?.batchId === id;
  const batch = { id: used ? nextId(sluice, 'partij') : id, loc, sessionId, bulk, finds, status: 'ready', blacksand: 0, washed: false };
  sluice.batches.push(batch);
  addCounts(sluice.ledger.taken, finds);
  sluice.stats.rounds++;
  return batch;
}

/** Gooit een partij uit de rugzak weg. Geeft wat er verloren ging, per soort, of null als hij nog in de pan zit. */
export function dropBatch(sluice, batchId) {
  if (sluice.panLoad?.batchId === batchId) return null;
  const finds = batchOf(sluice, batchId)?.finds ?? [];
  removeBatch(sluice, batchId);
  return bookLost(sluice, finds);
}

// ---- de portie in de goudpan ----

/**
 * Is de partij op? Een partij waar een gewone pan aan bezig was blijft staan, ook als hij leeg is: anders verraadt
 * het verdwijnen of er stof in zat. Alleen de XP-pan ruimt hem dan op.
 */
const isUsedUp = ({ bulk, finds, blacksand, washed }, from) => (
  finds.length === 0 && hasNoBulk(bulk) && blacksand === 0 && (from === 'blacksand' || !washed)
);

/**
 * Legt een portie van hooguit `capacity` korrels uit een partij in de goudpan: { ok: true, load } of
 * { ok: false, reason }. Alleen een pan met `zones` (de XP-pan) krijgt het stof mee, en kan zwart zand wassen.
 * `from` in de portie zegt uit welk zand hij komt: 'bulk' of 'blacksand'.
 */
export function startPanLoad(sluice, batchId, { capacity, zones }) {
  const refuse = (reason) => ({ ok: false, reason });
  if (sluice.panLoad) return refuse('busy');
  const batch = batchOf(sluice, batchId);
  if (!batch) return refuse('unknown');
  if (!zones && batch.status === 'blacksand') return refuse('blacksand');
  const from = batch.status === 'blacksand' ? 'blacksand' : 'bulk';
  // bij een gewone pan blijft het stof in de partij, en verdringt het de andere vondsten niet
  const dust = zones ? [] : batch.finds.filter(isDust);
  const source = {
    bulk: from === 'blacksand' ? { ...noBulk(), heavy: batch.blacksand } : batch.bulk,
    finds: zones ? batch.finds : batch.finds.filter((find) => !isDust(find)),
  };
  const { portion, rest } = takePortion(source, capacity, { id: nextId(sluice, 'pan') });
  if (from === 'blacksand') batch.blacksand = rest.bulk.heavy;
  else batch.bulk = rest.bulk;
  batch.finds = [...rest.finds, ...dust].sort(byId);
  if (zones && isUsedUp(batch, from)) removeBatch(sluice, batchId);
  const { loc, sessionId, washed } = batch;
  sluice.panLoad = { ...portion, batchId, loc, sessionId, zones: Boolean(zones), from, washed };
  return { ok: true, load: sluice.panLoad };
}

/** Haalt een vondst uit de pan en boekt hem bij `tally` van de boekhouding: { type, count }, of null als hij er niet (meer) in ligt. */
function moveFind(sluice, findId, tally) {
  const load = sluice.panLoad;
  const find = load?.finds.find(({ id }) => id === findId);
  if (!find) return null;
  load.finds = load.finds.filter((other) => other !== find);
  addCounts(sluice.ledger[tally], [find]);
  return { type: find.type, count: find.count };
}

/** Haalt hooguit `n` stof uit de pan, op nummer, en boekt het bij `tally`. Geeft hoeveel het er echt waren. */
function moveDust(sluice, n, tally) {
  const load = sluice.panLoad;
  if (!load || !isCount(n)) return 0;
  let left = n;
  for (const find of load.finds.filter(isDust)) {
    const part = Math.min(left, find.count);
    find.count -= part;
    left -= part;
  }
  load.finds = load.finds.filter((find) => find.count > 0);
  const moved = n - left;
  if (moved > 0) addCounts(sluice.ledger[tally], [{ type: 'dust', count: moved }]);
  return moved;
}

/** Raapt een vondst uit de pan op: { type, count }, of null als hij er niet (meer) in ligt. */
export const claimFind = (sluice, findId) => moveFind(sluice, findId, 'claimed');
/** Raapt hooguit `n` stof uit de pan op. Geeft hoeveel het er echt waren. */
export const claimDust = (sluice, n) => moveDust(sluice, n, 'claimed');
/** Een vondst is uit de pan verdwenen: dat telt meteen, ook als de pan nooit afkomt. Uitkomst als `claimFind`. */
export const loseFind = (sluice, findId) => moveFind(sluice, findId, 'lost');
/** Er is `n` stof uit de pan verdwenen. Uitkomst als `claimDust`. */
export const loseDust = (sluice, n) => moveDust(sluice, n, 'lost');

/** De partij waar een portie uit kwam; is die intussen weg, dan komt hij leeg terug in de rugzak. */
function batchFor(sluice, { batchId, loc, sessionId, washed }) {
  const known = batchOf(sluice, batchId);
  if (known) return known;
  const batch = { id: batchId, loc, sessionId, bulk: noBulk(), finds: [], status: 'ready', blacksand: 0, washed };
  sluice.batches.push(batch);
  return batch;
}

/** De pan is klaar: wat er nog in ligt is verloren (het meeste is dan al geboekt), behalve het zwarte zand uit een gewone pan. */
export function finishPanLoad(sluice) {
  const load = sluice.panLoad;
  if (!load) return { lost: {} };
  sluice.panLoad = null;
  sluice.stats.concentratePans++;
  // na een XP-pan kan de partij op zijn; die komt niet terug
  const batch = load.zones ? batchOf(sluice, load.batchId) : batchFor(sluice, load);
  if (!load.zones) {
    batch.blacksand += load.bulk.heavy;
    batch.washed = true;
  }
  if (batch) updateStatus(batch);
  return { lost: bookLost(sluice, load.finds) };
}

/** Legt alles wat nog niet is opgeraapt of verloren terug waar het vandaan kwam. Geeft of er een portie in de pan was. */
export function returnPanLoad(sluice) {
  const load = sluice.panLoad;
  if (!load) return false;
  sluice.panLoad = null;
  const batch = batchFor(sluice, load);
  if (load.from === 'blacksand') batch.blacksand += load.bulk.heavy;
  else for (const key of BULK) batch.bulk[key] += load.bulk[key];
  batch.finds = [...batch.finds, ...load.finds].sort(byId);
  updateStatus(batch);
  // alles uit een XP-pan was al opgeraapt en er was geen zand: dan is er niets om terug te geven
  if (load.zones && isUsedUp(batch, 'bulk')) removeBatch(sluice, batch.id);
  return true;
}

// ---- de goot inpakken ----

/** De vondsten die nog bij de goot zijn. Wat al meeging of met het water wegspoelde hoort daar niet bij. */
function findsAtBox(session) {
  if (!session) return [];
  const { bucket, transit, pockets, rejects, catchBucket, residue } = placesOf(session);
  return [bucket, transit, pockets, rejects, catchBucket, residue, session.concentrate?.finds ?? []].flat();
}

/** Ligt er nog een vondst in de emmer, de schep, de goot, de zeefbak of het concentraat? */
export function holdsFinds(sluice) {
  return findsAtBox(sluice.session).length > 0;
}

/**
 * Ligt er nog een vondst of een korrel zand bij de goot? De hoop bij de uitloop telt niet mee, en de uitgezeefde
 * stenen in de zeefbak ook niet: die zijn nagekeken en gaan nooit meer mee.
 */
export function holdsMaterial(sluice) {
  if (holdsFinds(sluice)) return true;
  const { session } = sluice;
  if (!session) return false;
  const { batch, scoop, bed, catchBucket, concentrate, parts } = session;
  const stores = [batch, scoop, catchBucket, concentrate, ...COMPONENTS.map((component) => parts[component])];
  return [...bed.cells, ...bed.pockets, ...stores.map((store) => store?.bulk)].some((grains) => BULK.some((key) => grains?.[key] > 0));
}

/** Kiept de goot leeg en pakt hem in. Geeft wat er verloren ging, per soort. */
export function discardSession(sluice) {
  const finds = findsAtBox(sluice.session);
  sluice.session = null;
  addCounts(sluice.ledger.taken, finds); // ook dit is uit de goot gekomen
  return bookLost(sluice, finds);
}

// ---- herstellen ----

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isKeyOf = (table, value) => typeof value === 'string' && Object.hasOwn(table, value);
/** Een telling per soort vondst: { soort: aantal }. Mag ontbreken; de aantallen zelf worden hersteld. */
const isTally = (value) => value === undefined || (isObject(value) && Object.keys(value).every((type) => isKeyOf(FINDS, type)));
const hasAll = (value, model, check) => isObject(value) && Object.keys(model).every((key) => check(value[key]));

// Verandert de vorm van de opgeslagen goot zo dat aanvullen niet genoeg is, verhoog dan SLUICE_VERSION en zet hier per
// oude versie een functie bij die er de nieuwe vorm van maakt, bijvoorbeeld `1: (raw) => ({ ...raw, version: 2, ... })`.
const MIGRATIONS = {
  1: (raw) => raw,
};
const migrate = (raw) => (Object.hasOwn(MIGRATIONS, raw.version) ? MIGRATIONS[raw.version](raw) : raw);

/**
 * Een teller die er in deze stand nog niet was begint op nul, en wat dit spel niet kent valt weg. Van het bezit, de
 * partijen en de boekhouding is er geen beginwaarde: ontbreken die, dan klopt de vorm niet.
 */
function withDefaults(raw) {
  const { stats } = freshSluice();
  if (raw.stats === undefined) return { ...raw, stats };
  if (!isObject(raw.stats)) return raw;
  return { ...raw, stats: Object.fromEntries(Object.keys(stats).map((key) => [key, raw.stats[key] ?? stats[key]])) };
}

/** `seq`, de vlaggen en de aantallen in de boekhouding horen hier niet bij: die worden hersteld. */
function hasShape(raw) {
  const model = freshSluice();
  return raw.version === SLUICE_VERSION
    && typeof raw.owned === 'boolean'
    && Array.isArray(raw.batches)
    && hasAll(raw.ledger, model.ledger, isTally)
    && hasAll(raw.stats, model.stats, isCount);
}

/** Alleen stof zit met meer tegelijk in een pakketje: iets anders neemt de goudpan niet aan. */
const isFind = (find) => isObject(find) && Number.isInteger(find.id) && isKeyOf(FINDS, find.type)
  && Number.isInteger(find.count) && find.count >= 1 && (find.count === 1 || isDust(find));

const allDifferent = (values) => new Set(values).size === values.length;

/** Wat een partij en een portie in de pan gemeen hebben. */
function isStore(store) {
  return isObject(store) && typeof store.id === 'string' && isKeyOf(LOCATIONS, store.loc)
    && isObject(store.bulk) && BULK.every((key) => Object.hasOwn(store.bulk, key)) && Object.values(store.bulk).every(isCount)
    && Array.isArray(store.finds) && store.finds.every(isFind) && allDifferent(store.finds.map((find) => find.id));
}

const isBatch = (batch) => isStore(batch) && ['ready', 'blacksand'].includes(batch.status)
  && isCount(batch.blacksand) && typeof batch.washed === 'boolean';
/** Een partij van voor het zwarte zand apart lag, krijgt die velden erbij. */
const withBlacksand = (batch) => (isObject(batch) ? { blacksand: 0, washed: false, ...batch } : batch);

/** Kan deze portie terug in de rugzak? Hij moet dan passen bij de partij waar hij uit kwam, als die er nog is. */
function isPanLoad(load, batches) {
  if (!isStore(load) || typeof load.batchId !== 'string' || typeof load.sessionId !== 'string' || typeof load.zones !== 'boolean') return false;
  if (!['bulk', 'blacksand'].includes(load.from) || typeof load.washed !== 'boolean') return false;
  const batch = batches.find(({ id }) => id === load.batchId);
  return !batch || (batch.loc === load.loc && batch.sessionId === load.sessionId
    && allDifferent([...batch.finds, ...load.finds].map((find) => find.id)));
}

/** Zet de onthouden standen over. Wat niet kan of nergens bij hoort valt stil weg: dan begint de goot daar opnieuw. */
function keepSetups(sluice, setups) {
  if (!isObject(setups)) return;
  for (const [loc, spots] of Object.entries(setups)) {
    if (isObject(spots)) for (const [spot, setup] of Object.entries(spots)) if (isSetup(setup)) rememberSetup(sluice, loc, spot, setup);
  }
}

const cleanTally = (tally = {}) => Object.fromEntries(Object.entries(tally).filter(([, count]) => isCount(count)));

/** Maakt de boekhouding weer kloppend: wat ontbreekt is verloren, en wat er te veel is kwam ook uit de goot. */
function repairLedger(sluice) {
  const { ledger } = sluice;
  for (const { type, taken, found } of balance(sluice)) {
    if (found < taken) ledger.lost[type] = (ledger.lost[type] ?? 0) + taken - found;
    if (found > taken) ledger.taken[type] = found;
  }
}

/** Het hoogste nummer dat ergens in een kenmerk staat, ook in wat wegvalt. */
function highestNumber({ session, batches, panLoad }) {
  const ids = [
    session?.id, session?.concentrate?.id, ...(Array.isArray(session?.txDone) ? session.txDone : []),
    ...[...batches, panLoad].flatMap((part) => [part?.id, part?.batchId, part?.sessionId]),
  ];
  const numbers = ids.map((id) => (typeof id === 'string' ? Number(id.match(/-(\d+)$/)?.[1] ?? 0) : 0));
  return Math.max(0, ...numbers.filter(isCount));
}

/**
 * Maakt een bruikbare goot van opgeslagen gegevens: { sluice, problems }. Gooit nooit. Wat niet klopt valt weg en
 * staat in `problems`: 'session', 'batch', 'panLoad', of 'shape' als alleen het bezit van de goot te redden was.
 * 'newer' is een stand uit een nieuwer spel dan dit: daar is niets aan hersteld. Hij blijft in `sluice.newer` staan,
 * gaat zo weer mee bij het opslaan, en tot die tijd is er geen goot.
 */
export function normalizeSluice(saved) {
  const sluice = freshSluice();
  if (!isObject(saved)) return { sluice, problems: [] }; // een spelstand van voor de goot
  if (Number.isInteger(saved.version) && saved.version > SLUICE_VERSION) return { sluice: { ...sluice, newer: saved }, problems: ['newer'] };
  const raw = withDefaults(migrate(saved));
  if (!hasShape(raw)) {
    if (typeof raw.owned === 'boolean') sluice.owned = raw.owned;
    return { sluice, problems: ['shape'] };
  }
  const problems = [];
  const { owned, ledger, stats } = raw;
  Object.assign(sluice, { owned, stats });
  for (const flag of ['introSeen', 'hintsOff', 'trayChecked']) sluice[flag] = raw[flag] === true;
  keepSetups(sluice, raw.setups);
  for (const key of Object.keys(sluice.ledger)) sluice.ledger[key] = cleanTally(ledger[key]);
  sluice.session = raw.session ? restore(raw.session) : null;
  if (raw.session && !sluice.session) problems.push('session');
  const firstWithId = (batch, i, all) => all.findIndex(({ id }) => id === batch.id) === i;
  sluice.batches = raw.batches.map(withBlacksand).filter(isBatch).filter(firstWithId);
  if (sluice.batches.length < raw.batches.length) problems.push('batch');
  // een halve pan wordt nooit hervat: wat er nog in lag gaat terug naar de partij
  if (raw.panLoad && isPanLoad(raw.panLoad, sluice.batches)) {
    sluice.panLoad = raw.panLoad;
    returnPanLoad(sluice);
  } else if (raw.panLoad) problems.push('panLoad');
  sluice.batches.forEach(updateStatus);
  repairLedger(sluice);
  sluice.seq = Math.max(isCount(raw.seq) ? raw.seq : 0, highestNumber(raw));
  return { sluice, problems };
}
