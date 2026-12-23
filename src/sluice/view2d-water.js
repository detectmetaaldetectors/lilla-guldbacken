// Het water in de goottekening: de beek, het water in de goot met zijn oppervlak, de strepen die met de stroming
// meegaan, de wervelingen achter de riffles, de waterval bij de uitloop en het water van boven gezien.
// Alles hier leest de rijen van view2d-sense.js; per beeld wordt er niets nieuws aangemaakt.
import { SLUICE } from './config.js';
import { hash } from './view2d-paint.js';
import { pocketFrom, widthAt, snapTop } from './view2d-bed.js';
import { CELLS, POCKETS, LANES, COLS, ROWS, ROW_AT, TOP_COLS } from './view2d-sense.js';

const G = SLUICE.geometry;
const [RIFFLES_FROM, RIFFLES_TO] = G.zones.riffles;
const EXPOSURE = 0.04; // s: zo lang is een streep "belicht"; sneller water geeft dus een langere streep
const WET = 0.0006; // m: ondieper dan dit is er geen water te zien
const SURFACE_ROW = 0.9; // strepen hierboven rijden op het oppervlak
const TURN = 300; // rad/s per m/s: zo snel draait een werveling
const TURN_MOST = 14; // rad/s
const STILL = 0.02; // m/s: langzamer dan dit is er geen streep

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

/** De strepen en de standen van de wervelingen. `most` en `mostTop` zijn de grootste aantallen strepen. */
export function makeWater(most, mostTop, random) {
  const water = {
    s: new Float32Array(most), row: new Float32Array(most),
    topS: new Float32Array(mostTop), topX: new Float32Array(mostTop),
    turn: new Float32Array(POCKETS),
  };
  for (let n = 0; n < most; n++) { water.s[n] = random() * G.length; water.row[n] = random(); }
  for (let n = 0; n < mostTop; n++) { water.topS[n] = random() * G.length; water.topX[n] = random() - 0.5; }
  for (let k = 0; k < POCKETS; k++) water.turn[k] = random() * 6;
  return water;
}

/** De diepte van het water op plek s, tussen de cellen in. */
function depthAt(sense, s) {
  const at = clamp(s / G.cellLength - 0.5, 0, CELLS - 1);
  const i = Math.min(CELLS - 2, Math.floor(at));
  return sense.hShown[i] + (sense.hShown[i + 1] - sense.hShown[i]) * (at - i);
}

/** Een waarde uit het rooster van proefpunten, vloeiend tussen de punten. `row` loopt van 0 tot 1 over de rijen. */
function fromGrid(grid, s, row) {
  const c = clamp((s / G.length) * COLS - 0.5, 0, COLS - 1);
  const c0 = Math.min(COLS - 2, Math.floor(c));
  const r = row * (ROWS - 1);
  const r0 = Math.min(ROWS - 2, Math.floor(r));
  const a = grid[c0 * ROWS + r0] + (grid[c0 * ROWS + r0 + 1] - grid[c0 * ROWS + r0]) * (r - r0);
  const b = grid[(c0 + 1) * ROWS + r0] + (grid[(c0 + 1) * ROWS + r0 + 1] - grid[(c0 + 1) * ROWS + r0]) * (r - r0);
  return a + (b - a) * (c - c0);
}

/** De snelheid van boven gezien op plek s en `across` (-1/2..1/2) over de breedte. */
function fromTop(sense, s, across) {
  const c = clamp((s / G.length) * TOP_COLS - 0.5, 0, TOP_COLS - 1);
  const c0 = Math.min(TOP_COLS - 2, Math.floor(c));
  const lane = clamp((across + 0.5) * LANES - 0.5, 0, LANES - 1);
  const l0 = Math.min(LANES - 2, Math.floor(lane));
  const a = sense.topU[c0 * LANES + l0] + (sense.topU[c0 * LANES + l0 + 1] - sense.topU[c0 * LANES + l0]) * (lane - l0);
  const b = sense.topU[(c0 + 1) * LANES + l0] + (sense.topU[(c0 + 1) * LANES + l0 + 1] - sense.topU[(c0 + 1) * LANES + l0]) * (lane - l0);
  return a + (b - a) * (c - c0);
}

