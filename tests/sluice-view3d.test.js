// Tests voor de 3D-tekening van de goudwasgoot. Tekenen kan Node niet (er is geen WebGL), dus hier staat wat zonder
// scherm na te rekenen is: hoe de goot ligt, hoe hoog de stenen eronder zijn, hoe de beek loopt, waar de camera staat,
// en of het water in de goot erbij ligt en meegaat zoals het rekenmodel zegt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, installFakeDocument } from './helpers/fake-canvas.js';
import { SLUICE } from '../src/sluice/config.js';
import { SITES, siteOf } from '../src/sluice/sites.js';
import { newFlowState, computeFlow } from '../src/sluice/flow.js';

installFakeDom();
installFakeDocument();
const THREE = await import('three');
const { BOX, boxPose, boxPoint, applyPose } = await import('../src/sluice/view3d-box.js');
const { FLOW, creekLevel, bedLevel, supportHeights, bankPose } = await import('../src/sluice/view3d-stream.js');
const { framing, presetOf, makeCameraRig } = await import('../src/sluice/view3d-camera.js');

const G = SLUICE.geometry;
const L = G.length;
const RAD = Math.PI / 180;
const SITE = siteOf('adelfors', 'midden');
const ALL_SITES = Object.values(SITES).flat();
const FLAT = { roll: 0, yaw: 0, divert: 0, ballast: true };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/** De hoogte van het midden van de bodem aan één kant van de goot, en het beekwater daar. */
function end(setup, site, s) {
  const [x, y, z] = boxPoint(boxPose(setup, site), s, 0, 0);
  return { x, y, z, water: creekLevel(site, z) };
}

test('een goot die waterpas is gezet ligt waterpas, en elke kant ligt zo hoog als het model zegt', () => {
  // de beek zakt 10 cm over de goot: waterpas ligt hij als de uitloop zoveel hoger boven zijn water ligt
  const setup = { ...FLAT, zUp: -0.04, zDown: -0.04 + SITE.drop };
  const pose = boxPose(setup, SITE);
  assert.ok(near(pose.pitch, 0) && near(pose.roll, 0) && near(pose.yaw, 0));
  const inlet = end(setup, SITE, 0), outlet = end(setup, SITE, L);
  assert.ok(near(inlet.y, outlet.y), 'de twee kanten liggen niet even hoog');
  assert.ok(near(inlet.y, -0.04), 'de inloop ligt niet 4 cm onder het water');
  assert.ok(near(outlet.z - inlet.z, L), 'de goot is niet zo lang als hij is');

  for (const site of ALL_SITES) {
    for (const [zUp, zDown] of [[site.good.zUp, site.good.zDown], [0.02, 0.02], [0.1, -0.09], [-0.09, 0.1]]) {
      const a = end({ ...FLAT, zUp, zDown }, site, 0), b = end({ ...FLAT, zUp, zDown }, site, L);
      // het rekenmodel meet het verval over de lengte van de goot; een schuine goot is van boven gezien iets korter,
      // en zoveel schuiven zijn kanten dus langs het aflopende water op
      const slack = (site.drop * (1 - Math.cos(boxPose({ ...FLAT, zUp, zDown }, site).pitch))) / 2 + 1e-9;
      assert.ok(slack < 0.005);
      assert.ok(near(a.y - a.water, zUp, slack), `${site.id}: de inloop ligt ${a.y - a.water} boven het water in plaats van ${zUp}`);
      assert.ok(near(b.y - b.water, zDown, slack), `${site.id}: de uitloop ligt ${b.y - b.water} boven het water in plaats van ${zDown}`);
      assert.ok(near(Math.hypot(b.y - a.y, b.z - a.z), L, 1e-9), 'de goot is uitgerekt');
    }
  }
});

test('ligt de inloop hoger, dan helt de goot af naar de uitloop, even steil als in het rekenmodel', () => {
  const start = { ...FLAT, zUp: 0.02, zDown: 0.02 }; // zo wordt hij neergezet: boven het water
  const pose = boxPose(start, SITE);
  assert.ok(pose.pitch > 0);
  const inlet = end(start, SITE, 0), outlet = end(start, SITE, L);
  assert.ok(outlet.y < inlet.y, 'de uitloop ligt niet lager dan de inloop');
  assert.ok(inlet.y > inlet.water && outlet.y > outlet.water, 'een goot boven het water hoort boven het water te liggen');
  assert.ok(inlet.z < outlet.z, 'de uitloop ligt niet stroomafwaarts van de inloop');

  const bed = { fill: Array(SLUICE.pockets.count).fill(0), outletBlock: 0, scoopBlock: 0 };
  for (const site of ALL_SITES) {
    const setup = { ...FLAT, ...site.good };
    const { pitch } = computeFlow(newFlowState(), setup, site, bed, 0.1);
    assert.ok(pitch > SLUICE.setup.pitchMin && pitch < SLUICE.setup.pitchMax, 'deze stand zegt niets: het model kapt de helling hier af');
    assert.ok(near(boxPose(setup, site).pitch / RAD, pitch, 1e-9), `${site.id}: ${boxPose(setup, site).pitch / RAD} graden in plaats van ${pitch}`);
  }
});

