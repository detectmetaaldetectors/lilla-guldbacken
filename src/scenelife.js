// De levende laag over het landschap boven de pan: licht dat met de tijd van de dag meeloopt
// (zonnestralen, ochtendmist, gouden uur, maan, sterren, noorderlicht, vuurvliegjes) en dieren
// die af en toe langskomen (eekhoorn, haas, eland in de verte, ijsvogel, uil).
// De laag staat los van het schilderij eronder: dat wordt bij elke stap opnieuw getekend,
// deze laag blijft staan, zodat bewegingen niet steeds opnieuw beginnen.
// De dieren lopen ín het landschap: waar een stam, rots of varen uit het schilderij dichterbij staat
// dan het dier, wordt het dier daar onzichtbaar gemaakt (een masker per diepte, zie sceneplaces.js).
// Maten: dezelfde eenheden als het schilderij (900 breed), zie PAINTED in scenes.js.
import { lightFor } from './titlefx.js';
import { art, hasArt } from './art.js';
import { petSpot } from './scenes.js';
import { PLACES, PAINT, DEPTH, depthOf, coversOver, restPoint } from './sceneplaces.js';

const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16); const pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/* ---- geschilderde dieren (Nano Banana, uitgeknipt uit de roze vellen; zie assets/game/wild-*.webp) ---- */
// Alle dieren kijken naar rechts. SIZES: breedte en hoogte van elk plaatje. Hoe hoog een dier in het landschap is,
// staat in PAINT (sceneplaces.js).
const SIZES = {
  squirrel: [[176, 86], [152, 104], [98, 102]], hare: [[176, 89], [129, 109], [96, 130]], snowhare: [[176, 89], [129, 110], [96, 130]],
  // vos: lopen, draven, staan, sluipen, zitten; poolvos: lopen, draven, staan
  fox: [[176, 97], [167, 94], [146, 112], [173, 71], [101, 119]], arcticfox: [[176, 94], [167, 90], [145, 108]],
  roe: [[151, 140], [176, 139], [136, 102]], badger: [[176, 84], [157, 80], [111, 107]],
  // eland en rendier: vier stappen en stilstaan
  moose: [[174, 163], [171, 160], [176, 160], [168, 164], [158, 171]], reindeer: [[162, 171], [159, 169], [163, 168], [155, 171], [146, 176]],
  // vogels: vleugels omhoog, half, omlaag
  kingfisher: [[173, 137], [176, 108], [175, 124]], owl: [[149, 155], [163, 122], [176, 128]], snowyowl: [[149, 155], [163, 122], [176, 128]],
};


// De kat en de hond lopen met hun eigen geschilderde plaatjes (vier stappen). Maten ten opzichte
// van de hoogte van de zittende kat; off = waar de hond zit ten opzichte van de kat.
const PET = {
  cat: { sitW: 150 / 256, sitH: 1, walkW: 1, walkH: 0.92, v: 50, off: 0 },
  dog: { sitW: (1.2 * 154) / 256, sitH: 1.2, walkW: (1.2 * 66) / 62, walkH: (1.2 * 52) / 62, v: 66, off: -1.05 },
};
const FLYERS = ['kingfisher', 'owl', 'snowyowl'];
const FAR = ['moose', 'reindeer'];

// Wanneer een dier kan komen: w = hoe vaak (gewicht), gegeven ochtend, gouden uur en nacht (elk 0..1).
const WHEN = {
  squirrel: (m, g, n) => (n < 0.25 ? 1.2 : 0),
  hare: (m, g, n) => 0.5 + m + g * 0.8,
  moose: (m, g, n) => 0.25 + m * 1.1 + g * 0.9 + n * 0.4,
  kingfisher: (m, g, n) => (n < 0.2 ? 0.9 : 0),
  owl: (m, g, n) => (n > 0.55 ? 1.6 : 0),
  fox: (m, g, n) => 0.5 + m * 0.6 + g + n * 0.8,
  reindeer: (m, g, n) => 1 + m + g * 0.8,
  snowhare: (m, g, n) => 0.5 + m + g * 0.8,
  arcticfox: (m, g, n) => 0.6 + m * 0.6 + g + n * 0.8,
  snowyowl: (m, g, n) => 0.7 + n,
  roe: (m, g, n) => 0.4 + m * 1.2 + g,
  badger: (m, g, n) => 0.1 + g * 0.8 + n * 1.4,
};