/** De hoogte van een rij in het water (0 = bodem, 1 = oppervlak). */
function heightOf(row) {
  const r = row * (ROWS - 1);
  const r0 = Math.min(ROWS - 2, Math.floor(r));
  return ROW_AT[r0] + (ROW_AT[r0 + 1] - ROW_AT[r0]) * (r - r0);
}

/** Zet de strepen en de wervelingen `dt` seconden verder. */
export function stepWater(water, sense, budget, dt, random) {
  for (let n = 0; n < budget.streaks; n++) {
    water.s[n] += fromGrid(sense.gridU, water.s[n], water.row[n]) * dt;
    if (water.s[n] > G.length || water.s[n] < 0) { water.s[n] = random() * 0.03; water.row[n] = random(); }
  }
  for (let n = 0; n < budget.topStreaks; n++) {
    water.topS[n] += fromTop(sense, water.topS[n], water.topX[n]) * dt;
    if (water.topS[n] > G.length) { water.topS[n] = random() * 0.03; water.topX[n] = random() - 0.5; }
  }
  for (let k = 1; k < POCKETS; k++) water.turn[k] = (water.turn[k] + Math.min(TURN_MOST, sense.roll[k] * TURN) * dt) % (Math.PI * 2);
}

// ---- de beek ----

/** De hoogte van het beekwater op plek x: boven de goot hoger dan eronder, met kleine golfjes. */
export function streamLevel(lay, x, time) {
  const along = (x - lay.x0) / lay.Lp;
  const level = lay.waterUp + (lay.waterDown - lay.waterUp) * smooth(along);
  // de omleidstenen stuwen het water vlak voor de inloop op
  const before = (x - lay.x0 + 10 * lay.px) / (38 * lay.px);
  const heap = lay.heap * Math.exp(-before * before);
  const pace = time * (1.2 + lay.streamSpeed * 2.4);
  const ripple = (0.8 * Math.sin(x * 0.06 / lay.px - pace) + 0.45 * Math.sin(x * 0.14 / lay.px - pace * 1.7 + 1.3)) * lay.px * (0.5 + lay.streamSpeed * 0.6);
  return level - heap + ripple;
}

