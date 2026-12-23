// Wat de 3D-tekening van de goudpan en die van de goudwasgoot delen: de renderer, ruis en stenen, de handen,
// dag en nacht, het zuiniger tekenen op een traag toestel, en wie er in 3D mag tekenen (er is er altijd hooguit één).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// Handen: het open 'generic-hand'-model van WebXR Input Profiles (MIT, zie assets/models/LICENSE-hands.txt)
import handLeftUrl from './assets/models/hand-left.glb?url';
import handRightUrl from './assets/models/hand-right.glb?url';

// ---------- Eén 3D-tekening tegelijk ----------
let held = null;

/**
 * Vraagt het recht om in 3D te tekenen, vóór je een renderer maakt. Wie het had, ruimt eerst op: `release` gooit de
 * tekening weg en vervangt het canvas. Geeft een functie terug waarmee je het zelf teruggeeft; ook dan loopt
 * `release`, en altijd maar één keer.
 */
export function claimContext(owner, release) {
  const before = held;
  held = null;
  before?.release();
  const mine = held = { owner, release };
  return () => {
    if (held !== mine) return;
    held = null;
    release();
  };
}

/** Wie er nu in 3D tekent, of null. */
export const contextOwner = () => held?.owner ?? null;

// ---------- Renderer en omgeving ----------
/** Geef hem een maat met `setSize(w, h, false)` voor het eerste beeld. Beeldpunten: die van het scherm, hooguit 2 per punt. */
/** Geef hem voor het eerste beeld een maat met `setSize(w, h, false)`. Scherpte: die van het scherm, hooguit 2. */
export function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.95;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  // nog zonder maat: die komt van setSize. (setPixelRatio zou de maat van het canvas zelf vergroten, elke keer opnieuw.)
  r.setDrawingBufferSize(1, 1, Math.min(window.devicePixelRatio || 1, 2));
  return r;
}

/** Het licht van rondom, voor `scene.environment`. */
export function makeEnvironment(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pm.fromScene(room, 0.04).texture;
  room.dispose(); // de kamer was alleen nodig om er het licht van te maken
  pm.dispose();
  return env;
}

