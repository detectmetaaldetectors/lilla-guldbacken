// De korrels die in de goottekening met het water meegaan. Ze komen uit de lading per cel van het rekenmodel: waar
// het model korrels toevoegt (de schep, een vak dat loslaat) komt er een getekende korrel bij, waar het er weghaalt
// (een vak dat vangt) zakt er een weg. Daartussen reist elke korrel met dezelfde snelheid als in het model:
// licht zand snel en hoog, zwart zand traag en laag, grind en klei rollend over de bodem.
// De rijen liggen vast; per beeld wordt er niets nieuws aangemaakt.
import { SLUICE, BULK } from './config.js';
import { floorAt, widthAt } from './view2d-bed.js';
import { CELLS, KINDS, LANES, LIGHT, HEAVY, GRAVEL } from './view2d-sense.js';

const G = SLUICE.geometry;
const CARRY = BULK.map((key) => SLUICE.tuning.sediment.carry[key]); // deel van de watersnelheid, zoals in het rekenmodel
const [FREE, RIDING, SINKING, FALLING] = [0, 1, 2, 3];
const GENTLE = 0.8; // per seconde: zo snel trekt een verschil met de echte lading bij
const SETTLE = 0.2; // s: over zo lang wordt de lading uitgesmeerd, anders springt elke korrel van het model van cel naar cel
const DEBT_MOST = 3;
const BORN_MOST = 24; // per stap
const SINK = 0.25; // s waarin een korrel in het zand wegzakt
const RISE = 0.2; // s waarin een korrel opkomt of uit de schep naar zijn hoogte zakt
const FALL = 0.5; // s die een korrel na de uitloop hooguit nog valt
const FALL_PULL = 2.4; // m/s²: trager dan echt, anders is het vallen niet te zien
const LIFT_AT = 0.9; // m/s: bij deze snelheid danst het zand op volle hoogte

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

export function makeGrains(most) {
  return {
    most,
    state: new Uint8Array(most),
    kind: new Uint8Array(most),
    s: new Float32Array(most),
    across: new Float32Array(most), // plek over de breedte, -1/2..1/2
    seed: new Float32Array(most),
    age: new Float32Array(most),
    clock: new Float32Array(most), // tijd in het wegzakken of het vallen
    pace: new Float32Array(most), // snelheid bij het verlaten van de goot
    high: new Uint8Array(most), // 1 = kwam uit de schep en begint bij het oppervlak
    count: new Uint16Array(CELLS * KINDS),
    debt: new Float32Array(CELLS * KINDS),
    kill: new Uint8Array(CELLS * KINDS),
    load: new Float32Array(CELLS * KINDS), // de lading per cel en soort, uitgesmeerd in de tijd
    before: new Float32Array(CELLS * KINDS), // dezelfde van het vorige beeld
    per: 1, // korrels van het model per getekende korrel
    cursor: 0,
  };
}

const cellOf = (s) => Math.min(CELLS - 1, Math.max(0, Math.floor(s / G.cellLength)));

/** Hoe snel de baan op deze plek over de breedte stroomt, ten opzichte van waterpas. */
function laneSpeedAt(sense, across) {
  const lane = clamp((across + 0.5) * LANES - 0.5, 0, LANES - 1);
  const low = Math.min(LANES - 2, Math.floor(lane));
  return sense.laneSpeed[low] + (sense.laneSpeed[low + 1] - sense.laneSpeed[low]) * (lane - low);
}

/** Zet een nieuwe korrel in cel i. Geeft of er nog een vrije plek was. */
function born(grains, sense, budget, i, kind, high, random) {
  for (let tries = 0; tries < budget.grains; tries++) {
    const n = grains.cursor;
    grains.cursor = (grains.cursor + 1) % budget.grains;
    if (grains.state[n] !== FREE) continue;
    grains.state[n] = RIDING;
    grains.kind[n] = kind;
    grains.s[n] = (i + random()) * G.cellLength;
    // meer water in een baan brengt er ook meer korrels
    let pick = random(), lane = 0;
    while (lane < LANES - 1 && pick > sense.laneShare[lane]) pick -= sense.laneShare[lane++];
    grains.across[n] = (lane + random()) / LANES - 0.5;
    grains.seed[n] = random();
    grains.age[n] = 0;
    grains.high[n] = high ? 1 : 0;
    return true;
  }
  return false;
}