const el = (name, attrs = {}, html = '') => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (html) e.innerHTML = html;
  return e;
};

let L = null; // de ene levende laag die er tegelijk is
let showCover = false; // testweergave van de voorwerpen aan of uit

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
  if (P.fireflies) {
    for (let i = 0; i < 9; i++) {
      const x = vx + rand(0.06, 0.94) * vw; const y = vy + rand(0.45, 0.92) * vh;
      s += `<g class="sl-fly ${i % 2 ? 'b' : ''}" style="animation-duration:${rand(5, 9).toFixed(1)}s;animation-delay:${(-rand(0, 8)).toFixed(1)}s"><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="7" fill="#e6ff9a" opacity=".22"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="2.3" fill="#f2ffbf"/></g>`;
    }
  }
  if (P.meteors) {
    // vallende sterren: af en toe een streep door de lucht
    for (let i = 0; i < 2; i++) { const x = sx + sw * (0.35 + 0.4 * i) + rand(-40, 40); const y = sy + rand(4, 20); s += `<line class="sl-meteor" style="animation-duration:${13 + i * 9}s;animation-delay:${-i * 5 - 2}s" x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x + 36).toFixed(0)}" y2="${(y - 15).toFixed(0)}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`; }
  }
  s += '</g>';
  if (P.motes) {
    // stofjes die in het zonlicht dwarrelen
    const [ax, ay, aw, ah] = P.motes;
    s += '<g class="sl-motes">';
    for (let i = 0; i < 14; i++) s += `<circle class="sl-mote" style="animation-duration:${rand(7, 13).toFixed(1)}s;animation-delay:${(-rand(0, 12)).toFixed(1)}s" cx="${(ax + Math.random() * aw).toFixed(0)}" cy="${(ay + Math.random() * ah).toFixed(0)}" r="${rand(1.5, 2.8).toFixed(1)}" fill="#fff7d0"/>`;
    s += '</g>';
  }
  if (P.smoke) {
    // rook uit de schoorstenen
    s += '<g class="sl-smokes">';
    for (const [cx, cy] of P.smoke) for (let i = 0; i < 3; i++) s += `<circle class="sl-smoke" style="animation-delay:${-i * 2.4}s" cx="${cx}" cy="${cy}" r="10" fill="#f6f3ec"/>`;
    s += '</g>';
  }
  // De dieren, per diepte in een eigen groep. Een masker maakt ze onzichtbaar achter de voorwerpen die
  // dichterbij staan: wit = te zien, zwart (het voorwerp, met een zachte rand) = verborgen.
  // Er wordt niets over het schilderij heen getekend, dus de kleur van dag en nacht blijft kloppen.
  const box = `x="${vx}" y="${vy}" width="${vw}" height="${vh}"`;
  const shape = (c, extra = '') => `<polygon points="${c.pts.map((p) => p.join(',')).join(' ')}"${extra}/>`;
  // Het precieze masker per diepte is een plaatje dat uit het schilderij zelf is gehaald (tools/cover-masks.mjs).
  // Is dat plaatje er (nog) niet, dan doet de grove omtrek dienst.
  const cut = (cz, list) => (hasArt(`cover-${loc}-${cz}`)
    ? `<image href="${art(`cover-${loc}-${cz}`)}" ${box} preserveAspectRatio="none"/>`
    : `<g filter="url(#slsoft)" fill="#000">${list.filter((c) => c.z === cz).map((c) => shape(c)).join('')}</g>`);
  let masks = `<filter id="slsoft" filterUnits="userSpaceOnUse" ${box}><feGaussianBlur stdDeviation="1.2"/></filter>`;
  s += '<g class="sl-animals">';
  for (const z of [...new Set(Object.values(DEPTH))].sort((a, b) => a - b)) {
    const over = coversOver(P, z);
    if (over.length) masks += `<mask id="slm${z}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/>${[...new Set(over.map((c) => c.z))].map((cz) => cut(cz, over)).join('')}</mask>`;
    s += `<g class="sl-depth" data-z="${z}"${over.length ? ` mask="url(#slm${z})"` : ''}></g>`;
  }
  s += '</g>';
  // testweergave (alleen bij npm run dev): de omtrekken gekleurd over het schilderij, zie sceneLifeCover
  if (import.meta.env.DEV) {
    const tint = { 15: '#b04fff', 25: '#2f7bff', 40: '#ff9a1f', 50: '#ff2f4f' };
    s += '<g class="sl-cover-debug">';
    for (const cz of [...new Set((P.cover || []).map((c) => c.z))]) {
      masks += `<filter id="sldbg${cz}"><feFlood flood-color="${tint[cz]}"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
      if (hasArt(`cover-${loc}-${cz}`)) s += `<image href="${art(`cover-${loc}-${cz}`)}" ${box} preserveAspectRatio="none" filter="url(#sldbg${cz})" opacity=".6"/>`;
    }
    s += `${(P.cover || []).map((c) => shape(c, ` fill="none" stroke="${tint[c.z]}" stroke-width="1"`)).join('')}</g>`;
  }
  svg.innerHTML = s.replace('</defs>', masks + '</defs>');
  svg.classList.toggle('show-cover', showCover);
  host.appendChild(svg);
  return { host, svg, loc, P, t: -1, timer: 0, raf: 0, actor: null, last: 0, pets: {} };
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
  if (q('.sl-motes')) q('.sl-motes').style.opacity = (day * (0.45 + 0.55 * Math.max(m, g))).toFixed(3);
  if (q('.sl-smokes')) q('.sl-smokes').style.opacity = (0.9 - 0.45 * n).toFixed(3);
}

/* ---- dieren ---- */
function pick(Lr) {
  const { morning, golden, night } = light(Lr.t);
  const list = Lr.P.animals.map((k) => [k, WHEN[k](morning, golden, night)]).filter(([, w]) => w > 0);
  // de kat en de hond lopen ook af en toe een stukje (niet als ze sip zijn)
  for (const who of ['cat', 'dog']) if (Lr.pets[who] === 'ok' && Lr.P.pet && petSpot(Lr.loc)) list.push([who, 1]);
  let r = Math.random() * list.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
  return list.length ? list[0][0] : null;
}

// Welk stuk van het schilderij is te zien? Op een telefoon is de strook laag en valt de boven- en
// onderkant weg. Geeft de bovenste en onderste zichtbare hoogte terug.
function visible(Lr) {
  const [, vy, vw, vh] = Lr.P.view;
  const r = Lr.host.getBoundingClientRect();
  if (!r.width || !r.height) return [vy, vy + vh];
  const seen = Math.min(vh, (r.height / r.width) * vw);
  return [vy + (vh - seen) / 2, vy + (vh + seen) / 2];
}

function spawn(Lr, kind = pick(Lr)) {
  if (!kind || Lr.actor || !(PET[kind] || PAINT[kind])) return;
  const P = Lr.P; const [vx, , vw] = P.view;
  const [top, bottom] = visible(Lr);
  // een pad dat onder de rand van de strook valt, schuift omhoog tot het dier helemaal te zien is
  const lift = (a, b) => { const d = Math.min(0, bottom - 3 - Math.max(a[1], b[1])); return [[a[0], a[1] + d], [b[0], b[1] + d]]; };
  const isOwl = kind === 'owl' || kind === 'snowyowl'; const isHare = kind === 'hare' || kind === 'snowhare'; const isFox = kind === 'fox' || kind === 'arcticfox';
  const g = el('g', { class: `sl-animal sl-${kind}` }, PET[kind] ? '' : '<image/>');
  Lr.svg.querySelector(`.sl-depth[data-z="${depthOf(kind)}"]`).appendChild(g);
  const A = { kind, g, body: g.firstChild, time: 0, phase: 0, dist: 0 };
  const paint = PAINT[kind];
  // k = van beeldpunten van het plaatje naar eenheden van het schilderij
  if (paint) Object.assign(A, { paint: true, img: g.firstChild, k: paint.h / SIZES[kind][paint.ref][1] });
  if (PET[kind]) {
    // het zittende dier in het schilderij verdwijnt even; dit is hetzelfde dier dat een stukje loopt
    const [cx, by, h] = petSpot(Lr.loc); const d = PET[kind];
    const from = [cx + d.off * h, by]; const to = [P.pet[0] + d.off * h * 0.4, P.pet[1]];
    g.innerHTML = `<ellipse cx="0" cy="-2" rx="${(h * 0.32).toFixed(1)}" ry="4.5" fill="#000" opacity=".25"/><image/>`;
    Object.assign(A, { pet: true, img: g.lastChild, h, from, to, s: 0, v: d.v, dist: 0, plan: [{ wait: 0.4 }, { to: 1 }, { wait: rand(2, 4.5) }, { to: 0 }, { wait: 0.3 }] });
    Lr.host.classList.add(`pet-out-${kind}`);
  } else if (FLYERS.includes(kind)) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    Object.assign(A, { fly: true, dir, x: dir > 0 ? vx - 50 : vx + vw + 50, y0: isOwl ? (P.owl ? rand(P.owl[0], P.owl[1]) : P.sky[1] + P.sky[3] * rand(0.45, 0.9)) : P.fly[0] + rand(-10, 8),
      v: isOwl ? rand(95, 125) : rand(250, 330), amp: isOwl ? 9 : 6, flap: isOwl ? 2.4 : 11, scale: isOwl ? 0.62 : 0.6 });
  } else if (FAR.includes(kind)) {
    const [a, b] = lift(P.far[0], P.far[1]); const sc = P.far[2] * (kind === 'reindeer' ? 1.1 : 1); const dir = Math.random() < 0.5 ? 1 : -1;
    Object.assign(A, { from: dir > 0 ? a : b, to: dir > 0 ? b : a, scale: sc, s: 0, v: kind === 'reindeer' ? 12 : 8.5, plan: [{ to: rand(0.4, 0.6) }, { wait: rand(2.5, 5) }, { to: 1 }], far: true });
    // de geschilderde eland loopt in vier stappen en staat stil op het vijfde plaatje
    if (paint) {
      A.k *= sc; A.v = kind === 'reindeer' ? 18 : 15;
      const walk = { f: [0, 1, 2, 3], stride: kind === 'reindeer' ? 7 : 8 };
      A.plan = [{ to: rand(0.4, 0.6), ...walk }, { wait: rand(2.5, 5), f: 4 }, { to: 1, ...walk }];
      // rendieren komen als kudde: drie achter elkaar, de achterste iets kleiner (verder weg)
      if (kind === 'reindeer') {
        g.innerHTML = '<image/><image/><image/>';
        const gap = 150 * A.k;
        A.herd = [...g.children].map((img, j) => ({ img, dx: -(2 - j) * gap, dy: [-1.5, 1, 0][j], sc: [0.84, 0.92, 1][j], off: j }));
        A.slope = (A.to[1] - A.from[1]) / ((A.to[0] - A.from[0]) || 1); // de kudde volgt de helling van de route
      }
    }
  } else {
    const [a, b] = lift(P.ground[0], P.ground[1]); const [, , sc, back] = P.ground;
    const stop = PAINT[kind] ? restPoint(P, kind, Math.random) : rand(0.5, 0.8); // stilhouden waar het dier te zien is
    Object.assign(A, { from: a, to: b, scale: sc * (isHare ? 1.05 : 1), s: 0, v: isHare ? rand(95, 120) : rand(120, 150), hop: isHare ? [34, 13] : [20, 8],
      plan: back ? [{ to: stop }, { wait: rand(1.4, 2.8) }, { to: rand(0.82, 1) }, { wait: rand(1.2, 2.4) }, { to: 0 }] : [{ to: stop }, { wait: rand(1.4, 3) }, { to: 1 }] });
    // een vos draaft: lage, lange passen, en hij gaat niet rechtop zitten
    if (paint) {
      A.k *= sc / 0.5;
      const end = back ? 0 : 1; const w = (a0, b0, fr = 2) => ({ wait: rand(a0, b0), f: fr }); const trot = { f: [0, 1], stride: 16 };
      if (kind === 'squirrel') { const hop = [24, 8]; A.v = rand(120, 150); A.plan = back ? [{ to: stop, hop }, w(1.4, 2.8), { to: rand(0.85, 1), hop }, w(1.2, 2.4), { to: 0, hop }] : [{ to: stop, hop }, w(1.4, 3), { to: 1, hop }]; }
      else if (isHare) { const hop = [40, 12]; A.v = rand(95, 120); A.plan = [{ to: stop, hop }, w(1.6, 3.2), { to: end, hop }]; }
      // vos: aan komen lopen, het laatste stuk sluipen, even zitten en weer verder
      else if (kind === 'fox') { A.v = rand(62, 76); A.plan = [{ to: stop - 0.16, ...trot }, { to: stop, f: [3], v: 30 }, w(2, 4, 4), { to: end, ...trot }]; }
      // poolvos: draaft aan, blijft even staan kijken en draaft verder
      else if (isFox) { A.v = rand(66, 80); A.plan = [{ to: stop, ...trot }, w(2, 4), { to: end, ...trot }]; }
      // ree: rustig aan komen lopen, grazen, en dan met sprongen weg
      else if (kind === 'roe') { A.v = 52; A.plan = [{ to: stop, f: [0] }, w(3, 5.5), { to: end, f: [1], hop: [80, 15], v: 210 }]; }
      // das: scharrelt, snuffelt aan de grond, gaat even zitten
      else { A.v = 40; A.plan = [{ to: stop - 0.1, f: [0] }, { to: stop, f: [1], v: 18 }, w(1.8, 3.5), { to: end, f: [0] }]; }
    }
  }
  // vogels blijven binnen het zichtbare stuk
  if (A.fly) A.y0 = Math.max(top + 16, Math.min(bottom - 14, A.y0));
  Lr.actor = A; Lr.last = performance.now();
  if (!Lr.raf) Lr.raf = requestAnimationFrame((n) => frame(Lr, n));
}

// Zet het plaatje van een geschilderd dier (voeten op de grond; vogels om hun midden).
function paintPose(A, i) {
  if (A.frame === i) return;
  A.frame = i;
  // een kudde: elk dier loopt een stap uit de maat met de anderen
  const list = A.herd || [{ img: A.img, dx: 0, dy: 0, sc: 1, off: 0 }];
  for (const m of list) {
    const fi = A.herd && i < 4 ? (i + m.off) % 4 : i;
    const [pw, ph] = SIZES[A.kind][fi]; const w = pw * A.k * m.sc; const h = ph * A.k * m.sc;
    const tilt = (A.slope || 0) * (A.fx || 1) * m.dx; // een dier dat achteraan loopt, staat een stukje verder op de helling
    const a = { href: art(`wild-${A.kind}-${fi + 1}`), x: m.dx - w / 2, y: (A.fly ? -h / 2 : -h) + m.dy + tilt, width: w, height: h };
    for (const [k, v] of Object.entries(a)) m.img.setAttribute(k, v);
  }
}

// Zet het plaatje van de kat of de hond: zittend, of een van de vier stappen.
function petPose(A, frame) {
  if (A.frame === frame) return;
  A.frame = frame;
  const d = PET[A.kind]; const sit = frame === 0;
  const w = (sit ? d.sitW : d.walkW) * A.h; const hh = (sit ? d.sitH : d.walkH) * A.h;
  const a = { href: art(sit ? A.kind : `${A.kind}-walk${frame}`), x: -w / 2, y: -hh, width: w, height: hh };
  for (const [k, v] of Object.entries(a)) A.img.setAttribute(k, v);
}

function step(Lr, A, dt) {
  A.time += dt;
  if (A.fly) {
    A.x += A.dir * A.v * dt;
    const y = A.y0 + Math.sin(A.x * 0.012) * A.amp;
    const up = Math.sin(A.time * A.flap * TAU) > 0;
    if (A.paint) {
      // vleugels omhoog, half, omlaag, half
      paintPose(A, [0, 1, 2, 1][Math.floor(A.time * (A.flap > 5 ? 15 : 5.5)) % 4]); // de uil slaat traag
      A.g.setAttribute('transform', `translate(${A.x.toFixed(1)} ${y.toFixed(1)}) scale(${A.dir} 1)`);
    } else {
      A.g.classList.toggle('flap', up);
      A.g.setAttribute('transform', `translate(${A.x.toFixed(1)} ${y.toFixed(1)}) scale(${A.dir * A.scale} ${A.scale})`);
    }
    const [vx, , vw] = Lr.P.view;
    return A.dir > 0 ? A.x > vx + vw + 60 : A.x < vx - 60;
  }
  const len = Math.hypot(A.to[0] - A.from[0], A.to[1] - A.from[1]);
  const cur = A.plan[0];
  let moving = false;
  if (!cur) return true;
  const v = cur.v || A.v;
  if (cur.wait != null) { cur.wait -= dt; if (cur.wait <= 0) A.plan.shift(); } else {
    const d = Math.sign(cur.to - A.s) || 1;
    A.s += d * (v / len) * dt; A.face = d;
    moving = true;
    if ((cur.to - A.s) * d <= 0) { A.s = cur.to; A.plan.shift(); A.phase = 0; }
  }
  const x = A.from[0] + (A.to[0] - A.from[0]) * A.s; const y = A.from[1] + (A.to[1] - A.from[1]) * A.s;
  const fx = (A.face || 1) * Math.sign(A.to[0] - A.from[0] || 1); // kijkrichting op het scherm
  A.fx = fx;
  let lift = 0; let rot = 0; let sq = 1;
  if (A.pet) {
    if (moving) A.dist += A.v * dt;
    petPose(A, moving ? 1 + (Math.floor(A.dist / 15) % 4) : 0);
    const bob = moving ? Math.abs(Math.sin((A.dist / 15) * Math.PI)) * 1.5 : 0;
    // zittend kijkt het dier zoals in het schilderij; lopend in de looprichting
    A.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - bob).toFixed(1)}) scale(${moving ? fx : 1} 1)`);
    return !A.plan.length;
  }
  if (A.paint) {
    let f = cur.f ?? 0;
    if (moving && cur.hop) {
      // een sprong: gestrekt in de lucht, ineengedoken bij het neerkomen
      A.phase += (v * dt) / cur.hop[0];
      const ph = A.phase % 1;
      lift = Math.sin(ph * Math.PI) * cur.hop[1];
      f = cur.f ? cur.f[0] : (ph < 0.55 ? 0 : 1);
    } else if (moving) {
      const stride = cur.stride || 12;
      A.dist += v * dt;
      f = cur.f[Math.floor(A.dist / stride) % cur.f.length];
      if (cur.f.length === 1) lift = Math.abs(Math.sin((A.dist / stride) * Math.PI)) * 1.3; // lichte deining per stap
    }
    paintPose(A, f);
    // de eland komt uit de nevel en verdwijnt er weer in
    if (A.far) A.g.style.opacity = (0.92 * Math.min(1, A.s / 0.14, (1 - A.s) / 0.14)).toFixed(2);
    A.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - lift).toFixed(1)}) scale(${fx} 1)`);
    return !A.plan.length;
  }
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
    rot = A.still ? 0 : -9 + Math.sin(A.time * 9) * 1.2; sq = 1 + Math.sin(A.time * 5) * 0.015;
  }
  A.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - lift * A.scale).toFixed(1)}) scale(${fx * A.scale} ${A.scale})`);
  A.body.setAttribute('transform', `rotate(${rot.toFixed(1)}) scale(1 ${sq.toFixed(3)})`);
  return !A.plan.length;
}

