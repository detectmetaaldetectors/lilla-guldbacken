// De beek rond de goudwasgoot in 3D: de bodem met zijn oevers, grind, keien en planten, het stille wateroppervlak, en
// de stenen die bij de goot horen: de stapels eronder, de omleidstenen ervoor en de ballaststeen op de rand.
// Eenheid: meters. De beek stroomt naar +z; het midden van de goot ligt op z = 0. Het water en de bodem volgen de
// werkplek: bij de inloop staat het water op 0, bij de uitloop `drop` lager, en de bodem ligt er `depth` onder.
import * as THREE from 'three';
import { SLUICE } from './config.js';
import { GLSL_NOISE, rng, vnoise, lumpGeometry, canvasTex } from '../three-kit.js';
import { BOX, boxPoint, halfWidthAt } from './view3d-box.js';

const G = SLUICE.geometry;
const V = SLUICE.view3d;
const L = G.length;
const TAU = Math.PI * 2;

/** De richting waarin de beek stroomt, in x en z. Wat er ook beweegt in het water: het gaat deze kant op. */
export const FLOW = Object.freeze([0, 1]);

const SHOULDER = 0.4; // deel van de gootlengte waarover het verval voor en na de goot uitloopt
const SHORE = { near: -0.8, far: 0.84 }; // x van de waterlijn: aan de kant van de speler en aan de overkant
const RAMP = 0.28; // m vanaf de waterlijn tot de volle diepte
const WORK = { x: 0.42, z: 0.75 }; // binnen dit vlak ligt de bodem strak op zijn diepte: daar staat en draait de goot
/** Een gewone beek, voor als er nog geen werkplek gekozen is. */
export const PLAIN_SITE = Object.freeze({ depth: 0.18, speed: 0.6, drop: 0.1 });
const BANK_STONES = 0.3; // m uit het midden: daar liggen de twee stenen waar de goot op de oever op rust

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

// ---------- Waar het water en de bodem liggen ----------

/** Hoogte van het beekwater op plek z: 0 bij de inloop van de goot, `site.drop` lager bij de uitloop. */
export function creekLevel(site, z) {
  const t = (z + L / 2) / L;
  const fall = t < 0 ? SHOULDER * Math.tanh(t / SHOULDER) : t > 1 ? 1 + SHOULDER * Math.tanh((t - 1) / SHOULDER) : t;
  return -site.drop * fall;
}

const shoreNear = (z) => SHORE.near + 0.05 * Math.sin(z * 1.3 + 0.6) + 0.03 * Math.sin(z * 3.1 + 2);
const shoreFar = (z) => SHORE.far + 0.05 * Math.sin(z * 1.1 + 2) + 0.03 * Math.sin(z * 2.7 + 1);

/** Hoe ver een punt in het water ligt, gemeten vanaf de dichtstbijzijnde waterlijn; negatief = op de oever. */
const fromShore = (x, z) => Math.min(x - shoreNear(z), shoreFar(z) - x);

/**
 * Hoogte van de grond: de beekbodem, die naar de oevers toe ondieper wordt, en de oevers zelf. Onder en rond de goot
 * ligt de bodem precies `site.depth` onder het water: dieper kan de goot volgens het rekenmodel niet.
 */
export function bedLevel(site, x, z) {
  const level = creekLevel(site, z);
  const loose = Math.max(smooth((Math.abs(x) - WORK.x) / 0.3), smooth((Math.abs(z) - WORK.z) / 0.4)); // buiten het werkvlak golft de grond
  const bumps = loose * 0.05 * (vnoise(x * 1.9 + 4, 0.5, z * 1.9) - 0.5) + loose * 0.016 * (vnoise(x * 6.1, 2.5, z * 6.1 + 9) - 0.5);
  const inWater = fromShore(x, z);
  if (inWater >= 0) return level - site.depth * smooth(inWater / RAMP) + bumps * smooth(inWater / 0.12 + 0.35);
  const far = x > 0, d = -inWater;
  // aan de kant van de speler een vlakke grindbank, aan de overkant een oever die oploopt
  const rise = far ? 0.09 * (1 - Math.exp(-d / 0.08)) + 0.3 * d + 0.06 * d * d : 0.05 * (1 - Math.exp(-d / 0.1)) + 0.035 * d;
  return level + rise + bumps * (far ? 0.35 + d : 0.35);
}

/**
 * Hoe hoog de stapels stenen onder de twee kanten van de goot zijn: van de beekbodem tot de onderkant van de goot,
 * op de plekken waar ze liggen (`SLUICE.view3d.supportsAt`). 0 = de goot ligt daar op de bodem.
 */
export function supportHeights(setup, site, out = { up: 0, down: 0 }) {
  const height = (s) => Math.max(0, site.depth + lerp(setup.zUp, setup.zDown, s / L) - BOX.floor);
  out.up = height(V.supportsAt[0]);
  out.down = height(V.supportsAt[1]);
  return out;
}

