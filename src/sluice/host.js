// Het tekenvlak van de goudwasgoot en de tekening die erop staat. Kijkt alleen: de sessie verandert hier nooit.
import { createView2d } from './view2d.js';

/**
 * Zet een tekenvlak in `root` met meteen de 2D-tekening erop. `wantsThree` (wil de speler 3D?) en `onFallback` (3D
 * viel weg) horen bij de 3D-tekening; die is er nog niet, dus tot dan is er niets te kiezen.
 */
export function makeHost({ root }) {
  root.innerHTML = '<canvas class="sluice-canvas" role="img"></canvas>';
  const view = createView2d(root.querySelector('canvas'));
  return {
    view: () => view,
    kind: () => '2d',
    /** Kiest opnieuw welke tekening er hoort te staan. */
    swap() {},
    draw: (session, field, look, dt) => view.draw(session, field, look, dt),
    resize: () => view.resize(),
    dispose() {
      view.dispose();
      root.innerHTML = '';
    },
  };
}
