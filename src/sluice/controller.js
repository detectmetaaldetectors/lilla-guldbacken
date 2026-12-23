// De besturing van de goudwasgoot, zonder scherm: opdrachten met wat ze kosten, vasthouden en herhalen, de tijd en het
// opslaan. Alles wat de goot verandert is een opdracht aan de sessie (`apply`) of een overdracht in store.js; hier
// wordt niets uitgerekend. De tijd komt binnen door `frame(seconds)` en door de klok `now()` in milliseconden.
import { SLUICE, BULK, PAN_UNITS } from './config.js';
import { START_SETUP, setupCommands, createSession, apply, canApply, peekFlow } from './session.js';
import { liftSway } from './cleanup.js';
import { siteOf, spotAt } from './sites.js';
import { makeRunner } from './runner.js';
import { observe } from './observe.js';
import { nextId, storeConcentrate, rememberSetup, setupAt } from './store.js';

const TIME = SLUICE.time;
const FRAME_MAX = SLUICE.runner.maxCatchUp; // langer dan dit telt één beeld nooit
const METERS_EVERY = 0.25; // seconden
const SAVE_EVERY = 5;
const HINT_EVERY = 5; // hooguit één nieuwe aanwijzing per zoveel seconden
const REPEAT = { after: 0.4, every: 1 / 6 }; // s: een ingedrukte pijlknop herhaalt zich na `after`
const SETTLE = 350; // ms waarin nieuwe knoppen nog niet werken: een dubbele tik raakt anders de volgende stap
const SCOOP_TIME = 0.5; // zoveel seconden is de schep onderweg naar de emmer en terug
const HOLD_IN = { feed: 'feeding', lift: 'lifting' }; // in welke fase je dit kunt vasthouden
export const PACES = [60, 150, 400]; // korrels per seconde: rustig, vlot, snel
// tillen: elke `dt` seconde één opdracht; na `carry` seconden hangt de goot boven de emmer. Hoeken in graden.
export const LIFT = { ...SLUICE.lift, slider: 30, arrow: 2, most: 90 };

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const grainsOf = (grains) => BULK.reduce((sum, key) => sum + grains[key], 0);
const newLift = () => ({ slider: 0, count: 0, rest: 0 }); // `count` opdrachten gegeven, `rest` seconden over
const refused = (reason) => ({ ok: false, reason, events: [] });

/** Er zit niets meer in de emmer en niets in de schep. */
export const allEmpty = ({ scoop, batch }) => !scoop && !(batch && grainsOf(batch.bulk) > 0);
/** Is deze opdracht echt uitgevoerd? Een herhaald kenmerk verandert niets. */
export const accepted = ({ ok, repeated }) => ok && !repeated;

/**
 * Meldingen, te beluisteren met `on` en `off`:
 *   command   een aangenomen opdracht: { command, result }
 *   phase     de fase is anders: { phase, from }
 *   tick      elk beeld met een sessie: { captured, released, lost, moved, steps, pour: { rate, submerged }, Q }
 *   saved     er is net opgeslagen
 *   observed  de meters en de aanwijzing zijn bijgewerkt
 *   release   een knop is losgelaten, door de speler of doordat de emmer leeg is: de knoppen moeten opnieuw getekend
 *   session   de goot is buiten de besturing om ingepakt of vervangen: ook dan
 */
