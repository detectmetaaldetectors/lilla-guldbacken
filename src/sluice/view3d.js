// De goudwasgoot in 3D: de werkplek in de beek. Dit bestand regelt de maat, het licht, de camera en de volgorde;
// wat er te zien is staat per onderwerp in de bestanden ernaast:
//   view3d-box.js     de goot zelf en hoe hij ligt
//   view3d-stream.js  de beekbodem, de oevers, de keien en de stenen onder, voor en op de goot
//   view3d-water.js   het water: in de goot zoals het rekenmodel het geeft, de beek eromheen en wat er valt
//   view3d-camera.js  waar de camera staat, per fase en per vorm van het beeld
//   sense.js          leest de sessie en het stromingsbeeld uit in vaste rijen (dezelfde als voor de 2D-tekening)
// Kijkt alleen: de sessie, het stromingsbeeld en `look` veranderen hier nooit. Zand is er nog niet.
import * as THREE from 'three';
import { SLUICE } from './config.js';
import { makeRenderer, makeEnvironment, applyDayNight, makeSlowGuard, disposeScene } from '../three-kit.js';
import { buildBox, boxPose, applyPose } from './view3d-box.js';
import { makeStream, bankPose, creekLevel, PLAIN_SITE } from './view3d-stream.js';
import { makeWater } from './view3d-water.js';
import { makeSense, senseSlow, senseFrame, senseReset } from './sense.js';
import { makeCameraRig } from './view3d-camera.js';

const V = SLUICE.view3d;
const RAD = Math.PI / 180;
const IN_STREAM = ['adjusting', 'preparing', 'feeding', 'rinsing'];
const SMALLEST = 60; // punten: op een kleiner vlak (of een verborgen vlak) is er niets te tekenen
const STEP_MOST = 3; // s: langer dan dit telt één beeld niet
const SETTLED = 1e-5; // kleiner dan dit beweegt er niets meer
const MEASURE = 300; // beelden per meting van de tekentijd
const DAY = new THREE.Color('#2c5038'), NIGHT = new THREE.Color('#050b12'); // de verte: bosgroen, 's nachts bijna zwart
// De zon staat aan de overkant, iets stroomopwaarts: voor de speler achter de goot. De schaduw van de verre wand valt
// dan in de goot en die van de goot zelf naar de speler toe op de bodem, en dat geeft de werkplek zijn diepte.
const SUN_FROM = new THREE.Vector3(1.6, 2.2, -1.4);
const LIGHT = V.light;
const FOG = [4.5, 10]; // m van de camera: van hier tot daar verdwijnt de beek in de verte
const LIFT_FROM = [-0.6, 0.05]; // x en z: boven deze plek aan de waterkant begint het tillen
const LANTERN = [-0.74, 0.34, 0.62]; // de stormlamp staat op de grindbank naast de beek
const SETUP_KEYS = ['zUp', 'zDown', 'roll', 'yaw', 'divert'];
const POSE_KEYS = ['x', 'y', 'z', 'pitch', 'roll', 'yaw'];
// de lamp zoals three-kit hem wil: in het donker, of overdag alleen de UV-lamp (zoals bij de goudpan)
const LAMPS = { stormlamp: { key: 'stormlamp' }, headlamp: { key: 'headlamp' }, uvlamp: { key: 'uvlamp' } };
const UV_BY_DAY = { key: 'uvlamp', uvDay: true };
const DARK_FROM = 0.3;
const JUMP = 0.2; // s: een beeld dat langer op zich liet wachten is een sprong in de tijd en geen traag toestel
const SENSE_EVERY = 0.18; // s tussen twee keer uitlezen van wat alleen het rekenmodel weet

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/**
 * Maakt de 3D-tekening op dit tekenvlak. Zelfde afspraak als de 2D-tekening: { draw(session, field, look, dt),
 * resize(), dispose(), stats() }. Gooit een fout als het toestel geen WebGL geeft; er blijft dan niets achter.
 * Vraag eerst het recht om in 3D te tekenen (claimContext in three-kit.js): er is er altijd hooguit één.
 */
