// De goot op de oever: voor en na het werk, bij het optillen boven de opvangemmer en bij het uitspoelen van de
// vier onderdelen. Goud wordt hier nooit getekend: aan de onderdelen is alleen zand en water te zien.
import { SLUICE } from './config.js';
import { makeRandom, hash, makeLayer, makeSprite, stamp, stampCentered, verticalFade, blobPath, paintStone } from './view2d-paint.js';
import { drawPockets } from './view2d-bed.js';
import { drawBucket } from './view2d-tools.js';
import { POCKETS, LIGHT, HEAVY, GRAVEL } from './view2d-sense.js';

const G = SLUICE.geometry;
const SPILL = SLUICE.tuning.cleanup.spill;
const RAD = Math.PI / 180;
const SLIDE_FROM = 3; // vanaf zoveel graden schuift het losse zand al, nog voor er iets valt
const CATCH_FULL = 2200; // korrels waarbij de opvangemmer vol getekend wordt; een goede emmer geeft er zo'n 300
const LOOSE_FULL = 2500; // korrels los zand waarbij de goot vol ligt
const SPLASH = 0.9; // s: zo lang is het spoelen van een kant te zien
const STACK = ['riffles', 'mesh', 'mat', 'channel']; // van boven naar beneden, zoals ze in de goot liggen
const SIDES = ['top', 'bottom'];
const SIDE_BIT = { top: 1, bottom: 2 };
const BUCKET_SCALE = 1.7;

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const lerp = (a, b, t) => a + (b - a) * t;
const grainsOf = (bulk) => bulk.light + bulk.heavy + bulk.gravel + bulk.clay;
/** De opvangemmer. Een beetje zand is ook te zien: de hoogte loopt eerst snel op en dan steeds langzamer. */
function drawCatch(ctx, tools, pal, x, y, bulk) {
  const total = grainsOf(bulk);
  drawBucket(ctx, tools, pal, x, y, Math.sqrt(total / CATCH_FULL), total > 0 ? bulk.heavy / total : 0, BUCKET_SCALE);
}
/** De kanten die al gespoeld zijn, als twee bits. */
const rinsedBits = (rinsed) => (rinsed.includes('top') ? SIDE_BIT.top : 0) | (rinsed.includes('bottom') ? SIDE_BIT.bottom : 0);

/** Wat de oever tussen de beelden onthoudt: de vakken van een opgetilde goot en welke kanten net gespoeld zijn. */
export function makeBank() {
  return {
    known: null,
    seen: new Uint8Array(STACK.length), // per onderdeel welke kanten al gespoeld waren
    splash: new Float32Array(STACK.length), // seconden die het spoelen nog te zien is
    splashSide: new Uint8Array(STACK.length),
    // dezelfde rijen als view2d-sense.js, voor het zand dat achter de riffles ligt
    pockets: { fillShown: new Float32Array(POCKETS), heavy: new Float32Array(POCKETS), gravel: new Float32Array(POCKETS) },
  };
}

