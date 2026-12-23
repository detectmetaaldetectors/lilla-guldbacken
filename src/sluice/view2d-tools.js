// Het gereedschap en de handen in de goottekening: de emmer, de schep met wat eruit valt, de ballaststeen, de
// omleidstenen en de stenen waar de goot op ligt. De plaatjes worden één keer gemaakt; per beeld wordt er alleen
// geplakt en een paar vormen getekend.
import { SLUICE } from './config.js';
import { makeRandom, hash, makeSprite, stamp, stampCentered, verticalFade, paintStone } from './view2d-paint.js';
import { LIGHT, HEAVY, GRAVEL } from './view2d-sense.js';
import { bedAt } from './view2d-bed.js';
import { streamLevel } from './view2d-water.js';

const G = SLUICE.geometry;
const BALLAST_AT = 0.11; // m vanaf de inloop: naast waar het grind erin valt, en niet boven de riffles
const POUR_TILT = [0.15, 0.65, 0.9, 1.15]; // rad: zo ver kantelt de schep per tempo; de arm komt van linksboven

const SUPPORTS = [0.07, 0.81]; // m vanaf de inloop: daar liggen de stenen onder de goot
const SIDES = [-1, 1];

const lerp = (a, b, t) => a + (b - a) * t;

/** De vaste plaatjes bij deze maat en dit licht. */
export function paintTools(lay, pal, dpr) {
  const px = lay.px;
  const random = makeRandom(5150);
  const stone = (rx, ry, color, moss = 0) => makeSprite(-rx * 1.3, -ry * 1.3, rx * 1.3, ry * 1.3, dpr, (ctx) => paintStone(ctx, pal, 0, 0, rx, ry, random, { color, moss }));
  const bucket = 30 * px;
  return {
    stones: [stone(13 * px, 9 * px, pal.stoneA), stone(12 * px, 9 * px, pal.stoneC), stone(13 * px, 8 * px, pal.stoneB)],
    ballast: stone(13 * px, 6.5 * px, pal.stoneD),
    ballastTop: stone(12 * px, 5 * px, pal.stoneD),
    divert: stone(11 * px, 9 * px, pal.stoneB, 0.5),
    divertTop: stone(10 * px, 7 * px, pal.stoneB, 0),
    bucketSize: bucket,
    bucketBack: makeSprite(-bucket * 0.62, -bucket * 1.35, bucket * 0.62, 4, dpr, (ctx) => paintBucket(ctx, pal, bucket, false)),
    bucketFront: makeSprite(-bucket * 0.62, -bucket * 1.35, bucket * 0.62, 4, dpr, (ctx) => paintBucket(ctx, pal, bucket, true)),
    scoop: makeSprite(-64 * px, -10 * px, 18 * px, 10 * px, dpr, (ctx) => paintScoop(ctx, pal, px)),
    cloud: makeSprite(-20 * px, -10 * px, 20 * px, 10 * px, dpr, (ctx) => {
      const fade = ctx.createRadialGradient(0, 0, 1, 0, 0, 20 * px);
      fade.addColorStop(0, 'rgba(214, 190, 140, .75)');
      fade.addColorStop(1, 'rgba(214, 190, 140, 0)');
      ctx.scale(1, 0.5);
      ctx.fillStyle = fade;
      ctx.fillRect(-20 * px, -20 * px, 40 * px, 40 * px);
    }),
  };
}

/** De emmer, doorgesneden zodat je ziet hoe vol hij is. `front` = alleen de wand en het hengsel, voor over de inhoud. */
function paintBucket(ctx, pal, size, front) {
  const top = size * 0.5, bottom = size * 0.38, wall = Math.max(1.6, size * 0.07);
  if (!front) {
    ctx.beginPath();
    ctx.moveTo(-top, -size);
    ctx.lineTo(top, -size);
    ctx.lineTo(bottom, 0);
    ctx.lineTo(-bottom, 0);
    ctx.closePath();
    ctx.fillStyle = verticalFade(ctx, -size, 0, [[0, pal.zincDark], [1, pal.aluShade]]);
    ctx.fill();
    return;
  }
  ctx.fillStyle = verticalFade(ctx, -size, 0, [[0, pal.zincLight], [1, pal.zinc]]);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * top, -size);
    ctx.lineTo(side * (top + wall), -size);
    ctx.lineTo(side * (bottom + wall), wall);
    ctx.lineTo(side * bottom, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(-bottom - wall, 0, (bottom + wall) * 2, wall);
  ctx.fillStyle = pal.zincLight;
  ctx.fillRect(-top - wall * 1.6, -size - wall * 0.5, wall * 2, wall); // de omgezette rand
  ctx.fillRect(top - wall * 0.4, -size - wall * 0.5, wall * 2, wall);
  ctx.strokeStyle = pal.zincDark;
  ctx.lineWidth = Math.max(1, size * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, -size, top + wall, size * 0.3, 0, Math.PI, Math.PI * 2); // het hengsel
  ctx.stroke();
}

