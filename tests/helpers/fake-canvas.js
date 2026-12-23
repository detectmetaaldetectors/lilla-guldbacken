// Net genoeg browser om de goudpan (src/pan.js) in Node te laten draaien.
// Roep installFakeDom() aan vóór het laden: const { Pan } = await import('../src/pan.js').
import { registerHooks } from 'node:module';

/** Een 2D-context die elke opdracht aanneemt en niets tekent. */
function fakeContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get: (own, key) => own[key] ?? (() => gradient),
  });
}

/** Een canvas van 400 x 600 punten. `fire(type, x, y)` doet een vinger of muis na. */
export function fakeCanvas() {
  const listeners = {};
  const ctx = fakeContext();
  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener); },
    fire: (type, x, y) => (listeners[type] ?? []).forEach((listener) => listener({ pointerId: 1, clientX: x, clientY: y })),
  };
}

let installed = false;

/** Zet klaar wat de goudpan en het geluid verwachten. Zonder AudioContext blijft het geluid stil; timers blijven echt. */
export function installFakeDom() {
  if (installed) return;
  installed = true;
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const storage = { getItem: () => null, setItem() {} };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  // import.meta.glob bestaat alleen in Vite: hier zijn er geen plaatjes
  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (!url.endsWith('/src/art.js')) return result;
      return { ...result, source: `import.meta.glob = () => ({});${result.source}` };
    },
  });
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
