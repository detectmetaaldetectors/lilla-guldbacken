// Wat de speler aan de goot kan aflezen: meters voor water, zand en emmer, en één aanwijzing tegelijk.
// Kijkt alleen: de sessie en het stromingsbeeld veranderen hier niet.
import { SLUICE, BULK } from './config.js';
import { bedState, mobility } from './sediment.js';

const H = SLUICE.hints;

const HINTING = ['adjusting', 'preparing', 'feeding', 'rinsing', 'lifting']; // hier valt er nog iets bij te sturen
const TURNABLE = ['adjusting', 'feeding', 'rinsing']; // hier kan de speler de goot weer recht leggen

const share = (value) => Math.min(1, Math.max(0, value));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]; // bij 9 vakken het middelste
const grainsOf = (grains) => BULK.reduce((sum, key) => sum + grains[key], 0);

/** Deel van de emmer dat nog niet gevoerd is: wat er nog in zit en wat er in de schep ligt. */
const bucketLeft = ({ batch, scoop }) => (batch ? (grainsOf(batch.bulk) + (scoop ? grainsOf(scoop.bulk) : 0)) / grainsOf(batch.full) : 0);

/** Zoveel korrels zijn onderweg naar de uitloop. Wat te zwaar is voor het water, blijft liggen en telt niet mee. */
function moving(bed, field) {
  return bed.cells.reduce((total, cell, i) => (
    total + BULK.reduce((sum, key) => sum + (mobility(key, field.cells[i].uStar) > 1 ? cell[key] : 0), 0)
  ), 0);
}

/** De belangrijkste aanwijzing van dit moment, of null. */
function hintFor(session, field, { load, outletBlock }) {
  if (!HINTING.includes(session.phase)) return null;
  if (session.phase === 'lifting') return 'lift';
  if (session.setup.yaw !== 0 && TURNABLE.includes(session.phase)) return 'shifted'; // met één druk op de knop verholpen
  if (field?.dry) return 'dry';
  if (outletBlock > H.outlet) return 'outlet';
  if (Math.abs(session.setup.roll) > H.roll) return 'tilted';
  if (load > H.packing) return 'packing';
  if (!field) return null;
  if (median(field.pockets.map((p) => mobility('dust', p.uStarPocket))) > H.blowing) return 'blowing';
  if (session.phase === 'rinsing' && moving(session.bed, field) > H.clearing) return 'clearing';
  return null;
}

/**
 * De meters (0 tot 1), de scheefstand in graden en de aanwijzing. `field` is het stromingsbeeld van `tick` of
 * `peekFlow`, of null als er nog geen is.
 */
export function observe(session, field) {
  const { fill, outletBlock } = bedState(session.bed);
  const load = share(mean(fill));
  return {
    flow: share((field?.Q ?? 0) / H.flowFull),
    load,
    bucket: share(bucketLeft(session)),
    level: session.setup.roll,
    hint: hintFor(session, field, { load, outletBlock }),
  };
}
