// Net genoeg browser om de goudpan (src/pan.js) in Node te laten draaien.
// Roep installFakeDom() aan vóór het laden: const { Pan } = await import('../src/pan.js').
import * as nodeModule from 'node:module';

/**
 * Een 2D-context die elke opdracht aanneemt en niets tekent. Eén ding weigert hij: een eigenschap op `undefined`
 * zetten. Een echt tekenvlak slikt dat zonder iets te zeggen, en dan is er een kleur die niet bestaat.
 */
function fakeContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get: (own, key) => own[key] ?? (() => gradient),
    set(own, key, value) {
      if (value === undefined) throw new Error(`ctx.${String(key)} krijgt een waarde die niet bestaat`);
      own[key] = value;
      return true;
    },
  });
}

/** Een canvas van 400 x 600 punten, of de maat die je opgeeft. `fire(type, x, y)` doet een vinger of muis na. */
export function fakeCanvas(width = 400, height = 600) {
  const listeners = {};
  const ctx = fakeContext();
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener); },
    removeEventListener: (type, listener) => { listeners[type] = (listeners[type] ?? []).filter((known) => known !== listener); },
    listenerCount: () => Object.values(listeners).reduce((sum, list) => sum + list.length, 0),
    fire: (type, x, y) => (listeners[type] ?? []).forEach((listener) => listener({ pointerId: 1, clientX: x, clientY: y })),
  };
}

/** De goottekening maakt losse tekenvellen aan met document.createElement: hier krijgt hij nepvlakken. */
export function installFakeDocument() {
  globalThis.document = { createElement: () => fakeCanvas() };
}

/**
 * Wat alleen Vite kan, krijgt hier een leeg antwoord: src/art.js gebruikt import.meta.glob (geen plaatjes), en
 * src/three-kit.js vraagt het adres van de handmodellen.
 */
function load(url, context, nextLoad) {
  if (url.endsWith('.glb?url')) return { format: 'module', shortCircuit: true, source: "export default '';" };
  if (!url.endsWith('/src/art.js')) return nextLoad(url, context);
  return { format: 'module', shortCircuit: true, source: 'export const artImage = () => null;' };
}

let installed = false;

/** Zet klaar wat de goudpan en het geluid verwachten. Zonder AudioContext blijft het geluid stil; timers blijven echt. */
export function installFakeDom() {
  if (installed) return;
  installed = true;
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const storage = { getItem: () => 'nl', setItem() {} }; // een gekozen taal: dan is er geen navigator nodig
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  // registerHooks bestaat vanaf Node 22.15; Node 20 kan hetzelfde met register, dat de functie als module wil
  if (nodeModule.registerHooks) nodeModule.registerHooks({ load });
  else nodeModule.register(`data:text/javascript,${encodeURIComponent(`export ${load}`)}`);
}

/** Vervangt Math.random door een reeks die bij `seed` hoort. Geeft een functie die de echte terugzet. */
export function seedRandom(seed) {
  const real = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return () => { Math.random = real; };
}

/**
 * Speelt de goudpan met de knoppen uit het spel tot een van deze stappen, of tot hij leeg is. `timers` zijn de
 * nagemaakte timers van de test. `step(pan)` komt elke stap vlak voordat de tijd loopt en mag de knoppen anders zetten.
 */
export function playTo(pan, timers, stages, step) {
  for (let i = 0; i < 30 * 300 && ![...stages, 'empty'].includes(pan.stage); i++) {
    pan.holdSieve = pan.stage === 'sieve';
    pan.holdKnead = pan.stage === 'soak';
    pan.holdTilt = pan.stage === 'pan' && pan.water.frac > 0.5;
    step?.(pan);
    const inSieve = pan.stones.some((stone) => !stone.out) || pan.sieveFinds.some((find) => !find.taken && !find.discarded);
    if (pan.stage === 'stones' && inSieve) {
      // een vondst uit de goot raap je zelf uit de zeef
      if (pan.fixed) for (const find of pan.sieveFinds) if (!find.taken && !find.discarded) pan.take(find);
      pan.tossAllStones();
    }
    if (pan.stage === 'pan') {
      for (const pebble of pan.pebbles) if (!pebble.out) pan.toss(pebble);
      if (!pan.holdTilt) pan.scoopWater();
    }
    if (pan.stage === 'ready') pan.liftPan();
    pan.update(1 / 30);
    timers.tick(33);
  }
}
