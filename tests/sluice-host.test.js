// Tests voor het tekenvlak van de goudwasgoot: er staat meteen een tekening, de 3D-tekening komt er later bij, valt hij
// weg dan gaat het in 2D verder, en na het opruimen blijft er niets achter. En voor het laden zelf (loader.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, installFakeDocument, fakeCanvas } from './helpers/fake-canvas.js';
import { makeLoader, toolToShow, sluiceWants3d } from '../src/sluice/loader.js';

installFakeDom();
installFakeDocument();
globalThis.navigator ??= { hardwareConcurrency: 4 }; // oudere Node kent geen navigator
const { makeHost } = await import('../src/sluice/host.js');
const { claimContext, contextOwner } = await import('../src/three-kit.js');

const LOOK = { pour: 0, submerged: false, fetch: null, lift: null, night: 0.6, lamp: null };

/** Een element waar precies genoeg aan zit om er een tekenvlak in te zetten. `made` telt de tekenvlakken. */
function fakeRoot() {
  let canvas = null;
  const root = {
    made: 0,
    set innerHTML(html) {
      canvas = html.includes('<canvas') ? fakeCanvas() : null;
      if (canvas) root.made++;
    },
    querySelector: (selector) => (selector === 'canvas' ? canvas : null),
  };
  return root;
}

/** Een belofte die de test zelf inlost. */
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Laat alles lopen wat op een ingeloste belofte wachtte. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * Een 3D-tekening van niets: onthoudt wat hij te tekenen kreeg. `fail.create` en `fail.draw` laten het maken of het
 * tekenen mislukken. `log` krijgt de volgorde van wat er gebeurt.
 */
function fakeThree(log = [], fail = {}) {
  const views = [];
  return {
    views,
    claimContext: (owner, release) => {
      log.push(`claim ${owner}`);
      return claimContext(owner, release);
    },
    createView3d(canvas) {
      log.push('create');
      if (fail.create) throw new Error('geen WebGL');
      const view = {
        canvas, drawn: [], disposed: 0,
        draw(...args) {
          if (fail.draw) throw new Error('tekenen mislukt');
          view.drawn.push(args);
        },
        resize() {},
        dispose() { view.disposed++; log.push('dispose'); },
        stats: () => ({}),
      };
      views.push(view);
      return view;
    },
  };
}

// ---- het laden ----

test('laden gebeurt één keer, ook als er twee keer om gevraagd wordt', async () => {
  const wait = deferred();
  let calls = 0;
  const loader = makeLoader(() => { calls++; return wait.promise; });
  assert.equal(loader.loaded(), null);
  assert.equal(loader.loading(), false);
  const first = loader.load(), second = loader.load();
  assert.equal(calls, 1);
  assert.equal(loader.loading(), true);
  wait.resolve('module');
  assert.deepEqual(await Promise.all([first, second]), ['module', 'module']);
  assert.equal(loader.loaded(), 'module');
  assert.equal(loader.loading(), false);
  assert.equal(await loader.load(), 'module');
  assert.equal(calls, 1);
});

test('wie niet meer wacht, krijgt een laat antwoord niet; het geladene blijft wel bewaard', async () => {
  const wait = deferred();
  let calls = 0;
  const loader = makeLoader(() => { calls++; return wait.promise; });
  const early = loader.load();
  loader.drop(); // opgeruimd of van gedachten veranderd
  const late = loader.load(); // en daarna opnieuw gevraagd
  wait.resolve('module');
  assert.equal(await early, null);
  assert.equal(await late, 'module');
  assert.equal(calls, 1);
  assert.equal(loader.loaded(), 'module');

  // ook een mislukking komt niet meer aan bij wie is afgehaakt
  const broken = makeLoader(() => Promise.reject(new Error('geen verbinding')));
  const dropped = broken.load();
  broken.drop();
  assert.equal(await dropped, null);
  assert.equal(broken.failed(), true);
});

