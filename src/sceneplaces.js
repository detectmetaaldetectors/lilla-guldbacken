// De plekken bij de beek: wat er per plek te zien is, waar de dieren lopen en welke voorwerpen
// uit het schilderij (stam, rots, varens) vóór de dieren staan.
// Dit bestand gebruikt niets uit de browser, zodat de gegevens met `npm test` te controleren zijn.
// Maten: dezelfde eenheden als het schilderij (900 breed), zie PAINTED in scenes.js.

// Diepte: hoe ver iets weg staat. Een hoger getal is dichterbij. Een voorwerp verbergt een dier
// als het voorwerp dichterbij staat dan het dier.
export const DEPTH = { far: 10, owl: 20, ground: 30, kingfisher: 45, pet: 90 };
// De dieptes die een voorwerp kan hebben: 15 = alleen voor de eland en de rendieren (een heuvelrand in de verte);
// 25 = achter de loopdieren, maar voor de uil en de eland;
// 40 = voor de loopdieren; 50 = ook voor de ijsvogel.
export const COVER_Z = [15, 25, 40, 50];

/** Waar Kanelbulle zit op een geschilderde plek: [midden x, onderkant y, hoogte]. */
export const SIT_SPOT = { adelfors: [628, 252, 64], falun: [668, 306, 62], lannavaara: [756, 344, 60], kiruna: [742, 392, 58] };

