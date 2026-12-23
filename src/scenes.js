// Zweedse landschappen, het dorp en de stuga. Waar een geschilderd plaatje is, wordt dat gebruikt
// (met licht voor ochtend, avond en nacht eroverheen); anders tekenen we het nog in SVG.
import { art, findImg } from './art.js';
import { lightFor } from './titlefx.js';
import { SIT_SPOT } from './sceneplaces.js';

const SKY = [
  [0.0, '#f3a97f', '#fde0c2'],
  [0.16, '#6db4e4', '#d3ecf8'],
  [0.72, '#6db4e4', '#d3ecf8'],
  [0.86, '#d9714f', '#f8c07f'],
  [0.95, '#2b2f63', '#7a5a8a'],
  [1.01, '#0c1430', '#1f2a52'],
];

function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16); const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - k) + ((pb >> 16) & 255) * k);
  const g = Math.round(((pa >> 8) & 255) * (1 - k) + ((pb >> 8) & 255) * k);
  const bl = Math.round((pa & 255) * (1 - k) + (pb & 255) * k);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
}

export function skyColors(t) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [t0, a0, b0] = SKY[i];
    const [t1, a1, b1] = SKY[i + 1];
    if (t >= t0 && t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return [mix(a0, a1, k), mix(b0, b1, k)];
    }
  }
  return [SKY[SKY.length - 1][1], SKY[SKY.length - 1][2]];
}

