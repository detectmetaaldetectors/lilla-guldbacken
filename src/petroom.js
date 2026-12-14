// De dieren in de kamer: losse geschilderde houdingen die door de kamer bewegen.
// De regels (wie blij is, wat er gekocht is) komen uit pets.js; hier staat alleen het gedrag.
import { art } from './art.js';
import { ROOM, PET_SPOT } from './scenes.js';
import { mood, owns } from './pets.js';

const NS = 'http://www.w3.org/2000/svg';
const frames = (who) => [1, 2, 3, 4].map((i) => `${who}-walk${i}`);
// Houdingen: plaatje, breedte en hoogte in de kamer (700 x 300)
const POSE = {
  cat: {
    sit: { img: 'cat', w: 29, h: 50 }, walk: { imgs: frames('cat'), w: 50, h: 46 }, eat: { img: 'cat-eat', w: 54, h: 33 },
    play: { img: 'cat-play', w: 54, h: 37 }, scratch: { img: 'cat-scratch', w: 58, h: 54 }, nap: { img: 'cat-sleep', w: 52, h: 30 },
    bed: { img: 'furn-catbed', w: 72, h: 66 }, sad: { img: 'cat-sad', w: 50, h: 40 },
  },
  dog: {
    sit: { img: 'dog', w: 37, h: 62 }, walk: { imgs: frames('dog'), w: 66, h: 52 }, eat: { img: 'dog-eat', w: 65, h: 42 },
    play: { img: 'dog-play', w: 61, h: 56 }, nap: { img: 'dog-lie', w: 65, h: 54 },
    bed: { img: 'dog-bed', w: 70, h: 50 }, sad: { img: 'dog-sad', w: 64, h: 32 },
  },
};
// Iets groter dan de plaatjes op het vel, zodat de dieren op een telefoon goed te zien zijn (de mandjes blijven zoals ze staan)
for (const who of ['cat', 'dog']) for (const [k, P] of Object.entries(POSE[who])) if (k !== 'bed') { P.w = Math.round(P.w * 1.15); P.h = Math.round(P.h * 1.15); }
const SPEED = { cat: 34, dog: 42 }; // eenheden per seconde
const STRIDE = { cat: 6.5, dog: 7.5 }; // afstand per loopplaatje, zodat de poten niet glijden
const [FY0, FY1] = ROOM.floor;
const rand = (a, b) => a + Math.random() * (b - a);
const bottom = (k) => PET_SPOT[k][1] + PET_SPOT[k][3];
const midX = (k) => PET_SPOT[k][0] + PET_SPOT[k][2] / 2;

// Wat een dier kan gaan doen. x, y = waar de onderkant-midden van de houding komt. hide = spullen die in het plaatje zitten.
function options(who, state, now, a) {
  const p = state.pets[who];
  const out = [{ pose: 'sit', x: rand(60, 640), y: rand(FY0, FY1), dur: rand(3, 7), w: 3 }];
  out.push({ pose: 'nap', x: rand(80, 620), y: rand(FY0 + 4, FY1), dur: rand(6, 11), w: 1.2, z: true });
  if (p.food > 0 && now > (a.ateAt || 0) + 40) {
    out.push(who === 'cat'
      ? { pose: 'eat', x: 176 - POSE.cat.eat.w / 2, y: bottom('waterbowl'), dur: rand(4, 6), w: 2.5, hide: ['waterbowl'], ate: true }
      : { pose: 'eat', x: 238 - POSE.dog.eat.w / 2, y: bottom('dogbowl'), dur: rand(4, 6), w: 2.5, hide: ['dogbowl'], ate: true });
  }
  if (who === 'cat' && owns(state, 'cat', 'mouse')) out.push({ pose: 'play', x: midX('mouse'), y: 296, dur: rand(4, 7), w: 2.5, hide: ['mouse'], wiggle: true });
  if (who === 'cat' && owns(state, 'cat', 'scratch')) out.push({ pose: 'scratch', x: midX('scratch') - 15, y: bottom('scratch'), dur: rand(3, 5), w: 2, hide: ['scratch'], wiggle: true });
  if (who === 'dog' && owns(state, 'dog', 'ball')) out.push({ pose: 'play', x: midX('ball') - 21, y: 296, dur: rand(4, 7), w: 2.5, hide: ['ball'], wiggle: true });
  return out;
}
const pick = (list) => {
  let r = Math.random() * list.reduce((s, o) => s + o.w, 0);
  for (const o of list) { r -= o.w; if (r <= 0) return o; }
  return list[0];
};
// Slaapplek voor de nacht
function bedtime(who, state) {
  const bedId = who === 'cat' ? 'catbed' : 'dogbed';
  if (owns(state, who, bedId)) return { pose: 'bed', x: midX(bedId), y: bottom(bedId), hide: [bedId], z: true, night: true };
  return { pose: 'nap', x: who === 'cat' ? 150 : 500, y: 294, z: true, night: true };
}
const sadSpot = (who) => ({ pose: 'sad', x: who === 'cat' ? 120 : 520, y: 295, sad: true });
const isNight = (state) => state.t >= 0.86;

