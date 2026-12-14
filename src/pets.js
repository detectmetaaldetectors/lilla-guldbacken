// Huisdieren: Kanelbulle de kat en een hond die je kunt adopteren. Hier staan alleen de regels
// (artikelen, tevredenheid, gezelligheid, hulp bij de beek); tekenen en teksten gebeurt elders.
import { FURNITURE } from './data.js';

// pet: voor wie. kind: food (porties), snack (stuks) of item (koop je één keer). n: hoeveel er in een zak zit.
export const PET_ITEMS = {
  catfood:   { pet: 'cat',  kind: 'food',  price: 40,  n: 5, sv: 'kattmat' },
  shrimp:    { pet: 'cat',  kind: 'snack', price: 30,  n: 3, sv: 'räkgodis' },
  mouse:     { pet: 'cat',  kind: 'item',  price: 40,  sv: 'lovikkamus' },
  scratch:   { pet: 'cat',  kind: 'item',  price: 120, sv: 'klösträd' },
  waterbowl: { pet: 'cat',  kind: 'item',  price: 30,  sv: 'vattenskål' },
  catbed:    { pet: 'cat',  kind: 'item',  price: 70,  sv: 'kattkorg' },
  brush:     { pet: 'both', kind: 'item',  price: 35,  sv: 'borste' },
  dogfood:   { pet: 'dog',  kind: 'food',  price: 90,  n: 5, sv: 'hundmat' },
  antler:    { pet: 'dog',  kind: 'snack', price: 45,  n: 3, sv: 'älghorn' },
  ball:      { pet: 'dog',  kind: 'item',  price: 30,  sv: 'boll' },
  leash:     { pet: 'dog',  kind: 'item',  price: 80,  sv: 'koppel och reflexväst' },
  dogbed:    { pet: 'dog',  kind: 'item',  price: 150, sv: 'hundbädd' },
  dogbowl:   { pet: 'dog',  kind: 'item',  price: 30,  sv: 'matskål' },
};
// Volgorde in de winkel
export const PET_SHOP = {
  cat: ['catfood', 'shrimp', 'mouse', 'scratch', 'waterbowl', 'catbed', 'brush'],
  dog: ['dogfood', 'antler', 'ball', 'leash', 'dogbed', 'dogbowl', 'brush'],
};
export const PETS = ['cat', 'dog'];
const SCORE = { fed: 40, item: 6, petted: 10, snack: 20 };
const ITEMS_PER_PET = 5;
const PET_POINTS = 4; // gezelligheidspunten per dier
export const MYS_MAX = FURNITURE.length + 2 * PET_POINTS;

const newPet = (name, food) => ({ name, happy: 60, food, snacks: 0, items: [], pettedDay: 0, snackDay: 0 });
const num = (v, d) => (Number.isFinite(v) ? v : d);
function repair(p, name) {
  p.name = typeof p.name === 'string' && p.name.trim() ? p.name : name;
  p.happy = Math.min(100, Math.max(0, num(p.happy, 60)));
  p.food = Math.max(0, Math.floor(num(p.food, 0)));
  p.snacks = Math.max(0, Math.floor(num(p.snacks, 0)));
  p.items = Array.isArray(p.items) ? p.items.filter((k) => PET_ITEMS[k]?.kind === 'item') : [];
  p.pettedDay = num(p.pettedDay, 0);
  p.snackDay = num(p.snackDay, 0);
  return p;
}

/** Zorgt dat een (oude) spelstand huisdieren heeft. Mag altijd opnieuw worden aangeroepen. */
export function ensurePets(state) {
  if (!Array.isArray(state.owned)) state.owned = [];
  state.stall = Array.isArray(state.stall) ? state.stall.filter((x) => x && typeof x === 'object') : []; // kapotte regels eruit
  if (!state.pets || typeof state.pets !== 'object') state.pets = { cat: newPet('Kanelbulle', 7), dog: null };
  state.pets.cat = repair(state.pets.cat && typeof state.pets.cat === 'object' ? state.pets.cat : newPet('Kanelbulle', 7), 'Kanelbulle');
  state.pets.dog = state.pets.dog && typeof state.pets.dog === 'object' ? repair(state.pets.dog, 'Bamse') : null;
  state.petBrush = !!state.petBrush;
  // de kattenmand was een meubel van de timmerman; nu hoort hij bij Kanelbulle
  const hadBed = state.owned.includes('catbed') || state.stall.some((x) => x.kind === 'furn' && x.key === 'catbed');
  state.owned = state.owned.filter((k) => k !== 'catbed');
  state.stall = state.stall.filter((x) => !(x.kind === 'furn' && x.key === 'catbed'));
  if (hadBed && !state.pets.cat.items.includes('catbed')) state.pets.cat.items.push('catbed');
  return state;
}