// ---------- Ruis, stenen en getekende texturen ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y, z) {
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
export function lumpGeometry(seed, rough, freq, detail = 2) {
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

export function canvasTex(size, draw, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  if (color) tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

/** Ruis voor de watershaders. */
export const GLSL_NOISE = /* glsl */`
// hash zonder sinus: blijft ook op zwakke grafische chips overal even nauwkeurig
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

// ---------- Handen ----------
const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const FINGER_JOINTS = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'].map((joint) => FINGERS.map((f) => `${f}-${joint}`));
const THUMB_JOINTS = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'];
const HAND_SCALE = 4.2; // model in meters -> eenheden van de tekening
const HAND_TURN = [Math.PI / 2, -Math.PI / 2, 0]; // model rechtzetten: handpalm omhoog, vingers naar -z, onderarm naar +z
const GRIP = [-0.02, 0.1, -0.36]; // op de huid van de palm, net voor de vingers (nagemeten op het model); x geldt voor rechts, links spiegelt
const X_AXIS = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * Twee handen met mouw. Zet zelf elke `rig` in je scene: de pols ligt op het draaipunt, handpalm omhoog, vingers naar
 * -z, onderarm naar +z. Het model komt later binnen (`wrap` is zo lang null); `onReady` loopt als beide er zijn.
 * `grip` ligt op de handpalm, met de maat van de rig: x dwars over de palm, y de palm uit. Hang daar gereedschap aan,
 * met de steel langs x en zijn dikte in y opgetild. Hij zit aan de rig en niet aan het polsbot: dat bot staat scheef
 * en is 4,2 keer vergroot, en de pols beweegt toch nooit los van de rig.
 */
export function buildHands(onReady) {
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8a27f, roughness: 0.58, metalness: 0, emissive: 0x2a0d06, emissiveIntensity: 0.35 });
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
  const build = (side, url) => {
    const rig = new THREE.Group(); rig.rotation.order = 'YXZ';
    part(rig, 0.105, 0.135, -0.02, 0.5, skin); // pols en stukje onderarm
    part(rig, 0.185, 0.2, 0.36, 0.16, sleeveMat); // omgeslagen manchet
    part(rig, 0.17, 0.27, 0.46, 3.4, sleeveMat); // mouw
    const grip = new THREE.Object3D(); grip.name = 'grip';
    grip.position.set(side * GRIP[0], GRIP[1], GRIP[2]);
    rig.add(grip);
    const hand = { side, rig, grip, wrap: null, bones: {}, rest: {} };
    loader.load(url, (g) => {
      if (rig.userData.disposed) return; // de tekening is intussen weggegooid
      const holder = g.scene; const wrap = new THREE.Group();
      holder.traverse((o) => { if (o.isMesh) { o.material = skin; o.castShadow = true; o.frustumCulled = false; } if (o.name) { hand.bones[o.name] = o; hand.rest[o.name] = o.quaternion.clone(); } });
      wrap.add(holder); rig.add(wrap); wrap.updateMatrixWorld(true);
      // in dit model hangen alle gewrichten los naast elkaar: maak er ketens van (pols > vinger > kootjes),
      // zodat een vinger buigen ook de kootjes erna meeneemt
      const B = hand.bones;
      const chain = (names) => { for (let i = 1; i < names.length; i++) if (B[names[i - 1]] && B[names[i]]) B[names[i - 1]].attach(B[names[i]]); };
      for (const f of FINGERS) chain(['wrist', f + '-metacarpal', f + '-phalanx-proximal', f + '-phalanx-intermediate', f + '-phalanx-distal', f + '-tip']);
      chain(['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']);
      for (const n of Object.keys(B)) hand.rest[n] = B[n].quaternion.clone();
      // de pols precies op het draaipunt van de arm
      if (hand.bones.wrist) holder.position.sub(wrap.worldToLocal(hand.bones.wrist.getWorldPosition(new THREE.Vector3())));
      wrap.scale.setScalar(HAND_SCALE);
      wrap.rotation.set(HAND_TURN[0], side * HAND_TURN[1], side * HAND_TURN[2]);
      hand.wrap = wrap;
      if (hands.left.wrap && hands.right.wrap) onReady?.();
    }, undefined, (err) => console.warn('handmodel laadt niet:', err));
    return hand;
  };
  const hands = { left: build(-1, handLeftUrl), right: build(1, handRightUrl) };
  return hands;
}

/**
 * Buigt de vingers. `curl` = [eerste, tweede, derde kootje] voor alle vier de vingers; `thumb` = per gewricht van de
 * duim [x, y, z], voor de linkerhand: rechts spiegelt vanzelf. Zolang het model nog laadt, gebeurt er niets.
 */
export function poseFingers(hand, curl, thumb) {
  if (!hand.wrap) return;
  for (let i = 0; i < FINGER_JOINTS.length; i++) {
    for (const name of FINGER_JOINTS[i]) {
      const b = hand.bones[name]; if (!b) continue;
      b.quaternion.copy(hand.rest[name]).multiply(_q.setFromAxisAngle(X_AXIS, curl[i]));
    }
  }
  // de duim draait om drie assen (opponeren); y en z spiegelen mee met de hand
  for (let i = 0; i < THUMB_JOINTS.length; i++) {
    const name = THUMB_JOINTS[i]; const b = hand.bones[name]; const e = thumb[i]; if (!b) continue;
    b.quaternion.copy(hand.rest[name]).multiply(_q.setFromEuler(_e.set(e[0], e[1] * hand.side, e[2] * hand.side)));
  }
}

// ---------- Dag en nacht ----------
const NIGHT_SUN = new THREE.Color(0x8fa8ff);
const LAMP_COLORS = { stormlamp: 0xffa64a, uvlamp: 0x9a78ff, headlamp: 0xfff6e0 };
const lampLight = { strength: 0, color: new THREE.Color() };

/**
 * Zet zon, hemel, omgeving en belichting op `night` (0 = dag, 1 = nacht). `lamp` is wat `pan.lightNow()` geeft, of
 * null. Geeft { strength, color } van de lamp terug, voor je eigen lampen en watershaders. Dat object wordt elke keer
 * hergebruikt: meteen uitlezen, niet bewaren.
 */
export function applyDayNight({ night, lamp }, { sun, hemi, scene, renderer }) {
  sun.intensity = 2.0 * (1 - 0.9 * night); sun.color.set(0xfff0d6).lerp(NIGHT_SUN, night);
  hemi.intensity = 0.55 * (1 - 0.72 * night);
  scene.environmentIntensity = 0.5 * (1 - 0.78 * night);
  renderer.toneMappingExposure = 0.95 - 0.15 * night;
  lampLight.strength = lamp ? (lamp.uvDay ? 0.45 : night) : 0;
  lampLight.color.set(lamp ? LAMP_COLORS[lamp.key] ?? LAMP_COLORS.headlamp : 0x000000);
  return lampLight;
}

// ---------- Traag toestel ----------
/**
 * Te traag? Eerst minder beeldpunten, dan zonder schaduwen; terug gaat het niet. Roep `frame(dt)` aan na elk beeld:
 * het geeft 'low' zodra er iets omlaag is gegaan, anders 'high'. `scene` is nodig om de schaduwen uit te zetten.
 */
export function makeSlowGuard(renderer, scene) {
  let slow = 0; let tier = 'high';
  return {
    frame(dt) {
      if (dt > 0.034) slow++; else slow = Math.max(0, slow - 1);
      if (slow > 90) {
        slow = 0; tier = 'low';
        const ratio = renderer.getPixelRatio();
        if (ratio > 0.8) renderer.setPixelRatio(Math.max(0.75, ratio - 0.25));
        else if (renderer.shadowMap.enabled) {
          renderer.shadowMap.enabled = false;
          scene.traverse((o) => { if (o.isLight) o.castShadow = false; if (o.material) o.material.needsUpdate = true; });
        }
      }
      return tier;
    },
  };
}

// ---------- Opruimen ----------
/** Gooit alles in de scene weg, en de renderer met zijn WebGL-context. Het canvas is daarna niet meer te gebruiken. */
export function disposeScene(scene, renderer) {
  scene.traverse((o) => {
    o.userData.disposed = true; // wat nog aan het laden is, hoeft niet meer
    o.geometry?.dispose();
    if (o.material) { for (const k of ['map', 'bumpMap', 'roughnessMap', 'alphaMap']) o.material[k]?.dispose(); o.material.dispose(); }
  });
  scene.environment?.dispose();
  renderer.dispose();
  renderer.forceContextLoss(); // niet wachten tot de browser het canvas opruimt
}