test('kantelen en verschuiven gaan de kant op die het model bedoelt', () => {
  const good = { ...FLAT, ...SITE.good };
  // een positieve `roll` legt de kant met positieve x laag
  const tilted = boxPose({ ...good, roll: 4 }, SITE);
  const low = boxPoint(tilted, 0.5, 0.1, 0), high = boxPoint(tilted, 0.5, -0.1, 0);
  assert.ok(low[1] < high[1], 'de kant met positieve x ligt niet laag');
  assert.ok(near(high[1] - low[1], 0.2 * Math.sin(4 * RAD) * Math.cos(tilted.pitch), 1e-9));
  assert.ok(low[0] > high[0], 'positieve x ligt niet rechts');
  const other = boxPose({ ...good, roll: -4 }, SITE);
  assert.ok(boxPoint(other, 0.5, 0.1, 0)[1] > boxPoint(other, 0.5, -0.1, 0)[1]);

  // een verschoven goot draait om zijn midden: de uitloop naar de kant met positieve x, zoals in de 2D-tekening
  const turned = boxPose({ ...good, yaw: 10 }, SITE);
  const inlet = boxPoint(turned, 0, 0, 0), outlet = boxPoint(turned, L, 0, 0), middle = boxPoint(turned, L / 2, 0, 0);
  assert.ok(outlet[0] > 0 && inlet[0] < 0, 'de uitloop draait niet naar positieve x');
  assert.ok(near(middle[0], 0) && near(middle[2], 0), 'het midden blijft niet op zijn plek');
  assert.ok(near(Math.atan2(outlet[0] - inlet[0], outlet[2] - inlet[2]) / RAD, 10, 1e-9));
  // en de hoogten van de twee kanten veranderen er niet door
  assert.ok(near(inlet[1], boxPoint(boxPose(good, SITE), 0, 0, 0)[1]) && near(outlet[1], boxPoint(boxPose(good, SITE), L, 0, 0)[1]));
});

test('de stand op het scherm is dezelfde als de uitgerekende', () => {
  const group = new THREE.Group();
  const point = new THREE.Vector3();
  for (const setup of [{ ...FLAT, ...SITE.good }, { zUp: 0.06, zDown: -0.08, roll: -5, yaw: 23, divert: 1, ballast: false }]) {
    const pose = boxPose(setup, SITE);
    applyPose(group, pose);
    group.updateMatrixWorld(true);
    for (const [s, x, h] of [[0, 0, 0], [L, 0, 0], [0.3, 0.11, G.wall], [0.07, -G.inletWidth / 2, 0.02]]) {
      point.set(x, h, s - L / 2).applyMatrix4(group.matrixWorld);
      const [px, py, pz] = boxPoint(pose, s, x, h);
      assert.ok(near(point.x, px, 1e-9) && near(point.y, py, 1e-9) && near(point.z, pz, 1e-9), `punt ${[s, x, h]} ligt ergens anders`);
    }
  }
});

test('de beek zakt over de lengte van de goot zoveel als de plek zegt, en loopt nergens omhoog', () => {
  for (const site of ALL_SITES) {
    assert.ok(near(creekLevel(site, -L / 2), 0), 'bij de inloop staat het water niet op 0');
    assert.ok(near(creekLevel(site, L / 2), -site.drop), 'bij de uitloop staat het water niet het verval lager');
    for (let z = -4; z < 4; z += 0.05) assert.ok(creekLevel(site, z + 0.05) <= creekLevel(site, z) + 1e-12, `het water loopt omhoog bij z = ${z}`);
    // onder de goot ligt de bodem precies zo diep als de plek zegt: dieper kan de goot niet
    for (const [x, z] of [[0, -L / 2], [0, 0], [0, L / 2], [0.17, -0.38], [-0.17, 0.36]]) {
      assert.ok(near(bedLevel(site, x, z), creekLevel(site, z) - site.depth, 1e-9), `de bodem bij ${[x, z]} ligt niet op zijn diepte`);
    }
    // aan weerskanten komt de bodem boven water: daar zijn de oevers
    assert.ok(bedLevel(site, -1.3, 0) > creekLevel(site, 0) && bedLevel(site, 1.6, 0) > creekLevel(site, 0), 'er is geen oever');
  }
});

test('de stenen onder de goot zijn zo hoog als de ruimte tussen de beekbodem en de goot', () => {
  const [sUp, sDown] = SLUICE.view3d.supportsAt;
  for (const site of ALL_SITES) {
    const setup = { ...FLAT, ...site.good };
    const { up, down } = supportHeights(setup, site);
    // nagerekend met de plek van de bodem en van de goot zelf
    const pose = boxPose(setup, site);
    for (const [height, s] of [[up, sUp], [down, sDown]]) {
      const [x, y, z] = boxPoint(pose, s, 0, -BOX.floor);
      assert.ok(near(height, y - bedLevel(site, x, z), 2e-3), `${site.id}: stapel van ${height} m onder een goot die ${y - bedLevel(site, x, z)} m boven de bodem ligt`);
      assert.ok(height > 0);
    }
  }
  const base = supportHeights({ ...FLAT, zUp: -0.02, zDown: -0.02 }, SITE);
  const raised = supportHeights({ ...FLAT, zUp: 0.03, zDown: -0.02 }, SITE);
  assert.ok(raised.up > base.up + 0.04 && raised.up < base.up + 0.05, 'de stapel bij de inloop groeit niet mee met de inloop');
  assert.ok(raised.down > base.down && raised.down < base.down + 0.01, 'de stapel bij de uitloop hoort bijna niet te veranderen');
  const deep = siteOf('kiruna', 'diep'), shallow = siteOf('falun', 'ondiep');
  assert.ok(supportHeights({ ...FLAT, zUp: -0.02, zDown: -0.02 }, deep).up > supportHeights({ ...FLAT, zUp: -0.02, zDown: -0.02 }, shallow).up + 0.25);
  // een goot op de bodem heeft geen stenen nodig, en een stapel is nooit minder dan niets
  const onBed = supportHeights({ ...FLAT, zUp: -shallow.depth, zDown: -shallow.depth }, shallow);
  assert.deepEqual(onBed, { up: 0, down: 0 });
});

// ---- de camera ----

/** Een gewone perspectiefcamera, hier los nagebouwd: waar komt dit punt op het beeld? x en y van -1 tot 1, y omhoog. */
function project({ position, target, fov }, aspect, [x, y, z]) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => a.map((value) => value / Math.hypot(...a));
  const forward = unit(sub(target, position));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const rel = sub([x, y, z], position);
  const depth = dot(rel, forward);
  const f = 1 / Math.tan((fov * RAD) / 2);
  return { x: (dot(rel, right) * f) / aspect / depth, y: (dot(rel, up) * f) / depth, depth };
}

