// Vertaalt de tijd op het scherm naar vaste stappen van de goot, zodat de beeldsnelheid niets uitmaakt.
import { SLUICE } from './config.js';
import { tick } from './session.js';

const { TICK, runner: LIMITS } = SLUICE;
const ROUNDING = 1e-6; // deel van een stap: 2 × 1/60 seconde is ook na lang optellen precies één stap

export function makeRunner() {
  let unspent = 0; // seconden die nog geen hele stap waren
  return {
    /**
     * Laat de sessie `seconds` verder lopen. `steps` telt de stappen die echt liepen, `field` is het laatste
     * stromingsbeeld (null zonder stap) en `summary` wat er gebeurde.
     */
    advance(session, seconds) {
      if (seconds > 0) unspent = Math.min(unspent + seconds, LIMITS.maxCatchUp);
      const due = Math.min(LIMITS.maxSteps, Math.max(0, Math.floor(unspent / TICK + ROUNDING)));
      unspent -= due * TICK;
      const before = session.ticks;
      const { field, ...summary } = tick(session, due);
      return { steps: session.ticks - before, field, summary };
    },
  };
}
