// Het opruimen: de goot optillen, de vier onderdelen uitspoelen in de opvangemmer en daar het concentraat van maken.
// Alles verhuist in hele korrels en hele pakketjes. Een vondst is hier alleen nog { id, type, count }: bij het
// optillen en spoelen komt hij los van zijn klont.
import { SLUICE, BULK } from './config.js';
import { addCounts } from './ledger.js';
import { newBed } from './sediment.js';

export const COMPONENTS = ['channel', 'riffles', 'mesh', 'mat'];
export const SIDES = ['top', 'bottom'];

const RULES = SLUICE.tuning.cleanup;
export const SPILLING = Object.keys(RULES.spill); // het gaas en de mat houden alles vast tot ze gespoeld worden

const { capacity: CAPACITY } = SLUICE.pockets;

const perKey = (keys, make) => Object.fromEntries(keys.map((key) => [key, make()]));
const noBulk = () => perKey(BULK, () => 0);
const newStore = () => ({ bulk: noBulk(), finds: [] });
const newSpillRest = () => perKey(SPILLING, () => ({ ...noBulk(), finds: 0 }));
const grainsIn = (bulk) => BULK.reduce((sum, key) => sum + bulk[key], 0);
const byId = (a, b) => a.id - b.id;
const plain = ({ id, type, count }) => ({ id, type, count });

/** De velden van de sessie voor het opruimen, allemaal leeg. */
export function newCleanup() {
  return {
    parts: perKey(COMPONENTS, newStore), // wat er op elk onderdeel ligt; na het afronden is dat het restant
    rinsed: perKey(COMPONENTS, () => []), // de kanten die sinds het optillen gespoeld zijn
    spillRest: newSpillRest(), // resttellers van het morsen
    catchBucket: newStore(),
    spilled: { bulk: noBulk(), parcels: 0, finds: {} }, // gemorst: `finds` telt per soort
    concentrate: null,
    taken: { parcels: 0, finds: {} }, // vondsten die met een concentraat de sessie uit zijn
  };
}

function addBulk(target, bulk) {
  for (const key of BULK) target[key] += bulk[key] ?? 0;
}

/** Legt korrels en vondsten bij een voorraad { bulk, finds }; de vondsten blijven op nummer. */
function put(store, bulk, finds) {
  addBulk(store.bulk, bulk);
  store.finds = [...store.finds, ...finds.map(plain)].sort(byId);
}

/** Tilt de goot op: alles wat erin ligt gaat naar de vier onderdelen. De hoop bij de uitloop blijft liggen. */
export function startLift(session) {
  const { bed, parts } = session;
  for (const cell of bed.cells) addBulk(parts.channel.bulk, cell);
  for (const { light, heavy, gravel } of bed.pockets) {
    addBulk(parts.channel.bulk, { light });
    addBulk(parts.riffles.bulk, { heavy, gravel });
  }
  const caught = session.parcels.filter((p) => p.where === 'pocket').sort(byId);
  const dust = caught.filter((p) => p.type === 'dust');
  const inMesh = (i) => Math.round((i + 1) * RULES.dustInMesh) > Math.round(i * RULES.dustInMesh);
  put(parts.channel, {}, session.parcels.filter((p) => p.where === 'transit'));
  put(parts.riffles, {}, caught.filter((p) => p.type !== 'dust'));
  put(parts.mesh, {}, dust.filter((_, i) => inMesh(i)));
  put(parts.mat, {}, dust.filter((_, i) => !inMesh(i)));

  session.parcels = [];
  session.bed = { ...newBed(), tailings: bed.tailings, tailingsCleared: bed.tailingsCleared };
  session.phase = 'lifting';
}

/**
 * Laat een deel (`share`) van alle stuks samen vallen, in de volgorde van `keys`: pas als van de eerste soort niets
 * meer over is, komt de volgende. `counts` is hoeveel er ligt; geeft hoeveel hele stuks er per soort afvallen.
 * De restteller is wat er eigenlijk al af was: dat telt bij wat er nog ligt niet mee, zodat veel kleine stappen
 * hetzelfde geven als één grote.
 */
function fallOff(rest, keys, counts, share) {
  const lying = (key) => Math.max(0, counts[key] - rest[key]);
  let falling = share * keys.reduce((sum, key) => sum + lying(key), 0);
  return Object.fromEntries(keys.map((key) => {
    const part = Math.min(falling, lying(key));
    falling -= part;
    const total = rest[key] + part;
    const n = part === lying(key) ? counts[key] : Math.floor(total);
    rest[key] = n === counts[key] ? 0 : total - n;
    return [key, n];
  }));
}

const byWeight = (a, b) => RULES.findOrder.indexOf(a.type) - RULES.findOrder.indexOf(b.type) || byId(a, b);

/**
 * `dt` seconden tillen. Te scheef gehouden morst de goot: in de emmer, of ernaast. Het losse zand gaat het eerst, wat
 * achter de riffles ligt pas als het schever staat. Per onderdeel valt het lichtste het eerst.
 */
export function liftStep(session, { tilt, roll, overBucket, dt }) {
  const tipped = Math.max(Math.abs(tilt), Math.abs(roll));
  for (const component of SPILLING) {
    const { angle, range } = RULES.spill[component];
    if (tipped <= angle) continue;
    const perSecond = Math.min(RULES.spillMost, (tipped - angle) / range);
    const share = 1 - (1 - perSecond) ** dt;
    const part = session.parts[component];
    const rest = session.spillRest[component];
    const bulk = fallOff(rest, RULES.grainOrder, part.bulk, share);
    for (const key of BULK) part.bulk[key] -= bulk[key];
    const { finds: count } = fallOff(rest, ['finds'], { finds: part.finds.length }, share);
    const finds = [...part.finds].sort(byWeight).slice(0, count);
    part.finds = part.finds.filter((find) => !finds.includes(find));
    if (overBucket) {
      put(session.catchBucket, bulk, finds);
    } else {
      addBulk(session.spilled.bulk, bulk);
      addCounts(session.spilled.finds, finds);
      session.spilled.parcels += finds.length;
    }
  }
}