/** Naam die de speler typt: zonder spaties eromheen, hooguit 16 tekens, leeg wordt Bamse. */
export function cleanName(s) {
  const n = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
  return n || 'Bamse';
}

export function adopt(state, name) {
  if (state.pets.dog) return false;
  state.pets.dog = newPet(cleanName(name), 5); // hij krijgt een zak voer mee
  return true;
}

export function owns(state, who, id) {
  const it = PET_ITEMS[id];
  if (!it || it.kind !== 'item' || !state.pets[who]) return false;
  if (it.pet === 'both') return !!state.petBrush;
  return it.pet === who && state.pets[who].items.includes(id);
}

export function itemCount(state, who) {
  const p = state.pets[who];
  if (!p) return 0;
  return Math.min(ITEMS_PER_PET, p.items.length + (state.petBrush ? 1 : 0));
}

/** Koopt een artikel en betaalt het. false = niet gelukt (geld, al gekocht, geen hond, onbekend). */
export function buy(state, id) {
  const it = PET_ITEMS[id];
  if (!it || state.kr < it.price) return false;
  const who = it.pet === 'both' ? 'cat' : it.pet;
  const p = state.pets[who];
  if (!p) return false;
  if (it.kind === 'item') {
    if (it.pet === 'both') { if (state.petBrush) return false; state.petBrush = true; }
    else { if (p.items.includes(id)) return false; p.items.push(id); }
  } else if (it.kind === 'food') p.food += it.n;
  else p.snacks += it.n;
  state.kr -= it.price;
  return true;
}

/** Aaien: geeft true als dit de eerste aai van vandaag is (alleen die telt mee). */
export function petNow(state, who) {
  const p = state.pets[who];
  if (!p || p.pettedDay === state.day) return false;
  p.pettedDay = state.day;
  return true;
}

/** Snack geven: 'ok', 'none' (geen snacks in huis) of 'done' (vandaag al gehad). */
export function giveSnack(state, who) {
  const p = state.pets[who];
  if (!p) return 'none';
  if (p.snackDay === state.day) return 'done';
  if (p.snacks < 1) return 'none';
  p.snacks--; p.snackDay = state.day;
  return 'ok';
}

export function dayScore(state, who, fed) {
  const p = state.pets[who];
  if (!p) return 0;
  return (fed ? SCORE.fed : 0) + itemCount(state, who) * SCORE.item
    + (p.pettedDay === state.day ? SCORE.petted : 0) + (p.snackDay === state.day ? SCORE.snack : 0);
}

/** De nacht: elk dier eet een portie en de tevredenheid schuift naar de dagscore. Aanroepen vóór day++. */
export function nightly(state) {
  const out = [];
  for (const who of PETS) {
    const p = state.pets[who];
    if (!p) continue;
    const fed = p.food > 0;
    if (fed) p.food--;
    const score = dayScore(state, who, fed);
    const before = p.happy;
    const next = before + 0.4 * (score - before);
    p.happy = Math.min(100, Math.max(0, score >= before ? Math.ceil(next) : Math.floor(next)));
    out.push({ who, fed, before, happy: p.happy, food: p.food });
  }
  return out;
}

export function mood(pet) {
  return pet.happy >= 70 ? 'happy' : pet.happy < 30 ? 'sad' : 'ok'; // sip pas onder 30: één nacht zonder voer is nog geen sip dier
}

export const petPoints = (pet) => (pet ? Math.floor(pet.happy / (100 / PET_POINTS)) : 0);

/** Gezelligheid: 1 punt per meubel, plus 0-4 per dier. */
export function mysPoints(state) {
  const furn = FURNITURE.filter((f) => state.owned.includes(f.id)).length;
  return furn + petPoints(state.pets.cat) + petPoints(state.pets.dog);
}

/** Kans per schep dat de hond iets extra's opsnuffelt. */
export function dogFindChance(state) {
  const d = state.pets?.dog;
  if (!d || d.happy < 50) return 0;
  return d.happy >= 75 ? 0.2 : 0.1;
}

/** Een tevreden hond brengt één keer per dag een weggegooid klompje terug. */
export function rescueNugget(state) {
  const d = state.pets?.dog;
  if (!d || d.happy < 75 || state.rescueDay === state.day) return false;
  state.rescueDay = state.day;
  return true;
}
