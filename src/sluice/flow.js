// De stroming door de goudwasgoot: debiet, diepte, stuwing, golf en beschutting achter de riffles.
// s loopt langs de goot (0 = inloop), x in de breedte (0 = midden). Een positieve `roll` legt de kant met positieve x laag.
import { SLUICE } from './config.js';

const G = SLUICE.geometry;
const F = SLUICE.tuning.flow;
const RAD = Math.PI / 180;
const FLOW_LAW = 5 / 3; // debiet gaat met diepte^(5/3) (Manning)

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Breedte van de goot op plek s: de inloop loopt toe. */
const widthAt = (s) => lerp(G.inletWidth, G.width, clamp(s / G.inletTaper, 0, 1));

/** Nummer van het vak op plek s: 0 = ribbelmat, 1..8 = achter de riffles, -1 = geen vak. */
function pocketAt(s) {
  if (s < G.zones.mat[1]) return 0;
  const [start, end] = G.zones.riffles;
  if (s < start || s >= end) return -1;
  return 1 + Math.min(G.riffleCount - 1, Math.floor((s - start) / G.riffleSpacing));
}

// wat aan elke cel vastligt
const LAYOUT = Array.from({ length: G.cells }, (_, i) => {
  const s = (i + 0.5) * G.cellLength;
  return { s, w: widthAt(s), pocket: pocketAt(s) };
});
const POCKET_CELLS = Array.from({ length: SLUICE.pockets.count }, (_, k) => LAYOUT.flatMap((c, i) => (c.pocket === k ? [i] : [])));
const RIFFLE_CELLS = POCKET_CELLS.slice(1).flat();

const average = (cells, indices, key) => indices.reduce((sum, i) => sum + cells[i][key], 0) / indices.length;

export function newFlowState() {
  return { Q: 0, pond: 0 };
}

/** Het debiet dat de goot zou krijgen als er geen schep in de weg zat. */
function freeInflow(setup, site) {
  const hIn = Math.min(G.wall, clamp(-setup.zUp, 0, G.wall) * (1 + F.inletDivertGain * clamp(setup.divert, 0, 1)));
  const yaw = clamp(setup.yaw, -SLUICE.setup.yawMax, SLUICE.setup.yawMax) * RAD;
  const speed = clamp(site.speed, 0, F.siteSpeedMax);
  return F.weir * hIn * (F.speedGain * speed * Math.cos(yaw) + F.headGain * Math.sqrt(F.gravity * hIn));
}

/** Werkt debiet en opgehoopt water één stap bij. Bij elke stapgrootte stabiel. */
function advance(state, setup, site, scoopBlock, dt) {
  if (!(dt > 0)) return;
  const free = freeInflow(setup, site);
  const blocked = free * F.scoopBlockGain * scoopBlock;
  // de schep bepaalt hoeveel water erachter kan staan. Past er minder achter dan er staat, dan loopt het teveel
  // door de goot; is het vol, dan gaat nieuw tegengehouden water om de goot heen.
  const room = F.pondMax * scoopBlock;
  const released = Math.max(0, state.pond - room) * (1 - Math.exp(-dt / F.surge));
  state.pond = state.pond > room ? state.pond - released : Math.min(room, state.pond + blocked * dt);
  const target = free - blocked + released / dt;
  state.Q += (target - state.Q) * (1 - Math.exp(-dt / F.response));
  if (free === 0 && state.Q < F.dryFlow) state.Q = 0;
}

/** Diepte en aandeel van de drie banen bij een scheef liggende goot. */
function computeBands(h, roll) {
  const depths = Array.from({ length: G.lanes }, (_, k) => {
    const x = ((k + 0.5) / G.lanes - 0.5) * G.width;
    return clamp(h + Math.tan(roll * RAD) * x, 0, G.wall);
  });
  const weights = depths.map((d) => d ** FLOW_LAW);
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(h > 0 && total > 0)) return depths.map(() => ({ depthFactor: 1, share: 1 / G.lanes }));
  return depths.map((d, k) => ({ depthFactor: d / h, share: weights[k] / total }));
}