const SCREENS = [[390, 844], [358, 612], [412, 915], [844, 390], [1280, 800]];
// het tekenvlak zoals het in het spel staat: op een telefoon bijna vierkant bij het voeren (UPRIGHT) en een lage strook
// bij het afstellen, en een heel lage strook op een breed scherm
const UPRIGHT = [[370, 300], [370, 335], [370, 385]];
const CANVASES = [...UPRIGHT, [370, 211], [370, 229], [540, 172]];
const IN_STREAM = ['adjusting', 'preparing', 'feeding', 'rinsing'];
const ON_BANK = ['placing', 'lifting', 'cleanup', 'concentrateReady', 'idle'];

/** Hoeveel van het beeld de goot in zijn lengte beslaat, en of zijn hoeken binnen beeld vallen. */
function seen(view, aspect, pose) {
  const inlet = project(view, aspect, boxPoint(pose, 0, 0, 0)), outlet = project(view, aspect, boxPoint(pose, L, 0, 0));
  const corners = [];
  for (const s of [0, L]) for (const side of [-1, 1]) for (const h of [0, G.wall]) corners.push(project(view, aspect, boxPoint(pose, s, (side * (s === 0 ? G.inletWidth : G.width)) / 2, h)));
  return {
    inlet, outlet,
    fill: Math.max(Math.abs(outlet.x - inlet.x), Math.abs(outlet.y - inlet.y)) / 2,
    inside: corners.every((c) => c.depth > 0 && Math.abs(c.x) <= 1 && Math.abs(c.y) <= 1),
    most: Math.max(...corners.map((c) => Math.max(Math.abs(c.x), Math.abs(c.y)))),
    // het deel van de breedte dat links en rechts van de goot vrij is
    sides: { left: (1 + Math.min(...corners.map((c) => c.x))) / 2, right: (1 - Math.max(...corners.map((c) => c.x))) / 2 },
  };
}

test('bij het voeren vult de goot twee derde tot ruim vier vijfde van het beeld, op elk scherm', () => {
  const pose = boxPose({ ...FLAT, ...SITE.good }, SITE);
  for (const [w, h] of [...SCREENS, ...CANVASES]) {
    const aspect = w / h;
    const view = framing(aspect, 'feeding');
    const { inlet, outlet, fill, inside, most, sides } = seen(view, aspect, pose);
    assert.ok(inside, `${w}×${h}: de goot valt buiten beeld`);
    assert.ok(most <= 0.95, `${w}×${h}: de goot raakt de rand van het beeld (${most.toFixed(2)})`);
    // op het lage, brede tekenvlak van een breed scherm past hij alleen kleiner: daar is de hoogte op
    const least = h < 200 ? 0.55 : 0.65;
    assert.ok(fill >= least && fill <= 0.85, `${w}×${h}: de goot vult ${(fill * 100).toFixed(0)}% van het beeld`);
    assert.ok(inlet.y > outlet.y, `${w}×${h}: de inloop staat niet boven de uitloop`);
    // (op een heel breed beeld staat de camera recht opzij: daar liggen de twee kanten even ver weg)
    if (aspect < 2) assert.ok(inlet.depth > outlet.depth, `${w}×${h}: de inloop ligt niet verder weg dan de uitloop`);
    assert.ok(inlet.x <= outlet.x, `${w}×${h}: het water stroomt naar links`);
    // schuin van boven: 55 tot 65 graden boven de horizon
    const [dx, dy, dz] = view.position.map((value, i) => value - view.target[i]);
    const elevation = Math.atan2(dy, Math.hypot(dx, dz)) / RAD;
    assert.ok(elevation >= 55 && elevation <= 65, `${w}×${h}: de camera kijkt onder ${elevation.toFixed(0)} graden`);
    // tot een beeld dat 1,3 keer zo breed is als hoog loopt de goot van boven naar beneden, op een brede strook van
    // links naar rechts
    const upright = Math.abs(outlet.y - inlet.y) * h > Math.abs(outlet.x - inlet.x) * w;
    if (aspect <= 1.3) assert.ok(upright, `${w}×${h}: de goot ligt dwars op een beeld dat daar niet breed genoeg voor is`);
    if (aspect >= 1.5) assert.ok(!upright, `${w}×${h}: de goot staat rechtop op een brede strook`);
    // naast een rechtop staande goot is er plek voor een hand, een schep en de emmer: aan elke kant een vijfde van het beeld
    if (UPRIGHT.some(([cw, ch]) => cw === w && ch === h)) {
      assert.ok(Math.abs(Math.atan2(outlet.x - inlet.x, inlet.y - outlet.y)) < 0.35, `${w}×${h}: de goot staat te schuin`);
      assert.ok(sides.left >= 0.2 && sides.right >= 0.2, `${w}×${h}: naast de goot is ${(sides.left * 100).toFixed(0)}% en ${(sides.right * 100).toFixed(0)}% van het beeld vrij`);
    }
  }
});

/** Een camera van niets: onthoudt waar hij staat, waar hij naar kijkt en zijn openingshoek. */
function fakeCamera() {
  const camera = {
    at: [0, 0, 0], target: [0, 0, 0], fov: 0,
    position: { set(x, y, z) { camera.at = [x, y, z]; } },
    lookAt(x, y, z) { camera.target = [x, y, z]; },
    updateProjectionMatrix() {},
    updateMatrixWorld() {},
    view: () => ({ position: camera.at, target: camera.target, fov: camera.fov }),
  };
  return camera;
}

