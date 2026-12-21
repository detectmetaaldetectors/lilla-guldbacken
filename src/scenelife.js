// De levende laag over het landschap boven de pan: licht dat met de tijd van de dag meeloopt
// (zonnestralen, ochtendmist, gouden uur, maan, sterren, noorderlicht, vuurvliegjes) en dieren
// die af en toe langskomen (eekhoorn, haas, eland in de verte, ijsvogel, uil).
// De laag staat los van het schilderij eronder: dat wordt bij elke stap opnieuw getekend,
// deze laag blijft staan, zodat bewegingen niet steeds opnieuw beginnen.
// Maten: dezelfde eenheden als het schilderij (900 breed), zie PAINTED in scenes.js.
import { lightFor } from './titlefx.js';

const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16); const pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// Per plek: het stuk schilderij dat je ziet (view), waar de zon vandaan komt (sun) en haar stralen
// (hoek in graden vanaf recht omlaag, lengte, breedte), de mist boven het water, het stukje lucht
// voor maan en sterren, en de paden van de dieren.
// ground: [van, naar, schaal, heen-en-terug]; far: de eland in de verte; fly: hoogte van vogels.
const PLACES = {
  adelfors: {
    view: [0, 0, 900, 280], sun: [300, -30], rays: [[-34, 360, 90], [-14, 330, 60], [8, 340, 80], [30, 380, 70]],
    mist: [[380, 228, 300, 26], [640, 205, 220, 20]], sky: [170, 0, 300, 85], stars: 16, moon: [305, 40, 19], forest: true,
    ground: [[910, 270], [712, 262], 0.5, true], far: [[150, 207], [335, 201], 0.36], fly: [228, 46],
    animals: ['squirrel', 'hare', 'moose', 'kingfisher', 'owl'],
  },
  falun: {
    view: [0, 0, 900, 330], sun: [240, -40], rays: [[-30, 380, 90], [-8, 360, 70], [16, 390, 80], [36, 420, 70]],
    mist: [[420, 288, 320, 28], [300, 225, 240, 20]], sky: [170, 0, 360, 70], stars: 16, moon: [255, 32, 18], forest: true,
    ground: [[910, 304], [650, 288], 0.5, true], far: [[455, 214], [585, 208], 0.32], fly: [296, 50],
    animals: ['squirrel', 'hare', 'moose', 'kingfisher', 'owl'],
  },
  lannavaara: {
    view: [0, 30, 900, 340], sun: [40, 60], rays: [], mist: [[300, 250, 360, 26], [650, 300, 300, 24]],
    sky: [0, 30, 900, 95], stars: 46, moon: [420, 72, 16], aurora: true,
    ground: [[910, 300], [-10, 338], 0.5, false], far: [[120, 224], [330, 219], 0.27], fly: [0, 95],
    animals: ['hare', 'moose', 'owl'],
  },
  kiruna: {
    view: [0, 60, 900, 340], sun: [10, 190], rays: [], mist: [[500, 372, 380, 26], [220, 330, 280, 22]],
    sky: [0, 60, 900, 90], stars: 46, moon: [735, 112, 16], aurora: true,
    ground: [[910, 372], [-10, 388], 0.5, false], far: [[140, 333], [325, 328], 0.32], fly: [0, 120],
    animals: ['squirrel', 'hare', 'moose', 'owl'],
  },
};