/**
 * Het water in één baan ten opzichte van waterpas: `speed` is de snelheid, `shear` de schuifsnelheid aan de bodem.
 * Een baan zonder water geeft twee keer 0.
 */
export function laneGrip({ share, depthFactor }) {
  if (!(depthFactor > 0)) return { speed: 0, shear: 0 };
  const speed = (share * G.lanes) / depthFactor;
  return { speed, shear: speed / depthFactor ** (1 / 6) };
}

/**
 * Eén tijdstap van de stroming. Werkt `state` bij en geeft het stromingsbeeld.
 * `site.drop` is het verval: zoveel lager ligt het beekwater bij de uitloop dan bij de inloop (m).
 * `pitch` is in graden, `Q` en `overflow` in m³/s. `u × h × w` van een cel is wat er binnen de wanden blijft.
 */
export function computeFlow(state, setup, site, bed, dt) {
  const outletBlock = clamp(bed.outletBlock, 0, 1);
  advance(state, setup, site, clamp(bed.scoopBlock, 0, 1), dt);
  const Q = state.Q;

  const drop = Number.isFinite(site.drop) ? site.drop : 0;
  const pitch = clamp(Math.asin(clamp((setup.zUp - setup.zDown + drop) / G.length, -1, 1)) / RAD, SLUICE.setup.pitchMin, SLUICE.setup.pitchMax);
  const slope = Math.max(F.minSlope, Math.sin(pitch * RAD));
  const normalDepth = (w) => (((Q / w) * F.manning) / Math.sqrt(slope)) ** 0.6;

  // een verstopte uitloop geeft daar extra diepte, die stroomopwaarts afneemt
  const hEnd = normalDepth(G.width);
  const rise = hEnd * F.outletBlockGain * outletBlock;
  const reach = (hEnd + rise) / slope;
  // ligt de uitloop onder het beekwater, dan staat daar een vlakke plas
  const tail = Math.max(0, -setup.zDown);
  const poolDepth = (s) => tail - Math.sin(pitch * RAD) * (G.length - s);

  let overflow = 0;
  const cells = LAYOUT.map(({ s, w, pocket }) => {
    const level = Math.max(0, normalDepth(w) + rise * Math.max(0, 1 - (G.length - s) / reach), poolDepth(s));
    if (level === 0) return { s, w, h: 0, u: 0, uStar: 0, pocket };
    const h = Math.min(G.wall, level);
    overflow = Math.max(overflow, Q * (1 - h / level)); // het deel boven de wand loopt eroverheen
    const u = Q / w / level;
    // uit de wrijving van het water zelf: opgestuwd, traag water trekt minder aan de bodem
    const uStar = (Math.sqrt(F.gravity) * F.manning * u) / h ** (1 / 6);
    return { s, w, h, u, uStar, pocket };
  });

  const pockets = POCKET_CELLS.map((indices, k) => {
    const h = average(cells, indices, 'h');
    const fill = clamp(bed.fill[k], 0, 1);
    const deep = Math.max(0, h / (F.bedDeepRiffles * G.riffleHeight) - 1);
    const bedFactor = Math.min(1, (F.bedBase + F.bedFill * fill * fill) * (1 + F.bedDeep * deep));
    return { bedFactor, uStarPocket: average(cells, indices, 'uStar') * bedFactor, h, u: average(cells, indices, 'u'), fill };
  });

  const roll = clamp(setup.roll, -SLUICE.setup.rollMax, SLUICE.setup.rollMax);
  return { Q, pitch, overflow, cells, pockets, bands: computeBands(Q > 0 ? average(cells, RIFFLE_CELLS, 'h') : 0, roll), dry: Q === 0 };
}

/** Verandering per meter van een celwaarde, gemeten over de buren. */
function gradient(cells, i, key) {
  const a = cells[Math.max(0, i - 1)], b = cells[Math.min(cells.length - 1, i + 1)];
  return (b[key] - a[key]) / (b.s - a.s);
}