test('een goed afgestelde goot staat op elke werkplek en in elke fase helemaal in beeld', () => {
  for (const [w, h] of [...SCREENS, ...CANVASES]) {
    const aspect = w / h;
    for (const phase of IN_STREAM) {
      const view = framing(aspect, phase);
      for (const site of ALL_SITES) {
        for (const heights of [site.good, { zUp: 0.02, zDown: 0.02 }]) { // goed afgesteld, en zoals hij wordt neergezet
          const { inside, most } = seen(view, aspect, boxPose({ ...FLAT, ...heights, roll: 3 }, site));
          assert.ok(inside && most <= 0.97, `${w}×${h}, ${phase}, ${site.id}: de goot staat niet ruim in beeld (${most.toFixed(2)})`);
        }
      }
    }
    for (const phase of ON_BANK) {
      const { inside, fill } = seen(framing(aspect, phase), aspect, bankPose());
      assert.ok(inside, `${w}×${h}, ${phase}: de goot op de oever valt buiten beeld`);
      assert.ok(fill >= 0.4, `${w}×${h}, ${phase}: de goot op de oever is maar ${(fill * 100).toFixed(0)}% van het beeld`);
    }
  }
});

test('ligt de goot hoger, lager of schever dan gewoonlijk, dan gaat de camera zo ver achteruit dat beide kanten in beeld blijven', () => {
  const extremes = [[0.1, 0.1, 0], [0.1, -0.15, 3], [-0.15, 0.1, 12], [0.02, 0.02, 31], [-0.02, -0.03, 60]]; // zUp, zDown, yaw
  for (const [w, h] of [...SCREENS, ...CANVASES]) {
    const aspect = w / h;
    for (const phase of IN_STREAM) {
      for (const site of [SITE, siteOf('kiruna', 'diep'), siteOf('falun', 'ondiep')]) {
        for (const [zUp, zDown, yaw] of extremes) {
          const setup = { ...FLAT, zUp: Math.max(zUp, -site.depth), zDown: Math.max(zDown, -site.depth), roll: 6, yaw };
          const camera = fakeCamera();
          makeCameraRig(camera).aim(aspect, phase, true, setup.zUp, setup.zDown - site.drop, yaw);
          const { inside } = seen(camera.view(), aspect, boxPose(setup, site));
          assert.ok(inside, `${w}×${h}, ${phase}, ${site.id}, ${setup.zUp}/${setup.zDown}, ${yaw} graden verschoven: een kant van de goot valt buiten beeld`);
        }
      }
    }
  }
});

test('de camera staat stil terwijl je afstelt, en gaat zacht naar een andere stand', () => {
  const aspect = 390 / 844;
  const camera = fakeCamera();
  const rig = makeCameraRig(camera);
  const good = [SITE.good.zUp, SITE.good.zDown - SITE.drop, 0];
  const far = (view) => Math.hypot(...view.position.map((value, i) => value - view.target[i]));
  rig.aim(aspect, 'feeding', true, ...good);
  assert.deepEqual(camera.view(), framing(aspect, 'feeding'));
  const still = structuredClone(camera.view());

  // een stap omhoog of omlaag binnen wat er al in beeld staat: het beeld blijft staan
  rig.aim(aspect, 'feeding', false, good[0] + 0.005, good[1] - 0.01, 0);
  rig.update(1);
  assert.deepEqual(camera.view(), still);

  // flink verschoven: op dit smalle beeld past hij zo niet meer, dus de camera gaat achteruit, in een vloeiende beweging
  rig.aim(aspect, 'feeding', false, good[0], good[1], 25);
  rig.update(0.05);
  const under = structuredClone(camera.view());
  rig.update(30);
  const wide = structuredClone(camera.view());
  assert.ok(far(wide) > far(still) + 0.05, 'de camera is niet achteruit gegaan');
  assert.ok(far(under) > far(still) && far(under) < far(wide), 'de camera sprong in één keer');
  assert.ok(seen(wide, aspect, boxPose({ ...FLAT, ...SITE.good, yaw: 25 }, SITE)).inside);
  assert.ok(!seen(still, aspect, boxPose({ ...FLAT, ...SITE.good, yaw: 25 }, SITE)).inside, 'deze proef zegt niets: hij paste al');
  // weer recht gelegd: de camera blijft staan, anders schuift het beeld bij elke stap heen en weer
  rig.aim(aspect, 'feeding', false, ...good);
  rig.update(30);
  assert.deepEqual(camera.view(), wide);
  // een andere fase met dezelfde stand verandert niets
  rig.aim(aspect, 'rinsing', false, ...good);
  rig.update(30);
  assert.deepEqual(camera.view(), wide);

  // een andere stand begint weer dichtbij, en de camera gaat er geleidelijk heen
  rig.aim(aspect, 'adjusting', false, ...good);
  rig.update(0.1);
  const between = camera.view().position[1];
  rig.update(30);
  const adjusting = framing(aspect, 'adjusting');
  camera.view().position.forEach((value, i) => assert.ok(near(value, adjusting.position[i], 1e-3)));
  assert.ok(between !== wide.position[1] && Math.sign(between - wide.position[1]) === Math.sign(adjusting.position[1] - wide.position[1])
    && Math.abs(between - wide.position[1]) < Math.abs(adjusting.position[1] - wide.position[1]), 'de camera gaat niet geleidelijk');
});

test('bij het afstellen kijkt de camera lager en van opzij', () => {
  assert.notEqual(presetOf('adjusting'), presetOf('feeding'));
  assert.equal(presetOf('rinsing'), presetOf('feeding'));
  assert.equal(presetOf('cleanup'), presetOf('lifting'));
  for (const [w, h] of [...SCREENS, ...CANVASES]) {
    const angles = (phase) => {
      const { position, target } = framing(w / h, phase);
      const [dx, dy, dz] = position.map((value, i) => value - target[i]);
      return { elevation: Math.atan2(dy, Math.hypot(dx, dz)) / RAD, turn: Math.atan2(-dx, dz) / RAD };
    };
    const adjust = angles('adjusting'), feed = angles('feeding');
    assert.ok(adjust.elevation < feed.elevation - 15, `${w}×${h}: bij het afstellen kijkt de camera niet lager`);
    assert.ok(adjust.turn > 55, `${w}×${h}: bij het afstellen kijkt de camera niet van opzij (${adjust.turn.toFixed(0)} graden)`);
    // de camera staat steeds aan dezelfde kant van de beek: het water stroomt in elk beeld van links naar rechts
    assert.ok(feed.turn > 0 && feed.turn < 90 && adjust.turn < 90);
  }
  // dezelfde vraag geeft hetzelfde antwoord, en een bestaand antwoord wordt hergebruikt
  const out = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
  assert.equal(framing(0.46, 'feeding', out), out);
  assert.deepEqual(framing(0.46, 'feeding'), out);
});

