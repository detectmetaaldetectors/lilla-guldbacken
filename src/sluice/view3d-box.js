// De goudwasgoot zelf in 3D, op ware grootte uit SLUICE.geometry: de bak van geborsteld aluminium met zijn brede
// inloop en omgerolde rand, de ribbelmat, de vangmat, het gaas en het rek met de riffles. En hoe hij ligt: `boxPose`.
// Eenheid: meters. In de goot zelf loopt z van de inloop (-lengte/2) naar de uitloop, x in de breedte, y omhoog vanaf
// de bodem. Rek, gaas en vangmat zijn losse onderdelen: bij het opruimen gaan ze eruit.
import * as THREE from 'three';
import { SLUICE } from './config.js';
import { canvasTex, rng } from '../three-kit.js';

const G = SLUICE.geometry;
const L = G.length;
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** Maten die het rekenmodel niet kent. Het plaatwerk is iets dikker getekend dan het is: anders zie je het niet. */
export const BOX = {
  floor: 0.003, // dikte van de bodemplaat
  sheet: 0.003, // dikte van de wanden
  lip: 0.0055, // straal van de omgerolde rand
  rubber: 0.004, // dikte van de ribbelmat in de inloop
  mat: 0.005, // dikte van de vangmat
  mesh: 0.0072, // zo hoog ligt het gaas boven de bodem
  rack: 0.0078, // en daar staat het rek op
};
const Z0 = -L / 2, Z1 = L / 2, ZT = Z0 + G.inletTaper;
const HALF0 = G.inletWidth / 2, HALF1 = G.width / 2;
const [RIFFLES_FROM, RIFFLES_TO] = G.zones.riffles;
const UV_PER_M = 4; // het geborstelde vel herhaalt zich elke 25 cm
const MESH_LONG = 0.022, MESH_SHORT = 0.0095; // m: een ruit van het strekmetaal, dwars en in de lengte
const RUBBER_RIB = 0.0075, MAT_TILE = 0.064; // m: een ribbel van de inloopmat; een tegel van de vangmat (16 ribbels)
const CLIPS_AT = [RIFFLES_FROM + 0.5 * G.riffleSpacing, RIFFLES_TO - 0.5 * G.riffleSpacing]; // m vanaf de inloop

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
/** Halve breedte van de goot binnen de wanden op plek s (m vanaf de inloop). */
export const halfWidthAt = (s) => HALF0 + (HALF1 - HALF0) * clamp(s / G.inletTaper, 0, 1);

// ---------- Hoe de goot ligt ----------

/**
 * De stand van de goot in de beek: { x, y, z } van het midden van zijn bodem en drie hoeken in radialen. `pitch`: de
 * uitloop omlaag; `roll`: de kant met positieve x omlaag, zoals in het rekenmodel; `yaw`: de uitloop naar positieve x.
 * De twee kanten liggen precies zo hoog boven hun eigen beekwater als `zUp` en `zDown` zeggen; het water bij de
 * uitloop staat `site.drop` lager dan bij de inloop. De helling volgt daaruit en is dus niet afgekapt zoals het
 * rekenmodel dat voor zijn stroming doet.
 */
export function boxPose(setup, site, out = {}) {
  out.x = 0;
  out.y = (setup.zUp + setup.zDown - site.drop) / 2;
  out.z = 0;
  out.pitch = Math.asin(clamp((setup.zUp - setup.zDown + site.drop) / L, -1, 1));
  out.roll = setup.roll * RAD;
  out.yaw = setup.yaw * RAD;
  return out;
}

/** Waar een punt van de goot in de beek ligt: `s` m vanaf de inloop, `x` uit het midden, `h` boven de bodem. */
export function boxPoint(pose, s, x, h, out = [0, 0, 0]) {
  const z = s - L / 2;
  // eerst kantelen (om de lengte), dan hellen (om de breedte), dan draaien (om de hoogte)
  const cr = Math.cos(pose.roll), sr = Math.sin(pose.roll);
  const x1 = x * cr + h * sr, y1 = h * cr - x * sr;
  const cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch);
  const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;
  const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw);
  out[0] = pose.x + x1 * cy + z2 * sy;
  out[1] = pose.y + y2;
  out[2] = pose.z + z2 * cy - x1 * sy;
  return out;
}