// Haal het dier weg dat nu in beeld is (de zittende kat of hond komt dan weer terug).
function drop(Lr) {
  if (Lr.actor) Lr.actor.g.remove();
  Lr.actor = null;
  Lr.host.classList.remove('pet-out-cat', 'pet-out-dog');
}

function frame(Lr, now) {
  Lr.raf = 0;
  if (L !== Lr || !Lr.svg.isConnected) return;
  const A = Lr.actor; if (!A) return;
  const dt = Math.min(0.05, (now - Lr.last) / 1000); Lr.last = now;
  if (step(Lr, A, dt)) { drop(Lr); schedule(Lr); return; }
  Lr.raf = requestAnimationFrame((n) => frame(Lr, n));
}

// Af en toe, niet de hele tijd: de eerste meteen bij het begin, daarna om de halve tot ruim een minuut.
// Is de strook nu echt te zien (niet achter het beginscherm, een brief of een ander venster)?
function shown(Lr) {
  const r = Lr.host.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && Lr.host.contains(top);
}

function schedule(Lr, first = false, wait = (first ? rand(1.2, 2.2) : rand(28, 70)) * 1000) {
  clearTimeout(Lr.timer);
  Lr.timer = setTimeout(() => {
    if (L !== Lr || !Lr.svg.isConnected) return;
    if (document.hidden) { schedule(Lr, first); return; }
    // het eerste dier wacht tot je de beek ook echt ziet
    if (first && !shown(Lr)) { schedule(Lr, true, 700); return; }
    // het eerste dier is dat van de plek zelf (in Ädelfors de ijsvogel), als het op dit uur past
    const k = first && Lr.P.first; const { morning, golden, night } = light(Lr.t);
    spawn(Lr, k && WHEN[k](morning, golden, night) > 0 ? k : undefined);
    if (!Lr.actor) schedule(Lr);
  }, wait);
}