export function createView3d(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  try {
    return build(canvas, renderer, scene);
  } catch (err) {
    disposeScene(scene, renderer);
    throw err;
  }
}

function build(canvas, renderer, scene) {
  scene.background = DAY.clone();
  scene.fog = new THREE.Fog(DAY.clone(), FOG[0], FOG[1]);
  scene.environment = makeEnvironment(renderer);
  renderer.shadowMap.autoUpdate = false; // de schaduw verandert alleen als er iets verplaatst
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  const rig = makeCameraRig(camera);
  const slowGuard = makeSlowGuard(renderer, scene);

  // licht: de zon met de enige schaduw, het licht van de hemel, en de lampen voor de nacht
  const hemi = new THREE.HemisphereLight(0xfff1d6, 0x6d7a4c, 0.55); // warm licht door de boomkruinen, groen-bruin van onderen
  const sun = new THREE.DirectionalLight(0xfff0d6, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(V.shadowMap, V.shadowMap);
  Object.assign(sun.shadow.camera, { left: -0.85, right: 0.85, top: 0.85, bottom: -0.85, near: 0.5, far: 7 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.006;
  const lantern = new THREE.PointLight(0xffa64a, 0, 3.2, 1.6);
  lantern.position.set(LANTERN[0], LANTERN[1], LANTERN[2]);
  const headlamp = new THREE.SpotLight(0xfff6e0, 0, 6, 0.3, 0.85, 1.2);
  scene.add(hemi, sun, sun.target, lantern, headlamp, headlamp.target);
  const lights = { sun, hemi, scene, renderer };
  const mood = { night: 0, lamp: null };

  // wat alle tekenvellen van de beek delen
  const shared = {
    uDrop: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 },
    uFog: { value: new THREE.Vector2(FOG[0], FOG[1]) }, uFogColor: { value: scene.fog.color },
  };
  let w = 1, h = 1;
  let time = 0, sinceSense = 0;
  let phase = '';
  let posed = false; // de goot heeft al een stand: daarna schuift hij zacht
  let tier = 'high';
  let lockedPhase = null; // alleen bij het ontwikkelen: de camera van een andere fase bekijken
  const site = { depth: 0, speed: 0, drop: 0 }; // de werkplek waarvoor de beek nu gelegd is
  const shown = { zUp: 0.02, zDown: 0.02, roll: 0, yaw: 0, divert: 0, ballast: 0 }; // de opstelling zoals hij te zien is
  const inStream = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 }; // de stand van de goot in de beek
  const goal = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 }; // waar de goot heen moet
  const now = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 }; // waar hij is
  const cost = { sum: 0, frames: 0, mean: 0, last: 0 };
  const sense = makeSense(); // wat de tekening van het water en het zand weet

  const stream = makeStream(shared);
  const box = buildBox();
  // voorbij de rand van de beek: een vlak in de kleur van de verte, zodat er nergens een gat valt
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  beyond.rotation.x = -Math.PI / 2;
  beyond.position.y = -1.5;
  scene.add(stream.group, box.group, beyond);
  // het water beweegt elk beeld en werpt geen schaduw: de schaduw van de zon hoeft er dus niet voor opnieuw getekend
  const water = makeWater(scene, { shared, box: box.group, pose: now });
  const wet = water.uniforms;
  wet.uSun.value.copy(SUN_FROM).normalize();

  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // een andere vorm van het beeld (andere knoppen eronder): de camera gaat er zacht heen, behalve bij het begin
    rig.aim(w / h, phase, !posed, shown.zUp, shown.zDown - site.drop, shown.yaw);
  }

  /** Schuift `from` naar `to`; geeft hoeveel er nog te gaan was. Met `ease` 1 staat hij er meteen. */
  function slide(from, to, keys, ease) {
    let left = 0;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const gap = to[key] - from[key];
      left = Math.max(left, Math.abs(gap));
      from[key] = Math.abs(gap) < SETTLED ? to[key] : from[key] + gap * ease;
    }
    return left;
  }

  /** Legt de goot en zijn stenen neer zoals de sessie zegt. Geeft of er iets bewogen heeft. */
  function pose(session, look, dt) {
    const next = session?.site ?? null;
    let moved = !posed;
    if (next ? next.depth !== site.depth || next.drop !== site.drop || next.speed !== site.speed : !posed) {
      // een andere werkplek: de beek ligt anders, en de goot staat er meteen
      if (next) { site.depth = next.depth; site.speed = next.speed; site.drop = next.drop; }
      else Object.assign(site, PLAIN_SITE); // nog nergens neergezet: een gewone beek, met de goot op de oever
      stream.setSite(site);
      water.setSite(site, stream.obstacles);
      posed = false;
      moved = true;
    }
    const working = next !== null && IN_STREAM.includes(session.phase);
    const ease = posed ? 1 - Math.exp(-V.poseEase * dt) : 1;
    if (next) {
      const lies = session.setup.ballast && working ? 1 : 0;
      const left = Math.max(slide(shown, session.setup, SETUP_KEYS, ease), Math.abs(lies - shown.ballast));
      shown.ballast = Math.abs(lies - shown.ballast) < 1e-3 ? lies : shown.ballast + (lies - shown.ballast) * ease * 0.6;
      if (left > 0) moved = true;
    }
    boxPose(shown, site, inStream);
    if (moved) {
      stream.place(inStream, shown);
      water.place(stream.obstacles);
    }

    // waar de goot zelf is: in de beek, in de handen, of op de oever
    if (working) Object.assign(goal, inStream);
    else {
      bankPose(site, goal);
      if (session?.phase === 'lifting') {
        // tot de handen er zijn: hij hangt boven de waterkant en gaat naar zijn plek op de oever, zo scheef als hij
        // gehouden wordt
        const carry = look.lift ? clamp(look.lift.carry, 0, 1) : 0;
        const glide = carry * carry * (3 - 2 * carry);
        goal.x += (LIFT_FROM[0] - goal.x) * (1 - glide);
        goal.z += (LIFT_FROM[1] - goal.z) * (1 - glide);
        goal.y = Math.max(goal.y, creekLevel(site, goal.z)) + V.carry * (1 - 0.4 * glide);
        goal.pitch = (look.lift ? look.lift.tilt : 0) * RAD;
      }
    }
    if (slide(now, goal, POSE_KEYS, ease) > 0) moved = true;
    applyPose(box.group, now);
    box.group.updateMatrixWorld(true);
    wet.uBoxInv.value.copy(box.group.matrixWorld).invert(); // de beek weet zo waar de goot het water verdringt
    posed = true;
    return moved;
  }

  /** Dag, avond en nacht, en de lamp die de speler aan heeft. */
  function light(look) {
    const night = clamp(look.night ?? 0, 0, 1);
    mood.night = night;
    mood.lamp = !look.lamp ? null : night >= DARK_FROM ? LAMPS[look.lamp] ?? LAMPS.headlamp : look.lamp === 'uvlamp' ? UV_BY_DAY : null;
    const { strength, color } = applyDayNight(mood, lights);
    // dezelfde dag en nacht als bij de goudpan, op de sterkte van deze werkplek (SLUICE.view3d.light)
    sun.intensity *= LIGHT.sun;
    hemi.intensity *= LIGHT.sky * (1 + LIGHT.nightSky * night);
    scene.environmentIntensity *= LIGHT.around;
    renderer.toneMappingExposure *= LIGHT.exposure;
    const storm = mood.lamp?.key === 'stormlamp';
    lantern.intensity = storm ? 2.4 * strength : 0;
    headlamp.intensity = mood.lamp && !storm ? 11 * strength : 0;
    if (mood.lamp && !storm) headlamp.color.copy(color);
    // de hoofdlamp zit op het hoofd van de speler en schijnt waar hij kijkt
    headlamp.position.copy(camera.position);
    headlamp.position.y += 0.12;
    headlamp.target.position.set(now.x, now.y, now.z);
    wet.uLampCol.value.copy(color).multiplyScalar(strength * (storm ? 2.2 : 1.6));
    if (storm) wet.uLampPos.value.copy(lantern.position); else wet.uLampPos.value.copy(headlamp.position);
    shared.uNight.value = night;
    scene.fog.color.copy(DAY).lerp(NIGHT, night);
    scene.background.copy(scene.fog.color);
    beyond.material.color.copy(scene.fog.color);
    // de schaduw van de zon blijft bij de goot, ook als die op de oever ligt
    sun.target.position.set(now.x * 0.9, 0, now.z * 0.9);
    sun.position.copy(sun.target.position).add(SUN_FROM);
  }

  /**
   * Het water: ligt de goot in de beek, dan leest de tekening het rekenmodel uit zoals de 2D-tekening dat doet. Op ware
   * grootte is "waterpas" de helling van de goot zelf: een plas loopt daarmee nooit bergop.
   */
  function flow(session, field, look, dt) {
    if (!session?.site || !IN_STREAM.includes(session.phase)) {
      sense.known = null; // terug in de beek begint het uitlezen opnieuw
      water.update(null, session, look, dt);
      return;
    }
    sinceSense += dt;
    if (sense.known !== session) {
      senseReset(sense, session, field);
      sinceSense = 0;
    } else if (sinceSense >= SENSE_EVERY) {
      senseSlow(sense, session, field);
      sinceSense = 0;
    }
    senseFrame(sense, session, field, dt, Math.tan(now.pitch));
    water.update(sense, session, look, dt);
  }

  /** Tekent één beeld. `look` = wat de 2D-tekening ook krijgt, met `lamp`: de lamp die aan is, of null. */
  function draw(session, field, look, dt) {
    if (w < SMALLEST || h < SMALLEST) return;
    const begun = performance.now();
    const step = clamp(dt, 0, STEP_MOST);
    time = (time + step) % 3600;
    shared.uTime.value = time;
    phase = lockedPhase ?? session?.phase ?? 'idle';
    const first = !posed;
    const moved = pose(session, look, step);
    rig.aim(w / h, phase, first, shown.zUp, shown.zDown - site.drop, shown.yaw);
    rig.update(step);
    light(look);
    flow(session, field, look, step);
    if (moved) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (dt <= JUMP) tier = slowGuard.frame(dt);
    cost.last = performance.now() - begun;
    cost.sum += cost.last;
    if (++cost.frames >= MEASURE) {
      cost.mean = cost.sum / cost.frames;
      cost.sum = cost.frames = 0;
    }
  }

  function dispose() {
    for (const texture of box.textures) texture.dispose();
    for (const texture of stream.textures) texture.dispose();
    water.dispose();
    sun.shadow.dispose();
    disposeScene(scene, renderer);
    // alleen bij het ontwikkelen: wat er na het opruimen nog in het geheugen van de grafische kaart stond
    if (import.meta.env?.DEV) (globalThis.__sluice3dLeft ??= []).push({ ...renderer.info.memory });
  }

  resize();
  const view = {
    draw,
    resize,
    dispose,
    /** Voor wie de tekening wil nakijken: wat het tekenen kost en wat er in het geheugen van de grafische kaart staat. */
    stats: () => ({
      kind: '3d', meanMs: cost.mean, lastMs: cost.last, frames: cost.frames, tier, pixelRatio: renderer.getPixelRatio(),
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      lost: renderer.getContext().isContextLost(),
    }),
  };
  if (import.meta.env?.DEV) view.debug = { scene, camera, renderer, water, sense, lock(name) { lockedPhase = name ?? null; } };
  return view;
}
