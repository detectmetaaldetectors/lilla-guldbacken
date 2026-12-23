// De goudwasgoot bij de beek: de knoppen per fase, de lus en het opslaan. Alles wat de goot verandert is een opdracht
// aan de sessie (`apply`) of een overdracht in store.js; dit bestand rekent zelf niets uit.
import { SLUICE, BULK, BUCKET_PANS, PAN_UNITS } from './config.js';
import { START_SETUP, setupCommands, createSession, apply, canApply, peekFlow } from './session.js';
import { COMPONENTS, SIDES, liftSway } from './cleanup.js';
import { bedState } from './sediment.js';
import { SITES, siteOf, spotAt } from './sites.js';
import { makeRunner } from './runner.js';
import { observe } from './observe.js';
import { nextId, storeConcentrate, holdsMaterial, rememberSetup, setupAt } from './store.js';
import { createView2d } from './view2d.js';
import { nightAmount } from '../scenes.js';

const TIME = SLUICE.time;
const FRAME_MAX = SLUICE.runner.maxCatchUp; // langer dan dit telt één beeld nooit
const METERS_EVERY = 0.25; // seconden
const SAVE_EVERY = 5;
const HINT_EVERY = 5; // hooguit één nieuwe aanwijzing per zoveel seconden
const HEIGHT_STEP = 0.005; // m
const REPEAT = { after: 0.4, every: 1 / 6 }; // s: een ingedrukte pijlknop herhaalt zich na `after`
const DIVERT = [0, 0.5, 1]; // de standen van de omleidsteen
const SETTLE = 350; // ms waarin nieuwe knoppen nog niet werken: een dubbele tik raakt anders de volgende stap
const PACES = [60, 150, 400]; // korrels per seconde: rustig, vlot, snel
const SCOOP_TIME = 0.5; // zoveel seconden is de schep onderweg naar de emmer en terug
// tillen: elke `dt` seconde één opdracht; na `carry` seconden hangt de goot boven de emmer. Hoeken in graden.
const LIFT = { ...SLUICE.lift, slider: 30, arrow: 2, most: 90 };

const STEPS = ['place', 'adjust', 'feed', 'rinse', 'clean'];
const STEP_OF = { placing: 0, adjusting: 1, preparing: 2, feeding: 2, rinsing: 3, lifting: 4, cleanup: 4, concentrateReady: 4 };
const WATCHING = ['adjusting', 'preparing', 'feeding', 'rinsing']; // hier zijn er meters

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const toMm = (height) => Math.round(height * 1000) / 1000;
const grainsOf = (grains) => BULK.reduce((sum, key) => sum + grains[key], 0);
const allEmpty = ({ scoop, batch }) => !scoop && !(batch && grainsOf(batch.bulk) > 0);
const newLift = () => ({ slider: 0, count: 0, rest: 0 }); // `count` opdrachten gegeven, `rest` seconden over