// ---- het water ----

const { createSession, apply, tick, peekFlow, serialize } = await import('../src/sluice/session.js');
const { makeSense, senseReset, senseFrame, senseSlow, CELLS, LANES, POCKETS } = await import('../src/sluice/sense.js');
const { EDGES, ROW_S, makeSurface, surfaceHeights, makeTravel, settleTravel, stepTravel, wakeOf, makeWater } = await import('../src/sluice/view3d-water.js');

const WALL = G.wall;
const CELL = G.cellLength;
const FRAME_STEP = 1 / 30;
const FULL = SLUICE.tuning.sediment.tailingsFull;

function play(session, ...commands) {
  for (const command of commands) assert.equal(apply(session, command).ok, true, command.type);
}

/** Het stromingsbeeld van een goot waar het water tot rust gekomen is. */
function settledFlow(session) {
  const state = newFlowState();
  const block = (session.bed.tailings.light + session.bed.tailings.heavy + session.bed.tailings.gravel + session.bed.tailings.clay) / FULL;
  let field;
  for (let i = 0; i < 120; i++) field = computeFlow(state, session.setup, session.site, { fill: Array(SLUICE.pockets.count).fill(0), outletBlock: Math.min(1, block), scoopBlock: 0 }, 0.1);
  return field;
}

/** Een goot op Ädelfors midden met deze opstelling en de uitloop zoveel dicht, zoals de 3D-tekening hem uitleest. */
function sensed(setup = {}, block = 0) {
  const session = createSession({ id: 'water', loc: 'adelfors', seed: 3 });
  const { zUp = SITE.good.zUp, zDown = SITE.good.zDown, roll = 0, divert = 0 } = setup;
  play(session, { type: 'place', site: SITE }, { type: 'setHeights', zUp, zDown }, { type: 'setRoll', roll }, { type: 'setDivert', divert }, { type: 'setBallast', on: true });
  session.bed.tailings.light = Math.round(block * FULL);
  const field = settledFlow(session);
  const pose = boxPose(session.setup, session.site);
  const sense = makeSense();
  senseReset(sense, session, field);
  const level = Math.tan(pose.pitch); // op ware grootte: waterpas is de helling van de goot zelf
  senseFrame(sense, session, field, 0, level);
  return { session, field, pose, sense, surface: surfaceHeights(sense, makeSurface(), level) };
}

const edgeX = (s, edge) => (edge / LANES - 0.5) * 2 * (s < G.inletTaper ? G.inletWidth / 2 + ((G.width - G.inletWidth) / 2) * (s / G.inletTaper) : G.width / 2);
/** Hoe hoog het water in cel `i` op baanrand `edge` in de beek staat. */
const worldY = (pose, surface, i, edge) => boxPoint(pose, (i + 0.5) * CELL, edgeX((i + 0.5) * CELL, edge), surface.y[i * EDGES + edge])[1];

/** Hoeveel het oppervlak stroomafwaarts hooguit omhoog loopt, over alle natte cellen en alle baanranden (m). */
function climb(pose, surface) {
  let most = 0;
  for (let edge = 0; edge < EDGES; edge++) {
    let lowest = Infinity;
    for (let i = 0; i < CELLS; i++) {
      if (!surface.wet[i] || surface.y[i * EDGES + edge] === 0) continue;
      const y = worldY(pose, surface, i, edge);
      most = Math.max(most, y - lowest);
      lowest = Math.min(lowest, y);
    }
  }
  return most;
}