/* ---- de dieren, getekend naar rechts kijkend; (0,0) = tussen de poten (vogels: midden van het lijf) ---- */
const DRAW = {
  squirrel: () => `
    <path d="M-12 -5 C-42 -6 -48 -46 -24 -55 C-8 -60 0 -44 -9 -35 C-20 -27 -15 -14 -5 -10Z" fill="#b5532a"/>
    <path d="M-17 -14 C-34 -20 -36 -42 -23 -49 C-28 -38 -24 -24 -12 -16Z" fill="#d27a44"/>
    <ellipse cx="2" cy="-14" rx="14" ry="12.5" fill="#a84a24"/><ellipse cx="7" cy="-10" rx="6.5" ry="8" fill="#f1dcbc"/>
    <path d="M10 -35 l0 -10 l6 7Z M17 -36 l5 -9 l2 9Z" fill="#8f3d1c"/>
    <circle cx="16" cy="-28" r="8.6" fill="#b5532a"/><ellipse cx="21" cy="-25" rx="4.5" ry="3.6" fill="#e9cfa8"/>
    <circle cx="18.5" cy="-30" r="1.7" fill="#1a1208"/><circle cx="24.6" cy="-26.5" r="1.3" fill="#3a2414"/>
    <path d="M8 -16 q8 -1 9 5" stroke="#8f3d1c" stroke-width="3" fill="none" stroke-linecap="round"/>
    <ellipse cx="9" cy="-2" rx="8" ry="3" fill="#8f3d1c"/>`,
  hare: () => `
    <ellipse cx="-10" cy="-2.5" rx="13" ry="3.6" fill="#7d6a52"/>
    <ellipse cx="-13" cy="-17" rx="16" ry="15" fill="#8c775c"/><ellipse cx="2" cy="-18" rx="22" ry="13" fill="#9a8468"/>
    <ellipse cx="4" cy="-12" rx="14" ry="6" fill="#c9b79c"/><circle cx="-28" cy="-21" r="5.5" fill="#f4efe6"/>
    <path d="M13 -9 l2 9 l6 0 l-1 -10Z" fill="#8c775c"/>
    <path d="M24 -38 C17 -54 18 -68 23 -72 C29 -66 31 -52 30 -39Z" fill="#8c775c"/>
    <path d="M19 -37 C11 -52 10 -65 14 -70 C21 -65 25 -52 26 -38Z" fill="#9a8468"/><path d="M19 -44 C15 -54 15 -62 16 -65 C20 -60 22 -52 23 -44Z" fill="#d9b9a4"/>
    <ellipse cx="25" cy="-31" rx="10.5" ry="8.8" fill="#9a8468"/><ellipse cx="32" cy="-28" rx="4.4" ry="3.6" fill="#c9b79c"/>
    <circle cx="27.5" cy="-33" r="1.8" fill="#1a1208"/><circle cx="35.2" cy="-29" r="1.2" fill="#4a3424"/>`,
  moose: () => `
    <g class="sl-leg b"><rect x="-44" y="-84" width="8" height="84" rx="3" fill="#3a2a20"/><rect x="50" y="-84" width="8" height="84" rx="3" fill="#3a2a20"/></g>
    <path d="M-62 -112 C-52 -128 -18 -130 6 -124 C24 -142 54 -138 63 -120 C70 -104 64 -84 48 -78 L-50 -78 C-66 -82 -70 -100 -62 -112Z" fill="#4c382a"/>
    <path d="M-56 -92 C-26 -84 20 -84 54 -94 C52 -84 46 -78 40 -78 L-50 -78 C-56 -80 -58 -86 -56 -92Z" fill="#3f2e22"/>
    <g class="sl-leg a"><path d="M-61 -84 h11 l-2 84 h-7Z" fill="#4c382a"/><path d="M36 -84 h11 l-2 84 h-7Z" fill="#4c382a"/><path d="M-59.6 -30 h8.2 l-0.6 30 h-7Z" fill="#b5a28a"/><path d="M37.4 -30 h8.2 l-0.6 30 h-7Z" fill="#b5a28a"/></g>
    <g transform="translate(-2 -18)">
    <path d="M48 -112 C68 -122 88 -114 98 -102 C110 -98 124 -92 128 -80 C130 -68 120 -62 108 -66 C98 -70 86 -76 76 -78 C62 -82 50 -92 48 -112Z" fill="#4c382a"/>
    <path d="M84 -78 q2 14 -4 20 q-5 -8 -3 -20Z" fill="#3f2e22"/><ellipse cx="121" cy="-74" rx="8" ry="7" fill="#5e4838"/>
    <path d="M80 -110 l-8 -12 l12 4Z" fill="#3f2e22"/><circle cx="96" cy="-96" r="1.8" fill="#120c08"/>
    <path d="M84 -112 C76 -132 86 -148 102 -152 L100 -141 L113 -148 L109 -135 L122 -138 L113 -125 C105 -116 92 -112 84 -112Z" fill="#cdb894"/>
    <path d="M78 -112 C66 -126 66 -142 76 -150 L78 -140 L88 -146 L86 -132 C86 -122 84 -116 78 -112Z" fill="#b5a07c"/></g>`,
  kingfisher: () => `
    <path d="M-10 -1 L-21 1 L-10 4Z" fill="#1b7fc4"/>
    <ellipse cx="0" cy="1" rx="11.5" ry="7" fill="#e8823a"/><path d="M-12 1 C-10 -9 6 -10 12 -2 C4 -4 -4 -2 -12 1Z" fill="#1f8fd6"/>
    <circle cx="11" cy="-4" r="6.2" fill="#1b7fc4"/><ellipse cx="12" cy="-2" rx="3.4" ry="2.2" fill="#e8823a"/><ellipse cx="9" cy="1" rx="2.6" ry="1.8" fill="#f7f3ea"/>
    <path d="M16 -5.5 L35 -2.5 L16 -1Z" fill="#26221f"/><circle cx="13" cy="-5.5" r="1.1" fill="#0c0c0c"/>
    <path class="sl-wing up" d="M-5 -3 L-12 -24 L7 -6Z" fill="#35aeea"/><path class="sl-wing down" d="M-5 0 L-9 17 L7 2Z" fill="#1b7fc4"/>`,
  owl: () => `
    <path class="sl-wing up" d="M-4 -3 C-12 -30 -36 -36 -46 -26 C-32 -24 -22 -10 6 -3Z" fill="#6b5a48"/>
    <path class="sl-wing up" d="M2 -3 C6 -28 28 -38 40 -30 C28 -24 20 -10 12 -2Z" fill="#7a6854"/>
    <path class="sl-wing down" d="M-4 0 C-14 14 -34 22 -46 16 C-30 12 -18 4 6 0Z" fill="#6b5a48"/>
    <path class="sl-wing down" d="M2 0 C8 16 28 24 40 18 C28 12 20 6 12 0Z" fill="#7a6854"/>
    <ellipse cx="0" cy="0" rx="13" ry="8.5" fill="#5a4a3a"/><path d="M-12 1 L-22 4 L-12 6Z" fill="#4a3c2e"/>
    <circle cx="12" cy="-2" r="7.6" fill="#6b5a48"/><ellipse cx="14" cy="-1.5" rx="5" ry="5.4" fill="#e6d9c2"/>
    <circle cx="15" cy="-3" r="1.5" fill="#1a1208"/><path d="M17 0 l3 2 l-3 1.4Z" fill="#c9a24a"/>`,
};

