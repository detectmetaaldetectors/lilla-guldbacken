// De goudwasgoot in de spelstand: van wie hij is, de lopende sessie, de partijen concentraat en de boekhouding.
// Alleen regels: opslaan zelf gebeurt elders, en nummers komen uit de teller `seq`.
import { FINDS, LOCATIONS } from '../data.js';
import { BULK } from './config.js';
import { apply, placesOf, serialize, restore } from './session.js';
import { takePortion } from './cleanup.js';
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
  return JSON.parse(JSON.stringify({ ...sluice, session: sluice.session && serialize(sluice.session) }));
}

// ---- partijen en boekhouding ----

const isDust = (find) => find.type === 'dust';
const byId = (a, b) => a.id - b.id;
const hasNoBulk = (bulk, except) => BULK.every((key) => key === except || bulk[key] === 0);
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
  const batch = { id: used ? nextId(sluice, 'partij') : id, loc, sessionId, bulk, finds, status: 'ready' };
  sluice.batches.push(batch);
  addCounts(sluice.ledger.taken, finds);
  sluice.stats.rounds++;
  return batch;
}

/** Gooit een partij uit de rugzak weg. Geeft wat er verloren ging, per soort. */
export function dropBatch(sluice, batchId) {
  const finds = batchOf(sluice, batchId)?.finds ?? [];
  removeBatch(sluice, batchId);
  return bookLost(sluice, finds);
}

// ---- de portie in de goudpan ----

/**
 * Legt een portie van hooguit `capacity` korrels uit een partij in de goudpan: { ok: true, load } of
 * { ok: false, reason }. Alleen een pan met `zones` (de XP-pan) krijgt het stof mee.
 */
export function startPanLoad(sluice, batchId, { capacity, zones }) {
  const refuse = (reason) => ({ ok: false, reason });
  if (sluice.panLoad) return refuse('busy');
  const batch = batchOf(sluice, batchId);
  if (!batch) return refuse('unknown');
  if (!zones && batch.status === 'blacksand') return refuse('blacksand');
  // Het stof gaat vooraf opzij. Ging het pas na het verdelen terug, dan kon het de andere vondsten blijven
  // verdringen: bij meer zwart zand dan er in de pan past, kwamen die er dan nooit meer uit.
  const dust = zones ? [] : batch.finds.filter(isDust);
  const source = zones ? batch : { ...batch, finds: batch.finds.filter((find) => !isDust(find)) };
  const { portion, rest } = takePortion(source, capacity, { id: nextId(sluice, 'pan') });
  batch.bulk = rest.bulk;
  batch.finds = [...rest.finds, ...dust].sort(byId);
  if (hasNoBulk(batch.bulk) && batch.finds.length === 0) removeBatch(sluice, batchId);
  const { loc, sessionId } = batch;
  sluice.panLoad = { id: portion.id, batchId, loc, sessionId, zones: Boolean(zones), bulk: portion.bulk, finds: portion.finds };
  return { ok: true, load: sluice.panLoad };
}

/** Raapt een vondst uit de pan op: { type, count }, of null als hij er niet (meer) in ligt. */
export function claimFind(sluice, findId) {
  const load = sluice.panLoad;
  const find = load?.finds.find(({ id }) => id === findId);
  if (!find) return null;
  load.finds = load.finds.filter((other) => other !== find);
  addCounts(sluice.ledger.claimed, [find]);
  return { type: find.type, count: find.count };
}

/** Raapt hooguit `n` stof uit de pan op, op nummer. Geeft hoeveel het er echt waren. */
export function claimDust(sluice, n) {
  const load = sluice.panLoad;
  if (!load || !isCount(n)) return 0;
  let left = n;
  for (const find of load.finds.filter(isDust)) {
    const part = Math.min(left, find.count);
    find.count -= part;
    left -= part;
  }
  load.finds = load.finds.filter((find) => find.count > 0);
  const granted = n - left;
  if (granted > 0) addCounts(sluice.ledger.claimed, [{ type: 'dust', count: granted }]);
  return granted;
}

/**
 * Legt korrels en vondsten uit de pan terug in hun partij, die zo nodig opnieuw gemaakt wordt. Is er alleen nog
 * zwart zand, met of zonder stof, dan heet de partij zo. Die regel kijkt nooit of er stof is.
 */
