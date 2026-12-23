// De goudwasgoot in de spelstand: van wie hij is, de lopende sessie, de partijen concentraat en de boekhouding.
// Alleen regels: opslaan zelf gebeurt elders, en nummers komen uit de teller `seq`.
import { FINDS, LOCATIONS } from '../data.js';
import { BULK } from './config.js';
import { serialize, restore } from './session.js';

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

// ---- herstellen ----

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isKeyOf = (table, value) => typeof value === 'string' && Object.hasOwn(table, value);
/** Een telling per soort vondst: { soort: aantal }. */
const isTally = (value) => isObject(value) && Object.entries(value).every(([type, count]) => isKeyOf(FINDS, type) && isCount(count));
const hasAll = (value, model, check) => isObject(value) && Object.keys(model).every((key) => check(value[key]));

/** `seq` hoort hier niet bij: die wordt hersteld. */
function hasShape(raw) {
  const model = freshSluice();
  return raw.version === SLUICE_VERSION
    && typeof raw.owned === 'boolean' && typeof raw.introSeen === 'boolean'
    && Array.isArray(raw.batches)
    && hasAll(raw.ledger, model.ledger, isTally)
    && hasAll(raw.stats, model.stats, isCount);
}

const isFind = (find) => isObject(find) && Number.isInteger(find.id) && isKeyOf(FINDS, find.type) && Number.isInteger(find.count) && find.count >= 1;

function isBatch(batch) {
  return isObject(batch) && typeof batch.id === 'string' && isKeyOf(LOCATIONS, batch.loc)
    && isObject(batch.bulk) && BULK.every((key) => Object.hasOwn(batch.bulk, key)) && Object.values(batch.bulk).every(isCount)
    && Array.isArray(batch.finds) && batch.finds.every(isFind);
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
  Object.assign(sluice, { owned, introSeen, ledger, stats });
  sluice.session = raw.session ? restore(raw.session) : null;
  if (raw.session && !sluice.session) problems.push('session');
  sluice.batches = raw.batches.filter(isBatch);
  if (sluice.batches.length < raw.batches.length) problems.push('batch');
  if (raw.panLoad) problems.push('panLoad'); // een halve pan wordt nooit hervat
  sluice.seq = Math.max(isCount(raw.seq) ? raw.seq : 0, highestNumber(raw));
  return { sluice, problems };
}
