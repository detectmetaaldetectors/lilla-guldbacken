// De goudwasgoot bij de beek: knoopt de besturing (controller.js), het tekenvlak (host.js) en de knoppen (pages.js)
// aan elkaar en laat de lus lopen. Het spel laadt dit bestand pas als de goot gekocht is.
import { SLUICE } from './config.js';
import { observe } from './observe.js';
import { makeController } from './controller.js';
import { makeHost } from './host.js';
import { renderPages } from './pages.js';
import { nightAmount } from '../scenes.js';

export function mountSluice({ root, controls, getState, save, toast, modal, t, advanceTime, useLamp, onLeave, onPan }) {
  const controller = makeController({ getState, save, advanceTime, useLamp, now: () => performance.now() });
  const host = makeHost({ root });
  const canvas = root.querySelector('canvas');
  const pages = renderPages({
    controller, controls, getState, t, toast, modal, onLeave, onPan,
    onRender() {
      canvas.setAttribute('aria-label', t('sluice.aria'));
      draw(0);
    },
  });

  let raf = 0;
  let running = false;
  const loops = { starts: 0, stops: 0 };

  function draw(dt) {
    host.draw(controller.session(), controller.field(), { ...controller.look(), night: nightAmount(getState().t) }, dt);
  }

  /** Laat de lus lopen. Geeft of hij net begonnen is; de knoppen zijn dan ook getekend. */
  function start() {
    if (running) return false;
    running = true;
    loops.starts++;
    controller.wake();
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
  const observer = new ResizeObserver(() => { host.resize(); if (running) draw(0); });
  observer.observe(canvas);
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

  const mounted = { start, stop, render: pages.render, dispose };
  if (import.meta.env.DEV) {
    // alleen bij het ontwikkelen: kijken wat er gebeurt en de tijd met de hand laten lopen
    mounted.debug = {
      get session() { return controller.session(); },
      get field() { return controller.field(); },
      get observed() { const session = controller.session(); return session && observe(session, controller.field()); },
      get loops() { return { ...loops, running }; },
      get drawing() { return host.view().stats(); },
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
