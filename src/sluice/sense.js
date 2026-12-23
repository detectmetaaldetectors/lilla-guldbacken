// Leest de goot uit voor de tekening en zet alles in vaste rijen getallen. Dit is de enige plek van de tekening die
// de sessie en het stromingsbeeld aanraakt, en hij verandert ze niet. `senseSlow` vraagt een paar keer per seconde
// wat het rekenmodel alleen in losse objecten geeft (bedState, laneFill, sampleFlow); `senseFrame` loopt elk beeld
// en maakt niets nieuws aan.
import { SLUICE, BULK } from './config.js';
import { sampleFlow, laneGrip } from './flow.js';
import { bedState, laneFill, mobility } from './sediment.js';

const G = SLUICE.geometry;
export const CELLS = G.cells;
export const POCKETS = SLUICE.pockets.count;
export const LANES = G.lanes;
export const KINDS = BULK.length; // 0 licht zand, 1 zwart zand, 2 grind, 3 klei
export const [LIGHT, HEAVY, GRAVEL, CLAY] = [0, 1, 2, 3];

// het rooster van proefpunten voor de strepen in het water
export const COLS = 23; // langs de goot
export const ROW_AT = [0.3, 0.55, 0.8, 0.97]; // hoogte in het water, 0 = bodem en 1 = oppervlak
export const ROWS = ROW_AT.length;
export const TOP_COLS = 15; // van boven: per baan
const TOP_AT = 0.85;

const HISTORY = 128; // zoveel stappen van 1/30 s onthoudt de tekening van het debiet
const HISTORY_STEP = 1 / 30;
const EASE = 6; // per seconde: zo snel trekt wat getekend is naar de echte stand
const ROLL_FULL = 0.02; // m/s op en neer achter een riffle waarbij de werveling op volle grootte is
const BLOWN_FROM = 1; // beweeglijkheid van stof waarbij de werveling begint te scheuren
const BLOWN_GONE = 1.9; // en waarbij hij weg is
const SMALLEST_FLOW = 1e-9;
const RAD = Math.PI / 180;

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

export function makeSense() {
  return {
    known: null, // de sessie waar de rijen bij horen
    flowing: false, // er stroomt water door de goot
    // per cel
    h: new Float32Array(CELLS), // diepte zoals het model hem geeft
    hShown: new Float32Array(CELLS), // dezelfde, met de reistijd van het water erin
    u: new Float32Array(CELLS),
    load: new Float32Array(CELLS * KINDS), // korrels onderweg per soort
    loadAll: new Float32Array(CELLS),
    mobile: new Uint8Array(CELLS * KINDS), // 1 = het water krijgt deze soort hier in beweging
    // per vak
    fill: new Float32Array(POCKETS),
    fillShown: new Float32Array(POCKETS),
    heavy: new Float32Array(POCKETS), // deel van het vak dat zwart zand is
    gravel: new Float32Array(POCKETS),
    roll: new Float32Array(POCKETS), // m/s: zo hard draait het water achter de riffle
    eddy: new Float32Array(POCKETS), // 0..1: hoe groot de werveling getekend wordt
    lanes: new Float32Array(POCKETS * LANES),
    lanesShown: new Float32Array(POCKETS * LANES),
    // per baan
    laneDepth: new Float32Array(LANES).fill(1),
    laneSpeed: new Float32Array(LANES).fill(1),
    laneShare: new Float32Array(LANES).fill(1 / LANES),
    crossSlope: 0, // m per m: zoveel dieper staat het water naar de kant met positieve x toe, door de scheefstand
    // proefpunten
    gridU: new Float32Array(COLS * ROWS),
    gridW: new Float32Array(COLS * ROWS),
    topU: new Float32Array(TOP_COLS * LANES),
    // uitloop
    block: 0,
    blockShown: 0,
    tailHeavy: 0, // deel van de hoop dat zwart zand is
    overflow: 0, // 0..1: zoveel loopt er over de rand
    speed: 0, // gemiddelde snelheid in de goot
    // debiet van de laatste seconden, voor de golf die door de goot reist
    history: new Float32Array(HISTORY),
    head: 0,
    since: 0,
  };
}