/** Legt een voorwerp van three.js in deze stand. */
export function applyPose(object, pose) {
  object.position.set(pose.x, pose.y, pose.z);
  object.rotation.set(pose.pitch, pose.yaw, -pose.roll, 'YXZ');
}

// ---------- Vlakken tot één vorm ----------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const at = (origin, side, up, u, v) => [origin[0] + side[0] * u + up[0] * v, origin[1] + side[1] * u + up[1] * v, origin[2] + side[2] * u + up[2] * v];

/** Waar een punt op het geborstelde vel ligt: de strepen lopen altijd in de lengte van de goot. */
function brushedUv(p, n) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  if (az > ax && az > ay) return [p[0] * UV_PER_M, p[1] * UV_PER_M];
  return [p[2] * UV_PER_M, (ay >= ax ? p[0] : p[1]) * UV_PER_M];
}

/** Verzamelt vlakken en maakt er één geometrie van. */
function mesher(uvOf = brushedUv) {
  const position = [], normal = [], uv = [], index = [];
  const vertex = (p, n, flat) => {
    const [u, v] = uvOf(p, flat);
    position.push(p[0], p[1], p[2]);
    normal.push(n[0], n[1], n[2]);
    uv.push(u, v);
    return position.length / 3 - 1;
  };
  const api = {
    /**
     * Een vierhoek (of een driehoek: twee dezelfde hoeken na elkaar) met zijn zichtbare kant naar `facing`.
     * `normals` geeft elk hoekpunt een eigen normaal, voor iets ronds.
     */
    quad(a, b, c, d, facing, normals) {
      let n = cross(sub(b, a), sub(c, a));
      if (Math.hypot(n[0], n[1], n[2]) < 1e-12) n = cross(sub(c, a), sub(d, a));
      n = unit(n);
      const flip = dot(n, facing) < 0;
      if (flip) n = [-n[0], -n[1], -n[2]];
      const i = [a, b, c, d].map((p, k) => vertex(p, normals ? normals[k] : n, n));
      if (flip) index.push(i[0], i[2], i[1], i[0], i[3], i[2]); else index.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    },
    /** Een balk langs de assen, van hoek tot hoek. */
    slab(x0, y0, z0, x1, y1, z1) {
      const c = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
      api.quad(c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1), [0, 1, 0]);
      api.quad(c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), [0, -1, 0]);
      api.quad(c(0, 0, 0), c(0, 1, 0), c(0, 1, 1), c(0, 0, 1), [x0 < x1 ? -1 : 1, 0, 0]);
      api.quad(c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1), [x0 < x1 ? 1 : -1, 0, 0]);
      api.quad(c(0, 0, 0), c(1, 0, 0), c(1, 1, 0), c(0, 1, 0), [0, 0, z0 < z1 ? -1 : 1]);
      api.quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1), [0, 0, z0 < z1 ? 1 : -1]);
    },
    /**
     * Trekt een gesloten doorsnede van `from` naar `to`. De punten [u, v] liggen in het vlak van `side` en `up`.
     * `round`: vloeiende normalen, voor een buis. `caps`: de twee uiteinden dicht (alleen bij een bolle doorsnede).
     */
    extrude(profile, from, to, side, up, { round = false, caps = true } = {}) {
      const along = unit(sub(to, from));
      const cu = profile.reduce((sum, p) => sum + p[0], 0) / profile.length, cv = profile.reduce((sum, p) => sum + p[1], 0) / profile.length;
      const centre = at(from, side, up, cu, cv);
      const out = (p) => unit(sub(at(from, side, up, p[0], p[1]), centre));
      for (let k = 0; k < profile.length; k++) {
        const p = profile[k], q = profile[(k + 1) % profile.length];
        // naar buiten: haaks op de rand van de doorsnede. De punten lopen tegen de klok in (u naar rechts, v omhoog).
        const facing = unit(at([0, 0, 0], side, up, q[1] - p[1], p[0] - q[0]));
        api.quad(at(from, side, up, p[0], p[1]), at(from, side, up, q[0], q[1]), at(to, side, up, q[0], q[1]), at(to, side, up, p[0], p[1]), facing,
          round ? [out(p), out(q), out(q), out(p)] : undefined);
      }
      if (!caps) return;
      for (const [origin, facing] of [[from, [-along[0], -along[1], -along[2]]], [to, along]]) {
        const middle = at(origin, side, up, cu, cv);
        for (let k = 0; k < profile.length; k++) {
          const p = profile[k], q = profile[(k + 1) % profile.length];
          api.quad(middle, at(origin, side, up, p[0], p[1]), at(origin, side, up, q[0], q[1]), middle, facing);
        }
      }
    },
    /** Een bolletje dat half uit een vlak steekt: een klinknagel. */
    dome(centre, facing, r) {
      const n = unit(facing);
      const side = unit(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(n, side);
      const ring = (lift, wide) => Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * TAU;
        const normalHere = unit([side[0] * Math.cos(a) * wide + up[0] * Math.sin(a) * wide + n[0] * lift, side[1] * Math.cos(a) * wide + up[1] * Math.sin(a) * wide + n[1] * lift, side[2] * Math.cos(a) * wide + up[2] * Math.sin(a) * wide + n[2] * lift]);
        return [[centre[0] + normalHere[0] * r, centre[1] + normalHere[1] * r, centre[2] + normalHere[2] * r], normalHere];
      });
      const low = ring(0.05, 1), mid = ring(0.7, 0.72);
      const top = [[centre[0] + n[0] * r, centre[1] + n[1] * r, centre[2] + n[2] * r], n];
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6;
        api.quad(low[k][0], low[j][0], mid[j][0], mid[k][0], mid[k][1], [low[k][1], low[j][1], mid[j][1], mid[k][1]]);
        api.quad(mid[k][0], mid[j][0], top[0], top[0], top[1], [mid[k][1], mid[j][1], top[1], top[1]]);
      }
    },
    build() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(index);
      return geometry;
    },
  };
  return api;
}

