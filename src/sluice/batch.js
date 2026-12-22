// Het ruwe grind in de emmer: vullen, nat maken, klei breken en zeven.
// Na het vullen komt er nooit een vondst bij.
import { LOCATIONS } from '../data.js';
import { SLUICE, BULK, BUCKET_PANS } from './config.js';
import { makeRng } from './rng.js';

const RULES = SLUICE.batch;
export const SIEVES = ['none', 'sieve', 'xpsieve'];

/**
 * Een emmer ruw grind van een plek. `tableOverride` ({ finds: [min, max], table })
 * vervangt de gegevens van de plek, voor proeven.
 */
export function createRawBatch({ id, loc, seed, pans = BUCKET_PANS }, tableOverride) {
  const source = tableOverride ?? LOCATIONS[loc];
  const rng = makeRng(seed);
  const bulk = Object.fromEntries(BULK.map((key) => [key, 0]));
  const finds = [];
  const add = (type, count) => finds.push({
    id: finds.length + 1,
    type,
    count,
    inClay: rng.next() < RULES.inClayChance,
    oversize: Boolean(SLUICE.finds[type].oversize),
    order: rng.next(), // vaste plek in de emmer
  });

  for (let pan = 0; pan < pans; pan++) {
    for (const key of BULK) bulk[key] += rng.int(...RULES.bulk[key]);
    for (let i = 0, n = rng.int(...source.finds); i < n; i++) add(rng.pick(source.table), 1);
    for (let dust = rng.int(...RULES.dust); dust > 0; dust -= RULES.dustPacket) add('dust', Math.min(dust, RULES.dustPacket));
  }
  return { id, loc, seed, pans, moisture: 0, broken: 0, classified: false, bulk, finds };
}

/** Maakt het grind natter, hooguit 1. */
export function wetBatch(batch, amount) {
  batch.moisture = Math.min(1, batch.moisture + Math.max(0, amount));
}

/** Breekt klei in nat grind. Geeft het aantal vondsten (pakketjes) dat loskwam. */
export function breakClay(batch, rng) {
  if (batch.moisture < RULES.wetForBreaking) return 0;
  const share = RULES.breakShare;
  // `broken` is het deel van de klei dat al stuk is; na twee keer is de volgende de laatste
  const last = batch.broken >= 1 - (1 - share) ** (RULES.breakTimes - 1) - 1e-9;
  const stuck = batch.finds.filter((f) => f.inClay);
  const freed = last ? stuck.length : Math.round(stuck.length * share);
  for (let i = 0; i < freed; i++) {
    const [find] = stuck.splice(rng.int(0, stuck.length - 1), 1);
    find.inClay = false;
  }
  batch.broken = last ? 1 : batch.broken + (1 - batch.broken) * share;
  return freed;
}

/** Zeven: met een zeef gaan al het grind en de te grote vondsten naar de zeefbak (`rejects`). */
export function classify(batch, sieve) {
  if (!SIEVES.includes(sieve)) throw new Error(`Onbekende zeef: ${sieve}`);
  const rejects = { gravel: 0, finds: [] };
  if (sieve !== 'none') {
    rejects.gravel = batch.bulk.gravel;
    rejects.finds = batch.finds.filter((f) => f.oversize);
    batch.bulk.gravel = 0;
    batch.finds = batch.finds.filter((f) => !f.oversize);
  }
  batch.classified = true;
  return { rejects };
}