function giveBack(sluice, { batchId, loc, sessionId }, bulk, finds) {
  let batch = batchOf(sluice, batchId);
  if (!batch) {
    batch = { id: batchId, loc, sessionId, bulk: Object.fromEntries(BULK.map((key) => [key, 0])), finds: [], status: 'ready' };
    sluice.batches.push(batch);
  }
  for (const key of BULK) batch.bulk[key] += bulk[key] ?? 0;
  batch.finds = [...batch.finds, ...finds].sort(byId);
  if (hasNoBulk(batch.bulk, 'heavy') && batch.finds.every(isDust)) batch.status = 'blacksand';
  if (hasNoBulk(batch.bulk) && batch.finds.length === 0) removeBatch(sluice, batchId);
}

/** De pan is klaar: wat er nog in ligt is verloren, behalve het zwarte zand uit een gewone pan. */
export function finishPanLoad(sluice) {
  const load = sluice.panLoad;
  if (!load) return { lost: {} };
  sluice.panLoad = null;
  sluice.stats.concentratePans++;
  if (!load.zones) giveBack(sluice, load, { heavy: load.bulk.heavy }, []);
  return { lost: bookLost(sluice, load.finds) };
}

/** Legt alles wat nog niet is opgeraapt terug in de partij. Geeft of er iets in de pan lag. */
export function returnPanLoad(sluice) {
  const load = sluice.panLoad;
  if (!load) return false;
  sluice.panLoad = null;
  giveBack(sluice, load, load.bulk, load.finds);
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

/** `seq` en de aantallen in de boekhouding horen hier niet bij: die worden hersteld. */
function hasShape(raw) {
  const model = freshSluice();
  return raw.version === SLUICE_VERSION
    && typeof raw.owned === 'boolean' && typeof raw.introSeen === 'boolean'
    && Array.isArray(raw.batches)
    && hasAll(raw.ledger, model.ledger, isTally)
    && hasAll(raw.stats, model.stats, isCount);
}

const isFind = (find) => isObject(find) && Number.isInteger(find.id) && isKeyOf(FINDS, find.type) && Number.isInteger(find.count) && find.count >= 1;

const allDifferent = (values) => new Set(values).size === values.length;

/** Wat een partij en een portie in de pan gemeen hebben. */
function isStore(store) {
  return isObject(store) && typeof store.id === 'string' && isKeyOf(LOCATIONS, store.loc)
    && isObject(store.bulk) && BULK.every((key) => Object.hasOwn(store.bulk, key)) && Object.values(store.bulk).every(isCount)
    && Array.isArray(store.finds) && store.finds.every(isFind) && allDifferent(store.finds.map((find) => find.id));
}

const isBatch = (batch) => isStore(batch) && ['ready', 'blacksand'].includes(batch.status);

/** Kan deze portie terug in de rugzak? Hij moet dan passen bij de partij waar hij uit kwam, als die er nog is. */
function isPanLoad(load, batches) {
  if (!isStore(load) || typeof load.batchId !== 'string' || typeof load.sessionId !== 'string' || typeof load.zones !== 'boolean') return false;
  const batch = batches.find(({ id }) => id === load.batchId);
  return !batch || (batch.loc === load.loc && batch.sessionId === load.sessionId
    && allDifferent([...batch.finds, ...load.finds].map((find) => find.id)));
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
 */
export function normalizeSluice(raw) {
  const sluice = freshSluice();
  if (!isObject(raw)) return { sluice, problems: [] }; // een spelstand van voor de goot
  if (!hasShape(raw)) {
    if (typeof raw.owned === 'boolean') sluice.owned = raw.owned;
    return { sluice, problems: ['shape'] };
  }
  const problems = [];
  const { owned, introSeen, ledger, stats } = raw;
  Object.assign(sluice, { owned, introSeen, stats });
  for (const key of Object.keys(sluice.ledger)) sluice.ledger[key] = cleanTally(ledger[key]);
  sluice.session = raw.session ? restore(raw.session) : null;
  if (raw.session && !sluice.session) problems.push('session');
  const firstWithId = (batch, i, all) => all.findIndex(({ id }) => id === batch.id) === i;
  sluice.batches = raw.batches.filter(isBatch).filter(firstWithId);
  if (sluice.batches.length < raw.batches.length) problems.push('batch');
  // een halve pan wordt nooit hervat: wat er nog in lag gaat terug naar de partij
  if (raw.panLoad && isPanLoad(raw.panLoad, sluice.batches)) {
    sluice.panLoad = raw.panLoad;
    returnPanLoad(sluice);
  } else if (raw.panLoad) problems.push('panLoad');
  repairLedger(sluice);
  sluice.seq = Math.max(isCount(raw.seq) ? raw.seq : 0, highestNumber(raw));
  return { sluice, problems };
}
