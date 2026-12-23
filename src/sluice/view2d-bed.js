// Wat vastligt en wat blijft liggen in de goottekening: de overkant, de beekbodem, de goot zelf (van opzij en van
// boven), het zand in de vakken, het zand dat op de bodem ligt, de hoop bij de uitloop en het zand per baan.
// De vaste delen worden één keer op een los vel getekend; wat hier per beeld loopt maakt niets nieuws aan.
import { SLUICE } from './config.js';
import { makeRandom, hash, makeLayer, makeSprite, stampCentered, verticalFade, blobPath, paintStone } from './view2d-paint.js';
import { CELLS, POCKETS, LANES, KINDS, LIGHT, HEAVY, GRAVEL, CLAY } from './view2d-sense.js';

const G = SLUICE.geometry;
const MAT_END = G.zones.mat[1];
const [RIFFLES_FROM, RIFFLES_TO] = G.zones.riffles;
const MAT_FULL = 0.006; // m: zo hoog ligt het zand op een volle ribbelmat
const MAT_RIB = 0.0075; // m tussen de ribbels
const GRAIN_HEIGHT = 0.0002; // m: zoveel hoger ligt het zand in een cel per korrel, even dicht als in een vak
const SHEET_MOST = 0.85; // deel van de wand tot waar los zand getekend wordt
const THIN = 0.9; // punten: een dunner laagje los zand zie je niet
const DISH = 0.35; // zoveel dieper ligt het zand midden in een half vol vak dan tegen de riffles
const STRIPS = 6; // stroken over de breedte in het bovenaanzicht
const STONE_COLORS = ['stoneA', 'stoneB', 'stoneC', 'stoneD'];
// werkruimte voor het losse zand per cel: alles, alles zonder grind en klei, en alleen het zwarte zand
const HEAPS = [new Float32Array(CELLS), new Float32Array(CELLS), new Float32Array(CELLS)];
const HEAP_COLORS = ['clay', 'sandShade', 'black'];

/** Waar vak k (1..8) begint, in meters vanaf de inloop. */
export const pocketFrom = (k) => RIFFLES_FROM + (k - 1) * G.riffleSpacing;

/** De breedte van de goot op plek s: de inloop loopt toe. */
export const widthAt = (s) => G.inletWidth + (G.width - G.inletWidth) * Math.min(1, Math.max(0, s / G.inletTaper));

// ---- vaste vellen ----

/** De lucht en de overkant boven het water, en onderaan de strook met de beek van boven. */
export function paintBackdrop(lay, pal, dpr) {
  const layer = makeLayer(lay.w, lay.h, dpr);
  const { ctx } = layer;
  const random = makeRandom(4711);
  const far = (x) => lay.waterUp + lay.dropPx * Math.min(1, Math.max(0, (x - lay.x0) / lay.Lp)); // de waterlijn aan de overkant

  ctx.fillStyle = verticalFade(ctx, 0, lay.bedDown, [[0, pal.skyTop], [0.45, pal.skyLow], [1, pal.haze]]);
  ctx.fillRect(0, 0, lay.w, lay.secH);
  // zonlicht dat schuin door de bomen valt
  ctx.save();
  ctx.globalAlpha = 0.06 * (1 - pal.night);
  ctx.fillStyle = pal.glint;
  for (let i = 0; i < 4; i++) {
    const x = lay.w * (0.12 + i * 0.26 + random() * 0.08);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + lay.w * 0.07, 0);
    ctx.lineTo(x - lay.w * 0.05, lay.secH);
    ctx.lineTo(x - lay.w * 0.16, lay.secH);
    ctx.fill();
  }
  ctx.restore();
  // twee rijen struiken en dan de stenen aan de waterkant
  for (const [color, lift, size, alpha] of [[pal.farBankDark, 15, 20, 0.75], [pal.farBank, 7, 15, 1]]) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let x = -10; x < lay.w + 20; x += size * lay.px * (0.7 + random() * 0.5)) {
      const r = size * lay.px * (0.6 + random() * 0.6);
      blobPath(ctx, x, far(x) - lift * lay.px + r * 0.2, r, r * 0.75, random, 0.2);
      ctx.fill();
    }
    ctx.fillRect(0, far(lay.w) - lift * lay.px, lay.w, lay.secH);
  }
  ctx.globalAlpha = 1;
  for (let x = random() * 30; x < lay.w; x += (18 + random() * 46) * lay.px) {
    const r = (3 + random() * 6) * lay.px;
    paintStone(ctx, pal, x, far(x) - r * 0.35, r * 1.3, r, random, { color: pal[STONE_COLORS[Math.floor(random() * 4)]], moss: random() * 0.9 });
  }

  // de beek van boven: water met de kiezels eronder
  const top = lay.secH;
  ctx.fillStyle = verticalFade(ctx, top, lay.h, [[0, pal.topWater], [1, pal.topWaterDeep]]);
  ctx.fillRect(0, top, lay.w, lay.topH);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, lay.w, lay.topH);
  ctx.clip();
  ctx.globalAlpha = 0.38;
  for (let i = 0; i < Math.round((lay.w * lay.topH) / 260); i++) {
    const r = (2 + random() * random() * 9) * lay.px;
    paintStone(ctx, pal, random() * lay.w, top + random() * lay.topH, r * 1.25, r, random, { color: pal[STONE_COLORS[Math.floor(random() * 4)]] });
  }
  ctx.restore();
  // de rand tussen de twee aanzichten
  ctx.fillStyle = verticalFade(ctx, top, top + 7 * lay.px, [[0, 'rgba(10, 24, 22, .5)'], [1, 'rgba(10, 24, 22, 0)']]);
  ctx.fillRect(0, top, lay.w, 7 * lay.px);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = pal.haze;
  ctx.fillRect(0, top - 1, lay.w, 1);
  ctx.globalAlpha = 1;
  return layer;
}

