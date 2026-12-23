// Tests voor de 3D-tekening van de goudwasgoot. Tekenen kan Node niet (er is geen WebGL), dus hier staat wat zonder
// scherm na te rekenen is: hoe de goot ligt, hoe hoog de stenen eronder zijn, hoe de beek loopt en waar de camera staat.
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
const { creekLevel, bedLevel, supportHeights, bankPose } = await import('../src/sluice/view3d-stream.js');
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