/** Een rondje van `n` punten met straal r om (u, v): de doorsnede van een buis. */
const circle = (u, v, r, n = 8) => Array.from({ length: n }, (_, k) => [u + Math.cos((k / n) * TAU) * r, v + Math.sin((k / n) * TAU) * r]);

// ---------- De onderdelen ----------

/** De bak: bodem, wanden met omgerolde rand, de randen bij inloop en uitloop, en de klinknagels. */
function bodyGeometry() {
  const m = mesher();
  const t = BOX.sheet, H = G.wall, down = -BOX.floor;
  const out0 = HALF0 + t, out1 = HALF1 + t;
  // de bodem: het toelopende stuk en het rechte stuk, met de dikte zichtbaar aan de twee open kanten
  for (const y of [0, down]) {
    const facing = [0, y === 0 ? 1 : -1, 0];
    m.quad([-out0, y, Z0], [out0, y, Z0], [out1, y, ZT], [-out1, y, ZT], facing);
    m.quad([-out1, y, ZT], [out1, y, ZT], [out1, y, Z1], [-out1, y, Z1], facing);
  }
  m.quad([-out0, down, Z0], [out0, down, Z0], [out0, 0, Z0], [-out0, 0, Z0], [0, 0, -1]);
  m.quad([-out1, down, Z1], [out1, down, Z1], [out1, 0, Z1], [-out1, 0, Z1], [0, 0, 1]);
  // een omgezette rand onder de open kanten: daar vangt de plaat het licht
  m.extrude(circle(0, 0, 0.003, 6), [-out0, down + 0.001, Z0 + 0.002], [out0, down + 0.001, Z0 + 0.002], [0, 0, 1], [0, 1, 0], { round: true });
  m.extrude(circle(0, 0, 0.003, 6), [-out1, down + 0.001, Z1 - 0.002], [out1, down + 0.001, Z1 - 0.002], [0, 0, 1], [0, 1, 0], { round: true });

  for (const side of [-1, 1]) {
    // de wand in twee stukken: schuin langs de inloop, dan recht
    const parts = [[[side * HALF0, Z0], [side * HALF1, ZT + 0.0015]], [[side * HALF1, ZT], [side * HALF1, Z1]]];
    for (const [[xa, za], [xb, zb]] of parts) {
      const along = unit([xb - xa, 0, zb - za]);
      const outward = [side * along[2], 0, -side * along[0]];
      const from = [xa, 0, za], to = [xb, 0, zb];
      m.extrude([[0, down], [t, down], [t, H], [0, H]], from, to, outward, [0, 1, 0]);
      // de omgerolde rand, iets naar buiten
      m.extrude(circle(t / 2 + 0.002, H + 0.0005, BOX.lip), sub(from, [along[0] * 0.002, 0, along[2] * 0.002]), at(to, along, [0, 1, 0], 0.002, 0), outward, [0, 1, 0], { round: true });
    }
    // klinknagels: langs de onderkant van de wand, op de naad met de inloop en langs de inloop zelf
    const face = [side, 0, 0];
    for (let z = ZT + 0.05; z < Z1 - 0.02; z += 0.094) m.dome([side * out1, 0.009, z], face, 0.0034);
    for (const y of [0.013, 0.026, 0.039]) m.dome([side * out1, y, ZT + 0.014], face, 0.0034);
    const slant = unit([side * (HALF1 - HALF0), 0, G.inletTaper]);
    const flareOut = [side * slant[2], 0, -side * slant[0]];
    for (const share of [0.2, 0.55, 0.88]) {
      const x = side * (HALF0 + (HALF1 - HALF0) * share), z = Z0 + G.inletTaper * share;
      m.dome([x + flareOut[0] * t, 0.009, z + flareOut[2] * t], flareOut, 0.0034);
    }
  }
  return m.build();
}

