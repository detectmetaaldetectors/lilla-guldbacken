// Rekent uit waar een voorwerp uit het schilderij (stam, rots, varens, takken) precies zit, punt voor punt.
// De omtrek uit sceneplaces.js is bij bladeren alleen het zoekgebied: daarbinnen telt alleen wat de kleur
// van blad heeft. Zo blijft de open ruimte tussen de bladen vrij en verdwijnt een dier daar niet.
// Dit bestand rekent alleen; het lezen en schrijven van de plaatjes doet cover-masks.mjs.
import { inside } from '../src/sceneplaces.js';

/**
 * Heeft dit punt de kleur van blad? Geelgroen blad, donkergroen blad met zijn omlijning, of een rode bes.
 * tone: hoe blauw het groen hooguit mag zijn (blauw gedeeld door groen). Lager = strenger; nodig waar
 * achter het blad zonnig gras ligt, dat bijna dezelfde kleur heeft.
 */
export function isLeaf(r, g, b, tone = 0.62) {
  if (r > 1.9 * g && r > 100) return true; // rode bes
  if (Math.max(r, g, b) < 80) return b < 0.86 * g && r <= 1.02 * g; // donker blad of omlijning (mist is blauwer)
  return b < tone * g && r <= 1.06 * g; // geelgroen blad (mist is blauwer, een stam roder)
}

/**
 * Heeft dit punt een warme kleur (geel, olijf, bruin), dus niet het blauw van lucht en verre heuvels?
 * Voor geel berkenblad met zijn takjes tegen de lucht. tone: hoe blauw het hooguit mag zijn.
 */
export function isWarm(r, g, b, tone = 0.8) {
  return b < tone * g;
}

/**
 * Waar de voorwerpen zitten in een plaatje van w bij h punten (rgba, vier getallen per punt).
 * covers: [{ kind: 'solid' | 'leaf' | 'warm', pts, tone }] met de omtrek in de maten van het schilderij; (ox, oy) is de
 * hoek van het schilderij waar het plaatje begint. Geeft per punt 0 (vrij) tot 255 (gedekt), met een zachte rand.
 */
export function coverAlpha(rgba, w, h, covers, ox = 0, oy = 0) {
  let m = new Uint8Array(w * h);
  for (const c of covers) {
    const xs = c.pts.map((p) => p[0] - ox); const ys = c.pts.map((p) => p[1] - oy);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))); const x1 = Math.min(w - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))); const y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!inside(c.pts, x + ox + 0.5, y + oy + 0.5)) continue;
        const o = (y * w + x) * 4;
        const r = rgba[o]; const g = rgba[o + 1]; const b = rgba[o + 2];
        if (c.kind === 'leaf' ? isLeaf(r, g, b, c.tone) : c.kind === 'warm' ? isWarm(r, g, b, c.tone) : true) m[y * w + x] = 1;
      }
    }
  }
  // Opruimen. Buiten het plaatje telt als "hetzelfde als de rand", zodat de rand niet wegslijt.
  const get = (src, x, y) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const pass = (src, fn) => { const out = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = fn(src, x, y); return out; };
  const grow = (s, x, y) => (get(s, x, y) || get(s, x - 1, y) || get(s, x + 1, y) || get(s, x, y - 1) || get(s, x, y + 1) ? 1 : 0);
  const shrink = (s, x, y) => (get(s, x, y) && get(s, x - 1, y) && get(s, x + 1, y) && get(s, x, y - 1) && get(s, x, y + 1) ? 1 : 0);
  // 1. dunne donkere lijntjes in het blad dichtmaken: twee punten uitdijen, twee punten krimpen
  m = pass(pass(pass(pass(m, grow), grow), shrink), shrink);
  // 2. kleine gaatjes dichtmaken en losse spikkels weghalen
  fillSmall(m, w, h, 0, 40, true);
  fillSmall(m, w, h, 1, 30, false);
  // 3. de rand gladstrijken: een punt telt mee als de meeste van zijn buren meetellen
  m = pass(m, (s, x, y) => { let n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) n += get(s, x + i, y + j); return n >= 5 ? 1 : 0; });
  // 4. zachte rand: het gemiddelde van elk punt met zijn buren
  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) n += get(m, x + i, y + j); alpha[y * w + x] = Math.round((n / 9) * 255); }
  return alpha;
}

// Zoek aaneengesloten vlekjes met waarde `val` die kleiner zijn dan `max` punten en keer ze om.
// Met keepEdge blijven vlekjes die de rand van het plaatje raken staan (dat is gewoon de achtergrond).
function fillSmall(m, w, h, val, max, keepEdge) {
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || m[start] !== val) continue;
    const blob = [start]; seen[start] = 1; let edge = false;
    for (let k = 0; k < blob.length; k++) {
      const i = blob[k]; const x = i % w; const y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && !seen[j] && m[j] === val) { seen[j] = 1; blob.push(j); }
      }
    }
    if (blob.length < max && !(keepEdge && edge)) for (const i of blob) m[i] = 1 - val;
  }
}