/**
 * Zet de levende laag op het landschap in `host` (of werk hem bij voor een nieuwe tijd of plek).
 * Aanroepen na elke keer dat het schilderij opnieuw getekend is.
 */
export function sceneLife(host, loc, t, pets = {}) {
  if (!host || !PLACES[loc]) { stopSceneLife(); return; }
  if (!L || L.host !== host || L.loc !== loc || !L.svg.isConnected) {
    stopSceneLife();
    L = build(host, loc);
    schedule(L, true);
  }
  L.pets = pets;
  // een dier dat sip is geworden, loopt niet verder
  if (L.actor?.pet && pets[L.actor.kind] !== 'ok') drop(L);
  if (Math.abs(L.t - t) > 1e-4) applyLight(L, t);
}

export function stopSceneLife() {
  if (!L) return;
  clearTimeout(L.timer); cancelAnimationFrame(L.raf);
  drop(L); L.svg.remove(); L = null;
}

/** Voor het testen: toon de voorwerpen gekleurd (paars = diepte 15, blauw = 25, oranje = 40, rood = 50). */
export function sceneLifeCover(on = true) { showCover = !!on; if (L) L.svg.classList.toggle('show-cover', showCover); }

/** Voor het testen: laat nu een dier langskomen ('squirrel', 'fox', 'reindeer', 'cat', 'dog', ...). */
export function sceneLifeSpawn(kind) { if (L) { drop(L); spawn(L, kind); } }
