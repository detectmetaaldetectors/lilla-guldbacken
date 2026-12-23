// Het sediment in de goudwasgoot: meespoelen, in de vakken blijven liggen, weer losraken en de uitloop in.
// Korrels zijn altijd heel. Wat bij het rekenen overblijft gaat in een restteller mee naar de volgende stap,
// zodat er nooit iets bijkomt of verdwijnt. Alleen vondsten gebruiken toeval: één trekking per vondst per stap.
import { SLUICE, BULK } from './config.js';
import { laneGrip } from './flow.js';

const G = SLUICE.geometry;
const S = SLUICE.tuning.sediment;
const GRAVITY = SLUICE.tuning.flow.gravity;
const CAPACITY = SLUICE.pockets.capacity;
const CAUGHT = ['heavy', 'gravel', 'light']; // wat in een vak past, van onder naar boven; klei blijft altijd onderweg

/** Vaste eigenschappen van een soort in water. */
function properties({ density, d, shape = 1, flat = false }, carry) {
  const relative = density / S.waterDensity - 1;
  const stokes = ((density - S.waterDensity) * GRAVITY * d * d) / (18 * S.viscosity);
  return {
    // de vorm remt ook grove, platte stukjes: een vlok zakt langzamer dan een korrel van dezelfde maat
    settling: Math.min(stokes, Math.sqrt(((4 / 3) * relative * GRAVITY * d) / S.drag)) * shape, // m/s
    weight: relative * GRAVITY * d, // theta = uStar² / weight
    thetaC: flat ? S.thetaCFlat : S.thetaC,
    carry,
  };
}

const GRAINS = Object.fromEntries(BULK.map((key) => [key, properties(SLUICE.classes[key], S.carry[key])]));
// grote vondsten rollen als grind, kleine gaan mee als zwart zand
const FINDS = Object.fromEntries(Object.entries(SLUICE.finds).map(([type, find]) => (
  [type, properties(find, find.d >= S.coarse ? S.carry.gravel : S.carry.heavy)]
)));
const FASTEST = Math.max(...Object.values(S.carry));

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const chance = (rate, dt) => 1 - Math.exp(-rate * dt);
const emptyGrains = () => ({ light: 0, heavy: 0, gravel: 0, clay: 0 });
const emptyPocket = () => ({ light: 0, heavy: 0, gravel: 0 });
const inCell = (cell) => cell.light + cell.heavy + cell.gravel + cell.clay;
const inPocket = (pocket) => pocket.light + pocket.heavy + pocket.gravel;
const list = (n, make) => Array.from({ length: n }, make);

/** Een lege goot. `rest`, `restCaught` en `restReleased` zijn de resttellers van schuiven, vangen en loslaten. */
export function newBed() {
  return {
    cells: list(G.cells, emptyGrains),
    rest: list(G.cells, emptyGrains),
    restCaught: list(G.cells, emptyPocket),
    pockets: list(SLUICE.pockets.count, () => ({ ...emptyPocket(), finds: [] })),
    restReleased: list(SLUICE.pockets.count, emptyPocket),
    tailings: emptyGrains(),
    tailingsCleared: emptyGrains(),
  };
}

/** Wat de stroming van de bodem moet weten. */
export function bedState(bed) {
  return {
    fill: bed.pockets.map((p) => inPocket(p) / CAPACITY),
    outletBlock: Math.min(1, inCell(bed.tailings) / S.tailingsFull),
    load: bed.cells.map(inCell),
  };
}

/** Legt korrels en vondsten in de inloop. */
export function feed(bed, parcels, amount) {
  for (const key of BULK) bed.cells[0][key] += amount[key];
  for (const find of amount.finds) {
    parcels.push(Object.assign(find, { where: 'transit', cell: 0, pocket: -1, band: find.id % G.lanes }));
  }
}

/** Schept de hoop bij de uitloop opzij. De vondsten erin blijven verloren. */
export function clearOutlet(bed) {
  for (const key of BULK) {
    bed.tailingsCleared[key] += bed.tailings[key];
    bed.tailings[key] = 0;
  }
}

/** Haalt hele korrels uit `amount`; wat overblijft staat in de restteller. */
function whole(rests, key, amount) {
  const total = rests[key] + amount;
  const n = Math.floor(total);
  rests[key] = total - n;
  return n;
}

