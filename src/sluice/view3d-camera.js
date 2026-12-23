// Waar de camera van de 3D-tekening staat: per fase een stand, passend gemaakt op de vorm van het beeld, en de zachte
// beweging ertussen. Alleen rekenwerk: three.js komt hier niet aan te pas.
import { SLUICE } from './config.js';

const G = SLUICE.geometry;
const C = SLUICE.view3d.camera;
const BANK = SLUICE.view3d.bank;
const RAD = Math.PI / 180;
const NEAREST = 0.3, FARTHEST = 20; // m: tussen deze afstanden zoekt de camera zijn plek
const CARRIED = 0.22; // m: zoveel hoger dan op de oever hangt de goot bij het tillen
const CORNERS = [[0, G.inletWidth], [G.inletTaper, G.width], [G.length, G.width]]; // [m vanaf de inloop, breedte]
const YAW_STEP = 6; // graden: in zulke stappen maakt de camera ruimte voor een goot die verschuift

/**
 * De ruimte waarin de goot in de beek ligt, voor de camera: tussen welke hoogten de bodem bij de inloop en bij de
 * uitloop ligt (m; het beekwater bij de inloop staat op 0) en hoe ver hij hooguit verschoven is (graden). Dit is waar
 * een gewoon afgestelde goot op elke werkplek binnen valt; de camera staat daardoor overal hetzelfde.
 */
export const USUAL = Object.freeze({ inLo: -0.035, inHi: 0.03, outLo: -0.16, outHi: -0.05, yaw: 0 });

/** Welke stand bij deze fase hoort. */
export const presetOf = (phase) => C.phases[phase] ?? C.phases.idle;

/** De waarde bij `aspect` uit een lijst [[verhouding, waarde], …], met rechte stukken ertussen. */
function along(steps, aspect) {
  if (aspect <= steps[0][0]) return steps[0][1];
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1][0], b = steps[i][0];
    if (aspect <= b) return steps[i - 1][1] + ((steps[i][1] - steps[i - 1][1]) * (aspect - a)) / (b - a);
  }
  return steps[steps.length - 1][1];
}

// werkruimte: de punten die in beeld moeten staan, de assen van de camera, waar hij naar kijkt en wat hij dan ziet
const points = Array.from({ length: 2 + 4 * CORNERS.length * 4 }, () => [0, 0, 0]);
const dir = [0, 0, 0], right = [0, 0, 0], up = [0, 0, 0], spot = [0, 0, 0];
const seen = { fill: 0, wide: 0, high: 0 };

/**
 * Vult `points`: eerst het midden van inloop en uitloop, dan de hoeken van de goot, vier keer: laag en hoog, recht in
 * de stroming en zo ver verschoven als `room.yaw` zegt (hij draait om zijn midden, de uitloop naar positieve x).
 */
function subject(cx, cz, room) {
  points[0][0] = points[1][0] = cx;
  points[0][1] = (room.inLo + room.inHi) / 2;
  points[1][1] = (room.outLo + room.outHi) / 2;
  points[0][2] = cz - G.length / 2;
  points[1][2] = cz + G.length / 2;
  let n = 2;
  for (let lie = 0; lie < 4; lie++) {
    const turned = lie % 2, high = lie > 1;
    const cos = Math.cos(turned * room.yaw * RAD), sin = Math.sin(turned * room.yaw * RAD);
    for (let c = 0; c < CORNERS.length; c++) {
      const share = CORNERS[c][0] / G.length;
      const floor = (high ? room.inHi : room.inLo) * (1 - share) + (high ? room.outHi : room.outLo) * share;
      for (let k = 0; k < 4; k++, n++) {
        const x = ((k < 2 ? -1 : 1) * CORNERS[c][1]) / 2, z = CORNERS[c][0] - G.length / 2;
        points[n][0] = cx + x * cos + z * sin;
        points[n][1] = floor + (k % 2) * G.wall;
        points[n][2] = cz + z * cos - x * sin;
      }
    }
  }
}

