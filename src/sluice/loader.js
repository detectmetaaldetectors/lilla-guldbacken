// Iets pas ophalen als het nodig is: het scherm van de goot, en zijn 3D-tekening. Zonder scherm, dus te testen.

/**
 * `importFn` haalt het op en geeft een belofte. `load()` begint daarmee, hooguit één keer tegelijk, en geeft een belofte
 * van wat er geladen is; wat er eenmaal is, wordt niet nog eens gehaald. Mislukt het, dan mislukt die belofte ook en
 * mag `load()` het opnieuw proberen. Na `drop()` krijgt wie al wachtte niets meer (null), ook geen mislukking: zo komt
 * een laat antwoord niet aan bij iets dat intussen is opgeruimd. Het geladene zelf blijft wel bewaard.
 */
export function makeLoader(importFn) {
  let value = null;
  let pending = null; // de poging die loopt
  let failed = false;
  let generation = 0;

  function fetchOnce() {
    if (value !== null) return Promise.resolve(value);
    if (!pending) {
      failed = false;
      pending = new Promise((resolve) => { resolve(importFn()); }).then(
        (loaded) => { pending = null; value = loaded; return loaded; },
        (err) => { pending = null; failed = true; throw err; },
      );
    }
    return pending;
  }

  return {
    load() {
      const mine = generation;
      return fetchOnce().then(
        (loaded) => (mine === generation ? loaded : null),
        (err) => { if (mine === generation) throw err; return null; },
      );
    },
    /** Wie nu op `load()` wacht, krijgt geen antwoord meer. */
    drop() { generation++; },
    /** Wat er geladen is, of null. */
    loaded: () => value,
    loading: () => pending !== null,
    /** De laatste poging is mislukt, en er loopt geen nieuwe. */
    failed: () => failed,
  };
}

/**
 * Welk gereedschap er bij de beek in beeld hoort: { tool: 'pan' | 'sluice', standIn }. `chosen` is wat de speler koos,
 * `ready` of het scherm van de goot er is, `panBusy` of er iets in de goudpan ligt. `standIn`: de goudpan valt in voor
 * een goot waarvan het scherm er nog niet was; geef hier de vorige uitkomst mee, en `false` zodra de speler zelf een
 * gereedschap kiest. Wie met die invallende pan aan het wassen is, maakt dat eerst af: de goot komt pas als de pan
 * leeg is. Wie zelf de goot kiest terwijl zijn scherm er al is, krijgt hem meteen.
 */
export function toolToShow({ chosen, ready, standIn, panBusy }) {
  if (chosen !== 'sluice') return { tool: 'pan', standIn: false };
  if (!ready || (standIn && panBusy)) return { tool: 'pan', standIn: true };
  return { tool: 'sluice', standIn: false };
}

/**
 * Is het tekenen in 3D nu voor de goot? Alleen als de goot het gekozen gereedschap is en de speler 3D aan heeft:
 * met de goudpan in de hand is het voor de goudpan, ook als de 3D-tekening van de goot dan nog binnenkomt.
 */
export const sluiceWants3d = ({ tool, view3d }) => tool === 'sluice' && view3d !== false;
