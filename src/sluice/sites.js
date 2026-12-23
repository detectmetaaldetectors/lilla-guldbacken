// De werkplekken: op elke plek uit LOCATIONS drie stukken beek om de goot in te zetten.
// `depth` en `drop` (het verval over de goot) in meters, `speed` in m/s.
// Ondiep stroomt het hard en spoelt het goud er snel uit; diep stroomt het traag en pakt de goot dicht.
// `good` is een stand op het raster van 5 mm die daar goed werkt, waterpas, zonder omleidstenen en met ballast. Gevonden door
// hele rondes te spelen zoals in tools/sluice-report.mjs, en zo gekozen dat 5 mm ernaast ook nog werkt.
export const SITES = {
  adelfors: [
    { id: 'ondiep', depth: 0.10, speed: 1.0, drop: 0.12, good: { zUp: -0.015, zDown: 0.015 } },
    { id: 'midden', depth: 0.18, speed: 0.6, drop: 0.10, good: { zUp: -0.025, zDown: -0.005 } },
    { id: 'diep', depth: 0.32, speed: 0.35, drop: 0.08, good: { zUp: -0.025, zDown: -0.03 } },
  ],
  falun: [
    { id: 'ondiep', depth: 0.09, speed: 1.1, drop: 0.11, good: { zUp: -0.01, zDown: 0 } },
    { id: 'midden', depth: 0.16, speed: 0.65, drop: 0.095, good: { zUp: -0.025, zDown: -0.01 } },
    { id: 'diep', depth: 0.28, speed: 0.4, drop: 0.075, good: { zUp: -0.025, zDown: -0.03 } },
  ],
  lannavaara: [
    { id: 'ondiep', depth: 0.12, speed: 1.2, drop: 0.105, good: { zUp: -0.01, zDown: 0 } },
    { id: 'midden', depth: 0.20, speed: 0.7, drop: 0.09, good: { zUp: -0.025, zDown: -0.005 } },
    { id: 'diep', depth: 0.36, speed: 0.33, drop: 0.08, good: { zUp: -0.03, zDown: -0.03 } },
  ],
  kiruna: [
    { id: 'ondiep', depth: 0.11, speed: 1.15, drop: 0.115, good: { zUp: -0.01, zDown: 0.01 } },
    { id: 'midden', depth: 0.17, speed: 0.55, drop: 0.105, good: { zUp: -0.02, zDown: -0.015 } },
    { id: 'diep', depth: 0.40, speed: 0.3, drop: 0.085, good: { zUp: -0.025, zDown: -0.03 } },
  ],
};

/** De naam van de werkplek met deze maten, of null: een sessie onthoudt alleen de maten. */
export function spotAt(loc, site) {
  const spots = Object.hasOwn(SITES, loc) ? SITES[loc] : [];
  return spots.find((spot) => ['depth', 'speed', 'drop'].every((key) => spot[key] === site?.[key]))?.id ?? null;
}

/** De werkplek met deze naam op deze plek, of null als die er niet is. */
export function siteOf(loc, id) {
  return (Object.hasOwn(SITES, loc) && SITES[loc].find((spot) => spot.id === id)) || null;
}