// Per plek: het stuk schilderij dat je ziet (view), waar de zon vandaan komt (sun) en haar stralen
// (hoek in graden vanaf recht omlaag, lengte, breedte), de mist boven het water, het stukje lucht
// voor maan en sterren, en de paden van de dieren.
// ground: [van, naar, schaal, heen-en-terug]; far: de eland in de verte; fly: hoogte van vogels;
// owl: op welke hoogte de uil vliegt (van, tot), als dat niet gewoon hoog in de lucht is;
// pet: tot waar de kat en de hond een stukje lopen; first: het dier dat meteen bij het begin langskomt.
// Elke plek heeft iets eigens: Ädelfors de ijsvogel, de das, stofjes in het zonlicht en vuurvliegjes;
// Falun de vos, de ree en rook uit de schoorstenen; Lannavaara een kudde rendieren; Kiruna de poolvos,
// de sneeuwuil, de sneeuwhaas en vallende sterren.
// cover: de voorwerpen waar dieren achterlangs gaan: naam, diepte (z, zie COVER_Z), soort en omtrek (pts).
// Bij een vast voorwerp (solid: stam, rots) is de omtrek het voorwerp zelf. Bij bladeren (leaf: varens, takken)
// is de omtrek alleen het zoekgebied: wat daarbinnen de kleur van blad heeft, telt mee. Geel berkenblad tegen de
// lucht heet warm: daar telt alles mee wat niet het blauw van lucht en heuvels heeft. Het precieze masker
// maakt tools/cover-masks.mjs daaruit (assets/game/cover-<plek>-<diepte>.webp); draai dat na elke wijziging hier.
export const PLACES = {
  adelfors: {
    view: [0, 0, 900, 280], sun: [300, -30], rays: [[-34, 360, 90], [-14, 330, 60], [8, 340, 80], [30, 380, 70]],
    mist: [[380, 228, 300, 26], [640, 205, 220, 20]], sky: [170, 0, 300, 85], stars: 16, moon: [305, 40, 19], forest: true,
    ground: [[118, 222], [222, 240], 0.5, true], far: [[62, 208], [335, 201], 0.36], fly: [228, 46], pet: [770, 264],
    motes: [150, 40, 380, 200], fireflies: true, first: 'kingfisher',
    animals: ['squirrel', 'hare', 'moose', 'kingfisher', 'badger', 'owl'],
    // De eland komt achter de linkerstam en de varens vandaan en loopt over de verre oever. De kleine dieren
    // komen achter de varens vandaan de bemoste rots op. De uil vliegt achter de stammen en de berk langs.
    cover: [
      { name: 'takken links', z: 25, kind: 'leaf', pts: [[0, 0], [215, 0], [215, 75], [0, 75]] },
      { name: 'linkerstam', z: 25, kind: 'solid', pts: [[38, 15], [100, 15], [100, 65], [112, 72], [118, 85], [112, 92], [100, 88], [100, 150], [36, 152], [38, 140], [42, 100]] },
      { name: 'varens en bessen links', z: 40, kind: 'leaf', pts: [[0, 140], [60, 150], [66, 128], [104, 128], [110, 158], [150, 158], [185, 160], [185, 176], [158, 196], [166, 210], [162, 224], [150, 228], [150, 290], [0, 290]] },
      { name: 'voet van de linkerstam', z: 40, kind: 'solid', pts: [[72, 158], [104, 158], [104, 206], [78, 206]] },
      { name: 'plantje op de oever', z: 25, kind: 'solid', pts: [[198, 182], [207, 190], [215, 205], [226, 190], [234, 182], [238, 192], [232, 206], [240, 212], [228, 226], [207, 223], [196, 205]] },
      { name: 'takken rechts', z: 25, kind: 'leaf', pts: [[615, 0], [900, 0], [900, 80], [650, 80], [650, 48], [615, 42]] },
      { name: 'rechterstam', z: 25, kind: 'solid', pts: [[738, 20], [797, 10], [797, 93], [800, 160], [800, 200], [720, 200], [727, 180], [733, 153], [735, 110], [738, 76], [722, 80], [704, 86], [702, 80], [718, 70], [738, 62]] },
      { name: 'berk', z: 50, kind: 'solid', pts: [[830, 0], [838, 93], [847, 160], [852, 227], [857, 290], [885, 290], [880, 227], [867, 160], [866, 140], [900, 86], [900, 66], [864, 115], [863, 93], [857, 0]] },
    ],
  },
  falun: {
    view: [0, 0, 900, 330], sun: [240, -40], rays: [[-30, 380, 90], [-8, 360, 70], [16, 390, 80], [36, 420, 70]],
    mist: [[420, 288, 320, 28], [300, 225, 240, 20]], sky: [170, 0, 360, 70], stars: 16, moon: [255, 32, 18], forest: true,
    ground: [[72, 246], [400, 244], 0.4, true], far: [[650, 214], [400, 217], 0.32], fly: [296, 50], pet: [806, 302],
    smoke: [[336, 34], [679, 50]], first: 'fox',
    animals: ['squirrel', 'hare', 'moose', 'fox', 'roe', 'owl'],
    // De eland komt achter het kleine rode huis vandaan. De vos, de ree en de kleine dieren komen achter de
    // linkerstam en de varens vandaan en lopen over de oever voor de huizen. De uil vliegt achter de stammen langs.
    cover: [
      { name: 'takken links', z: 40, kind: 'leaf', pts: [[0, 0], [215, 0], [215, 60], [150, 80], [0, 85]] },
      { name: 'linkerstam', z: 40, kind: 'solid', pts: [[43, 10], [105, 10], [103, 78], [125, 100], [121, 109], [107, 101], [108, 143], [110, 193], [113, 230], [112, 258], [52, 258], [36, 185], [38, 103], [40, 60]] },
      { name: 'varens en bessen links', z: 40, kind: 'leaf', tone: 0.5, pts: [[0, 165], [45, 165], [85, 185], [100, 200], [112, 196], [150, 200], [196, 198], [198, 214], [180, 232], [172, 252], [160, 262], [150, 266], [150, 340], [0, 340]] },
      { name: 'plantje bij de rots', z: 40, kind: 'solid', pts: [[203, 228], [214, 222], [222, 240], [236, 225], [243, 240], [251, 227], [258, 238], [250, 255], [258, 262], [240, 275], [218, 275], [208, 255]] },
      { name: 'het kleine rode huis', z: 25, kind: 'solid', pts: [[547, 152], [575, 112], [740, 112], [740, 250], [575, 250], [573, 160], [556, 166]] },
      { name: 'takken rechts', z: 25, kind: 'leaf', pts: [[685, 0], [900, 0], [900, 90], [700, 90], [700, 55], [685, 50]] },
      { name: 'rechterstam', z: 25, kind: 'solid', pts: [[795, 20], [855, 20], [858, 103], [862, 200], [790, 200], [793, 153], [795, 95], [760, 109], [755, 102], [795, 80]] },
    ],
  },
  lannavaara: {
    view: [0, 30, 900, 340], sun: [40, 60], rays: [], mist: [[300, 250, 360, 26], [650, 300, 300, 24]],
    sky: [0, 30, 900, 95], stars: 46, moon: [420, 72, 16], aurora: true,
    ground: [[690, 224], [-10, 290], 0.4, false], far: [[200, 280], [630, 236], 0.27], fly: [0, 95], pet: [585, 338], first: 'reindeer',
    animals: ['hare', 'reindeer', 'owl'],
    // De rendieren lopen achter de heuvelrand langs (hun poten vallen erachter weg) en verdwijnen achter het huisje.
    // De haas komt achter het huisje vandaan en rent over de heuvelrand. De uil vliegt achter de berken langs.
    cover: [
      { name: 'de heuvel vooraan', z: 15, kind: 'solid', pts: [[0, 278], [150, 266], [300, 257], [440, 248], [467, 238], [500, 232], [533, 225], [563, 220], [596, 228], [736, 228], [753, 203], [800, 200], [850, 193], [900, 187], [900, 375], [0, 375]] },
      { name: 'het huisje', z: 40, kind: 'solid', pts: [[584, 170], [627, 122], [668, 128], [668, 112], [688, 112], [688, 134], [743, 172], [736, 178], [736, 228], [596, 230], [596, 178]] },
      { name: 'stam van de linkerberk', z: 25, kind: 'solid', pts: [[541, 157], [547, 157], [546, 180], [544, 190], [550, 200], [562, 212], [572, 224], [576, 230], [566, 230], [556, 216], [544, 204], [537, 192], [538, 180], [540, 168]] },
      { name: 'stam van de rechterberk', z: 25, kind: 'solid', pts: [[564, 150], [570, 150], [569, 168], [563, 178], [564, 187], [572, 196], [575, 207], [584, 224], [584, 230], [575, 230], [567, 210], [566, 199], [557, 189], [556, 178], [561, 168]] },
      { name: 'struikje tegen het huisje', z: 25, kind: 'solid', pts: [[580, 206], [586, 200], [594, 201], [597, 208], [597, 228], [582, 228]] },
      { name: 'berken links', z: 25, kind: 'warm', pts: [[478, 65], [605, 65], [605, 160], [580, 172], [580, 200], [478, 200]] },
      { name: 'berken rechts', z: 25, kind: 'warm', pts: [[660, 40], [890, 40], [890, 180], [745, 180], [745, 165], [690, 130], [690, 108], [660, 108]] },
    ],
  },
  kiruna: {
    view: [0, 60, 900, 340], sun: [10, 190], rays: [], mist: [[500, 372, 380, 26], [220, 330, 280, 22]],
    sky: [0, 60, 900, 90], stars: 46, moon: [735, 112, 16], aurora: true,
    ground: [[680, 352], [-10, 378], 0.3, false], far: [[40, 345], [325, 332], 0.32], fly: [0, 120], owl: [236, 262], pet: [585, 392],
    meteors: true, first: 'arcticfox',
    animals: ['snowhare', 'arcticfox', 'snowyowl', 'moose'],
    // De eland komt achter de grote berk links vandaan. De poolvos en de sneeuwhaas komen achter het rode huis
    // vandaan, rennen over de vlakte en verdwijnen achter de berk. De sneeuwuil vliegt laag, achter de berk langs.
    cover: [
      { name: 'grote berk links', z: 40, kind: 'warm', tone: 0.68, pts: [[0, 250], [25, 235], [55, 215], [90, 222], [108, 245], [128, 262], [122, 290], [135, 320], [128, 345], [110, 352], [70, 352], [0, 352]] },
      { name: 'stam van de berk', z: 40, kind: 'solid', pts: [[52, 300], [66, 300], [68, 400], [50, 400]] },
      { name: 'onderste takken van de berk', z: 40, kind: 'solid', pts: [[0, 350], [112, 350], [120, 366], [114, 400], [0, 400]] },
      { name: 'berkje vooraan links', z: 40, kind: 'solid', pts: [[119, 400], [119, 376], [128, 362], [134, 346], [148, 337], [162, 341], [173, 354], [174, 368], [186, 376], [190, 400]] },
      { name: 'berkje vooraan midden', z: 40, kind: 'solid', pts: [[208, 400], [205, 376], [205, 362], [210, 356], [220, 354], [219, 336], [228, 326], [240, 315], [248, 326], [257, 340], [256, 356], [266, 380], [268, 400]] },
      { name: 'berkje vooraan rechts', z: 40, kind: 'solid', pts: [[268, 400], [272, 376], [276, 366], [288, 360], [298, 370], [302, 384], [300, 400]] },
      { name: 'het rode huis', z: 40, kind: 'solid', pts: [[610, 312], [647, 275], [672, 283], [672, 276], [690, 276], [690, 290], [734, 310], [728, 316], [728, 358], [618, 358], [618, 316]] },
    ],
  },
};

