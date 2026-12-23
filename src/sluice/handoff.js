// De overdrachten tussen de goot, de goudpan en de voorraad: wie iets krijgt, wat er verloren is en wat er bij vertrek
// terug moet. Alleen beslissingen; opslaan, geld, meldingen en tekenen doet het spel zelf (src/main.js).
import { LARGE } from '../data.js';
import { PAN_UNITS } from './config.js';
import { startPanLoad, claimFind, claimDust, loseFind, loseDust, finishPanLoad, returnPanLoad, holdsMaterial } from './store.js';

/**
 * Er is iets uit de goudpan opgeraapt: hoeveel er in de voorraad bij mag. Uit de goot (`fixed`) telt alleen wat de
 * boekhouding toekent, en elk pakketje maar één keer. `src` is het nummer van het pakketje.
 */
export function collectFromPan(sluice, { fixed, type, n, src }) {
  if (!fixed) return n;
  return type === 'dust' ? claimDust(sluice, n) : claimFind(sluice, src)?.count ?? 0;
}

/** Uit een pan concentraat is een vondst verdwenen, of `n` stof. Geeft wat er geboekt is; de tweede keer is dat niets. */
export const losePanFind = loseFind;
export const losePanDust = loseDust;

/** De pan is leeg. Alleen bij een pan uit de goot valt er iets af te sluiten: dan geeft dit wat er nog verloren ging. */
export const endPan = (sluice, { fixed }) => (fixed ? finishPanLoad(sluice) : null);

/** Legt een portie van een partij klaar voor deze pan uit PANS: { ok, load, reason }. In een grote pan past meer. */
export function beginConcentratePan(sluice, batchId, { pan, large }) {
  const capacity = Math.round(PAN_UNITS * (large ? LARGE.volume : 1));
  const { ok, load = null, reason = null } = startPanLoad(sluice, batchId, { capacity, zones: Boolean(pan.zones) });
  return { ok, load, reason };
}

/**
 * De speler wil vertrekken. Ligt er nog iets in de goot, dan is het antwoord 'ask' en verandert er niets: eerst beslist
 * de speler. Anders is de goot ingepakt en ligt de portie uit de pan terug: { returned, kept }. `returned` zegt of er een
 * portie was, `kept` of de partij daarna in de rugzak zit; was alles al opgeraapt, dan is hij op.
 */
export function leaving(sluice) {
  if (holdsMaterial(sluice)) return 'ask';
  sluice.session = null;
  const batchId = sluice.panLoad?.batchId;
  const returned = returnPanLoad(sluice);
  return { returned, kept: returned && sluice.batches.some(({ id }) => id === batchId) };
}