test('het wateroppervlak volgt het model', () => {
  // goed afgesteld: in elke cel en op elke baanrand staat het water zo diep als het model zegt
  const good = sensed();
  assert.equal(EDGES, LANES + 1);
  assert.equal(good.surface.y.length, CELLS * EDGES);
  assert.equal(good.field.dry, false);
  for (let i = 0; i < CELLS; i++) {
    assert.equal(good.surface.wet[i], 1, `cel ${i} is droog`);
    for (let edge = 0; edge < EDGES; edge++) assert.ok(near(good.surface.y[i * EDGES + edge], good.sense.hShown[i], 1e-7), `cel ${i}, rand ${edge}`);
    assert.ok(near(good.sense.hShown[i], good.field.cells[i].h, 1e-7), 'bij rustig water is er geen golf onderweg');
  }
  assert.ok(good.surface.y[20 * EDGES] > G.riffleHeight && good.surface.y[20 * EDGES] < WALL, 'goed afgesteld staat het water boven de riffles en onder de rand');

  // een droge goot: de inloop ligt boven het water. Droge cellen zijn gemerkt en hebben geen oppervlak; alleen bij de
  // verdronken uitloop staat een plas beekwater, en die staat precies zo hoog als de beek daar
  const dry = sensed({ zUp: 0.005, zDown: -0.03 });
  assert.equal(dry.field.dry, true);
  assert.equal(dry.surface.wet[0], 0);
  for (let edge = 0; edge < EDGES; edge++) assert.equal(dry.surface.y[edge], 0);
  assert.equal(dry.surface.wet[CELLS - 1], 1);
  const lip = boxPoint(dry.pose, L, 0, dry.surface.y[(CELLS - 1) * EDGES + 1] + 0.01 * Math.tan(dry.pose.pitch));
  assert.ok(near(lip[1], creekLevel(SITE, lip[2]), 2e-3), `de plas staat ${lip[1]} hoog bij een beek op ${creekLevel(SITE, lip[2])}`);
  const high = sensed({ zUp: 0.02, zDown: 0.02 }); // helemaal boven water: nergens water
  assert.ok(high.surface.wet.every((wet) => wet === 0) && high.surface.y.every((y) => y === 0));

  // geen water boven de wand, wat er ook gebeurt: te veel water, te vlak, de uitloop dicht
  const tooMuch = sensed({ zUp: -0.05, zDown: -0.03, divert: 1 });
  const tooFlat = sensed({ zUp: -0.025, zDown: 0.07 });
  const shut = sensed({}, 1);
  for (const [name, { surface, sense }] of Object.entries({ tooMuch, tooFlat, shut })) {
    assert.ok(surface.y.every((y) => y >= 0 && y <= WALL + 1e-9), `${name}: water boven de wand`);
    assert.ok(surface.y.some((y) => near(y, WALL, 1e-7)), `${name}: deze stand zegt niets, het water komt niet tot de rand`);
    assert.ok(sense.overflow > 0, `${name}: het model meldt niet dat het overloopt`);
  }

  // scheef: aan de lage kant (positieve x) staat het water dieper, dwars over de goot ligt het waterpas, en met weinig
  // water valt de hoge kant droog
  const tilted = sensed({ roll: 5 });
  const mid = 24 * EDGES;
  for (let edge = 1; edge < EDGES; edge++) assert.ok(tilted.surface.y[mid + edge] > tilted.surface.y[mid + edge - 1], 'de lage kant is niet dieper');
  const trickle = sensed({ zUp: -0.005, roll: 6 });
  assert.equal(trickle.surface.y[mid], 0, 'de hoge kant staat niet droog');
  assert.ok(trickle.surface.y[mid + LANES] > 0.01, 'aan de lage kant staat geen water');
  const [, yLow] = boxPoint(tilted.pose, 24.5 * CELL, edgeX(0.5, LANES), tilted.surface.y[mid + LANES]);
  const [, yMid] = boxPoint(tilted.pose, 24.5 * CELL, edgeX(0.5, 2), tilted.surface.y[mid + 2]);
  assert.ok(near(yLow, yMid, 5e-4), `dwars over de goot ligt het water ${Math.abs(yLow - yMid) * 1000} mm scheef`);

  // een plas loopt stroomafwaarts nergens omhoog: de uitloop steeds dichter, recht en scheef, en de verdronken uitloop
  const TOLERANCE = 1e-5; // m
  const blocked = [0.6, 0.7, 1].map((block) => [block, sensed({}, block)]);
  for (const [block, { pose, sense, surface }] of blocked) {
    assert.ok(sense.hShown[CELLS - 1] > 1.5 * good.sense.hShown[CELLS - 1] || surface.y[(CELLS - 1) * EDGES] > WALL - 1e-6, `uitloop ${block}: er is niets opgestuwd`);
    assert.ok(climb(pose, surface) <= TOLERANCE, `uitloop ${block}: het water loopt ${(climb(pose, surface) * 1000).toFixed(2)} mm bergop`);
  }
  for (let n = 1; n < blocked.length; n++) { // een stap dichter mag er nooit minder opgestuwd uitzien
    blocked[n][1].surface.y.forEach((y, at) => assert.ok(y >= blocked[n - 1][1].surface.y[at] - 1e-7, `uitloop ${blocked[n][0]}: ondieper dan bij een minder dichte uitloop`));
  }
  for (const pool of [sensed({ roll: 5 }, 0.7), sensed({ roll: -3 }, 0.6), dry, tooFlat, tooMuch]) {
    assert.ok(climb(pool.pose, pool.surface) <= TOLERANCE, `het water loopt ${(climb(pool.pose, pool.surface) * 1000).toFixed(2)} mm bergop`);
  }
  // De goot loopt naar de uitloop toe omhoog: het model rekent dan met een goot die waterpas ligt en zet hem tot de rand
  // vol. Met die diepten zou het water met de rand mee bergop lopen; getekend ligt het waterpas en wordt het naar de
  // uitloop toe ondieper.
  const uphill = sensed({ zUp: -0.04, zDown: 0.09 });
  assert.ok(uphill.pose.pitch < -0.02);
  const model = makeSurface();
  for (let i = 0; i < CELLS; i++) { model.wet[i] = 1; model.y.fill(uphill.sense.h[i], i * EDGES, (i + 1) * EDGES); }
  assert.ok(climb(uphill.pose, model) > 0.01, 'deze stand loopt ook zonder ingrijpen niet bergop, de proef zegt dan niets');
  assert.ok(climb(uphill.pose, uphill.surface) <= TOLERANCE, `het water loopt ${(climb(uphill.pose, uphill.surface) * 1000).toFixed(2)} mm bergop`);
  assert.ok(near(uphill.surface.y[1], WALL, 1e-6) && uphill.surface.y[(CELLS - 1) * EDGES + 1] > 0.01 && uphill.surface.y[(CELLS - 1) * EDGES + 1] < 0.03);
});

test('de tekening weet hoe scheef het water dwars in de goot staat: zoals het model de banen dieper en ondieper maakt', () => {
  assert.equal(sensed().sense.crossSlope, 0);
  for (const roll of [5, -5, 2, 6]) {
    const { sense, field } = sensed({ roll });
    assert.ok(near(sense.crossSlope, Math.tan(roll * RAD), 1e-12));
    // de diepte per baan van het model volgt eruit: de kant met positieve x ligt laag bij een positieve `roll`
    const riffled = field.cells.filter((cell) => cell.pocket > 0);
    const middle = riffled.reduce((sum, cell) => sum + cell.h, 0) / riffled.length;
    field.bands.forEach((band, lane) => {
      const x = ((lane + 0.5) / LANES - 0.5) * G.width;
      assert.ok(near(band.depthFactor, Math.min(WALL, Math.max(0, middle + sense.crossSlope * x)) / middle, 1e-9), `roll ${roll}, baan ${lane}`);
    });
  }
  // het model rekent met hooguit de grootste scheefstand; en ook stilstaand water in een scheve goot ligt waterpas
  const sense = makeSense();
  const session = createSession({ id: 'scheef', loc: 'adelfors', seed: 1 });
  play(session, { type: 'place', site: SITE }, { type: 'setHeights', zUp: 0.005, zDown: -0.03 }, { type: 'setRoll', roll: -4 });
  senseSlow(sense, session, null);
  assert.ok(near(sense.crossSlope, Math.tan(-4 * RAD), 1e-12));
  session.setup.roll = 40;
  senseSlow(sense, session, peekFlow(session));
  assert.ok(near(sense.crossSlope, Math.tan(SLUICE.setup.rollMax * RAD), 1e-12));
});