// Onthoudt waar de dieren waren, zodat ze niet verspringen als het scherm opnieuw wordt getekend
const actors = {};

/**
 * Zet de dieren in de kamer en laat ze bewegen. Geeft een functie terug die de beweging stopt.
 * svg = de kamer (met <g id="room-pets">), state = de spelstand, onPet(who) = er is op een dier getikt.
 */
export function startPetRoom(svg, { state, onPet }) {
  const layer = svg.querySelector('#room-pets');
  if (!layer) return () => {};
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const list = [];
  for (const who of ['cat', 'dog']) {
    if (!state.pets[who]) { delete actors[who]; continue; }
    const a = actors[who] || (actors[who] = { who, x: who === 'cat' ? 250 : 470, y: 292, pose: 'sit', flip: 1, dist: 0, until: 0, act: null, goal: null });
    a.g = document.createElementNS(NS, 'g');
    a.g.setAttribute('class', 'room-pet'); a.g.dataset.who = who;
    a.im = document.createElementNS(NS, 'image');
    a.im.setAttribute('preserveAspectRatio', 'xMidYMax meet');
    a.g.appendChild(a.im);
    a.g.addEventListener('click', (e) => {
      e.stopPropagation();
      // een lopend dier blijft even staan als je het aait
      if (a.goal) { a.goal = null; a.pose = 'sit'; a.act = { pose: 'sit', x: a.x, y: a.y }; a.until = performance.now() / 1000 + 1.8; }
      hearts(a); onPet(who);
    });
    layer.appendChild(a.g);
    a.shown = null;
    list.push(a);
  }

  const setHidden = () => {
    const hidden = new Set(list.flatMap((a) => (a.act && !a.goal ? a.act.hide || [] : [])));
    svg.querySelectorAll('[data-item]').forEach((el) => el.setAttribute('visibility', hidden.has(el.dataset.item) ? 'hidden' : 'visible'));
  };
  const draw = (a, time) => {
    const P = POSE[a.who][a.pose];
    const img = P.imgs ? P.imgs[Math.floor(a.dist / STRIDE[a.who]) % 4] : P.img;
    if (a.shown !== img) {
      a.shown = img;
      a.im.setAttribute('href', art(img));
      a.im.setAttribute('x', -P.w / 2); a.im.setAttribute('y', -P.h);
      a.im.setAttribute('width', P.w); a.im.setAttribute('height', P.h);
    }
    let sy = 1; let dy = 0; let rot = 0;
    if (!still) {
      if (a.pose === 'walk') dy = -Math.abs(Math.sin((a.dist / STRIDE[a.who]) * Math.PI / 2)) * 1.2; // lichte deining per stap
      else if (a.act?.wiggle && !a.goal) rot = Math.sin(time * 9) * 2.5;
      else sy = 1 + Math.sin(time * (a.act?.z ? 1.6 : 2.4) + (a.who === 'cat' ? 0 : 1.3)) * 0.012; // ademen
    }
    a.g.setAttribute('transform', `translate(${a.x.toFixed(1)} ${(a.y + dy).toFixed(1)}) rotate(${rot.toFixed(2)}) scale(${a.flip} ${sy.toFixed(4)})`);
  };
  const settle = (a, act) => { a.act = act; a.goal = null; a.pose = act.pose; a.x = act.x; a.y = act.y; a.flip = 1; };
  // Kiest wat het dier nu gaat doen
  const decide = (a, now) => {
    const m = mood(state.pets[a.who]);
    const act = m === 'sad' ? sadSpot(a.who) : isNight(state) ? bedtime(a.who, state) : pick(options(a.who, state, now, a));
    a.until = now + (act.dur || 5);
    if (act.sad && a.act?.sad) return;
    if (act.night && a.act?.night && a.act.pose === act.pose) return;
    a.act = act; a.goal = act;
  };
  const step = (a, now, dt) => {
    const fixed = a.act && !a.goal && (a.act.sad || a.act.night);
    const wantSad = mood(state.pets[a.who]) === 'sad';
    // tijd om iets anders te doen, of de toestand is omgeslagen (nacht, sip)
    if (!a.act || (!a.goal && (now >= a.until || (fixed && (a.act.sad ? !wantSad : !isNight(state))) || (!fixed && (wantSad || isNight(state)))))) {
      const was = a.act;
      decide(a, now);
      if (was !== a.act) setHidden();
    }
    if (a.goal) {
      const dx = a.goal.x - a.x; const dy = a.goal.y - a.y; const d = Math.hypot(dx, dy);
      const stepLen = SPEED[a.who] * dt;
      if (d <= stepLen) {
        a.x = a.goal.x; a.y = a.goal.y; a.pose = a.goal.pose; a.flip = 1; a.goal = null;
        a.until = now + (a.act.dur || 5);
        if (a.act.ate) a.ateAt = now;
        setHidden();
      } else {
        a.pose = 'walk'; a.x += (dx / d) * stepLen; a.y += (dy / d) * stepLen; a.dist += stepLen;
        if (Math.abs(dx) > 0.5) a.flip = dx < 0 ? -1 : 1;
      }
    }
  };
  // hartjes bij aaien, zzz bij slapen
  function float(a, text, color) {
    const tEl = document.createElementNS(NS, 'text');
    tEl.textContent = text;
    tEl.setAttribute('class', 'pet-float');
    tEl.setAttribute('x', (a.x + rand(-8, 8)).toFixed(1)); tEl.setAttribute('y', (a.y - POSE[a.who][a.pose].h - 2).toFixed(1));
    tEl.setAttribute('fill', color);
    layer.appendChild(tEl);
    setTimeout(() => tEl.remove(), 1400);
  }
  function hearts(a) { float(a, '♥', '#e2445c'); setTimeout(() => float(a, '♥', '#e2445c'), 220); }

  if (still) {
    // minder beweging: elk dier staat stil in een passende houding
    for (const a of list) {
      const m = mood(state.pets[a.who]);
      settle(a, m === 'sad' ? sadSpot(a.who) : isNight(state) ? bedtime(a.who, state) : { pose: 'sit', x: a.who === 'cat' ? 250 : 470, y: 292 });
      draw(a, 0);
    }
    setHidden();
    return () => {};
  }

  let raf = 0; let last = performance.now(); let zAt = 0; let order = '';
  const now0 = last / 1000;
  for (const a of list) {
    // na opnieuw tekenen: verder waar het dier was; iets wat niet meer kan (bijv. verkocht) vervalt vanzelf bij de volgende keuze
    if (!a.act) { a.until = now0 + rand(1, 3); a.act = { pose: 'sit', x: a.x, y: a.y }; }
    draw(a, now0);
  }
  setHidden();
  const tick = (ms) => {
    const dt = Math.min(0.1, (ms - last) / 1000); last = ms; const now = ms / 1000;
    for (const a of list) { step(a, now, dt); draw(a, now); }
    const o = [...list].sort((p, q) => p.y - q.y).map((a) => a.who).join();
    if (o !== order) { order = o; for (const who of o.split(',')) layer.appendChild(actors[who].g); }
    if (now > zAt) { zAt = now + 1.6; for (const a of list) if (a.act?.z && !a.goal) float(a, 'z', '#fff'); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