/** Hoeveel een cel nog vangt: niets boven een vol vak, weinig onder een drukke stroom. */
const openness = (fill, load) => (1 - fill * fill) / (1 + load / S.crowding);

/** Kans dat iets een cel verder is na dt, en de vangkans voor wat verder gaat (of wat blijft liggen). */
function travel(kind, open, u, h, uStar, dt) {
  const moving = (uStar * uStar) / kind.weight > kind.thetaC;
  if (!moving) return { move: 0, settle: h > 0 ? 1 - Math.exp((-kind.settling * open * dt) / h) : 0 };
  return {
    move: Math.min(1, (kind.carry * u * dt) / G.cellLength),
    settle: 1 - Math.exp((-kind.settling * open * G.cellLength) / (u * h)),
  };
}

/** Schuifkracht ten opzichte van wat nodig is om iets te laten bewegen: boven 1 komt het los. */
const mobilityOf = (kind, uStar) => (uStar * uStar) / kind.weight / kind.thetaC;

/** Dezelfde verhouding voor een soort korrel of vondst, voor wie van buiten kijkt. */
export function mobility(type, uStarPocket) {
  return mobilityOf(GRAINS[type] ?? FINDS[type], uStarPocket);
}

/** Tempo per seconde waarmee iets uit een vak losraakt. */
function releaseRate(kind, uStarPocket, exposure) {
  return S.release * Math.max(0, mobilityOf(kind, uStarPocket) - 1) * exposure;
}

/**
 * De banen van een goot die scheef ligt, of niets als hij waterpas ligt. `grip` is de schuifsnelheid ten opzichte van
 * waterpas. `starved` is het deel van de baan dat te weinig water krijgt om zijn zand weg te spoelen.
 */
function tiltedLanes({ bands }) {
  // waterpas zijn de banen even diep als elkaar, maar bij water tot de rand door afronden niet altijd precies 1
  if (bands.every((b) => b.depthFactor === bands[0].depthFactor)) return null;
  return bands.map((band) => {
    const grip = laneGrip(band).shear;
    return { share: band.share, grip, starved: S.starvedMost * clamp((1 - grip * grip - S.starvedFrom) / (S.starvedFull - S.starvedFrom), 0, 1) };
  });
}

/**
 * Hoe een vak in een scheve goot over de banen gevuld is. Zand blijft eerst liggen waar te weinig water komt
 * (`packed`: hoe vol die stukken zijn); de rest ligt gelijk verdeeld over wat wel doorspoelt (`loose`).
 */
function spread(lanes, fill) {
  const starved = lanes.reduce((sum, lane) => sum + lane.starved, 0) / G.lanes;
  const packed = starved > 0 ? Math.min(1, fill / starved) : 0;
  const loose = starved < 1 ? Math.max(0, fill - packed * starved) / (1 - starved) : 0;
  return { loose, of: (lane) => lane.starved * packed + (1 - lane.starved) * loose };
}

/** Openheid van een cel in een scheve goot: elke baan telt mee voor het water dat erdoor gaat. */
function tiltedOpenness(lanes, fill, load) {
  const fills = spread(lanes, fill);
  return lanes.reduce((sum, lane) => sum + lane.share * openness(Math.min(1, fills.of(lane)), load), 0);
}

/**
 * Hoe vol elk vak per baan ligt (0 tot 1), voor wie van buiten kijkt: per vak één getal per baan, baan 0 aan de
 * kant met negatieve x. Waterpas heeft elke baan de vulling van het vak; scheef ligt het zand aan de hoge kant.
 */
export function laneFill(bed, field) {
  const lanes = tiltedLanes(field);
  return bed.pockets.map((pocket) => {
    const fill = inPocket(pocket) / CAPACITY;
    if (!lanes) return Array(G.lanes).fill(fill);
    const fills = spread(lanes, fill);
    return lanes.map((lane) => Math.min(1, fills.of(lane)));
  });
}

/** Tot welke hoogte een soort in een vak beschut ligt voor het water, als deel van een vol vak. */
function shelterOf(kind, uStarPocket) {
  const mobile = mobilityOf(kind, uStarPocket);
  return mobile > 1 ? S.shelter * mobile ** -S.shelterScour : 1;
}