/**
 * De stroming op één punt, vloeiend tussen cellen en banen. hRel: 0 = bodem, 1 = oppervlak.
 * u langs de goot, v in de breedte, w omhoog (m/s); turbulence is de grootte van de werveling in m/s.
 */
export function sampleFlow(field, s, x, hRel) {
  const { cells, bands, pockets } = field;
  const sIn = clamp(s, 0, G.length);
  const pocket = pocketAt(sIn);
  const still = { u: 0, v: 0, w: 0, depth: 0, turbulence: 0, pocket };

  const at = clamp(sIn / G.cellLength - 0.5, 0, cells.length - 1);
  const i = Math.min(cells.length - 2, Math.floor(at));
  const along = (key) => lerp(cells[i][key], cells[i + 1][key], at - i);
  const slopeOf = (key) => lerp(gradient(cells, i, key), gradient(cells, i + 1, key), at - i);

  // de baan waarin het punt ligt: dieper en sneller aan de lage kant
  const width = along('w');
  const xIn = clamp(x, -width / 2, width / 2);
  const lane = clamp((xIn / width + 0.5) * G.lanes - 0.5, 0, G.lanes - 1);
  const k = Math.min(G.lanes - 2, Math.floor(lane));
  const laneSpeed = (band) => laneGrip(band).speed;
  const depth = Math.min(G.wall, along('h') * lerp(bands[k].depthFactor, bands[k + 1].depthFactor, lane - k));
  if (!(depth > 0)) return still;
  if (field.dry) return { ...still, depth }; // stilstaand beekwater bij een verdronken uitloop
  const cellSpeed = along('u');
  const speed = cellSpeed * lerp(laneSpeed(bands[k]), laneSpeed(bands[k + 1]), lane - k);

  const z = clamp(hRel, 0, 1);
  let u = speed * (1 + F.profile) * z ** F.profile; // gemiddeld over de diepte precies `speed`
  const v = (u * xIn * slopeOf('w')) / width; // met de toelopende wanden mee
  let w = u * z * slopeOf('h'); // met het wateroppervlak mee
  let turbulence = along('uStar');

  // achter een riffle: beschutting en een rol water die bij de bodem terugstroomt
  if (pocket > 0) {
    const p = (sIn - G.zones.riffles[0]) / G.riffleSpacing - (pocket - 1); // 0 = tegen de riffle, 1 = bij de volgende
    const open = 1 - pockets[pocket].fill ** 2;
    const lee = open * Math.sin(Math.PI * p) ** 2;
    const top = Math.min(0.6, G.riffleHeight / depth); // bovenkant van de riffle; bij heel ondiep water lager
    const zr = Math.min(1, z / top);
    u *= 1 - lee * (1 - smooth(zr));
    // de rol volgt uit één stroomfunctie, zodat terug, omhoog, vooruit en omlaag bij elkaar passen
    const strength = (F.eddy * speed) / 0.19245; // 0.19245 = grootste waarde van 2z(1-z)(1-2z)
    u -= strength * lee * 2 * zr * (1 - zr) * (1 - 2 * zr);
    w += strength * open * Math.PI * Math.sin(2 * Math.PI * p) * (zr * (1 - zr)) ** 2 * ((top * depth) / G.riffleSpacing);
    turbulence *= 1 + lee * (1 - smooth(z / (2 * top)));
  }

  const limit = 2 * cellSpeed;
  return { u: clamp(u, -limit, limit), v: clamp(v, -limit, limit), w: clamp(w, -limit, limit), depth, turbulence, pocket };
}

/** Kans (0..1) dat de goot verschuift: alleen zonder ballast, bij te snel water of te scheef liggen. */
export function driftRisk(field, setup) {
  if (setup.ballast) return 0;
  const fastest = field.cells.reduce((max, c) => Math.max(max, c.u), 0);
  const bySpeed = fastest / F.driftSpeed - 1;
  const byRoll = (Math.abs(setup.roll) - F.driftRoll) / (SLUICE.setup.rollMax - F.driftRoll);
  return clamp(Math.max(bySpeed, byRoll), 0, 1);
}