/** Begint opnieuw: in elke cel zoveel korrels als er nu onderweg zijn. */
export function resetGrains(grains, sense, budget, random) {
  const { load } = grains;
  grains.state.fill(FREE);
  grains.debt.fill(0);
  load.set(sense.load);
  grains.before.set(sense.load);
  let total = 0;
  for (let at = 0; at < CELLS * KINDS; at++) total += sense.mobile[at] ? sense.load[at] : 0;
  grains.per = Math.max(1, total / budget.grains);
  for (let at = 0; at < CELLS * KINDS; at++) {
    if (!sense.mobile[at]) continue;
    const want = load[at] / grains.per;
    for (let n = Math.floor(want + random()); n > 0; n--) born(grains, sense, budget, Math.floor(at / KINDS), at % KINDS, false, random);
  }
}

/** Zet de korrels `dt` seconden verder en houdt hun aantal bij de lading van het model. */
export function stepGrains(grains, sense, budget, dt, pouring, random) {
  const { load, count, debt, kill } = grains;
  const settle = 1 - Math.exp(-dt / SETTLE);
  let total = 0;
  for (let at = 0; at < CELLS * KINDS; at++) {
    load[at] += (sense.load[at] - load[at]) * settle;
    total += sense.mobile[at] ? load[at] : 0;
  }
  grains.per = Math.max(1, total / budget.grains);
  const { per } = grains;

  count.fill(0);
  for (let n = 0; n < budget.grains; n++) {
    const state = grains.state[n];
    if (state === FREE) continue;
    if (state === RIDING) {
      const i = cellOf(grains.s[n]);
      const kind = grains.kind[n];
      const speed = sense.mobile[i * KINDS + kind] ? CARRY[kind] * sense.u[i] * laneSpeedAt(sense, grains.across[n]) * (0.85 + 0.3 * grains.seed[n]) : 0;
      grains.s[n] += speed * dt;
      grains.age[n] += dt;
      if (grains.s[n] >= G.length) {
        grains.state[n] = FALLING;
        grains.clock[n] = 0;
        grains.pace[n] = speed;
      } else count[cellOf(grains.s[n]) * KINDS + kind]++;
    } else {
      grains.clock[n] += dt;
      if (grains.clock[n] > (state === SINKING ? SINK : FALL)) grains.state[n] = FREE;
    }
  }

  // per cel en soort: wat het model erbij deed of weghaalde is wat er uitging, min wat er inkwam, plus wat er meer ligt
  let births = 0;
  for (let i = 0; i < CELLS; i++) {
    for (let kind = 0; kind < KINDS; kind++) {
      const at = i * KINDS + kind;
      const out = sense.mobile[at] ? (load[at] * CARRY[kind] * sense.u[i]) / G.cellLength : 0;
      const into = i > 0 && sense.mobile[at - KINDS] ? (load[at - KINDS] * CARRY[kind] * sense.u[i - 1]) / G.cellLength : 0;
      const want = sense.mobile[at] ? load[at] / per : 0;
      const change = ((out - into) * dt + load[at] - grains.before[at]) / per + GENTLE * (want - count[at]) * dt;
      grains.before[at] = load[at];
      debt[at] = clamp(debt[at] + change, -DEBT_MOST, DEBT_MOST);
      while (debt[at] >= 1 && births < BORN_MOST && born(grains, sense, budget, i, kind, i === 0 && pouring, random)) {
        debt[at] -= 1;
        births++;
      }
      kill[at] = 0;
      if (debt[at] > -1) continue;
      if (count[at] > 0) {
        kill[at] = Math.min(count[at], Math.floor(-debt[at]));
        debt[at] += kill[at];
      } else if (i < CELLS - 1) { // de korrel die hier weg moest is al een cel verder
        debt[at + KINDS] += debt[at];
        debt[at] = 0;
      }
    }
  }
  for (let n = 0; n < budget.grains; n++) {
    if (grains.state[n] !== RIDING) continue;
    const at = cellOf(grains.s[n]) * KINDS + grains.kind[n];
    if (kill[at] === 0) continue;
    kill[at]--;
    grains.state[n] = SINKING;
    grains.clock[n] = 0;
  }
}

/** De diepte van het water op plek s. */
function depthAt(sense, s) {
  const at = clamp(s / G.cellLength - 0.5, 0, CELLS - 1);
  const i = Math.min(CELLS - 2, Math.floor(at));
  return sense.hShown[i] + (sense.hShown[i + 1] - sense.hShown[i]) * (at - i);
}