/** Deel van een laag van `from` tot `to` dat boven de beschutting uitkomt. */
const bared = (from, to, shelter) => (to > from ? clamp((to - shelter) / (to - from), 0, 1) : 0);

/**
 * Deel van een soort dat in een stap uit een vak spoelt. De soort ligt van `from` tot `to`, als deel van het zand in
 * het vak. Wat onderin beschut of in de droge stukken vastgepakt ligt, blijft liggen.
 */
function washedShare(lanes, fill, { from, to }, kind, uStarPocket, exposure, dt) {
  const washed = (height, uStar) => bared(from * height, to * height, shelterOf(kind, uStar)) * chance(releaseRate(kind, uStar, exposure), dt);
  if (!lanes) return washed(fill, uStarPocket);
  const { loose } = spread(lanes, fill);
  return lanes.reduce((sum, lane) => {
    const lying = ((1 - lane.starved) * loose) / (G.lanes * fill);
    return sum + lying * washed(loose, uStarPocket * lane.grip);
  }, 0);
}

/** Losgespoelde korrels komen onderweg in de laatste cel van hun vak. Geeft of er iets losspoelde. */
function releaseGrains(bed, field, lanes, lastCell, dt) {
  const exposure = { light: S.lightExposure, heavy: S.heavyExposure, gravel: S.lightExposure };
  let moved = false;
  bed.pockets.forEach((pocket, k) => {
    const total = inPocket(pocket);
    if (total === 0) return;
    // de lagen van onder naar boven, zoals ze bij het begin van de stap liggen: zwart zand, grind, licht zand
    let top = 0;
    const layers = CAUGHT.map((key) => ({ key, from: top / total, to: (top += pocket[key]) / total }));
    for (const { key, ...layer } of layers) {
      const share = washedShare(lanes, total / CAPACITY, layer, GRAINS[key], field.pockets[k].uStarPocket, exposure[key], dt);
      const n = whole(bed.restReleased[k], key, pocket[key] * share);
      pocket[key] -= n;
      bed.cells[lastCell[k]][key] += n;
      moved ||= n > 0;
    }
  });
  return moved;
}

/** Zet n korrels in een vak zolang er plaats is. Zwart zand verdringt daarna licht zand. Geeft hoeveel er bleef. */
function settleInto(pocket, cell, key, n) {
  const free = Math.min(n, CAPACITY - inPocket(pocket));
  const swapped = key === 'heavy' ? Math.min(n - free, pocket.light) : 0;
  pocket[key] += free + swapped;
  pocket.light -= swapped;
  cell.light += swapped;
  return free + swapped;
}

/**
 * Schuift de korrels door en laat er een deel in de vakken zakken. Van achter naar voren: niets gaat twee keer.
 * Geeft of er een korrel van zijn plaats kwam.
 */
function moveGrains(bed, field, lanes, dt) {
  let moved = false;
  for (let i = G.cells - 1; i >= 0; i--) {
    const cell = bed.cells[i];
    const load = inCell(cell);
    if (load === 0) continue;
    const { u, h, uStar, pocket: k } = field.cells[i];
    const pocket = bed.pockets[k];
    const next = bed.cells[i + 1] ?? bed.tailings;
    for (const key of BULK) {
      if (cell[key] === 0) continue;
      let open = 0;
      if (pocket && key !== 'clay') {
        // voor zwart zand telt licht zand niet als vol: dat kan het verdringen
        const taken = key === 'heavy' ? inPocket(pocket) - pocket.light : inPocket(pocket);
        open = lanes ? tiltedOpenness(lanes, taken / CAPACITY, load) : openness(taken / CAPACITY, load);
      }
      const { move, settle } = travel(GRAINS[key], open, u, h, uStar, dt);
      const passing = move > 0 ? whole(bed.rest[i], key, cell[key] * move) : cell[key];
      const caught = open > 0 ? settleInto(pocket, cell, key, whole(bed.restCaught[i], key, passing * settle)) : 0;
      const onward = move > 0 ? passing - caught : 0;
      cell[key] -= caught + onward;
      next[key] += onward;
      moved ||= caught + onward > 0;
    }
  }
  return moved;
}

/** Een trekking die in stukken opgebruikt kan worden: na elke vraag is de rest weer gelijk verdeeld. */
function makeDraw(value) {
  return (p) => {
    const hit = value < p;
    value = hit ? value / p : (value - p) / (1 - p);
    return hit;
  };
}

