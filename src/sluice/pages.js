// De knoppen van de goudwasgoot: wat er per fase staat, en wat een druk erop doet. Welke opdracht er wanneer mag en wat
// er bij het vasthouden gebeurt, regelt controller.js; hier staan alleen de opmaak en de luisteraars.
import { SLUICE, BULK, BUCKET_PANS } from './config.js';
import { COMPONENTS, SIDES } from './cleanup.js';
import { bedState } from './sediment.js';
import { SITES } from './sites.js';
import { holdsMaterial } from './store.js';
import { PACES, LIFT, allEmpty, accepted } from './controller.js';

const HEIGHT_STEP = 0.005; // m
const DIVERT = [0, 0.5, 1]; // de standen van de omleidsteen

const STEPS = ['place', 'adjust', 'feed', 'rinse', 'clean'];
const STEP_OF = { placing: 0, adjusting: 1, preparing: 2, feeding: 2, rinsing: 3, lifting: 4, cleanup: 4, concentrateReady: 4 };
const WATCHING = ['adjusting', 'preparing', 'feeding', 'rinsing']; // hier zijn er meters

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const toMm = (height) => Math.round(height * 1000) / 1000;

/** `onRender` komt na elke keer dat de knoppen opnieuw getekend zijn. */
export function renderPages({ controller, controls, getState, t, toast, modal, onLeave, onPan, onRender }) {
  const { can, settling } = controller;
  const $ = (sel) => controls.querySelector(sel);
  const send = (order) => accepted(controller.send(order));

  let known = null; // de sessie waar de knoppen het laatst voor getekend zijn
  let choosing = false; // een plek kiezen voor een volgende emmer
  let adjusting = false; // de knoppen van het afstellen staan open tijdens het werk
  let refilling = false; // een volgende emmer klaarmaken terwijl de goot blijft liggen
  let actions = {}; // per knop wat hij doet
  let steps = {}; // per pijlknop één stap; geeft of er iets veranderde
  let shown = null; // welke knoppen er nu staan
  let holder = null; // de vinger (of 'key') die de grote knop vasthoudt
  let repeater = null; // de vinger op een pijlknop

  // ---- wat een knop doet ----

  function putDown(spot) {
    const { ok, kept } = controller.putDown(spot);
    if (!ok) return;
    choosing = false;
    if (kept) toast(t('sluice.setupKept'));
  }

  function checkTray() {
    toast(t(controller.checkTray() ? 'sluice.traySaved' : 'sluice.trayStones'));
  }

  function finish() {
    if (controller.trayWaiting()) checkTray();
    controller.finish();
  }

  function takeHome() {
    const batch = controller.takeHome();
    if (batch) toast(t(batch.empty ? 'sluice.nothingStored' : 'sluice.stored'));
  }

  /** De volgende emmer staat klaar: het voeren gaat door. */
  function carryOn() {
    refilling = false;
    if (controller.session().phase === 'rinsing') send({ type: 'resumeFeeding' });
  }

  // ---- vasthouden ----

  function bindHold(button, kind) {
    const start = (by) => {
      if (!controller.hold(kind, true)) return;
      holder = by;
      button.classList.add('down');
    };
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (settling()) return;
      button.focus({ preventScroll: true });
      try { button.setPointerCapture(e.pointerId); } catch { /* */ }
      start(e.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => { if (holder === e.pointerId) controller.hold(kind, false); });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    // met het toetsenbord: spatie of enter vasthouden, bij het tillen sturen de pijltjes
    button.addEventListener('keydown', (e) => {
      const tilt = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (kind === 'lift' && tilt) { e.preventDefault(); nudge(tilt); return; }
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) start('key');
    });
    button.addEventListener('keyup', (e) => { if (holder === 'key' && (e.key === ' ' || e.key === 'Enter')) controller.hold(kind, false); });
    button.addEventListener('blur', () => { if (holder === 'key') controller.hold(kind, false); });
  }

  /** Een pijlknop: elke druk is één stap, en ingedrukt houden herhaalt hem. Werkt ook met een tweede vinger. */
  function bindRepeat(button, run) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (settling() || !run()) return;
      try { button.setPointerCapture(e.pointerId); } catch { /* */ }
      if (controller.hold('repeat', true, run)) repeater = e.pointerId;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (e) => { if (repeater === e.pointerId) controller.hold('repeat', false); });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { if (e.detail === 0 && !settling()) run(); }); // toetsenbord
  }

  /** Een knop die ook werkt met een tweede vinger, terwijl de eerste een andere knop vasthoudt. */
  function bindTouch(button, run) {
    button.addEventListener('pointerdown', (e) => { e.preventDefault(); run(); });
    button.addEventListener('click', (e) => { if (e.detail === 0) run(); }); // toetsenbord
  }

  function nudge(direction) {
    if (!controller.setTilt(controller.tilt() + direction * LIFT.arrow)) return false;
    const slider = $('#sl-tilt');
    if (slider) slider.value = controller.tilt();
    return true;
  }

  function toggleDip() {
    const dip = !controller.dip();
    controller.setDip(dip);
    const button = $('#sl-dip');
    button.classList.toggle('on', dip);
    button.setAttribute('aria-pressed', dip);
  }

  function setPace(next) {
    controller.setPace(next);
    controls.querySelectorAll('[data-pace]').forEach((chip, i) => {
      chip.classList.toggle('on', i === next);
      chip.setAttribute('aria-pressed', i === next);
    });
  }

  // ---- meters en aanwijzing ----

  /** Zet neer wat de controller net heeft afgelezen. */
  function refresh() {
    const session = controller.session();
    const observed = controller.observed();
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
    const line = $('#sl-hint');
    const hint = controller.hint();
    const text = hint ? t(`sluice.hint.${hint}`) : '';
    if (line && line.textContent !== text) line.textContent = text;
  }

  const outletFull = ({ bed }) => bedState(bed).outletBlock >= SLUICE.hints.outletButton;

  /** Hangt de goot boven de emmer, dan kan hij neer. */
  function onTick() {
    if (controller.carried()) $('[data-key="down"]')?.classList.remove('waiting');
  }

  function showIntro() {
    controller.seeIntro();
    modal(`<h2>${t('sluice.introTitle')}</h2><ol class="sluice-intro">${[1, 2, 3, 4, 5].map((n) => `<li>${t(`sluice.intro${n}`)}</li>`).join('')}</ol>
      <button class="btn primary wide" data-close>${t('ok')}</button>`);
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
  const leaveIfEmpty = () => (holdsMaterial(getState().sluice) ? '' : leaveButton());

  /** Het concentraat van deze goot dat nog in de rugzak zit: dat kan meteen de goudpan in. */
  const freshBatch = (session) => getState().sluice.batches.filter((batch) => batch.sessionId === session?.id && batch.status === 'ready').at(-1);

  const PAGES = {
    idle(session) {
      const batch = freshBatch(session);
      const left = session && can({ type: 'resumeCleanup' });
      const again = session?.batches > 0;
      return `${left ? command('check', t('sluice.check'), { type: 'resumeCleanup' }, { cls: 'big primary' }) : ''}
        ${batch ? button('topan', t('sluice.panNow'), () => onPan(batch.id), { cls: 'big gold' }) : ''}
        <div class="two">${button('again', t(again ? 'sluice.again' : 'sluice.put'), () => {
          if (!session) controller.newSession();
          else choosing = true;
        }, { cls: `wide ${left || batch ? '' : 'primary'}` })}${leaveButton()}</div>`;
    },
    placing: () => `<div class="sluice-list">${SITES[getState().loc].map(({ id }) => button(`site-${id}`, `${t(`sluice.site.${id}`)}<small>${t(`sluice.siteDesc.${id}`)}</small>`, () => putDown(id), { cls: 'site' })).join('')}${choosing ? button('back', t('pack.back'), () => { choosing = false; }, { cls: 'wide' }) : leaveIfEmpty()}</div>`,
    adjusting: (session) => `${adjustPanel(session)}<div class="sluice-end">${can({ type: 'place', site: session.site })
      ? button('other', t('sluice.otherSpot'), () => { choosing = true; }) : ''}${command('confirm', t('sluice.confirm'), { type: 'confirmSetup' }, {
      cls: 'big primary', off: !can({ type: 'confirmSetup' }),
    })}</div>${leaveIfEmpty()}`,
    preparing(session) {
      const { bed, parcels } = session;
      const residue = parcels.length > 0 || [...bed.cells, ...bed.pockets].some((place) => BULK.some((key) => place[key] > 0));
      const empty = residue && can({ type: 'beginLift' }) ? command('empty', t('sluice.emptyFirst'), { type: 'beginLift' }, { cls: 'swirl' }) : '';
      return `<div class="two">${bucketJobs(session)}${empty}</div>
        ${command('feed', t('sluice.feed'), { type: 'startFeeding' }, { cls: 'big primary gap', off: !can({ type: 'startFeeding' }) })}`;
    },
    feeding(session) {
      if (adjusting) return openAdjust(session);
      if (refilling) return refillPage(session);
      const adjust = button('adjust', t('sluice.adjust'), () => { adjusting = true; });
      // Bij het voeren is de goot zelf het beeld: de knoppen staan zo laag mogelijk. Het tempo is één smalle rij, de
      // grote knop blijft groot, en de rest staat naast elkaar. De volgorde in de pagina (en dus van de tabtoets) is
      // dezelfde gebleven; de twee knoppen die er soms bij komen, vullen dan een eigen rij eronder (zie .trio).
      if (allEmpty(session)) {
        return `<p class="sluice-note">${t('sluice.bucketEmpty')}</p>
          <div class="trio">${nextBucket()}${command('stop', t('sluice.stop'), { type: 'stopFeeding' }, { cls: 'primary' })}
          ${straightButton(session)}${clearButton(session)}${adjust}</div>`;
      }
      return `<div class="paces" role="group" aria-label="${t('sluice.pace')}">${PACES.map((_, i) => (
        `<button class="btn toggle ${i === controller.pace() ? 'on' : ''}" data-pace="${i}" aria-pressed="${i === controller.pace()}">${t(`sluice.pour${i + 1}`)}</button>`)).join('')}</div>
        <button class="btn big gold hold" id="sl-pour">${t('sluice.pour')}</button>
        <div class="trio"><button class="btn toggle ${controller.dip() ? 'on' : ''}" id="sl-dip" aria-pressed="${controller.dip()}">${t('sluice.dip')}</button>${adjust}
        ${straightButton(session)}${clearButton(session)}
        ${command('stop', t('sluice.stop'), { type: 'stopFeeding' })}</div>`;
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
        <input type="range" id="sl-tilt" min="${-LIFT.slider}" max="${LIFT.slider}" step="1" value="${controller.tilt()}" aria-label="${t('sluice.tilt')}">
        <button class="btn hold" id="sl-tiltr" aria-label="${t('sluice.tiltRight')}">▶</button></div>
      <button class="btn big gold hold" id="sl-lift">${t('sluice.hold')}</button>
      ${command('down', t('sluice.down'), { type: 'endLift' }, { cls: `big primary gap ${controller.carried() ? '' : 'waiting'}` })}`,
    cleanup(session) {
      const rows = COMPONENTS.map((component) => `<div class="sluice-row"><span>${t(`sluice.part.${component}`)}</span>${SIDES.map((side) => {
        const name = `${t('sluice.rinse')} <small>${t(`sluice.side.${side}`)}</small>`;
        return command(`${component}-${side}`, name, { type: 'rinse', component, side }, {
          cls: 'swirl', off: session.rinsed[component].includes(side), aria: `${t(`sluice.part.${component}`)}: ${t('sluice.rinse')}, ${t(`sluice.side.${side}`)}`,
        });
      }).join('')}</div>`).join('');
      const tray = controller.trayWaiting() ? button('tray', t('sluice.tray'), checkTray, { cls: 'wide' }) : '';
      return `${rows}${tray}${button('done', t('sluice.done'), finish, { cls: 'big primary gap' })}`;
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
    ].filter(([, order, useful]) => useful && can(order)).map(([key, order]) => button(key, t(`sluice.${key}`), () => {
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
    const allow = (key, next) => { const el = $(`[data-key="${key}"]`); if (el) el.disabled = !can(next); };
    for (const key of ['zUp', 'zDown']) for (const [way, sign] of [['down', -1], ['up', 1]]) allow(`${key}-${way}`, heightOrder(session.setup, key, sign));
    allow('confirm', { type: 'confirmSetup' });
    controller.measure(); // meldt zich terug bij `refresh`
    return true;
  }

  function adjustPanel(session) {
    const { setup } = session;
    // de goot kan intussen vanzelf verschoven zijn: reken met de stand op het moment van drukken
    const end = (key, name) => `<div class="sluice-row"><span>${name}</span>${[['down', -1], ['up', 1]].map(([way, sign]) => {
      const label = t(`sluice.${way === 'up' ? 'higher' : 'lower'}`);
      return stepper(`${key}-${way}`, label, () => moved(session, heightOrder(setup, key, sign)), { off: !can(heightOrder(setup, key, sign)), aria: `${name}: ${label}` });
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

  const meters = (tight) => `<div class="meters three${tight}">${[['flow', ''], ['load', 'sand'], ['bucket', 'sand']].map(([key, cls]) => (
    `<div class="meter"><span>${t(`sluice.m.${key}`)}</span><div class="bar ${cls}"><i id="sl-${key}"></i></div></div>`)).join('')}</div>`;

  function render() {
    controller.letGo();
    controller.adopt();
    holder = repeater = null;
    const session = controller.session();
    if (session !== known) {
      known = session;
      choosing = adjusting = false;
      // herladen terwijl een volgende emmer nog niet gezeefd was
      refilling = Boolean(session) && session.batches > 1 && session.batch?.bulk.gravel > 0 && can({ type: 'wet', amount: 1 });
    }
    const phase = session?.phase ?? 'idle';
    if (phase !== 'feeding' && phase !== 'rinsing') adjusting = refilling = false;
    if (phase !== 'idle' && phase !== 'adjusting') choosing = false;
    const page = choosing ? 'placing' : phase;
    const step = STEP_OF[page];
    const part = adjusting ? '-adjust' : refilling ? '-refill' : page === 'feeding' && allEmpty(session) ? '-empty' : '';
    const next = page + part;
    if (next !== shown) controller.settle();
    shown = next;
    const active = controls.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.id ? `#${active.id}` : active?.dataset.key && `[data-key="${active.dataset.key}"]`;
    actions = {};
    steps = {};
    const tight = page === 'feeding' && !adjusting && !refilling ? ' tight' : ''; // bij het voeren krijgt de tekening elke punt
    controls.innerHTML = `${step === undefined ? '' : `<ol class="steps${tight}">${STEPS.map((k, i) => `<li class="${i < step ? 'done' : i === step ? 'on' : ''}">${t(`sluice.step.${k}`)}</li>`).join('')}</ol>`}
      ${WATCHING.includes(page) ? meters(tight) : ''}
      ${WATCHING.includes(page) || page === 'lifting' ? `<p class="sluice-hint${tight}" id="sl-hint" aria-live="polite"></p>` : ''}
      <div class="sluice-ui${tight}">${PAGES[page](session)}</div>`;
    for (const el of controls.querySelectorAll('[data-key]')) {
      const { key } = el.dataset;
      if (steps[key]) { bindRepeat(el, steps[key]); continue; }
      el.onclick = () => {
        if (settling()) return;
        controller.letGo();
        actions[key]();
        if (getState().tool === 'sluice') render();
      };
    }
    if (focused) $(focused)?.focus({ preventScroll: true });
    bindSpecial();
    controller.measure(); // meldt zich terug bij `refresh`
    onRender();
  }

  /** De knoppen die je vasthoudt, en wat je met een tweede vinger bedient. */
  function bindSpecial() {
    if ($('#sl-pour')) {
      bindHold($('#sl-pour'), 'feed');
      bindTouch($('#sl-dip'), toggleDip);
      controls.querySelectorAll('[data-pace]').forEach((chip, i) => bindTouch(chip, () => setPace(i)));
    }
    if (!$('#sl-lift')) return;
    bindHold($('#sl-lift'), 'lift');
    bindRepeat($('#sl-tiltl'), () => nudge(-1));
    bindRepeat($('#sl-tiltr'), () => nudge(1));
    $('#sl-tilt').addEventListener('input', (e) => { controller.setTilt(Number(e.target.value)); });
  }

  // na het loslaten, of als de goot intussen ingepakt is, kloppen de knoppen niet meer
  const heard = { release: render, session: render, observed: refresh, tick: onTick };
  for (const [event, listener] of Object.entries(heard)) controller.on(event, listener);

  return {
    render,
    showIntro,
    /** De goot gaat uit beeld: de eerste knoppen daarna gelden weer als nieuw. */
    forget() { shown = null; },
    dispose() {
      for (const [event, listener] of Object.entries(heard)) controller.off(event, listener);
    },
  };
}