/** Waar het water dat op tijdstip `born` de goot in kwam nu is, in het midden van de goot (m vanaf de inloop). */
function whereIs(travel, born, edge = 1) {
  for (let r = 1; r < ROW_S.length; r++) {
    const a = travel.born[(r - 1) * EDGES + edge], b = travel.born[r * EDGES + edge];
    if (a >= born && born >= b && a !== b) return ROW_S[r - 1] + ((ROW_S[r] - ROW_S[r - 1]) * (a - born)) / (a - b);
  }
  return born > travel.born[edge] ? 0 : L;
}

test('wat op het water drijft gaat met de stroming mee, even snel als het water, en nooit terug', () => {
  const { sense } = sensed();
  assert.equal(ROW_S[0], 0);
  assert.equal(ROW_S.at(-1), L);
  for (let r = 1; r < ROW_S.length; r++) assert.ok(ROW_S[r] > ROW_S[r - 1]);
  const travel = makeTravel();
  settleTravel(travel, sense);
  for (let n = 0; n < 90; n++) stepTravel(travel, sense, FRAME_STEP);

  // stroomafwaarts is het water ouder, en tussen twee rijen zit de tijd die het water daarover doet
  for (let r = 1; r < ROW_S.length; r++) {
    const older = travel.born[(r - 1) * EDGES + 1] - travel.born[r * EDGES + 1];
    assert.ok(older > 0, `rij ${r}: het water is hier jonger dan stroomopwaarts`);
    if (r > 2 && r < ROW_S.length - 1) {
      const u = sense.u[Math.min(CELLS - 1, Math.floor(ROW_S[r] / CELL))];
      assert.ok(Math.abs(older - (ROW_S[r] - ROW_S[r - 1]) / u) < 0.35 * older, `rij ${r}: ${older} s over ${(ROW_S[r] - ROW_S[r - 1]) / u} s water`);
    }
  }
  // een vlekje op het water legt in een kwart seconde af wat het water aflegt
  const mark = travel.born[20 * EDGES + 1], from = whereIs(travel, mark);
  for (let n = 0; n < 8; n++) stepTravel(travel, sense, FRAME_STEP);
  const moved = whereIs(travel, mark) - from, flows = sense.u[Math.floor(from / CELL)] * 8 * FRAME_STEP;
  assert.ok(moved > 0.7 * flows && moved < 1.3 * flows, `het vlekje ging ${moved} m, het water ${flows} m`);

  // valt de stroming terug (een schep in de inloop), dan gaat het vlekje langzamer verder: nooit terug
  const slow = structuredClone(sense);
  slow.u = sense.u.map((u) => 0.25 * u);
  let at = whereIs(travel, mark);
  for (let n = 0; n < 12; n++) {
    stepTravel(travel, slow, FRAME_STEP);
    const next = whereIs(travel, mark);
    assert.ok(next >= at - 1e-6, `het vlekje ging ${at - next} m terug`);
    at = next;
  }
  const crept = at - (from + moved), creeps = 0.25 * sense.u[Math.floor(at / CELL)] * 12 * FRAME_STEP;
  assert.ok(crept > 0.6 * creeps && crept < 1.4 * creeps, `bij een kwart van de snelheid ging het vlekje ${crept} m, het water ${creeps} m`);
  // staat het water stil, dan staat het vlekje stil
  slow.u.fill(0);
  for (let n = 0; n < 12; n++) stepTravel(travel, slow, FRAME_STEP);
  assert.ok(near(whereIs(travel, mark), at, 1e-6));

  // één grote stap in de tijd is hetzelfde als veel kleine, en in een scheve goot loopt de lage kant voor
  const jump = makeTravel(), small = makeTravel();
  settleTravel(jump, sense);
  settleTravel(small, sense);
  stepTravel(jump, sense, 2.5);
  for (let n = 0; n < 75; n++) stepTravel(small, sense, FRAME_STEP);
  for (let at2 = 0; at2 < jump.born.length; at2++) assert.ok(Math.abs(jump.born[at2] - small.born[at2]) < 0.08, `vertex ${at2}: ${jump.born[at2]} tegen ${small.born[at2]}`);
  const tilted = sensed({ roll: 4 }), skew = makeTravel();
  settleTravel(skew, tilted.sense);
  const last = (ROW_S.length - 1) * EDGES;
  assert.ok(skew.born[last + LANES] > skew.born[last + 1], 'aan de lage kant is het water niet eerder bij de uitloop');
});