/** Eén stap van één vondst; vult de lijsten in `events` aan. */
function moveFind(bed, parcel, field, lanes, lastCell, draw, dt, steps, events) {
  const kind = FINDS[parcel.type];
  // in een scheve goot is het water per baan anders van diepte en snelheid
  const { depthFactor } = field.bands[parcel.band];
  const { speed: speedFactor, shear: uStarFactor } = laneGrip(field.bands[parcel.band]);
  /** Hoe vol het vak is waar deze vondst langs komt: in een scheve goot telt zijn eigen baan. */
  const fillOf = (pocket) => {
    const fill = inPocket(pocket) / CAPACITY;
    return lanes ? Math.min(1, spread(lanes, fill).of(lanes[parcel.band])) : fill;
  };

  if (parcel.where === 'pocket') {
    const k = parcel.pocket;
    const { finds } = bed.pockets[k];
    const exposure = (1 - fillOf(bed.pockets[k])) * S.goldExposureGain + S.goldExposureBase;
    if (!draw(chance(releaseRate(kind, field.pockets[k].uStarPocket * uStarFactor, exposure), dt))) return;
    finds.splice(finds.indexOf(parcel.id), 1);
    Object.assign(parcel, { where: 'transit', cell: lastCell[k], pocket: -1 });
    events.released.push(parcel.id);
    events.moved = true;
    return;
  }

  if (parcel.inClay && field.cells[parcel.cell].u * speedFactor > 0 && draw(chance(S.clayBreakRate, dt))) {
    parcel.inClay = false;
    const cell = bed.cells[parcel.cell];
    if (cell.clay > 0) { cell.clay--; cell.light++; } // de klont wordt zand
  }

  for (let n = 0; n < steps; n++) {
    const { u, h, uStar, pocket: k } = field.cells[parcel.cell];
    const pocket = parcel.inClay ? undefined : bed.pockets[k]; // in een klont wordt een vondst niet gevangen
    const open = pocket ? openness(fillOf(pocket), inCell(bed.cells[parcel.cell])) : 0;
    const { move, settle } = travel(parcel.inClay ? GRAINS.clay : kind, open, u * speedFactor, h * depthFactor, uStar * uStarFactor, dt / steps);
    if (move > 0 && !draw(move)) continue;
    if (draw(settle)) {
      pocket.finds.push(parcel.id);
      Object.assign(parcel, { where: 'pocket', pocket: k });
      events.captured.push(parcel.id);
      events.moved = true;
      return;
    }
    if (move > 0) {
      parcel.cell++;
      events.moved = true;
    }
    if (parcel.cell === G.cells) {
      Object.assign(parcel, { where: 'tailings', cell: -1 });
      events.lost.push(parcel.id);
      return;
    }
  }
}

/**
 * Eén tijdstap van het sediment. Werkt `bed` en `parcels` bij en geeft de nummers van de vondsten
 * die in deze stap gevangen, losgeraakt of verloren zijn, en in `moved` of er een korrel of vondst van zijn plaats kwam.
 */
export function stepSediment(bed, parcels, field, rng, dt) {
  const lastCell = [];
  field.cells.forEach(({ pocket }, i) => { if (pocket >= 0) lastCell[pocket] = i; });
  // hooguit één cel per deelstap, ook in de snelste baan
  const fastestBand = Math.max(1, ...field.bands.map((band) => laneGrip(band).speed));
  const fastest = Math.max(...field.cells.map((c) => c.u)) * fastestBand * FASTEST;
  const steps = Math.max(1, Math.ceil((fastest * dt) / G.cellLength));

  const lanes = tiltedLanes(field);
  const events = { captured: [], released: [], lost: [], moved: releaseGrains(bed, field, lanes, lastCell, dt) };
  for (let n = 0; n < steps; n++) {
    if (moveGrains(bed, field, lanes, dt / steps)) events.moved = true;
  }

  const inOrder = parcels.filter((p) => p.where !== 'tailings').sort((a, b) => a.id - b.id);
  for (const parcel of inOrder) moveFind(bed, parcel, field, lanes, lastCell, makeDraw(rng.next()), dt, steps, events);
  return events;
}
