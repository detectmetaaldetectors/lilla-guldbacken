// Het tekenvlak van de goudwasgoot en de tekening die erop staat: in 3D als de speler dat wil en het toestel het kan,
// anders in 2D. Kijkt alleen: de sessie verandert hier nooit.
import { createView2d } from './view2d.js';
import { makeLoader } from './loader.js';

/** Haalt de 3D-tekening op. Hier, en niet bovenaan: three.js komt pas binnen als iemand in 3D gaat tekenen. */
const loadView3d = () => Promise.all([import('../three-kit.js'), import('./view3d.js')])
  .then(([kit, view3d]) => ({ claimContext: kit.claimContext, createView3d: view3d.createView3d }));

/**
 * Zet een tekenvlak in `root` met meteen de 2D-tekening erop; `swap()` kiest daarna welke tekening er hoort te staan.
 *   wantsThree()        is het tekenen in 3D nu voor de goot? (de speler wil 3D, en de goot is zijn gereedschap)
 *   onFallback(reden)   de 3D-tekening lukt niet en de goot staat (weer) in 2D: 'load' (niet op te halen), 'create'
 *                       (niet te maken), 'lost' (de browser is hem kwijt) of 'draw' (een beeld mislukte)
 *   onMount(vlak, soort) er staat een nieuw tekenvlak: een vlak dat 2D heeft gehad kan geen 3D meer krijgen, en omgekeerd
 *   load3d()            haalt { claimContext, createView3d } op; alleen een test geeft hier iets anders
 * Na 'create', 'lost' of 'draw' blijft het 2D tot de speler 3D uit en weer aan zet (`retry()`, of een `swap()` terwijl
 * hij het uit heeft staan). Na 'load' probeert de volgende `swap()` het opnieuw, zonder nog een melding.
 */
export function makeHost({ root, wantsThree = () => false, onFallback = () => {}, onMount = () => {}, load3d = loadView3d }) {
  const loader = makeLoader(load3d);
  let canvas = null;
  let view = null;
  let kind = '2d';
  let giveBack = null; // geeft het recht om in 3D te tekenen terug (claimContext in three-kit.js)
  let broken = false; // 3D is hier misgegaan
  let told = false; // dat laden niet lukte, is al gemeld
  let asked = false; // er is om de 3D-tekening gevraagd en er wordt nog op het antwoord gewacht
  let disposed = false;

  /** Een vers tekenvlak op de plek van het oude. */
  function freshCanvas() {
    root.innerHTML = '<canvas class="sluice-canvas" role="img"></canvas>';
    canvas = root.querySelector('canvas');
  }

  function show2d() {
    freshCanvas();
    view = createView2d(canvas);
    kind = '2d';
    onMount(canvas, kind);
  }

  /** Gooit de 3D-tekening weg; zijn tekenvlak is daarna niet meer te gebruiken. */
  function drop3d() {
    canvas.removeEventListener('webglcontextlost', onLost);
    try { view.dispose(); } catch { /* al weg */ }
    view = null;
  }

  /** Het recht om in 3D te tekenen is weg: teruggegeven, of iemand anders (de goudpan) heeft het gevraagd. */
  function release() {
    giveBack = null;
    if (disposed || kind !== '3d') return;
    drop3d();
    show2d();
  }

  /** De 3D-tekening lukt niet: verder in 2D, en het scherm hoort waarom. */
  function fallback(reason) {
    broken = true;
    giveBack?.();
    onFallback(reason);
  }

  function onLost(event) {
    event?.preventDefault?.();
    if (kind === '3d') fallback('lost');
  }

  function show3d(three) {
    view.dispose();
    giveBack = three.claimContext('sluice', release); // wie nu in 3D tekent, ruimt eerst op
    freshCanvas();
    try {
      view = three.createView3d(canvas);
    } catch (err) {
      console.warn('De goot kan niet in 3D tekenen:', err);
      show2d(); // dit vlak is misschien al aan WebGL begonnen: een nieuw
      fallback('create');
      return;
    }
    kind = '3d';
    canvas.addEventListener('webglcontextlost', onLost);
    onMount(canvas, kind);
  }

  /** Kiest opnieuw welke tekening er hoort te staan. Roep dit aan als de goot in beeld komt. */
  function swap() {
    if (disposed) return;
    if (!wantsThree()) {
      broken = told = false; // uit en weer aan: dan mag het opnieuw
      loader.drop(); // wie nog op de 3D-tekening wachtte, krijgt geen antwoord meer
      asked = false;
      giveBack?.();
      return;
    }
    if (kind === '3d' || broken || asked) return;
    asked = true;
    loader.load().then((three) => {
      if (three === null) return; // dit antwoord was voor een eerdere vraag: de nieuwe loopt nog
      asked = false;
      // intussen opgeruimd, of het tekenen in 3D is niet meer voor de goot (de speler pakte de goudpan, of zette 3D uit)
      if (!disposed && kind === '2d' && !broken && wantsThree()) show3d(three);
    }, (err) => {
      asked = false;
      console.warn('De 3D-tekening van de goot is niet op te halen:', err);
      // staat intussen de goudpan in beeld, dan zegt een melding over de goot de speler niets
      if (told || !wantsThree()) return;
      told = true;
      onFallback('load');
    });
  }

  function draw(session, field, look, dt) {
    if (kind === '2d') { view.draw(session, field, look, dt); return; }
    try {
      view.draw(session, field, look, dt);
    } catch (err) {
      console.warn('De goot kan dit beeld niet in 3D tekenen:', err);
      fallback('draw');
      view.draw(session, field, look, dt); // hetzelfde beeld, nu in 2D
    }
  }

  show2d();
  return {
    view: () => view,
    kind: () => kind,
    canvas: () => canvas,
    swap,
    /** De speler heeft 3D opnieuw aangezet: wat er eerder misging telt niet meer. De volgende `swap()` probeert het weer. */
    retry() { broken = told = false; },
    draw,
    resize: () => view.resize(),
    dispose() {
      disposed = true;
      loader.drop();
      if (kind === '3d') drop3d(); else view.dispose();
      giveBack?.();
      root.innerHTML = '';
      canvas = null;
    },
  };
}