/** De vier klemmen die het rek op zijn plek houden: een lip over de rand, een pootje op de lat en een vleugelmoer. */
function clipsGeometry() {
  const m = mesher();
  const H = G.wall, top = H + BOX.lip + 0.0005;
  for (const s of CLIPS_AT) {
    const z = Z0 + s;
    for (const side of [-1, 1]) {
      const inner = side * (HALF1 - 0.013), outer = side * (HALF1 + BOX.sheet + 0.005);
      m.slab(inner, top, z - 0.007, outer, top + 0.0025, z + 0.007);
      m.slab(inner, BOX.rack + 0.0145, z - 0.005, side * (HALF1 - 0.0095), top, z + 0.005);
      // de vleugelmoer
      const nut = side * (HALF1 + 0.0015);
      m.extrude(circle(0, 0, 0.0042, 8), [nut, top + 0.0025, z], [nut, top + 0.008, z], [1, 0, 0], [0, 0, 1], { round: true });
      m.slab(nut - 0.0012, top + 0.005, z - 0.009, nut + 0.0012, top + 0.011, z + 0.009);
    }
  }
  return m.build();
}

/** De ribbelmat in de brede inloop. De ribbels staan dwars op de stroming: één per `RUBBER_RIB`. */
function rubberGeometry() {
  const m = mesher((p) => [p[0] / 0.05, (p[2] - Z0) / RUBBER_RIB]);
  const from = 0.004, to = G.inletTaper - 0.002, y = BOX.rubber;
  const a = halfWidthAt(from) - 0.0015, b = halfWidthAt(to) - 0.0015;
  m.quad([-a, y, Z0 + from], [a, y, Z0 + from], [b, y, Z0 + to], [-b, y, Z0 + to], [0, 1, 0]);
  m.quad([-a, 0, Z0 + from], [a, 0, Z0 + from], [a, y, Z0 + from], [-a, y, Z0 + from], [0, 0, -1]);
  m.quad([-b, 0, Z0 + to], [b, 0, Z0 + to], [b, y, Z0 + to], [-b, y, Z0 + to], [0, 0, 1]);
  return m.build();
}

