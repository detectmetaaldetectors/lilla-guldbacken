// Eigen toeval met een toestand van één getal, zodat opslaan en verder spelen precies hetzelfde geeft.

/** Generator (mulberry32). `state` kun je lezen en terugzetten. */
export function makeRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Geheel getal van a tot en met b. */
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    /** Een sleutel uit een tabel { sleutel: gewicht }. */
    pick(table) {
      const entries = Object.entries(table).filter(([, weight]) => weight > 0);
      let r = next() * entries.reduce((sum, [, weight]) => sum + weight, 0);
      for (const [key, weight] of entries) {
        r -= weight;
        if (r < 0) return key;
      }
      return entries[entries.length - 1][0];
    },
    get state() { return state; },
    set state(value) { state = value >>> 0; },
  };
}

/** Vaste hash (FNV-1a) van een tekst naar een geheel getal. */
export function seedFrom(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
