// De pan in 3D. Leest alleen de toestand van de simulatie in pan.js en tekent die met Three.js:
// de spelregels (wat zakt, wat wegspoelt, wat je vindt) blijven precies zoals ze waren.
// Maten: 1 = de straal van de grote pan. x = rechts, y = omhoog, z = naar de speler toe.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// Handen: het open 'generic-hand'-model van WebXR Input Profiles (MIT, zie assets/models/LICENSE-hands.txt)
import handLeftUrl from './assets/models/hand-left.glb?url';
import handRightUrl from './assets/models/hand-right.glb?url';
import { FINDS } from './data.js';
import { art } from './art.js';
import { H, FLAT, RIM_Y, MAX_TILT, SIDE_TILT, DIP_TILT, bowlH } from './water.js';

export { bowlH };

const TAU = Math.PI * 2;
const BASE_Y = -0.2; // klei losmaken: de pan ligt in de beek (wateroppervlak = 0)
const WASH_Y = 0.2; // schudden en spoelen: de pan net boven het water, zodat het water er echt uit kan vallen
// bijvullen: de pan zakt schuin tot de voorrand een klein stukje onder water is (niet helemaal onder)
const DIP_Y = -(RIM_Y * Math.cos(DIP_TILT) - Math.sin(DIP_TILT)) - 0.05;
const GRAV = 11; // valversnelling voor het vallende water (iets trager dan echt, zodat je het kunt volgen)
const SHEET_A = 40; const SHEET_L = 12; // het vallende vlies: banen langs de rand x stappen in de val
const DROPS_MAX = 110;
const LIFT_Y = 0.42; // opgetilde pan in de laatste stap
const SIEVE_Y = 0.2;
const GRID = 48;
const GRIT_MAX = 2600; // losse korrels: zand, plus de fijne spikkels van het zwarte zand
// Camera: hoe groot de pan in beeld staat (deel van de breedte en hoogte van het beeld),
// de kijkhoek van boven (graden) en hoeveel het beeld omhoog schuift zodat de handen eronder passen.
const FILL_W = 0.43;
const FILL_H = 0.47;
const SIEVE_FILL = 0.9; // de zeef heeft een dikke houten rand en staat daarom iets kleiner
const CAM_ELEV = 60;
const CAM_SHIFT = 0.03;
const ARMS = {
  klein: { img: 'arms-klein', cx: 512, cy: 511.5, r: 170 },
  groot: { img: 'arms-groot', cx: 512, cy: 514, r: 278 },
};

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
// Hoe de handen de pan vasthouden. Waarden voor de linkerhand; rechts is gespiegeld.
const HAND = {
  scale: 4.2, // model in meters -> pan-eenheden
  model: [Math.PI / 2, -Math.PI / 2, 0], // model rechtzetten: handpalm omhoog, vingers naar -z, onderarm naar +z
  ang: 0.8, out: 0.2, y: -0.09, // plek van de pols langs de rand (hoek vanaf opzij, afstand buiten de rand, hoogte)
  rig: [-0.55, 0.6, 0], // richting van de hele arm: vingers schuin omlaag onder de pan, mouw naar de speler
  axis: 'x', curl: [0.25, 0.3, 0.2], // vier vingers licht gekromd tegen de onderkant
  thumb: [[0, 1.1, 0], [-0.5, 0, 0], [-0.4, 0, 0]], thumbMirror: 1, // duim omhoog en over de rand
};


const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  let xf = x - xi; let yf = y - yi; let zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), xf), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), xf), yf),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), xf), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), xf), yf),
    zf,
  );
}