/** Bevriest een object met alles wat erin zit: wie er dan nog in schrijft, krijgt een fout. */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value) && !ArrayBuffer.isView(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

test('het water kijkt alleen: een droge goot heeft geen water, een volle wel, en in een vol vak draait niets', () => {
  const scene = new THREE.Scene(), box = new THREE.Group();
  const shared = { uDrop: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 }, uFog: { value: new THREE.Vector2(4, 10) }, uFogColor: { value: new THREE.Color() } };
  const pose = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 };
  const water = makeWater(scene, { shared, box, pose });
  water.setSite(SITE);
  const look = deepFreeze({ pour: 0, submerged: false, fetch: null, lift: null, night: 0, lamp: null });
  const draw = ({ session, sense, pose: lies }, dt = FRAME_STEP) => {
    Object.assign(pose, lies);
    const frozen = deepFreeze(structuredClone(session));
    const before = serialize(frozen);
    water.update(sense, frozen, look, dt);
    assert.deepEqual(serialize(frozen), before);
  };

  // nog geen goot in de beek: alleen de beek
  water.update(null, null, look, FRAME_STEP);
  assert.equal(water.parts.channel.visible, false);
  assert.equal(water.parts.creek.visible, true);
  assert.equal(water.parts.creek.castShadow, false);

  // goed afgesteld: water in de hele goot, dat bij de uitloop de beek in valt en daar schuim maakt
  const good = sensed({ zUp: -0.015, zDown: 0.015 }); // de uitloop boven het beekwater
  draw(good);
  draw(good, 2.5); // een sprong in de tijd
  assert.equal(water.parts.channel.visible, true);
  assert.equal(water.parts.channel.castShadow, false);
  assert.equal(water.parts.fall.visible, true);
  assert.ok(water.uniforms.uFall.value.w > 0.3, 'bij de uitloop is in de beek niets te zien');
  assert.ok(water.uniforms.uFall.value.y > L / 2, 'het water komt niet stroomafwaarts van de uitloop neer');
  assert.deepEqual([water.uniforms.uFallDir.value.x, water.uniforms.uFallDir.value.y], [...FLOW]);
  const depths = water.parts.channel.geometry.attributes.aFlow;
  for (let v = 0; v < depths.count; v++) assert.ok(depths.getX(v) > 0 && depths.getX(v) <= WALL + 1e-6 && depths.getY(v) > 0);
  // het oppervlak zelf ligt nergens boven de wand
  const heights = water.parts.channel.geometry.attributes.position;
  for (let v = 0; v < heights.count; v++) assert.ok(heights.getY(v) <= WALL + 1e-6);
  assert.ok(Array.from(water.uniforms.uEddy.value).slice(1).some((eddy) => eddy > 0.2), 'achter geen enkele riffle draait het water');
  assert.equal(water.parts.spill.visible, false);

  // liggen de vakken vol zand, dan draait er niets meer
  const packed = sensed({ zUp: -0.015, zDown: 0.015 });
  for (const pocket of packed.session.bed.pockets) pocket.light = SLUICE.pockets.capacity;
  const state = newFlowState();
  let field;
  for (let i = 0; i < 120; i++) field = computeFlow(state, packed.session.setup, packed.session.site, { fill: Array(POCKETS).fill(1), outletBlock: 0, scoopBlock: 0 }, 0.1);
  senseSlow(packed.sense, packed.session, field);
  draw(packed);
  assert.ok(water.uniforms.uEddy.value.every((eddy) => eddy < 1e-6), `er draait nog water: ${Array.from(water.uniforms.uEddy.value)}`);

  // te veel water: het loopt over de wand, en aan de lage kant van een scheve goot het meest
  draw(sensed({ zUp: -0.05, zDown: -0.03, divert: 1, roll: 3 }));
  assert.equal(water.parts.spill.visible, true);
  const spill = water.parts.spill.geometry.attributes.aSheet; // x, y: de plek in het vlies; z: hoe dik het is
  let lowSide = 0, highSide = 0;
  for (let v = 0; v < spill.count; v++) { if (v < spill.count / 2) highSide += spill.getZ(v); else lowSide += spill.getZ(v); }
  assert.ok(lowSide > highSide && lowSide > 0, `over de lage wand loopt ${lowSide}, over de hoge ${highSide}`);

  // droog: geen water in de goot, niets dat valt, niets in de beek
  draw(sensed({ zUp: 0.02, zDown: 0.02 }));
  assert.equal(water.parts.channel.visible, false);
  assert.equal(water.parts.fall.visible, false);
  assert.equal(water.parts.spill.visible, false);
  assert.equal(water.uniforms.uFall.value.w, 0);
  // droog met een verdronken uitloop: daar staat een plas, maar er valt niets en er stroomt niets
  draw(sensed({ zUp: 0.005, zDown: -0.03 }));
  assert.equal(water.parts.channel.visible, true);
  assert.equal(water.parts.fall.visible, false);
  assert.equal(water.uniforms.uFall.value.w, 0);
  for (let v = 0; v < depths.count; v++) assert.equal(depths.getY(v), 0, 'stilstaand water heeft geen snelheid');

  water.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(box.children.length, 0);
});

test('achter een steen die boven water uitkomt ligt het kielzog stroomafwaarts, en het loopt uit elkaar', () => {
  const side = [0];
  const at = (along, across, r = 0.1) => wakeOf(0.3 + across * FLOW[1] + along * FLOW[0], -0.2 + along * FLOW[1] - across * FLOW[0], 0.3, -0.2, r, side);
  // stroomafwaarts van de steen is er een kielzog, dat wegebt; stroomopwaarts alleen vlak voor de steen
  assert.ok(at(0.15, 0) > 0.4 && at(0.3, 0) > 0.05 && at(0.3, 0) < at(0.15, 0), 'achter de steen ligt geen kielzog dat wegebt');
  assert.equal(at(0.6, 0), 0, 'een halve meter verder is er nog kielzog');
  assert.equal(at(-0.2, 0), 0, 'het kielzog ligt ook stroomopwaarts');
  assert.ok(at(-0.1, 0) < at(0.1, 0));
  // de randen: dwars gemeten -1 en 1, en verder van de steen liggen ze verder uit elkaar
  at(0.05, 0.1);
  const near = side[0];
  at(0.3, 0.1);
  assert.ok(near > 0.7 && near < 1.2 && side[0] > 0 && side[0] < near, `de rand ligt dichtbij op ${near} en verderop op ${side[0]}`);
  at(0.1, -0.1);
  assert.ok(side[0] < 0, 'de andere kant van het kielzog heeft niet het andere teken');
  assert.equal(at(0.1, 0.4), 0, 'ver opzij is er nog kielzog');
  // een grotere steen heeft een langer kielzog
  assert.ok(at(0.5, 0, 0.2) > 0 && at(0.5, 0, 0.05) === 0);
});
