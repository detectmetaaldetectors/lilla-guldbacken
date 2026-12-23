// De tekening van de goudwasgoot: boven een doorsnede in de beek, eronder dezelfde goot van boven. Kijkt alleen,
// verandert niets aan de sessie en gebruikt eigen toevalsgetallen. Dit bestand regelt de maat, het licht, het
// aantal deeltjes en de volgorde van tekenen; wat er getekend wordt staat per onderwerp in de bestanden ernaast:
//   view2d-sense.js   leest de sessie en het stromingsbeeld uit in vaste rijen
//   view2d-bed.js     de beekbodem, de goot zelf en het zand dat ligt
//   view2d-water.js   het water, de strepen en de wervelingen
//   view2d-grains.js  de korrels die met het water meegaan
//   view2d-tools.js   emmer, schep, ballast en stenen
//   view2d-bank.js    de goot op de oever: tillen en opruimen
//   view2d-paint.js   kleuren en tekenhulpjes
import { SLUICE } from './config.js';
import { makePalette, makeRandom, verticalFade, stamp, freeLayers } from './view2d-paint.js';
import { makeSense, senseSlow, senseFrame, senseReset } from './view2d-sense.js';
import { paintBackdrop, paintStreamBed, paintBoxSide, paintBoxTop, bedAt, drawPockets, drawSheet, drawPile, drawTopSand } from './view2d-bed.js';
import { makeWater, stepWater, drawStream, drawTopStream, drawBoxWater, drawBoxSurface, drawStreaks, drawEddies, drawOutfall, drawTopWater, drawTopStreaks } from './view2d-water.js';
import { makeGrains, resetGrains, stepGrains, grainCounts, paintGrains, drawGrainsSide, drawGrainsTop } from './view2d-grains.js';
import { paintTools, drawSupports, drawDivert, drawDivertTop, drawBallast, drawBallastTop, drawFeeding, drawCloudTop } from './view2d-tools.js';
import { makeBank, paintBank, paintParts, drawBank } from './view2d-bank.js';

const G = SLUICE.geometry;
const RAD = Math.PI / 180;
const IN_STREAM = ['adjusting', 'preparing', 'feeding', 'rinsing'];
const DPR_MOST = 2; // scherper dan dit tekent de goot niet: het kost alleen maar rekentijd

// Hooguit zoveel deeltjes per beeld. Elke korrel staat in beide aanzichten en de glinsteringen ook:
// 2 × 150 + 48 + 24 + 2 × 8 + 12 = 400 op een sterk toestel, 2 × 52 + 20 + 8 + 2 × 5 + 8 = 150 op een zwak.
const STRONG = { grains: 150, streaks: 48, topStreaks: 24, glints: 8, plume: 12 };
const WEAK = { grains: 52, streaks: 20, topStreaks: 8, glints: 5, plume: 8 };
const SLOW_DRAW = 6; // ms: duurt een kwart van de beelden langer, dan gaat het aantal deeltjes omlaag
const FAST_DRAW = 1.5; // ms: blijven bijna alle beelden hieronder, dan kan een toestel dat zwak leek er meer aan
const MEASURE = 120; // beelden per meting
const WARM_UP = 10; // beelden na nieuwe vellen die niet meetellen
const JUMP = 0.2; // s: een beeld dat langer op zich liet wachten is een sprong in de tijd en geen traag toestel

const PITCH_GAIN = 1.25; // de helling is hooguit zoveel keer steiler getekend; op een breed, laag vlak op ware grootte
const BOX_SHARE = 0.66; // deel van de breedte dat de goot beslaat
const BOX_SHARE_WIDE = 0.78; // en op een breed, laag vlak
const WIDE_FROM = 2.6; // vanaf zoveel keer zo breed als de doorsnede hoog is, wordt de goot breder
const FIT_PITCH = 9; // graden: een goot die zo steil ligt moet nog in beeld passen
const FIT_INLET = 0.03; // m: met de inloop zo diep onder water
const PITCH_MOST = 15; // graden op het scherm
const DEEP_FROM = 0.05; // m: tot hier is diepte op ware schaal, daaronder steeds verder in elkaar gedrukt
const DEEP_ROOM = 0.035; // m: zoveel komt er voor heel diep water hooguit nog bij
const FALL_ROOM = 0.03; // m: hoger dan dit boven het beekwater is de uitloop ook in elkaar gedrukt getekend
const SENSE_EVERY = 0.18; // s tussen twee keer uitlezen van wat alleen het rekenmodel weet
const STEP_MOST = 3; // s: langer dan dit telt één beeld niet
const SUB_STEP = 1 / 30;
const SMALLEST = 60; // punten: op een kleiner vlak (of een verborgen vlak) is er niets te tekenen
const POSE_EASE = 9; // per seconde: zo snel schuift de goot naar een nieuwe stand