/** De schep met de hand om de steel. De bek wijst naar rechts, de steel naar links; (0, 0) is het midden van de bak. */
function paintScoop(ctx, pal, px) {
  ctx.fillStyle = verticalFade(ctx, -7 * px, 7 * px, [[0, pal.sleeve], [1, pal.sleeveDark]]);
  ctx.fillRect(-62 * px, -6.5 * px, 31 * px, 13 * px); // de mouw
  ctx.fillStyle = pal.sleeveDark;
  ctx.fillRect(-33 * px, -7 * px, 3 * px, 14 * px);
  ctx.strokeStyle = pal.woodDark;
  ctx.lineCap = 'round';
  ctx.lineWidth = 4.2 * px;
  ctx.beginPath();
  ctx.moveTo(-30 * px, 0);
  ctx.lineTo(-9 * px, 1 * px);
  ctx.stroke();
  ctx.fillStyle = pal.skin;
  ctx.beginPath();
  ctx.ellipse(-24 * px, 0, 7 * px, 5.6 * px, 0, 0, Math.PI * 2);
  ctx.ellipse(-20 * px, -4 * px, 3.6 * px, 2.3 * px, 0.3, 0, Math.PI * 2); // de duim
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-11 * px, -4 * px);
  ctx.quadraticCurveTo(-12 * px, 7.5 * px, 2 * px, 7.5 * px);
  ctx.lineTo(15 * px, 4 * px);
  ctx.lineTo(12 * px, -3.5 * px);
  ctx.closePath();
  ctx.fillStyle = verticalFade(ctx, -5 * px, 8 * px, [[0, pal.zincLight], [1, pal.zincDark]]);
  ctx.fill();
}

/**
 * De emmer met zijn inhoud, de bodem op (x, y): `level` 0..1 vol, het onderste deel `dark` (0..1) is zwart zand.
 */
export function drawBucket(ctx, tools, pal, x, y, level, dark = 0, scale = 1) {
  const size = tools.bucketSize;
  const top = size * 0.5, bottom = size * 0.38;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  stamp(ctx, tools.bucketBack, 0, 0);
  for (let pass = 0; pass < 2; pass++) {
    const share = Math.min(1, level) * (pass === 0 ? 1 : dark);
    if (share < 0.01) continue;
    const half = lerp(bottom, top, share * 0.9);
    ctx.fillStyle = pass === 0 ? pal.sand : pal.black;
    ctx.beginPath();
    ctx.moveTo(-bottom, 0);
    ctx.lineTo(bottom, 0);
    ctx.lineTo(half, -size * 0.9 * share);
    ctx.quadraticCurveTo(0, -size * (0.9 * share + (pass === 0 ? 0.1 * level : 0)), -half, -size * 0.9 * share);
    ctx.fill();
  }
  stamp(ctx, tools.bucketFront, 0, 0);
  ctx.restore();
}

/** Een stapel stenen van (x, top) tot de beekbodem. */
function drawPillar(ctx, tools, lay, x, top) {
  const bottom = bedAt(lay, x) + 3 * lay.px;
  const gap = bottom - top;
  if (gap < 2) return;
  const count = Math.max(1, Math.min(5, Math.round(gap / (14 * lay.px))));
  for (let n = 0; n < count; n++) {
    const sprite = tools.stones[n % tools.stones.length];
    const y = bottom - ((n + 0.5) * gap) / count;
    stamp(ctx, sprite, x + (n % 2 ? 2.5 : -2) * lay.px, y, 0, Math.max(0.55, Math.min(1.25, (gap / count / sprite.height) * 1.9)));
  }
}

/** De stenen onder de twee kanten van de goot. */
export function drawSupports(ctx, tools, lay) {
  for (let n = 0; n < SUPPORTS.length; n++) {
    const along = SUPPORTS[n] * lay.X;
    drawPillar(ctx, tools, lay, lay.x0 + along * lay.cos, lay.y0 + along * lay.sin + lay.floor * 0.5);
  }
}

/**
 * De omleidsteen van opzij: opzij ligt hij op de bodem, half en helemaal staat hij steeds dichter voor de inloop
 * en steekt hij verder boven het water uit.
 */
export function drawDivert(ctx, tools, lay, divert, time) {
  const x = lay.x0 - lerp(46, 16, divert) * lay.px;
  const y = lerp(bedAt(lay, x) - 3 * lay.px, streamLevel(lay, x, time) + 3 * lay.px, divert);
  stamp(ctx, tools.divert, x, y, 0, 0.8 + 0.3 * divert);
}

