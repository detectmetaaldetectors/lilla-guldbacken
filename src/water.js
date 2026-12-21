// Het water in de pan: één hoeveelheid water met een eigen oppervlak.
// Het oppervlak blijft waterpas ten opzichte van de wereld (de zwaartekracht), niet ten opzichte
// van de pan. Kantel je de pan, dan loopt het water naar de lage kant; komt het daar boven de
// rand, dan stroomt het eroverheen en wordt het minder. Onder de rand lekt er niets.
// Alles in pan-eenheden: 1 = de straal van de pan, y = omhoog vanaf de bodem.
// x = rechts, z = naar de speler toe (de voorrand, van de speler af, ligt dus op z = -1).

export const H = 0.3; // hoogte van de rand boven de bodem
export const FLAT = 0.46; // straal van de vlakke bodem
export const RIM_Y = H + 0.024; // bovenkant van de rand: daar loopt het water overheen
export const FILL_Y = 0.235; // waterstand in een volle, vlak gehouden pan
export const MAX_TILT = 0.42; // voorover kantelen (radialen bij vol kantelen)
export const SIDE_TILT = 0.3; // opzij kantelen in de laatste stap
export const DIP_TILT = 0.24; // bijvullen: zo schuin gaat de voorrand de beek in
export const RIM_N = 48; // meetpunten rond de rand

/** Hoogte van de binnenkant van de pan op afstand r van het midden. */
export function bowlH(r) {
  if (r <= FLAT) return 0;
  return H * Math.pow(Math.min(1.15, (r - FLAT) / (1 - FLAT)), 1.25);
}

// Meetpunten om de inhoud te bepalen: ringen met gelijke oppervlakte per punt.
const RINGS = 14; const SEGS = 24;
const SX = []; const SZ = []; const SB = []; const SW = [];
for (let i = 0; i < RINGS; i++) {
  const r = (i + 0.5) / RINGS;
  for (let j = 0; j < SEGS; j++) {
    const a = ((j + 0.5 * (i % 2)) / SEGS) * Math.PI * 2;
    SX.push(Math.cos(a) * r); SZ.push(Math.sin(a) * r); SB.push(bowlH(r)); SW.push((r / RINGS) * ((Math.PI * 2) / SEGS));
  }
}
const RC = []; const RS = [];
for (let j = 0; j < RIM_N; j++) { const a = (j / RIM_N) * Math.PI * 2; RC.push(Math.cos(a)); RS.push(Math.sin(a)); }

/** Inhoud onder het vlak y = h + ax*x + az*z, binnen de pan. */
export function volume(h, ax, az) {
  let v = 0;
  for (let i = 0; i < SX.length; i++) { const d = h + ax * SX[i] + az * SZ[i] - SB[i]; if (d > 0) v += d * SW[i]; }
  return v;
}