/** De stand van de goot op de oever: waterpas op twee platte stenen, in de lengte langs de beek. */
export function bankPose(site = PLAIN_SITE, out = {}) {
  // de oever loopt met de beek mee af: de goot ligt op twee even hoge stenen, dus even schuin als de grond
  const up = bedLevel(site, V.bank.x, V.bank.z - BANK_STONES), down = bedLevel(site, V.bank.x, V.bank.z + BANK_STONES);
  out.x = V.bank.x;
  out.y = (up + down) / 2 + V.bank.rest;
  out.z = V.bank.z;
  out.pitch = Math.atan2(up - down, 2 * BANK_STONES);
  out.roll = out.yaw = 0;
  return out;
}

// ---------- Nat, mos en mist: wat alle stenen en de grond delen ----------

const GLSL_LEVEL = /* glsl */`
uniform float uDrop;
float creekLevel(float z) {
  float t = (z + ${(L / 2).toFixed(4)}) / ${L.toFixed(4)};
  float fall = t < 0.0 ? ${SHOULDER.toFixed(2)} * tanh(t / ${SHOULDER.toFixed(2)}) : (t > 1.0 ? 1.0 + ${SHOULDER.toFixed(2)} * tanh((t - 1.0) / ${SHOULDER.toFixed(2)}) : t);
  return -uDrop * fall;
}`;

/**
 * Maakt een gewoon materiaal nat waar het in of vlak boven het beekwater ligt: donkerder, en op de waterlijn glanzend.
 * Met `moss` groeit er mos op wat boven water naar boven wijst (de geometrie heeft daarvoor een kenmerk `moss`).
 */