const grainsIn = (place) => place.light + place.heavy + place.gravel;

/** Wat een paar keer per seconde genoeg is: vulling, banen, proefpunten en wervelingen. */
export function senseSlow(sense, session, field) {
  const { bed } = session;
  const { fill, outletBlock } = bedState(bed);
  bed.pockets.forEach((pocket, k) => {
    const all = grainsIn(pocket);
    sense.fill[k] = fill[k];
    sense.heavy[k] = all > 0 ? pocket.heavy / all : 0;
    sense.gravel[k] = all > 0 ? pocket.gravel / all : 0;
  });
  sense.block = outletBlock;
  const pile = grainsIn(bed.tailings) + bed.tailings.clay;
  sense.tailHeavy = pile > 0 ? bed.tailings.heavy / pile : 0;
  // water ligt dwars over een scheve goot waterpas: hiermee rekent het model de diepte per baan uit
  sense.crossSlope = Math.tan(clamp(session.setup.roll, -SLUICE.setup.rollMax, SLUICE.setup.rollMax) * RAD);

  sense.flowing = Boolean(field) && !field.dry;
  if (!field) {
    sense.roll.fill(0);
    sense.eddy.fill(0);
    sense.gridU.fill(0);
    sense.gridW.fill(0);
    sense.topU.fill(0);
    sense.mobile.fill(0);
    sense.overflow = 0;
    for (let k = 0; k < POCKETS; k++) sense.lanes.fill(fill[k], k * LANES, (k + 1) * LANES);
    return;
  }

  laneFill(bed, field).forEach((lanes, k) => sense.lanes.set(lanes, k * LANES));
  field.bands.forEach((band, lane) => {
    sense.laneDepth[lane] = band.depthFactor;
    sense.laneSpeed[lane] = laneGrip(band).speed;
    sense.laneShare[lane] = band.share;
  });
  sense.overflow = field.Q > SMALLEST_FLOW ? clamp((3 * field.overflow) / field.Q, 0, 1) : 0;

  for (let c = 0; c < COLS; c++) {
    const s = ((c + 0.5) / COLS) * G.length;
    for (let r = 0; r < ROWS; r++) {
      const { u, w } = sampleFlow(field, s, 0, ROW_AT[r]);
      sense.gridU[c * ROWS + r] = u;
      sense.gridW[c * ROWS + r] = w;
    }
  }
  for (let c = 0; c < TOP_COLS; c++) {
    const s = ((c + 0.5) / TOP_COLS) * G.length;
    for (let lane = 0; lane < LANES; lane++) {
      const x = ((lane + 0.5) / LANES - 0.5) * G.width;
      sense.topU[c * LANES + lane] = sampleFlow(field, s, x, TOP_AT).u;
    }
  }

  // achter elke riffle: hoe hard het water op en neer gaat op halve riffelhoogte, een kwart en driekwart het vak in
  sense.roll[0] = 0;
  sense.eddy[0] = 0;
  for (let k = 1; k < POCKETS; k++) {
    const from = G.zones.riffles[0] + (k - 1) * G.riffleSpacing;
    const depth = field.pockets[k].h;
    const half = depth > 0 ? Math.min(0.3, (0.5 * G.riffleHeight) / depth) : 0;
    const up = sampleFlow(field, from + 0.25 * G.riffleSpacing, 0, half).w;
    const down = sampleFlow(field, from + 0.75 * G.riffleSpacing, 0, half).w;
    const roll = Math.max(0, (up - down) / 2);
    // waar het stof al uit het vak geblazen wordt, is er geen rustige werveling meer
    const blown = mobility('dust', field.pockets[k].uStarPocket);
    const calm = clamp((BLOWN_GONE - blown) / (BLOWN_GONE - BLOWN_FROM), 0, 1);
    sense.roll[k] = roll;
    sense.eddy[k] = clamp(roll / ROLL_FULL, 0, 1) * calm;
  }

  for (let i = 0; i < CELLS; i++) {
    for (let kind = 0; kind < KINDS; kind++) sense.mobile[i * KINDS + kind] = mobility(BULK[kind], field.cells[i].uStar) > 1 ? 1 : 0;
  }
}