/** De vangmat onder de riffles: een dunne donkergroene mat met fijne ribbels. */
function matGeometry() {
  const m = mesher((p) => [p[0] / MAT_TILE, (p[2] - Z0) / MAT_TILE]);
  m.slab(-(HALF1 - 0.0015), 0, Z0 + RIFFLES_FROM + 0.002, HALF1 - 0.0015, BOX.mat, Z0 + RIFFLES_TO - 0.002);
  return m.build();
}

/** Het gaas: één vlak met de ruiten van strekmetaal erop, open tussen de draden. */
function meshGeometry() {
  const m = mesher((p) => [p[0] / MESH_LONG, (p[2] - Z0) / MESH_SHORT]);
  const half = HALF1 - 0.002;
  m.quad([-half, BOX.mesh, Z0 + RIFFLES_FROM + 0.003], [half, BOX.mesh, Z0 + RIFFLES_FROM + 0.003], [half, BOX.mesh, Z0 + RIFFLES_TO - 0.003], [-half, BOX.mesh, Z0 + RIFFLES_TO - 0.003], [0, 1, 0]);
  return m.build();
}

/**
 * Het rek: de riffles op hun plek uit het rekenmodel, elk een staande strip die stroomafwaarts leunt met een lipje
 * erop, en twee latten langs de wanden die ze bij elkaar houden.
 */
function rackGeometry() {
  const m = mesher();
  const base = BOX.rack, high = G.riffleHeight;
  const half = HALF1 - 0.0065;
  // de doorsnede van een riffle: u = stroomafwaarts, v = omhoog
  const profile = [[0, 0], [0.003, 0], [0.0052, high * 0.8], [0.0135, high * 0.7], [0.0135, high * 0.9], [0.0038, high], [0.002, high]];
  for (let k = 0; k <= G.riffleCount; k++) {
    const z = Z0 + RIFFLES_FROM + k * G.riffleSpacing - 0.002;
    m.extrude(profile, [-half, base, z], [half, base, z], [0, 0, 1], [0, 1, 0], { caps: false });
  }
  for (const side of [-1, 1]) {
    m.slab(side * (HALF1 - 0.0065), base, Z0 + RIFFLES_FROM - 0.008, side * (HALF1 - 0.0025), base + high + 0.002, Z0 + RIFFLES_TO + 0.012);
  }
  return m.build();
}

// ---------- Getekende oppervlakken ----------

/** Geborsteld aluminium: fijne strepen in de lengte, een paar krassen en doffe plekken. Eén vel voor kleur, één voor glans. */
function brushedTextures() {
  const paint = (seed, base, light, dark, blot) => canvasTex(256, (c, S) => {
    const R = rng(seed);
    c.fillStyle = base; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2400; i++) {
      const x = R() * S, y = R() * S, w = 16 + R() * R() * 180;
      c.fillStyle = `rgba(${R() < 0.5 ? light : dark},${0.03 + R() * 0.08})`;
      c.fillRect(x, y, w, 1);
      if (x + w > S) c.fillRect(x - S, y, w, 1);
    }
    for (let i = 0; i < 14; i++) { // doffe plekken van water en van stenen die erlangs schuurden
      const x = R() * S, y = R() * S, r = 14 + R() * 40;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${blot},0.16)`); g.addColorStop(1, `rgba(${blot},0)`);
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.lineWidth = 0.8;
    for (let i = 0; i < 26; i++) { // krassen, bijna in de lengte
      const x = R() * S, y = R() * S, len = 20 + R() * 90;
      c.strokeStyle = `rgba(${R() < 0.6 ? light : dark},${0.12 + R() * 0.2})`;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y + (R() - 0.5) * 14); c.stroke();
    }
  }, seed === 71);
  return { tone: paint(71, '#eef0f1', '255,255,255', '70,82,92', '90,100,104'), rough: paint(72, '#b9b9b9', '255,255,255', '60,60,60', '250,250,250') };
}

/** Dwarse ribbels, voor de mat in de inloop (één ribbel per vel) en de vangmat (zestien, met wat vezel). */
function ribTexture(ribs, low, high, speckle) {
  return canvasTex(128, (c, S) => {
    const R = rng(40 + ribs);
    const step = S / ribs;
    for (let k = 0; k < ribs; k++) {
      const g = c.createLinearGradient(0, k * step, 0, (k + 1) * step);
      g.addColorStop(0, low); g.addColorStop(0.45, high); g.addColorStop(0.62, high); g.addColorStop(1, low);
      c.fillStyle = g; c.fillRect(0, k * step, S, step + 1);
    }
    for (let i = 0; i < speckle; i++) { c.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '160,190,150'},${R() * 0.16})`; c.fillRect(R() * S, R() * S, 1 + R() * 3, 1); }
  });
}