test('na een mislukking mag het laden opnieuw', async () => {
  let calls = 0;
  const loader = makeLoader(() => (++calls === 1 ? Promise.reject(new Error('geen verbinding')) : Promise.resolve('module')));
  await assert.rejects(loader.load(), /geen verbinding/);
  assert.equal(loader.failed(), true);
  assert.equal(loader.loaded(), null);
  assert.equal(loader.loading(), false);
  assert.equal(await loader.load(), 'module');
  assert.equal(calls, 2);
  assert.equal(loader.failed(), false);

  // een functie die zelf struikelt telt ook als mislukt, en gooit niets naar wie laadt
  const clumsy = makeLoader(() => { throw new Error('kapot'); });
  await assert.rejects(clumsy.load(), /kapot/);
  assert.equal(clumsy.failed(), true);
});

// ---- het tekenvlak ----

test('het tekenvlak staat er meteen, tekent in 2D en ruimt zichzelf op', () => {
  const root = fakeRoot();
  let asked = 0;
  const host = makeHost({ root, wantsThree: () => false, onFallback() {}, load3d: () => { asked++; return new Promise(() => {}); } });
  const canvas = root.querySelector('canvas');
  assert.ok(canvas, 'er is geen tekenvlak');
  assert.equal(host.kind(), '2d');
  assert.equal(host.canvas(), canvas);
  assert.ok(canvas.listenerCount() > 0);

  const seen = [];
  const view = host.view();
  const { draw } = view;
  view.draw = (...args) => { seen.push(args); draw(...args); };
  host.resize();
  host.draw(null, null, LOOK, 1 / 30);
  assert.deepEqual(seen, [[null, null, LOOK, 1 / 30]]);

  host.swap(); // wie geen 3D wil, houdt dezelfde tekening en haalt niets op
  assert.equal(host.view(), view);
  assert.equal(asked, 0);

  host.dispose();
  assert.equal(root.querySelector('canvas'), null);
  assert.equal(canvas.listenerCount(), 0);
});

test('de 3D-tekening komt op een nieuw tekenvlak, vraagt eerst het recht om te tekenen en geeft het bij opruimen terug', async () => {
  const root = fakeRoot();
  const log = [];
  const three = fakeThree(log);
  const mounted = [];
  let fallbacks = 0;
  const host = makeHost({ root, wantsThree: () => true, onFallback: () => { fallbacks++; }, onMount: (canvas, kind) => mounted.push(kind), load3d: async () => three });
  const flat = root.querySelector('canvas');
  assert.equal(host.kind(), '2d', 'tot de 3D-tekening er is, staat de 2D-tekening er');
  host.swap();
  host.swap(); // twee keer vragen laadt één keer
  await settle();

  assert.equal(host.kind(), '3d');
  assert.deepEqual(log, ['claim sluice', 'create']);
  assert.equal(contextOwner(), 'sluice');
  const canvas = root.querySelector('canvas');
  assert.notEqual(canvas, flat, 'een tekenvlak dat 2D heeft gehad kan geen 3D meer krijgen');
  assert.equal(flat.listenerCount(), 0, 'de 2D-tekening is niet opgeruimd');
  assert.equal(three.views[0].canvas, canvas);
  assert.deepEqual(mounted, ['2d', '3d']);

  const session = { id: 'sessie' }, field = { Q: 1 };
  host.draw(session, field, LOOK, 1 / 30);
  assert.deepEqual(three.views[0].drawn, [[session, field, LOOK, 1 / 30]]);
  host.swap(); // er verandert niets
  assert.equal(three.views.length, 1);

  host.dispose();
  assert.equal(three.views[0].disposed, 1);
  assert.equal(canvas.listenerCount(), 0);
  assert.equal(contextOwner(), null);
  assert.equal(root.querySelector('canvas'), null);
  assert.equal(fallbacks, 0);
});

