// Het water van de goudwasgoot in 3D: het water in de goot zoals het rekenmodel het geeft, de beek eromheen, het water
// dat bij de uitloop de beek in valt en wat er over de wand loopt. Alles hier leest de rijen van sense.js en de stand
// van de goot, en verandert niets. Eenheid: meters; in de goot loopt z van de inloop (-lengte/2) naar de uitloop, x in
// de breedte en y omhoog vanaf de bodem, net als in view3d-box.js. Per beeld wordt er niets nieuws aangemaakt.
import * as THREE from 'three';
import { SLUICE } from './config.js';
import { GLSL_NOISE } from '../three-kit.js';
import { CELLS, LANES, POCKETS, KINDS, LIGHT, HEAVY, CLAY } from './sense.js';
import { BOX, boxPoint, halfWidthAt } from './view3d-box.js';
import { FLOW, PLAIN_SITE, GLSL_LEVEL, glslCaustics, creekLevel, bedLevel, streamGrid } from './view3d-stream.js';

const G = SLUICE.geometry;
const W = SLUICE.view3d.water;
const L = G.length;
const [RIFFLES_FROM] = G.zones.riffles;
const GRAVITY = SLUICE.tuning.flow.gravity;
const HEAP = SLUICE.tuning.flow.inletDivertGain; // de omleidstenen stuwen het water voor de inloop zoveel op
const TAU = Math.PI * 2;
const WET = 0.0006; // m: ondieper dan dit is er geen water te zien
const BRIM = 0.985; // deel van de wandhoogte: staat het water zo hoog, dan kan het eroverheen
const CREST = 0.004; // m: zo ver achter het begin van een riffle ligt zijn rug
const AGE_MOST = 120; // s: ouder dan dit wordt stilstaand water niet
const CLOCK_MOST = 600; // s: daarna begint de klok van het water opnieuw
const FAR = 4096; // m: daarna begint de afstand die de beek heeft afgelegd opnieuw
const FALL_ROWS = 7; // rijen in het vallende water
const FALL_LEAST = 0.004; // m: lager dan dit valt er niets, dan loopt het water gewoon de beek in
const PLUME = 8; // zoveel metingen onthoudt de beek van wat de goot uit kwam

/** De randen van de banen: daar staan de kolommen van het oppervlak, van de wand met negatieve x naar de andere. */
export const EDGES = LANES + 1;

/**
 * De rijen van het oppervlak, in m vanaf de inloop: de rand van de inloop, het midden van elke cel, het punt waar de
 * brede inloop recht wordt, en de rand van de uitloop.
 */
export const ROW_S = (() => {
  const rows = [0];
  for (let i = 0; i < CELLS; i++) {
    const s = (i + 0.5) * G.cellLength;
    if (rows[rows.length - 1] < G.inletTaper && s > G.inletTaper) rows.push(G.inletTaper);
    rows.push(s);
  }
  rows.push(L);
  return Float64Array.from(rows);
})();
const ROWS = ROW_S.length;
// elke rij ligt tussen twee cellen in: de cel ervoor, de cel erna, en hoe ver hij naar die tweede toe ligt
const ROW_LO = new Uint8Array(ROWS), ROW_HI = new Uint8Array(ROWS), ROW_MIX = new Float32Array(ROWS);
ROW_S.forEach((s, r) => {
  const at = Math.min(CELLS - 1, Math.max(0, s / G.cellLength - 0.5));
  ROW_LO[r] = Math.floor(at);
  ROW_HI[r] = Math.min(CELLS - 1, ROW_LO[r] + 1);
  ROW_MIX[r] = at - ROW_LO[r];
});

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const between = (values, r) => values[ROW_LO[r]] + (values[ROW_HI[r]] - values[ROW_LO[r]]) * ROW_MIX[r];

/** Een waarde per baan, op de rand van een baan: tussen twee banen het midden, aan de wanden doorgetrokken. */
function atEdge(perLane, edge) {
  if (edge === 0) return 1.5 * perLane[0] - 0.5 * perLane[1];
  if (edge === LANES) return 1.5 * perLane[LANES - 1] - 0.5 * perLane[LANES - 2];
  return (perLane[edge - 1] + perLane[edge]) / 2;
}

// ---------- Van wat het rekenmodel zegt naar hoogten en reistijden ----------

export const makeSurface = () => ({ y: new Float32Array(CELLS * EDGES), wet: new Uint8Array(CELLS) });

/** Waar baanrand `edge` op plek s ligt, in m uit het midden van de goot: in de brede inloop verder naar buiten. */
const edgeAt = (s, edge) => (edge / LANES - 0.5) * 2 * halfWidthAt(s);

/**
 * De hoogte van het wateroppervlak boven de bodem van de goot, op ware grootte: `out.y[cel * EDGES + rand]` in meters
 * en `out.wet[cel]` (1 = er staat water). Het is de diepte die de tekening uitleest (`sense.hShown`: met de golf die
 * door de goot reist, en een plas waterpas), naar de lage kant van een scheve goot toe dieper zoals het model de banen
 * dieper maakt (`sense.crossSlope`: dwars over de goot ligt het water waterpas), en nooit boven de wand. Een droge
 * cel heeft geen oppervlak: daar is alles 0.
 * `level` is wat `senseFrame` ook kreeg: zoveel meter diepte per meter goot is waterpas (de tangens van de helling).
 * Het is alleen nodig voor een goot die naar de uitloop toe omhoog loopt en tot de rand vol staat: de wand kapt het
 * water daar af, en zonder dit zou het met de rand mee bergop lopen.
 */
export function surfaceHeights(sense, out = makeSurface(), level = 0) {
  const fall = Math.min(0, level) * G.cellLength;
  for (let i = 0; i < CELLS; i++) {
    const depth = sense.hShown[i];
    const wet = depth >= WET;
    out.wet[i] = wet ? 1 : 0;
    for (let edge = 0; edge < EDGES; edge++) {
      const at = i * EDGES + edge;
      out.y[at] = wet ? clamp(depth + sense.crossSlope * edgeAt((i + 0.5) * G.cellLength, edge), 0, G.wall) : 0;
      if (fall < 0 && i > 0 && out.y[at - EDGES] > 0) out.y[at] = Math.min(out.y[at], Math.max(0, out.y[at - EDGES] + fall));
    }
  }
  return out;
}

/**
 * Hoeveel zand het water in cel `i` troebel maakt, in korrels: alleen wat het water daar in beweging krijgt. Wat blijft
 * liggen is geen wolk, en grind rolt over de bodem zonder het water te kleuren.
 */
function stirred(sense, i) {
  const at = i * KINDS;
  return sense.load[at + LIGHT] * sense.mobile[at + LIGHT] + 0.5 * sense.load[at + HEAVY] * sense.mobile[at + HEAVY] + 1.5 * sense.load[at + CLAY] * sense.mobile[at + CLAY];
}