export function mountSluice({ root, controls, getState, save, toast, modal, t, advanceTime, useLamp, onLeave, onPan }) {
  root.innerHTML = '<canvas class="sluice-canvas" role="img"></canvas>';
  const canvas = root.querySelector('canvas');
  const view = createView2d(canvas);
  const sluice = () => getState().sluice;
  const $ = (sel) => controls.querySelector(sel);

  let raf = 0;
  let running = false;
  let known = null; // de sessie waar de rest van deze gegevens bij hoort
  let runner = makeRunner();
  let field = null; // het laatste stromingsbeeld
  let observed = null;
  let held = null; // de knop die nu vastgehouden wordt: { kind, button, pointer, wait }, `wait` = seconden tot de schep terug is
  let repeating = null; // de pijlknop die ingedrukt blijft: { pointer, run, wait }
  let lift = newLift();
  let pace = 0; // welke van PACES; elke emmer begint rustig
  let dip = false; // de schep in het water houden
  let choosing = false; // een plek kiezen voor een volgende emmer
  let adjusting = false; // de knoppen van het afstellen staan open tijdens het werk
  let refilling = false; // een volgende emmer klaarmaken terwijl de goot blijft liggen
  let actions = {}; // per knop wat hij doet
  let steps = {}; // per pijlknop één stap; geeft of er iets veranderde
  let shown = null; // welke knoppen er nu staan
  let quietUntil = 0; // tot dit moment (ms, zoals event.timeStamp) doen ze nog niets
  let hint = null;
  let clock = 0, hintAt = -Infinity, sinceSave = 0, sinceMeters = 0;
  let changed = false; // er is iets gebeurd dat nog niet is opgeslagen
  const loops = { starts: 0, stops: 0 };

  // ---- opdrachten ----

  function store() {
    sinceSave = 0;
    changed = false;
    save();
  }

  /** Wat een opdracht aan dagtijd en licht kost. */
  function charge(type, session) {
    if (type === 'confirmSetup') advanceTime(TIME.setup);
    else if (type === 'collect') { useLamp(); advanceTime(TIME.bucket); }
    else if (type === 'scoop') advanceTime((TIME.feedPerPan * grainsOf(session.scoop.full)) / PAN_UNITS);
    else if (type === 'finishCleanup') advanceTime(TIME.cleanup);
  }

  /** Geeft de sessie een opdracht. Geweigerd of al gedaan: dan kost het niets en wordt er niets opgeslagen. */
  function send(command) {
    const { session } = sluice();
    if (!session) return false;
    const { ok, repeated } = apply(session, { ...command, tx: nextId(sluice(), 'tx') });
    if (!ok || repeated) return false;
    if (command.type === 'lift') return true; // tijdens het tillen wordt er niets opgeslagen
    charge(command.type, session);
    if (command.type === 'confirmSetup') rememberSetup(sluice(), getState().loc, spotAt(getState().loc, session.site), session.setup);
    if (command.type === 'collect') pace = 0;
    if (command.type === 'classify') sluice().trayChecked = false;
    field = peekFlow(session);
    store();
    return true;
  }

  function newSession() {
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    sluice().session = createSession({ id: nextId(sluice(), 'sessie'), loc: getState().loc, seed });
    store();
  }

  /** Zet de goot op een werkplek: zoals hij er de vorige keer stond, of nog boven water als hij er voor het eerst staat. */
  function putDown(spot) {
    const { loc } = getState();
    if (!send({ type: 'place', site: siteOf(loc, spot) })) return;
    choosing = false;
    const known = setupAt(sluice(), loc, spot);
    for (const order of setupCommands(known ?? START_SETUP)) send(order);
    if (known) toast(t('sluice.setupKept'));
  }

  /** Er is gezeefd en nog niet in de zeefbak gekeken. Zegt met opzet niet of er iets anders dan stenen in ligt. */
  const trayWaiting = ({ rejects }) => !sluice().trayChecked && (rejects.gravel > 0 || rejects.finds.length > 0);

  function checkTray(session) {
    sluice().trayChecked = true;
    const found = session.rejects.finds.length > 0 && send({ type: 'takeRejects' });
    if (!found) store();
    toast(t(found ? 'sluice.traySaved' : 'sluice.trayStones'));
  }

  function finish(session) {
    if (trayWaiting(session)) checkTray(session);
    send({ type: 'finishCleanup', id: nextId(sluice(), 'partij') });
  }

  function takeHome() {
    const batch = storeConcentrate(sluice());
    if (!batch) return;
    store();
    toast(t(batch.empty ? 'sluice.nothingStored' : 'sluice.stored'));
  }

  /** De volgende emmer staat klaar: het voeren gaat door. */
  function carryOn() {
    refilling = false;
    if (sluice().session.phase === 'rinsing') send({ type: 'resumeFeeding' });
  }

  // ---- vasthouden ----

  const pour = (rate) => send({ type: 'pour', rate, submerged: rate > 0 && dip });

  function hold(kind, button, pointer) {
    if (held) return;
    held = { kind, button, pointer, wait: 0 };
    button.classList.add('down');
    if (kind !== 'pour') return;
    if (sluice().session.scoop) pour(PACES[pace]);
    else nextScoop();
  }

  /** De schep is leeg: haal vanzelf de volgende uit de emmer, tot die ook leeg is. */
  function nextScoop() {
    if (!allEmpty(sluice().session) && send({ type: 'scoop' })) held.wait = SCOOP_TIME;
    else release();
  }

  /** Laat alles los wat ingedrukt is en slaat één keer op. Geeft of er een knop vastgehouden werd; een pijlknop telt niet mee. */
  function letGo() {
    repeating = null;
    if (!held) return false;
    const { kind, button } = held;
    held = null;
    button.classList.remove('down');
    if (kind === 'pour') pour(0);
    else store();
    return true;
  }
  const release = () => { if (letGo()) render(); };
  const onHidden = () => { if (document.hidden) release(); };

  function bindHold(button, kind) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.timeStamp < quietUntil) return;
      button.focus({ preventScroll: true });
      try { button.setPointerCapture(e.pointerId); } catch { /* */ }
      hold(kind, button, e.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => { if (held?.pointer === e.pointerId) release(); });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    // met het toetsenbord: spatie of enter vasthouden, bij het tillen sturen de pijltjes
    button.addEventListener('keydown', (e) => {
      const tilt = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (kind === 'lift' && tilt) { e.preventDefault(); nudge(tilt); return; }
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat && e.timeStamp >= quietUntil) hold(kind, button, 'key');
    });
    button.addEventListener('keyup', (e) => { if (held?.pointer === 'key' && (e.key === ' ' || e.key === 'Enter')) release(); });
    button.addEventListener('blur', () => { if (held?.pointer === 'key') release(); });
  }

  /** Een pijlknop: elke druk is één stap, en ingedrukt houden herhaalt hem. Werkt ook met een tweede vinger. */
  function bindRepeat(button, run) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.timeStamp < quietUntil || !run()) return;
      try { button.setPointerCapture(e.pointerId); } catch { /* */ }
      repeating = { pointer: e.pointerId, run, wait: REPEAT.after };
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => { if (repeating?.pointer === e.pointerId) repeating = null; });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { if (e.detail === 0 && e.timeStamp >= quietUntil) run(); }); // toetsenbord
  }

  function keepRepeating(dt) {
    repeating.wait -= dt;
    if (repeating.wait > 1e-9) return;
    if (repeating.run()) repeating.wait += REPEAT.every;
    else repeating = null; // verder kan niet
  }

  /** Een knop die ook werkt met een tweede vinger, terwijl de eerste een andere knop vasthoudt. */
  function bindTouch(button, run) {
    button.addEventListener('pointerdown', (e) => { e.preventDefault(); run(); });
    button.addEventListener('click', (e) => { if (e.detail === 0) run(); }); // toetsenbord
  }

  function nudge(direction) {
    const next = clamp(lift.slider + direction * LIFT.arrow, -LIFT.slider, LIFT.slider);
    if (next === lift.slider) return false;
    lift.slider = next;
    const slider = $('#sl-tilt');
    if (slider) slider.value = next;
    return true;
  }

  function toggleDip() {
    dip = !dip;
    const button = $('#sl-dip');
    button.classList.toggle('on', dip);
    button.setAttribute('aria-pressed', dip);
    repour();
  }

  function setPace(next) {
    pace = next;
    controls.querySelectorAll('[data-pace]').forEach((chip, i) => {
      chip.classList.toggle('on', i === pace);
      chip.setAttribute('aria-pressed', i === pace);
    });
    repour();
  }

  const isPouring = () => held?.kind === 'pour' && held.wait === 0;
  /** Een ander tempo of de schep in het water: dat telt meteen, ook tijdens het gieten. */
  function repour() {
    if (isPouring() && sluice().session.scoop) pour(PACES[pace]);
  }

  const carried = () => lift.count * LIFT.dt >= LIFT.carry - 1e-9;
  /** Hoe scheef de goot nu hangt: wat de speler stuurt plus het deinen. */
  const tiltNow = () => clamp(lift.slider + liftSway(lift.count * LIFT.dt), -LIFT.most, LIFT.most);

  function keepHolding(dt) {
    if (held.kind === 'pour') {
      if (held.wait === 0) return;
      held.wait = held.wait > dt + 1e-9 ? held.wait - dt : 0;
      if (held.wait === 0) pour(PACES[pace]);
      return;
    }
    lift.rest += dt;
    while (lift.rest >= LIFT.dt - 1e-9) {
      send({ type: 'lift', tilt: tiltNow(), roll: 0, overBucket: carried(), dt: LIFT.dt });
      lift.rest -= LIFT.dt;
      lift.count++;
    }
    if (carried()) $('[data-key="down"]')?.classList.remove('waiting');
  }

  // ---- de lus ----

  function update(seconds) {
    const dt = clamp(seconds, 0, FRAME_MAX);
    const { session } = sluice();
    if (session !== known) render(); // de goot is intussen ingepakt
    clock += dt;
    sinceSave += dt;
    sinceMeters += dt;
    if (session) {
      if (held) keepHolding(dt);
      if (repeating) keepRepeating(dt);
      const { roll, yaw } = session.setup;
      const { field: next, summary } = runner.advance(session, dt);
      field = next ?? field;
      changed ||= summary.moved || isPouring() || session.setup.roll !== roll || session.setup.yaw !== yaw;
      if (isPouring() && !session.scoop) nextScoop();
      if (sinceSave >= SAVE_EVERY && held?.kind !== 'lift') {
        if (changed) store();
        else sinceSave = 0; // alleen water: daar valt niets aan te bewaren
      }
    }
    if (sinceMeters >= METERS_EVERY) refresh();
  }

  function draw(dt) {
    const fetching = held?.kind === 'pour' && held.wait > 0;
    const hanging = known?.phase === 'lifting';
    view.draw(known, field, {
      pour: isPouring() ? pace + 1 : 0, submerged: dip,
      fetch: fetching ? 1 - held.wait / SCOOP_TIME : null,
      lift: hanging ? { tilt: tiltNow(), carry: Math.min(1, (lift.count * LIFT.dt) / LIFT.carry) } : null,
      night: nightAmount(getState().t),
    }, dt);
  }

  /** Laat de lus lopen. Geeft of hij net begonnen is; de knoppen zijn dan ook getekend. */
  function start() {
    if (running) return false;
    running = true;
    loops.starts++;
    if (sluice().session?.pour.rate > 0) pour(0); // opgeslagen terwijl er nog gegoten werd
    view.resize();
    render();
    let last = performance.now();
    const loop = (now) => {
      if (!running) return;
      const dt = Math.max(0, (now - last) / 1000);
      last = now;
      update(dt);
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    if (!sluice().introSeen) showIntro(); // als laatste: een open venster zet de lus meteen weer stil
    return true;
  }

  function stop() {
    release();
    if (!running) return;
    running = false;
    loops.stops++;
    shown = null;
    cancelAnimationFrame(raf);
  }

  function showIntro() {
    sluice().introSeen = true;
    store();
    modal(`<h2>${t('sluice.introTitle')}</h2><ol class="sluice-intro">${[1, 2, 3, 4, 5].map((n) => `<li>${t(`sluice.intro${n}`)}</li>`).join('')}</ol>
      <button class="btn primary wide" data-close>${t('ok')}</button>`);
  }

  // ---- meters en aanwijzing ----

  function refresh() {
    sinceMeters = 0;
    const { session } = sluice();
    observed = session && observe(session, field);
    if (!session) return;
    for (const key of ['flow', 'load', 'bucket']) {
      const bar = $(`#sl-${key}`);
      if (bar) bar.style.width = `${Math.round(observed[key] * 100)}%`;
    }
    const level = $('#sl-level');
    if (level) {
      const { level: roll } = observed;
      level.style.setProperty('--bubble', `${50 - (roll / SLUICE.setup.rollMax) * 40}%`); // de bel zoekt de hoge kant
      level.setAttribute('aria-label', t(Math.abs(roll) < 1 ? 'sluice.level' : roll > 0 ? 'sluice.levelRight' : 'sluice.levelLeft'));
    }
    const clear = $('[data-key="clear"]');
    if (clear) clear.hidden = !outletFull(session);
    const straight = $('[data-key="straight"]');
    if (straight) straight.hidden = session.setup.yaw === 0; // de stroming draait de goot vanzelf
    refreshHint();
  }

  const outletFull = ({ bed }) => bedState(bed).outletBlock >= SLUICE.hints.outletButton;

  function refreshHint() {
    const next = sluice().hintsOff ? null : observed.hint;
    if (next !== hint) {
      const mayShow = next !== null && clock - hintAt >= HINT_EVERY;
      hint = mayShow ? next : null; // wat niet meer klopt gaat meteen weg
      if (mayShow) hintAt = clock;
    }
    const line = $('#sl-hint');
    const text = hint ? t(`sluice.hint.${hint}`) : '';
    if (line && line.textContent !== text) line.textContent = text;
  }

  // ---- knoppen ----

  /** Een knop. `run` is wat hij doet; daarna worden de knoppen opnieuw getekend. */
  function button(key, label, run, { cls = '', off = false, aria = '', hidden = false } = {}) {
    actions[key] = run;
    return `<button class="btn ${cls}" data-key="${key}" ${aria ? `aria-label="${aria}"` : ''} ${off ? 'disabled' : ''} ${hidden ? 'hidden' : ''}>${label}</button>`;
  }
  /** Een pijlknop, zie `bindRepeat`. Hierna wordt er niet opnieuw getekend: de knop moet onder de vinger blijven. */
  function stepper(key, label, run, options) {
    steps[key] = run;
    return button(key, label, undefined, { cls: 'hold', ...options });
  }
  const command = (key, label, order, options) => button(key, label, () => send(order), options);

  const leaveButton = (cls = '') => button('leave', t('sluice.usePan'), onLeave, { cls: `wide ${cls}` });

  /** De goudpan pakken kan altijd zolang er niets in de goot ligt. */
  const leaveIfEmpty = () => (holdsMaterial(sluice()) ? '' : leaveButton());

  /** Het concentraat van deze goot dat nog in de rugzak zit: dat kan meteen de goudpan in. */
  const freshBatch = (session) => sluice().batches.filter((batch) => batch.sessionId === session?.id && batch.status === 'ready').at(-1);

  const PAGES = {
    idle(session) {
      const batch = freshBatch(session);
      const left = session && canApply(session, { type: 'resumeCleanup' }).ok;
      const again = session?.batches > 0;
      return `${left ? command('check', t('sluice.check'), { type: 'resumeCleanup' }, { cls: 'big primary' }) : ''}
        ${batch ? button('topan', t('sluice.panNow'), () => onPan(batch.id), { cls: 'big gold' }) : ''}
        <div class="two">${button('again', t(again ? 'sluice.again' : 'sluice.put'), () => {
          if (!session) newSession();
          else choosing = true;
        }, { cls: `wide ${left || batch ? '' : 'primary'}` })}${leaveButton()}</div>`;
    },
    placing: () => `<div class="sluice-list">${SITES[getState().loc].map(({ id }) => button(`site-${id}`, `${t(`sluice.site.${id}`)}<small>${t(`sluice.siteDesc.${id}`)}</small>`, () => putDown(id), { cls: 'site' })).join('')}${choosing ? button('back', t('pack.back'), () => { choosing = false; }, { cls: 'wide' }) : leaveIfEmpty()}</div>`,
    adjusting: (session) => `${adjustPanel(session)}<div class="sluice-end">${canApply(session, { type: 'place', site: session.site }).ok
      ? button('other', t('sluice.otherSpot'), () => { choosing = true; }) : ''}${command('confirm', t('sluice.confirm'), { type: 'confirmSetup' }, {
      cls: 'big primary', off: !canApply(session, { type: 'confirmSetup' }).ok,
    })}</div>${leaveIfEmpty()}`,
    preparing(session) {
      const { bed, parcels } = session;
      const residue = parcels.length > 0 || [...bed.cells, ...bed.pockets].some((place) => BULK.some((key) => place[key] > 0));
      const empty = residue && canApply(session, { type: 'beginLift' }).ok ? command('empty', t('sluice.emptyFirst'), { type: 'beginLift' }, { cls: 'swirl' }) : '';
      return `<div class="two">${bucketJobs(session)}${empty}</div>
        ${command('feed', t('sluice.feed'), { type: 'startFeeding' }, { cls: 'big primary gap', off: !canApply(session, { type: 'startFeeding' }).ok })}`;
    },
    feeding(session) {
      if (adjusting) return openAdjust(session);
      if (refilling) return refillPage(session);
      const adjust = button('adjust', t('sluice.adjust'), () => { adjusting = true; });
      if (allEmpty(session)) {
        return `<p class="sluice-note">${t('sluice.bucketEmpty')}</p>
          <div class="two">${nextBucket()}${command('stop', t('sluice.stop'), { type: 'stopFeeding' }, { cls: 'primary' })}</div>
          ${straightButton(session)}${clearButton(session)}${adjust}`;
      }
      return `<div class="paces" role="group" aria-label="${t('sluice.pace')}">${PACES.map((_, i) => (
        `<button class="btn toggle ${i === pace ? 'on' : ''}" data-pace="${i}" aria-pressed="${i === pace}">${t(`sluice.pour${i + 1}`)}</button>`)).join('')}</div>
        <button class="btn big gold hold" id="sl-pour">${t('sluice.pour')}</button>
        <div class="two"><button class="btn toggle ${dip ? 'on' : ''}" id="sl-dip" aria-pressed="${dip}">${t('sluice.dip')}</button>${adjust}</div>
        ${straightButton(session)}${clearButton(session)}
        ${command('stop', t('sluice.stop'), { type: 'stopFeeding' }, { cls: 'wide' })}`;
    },
    rinsing(session) {
      if (adjusting) return openAdjust(session);
      if (refilling) return refillPage(session);
      return `<div class="two">${allEmpty(session) ? nextBucket() : command('more', t('sluice.more'), { type: 'resumeFeeding' })}
          ${button('adjust', t('sluice.adjust'), () => { adjusting = true; })}</div>
        ${straightButton(session)}${clearButton(session)}
        ${command('lift', t('sluice.lift'), { type: 'beginLift' }, { cls: 'big primary gap' })}`;
    },
    lifting: () => `<div class="tilt-row"><button class="btn hold" id="sl-tiltl" aria-label="${t('sluice.tiltLeft')}">◀</button>
        <input type="range" id="sl-tilt" min="${-LIFT.slider}" max="${LIFT.slider}" step="1" value="${lift.slider}" aria-label="${t('sluice.tilt')}">
        <button class="btn hold" id="sl-tiltr" aria-label="${t('sluice.tiltRight')}">▶</button></div>
      <button class="btn big gold hold" id="sl-lift">${t('sluice.hold')}</button>
      ${command('down', t('sluice.down'), { type: 'endLift' }, { cls: `big primary gap ${carried() ? '' : 'waiting'}` })}`,
    cleanup(session) {
      const rows = COMPONENTS.map((component) => `<div class="sluice-row"><span>${t(`sluice.part.${component}`)}</span>${SIDES.map((side) => {
        const name = `${t('sluice.rinse')} <small>${t(`sluice.side.${side}`)}</small>`;
        return command(`${component}-${side}`, name, { type: 'rinse', component, side }, {
          cls: 'swirl', off: session.rinsed[component].includes(side), aria: `${t(`sluice.part.${component}`)}: ${t('sluice.rinse')}, ${t(`sluice.side.${side}`)}`,
        });
      }).join('')}</div>`).join('');
      const tray = trayWaiting(session) ? button('tray', t('sluice.tray'), () => checkTray(session), { cls: 'wide' }) : '';
      return `${rows}${tray}${button('done', t('sluice.done'), () => finish(session), { cls: 'big primary gap' })}`;
    },
    concentrateReady: () => button('store', t('sluice.store'), takeHome, { cls: 'big gold' }),
  };

  /** Wat er aan de emmer te doen is voor het voeren: vullen, natmaken, klei breken, zeven. */
  function bucketJobs(session) {
    const { batch } = session;
    const sieve = ['xpsieve', 'sieve'].find((tool) => getState().tools.includes(tool));
    return [
      ['fill', { type: 'collect', pans: BUCKET_PANS }, true],
      ['wet', { type: 'wet', amount: 1 }, batch?.moisture < 1],
      ['clay', { type: 'breakClay' }, batch?.broken < 1],
      ['sieve', { type: 'classify', sieve }, Boolean(sieve) && batch?.bulk.gravel > 0],
    ].filter(([, order, useful]) => useful && canApply(session, order).ok).map(([key, order]) => button(key, t(`sluice.${key}`), () => {
      if (send(order) && key === 'sieve' && refilling) carryOn();
    }, { cls: 'swirl' })).join('');
  }

  /** De goot blijft liggen en het water loopt door: alleen de emmer wordt opnieuw gevuld. */
  const nextBucket = () => button('bucket', t('sluice.again'), () => { refilling = send({ type: 'collect', pans: BUCKET_PANS }); }, { cls: 'swirl' });

  const refillPage = (session) => `<div class="two">${bucketJobs(session)}</div>
    ${straightButton(session)}${clearButton(session)}${button('carryon', t('sluice.more'), carryOn, { cls: 'big primary gap' })}`;

  const clearButton = (session) => command('clear', t('sluice.clear'), { type: 'clearOutlet' }, { cls: 'wide', hidden: !outletFull(session) });

  const straightButton = ({ setup }) => command('straight', t('sluice.straight'), { type: 'setYaw', yaw: 0 }, { cls: 'gold', hidden: setup.yaw === 0 });

  const openAdjust = (session) => `${adjustPanel(session)}${button('adjusted', t('sluice.adjusted'), () => { adjusting = false; }, { cls: 'wide primary' })}`;

  const heightOrder = ({ zUp, zDown }, key, sign) => ({ type: 'setHeights', zUp, zDown, [key]: toMm({ zUp, zDown }[key] + sign * HEIGHT_STEP) });

  /** Eén stap bij het afstellen. Werkt de meters bij en welke knoppen nu kunnen. */
  function moved(session, order) {
    if (!send(order)) return false;
    const allow = (key, next) => { const el = $(`[data-key="${key}"]`); if (el) el.disabled = !canApply(session, next).ok; };
    for (const key of ['zUp', 'zDown']) for (const [way, sign] of [['down', -1], ['up', 1]]) allow(`${key}-${way}`, heightOrder(session.setup, key, sign));
    allow('confirm', { type: 'confirmSetup' });
    refresh();
    return true;
  }

  function adjustPanel(session) {
    const { setup } = session;
    // de goot kan intussen vanzelf verschoven zijn: reken met de stand op het moment van drukken
    const end = (key, name) => `<div class="sluice-row"><span>${name}</span>${[['down', -1], ['up', 1]].map(([way, sign]) => {
      const label = t(`sluice.${way === 'up' ? 'higher' : 'lower'}`);
      return stepper(`${key}-${way}`, label, () => moved(session, heightOrder(setup, key, sign)), { off: !canApply(session, heightOrder(setup, key, sign)).ok, aria: `${name}: ${label}` });
    }).join('')}</div>`;
    const roll = (sign) => () => {
      const next = clamp(setup.roll + sign, -SLUICE.setup.rollMax, SLUICE.setup.rollMax);
      return next !== setup.roll && moved(session, { type: 'setRoll', roll: next });
    };
    const stone = DIVERT.indexOf(setup.divert);
    return `${end('zUp', t('sluice.inlet'))}${end('zDown', t('sluice.outlet'))}
      <div class="sluice-row level-row">${stepper('roll-left', t('sluice.left'), roll(-1), { aria: t('sluice.rollLeft') })}
        <div class="level" id="sl-level" role="img"><i></i></div>${stepper('roll-right', t('sluice.right'), roll(1), { aria: t('sluice.rollRight') })}</div>
      <div class="two">${command('stone', t(`sluice.stone${Math.max(0, stone)}`), { type: 'setDivert', divert: DIVERT[(stone + 1) % DIVERT.length] })}
        ${command('ballast', t(setup.ballast ? 'sluice.ballastOn' : 'sluice.ballastOff'), { type: 'setBallast', on: !setup.ballast }, { cls: `toggle ${setup.ballast ? 'on' : ''}` })}</div>
      ${straightButton(session)}`;
  }

  const meters = () => `<div class="meters three">${[['flow', ''], ['load', 'sand'], ['bucket', 'sand']].map(([key, cls]) => (
    `<div class="meter"><span>${t(`sluice.m.${key}`)}</span><div class="bar ${cls}"><i id="sl-${key}"></i></div></div>`)).join('')}</div>`;

  function render() {
    letGo();
    const { session } = sluice();
    if (session !== known) {
      known = session;
      runner = makeRunner();
      field = session && peekFlow(session);
      hint = null;
      choosing = adjusting = false;
      // herladen terwijl een volgende emmer nog niet gezeefd was
      refilling = Boolean(session) && session.batches > 1 && session.batch?.bulk.gravel > 0 && canApply(session, { type: 'wet', amount: 1 }).ok;
      pace = 0;
    }
    const phase = session?.phase ?? 'idle';
    if (phase !== 'lifting') lift = newLift();
    if (phase !== 'feeding' && phase !== 'rinsing') adjusting = refilling = false;
    if (phase !== 'idle' && phase !== 'adjusting') choosing = false;
    const page = choosing ? 'placing' : phase;
    const step = STEP_OF[page];
    const part = adjusting ? '-adjust' : refilling ? '-refill' : page === 'feeding' && allEmpty(session) ? '-empty' : '';
    const next = page + part;
    if (next !== shown) quietUntil = performance.now() + SETTLE;
    shown = next;
    const active = controls.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.id ? `#${active.id}` : active?.dataset.key && `[data-key="${active.dataset.key}"]`;
    actions = {};
    steps = {};
    controls.innerHTML = `${step === undefined ? '' : `<ol class="steps">${STEPS.map((k, i) => `<li class="${i < step ? 'done' : i === step ? 'on' : ''}">${t(`sluice.step.${k}`)}</li>`).join('')}</ol>`}
      ${WATCHING.includes(page) ? meters() : ''}
      ${WATCHING.includes(page) || page === 'lifting' ? '<p class="sluice-hint" id="sl-hint" aria-live="polite"></p>' : ''}
      <div class="sluice-ui">${PAGES[page](session)}</div>`;
    for (const el of controls.querySelectorAll('[data-key]')) {
      const { key } = el.dataset;
      if (steps[key]) { bindRepeat(el, steps[key]); continue; }
      el.onclick = (e) => {
        if (e.timeStamp < quietUntil) return;
        letGo();
        actions[key]();
        if (getState().tool === 'sluice') render();
      };
    }
    if (focused) $(focused)?.focus({ preventScroll: true });
    bindSpecial();
    canvas.setAttribute('aria-label', t('sluice.aria'));
    refresh();
    draw(0);
  }

  /** De knoppen die je vasthoudt, en wat je met een tweede vinger bedient. */
  function bindSpecial() {
    if ($('#sl-pour')) {
      bindHold($('#sl-pour'), 'pour');
      bindTouch($('#sl-dip'), toggleDip);
      controls.querySelectorAll('[data-pace]').forEach((chip, i) => bindTouch(chip, () => setPace(i)));
    }
    if (!$('#sl-lift')) return;
    bindHold($('#sl-lift'), 'lift');
    bindRepeat($('#sl-tiltl'), () => nudge(-1));
    bindRepeat($('#sl-tiltr'), () => nudge(1));
    $('#sl-tilt').addEventListener('input', (e) => { lift.slider = Number(e.target.value); });
  }

  const observer = new ResizeObserver(() => { view.resize(); if (running) draw(0); });
  observer.observe(canvas);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', onHidden);

  function dispose() {
    stop();
    observer.disconnect();
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', onHidden);
    view.dispose();
    root.innerHTML = '';
  }

  const mounted = { start, stop, render, dispose };
  if (import.meta.env.DEV) {
    // alleen bij het ontwikkelen: kijken wat er gebeurt en de tijd met de hand laten lopen
    mounted.debug = {
      get session() { return sluice().session; },
      get field() { return field; },
      get observed() { const { session } = sluice(); return session && observe(session, field); },
      get loops() { return { ...loops, running }; },
      get drawing() { return view.stats(); },
      step(seconds) {
        if (!running) return; // staat de lus stil, dan staat de tijd ook hier stil
        for (let left = Math.round(seconds / SLUICE.TICK); left > 0; left--) update(SLUICE.TICK);
        refresh();
        draw(seconds);
      },
    };
  }
  return mounted;
}