// PAINT: hoe hoog elk geschilderd dier in het landschap is, in eenheden van het schilderij (de zittende
// kat is ongeveer 64 hoog), en welk plaatje (ref) die maat bepaalt. Zie SIZES in scenelife.js.
export const PAINT = {
  squirrel: { ref: 2, h: 28 }, hare: { ref: 2, h: 48 }, snowhare: { ref: 2, h: 48 }, fox: { ref: 2, h: 60 }, arcticfox: { ref: 2, h: 54 },
  roe: { ref: 0, h: 84 }, badger: { ref: 0, h: 36 }, moose: { ref: 4, h: 165 }, reindeer: { ref: 4, h: 150 },
  kingfisher: { ref: 1, h: 20 }, owl: { ref: 1, h: 30 }, snowyowl: { ref: 1, h: 32 },
};

const FAR = ['moose', 'reindeer'];
const OWLS = ['owl', 'snowyowl'];

/** Hoe ver een dier weg is (zie DEPTH). */
export function depthOf(kind) {
  if (FAR.includes(kind)) return DEPTH.far;
  if (OWLS.includes(kind)) return DEPTH.owl;
  if (kind === 'kingfisher') return DEPTH.kingfisher;
  if (kind === 'cat' || kind === 'dog') return DEPTH.pet;
  return DEPTH.ground;
}

