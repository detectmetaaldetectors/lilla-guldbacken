// De boekhouding: elke vondst uit de emmer is op elk moment op precies één plek.

const PLACES = ['bucket', 'transit', 'pockets', 'rejects', 'catchBucket', 'concentrate', 'tailings', 'spilled', 'residue'];

/** Aantal per soort in een lijst vondsten. */
export function countByType(finds) {
  const counts = {};
  for (const { type, count } of finds) counts[type] = (counts[type] ?? 0) + count;
  return counts;
}

/** Telt vondsten op bij een telling per soort. */
export function addCounts(counts, finds) {
  for (const [type, count] of Object.entries(countByType(finds))) counts[type] = (counts[type] ?? 0) + count;
}

/**
 * Per soort het aantal op elke plek. `places` is { bucket: [vondsten], transit: [...], ... };
 * een plek die ontbreekt is leeg.
 */
export function totals(places) {
  const result = {};
  for (const place of PLACES) {
    for (const [type, count] of Object.entries(countByType(places[place] ?? []))) {
      result[type] ??= Object.fromEntries(PLACES.map((p) => [p, 0]));
      result[type][place] = count;
    }
  }
  return result;
}

/** Gooit een fout als er een vondst kwijt of bijgekomen is, of als een aantal niet deugt. */
export function assertConserved(inputFinds, places) {
  for (const list of [inputFinds, ...PLACES.map((p) => places[p] ?? [])]) {
    for (const { type, count } of list) {
      if (!Number.isInteger(count) || count < 0) throw new Error(`Boekhouding: ${type} heeft een ongeldig aantal: ${count}`);
    }
  }
  const input = countByType(inputFinds);
  const found = totals(places);
  for (const type of new Set([...Object.keys(input), ...Object.keys(found)])) {
    const expected = input[type] ?? 0;
    const byPlace = Object.entries(found[type] ?? {}).filter(([, n]) => n > 0);
    const sum = byPlace.reduce((total, [, n]) => total + n, 0);
    if (sum !== expected) {
      throw new Error(`Boekhouding: ${type}: ingevoerd ${expected}, geteld ${sum} (${byPlace.map(([p, n]) => `${p} ${n}`).join(', ')})`);
    }
  }
}