/** De snelheid van het water op rij `r` en baanrand `edge`. */
const speedAt = (sense, r, edge) => between(sense.u, r) * Math.max(0, atEdge(sense.laneSpeed, edge));

/**
 * Wanneer het water dat nu op elke plek van het oppervlak is de goot in kwam: `born[rij * EDGES + rand]` op de klok
 * `clock` (s). Wat op het water drijft (strepen, rimpels, een wolk zand) wordt daarmee getekend: het gaat dus precies
 * met het water mee, ligt verder uit elkaar waar het water harder gaat, en gaat nooit terug.
 */
export const makeTravel = () => ({ born: new Float32Array(ROWS * EDGES), clock: 0 });

/** Zet de reistijden zoals ze zijn als het water al een poos zo stroomt: voor het eerste beeld van een goot. */
export function settleTravel(travel, sense) {
  for (let edge = 0; edge < EDGES; edge++) {
    travel.born[edge] = travel.clock;
    for (let r = 1; r < ROWS; r++) {
      const pace = Math.max(0.05, (speedAt(sense, r - 1, edge) + speedAt(sense, r, edge)) / 2);
      travel.born[r * EDGES + edge] = Math.max(travel.clock - AGE_MOST, travel.born[(r - 1) * EDGES + edge] - (ROW_S[r] - ROW_S[r - 1]) / pace);
    }
  }
}

/**
 * Zet het water `dt` seconden verder: op elke plek ligt nu het water dat `snelheid × dt` stroomopwaarts lag, of water
 * dat intussen de goot in kwam. Dat klopt bij elke stapgrootte, ook als de snelheid onderweg verandert.
 */
export function stepTravel(travel, sense, dt) {
  if (!(dt > 0)) return;
  const clock = travel.clock + dt;
  for (let edge = 0; edge < EDGES; edge++) {
    // van de uitloop terug: elke rij leest alleen rijen stroomopwaarts, en die zijn dan nog niet veranderd
    for (let r = ROWS - 1; r >= 0; r--) {
      const u = speedAt(sense, r, edge);
      if (!(u > 0)) continue; // stilstaand water blijft waar het is
      const at = r * EDGES + edge;
      const from = ROW_S[r] - u * dt;
      if (from <= 0) { travel.born[at] = clock - ROW_S[r] / u; continue; }
      let k = r;
      while (ROW_S[k - 1] > from) k--;
      const a = travel.born[(k - 1) * EDGES + edge], b = travel.born[k * EDGES + edge];
      travel.born[at] = a + ((b - a) * (from - ROW_S[k - 1])) / (ROW_S[k] - ROW_S[k - 1]);
    }
  }
  travel.clock = clock;
  const back = clock > CLOCK_MOST ? CLOCK_MOST : 0; // de klok begint opnieuw: het patroon verspringt dan één keer
  travel.clock -= back;
  for (let at = 0; at < travel.born.length; at++) travel.born[at] = Math.max(travel.born[at] - back, travel.clock - AGE_MOST);
}

// ---------- Het licht op water ----------

const f = (value, digits = 4) => value.toFixed(digits);

// Wat elk wateroppervlak hier deelt, zoals bij de goudpan (pan3d.js): de spiegeling van lucht en boomkruinen, sterker
// naarmate je er schuiner op kijkt; de zon die op de rimpels glinstert; de nacht, de lamp en de verte.
const GLSL_SURFACE = /* glsl */`
precision highp float;
varying vec3 vW;
uniform float uTime, uNight, uDepthFade;
uniform vec3 uShallow, uDeep, uSun, uSky, uFoam, uSand, uLampCol, uLampPos, uFogColor;
uniform vec2 uFog, uVeil;
${GLSL_NOISE}
// N = de normaal; col en a = de kleur en de dekking van het water zelf; pc = de plek, voor de boomkruinen en de
// glinstering (wat meedrijft geeft hier een plek die meedrijft); gleam = licht dat er nog bij komt: een streep, schuim
vec4 lit(vec3 N, vec3 col, float a, vec2 pc, float gleam) {
  vec3 V = normalize(cameraPosition - vW);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  float canopy = smoothstep(0.3, 0.7, noise(R.xz * 3.6 + pc * 0.25));
  vec3 refl = mix(vec3(0.04, 0.10, 0.07), uSky, canopy * 0.5 + 0.05);
  float day = 1.0 - uNight;
  float sd = max(dot(R, uSun), 0.0);
  float glint = noise(pc * 46.0);
  float sparkle = smoothstep(0.62, 0.92, glint);
  float spec = (pow(sd, 1500.0) * 0.9 + pow(sd, 320.0) * 0.4 * sparkle) * day;
  float glit = pow(sd, 30.0) * 0.03 * day;
  // losse glinsteringen die aan en uit gaan, ook waar de zon niet recht in het water spiegelt
  glit += 0.3 * smoothstep(0.88, 0.97, glint) * (0.5 + 0.5 * sin(uTime * 5.0 + glint * 70.0)) * smoothstep(0.35, 0.8, canopy) * day;
  // ook recht van boven zie je iets van de lucht tussen de boomkruinen: zachte lichte plekken
  float sheen = 0.05 * smoothstep(0.3, 0.85, canopy);
  col = mix(col, refl, fres + sheen) + spec + (glit + gleam * (0.3 + 0.7 * day)) * uSky;
  a = clamp(mix(a, 1.0, fres + sheen * 0.6) + spec + glit + gleam * (0.5 + 0.5 * day), 0.0, 1.0);
  if (uNight > 0.0 || uLampCol.r + uLampCol.g + uLampCol.b > 0.0) { // overdag zonder lamp is hier niets te doen
    col *= mix(1.0, 0.2, uNight);
    // de lamp: een zachte gloed dichtbij, en zijn licht dat op de rimpels danst
    float lampD = distance(vW, uLampPos);
    float lampGlint = pow(max(dot(R, normalize(uLampPos - vW)), 0.0), 36.0) * (0.35 + 0.65 * sparkle);
    col += uLampCol * ((0.05 * (0.6 + 0.4 * canopy) + 0.9 * lampGlint + 0.15 * gleam) / (0.25 + lampD * lampD));
    // rimpels die naar het licht toe hellen, lichten op: daaraan zie je in het donker dat er water is
    float toLamp = smoothstep(0.05, 0.15, dot(N.xz, normalize(uLampPos.xz - vW.xz))) / (0.5 + lampD * lampD);
    float toMoon = smoothstep(0.05, 0.15, dot(N.xz, normalize(uSun.xz))) * uNight;
    col += uLampCol * toLamp * 0.16 + vec3(0.3, 0.42, 0.6) * toMoon * 0.05;
    a = clamp(a + (lampGlint + toLamp * 0.3) * dot(uLampCol, vec3(0.3)) + toMoon * 0.12, 0.0, 1.0);
  }
  col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, distance(cameraPosition, vW)));
  return vec4(col, a);
}`;

