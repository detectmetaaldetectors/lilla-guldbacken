// De spelstand lezen en schrijven: oude standen aanvullen, kapotte onderdelen herstellen en melden wat er misging.
// De opslag zelf en een nieuw spel (`fresh`) komen van de aanroeper.
import { LOCATIONS, PANS, LIGHTS, LIGHT_ORDER } from './data.js';
import { ensurePets } from './pets.js';
import { normalizeSluice } from './sluice/store.js';

/** Vult een opgeslagen stand aan met wat er later in het spel bij kwam. */
function merge(saved, fresh) {
  const s = { ...fresh(), ...saved };
  s.stats = { ...fresh().stats, ...(s.stats || {}) };
  if (!LOCATIONS[s.loc]) s.loc = 'adelfors';
  if (!PANS[s.pan]) s.pan = 'tin';
  for (const k of LIGHT_ORDER) if (s.tools.includes(k) && s.lampFuel[k] === undefined) s.lampFuel[k] = LIGHTS[k].pans;
  // de XP-classifier hoort gratis bij de XP-pan (ook bij een oudere spelstand)
  if (s.pans.includes('xp') && !s.tools.includes('xpsieve')) s.tools.push('xpsieve');
  return ensurePets(s);
}

function parse(text, fresh) {
  const saved = JSON.parse(text);
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Geen spelstand');
  return merge(saved, fresh);
}

/**
 * Maakt van de opgeslagen tekst een stand om mee te spelen: { state, problems }. `text` is null als er nog niets is
 * opgeslagen. `problems` bevat 'unreadable' als er een nieuw spel is begonnen, en wat er aan de goot mis was.
 */
export function readSave(text, fresh) {
  let state;
  const problems = [];
  try {
    state = text === null ? fresh() : parse(text, fresh);
  } catch {
    state = fresh();
    problems.push('unreadable');
  }
  const { sluice, problems: sluiceProblems } = normalizeSluice(state.sluice);
  state.sluice = sluice;
  state.tool = state.tool === 'sluice' && sluice.owned ? 'sluice' : 'pan';
  return { state, problems: [...problems, ...sluiceProblems] };
}

/**
 * Bewaart de oude tekst onder `key` als er bij het lezen iets hersteld is. Geeft of de spelstand daarna
 * overschreven mag worden: niet als hij onleesbaar was en de kopie niet lukte. Na een kleinere reparatie wel, anders
 * gaat door een volle opslag alles verloren wat je daarna nog doet.
 */
export function keepCopy(storage, key, text, problems) {
  if (!text || problems.every((problem) => problem === 'newer')) return true; // aan een nieuwere goot is niets hersteld
  try {
    storage.setItem(key, text);
    return true;
  } catch {
    return !problems.includes('unreadable');
  }
}

/** Schrijft de stand weg: { ok: true } of { ok: false, error } als de opslag vol of geblokkeerd is. Gooit nooit. */
export function writeSave(storage, key, state) {
  try {
    storage.setItem(key, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
