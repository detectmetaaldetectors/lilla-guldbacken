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