const NO_HANDS = { pour: undefined, submerged: false, fetch: null }; // buiten het voeren is er geen schep te zien

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const grainsOf = (grains) => grains.light + grains.heavy + grains.gravel + grains.clay;

/** Is dit een toestel dat het volle aantal deeltjes aankan? Een eerste schatting; daarna telt de gemeten tijd. */
function looksStrong() {
  const cores = navigator.hardwareConcurrency || 4;
  const dpr = window.devicePixelRatio || 1;
  return cores >= 8 || (cores >= 6 && dpr >= 2);
}

export function createView2d(canvas) {
  const ctx = canvas.getContext('2d');
  const random = makeRandom(20261223);
  const sense = makeSense();
  const water = makeWater(STRONG.streaks, STRONG.topStreaks, random);
  const grains = makeGrains(STRONG.grains);
  const bank = makeBank();
  const lay = { w: 1, h: 1 }; // de maten van dit beeld
  let w = 1, h = 1, dpr = 1;
  let time = 0, sinceSense = 0;
  let pal = makePalette(0);
  let built = null; // waarvoor de vaste vellen gemaakt zijn
  let layers = null;
  let posed = false; // de goot heeft al een stand: daarna schuift hij zacht
  let budget = looksStrong() ? STRONG : WEAK;
  let demoted = false;
  let fresh = false; // in dit beeld zijn de vaste vellen opnieuw gemaakt
  const cost = { sum: 0, frames: 0, mean: 0, last: 0, over: 0, above: 0, slow: 0, skip: 0 };

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, DPR_MOST);
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    built = null;
  }

  // ---- de maat ----

  /** Zoveel punten onder het wateroppervlak ligt iets dat `depth` meter diep ligt. */
  const depthPx = (depth) => lay.K * (depth <= DEEP_FROM ? depth : DEEP_FROM + DEEP_ROOM * (1 - Math.exp(-(depth - DEEP_FROM) / DEEP_ROOM)));

  /** De vaste maten in de beek: de doorsnede boven, het bovenaanzicht eronder. */
  function layoutStream(site) {
    lay.w = w;
    lay.h = h;
    lay.dpr = dpr;
    lay.topH = Math.round(Math.min(0.4 * h, clamp(h * 0.31, 50, 150)));
    lay.secH = h - lay.topH;
    lay.px = clamp(lay.secH / 150, 0.75, 2.4);
    lay.floor = Math.max(2.5, 3 * lay.px);
    lay.waterUp = Math.round(lay.secH * 0.34);
    // Op een breed, laag vlak mag de goot breder: tot ruim driekwart. Hoe lang hij kan zijn hangt af van de hoogte
    // die een steile stand nodig heeft; past dat niet met de overdreven helling, dan wordt de helling op ware
    // grootte getekend en de goot zo lang als dan nog past.
    const wide = clamp(BOX_SHARE + (w / lay.secH - WIDE_FROM) * 0.15, BOX_SHARE, BOX_SHARE_WIDE) * w;
    const inner = (0.28 * lay.secH) / G.wall; // de schaal van de hoogten in de goot, voor de lengte bekend is
    const room = lay.secH - lay.floor - 8 * lay.px - (lay.waterUp + FIT_INLET * inner);
    lay.gain = clamp(Math.asin(clamp(room / wide, 0, 1)) / (FIT_PITCH * RAD), 1, PITCH_GAIN);
    lay.Lp = Math.min(wide, room / Math.sin(FIT_PITCH * lay.gain * RAD));
    lay.X = lay.Lp / G.length;
    lay.K = clamp(inner, 1.3 * lay.X, 3.2 * lay.X);
    lay.x0 = Math.min(Math.max(0.24 * w, (w - lay.Lp) / 2), 0.71 * (w - lay.Lp));
    lay.bucketX = Math.max(23 * lay.px, lay.x0 * 0.3); // de emmer staat op een kei aan de kant
    lay.bankTop = lay.waterUp - 7 * lay.px;
    lay.bedUp = lay.waterUp + depthPx(site.depth);
    lay.dropPx = site.drop * lay.gain * lay.X;
    lay.bedDown = Math.min(lay.bedUp + lay.dropPx, lay.secH - 5 * lay.px);
    lay.streamSpeed = site.speed;
    lay.topMid = lay.secH + lay.topH / 2;
    lay.Y = Math.min(0.9 * lay.X, (0.5 * lay.topH) / G.width);
    lay.yawMost = Math.atan2(lay.topH / 2 - (G.width / 2) * lay.Y - 3, lay.Lp / 2);
  }

  /** De maten op de oever: de goot en de emmer vullen het hele beeld. */
  function layoutBank() {
    lay.w = w;
    lay.h = h;
    lay.secH = h;
    lay.topH = 0;
    lay.px = clamp(Math.min(w / 360, h / 200), 0.75, 2.2);
    lay.Lp = Math.min(0.6 * w, 1.6 * h);
    lay.X = lay.Lp / G.length;
    lay.K = clamp((0.15 * h) / G.wall, 1.2 * lay.X, 3 * lay.X);
    lay.Y = 0.5 * lay.X;
    lay.floor = Math.max(2.5, 3 * lay.px);
    lay.ground = Math.round(h * 0.5);
  }

  /** Maakt de vaste vellen opnieuw als de maat, de plek of het licht veranderd is. */
  function build(mode, site) {
    if (built && built.mode === mode && built.site === site && built.depth === site?.depth && built.drop === site?.drop && built.night === pal.night) return;
    built = { mode, site, depth: site?.depth, drop: site?.drop, night: pal.night };
    posed = false;
    fresh = true;
    freeLayers(layers);
    if (mode === 'stream') {
      layoutStream(site);
      layers = {
        backdrop: paintBackdrop(lay, pal, dpr),
        bed: paintStreamBed(lay, pal, dpr),
        boxSide: paintBoxSide(lay, pal, dpr),
        boxTop: paintBoxTop(lay, pal, dpr),
        tools: paintTools(lay, pal, dpr),
        grains: paintGrains(lay, pal, dpr),
      };
      lay.streamFade = verticalFade(ctx, lay.waterUp - 4, lay.secH, [[0, pal.waterTop], [0.35, pal.waterMid], [1, pal.waterDeep]]);
      lay.boxWaterFade = verticalFade(ctx, -G.wall * lay.K, 0, [[0, pal.boxWaterTop], [1, pal.boxWaterLow]]);
    } else {
      layoutBank();
      layers = {
        bank: paintBank(lay, pal, dpr),
        boxSide: paintBoxSide(lay, pal, dpr),
        boxBare: paintBoxSide(lay, pal, dpr, true),
        parts: paintParts(lay, pal, dpr),
        tools: paintTools(lay, pal, dpr),
        grains: paintGrains(lay, pal, dpr),
      };
    }
  }

  /** Waar de goot nu ligt: de inloop op zijn diepte onder het beekwater, de helling uit het stromingsbeeld. */
  function pose(setup, field, dt) {
    const y0 = lay.waterUp + (setup.zUp < 0 ? depthPx(-setup.zUp) : -setup.zUp * lay.K);
    const theta = Math.min(PITCH_MOST, (field ? field.pitch : 0) * lay.gain) * RAD;
    const yaw = setup.yaw === 0 ? 0 : Math.min(lay.yawMost, (2.5 + setup.yaw * 1.5) * RAD); // iets overdreven: een paar graden zie je anders niet
    if (!posed) { lay.y0 = y0; lay.theta = theta; lay.yaw = yaw; }
    posed = true;
    const ease = 1 - Math.exp(-POSE_EASE * dt);
    lay.y0 += (y0 - lay.y0) * ease;
    lay.theta += (theta - lay.theta) * ease;
    lay.yaw += (yaw - lay.yaw) * ease;
    lay.cos = Math.cos(lay.theta);
    lay.sin = Math.sin(lay.theta);
    lay.x1 = lay.x0 + lay.Lp * lay.cos;
    lay.y1 = lay.y0 + lay.Lp * lay.sin;
    // het beekwater bij de uitloop volgt uit hoe hoog de uitloop erboven of eronder ligt
    const level = setup.zDown < 0 ? lay.y1 - depthPx(-setup.zDown) : lay.y1 + lay.K * FALL_ROOM * (1 - Math.exp(-setup.zDown / FALL_ROOM));
    lay.waterDown = clamp(level, lay.waterUp + 3 * lay.px, lay.bedDown - 10 * lay.px);
    lay.heap = setup.divert * 0.3 * Math.max(0, -setup.zUp) * lay.K; // de omleidstenen stuwen het water op
    lay.headIn = clamp((lay.y0 - lay.waterUp + lay.heap) / lay.K, 0, G.wall);
    // ligt de goot zo steil dat de uitloop onder de rand zou zakken, dan schuift de hele doorsnede zoveel omhoog
    lay.shift = clamp(lay.y1 + lay.floor + 8 * lay.px - lay.secH, 0, lay.waterUp - 12 * lay.px);
  }

  // ---- tekenen ----

  function drawInStream(session, field, look, dt) {
    const { setup, site } = session;
    build('stream', site);
    pose(setup, field, dt);
    const { tools } = layers;

    // uitlezen, en de deeltjes verder zetten in stappen die klein genoeg zijn
    const level = (Math.tan(lay.theta) * lay.X) / lay.K; // zoveel diepte per meter goot is op het scherm waterpas
    sinceSense += dt;
    if (sense.known !== session) {
      senseReset(sense, session, field);
      senseFrame(sense, session, field, 0, level);
      resetGrains(grains, sense, budget, random);
      sinceSense = 0;
    } else if (sinceSense >= SENSE_EVERY) {
      senseSlow(sense, session, field);
      sinceSense = 0;
    }
    senseFrame(sense, session, field, dt, level);
    const pouring = look.pour > 0;
    for (let left = dt; left > 1e-6; left -= SUB_STEP) {
      const step = Math.min(SUB_STEP, left);
      stepWater(water, sense, budget, step, random);
      stepGrains(grains, sense, budget, step, pouring, random);
    }

    // de doorsnede
    const scale = layers.backdrop.canvas.width / lay.w;
    ctx.save();
    if (lay.shift > 0) { // onder de opgeschoven doorsnede blijft de diepe beekbodem staan
      ctx.drawImage(layers.bed.canvas, 0, 0, lay.w, lay.secH);
      ctx.translate(0, -lay.shift);
    }
    ctx.drawImage(layers.backdrop.canvas, 0, 0, lay.w * scale, lay.secH * scale, 0, 0, lay.w, lay.secH);
    drawStream(ctx, lay, pal, budget, time);
    ctx.drawImage(layers.bed.canvas, 0, 0, lay.w, lay.secH);
    drawPile(ctx, lay, pal, sense, layers.grains);
    drawSupports(ctx, tools, lay);
    drawDivert(ctx, tools, lay, setup.divert, time);
    ctx.save();
    ctx.translate(lay.x0, lay.y0);
    ctx.rotate(lay.theta);
    stamp(ctx, layers.boxSide, 0, 0);
    drawBoxWater(ctx, lay, sense, time);
    drawPockets(ctx, lay, pal, sense);
    drawSheet(ctx, lay, pal, sense);
    const gap = bedAt(lay, lay.x1 + 12 * lay.px) - lay.y1;
    drawGrainsSide(ctx, lay, layers.grains, grains, sense, budget, time, Math.max(3, gap * (1 - Math.sqrt(sense.blockShown))));
    drawEddies(ctx, lay, pal, water, sense);
    drawStreaks(ctx, lay, pal, water, sense, budget);
    drawBoxSurface(ctx, lay, pal, sense, time);
    if (setup.ballast) drawBallast(ctx, tools, lay);
    ctx.restore();
    drawOutfall(ctx, lay, pal, sense, time);
    if (session.batch) {
      const share = grainsOf(session.batch.bulk) / grainsOf(session.batch.full);
      const inScoop = session.scoop ? grainsOf(session.scoop.bulk) / grainsOf(session.scoop.full) : 0;
      drawFeeding(ctx, tools, lay, pal, session.phase === 'feeding' ? look : NO_HANDS, share, inScoop, budget, time, layers.grains);
    }
    ctx.restore();

    // van boven
    ctx.drawImage(layers.backdrop.canvas, 0, lay.secH * scale, lay.w * scale, lay.topH * scale, 0, lay.secH, lay.w, lay.topH);
    drawTopStream(ctx, lay, pal, budget, time);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, lay.secH, lay.w, lay.topH);
    ctx.clip();
    drawDivertTop(ctx, tools, lay, setup.divert);
    // de goot draait om zijn midden als de stroming hem verschoven heeft
    ctx.translate(lay.x0 + (lay.Lp * lay.cos) / 2, lay.topMid);
    ctx.rotate(lay.yaw);
    ctx.scale(lay.cos, 1); // even lang als de schuine goot erboven, zodat de riffles onder elkaar staan
    ctx.translate(-lay.Lp / 2, 0);
    stamp(ctx, layers.boxTop, 0, 0);
    drawTopWater(ctx, lay, pal, sense);
    drawTopSand(ctx, lay, pal, sense);
    if (session.phase === 'feeding') drawCloudTop(ctx, tools, lay, look);
    drawGrainsTop(ctx, lay, layers.grains, grains, budget);
    drawTopStreaks(ctx, lay, pal, water, sense, budget);
    if (setup.ballast) drawBallastTop(ctx, tools, lay);
    ctx.restore();
  }

  function drawOnBank(session, look, dt) {
    build('bank', null);
    sense.known = null; // terug in de beek begint het uitlezen opnieuw
    drawBank(ctx, lay, pal, layers.bank, layers, layers.tools, bank, session, look, time, dt);
  }

  /** Hoeveel punten een wateroppervlak met deze diepten op het scherm stroomafwaarts omhoog loopt; 0 = nergens bergop. */
  function climbOf(depths) {
    let lowest = -Infinity, climb = 0; // op het scherm is lager een grotere y
    for (let i = 0; i < depths.length; i++) {
      if (depths[i] < 0.0006) continue;
      const y = (i + 0.5) * G.cellLength * lay.X * lay.sin - depths[i] * lay.K * lay.cos;
      climb = Math.max(climb, lowest - y);
      lowest = Math.max(lowest, y);
    }
    return climb;
  }

  /**
   * Houdt bij hoe lang het tekenen duurt en past het aantal deeltjes daarop aan. Een enkele uitschieter (de browser
   * ruimt op) zegt niets: het gaat erom of een flink deel van de beelden te lang duurt, twee metingen achter elkaar.
   */
  function measure(ms) {
    cost.last = ms;
    cost.sum += ms;
    cost.frames++;
    if (ms > SLOW_DRAW) cost.over++;
    if (ms > FAST_DRAW) cost.above++;
    if (cost.frames < MEASURE) return;
    cost.mean = cost.sum / cost.frames;
    cost.slow = cost.over > MEASURE / 4 ? cost.slow + 1 : 0;
    const quick = cost.above < MEASURE / 10;
    cost.sum = cost.frames = cost.over = cost.above = 0;
    if (budget === STRONG && cost.slow >= 2) { budget = WEAK; demoted = true; sense.known = null; }
    else if (budget === WEAK && !demoted && quick) { budget = STRONG; sense.known = null; }
  }

  /**
   * Tekent één beeld. `look` = { pour: 0..3, submerged, fetch, lift: { tilt, carry } | null, night: 0..1 }; `fetch`
   * loopt van 0 naar 1 terwijl de schep naar de emmer gaat en terug, en is anders null.
   */
  function draw(session, field, look, dt) {
    if (w < SMALLEST || h < SMALLEST) return;
    const begun = performance.now();
    const step = clamp(dt, 0, STEP_MOST);
    time += step;
    const night = Math.round(clamp(look.night ?? 0, 0, 1) * 20) / 20; // in stapjes: elk ander licht kost nieuwe vellen
    if (night !== pal.night) pal = makePalette(night);
    if (session && session.site && IN_STREAM.includes(session.phase)) drawInStream(session, field, look, step);
    else drawOnBank(session, look, step);
    // alleen gewone beelden zeggen iets over het toestel: niet die met nieuwe vellen (en de paar erna) of een sprong in
    // de tijd. Een traag toestel haalt maar een paar beelden per seconde: die tellen juist wel mee.
    if (fresh) cost.skip = WARM_UP;
    else if (cost.skip > 0) cost.skip--;
    else if (dt <= JUMP) measure(performance.now() - begun);
    fresh = false;
  }

  // raakt de browser het tekenvlak kwijt (te weinig geheugen), dan begint hij na het herstel met een leeg vlak
  canvas.addEventListener('contextrestored', resize);
  resize();
  return {
    draw,
    resize,
    dispose() {
      canvas.removeEventListener('contextrestored', resize);
      freeLayers(layers);
      layers = null;
      built = null;
      ctx.clearRect(0, 0, w, h);
    },
    /** Voor wie de tekening wil nakijken: wat het tekenen kost, het aantal deeltjes en hoe het water erbij ligt. */
    stats: () => ({
      meanMs: cost.mean, lastMs: cost.last, frames: cost.frames, strong: budget === STRONG, particles: budget,
      lost: ctx.isContextLost?.() ?? false, grains: grainCounts(grains, budget),
      water: { depths: Array.from(sense.hShown), climb: climbOf(sense.hShown), climbOfModel: climbOf(sense.h) },
    }),
  };
}