/** Strekmetaal: één ruit per vel, met de hoeken op het midden van de randen. Tussen de draden is het vel doorzichtig. */
function meshTexture() {
  const tex = canvasTex(128, (c, S) => {
    c.clearRect(0, 0, S, S);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const diamond = () => { c.beginPath(); c.moveTo(0, S / 2); c.lineTo(S / 2, 0); c.lineTo(S, S / 2); c.lineTo(S / 2, S); c.closePath(); c.stroke(); };
    c.save();
    c.translate(0, 3); c.strokeStyle = '#3d4648'; c.lineWidth = 19; diamond(); // de schaduwkant van de draad
    c.restore();
    c.strokeStyle = '#8f9a9c'; c.lineWidth = 17; diamond();
    c.save();
    c.translate(0, -3); c.strokeStyle = '#d9e0e0'; c.lineWidth = 5; diamond(); // de kant die het licht vangt
    c.restore();
  });
  tex.premultiplyAlpha = false;
  return tex;
}

/**
 * Bouwt de goot. Geeft { group, parts: { body, clips, rubber, mat, mesh, rack }, textures }: zet `group` in de scene
 * en leg hem met `applyPose`. `textures` zijn alle getekende vellen, voor wie opruimt.
 */
export function buildBox() {
  const brushed = brushedTextures();
  // geborsteld: de glans is uitgerekt dwars op de strepen
  const alu = new THREE.MeshPhysicalMaterial({ color: 0xaab1b6, metalness: 0.82, roughness: 0.5, map: brushed.tone, roughnessMap: brushed.rough, anisotropy: 0.75, anisotropyRotation: Math.PI / 2 });
  const rubberTex = ribTexture(1, '#161a18', '#3a423d', 0);
  rubberTex.anisotropy = 8;
  const rubber = new THREE.MeshStandardMaterial({ color: 0xffffff, map: rubberTex, bumpMap: rubberTex, bumpScale: 1.2, roughness: 0.72, metalness: 0 });
  const matTex = ribTexture(16, '#16281f', '#2c4f3c', 900);
  matTex.anisotropy = 8;
  const matMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: matTex, bumpMap: matTex, bumpScale: 0.8, roughness: 0.95, metalness: 0 });
  const meshTex = meshTexture();
  meshTex.anisotropy = 8;
  const meshMat = new THREE.MeshStandardMaterial({ color: 0xdfe5e6, map: meshTex, metalness: 0.5, roughness: 0.55, side: THREE.DoubleSide, alphaToCoverage: true });

  const group = new THREE.Group();
  const part = (geometry, material, casts) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const parts = {
    body: part(bodyGeometry(), alu, true),
    clips: part(clipsGeometry(), alu, true),
    rubber: part(rubberGeometry(), rubber, false),
    mat: part(matGeometry(), matMat, false),
    mesh: part(meshGeometry(), meshMat, false),
    rack: part(rackGeometry(), alu, true),
  };
  return { group, parts, textures: [brushed.tone, brushed.rough, rubberTex, matTex, meshTex] };
}