/** Zet de camera op afstand `d`, schuift het doel tot de goot op zijn plek in beeld staat en meet wat hij dan beslaat. */
function measure(d, f, aspect, lift) {
  spot[0] = points[0][0]; spot[1] = (points[0][1] + points[1][1]) / 2; spot[2] = (points[0][2] + points[1][2]) / 2;
  for (let round = 0; ; round++) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, inX = 0, inY = 0, outX = 0, outY = 0;
    for (let i = 0; i < points.length; i++) {
      const rx = points[i][0] - spot[0] - dir[0] * d, ry = points[i][1] - spot[1] - dir[1] * d, rz = points[i][2] - spot[2] - dir[2] * d;
      const depth = Math.max(1e-3, -(rx * dir[0] + ry * dir[1] + rz * dir[2]));
      const x = ((rx * right[0] + ry * right[1] + rz * right[2]) * f) / aspect / depth;
      const y = ((rx * up[0] + ry * up[1] + rz * up[2]) * f) / depth;
      if (i === 0) { inX = x; inY = y; } else if (i === 1) { outX = x; outY = y; }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (round === 4) {
      seen.fill = Math.max(Math.abs(outX - inX), Math.abs(outY - inY)) / 2;
      seen.wide = (maxX - minX) / 2;
      seen.high = (maxY - minY) / 2 + 2 * Math.abs(lift);
      return;
    }
    const sx = (((minX + maxX) / 2) * aspect * d) / f, sy = (((minY + maxY) / 2 - 2 * lift) * d) / f;
    for (let k = 0; k < 3; k++) spot[k] += right[k] * sx + up[k] * sy;
  }
}

// de goot op de oever: die loopt met de beek mee af, dus de kant van de inloop ligt wat hoger; bij het tillen hangt hij erboven
const ON_BANK = Object.freeze({ inLo: 0.09, inHi: 0.14 + CARRIED, outLo: -0.02, outHi: 0.05 + CARRIED, yaw: 0 });

/**
 * De stand van de camera voor een beeld met deze verhouding (breedte gedeeld door hoogte) in deze fase:
 * { position: [x, y, z], target: [x, y, z], fov } met `fov` in graden over de hoogte van het beeld, zoals een gewone
 * perspectiefcamera hem wil. De goot staat zo groot in beeld als de stand vraagt, of kleiner als hij anders niet past.
 * Geef `out` mee om een bestaand antwoord opnieuw te vullen, en `room` (zie `USUAL`) als de goot in de beek hoger,
 * lager of schever ligt dan gewoonlijk: de camera gaat dan zo ver achteruit dat hij er helemaal op staat.
 */
export function framing(aspect, phase, out = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 }, room = USUAL) {
  const name = presetOf(phase);
  const preset = C.presets[name];
  if (name === 'bucket') subject(BANK.x, BANK.z, ON_BANK); else subject(0, 0, room);
  const elevation = preset.elevation * RAD, turn = along(preset.turn, aspect) * RAD;
  // van het doel naar de camera; daaruit volgen rechts en boven in het beeld
  dir[0] = -Math.sin(turn) * Math.cos(elevation); dir[1] = Math.sin(elevation); dir[2] = Math.cos(turn) * Math.cos(elevation);
  right[0] = Math.cos(turn); right[1] = 0; right[2] = Math.sin(turn);
  up[0] = Math.sin(turn) * Math.sin(elevation); up[1] = Math.cos(elevation); up[2] = -Math.cos(turn) * Math.sin(elevation);
  // de openingshoek geldt voor de langste kant van het beeld
  const half = Math.tan((C.fov * RAD) / 2) / Math.max(1, aspect);
  const f = 1 / half;
  const free = 1 - 2 * C.margin;
  // de kleinste afstand waarop de goot niet groter is dan gevraagd en nog helemaal in beeld staat
  let lo = NEAREST, hi = FARTHEST;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    measure(mid, f, aspect, preset.lift);
    if (seen.fill <= preset.fill && seen.wide <= free && seen.high <= free) hi = mid; else lo = mid;
  }
  measure(hi, f, aspect, preset.lift);
  for (let k = 0; k < 3; k++) {
    out.target[k] = spot[k];
    out.position[k] = spot[k] + dir[k] * hi;
  }
  out.fov = (2 * Math.atan(half)) / RAD;
  return out;
}