/** De hoogte van de beekbodem op plek x. */
export function bedAt(lay, x) {
  return lay.bedUp + (lay.bedDown - lay.bedUp) * Math.min(1, Math.max(0, (x - lay.x0) / lay.Lp));
}

/** De beekbodem van opzij: grind met ronde stenen, onder water iets blauwer. Boven de bodem doorzichtig. */
export function paintStreamBed(lay, pal, dpr) {
  const layer = makeLayer(lay.w, lay.secH, dpr);
  const { ctx } = layer;
  const random = makeRandom(1907);
  ctx.beginPath();
  ctx.moveTo(0, lay.bedUp);
  for (let x = 0; x <= lay.w + 8; x += 8) ctx.lineTo(x, bedAt(lay, x) + Math.sin(x * 0.07) * 1.5 * lay.px);
  ctx.lineTo(lay.w, lay.secH);
  ctx.lineTo(0, lay.secH);
  ctx.closePath();
  ctx.fillStyle = verticalFade(ctx, lay.bedUp, lay.secH, [[0, pal.bedTop], [1, pal.bedDeep]]);
  ctx.fill();
  // grind in de bodem, daarna de stenen die er half in liggen
  for (let i = 0; i < Math.round(lay.w / 2.2); i++) {
    const x = random() * lay.w;
    const y = bedAt(lay, x) + (2 + random() * 26) * lay.px;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = pal[STONE_COLORS[Math.floor(random() * 4)]];
    ctx.beginPath();
    ctx.ellipse(x, y, (1 + random() * 2.2) * lay.px, (0.8 + random() * 1.4) * lay.px, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let x = -6 + random() * 10; x < lay.w + 10;) {
    const r = (4 + random() * random() * 11) * lay.px;
    paintStone(ctx, pal, x + r, bedAt(lay, x + r) + r * 0.2, r * 1.25, r * 0.85, random, { color: pal[STONE_COLORS[Math.floor(random() * 4)]] });
    x += r * (1.6 + random() * 2.4);
  }
  // onder water: alles een tint dichter bij het water
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = pal.waterMid;
  ctx.fillRect(0, 0, lay.w, lay.secH);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  // de keien aan de kant waar de emmer op staat: ze steken boven het water uit
  const { bucketX: x, bankTop: top } = lay;
  paintStone(ctx, pal, x + 19 * lay.px, top + 20 * lay.px, 13 * lay.px, 11 * lay.px, random, { color: pal.stoneB, moss: 0.3 });
  paintStone(ctx, pal, x - 4 * lay.px, top + 18 * lay.px, 26 * lay.px, 19 * lay.px, random, { color: pal.stoneA, moss: 0.6 });
  ctx.fillStyle = pal.fern;
  for (let blade = 0; blade < 6; blade++) {
    const from = x - 24 * lay.px + blade * 2.2 * lay.px, lean = (random() - 0.6) * 10 * lay.px;
    ctx.beginPath();
    ctx.moveTo(from - 1.2, top + 8 * lay.px);
    ctx.quadraticCurveTo(from, top - 4 * lay.px, from + lean, top - (6 + random() * 9) * lay.px);
    ctx.lineTo(from + 1.2, top + 8 * lay.px);
    ctx.fill();
  }
  return layer;
}

/** Geborsteld aluminium tussen y0 en y1. */
function brushed(ctx, pal, x, y0, y1, width, random) {
  ctx.fillStyle = verticalFade(ctx, y0, y1, [[0, pal.alu], [0.18, pal.inside], [1, pal.insideDeep]]);
  ctx.fillRect(x, y0, width, y1 - y0);
  ctx.strokeStyle = pal.aluLight;
  ctx.lineWidth = 0.5;
  for (let y = y0 + 2; y < y1; y += 1.5 + random() * 2.5) {
    ctx.globalAlpha = 0.05 + random() * 0.1;
    const from = x + random() * width * 0.5;
    ctx.beginPath();
    ctx.moveTo(from, y);
    ctx.lineTo(Math.min(x + width, from + width * (0.2 + random() * 0.5)), y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * De goot van opzij, doorgesneden: de verre wand, de bodem, de ribbelmat, het gaas met de mat eronder en de riffles.
 * Met `bare` alleen de wand en de bodem, voor als de onderdelen eruit zijn.
 */
export function paintBoxSide(lay, pal, dpr, bare = false) {
  const wall = G.wall * lay.K;
  const riffle = G.riffleHeight * lay.K;
  const pad = 4;
  return makeSprite(-pad, -wall - pad, lay.Lp + pad, lay.floor + pad, dpr, (ctx) => {
    const random = makeRandom(88);
    const at = (s) => s * lay.X;
    brushed(ctx, pal, 0, -wall, 0, lay.Lp, random);
    // de rand bovenop en de bodemplaat
    ctx.fillStyle = pal.aluLight;
    ctx.fillRect(-1, -wall - 1.5, lay.Lp + 2, 2.5);
    ctx.fillStyle = pal.aluShade;
    ctx.fillRect(-1, -wall + 1, lay.Lp + 2, 0.8);
    ctx.fillStyle = verticalFade(ctx, 0, lay.floor, [[0, pal.alu], [1, pal.aluShade]]);
    ctx.fillRect(-1, 0, lay.Lp + 2, lay.floor);
    if (bare) return;
    // de ribbelmat in de inloop
    const mat = Math.max(2.2, 0.004 * lay.K);
    ctx.fillStyle = pal.mat;
    ctx.fillRect(at(0.004), -mat, at(MAT_END - 0.004), mat);
    ctx.fillStyle = pal.matRib;
    for (let s = 0.008; s < MAT_END - 0.004; s += MAT_RIB) ctx.fillRect(at(s), -mat * 1.7, Math.max(1.1, at(0.0028)), mat * 1.7);
    // onder de riffles: een dunne mat met gaas erop
    ctx.fillStyle = pal.mat;
    ctx.fillRect(at(RIFFLES_FROM), -mat * 0.7, at(RIFFLES_TO - RIFFLES_FROM), mat * 0.7);
    ctx.strokeStyle = pal.mesh;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let s = RIFFLES_FROM, up = false; s <= RIFFLES_TO; s += 0.005, up = !up) ctx.lineTo(at(s), -mat * (up ? 1.25 : 0.7));
    ctx.stroke();
    // de riffles: een staande strip met een lipje stroomafwaarts
    const leg = Math.max(2.2, at(0.006));
    for (let k = 0; k <= G.riffleCount; k++) {
      const x = at(RIFFLES_FROM + k * G.riffleSpacing);
      ctx.fillStyle = pal.aluShade;
      ctx.fillRect(x + leg * 0.5, -riffle + 1, 1, riffle - 1);
      ctx.fillStyle = pal.alu;
      ctx.fillRect(x - leg / 2, -riffle, leg, riffle);
      ctx.fillStyle = pal.aluLight;
      ctx.fillRect(x - leg / 2, -riffle, leg * 2.1, Math.max(1.4, riffle * 0.16));
    }
  });
}

/** De goot van boven: de wanden met de brede inloop, de matten en de riffles. De breedte loopt van -1/2 tot 1/2. */
export function paintBoxTop(lay, pal, dpr) {
  const half = (s) => (widthAt(s) / 2) * lay.Y;
  const rail = Math.max(2.4, 2.6 * lay.px);
  const most = half(0) + rail + 3;
  return makeSprite(-4, -most, lay.Lp + 4, most, dpr, (ctx) => {
    const random = makeRandom(303);
    const at = (s) => s * lay.X;
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(0, -half(0));
      ctx.lineTo(at(G.inletTaper), -half(G.inletTaper));
      ctx.lineTo(lay.Lp, -half(G.length));
      ctx.lineTo(lay.Lp, half(G.length));
      ctx.lineTo(at(G.inletTaper), half(G.inletTaper));
      ctx.lineTo(0, half(0));
      ctx.closePath();
    };
    // zachte schaduw op de beekbodem
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = 'rgb(8, 22, 24)';
    ctx.translate(2, 3);
    outline();
    ctx.fill();
    ctx.restore();
    ctx.save();
    outline();
    ctx.fillStyle = pal.inside;
    ctx.fill();
    ctx.clip();
    // de matten
    ctx.fillStyle = pal.mat;
    ctx.fillRect(at(0.004), -most, at(MAT_END - 0.004), most * 2);
    ctx.fillRect(at(RIFFLES_FROM), -most, at(RIFFLES_TO - RIFFLES_FROM), most * 2);
    ctx.fillStyle = pal.matRib;
    for (let s = 0.008; s < MAT_END - 0.004; s += MAT_RIB) ctx.fillRect(at(s), -most, Math.max(1, at(0.0028)), most * 2);
    // het gaas: ruitjes over de mat onder de riffles
    ctx.strokeStyle = pal.mesh;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 0.7;
    const step = Math.max(4, at(0.012));
    ctx.beginPath();
    for (let x = at(RIFFLES_FROM) - most * 2; x < at(RIFFLES_TO) + most * 2; x += step) {
      ctx.moveTo(x, -most);
      ctx.lineTo(x + most * 2, most);
      ctx.moveTo(x + most * 2, -most);
      ctx.lineTo(x, most);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(at(RIFFLES_FROM), -most, at(RIFFLES_TO - RIFFLES_FROM), most * 2);
    ctx.clip();
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
    // de riffles dwars over de goot
    const bar = Math.max(2.2, at(0.007));
    for (let k = 0; k <= G.riffleCount; k++) {
      const x = at(RIFFLES_FROM + k * G.riffleSpacing);
      ctx.fillStyle = 'rgba(10, 20, 22, .35)';
      ctx.fillRect(x + bar / 2, -most, 1.6, most * 2);
      ctx.fillStyle = pal.alu;
      ctx.fillRect(x - bar / 2, -most, bar, most * 2);
      ctx.fillStyle = pal.aluLight;
      ctx.fillRect(x - bar / 2, -most, bar * 0.4, most * 2);
    }
    ctx.restore();
    // de twee wanden, van boven gezien
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, side * half(0));
      ctx.lineTo(at(G.inletTaper), side * half(G.inletTaper));
      ctx.lineTo(lay.Lp, side * half(G.length));
      ctx.lineTo(lay.Lp, side * (half(G.length) + rail));
      ctx.lineTo(at(G.inletTaper), side * (half(G.inletTaper) + rail));
      ctx.lineTo(0, side * (half(0) + rail));
      ctx.closePath();
      ctx.fillStyle = side < 0 ? pal.aluLight : pal.alu;
      ctx.fill();
      ctx.strokeStyle = pal.aluShade;
      ctx.lineWidth = 0.6;
      ctx.globalAlpha = 0.6 + random() * 0.1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  });
}

// ---- wat er ligt, per beeld ----

/** Hoe hoog het zand in een vak ligt op plek p (0 = tegen de riffle ervoor, 1 = tegen de volgende), in meters. */
function pocketLevel(fill, p) {
  return G.riffleHeight * Math.min(1, fill * (1 + DISH * (1 - fill) * Math.cos(2 * Math.PI * p)));
}

/** Hoe hoog het zand op plek s in zijn vak ligt, in meters boven de bodem van de goot. */
function levelAt(sense, s) {
  if (s < MAT_END) return sense.fillShown[0] * MAT_FULL;
  if (s < RIFFLES_FROM || s > RIFFLES_TO) return 0;
  const along = (s - RIFFLES_FROM) / G.riffleSpacing;
  const k = Math.min(G.riffleCount, Math.floor(along) + 1);
  return pocketLevel(sense.fillShown[k], along - (k - 1));
}

/** De bodem waar een korrel op ligt of overheen moet: het zand in het vak, of de riffle zelf. In meters. */
export function floorAt(sense, s) {
  const fromBar = Math.abs(((s - RIFFLES_FROM) / G.riffleSpacing + 0.5) % 1 - 0.5) * G.riffleSpacing;
  const overBar = s > RIFFLES_FROM - 0.006 && s < RIFFLES_TO + 0.006 && fromBar < 0.006;
  return overBar ? G.riffleHeight : levelAt(sense, s);
}

/** Legt een hoogte in het bovenaanzicht precies op een beeldpunt, zodat stroken naast elkaar geen naad laten zien. */
export function snapTop(lay, y) {
  return Math.round((lay.topMid + y) * lay.dpr) / lay.dpr - lay.topMid;
}

/** Eén laag zand in vak k tot `share` van de hoogte, in het vlak van de goot. */
function pocketLayer(ctx, lay, fill, k, share) {
  const from = pocketFrom(k) + 0.004, wide = G.riffleSpacing - 0.008;
  ctx.moveTo(from * lay.X, 0);
  for (let j = 0; j <= 6; j++) ctx.lineTo((from + (wide * j) / 6) * lay.X, -pocketLevel(fill, j / 6) * share * lay.K);
  ctx.lineTo((from + wide) * lay.X, 0);
}

function matLayer(ctx, lay, fill, share) {
  const from = 0.006, wide = MAT_END - 0.012;
  ctx.moveTo(from * lay.X, 0);
  for (let j = 0; j <= 8; j++) {
    const edge = Math.min(1, Math.min(j, 8 - j) * 0.6 + 0.4);
    ctx.lineTo((from + (wide * j) / 8) * lay.X, -(0.004 + fill * MAT_FULL * edge) * share * lay.K);
  }
  ctx.lineTo((from + wide) * lay.X, 0);
}

/**
 * Het zand in de vakken, van opzij: licht zand tot de echte vulling, met het zwarte zand als donkere laag eronder.
 * Grind ligt er als een paar steentjes in. Wordt in het vlak van de goot getekend.
 */
export function drawPockets(ctx, lay, pal, sense) {
  for (let pass = 0; pass < 2; pass++) {
    ctx.fillStyle = pass === 0 ? pal.sand : pal.black;
    ctx.beginPath();
    for (let k = 0; k < POCKETS; k++) {
      const fill = sense.fillShown[k];
      if (fill < 0.004) continue;
      // de donkere laag is zo dik als het aandeel zwart zand, en nooit te dun om te zien
      const share = pass === 0 ? 1 : sense.heavy[k] > 0 ? Math.max(sense.heavy[k], Math.min(0.5, 1.3 / (fill * G.riffleHeight * lay.K))) : 0;
      if (share === 0) continue;
      if (k === 0) matLayer(ctx, lay, fill, share);
      else pocketLayer(ctx, lay, fill, k, share);
    }
    ctx.fill();
  }
  // een lijntje schaduw waar het lichte zand begint, en grind als steentjes
  ctx.fillStyle = pal.gravel;
  ctx.beginPath();
  for (let k = 1; k < POCKETS; k++) {
    const stones = Math.min(5, Math.round(sense.gravel[k] * sense.fillShown[k] * 8));
    for (let n = 0; n < stones; n++) {
      const p = 0.15 + 0.7 * hash(k * 17 + n);
      const r = Math.max(1.4, 0.0035 * lay.K * (0.7 + 0.5 * hash(k * 31 + n)));
      const x = (pocketFrom(k) + p * G.riffleSpacing) * lay.X;
      const y = -pocketLevel(sense.fillShown[k], p) * lay.K * (0.35 + 0.5 * hash(k * 7 + n));
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

/**
 * Het zand dat los op de bodem ligt of er dik overheen schuift: per cel zo hoog als er korrels zijn. Weinig korrels
 * geven een laagje van niets; een goot die dichtslibt krijgt een zichtbare rug.
 */
export function drawSheet(ctx, lay, pal, sense) {
  const most = G.wall * SHEET_MOST;
  const [all, fine, black] = HEAPS;
  for (let i = 0; i < CELLS; i++) {
    const at = i * KINDS;
    all[i] = sense.loadAll[i] * GRAIN_HEIGHT;
    fine[i] = (sense.load[at + LIGHT] + sense.load[at + HEAVY]) * GRAIN_HEIGHT;
    black[i] = sense.load[at + HEAVY] * GRAIN_HEIGHT;
  }
  // van boven naar beneden: grind en klei liggen bovenop, het zwarte zand onderop
  for (let pass = 0; pass < HEAPS.length; pass++) {
    const heap = HEAPS[pass];
    // een hoop zakt uit: het zand van een cel ligt ook op zijn buren
    for (let round = 0; round < 3; round++) {
      let before = heap[0];
      for (let i = 0; i < CELLS; i++) {
        const here = heap[i], after = i < CELLS - 1 ? heap[i + 1] : here;
        heap[i] = 0.25 * before + 0.5 * here + 0.25 * after;
        before = here;
      }
    }
    ctx.fillStyle = pal[HEAP_COLORS[pass]];
    ctx.beginPath();
    ctx.moveTo(0, -Math.min(most, heap[0]) * lay.K);
    // heen over het zand, terug over de bodem eronder
    for (let i = 0; i < CELLS; i++) {
      const s = (i + 0.5) * G.cellLength;
      const thick = heap[i] * lay.K < THIN ? 0 : heap[i];
      ctx.lineTo(s * lay.X, -Math.min(most, levelAt(sense, s) + thick) * lay.K);
    }
    ctx.lineTo(lay.Lp, 0);
    for (let i = CELLS - 1; i >= 0; i--) {
      const s = (i + 0.5) * G.cellLength;
      ctx.lineTo(s * lay.X, -Math.min(most, levelAt(sense, s)) * lay.K);
    }
    ctx.lineTo(0, 0);
    ctx.fill();
  }
  // waar grind en klei blijven liggen omdat het water ze niet meekrijgt, zie je de klonten in de hoop
  for (let kind = GRAVEL; kind <= CLAY; kind++) {
    ctx.fillStyle = kind === GRAVEL ? pal.gravelDark : pal.clayDark;
    ctx.beginPath();
    for (let i = 0; i < CELLS; i++) {
      const at = i * KINDS + kind;
      if (sense.mobile[at] || sense.load[at] < 1) continue;
      const lumps = Math.min(5, Math.ceil(sense.load[at] / 12));
      for (let n = 0; n < lumps; n++) {
        const r = (1.5 + 1.1 * hash(at * 5 + n)) * lay.px;
        const s = Math.max(0, (i + 0.5 + (hash(at * 3 + n) - 0.5) * 3) * G.cellLength);
        const near = Math.min(CELLS - 1, Math.floor(s / G.cellLength));
        const y = -Math.min(most, levelAt(sense, s) + fine[near] + (all[near] - fine[near]) * hash(at * 7 + n)) * lay.K;
        ctx.moveTo(Math.max(r, s * lay.X) + r, Math.min(-r, y));
        ctx.arc(Math.max(r, s * lay.X), Math.min(-r, y), r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }
}

/** De hoop onder de uitloop: hij groeit met wat er uit de goot komt, tot hij de uitloop dichtzet. `sprites` = de korrels. */
export function drawPile(ctx, lay, pal, sense, sprites) {
  const block = sense.blockShown;
  if (block < 0.002) return;
  const foot = bedAt(lay, lay.x1 + 12 * lay.px);
  const room = Math.max(10 * lay.px, foot - lay.y1); // van de bodem tot de uitloop
  const height = room * Math.sqrt(block) * 1.05;
  const reach = height * 1.5 + 10 * lay.px;
  const middle = lay.x1 + 6 * lay.px + height * 0.35;
  for (let pass = 0; pass < 2; pass++) { // de schaduwkant, dan de hoop zelf
    ctx.fillStyle = pass === 0 ? pal.sandShade : pal.sand;
    ctx.beginPath();
    ctx.moveTo(middle - reach, foot + 3);
    for (let j = 0; j <= 14; j++) {
      const t = (j / 14) * 2 - 1;
      ctx.lineTo(middle + t * reach + (pass === 0 ? 2 * lay.px : 0), foot + 3 - height * Math.exp(-3.2 * t * t));
    }
    ctx.lineTo(middle + reach + 2 * lay.px, foot + 3);
    ctx.fill();
  }
  // korrels in de hoop, dezelfde als die erop vallen: wat licht zand en meer donkere naarmate er meer zwart zand in ligt
  const dark = Math.min(12, 2 + Math.round(sense.tailHeavy * 120));
  for (let n = 0; n < dark + 8; n++) {
    const t = hash(n * 3.3) * 1.6 - 0.8;
    const top = height * Math.exp(-3.2 * t * t);
    if (top < 3 * lay.px) continue;
    const kind = n < dark ? HEAVY : LIGHT;
    stampCentered(ctx, sprites[kind][n % sprites[kind].length], middle + t * reach, foot + 1 - top * (0.15 + 0.7 * hash(n * 9.1)), 0.8);
  }
}

/**
 * Het zand per baan, van boven: per vak zes stroken over de breedte, elk zo dicht bedekt als zijn baan vol is.
 * In een scheve goot ligt zo één kant vol zand en spoelt de andere schoon. Wordt in het vlak van de goot getekend.
 */
export function drawTopSand(ctx, lay, pal, sense) {
  for (let k = 0; k < POCKETS; k++) {
    const from = k === 0 ? 0.006 : pocketFrom(k) + 0.005;
    const to = k === 0 ? MAT_END - 0.004 : pocketFrom(k) + G.riffleSpacing - 0.004;
    for (let strip = 0; strip < STRIPS; strip++) {
      // tussen de middens van de banen loopt de vulling vloeiend over
      const lane = Math.min(LANES - 1, Math.max(0, ((strip + 0.5) / STRIPS) * LANES - 0.5));
      const low = Math.min(LANES - 2, Math.floor(lane));
      const fill = sense.lanesShown[k * LANES + low] + (sense.lanesShown[k * LANES + low + 1] - sense.lanesShown[k * LANES + low]) * (lane - low);
      if (fill < 0.02) continue;
      const a = strip / STRIPS - 0.5, b = (strip + 1) / STRIPS - 0.5;
      ctx.globalAlpha = Math.min(1, fill * 1.25);
      ctx.fillStyle = pal.sand;
      if (k === 0) { // in de inloop lopen de stroken mee met de wanden
        ctx.beginPath();
        ctx.moveTo(from * lay.X, a * widthAt(from) * lay.Y);
        ctx.lineTo(to * lay.X, a * widthAt(to) * lay.Y);
        ctx.lineTo(to * lay.X, b * widthAt(to) * lay.Y);
        ctx.lineTo(from * lay.X, b * widthAt(from) * lay.Y);
        ctx.fill();
        continue;
      }
      const top = snapTop(lay, a * G.width * lay.Y), tall = snapTop(lay, b * G.width * lay.Y) - top;
      ctx.fillRect(from * lay.X, top, (to - from) * lay.X, tall);
      if (sense.heavy[k] > 0.02) { // het zwarte zand ligt onder het lichte: van boven zie je er een rand van, vlak achter de riffle
        ctx.globalAlpha = Math.min(0.85, fill * (0.4 + sense.heavy[k] * 3));
        ctx.fillStyle = pal.black;
        ctx.fillRect(from * lay.X, top, (to - from) * lay.X * Math.min(0.32, 0.08 + 0.3 * sense.heavy[k]), tall);
      }
    }
  }
  ctx.globalAlpha = 1;
}
