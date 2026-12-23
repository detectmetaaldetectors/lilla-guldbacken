// Kleuren en tekenhulpjes van de goottekening: het palet (bij nacht naar donkerblauw, zoals bij de goudpan),
// eigen toevalsgetallen, stenen, en de vaste plaatjes die één keer getekend en daarna alleen nog geplakt worden.

const NIGHT_TINT = [15, 25, 60];
const NIGHT_MOST = 0.5; // zoveel van de nachtkleur bij volle nacht

// [rood, groen, blauw]
const COLORS = {
  // de overkant en de lucht boven het water
  skyTop: [38, 78, 66], skyLow: [108, 148, 112], haze: [190, 210, 168],
  farBank: [62, 104, 74], farBankDark: [44, 80, 60], moss: [126, 150, 72], fern: [84, 128, 70],
  // de beek
  waterTop: [128, 192, 180], waterMid: [78, 150, 150], waterDeep: [40, 98, 106],
  glint: [240, 252, 244], foam: [236, 246, 240],
  bedTop: [156, 134, 100], bedDeep: [98, 82, 62],
  stoneA: [184, 174, 152], stoneB: [140, 136, 126], stoneC: [176, 144, 108], stoneD: [122, 128, 122],
  // van boven
  topWater: [64, 134, 136], topWaterDeep: [44, 104, 110],
  // de goot
  alu: [198, 204, 204], aluLight: [234, 238, 234], aluDark: [128, 138, 142], aluShade: [92, 100, 104],
  inside: [118, 132, 140], insideDeep: [92, 106, 116], mat: [34, 58, 46], matRib: [22, 40, 34], mesh: [84, 94, 94],
  // water in de goot
  boxWaterTop: [140, 212, 214], boxWaterLow: [58, 150, 168],
  // zand, zwart zand, grind en klei
  sand: [222, 198, 146], sandShade: [186, 158, 110],
  // de korrels van licht zand die onderweg zijn: bleker en grijzer dan het zand dat ligt
  grainPale: [214, 204, 180], grainMid: [200, 190, 166], grainDim: [184, 174, 152],
  black: [46, 44, 50], blackLight: [84, 80, 88],
  gravel: [150, 140, 124], gravelDark: [104, 98, 90], clay: [154, 124, 104], clayDark: [112, 86, 70],
  // gereedschap
  zinc: [172, 182, 186], zincDark: [112, 124, 130], zincLight: [214, 222, 222],
  wood: [146, 104, 62], woodDark: [98, 66, 40], skin: [226, 178, 140], sleeve: [72, 88, 62], sleeveDark: [50, 64, 46],
  // de oever
  bank: [142, 120, 88], bankDark: [104, 86, 62], grass: [98, 132, 70],
  drop: [150, 214, 232],
};

/** Het palet bij dit donker (0 = dag, 1 = nacht): voor elke naam een kleur die canvas begrijpt. */
export function makePalette(night) {
  const share = NIGHT_MOST * Math.min(1, Math.max(0, night));
  const pal = { night };
  for (const [name, rgb] of Object.entries(COLORS)) {
    const [r, g, b] = rgb.map((value, i) => Math.round(value + (NIGHT_TINT[i] - value) * share));
    pal[name] = `rgb(${r}, ${g}, ${b})`;
    if (name === 'moss') pal.mossClear = `rgba(${r}, ${g}, ${b}, 0)`; // voor een rand die uitloopt
  }
  return pal;
}

/** Een eigen reeks toevalsgetallen (mulberry32): de tekening raakt die van het spel en van de goot niet aan. */
export function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Een vast getal van 0 tot 1 bij een nummer: voor dingen die elk beeld op dezelfde plek moeten staan. */
export function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Een los tekenvel van `width` bij `height` punten, getekend op `dpr` beeldpunten per punt. */
export function makeLayer(width, height, dpr) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * dpr));
  canvas.height = Math.max(1, Math.ceil(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas, ctx, width, height };
}