/** Zoveel graden deint de goot uit zichzelf na zoveel seconden tillen. */
export const liftSway = (seconds) => SLUICE.lift.sway * Math.sin((2 * Math.PI * seconds) / SLUICE.lift.period);

/** Zet de goot neer: het spoelen kan beginnen. */
export function endLift(session) {
  session.spillRest = newSpillRest();
  session.phase = 'cleanup';
}

/**
 * Spoelt één kant van een onderdeel uit in de opvangemmer. Elke kant heeft de helft van wat er bij het begin van
 * het opruimen lag; is de andere kant al gespoeld, dan is dat precies wat er nog ligt.
 */
export function rinse(session, component, side) {
  const rinsed = session.rinsed[component];
  if (rinsed.includes(side)) return { ok: true, already: true };
  const part = session.parts[component];
  const whole = rinsed.length === 0;
  const half = side === 'top' ? Math.ceil : Math.floor;
  const bulk = noBulk();
  for (const key of BULK) {
    bulk[key] = whole ? half(part.bulk[key] / 2) : part.bulk[key];
    part.bulk[key] -= bulk[key];
  }
  const goes = (i) => !whole || (i % 2 === 0) === (side === 'top'); // om en om, op nummer
  const finds = part.finds.filter((_, i) => goes(i));
  part.finds = part.finds.filter((_, i) => !goes(i));
  put(session.catchBucket, bulk, finds);
  rinsed.push(side);
  return { ok: true };
}

/** Zet de vondsten uit de zeefbak bij het concentraat, of in de opvangemmer als dat er nog niet is. */
export function takeRejects(session) {
  put(session.concentrate ?? session.catchBucket, {}, session.rejects.finds);
  session.rejects.finds = [];
}

/** Maakt van de opvangemmer het concentraat. Wat nog op de onderdelen ligt, blijft daar. */
export function finishCleanup(session, { id }) {
  const { bulk, finds } = session.catchBucket;
  session.concentrate = { id, loc: session.loc, sessionId: session.id, bulk, finds, status: 'ready' };
  session.catchBucket = newStore();
  session.phase = 'concentrateReady';
  return session.concentrate;
}

/** Geeft het concentraat mee. De sessie houdt alleen de telling. */
export function takeConcentrate(session) {
  const { concentrate, taken } = session;
  addCounts(taken.finds, concentrate.finds);
  taken.parcels += concentrate.finds.length;
  session.concentrate = null;
  session.phase = 'idle';
  return concentrate;
}

/** Ligt er na het opruimen nog iets op een onderdeel, of een vondst in de zeefbak? */
export function hasLeftovers({ parts, rejects }) {
  return rejects.finds.length > 0 || COMPONENTS.some((c) => parts[c].finds.length > 0 || grainsIn(parts[c].bulk) > 0);
}

/** Legt wat er op de onderdelen achterbleef terug in de goot: in de vakken van voren af aan, de rest in de inloop. */
export function returnResidue(session) {
  const { bed, parcels, parts } = session;
  const left = noBulk();
  const finds = [];
  for (const component of COMPONENTS) {
    addBulk(left, parts[component].bulk);
    finds.push(...parts[component].finds);
  }
  for (const pocket of bed.pockets) {
    let free = CAPACITY;
    for (const key of ['heavy', 'gravel', 'light']) { // zwaar onderin; klei past niet in een vak
      const n = Math.min(free, left[key]);
      pocket[key] += n;
      left[key] -= n;
      free -= n;
    }
  }
  addBulk(bed.cells[0], left);
  for (const find of finds.sort(byId)) {
    const oversize = Boolean(SLUICE.finds[find.type].oversize);
    parcels.push({ ...find, inClay: false, oversize, where: 'pocket', cell: 0, pocket: 0, band: find.id % SLUICE.geometry.lanes });
    bed.pockets[0].finds.push(find.id);
  }
  const { parts: none, rinsed } = newCleanup();
  Object.assign(session, { parts: none, rinsed });
}

/**
 * Haalt een portie van hooguit `capacity` korrels uit een concentraat, zonder het concentraat zelf te veranderen.
 * De vondsten gaan op nummer mee naar rato van het zand, naar boven afgerond: de laatste portie krijgt alles.
 */
export function takePortion(concentrate, capacity, { id }) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error(`Ongeldige portie: ${capacity}`);
  const { bulk } = concentrate;
  const total = grainsIn(bulk);
  const amount = Math.min(capacity, total);
  const taken = noBulk();
  if (total > 0) {
    for (const key of BULK) taken[key] = Math.floor((bulk[key] * amount) / total);
    // de soorten met het grootste restant krijgen de korrels die door het afronden overbleven
    const remainder = (key) => (bulk[key] * amount) % total;
    const order = [...BULK].sort((a, b) => remainder(b) - remainder(a));
    for (const key of order.slice(0, amount - grainsIn(taken))) taken[key]++;
  }
  const finds = concentrate.finds.map(plain).sort(byId);
  const leaving = finds.splice(0, total > 0 ? Math.ceil((finds.length * amount) / total) : finds.length);
  const left = noBulk();
  for (const key of BULK) left[key] = bulk[key] - taken[key];
  const status = grainsIn(left) + finds.length === 0 ? 'empty' : concentrate.status;
  return { portion: { id, bulk: taken, finds: leaving }, rest: { ...concentrate, bulk: left, finds, status } };
}