/** De waterstand h die bij een inhoud hoort (bij een gegeven helling van het oppervlak). */
export function levelFor(v, ax, az) {
  if (v <= 1e-6) return -1;
  let lo = -0.8; let hi = 1.2;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (volume(m, ax, az) < v) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export const V_FULL = volume(FILL_Y, 0, 0);
const WEIR = 0.6; // hoe vlot het water over de rand loopt (overlaat): laag = een rustig straaltje dat lang aanhoudt
const TAIL = 0.12; // het laatste dunne laagje loopt hiermee weg (deel per seconde), zodat de straal echt ophoudt
export const Q_REF = 0.09;
const HEAD_MAX = 0.034; // dikte van het laagje water op de rand bij een volle straal // uitstroom die telt als 'volle straal' (voor het spoelen en het geluid)

export class PanWater {
  constructor() {
    this.v = 0; // inhoud
    this.h = -1; // waterstand in het midden van de pan
    this.ax = 0; this.az = 0; // helling van het oppervlak, gezien vanuit de pan
    this.vx = 0; this.vz = 0; // hoe snel die helling verandert (klotsen)
    this.q = 0; // uitstroom over de rand op dit moment
    this.flow = 0; // idem, 0..1 en iets gedempt
    this.head = 0; // hoe hoog het water boven de laagste plek van de rand staat
    this.dir = -Math.PI / 2; // waar het overloopt: hoek in de pan (x, z)
    this.half = 0; // halve breedte van de overloop langs de rand (radialen)
    this.slosh = 0; // hoe wild het water beweegt (voor geluid en rimpels)
    this.heads = new Float32Array(RIM_N); // waterhoogte boven de rand, per meetpunt
  }

  get frac() { return this.v / V_FULL; }

  /** Vul de pan (1 = vol). Het water ligt meteen rustig. */
  fill(frac = 1) { this.v = V_FULL * frac; this.vx = 0; this.vz = 0; }

  /**
   * Eén stap. rx, rz = stand van de pan (draaiing om de x- en z-as, zoals de pan getekend wordt),
   * shake = hoe hard er geschud wordt (0..1.6), time = speltijd.
   * De stroom hangt af van de hoek: een beetje kantelen geeft een dun straaltje dat lang aanhoudt.
   */
  step(dt, rx, rz, shake = 0, time = 0, hold = false) {
    // waterpas in de wereld, uitgedrukt in de pan
    const uy = Math.max(0.2, Math.cos(rz) * Math.cos(rx));
    let tx = -(Math.sin(rz) * Math.cos(rx)) / uy;
    let tz = Math.sin(rx) / uy;
    // schudden duwt het water heen en weer
    tx += shake * 0.042 * Math.sin(time * 10.3);
    tz += shake * 0.026 * Math.cos(time * 8.1);
    // het water heeft massa: het loopt achter op de pan en schiet door (veer met demping)
    const W = 8; const Z = 0.62; const n = dt > 0.02 ? 2 : 1; const hdt = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += (W * W * (tx - this.ax) - 2 * Z * W * this.vx) * hdt; this.ax += this.vx * hdt;
      this.vz += (W * W * (tz - this.az) - 2 * Z * W * this.vz) * hdt; this.az += this.vz * hdt;
    }
    this.slosh += (Math.min(1, Math.hypot(this.vx, this.vz) * 0.9) - this.slosh) * Math.min(1, dt * 8);

    const { ax, az } = this;
    const mag = Math.hypot(ax, az);
    let h = levelFor(this.v, ax, az);
    const hLip = RIM_Y - mag; // waterstand waarbij het water net de laagste plek van de rand raakt
    let q = 0;
    // hold = de pan wordt gevuld in de beek: dan loopt er niets uit
    if (!hold && this.v > 1e-6 && h > hLip) {
      for (let j = 0; j < RIM_N; j++) { const hd = h + ax * RC[j] + az * RS[j] - RIM_Y; if (hd > 0) q += Math.pow(hd, 1.5); }
      q *= WEIR * ((Math.PI * 2) / RIM_N);
      // nooit meer dan wat er boven de rand staat
      const excess = this.v - volume(hLip, ax, az);
      // het laatste dunne laagje loopt vlot weg, zodat de straal echt ophoudt en niet eindeloos nadruppelt
      const out = Math.min(q * dt + excess * (1 - Math.exp(-dt * TAIL)), excess * 0.7);
      this.v = Math.max(0, this.v - out);
      q = dt > 0 ? out / dt : 0;
      h = levelFor(this.v, ax, az);
    }
    this.q = q;
    this.flow += (Math.min(1.4, q / Q_REF) - this.flow) * Math.min(1, dt * 12);
    // Wat je ziet: het water staat tot aan de lage rand en loopt er als een dun laagje overheen.
    // Hoe dik dat laagje is, hangt af van hoeveel er stroomt, niet van hoeveel er nog uit moet.
    if (h > hLip) h = hLip + Math.min(h - hLip, HEAD_MAX * Math.pow(Math.max(0, this.flow), 0.67));
    this.h = h;
    this.head = Math.max(0, h - hLip);
    for (let j = 0; j < RIM_N; j++) this.heads[j] = Math.max(0, h + ax * RC[j] + az * RS[j] - RIM_Y);
    if (mag > 1e-4) this.dir = Math.atan2(az, ax);
    this.half = this.head > 0 && mag > 1e-4 ? Math.acos(Math.max(-1, Math.min(1, (RIM_Y - h) / mag))) : 0;
  }

  /** Waterhoogte boven de rand op hoek a (0 = geen overloop daar). */
  headAt(a) { return Math.max(0, this.h + this.ax * Math.cos(a) + this.az * Math.sin(a) - RIM_Y); }
}
