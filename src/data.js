// Alles wat in het spel te vinden, te kopen en te bezoeken is. Teksten staan in i18n.js.

export const FINDS = {
  // Goud in vijf maten, van klein naar groot: stof (spikkels), korrel, flake, picker, klompje.
  // size = halve breedte in de pan (bij een pan van 150 punten); de maten verschillen duidelijk.
  dust:      { sv: 'guldstoft',    price: 3,   kind: 'gold',  color: '#f6d05a', size: [0.4, 0.6] },
  grain:     { sv: 'guldkorn',     price: 6,   kind: 'gold',  color: '#f2bd3a', size: [0.9, 1.2] },
  flake:     { sv: 'guldflaga',    price: 26,  kind: 'gold',  color: '#f4c84a', size: [1.6, 2.2] },
  picker:    { sv: 'picker',       price: 70,  kind: 'gold',  color: '#f1b934', size: [2.8, 3.6] },
  nugget:    { sv: 'guldklimp',    price: 150, kind: 'gold',  color: '#efb52c', size: [5, 7] },
  garnet:    { sv: 'granat',       price: 18,  kind: 'gem',   color: '#a3192f', size: [4.5, 6] },
  quartz:    { sv: 'bergkristall', price: 12,  kind: 'gem',   color: '#e6f2f7', size: [4.5, 6.5] },
  amethyst:  { sv: 'ametist',      price: 40,  kind: 'gem',   color: '#8d5bc1', size: [5, 7] },
  copper:    { sv: 'kopparmalm',   price: 14,  kind: 'ore',   color: '#c46a35', size: [5, 7] },
  magnetite: { sv: 'magnetit',     price: 10,  kind: 'ore',   color: '#3b3d42', size: [5, 7] },
  fossil:    { sv: 'ortocerkalk',  price: 65,  kind: 'relic', color: '#a99a86', size: [8, 10] },
  coin:      { sv: 'gammalt öre',  price: 50,  kind: 'relic', color: '#b87333', size: [6, 7] },
  bead:      { sv: 'vikingapärla', price: 130, kind: 'relic', color: '#2f7fb5', size: [5.5, 6.5] },
  meteorite: { sv: 'meteorit',     price: 320, kind: 'relic', color: '#55504a', size: [7, 9] },
};

export const FIND_ORDER = ['dust', 'grain', 'flake', 'picker', 'nugget', 'garnet', 'quartz', 'amethyst', 'copper', 'magnetite', 'fossil', 'coin', 'bead', 'meteorite'];

export const LOCATIONS = {
  adelfors: {
    region: 'Småland', cost: 0, scene: 'forest',
    finds: [3, 4], sand: ['#c9b08a', '#b89c74', '#d8c39d', '#a88b63'],
    table: { grain: 60, flake: 14, picker: 3, nugget: 1.4, garnet: 12, quartz: 10, coin: 2, bead: 0.7 },
  },
  falun: {
    region: 'Dalarna', cost: 450, scene: 'dala',
    finds: [3, 5], sand: ['#b9967a', '#a7826a', '#c8a990', '#8f6b55'],
    table: { grain: 50, flake: 16, picker: 4, nugget: 2.2, copper: 14, quartz: 7, fossil: 3, coin: 4, bead: 0.8 },
  },
  lannavaara: {
    region: 'Lappland', cost: 1400, scene: 'fell',
    finds: [4, 6], sand: ['#9c958a', '#8a8378', '#b3ada2', '#77706a'],
    table: { grain: 44, flake: 24, picker: 7, nugget: 5.5, amethyst: 6, garnet: 6, quartz: 5 },
  },
  kiruna: {
    region: 'Lappland', cost: 3500, scene: 'aurora',
    finds: [4, 7], sand: ['#8d8f93', '#7a7c80', '#a4a6aa', '#64666b'],
    table: { grain: 40, flake: 26, picker: 10, nugget: 9, magnetite: 8, amethyst: 4, meteorite: 1.1 },
  },
};

export const LOCATION_ORDER = ['adelfors', 'falun', 'lannavaara', 'kiruna'];
for (const k of LOCATION_ORDER) LOCATIONS[k].key = k;

export const PANS = {
  tin:    { price: 0,    wash: 1.0,  bonus: 0, rim: '#4a4f55', bowl: ['#6b7077', '#3d4146'] },
  copper: { price: 250,  wash: 1.35, bonus: 1, rim: '#8a4b22', bowl: ['#b8743f', '#6e3a17'] },
  riffle: { price: 800,  wash: 1.7,  bonus: 2, rim: '#20262c', bowl: ['#3c4651', '#161b20'], riffles: true },
  master: { price: 2200, wash: 2.2,  bonus: 3, rim: '#c79a2e', bowl: ['#2d3f52', '#121c27'], riffles: true },
  xp:     { price: 5000, wash: 2.7,  bonus: 4, rim: '#3a55b0', bowl: ['#4a69c4', '#27408f'], riffles: true, zones: true }, // prijs, snelheid en bonus nog te bepalen
};