/** Het beekwater van opzij, met de glinsteringen die op de stroom meedrijven. */
export function drawStream(ctx, lay, pal, budget, time) {
  ctx.fillStyle = lay.streamFade;
  ctx.beginPath();
  ctx.moveTo(0, lay.secH);
  for (let x = 0; x <= lay.w + 6; x += 6) ctx.lineTo(x, streamLevel(lay, x, time));
  ctx.lineTo(lay.w, lay.secH);
  ctx.fill();
  ctx.strokeStyle = pal.glint;
  ctx.lineWidth = 1.2 * lay.px;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  for (let x = 0; x <= lay.w + 6; x += 6) ctx.lineTo(x, streamLevel(lay, x, time) + 0.6);
  ctx.stroke();
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = lay.px;
  ctx.beginPath();
  const run = time * lay.streamSpeed * lay.X * 0.5;
  for (let n = 0; n < budget.glints; n++) {
    const x = ((hash(n) * lay.w + run * (0.8 + 0.4 * hash(n + 9))) % (lay.w + 40)) - 20;
    const y = streamLevel(lay, x, time) + (3 + hash(n + 3) * 12) * lay.px;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (5 + lay.streamSpeed * 10) * lay.px, y + (streamLevel(lay, x + 10, time) - streamLevel(lay, x, time)));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Glinsteringen op de beek van boven, om de goot heen. */
export function drawTopStream(ctx, lay, pal, budget, time) {
  ctx.strokeStyle = pal.glint;
  ctx.lineWidth = lay.px;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  const run = time * lay.streamSpeed * lay.X * 0.5;
  for (let n = 0; n < budget.glints; n++) {
    const x = ((hash(n + 40) * lay.w + run * (0.8 + 0.4 * hash(n + 49))) % (lay.w + 40)) - 20;
    const y = lay.secH + (0.08 + 0.84 * hash(n + 43)) * lay.topH;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (6 + lay.streamSpeed * 12) * lay.px, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// ---- het water in de goot, in het vlak van de goot ----

/** Het oppervlak op plek s in meters boven de bodem van de goot, met de golfjes erop. */
function surfaceAt(sense, i, time) {
  const h = sense.hShown[i];
  if (h < WET) return 0;
  const s = (i + 0.5) * G.cellLength;
  const u = sense.u[i];
  const travelling = Math.min(0.0012, 0.05 * h) * clamp(u / 0.8, 0.15, 1.6) * Math.sin(s * 70 - time * (4 + u * 9));
  // boven de riffles staat een vaste golf, hoger naarmate het water ondieper en sneller is
  const over = s > RIFFLES_FROM - 0.02 && s < RIFFLES_TO + 0.02;
  const standing = over ? 0.0011 * Math.min(1.5, u) * Math.min(1, 0.02 / h) * Math.cos(((s - RIFFLES_FROM) / G.riffleSpacing) * Math.PI * 2 - 0.9) : 0;
  return Math.min(G.wall, h + travelling + standing);
}

/** Het pad van één aaneengesloten stuk water, van cel `a` tot en met cel `b`; `closed` sluit het langs de bodem. */
function waterRun(ctx, lay, sense, time, a, b, closed) {
  const cell = G.cellLength * lay.X;
  const left = a * cell, right = b === CELLS - 1 ? lay.Lp : (b + 1) * cell;
  // bij de inloop sluit het water aan op de beek; verderop begint een plas op niets
  const lead = a === 0 ? Math.max(surfaceAt(sense, 0, time), lay.headIn) : 0;
  if (closed) ctx.moveTo(left, 0);
  else ctx.moveTo(left, -lead * lay.K);
  if (closed) ctx.lineTo(left, -lead * lay.K);
  // vloeiend van midden tot midden van de cellen
  for (let i = a; i < b; i++) {
    const here = -surfaceAt(sense, i, time) * lay.K, next = -surfaceAt(sense, i + 1, time) * lay.K;
    ctx.quadraticCurveTo((i + 0.5) * cell, here, (i + 1) * cell, (here + next) / 2);
  }
  ctx.lineTo((b + 0.5) * cell, -surfaceAt(sense, b, time) * lay.K);
  ctx.lineTo(right, b === CELLS - 1 ? -surfaceAt(sense, b, time) * lay.K : 0);
  if (closed) ctx.lineTo(right, 0);
}

/** Alle stukken water in de goot als één pad. */
function waterPath(ctx, lay, sense, time, closed) {
  ctx.beginPath();
  for (let i = 0, from = -1; i <= CELLS; i++) {
    const wet = i < CELLS && sense.hShown[i] >= WET;
    if (wet && from < 0) from = i;
    if (!wet && from >= 0) { waterRun(ctx, lay, sense, time, from, i - 1, closed); from = -1; }
  }
}

/** Het water in de goot: helder genoeg om de bodem en het zand te zien. */
export function drawBoxWater(ctx, lay, sense, time) {
  waterPath(ctx, lay, sense, time, true);
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = lay.boxWaterFade;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Het oppervlak als lichte lijn, met schuim waar het water over de rand loopt. */
export function drawBoxSurface(ctx, lay, pal, sense, time) {
  waterPath(ctx, lay, sense, time, false);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = pal.glint;
  ctx.lineWidth = 1.3 * lay.px;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // schuim op de rand waar het water eroverheen loopt
  if (sense.overflow > 0.02) {
    ctx.fillStyle = pal.foam;
    ctx.globalAlpha = 0.35 + 0.5 * sense.overflow;
    ctx.beginPath();
    for (let i = 0; i < CELLS; i++) {
      const bob = Math.sin(time * (6 + 5 * hash(i + 5)) + i * 2.1);
      if (sense.hShown[i] < G.wall * 0.985 || bob < 0.1 - sense.overflow) continue; // het spat hier en daar, niet overal tegelijk
      const x = (i + hash(i + 9) + 0.2 * bob) * G.cellLength * lay.X;
      const y = -G.wall * lay.K - bob * 1.5 * lay.px;
      const r = (0.5 + 0.6 * hash(i) + 0.4 * bob) * lay.px;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** De strepen in het water: elk zo lang als het water daar in een oogwenk aflegt. */
export function drawStreaks(ctx, lay, pal, water, sense, budget) {
  ctx.strokeStyle = pal.glint;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.3 : 0.6;
    ctx.lineWidth = (pass === 0 ? 0.8 : 1.1) * lay.px;
    ctx.beginPath();
    for (let n = 0; n < budget.streaks; n++) {
      const at = heightOf(water.row[n]);
      if ((at > SURFACE_ROW) !== (pass === 1)) continue;
      const s = water.s[n];
      const depth = depthAt(sense, s);
      const u = fromGrid(sense.gridU, s, water.row[n]);
      if (depth < WET || u < STILL) continue;
      const w = fromGrid(sense.gridW, s, water.row[n]);
      const x = s * lay.X, y = -at * depth * lay.K;
      ctx.moveTo(x, y);
      ctx.lineTo(x - u * EXPOSURE * lay.X, y + w * EXPOSURE * lay.K);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * De wervelingen achter de riffles: twee boogjes die ronddraaien, zo groot en zo snel als het water daar rolt.
 * In een vak dat vol zand ligt is er geen; waar het water te hard gaat, scheurt hij weg.
 */
export function drawEddies(ctx, lay, pal, water, sense) {
  ctx.strokeStyle = pal.glint;
  ctx.lineCap = 'round';
  const riffle = G.riffleHeight * lay.K;
  for (let k = 1; k < POCKETS; k++) {
    const size = sense.eddy[k];
    if (size < 0.04 || sense.hShown[Math.min(CELLS - 1, Math.round((pocketFrom(k) + 0.03) / G.cellLength))] < G.riffleHeight * 0.6) continue;
    const sand = sense.fillShown[k] * riffle;
    const rx = 0.3 * G.riffleSpacing * lay.X * (0.55 + 0.45 * size);
    const ry = Math.max(1.5, Math.min(rx * 0.72, (riffle * 1.25 - sand) * 0.5 * (0.55 + 0.45 * size)));
    const cx = (pocketFrom(k) + 0.42 * G.riffleSpacing) * lay.X;
    const cy = -sand - ry - 0.5;
    const from = water.turn[k], head = from + 4.6;
    ctx.lineWidth = 1.1 * lay.px;
    for (let part = 0; part < 3; part++) { // de staart vervaagt, de kop is het helderst
      ctx.globalAlpha = (0.25 + 0.3 * part) * size;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, from + part * 1.5, from + (part + 1) * 1.5 + 0.1);
      ctx.stroke();
    }
    // de pijlpunt wijst met de draaiing mee
    const hx = cx + Math.cos(head) * rx, hy = cy + Math.sin(head) * ry;
    const dx = -Math.sin(head) * rx, dy = Math.cos(head) * ry;
    const reach = (1.9 * lay.px) / Math.max(1, Math.hypot(dx, dy));
    ctx.beginPath();
    ctx.moveTo(hx - (dx * 1.1 + dy) * reach, hy - (dy * 1.1 - dx) * reach);
    ctx.lineTo(hx, hy);
    ctx.lineTo(hx - (dx * 1.1 - dy) * reach, hy - (dy * 1.1 + dx) * reach);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Het water dat bij de uitloop de beek in valt. Wordt in de gewone ruimte getekend. */
export function drawOutfall(ctx, lay, pal, sense, time) {
  const h = sense.hShown[CELLS - 1];
  if (h < WET) return;
  const topX = lay.x1 + h * lay.K * lay.sin, topY = lay.y1 - h * lay.K * lay.cos;
  const level = streamLevel(lay, lay.x1 + 8 * lay.px, time);
  const fall = level - lay.y1;
  if (fall < 2) return; // de uitloop ligt in het water: daar valt niets
  const reach = (5 + sense.u[CELLS - 1] * 16) * lay.px + fall * 0.3;
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = pal.boxWaterTop;
  ctx.beginPath();
  ctx.moveTo(lay.x1, lay.y1);
  ctx.lineTo(topX, topY);
  ctx.quadraticCurveTo(lay.x1 + reach * 0.9, topY, lay.x1 + reach, level);
  ctx.lineTo(lay.x1 + reach * 0.45, level);
  ctx.quadraticCurveTo(lay.x1 + reach * 0.4, lay.y1, lay.x1, lay.y1);
  ctx.fill();
  // schuim waar het neerkomt
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = pal.foam;
  ctx.beginPath();
  for (let n = 0; n < 5; n++) {
    const bob = Math.sin(time * (7 + n) + n * 2.4);
    const x = lay.x1 + reach * (0.45 + 0.2 * n) + bob * 2 * lay.px;
    const r = (1.2 + 0.9 * hash(n + 70) + 0.5 * bob) * lay.px;
    ctx.moveTo(x + r, level);
    ctx.arc(x, level + bob * lay.px * 0.6, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ---- van boven, in het vlak van de goot ----

/** Het water van boven: per strook zo blauw als het daar diep is. Een baan zonder water blijft kaal. */
export function drawTopWater(ctx, lay, pal, sense) {
  const parts = 10, strips = 6; // de eerste twee delen zijn precies de inloop die toeloopt
  ctx.fillStyle = pal.boxWaterLow;
  for (let part = 0; part < parts; part++) {
    const from = (part / parts) * G.length, to = ((part + 1) / parts) * G.length;
    const depth = depthAt(sense, (from + to) / 2);
    if (depth < WET) continue;
    for (let strip = 0; strip < strips; strip++) {
      const lane = clamp(((strip + 0.5) / strips) * LANES - 0.5, 0, LANES - 1);
      const low = Math.min(LANES - 2, Math.floor(lane));
      const share = sense.laneDepth[low] + (sense.laneDepth[low + 1] - sense.laneDepth[low]) * (lane - low);
      const deep = Math.min(G.wall, depth * share) / G.wall;
      if (deep < 0.01) continue;
      const a = strip / strips - 0.5, b = (strip + 1) / strips - 0.5;
      ctx.globalAlpha = 0.1 + 0.5 * deep;
      if (from >= G.inletTaper) { // het rechte stuk: stroken op hele beeldpunten, zonder naden
        const top = snapTop(lay, a * G.width * lay.Y);
        ctx.fillRect(from * lay.X, top, (to - from) * lay.X + 0.5, snapTop(lay, b * G.width * lay.Y) - top);
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(from * lay.X, a * widthAt(from) * lay.Y);
      ctx.lineTo(to * lay.X, a * widthAt(to) * lay.Y);
      ctx.lineTo(to * lay.X, b * widthAt(to) * lay.Y);
      ctx.lineTo(from * lay.X, b * widthAt(from) * lay.Y);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** De strepen van boven: aan de lage kant van een scheve goot langer en sneller. */
export function drawTopStreaks(ctx, lay, pal, water, sense, budget) {
  ctx.strokeStyle = pal.glint;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 0.8 * lay.px;
  ctx.beginPath();
  for (let n = 0; n < budget.topStreaks; n++) {
    const s = water.topS[n];
    const u = fromTop(sense, s, water.topX[n]);
    if (u < STILL || depthAt(sense, s) < WET) continue;
    const x = s * lay.X, y = water.topX[n] * 0.86 * widthAt(s) * lay.Y;
    ctx.moveTo(x, y);
    ctx.lineTo(x - u * EXPOSURE * lay.X, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}