/** Het debiet van `ago` seconden geleden. */
function flowBack(sense, ago) {
  const steps = clamp(ago / HISTORY_STEP, 0, HISTORY - 2);
  const whole = Math.floor(steps);
  const a = sense.history[(sense.head - whole + HISTORY * 2) % HISTORY];
  const b = sense.history[(sense.head - whole - 1 + HISTORY * 2) % HISTORY];
  return a + (b - a) * (steps - whole);
}

/**
 * Elk beeld: de korrels onderweg, het water per cel en wat er zacht naar zijn echte stand toe schuift.
 * `level` is hoeveel meter diepte er op het scherm per meter goot bij moet komen om het oppervlak waterpas te tekenen.
 */
export function senseFrame(sense, session, field, dt, level = 0) {
  const { cells } = session.bed;
  for (let i = 0; i < CELLS; i++) {
    const cell = cells[i];
    const at = i * KINDS;
    sense.load[at + LIGHT] = cell.light;
    sense.load[at + HEAVY] = cell.heavy;
    sense.load[at + GRAVEL] = cell.gravel;
    sense.load[at + CLAY] = cell.clay;
    sense.loadAll[i] = cell.light + cell.heavy + cell.gravel + cell.clay;
  }

  const flow = field ? field.Q : 0;
  sense.since = Math.min(sense.since + dt, HISTORY * HISTORY_STEP); // langer weg dan de rij lang is: alles is het water van nu
  while (sense.since >= HISTORY_STEP) {
    sense.since -= HISTORY_STEP;
    sense.head = (sense.head + 1) % HISTORY;
    sense.history[sense.head] = flow;
  }

  let speed = 0;
  for (let i = 0; i < CELLS; i++) {
    sense.h[i] = field ? field.cells[i].h : 0;
    sense.u[i] = field ? field.cells[i].u : 0;
    speed += sense.u[i];
  }
  sense.speed = speed / CELLS;
  // het water van nu is bij de uitloop pas na de reistijd: zo loopt een golf of een droogte zichtbaar door de goot
  const pace = Math.max(0.15, sense.speed);
  for (let i = 0; i < CELLS; i++) {
    const then = flowBack(sense, ((i + 0.5) * G.cellLength) / pace);
    const ratio = flow > SMALLEST_FLOW ? clamp(then / flow, 0, 3) ** 0.6 : 1;
    sense.hShown[i] = Math.min(G.wall, sense.h[i] * ratio);
  }
  // Water loopt nooit bergop. Een plas (opgestuwd water, of beekwater in een verdronken uitloop) ligt in het echt
  // waterpas, maar de hoogten in de goot zijn groter getekend dan de helling, dus met de diepte van het model zou
  // hij op het scherm naar de uitloop toe omhoog lopen. Daarom staat het water in elke cel, van de uitloop terug,
  // minstens zo hoog als waterpas met de cel erna. Dat geldt altijd, wat het model ook geeft: waar het water gewoon
  // stroomt ligt het al hoger dan dat, en verandert er niets.
  const drop = G.cellLength * level;
  for (let i = CELLS - 2; i >= 0; i--) sense.hShown[i] = Math.max(sense.hShown[i], sense.hShown[i + 1] - drop);

  const ease = 1 - Math.exp(-EASE * dt);
  for (let k = 0; k < POCKETS; k++) sense.fillShown[k] += (sense.fill[k] - sense.fillShown[k]) * ease;
  for (let n = 0; n < POCKETS * LANES; n++) sense.lanesShown[n] += (sense.lanes[n] - sense.lanesShown[n]) * ease;
  sense.blockShown += (sense.block - sense.blockShown) * ease;
}

/** Een andere sessie, of opnieuw beginnen: niets schuift, alles staat meteen goed. */
export function senseReset(sense, session, field) {
  sense.known = session;
  sense.history.fill(field ? field.Q : 0);
  sense.since = 0;
  senseSlow(sense, session, field);
  sense.fillShown.set(sense.fill);
  sense.lanesShown.set(sense.lanes);
  sense.blockShown = sense.block;
}