// Wanneer een dier kan komen: w = hoe vaak (gewicht), gegeven ochtend, gouden uur en nacht (elk 0..1).
const WHEN = {
  squirrel: (m, g, n) => (n < 0.25 ? 1.2 : 0),
  hare: (m, g, n) => 0.5 + m + g * 0.8,
  moose: (m, g, n) => 0.25 + m * 1.1 + g * 0.9 + n * 0.4,
  kingfisher: (m, g, n) => (n < 0.2 ? 0.9 : 0),
  owl: (m, g, n) => (n > 0.55 ? 1.6 : 0),
};

const el = (name, attrs = {}, html = '') => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (html) e.innerHTML = html;
  return e;
};

let L = null; // de ene levende laag die er tegelijk is

function build(host, loc) {
  const P = PLACES[loc];
  const [vx, vy, vw, vh] = P.view;
  const svg = el('svg', { class: 'scene-life', viewBox: `${vx} ${vy} ${vw} ${vh}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
  let s = `<defs>
    <linearGradient id="slray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".9"/><stop offset=".55" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
    <radialGradient id="slglow"><stop offset="0" stop-color="currentColor" stop-opacity=".85"/><stop offset=".5" stop-color="currentColor" stop-opacity=".3"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>
    <radialGradient id="slmist"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="slmoon"><stop offset="0" stop-color="#dfe8ff" stop-opacity=".75"/><stop offset=".4" stop-color="#b9c9ff" stop-opacity=".25"/><stop offset="1" stop-color="#b9c9ff" stop-opacity="0"/></radialGradient>
    <linearGradient id="slaur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cffb2" stop-opacity="0"/><stop offset=".5" stop-color="#5df0a0" stop-opacity=".7"/><stop offset="1" stop-color="#9c7cff" stop-opacity="0"/></linearGradient>
    <linearGradient id="slaur2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c58cff" stop-opacity="0"/><stop offset=".55" stop-color="#8fe9ff" stop-opacity=".55"/><stop offset="1" stop-color="#5df0a0" stop-opacity="0"/></linearGradient>
  </defs>`;
  // zonlicht: een gloed vanuit de zon, en in het bos stralen tussen de bomen door
  s += `<g class="sl-sun" style="mix-blend-mode:screen"><ellipse class="sl-glow" cx="${P.sun[0]}" cy="${P.sun[1]}" rx="${vw * 0.55}" ry="${vh * 1.05}" fill="url(#slglow)"/>`;
  P.rays.forEach(([a, len, w], i) => {
    s += `<polygon class="sl-ray" style="animation-duration:${7 + i * 2.3}s;animation-delay:${-i * 1.7}s" points="${-w * 0.12},0 ${w * 0.12},0 ${w / 2},${len} ${-w / 2},${len}" transform="translate(${P.sun[0]} ${P.sun[1]}) rotate(${-a})" fill="url(#slray)"/>`;
  });
  s += '</g>';
  // ochtendmist boven het water
  s += '<g class="sl-mist">';
  P.mist.forEach(([x, y, rx, ry], i) => { s += `<ellipse class="sl-drift" style="animation-duration:${34 + i * 13}s;animation-delay:${-i * 9}s" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#slmist)"/>`; });
  s += '</g>';
  // nacht: maan, sterren, noorderlicht (alleen in het noorden) en vuurvliegjes (alleen in het bos)
  const [sx, sy, sw, sh] = P.sky; const [mx, my, mr] = P.moon;
  s += '<g class="sl-night">';
  if (P.aurora) {
    const y0 = sy - 10;
    s += `<g style="mix-blend-mode:screen"><path class="sl-aurora" d="M${vx - 40} ${y0 + 60} C${vx + 200} ${y0 - 20} ${vx + 420} ${y0 + 110} ${vx + 640} ${y0 + 25} S${vx + 880} ${y0} ${vx + vw + 40} ${y0 + 50} L${vx + vw + 40} ${y0 + 150} C${vx + 700} ${y0 + 85} ${vx + 500} ${y0 + 190} ${vx + 260} ${y0 + 115} S${vx + 60} ${y0 + 105} ${vx - 40} ${y0 + 165}Z" fill="url(#slaur)"/>
      <path class="sl-aurora b" d="M${vx - 40} ${y0 + 30} C${vx + 260} ${y0 - 30} ${vx + 470} ${y0 + 70} ${vx + 680} ${y0 + 5} S${vx + 900} ${y0 - 10} ${vx + vw + 40} ${y0 + 20} L${vx + vw + 40} ${y0 + 95} C${vx + 760} ${y0 + 50} ${vx + 560} ${y0 + 130} ${vx + 330} ${y0 + 70} S${vx + 150} ${y0 + 60} ${vx - 40} ${y0 + 110}Z" fill="url(#slaur2)"/></g>`;
  }
  for (let i = 0; i < P.stars; i++) {
    s += `<circle class="sl-star" style="animation-duration:${rand(2.2, 5.5).toFixed(1)}s;animation-delay:${(-rand(0, 5)).toFixed(1)}s" cx="${(sx + Math.random() * sw).toFixed(0)}" cy="${(sy + Math.random() * sh).toFixed(0)}" r="${rand(1, 2.3).toFixed(1)}" fill="#fff"/>`;
  }
  s += `<circle cx="${mx}" cy="${my}" r="${mr * 4.2}" fill="url(#slmoon)" style="mix-blend-mode:screen"/><circle cx="${mx}" cy="${my}" r="${mr}" fill="#eef2ff" opacity="${P.forest ? 0.8 : 0.95}"/>
    <circle cx="${mx - mr * 0.3}" cy="${my - mr * 0.2}" r="${mr * 0.22}" fill="#cfd8f2" opacity=".7"/><circle cx="${mx + mr * 0.25}" cy="${my + mr * 0.3}" r="${mr * 0.16}" fill="#cfd8f2" opacity=".6"/>`;
  if (P.forest) {
    for (let i = 0; i < 9; i++) {
      const x = vx + rand(0.06, 0.94) * vw; const y = vy + rand(0.45, 0.92) * vh;
      s += `<g class="sl-fly ${i % 2 ? 'b' : ''}" style="animation-duration:${rand(5, 9).toFixed(1)}s;animation-delay:${(-rand(0, 8)).toFixed(1)}s"><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="7" fill="#e6ff9a" opacity=".22"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="2.3" fill="#f2ffbf"/></g>`;
    }
  }
  s += '</g><g class="sl-animals"></g>';
  svg.innerHTML = s;
  host.appendChild(svg);
  return { host, svg, loc, P, t: -1, timer: 0, raf: 0, actor: null, last: 0 };
}

function light(t) {
  const { night, dusk } = lightFor(t);
  const morning = 1 - smooth(0.05, 0.3, t);
  const golden = smooth(0.5, 0.7, t) * (1 - night);
  return { morning, golden, night, dusk };
}

function applyLight(Lr, t) {
  Lr.t = t;
  const { morning: m, golden: g, night: n } = light(t);
  const q = (c) => Lr.svg.querySelector(c);
  const day = 1 - n;
  // ochtend: helder en koel-geel; middag: rustig; gouden uur: warm en laag; nacht: bleek maanlicht
  const col = n > 0.5 ? '#b9c9ff' : mix(mix('#fffbe6', '#fff2c2', m), '#ffb347', g);
  const sun = q('.sl-sun');
  sun.style.color = col;
  sun.style.opacity = (Math.max(0.3 + 0.55 * m, 0.32 + 0.6 * g) * day + 0.3 * n).toFixed(3);
  q('.sl-glow').style.opacity = (Math.max(0.1, 0.5 * m, 0.75 * g) * day + 0.12 * n).toFixed(3);
  q('.sl-mist').style.opacity = (0.55 * m * day + 0.22 * n).toFixed(3);
  const ng = q('.sl-night');
  ng.style.opacity = n.toFixed(3);
  ng.style.display = n < 0.02 ? 'none' : '';
  q('.sl-animals').style.filter = n > 0.15 ? `brightness(${(1 - n * 0.5).toFixed(2)})` : '';
}

/* ---- dieren ---- */
function pick(Lr) {
  const { morning, golden, night } = light(Lr.t);
  const list = Lr.P.animals.map((k) => [k, WHEN[k](morning, golden, night)]).filter(([, w]) => w > 0);
  let r = Math.random() * list.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
  return list.length ? list[0][0] : null;
}

function spawn(Lr, kind = pick(Lr)) {
  if (!kind || Lr.actor || !DRAW[kind]) return;
  const P = Lr.P; const [vx, , vw] = P.view;
  const g = el('g', { class: `sl-animal sl-${kind}` }, `<g class="sl-body">${DRAW[kind]()}</g>`);
  Lr.svg.querySelector('.sl-animals').appendChild(g);
  const A = { kind, g, body: g.firstChild, time: 0, phase: 0 };
  if (kind === 'kingfisher' || kind === 'owl') {
    const dir = Math.random() < 0.5 ? 1 : -1;
    Object.assign(A, { fly: true, dir, x: dir > 0 ? vx - 50 : vx + vw + 50, y0: kind === 'owl' ? P.sky[1] + P.sky[3] * rand(0.45, 0.9) : P.fly[0] + rand(-10, 8),
      v: kind === 'owl' ? rand(95, 125) : rand(250, 330), amp: kind === 'owl' ? 9 : 6, flap: kind === 'owl' ? 2.4 : 11, scale: kind === 'owl' ? 0.62 : 0.6 });
  } else if (kind === 'moose') {
    const [a, b, sc] = P.far; const dir = Math.random() < 0.5 ? 1 : -1;
    Object.assign(A, { from: dir > 0 ? a : b, to: dir > 0 ? b : a, scale: sc, s: 0, v: 8.5, plan: [{ to: rand(0.4, 0.6) }, { wait: rand(2.5, 5) }, { to: 1 }], far: true });
  } else {
    const [a, b, sc, back] = P.ground;
    const stop = rand(0.5, 0.8);
    Object.assign(A, { from: a, to: b, scale: sc * (kind === 'hare' ? 1.05 : 1), s: 0, v: kind === 'hare' ? rand(95, 120) : rand(120, 150), hop: kind === 'hare' ? [34, 13] : [20, 8],
      plan: back ? [{ to: stop }, { wait: rand(1.4, 2.8) }, { to: rand(0.82, 1) }, { wait: rand(1.2, 2.4) }, { to: 0 }] : [{ to: stop }, { wait: rand(1.4, 3) }, { to: 1 }] });
  }
  Lr.actor = A; Lr.last = performance.now();
  if (!Lr.raf) Lr.raf = requestAnimationFrame((n) => frame(Lr, n));
}

function step(Lr, A, dt) {
  A.time += dt;
  if (A.fly) {
    A.x += A.dir * A.v * dt;
    const y = A.y0 + Math.sin(A.x * 0.012) * A.amp;
    const up = Math.sin(A.time * A.flap * TAU) > 0;
    A.g.classList.toggle('flap', up);
    A.g.setAttribute('transform', `translate(${A.x.toFixed(1)} ${y.toFixed(1)}) scale(${A.dir * A.scale} ${A.scale})`);
    const [vx, , vw] = Lr.P.view;
    return A.dir > 0 ? A.x > vx + vw + 60 : A.x < vx - 60;
  }
  const len = Math.hypot(A.to[0] - A.from[0], A.to[1] - A.from[1]);
  const cur = A.plan[0];
  let moving = false;
  if (!cur) return true;
  if (cur.wait != null) { cur.wait -= dt; if (cur.wait <= 0) A.plan.shift(); } else {
    const d = Math.sign(cur.to - A.s) || 1;
    A.s += d * (A.v / len) * dt; A.face = d;
    moving = true;
    if ((cur.to - A.s) * d <= 0) { A.s = cur.to; A.plan.shift(); A.phase = 0; }
  }
  const x = A.from[0] + (A.to[0] - A.from[0]) * A.s; const y = A.from[1] + (A.to[1] - A.from[1]) * A.s;
  const fx = (A.face || 1) * Math.sign(A.to[0] - A.from[0] || 1); // kijkrichting op het scherm
  let lift = 0; let rot = 0; let sq = 1;
  if (A.far) {
    A.g.classList.toggle('walk', moving);
    lift = moving ? Math.abs(Math.sin(A.time * 3.4)) * 1.6 : 0;
    // de eland komt uit de nevel en verdwijnt er weer in
    A.g.style.opacity = (0.82 * Math.min(1, A.s / 0.14, (1 - A.s) / 0.14)).toFixed(2);
  } else if (moving) {
    A.phase += (A.v * dt) / A.hop[0];
    const h = Math.abs(Math.sin(A.phase * Math.PI));
    lift = h * A.hop[1]; sq = 0.9 + 0.14 * h; rot = (0.5 - h) * -10;
  } else {
    // even stilzitten: rechtop, snuffelen
    rot = -9 + Math.sin(A.time * 9) * 1.2; sq = 1 + Math.sin(A.time * 5) * 0.015;
  }
  A.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - lift * A.scale).toFixed(1)}) scale(${fx * A.scale} ${A.scale})`);
  A.body.setAttribute('transform', `rotate(${rot.toFixed(1)}) scale(1 ${sq.toFixed(3)})`);
  return !A.plan.length;
}

function frame(Lr, now) {
  Lr.raf = 0;
  if (L !== Lr || !Lr.svg.isConnected) return;
  const A = Lr.actor; if (!A) return;
  const dt = Math.min(0.05, (now - Lr.last) / 1000); Lr.last = now;
  if (step(Lr, A, dt)) { A.g.remove(); Lr.actor = null; schedule(Lr); return; }
  Lr.raf = requestAnimationFrame((n) => frame(Lr, n));
}

// Af en toe, niet de hele tijd: de eerste na een kwart minuut, daarna om de halve tot ruim een minuut.
function schedule(Lr, first = false) {
  clearTimeout(Lr.timer);
  Lr.timer = setTimeout(() => {
    if (L !== Lr || !Lr.svg.isConnected) return;
    if (document.hidden) { schedule(Lr); return; }
    spawn(Lr);
    if (!Lr.actor) schedule(Lr);
  }, (first ? rand(9, 18) : rand(28, 70)) * 1000);
}

/**
 * Zet de levende laag op het landschap in `host` (of werk hem bij voor een nieuwe tijd of plek).
 * Aanroepen na elke keer dat het schilderij opnieuw getekend is.
 */
export function sceneLife(host, loc, t) {
  if (!host || !PLACES[loc]) { stopSceneLife(); return; }
  if (!L || L.host !== host || L.loc !== loc || !L.svg.isConnected) {
    stopSceneLife();
    L = build(host, loc);
    schedule(L, true);
  }
  if (Math.abs(L.t - t) > 1e-4) applyLight(L, t);
}

export function stopSceneLife() {
  if (!L) return;
  clearTimeout(L.timer); cancelAnimationFrame(L.raf);
  L.svg.remove(); L = null;
}

/** Voor het testen: laat nu een dier langskomen ('squirrel', 'hare', 'moose', 'kingfisher', 'owl'). */
export function sceneLifeSpawn(kind) { if (L) { if (L.actor) { L.actor.g.remove(); L.actor = null; } spawn(L, kind); } }