/**
 * Houdt een camera op zijn stand en laat hem zacht naar een andere gaan. `camera` is een perspectiefcamera van three.js.
 *   aim(aspect, phase, snap, inlet, outlet, yaw)
 *       de stand voor dit beeld en deze fase; met `snap` staat hij er meteen. `inlet` en `outlet` zijn de hoogten van
 *       de bodem van de goot aan zijn twee kanten (m; beekwater bij de inloop = 0), `yaw` hoe ver hij verschoven is.
 *       Komt de goot buiten wat er in beeld staat, dan maakt de camera ruimte; terug gaat hij pas bij een andere stand,
 *       zodat het beeld stil blijft staan terwijl je afstelt.
 *   update(dt)  één beeld verder
 */
export function makeCameraRig(camera) {
  const now = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
  const goal = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
  const room = { ...USUAL };
  let knownPreset = '', knownAspect = 0; // waarvoor `goal` is uitgerekend
  let placed = false;
  let moving = false;

  function place() {
    camera.position.set(now.position[0], now.position[1], now.position[2]);
    camera.lookAt(now.target[0], now.target[1], now.target[2]);
    camera.fov = now.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** Maakt de ruimte groter als de goot erbuiten komt. Geeft of er iets veranderd is. */
  function grow(inlet, outlet, yaw) {
    const turned = Math.ceil(Math.abs(yaw) / YAW_STEP - 1e-9) * YAW_STEP;
    if (inlet >= room.inLo && inlet <= room.inHi && outlet >= room.outLo && outlet <= room.outHi && turned <= room.yaw) return false;
    room.inLo = Math.min(room.inLo, inlet); room.inHi = Math.max(room.inHi, inlet);
    room.outLo = Math.min(room.outLo, outlet); room.outHi = Math.max(room.outHi, outlet);
    room.yaw = Math.max(room.yaw, turned);
    return true;
  }

  return {
    aim(aspect, phase, snap = false, inlet = USUAL.inLo, outlet = USUAL.outLo, yaw = 0) {
      const preset = presetOf(phase);
      const other = preset !== knownPreset || aspect !== knownAspect || snap;
      if (preset !== knownPreset || snap) Object.assign(room, USUAL); // een andere stand of een nieuw begin: weer zo dichtbij als kan
      const grown = preset !== 'bucket' && grow(inlet, outlet, yaw);
      if (other || grown) {
        knownPreset = preset;
        knownAspect = aspect;
        framing(aspect, phase, goal, room);
        moving = true;
      }
      if (snap || !placed) {
        placed = true;
        for (let k = 0; k < 3; k++) { now.position[k] = goal.position[k]; now.target[k] = goal.target[k]; }
        now.fov = goal.fov;
        moving = false;
        place();
      }
    },
    update(dt) {
      if (!moving) return;
      const ease = 1 - Math.exp(-C.ease * dt);
      let left = Math.abs(goal.fov - now.fov);
      for (let k = 0; k < 3; k++) {
        now.position[k] += (goal.position[k] - now.position[k]) * ease;
        now.target[k] += (goal.target[k] - now.target[k]) * ease;
        left = Math.max(left, Math.abs(goal.position[k] - now.position[k]), Math.abs(goal.target[k] - now.target[k]));
      }
      now.fov += (goal.fov - now.fov) * ease;
      if (left < 1e-4) moving = false;
      place();
    },
  };
}