function wetMaterial(material, shared, moss = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDrop = shared.uDrop;
    shader.uniforms.uMoss = { value: moss };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWetWorld;\n${moss ? 'attribute float moss;\nvarying float vMoss;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wetPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wetPos = instanceMatrix * wetPos;
        #endif
        vWetWorld = (modelMatrix * wetPos).xyz;
        ${moss ? 'vMoss = moss;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWetWorld;\nuniform float uMoss;\n${moss ? 'varying float vMoss;' : ''}\n${GLSL_LEVEL}\n${GLSL_NOISE.replace(/\bhash\b/g, 'wetHash').replace(/\bnoise\b/g, 'wetNoise')}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float aboveWater = vWetWorld.y - creekLevel(vWetWorld.z);
        ${moss ? `float mossy = clamp(vMoss * uMoss * (0.55 + 0.9 * wetNoise(vWetWorld.xz * 9.0 + 3.0)), 0.0, 1.0) * smoothstep(0.015, 0.09, aboveWater);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.1, 0.02), vec3(0.13, 0.2, 0.045), wetNoise(vWetWorld.xz * 23.0)) + 0.08 * diffuseColor.rgb, mossy);` : ''}
        // een beetje gevlekt, zodat geen steen één egale kleur heeft
        diffuseColor.rgb *= 0.86 + 0.28 * wetNoise(vWetWorld.xz * 34.0 + vWetWorld.y * 21.0);
        float wet = 1.0 - smoothstep(0.004, 0.04, aboveWater);
        diffuseColor.rgb *= mix(1.0, 0.6, wet);
        roughnessFactor = mix(roughnessFactor, 0.3, wet * smoothstep(-0.03, 0.0, aboveWater)${moss ? ' * (1.0 - mossy)' : ''});`);
  };
  material.customProgramCacheKey = () => `goot-nat-${moss ? 'mos' : 'kaal'}`;
  return material;
}

// ---------- Het wateroppervlak ----------

const WATER_VERT = /* glsl */`
attribute float aDepth;
varying vec3 vW;
varying float vDepth;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vDepth = aDepth; gl_Position = projectionMatrix * viewMatrix * w; }`;

// Stil, helder water met de spiegeling van lucht en boomkruinen, zoals de beek bij de goudpan. Het rimpelt een beetje
// en die rimpels drijven stroomafwaarts. Binnen de wanden van de goot is er geen beek: daar hoort het water van de goot.
const WATER_FRAG = /* glsl */`
precision highp float;
varying vec3 vW;
varying float vDepth;
uniform float uTime, uNight, uBoxOn;
uniform vec3 uShallow, uDeep, uSun, uSky, uLampCol, uLampPos, uFogColor;
uniform vec2 uFog, uFlow;
uniform mat4 uBoxInv;
${GLSL_NOISE}
// de hoogte van de rimpels; q is de plek, al meegeschoven met de stroming en een beetje verbogen
float height(vec2 q) {
  float t = uTime;
  float h = 0.0;
  h += sin(dot(q, vec2(2.1, 0.7)) - t * 0.5) * 0.30;
  h += sin(dot(q, vec2(-1.3, 3.4)) - t * 0.9 + 1.7) * 0.22;
  h += sin(dot(q, vec2(4.6, -2.2)) - t * 1.2 + 0.4) * 0.14;
  h += sin(dot(q, vec2(3.1, 6.3)) - t * 1.7 + 2.9) * 0.09;
  h += sin(dot(q, vec2(-8.2, 4.1)) - t * 2.2 + 5.1) * 0.05;
  h += sin(dot(q, vec2(11.0, 9.0)) - t * 2.6) * 0.03;
  return h;
}
void main() {
  if (vDepth <= 0.0) discard;
  // waar staat dit punt ten opzichte van de goot?
  vec4 lp = uBoxInv * vec4(vW, 1.0);
  float s = lp.z + ${(L / 2).toFixed(4)};
  float halfW = mix(${(G.inletWidth / 2).toFixed(4)}, ${(G.width / 2).toFixed(4)}, clamp(s / ${G.inletTaper.toFixed(4)}, 0.0, 1.0)) + ${BOX.sheet.toFixed(4)};
  if (uBoxOn > 0.5 && s > 0.0 && s < ${L.toFixed(4)} && abs(lp.x) < halfW && lp.y > ${(-BOX.floor).toFixed(4)} && lp.y < ${(G.wall + 0.003).toFixed(4)}) discard;

  vec2 p = vW.xz;
  vec2 q = p * 5.0 - uFlow * uTime * 0.55;
  q += 0.35 * vec2(noise(q * 0.9 + uTime * 0.05), noise(q * 0.9 + 7.3 - uTime * 0.04));
  float e = 0.02;
  float h0 = height(q);
  vec2 d = vec2(height(q + vec2(e, 0.0)) - h0, height(q + vec2(0.0, e)) - h0) / e;
  vec3 N = normalize(vec3(-d.x * 0.085, 1.0, -d.y * 0.085));

  vec3 V = normalize(cameraPosition - vW);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  // spiegeling: lucht met donkere boomkruinen
  vec2 pc = p * 5.0;
  float canopy = smoothstep(0.3, 0.7, noise(R.xz * 3.2 + pc * 0.22) * 0.65 + noise(R.xz * 7.0 - pc * 0.4) * 0.35);
  vec3 refl = mix(vec3(0.04, 0.10, 0.07), uSky, canopy * 0.5 + 0.05);
  float sd = max(dot(R, uSun), 0.0);
  float sparkle = smoothstep(0.62, 0.92, noise(pc * 46.0 + uFlow * uTime * 1.6));
  float spec = (pow(sd, 1500.0) * 0.9 + pow(sd, 320.0) * 0.4 * sparkle) * (1.0 - uNight);
  float glit = pow(sd, 30.0) * 0.03 * (1.0 - uNight);
  // helder en ondiep: je kijkt naar de bodem; hoe dieper, hoe meer de kleur van het water zelf
  float deep = 1.0 - exp(-vDepth * 7.0);
  vec3 col = mix(uShallow, uDeep, deep) * 0.68;
  float ca = sin(pc.x * 9.0 + N.x * 30.0 + uTime * 0.6) * sin(pc.y * 8.0 + N.z * 30.0 - uTime * 0.5);
  col += smoothstep(0.55, 1.0, ca) * 0.14 * uShallow * (1.0 - uNight);
  float a = (0.12 + 0.42 * deep) * smoothstep(0.0, 0.012, vDepth);

  // ook recht van boven zie je iets van de lucht tussen de boomkruinen: zachte lichte plekken die meedrijven
  float sheen = 0.07 * smoothstep(0.3, 0.85, canopy);
  col = mix(col, refl, fres + sheen) + spec + glit * uSky;
  a = clamp(mix(a, 1.0, fres + sheen * 0.6) + spec, 0.0, 1.0);
  col *= mix(1.0, 0.2, uNight);
  // de lamp: een zachte gloed dichtbij, en zijn licht dat op de rimpels danst
  float lampD = distance(vW, uLampPos);
  float lampGlint = pow(max(dot(R, normalize(uLampPos - vW)), 0.0), 90.0);
  col += uLampCol * ((0.05 * (0.6 + 0.4 * canopy) + 0.9 * lampGlint) / (0.25 + lampD * lampD));
  a = clamp(a + lampGlint * dot(uLampCol, vec3(0.3)), 0.0, 1.0);
  col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, distance(cameraPosition, vW)));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------- Getekende vellen en vormen ----------

const GRAVEL_TILE = 0.55;
const STONE_COLORS = ['#8a8f86', '#6f746d', '#a39a88', '#57604f', '#7c6d5a', '#9aa39a', '#4c5a4c', '#aaa291', '#8c887e', '#6b665c', '#93826c', '#767c78'];

/** Het grind van de beekbodem, in de kleuren van de beek bij de goudpan. Eén vel is `GRAVEL_TILE` m. */
function gravelTexture() {
  const R = rng(11);
  const shade = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).join(',')})`;
  const tex = canvasTex(512, (g, S) => {
    g.fillStyle = '#565f50'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 7000; i++) { g.fillStyle = `rgba(${R() < 0.55 ? '30,34,28' : '176,168,144'},${0.08 + R() * 0.22})`; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); } // zand ertussen
    // veel kleine steentjes en een paar grote; elk rond geschilderd: licht van boven, donker aan de rand
    for (let i = 0; i < 2100; i++) {
      const x = R() * S, y = R() * S, a = i < 26 ? 12 + R() * 10 : 2 + R() * R() * 10, b = a * (0.55 + R() * 0.4), rot = R() * TAU;
      const col = STONE_COLORS[(R() * STONE_COLORS.length) | 0];
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
        if (x + ox < -30 || x + ox > S + 30 || y + oy < -30 || y + oy > S + 30) continue;
        g.save();
        g.translate(x + ox, y + oy); g.rotate(rot); g.scale(1, b / a);
        g.fillStyle = 'rgba(0,0,0,0.24)'; g.beginPath(); g.arc(a * 0.12, a * 0.22, a * 1.05, 0, TAU); g.fill();
        const paint = g.createRadialGradient(-a * 0.3, -a * 0.35, a * 0.1, 0, 0, a);
        paint.addColorStop(0, shade(col, 1.1)); paint.addColorStop(0.75, shade(col, 0.94)); paint.addColorStop(1, shade(col, 0.76));
        g.fillStyle = paint; g.beginPath(); g.arc(0, 0, a, 0, TAU); g.fill();
        g.restore();
      }
    }
  });
  tex.anisotropy = 8;
  return tex;
}

/** Een steen met een kenmerk `moss`: 1 waar hij naar boven wijst. */
function stoneGeometry(seed, rough, detail) {
  const geometry = lumpGeometry(seed, rough, 1.15, detail);
  const n = geometry.attributes.normal;
  const moss = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) moss[i] = smooth((n.getY(i) - 0.2) / 0.5 + (vnoise(n.getX(i) * 3, n.getY(i) * 3, n.getZ(i) * 3) - 0.5) * 0.7);
  geometry.setAttribute('moss', new THREE.BufferAttribute(moss, 1));
  return geometry;
}

/** Een pol gras: een paar smalle, gebogen sprieten, onderaan donker en bovenaan licht. */
function tuftGeometry() {
  const R = rng(57);
  const position = [], color = [], index = [];
  const low = new THREE.Color('#2c5226'), high = new THREE.Color('#86a851'), c = new THREE.Color();
  for (let blade = 0; blade < 9; blade++) {
    const turn = R() * TAU, lean = 0.25 + R() * 0.75, length = 0.09 + R() * 0.13, width = 0.004 + R() * 0.004;
    const dx = Math.cos(turn), dz = Math.sin(turn), base = position.length / 3;
    for (let k = 0; k <= 4; k++) {
      const t = k / 4, out = lean * t * t * length * 0.7, up = length * (t - 0.25 * lean * t * t), w = width * (1 - t * 0.9);
      position.push(dx * out - dz * w + dx * 0.01, up, dz * out + dx * w + dz * 0.01, dx * out + dz * w + dx * 0.01, up, dz * out - dx * w + dz * 0.01);
      c.copy(low).lerp(high, t);
      color.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (k < 4) index.push(base + k * 2, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 1, base + k * 2 + 3, base + k * 2 + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// ---------- De vaste dingen: grond, water, keien, planten ----------

const GRID = { nx: 128, nz: 136, x: [0.2, 1.5, 2.1], z: [-0.4, 1.6, 2.4] }; // per as: midden, en hoe de mazen naar buiten toe groeien
const axis = (n, [mid, a, b]) => Float32Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * 2 - 1; return mid + a * u + b * u * u * u; });

// Keien die er altijd liggen: [kant, afstand, z, grootte]. Kant -1 en 1: zoveel m het water in vanaf de waterlijn
// aan de kant van de speler of aan de overkant (negatief = op de oever); daar is het ondiep en steken ze boven water
// uit. Kant 0: op deze x midden in de beek.
const BOULDERS = [
  [1, 0.12, -1.05, 0.2], [1, 0.2, 0.15, 0.17], [1, 0.05, 1.0, 0.24], [1, -0.25, -0.35, 0.3], [1, -0.1, -2.1, 0.36], [1, -0.5, 1.6, 0.4],
  [-1, 0.14, -1.25, 0.19], [-1, 0.1, 1.15, 0.16], [-1, -0.2, -2.3, 0.3], [-1, 0.24, -0.72, 0.13],
  [0, 0.3, -2.0, 0.26], [0, -0.2, -3.2, 0.34], [0, 0.55, 1.5, 0.15], [1, -1.2, 0.3, 0.5],
];
const COBBLES = 150, PEBBLES = 420, TUFTS = 70;

/** Ligt dit punt waar de goot en zijn stenen staan, of waar de goot op de oever komt te liggen? Daar blijft het vrij. */
function keptClear(x, z, r) {
  if (Math.abs(x) < 0.26 + r && z > -0.95 - r && z < 0.62 + r) return true;
  return Math.abs(x - V.bank.x) < 0.3 + r && Math.abs(z - V.bank.z) < 0.6 + r;
}

/** Kiest één keer waar alle losse stenen en planten liggen: alleen hun hoogte hangt nog van de werkplek af. */
function scatter() {
  const R = rng(2026);
  const stones = [];
  const placed = [];
  const free = (x, z, r) => !keptClear(x, z, r) && placed.every((p) => Math.hypot(p[0] - x, p[1] - z) > (p[2] + r) * 0.8);
  for (const [side, off, z, size] of BOULDERS) {
    const x = side < 0 ? shoreNear(z) + off : side > 0 ? shoreFar(z) - off : off;
    stones.push({ kind: 'boulder', x, z, sx: size, sy: size * (0.6 + R() * 0.2), sz: size * (0.75 + R() * 0.25), turn: R() * TAU, tip: (R() - 0.5) * 0.3, sink: 0.2, color: 3 + ((R() * 3) | 0) });
    placed.push([x, z, size]);
  }
  for (const [kind, count, least, most] of [['cobble', COBBLES, 0.032, 0.085], ['pebble', PEBBLES, 0.011, 0.03]]) {
    for (let made = 0, tries = 0; made < count && tries < count * 40; tries++) {
      // dicht bij de goot liggen er meer dan ver weg, en langs de waterlijn meer dan midden in de beek
      const x = 0.05 + (R() - 0.5) * 2 * (0.7 + R() * R() * 2.7), z = -0.3 + (R() - 0.5) * 2 * (0.9 + R() * R() * 3);
      const edge = Math.abs(fromShore(x, z));
      if (R() > 0.35 + 0.65 * Math.exp(-edge * 2.2)) continue;
      const size = least + (most - least) * R() * R();
      if (kind === 'cobble' ? !free(x, z, size) : keptClear(x, z, size * 0.5) && Math.abs(x) < 1) continue;
      if (kind === 'cobble') placed.push([x, z, size]);
      stones.push({ kind, x, z, sx: size, sy: size * (0.42 + R() * 0.3), sz: size * (0.65 + R() * 0.35), turn: R() * TAU, tip: (R() - 0.5) * 0.5, sink: 0.25 + R() * 0.2, color: (R() * STONE_COLORS.length) | 0 });
      made++;
    }
  }
  const tufts = [];
  for (let tries = 0; tufts.length < TUFTS && tries < 4000; tries++) {
    const x = -3 + R() * 6.6, z = -4 + R() * 7;
    const d = -fromShore(x, z);
    // vooral op de overkant; op de grindbank alleen ver van waar gewerkt wordt, en een enkele aan de waterlijn
    const wanted = x > 0 ? d > 0.04 : d > 0.02 && (Math.abs(z - V.bank.z) > 1.1 || x < V.bank.x - 0.75) && R() < 0.3;
    if (wanted) tufts.push({ x, z, size: 0.7 + R() * 0.9 + (x > 0 ? Math.min(0.8, d * 0.6) : 0), turn: R() * TAU });
  }
  return { stones, tufts };
}

// ---------- De stenen die bij de goot horen ----------

const LAYERS = [0.1, 0.085, 0.075, 0.065, 0.055, 0.05, 0.045]; // dikte van de lagen van een stapel, van onder naar boven
const STRETCH = 1.12; // zoveel dikker dan gewoon mag een laag worden voor er een steen bij komt
const PER_STACK = LAYERS.length * 2;
const WING_STONES = 3;
const MOVERS = 2 * PER_STACK + 2 * WING_STONES + 1 + 2; // twee stapels, twee omleidstenen, de ballaststeen, twee stenen op de oever
const BALLAST = 2 * PER_STACK + 2 * WING_STONES; // het nummer van de ballaststeen
const BALLAST_REST = [0.43, -0.2]; // x en z: daar ligt de ballaststeen in de beek als hij niet op de goot ligt

/**
 * Bouwt de beek. `shared` zijn de waarden die alle tekenvellen delen: { uDrop, uNight, uTime, uFog, uFogColor }.
 * Geeft terug:
 *   group                 alles bij elkaar, voor in de scene
 *   water                 het wateroppervlak (`water.material.uniforms` voor wie het licht zet)
 *   setSite(site)         legt bodem, water, keien en planten op de hoogten van deze werkplek; roep dit aan voor het
 *                         eerste beeld
 *   place(pose, shown)    zet de stenen onder, voor en op de goot bij deze stand
 *   textures              alle getekende vellen, voor wie opruimt
 */
export function makeStream(shared) {
  const group = new THREE.Group();
  const textures = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const palette = STONE_COLORS.map((hex) => new THREE.Color(hex));
  let site = PLAIN_SITE;

  // de grond en het water delen één raster, met de fijnste mazen rond de goot
  const xs = axis(GRID.nx, GRID.x), zs = axis(GRID.nz, GRID.z);
  const count = xs.length * zs.length;
  const index = [];
  for (let j = 0; j < GRID.nz; j++) {
    for (let i = 0; i < GRID.nx; i++) {
      const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const groundGeo = new THREE.BufferGeometry();
  const waterGeo = new THREE.BufferGeometry();
  const groundPos = new Float32Array(count * 3), waterPos = new Float32Array(count * 3);
  const groundUv = new Float32Array(count * 2), groundCol = new Float32Array(count * 3), depth = new Float32Array(count);
  for (let j = 0, n = 0; j < zs.length; j++) {
    for (let i = 0; i < xs.length; i++, n++) {
      groundPos[n * 3] = waterPos[n * 3] = xs[i];
      groundPos[n * 3 + 2] = waterPos[n * 3 + 2] = zs[j];
      groundUv[n * 2] = xs[i] / GRAVEL_TILE;
      groundUv[n * 2 + 1] = zs[j] / GRAVEL_TILE;
    }
  }
  groundGeo.setAttribute('position', new THREE.BufferAttribute(groundPos, 3));
  groundGeo.setAttribute('uv', new THREE.BufferAttribute(groundUv, 2));
  groundGeo.setAttribute('color', new THREE.BufferAttribute(groundCol, 3));
  groundGeo.setIndex(index);
  waterGeo.setAttribute('position', new THREE.BufferAttribute(waterPos, 3));
  waterGeo.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  waterGeo.setIndex(index);

  const gravel = gravelTexture();
  textures.push(gravel);
  const ground = new THREE.Mesh(groundGeo, wetMaterial(new THREE.MeshStandardMaterial({ map: gravel, vertexColors: true, roughness: 0.92, metalness: 0 }), shared));
  ground.receiveShadow = true;
  group.add(ground);

  const uniforms = {
    uTime: shared.uTime, uNight: shared.uNight, uFog: shared.uFog, uFogColor: shared.uFogColor,
    uBoxOn: { value: 0 }, uBoxInv: { value: new THREE.Matrix4() }, uFlow: { value: new THREE.Vector2(FLOW[0], FLOW[1]) },
    uShallow: { value: new THREE.Color('#3f7f8f') }, uDeep: { value: new THREE.Color('#24505c') },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color('#bcd9e8') },
    uLampCol: { value: new THREE.Color(0, 0, 0) }, uLampPos: { value: new THREE.Vector3(0, 1, 0) },
  };
  const water = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({ vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, uniforms, transparent: true, depthWrite: false }));
  water.renderOrder = 5;
  group.add(water);

  // keien, grind en gras: elk één keer getekend, vele keren neergelegd
  const { stones, tufts } = scatter();
  const stoneMat = (moss) => wetMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), shared, moss);
  const flock = (kind, geometry, material, casts) => {
    const list = stones.filter((stone) => stone.kind === kind);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    list.forEach((stone, i) => mesh.setColorAt(i, palette[stone.color]));
    group.add(mesh);
    return { mesh, list };
  };
  const flocks = [
    flock('boulder', stoneGeometry(91, 0.2, 3), stoneMat(1), true),
    flock('cobble', stoneGeometry(23, 0.17, 2), stoneMat(0.3), true),
    flock('pebble', stoneGeometry(37, 0.15, 1), stoneMat(0.1), false),
  ];
  const grass = new THREE.InstancedMesh(tuftGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), tufts.length);
  grass.receiveShadow = true;
  group.add(grass);

  // wat bij de goot hoort en mee verandert: gladde, natte stenen zonder mos
  const movers = new THREE.InstancedMesh(stoneGeometry(64, 0.15, 2), stoneMat(0), MOVERS);
  movers.castShadow = movers.receiveShadow = true;
  movers.frustumCulled = false; // ze verplaatsen: de eerste omtrek klopt later niet meer
  const moverRng = rng(808);
  // per steen: twee toevalsgetallen voor zijn draaiing en zijn maat, en een kleur
  const quirks = Array.from({ length: MOVERS }, () => [moverRng(), moverRng(), moverRng()]);
  for (let i = 0; i < MOVERS; i++) movers.setColorAt(i, tint.copy(palette[(quirks[i][2] * palette.length) | 0]).lerp(palette[1], 0.3));
  movers.setColorAt(BALLAST, tint.set('#85877f')); // de ballaststeen: een grijze platte kei
  group.add(movers);

  function putStone(mesh, i, x, y, z, sx, sy, sz, turn, tipX, tipZ) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(tipX, turn, tipZ, 'YXZ');
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  const hide = (mesh, i) => putStone(mesh, i, 0, -50, 0, 0.0001, 0.0001, 0.0001, 0, 0, 0);

  function setSite(next) {
    site = next;
    shared.uDrop.value = site.drop;
    for (let j = 0, n = 0; j < zs.length; j++) {
      for (let i = 0; i < xs.length; i++, n++) {
        const x = xs[i], z = zs[j];
        const level = creekLevel(site, z), y = bedLevel(site, x, z);
        groundPos[n * 3 + 1] = y;
        waterPos[n * 3 + 1] = level;
        depth[n] = level - y;
        // de kleur van de grond: bleek en zanderig in het ondiepe, licht grind op de bank, mos en bosgrond op de overkant
        const above = y - level;
        const patch = vnoise(x * 2.3 + 11, 3.1, z * 2.3);
        let r = 1, g = 1, b = 1;
        if (above < 0) {
          const shallow = Math.exp(above * 14), shade = 0.86 + 0.26 * patch;
          r = lerp(0.9, 1.16, shallow) * shade; g = lerp(0.94, 1.1, shallow) * shade; b = lerp(0.92, 0.94, shallow) * shade;
        } else if (x < 0) {
          r = 1.3 + 0.2 * patch; g = 1.14 + 0.16 * patch; b = 1.08 + 0.14 * patch;
        } else {
          const green = smooth(above / 0.1 + (patch - 0.5) * 0.9), dark = smooth((above - 0.25) / 0.9);
          r = lerp(lerp(1.15, 0.42, green), 0.2, dark); g = lerp(lerp(1.1, 0.66, green), 0.34, dark); b = lerp(lerp(0.96, 0.3, green), 0.2, dark);
        }
        groundCol[n * 3] = r; groundCol[n * 3 + 1] = g; groundCol[n * 3 + 2] = b;
      }
    }
    for (const attribute of [groundGeo.attributes.position, groundGeo.attributes.color, waterGeo.attributes.position, waterGeo.attributes.aDepth]) attribute.needsUpdate = true;
    groundGeo.computeVertexNormals();
    groundGeo.computeBoundingSphere();
    waterGeo.computeBoundingSphere();

    for (const { mesh, list } of flocks) {
      list.forEach((stone, i) => {
        // op een helling ligt een steen op zijn laagste kant: anders zweeft hij daar boven de grond
        const reach = stone.sx * 0.7;
        const low = Math.min(bedLevel(site, stone.x, stone.z), bedLevel(site, stone.x - reach, stone.z), bedLevel(site, stone.x + reach, stone.z),
          bedLevel(site, stone.x, stone.z - reach), bedLevel(site, stone.x, stone.z + reach));
        const y = low + stone.sy * (1 - 2 * stone.sink);
        putStone(mesh, i, stone.x, y, stone.z, stone.sx, stone.sy, stone.sz, stone.turn, stone.tip * 0.4, stone.tip * 0.3);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    tufts.forEach((tuft, i) => {
      dummy.position.set(tuft.x, bedLevel(site, tuft.x, tuft.z) - 0.004, tuft.z);
      dummy.rotation.set(0, tuft.turn, 0);
      dummy.scale.setScalar(tuft.size);
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
    });
    grass.instanceMatrix.needsUpdate = true;
    grass.computeBoundingSphere();
  }

  const spot = [0, 0, 0], heights = { up: 0, down: 0 };
  const GAP = 0.004; // zoveel blijft de bovenste steen onder de bodemplaat: zijn bobbels steken er anders doorheen

  /** Eén stapel: lagen van onder naar boven, elk twee stenen naast elkaar of één brede; de bovenste ligt tegen de goot. */
  function stack(first, pose, s, height) {
    boxPoint(pose, s, 0, 0, spot);
    const cx = spot[0], cz = spot[2], floor = bedLevel(site, cx, cz);
    const cos = Math.cos(pose.yaw), sin = Math.sin(pose.yaw);
    let layers = 0, total = 0;
    if (height > 0.012) do total += LAYERS[layers++]; while (layers < LAYERS.length && total * STRETCH < height);
    const squeeze = layers ? height / total : 0;
    let y = floor;
    for (let layer = 0; layer < LAYERS.length; layer++) {
      const a = first + layer * 2;
      if (layer >= layers) { hide(movers, a); hide(movers, a + 1); continue; }
      const thick = LAYERS[layer] * squeeze, top = layer === layers - 1;
      const taper = 1 - 0.07 * layer; // naar boven toe worden de stenen kleiner
      if (layer % 2 === 1 && !top) {
        // één brede steen dwars onder de goot
        const off = (quirks[a][0] - 0.5) * 0.04;
        putStone(movers, a, cx + off * cos, y + thick * 0.5, cz - off * sin, 0.16 * taper, thick * 0.56, 0.095 * taper,
          pose.yaw + (quirks[a][1] - 0.5) * 0.4, (quirks[a][0] - 0.5) * 0.12, (quirks[a][1] - 0.5) * 0.12);
        hide(movers, a + 1);
      } else {
        for (let k = 0; k < 2; k++) {
          const i = a + k, side = k ? 1 : -1;
          const off = side * (0.075 + 0.015 * quirks[i][0]) * taper, along = (quirks[i][1] - 0.5) * 0.05;
          const wide = (0.08 + 0.018 * quirks[i][1]) * taper, long = (0.066 + 0.02 * quirks[i][0]) * taper, turn = pose.yaw + (quirks[i][0] - 0.5) * 0.9;
          if (top) {
            // de bovenste stenen liggen tegen de onderkant van de goot en nemen zijn stand aan: daar ligt hij op
            boxPoint(pose, s + along, off, -BOX.floor - GAP - thick * 0.5, spot);
            putStone(movers, i, spot[0], spot[1], spot[2], wide, thick * 0.5, long, turn, pose.pitch, -pose.roll);
          } else {
            putStone(movers, i, cx + off * cos + along * sin, y + thick * 0.5, cz - off * sin + along * cos, wide, thick * 0.56, long,
              turn, (quirks[i][0] - 0.5) * 0.12, (quirks[i][1] - 0.5) * 0.12);
          }
        }
      }
      y += thick;
    }
  }

  /**
   * De omleidstenen: twee korte dammetjes van drie stenen. Opzij liggen ze laag op de bodem; dichtgezet staan ze als
   * een trechter voor de inloop en steken ze boven water uit.
   */
  function wings(first, pose, divert) {
    boxPoint(pose, 0, 0, 0, spot);
    const ix = spot[0], iz = spot[2];
    for (let w = 0; w < 2; w++) {
      const side = w ? 1 : -1, base = first + w * WING_STONES;
      // hoe hoog de dam moet zijn hangt af van de diepte ter plaatse; in diep water zijn het dus flinke keien
      const roughZ = iz - lerp(0.3, 0.12, divert);
      const tall = lerp(0.07, Math.max(0.09, creekLevel(site, roughZ) - bedLevel(site, ix + side * 0.3, roughZ) + 0.035), divert);
      const wide = Math.max(0.075, tall * 0.42);
      const x = ix + side * lerp(0.5, G.inletWidth / 2 + 0.02 + wide * 0.8, divert), z = iz - lerp(0.3, 0.03 + wide * 0.7, divert);
      const floor = bedLevel(site, x, z);
      const angle = side * lerp(0.2, 0.75, divert);
      const ax = Math.sin(angle), az = -Math.cos(angle); // de lengte van de dam: schuin stroomopwaarts naar buiten
      const turn = Math.PI / 2 - angle;
      const lower = tall * 0.62;
      for (let k = 0; k < 2; k++) {
        const i = base + k;
        putStone(movers, i, x + ax * wide * 1.5 * k, floor + lower * 0.42, z + az * wide * 1.5 * k, wide * (1.05 + 0.2 * quirks[i][0]), lower * 0.6, wide * 0.8,
          turn + (quirks[i][1] - 0.5) * 0.5, 0, 0);
      }
      const i = base + 2;
      putStone(movers, i, x + ax * wide * 0.7, floor + lower * 0.85 + (tall - lower) * 0.5, z + az * wide * 0.7, wide * 0.95, (tall - lower) * 0.62, wide * 0.72,
        turn + (quirks[i][1] - 0.5) * 0.4, 0, 0);
    }
  }

  /**
   * Zet de stenen bij de goot. `pose` is de stand van de goot in de beek, ook als hij daar nu niet ligt: de stapels
   * blijven staan. `shown` is wat er van de opstelling te zien is: { zUp, zDown, divert, ballast }, met `ballast` van
   * 0 (de steen ligt in de beek) tot 1 (hij ligt op de rand).
   */
  function place(pose, shown) {
    supportHeights(shown, site, heights);
    stack(0, pose, V.supportsAt[0], heights.up);
    stack(PER_STACK, pose, V.supportsAt[1], heights.down);
    wings(2 * PER_STACK, pose, shown.divert);

    // de ballaststeen: een platte kei op de rand aan de overkant, naast waar het grind erin valt
    const at = BALLAST;
    const on = smooth(shown.ballast);
    boxPoint(pose, V.ballastAt, halfWidthAt(V.ballastAt) + 0.01, G.wall + BOX.lip + 0.019, spot);
    const rx = BALLAST_REST[0], rz = BALLAST_REST[1], ry = bedLevel(site, rx, rz) + 0.02;
    putStone(movers, at, lerp(rx, spot[0], on), lerp(ry, spot[1], on) + Math.sin(Math.PI * on) * 0.09, lerp(rz, spot[2], on),
      0.05, 0.02, 0.066, lerp(0.7, pose.yaw + 0.15, on), pose.pitch * on, lerp(0.1, -pose.roll, on));

    // twee platte stenen op de oever, waar de goot op komt te liggen
    const high = V.bank.rest - BOX.floor;
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1, z = V.bank.z + side * BANK_STONES;
      putStone(movers, at + 1 + k, V.bank.x, bedLevel(site, V.bank.x, z) + high * 0.42, z, 0.13, high * 0.6, 0.075, 0.3 * side, 0, 0);
    }
    movers.instanceMatrix.needsUpdate = true;
  }

  return { group, water, setSite, place, textures };
}