export function makeController({ getState, save, advanceTime, useLamp, now }) {
  const sluice = () => getState().sluice;
  const listeners = new Map();

  let known = null; // de sessie waar de rest van deze gegevens bij hoort
  let phase = 'idle';
  let runner = makeRunner();
  let field = null; // het laatste stromingsbeeld
  let observed = null;
  let held = null; // wat er nu vastgehouden wordt: { kind, wait }, `wait` = seconden tot de schep terug is
  let repeating = null; // wat zich herhaalt zolang de knop ingedrukt blijft: { run, wait }
  let lift = newLift();
  let pace = 0; // welke van PACES; elke emmer begint rustig
  let dip = false; // de schep in het water houden
  let settleUntil = 0; // tot dit moment (ms) doen nieuwe knoppen nog niets
  let hint = null;
  let clock = 0, hintAt = -Infinity, sinceSave = 0, sinceMeters = 0;
  let changed = false; // er is iets gebeurd dat nog niet is opgeslagen

  function emit(event, data) {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(data);
  }

  // ---- de sessie volgen ----

  const settle = () => { settleUntil = now() + SETTLE; };
  const settling = () => now() < settleUntil;

  function followPhase() {
    const next = sluice().session?.phase ?? 'idle';
    if (next === phase) return;
    const from = phase;
    phase = next;
    lift = newLift();
    settle();
    emit('phase', { phase, from });
  }

  /** Is er een andere sessie dan de vorige keer, begin dan met schone gegevens. */
  function adopt() {
    const { session } = sluice();
    if (session !== known) {
      known = session;
      runner = makeRunner();
      field = session && peekFlow(session);
      hint = null;
      pace = 0;
    }
    followPhase();
  }

  // ---- opdrachten ----

  function store() {
    sinceSave = 0;
    changed = false;
    save();
    emit('saved');
  }

  /** Wat een opdracht aan dagtijd en licht kost. */
  function charge(type, session) {
    if (type === 'confirmSetup') advanceTime(TIME.setup);
    else if (type === 'collect') { useLamp(); advanceTime(TIME.bucket); }
    else if (type === 'scoop') advanceTime((TIME.feedPerPan * grainsOf(session.scoop.full)) / PAN_UNITS);
    else if (type === 'finishCleanup') advanceTime(TIME.cleanup);
  }

  /** Geeft de sessie een opdracht. Geweigerd of al gedaan: dan kost het niets en wordt er niets opgeslagen. */
  function give(order) {
    const { session } = sluice();
    if (!session) return refused('Er staat geen goot.');
    adopt();
    const command = { ...order, tx: nextId(sluice(), 'tx') };
    const result = apply(session, command);
    if (!accepted(result)) return result;
    if (command.type !== 'lift') { // tijdens het tillen wordt er niets opgeslagen
      charge(command.type, session);
      if (command.type === 'confirmSetup') rememberSetup(sluice(), getState().loc, spotAt(getState().loc, session.site), session.setup);
      if (command.type === 'collect') pace = 0;
      if (command.type === 'classify') sluice().trayChecked = false;
      field = peekFlow(session);
      store();
    }
    emit('command', { command, result });
    followPhase();
    return result;
  }

  /** Een opdracht van de speler: vlak na een fasewissel telt die nog niet. */
  const send = (command) => (settling() ? refused('Even wachten.') : give(command));

  const can = (command) => Boolean(sluice().session) && canApply(sluice().session, command).ok;

  function newSession() {
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    sluice().session = createSession({ id: nextId(sluice(), 'sessie'), loc: getState().loc, seed });
    store();
    adopt();
  }

  /**
   * Zet de goot op een werkplek: zoals hij er de vorige keer stond (`kept`), of nog boven water als hij er voor het
   * eerst staat.
   */
  function putDown(spot) {
    const { loc } = getState();
    if (!accepted(send({ type: 'place', site: siteOf(loc, spot) }))) return { ok: false, kept: false };
    const setup = setupAt(sluice(), loc, spot);
    for (const order of setupCommands(setup ?? START_SETUP)) give(order);
    return { ok: true, kept: setup !== null };
  }

  /** Er is gezeefd en nog niet in de zeefbak gekeken. Zegt met opzet niet of er iets anders dan stenen in ligt. */
  function trayWaiting() {
    const { session, trayChecked } = sluice();
    return Boolean(session) && !trayChecked && (session.rejects.gravel > 0 || session.rejects.finds.length > 0);
  }

  /** Kijkt in de zeefbak. Geeft of er een vondst tussen de stenen lag; die gaat dan mee. */
  function checkTray() {
    sluice().trayChecked = true;
    const found = sluice().session.rejects.finds.length > 0 && accepted(give({ type: 'takeRejects' }));
    if (!found) store();
    return found;
  }

  /** Het opruimen is klaar: wat er gespoeld is, is nu concentraat. */
  const finish = () => accepted(give({ type: 'finishCleanup', id: nextId(sluice(), 'partij') }));

  /** Haalt het concentraat uit de goot naar de rugzak. Uitkomst als `storeConcentrate`. */
  function takeHome() {
    const batch = storeConcentrate(sluice());
    if (batch) {
      store();
      followPhase();
    }
    return batch;
  }

  function seeIntro() {
    sluice().introSeen = true;
    store();
  }

  // ---- vasthouden ----

  const pour = (rate) => give({ type: 'pour', rate, submerged: rate > 0 && dip });
  const isPouring = () => held?.kind === 'feed' && held.wait === 0;

  /** De schep is leeg: haal vanzelf de volgende uit de emmer, tot die ook leeg is. */
  function nextScoop() {
    if (!allEmpty(sluice().session) && accepted(give({ type: 'scoop' }))) held.wait = SCOOP_TIME;
    else release();
  }

  /**
   * Iets vasthouden (`on`) of loslaten; geeft of het vasthouden begon. Er wordt er hooguit één tegelijk vastgehouden,
   * en daarnaast kan er met een andere vinger iets herhalen:
   *   feed    gieten in het gekozen tempo, en vanzelf bijscheppen
   *   lift    de goot optillen
   *   repeat  `value` steeds opnieuw: een opdracht, of een functie die geeft of het nog verder kan. De eerste keer,
   *           bij het indrukken zelf, is voor wie dit aanroept.
   */
  function hold(kind, on, value) {
    if (!on) {
      if (kind === 'repeat') repeating = null;
      else if (held?.kind === kind) release();
      return false;
    }
    if (settling()) return false;
    if (kind === 'repeat') {
      repeating = { run: typeof value === 'function' ? value : () => accepted(give(value)), wait: REPEAT.after };
      return true;
    }
    adopt();
    if (held || phase !== HOLD_IN[kind]) return false;
    held = { kind, wait: 0 };
    if (kind === 'feed') {
      if (known.scoop) pour(PACES[pace]);
      else nextScoop();
    }
    return held !== null;
  }

  /** Laat alles los en slaat één keer op. Geeft of er iets vastgehouden werd; wat zich herhaalt telt niet mee. */
  function letGo() {
    repeating = null;
    if (!held) return false;
    const { kind } = held;
    held = null;
    if (kind === 'feed') pour(0);
    else store();
    return true;
  }
  function release() {
    if (letGo()) emit('release');
  }

  function keepRepeating(dt) {
    const current = repeating;
    current.wait -= dt;
    if (current.wait > 1e-9) return;
    if (current.run()) current.wait += REPEAT.every;
    else if (repeating === current) repeating = null; // verder kan niet
  }

  /** Een ander tempo of de schep in het water: dat telt meteen, ook tijdens het gieten. */
  function repour() {
    if (isPouring() && sluice().session.scoop) pour(PACES[pace]);
  }
  function setPace(next) {
    pace = next;
    repour();
  }
  function setDip(on) {
    dip = on;
    repour();
  }

  /** Stuurt bij het tillen naar deze hoek. Geeft of dat iets anders is dan het was. */
  function setTilt(angle) {
    const next = clamp(angle, -LIFT.slider, LIFT.slider);
    if (next === lift.slider) return false;
    lift.slider = next;
    return true;
  }

  const carried = () => lift.count * LIFT.dt >= LIFT.carry - 1e-9;
  /** Hoe scheef de goot nu hangt: wat de speler stuurt plus het deinen. */
  const tiltNow = () => clamp(lift.slider + liftSway(lift.count * LIFT.dt), -LIFT.most, LIFT.most);

  function keepHolding(dt) {
    if (held.kind === 'feed') {
      if (held.wait === 0) return;
      held.wait = held.wait > dt + 1e-9 ? held.wait - dt : 0;
      if (held.wait === 0) pour(PACES[pace]);
      return;
    }
    lift.rest += dt;
    while (lift.rest >= LIFT.dt - 1e-9) {
      give({ type: 'lift', tilt: tiltNow(), roll: 0, overBucket: carried(), dt: LIFT.dt });
      lift.rest -= LIFT.dt;
      lift.count++;
    }
  }

  // ---- meters en aanwijzing ----

  /** Leest de meters opnieuw af; in de lus gebeurt dat vanzelf een paar keer per seconde. */
  function measure() {
    sinceMeters = 0;
    const { session } = sluice();
    observed = session && observe(session, field);
    if (!session) return;
    const next = sluice().hintsOff ? null : observed.hint;
    if (next !== hint) {
      const mayShow = next !== null && clock - hintAt >= HINT_EVERY;
      hint = mayShow ? next : null; // wat niet meer klopt gaat meteen weg
      if (mayShow) hintAt = clock;
    }
    emit('observed');
  }

  // ---- de lus ----

  /**
   * Laat de goot `seconds` verder lopen. `steps` en `summary` komen van de runner (zonder sessie 0 en null), en
   * `changed` zegt of er iets is dat nog niet is opgeslagen.
   */
  function frame(seconds) {
    const dt = clamp(seconds, 0, FRAME_MAX);
    const { session } = sluice();
    if (session !== known) { // de goot is intussen ingepakt
      letGo();
      adopt();
      emit('session');
    }
    clock += dt;
    sinceSave += dt;
    sinceMeters += dt;
    let steps = 0, summary = null;
    if (session) {
      if (held) keepHolding(dt);
      if (repeating) keepRepeating(dt);
      const { roll, yaw } = session.setup;
      let next;
      ({ steps, field: next, summary } = runner.advance(session, dt));
      field = next ?? field;
      changed ||= summary.moved || isPouring() || session.setup.roll !== roll || session.setup.yaw !== yaw;
      const { rate, submerged } = session.pour;
      emit('tick', { ...summary, steps, pour: { rate, submerged }, Q: field?.Q ?? 0 });
      if (isPouring() && !session.scoop) nextScoop();
      if (sinceSave >= SAVE_EVERY && held?.kind !== 'lift') {
        if (changed) store();
        else sinceSave = 0; // alleen water: daar valt niets aan te bewaren
      }
    }
    if (sinceMeters >= METERS_EVERY) measure();
    return { steps, summary, changed };
  }

  /** De lus gaat weer lopen. */
  function wake() {
    if (sluice().session?.pour.rate > 0) pour(0); // opgeslagen terwijl er nog gegoten werd
  }

  /** Wat alleen de besturing weet en de tekening nodig heeft; hoe donker het is en welke lamp er aan is, voegt ui.js toe. */
  function look() {
    const fetching = held?.kind === 'feed' && held.wait > 0;
    return {
      pour: isPouring() ? pace + 1 : 0,
      submerged: dip,
      fetch: fetching ? 1 - held.wait / SCOOP_TIME : null,
      lift: known?.phase === 'lifting' ? { tilt: tiltNow(), carry: Math.min(1, (lift.count * LIFT.dt) / LIFT.carry) } : null,
    };
  }

  return {
    session: () => sluice().session,
    field: () => field,
    observed: () => observed,
    hint: () => hint,
    look,
    pace: () => pace,
    dip: () => dip,
    tilt: () => lift.slider,
    carried,
    get settleUntil() { return settleUntil; },
    settle, settling, adopt,
    send, can, newSession, putDown, trayWaiting, checkTray, finish, takeHome, seeIntro,
    hold, letGo, release, setPace, setDip, setTilt,
    frame, measure, wake,
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
    },
    off(event, listener) { listeners.get(event)?.delete(listener); },
  };
}
