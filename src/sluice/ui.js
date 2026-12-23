// De goudwasgoot bij de beek: knoopt de besturing (controller.js), het tekenvlak (host.js) en de knoppen (pages.js)
// aan elkaar en laat de lus lopen. Het spel laadt dit bestand pas als de goot gekocht is.
import { SLUICE } from './config.js';
import { observe } from './observe.js';
import { makeController } from './controller.js';
import { makeHost } from './host.js';
import { sluiceWants3d } from './loader.js';
import { renderPages } from './pages.js';
import { nightAmount } from '../scenes.js';

/** `getLamp()` geeft de lamp die aan is ('stormlamp', 'headlamp' of 'uvlamp'), of null. */
export function mountSluice({ root, controls, getState, save, toast, modal, t, advanceTime, useLamp, getLamp, onLeave, onPan }) {
  const controller = makeController({ getState, save, advanceTime, useLamp, now: () => performance.now() });
  let host = null;
  /** Zegt bij het tekenvlak wat erop staat, in de taal van nu. */
  const label = () => host.canvas().setAttribute('aria-label', t(host.kind() === '3d' ? 'sluice.aria3d' : 'sluice.aria'));
  host = makeHost({
    root,
    wantsThree: () => sluiceWants3d(getState()),
    // de ronde gaat gewoon verder in de 2D-tekening; de speler hoort één keer waarom het er anders uitziet
    onFallback: () => toast(t('toast.sluice3dOff')),
    onMount() {
      if (!host) return; // het eerste vlak: de rest staat nog niet klaar
      label();
      draw(0);
    },
  });
  const pages = renderPages({
    controller, controls, getState, t, toast, modal, onLeave, onPan,
    onRender() {
      label();
      draw(0);
    },
  });

  let raf = 0;
  let running = false;
  const loops = { starts: 0, stops: 0 };

  function draw(dt) {
    const look = controller.look();
    look.night = nightAmount(getState().t);
    look.lamp = getLamp();
    host.draw(controller.session(), controller.field(), look, dt);
  }

  /** Laat de lus lopen. Geeft of hij net begonnen is; de knoppen zijn dan ook getekend. */
  function start() {
    if (running) return false;
    running = true;
    loops.starts++;
    controller.wake();
    host.swap(); // 3D of 2D: de speler kan het intussen anders gezet hebben
    host.resize();
    pages.render();
    let last = performance.now();
    const loop = (now) => {
      if (!running) return;
      const dt = Math.max(0, (now - last) / 1000);
      last = now;
      controller.frame(dt);
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    if (!getState().sluice.introSeen) pages.showIntro(); // als laatste: een open venster zet de lus meteen weer stil
    return true;
  }

  function stop() {
    controller.release();
    if (!running) return;
    running = false;
    loops.stops++;
    pages.forget();
    cancelAnimationFrame(raf);
  }

  const { release } = controller;
  const onHidden = () => { if (document.hidden) release(); };
  // het tekenvlak zelf wordt vervangen als de tekening van soort wisselt: het vak eromheen blijft, en is even groot
  const observer = new ResizeObserver(() => { host.resize(); if (running) draw(0); });
  observer.observe(root);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', onHidden);

  function dispose() {
    stop();
    observer.disconnect();
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', onHidden);
    pages.dispose();
    host.dispose();
  }

  /** De speler heeft 3D aan of uit gezet. Aan: wat er eerder misging telt niet meer. Uit: de 3D-tekening gaat meteen weg. */
  function toggled3d() {
    host.retry();
    if (getState().view3d === false) host.swap();
  }

  const mounted = { start, stop, render: pages.render, dispose, toggled3d };
  if (import.meta.env.DEV) {
    // alleen bij het ontwikkelen: kijken wat er gebeurt en de tijd met de hand laten lopen
    mounted.debug = {
      get session() { return controller.session(); },
      get field() { return controller.field(); },
      get observed() { const session = controller.session(); return session && observe(session, controller.field()); },
      get loops() { return { ...loops, running }; },
      get drawing() { return host.view().stats(); },
      get kind() { return host.kind(); },
      get view() { return host.view(); },
      step(seconds) {
        if (!running) return; // staat de lus stil, dan staat de tijd ook hier stil
        for (let left = Math.round(seconds / SLUICE.TICK); left > 0; left--) controller.frame(SLUICE.TICK);
        controller.measure();
        draw(seconds);
      },
    };
  }
  return mounted;
}