/** De hoogte van korrel n boven de bodem van de goot, in meters. */
function heightOf(grains, sense, n, time) {
  const s = Math.min(G.length, grains.s[n]);
  const i = cellOf(s);
  const kind = grains.kind[n];
  const base = floorAt(sense, s);
  const room = Math.max(0, depthAt(sense, s) - base);
  let z = base + 0.0012;
  if (sense.mobile[i * KINDS + kind]) {
    const lift = clamp(sense.u[i] / LIFT_AT, 0.15, 1.25);
    const bob = 0.5 + 0.5 * Math.sin(grains.seed[n] * 40 + time * (5 + 7 * grains.seed[n]));
    if (kind === LIGHT) z = base + room * (0.1 + 0.5 * lift * bob);
    else if (kind === HEAVY) z = base + room * (0.02 + 0.15 * lift * bob * bob);
    else z = base + 0.003;
  }
  if (grains.age[n] < RISE) z = grains.high[n] ? z + (room * 0.95 - (z - base)) * (1 - grains.age[n] / RISE) : base + (z - base) * (grains.age[n] / RISE);
  if (grains.state[n] === SINKING) z = base + (z - base) * (1 - grains.clock[n] / SINK);
  return z;
}

/** Hoe groot korrel n nu getekend wordt (0..1): hij komt op en zakt weg. */
function sizeOf(grains, n) {
  if (grains.state[n] === SINKING) return 1 - grains.clock[n] / SINK;
  if (grains.state[n] === FALLING) return 1 - 0.5 * (grains.clock[n] / FALL);
  return grains.high[n] ? 1 : Math.min(1, 0.4 + (0.6 * grains.age[n]) / RISE);
}

const COLOR_OF = ['sand', 'black', 'gravel', 'clay'];
const SHADE_OF = ['sandShade', 'blackLight', 'gravelDark', 'clayDark'];

/**
 * De korrels van opzij, in het vlak van de goot. `room` is hoe ver een korrel na de uitloop kan vallen (in punten).
 * Zand is een stipje; grind en klei zijn rondjes met een vlekje dat meedraait, zodat je ze ziet rollen.
 */
export function drawGrainsSide(ctx, lay, pal, grains, sense, budget, time, room) {
  for (let kind = 0; kind < KINDS; kind++) {
    const coarse = kind >= GRAVEL;
    const base = (coarse ? 1.7 : 2) * lay.px;
    for (let pass = 0; pass < 2; pass++) {
      // zand: eerst een schaduwrandje, dan de korrel; grof: eerst het rondje, dan het vlekje dat meedraait
      ctx.fillStyle = pal[(pass === 0) === coarse ? COLOR_OF[kind] : SHADE_OF[kind]];
      if (coarse) ctx.beginPath();
      for (let n = 0; n < budget.grains; n++) {
        if (grains.state[n] === FREE || grains.kind[n] !== kind) continue;
        const size = base * sizeOf(grains, n) * (0.85 + 0.3 * grains.seed[n]);
        let x = grains.s[n] * lay.X;
        let y = -heightOf(grains, sense, n, time) * lay.K;
        if (grains.state[n] === FALLING) {
          const t = grains.clock[n];
          x = lay.Lp + grains.pace[n] * t * lay.X;
          y = Math.min(room, y + 0.5 * FALL_PULL * t * t * lay.K);
          if (y >= room) continue;
        }
        if (!coarse) ctx.fillRect(x - size / 2 + (pass === 0 ? 0.7 : 0), y - size / 2 + (pass === 0 ? 0.7 : 0), size, size);
        else if (pass === 0) { ctx.moveTo(x + size, y - size); ctx.arc(x, y - size, size, 0, Math.PI * 2); }
        else {
          const turn = x / Math.max(1, size);
          ctx.moveTo(x + Math.cos(turn) * size * 0.4 + size * 0.42, y - size + Math.sin(turn) * size * 0.4);
          ctx.arc(x + Math.cos(turn) * size * 0.4, y - size + Math.sin(turn) * size * 0.4, size * 0.42, 0, Math.PI * 2);
        }
      }
      if (coarse) ctx.fill();
    }
  }
}

/** Dezelfde korrels van boven, in het vlak van de goot. */
export function drawGrainsTop(ctx, lay, pal, grains, budget) {
  for (let kind = 0; kind < KINDS; kind++) {
    const base = (kind >= GRAVEL ? 2.5 : 1.7) * lay.px;
    ctx.fillStyle = pal[COLOR_OF[kind]];
    for (let n = 0; n < budget.grains; n++) {
      if (grains.state[n] === FREE || grains.kind[n] !== kind) continue;
      const falling = grains.state[n] === FALLING;
      const s = falling ? G.length + grains.pace[n] * grains.clock[n] : grains.s[n];
      const size = base * sizeOf(grains, n) * (0.85 + 0.3 * grains.seed[n]);
      ctx.fillRect(s * lay.X - size / 2, grains.across[n] * 0.88 * widthAt(s) * lay.Y - size / 2, size, size);
    }
  }
}