/** De twee omleidstenen van boven: hoe verder ze dichtgezet zijn, hoe nauwer de trechter naar de inloop. */
export function drawDivertTop(ctx, tools, lay, divert) {
  const x = lay.x0 - lerp(40, 9, divert) * lay.px;
  const wide = lerp(lay.topH * 0.5 - 7 * lay.px, (G.inletWidth / 2) * lay.Y + 5 * lay.px, divert);
  for (let n = 0; n < SIDES.length; n++) stamp(ctx, tools.divertTop, x, lay.topMid + SIDES[n] * wide, SIDES[n] * lerp(0.2, 0.75, divert));
}

/** De ballaststeen op de rand van de goot, in het vlak van de goot. */
export function drawBallast(ctx, tools, lay) {
  stamp(ctx, tools.ballast, BALLAST_AT * lay.X, -G.wall * lay.K - tools.ballast.height * 0.3);
}

/** Van boven ligt hij op de achterste wand, schuin mee met de toelopende inloop, en niet boven het water in de goot. */
export function drawBallastTop(ctx, tools, lay) {
  const narrowing = (G.inletWidth - G.width) / 2 / G.inletTaper;
  const half = G.inletWidth / 2 - narrowing * BALLAST_AT;
  stamp(ctx, tools.ballastTop, BALLAST_AT * lay.X, -half * lay.Y - 2.5 * lay.px, Math.atan2(narrowing * lay.Y, lay.X));
}

/**
 * De emmer op de oever, de schep en wat eruit valt. `look` zegt wat de handen doen; `share` is hoe vol de emmer
 * nog is, `inScoop` hoe vol de schep (0 = geen schep in de hand), `sprites` de plaatjes van de korrels.
 */
export function drawFeeding(ctx, tools, lay, pal, look, share, inScoop, budget, time, sprites) {
  const px = lay.px;
  const { bucketX, bankTop } = lay;
  drawBucket(ctx, tools, pal, bucketX, bankTop, share);
  if (look.pour === undefined) return; // buiten het voeren staat alleen de emmer er

  // waar de schep is: boven de inloop, in de beek ervoor, of onderweg naar de emmer en terug
  const away = look.fetch === null ? (inScoop > 0 ? 0 : 1) : Math.sin(Math.PI * look.fetch);
  const rim = lay.y0 - G.wall * lay.K;
  const overX = lay.x0 - 2 * px, overY = look.submerged ? Math.min(lay.y0 - 6 * px, lay.waterUp + 2 * px) : rim - 13 * px;
  const x = lerp(overX, bucketX + 7 * px, away);
  const y = lerp(overY, bankTop - tools.bucketSize * 0.95, away) - Math.sin(Math.PI * away) * 10 * px;
  const tilt = lerp(look.submerged ? Math.min(0.35, POUR_TILT[look.pour]) : POUR_TILT[look.pour], 0.5, away);
  // het zand in de schep
  if (inScoop > 0.02 && away < 0.5) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.fillStyle = pal.sand;
    ctx.beginPath();
    ctx.ellipse(0.5 * px, -3.5 * px, 10.5 * px, (1.5 + 4.5 * inScoop) * px, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  stamp(ctx, tools.scoop, x, y, tilt);
  if (!(look.pour > 0)) return;

  // de straal korrels van de bek van de schep naar de inloop
  const mouthX = x + Math.cos(tilt) * 14 * px, mouthY = y + Math.sin(tilt) * 14 * px;
  const landX = lay.x0 + 0.03 * lay.X, landY = lay.y0 - lay.headIn * lay.K * 0.5;
  const count = Math.min(budget.plume, 3 + 3 * look.pour);
  for (let n = 0; n < count; n++) {
    const t = (time * 2.4 + n / count + hash(n) * 0.2) % 1;
    const pick = hash(n + 11);
    const kind = pick > 0.86 ? GRAVEL : pick > 0.72 ? HEAVY : LIGHT;
    stampCentered(ctx, sprites[kind][n % sprites[kind].length], lerp(mouthX, landX, t) + (hash(n + 5) - 0.5) * 5 * px, lerp(mouthY, landY, t * t));
  }
  // en de wolk in het water waar het neerkomt
  ctx.globalAlpha = 0.25 + 0.15 * look.pour;
  stamp(ctx, tools.cloud, landX + 10 * px, landY, lay.theta, 0.7 + 0.15 * look.pour);
  ctx.globalAlpha = 1;
}

/** De wolk van de schep van boven, in het vlak van de goot. */
export function drawCloudTop(ctx, tools, lay, look) {
  if (!(look.pour > 0)) return;
  ctx.globalAlpha = 0.3 + 0.15 * look.pour;
  stamp(ctx, tools.cloud, 0.05 * lay.X, 0, 0, 0.8 + 0.15 * look.pour);
  ctx.globalAlpha = 1;
}