/** De voorwerpen van een plek die dichterbij staan dan diepte z (en een dier op die diepte dus verbergen). */
export function coversOver(P, z) {
  return (P.cover || []).filter((c) => c.z > z);
}

/** Ligt het punt (x, y) binnen de omtrek pts? */
export function inside(pts, x, y) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Zit het punt (x, y) voor dit dier achter een voorwerp? */
export function hiddenAt(P, kind, x, y) {
  return coversOver(P, depthOf(kind)).some((c) => inside(c.pts, x, y));
}

/**
 * De route van een dier op een plek: de lijn waarover het loopt (from, to) en hoe hoog het dier daar is (h).
 * Bij loopdieren is de lijn waar de voeten staan; bij vogels vliegt het midden van het dier over de lijn.
 */
export function bodyOf(P, kind) {
  const [vx, , vw] = P.view; const h = PAINT[kind].h;
  if (OWLS.includes(kind)) { const y = P.owl ? (P.owl[0] + P.owl[1]) / 2 : P.sky[1] + 0.675 * P.sky[3]; return { from: [vx, y], to: [vx + vw, y], h }; }
  if (kind === 'kingfisher') return { from: [vx, P.fly[0]], to: [vx + vw, P.fly[0]], h };
  if (FAR.includes(kind)) return { from: P.far[0], to: P.far[1], h: h * P.far[2] * (kind === 'reindeer' ? 1.1 : 1) };
  return { from: P.ground[0], to: P.ground[1], h: (h * P.ground[2]) / 0.5 };
}

/**
 * Waar een loopdier onderweg even stilhoudt (als deel van de route, 0.4 tot 0.9): een plek waar het te zien is,
 * niet achter een boom of struik. rnd geeft een getal van 0 tot 1 (in het spel Math.random).
 */
export function restPoint(P, kind, rnd) {
  const { from, to, h } = bodyOf(P, kind);
  const hidden = (s) => hiddenAt(P, kind, from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s - h / 2);
  let s = 0.5 + rnd() * 0.3;
  for (let i = 0; i < 12 && hidden(s); i++) s = 0.4 + rnd() * 0.5;
  // nog steeds verborgen: neem het eerste zichtbare punt
  for (let k = 0.4; hidden(s) && k <= 0.9; k += 0.02) s = k;
  return s;
}