/** Een onregelmatige bol: riviersteen (glad) of goudklompje (bobbelig). */
function lumpGeometry(seed, rough, freq, detail = 2) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const k = 1 + rough * (vnoise(x * freq + seed, y * freq + seed * 1.7, z * freq - seed) - 0.5) * 2 + rough * 0.35 * (vnoise(x * freq * 2.7 - seed, y * freq * 2.7, z * freq * 2.7 + seed) - 0.5);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function canvasTex(size, draw, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  if (color) tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

// Gedeelde stukjes voor de watershaders: ruis, en de spiegeling van lucht en boomkruinen.
const GLSL_NOISE = /* glsl */`
// hash zonder sinus: blijft ook op zwakke grafische chips overal even nauwkeurig
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
const GLSL_BOWL = /* glsl */`
const float H = ${H.toFixed(3)};
const float FLAT = ${FLAT.toFixed(3)};
const float RIMY = ${RIM_Y.toFixed(3)};
// binnenkant van de pan: hoogte op afstand r van het midden (voorbij de rand: de bovenkant van de rand)
float bowl(float r) { if (r <= FLAT) return 0.0; if (r >= 1.0) return RIMY; return H * pow((r - FLAT) / (1.0 - FLAT), 1.25); }`;

const WATER_VERT = /* glsl */`
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

// De beek. De pan verdringt het water: binnen de pan is er geen beekoppervlak.
// Wat uit de pan valt, maakt kringen, een onrustig plekje en een wolk zand die wegdrijft.
const WATER_FRAG = /* glsl */`
precision highp float;
varying vec3 vW;
uniform float uTime, uNight, uPanOn, uSed;
uniform vec3 uShallow, uDeep, uSun, uSky, uLampCol, uLampPos, uSedCol;
uniform mat4 uPanInv;
uniform vec4 uRip[8];   // kringen: x, z, begintijd, sterkte
uniform vec4 uPour;     // waar het water in de beek valt: x, z, halve breedte, sterkte
uniform vec2 uPourDir;  // richting waarin het water de pan verlaat
${GLSL_NOISE}
${GLSL_BOWL}
float height(vec2 p) {
  float t = uTime;
  vec2 q = p + 0.35 * vec2(noise(p * 0.9 + t * 0.07), noise(p * 0.9 + 7.3 - t * 0.06));
  float h = 0.0;
  h += sin(dot(q, vec2(2.1, 0.7)) - t * 1.3) * 0.30;
  h += sin(dot(q, vec2(-1.3, 3.4)) - t * 1.9 + 1.7) * 0.22;
  h += sin(dot(q, vec2(4.6, -2.2)) - t * 2.6 + 0.4) * 0.14;
  h += sin(dot(q, vec2(3.1, 6.3)) - t * 3.4 + 2.9) * 0.09;
  h += sin(dot(q, vec2(-8.2, 4.1)) - t * 4.6 + 5.1) * 0.05;
  h += sin(dot(q, vec2(11.0, 9.0)) - t * 5.5) * 0.03;
  return h;
}
void main() {
  vec2 p = vW.xz;
  // waar staat dit punt ten opzichte van de pan?
  vec4 lp = uPanInv * vec4(vW, 1.0);
  float rl = length(lp.xz);
  float rOut = FLAT + (1.0 - FLAT) * pow(clamp((lp.y + 0.04) / H, 0.0, 1.0), 0.8) + 0.03; // buitenkant van de pan op deze hoogte
  float inBody = uPanOn * step(-0.045, lp.y) * step(lp.y, RIMY);
  if (inBody > 0.5 && rl < rOut - 0.012) discard;

  float e = 0.02;
  float h0 = height(p);
  vec2 d = vec2(height(p + vec2(e, 0.0)) - h0, height(p + vec2(0.0, e)) - h0) / e;
  vec3 N = vec3(-d.x * 0.11, 1.0, -d.y * 0.11);

  // kringen van water en druppels die in de beek vallen
  for (int i = 0; i < 8; i++) {
    vec4 r = uRip[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.8) continue;
    vec2 dv = p - r.xy; float dist = length(dv);
    float rr = 0.05 + age * 0.62;
    float dr = (dist - rr) * 6.0;
    float env = exp(-dr * dr) * exp(-age * 1.5) * r.w;
    N.xz += (dv / max(dist, 1e-3)) * cos((dist - rr) * 40.0) * env * 0.4;
  }

  // de plek waar de straal de beek raakt: een smalle, onrustige band
  vec2 q = p - uPour.xy;
  vec2 perp = vec2(-uPourDir.y, uPourDir.x);
  float al = dot(q, uPourDir); float ac = dot(q, perp);
  float band = uPour.w * exp(-(al * al) / (0.085 * 0.085)) * (1.0 - smoothstep(uPour.z * 0.85, uPour.z * 1.1 + 0.03, abs(ac)));
  N.xz += band * 1.1 * (vec2(noise(p * 34.0 + uTime * 7.0), noise(p * 34.0 - uTime * 6.0 + 5.0)) - 0.5);

  // waar de pan in het water steekt: een rustige natte rand, geen schuimkraag
  float contact = inBody * (1.0 - smoothstep(0.0, 0.05, rl - rOut));
  N.xz += contact * 0.12 * (lp.xz / max(rl, 1e-3)) * sin(rl * 60.0 - uTime * 3.0);
  N = normalize(N);

  vec3 V = normalize(cameraPosition - vW);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  // spiegeling: lucht met donkere boomkruinen
  float canopy = smoothstep(0.3, 0.7, noise(R.xz * 3.2 + p * 0.22) * 0.65 + noise(R.xz * 7.0 - p * 0.4) * 0.35);
  vec3 refl = mix(vec3(0.04, 0.10, 0.07), uSky, canopy * 0.7 + 0.08);
  float sd = max(dot(R, uSun), 0.0);
  float sparkle = smoothstep(0.62, 0.92, noise(p * 46.0 + vec2(uTime * 2.1, -uTime * 1.3)));
  float spec = (pow(sd, 400.0) * 1.2 + pow(sd, 60.0) * 1.6 * sparkle) * (1.0 - uNight);
  float glit = pow(sd, 14.0) * 0.10 * (1.0 - uNight);
  vec3 col = mix(uDeep, uShallow, noise(p * 0.8 + 3.0) * 0.5 + 0.15) * 0.8;
  // lichtvlekken (caustics) op de bodem, gezien door het water
  float ca = sin(p.x * 9.0 + N.x * 30.0 + uTime * 1.1) * sin(p.y * 8.0 + N.z * 30.0 - uTime * 0.9);
  col += smoothstep(0.55, 1.0, ca) * 0.16 * uShallow * (1.0 - uNight);
  float a = 0.58;

  // opgewerveld zand: een wolk die vanaf de inslag met de stroom (van de speler af) wegdrijft en uitwaaiert
  float zf = uPour.y - p.y;
  float df = max(zf, 0.0);
  float fan = uPour.z * 0.8 + 0.14 + df * 0.5;
  float lx = (p.x - uPour.x) / fan;
  float lat = exp(-lx * lx * 1.4);
  float along = smoothstep(-0.06, 0.1, zf) * exp(-df * 0.75);
  float turbA = noise(vec2(p.x * 2.3, zf * 2.6 - uTime * 0.85));
  float turbB = noise(vec2(p.x * 5.5 + 3.0, zf * 5.2 - uTime * 1.5));
  float cloud = uPanOn * along * lat * smoothstep(0.15, 0.95, turbA * 0.62 + turbB * 0.45 + 0.1);
  float sedA = clamp(cloud * uSed * 1.5, 0.0, 1.0);
  vec3 sedCol = mix(uSedCol, vec3(0.36, 0.26, 0.16), 0.5) * (0.6 + 0.3 * turbB);
  col = mix(col, sedCol, sedA * 0.72);
  a = mix(a, 0.9, sedA * 0.7);

  col *= 1.0 - 0.22 * contact;
  col = mix(col, refl, fres) + spec + glit * uSky;
  // een paar belletjes waar de straal inslaat
  float bub = band * smoothstep(0.68, 0.92, noise(p * 52.0 + vec2(uTime * 1.3, -uTime * 2.6)));
  col += bub * 0.22;
  a = clamp(mix(a, 1.0, fres) + spec + bub * 0.3, 0.0, 1.0);
  col *= mix(1.0, 0.2, uNight);
  float lampD = distance(vW, uLampPos);
  col += uLampCol * (0.22 / (1.0 + lampD * lampD)) * (0.6 + 0.4 * canopy);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Het water in de pan: een eigen oppervlak dat waterpas blijft. De hoogte en de helling komen uit
// de simulatie (water.js); waar het oppervlak onder de pan zelf valt, is er geen water.
const PANW_VERT = /* glsl */`
uniform float uH, uTime, uShake, uSlosh;
uniform vec2 uSlope;
varying vec3 vW; varying vec2 vL; varying float vY;
${GLSL_BOWL}
void main() {
  vec3 p = position;
  float r = length(p.xz);
  float y = uH + dot(uSlope, p.xz);
  float amp = clamp((y - bowl(r)) * 10.0, 0.0, 1.0); // in dun water zijn de golfjes klein
  y += amp * (uShake * 0.009 * sin(r * 26.0 - uTime * 13.0) + uSlosh * 0.012 * sin(dot(p.xz, vec2(5.0, 3.0)) - uTime * 7.0));
  p.y = y; vY = y; vL = p.xz;
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const PANW_FRAG = /* glsl */`
precision highp float;
varying vec3 vW; varying vec2 vL; varying float vY;
uniform float uTime, uShake, uSlosh, uMud, uNight, uFlow, uSed;
uniform vec2 uPourDirL; // richting van de overloop, in de pan
uniform vec3 uShallow, uSun, uSky, uLampCol, uLampPos, uSedCol;
${GLSL_NOISE}
${GLSL_BOWL}
float wave(vec2 q) {
  float t = uTime;
  float h = 0.0;
  h += sin(dot(q, vec2(7.1, 2.3)) - t * 2.3) * 0.5;
  h += sin(dot(q, vec2(-4.2, 9.4)) - t * 3.1 + 1.7) * 0.35;
  h += sin(dot(q, vec2(13.0, -7.0)) - t * 4.4) * 0.2;
  h += (noise(q * 9.0 + t * 0.6) - 0.5) * 0.7;
  h += uShake * 0.4 * sin(length(q) * 30.0 - t * 14.0); // staande golfjes bij het schudden
  h += uSlosh * 0.6 * sin(dot(q, vec2(6.0, 4.0)) - t * 8.0); // klotsen als de pan snel van stand verandert
  return h;
}
void main() {
  float depth = vY - bowl(length(vL));
  if (depth <= 0.0) discard;
  float e = 0.012;
  float h0 = wave(vL);
  vec2 d = vec2(wave(vL + vec2(e, 0.0)) - h0, wave(vL + vec2(0.0, e)) - h0) / e;
  float calm = clamp(depth * 14.0, 0.15, 1.0);
  vec3 N = vec3(-d.x * 0.03 * calm, 1.0, -d.y * 0.03 * calm);
  // het water trekt in banen naar de plek waar het over de rand loopt
  vec2 perp = vec2(-uPourDirL.y, uPourDirL.x);
  float al = dot(vL, uPourDirL); float ac = dot(vL, perp);
  float toLip = uFlow * smoothstep(0.15, 1.0, al);
  float sA = noise(vec2(ac * 9.0, al * 2.6 - uTime * 2.6));
  float sB = noise(vec2(ac * 21.0 + 5.0, al * 5.0 - uTime * 4.0));
  N.xz += toLip * 0.45 * (uPourDirL * (sA - 0.5) + perp * (sB - 0.5));
  N = normalize(N);

  vec3 V = normalize(cameraPosition - vW);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  float canopy = smoothstep(0.3, 0.7, noise(R.xz * 3.2 + vW.xz * 0.22) * 0.65 + noise(R.xz * 7.0 - vW.xz * 0.4) * 0.35);
  vec3 refl = mix(vec3(0.04, 0.10, 0.07), uSky, canopy * 0.7 + 0.08);
  float sd = max(dot(R, uSun), 0.0);
  float spec = (pow(sd, 320.0) * 1.3 + pow(sd, 48.0) * 0.35) * (1.0 - uNight);

  // dun water is glashelder, dieper water kleurt iets; klei en opgewerveld zand maken het troebel
  float thick = 1.0 - exp(-depth * 7.0);
  vec3 sedC = mix(uSedCol, vec3(0.36, 0.26, 0.16), 0.5) * 0.75;
  float sed = clamp(uSed * (0.25 + 0.75 * toLip) * 0.6, 0.0, 1.0);
  vec3 col = mix(uShallow * 0.85, vec3(0.33, 0.23, 0.14), uMud);
  col = mix(col, sedC, sed);
  float a = mix(0.02 + 0.2 * thick, 0.45 + 0.45 * thick, uMud) + sed * 0.35 * thick;
  a *= smoothstep(0.0, 0.006, depth); // de waterrand loopt dun uit, zonder lijn
  a *= 1.0 - smoothstep(1.0, 1.04, length(vL)); // over de rand heen gaat het over in het vallende water
  col = mix(col, refl, fres) + spec;
  a = clamp(mix(a, 1.0, fres * 0.85) + spec, 0.0, 1.0);
  col *= mix(1.0, 0.2, uNight);
  float lampD = distance(vW, uLampPos);
  col += uLampCol * (0.16 / (1.0 + lampD * lampD));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Het water dat over de rand valt: een dun, doorzichtig vlies dat onderweg in straaltjes uiteenvalt.
const SHEET_VERT = /* glsl */`
attribute float aAcross; attribute float aAlong; attribute float aThick;
varying vec3 vW; varying float vAcross; varying float vAlong; varying float vThick;
void main() { vW = position; vAcross = aAcross; vAlong = aAlong; vThick = aThick; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const SHEET_FRAG = /* glsl */`
precision highp float;
varying vec3 vW; varying float vAcross; varying float vAlong; varying float vThick;
uniform float uTime, uNight, uSed, uStreams;
uniform vec3 uShallow, uSun, uSky, uSedCol;
${GLSL_NOISE}
void main() {
  float n1 = noise(vec2(vAcross * uStreams, vAlong * 2.4 - uTime * 5.0));
  float n2 = noise(vec2(vAcross * uStreams * 2.6 + 7.0, vAlong * 6.0 - uTime * 8.5));
  // bovenaan een gesloten vlies, verder naar beneden steeds meer gaten: losse straaltjes
  float brk = smoothstep(0.0, 0.75, vAlong);
  float body = smoothstep(0.2 + brk * 0.55, 0.42 + brk * 0.55, n1 * 0.6 + n2 * 0.4 + (1.0 - brk) * 0.5);
  // onderaan lost het vlies op in druppels: geen scherpe rand waar het de beek raakt
  float thick = clamp(vThick * 8.0, 0.0, 1.0) * (1.0 - 0.45 * vAlong) * (1.0 - smoothstep(0.65, 1.0, vAlong));
  if (body * thick < 0.01) discard;
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  N = normalize(N + vec3(n2 - 0.5, 0.0, n1 - 0.5) * 0.7);
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  vec3 refl = mix(vec3(0.05, 0.11, 0.08), uSky, smoothstep(-0.2, 0.6, R.y) * 0.8);
  float sd = max(dot(R, uSun), 0.0);
  float spec = (pow(sd, 120.0) * 0.9 + pow(sd, 18.0) * 0.18) * (1.0 - uNight);
  vec3 sedC = mix(uSedCol, vec3(0.36, 0.26, 0.16), 0.5) * 0.8;
  vec3 col = mix(mix(uShallow * 0.9, sedC, clamp(uSed * 0.55, 0.0, 1.0)), refl, fres) + spec;
  // nauwelijks eigen kleur: je ziet het vallende water vooral aan de glinstering en aan wat het meeneemt
  float a = body * thick * clamp(0.07 + fres * 0.9 + spec * 1.3 + uSed * 0.3, 0.0, 0.85);
  col *= mix(1.0, 0.2, uNight);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Pan3DView {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1d3b2f');
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 60);
    this.pools = {};
    this.colors = new Map();
    this._v = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._ray = new THREE.Raycaster(); this._e = new THREE.Euler();
    this.panY = BASE_Y;
    this.frameMs = 16; this._slow = 0;
    this.buildLights();
    this.buildStream();
    this.buildSieve();
    this.buildPanRig();
    this.buildBed();
    this.buildInstances();
    this.buildPanWater();
    this.buildHands();
    this.geo = {
      rocks: [1, 2, 3, 4].map((s) => lumpGeometry(s * 7.3, 0.22, 1.2)),
      gold: [1, 2, 3].map((s) => lumpGeometry(s * 3.1 + 40, 0.34, 2.1)),
      gem: new THREE.OctahedronGeometry(1, 0),
      coin: new THREE.CylinderGeometry(1, 1, 0.16, 20),
      bead: new THREE.SphereGeometry(1, 16, 12),
      fossil: new THREE.CylinderGeometry(0.2, 0.55, 2.6, 10, 6),
    };
    this.goldMat = new THREE.MeshStandardMaterial({ color: 0xffc247, metalness: 1, roughness: 0.27, envMapIntensity: 3 });
    this.w = 1; this.h = 1;
  }

  // ---------- Opbouw ----------
  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x38452f, 0.55);
    this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d6, 2.6);
    sun.position.set(-2.6, 5.2, -2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera; c.left = -1.7; c.right = 1.7; c.top = 1.7; c.bottom = -1.7; c.near = 1; c.far = 12;
    sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);
    this.lamp = new THREE.PointLight(0xffa64a, 0, 6, 1.6);
    this.lamp.position.set(-1.25, 0.9, 1.05);
    this.spot = new THREE.SpotLight(0xfff6e0, 0, 12, 0.36, 0.55, 1.2);
    this.spot.position.set(0, 3.4, 2.3);
    this.scene.add(this.lamp, this.spot, this.spot.target);
  }

  buildStream() {
    const R = rng(11);
    const bedTex = canvasTex(512, (g, S) => {
      g.fillStyle = '#5d6a5a'; g.fillRect(0, 0, S, S);
      const cols = ['#8a8f86', '#6f746d', '#a39a88', '#57604f', '#7c6d5a', '#9aa39a', '#4c5a4c', '#b4ab98'];
      for (let i = 0; i < 520; i++) {
        const x = R() * S; const y = R() * S; const a = 5 + R() * R() * 34; const b = a * (0.55 + R() * 0.4); const rot = R() * TAU;
        const col = cols[(R() * cols.length) | 0];
        for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
          g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(x + ox + 2, y + oy + 3, a, b, rot, 0, TAU); g.fill();
          g.fillStyle = col; g.beginPath(); g.ellipse(x + ox, y + oy, a, b, rot, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.13)'; g.beginPath(); g.ellipse(x + ox - a * 0.25, y + oy - b * 0.3, a * 0.45, b * 0.3, rot, 0, TAU); g.fill();
        }
      }
    });
    bedTex.repeat.set(7.5, 7.5);
    this.streamBed = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshStandardMaterial({ map: bedTex, roughness: 0.9, metalness: 0 }));
    this.streamBed.rotation.x = -Math.PI / 2; this.streamBed.position.y = -0.62;
    this.streamBed.receiveShadow = true;
    this.scene.add(this.streamBed);

    this.waterU = {
      uTime: { value: 0 }, uNight: { value: 0 }, uPanOn: { value: 1 }, uSed: { value: 0 }, uSedCol: { value: new THREE.Color('#b89c74') },
      uRip: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0)) },
      uPour: { value: new THREE.Vector4(0, -1.2, 0.1, 0) }, uPourDir: { value: new THREE.Vector2(0, -1) },
      uShallow: { value: new THREE.Color('#3f7f8f') }, uDeep: { value: new THREE.Color('#24505c') },
      uSun: { value: new THREE.Vector3(-2.6, 5.2, -2.2).normalize() }, uSky: { value: new THREE.Color('#bcd9e8') },
      uLampCol: { value: new THREE.Color(0, 0, 0) }, uLampPos: { value: new THREE.Vector3(0, 1, 0) },
      uPanInv: { value: new THREE.Matrix4() },
    };
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.ShaderMaterial({ vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, uniforms: this.waterU, transparent: true, depthWrite: false }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.renderOrder = 5;
    this.scene.add(this.water);

    // bemoste keien in de beek
    const geo = lumpGeometry(91, 0.2, 1.1, 3);
    const col = new Float32Array(geo.attributes.position.count * 3);
    const n = geo.attributes.normal; const c = new THREE.Color();
    for (let i = 0; i < n.count; i++) {
      const moss = smooth((n.getY(i) - 0.25) / 0.5 + (vnoise(n.getX(i) * 3, n.getY(i) * 3, n.getZ(i) * 3) - 0.5) * 0.6);
      c.set('#5c5e56').lerp(new THREE.Color('#2f5220'), moss);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    for (const [x, y, z, s, ry] of [[-1.55, 0.02, -2.05, 0.6, 0.4], [1.6, -0.04, -1.6, 0.5, 2.1], [0.4, -0.05, -3.0, 0.55, 4], [-2.0, -0.08, 0.2, 0.42, 1.2], [2.05, -0.1, 0.9, 0.4, 5]]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.scale.set(s, s * 0.7, s * 0.85); m.rotation.y = ry; m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  buildSieve() {
    const g = this.sieveG = new THREE.Group();
    const wood = canvasTex(256, (c, S) => {
      c.fillStyle = '#b07d48'; c.fillRect(0, 0, S, S);
      const R = rng(5);
      for (let i = 0; i < 160; i++) { c.strokeStyle = `rgba(${R() < 0.5 ? '70,40,15' : '225,175,110'},${0.06 + R() * 0.16})`; c.lineWidth = 1 + R() * 2; const y = R() * S; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(S * 0.3, y + R() * 8 - 4, S * 0.7, y + R() * 8 - 4, S, y); c.stroke(); }
    });
    wood.repeat.set(6, 1);
    const prof = [[0.94, -0.02], [0.94, 0.2], [0.97, 0.225], [1.05, 0.225], [1.07, 0.2], [1.07, -0.02], [0.94, -0.02]].map(([r, y]) => new THREE.Vector2(r, y));
    this.sieveRingMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.7, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.LatheGeometry(prof, 56), this.sieveRingMat);
    ring.castShadow = ring.receiveShadow = true;
    const meshTex = canvasTex(32, (c, S) => { c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.fillStyle = '#fff'; c.fillRect(0, 0, S, 7); c.fillRect(0, 0, 7, S); }, false);
    meshTex.repeat.set(26, 26); meshTex.generateMipmaps = false; meshTex.minFilter = THREE.LinearFilter;
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshStandardMaterial({ color: 0xaeb6bb, metalness: 0.9, roughness: 0.4, alphaMap: meshTex, alphaTest: 0.5, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.02; mesh.receiveShadow = true;
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.86, 0.9, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x77838a, metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide }));
    bucket.position.y = -0.47;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.86, 32), new THREE.MeshStandardMaterial({ color: 0x1c2529, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.9;
    g.add(ring, mesh, bucket, floor);
    this.scene.add(g);
  }

  buildPanRig() {
    this.panRoot = new THREE.Group();
    this.tiltG = new THREE.Group();
    this.spinG = new THREE.Group();
    this.panRoot.add(this.tiltG); this.tiltG.add(this.spinG);
    this.scene.add(this.panRoot);
    this.brushed = canvasTex(256, (c, S) => {
      c.fillStyle = '#909090'; c.fillRect(0, 0, S, S);
      const R = rng(3);
      for (let i = 0; i < 700; i++) { const v = (90 + R() * 110) | 0; c.strokeStyle = `rgba(${v},${v},${v},${0.1 + R() * 0.25})`; c.lineWidth = 0.5 + R() * 1.5; const y = R() * S; const x = R() * S; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 30 + R() * 120, y + R() * 2 - 1); c.stroke(); }
      for (let i = 0; i < 26; i++) { const x = R() * S; const y = R() * S; const rr = 4 + R() * 12; const gr = c.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(40,40,40,0.5)'); gr.addColorStop(1, 'rgba(40,40,40,0)'); c.fillStyle = gr; c.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    }, false);
    this.brushed.repeat.set(5, 1);
    this.armsMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, alphaTest: 0.5, transparent: false });
    this.arms = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.armsMat);
    this.arms.rotation.x = -Math.PI / 2; this.arms.castShadow = true; this.arms.visible = false;
    this.tiltG.add(this.arms);
    this.armTex = {};
  }

  buildHands() {
    this.armsG = new THREE.Group();
    this.scene.add(this.armsG);
    this.handCfg = JSON.parse(JSON.stringify(HAND));
    this.hands = {};
    const skin = this.skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a27f, roughness: 0.58, metalness: 0, emissive: 0x2a0d06, emissiveIntensity: 0.35 });
    const plaid = canvasTex(128, (c, S) => {
      c.fillStyle = '#b3241c'; c.fillRect(0, 0, S, S);
      c.fillStyle = 'rgba(12,8,8,0.5)';
      for (let i = 0; i < 2; i++) { c.fillRect(i * 64, 0, 32, S); c.fillRect(0, i * 64, S, 32); }
      const R = rng(31);
      for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,220,200'},${R() * 0.09})`; c.fillRect(R() * S, R() * S, 1 + R() * 2, 1); }
    });
    plaid.repeat.set(4, 7);
    const sleeveMat = new THREE.MeshStandardMaterial({ map: plaid, bumpMap: plaid, bumpScale: 0.4, roughness: 0.95 });
    const part = (rig, r0, r1, z0, len, mat) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 22, 1, false), mat);
      m.rotation.x = Math.PI / 2; m.position.z = z0 + len / 2; m.scale.z = 0.78; m.castShadow = m.receiveShadow = true;
      rig.add(m); return m;
    };
    const loader = new GLTFLoader();
    for (const side of [-1, 1]) {
      const rig = new THREE.Group(); rig.rotation.order = 'YXZ';
      this.armsG.add(rig);
      part(rig, 0.105, 0.135, -0.02, 0.5, skin); // pols en stukje onderarm
      part(rig, 0.185, 0.2, 0.36, 0.16, sleeveMat); // omgeslagen manchet
      part(rig, 0.17, 0.27, 0.46, 3.4, sleeveMat); // mouw
      const entry = this.hands[side] = { rig, wrap: null, bones: {}, rest: {} };
      loader.load(side < 0 ? handLeftUrl : handRightUrl, (g) => {
        const holder = g.scene; const wrap = new THREE.Group();
        holder.traverse((o) => { if (o.isMesh) { o.material = skin; o.castShadow = true; o.frustumCulled = false; } if (o.name) { entry.bones[o.name] = o; entry.rest[o.name] = o.quaternion.clone(); } });
        wrap.add(holder); rig.add(wrap); wrap.updateMatrixWorld(true);
        // in dit model hangen alle gewrichten los naast elkaar: maak er ketens van (pols > vinger > kootjes),
        // zodat een vinger buigen ook de kootjes erna meeneemt
        const B = entry.bones;
        const chain = (names) => { for (let i = 1; i < names.length; i++) if (B[names[i - 1]] && B[names[i]]) B[names[i - 1]].attach(B[names[i]]); };
        for (const f of FINGERS) chain(['wrist', f + '-metacarpal', f + '-phalanx-proximal', f + '-phalanx-intermediate', f + '-phalanx-distal', f + '-tip']);
        chain(['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']);
        for (const n of Object.keys(B)) entry.rest[n] = B[n].quaternion.clone();
        // de pols precies op het draaipunt van de arm
        if (entry.bones.wrist) holder.position.sub(wrap.worldToLocal(entry.bones.wrist.getWorldPosition(new THREE.Vector3())));
        entry.wrap = wrap;
        this.arms.visible = false;
      }, undefined, (err) => console.warn('handmodel laadt niet:', err));
    }
  }

  /** Handen om de rand van de pan: positie, richting en gekromde vingers. */
  poseHands(pan, k, sieve) {
    const c = this.handCfg;
    this.armsG.visible = !sieve;
    this.armsG.position.copy(this.panRoot.position); this.armsG.quaternion.copy(this.tiltG.quaternion);
    const q = this._q; const ax = this._v;
    const bend = (h, name, axis, angle, sign) => {
      const b = h.bones[name]; if (!b) return;
      ax.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
      b.quaternion.copy(h.rest[name]).multiply(q.setFromAxisAngle(ax, angle * sign));
    };
    for (const side of [-1, 1]) {
      const h = this.hands[side]; const rad = k * 1.08 + c.out;
      h.rig.position.set(side * Math.cos(c.ang) * rad, k * H + c.y, Math.sin(c.ang) * rad);
      h.rig.rotation.set(c.rig[0], side * c.rig[1], side * c.rig[2]);
      if (!h.wrap) continue;
      h.wrap.scale.setScalar(c.scale);
      h.wrap.rotation.set(c.model[0], side * c.model[1], side * c.model[2]);
      const sg = c.mirrorCurl ? side : 1;
      for (const f of FINGERS) {
        bend(h, f + '-phalanx-proximal', c.axis, c.curl[0], sg);
        bend(h, f + '-phalanx-intermediate', c.axis, c.curl[1], sg);
        bend(h, f + '-phalanx-distal', c.axis, c.curl[2], sg);
      }
      // de duim draait om drie assen (opponeren): [x, y, z] per gewricht; y en z spiegelen mee met de hand
      ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'].forEach((n, i) => {
        const b = h.bones[n]; const e = c.thumb[i]; if (!b) return;
        b.quaternion.copy(h.rest[n]).multiply(q.setFromEuler(this._e.set(e[0], e[1] * side * c.thumbMirror, e[2] * side * c.thumbMirror)));
      });
    }
    this._q.identity();
  }

  buildPan(pan) {
    if (this.panMesh) { this.spinG.remove(this.panMesh); this.panMesh.traverse((o) => { o.geometry?.dispose(); }); }
    const grp = this.panMesh = new THREE.Group();
    const pts = []; const kind = [];
    for (let i = 0; i <= 18; i++) { const r = 0.001 + (i / 18) * 0.999; pts.push(new THREE.Vector2(r, bowlH(r))); kind.push(r); }
    for (const [r, y] of [[1.035, H + 0.022], [1.075, H + 0.02], [1.098, H - 0.004], [1.075, H - 0.032]]) { pts.push(new THREE.Vector2(r, y)); kind.push(2); }
    for (let i = 10; i >= 0; i--) { const r = 0.001 + (i / 10) * 1.02; pts.push(new THREE.Vector2(r + 0.03, bowlH(Math.min(1, r)) - 0.04)); kind.push(3); }
    const geo = new THREE.LatheGeometry(pts, 72);
    const col = new Float32Array(geo.attributes.position.count * 3);
    const c0 = new THREE.Color(pan.bowl[0]); const c1 = new THREE.Color(pan.bowl[1]); const rim = new THREE.Color(pan.rim); const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const k = kind[i % pts.length];
      if (k === 2) c.copy(rim).multiplyScalar(1.25); else if (k === 3) c.copy(rim).multiplyScalar(0.8); else c.copy(c0).lerp(c1, smooth(k * 1.1)).multiplyScalar(1.7);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const rough = pan.key === 'copper' ? 0.3 : pan.key === 'tin' ? 0.5 : 0.38;
    this.panMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: rough, roughnessMap: this.brushed, bumpMap: this.brushed, bumpScale: 0.6, side: THREE.DoubleSide, envMapIntensity: 2.2 });
    const body = new THREE.Mesh(geo, this.panMat);
    body.castShadow = body.receiveShadow = true;
    grp.add(body);
    const ridgeMat = new THREE.MeshStandardMaterial({ color: c1.clone().lerp(c0, 0.5), metalness: 0.85, roughness: 0.4 });
    const ridge = (k, a0, a1, tube) => {
      const p = []; const n = Math.max(6, Math.round(Math.abs(a1 - a0) / 5));
      for (let i = 0; i <= n; i++) { const a = (a0 + ((a1 - a0) * i) / n) * Math.PI / 180; p.push(new THREE.Vector3(Math.sin(a) * k, bowlH(k) + tube * 0.25, -Math.cos(a) * k)); }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n * 2, tube, 5, false), ridgeMat);
      m.castShadow = m.receiveShadow = true; grp.add(m);
    };
    if (pan.zones) {
      for (const k of [0.64, 0.75, 0.86]) ridge(k, 132, 266, 0.02);
      for (const k of [0.58, 0.65, 0.72, 0.79, 0.86, 0.93]) ridge(k, 273, 329, 0.009);
      const dots = []; const R = rng(8);
      for (let ring = 0; ring < 7; ring++) for (let a = 47 + (ring % 2) * 2.5; a < 126; a += 5) dots.push([a + R() * 0.8, 0.58 + ring * 0.055]);
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 6, 4), ridgeMat, dots.length);
      dots.forEach(([a, k], i) => { const ar = a * Math.PI / 180; this._m.makeScale(1, 0.5, 1).setPosition(Math.sin(ar) * k, bowlH(k) + 0.002, -Math.cos(ar) * k); im.setMatrixAt(i, this._m); });
      im.receiveShadow = true; grp.add(im);
    } else if (pan.riffles) {
      for (const k of [0.7, 0.78, 0.86]) ridge(k, -63, 63, 0.014);
    }
    this.spinG.add(grp);
    this.panKey = pan.key;
  }

  buildBed() {
    const rings = 44; const segs = 120;
    const pos = new Float32Array((rings + 1) * segs * 3); const col = new Float32Array((rings + 1) * segs * 3); const uv = new Float32Array((rings + 1) * segs * 2);
    const idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const r = (i / rings) * 1.01; const a = (j / segs) * TAU; const k = i * segs + j; // r loopt tot op de rand, zodat het zand eroverheen kan
      pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 2] = Math.sin(a) * r;
      uv[k * 2] = Math.cos(a) * r * 3; uv[k * 2 + 1] = Math.sin(a) * r * 3;
      if (i < rings) { const a0 = k; const a1 = i * segs + ((j + 1) % segs); const b0 = a0 + segs; const b1 = a1 + segs; idx.push(a0, a1, b0, a1, b1, b0); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    const grit = canvasTex(256, (c, S) => {
      const R = rng(21); const im = c.createImageData(S, S);
      for (let i = 0; i < S * S; i++) { const v = 150 + R() * 105; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
      c.putImageData(im, 0, 0);
      for (let i = 0; i < 900; i++) { const v = R() < 0.5 ? 60 : 255; c.fillStyle = `rgba(${v},${v},${v},${0.25 + R() * 0.4})`; const s = 1 + R() * 3; c.fillRect(R() * S, R() * S, s, s); }
    });
    this.bed = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: grit, bumpMap: grit, bumpScale: 1.2, roughness: 0.82, metalness: 0.02 }));
    this.bed.receiveShadow = true; this.bed.frustumCulled = false;
    this.bedRings = rings; this.bedSegs = segs;
    // vaste oneffenheid per punt: zand ligt nooit spiegelglad
    this.bedNoise = new Float32Array((rings + 1) * segs);
    for (let k = 0; k < this.bedNoise.length; k++) { const x = pos[k * 3]; const z = pos[k * 3 + 2]; this.bedNoise[k] = Math.sin(x * 37.1 + z * 17.3) * 0.5 + Math.sin(x * 91.7 - z * 53.9) * 0.3 + Math.sin(x * 13 + z * 29) * 0.2; }
    this.bedTmp = new Float32Array(GRID * GRID);
    this.dens = new Float32Array(GRID * GRID); this.cr = new Float32Array(GRID * GRID); this.cg = new Float32Array(GRID * GRID); this.cb = new Float32Array(GRID * GRID);
  }

  buildInstances() {
    const g = new THREE.IcosahedronGeometry(1, 0);
    this.grit = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), GRIT_MAX);
    this.grit.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.grit.frustumCulled = false;
    this.grit.setColorAt(0, new THREE.Color(1, 1, 1));
    this.specks = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffc94f, metalness: 1, roughness: 0.25, flatShading: true, emissive: 0x4a3200, envMapIntensity: 2 }), 200);
    this.specks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.specks.frustumCulled = false;
  }

  // ---------- Water in de pan, de straal over de rand, druppels en kringen ----------
  buildPanWater() {
    // het wateroppervlak in de pan: een schijf tot en met de rand, hoogte komt uit de simulatie
    const rings = 34; const segs = 80; const RMAX = 1.04;
    const pos = new Float32Array((rings + 1) * segs * 3); const idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const r = Math.pow(i / rings, 0.85) * RMAX; const a = (j / segs) * TAU; const k = i * segs + j;
      pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 2] = Math.sin(a) * r;
      if (i < rings) { const a1 = i * segs + ((j + 1) % segs); idx.push(k, a1, k + segs, a1, a1 + segs, k + segs); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const WU = this.waterU;
    this.panWU = {
      uH: { value: -1 }, uSlope: { value: new THREE.Vector2() }, uTime: WU.uTime, uShake: { value: 0 }, uSlosh: { value: 0 },
      uMud: { value: 0 }, uNight: WU.uNight, uFlow: { value: 0 }, uSed: WU.uSed, uPourDirL: { value: new THREE.Vector2(0, -1) },
      uShallow: WU.uShallow, uSun: WU.uSun, uSky: WU.uSky, uLampCol: WU.uLampCol, uLampPos: WU.uLampPos, uSedCol: WU.uSedCol,
    };
    this.panWater = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PANW_VERT, fragmentShader: PANW_FRAG, uniforms: this.panWU, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.panWater.frustumCulled = false; this.panWater.renderOrder = 6;
    this.tiltG.add(this.panWater);

    // het vlies water dat over de rand valt: een strook die elk beeld opnieuw wordt gelegd
    const NA = SHEET_A; const NL = SHEET_L;
    const sg = new THREE.BufferGeometry();
    const sp = new Float32Array(NA * NL * 3); const sa = new Float32Array(NA * NL); const sl = new Float32Array(NA * NL); const stt = new Float32Array(NA * NL);
    const si = [];
    for (let a = 0; a < NA; a++) for (let l = 0; l < NL; l++) {
      const k = a * NL + l; sa[k] = a / (NA - 1); sl[k] = l / (NL - 1);
      if (a < NA - 1 && l < NL - 1) si.push(k, k + NL, k + 1, k + 1, k + NL, k + NL + 1);
    }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('aAcross', new THREE.BufferAttribute(sa, 1));
    sg.setAttribute('aAlong', new THREE.BufferAttribute(sl, 1));
    sg.setAttribute('aThick', new THREE.BufferAttribute(stt, 1).setUsage(THREE.DynamicDrawUsage));
    sg.setIndex(si);
    this.sheetU = { uTime: WU.uTime, uNight: WU.uNight, uSed: WU.uSed, uStreams: { value: 8 }, uShallow: WU.uShallow, uSun: WU.uSun, uSky: WU.uSky, uSedCol: WU.uSedCol };
    this.sheet = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, uniforms: this.sheetU, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.sheet.frustumCulled = false; this.sheet.renderOrder = 7; this.sheet.visible = false;
    this.scene.add(this.sheet);
    this.sheetEnd = new Float32Array(NA * 7); // per baan: landingsplek (x, z), snelheid bij de rand (x, y, z), valtijd, waterhoogte

    // losse druppels
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshStandardMaterial({ color: 0xcfe6ea, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.66, envMapIntensity: 1.6, depthWrite: false }), DROPS_MAX);
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.drops.frustumCulled = false; this.drops.count = 0; this.drops.renderOrder = 8;
    this.scene.add(this.drops);
    this.dropList = [];
    this.ripN = 0; this._ripT = 0; this._dropT = 0; this._lastDip = 0; this._ripAt = -9;
  }

  /** Een kring in de beek, op de plek waar iets in het water valt. */
  addRipple(x, z, strength, time) {
    const r = this.waterU.uRip.value[this.ripN++ % 8];
    r.set(x, z, time, strength);
    this._ripAt = time;
  }

  addDrop(x, y, z, vx, vy, vz, s) {
    if (this.dropList.length >= DROPS_MAX) return;
    this.dropList.push({ x, y, z, vx, vy, vz, s, t: 0 });
  }

  updateWater(pan, dt, st, sieve) {
    const W = pan.water; const U = this.waterU; const PU = this.panWU;
    const washing = (st === 'pan' || st === 'ready');
    const k = (pan.Rp || 1) / (pan.Rl || 1);
    const t = U.uTime.value;
    // het water in de pan
    this.panWater.visible = !sieve && st !== 'empty' && W.v > 1e-4;
    PU.uH.value = W.h; PU.uSlope.value.set(W.ax, W.az);
    PU.uShake.value = washing ? Math.min(1, pan.shake || 0) : 0;
    PU.uSlosh.value = W.slosh;
    PU.uFlow.value = washing ? Math.min(1, W.flow) : 0;
    PU.uPourDirL.value.set(Math.cos(W.dir), Math.sin(W.dir));

    // de straal: van elk stukje rand waar het water overheen komt, een baan door de lucht tot in de beek
    const NA = SHEET_A; const NL = SHEET_L;
    const pouring = washing && !(pan.dip > 0) && W.head > 0.004 && W.half > 0.02;
    this.sheet.visible = pouring;
    let lx = 0; let lz = 0; let lw = 0; let dx = 0; let dz = 0; let minX = 1e9; let maxX = -1e9; let minZ = 1e9; let maxZ = -1e9;
    if (pouring) {
      const pos = this.sheet.geometry.attributes.position; const th = this.sheet.geometry.attributes.aThick;
      const M = this.tiltG.matrixWorld; const v = this._v; const d = this._s; const E = this.sheetEnd;
      const half = Math.min(W.half, 2.6);
      for (let a = 0; a < NA; a++) {
        const u = (a / (NA - 1)) * 2 - 1;
        const ang = W.dir + u * half;
        const hd = W.headAt(ang) * (1 - Math.pow(Math.abs(u), 6)); // de zijkanten lopen dun uit
        const c = Math.cos(ang); const s = Math.sin(ang);
        // eerst als dun laagje over de omgekrulde rand heen (binnenkant -> buitenkant), daarna vrije val
        v.set(c * 1.0, RIM_Y + hd * 0.7, s * 1.0).applyMatrix4(M);
        pos.setXYZ(a * NL, v.x, v.y, v.z); th.setX(a * NL, hd);
        v.set(c * 1.105, H + 0.004 + hd * 0.4, s * 1.105).applyMatrix4(M);
        d.set(c, 0, s).transformDirection(M); // naar buiten, langs de (gekantelde) rand
        const v0 = (0.3 + 1.7 * Math.sqrt(hd)) * k;
        const vx = d.x * v0; const vy = d.y * v0; const vz = d.z * v0;
        const y0 = Math.max(0.002, v.y);
        const tEnd = (vy + Math.sqrt(vy * vy + 2 * GRAV * y0)) / GRAV;
        for (let l = 1; l < NL; l++) {
          const tt = tEnd * ((l - 1) / (NL - 2)); const q = a * NL + l;
          pos.setXYZ(q, v.x + vx * tt, v.y + vy * tt - 0.5 * GRAV * tt * tt, v.z + vz * tt);
          th.setX(q, hd);
        }
        const ex = v.x + vx * tEnd; const ez = v.z + vz * tEnd;
        E[a * 7] = ex; E[a * 7 + 1] = ez; E[a * 7 + 2] = vx; E[a * 7 + 3] = vy; E[a * 7 + 4] = vz; E[a * 7 + 5] = tEnd; E[a * 7 + 6] = hd;
        lx += ex * hd; lz += ez * hd; lw += hd; dx += d.x * hd; dz += d.z * hd;
        if (hd > 0.0005) { minX = Math.min(minX, ex); maxX = Math.max(maxX, ex); minZ = Math.min(minZ, ez); maxZ = Math.max(maxZ, ez); }
      }
      pos.needsUpdate = true; th.needsUpdate = true;
      // straaltjes van ongeveer gelijke breedte, hoe breed de overloop ook is
      this.sheetU.uStreams.value = Math.max(4, half * 2 * 14);
    }
    const flow = pouring ? Math.min(1, W.flow) : 0;
    if (pouring && lw > 0) {
      const dl = Math.hypot(dx, dz) || 1;
      U.uPour.value.set(lx / lw, lz / lw, Math.max(0.04, Math.hypot(maxX - minX, maxZ - minZ) * 0.5), flow);
      U.uPourDir.value.set(dx / dl, dz / dl);
      // kringen en druppels, vaker naarmate er meer water valt
      const E = this.sheetEnd;
      const pick = () => { for (let i = 0; i < 6; i++) { const a = (Math.random() * NA) | 0; if (E[a * 7 + 6] > 0.0008) return a; } return -1; };
      this._ripT += dt * (1.6 + 2.2 * flow);
      while (this._ripT >= 1) { this._ripT--; const a = pick(); if (a >= 0) this.addRipple(E[a * 7], E[a * 7 + 1], 0.25 + 0.5 * flow, t); }
      this._dropT += dt * (6 + 38 * flow);
      while (this._dropT >= 1) {
        this._dropT--;
        const a = pick(); if (a < 0) continue;
        const o = a * 7; const sz = (0.007 + Math.random() * 0.012) * k;
        if (Math.random() < 0.6) {
          // een druppel die halverwege uit het vlies loskomt
          const tt = E[o + 5] * (0.25 + Math.random() * 0.6);
          const p = this.sheet.geometry.attributes.position; const q = a * NL + 1;
          this.addDrop(p.getX(q) + E[o + 2] * tt, p.getY(q) + E[o + 3] * tt - 0.5 * GRAV * tt * tt, p.getZ(q) + E[o + 4] * tt,
            E[o + 2] + (Math.random() - 0.5) * 0.3, E[o + 3] - GRAV * tt + (Math.random() - 0.5) * 0.2, E[o + 4] + (Math.random() - 0.5) * 0.3, sz);
        } else {
          // een spatje dat opspringt waar de straal de beek raakt
          const sp = (0.25 + Math.random() * 0.5) * (0.5 + flow);
          const an = Math.random() * TAU;
          this.addDrop(E[o], 0.005, E[o + 1], Math.cos(an) * sp * 0.6 + E[o + 2] * 0.25, 0.5 + Math.random() * 1.1 * (0.4 + flow), Math.sin(an) * sp * 0.6 + E[o + 4] * 0.25, sz * 0.8);
        }
      }
    } else {
      U.uPour.value.w += (0 - U.uPour.value.w) * Math.min(1, dt * 8);
    }
    // bijvullen: de voorrand zakt rustig in de beek. Geen plons, alleen een paar zachte kringen
    // op de plek waar het water over de rand naar binnen loopt.
    const fillIn = pan.dip > 0 ? (pan.dipIn || 0) : 0;
    if (fillIn > 0.05) {
      this._fillRipT = (this._fillRipT || 0) + dt * (0.9 + 1.6 * fillIn);
      if (this._fillRipT >= 1) {
        this._fillRipT = 0;
        const c = this.panRoot.position;
        this.addRipple(c.x + (Math.random() - 0.5) * 0.7 * k, c.z - (0.85 + Math.random() * 0.12) * k, 0.14 + 0.16 * fillIn, t);
      }
    }

    // druppels: vrije val, weg zodra ze het water raken
    const m = this._m; const q = this._q.identity(); const s = this._s; const v = this._v;
    let n = 0;
    for (const dr of this.dropList) {
      dr.t += dt; dr.vy -= GRAV * dt; dr.x += dr.vx * dt; dr.y += dr.vy * dt; dr.z += dr.vz * dt;
      if (dr.y < 0 && dr.vy < 0) { dr.dead = true; if (t - this._ripAt > 0.4 && Math.random() < 0.3) this.addRipple(dr.x, dr.z, 0.16, t); continue; }
      if (dr.t > 2.5) { dr.dead = true; continue; }
      const st2 = 1 + Math.min(1.4, Math.abs(dr.vy) * 0.35); // uitgerekt in de valrichting
      s.set(dr.s, dr.s * st2, dr.s); v.set(dr.x, dr.y, dr.z); m.compose(v, q, s); this.drops.setMatrixAt(n++, m);
    }
    if (this.dropList.some((dr) => dr.dead)) this.dropList = this.dropList.filter((dr) => !dr.dead);
    this.drops.count = n; this.drops.instanceMatrix.needsUpdate = true;
  }

  color(str) {
    let c = this.colors.get(str);
    if (!c) { c = new THREE.Color(); try { c.setStyle(str.startsWith('rgba') ? str.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)') : str); } catch { c.set('#888'); } this.colors.set(str, c); }
    return c;
  }

  // ---------- Maat en camera ----------
  resize(pan) {
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.zoom = this.zoomFor(pan);
    this.placeCamera(pan);
    this._syncT = -1;
  }

  /** Hoeveel de camera inzoomt: de pan (of zeef) die je nu vasthoudt vult het beeld. */
  zoomFor(pan) {
    const Rl = pan?.Rl || 1;
    const R = pan?.R || Rl;
    const sieve = pan?.stage === 'sieve' || pan?.stage === 'stones';
    return Math.max(1, (Math.min(this.w * FILL_W, this.h * FILL_H) * (sieve ? SIEVE_FILL : 1)) / R);
  }

  placeCamera(pan) {
    const cam = this.camera;
    const Rl = pan?.Rl || Math.min(this.w * 0.37, this.h * 0.46) / 1.12;
    const d = (this.h / 2) / (Math.tan((cam.fov * Math.PI) / 360) * Rl * (this.zoom || 1));
    const el = (CAM_ELEV * Math.PI) / 180;
    // de camera volgt de hoogte van de pan; bij het spoelen kijkt hij iets verder de beek in,
    // zodat je ziet waar het water voorbij de rand terechtkomt
    const oy = this.camY || 0; const oz = this.camZ || 0;
    cam.position.set(0, 0.05 + oy + d * Math.sin(el), oz + d * Math.cos(el));
    cam.lookAt(0, 0.05 + oy, oz);
    cam.setViewOffset(this.w, this.h, 0, this.h * CAM_SHIFT, this.w, this.h);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }

  /** Zet pan, zeef en camera zoals de simulatie nu staat. */
  sync(pan) {
    if (this._syncT === pan.time && this._syncStage === pan.stage) return;
    this._syncT = pan.time; this._syncStage = pan.stage;
    const Rl = pan.Rl || 1;
    const sieve = pan.stage === 'sieve' || pan.stage === 'stones';
    const wx = (pan.wobX || 0) / Rl; const wz = (pan.wobY || 0) / Rl;
    this.sieveG.visible = sieve; this.panRoot.visible = !sieve;
    this.sieveG.position.set(wx, SIEVE_Y, wz);
    this.sieveG.rotation.z = -wx * 0.9;
    const k = (pan.Rp || Rl) / Rl;
    this.panRoot.scale.setScalar(k);
    // bijvullen: de pan kantelt voorover en zakt tot de voorrand net onder water is
    const low = pan.dipLow || 0;
    this.panRoot.position.set(wx, (this.panY + (DIP_Y - this.panY) * low) * k, wz);
    this.tiltG.rotation.set(-(pan.tilt || 0) * MAX_TILT - (pan.dipTilt || 0) * DIP_TILT, 0, -(pan.side || 0) * SIDE_TILT - wx * 0.25);
    this.spinG.rotation.y = -(pan.rot || 0);
    this.sieveG.updateMatrixWorld(true); this.panRoot.updateMatrixWorld(true);
  }

  /** Punt in de pan (eenheidscirkel) naar het scherm. */
  project(pan, x, y) {
    this.sync(pan);
    const sieve = pan.stage === 'sieve' || pan.stage === 'stones';
    const v = this._v.set(x, sieve ? 0.07 : bowlH(Math.hypot(x, y)) + 0.03, y).applyMatrix4((sieve ? this.sieveG : this.spinG).matrixWorld).project(this.camera);
    return [(v.x * 0.5 + 0.5) * this.w, (-v.y * 0.5 + 0.5) * this.h];
  }

  /** Schermpunt naar de pan zelf: afstand tot het midden en hoek (graden, met de klok mee vanaf 12 uur). */
  unproject(pan, sx, sy) {
    this.sync(pan);
    this._ray.setFromCamera(new THREE.Vector2((sx / this.w) * 2 - 1, -((sy / this.h) * 2 - 1)), this.camera);
    const inv = this._m.copy(this.spinG.matrixWorld).invert();
    const o = this._ray.ray.origin.clone().applyMatrix4(inv);
    const d = this._ray.ray.direction.clone().transformDirection(inv);
    if (Math.abs(d.y) < 1e-5) return null;
    const t = (0.22 - o.y) / d.y;
    const lx = o.x + d.x * t; const lz = o.z + d.z * t;
    return { r: Math.hypot(lx, lz), deg: (Math.atan2(lx, -lz) * 180) / Math.PI };
  }

  // ---------- Per beeld ----------
  pool(name, parent, items, alive, make, upd) {
    const map = this.pools[name] || (this.pools[name] = new Map());
    const seen = new Set();
    for (const it of items) {
      if (!alive(it)) continue;
      let m = map.get(it);
      if (!m) { m = make(it); map.set(it, m); }
      if (m.parent !== parent) parent.add(m);
      upd(m, it); seen.add(it);
    }
    for (const [it, m] of map) if (!seen.has(it)) { m.parent?.remove(m); m.traverse((o) => { if (o.material && o.material !== this.goldMat && !o.userData.sharedMat) o.material.dispose(); }); map.delete(it); }
  }

  rock(colorStr, i = 0) {
    const m = new THREE.Mesh(this.geo.rocks[i % 4], new THREE.MeshStandardMaterial({ color: this.color(colorStr).clone(), roughness: 0.78, metalness: 0.02 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  findMesh(f) {
    const info = FINDS[f.type]; let m;
    const i = Math.floor((f.glint || 0) * 10);
    if (info.kind === 'gold') {
      m = new THREE.Mesh(this.geo.gold[i % 3], this.goldMat);
      m.userData.shape = f.type === 'flake' ? [1.35, 0.28, 1.1] : f.type === 'grain' ? [1, 0.7, 0.9] : f.type === 'picker' ? [1.2, 0.6, 0.95] : [1.15, 0.8, 1];
    } else if (info.kind === 'gem') {
      m = new THREE.Mesh(this.geo.gem, new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.06, metalness: 0.15, flatShading: true, transparent: true, opacity: 0.9, envMapIntensity: 2.4, emissive: 0x000000 }));
      m.userData.shape = [0.8, 1.15, 0.8]; m.userData.gem = true;
    } else if (f.type === 'coin') {
      m = new THREE.Mesh(this.geo.coin, new THREE.MeshStandardMaterial({ color: info.color, metalness: 0.9, roughness: 0.45 }));
      m.userData.shape = [1.1, 1.1, 1.1];
    } else if (f.type === 'bead') {
      m = new THREE.Mesh(this.geo.bead, new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.8 }));
      const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 6, 20), new THREE.MeshStandardMaterial({ color: 0xf0d070, roughness: 0.3, metalness: 0.6 }));
      band.rotation.x = Math.PI / 2; m.add(band);
      m.userData.shape = [1, 1, 1];
    } else if (f.type === 'fossil') {
      m = new THREE.Mesh(this.geo.fossil, new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.85, flatShading: true }));
      m.rotation.z = Math.PI / 2; const holder = new THREE.Group(); holder.add(m); m.castShadow = true; holder.userData.shape = [0.6, 0.6, 0.6]; return holder;
    } else {
      m = new THREE.Mesh(this.geo.rocks[i % 4], new THREE.MeshStandardMaterial({ color: info.color, roughness: f.type === 'meteorite' ? 0.55 : 0.4, metalness: f.type === 'copper' ? 0.75 : 0.55 }));
      m.userData.shape = [1.1, 0.8, 1];
    }
    m.castShadow = true;
    return m;
  }

  /** Iets dat is weggegooid: een boogje door de lucht, de beek in. */
  fly(m, it, R, lift = 3.1) {
    const o = it.out;
    if (!o.p0) { o.p0 = new THREE.Vector3(it.x, m.position.y || 0.1, it.y); const a = Math.atan2(o.p0.z, o.p0.x) + (Math.random() - 0.5) * 0.6; const sp = 1.9 + Math.random() * 0.9; o.v3 = new THREE.Vector3(Math.cos(a) * sp, lift, Math.sin(a) * sp - 0.6); o.spin = new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9); }
    const t = o.t;
    m.position.set(o.p0.x + o.v3.x * t, o.p0.y + o.v3.y * t - 5.5 * t * t, o.p0.z + o.v3.z * t);
    m.rotation.set(o.spin.x * t, o.spin.y * t, o.spin.z * t);
    m.visible = m.position.y > -0.9 && t < 1.6;
  }

  updateBed(pan, sieve) {
    const { dens, cr, cg, cb } = this;
    dens.fill(0); cr.fill(0); cg.fill(0); cb.fill(0);
    const N = GRID; const reveal = pan.stage === 'reveal';
    const K = [0.0625, 0.125, 0.0625, 0.125, 0.25, 0.125, 0.0625, 0.125, 0.0625];
    const CELL = (36 / N) * (36 / N); // fijner raster, zelfde hoeveelheid zand
    this.bedThick = reveal ? 0.035 : 0.115;
    for (const g of pan.grains) {
      let w = (g.s * g.s) / 6;
      // zwart zand is fijn: losse spikkels, geen laag in het zandbed
      if (g.kind === 'black' && !sieve) continue;
      if (sieve) { if (g.fall !== null) w *= Math.max(0, 1 - g.fall / 0.35) * (pan.stage === 'stones' ? 0.2 : 1); } else w *= Math.max(0, g.a ?? 1);
      if (w <= 0) continue;
      const c = this.color(g.c);
      const gx = Math.round((g.x * 0.5 + 0.5) * (N - 1)); const gy = Math.round((g.y * 0.5 + 0.5) * (N - 1));
      for (let j = -1, q = 0; j <= 1; j++) for (let i = -1; i <= 1; i++, q++) {
        const x = gx + i; const y = gy + j;
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const ww = w * K[q] * 4 * CELL; const id = y * N + x;
        dens[id] += ww; cr[id] += c.r * ww; cg[id] += c.g * ww; cb[id] += c.b * ww;
      }
    }
    // uitsmeren: het zand ligt als een glooiend hoopje met een zachte rand, niet als blokjes
    const tmp = this.bedTmp;
    for (const arr of [dens, cr, cg, cb]) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = y * N + x; tmp[id] = (arr[y * N + Math.max(0, x - 1)] + 2 * arr[id] + arr[y * N + Math.min(N - 1, x + 1)]) * 0.25; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = y * N + x; arr[id] = (tmp[Math.max(0, y - 1) * N + x] + 2 * tmp[id] + tmp[Math.min(N - 1, y + 1) * N + x]) * 0.25; }
    }
    const pos = this.bed.geometry.attributes.position; const col = this.bed.geometry.attributes.color;
    const rings = this.bedRings; const segs = this.bedSegs;
    const wet = sieve ? 1 : 0.8;
    const sample = (arr, fx, fy) => {
      const x0 = clamp(Math.floor(fx), 0, N - 2); const y0 = clamp(Math.floor(fy), 0, N - 2);
      const tx = clamp(fx - x0, 0, 1); const ty = clamp(fy - y0, 0, 1); const id = y0 * N + x0;
      return (arr[id] * (1 - tx) + arr[id + 1] * tx) * (1 - ty) + (arr[id + N] * (1 - tx) + arr[id + N + 1] * tx) * ty;
    };
    for (let i = 0; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const k = i * segs + j;
      const x = pos.getX(k); const z = pos.getZ(k); const r = Math.hypot(x, z);
      const fx = (x * 0.5 + 0.5) * (N - 1); const fy = (z * 0.5 + 0.5) * (N - 1);
      const d = sample(dens, fx, fy);
      const edge = 1 - smooth((r - 0.95) / 0.06);
      const thick = this.bedThick * (1 - Math.exp(-d / 0.4)) * edge;
      const base = sieve ? 0.03 : bowlH(r);
      // een dun laagje loopt glooiend uit; waar zand ligt, is het oppervlak licht hobbelig
      const has = smooth(d / 0.09);
      pos.setY(k, base + thick * (1 + 0.16 * this.bedNoise[k]) + 0.004 * this.bedNoise[k] * has - 0.014 * (1 - has));
      // dun, nat zand aan de rand is donkerder dan het dikke zand in het midden
      const sh = wet * (0.8 + 0.2 * smooth(d / 0.7)) * (1 + 0.05 * this.bedNoise[k]);
      if (d > 1e-4) col.setXYZ(k, (sample(cr, fx, fy) / d) * sh, (sample(cg, fx, fy) / d) * sh, (sample(cb, fx, fy) / d) * sh);
      else col.setXYZ(k, 0.35, 0.3, 0.24);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    this.bed.geometry.computeVertexNormals();
  }

  bedTop(x, y, sieve) {
    const N = GRID;
    const gx = clamp(Math.round((x * 0.5 + 0.5) * (N - 1)), 0, N - 1); const gy = clamp(Math.round((y * 0.5 + 0.5) * (N - 1)), 0, N - 1);
    const r = Math.hypot(x, y);
    return (sieve ? 0.03 : bowlH(r)) + (this.bedThick ?? 0.115) * (1 - Math.exp(-this.dens[gy * N + gx] / 0.4)) * (1 - smooth((r - 0.95) / 0.06));
  }

  render(pan) {
    const t0 = performance.now();
    const o = pan.opts; const st = pan.stage; const R = pan.R || 1;
    const sieve = st === 'sieve' || st === 'stones';
    const dt = Math.min(0.05, Math.max(0, pan.time - (this._lastT ?? pan.time))); this._lastT = pan.time;
    if (this.panKey !== o.pan.key) this.buildPan(o.pan);
    const target = st === 'reveal' ? LIFT_Y : st === 'pan' || st === 'ready' ? WASH_Y : BASE_Y;
    this.panY += (target - this.panY) * Math.min(1, dt * 4.5);
    const zt = this.zoomFor(pan);
    if (Math.abs(zt - this.zoom) > 0.0005) { this.zoom += (zt - this.zoom) * Math.min(1, dt * 6); if (Math.abs(zt - this.zoom) < 0.002) this.zoom = zt; }
    const kc = (pan.Rp || 1) / (pan.Rl || 1); const washCam = st === 'pan' || st === 'ready' ? 1 : 0;
    this.camWash = (this.camWash || 0) + (washCam - (this.camWash || 0)) * Math.min(1, dt * 3);
    this.camY = sieve ? 0 : (clamp(this.panY, BASE_Y, WASH_Y) - BASE_Y) * kc;
    this.camZ = -0.2 * kc * this.camWash;
    this.placeCamera(pan);
    this._syncT = -1; this.sync(pan);
    const parent = sieve ? this.sieveG : this.spinG;
    const px = 1 / R; // schermpunten naar pan-eenheden

    // zand: een aaneengesloten bed plus losse korrels erbovenop
    if (this.bed.parent !== parent) parent.add(this.bed);
    if (this.grit.parent !== parent) parent.add(this.grit);
    this.bed.visible = st !== 'empty';
    this.updateBed(pan, sieve);
    let n = 0; const m = this._m; const q = this._q.identity(); const s = this._s; const v = this._v;
    const put = (mesh, x, y, z, sc, c) => { if (n >= mesh.count0) return; s.set(sc, sc * 0.7, sc); v.set(x, y, z); m.compose(v, q, s); mesh.setMatrixAt(n, m); if (c) mesh.setColorAt(n, c); n++; };
    this.grit.count0 = GRIT_MAX;
    for (const g of pan.grains) {
      if (g.sp && !sieve) {
        // zwart zand: een plukje heel fijne spikkels
        const al = Math.min(1, g.a ?? 1); if (al <= 0) continue;
        const col = this.color(g.c);
        for (const sp of g.sp) { const x = g.x + sp[0]; const z = g.y + sp[1]; put(this.grit, x, this.bedTop(x, z, false) + 0.003, z, 0.0075 * sp[2] * al, col); }
        continue;
      }
      let sc = g.s * 0.62 * px; let y = this.bedTop(g.x, g.y, sieve) + sc * 0.2 - (1 - (g.z ?? 1)) * 0.012;
      if (sieve && g.fall !== null) { const kf = Math.max(0, 1 - g.fall / 0.35); sc *= kf; y = 0.03 - (1 - kf) * 0.45; }
      if ((g.a ?? 1) <= 0) continue;
      put(this.grit, g.x, y, g.y, sc * Math.min(1, g.a ?? 1), this.color(g.c));
    }
    const D = st === 'reveal' ? pan.dustPend : null;
    if (D) {
      const e = D.sep * D.sep * (3 - 2 * D.sep);
      for (const c of D.cover) { const sd = Math.abs(D.sideS) > 0.05 ? D.sideS : (c.hx < 0 ? -0.6 : 0.6); const x = c.hx + sd * c.dx * e; const y = c.hy + c.dy * e; put(this.grit, x, bowlH(Math.hypot(x, y)) + 0.012, y, 0.0085 * c.s, this.color(c.c)); }
    }
    this.grit.count = n; this.grit.instanceMatrix.needsUpdate = true; if (this.grit.instanceColor) this.grit.instanceColor.needsUpdate = true;

    // goudstof (XP-pan)
    n = 0; this.specks.count0 = 200;
    if (this.specks.parent !== this.spinG) this.spinG.add(this.specks);
    if (D) { const e = D.sep * D.sep * (3 - 2 * D.sep); for (const p of D.line) put(this.specks, p.x, bowlH(Math.hypot(p.x, p.y)) + 0.004 + 0.01 * e, p.y, 0.0062 * p.s * (0.5 + 0.5 * e)); }
    if (pan.dust && pan.dust.held > 0.5 && (st === 'pan' || st === 'ready')) {
      const cnt = Math.ceil(pan.snakeSpecks.length * pan.dustGlow);
      for (let i = 0; i < cnt; i++) { const sp = pan.snakeSpecks[i]; put(this.specks, Math.sin(sp.a) * sp.r, bowlH(sp.r) + 0.01, -Math.cos(sp.a) * sp.r, 0.0062 * sp.s); }
    }
    this.specks.count = n; this.specks.instanceMatrix.needsUpdate = true;

    // grote stenen en modderige vondsten in de zeef
    this.pool('stones', this.sieveG, pan.stones, (it) => sieve && (!it.out || it.out.t < 1.6), (it) => this.rock(it.c, (it.rot * 10) | 0), (mesh, it) => {
      const r = it.s / (pan.Rl || 1);
      mesh.scale.set(r, r * 0.66, r * 0.86);
      if (it.out) this.fly(mesh, it, R); else { mesh.position.set(it.x, 0.03 + r * 0.42, it.y); mesh.rotation.set(0, it.rot, 0); mesh.visible = true; }
    });
    this.pool('mud', this.sieveG, pan.sieveFinds || [], (f) => sieve && !f.clean && !f.taken && !f.discarded, (f) => {
      const g = new THREE.Group(); const mud = this.rock('#86705a', 2); g.add(mud); g.userData.mud = mud;
      if (f.type === 'nugget') { const nug = new THREE.Mesh(this.geo.gold[0], this.goldMat); nug.castShadow = true; g.add(nug); g.userData.nug = nug; }
      return g;
    }, (g, f) => {
      const r = (f.mudS || f.s * 1.5) / (pan.Rl || 1); const dirt = f.type === 'nugget' ? (f.dirt ?? 0) : 1;
      g.position.set(f.x, 0.03 + r * 0.42, f.y); g.rotation.y = f.rot;
      const a = f.type === 'nugget' ? clamp((0.85 - dirt) / 0.5, 0, 1) : 0;
      g.userData.mud.scale.set(r, r * 0.66, r * 0.86).multiplyScalar(1 - a * 0.55);
      g.userData.mud.position.y = -a * r * 0.45;
      if (g.userData.nug) { const rn = (f.s * 1.15) / (pan.Rl || 1); g.userData.nug.scale.set(rn, rn * 0.75, rn * 0.9).multiplyScalar(0.3 + 0.7 * a); g.userData.nug.visible = a > 0.02; }
    });

    // een vondst uit de goot is al schoon
    this.pool('cleanFinds', this.sieveG, pan.sieveFinds || [], (f) => sieve && f.clean && !f.taken, (f) => this.findMesh(f), (mesh, f) => {
      const sh = mesh.userData.shape; const r = (f.s * 1.25) / (pan.Rl || 1);
      mesh.scale.set(r * sh[0], r * sh[1], r * sh[2]);
      mesh.position.set(f.x, 0.03 + r * sh[1] * 0.6, f.y); mesh.rotation.y = f.rot;
    });

    // kiezels, klei en wortels in de pan
    this.pool('pebbles', this.spinG, pan.pebbles, () => !sieve, (it) => this.rock(it.c, (it.rot * 10) | 0), (mesh, it) => {
      const r = it.s * px * 0.95;
      mesh.scale.set(r, r * 0.66, r * 0.86);
      if (it.out) this.fly(mesh, it, R, 2.4); else { mesh.position.set(it.x, this.bedTop(it.x, it.y, false) + r * 0.25, it.y); mesh.rotation.set(0, it.rot, 0); mesh.visible = true; }
    });
    this.pool('lumps', this.spinG, pan.lumps, (l) => st === 'soak' && l.hp > 0, () => { const mesh = this.rock('#7c5a3c', 1); mesh.material.roughness = 1; return mesh; }, (mesh, l) => {
      const r = l.s * px * (0.55 + 0.15 * l.hp) * (1 + l.hit * 0.6);
      mesh.scale.set(r, r * (0.7 - l.hit * 0.8), r); mesh.position.set(l.x, this.bedTop(l.x, l.y, false) + r * 0.35, l.y);
    });
    this.pool('roots', this.spinG, pan.roots, (r) => st === 'soak' || (r.out && r.out.t < 1.5), (r) => {
      const L = r.len; const p = [new THREE.Vector3(-L / 2, 0, 0)];
      r.bends.forEach((b, i) => p.push(new THREE.Vector3(-L / 2 + ((i + 1) * L) / 4, 0.02 + (i % 2) * 0.03, b * 0.09)));
      p.push(new THREE.Vector3(L / 2, 0, 0));
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 16, 0.016, 5, false), new THREE.MeshStandardMaterial({ color: 0x5b3d22, roughness: 0.95 }));
      mesh.castShadow = true; return mesh;
    }, (mesh, r) => {
      if (r.out) this.fly(mesh, r, R, 3.4); else { mesh.position.set(r.x, this.bedTop(r.x, r.y, false) + 0.03, r.y); mesh.rotation.set(0, -r.a, 0); mesh.visible = true; }
    });

    // vondsten: pas zichtbaar als het zwarte zand eraf is
    const uv = pan.lightNow(o)?.key === 'uvlamp';
    this.pool('finds', this.spinG, pan.finds, (f) => st === 'reveal' && !f.taken && !f.lost && f.exposure > 0.3, (f) => this.findMesh(f), (mesh, f) => {
      const a = smooth((f.exposure - 0.3) / 0.4); const sh = mesh.userData.shape; const r = f.s * px * (FINDS[f.type].kind === 'gold' ? 1.15 : 1.5) * (0.4 + 0.6 * a);
      mesh.scale.set(r * sh[0], r * sh[1], r * sh[2]);
      mesh.position.set(f.x, bowlH(Math.hypot(f.x, f.y)) + r * sh[1] * 0.55 * a, f.y);
      mesh.rotation.y = f.rot;
      if (mesh.userData.gem) { mesh.material.emissive.set(uv ? 0x8a3cff : 0x000000); mesh.material.emissiveIntensity = uv ? 0.9 + 0.5 * Math.sin(pan.time * 3 + f.glint) : 0; }
    });

    // armen: 3D-handen; de getekende armen alleen zolang het model nog laadt
    this.poseHands(pan, (pan.Rp || 1) / (pan.Rl || 1), sieve);
    const handsReady = !!(this.hands[-1].wrap && this.hands[1].wrap);
    const a = ARMS[pan.large ? 'groot' : 'klein'];
    let tx = this.armTex[a.img];
    if (!tx && art(a.img)) { tx = this.armTex[a.img] = new THREE.TextureLoader().load(art(a.img)); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; }
    if (tx && this.armsMat.map !== tx) { this.armsMat.map = tx; this.armsMat.needsUpdate = true; }
    if (tx) {
      const kk = 1.12 / a.r; const S = 1024 * kk;
      this.arms.scale.set(S, S, 1); this.arms.position.set((512 - a.cx) * kk, H + 0.07, (512 - a.cy) * kk); this.arms.visible = !handsReady;
    }

    // licht: dag, avond, lampen
    const night = o.night || 0; const L = pan.lightNow(o);
    this.sun.intensity = 2.0 * (1 - 0.9 * night); this.sun.color.set(0xfff0d6).lerp(this._c.set(0x8fa8ff), night);
    this.hemi.intensity = 0.55 * (1 - 0.72 * night);
    this.scene.environmentIntensity = 0.5 * (1 - 0.78 * night);
    this.renderer.toneMappingExposure = 0.95 - 0.15 * night;
    const lampA = L ? (L.uvDay ? 0.45 : night) : 0;
    this.lamp.intensity = L?.key === 'stormlamp' ? 9 * lampA : 0;
    this.spot.intensity = L && L.key !== 'stormlamp' ? 60 * lampA : 0;
    if (L) this.spot.color.set(L.key === 'uvlamp' ? 0x9a78ff : 0xfff6e0);
    const U = this.waterU;
    if (L?.key === 'stormlamp') { U.uLampCol.value.set(0xffa64a).multiplyScalar(lampA * 2.2); U.uLampPos.value.copy(this.lamp.position); } else if (L) { U.uLampCol.value.set(L.key === 'uvlamp' ? 0x9a78ff : 0xfff6e0).multiplyScalar(lampA * 1.6); U.uLampPos.value.set(0, 0.9, 0); } else U.uLampCol.value.set(0, 0, 0);

    // water
    const wt = pan.time % 3600;
    if (wt < U.uTime.value) { for (const r of U.uRip.value) r.z -= 3600; this._ripAt -= 3600; }
    U.uTime.value = wt;
    const mud = this.panWU.uMud;
    mud.value += ((st === 'soak' ? 0.35 + 0.5 * (pan.lumps.filter((l) => l.hp > 0).length / Math.max(1, pan.lumps.length)) : st === 'pan' ? 0.12 * pan.meters().sand : 0) - mud.value) * Math.min(1, dt * 3);
    U.uNight.value = night;
    U.uSed.value = pan.sed || 0;
    if (o.location?.sand) U.uSedCol.value.copy(this.color(o.location.sand[0]));
    U.uPanOn.value = sieve ? 0 : 1;
    U.uPanInv.value.copy(this.tiltG.matrixWorld).invert();
    if (o.water) { U.uShallow.value.copy(this.color(o.water[0])); U.uDeep.value.copy(this.color(o.water[1])); }
    this.streamBed.material.color.copy(U.uShallow.value).lerp(this._c.set(0xffffff), 0.45);
    this.updateWater(pan, dt, st, sieve);

    this.renderer.render(this.scene, this.camera);

    // te traag? eerst minder beeldpunten, dan zonder schaduwen
    this.frameMs += (performance.now() - t0 - this.frameMs) * 0.05;
    if (dt > 0.034) this._slow++; else this._slow = Math.max(0, this._slow - 1);
    if (this._slow > 90) {
      this._slow = 0;
      if (this.pixelRatio > 0.8) { this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.25); this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(this.w, this.h, false); }
      else if (this.renderer.shadowMap.enabled) { this.renderer.shadowMap.enabled = false; this.sun.castShadow = false; this.scene.traverse((ob) => { if (ob.material) ob.material.needsUpdate = true; }); }
    }
  }

  dispose() {
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) { for (const k of ['map', 'bumpMap', 'roughnessMap', 'alphaMap']) o.material[k]?.dispose(); o.material.dispose(); } });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