test('lukt het maken van de 3D-tekening niet, dan blijft de goot in 2D en hoort het scherm dat één keer', async () => {
  const root = fakeRoot();
  const three = fakeThree([], { create: true });
  const reasons = [];
  const host = makeHost({ root, wantsThree: () => true, onFallback: (reason) => reasons.push(reason), load3d: async () => three });
  host.swap();
  await settle();
  assert.equal(host.kind(), '2d');
  assert.deepEqual(reasons, ['create']);
  assert.equal(contextOwner(), null, 'het recht om in 3D te tekenen is niet teruggegeven');

  const seen = [];
  const view = host.view();
  const { draw } = view;
  view.draw = (...args) => { seen.push(args); draw(...args); };
  host.draw(null, null, LOOK, 1 / 30);
  assert.deepEqual(seen, [[null, null, LOOK, 1 / 30]]);

  // het blijft bij die ene keer: opnieuw kiezen probeert het niet steeds opnieuw
  host.swap();
  await settle();
  assert.deepEqual(reasons, ['create']);
  assert.equal(host.view(), view);
  host.dispose();
});

test('raakt de browser de 3D-tekening kwijt, dan gaat dezelfde sessie verder in 2D', async () => {
  const root = fakeRoot();
  const three = fakeThree();
  const reasons = [];
  const host = makeHost({ root, wantsThree: () => true, onFallback: (reason) => reasons.push(reason), load3d: async () => three });
  host.swap();
  await settle();
  const canvas = root.querySelector('canvas');
  host.draw(null, null, LOOK, 1 / 30);

  canvas.fire('webglcontextlost');
  assert.equal(host.kind(), '2d');
  assert.deepEqual(reasons, ['lost']);
  assert.equal(three.views[0].disposed, 1);
  assert.equal(canvas.listenerCount(), 0);
  assert.equal(contextOwner(), null);
  assert.notEqual(root.querySelector('canvas'), canvas);
  canvas.fire('webglcontextlost'); // nog een keer melden doet niets meer
  assert.deepEqual(reasons, ['lost']);

  // dezelfde gegevens gaan nu naar de 2D-tekening
  const seen = [];
  const view = host.view();
  const { draw } = view;
  view.draw = (...args) => { seen.push(args); draw(...args); };
  host.draw(null, null, LOOK, 1 / 30);
  assert.deepEqual(seen, [[null, null, LOOK, 1 / 30]]);

  // hij probeert het pas weer als de speler 3D uit en weer aan zet
  host.swap();
  await settle();
  assert.equal(host.kind(), '2d');
  host.retry();
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  assert.deepEqual(reasons, ['lost']);
  host.dispose();
});

test('mislukt een beeld in 3D, dan staat datzelfde beeld er in 2D', async () => {
  const root = fakeRoot();
  const fail = { draw: false };
  const three = fakeThree([], fail);
  const reasons = [];
  let wants = true;
  const host = makeHost({ root, wantsThree: () => wants, onFallback: (reason) => reasons.push(reason), load3d: async () => three });
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  fail.draw = true;
  assert.doesNotThrow(() => host.draw(null, null, LOOK, 1 / 30));
  assert.equal(host.kind(), '2d');
  assert.deepEqual(reasons, ['draw']);
  assert.equal(three.views[0].disposed, 1);
  assert.equal(contextOwner(), null);

  // 3D uit en weer aan: dan mag het opnieuw
  wants = false;
  host.swap();
  wants = true;
  fail.draw = false;
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  assert.equal(three.views.length, 2);
  host.dispose();
});

test('3D uitzetten geeft de 2D-tekening terug, en wie anders in 3D gaat tekenen krijgt voorrang zonder melding', async () => {
  const root = fakeRoot();
  const three = fakeThree();
  const reasons = [];
  let wants = true;
  const host = makeHost({ root, wantsThree: () => wants, onFallback: (reason) => reasons.push(reason), load3d: async () => three });
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  wants = false;
  host.swap();
  assert.equal(host.kind(), '2d');
  assert.equal(three.views[0].disposed, 1);
  assert.equal(contextOwner(), null);

  wants = true;
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  let panGone = 0;
  const stopPan = claimContext('pan', () => { panGone++; }); // de goudpan komt weer in beeld
  assert.equal(host.kind(), '2d');
  assert.equal(three.views[1].disposed, 1);
  assert.equal(contextOwner(), 'pan');
  assert.deepEqual(reasons, []);

  host.swap(); // de goot komt terug: nu ruimt de pan op
  await settle();
  assert.equal(host.kind(), '3d');
  assert.equal(panGone, 1);
  stopPan(); // de pan had het recht al niet meer: dit raakt de goot niet
  assert.equal(host.kind(), '3d');
  host.dispose();
  assert.equal(contextOwner(), null);
});