const GLSL_OUT = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

// ---------- De beek ----------

const CREEK_VERT = /* glsl */`
attribute float aDepth;
attribute vec2 aWake;
uniform vec3 uHeap; // x en z van de plek voor de inloop, en hoeveel het water daar opgestuwd staat (m)
varying vec3 vW;
varying float vDepth;
varying vec2 vWake;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec2 away = w.xz - uHeap.xy;
  float heap = uHeap.z * exp(-dot(away, away) / 0.02);
  w.y += heap;
  vW = w.xyz;
  vDepth = aDepth > 0.0 ? aDepth + heap : aDepth;
  vWake = aWake;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Helder water met de spiegeling van lucht en boomkruinen, zoals de beek bij de goudpan. Het rimpelt, en de rimpels,
// de strepen en het schuim drijven stroomafwaarts: dezelfde kant op als het water in de goot. Binnen de wanden van de
// goot is er geen beek: daar hoort het water van de goot. Achter een steen die boven water uitkomt ligt een kielzog.
const CREEK_FRAG = /* glsl */`
${GLSL_SURFACE}
${glslCaustics()}
varying float vDepth;
varying vec2 vWake;
uniform float uBoxOn, uDrift, uRun, uBlock, uPlumeAt, uPlumePace;
uniform mat4 uBoxInv;
uniform vec2 uFlow, uFallDir;
uniform vec4 uFall; // waar het water uit de goot in de beek komt: x, z, halve breedte, sterkte
uniform vec4 uSpill; // wat er over de wand loopt: hoe hard over de wand met negatieve en met positieve x, en van waar tot waar (m langs de goot)
uniform float uPlume[${PLUME}]; // hoe bruin het water was dat de goot uit kwam: nu, en steeds een stap eerder
void main() {
  if (vDepth <= 0.0) discard;
  // waar staat dit punt ten opzichte van de goot?
  vec4 lp = uBoxInv * vec4(vW, 1.0);
  float s = lp.z + ${f(L / 2)};
  float halfW = mix(${f(G.inletWidth / 2)}, ${f(G.width / 2)}, clamp(s / ${f(G.inletTaper)}, 0.0, 1.0)) + ${f(BOX.sheet)};
  float beside = abs(lp.x) - halfW;
  bool against = uBoxOn > 0.5 && s > 0.0 && s < ${f(L)} && lp.y > ${f(-BOX.floor)} && lp.y < ${f(G.wall + 0.003)};
  if (against && beside < 0.0) discard;

  vec2 p = vW.xz;
  vec2 along = uFlow, across = vec2(uFlow.y, -uFlow.x);
  vec2 q = (p - uFlow * uDrift) * 5.0;
  float t = uTime;
  q += 0.3 * vec2(sin(q.y * 0.83 + t * 0.05), cos(q.x * 0.71 - t * 0.04)); // een beetje verbogen: geen rechte golven
  // zes golfjes over elkaar; hier staat meteen hun helling
  vec2 d = vec2(2.1, 0.7) * (0.30 * cos(dot(q, vec2(2.1, 0.7)) - t * 0.5));
  d += vec2(-1.3, 3.4) * (0.22 * cos(dot(q, vec2(-1.3, 3.4)) - t * 0.9 + 1.7));
  d += vec2(4.6, -2.2) * (0.14 * cos(dot(q, vec2(4.6, -2.2)) - t * 1.2 + 0.4));
  d += vec2(3.1, 6.3) * (0.09 * cos(dot(q, vec2(3.1, 6.3)) - t * 1.7 + 2.9));
  d += vec2(-8.2, 4.1) * (0.05 * cos(dot(q, vec2(-8.2, 4.1)) - t * 2.2 + 5.1));
  d += vec2(11.0, 9.0) * (0.03 * cos(dot(q, vec2(11.0, 9.0)) - t * 2.6));
  d *= 0.085;

  // wat op het water ligt drijft mee: dunne strepen in de lengte van de stroom
  vec2 afloat = vec2(dot(p, across), dot(p, along) - uRun);
  float lines = noise(afloat * vec2(70.0, 7.0));
  float gleam = 0.07 * smoothstep(0.76, 0.95, lines);
  d += across * ((lines - 0.5) * 0.05);

  // achter een steen die boven water uitkomt: twee lichte randen die uit elkaar lopen, en rustiger water ertussen
  float rim = vWake.x * smoothstep(0.5, 0.8, abs(vWake.y)) * (1.0 - smoothstep(0.95, 1.25, abs(vWake.y)));
  float lee = vWake.x * (1.0 - smoothstep(0.25, 0.7, abs(vWake.y)));
  float chop = 0.3 + 1.4 * lines; // de randen zijn gebroken lijntjes die meedrijven
  d *= 1.0 - 0.6 * lee;
  d += across * (rim * 0.22 * sign(vWake.y) * chop);
  gleam += rim * 0.24 * chop;

  // tegen de wand van de goot: een paar rimpels langs de wand
  float hug = against ? 1.0 - smoothstep(0.0, 0.035, beside) : 0.0;
  d.x += hug * 0.16 * sign(lp.x) * sin(beside * 260.0 - t * 3.0);

  // loopt de goot over, dan valt dat water naast de wand in de beek: daar schuimt het
  float spilt = (lp.x < 0.0 ? uSpill.x : uSpill.y) * step(uSpill.z - 0.02, s) * step(s, uSpill.w + 0.02) * smoothstep(-0.004, 0.01, beside) * (1.0 - smoothstep(0.015, 0.05, beside));
  float foam = 0.0;
  if (spilt > 0.01) {
    float splash = noise(vec2(beside * 80.0, (s - uRun) * 45.0));
    d += spilt * 0.4 * (vec2(splash, 1.0 - splash) - 0.5);
    foam = smoothstep(0.42, 0.56, splash * (0.4 + 0.6 * spilt));
  }

  // helder en ondiep: je kijkt naar de bodem; hoe dieper, hoe meer de kleur van het water zelf
  float deep = 1.0 - exp(-vDepth * uDepthFade);
  // in de schaduw van de bomen is het water donkerder en dichter, in de zon lichter en helderder
  float shade = (1.0 - dapple(p, uTime)) * (1.0 - uNight);
  vec3 col = mix(uShallow, uDeep, deep) * (1.0 - 0.3 * shade) * (1.0 - 0.15 * lee);
  // 's nachts is water een donker vlak: daaraan zie je dan dat het er is
  float a = (mix(uVeil.x, uVeil.y, deep) * (0.8 + 0.5 * shade) + 0.3 * uNight * deep) * smoothstep(0.0, 0.012, vDepth);

  // waar het water uit de goot de beek in komt: onrust en schuim op de plek zelf, vlokken die wegdrijven en oplossen,
  // en de wolk zand die de goot uit kwam
  vec2 rel = p - uFall.xy;
  float al = dot(rel, uFallDir), ac = dot(rel, vec2(uFallDir.y, -uFallDir.x));
  if (uFall.w > 0.0 && al > -0.3 && al < 1.3 && abs(ac) < 0.6) { // alleen in de buurt: verderop is er niets van te zien
    float wide = uFall.z + 0.02 + max(al, 0.0) * 0.32; // het waaiert uit
    float inside = 1.0 - smoothstep(wide * 0.75, wide * 1.15, abs(ac));
    float here = exp(-(al * al) / 0.003) * (1.0 - smoothstep(uFall.z * 0.9, uFall.z * 1.1 + 0.02, abs(ac)));
    float trail = smoothstep(-0.05, 0.03, al) * exp(-max(al, 0.0) / 0.2) * inside;
    vec2 seen = vec2(ac, al - uRun);
    float churn = noise(seen * vec2(60.0, 34.0)), flecks = noise(seen * vec2(34.0, 15.0) + 3.0);
    d += uFall.w * (here * 0.5 + trail * 0.16) * (vec2(churn, flecks) - 0.5);
    foam += uFall.w * (here * smoothstep(0.3, 0.65, churn) + 0.8 * trail * smoothstep(0.6, 0.86, flecks));
    // een dichte uitloop: het water kan niet weg en duwt kringen de beek in
    float ring = length(rel);
    float swell = uBlock * sin(ring * 95.0 - t * 4.0) * exp(-ring / 0.22);
    d += (rel / max(ring, 1e-3)) * 0.12 * swell;
    gleam += 0.1 * max(swell, 0.0);
    float age = max(al, 0.0) / (uPlumePace * ${f(W.plumeStep)}) - uPlumeAt;
    float back = clamp(age, 0.0, ${f(PLUME - 1.001, 3)});
    int i = int(back);
    float load = mix(uPlume[i], uPlume[i + 1], back - float(i));
    float sand = load * smoothstep(-0.05, 0.04, al) * exp(-max(al, 0.0) / 0.5) * exp(-(ac * ac) / (wide * wide * 1.3)) * (0.5 + 0.7 * flecks);
    col = mix(col, uSand, clamp(sand, 0.0, 1.0));
    a = mix(a, 0.9, clamp(sand, 0.0, 1.0) * 0.9);
  }
  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.85);
  a = max(a, clamp(foam, 0.0, 1.0) * 0.8);

  vec3 N = normalize(vec3(-d.x, 1.0, -d.y));
  gl_FragColor = lit(N, col, a, vec2(p.x, p.y - uRun * 0.4) * 5.0, gleam * (0.4 + 0.6 * smoothstep(0.0, 0.04, vDepth)));
  ${GLSL_OUT}
}`;

// ---------- Het water in de goot ----------

const CHANNEL_VERT = /* glsl */`
attribute vec4 aFlow;
attribute vec2 aWave;
varying vec3 vW, vL, vAx, vAy, vAz;
varying vec4 vFlow;
varying vec2 vWave;
void main() {
  vL = position;
  vFlow = aFlow;
  vWave = aWave;
  mat3 turn = mat3(modelMatrix);
  vAx = normalize(turn[0]); vAy = normalize(turn[1]); vAz = normalize(turn[2]);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Open water dat door de goot stroomt. Wat erop drijft (strepen, fijne rimpels, een wolk zand) staat op de plek en de
// reistijd van het water zelf, en gaat dus mee, sneller en langer uitgerekt waar het water harder gaat; langzaam water
// is glad en spiegelt. Wat bij de goot hoort staat stil: achter elke riffle een deuk in het oppervlak die oplicht, en
// daarachter kleine draaikolken zolang het water in dat vak rolt.
const CHANNEL_FRAG = /* glsl */`
${GLSL_SURFACE}
${GLSL_LEVEL}
${glslCaustics()}
varying vec3 vL, vAx, vAy, vAz;
varying vec4 vFlow; // diepte (m), snelheid (m/s), wanneer dit water de goot in kwam (s), troebel (0..1)
varying vec2 vWave; // de helling van het oppervlak langs de goot, en hoe hard het water hier stijgt (0..1)
uniform float uBoxFade;
uniform vec2 uBoxVeil;
uniform float uEddy[${POCKETS}], uTurn[${POCKETS}];
void main() {
  float depth = vFlow.x;
  if (depth < ${f(WET)}) discard;
  // ligt de goot hier helemaal onder het beekwater, dan is de beek het water dat je ziet
  if (creekLevel(vW.z) - vW.y > ${f(G.wall + 0.003)} - depth) discard;
  float s = vL.z + ${f(L / 2)};
  float u = vFlow.y;
  float fast = smoothstep(${f(W.streak[0])}, ${f(W.streak[1])}, u);
  float thin = 1.0 - smoothstep(0.02, 0.045, depth); // 1 = een dun laagje, 0 = tot aan de rand

  // strepen en fijne rimpels die met het water meegaan
  vec2 at = vec2(vL.x, vFlow.z);
  float fine = noise(at * vec2(150.0, 14.0));
  float broad = noise(at * vec2(45.0, 4.5) + 7.0);
  float third = noise(at * vec2(110.0, 13.0) + 3.1);
  float streak = smoothstep(0.48, 0.8, fine * 0.62 + broad * 0.5) * fast;
  float rough = 0.05 + 0.4 * fast * (0.55 + 0.45 * thin);
  // de helling van het oppervlak, dwars en langs de goot; langs de goot liggen de rimpels van snel water verder uit elkaar
  vec2 d = vec2((fine - 0.5) * 1.3 + (broad - 0.5) * 0.8, (third - 0.5) * 0.6 * min(1.0 / max(u, 0.3), 2.5)) * rough;
  d.y += vWave.x;
  float rush = smoothstep(0.9, 1.25, u); // het water schiet
  float gleam = streak * (0.2 + 0.3 * thin + 0.4 * rush) + 0.3 * rush * smoothstep(0.55, 0.9, broad * 0.6 + fine * 0.5);

  float over = (s - ${f(RIFFLES_FROM + CREST)}) / ${f(G.riffleSpacing)}; // 0 = boven de rug van de eerste riffle, 1 = boven de volgende
  if (over > -0.2 && over < ${f(G.riffleCount + 0.5, 1)}) {
    float p = fract(over);
    // in een dun laagje snel water staat achter elke riffle een deuk, en die vangt het licht; diep water gaat er vlak overheen
    float shallow = 1.0 - smoothstep(0.022, 0.047, depth);
    float wave = shallow * clamp(u / 0.8, 0.15, 1.4);
    float dip = exp(-(p - 0.2) * (p - 0.2) / 0.018), back = exp(-(p - 0.55) * (p - 0.55) / 0.03);
    d.y += wave * ${f(W.riffleWave / G.riffleSpacing)} * (2.0 * (p - 0.2) / 0.018 * dip - 1.2 * (p - 0.55) / 0.03 * back);
    gleam += wave * (0.5 * dip * (0.45 + 0.75 * fine) + 0.12 * back * broad);
    // waar het echt ruw is, of waar de riffle bijna boven water komt, breekt het water erop wit
    float bare = 1.0 - smoothstep(${f(BOX.rack + G.riffleHeight)}, ${f(BOX.rack + G.riffleHeight + 0.007)}, depth);
    gleam += dip * (0.5 * smoothstep(1.05, 1.6, u) * shallow + 0.6 * bare * fast) * smoothstep(0.3, 0.7, broad * 0.5 + fine * 0.5);

    // achter de riffle: kleine draaikolken naast elkaar, om en om de andere kant op
    int pocket = int(clamp(floor(over), 0.0, ${f(G.riffleCount - 1, 1)})) + 1;
    float eddy = over > 0.0 && over < ${f(G.riffleCount, 1)} ? uEddy[pocket] : 0.0;
    if (eddy > 0.01) {
      float lane = vL.x / ${f(G.width / 3)} + 0.5 * mod(float(pocket), 2.0);
      float cell = floor(lane);
      float spin = mod(cell, 2.0) * 2.0 - 1.0;
      vec2 r = vec2((lane - cell - 0.5) * ${f(G.width / 3)} + (hash(vec2(cell, float(pocket))) - 0.5) * 0.02, (p - 0.45) * ${f(G.riffleSpacing)});
      float size = ${f(W.swirl)} * (0.55 + 0.45 * eddy);
      float far = length(r);
      float arm = smoothstep(0.2, 0.95, sin(atan(r.y, r.x) + spin * (far * 300.0 - uTurn[pocket])));
      float swirl = eddy * arm * exp(-far * far / (size * size)) * smoothstep(0.0, 0.004, far);
      d += swirl * 0.5 * spin * vec2(-r.y, r.x) / max(far, 1e-4);
      gleam += swirl * 0.3;
    }
  }

  // een golf die door de goot reist: waar het water snel stijgt, breekt het licht
  gleam += vWave.y * (0.12 + 0.4 * smoothstep(0.4, 0.8, broad));

  float deep = 1.0 - exp(-depth * uBoxFade);
  vec3 col = mix(uShallow, uDeep, deep);
  float a = (mix(uBoxVeil.x, uBoxVeil.y, deep) * (0.75 + 0.5 * broad) + 0.3 * uNight * deep) * smoothstep(${f(WET)}, 0.004, depth);
  // lichtvlekken op de bodem van de goot, door het water gezien
  gleam += 0.14 * caustics(vW.xz * 1.5, uTime) * (1.0 - uNight) * smoothstep(0.004, 0.02, depth) * (1.0 - vFlow.w);
  // een wolk zand: bruin en ondoorzichtig waar er veel onderweg is, en hij gaat met het water mee
  float sand = clamp(vFlow.w * (0.45 + 1.1 * broad), 0.0, 1.0);
  col = mix(col, uSand, sand);
  a = mix(a, 0.92, sand);
  gleam *= 1.0 - 0.75 * sand; // troebel water glinstert niet

  d *= 1.0 - 0.7 * uNight; // in het donker tekent alleen de lamp het water: rustiger, anders gloeit de hele goot
  vec3 n = normalize(vec3(-d.x, 1.0, -d.y));
  gl_FragColor = lit(normalize(vAx * n.x + vAy * n.y + vAz * n.z), col, a, vec2(vL.x, vFlow.z * 0.3) * 5.0, gleam * smoothstep(${f(WET)}, 0.005, depth));
  ${GLSL_OUT}
}`;

// ---------- Vallend water: bij de uitloop en over de wand ----------

const SHEET_VERT = /* glsl */`
attribute vec3 aSheet;
varying vec3 vW, vSheet;
void main() {
  vSheet = aSheet;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Een dun vlies dat onderweg in straaltjes uiteenvalt en wit wordt waar het breekt, zoals het water dat uit de goudpan valt.
const SHEET_FRAG = /* glsl */`
${GLSL_SURFACE}
varying vec3 vSheet; // dwars over het vlies (m), langs de val (0 = de rand, 1 = beneden), dikte (0..1)
void main() {
  float n1 = noise(vec2(vSheet.x * 150.0, vSheet.y * 2.4 - uTime * 5.0));
  float n2 = noise(vec2(vSheet.x * 390.0 + 7.0, vSheet.y * 6.0 - uTime * 8.5));
  float apart = smoothstep(0.1, 0.9, vSheet.y);
  float body = smoothstep(0.12 + apart * 0.4, 0.36 + apart * 0.45, n1 * 0.6 + n2 * 0.4 + (1.0 - apart) * 0.5) * vSheet.z;
  if (body < 0.02) discard;
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(N, cameraPosition - vW) < 0.0) N = -N;
  N = normalize(N + vec3(n2 - 0.5, 0.0, n1 - 0.5) * 0.7);
  float white = apart * smoothstep(0.5, 0.85, n2);
  vec4 c = lit(N, mix(uShallow, uFoam, white * 0.8), 0.2 + 0.5 * white, vW.xz * 5.0, 0.12 + 0.25 * white);
  gl_FragColor = vec4(c.rgb, c.a * body);
  ${GLSL_OUT}
}`;

// ---------- Het kielzog achter een steen ----------

/**
 * Hoe sterk het kielzog van één steen op deze plek is (0..1), en in `out[0]` waar het punt dwars in dat kielzog ligt:
 * -1 en 1 zijn de twee randen, die stroomafwaarts uit elkaar lopen. De beek stroomt naar `FLOW`.
 */
export function wakeOf(x, z, ox, oz, r, out) {
  const al = (x - ox) * FLOW[0] + (z - oz) * FLOW[1], ac = (x - ox) * FLOW[1] - (z - oz) * FLOW[0];
  if (al < -1.6 * r || al > 5 * r) return 0;
  const lateral = ac / (r * 1.05 + 0.2 * Math.max(0, al));
  if (Math.abs(lateral) > 1.5) return 0;
  out[0] = lateral;
  // voor de steen staat het water er even tegenop; erachter ebt het kielzog weg
  return (al < 0 ? 1 + al / (1.6 * r) : Math.exp(-al / (2.2 * r))) * (1 - smooth((Math.abs(lateral) - 1.1) / 0.4));
}

// ---------- Alles bij elkaar ----------

/**
 * Maakt het water. `scene` is waar de beek en het vallende water in komen; `kit` is wat de tekening deelt:
 *   shared   de waarden die alle tekenvellen van de beek delen: { uDrop, uTime, uNight, uFog, uFogColor }
 *   box      de groep van de goot: het water in de goot hangt eraan en ligt dus altijd zoals de goot ligt
 *   pose     de stand van de goot nu, zoals `boxPose` hem geeft; wordt elk beeld opnieuw gelezen
 * Geeft terug:
 *   update(sense, session, look, dt)  één beeld verder. `sense` zijn de uitgelezen rijen van sense.js, of null als de
 *                                     goot niet in de beek ligt: dan is er alleen de beek. `look` is nog niet nodig.
 *   setSite(site, obstacles)          legt de beek op de hoogten van deze werkplek; roep dit aan voor het eerste beeld
 *   place(obstacles)                  de stenen bij de goot liggen anders: de beek gaat er anders omheen
 *                                     (`obstacles` komt van `makeStream`)
 *   uniforms                          het licht (uSun, uLampCol, uLampPos) en waar de goot ligt (uBoxInv, uBoxOn)
 *   parts                             { creek, channel, fall, spill }: de vier oppervlakken, voor wie wil nakijken
 *   dispose()                         haalt alles weg en ruimt het op
 */
export function makeWater(scene, { shared, box, pose }) {
  // de beek ligt op het raster van de beekbodem
  const { xs, zs, index } = streamGrid();
  const count = xs.length * zs.length;
  const creekPos = new Float32Array(count * 3), creekDepth = new Float32Array(count);
  const wakeFixed = new Float32Array(count * 2), wake = new Float32Array(count * 2);
  for (let j = 0, n = 0; j < zs.length; j++) {
    for (let i = 0; i < xs.length; i++, n++) { creekPos[n * 3] = xs[i]; creekPos[n * 3 + 2] = zs[j]; }
  }
  const creekGeo = new THREE.BufferGeometry();
  creekGeo.setAttribute('position', new THREE.BufferAttribute(creekPos, 3));
  creekGeo.setAttribute('aDepth', new THREE.BufferAttribute(creekDepth, 1));
  creekGeo.setAttribute('aWake', new THREE.BufferAttribute(wake, 2));
  creekGeo.setIndex(index);

  // het licht en de kleur: alle vier de oppervlakken delen ze
  const light = {
    uTime: shared.uTime, uNight: shared.uNight, uFog: shared.uFog, uFogColor: shared.uFogColor,
    uShallow: { value: new THREE.Color(W.shallow) }, uDeep: { value: new THREE.Color(W.deep) },
    uVeil: { value: new THREE.Vector2(W.veil[0], W.veil[1]) }, uDepthFade: { value: W.depthFade },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color(W.sky) },
    uFoam: { value: new THREE.Color(W.foam) }, uSand: { value: new THREE.Color(W.sand) },
    uLampCol: { value: new THREE.Color(0, 0, 0) }, uLampPos: { value: new THREE.Vector3(0, 1, 0) },
  };
  const uniforms = {
    ...light,
    uDrop: shared.uDrop,
    uBoxOn: { value: 1 }, uBoxInv: { value: new THREE.Matrix4() }, uFlow: { value: new THREE.Vector2(FLOW[0], FLOW[1]) },
    uDrift: { value: 0 }, uRun: { value: 0 }, uHeap: { value: new THREE.Vector3() },
    uFall: { value: new THREE.Vector4() }, uSpill: { value: new THREE.Vector4() }, uFallDir: { value: new THREE.Vector2(FLOW[0], FLOW[1]) }, uBlock: { value: 0 },
    uPlume: { value: new Float32Array(PLUME) }, uPlumeAt: { value: 0 }, uPlumePace: { value: 0.3 },
    uBoxFade: { value: W.boxFade }, uBoxVeil: { value: new THREE.Vector2(W.boxVeil[0], W.boxVeil[1]) },
    uEddy: { value: new Float32Array(POCKETS) }, uTurn: { value: new Float32Array(POCKETS) },
  };
  const material = (vertexShader, fragmentShader, more) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, ...more });

  const creek = new THREE.Mesh(creekGeo, material(CREEK_VERT, CREEK_FRAG));
  creek.renderOrder = 5;
  scene.add(creek);

  // het water in de goot: één rij punten per plek uit ROW_S, één kolom per baanrand
  const points = ROWS * EDGES;
  const acrossAt = new Float32Array(points); // x van elk punt
  const position = new Float32Array(points * 3), flow = new Float32Array(points * 4), wave = new Float32Array(points * 2);
  const channelIndex = [];
  for (let r = 0; r < ROWS; r++) {
    for (let edge = 0; edge < EDGES; edge++) {
      const v = r * EDGES + edge;
      acrossAt[v] = edgeAt(ROW_S[r], edge);
      position[v * 3] = acrossAt[v];
      position[v * 3 + 2] = ROW_S[r] - L / 2;
      if (r < ROWS - 1 && edge < LANES) channelIndex.push(v, v + EDGES, v + 1, v + 1, v + EDGES, v + EDGES + 1);
    }
  }
  const dynamic = (array, size) => new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
  const channelGeo = new THREE.BufferGeometry();
  channelGeo.setAttribute('position', dynamic(position, 3));
  channelGeo.setAttribute('aFlow', dynamic(flow, 4));
  channelGeo.setAttribute('aWave', dynamic(wave, 2));
  channelGeo.setIndex(channelIndex);
  channelGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, G.wall / 2, 0), L);
  const channel = new THREE.Mesh(channelGeo, material(CHANNEL_VERT, CHANNEL_FRAG));
  channel.renderOrder = 6;
  channel.visible = false;
  box.add(channel);

  // wat over de wand loopt: per wand een strook van het water, over de omgerolde rand, langs de buitenkant omlaag.
  // De eerste helft is de wand met negatieve x, de tweede die met positieve x.
  const spillPos = new Float32Array(2 * ROWS * 3 * 3), spillSheet = new Float32Array(2 * ROWS * 3 * 3);
  const spillIndex = [];
  for (let side = 0; side < 2; side++) {
    const out = side ? 1 : -1;
    for (let r = 0; r < ROWS; r++) {
      const half = halfWidthAt(ROW_S[r]);
      const over = [[half, G.wall - 0.001, 0], [half + BOX.sheet + 0.004, G.wall + BOX.lip + 0.0015, 0.25], [half + BOX.sheet + 0.022, G.wall - 0.06, 1]];
      over.forEach(([x, y, down], k) => {
        const v = (side * ROWS + r) * 3 + k;
        spillPos.set([out * x, y, ROW_S[r] - L / 2], v * 3);
        spillSheet.set([ROW_S[r], down, 0], v * 3);
        if (r < ROWS - 1 && k < 2) spillIndex.push(v, v + 3, v + 1, v + 1, v + 3, v + 4);
      });
    }
  }
  const sheetMaterial = () => material(SHEET_VERT, SHEET_FRAG, { side: THREE.DoubleSide });
  const spillGeo = new THREE.BufferGeometry();
  spillGeo.setAttribute('position', new THREE.BufferAttribute(spillPos, 3));
  spillGeo.setAttribute('aSheet', dynamic(spillSheet, 3));
  spillGeo.setIndex(spillIndex);
  spillGeo.computeBoundingSphere();
  const spill = new THREE.Mesh(spillGeo, sheetMaterial());
  spill.renderOrder = 7;
  spill.visible = false;
  box.add(spill);

  // wat bij de uitloop de beek in valt: een boog van de rand naar het beekwater, per baanrand uitgerekend
  const fallPos = new Float32Array(FALL_ROWS * EDGES * 3), fallSheet = new Float32Array(FALL_ROWS * EDGES * 3);
  const fallIndex = [];
  for (let k = 0; k < FALL_ROWS - 1; k++) {
    for (let edge = 0; edge < LANES; edge++) {
      const v = k * EDGES + edge;
      fallIndex.push(v, v + EDGES, v + 1, v + 1, v + EDGES, v + EDGES + 1);
    }
  }
  const fallGeo = new THREE.BufferGeometry();
  fallGeo.setAttribute('position', dynamic(fallPos, 3));
  fallGeo.setAttribute('aSheet', dynamic(fallSheet, 3));
  fallGeo.setIndex(fallIndex);
  const fall = new THREE.Mesh(fallGeo, sheetMaterial());
  fall.renderOrder = 7;
  fall.frustumCulled = false; // hij verplaatst elk beeld
  fall.visible = false;
  scene.add(fall);

  const surface = makeSurface();
  const travel = makeTravel();
  const was = new Float32Array(CELLS), front = new Float32Array(CELLS); // de diepte van het vorige beeld, en hoe hard het water stijgt
  const spot = [0, 0, 0], side = [0];
  let site = PLAIN_SITE;
  let known = null; // de sessie waar de reistijden en de golf bij horen
  let sincePlume = 0;

  /** Het kielzog van een rij stenen ([x, z, straal] achter elkaar) op elk punt van de beek: het sterkste telt. */
  function wakes(list, length, from, into) {
    for (let j = 0, n = 0; j < zs.length; j++) {
      for (let i = 0; i < xs.length; i++, n++) {
        let most = from ? from[n * 2] : 0, lateral = from ? from[n * 2 + 1] : 0;
        for (let k = 0; k < length; k += 3) {
          const strength = wakeOf(xs[i], zs[j], list[k], list[k + 1], list[k + 2], side);
          if (strength > most) { most = strength; lateral = side[0]; }
        }
        into[n * 2] = most;
        into[n * 2 + 1] = lateral;
      }
    }
  }

  function place(obstacles) {
    if (obstacles) wakes(obstacles.moved, 3 * obstacles.movedCount, wakeFixed, wake);
    else wake.set(wakeFixed);
    creekGeo.attributes.aWake.needsUpdate = true;
  }

  function setSite(next, obstacles) {
    site = next;
    for (let j = 0, n = 0; j < zs.length; j++) {
      for (let i = 0; i < xs.length; i++, n++) {
        const level = creekLevel(site, zs[j]);
        creekPos[n * 3 + 1] = level;
        creekDepth[n] = level - bedLevel(site, xs[i], zs[j]);
      }
    }
    creekGeo.attributes.position.needsUpdate = creekGeo.attributes.aDepth.needsUpdate = true;
    creekGeo.computeBoundingSphere();
    wakes(obstacles ? obstacles.fixed : [], obstacles ? obstacles.fixed.length : 0, null, wakeFixed);
    place(obstacles);
  }

  /** Er is geen water in de goot te zien: de goot ligt niet in de beek, of hij is droog. */
  function still() {
    channel.visible = fall.visible = spill.visible = false;
    uniforms.uFall.value.w = 0;
    uniforms.uSpill.value.set(0, 0, 0, 0);
    uniforms.uBlock.value = 0;
  }

  /** Het water dat bij de uitloop de beek in valt, en wat de beek daar te zien krijgt. */
  function outfall(sense) {
    const last = (ROWS - 1) * EDGES;
    const block = clamp(sense.blockShown, 0, 1);
    const cp = Math.cos(pose.pitch);
    const fx = Math.sin(pose.yaw) * cp, fy = -Math.sin(pose.pitch), fz = Math.cos(pose.yaw) * cp; // zo verlaat het water de goot
    boxPoint(pose, L, 0, 0, spot);
    const lip = spot[1];
    let falling = false, wet = 0, landX = 0, landZ = 0, drop = 0, pace = 0;
    for (let edge = 0; edge < EDGES; edge++) {
      const depth = position[(last + edge) * 3 + 1], u = flow[(last + edge) * 4 + 1];
      boxPoint(pose, L, acrossAt[last + edge], depth, spot);
      const level = creekLevel(site, spot[2] + 0.04);
      // onder een dichte uitloop ligt de hoop zand tot aan de rand: daar valt het water niet meer
      const height = spot[1] - (level + Math.max(0, lip - level) * Math.sqrt(block));
      const falls = depth >= WET && u > 0 && height > FALL_LEAST;
      const vy = u * fy;
      const time = falls ? (vy + Math.sqrt(vy * vy + 2 * GRAVITY * height)) / GRAVITY : 0;
      for (let k = 0; k < FALL_ROWS; k++) {
        const v = (k * EDGES + edge) * 3, t = (time * 1.1 * k) / (FALL_ROWS - 1); // tot net onder het beekwater
        fallPos[v] = spot[0] + fx * u * t;
        fallPos[v + 1] = spot[1] + vy * t - 0.5 * GRAVITY * t * t;
        fallPos[v + 2] = spot[2] + fz * u * t;
        fallSheet[v] = acrossAt[last + edge];
        fallSheet[v + 1] = k / (FALL_ROWS - 1);
        fallSheet[v + 2] = falls ? clamp(depth / 0.015, 0.3, 1) : 0;
      }
      falling ||= falls;
      if (depth >= WET && u > 0) {
        wet++;
        landX += spot[0] + fx * u * time;
        landZ += spot[2] + fz * u * time;
        drop += Math.max(0, height);
        pace += u;
      }
    }
    fall.visible = falling;
    if (falling) fallGeo.attributes.position.needsUpdate = fallGeo.attributes.aSheet.needsUpdate = true;
    uniforms.uBlock.value = wet > 0 ? block : 0;
    if (wet === 0) { uniforms.uFall.value.w = 0; return; }
    const far = Math.hypot(fx, fz);
    uniforms.uFallDir.value.set(fx / far, fz / far);
    uniforms.uFall.value.set(landX / wet, landZ / wet, G.width / 2, clamp(pace / wet / 0.9, 0, 1.4) * clamp(drop / wet / 0.03 + 0.25, 0, 1.3) * (1 - 0.6 * block));
  }

  /** Wat er over de wand loopt: alleen waar het model zegt dat het overloopt en het water tot de rand staat. */
  function overflow(sense) {
    const over = sense.overflow > 0.02 ? 0.35 + 0.65 * sense.overflow : 0;
    let from = L, to = 0, low = 0, high = 0; // van waar tot waar het overloopt, en hoe hard over elke wand
    for (let wall = 0; wall < 2; wall++) {
      for (let r = 0; r < ROWS; r++) {
        const depth = position[(r * EDGES + (wall ? LANES : 0)) * 3 + 1];
        const thick = over * smooth((depth / G.wall - BRIM) / (1 - BRIM));
        const v = (wall * ROWS + r) * 9;
        spillSheet[v + 2] = spillSheet[v + 5] = spillSheet[v + 8] = thick;
        if (thick > 0.3) { from = Math.min(from, ROW_S[r]); to = Math.max(to, ROW_S[r]); }
        if (wall) low = Math.max(low, thick); else high = Math.max(high, thick);
      }
    }
    spill.visible = low > 0 || high > 0;
    if (spill.visible) spillGeo.attributes.aSheet.needsUpdate = true;
    uniforms.uSpill.value.set(high, low, from, to);
  }

  function update(sense, session, look, dt) {
    const speed = session?.site ? session.site.speed : PLAIN_SITE.speed;
    const drift = W.driftPace[0] + W.driftPace[1] * speed;
    uniforms.uDrift.value = (uniforms.uDrift.value + (W.ripplePace[0] + W.ripplePace[1] * speed) * dt) % FAR;
    uniforms.uRun.value = (uniforms.uRun.value + drift * dt) % FAR;
    uniforms.uPlumePace.value = drift;
    // wat de goot uit kwam drijft verder de beek af, ook als de goot intussen weg is
    const plume = uniforms.uPlume.value;
    const leaving = sense && sense.flowing ? 1 - Math.exp(-(stirred(sense, CELLS - 1) + stirred(sense, CELLS - 2) + stirred(sense, CELLS - 3)) / (3 * W.plumeFull)) : 0;
    sincePlume += dt;
    for (let steps = 0; sincePlume >= W.plumeStep; steps++) {
      sincePlume = steps < PLUME ? sincePlume - W.plumeStep : 0;
      plume.copyWithin(1, 0, PLUME - 1);
      plume[0] = leaving;
    }
    uniforms.uPlumeAt.value = sincePlume / W.plumeStep;

    if (!sense) {
      known = null;
      uniforms.uHeap.value.z = 0;
      still();
      return;
    }
    if (session !== known) {
      known = session;
      settleTravel(travel, sense);
      was.set(sense.hShown);
      front.fill(0);
    } else stepTravel(travel, sense, dt);
    surfaceHeights(sense, surface, Math.tan(pose.pitch));

    // hoe hard het water stijgt: daar komt een golf aan
    if (dt > 0) {
      const ebb = Math.exp(-dt / W.rise[1]);
      for (let i = 0; i < CELLS; i++) {
        front[i] = Math.max(front[i] * ebb, clamp((sense.hShown[i] - was[i]) / dt / W.rise[0], 0, 1));
        was[i] = sense.hShown[i];
      }
    }

    // voor de inloop staat het beekwater tegen de rand, door de omleidstenen wat hoger
    const head = sense.flowing ? clamp(-session.setup.zUp, 0, G.wall) : 0;
    const heaped = head * HEAP * clamp(session.setup.divert, 0, 1);
    boxPoint(pose, -0.06, 0, 0, spot);
    uniforms.uHeap.value.set(spot[0], spot[2], heaped);

    let any = false;
    for (let r = 0; r < ROWS; r++) {
      const lo = ROW_LO[r] * EDGES, hi = ROW_HI[r] * EDGES, mix = ROW_MIX[r];
      const cloud = stirred(sense, ROW_LO[r]);
      const turbid = 1 - Math.exp(-(cloud + (stirred(sense, ROW_HI[r]) - cloud) * mix) / W.plumeFull);
      const rising = between(front, r);
      for (let edge = 0; edge < EDGES; edge++) {
        const v = r * EDGES + edge;
        let depth = surface.y[lo + edge] + (surface.y[hi + edge] - surface.y[lo + edge]) * mix;
        // op de rand van de inloop sluit het water aan op de beek
        if (r === 0 && depth > 0) depth = Math.max(depth, clamp(Math.min(G.wall, head + heaped) + sense.crossSlope * acrossAt[v], 0, G.wall));
        position[v * 3 + 1] = depth;
        flow[v * 4] = depth;
        flow[v * 4 + 1] = speedAt(sense, r, edge);
        flow[v * 4 + 2] = travel.born[v];
        flow[v * 4 + 3] = turbid;
        wave[v * 2 + 1] = rising;
        any ||= depth >= WET;
      }
    }
    if (!any) { still(); return; }
    for (let r = 0; r < ROWS; r++) {
      const a = Math.max(0, r - 1), b = Math.min(ROWS - 1, r + 1);
      for (let edge = 0; edge < EDGES; edge++) wave[(r * EDGES + edge) * 2] = (position[(b * EDGES + edge) * 3 + 1] - position[(a * EDGES + edge) * 3 + 1]) / (ROW_S[b] - ROW_S[a]);
    }
    channel.visible = true;
    channelGeo.attributes.position.needsUpdate = channelGeo.attributes.aFlow.needsUpdate = channelGeo.attributes.aWave.needsUpdate = true;

    // de draaikolken achter de riffles: zo groot als het water er rolt, en weg waar het vak vol zand ligt, het water er
    // te hard gaat of de riffle droog staat
    const eddy = uniforms.uEddy.value, turn = uniforms.uTurn.value;
    for (let k = 1; k < POCKETS; k++) {
      const cell = Math.min(CELLS - 1, Math.round((RIFFLES_FROM + (k - 1) * G.riffleSpacing + 0.03) / G.cellLength));
      eddy[k] = sense.eddy[k] * smooth((sense.hShown[cell] / G.riffleHeight - 0.5) / 0.3);
      turn[k] = (turn[k] + Math.min(W.turn[1], sense.roll[k] * W.turn[0]) * dt) % TAU;
    }

    outfall(sense);
    overflow(sense);
  }

  function dispose() {
    for (const mesh of [creek, channel, spill, fall]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  return { update, setSite, place, uniforms, parts: { creek, channel, fall, spill }, dispose };
}