/**
 * Geeft het geheugen van losse vellen meteen terug. Zonder dit blijven ze staan tot de browser gaat opruimen, en een
 * telefoon heeft maar weinig ruimte voor tekenvlakken. `things` mag vellen, plaatjes en lijsten daarvan bevatten.
 */
export function freeLayers(things) {
  for (const thing of Object.values(things ?? {})) {
    if (thing?.canvas) thing.canvas.width = thing.canvas.height = 0;
    else if (thing && typeof thing === 'object') freeLayers(thing);
  }
}

/** Een verloop van boven naar beneden; `stops` = [[plek, kleur], ...]. */
export function verticalFade(ctx, top, bottom, stops) {
  const fade = ctx.createLinearGradient(0, top, 0, bottom);
  for (const [at, color] of stops) fade.addColorStop(at, color);
  return fade;
}

/** Het pad van een ronde, wat onregelmatige vorm om (x, y). */
export function blobPath(ctx, x, y, rx, ry, random, wobble = 0.14) {
  const count = 9;
  const points = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const reach = 1 + (random() - 0.5) * 2 * wobble;
    points.push([x + Math.cos(angle) * rx * reach, y + Math.sin(angle) * ry * reach]);
  }
  const between = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  ctx.moveTo(...between(points[count - 1], points[0]));
  for (let i = 0; i < count; i++) ctx.quadraticCurveTo(...points[i], ...between(points[i], points[(i + 1) % count]));
  ctx.closePath();
}

/** Een ronde steen met licht van linksboven. `moss` (0..1) legt er een groene kap op. */
export function paintStone(ctx, pal, x, y, rx, ry, random, { color = pal.stoneA, moss = 0 } = {}) {
  ctx.save();
  blobPath(ctx, x, y, rx, ry, random);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.clip();
  const shade = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry) * 1.15);
  shade.addColorStop(0, 'rgba(255, 248, 228, .38)');
  shade.addColorStop(0.5, 'rgba(255, 248, 228, 0)');
  shade.addColorStop(1, 'rgba(46, 34, 26, .34)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - rx * 1.3, y - ry * 1.3, rx * 2.6, ry * 2.6);
  if (moss > 0) { // een zachte kap mos, het dikst bovenop
    const top = y - ry * 1.15, reach = ry * (0.5 + moss * 1.1);
    const cap = ctx.createLinearGradient(0, top, 0, top + reach);
    cap.addColorStop(0, pal.moss);
    cap.addColorStop(0.55, pal.moss);
    cap.addColorStop(1, pal.mossClear);
    ctx.fillStyle = cap;
    ctx.fillRect(x - rx * 1.3, top, rx * 2.6, reach);
  }
  ctx.restore();
}

/** Een los plaatje: `paint(ctx)` tekent om (0, 0); `stamp` plakt het op (x, y), gedraaid en geschaald. */
export function makeSprite(left, top, right, bottom, dpr, paint) {
  const layer = makeLayer(right - left, bottom - top, dpr);
  layer.ctx.translate(-left, -top);
  paint(layer.ctx);
  return { canvas: layer.canvas, left, top, width: right - left, height: bottom - top };
}

/**
 * Plakt een uitsnede van een vel met zijn midden op (x, y), `scale` keer zo groot. Een uitsnede is
 * { canvas, sx, sy, sw, sh } in beeldpunten van het vel, met `width` en `height` in punten.
 */
export function stampCentered(ctx, cut, x, y, scale = 1) {
  const width = cut.width * scale, height = cut.height * scale;
  ctx.drawImage(cut.canvas, cut.sx, cut.sy, cut.sw, cut.sh, x - width / 2, y - height / 2, width, height);
}

export function stamp(ctx, sprite, x, y, angle = 0, scale = 1) {
  if (angle === 0 && scale === 1) {
    ctx.drawImage(sprite.canvas, x + sprite.left, y + sprite.top, sprite.width, sprite.height);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(sprite.canvas, sprite.left * scale, sprite.top * scale, sprite.width * scale, sprite.height * scale);
  ctx.restore();
}