export const PAN_ORDER = ['tin', 'copper', 'riffle', 'master', 'xp'];
for (const k of PAN_ORDER) PANS[k].key = k;
// Upgrade naar de grote versie van dezelfde pan: de helft van de prijs van de volgende pan.
// De laatste pan (XP goudpan deluxe) heeft geen volgende pan; die upgrade is 5000 kr (nog te bepalen).
PAN_ORDER.forEach((k, i) => {
  const next = PANS[PAN_ORDER[i + 1]];
  PANS[k].upgrade = next ? Math.round(next.price / 2) : 5000;
});

// Grote pan: meer grind per pan, dus meer van alles; zeven en wassen duren wat langer.
export const LARGE = { volume: 1.5, sieveSpeed: 0.75, washSpeed: 0.85, shakeSpeed: 0.8 };

export const SLUICE_BOX = { sv: 'vaskränna' };
/** De goudwasgoot kost evenveel als alle pannen samen. */
export const sluicePrice = () => Object.values(PANS).reduce((sum, pan) => sum + pan.price, 0);

export const TOOLS = {
  sieve: { sv: 'stort såll', price: 150 },
  loupe: { sv: 'lupp', price: 300 },
  xpsieve: { sv: 'XP-klassificerare', price: 0, bundled: 'xp' }, // hoort bij de XP-pan, niet los te koop
};

// Licht voor het zoeken in het donker. Er brandt er één tegelijk (je kiest zelf welke).
// find: kans op een extra vondst per pan in het donker. dust: extra goudstof. gem: kans op een extra edelsteen (UV).
// pans: hoeveel pannen in het donker hij meegaat. refill: wat je nodig hebt om hem weer vol te maken.
export const LIGHTS = {
  stormlamp: { sv: 'stormlykta', price: 400, find: 0.35, dust: 0, gem: 0, glint: false, pans: 30, refill: 'oil', icon: '🏮' },
  headlamp: { sv: 'pannlampa', price: 900, find: 0.5, dust: 0.25, gem: 0, glint: true, pans: 15, refill: 'battery', icon: '🔦' },
  uvlamp: { sv: 'pannlampa med UV', price: 1800, find: 0.5, dust: 0.25, gem: 0.6, glint: true, pans: 8, refill: 'battery', icon: '🟣' },
};
// Bijvullen: een fles lampolie of een set batterijen maakt een lamp weer vol.
export const SUPPLIES = { oil: { sv: 'lampolja', price: 20, icon: '🛢️' }, battery: { sv: 'batterier', price: 40, icon: '🔋' } };
export const CHARGE_PANS = 20; // zonder batterijen: zo veel pannen aan de oplader
export const UV_DAY_COST = 2; // UV overdag gebruikt dubbel zoveel batterij
export const LIGHT_ORDER = ['stormlamp', 'headlamp', 'uvlamp'];

export const FURNITURE = [
  { id: 'rug',       sv: 'trasmatta',      price: 60 },
  { id: 'plant',     sv: 'pelargon',       price: 45 },
  { id: 'curtains',  sv: 'gardiner',       price: 80 },
  { id: 'chairs',    sv: 'stolar',         price: 110 },
  { id: 'table',     sv: 'bord',           price: 150 },
  { id: 'dalahorse', sv: 'dalahäst',       price: 75 },
  { id: 'shelf',     sv: 'hylla',          price: 110 },
  { id: 'lamp',      sv: 'lampa',          price: 95 },
  { id: 'painting',  sv: 'tavla',          price: 140 },
  { id: 'advent',    sv: 'adventsstjärna', price: 120 },
  { id: 'bed',       sv: 'säng',           price: 240 },
  { id: 'books',     sv: 'bokhylla',       price: 300 },
  { id: 'wallpaper', sv: 'tapet',          price: 380 },
  { id: 'stove',     sv: 'kakelugn',       price: 650 },
  { id: 'clock',     sv: 'moraklocka',     price: 900 },
];

export const MORNING_NOTE_COUNT = 10;

/** Goudprijs van de dag (alleen voor goud): tussen 80% en 130%, dag 1 altijd 100%. */
export function goldRate(day) {
  if (day <= 1) return 1;
  const x = Math.sin(day * 12.9898 + 4.1414) * 43758.5453;
  const r = x - Math.floor(x);
  return Math.round((0.8 + r * 0.5) * 20) / 20;
}

export function priceOf(type, day) {
  const f = FINDS[type];
  return f.kind === 'gold' ? Math.round(f.price * goldRate(day)) : f.price;
}