test('een 3D-tekening die te laat binnenkomt wordt niet meer gebruikt', async () => {
  // na het opruimen
  const first = deferred();
  const three = fakeThree();
  const root = fakeRoot();
  const host = makeHost({ root, wantsThree: () => true, onFallback() {}, load3d: () => first.promise });
  host.swap();
  host.dispose();
  first.resolve(three);
  await settle();
  assert.equal(three.views.length, 0);
  assert.equal(root.querySelector('canvas'), null);
  assert.equal(contextOwner(), null);

  // na terugschakelen naar 2D
  const second = deferred();
  let wants = true;
  const other = fakeRoot();
  const flat = makeHost({ root: other, wantsThree: () => wants, onFallback() {}, load3d: () => second.promise });
  flat.swap();
  wants = false;
  flat.swap();
  second.resolve(three);
  await settle();
  assert.equal(flat.kind(), '2d');
  assert.equal(three.views.length, 0);
  assert.equal(other.made, 1, 'er is een tekenvlak vervangen zonder reden');
  // wil de speler het daarna toch, dan is het er meteen
  wants = true;
  flat.swap();
  await settle();
  assert.equal(flat.kind(), '3d');
  flat.dispose();
});

test('kan de 3D-tekening niet geladen worden, dan blijft het 2D, één melding, en later mag het opnieuw', async () => {
  const root = fakeRoot();
  const three = fakeThree();
  const reasons = [];
  let calls = 0;
  const host = makeHost({
    root, wantsThree: () => true, onFallback: (reason) => reasons.push(reason),
    load3d: () => (++calls < 3 ? Promise.reject(new Error('geen verbinding')) : Promise.resolve(three)),
  });
  host.swap();
  await settle();
  assert.equal(host.kind(), '2d');
  assert.deepEqual(reasons, ['load']);
  host.swap(); // de volgende keer dat de goot in beeld komt: nog eens proberen, zonder nog een melding
  await settle();
  assert.equal(calls, 2);
  assert.deepEqual(reasons, ['load']);
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  host.dispose();
});

// ---- welk gereedschap er in beeld staat, en voor wie het 3D-tekenen is ----

test('de goot komt pas in beeld als zijn scherm er is, en niet midden in een pan die al bezig is', () => {
  // de goudpan gekozen: altijd de goudpan
  assert.deepEqual(toolToShow({ chosen: 'pan', ready: true, standIn: true, panBusy: false }), { tool: 'pan', standIn: false });
  // de goot gekozen, zijn scherm is er nog niet: de goudpan valt in
  const waiting = toolToShow({ chosen: 'sluice', ready: false, standIn: false, panBusy: false });
  assert.deepEqual(waiting, { tool: 'pan', standIn: true });
  // het scherm komt binnen terwijl er met die goudpan gewassen wordt: de pan blijft, hoe vaak er ook opnieuw gekeken wordt
  let now = toolToShow({ chosen: 'sluice', ready: true, standIn: waiting.standIn, panBusy: true });
  assert.deepEqual(now, { tool: 'pan', standIn: true });
  now = toolToShow({ chosen: 'sluice', ready: true, standIn: now.standIn, panBusy: true });
  assert.deepEqual(now, { tool: 'pan', standIn: true });
  // de pan is leeg: nu komt de goot
  now = toolToShow({ chosen: 'sluice', ready: true, standIn: now.standIn, panBusy: false });
  assert.deepEqual(now, { tool: 'sluice', standIn: false });
  // het scherm komt binnen en de pan is leeg: meteen de goot
  assert.deepEqual(toolToShow({ chosen: 'sluice', ready: true, standIn: true, panBusy: false }), { tool: 'sluice', standIn: false });
  // wie zelf de goot kiest terwijl zijn scherm er al is, krijgt hem ook met een volle pan: die wacht dan
  assert.deepEqual(toolToShow({ chosen: 'sluice', ready: true, standIn: false, panBusy: true }), { tool: 'sluice', standIn: false });
  // en staat de goot er eenmaal, dan blijft hij staan
  assert.deepEqual(toolToShow({ chosen: 'sluice', ready: true, standIn: false, panBusy: false }), { tool: 'sluice', standIn: false });
});