/** De oever met de beek erachter, één keer getekend. */
export function paintBank(lay, pal, dpr) {
  const layer = makeLayer(lay.w, lay.h, dpr);
  const { ctx } = layer;
  const random = makeRandom(2026);
  const far = lay.h * 0.2, ground = lay.ground;
  ctx.fillStyle = verticalFade(ctx, 0, far, [[0, pal.skyTop], [1, pal.skyLow]]);
  ctx.fillRect(0, 0, lay.w, far + 2);
  ctx.fillStyle = verticalFade(ctx, far, ground, [[0, pal.waterTop], [0.5, pal.waterMid], [1, pal.waterDeep]]);
  ctx.fillRect(0, far, lay.w, ground - far + 2);
  ctx.fillStyle = pal.farBank;
  for (let x = -10; x < lay.w + 20; x += 16 * lay.px * (0.7 + random() * 0.6)) {
    const r = 13 * lay.px * (0.6 + random() * 0.7);
    blobPath(ctx, x, far - r * 0.2, r, r * 0.7, random, 0.2);
    ctx.fill();
  }
  for (let x = random() * 30; x < lay.w; x += (20 + random() * 50) * lay.px) {
    const r = (3 + random() * 6) * lay.px;
    paintStone(ctx, pal, x, far + r * 0.2, r * 1.3, r, random, { color: random() < 0.5 ? pal.stoneA : pal.stoneB, moss: random() });
  }
  // de oever vooraan: grind, een paar stenen en gras aan de randen
  ctx.beginPath();
  ctx.moveTo(0, ground);
  for (let x = 0; x <= lay.w + 8; x += 8) ctx.lineTo(x, ground + Math.sin(x * 0.045) * 2.5 * lay.px);
  ctx.lineTo(lay.w, lay.h);
  ctx.lineTo(0, lay.h);
  ctx.closePath();
  ctx.fillStyle = verticalFade(ctx, ground, lay.h, [[0, pal.bank], [1, pal.bankDark]]);
  ctx.fill();
  for (let i = 0; i < Math.round((lay.w * (lay.h - ground)) / 190); i++) {
    const r = (1.5 + random() * random() * 7) * lay.px;
    const color = [pal.stoneA, pal.stoneB, pal.stoneC, pal.stoneD][Math.floor(random() * 4)];
    paintStone(ctx, pal, random() * lay.w, ground + 4 * lay.px + random() * (lay.h - ground), r * 1.3, r * 0.8, random, { color });
  }
  ctx.fillStyle = pal.grass;
  for (const x of [lay.w * 0.03, lay.w * 0.1, lay.w * 0.93, lay.w * 0.985]) {
    for (let blade = 0; blade < 7; blade++) {
      const lean = (random() - 0.5) * 12 * lay.px;
      ctx.beginPath();
      ctx.moveTo(x + blade * 2 * lay.px - 2, ground + 5 * lay.px);
      ctx.quadraticCurveTo(x + blade * 2 * lay.px, ground - 8 * lay.px, x + blade * 2 * lay.px + lean, ground - (10 + random() * 12) * lay.px);
      ctx.lineTo(x + blade * 2 * lay.px + 2, ground + 5 * lay.px);
      ctx.fill();
    }
  }
  return layer;
}

/** De losse onderdelen van de goot, elk als een strook zo lang als de goot. */
export function paintParts(lay, pal, dpr) {
  const riffle = G.riffleHeight * lay.K;
  const thin = Math.max(4, 5 * lay.px);
  const at = (s) => s * lay.X;
  const [from, to] = G.zones.riffles;
  return {
    thin,
    riffles: makeSprite(-2, -3, lay.Lp + 2, riffle + 3, dpr, (ctx) => {
      ctx.fillStyle = pal.alu;
      ctx.fillRect(at(from) - 3, 0, at(to - from) + 6, 2.2 * lay.px);
      for (let k = 0; k <= G.riffleCount; k++) {
        const x = at(from + k * G.riffleSpacing);
        ctx.fillStyle = pal.alu;
        ctx.fillRect(x - 1.5 * lay.px, 0, 3 * lay.px, riffle);
        ctx.fillStyle = pal.aluLight;
        ctx.fillRect(x - 1.5 * lay.px, 0, 1.2 * lay.px, riffle);
      }
    }),
    mesh: makeSprite(-2, -2, lay.Lp + 2, thin + 2, dpr, (ctx) => {
      ctx.strokeStyle = pal.aluDark;
      ctx.lineWidth = 1.1 * lay.px;
      ctx.beginPath();
      for (let x = at(from); x < at(to); x += thin) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x + thin, thin);
        ctx.moveTo(x + thin, 0);
        ctx.lineTo(x, thin);
      }
      ctx.stroke();
      ctx.strokeRect(at(from), 0, at(to - from), thin);
    }),
    mat: makeSprite(-2, -2, lay.Lp + 2, thin + 2, dpr, (ctx) => {
      ctx.fillStyle = pal.mat;
      ctx.fillRect(at(0.004), 0, at(to) - at(0.004), thin);
      ctx.fillStyle = pal.matRib;
      for (let s = 0.008; s < to; s += 0.0075) ctx.fillRect(at(s), -1, Math.max(1.1, at(0.0028)), thin * 0.6);
    }),
  };
}