export function nightAmount(t) {
  if (t < 0.8) return 0;
  return Math.min(1, (t - 0.8) / 0.18);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pine(x, y, h, c) {
  const w = h * 0.42;
  let s = `<rect x="${x - h * 0.03}" y="${y - h * 0.12}" width="${h * 0.06}" height="${h * 0.14}" fill="#3b2a1e"/>`;
  for (let i = 0; i < 3; i++) {
    const top = y - h + i * h * 0.26;
    const ww = w * (0.55 + i * 0.25);
    s += `<polygon points="${x},${top} ${x - ww / 2},${top + h * 0.42} ${x + ww / 2},${top + h * 0.42}" fill="${c}"/>`;
  }
  return s;
}

function birch(x, y, h, crown) {
  let s = `<rect x="${x - 1.6}" y="${y - h}" width="3.2" height="${h}" fill="#f1eee6"/>`;
  for (let i = 1; i < 5; i++) s += `<rect x="${x - 1.6}" y="${y - h + i * h * 0.19}" width="${i % 2 ? 2.2 : 3.2}" height="1.4" fill="#2b2b2b"/>`;
  s += `<ellipse cx="${x}" cy="${y - h * 0.85}" rx="${h * 0.22}" ry="${h * 0.3}" fill="${crown}"/>`;
  s += `<ellipse cx="${x - h * 0.12}" cy="${y - h * 0.62}" rx="${h * 0.16}" ry="${h * 0.2}" fill="${crown}" opacity=".85"/>`;
  return s;
}

export function stuga(x, y, s = 1, color = '#9b2a22', lit = 0) {
  const W = 46 * s; const H = 26 * s;
  const win = lit > 0.3 ? '#ffd889' : '#cfe3ee';
  return `<g>
    <rect x="${x + W * 0.62}" y="${y - H - 20 * s}" width="${6 * s}" height="${14 * s}" fill="#5b4a42"/>
    <polygon points="${x - 4 * s},${y - H} ${x + W / 2},${y - H - 20 * s} ${x + W + 4 * s},${y - H}" fill="#2f3033"/>
    <rect x="${x}" y="${y - H}" width="${W}" height="${H}" fill="${color}"/>
    <rect x="${x}" y="${y - H}" width="${2.5 * s}" height="${H}" fill="#fff"/>
    <rect x="${x + W - 2.5 * s}" y="${y - H}" width="${2.5 * s}" height="${H}" fill="#fff"/>
    <rect x="${x + 7 * s}" y="${y - H + 7 * s}" width="${9 * s}" height="${9 * s}" fill="${win}" stroke="#fff" stroke-width="${1.6 * s}"/>
    <rect x="${x + 30 * s}" y="${y - H + 7 * s}" width="${9 * s}" height="${9 * s}" fill="${win}" stroke="#fff" stroke-width="${1.6 * s}"/>
    <rect x="${x + 19 * s}" y="${y - H + 9 * s}" width="${8 * s}" height="${17 * s}" fill="#5a3324" stroke="#fff" stroke-width="${1.2 * s}"/>
  </g>`;
}

function stars(n, seed, alpha) {
  const r = rng(seed);
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${r() * 400}" cy="${r() * 80}" r="${0.5 + r() * 0.9}" fill="#fff" opacity="${alpha * (0.4 + r() * 0.6)}"/>`;
  return s;
}

function aurora(alpha, u) {
  if (alpha <= 0) return '';
  return `<g opacity="${alpha}">
    <path d="M-10 60 C60 10 120 70 190 30 S300 10 410 45 L410 70 C300 40 260 80 190 60 S70 50 -10 85Z" fill="url(#aur${u})"/>
    <path d="M40 40 C100 0 160 50 230 18 S330 5 410 25 L410 40 C330 25 290 55 230 40 S110 30 40 60Z" fill="url(#aur2${u})" opacity=".7"/>
  </g>`;
}

/* ---- geschilderde plekken ---- */
// view: welk stuk van het (900x900) schilderij in de strook past, zonder de pan in het water.
// win: verlichte ramen voor de avond. De plek van Kanelbulle staat in SIT_SPOT (sceneplaces.js).
const PAINTED = {
  adelfors: { img: 'loc-adelfors', view: [0, 0, 900, 280], win: [[568, 100, 9], [655, 155, 11]] },
  falun: { img: 'loc-falun', view: [0, 0, 900, 330], win: [[175, 135, 8], [225, 135, 8], [300, 96, 9], [300, 136, 9], [360, 136, 8], [405, 140, 8], [612, 125, 9], [705, 185, 9]] },
  lannavaara: { img: 'loc-lannavaara', view: [0, 30, 900, 340], win: [[631, 186, 8], [698, 186, 8]], aurora: true, sky: 120 },
  kiruna: { img: 'loc-kiruna', view: [0, 60, 900, 340], win: [[652, 321, 7], [436, 330, 5], [531, 326, 5], [582, 324, 5]], aurora: true, sky: 150 },
  village: { img: 'loc-village', view: [0, 170, 900, 300], win: [[295, 383, 9], [377, 315, 7], [527, 316, 7], [585, 357, 8], [668, 248, 8], [735, 268, 8]] },
};

/** Waar Kanelbulle zit op een geschilderde plek: [midden x, onderkant y, hoogte]. */
export const petSpot = (key) => SIT_SPOT[key];

const smooth01 = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

function paintedScene(key, t, petsSvg, live = false) {
  const P = PAINTED[key];
  const u = ++uid;
  const [x, y, w, h] = P.view;
  const { night, dusk } = lightFor(t);
  const dawn = 1 - smooth01(0.03, 0.16, t);
  let s = `<svg viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><radialGradient id="pw${u}"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".35" stop-color="#ffb851" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a30" stop-opacity="0"/></radialGradient>
  <linearGradient id="pa${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5df0a0" stop-opacity="0"/><stop offset=".45" stop-color="#5df0a0" stop-opacity=".55"/><stop offset="1" stop-color="#9c7cff" stop-opacity="0"/></linearGradient>
  <filter id="pb${u}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="16"/></filter></defs>
  <image href="${art(P.img)}" width="900" height="900"/>`;
  const box = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  if (dawn > 0.01) s += `<rect ${box} fill="#ffb98a" opacity="${(dawn * 0.35).toFixed(3)}" style="mix-blend-mode:multiply"/>`;
  if (dusk > 0.01) s += `<rect ${box} fill="#ff9f68" opacity="${(dusk * 0.55).toFixed(3)}" style="mix-blend-mode:multiply"/>`;
  if (night > 0.01) {
    s += `<rect ${box} fill="#34407e" opacity="${(night * 0.85).toFixed(3)}" style="mix-blend-mode:multiply"/>`;
    s += `<rect ${box} fill="#0b1238" opacity="${(night * 0.3).toFixed(3)}"/>`;
    // met de levende laag erboven (scenelife.js) komen sterren en noorderlicht daarvandaan
    if (P.sky && !live) {
      const r = rng(key.length * 31 + 7);
      for (let i = 0; i < 45; i++) s += `<circle cx="${(x + r() * w).toFixed(0)}" cy="${(y + r() * (P.sky - y)).toFixed(0)}" r="${(1 + r() * 1.6).toFixed(1)}" fill="#fff" opacity="${(night * (0.35 + r() * 0.6)).toFixed(2)}"/>`;
    }
    if (P.aurora && !live) s += `<path d="M${x - 20} ${y + 70} C${x + 200} ${y - 10} ${x + 420} ${y + 120} ${x + 640} ${y + 30} S${x + 880} ${y + 10} ${x + w + 20} ${y + 60} L${x + w + 20} ${y + 150} C${x + 700} ${y + 90} ${x + 500} ${y + 190} ${x + 260} ${y + 120} S${x + 60} ${y + 110} ${x - 20} ${y + 170}Z" fill="url(#pa${u})" filter="url(#pb${u})" opacity="${(night * 0.75).toFixed(3)}" style="mix-blend-mode:screen"/>`;
  }
  const lit = Math.max(night, dusk * 0.6);
  if (lit > 0.05) {
    for (const [wx, wy, r] of P.win) s += `<circle cx="${wx}" cy="${wy}" r="${r * 2}" fill="url(#pw${u})" opacity="${(lit * 0.85).toFixed(3)}" style="mix-blend-mode:screen"/><rect x="${wx - r * 0.6}" y="${wy - r * 0.6}" width="${r * 1.2}" height="${r * 1.2}" fill="#ffd77a" opacity="${(lit * 0.9).toFixed(3)}"/>`;
  }
  if (SIT_SPOT[key] && petsSvg) s += petsSvg(SIT_SPOT[key], night);
  return s + '</svg>';
}

/** Een dier bij de beek: (onderkant-midden x, y), breedte en hoogte. */
function beastImage(cls, img, cx, by, w, h, night) {
  return `<g class="${cls}"><ellipse cx="${cx}" cy="${by - 2}" rx="${w * 0.5}" ry="${Math.max(3, w * 0.09)}" fill="#000" opacity=".25"/><image href="${art(img)}" x="${cx - w / 2}" y="${by - h}" width="${w}" height="${h}"${night ? ` style="filter:brightness(${(1 - night * 0.45).toFixed(2)})"` : ''}/></g>`;
}
/** Kanelbulle en (als je hem hebt) de hond. pets = { cat: 'ok' | 'sad', dog: null | 'ok' | 'sad' }; h = hoogte van de zittende kat. */
function petsImage(pets) {
  return ([cx, by, h], night = 0) => {
    let s = '';
    if (pets.dog) {
      const dx = cx - h * 1.05;
      s += pets.dog === 'sad' ? beastImage('scene-dog', 'dog-sad', dx, by, h * 1.25, h * 1.25 * 129 / 256, night)
        : beastImage('scene-dog idle', 'dog', dx, by, h * 1.2 * 154 / 256, h * 1.2, night);
    }
    s += pets.cat === 'sad' ? beastImage('scene-cat', 'cat-sad', cx, by, h * 0.95, h * 0.95 * 204 / 256, night)
      : beastImage('scene-cat', 'cat', cx, by, h * 150 / 256, h, night);
    return s;
  };
}

/** Landschap boven de pan, per plek en tijdstip. */
let uid = 0;

export function locationScene(locKey, scene, t, pets = { cat: 'ok', dog: null }, live = false) {
  if (PAINTED[locKey]) return paintedScene(locKey, t, petsImage(pets), live);
  const u = ++uid;
  const [top, bottom] = skyColors(t);
  const night = nightAmount(t);
  const r = rng(locKey.length * 977 + 13);
  const sunX = 30 + t * 340;
  const sunY = 120 - Math.sin(Math.PI * Math.min(1, t)) * 100;
  let s = `<svg viewBox="0 0 400 170" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="sky${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <linearGradient id="riv${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f8fa0"/><stop offset="1" stop-color="#2d5b68"/></linearGradient>
    <linearGradient id="aur${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cffb2" stop-opacity="0"/><stop offset=".6" stop-color="#5df0a0" stop-opacity=".75"/><stop offset="1" stop-color="#3cc6a8" stop-opacity="0"/></linearGradient>
    <linearGradient id="aur2${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c58cff" stop-opacity="0"/><stop offset=".6" stop-color="#9c7cff" stop-opacity=".6"/><stop offset="1" stop-color="#5df0a0" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="400" height="170" fill="url(#sky${u})"/>`;
  s += stars(60, 7, night);
  if (scene === 'aurora') s += aurora(0.25 + night * 0.75, u);
  else if (scene === 'fell') s += aurora(night * 0.8, u);
  if (t < 0.93) s += `<circle cx="${sunX}" cy="${sunY}" r="13" fill="#fff4c9" opacity="${1 - night}"/>`;
  if (night > 0.3) s += `<circle cx="320" cy="30" r="9" fill="#f1f0e6" opacity="${night}"/><circle cx="324" cy="27" r="8" fill="${top}" opacity="${night}"/>`;

  if (scene === 'fell' || scene === 'aurora') {
    s += `<path d="M0 110 L60 55 L95 80 L150 35 L205 85 L250 50 L310 95 L355 60 L400 90 L400 170 L0 170Z" fill="${mix('#6f8496', top, 0.25)}"/>
      <path d="M150 35 L135 50 L150 47 L165 52Z M60 55 L48 66 L60 63 L72 68Z M250 50 L238 62 L251 59 L262 64Z M355 60 L345 69 L356 67 L366 71Z" fill="#f4f6f8"/>
      <path d="M0 120 Q100 95 200 115 T400 108 L400 170 L0 170Z" fill="#5a7457"/>`;
    for (let i = 0; i < 22; i++) {
      const x = r() * 400;
      s += r() < 0.6 ? birch(x, 128 + r() * 4, 22 + r() * 14, r() < 0.5 ? '#9fbf5a' : '#c2c95a') : pine(x, 128 + r() * 4, 20 + r() * 12, '#2f5a3e');
    }
    s += `<rect x="0" y="126" width="400" height="10" fill="#6c7f5a"/>`;
    s += stuga(40, 132, 0.7, scene === 'aurora' ? '#7d5a3c' : '#9b2a22', night);
  } else if (scene === 'dala') {
    s += `<path d="M0 100 Q80 70 170 95 T400 85 L400 170 L0 170Z" fill="${mix('#4b7b6b', top, 0.3)}"/>
      <path d="M0 118 Q120 98 230 115 T400 110 L400 170 L0 170Z" fill="#4f7a43"/>`;
    for (let i = 0; i < 16; i++) { const x = r() * 400; if (x > 210 && x < 300) continue; s += pine(x, 126, 24 + r() * 16, i % 2 ? '#24503a' : '#2e6045'); }
    // oude mijntoren
    s += `<g><polygon points="250,126 258,78 266,126" fill="none" stroke="#5a4334" stroke-width="3"/><rect x="250" y="76" width="16" height="8" fill="#7d2a20"/><circle cx="258" cy="80" r="5" fill="none" stroke="#3a2a20" stroke-width="2"/></g>`;
    s += stuga(205, 132, 0.6, '#8f2a20', night) + stuga(275, 132, 0.75, '#9b2a22', night);
    s += `<rect x="0" y="126" width="400" height="10" fill="#5c7d4a"/>`;
  } else {
    s += `<path d="M0 95 Q90 70 190 92 T400 80 L400 170 L0 170Z" fill="${mix('#3f6d5b', top, 0.3)}"/>`;
    for (let i = 0; i < 30; i++) { const x = r() * 420 - 10; s += pine(x, 120 + r() * 8, 28 + r() * 26, i % 3 ? '#21452f' : '#2b583b'); }
    s += `<rect x="0" y="126" width="400" height="10" fill="#4e6e3c"/>`;
    s += stuga(300, 134, 0.8, '#9b2a22', night);
  }
  // beek
  s += `<path d="M0 134 Q100 128 200 134 T400 132 L400 170 L0 170Z" fill="url(#riv${u})"/>`;
  for (let i = 0; i < 7; i++) s += `<path d="M${r() * 380} ${142 + r() * 24} q10 -3 20 0" stroke="#cfeaf2" stroke-width="1.4" fill="none" opacity=".55"/>`;
  s += `<ellipse cx="350" cy="140" rx="20" ry="7" fill="#7b7f7a"/><ellipse cx="346" cy="137" rx="14" ry="4" fill="#9a9e98"/>`;
  s += petsImage(pets)([352, 139, 30]);
  if (night > 0) s += `<rect width="400" height="170" fill="#0b1238" opacity="${night * 0.35}"/>`;
  s += '</svg>';
  return s;
}

/** Het dorp met de winkeltjes. */
export function villageScene(t) {
  if (PAINTED.village) return paintedScene('village', t);
  const u = ++uid;
  const [top, bottom] = skyColors(t);
  const night = nightAmount(t);
  let s = `<svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><linearGradient id="vsky${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
    <rect width="400" height="150" fill="url(#vsky${u})"/>${stars(40, 3, night)}
    <path d="M0 90 Q100 65 200 85 T400 75 L400 150 L0 150Z" fill="${mix('#3f6d5b', top, 0.3)}"/>`;
  const r = rng(99);
  for (let i = 0; i < 14; i++) s += pine(r() * 400, 104, 24 + r() * 18, '#24503a');
  // kerk
  s += `<g><rect x="180" y="70" width="34" height="44" fill="#f3f0e8"/><polygon points="176,72 197,52 218,72" fill="#3a3a3e"/>
    <rect x="190" y="30" width="14" height="40" fill="#f3f0e8"/><polygon points="188,32 197,8 206,32" fill="#2c2c30"/><circle cx="197" cy="42" r="3.5" fill="#d9b23a"/>
    <rect x="193" y="92" width="9" height="22" fill="#6b3d26"/></g>`;
  s += stuga(20, 120, 1, '#9b2a22', night) + stuga(88, 122, 0.85, '#d1a23a', night) + stuga(240, 122, 0.9, '#9b2a22', night) + stuga(312, 121, 1, '#3d6b8f', night);
  s += `<rect x="0" y="118" width="400" height="32" fill="#7b6d5c"/><rect x="0" y="118" width="400" height="4" fill="#5f5347"/>`;
  for (let i = 0; i < 5; i++) s += `<g><rect x="${30 + i * 85}" y="96" width="2.5" height="24" fill="#2a2a2a"/><circle cx="${31 + i * 85}" cy="95" r="4" fill="${night > 0.2 ? '#ffd56b' : '#e8e2c9'}"/></g>`;
  // vlag
  s += `<rect x="150" y="60" width="2" height="60" fill="#ddd"/><rect x="152" y="60" width="22" height="14" fill="#006aa7"/><rect x="158" y="60" width="4" height="14" fill="#fecc00"/><rect x="152" y="65" width="22" height="4" fill="#fecc00"/>`;
  if (night > 0) s += `<rect width="400" height="150" fill="#0b1238" opacity="${night * 0.35}"/>`;
  return s + '</svg>';
}

/** De kamer in de stuga: een brede kamer (700 x 300) waar je doorheen kunt vegen. */
// De geschilderde kamer (room-wide): achterwand van x = 110 tot 580, plint tot y = 234, daaronder de vloer.
// Het raam zit op 293..407 x 46..158, de haak bij de deur op (593, 85), de deur op 612..680.
export const ROOM = { w: 700, h: 300, floor: [284, 297] };
const PANE = [311, 63, 78, 83];
// Geschilderde meubels: [x, y, breedte, hoogte]
const FURN_SPOT = {
  stove: [116, 86, 104, 156],
  painting: [224, 50, 60, 50],
  curtains: [280, 34, 140, 128],
  advent: [336, 52, 28, 40],
  plant: [366, 118, 28, 34],
  shelf: [424, 66, 74, 50],
  dalahorse: [466, 48, 28, 30],
  books: [420, 138, 82, 106],
  clock: [514, 88, 54, 156],
  rug: [262, 226, 176, 94],
  table: [298, 190, 104, 86],
  bed: [396, 160, 156, 140],
};
// Spullen van de dieren. De dieren zelf (en wat ze met de spullen doen) tekent petroom.js.
export const PET_SPOT = {
  catbed: [20, 234, 72, 66],
  scratch: [92, 214, 41, 62],
  waterbowl: [150, 279, 25, 18],
  dogbowl: [212, 278, 27, 19],
  mouse: [296, 272, 26, 19],
  ball: [404, 270, 21, 21],
  dogbed: [566, 250, 70, 50],
  leash: [577, 84, 34, 30],
};
const PET_ART = { catbed: 'pet-catbed-empty' };

function sprite(name, [x, y, w, h], extra = '') {
  return `<image href="${art(name)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMax meet"${extra}/>`;
}

/** owned = Set met meubel-id's, petItems = Set met spullen van de dieren die in de kamer staan. */
export function roomScene(owned, t, label, petItems = new Set()) {
  const has = (k) => owned.has(k);
  const [top, bottom] = skyColors(t);
  const night = nightAmount(t);
  const warm = has('lamp') || has('advent') || has('stove');
  const [px, py, pw, ph] = PANE;
  const { w: W, h: H } = ROOM;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label || ''}">
  <defs>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <pattern id="paper" width="96" height="96" patternUnits="userSpaceOnUse"><image href="${art('wallpaper')}" width="96" height="96"/></pattern>
    <clipPath id="wallonly"><path clip-rule="evenodd" d="M110 0H580V221H110Z M293 46H407V158H293Z"/></clipPath>
    <clipPath id="wallL"><path d="M0 0H110V220L0 263Z"/></clipPath>
    <clipPath id="wallR"><path d="M580 0H700V267L681 259V26H676L611 47V233L580 220Z"/></clipPath>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
    <linearGradient id="wallshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2410" stop-opacity=".22"/><stop offset=".75" stop-color="#3a2410" stop-opacity="0"/><stop offset="1" stop-color="#3a2410" stop-opacity=".15"/></linearGradient>
  </defs>`;
  // uitzicht door het raam (achter de doorzichtige ruitjes van de geschilderde kamer)
  s += `<rect x="${px - 2}" y="${py - 2}" width="${pw + 4}" height="${ph + 4}" fill="url(#win)"/>`;
  s += stars(10, 5, night).replace(/cx="([\d.]+)" cy="([\d.]+)"/g, (m, x, y) => `cx="${px + (x / 400) * pw}" cy="${py + (y / 80) * ph * 0.55}"`);
  s += `<path d="M${px} ${py + ph - 16} q20 -14 39 -4 t39 -6 v26 h-78z" fill="#3b6a4a"/>${pine(px + 16, py + ph - 2, 26, '#24503a')}${pine(px + 62, py + ph, 22, '#2b583b')}`;
  s += `<image href="${art('room-wide')}" width="${W}" height="${H}"/>`;
  if (has('wallpaper')) {
    s += `<g clip-path="url(#wallonly)"><rect x="110" width="470" height="221" fill="url(#paper)"/><rect x="110" width="470" height="221" fill="url(#wallshade)"/></g>`;
    // de zijmuren lopen schuin weg: het behang loopt mee
    s += `<g clip-path="url(#wallL)"><rect x="0" y="-60" width="110" height="340" fill="url(#paper)" transform="translate(110 0) skewY(-21.4) translate(-110 0)"/><rect width="110" height="300" fill="#3a2410" opacity=".16"/></g>`;
    s += `<g clip-path="url(#wallR)"><rect x="580" y="-60" width="120" height="340" fill="url(#paper)" transform="translate(580 0) skewY(21.4) translate(-580 0)"/><rect x="580" width="120" height="300" fill="#3a2410" opacity=".16"/></g>`;
  }
  if (has('advent')) s += `<circle cx="350" cy="74" r="26" fill="url(#glow)"/>`;
  // aan de muur en tegen de muur, van achter naar voor
  for (const k of ['curtains', 'advent', 'plant', 'painting', 'stove', 'books', 'shelf', 'dalahorse', 'clock']) if (has(k)) s += sprite('furn-' + k, FURN_SPOT[k]);
  if (petItems.has('leash')) s += sprite('pet-leash', PET_SPOT.leash, ' data-item="leash"');
  if (has('rug')) s += sprite('furn-rug', FURN_SPOT.rug, ' preserveAspectRatio="none"');
  if (has('lamp')) {
    const [lx, ly] = has('table') ? [350, 202] : [250, 272];
    s += `<circle cx="${lx}" cy="${ly - 20}" r="44" fill="url(#glow)"/>`;
    if (!has('table')) s += sprite('furn-lamp', [lx - 12, ly - 38, 24, 38]);
  }
  if (has('chairs')) s += sprite('furn-chairs', [266, 204, 50, 78]);
  if (has('table')) {
    s += sprite('furn-table', FURN_SPOT.table);
    if (has('lamp')) s += sprite('furn-lamp', [338, 164, 24, 38]);
  }
  if (has('chairs')) s += sprite('furn-chairs', [-434, 204, 50, 78], ' transform="scale(-1 1)"');
  if (has('bed')) s += sprite('furn-bed', FURN_SPOT.bed);
  // spullen van de dieren op de vloer, van achter naar voor
  const floorItems = ['scratch', 'dogbed', 'catbed', 'mouse', 'ball', 'dogbowl', 'waterbowl'].filter((k) => petItems.has(k))
    .sort((a, b) => (PET_SPOT[a][1] + PET_SPOT[a][3]) - (PET_SPOT[b][1] + PET_SPOT[b][3]));
  for (const k of floorItems) s += sprite(PET_ART[k] || 'pet-' + k, PET_SPOT[k], ` data-item="${k}"`);
  s += '<g id="room-pets"></g>';
  if (night > 0) s += `<rect width="${W}" height="${H}" fill="#0b1238" opacity="${night * (warm ? 0.2 : 0.4)}" pointer-events="none"/>`;
  if (night > 0 && warm) s += `<rect width="${W}" height="${H}" fill="#ffb347" opacity="${night * 0.08}" pointer-events="none"/>`;
  return s + '</svg>';
}

export function findIcon(type, info, size = 34) {
  return findImg(type, size);
}

/** De goudwasgoot van opzij: een schuine aluminium bak met ribbels, waar water doorheen loopt. */
export function sluiceIcon(size = 40) {
  // getekend als rechte bak en dan schuin gezet
  const riffles = [9, 16, 23, 30].map((x) => `<path d="M${x} 24.5l2.6 -7" stroke="#59646b" stroke-width="2.2" stroke-linecap="round"/>`).join('');
  return `<svg class="shop-ico" width="${size}" height="${size}" viewBox="0 0 44 44" fill="none" aria-hidden="true">
    <path d="M9 21v14M33 30v8" stroke="#7d8a91" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M38 31q4 1 3.5 9" stroke="#5a9a99" stroke-width="4" stroke-linecap="round"/>
    <g transform="translate(1.2 1.2) scale(.94) rotate(14 22 22)">
      <path d="M2 11h40v14H2z" fill="#c3ccd0"/>
      <path d="M2 17q5 -2.5 10 0t10 0t10 0t10 0v8H2z" fill="#5a9a99"/>
      ${riffles}
      <path d="M4 19.5q4 -1.5 8 0M24 19.5q4 -1.5 8 0" stroke="#d5ebe8" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M2 11h40" stroke="#eef2f3" stroke-width="2" stroke-linecap="round"/>
      <path d="M2 26h40" stroke="#8b979d" stroke-width="3.4" stroke-linecap="round"/>
    </g></svg>`;
}