test('pakt de speler de goudpan terwijl de 3D-tekening van de goot nog onderweg is, dan houdt de pan het tekenen in 3D', async () => {
  assert.equal(sluiceWants3d({ tool: 'sluice', view3d: true }), true);
  assert.equal(sluiceWants3d({ tool: 'sluice' }), true, 'zonder keuze staat 3D aan');
  assert.equal(sluiceWants3d({ tool: 'sluice', view3d: false }), false);
  assert.equal(sluiceWants3d({ tool: 'pan', view3d: true }), false, 'met de goudpan in de hand is het 3D-tekenen niet voor de goot');

  const state = { tool: 'sluice', view3d: true };
  const wait = deferred();
  const three = fakeThree();
  const reasons = [];
  const root = fakeRoot();
  const host = makeHost({ root, wantsThree: () => sluiceWants3d(state), onFallback: (reason) => reasons.push(reason), load3d: () => wait.promise });
  host.swap(); // de goot komt in beeld en haalt zijn 3D-tekening op
  // voor die er is: "Goudpan pakken". De pan gaat in 3D tekenen
  state.tool = 'pan';
  let panGone = 0;
  const stopPan = claimContext('pan', () => { panGone++; });
  wait.resolve(three);
  await settle();
  assert.equal(host.kind(), '2d');
  assert.equal(three.views.length, 0, 'de goot heeft toch een 3D-tekening gemaakt');
  assert.equal(contextOwner(), 'pan');
  assert.equal(panGone, 0, 'de goudpan is zijn 3D-tekening kwijt');
  assert.equal(root.made, 1);
  // terug naar de goot: nu wel
  state.tool = 'sluice';
  host.swap();
  await settle();
  assert.equal(host.kind(), '3d');
  assert.equal(panGone, 1);
  host.dispose();
  stopPan();
  assert.deepEqual(reasons, []);

  // lukt het ophalen niet terwijl de goudpan al in beeld staat, dan hoort de speler daar niets over
  const failing = deferred();
  const away = { tool: 'sluice', view3d: true };
  const quiet = makeHost({ root: fakeRoot(), wantsThree: () => sluiceWants3d(away), onFallback: (reason) => reasons.push(reason), load3d: () => failing.promise });
  quiet.swap();
  away.tool = 'pan';
  failing.reject(new Error('geen verbinding'));
  await settle();
  assert.deepEqual(reasons, []);
  quiet.dispose();
});

test('3D uit en meteen weer aan terwijl de tekening nog onderweg is: hij komt er toch', async () => {
  const wait = deferred();
  const three = fakeThree();
  let wants = true, calls = 0;
  const host = makeHost({ root: fakeRoot(), wantsThree: () => wants, onFallback() {}, load3d: () => { calls++; return wait.promise; } });
  host.swap();
  wants = false;
  host.swap(); // uit: wie wachtte, wacht niet meer
  wants = true;
  host.swap(); // en weer aan, voor het antwoord er is
  wait.resolve(three);
  await settle();
  assert.equal(host.kind(), '3d');
  assert.equal(three.views.length, 1);
  assert.equal(calls, 1, 'er is twee keer opgehaald');
  host.dispose();
});