/** Het water van de beek achter de oever: een paar glinsteringen die meedrijven. */
function drawGlints(ctx, lay, pal, time) {
  ctx.strokeStyle = pal.glint;
  ctx.lineWidth = lay.px;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  for (let n = 0; n < 9; n++) {
    const x = ((hash(n + 20) * lay.w + time * 22 * lay.px * (0.7 + 0.6 * hash(n + 21))) % (lay.w + 40)) - 20;
    const y = lerp(lay.h * 0.22, lay.ground - 4, hash(n + 22));
    ctx.moveTo(x, y);
    ctx.lineTo(x + (8 + 10 * hash(n + 23)) * lay.px, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Los zand in een opgetilde goot: het schuift naar de lage kant. `slide` van -1 tot 1. In het vlak van de goot. */
function drawLoose(ctx, lay, pal, bulk, slide) {
  const total = grainsOf(bulk);
  if (total === 0) return;
  const height = G.wall * lay.K * Math.min(0.8, 0.12 + total / LOOSE_FULL);
  const middle = lay.Lp * (0.5 + slide * 0.36);
  const reach = lay.Lp * lerp(0.36, 0.16, Math.abs(slide));
  for (let pass = 0; pass < 2; pass++) {
    const share = pass === 0 ? 1 : Math.min(0.6, (bulk.heavy / total) * 2);
    if (share === 0) continue;
    ctx.fillStyle = pass === 0 ? pal.sand : pal.black;
    ctx.beginPath();
    ctx.moveTo(clamp(middle - reach, 0, lay.Lp), 0);
    for (let j = 0; j <= 10; j++) {
      const t = (j / 10) * 2 - 1;
      ctx.lineTo(clamp(middle + t * reach, 0, lay.Lp), -height * share * Math.exp(-2.6 * t * t));
    }
    ctx.lineTo(clamp(middle + reach, 0, lay.Lp), 0);
    ctx.fill();
  }
}

/** Wat van (x0, y0) naar (x1, y1) valt: korrels uit `grains` (de plaatjes per soort), of druppels water als die er niet zijn. */
function drawFalling(ctx, lay, pal, x0, y0, x1, y1, count, time, grains) {
  ctx.fillStyle = pal.drop;
  for (let n = 0; n < count; n++) {
    const t = (time * 1.6 + hash(n + 60) + n / count) % 1;
    const x = lerp(x0, x1, t) + (hash(n + 63) - 0.5) * 8 * lay.px, y = lerp(y0, y1, t * t);
    if (!grains) ctx.fillRect(x, y, 1.6 * lay.px, 3.5 * lay.px); // een druppel water
    else {
      const kind = hash(n + 61) > 0.8 ? GRAVEL : hash(n + 62) > 0.75 ? HEAVY : LIGHT;
      stampCentered(ctx, grains[kind][n % grains[kind].length], x, y);
    }
  }
}

/** De goot in elkaar, met het midden van zijn bodem op (x, y), `tilt` graden gekanteld. Geeft niets terug. */
function drawWholeBox(ctx, lay, pal, sprites, bank, session, x, y, tilt) {
  const { parts } = session;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * RAD);
  ctx.translate(-lay.Lp / 2, 0);
  stamp(ctx, sprites.boxSide, 0, 0);
  // wat achter de riffles vastligt, gelijk over de vakken
  const held = parts.riffles.bulk.heavy + parts.riffles.bulk.gravel;
  const fill = Math.min(1, held / (G.riffleCount * SLUICE.pockets.capacity));
  bank.pockets.fillShown.fill(fill, 1);
  bank.pockets.heavy.fill(held > 0 ? parts.riffles.bulk.heavy / held : 0, 1);
  bank.pockets.gravel.fill(held > 0 ? parts.riffles.bulk.gravel / held : 0, 1);
  drawPockets(ctx, lay, pal, bank.pockets);
  const over = Math.max(0, Math.abs(tilt) - SLIDE_FROM) / (SPILL.channel.angle - SLIDE_FROM);
  drawLoose(ctx, lay, pal, parts.channel.bulk, Math.sign(tilt) * Math.min(1, over));
  ctx.restore();
}

/** De vier onderdelen boven de emmer, van boven naar beneden zoals ze in de goot liggen, met wat er nog op zit. */
function drawStack(ctx, lay, pal, sprites, bank, session, time, bucketX, bucketTop) {
  const left = (lay.w - lay.Lp) / 2;
  const first = lay.h * 0.1, room = bucketTop - 10 * lay.px - first;
  for (let row = 0; row < STACK.length; row++) {
    const component = STACK[row];
    const part = session.parts[component];
    const rinsed = session.rinsed[component];
    const y = first + (row / STACK.length) * room;
    const tall = component === 'channel' ? G.wall * lay.K * 0.55 : component === 'riffles' ? G.riffleHeight * lay.K : sprites.parts.thin;
    const dirt = grainsOf(part.bulk);
    ctx.save();
    ctx.translate(left, y);
    if (component === 'channel') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-4, 0, lay.Lp + 8, tall + lay.floor + 4);
      ctx.clip();
      stamp(ctx, sprites.boxBare, 0, tall);
      ctx.translate(0, tall);
      drawLoose(ctx, lay, pal, part.bulk, 0);
      ctx.restore();
    } else {
      stamp(ctx, sprites.parts[component], 0, 0);
      if (component === 'riffles' && dirt > 0) { // zwart zand en grind tussen de strips
        const share = Math.min(1, dirt / (G.riffleCount * SLUICE.pockets.capacity) + 0.2);
        ctx.fillStyle = pal.black;
        for (let k = 0; k < G.riffleCount; k++) {
          const x = (G.zones.riffles[0] + (k + 0.12) * G.riffleSpacing) * lay.X;
          ctx.fillRect(x, tall * (1 - share * 0.8), G.riffleSpacing * 0.76 * lay.X, tall * share * 0.8);
        }
      }
    }
    // een kant die nog niet gespoeld is, is dof van de modder; een gespoelde kant glimt van het water
    for (let n = 0; n < SIDES.length; n++) {
      const side = SIDES[n];
      const edge = side === 'top' ? -2.5 * lay.px : tall + (component === 'channel' ? lay.floor : 0) + 0.5 * lay.px;
      if (rinsed.includes(side)) {
        ctx.fillStyle = pal.drop;
        for (let drop = 0; drop < 5; drop++) {
          const x = lay.Lp * (0.12 + 0.19 * drop + 0.05 * hash(row * 9 + drop));
          ctx.beginPath();
          ctx.ellipse(x, edge + lay.px, 1.3 * lay.px, 1.9 * lay.px, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = pal.bankDark;
        ctx.fillRect(lay.Lp * 0.04, edge, lay.Lp * 0.92, 2 * lay.px);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    // net gespoeld: het water loopt van het onderdeel de emmer in
    const bits = rinsedBits(rinsed);
    if (bits !== bank.seen[row]) {
      if (bits & ~bank.seen[row]) { bank.splash[row] = SPLASH; bank.splashSide[row] = bits & ~bank.seen[row]; }
      bank.seen[row] = bits;
    }
    if (bank.splash[row] > 0) {
      const from = y + (bank.splashSide[row] === SIDE_BIT.top ? 0 : tall);
      ctx.globalAlpha = Math.min(1, bank.splash[row] / (SPLASH * 0.4));
      ctx.strokeStyle = pal.drop;
      ctx.lineWidth = 1.4 * lay.px;
      ctx.beginPath();
      for (let n = 0; n < 7; n++) {
        const x = left + lay.Lp * ((hash(n + row * 5) + time * 0.9) % 1);
        ctx.moveTo(x, from - 3 * lay.px);
        ctx.lineTo(x - 5 * lay.px, from + 5 * lay.px);
      }
      ctx.stroke();
      drawFalling(ctx, lay, pal, bucketX, from + 6 * lay.px, bucketX, bucketTop, 9, time, null);
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * Eén beeld van de oever. `look.lift` = { tilt, carry } tijdens het tillen. `sprites` = { boxSide, boxBare, parts, grains },
 * `tools` zoals `paintTools` ze geeft.
 */
export function drawBank(ctx, lay, pal, layer, sprites, tools, bank, session, look, time, dt) {
  ctx.drawImage(layer.canvas, 0, 0, lay.w, lay.h);
  drawGlints(ctx, lay, pal, time);
  if (!session) return;
  if (bank.known !== session) { // een andere goot: wat al gespoeld was, spat niet opnieuw
    bank.known = session;
    bank.splash.fill(0);
    for (let row = 0; row < STACK.length; row++) bank.seen[row] = rinsedBits(session.rinsed[STACK[row]]);
  }
  for (let row = 0; row < STACK.length; row++) bank.splash[row] = Math.max(0, bank.splash[row] - dt);

  const { phase } = session;
  const bucketX = lay.w * 0.5, bucketY = lay.h - 6 * lay.px;
  const bucketTop = bucketY - tools.bucketSize * BUCKET_SCALE;
  const caught = session.concentrate?.bulk ?? session.catchBucket.bulk;
  const showBucket = phase === 'lifting' || phase === 'cleanup' || phase === 'concentrateReady';

  if (phase === 'cleanup') {
    drawCatch(ctx, tools, pal, bucketX, bucketY, caught);
    drawStack(ctx, lay, pal, sprites, bank, session, time, bucketX, bucketTop);
    return;
  }
  if (phase !== 'lifting') {
    // op de oever: de goot ligt naast de emmer
    const x = showBucket ? lay.w * 0.36 : lay.w * 0.5;
    drawWholeBox(ctx, lay, pal, sprites, bank, session, x, lay.ground + (lay.h - lay.ground) * 0.55, -2);
    if (showBucket) drawCatch(ctx, tools, pal, lay.w * 0.8, bucketY, caught);
    return;
  }

  // tillen: uit de beek omhoog en tot boven de emmer
  const carry = look.lift ? look.lift.carry : 1;
  const tilt = look.lift ? look.lift.tilt : 0;
  const glide = carry * carry * (3 - 2 * carry);
  const x = lerp(lay.w * 0.36, bucketX, glide);
  // boven de emmer hangt hij hoog genoeg om scheef te kunnen hangen zonder de emmer te raken
  const y = lerp(lay.ground - 4 * lay.px, Math.max(lay.h * 0.2, bucketTop - lay.Lp * 0.3 - 8 * lay.px), glide) - Math.sin(Math.PI * carry) * lay.h * 0.05;
  drawCatch(ctx, tools, pal, bucketX, bucketY, caught);
  drawWholeBox(ctx, lay, pal, sprites, bank, session, x, y, tilt);
  // wat er te scheef afvalt: boven de emmer erin, anders ernaast
  const loose = grainsOf(session.parts.channel.bulk);
  const held = grainsOf(session.parts.riffles.bulk);
  const tipped = Math.abs(tilt);
  const falling = (loose > 0 && tipped > SPILL.channel.angle) || (held > 0 && tipped > SPILL.riffles.angle);
  if (falling) {
    const side = Math.sign(tilt);
    const fromX = x + side * Math.cos(tilt * RAD) * lay.Lp * 0.5, fromY = y + Math.abs(Math.sin(tilt * RAD)) * lay.Lp * 0.5;
    const over = carry >= 1;
    const count = Math.round(clamp((tipped - SPILL.channel.angle) / 4, 1, 4) * 5);
    drawFalling(ctx, lay, pal, fromX, fromY, over ? bucketX : fromX + side * 6 * lay.px, over ? bucketTop + 6 * lay.px : lay.h, count, time, sprites.grains);
  }
}
