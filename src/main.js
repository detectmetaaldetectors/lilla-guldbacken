import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import { helpHtml, helpLabel } from './help.js';
import { FINDS, FIND_ORDER, LOCATIONS, LOCATION_ORDER, PANS, PAN_ORDER, TOOLS, LIGHTS, LIGHT_ORDER, SUPPLIES, CHARGE_PANS, UV_DAY_COST, FURNITURE, MORNING_NOTE_COUNT, goldRate, priceOf, sluicePrice, SLUICE_BOX } from './data.js';
import { Pan } from './pan.js';
import { rollQuality, qArr, valueOf, visit, LOPPIS_FINDS, STALL_SLOTS, MODES } from './loppis.js';
import { PET_ITEMS, PET_SHOP, PETS, MYS_MAX, ensurePets, adopt, buy as buyPetItem, owns, petNow, giveSnack, nightly, mood, mysPoints, dogFindChance, rescueNugget } from './pets.js';
import { locationScene, villageScene, roomScene, findIcon, sluiceIcon, nightAmount } from './scenes.js';
import { sceneLife, sceneLifeSpawn, sceneLifeCover } from './scenelife.js';
import { art, hasArt, preloadArt } from './art.js';
import { startPetRoom } from './petroom.js';
import { titleScene, preloadTitleScene, syncTitleFrame } from './titlescene.js';
import { startTitleFx } from './titlefx.js';
import * as audio from './audio.js';
import { readSave, writeSave, keepCopy } from './savegame.js';
import { freshSluice, saveForm, returnPanLoad, dropBatch, discardSession } from './sluice/store.js';
import { collectFromPan, losePanFind, losePanDust, endPan, beginConcentratePan, leaving } from './sluice/handoff.js';
import { BULK, PAN_UNITS } from './sluice/config.js';
import { makeLoader, toolToShow } from './sluice/loader.js';
import { t, LANGS, getLang, setLang, locale, onLangChange, applyDocument, hasSavedLang } from './i18n.js';

const SAVE_KEY = 'lilla-guldbacken-v1';
const BROKEN_KEY = `${SAVE_KEY}-kapot`; // hier blijft de oude tekst bewaard als er iets hersteld is

const START_KR = 100000; // beginsaldo van een nieuw spel
const fresh = () => ensurePets({
  kr: START_KR, day: 1, t: 0.03, loc: 'adelfors', unlocked: ['adelfors'], pan: 'tin', pans: ['tin'], large: [], tools: [],
  inv: {}, seen: {}, owned: [], stats: { pans: 0, earned: 0, gold: 0 }, sound: true, vib: true,
  introDone: false, eveningWarned: false, lateWarned: false, motion: false, tapSens: 'mid',
  lampOn: null, lampFuel: {}, charging: {}, oil: 0, batteries: 0,
  q: {}, stall: [], loppisMode: 'fair', stallId: 0,
  tool: 'pan', sluice: freshSluice(),
});

// Bij 'opnieuw beginnen' mag er niets meer worden opgeslagen: anders schrijft het verlaten van de pagina de oude stand terug
let resetting = false;
let storageBroken = false; // opslaan is mislukt
let keepOld = false; // van een kapotte spelstand lukte geen kopie: overschrijf hem niet
// Meldingen over de spelstand wachten tot je ze kunt zien: niet achter het beginscherm of een venster
let playing = false;
const notices = [];
let state = load();
// Testgeld: open het spel met #testgeld=100000 om je geld eenmalig aan te vullen (om alles te kunnen testen).
// Het stukje wordt daarna uit de adresbalk gehaald, zodat herladen het niet nog eens bijschrijft.
{
  const m = location.hash.match(/testgeld=(\d{1,7})/);
  if (m) {
    const add = Math.min(+m[1], 1000000);
    state.kr += add;
    save();
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => toast(`🧪 +${kr(add)}`), 1200);
  }
}
function load() {
  let raw = null;
  const storage = getStorage();
  try { raw = storage.getItem(SAVE_KEY); } catch { /* geen opslag beschikbaar */ }
  const { state: loaded, problems } = readSave(raw, fresh);
  if (raw && problems.includes('unreadable')) notify('toast.saveUnreadable');
  if (problems.includes('newer')) notify('toast.sluiceNewer');
  if (problems.some((p) => p !== 'unreadable' && p !== 'newer')) notify('toast.sluiceRepaired');
  keepOld = !keepCopy(storage, BROKEN_KEY, raw, problems);
  if (keepOld) saveFailed();
  return loaded;
}
function save() {
  if (resetting || keepOld) return;
  if (!writeSave(getStorage(), SAVE_KEY, { ...state, sluice: saveForm(state.sluice) }).ok) saveFailed();
  else storageBroken = false; // er is weer plek: de volgende keer dat het misgaat, hoor je het opnieuw
}
/** De opslag van de browser, of null als die geblokkeerd is. */
function getStorage() {
  try { return localStorage; } catch { return null; }
}
function saveFailed() {
  if (storageBroken) return; // één keer melden is genoeg
  storageBroken = true;
  notify('toast.saveFailed');
}
function notify(key) {
  notices.push(key);
  setTimeout(showNotices, 0); // wie nu opslaat, opent soms meteen daarna een venster
}
function showNotices() {
  if (playing && $('#modal').hidden) for (const key of notices.splice(0)) toast(t(key));
}

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Naam van een huisdier, veilig om in HTML te zetten (de hondennaam typt de speler zelf)
const petName = (who) => esc(state.pets[who]?.name ?? '');
const kr = (n) => `${n.toLocaleString(locale())} kr`;
const clock = (tt) => {
  const mins = Math.round((7 * 60 + tt * 15 * 60) / 10) * 10;
  return `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
};
const findName = (k) => t(`find.${k}`);
const locName = (k) => t(`loc.${k}`);
const svTag = (sv) => (getLang() === 'sv' ? '' : ` <i lang="sv">${sv}</i>`);
const invCount = () => Object.values(state.inv).reduce((a, b) => a + b, 0);
const invValue = () => Object.entries(state.inv).reduce((s, [k, n]) => s + priceOf(k, state.day) * n, 0);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

audio.setMuted(!state.sound);
audio.setVibrate(state.vib !== false);
applyDocument();

// ---------- Opbouw ----------
const app = $('#app');
app.innerHTML = `
<div class="shell">
  <header class="top">
    <div class="place" id="place"></div>
    <div class="chips">
      <button class="help-btn" id="b-help" type="button">?</button>
      <span class="chip" id="clock"></span>
      <span class="chip money" id="money"></span>
    </div>
  </header>
  <nav class="tabs" id="tabs"></nav>
  <main class="screens">
    <section class="screen" id="s-beek">
      <div class="scene" id="beek-scene"></div>
      <div class="pan-wrap"><canvas id="pan-gl" aria-hidden="true" hidden></canvas><canvas id="pan"></canvas><button class="water-btn" id="b-water" hidden><span aria-hidden="true">💧</span></button></div>
      <div class="sluice-wrap" id="sluice" hidden></div>
      <div class="controls" id="controls"></div>
    </section>
    <section class="screen" id="s-dorp" hidden></section>
    <section class="screen" id="s-stuga" hidden></section>
    <section class="screen" id="s-rugzak" hidden></section>
  </main>
  <div class="toasts" id="toasts" aria-live="polite"></div>
  <button class="update" id="update" hidden></button>
  <div class="modal" id="modal" hidden></div>
  <div class="title" id="title"></div>
  <div class="rotate" id="rotate"><div><span>📱</span><p></p></div></div>
</div>`;

let tab = 'beek';
let shopTab = 'guldsmed';

const TABS = ['beek', 'dorp', 'stuga', 'rugzak'];
preloadArt(['pan-', 'find-', 'arms-', 'sieve-top']);
function renderTabs() {
  const nav = $('#tabs');
  nav.setAttribute('aria-label', 'Menu');
  nav.innerHTML = TABS.map((k) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}" aria-current="${k === tab ? 'page' : 'false'}">
    <span class="ico" aria-hidden="true"><img src="${art('tab-' + k)}" alt="" width="30" height="30"></span><span class="lbl">${t(`tab.${k}`)}</span>${k === 'rugzak' ? '<b class="badge" id="badge" hidden></b>' : ''}</button>`).join('');
  $('#rotate p').textContent = t('rotate');
  $('#pan').setAttribute('aria-label', t('pan.aria'));
}

// ---------- De pan ----------
const WATER = {
  forest: ['#3f7f7a', '#244f4c'], dala: ['#4a7f8c', '#2a5260'], fell: ['#5a8a99', '#2e5866'], aurora: ['#3d6c80', '#1f3c4f'],
};
let lastCoveredToast = 0;
// ---------- Lampen: brandstof, batterijen en de oplader ----------
const lampReady = (k) => !!k && state.tools.includes(k) && (state.lampFuel[k] ?? 0) > 0 && !state.charging[k];
const activeLight = () => (lampReady(state.lampOn) ? state.lampOn : null);
function lampStatus(k) {
  if (state.charging[k]) return t('lamp.charging', { n: state.charging[k] });
  const f = state.lampFuel[k] ?? 0;
  return f > 0 ? `${f}/${LIGHTS[k].pans}` : t('lamp.empty');
}
// Na elke pan: de lamp die aan stond verbruikt, en de oplader laadt verder.
function useLamp() {
  for (const k of Object.keys(state.charging)) {
    state.charging[k]--;
    if (state.charging[k] <= 0) { delete state.charging[k]; state.lampFuel[k] = LIGHTS[k].pans; toast(t('toast.lampCharged', { name: t(`light.${k}`) })); }
  }
  const k = activeLight();
  if (!k) return;
  const dark = nightAmount(state.t) >= 0.3;
  const cost = dark ? 1 : k === 'uvlamp' ? UV_DAY_COST : 0;
  if (!cost) return;
  state.lampFuel[k] = Math.max(0, state.lampFuel[k] - cost);
  if (state.lampFuel[k] > 0) return;
  const L = LIGHTS[k];
  if (L.refill === 'oil') {
    if (state.oil > 0) { state.oil--; state.lampFuel[k] = L.pans; toast(t('toast.lampOil')); } else toast(t('toast.lampNoOil'));
  } else if (state.batteries > 0) {
    state.batteries--; state.lampFuel[k] = L.pans; toast(t('toast.lampBattery', { name: t(`light.${k}`) }));
  } else {
    state.charging[k] = CHARGE_PANS; toast(t('toast.lampCharger', { name: t(`light.${k}`), n: CHARGE_PANS }));
  }
}
// Knop onder de pan: wisselt tussen uit en de lampen die je hebt.
function cycleLamp() {
  const own = LIGHT_ORDER.filter((k) => state.tools.includes(k));
  const list = [null, ...own];
  state.lampOn = list[(list.indexOf(state.lampOn) + 1) % list.length];
  save();
  renderControls();
}
function lampButton() {
  if (!LIGHT_ORDER.some((k) => state.tools.includes(k))) return '';
  const k = state.lampOn;
  const label = k ? `${LIGHTS[k].icon} ${t(`light.${k}`)} · ${lampStatus(k)}` : `💡 ${t('lamp.off')}`;
  return `<button class="btn mini ${activeLight() ? 'on' : ''}" id="b-lamp">${label}</button>`;
}
let lastTapHint = 0;
/** De dag gaat een stukje verder: 1 is de hele dag. */
function advanceTime(dt) {
  state.t = Math.min(1, state.t + dt);
  if (state.t >= 0.84 && !state.eveningWarned) {
    state.eveningWarned = true;
    toast(t('toast.evening'));
  } else if (state.t >= 1 && !state.lateWarned) {
    state.lateWarned = true;
    toast(t('toast.late'));
  }
}
/** De kleur van het licht bij de beek verandert in stapjes van een kwartier. */
const lightStep = () => Math.floor(state.t * 60);
const pan = new Pan($('#pan'), {
  getOptions: () => {
    const loc = LOCATIONS[state.loc];
    return {
      location: loc, pan: PANS[state.pan], large: state.large.includes(state.pan), sieve: state.tools.includes('sieve'), xpSieve: state.tools.includes('xpsieve'), light: activeLight(), loupe: state.tools.includes('loupe'), dogFind: dogFindChance(state),
      night: nightAmount(state.t), water: WATER[loc.scene],
    };
  },
  onPhase: (s) => {
    if (s !== 'reveal' || !$('#b-all')) renderControls();
    // de eerste paar keer uitleggen hoe je het zwarte zand wegtikt
    if (s === 'reveal' && !pan.emptyLoad && !pan.dustPend && (state.tapHints || 0) < 3 && Date.now() - lastTapHint > 4000) {
      lastTapHint = Date.now(); state.tapHints = (state.tapHints || 0) + 1; save();
      toast(state.motion && sensorSeen ? t('toast.blackSensor') : t('toast.blackButton'));
    }
  },
  onMeter: (m) => updateMeters(m),
  onLoss: () => toast(t('toast.loss')),
  onWashedOut: () => toast(t('toast.washedOut')),
  onDry: () => toast(t('toast.dry')),
  onCovered: () => {
    if (Date.now() - lastCoveredToast > 2500) { lastCoveredToast = Date.now(); toast(t('toast.covered')); }
  },
  onEmptyTap: () => doScoop(),
  onCollect: (type, count = 1, src) => {
    const n = collectFromPan(state.sluice, { fixed: pan.fixed, type, n: count, src });
    if (!n) return;
    if (LOPPIS_FINDS.includes(type)) {
      // kwaliteit 1-5 sterren; onder UV-licht zie je mooiere edelstenen en erts
      const a = qArr(state, type);
      for (let i = 0; i < n; i++) {
        const q = rollQuality(type, activeLight() === 'uvlamp');
        a[q]++;
        if (q >= 2) setTimeout(() => toast(t('toast.quality', { stars: stars(q), name: findName(type), q: t(`q.${q}`) })), 300);
      }
    }
    state.inv[type] = (state.inv[type] || 0) + n;
    if (FINDS[type].kind === 'gold') state.stats.gold += n;
    if (!state.seen[type]) {
      state.seen[type] = true;
      toast(t('toast.newFind', { name: findName(type) + svTag(FINDS[type].sv) }));
    }
    save();
    renderTop();
  },
  onNuggetLost: () => {
    if (rescueNugget(state)) { audio.woof(); dogHop(); toast(t('toast.dogRescue', { name: petName('dog') })); return true; }
    toast(t('toast.nuggetLost'));
    return false;
  },
  onDogFind: () => { dogHop(); setTimeout(() => toast(t('toast.dogFind', { name: petName('dog') })), 400); },
  onViewFailed: () => stopView3d?.(),
  onDustFound: () => toast(state.motion && sensorSeen ? t('toast.dustSensor') : t('toast.dustButton')),
  onSieve: () => renderControls(), // er ligt nog iets in de zeef, maar niet meer hetzelfde
  // uit de goot: wat verdwijnt is meteen geboekt, ook als je de pan niet afmaakt
  onLost: (src) => { if (losePanFind(state.sluice, src)) save(); },
  onDustLost: (n) => {
    if (losePanDust(state.sluice, n)) save();
    if (n === pan.dust.pool) toast(t('toast.dustMissed'));
  },
  onDustLoose: () => { toast(t('toast.dustLoose')); renderControls(); },
  onDone: ({ large, zones, fixed, empty, washedOut, collected } = {}) => {
    endPan(state.sluice, { fixed });
    if (fixed) {
      if (empty) toast(t('toast.panLoadEmpty'));
      else if (washedOut && collected === 0) toast(t('toast.panLoadGone'));
    }
    state.stats.pans++;
    useLamp();
    // terwijl je werkt, komt er soms iemand langs je loppis
    if (state.stall.length && Math.random() < 0.4) loppisSale(visit(state));
    // XP-pan: elke extra zone die je echt gebruikt, kost wat dagtijd
    advanceTime((large ? 0.08 : 0.065) + 0.02 * Math.max(0, (zones || 0) - 1));
    save();
    renderTop();
    renderBeekScene();
    renderControls();
    if (fixed && tab === 'rugzak') renderRugzak(); // de partij ligt niet meer in de pan
  },
});
if (import.meta.env.DEV) window.__pan = pan; // alleen bij het ontwikkelen: de pan bekijken vanuit de browserconsole

// De pan in 3D: wordt pas geladen als hij aan staat, zodat het spel zonder 3D even snel start.
let view3d = null;
let view3dLoading = false;
let view3dFailed = false; // het lukte niet: pas opnieuw proberen als de speler 3D uit en weer aan zet
let stopView3d = null; // geeft het 3D-tekenen terug (claimContext in three-kit.js)
/** Ruimt de 3D-tekening van de pan op: als 3D uit gaat, als het tekenen mislukt, of als de goot in 3D gaat tekenen. */
function releasePan3d() {
  stopView3d = null;
  pan.setView(null);
  try { view3d?.dispose(); } catch { /* al weg */ }
  view3d = null;
  // een canvas dat WebGL heeft gehad, kan niet opnieuw beginnen: vervang hem
  const gl = $('#pan-gl');
  const fresh = gl.cloneNode(false); fresh.hidden = true; gl.replaceWith(fresh);
}
function apply3d() {
  if (state.view3d === false) { stopView3d?.(); return; }
  if (sluiceComing()) return; // de goot tekent in 3D, of gaat dat zo doen: de pan pakt het niet terug
  if (view3d || view3dLoading || view3dFailed) return;
  view3dLoading = true;
  Promise.all([import('./three-kit.js'), import('./pan3d.js')]).then(([kit, m]) => {
    view3dLoading = false;
    if (state.view3d === false || sluiceComing()) return; // intussen is er iets anders gekozen
    stopView3d = kit.claimContext('pan', releasePan3d); // wie nu in 3D tekent, ruimt eerst op
    const c = $('#pan-gl');
    c.hidden = false;
    view3d = new m.Pan3DView(c);
    pan.setView(view3d);
  }).catch((err) => { view3dLoading = false; view3dFailed = true; console.warn('3D-pan niet beschikbaar:', err); stopView3d?.(); });
}

function doScoop() {
  audio.unlock();
  if (state.motion) enableMotion(true);
  pan.scoop();
}

// ---------- Goudwasgoot: gereedschap kiezen en concentraat in de pan ----------
function setTool(tool) {
  state.tool = tool === 'sluice' && state.sluice.owned ? 'sluice' : 'pan';
  sluiceFailed = false; // opnieuw gekozen: dan mag het laden nog eens
  panStandsIn = false; // en wie zelf kiest, krijgt wat hij kiest, ook met een volle pan
  save();
}
function panConcentrate(batchId) {
  if (pan.phase !== 'empty') { toast(t('toast.panBusy')); return; }
  const { ok, load, reason } = beginConcentratePan(state.sluice, batchId, { pan: PANS[state.pan], large: state.large.includes(state.pan) });
  if (!ok) {
    toast(t({ blacksand: 'sluice.xpOnly', busy: 'toast.panBusy' }[reason] ?? 'toast.batchGone'));
    return;
  }
  if (state.motion) enableMotion(true);
  state.tool = 'pan';
  show('beek'); // eerst in beeld: de pan heeft zijn maat nodig om gevuld te worden
  if (!pan.loadConcentrate(load)) { returnPanLoad(state.sluice); toast(t('toast.panLoadFailed')); }
  save();
}

// Het scherm van de goot wordt pas geladen als hij van jou is: wie hem niet heeft, haalt er niets voor op.
const sluiceLoader = makeLoader(() => import('./sluice/ui.js'));
let sluice = null;
let sluiceFailed = false; // zijn scherm was niet op te halen: tot je de goot opnieuw kiest, blijft de goudpan staan
let shownTool = 'pan'; // wat er bij de beek in beeld staat: de goot pas als zijn scherm er is (syncTool)
let panStandsIn = false; // de goudpan staat er in plaats van een gekozen goot waarvan het scherm er nog niet was
/** De goot is gekozen en zijn scherm is er of komt eraan: dan is het tekenen in 3D voor hem. */
const sluiceComing = () => state.tool === 'sluice' && state.sluice.owned && !sluiceFailed;
function loadSluice() {
  if (sluice || sluiceFailed || !state.sluice.owned || sluiceLoader.loading()) return;
  sluiceLoader.load().then(({ mountSluice }) => {
    if (sluice) return;
    sluice = mountSluice({
      root: $('#sluice'), controls: $('#controls'), getState: () => state, save, toast, modal, t, useLamp, getLamp: activeLight,
      advanceTime: (dt) => {
        const before = lightStep();
        advanceTime(dt);
        renderTop();
        if (lightStep() !== before) renderBeekScene(); // elke schep kost wat tijd, maar het schilderij hoeft niet elke keer opnieuw
      },
      onLeave: () => { setTool('pan'); show('beek'); },
      onPan: panConcentrate,
    });
    // Wie intussen met de goudpan aan het wassen is, houdt die: syncTool laat de goot pas zien als de pan leeg is.
    // Blijft de pan staan, dan blijven ook zijn knoppen staan: anders laat hij een knop los die je net vasthoudt.
    if (state.tool !== 'sluice') return;
    const drawn = syncTool();
    if (shownTool === 'sluice' && !drawn) renderControls();
  }).catch((err) => {
    console.warn('Goudwasgoot niet beschikbaar:', err);
    if (state.tool !== 'sluice') return; // alleen vast klaargezet: bij het kiezen probeert hij het opnieuw
    // De goudpan blijft in beeld en de goot blijft liggen zoals hij ligt. De keuze voor de goot blijft ook bewaard:
    // er wordt hier niets opgeslagen, en de volgende keer (of met de knop) mag het laden opnieuw.
    sluiceFailed = true;
    toast(t('toast.sluiceLoadFailed'));
    apply3d();
  });
}
/**
 * Zet het gekozen gereedschap in beeld en laat alleen de lus daarvan lopen, en alleen als je bij de beek bent.
 * Geeft of de goot net begonnen is: dan staan zijn knoppen er al.
 */
function syncTool() {
  // De goot staat pas in beeld als zijn scherm er is: tot dan blijft de goudpan staan, en te gebruiken. En wie met
  // die pan aan het wassen is als het scherm binnenkomt, maakt dat eerst af (toolToShow in sluice/loader.js).
  ({ tool: shownTool, standIn: panStandsIn } = toolToShow({ chosen: state.tool, ready: sluice !== null, standIn: panStandsIn, panBusy: pan.phase !== 'empty' }));
  const useSluice = shownTool === 'sluice';
  const here = tab === 'beek' && !document.hidden;
  $('.pan-wrap').hidden = useSluice;
  $('#sluice').hidden = !useSluice;
  if (here && !useSluice) pan.start(); else pan.stop();
  if (state.tool === 'sluice') loadSluice(); // is hij er al, dan doet dit niets
  if (!useSluice) apply3d(); // de goudpan is (weer) aan de beurt om in 3D te tekenen; staat hij er al, dan doet dit niets
  if (!sluice) return false;
  // achter het beginscherm en achter een open venster staat het water stil
  if (here && useSluice && playing && $('#modal').hidden) return sluice.start();
  sluice.stop();
  return false;
}

function holdButton(b, prop) {
  const on = (e) => {
    e.preventDefault(); audio.unlock(); pan[prop] = true; b.classList.add('down');
    try { b.setPointerCapture(e.pointerId); } catch { /* */ }
  };
  const off = () => { pan[prop] = false; b.classList.remove('down'); };
  b.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, off));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

const STEPS = ['sieve', 'soak', 'shake', 'tilt', 'reveal'];
function stepIndex(st) {
  return { sieve: 0, stones: 0, soak: 1, pan: 2, ready: 3, reveal: 4 }[st] ?? -1;
}

function renderControls() {
  if (shownTool === 'sluice') {
    sluice.render();
    return;
  }
  const c = $('#controls');
  const st = pan.phase;
  pan.holdShake = pan.holdTilt = pan.holdSieve = pan.holdKnead = false;
  const idx = stepIndex(st);
  const steps = idx < 0 ? '' : `<ol class="steps">${STEPS.map((k, i) => `<li class="${i < idx ? 'done' : i === idx ? 'on' : ''}">${i + 1} ${t(`step.${k}`)}</li>`).join('')}</ol>`;
  const motionSupported = typeof DeviceMotionEvent !== 'undefined';
  const motion = motionSupported ? `<button class="btn mini ${state.motion ? 'on' : ''}" id="b-motion">${state.motion ? t('ctl.motionOn') : t('ctl.motionOff')}</button>` : '';
  if (st === 'empty') {
    const late = state.t >= 0.9;
    c.innerHTML = `<button class="btn ${late ? '' : 'primary'} big" id="b-scoop">${t('ctl.scoop')}</button>
      ${late ? `<button class="btn primary big gap" id="b-home">${t('ctl.sleepNow')}</button>` : ''}
      <div class="sub-row">${motion}${lampButton()}</div>
      ${state.sluice.owned ? `<div class="sub-row"><button class="btn mini touch" id="b-usesluice">${t('sluice.use')}</button></div>` : ''}`;
    const us = $('#b-usesluice'); if (us) us.onclick = () => { setTool('sluice'); show('beek'); };
    $('#b-scoop').onclick = doScoop;
    const lb = $('#b-lamp'); if (lb) lb.onclick = cycleLamp;
    if (late) $('#b-home').onclick = () => show('stuga');
  } else if (st === 'sieve') {
    c.innerHTML = `${steps}<button class="btn big swirl" id="b-h">${t('ctl.sieve')}</button>`;
    holdButton($('#b-h'), 'holdSieve');
  } else if (st === 'stones') {
    // wat er uit de goot in de zeef ligt, raap je zelf op; zijn er dan geen stenen meer, dan is er ook geen knop
    const { stones, finds } = pan.sieveLeft;
    const pickFirst = pan.fixed && finds;
    c.innerHTML = `${steps}${pickFirst ? `<p class="sieve-note">${t('ctl.sievePick')}</p>` : ''}${stones || !pickFirst ? `<button class="btn big" id="b-stones">${t('ctl.stones')}</button>` : ''}`;
    const sb = $('#b-stones'); if (sb) sb.onclick = () => pan.tossAllStones();
  } else if (st === 'soak') {
    c.innerHTML = `${steps}<button class="btn big swirl" id="b-h">${t('ctl.knead')}</button>`;
    holdButton($('#b-h'), 'holdKnead');
  } else if (st === 'pan') {
    // bij de XP-pan staat de knop Bewegen tussen de draaiknoppen, onder de naam van de zone
    const inRow = state.motion && pan.zones;
    c.innerHTML = `${steps}${zoneRow(inRow ? motion : '')}<div class="meters">
        <div class="meter"><span>${t('ctl.mSettled')}</span><div class="bar"><i id="m-settled"></i></div></div>
        <div class="meter"><span>${t('ctl.mSand')}</span><div class="bar sand"><i id="m-sand"></i></div></div>
      </div>
      ${state.motion
        ? (inRow ? '' : `<div class="sub-row">${motion}</div>`)
        : `<div class="two"><button class="btn big swirl" id="b-shake">${t('ctl.shake')}</button><button class="btn big tilt" id="b-tilt">${t('ctl.tilt')}</button></div>`}`;
    // met Bewegen aan schud en kantel je met de telefoon zelf: dan geen knoppen
    if (!state.motion) {
      holdButton($('#b-shake'), 'holdShake');
      holdButton($('#b-tilt'), 'holdTilt');
    }
    updateMeters(pan.meters());
  } else if (st === 'ready') {
    c.innerHTML = `${steps}${zoneRow()}<button class="btn gold big" id="b-lift">${t('ctl.lift')}</button>`;
    $('#b-lift').onclick = () => pan.liftPan();
  } else if (st === 'reveal' && pan.emptyLoad) {
    c.innerHTML = steps; // niets te wassen en niets op te rapen: de pan is zo klaar
  } else if (st === 'reveal') {
    // goudstof: eerst met snelle tikjes los van het zwarte zand krijgen
    const D = pan.dustPend;
    const tapBtn = !state.motion || !sensorSeen;
    // elke pan: zwart zand wegtikken; de meter is er alleen voor goudstof (XP-pan)
    const dustUi = `${D && D.sep < 1 ? `<div class="meters one"><div class="meter"><span>${t('ctl.dustMeter')}</span><div class="bar dust"><i id="m-dust"></i></div></div></div>` : ''}
      ${tapBtn ? `<button class="btn big tap" id="b-tap">${t('ctl.tap')}</button>` : ''}`.trim();
    c.innerHTML = `${steps}${dustUi}<button class="btn gold big ${dustUi ? 'gap' : ''}" id="b-all">${t('ctl.takeAll')}</button>`;
    $('#b-all').onclick = () => pan.takeAll();
    const tb = $('#b-tap');
    if (tb) {
      tb.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.unlock(); pan.registerTap(); tb.classList.add('down'); updateMeters(pan.meters()); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => tb.addEventListener(ev, () => tb.classList.remove('down')));
      tb.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    updateMeters(pan.meters());
  }
  // de waterknop: nieuw water scheppen, en meteen de peilstok van het water in de pan
  const wb = $('#b-water');
  wb.hidden = !(st === 'pan' || st === 'ready');
  wb.setAttribute('aria-label', t('ctl.water'));
  wb.onclick = () => { audio.unlock(); pan.scoopWater(); };
  const rl = $('#b-rotl'); const rr = $('#b-rotr');
  if (rl) rl.onclick = () => { pan.turnStep(-1); updateZoneName(); };
  if (rr) rr.onclick = () => { pan.turnStep(1); updateZoneName(); };
  const mb = $('#b-motion');
  if (mb) mb.onclick = () => { if (state.motion) disableMotion(); else enableMotion(false); renderControls(); };
}

// XP-pan: welke zone staat bovenaan (daar stroomt het water overheen)
// extra = een knopje dat onder de naam van de zone komt (de knop Bewegen), zodat het geen eigen regel kost
function zoneRow(extra = '') {
  if (!pan.zones) return '';
  return `<div class="zone-row"><button class="btn rot" id="b-rotl" aria-label="${t('ctl.rotateL')}">↶</button>
    <span class="zone-mid"><span class="zone-name" id="zone-name">${t('ctl.zoneTop', { zone: t('zone.' + pan.zoneTarget()) })}</span>${extra}</span>
    <button class="btn rot" id="b-rotr" aria-label="${t('ctl.rotateR')}">↷</button></div>`;
}
function updateZoneName() {
  const z = $('#zone-name');
  if (z) z.textContent = t('ctl.zoneTop', { zone: t('zone.' + pan.zoneTarget()) });
}

function updateMeters(m) {
  updateZoneName();
  const wb = $('#b-water');
  if (wb && m.water != null) { wb.style.setProperty('--w', `${Math.round(m.water * 100)}%`); wb.classList.toggle('low', m.water < 0.45 || !!m.dry); }
  const dm = $('#m-dust');
  if (dm && m.dust != null) dm.style.width = `${Math.round(m.dust * 100)}%`;
  const a = $('#m-settled'); const b = $('#m-sand');
  if (!a || !b) return;
  a.style.width = `${Math.round(m.settled * 100)}%`;
  a.classList.toggle('good', m.settled >= 0.7);
  b.style.width = `${Math.round(m.sand * 100)}%`;
}

// ---------- Schudden en kantelen met de telefoon ----------
let motionOn = false;
let baseBeta = null;
let lastAcc = null;
let sensorSeen = false;
let lastTapAt = 0;
let shakeAvg = 0;
// Tik-gevoeligheid: hoe hard een schokje moet zijn om als tik te tellen (m/s²). Instelbaar in de rugzak.
const TAP_LEVEL = { low: 9, mid: 6, high: 4 };
function onMotion(e) {
  if (shownTool !== 'pan') return;
  const a = e.acceleration;
  let x; let y; let z;
  if (a && a.x != null) { x = a.x; y = a.y; z = a.z; } else {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    if (!lastAcc) lastAcc = { x: g.x, y: g.y, z: g.z };
    lastAcc = { x: lastAcc.x * 0.8 + g.x * 0.2, y: lastAcc.y * 0.8 + g.y * 0.2, z: lastAcc.z * 0.8 + g.z * 0.2 };
    x = g.x - lastAcc.x; y = g.y - lastAcc.y; z = g.z - lastAcc.z;
  }
  const mag = Math.hypot(x, y, z);
  if (!sensorSeen) { sensorSeen = true; if (pan.phase === 'reveal') renderControls(); }
  // laatste stap: alleen een korte, scherpe tik na een rustig moment telt; schudden telt niet
  // (bij schudden blijft de beweging hoog, dus is het vooraf nooit rustig)
  const before = shakeAvg;
  shakeAvg = shakeAvg * 0.85 + mag * 0.15;
  if (pan.phase === 'reveal') {
    const level = TAP_LEVEL[state.tapSens] || TAP_LEVEL.mid;
    const now = performance.now();
    if (mag > level && before < level * 0.35 && now - lastTapAt > 90) { lastTapAt = now; pan.registerTap(); updateMeters(pan.meters()); }
    return; // in de laatste stap doet schudden niets
  }
  if (mag > 3) pan.sensorShake = (pan.sensorShake || 0) + Math.min(0.5, (mag - 3) * 0.04);
}
function onOrient(e) {
  if (e.beta == null || shownTool !== 'pan') return;
  // links/rechts kantelen (rond de lange as van de telefoon) voor de laatste stap
  if (e.gamma != null) { const g = Math.abs(e.gamma) < 5 ? 0 : e.gamma; pan.sensorSide = Math.max(-1, Math.min(1, g / 30)); }
  if (baseBeta === null) baseBeta = e.beta;
  // de bovenkant van je telefoon voorover kantelen = de voorrand van de pan in het water
  pan.sensorTilt = Math.max(0, Math.min(1, (baseBeta - e.beta - 8) / 25));
  // de bovenkant naar je toe kantelen = water scheppen
  if (e.beta - baseBeta > 14) pan.scoopWater();
}
async function enableMotion(silent) {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') throw new Error('denied');
      if (typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission();
    }
  } catch {
    if (!silent) toast(t('toast.motionDenied'));
    state.motion = false; save(); renderControls();
    return;
  }
  if (!motionOn) {
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('deviceorientation', onOrient);
    motionOn = true;
  }
  baseBeta = null;
  if (!state.motion) {
    state.motion = true; save();
    toast(t('toast.motionOn'));
  }
  renderControls();
}
function disableMotion() {
  window.removeEventListener('devicemotion', onMotion);
  window.removeEventListener('deviceorientation', onOrient);
  motionOn = false;
  pan.sensorTilt = 0;
  state.motion = false;
  save();
}

function renderBeekScene() {
  const sceneMood = (who) => (state.pets[who] ? (mood(state.pets[who]) === 'sad' ? 'sad' : 'ok') : null);
  // het schilderij wordt opnieuw getekend; de levende laag erboven (licht, dieren) blijft staan
  const host = $('#beek-scene');
  let artEl = host.querySelector('.scene-art');
  if (!artEl) { artEl = document.createElement('div'); artEl.className = 'scene-art'; host.prepend(artEl); }
  artEl.innerHTML = locationScene(state.loc, LOCATIONS[state.loc].scene, state.t, { cat: sceneMood('cat'), dog: sceneMood('dog') }, true);
  sceneLife(host, state.loc, state.t, { cat: sceneMood('cat'), dog: sceneMood('dog') });
  for (const who of PETS) $(`#beek-scene .scene-${who}`)?.addEventListener('click', () => { petAnimal(who); beastHop(who); });
}

// Van plek wisselen doe je op het station in het dorp (daar koop je ook de kaartjes).

function travel(k) {
  if (k !== state.loc) packUp(() => arrive(k));
}
function buyTicket(k) {
  packUp(() => {
    if (!pay(LOCATIONS[k].cost)) return;
    state.unlocked.push(k);
    audio.chime();
    arrive(k);
  });
}
/** Voor vertrek de goot en de pan inpakken. Ligt er nog iets in de goot, dan beslist de speler eerst. */
function packUp(go) {
  // pas als de reis echt doorgaat, gaat het concentraat uit de pan terug in de rugzak
  const packed = leaving(state.sluice);
  if (packed !== 'ask') {
    if (packed.returned) {
      pan.abandon();
      renderControls();
      if (packed.kept) toast(t('toast.panReturned'));
    }
    go();
    return;
  }
  modal(`<h2>${t('pack.title')}</h2><p>${t('pack.text')}</p>
    <button class="btn primary wide" id="b-tosluice" data-close>${t('pack.toSluice')}</button>
    <button class="btn wide" data-close>${t('pack.back')}</button>
    <button class="btn wide danger" id="b-dump">${t('pack.dump')}</button>`, () => {
    $('#b-tosluice').onclick = () => { setTool('sluice'); show('beek'); };
    $('#b-dump').onclick = () => modal(`<h2>${t('pack.sureTitle')}</h2><p>${t('pack.sureText')}</p>
      <div class="two"><button class="btn wide" data-close>${t('pack.back')}</button><button class="btn wide danger" id="b-dump2" data-close>${t('pack.sureYes')}</button></div>`, () => {
      $('#b-dump2').onclick = () => {
        discardSession(state.sluice);
        packUp(go); // de goot is nu leeg
        save();
        const top = $('.screens').scrollTop;
        renderDorp();
        $('.screens').scrollTop = top;
      };
    });
  });
}
function arrive(k) {
  state.loc = k;
  save();
  renderTop();
  renderBeekScene();
  toast(t('toast.welcome', { name: locName(k), region: LOCATIONS[k].region }));
}

// Aaien: mag altijd, maar telt één keer per dag mee voor de tevredenheid
function petAnimal(who) {
  if (!state.pets[who]) return;
  audio.unlock();
  if (who === 'cat') audio.purr(); else audio.woof();
  audio.buzz([5, 30, 5, 30, 5]);
  const line = t(`${who}.${1 + Math.floor(Math.random() * 5)}`, { name: petName(who) });
  toast(who === 'dog' ? line : line.replaceAll('Kanelbulle', petName('cat')));
  if (petNow(state, who)) { save(); if (tab === 'stuga') renderStugaPanel(); }
}
// Een klein sprongetje van een dier bij de beek
function beastHop(who) {
  const el = $(`#beek-scene .scene-${who}`);
  if (!el) return;
  el.classList.remove('hop'); void el.getBoundingClientRect(); el.classList.add('hop');
}
const dogHop = () => beastHop('dog');

// ---------- Bovenbalk ----------
function renderTop() {
  const label = tab === 'dorp' ? `${t('top.dorp')} <small>${t('top.dorpSub')}</small>`
    : tab === 'stuga' ? `${t('top.stuga')} <small>${t('top.stugaSub')}</small>`
      : tab === 'rugzak' ? `${t('top.rugzak')} <small>${t('top.rugzakSub')}</small>`
        : `${locName(state.loc)} <small>${LOCATIONS[state.loc].region}</small>`;
  $('#place').innerHTML = label;
  const night = state.t >= 0.86;
  $('#clock').textContent = `${night ? '🌙' : '☀️'} ${t('clock.day', { n: state.day })} · ${clock(state.t)}`;
  $('#money').textContent = `🪙 ${kr(state.kr)}`;
  const n = invCount();
  const badge = $('#badge');
  if (badge) {
    badge.hidden = n === 0;
    badge.textContent = n > 99 ? '99+' : n;
  }
}

// ---------- Tabs ----------
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) { audio.unlock(); show(b.dataset.tab); }
});

function show(name) {
  tab = name;
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === name);
    b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false');
  });
  for (const s of ['beek', 'dorp', 'stuga', 'rugzak']) $(`#s-${s}`).hidden = s !== name;
  const drawn = syncTool();
  if (name === 'beek') { if (shownTool === 'pan') pan.resize(); if (!drawn) renderControls(); }
  if (name === 'dorp') renderDorp();
  if (name === 'stuga') renderStuga(); else stopPetRoom();
  if (name === 'rugzak') renderRugzak();
  renderTop();
  $('.screens').scrollTop = 0;
}

// ---------- Dorp ----------
const SHOPS = ['guldsmed', 'jarn', 'snickare', 'djur', 'station', 'loppis'];
function renderDorp() {
  const el = $('#s-dorp');
  const keepScroll = $('.screens').scrollTop;
  let body = '';
  if (shopTab === 'guldsmed') {
    const rate = goldRate(state.day);
    const pct = Math.round(rate * 100);
    const mood = rate >= 1.1 ? t('shop.rateUp') : rate <= 0.9 ? t('shop.rateDown') : t('shop.rateEven');
    const rows = FIND_ORDER.filter((k) => state.inv[k]).map((k) => {
      const f = FINDS[k]; const n = state.inv[k]; const p = priceOf(k, state.day);
      const better = LOPPIS_FINDS.includes(k) ? qArr(state, k).slice(1).reduce((x, y) => x + y, 0) : 0;
      return `<li class="row">${findIcon(k, f)}<div class="grow"><b>${findName(k)}</b>${svTag(f.sv)}<small>${n} × ${kr(p)}</small>${better ? `<small class="qhint">★ ${t('loppis.betterHint', { n: better })}</small>` : ''}</div>
        <button class="btn small" data-sell="${k}">${t('shop.sell')}<br><b>${kr(n * p)}</b></button></li>`;
    }).join('');
    body = `<p class="shopkeep"><img class="keeper" src="${art('shop-astrid')}" alt="" width="52" height="52"><span><b>${t('shop.astrid')}:</b> “${invCount() ? t('shop.astridHas') : t('shop.astridEmpty')}”</span></p>
      <div class="rate ${rate > 1 ? 'up' : rate < 1 ? 'down' : ''}"><span>${t('shop.rate')}</span><b>${rate > 1 ? '▲' : rate < 1 ? '▼' : '●'} ${pct}%</b><small>${mood}</small></div>
      ${rows ? `<ul class="list">${rows}</ul><button class="btn primary wide" data-sellall>${t('shop.sellAll', { amount: kr(invValue()) })}</button>` : ''}`;
  } else if (shopTab === 'jarn') {
    body = `<p class="shopkeep"><img class="keeper" src="${art('shop-sven')}" alt="" width="52" height="52"><span><b>${t('shop.sven')}:</b> “${t('shop.svenSays')}”</span></p><h3>${t('shop.pans')}</h3><ul class="list">` +
      PAN_ORDER.map((k) => {
        const p = PANS[k]; const own = state.pans.includes(k);
        const btn = state.pan === k ? `<span class="tag">${t('shop.inUse')}</span>` : own ? `<button class="btn small" data-equip="${k}">${t('shop.use')}</button>`
          : `<button class="btn small ${state.kr >= p.price ? 'primary' : ''}" data-buypan="${k}" ${state.kr < p.price ? 'disabled' : ''}>${kr(p.price)}</button>`;
        const bonus = p.bonus ? ` (${p.bonus === 1 ? t('shop.bonus1') : t('shop.bonusN', { n: p.bonus })})` : '';
        const big = state.large.includes(k) ? ` <span class="tag">${t('shop.large')}</span>` : '';
        return `<li class="row"><img class="shop-ico" src="${art('pan-' + k)}" alt="" width="40" height="40"><div class="grow"><b>${t(`pan.${k}`)}</b>${big}<small>${t(`pdesc.${k}`)}${bonus}</small></div>${btn}</li>`;
      }).join('') + sluiceRow() + `</ul>` + upgradeRows() + `<h3>${t('shop.tools')}</h3><ul class="list">` +
      Object.entries(TOOLS).map(([k, tl]) => {
        const own = state.tools.includes(k);
        return `<li class="row"><img class="shop-ico" src="${art('tool-' + k)}" alt="" width="40" height="40"><div class="grow"><b>${t(`tool.${k}`)}</b>${svTag(tl.sv)}<small>${t(`tdesc.${k}`)}</small></div>${own ? `<span class="tag">${t('shop.have')}</span>`
          : tl.bundled ? `<span class="tag">${t('shop.withXp')}</span>`
          : `<button class="btn small ${state.kr >= tl.price ? 'primary' : ''}" data-buytool="${k}" ${state.kr < tl.price ? 'disabled' : ''}>${kr(tl.price)}</button>`}</li>`;
      }).join('') + '</ul>' + `<h3>${t('shop.light')}</h3><ul class="list">` +
      LIGHT_ORDER.map((k) => {
        const l = LIGHTS[k]; const own = state.tools.includes(k);
        return `<li class="row"><img class="shop-ico" src="${art('tool-' + k)}" alt="" width="40" height="40"><div class="grow"><b>${t(`light.${k}`)}</b>${svTag(l.sv)}<small>${t(`ldesc.${k}`)} ${t('lamp.lasts', { n: l.pans })}</small>${own ? `<small class="lamp-st">${lampStatus(k)}</small>` : ''}</div>${own ? `<span class="tag">${state.lampOn === k ? t('shop.inUse') : t('shop.have')}</span>`
          : `<button class="btn small ${state.kr >= l.price ? 'primary' : ''}" data-buylight="${k}" ${state.kr < l.price ? 'disabled' : ''}>${kr(l.price)}</button>`}</li>`;
      }).join('') + Object.entries(SUPPLIES).map(([k, sp]) => {
        const have = k === 'oil' ? state.oil : state.batteries;
        return `<li class="row"><span class="emoji">${sp.icon}</span><div class="grow"><b>${t(`supply.${k}`)}</b>${svTag(sp.sv)}<small>${t(`sdesc.${k}`)}</small><small class="lamp-st">${t('supply.have', { n: have })}</small></div>
          <button class="btn small ${state.kr >= sp.price ? 'primary' : ''}" data-buysupply="${k}" ${state.kr < sp.price ? 'disabled' : ''}>${kr(sp.price)}</button></li>`;
      }).join('') + '</ul>';
  } else if (shopTab === 'snickare') {
    body = `<p class="shopkeep"><img class="keeper" src="${art('shop-lars')}" alt="" width="52" height="52"><span><b>${t('shop.lars')}:</b> “${t('shop.larsSays')}”</span></p><ul class="list">` +
      FURNITURE.map((f) => {
        const own = state.owned.includes(f.id);
        return `<li class="row">${hasArt('furn-' + f.id) ? `<img class="shop-ico" src="${art('furn-' + f.id)}" alt="" width="40" height="40" loading="lazy">` : `<span class="emoji">${FURN_EMOJI[f.id]}</span>`}<div class="grow"><b>${t(`furn.${f.id}`)}</b>${svTag(f.sv)}</div>${own ? `<span class="tag">${t('shop.inStuga')}</span>`
          : `<button class="btn small ${state.kr >= f.price ? 'primary' : ''}" data-buyfurn="${f.id}" ${state.kr < f.price ? 'disabled' : ''}>${kr(f.price)}</button>`}</li>`;
      }).join('') + '</ul>';
  } else if (shopTab === 'djur') {
    body = djurBody();
  } else if (shopTab === 'loppis') {
    body = loppisBody();
  } else {
    body = `<p class="shopkeep"><img class="keeper" src="${art('shop-station')}" alt="" width="52" height="52"><span><b>${t('shop.stationName')}:</b> “${t('shop.stationSays')}”</span></p><ul class="cards">` +
      LOCATION_ORDER.map((k) => {
        const l = LOCATIONS[k]; const open = state.unlocked.includes(k);
        const btn = state.loc === k ? `<span class="tag">${t('shop.here')}</span>` : open ? `<button class="btn small primary" data-go="${k}">${t('shop.go')}</button>`
          : `<button class="btn small ${state.kr >= l.cost ? 'primary' : ''}" data-ticket="${k}" ${state.kr < l.cost ? 'disabled' : ''}>${t('shop.ticket', { amount: kr(l.cost) })}</button>`;
        return `<li class="card"><div class="mini-scene">${locationScene(k, l.scene, 0.4)}</div><div class="card-body"><b>${locName(k)}</b> <small class="region">${l.region}</small><p>${t(`blurb.${k}`)}</p>${btn}</div></li>`;
      }).join('') + '</ul>';
  }
  el.innerHTML = `<div class="scene small">${villageScene(state.t)}</div>
    <div class="seg" role="tablist">${SHOPS.map((k) => `<button role="tab" aria-selected="${k === shopTab}" class="${k === shopTab ? 'on' : ''}" data-shop="${k}">${t(`shop.${k}`)}</button>`).join('')}</div>
    <div class="panel">${body}</div>`;
  return keepScroll;
}

// ---------- Dierenwinkel ----------
const PET_EMOJI = { catfood: '🐟', shrimp: '🦐', mouse: '🐭', scratch: '🪵', waterbowl: '💧', catbed: '🧺', brush: '🪮', dogfood: '🦴', antler: '🦌', ball: '🎾', leash: '🦺', dogbed: '🛏️', dogbowl: '🥣' };
const petArt = (id) => (id === 'catbed' ? 'pet-catbed-empty' : 'pet-' + id);
function petItemRow(id, who) {
  const it = PET_ITEMS[id]; const p = state.pets[who];
  const ico = hasArt(petArt(id)) ? `<img class="shop-ico" src="${art(petArt(id))}" alt="" width="40" height="40" loading="lazy">` : `<span class="emoji">${PET_EMOJI[id]}</span>`;
  const stock = it.kind === 'food' ? `<small class="lamp-st">${t('pet.stockFood', { n: p.food })}</small>` : it.kind === 'snack' ? `<small class="lamp-st">${t('pet.stockSnack', { n: p.snacks })}</small>` : '';
  const btn = it.kind === 'item' && owns(state, who, id) ? `<span class="tag">${t('shop.have')}</span>`
    : `<button class="btn small ${state.kr >= it.price ? 'primary' : ''}" data-buypet="${id}" ${state.kr < it.price ? 'disabled' : ''}>${kr(it.price)}</button>`;
  return `<li class="row">${ico}<div class="grow"><b>${t(`petitem.${id}`)}</b>${svTag(it.sv)}<small>${t(`petdesc.${id}`)}</small>${stock}</div>${btn}</li>`;
}
function djurBody() {
  const { cat, dog } = state.pets;
  const low = PETS.some((w) => state.pets[w] && state.pets[w].food <= 2);
  const says = low ? t('shop.majaLow') : dog ? t('shop.majaDog', { name: petName('dog') }) : t('shop.majaSays');
  const keeper = hasArt('shop-maja') ? `<img class="keeper" src="${art('shop-maja')}" alt="" width="52" height="52">` : '<span class="keeper emoji-keeper">🐾</span>';
  let html = `<p class="shopkeep">${keeper}<span><b>${t('shop.maja')}:</b> “${says}”</span></p>
    <h3>${t('pet.forPet', { name: petName('cat') })}</h3><ul class="list">${PET_SHOP.cat.map((id) => petItemRow(id, 'cat')).join('')}</ul>`;
  if (dog) html += `<h3>${t('pet.forPet', { name: petName('dog') })}</h3><ul class="list">${PET_SHOP.dog.filter((id) => id !== 'brush').map((id) => petItemRow(id, 'dog')).join('')}</ul>`;
  else html += `<h3>${t('pet.adoptTitle')}</h3><div class="adopt">${hasArt('dog') ? `<img src="${art('dog')}" alt="" width="72" height="120" loading="lazy">` : '<span class="emoji">🐕</span>'}
    <div class="grow"><p>${t('pet.adoptDesc')}</p><label>${t('pet.adoptName')} <input id="dog-name" type="text" maxlength="16" value="Bamse" autocomplete="off" enterkeyhint="done"></label>
    <button class="btn primary wide" data-adopt>${t('pet.adoptBtn')}</button></div></div>`;
  return html;
}

function sluiceRow() {
  const price = sluicePrice();
  return `<li class="row" id="sluice-row">${sluiceIcon()}<div class="grow"><b>${t('sluice.name')}</b>${svTag(SLUICE_BOX.sv)}<small>${t('sluice.desc')}</small></div>${state.sluice.owned || state.sluice.newer ? `<span class="tag">${t(state.sluice.owned ? 'sluice.owned' : 'sluice.afterUpdate')}</span>`
    : `<button class="btn small ${state.kr >= price ? 'primary' : ''}" data-buysluice ${state.kr < price ? 'disabled' : ''}>${kr(price)}</button>`}</li>`;
}

// 'Blikken pan' -> 'blikken pan', maar 'XP goudpan' blijft 'XP goudpan'
const lowerFirst = (name) => name.replace(/^([A-ZÅÄÖ])(?![A-ZÅÄÖ])/, (c) => c.toLowerCase());

// Upgrades: een grote versie van een pan die je al hebt
function upgradeRows() {
  const todo = PAN_ORDER.filter((k) => state.pans.includes(k) && !state.large.includes(k));
  if (!todo.length) return '';
  return `<h3>${t('shop.upgrades')}</h3><ul class="list">` + todo.map((k) => {
    const price = PANS[k].upgrade;
    return `<li class="row"><img class="shop-ico big" src="${art('pan-' + k)}" alt="" width="48" height="48"><div class="grow"><b>${t('shop.largeName', { name: lowerFirst(t(`pan.${k}`)) })}</b><small>${t('shop.largeDesc')}</small></div>
      <button class="btn small ${state.kr >= price ? 'primary' : ''}" data-upgrade="${k}" ${state.kr < price ? 'disabled' : ''}>${kr(price)}</button></li>`;
  }).join('') + '</ul>';
}

const FURN_EMOJI = {
  rug: '🧶', plant: '🌺', curtains: '🪟', chairs: '🪑', table: '🍽️', dalahorse: '🐴', shelf: '🫙',
  lamp: '💡', painting: '🖼️', advent: '⭐', bed: '🛏️', books: '📚', wallpaper: '🌸', stove: '🔥', clock: '🕰️',
};

$('#s-dorp').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  audio.unlock();
  const d = b.dataset;
  if (d.shop) { shopTab = d.shop; renderDorp(); $('.screens').scrollTop = 0; return; }
  const scroller = $('.screens');
  const keep = scroller.scrollTop;
  if (d.lmode) { state.loppisMode = d.lmode; save(); renderDorp(); scroller.scrollTop = keep; return; }
  if (d.list) { loppisList(d.list); save(); renderTop(); renderDorp(); scroller.scrollTop = keep; return; }
  if (d.unlist) { loppisUnlist(+d.unlist); save(); renderTop(); renderDorp(); scroller.scrollTop = keep; return; }
  if (d.sell) sell([d.sell]);
  else if ('sellall' in d) sell(Object.keys(state.inv));
  else if (d.buypan) {
    const p = PANS[d.buypan];
    if (pay(p.price)) {
      state.pans.push(d.buypan); state.pan = d.buypan; toast(t('toast.boughtPan', { name: t(`pan.${d.buypan}`) })); audio.chime();
      // bij de XP-pan hoort de XP-classifier
      if (d.buypan === 'xp' && !state.tools.includes('xpsieve')) { state.tools.push('xpsieve'); setTimeout(() => toast(t('toast.xpSieve')), 900); }
    }
  } else if ('buysluice' in d) {
    if (!state.sluice.owned && !state.sluice.newer && pay(sluicePrice())) {
      state.sluice.owned = true;
      loadSluice();
      toast(t('toast.boughtTool', { name: t('sluice.name') }));
      audio.chime();
    }
  } else if (d.buylight) {
    if (!state.tools.includes(d.buylight) && pay(LIGHTS[d.buylight].price)) {
      state.tools.push(d.buylight);
      state.lampFuel[d.buylight] = LIGHTS[d.buylight].pans; // nieuw: vol
      if (!state.lampOn) state.lampOn = d.buylight;
      toast(t('toast.boughtTool', { name: t(`light.${d.buylight}`) }));
      audio.chime();
    }
  } else if (d.buysupply) {
    if (pay(SUPPLIES[d.buysupply].price)) {
      if (d.buysupply === 'oil') state.oil++; else state.batteries++;
      toast(t('toast.boughtTool', { name: t(`supply.${d.buysupply}`) }));
      // een lege lamp die hierop wacht, gaat meteen weer
      for (const k of LIGHT_ORDER) {
        if (!state.tools.includes(k) || (state.lampFuel[k] ?? 0) > 0) continue;
        if (LIGHTS[k].refill === 'oil' && state.oil > 0) { state.oil--; state.lampFuel[k] = LIGHTS[k].pans; }
        else if (LIGHTS[k].refill === 'battery' && state.batteries > 0) { state.batteries--; state.lampFuel[k] = LIGHTS[k].pans; delete state.charging[k]; }
      }
    }
  } else if (d.upgrade) {
    if (!state.large.includes(d.upgrade) && pay(PANS[d.upgrade].upgrade)) {
      state.large.push(d.upgrade);
      audio.chime();
      audio.buzz(15);
      toast(t('toast.upgraded', { name: lowerFirst(t(`pan.${d.upgrade}`)) }));
    }
  } else if (d.equip) { state.pan = d.equip; toast(t('toast.usePan', { name: t(`pan.${d.equip}`) })); }
  else if (d.buytool) {
    if (pay(TOOLS[d.buytool].price)) { state.tools.push(d.buytool); toast(t('toast.boughtTool', { name: t(`tool.${d.buytool}`) })); audio.chime(); }
  } else if (d.buyfurn) {
    const f = FURNITURE.find((x) => x.id === d.buyfurn);
    if (pay(f.price)) {
      state.owned.push(f.id);
      audio.chime();
      audio.buzz(15);
      toast(t('toast.furn', { name: t(`furn.${f.id}`) }));
      if (state.owned.length === FURNITURE.length) setTimeout(() => toast(t('toast.allDone')), 900);
    }
  } else if (d.buypet) {
    if (buyPetItem(state, d.buypet)) {
      audio.chime();
      toast(t('toast.boughtTool', { name: t(`petitem.${d.buypet}`) }));
    }
  } else if ('adopt' in d) {
    if (adopt(state, $('#dog-name')?.value)) {
      audio.chime();
      audio.buzz([10, 40, 20]);
      toast(t('toast.adopted', { name: petName('dog') }));
    }
  } else if (d.ticket) { buyTicket(d.ticket); }
  else if (d.go) { travel(d.go); }
  save();
  renderTop();
  renderDorp();
  scroller.scrollTop = keep;
  renderBeekScene();
});

function pay(n) {
  if (state.kr < n) return false;
  state.kr -= n;
  return true;
}

function sell(keys) {
  let total = 0;
  for (const k of keys) {
    const n = state.inv[k] || 0;
    total += n * priceOf(k, state.day);
    delete state.inv[k];
    if (state.q) delete state.q[k];
  }
  if (!total) return;
  state.kr += total;
  state.stats.earned += total;
  audio.coins();
  audio.buzz(15);
  toast(t('toast.sold', { amount: kr(total) }));
}

// ---------- Loppis ----------
const stars = (q) => '★'.repeat(q + 1) + '☆'.repeat(4 - q);
function itemName(it) {
  if (it.kind === 'find') return findName(it.key);
  if (it.kind === 'pan') return (it.large ? t('shop.largeName', { name: lowerFirst(t(`pan.${it.key}`)) }) : t(`pan.${it.key}`));
  if (it.kind === 'light') return t(`light.${it.key}`);
  return t(`furn.${it.key}`);
}
function itemIcon(it) {
  if (it.kind === 'find') return findIcon(it.key, FINDS[it.key]);
  const src = art((it.kind === 'pan' ? 'pan-' : it.kind === 'light' ? 'tool-' : 'furn-') + it.key);
  return src ? `<img class="shop-ico" src="${src}" alt="" width="40" height="40">` : `<span class="emoji">${FURN_EMOJI[it.key] || '📦'}</span>`;
}
// Alles wat je nu neer kunt leggen
function loppisCandidates() {
  const out = [];
  for (const k of FIND_ORDER) {
    if (!LOPPIS_FINDS.includes(k) || !state.inv[k]) continue;
    qArr(state, k).forEach((n, q) => { if (n > 0) out.push({ kind: 'find', key: k, q, n }); });
  }
  for (const k of PAN_ORDER) if (state.pans.includes(k) && k !== state.pan && state.pans.length > 1) out.push({ kind: 'pan', key: k, large: state.large.includes(k), n: 1 });
  for (const k of LIGHT_ORDER) if (state.tools.includes(k)) out.push({ kind: 'light', key: k, n: 1 });
  for (const f of FURNITURE) if (state.owned.includes(f.id)) out.push({ kind: 'furn', key: f.id, n: 1 });
  return out;
}
const candId = (c) => [c.kind, c.key, c.q ?? ''].join(':');
function loppisBody() {
  const mode = state.loppisMode || 'fair';
  const full = state.stall.length >= STALL_SLOTS;
  const modes = Object.keys(MODES).map((m) => `<button class="${m === mode ? 'on' : ''}" data-lmode="${m}">${t(`loppis.mode.${m}`)}</button>`).join('');
  const stall = state.stall.length ? `<ul class="list">${state.stall.map((it) => `<li class="row">${itemIcon(it)}<div class="grow"><b>${itemName(it)}</b>${it.kind === 'find' ? ` <span class="stars">${stars(it.q)}</span>` : ''}<small>${kr(it.price)} · ${t(`loppis.mode.${it.mode}`)}</small></div>
      <button class="btn small" data-unlist="${it.id}">${t('loppis.back')}</button></li>`).join('')}</ul>` : `<p class="muted">${t('loppis.stallEmpty')}</p>`;
  const cands = loppisCandidates();
  const row = (c) => {
    const v = valueOf(c, state.day, state); const price = Math.max(1, Math.round(v * MODES[mode]));
    return `<li class="row">${itemIcon(c)}<div class="grow"><b>${itemName(c)}</b>${c.kind === 'find' ? ` <span class="stars">${stars(c.q)}</span>` : ''}<small>${c.kind === 'find' ? `${c.n}× · ${t(`q.${c.q}`)} · ` : ''}${t('loppis.value', { amount: kr(v) })}</small></div>
      <button class="btn small ${full ? '' : 'primary'}" data-list="${candId(c)}" ${full ? 'disabled' : ''}>${t('loppis.list', { amount: kr(price) })}</button></li>`;
  };
  const finds = cands.filter((c) => c.kind === 'find'); const things = cands.filter((c) => c.kind !== 'find');
  return `<p class="shopkeep"><span class="keeper emoji-keeper">🧺</span><span><b>${t('loppis.name')}:</b> “${t('loppis.says')}”</span></p>
    <div class="seg lmodes">${modes}</div>
    <h3>${t('loppis.stall')} <small>${state.stall.length}/${STALL_SLOTS}</small></h3>${stall}
    ${full ? `<p class="muted">${t('loppis.full')}</p>` : ''}
    ${cands.length ? '' : `<p class="muted">${t('loppis.nothing')}</p>`}
    ${finds.length ? `<h3>${t('loppis.finds')}</h3><ul class="list">${finds.map(row).join('')}</ul>` : ''}
    ${things.length ? `<h3>${t('loppis.things')}</h3><ul class="list">${things.map(row).join('')}</ul>` : ''}`;
}
function loppisList(id) {
  if (state.stall.length >= STALL_SLOTS) return;
  const c = loppisCandidates().find((x) => candId(x) === id);
  if (!c) return;
  const mode = state.loppisMode || 'fair';
  const it = { id: ++state.stallId, kind: c.kind, key: c.key, mode };
  if (c.kind === 'find') {
    it.q = c.q;
    const a = qArr(state, c.key); a[c.q]--; state.inv[c.key]--;
    if (state.inv[c.key] <= 0) delete state.inv[c.key];
  } else if (c.kind === 'pan') {
    it.large = state.large.includes(c.key);
    state.pans = state.pans.filter((k) => k !== c.key); state.large = state.large.filter((k) => k !== c.key);
  } else if (c.kind === 'light') {
    it.fuel = state.lampFuel[c.key] ?? 0;
    state.tools = state.tools.filter((k) => k !== c.key); delete state.charging[c.key];
    if (state.lampOn === c.key) state.lampOn = null;
  } else {
    state.owned = state.owned.filter((k) => k !== c.key);
  }
  it.price = Math.max(1, Math.round(valueOf(it, state.day, state) * MODES[mode]));
  state.stall.push(it);
  audio.thud();
}
function loppisUnlist(id) {
  const it = state.stall.find((x) => x.id === id);
  if (!it) return;
  state.stall = state.stall.filter((x) => x !== it);
  if (it.kind === 'find') { const a = qArr(state, it.key); state.inv[it.key] = (state.inv[it.key] || 0) + 1; a[it.q]++; }
  else if (it.kind === 'pan') { state.pans.push(it.key); if (it.large) state.large.push(it.key); }
  else if (it.kind === 'light') { state.tools.push(it.key); state.lampFuel[it.key] = it.fuel ?? LIGHTS[it.key].pans; }
  else state.owned.push(it.key);
}
// Een koper heeft iets gekocht
function loppisSale(res, quiet = false) {
  if (!res) return null;
  const { item, buyer } = res;
  state.kr += item.price;
  state.stats.earned += item.price;
  if (!quiet) { audio.coins(); toast(t('toast.loppisSold', { buyer: t(`buyer.${buyer}`), name: itemName(item), amount: kr(item.price) })); }
  return res;
}

// ---------- Stuga ----------
function petCard(who) {
  const p = state.pets[who];
  const m = mood(p);
  const face = art(m === 'sad' ? `${who}-sad` : who);
  const petted = p.pettedDay === state.day; const snacked = p.snackDay === state.day;
  const food = p.food > 0 ? t(p.food === 1 ? 'pet.food1' : 'pet.food', { n: p.food }) : t('pet.foodNone');
  const snackBtn = snacked ? `<button class="btn small" disabled>${t('pet.snackDone')}</button>`
    : p.snacks > 0 ? `<button class="btn small primary" data-snack="${who}">${t('pet.snack', { n: p.snacks })}</button>`
    : `<button class="btn small" disabled>${t('pet.snackNone')}</button>`;
  return `<li class="petcard ${m}"><span class="pet-face"><img src="${face}" alt=""></span>
    <div class="grow"><b>${petName(who)}</b> <small class="pet-mood">${t(`pet.mood.${m}`)}</small>
      <div class="bar pet" role="img" aria-label="${p.happy}%"><span style="width:${p.happy}%"></span></div>
      <small class="${p.food > 2 ? '' : 'warn'}">${food}</small></div>
    <div class="pet-btns"><button class="btn small ${petted ? '' : 'primary'}" data-pet="${who}">${petted ? t('pet.petted') : t('pet.pet')}</button>${snackBtn}</div></li>`;
}
function renderStuga() {
  const owned = new Set(state.owned);
  $('#s-stuga').innerHTML = `
    <div class="room"><div class="room-scroll">${roomScene(owned, state.t, t('stuga.aria'), roomPetItems())}</div><div class="room-dots" aria-hidden="true"><i></i><i></i><i></i></div></div>
    <div class="panel"></div>`;
  renderStugaPanel();
  $('#s-stuga .panel').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.id === 'b-sleep') sleep();
    else if (b.id === 'b-shop') { shopTab = 'snickare'; show('dorp'); }
    else if (b.id === 'b-petshop') { shopTab = 'djur'; show('dorp'); }
    else if (b.dataset.pet) petAnimal(b.dataset.pet);
    else if (b.dataset.snack) feedSnack(b.dataset.snack);
  };
  bindRoomScroll();
  stopPetRoom();
  stopPetRoom = startPetRoom($('#s-stuga .room svg'), { state, onPet: petAnimal });
}
// Het paneel onder de kamer (gezelligheid, slapen, huisdieren); de kamer zelf blijft staan
function renderStugaPanel() {
  const n = mysPoints(state); const total = MYS_MAX;
  const pct = Math.round((n / total) * 100);
  // een kamer zonder meubels blijft een leeg kamertje, ook al tellen de dieren al mee
  const msg = n === 0 || !state.owned.length ? t('stuga.m0') : n < 6 ? t('stuga.m1') : n < 12 ? t('stuga.m2') : n < total ? t('stuga.m3') : t('stuga.m4');
  $('#s-stuga .panel').innerHTML = `
      <div class="mys"><span>${t('stuga.mys')}</span><b>${n}/${total}</b></div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <p class="muted">${msg}</p>
      <button class="btn primary wide" id="b-sleep">${t('stuga.sleep')}</button>
      <h3>${t('pet.title')}</h3>
      <ul class="list pets">${PETS.filter((w) => state.pets[w]).map(petCard).join('')}</ul>
      <div class="two"><button class="btn wide" id="b-petshop">${t('pet.shop')}</button>
      ${state.owned.length < FURNITURE.length ? `<button class="btn wide" id="b-shop">${t('stuga.shop')}</button>` : ''}</div>`;
}
// Welke spullen van de dieren in de kamer staan
function roomPetItems() {
  const set = new Set(state.pets.cat.items);
  for (const k of state.pets.dog?.items || []) set.add(k);
  return set;
}
let stopPetRoom = () => {};
// De brede kamer: begint in het midden en onthoudt waar je was (0 = links, 1 = rechts)
let roomPos = 0.5;
function bindRoomScroll() {
  const sc = $('#s-stuga .room-scroll'); const dots = [...document.querySelectorAll('#s-stuga .room-dots i')];
  const max = () => Math.max(0, sc.scrollWidth - sc.clientWidth);
  const mark = () => {
    const f = max() ? sc.scrollLeft / max() : 0.5;
    const on = f < 0.33 ? 0 : f > 0.67 ? 2 : 1;
    dots.forEach((d, i) => d.classList.toggle('on', i === on));
    $('#s-stuga .room-dots').hidden = !max();
  };
  sc.scrollLeft = roomPos * max();
  mark();
  sc.onscroll = () => { if (max()) roomPos = sc.scrollLeft / max(); mark(); };
}
function feedSnack(who) {
  audio.unlock();
  if (giveSnack(state, who) !== 'ok') return;
  audio.plink();
  if (who === 'cat') audio.purr();
  toast(t(`toast.snack.${who}`, { name: petName(who) }));
  save();
  renderStugaPanel();
}

function sleep() {
  audio.unlock();
  const night = nightly(state); // de dieren eten en hun tevredenheid schuift mee
  state.day++;
  state.t = 0.03;
  state.eveningWarned = false;
  state.lateWarned = false;
  const note = t(`note.${(state.day * 7) % MORNING_NOTE_COUNT}`);
  const rate = goldRate(state.day);
  // 's ochtends komen er een paar kopers langs je loppis
  const sold = [];
  for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n && state.stall.length; i++) { const r = loppisSale(visit(state), true); if (r) sold.push(r); }
  if (sold.length) audio.coins();
  save();
  const soldHtml = sold.length ? `<div class="sold"><p><b>${t('sleep.loppis')}</b></p><ul>${sold.map(({ item, buyer }) => `<li>${itemName(item)} → ${t(`buyer.${buyer}`)}: <b>${kr(item.price)}</b></li>`).join('')}</ul></div>` : '';
  const petLines = night.map((r) => (!r.fed ? t('sleep.hungry', { name: petName(r.who) })
    : r.food <= 2 ? t(r.food === 1 ? 'sleep.foodLow1' : r.food === 0 ? 'sleep.foodLast' : 'sleep.foodLow', { name: petName(r.who), n: r.food }) : '')).filter(Boolean);
  const petHtml = petLines.length ? `<div class="sold petnote">${petLines.map((l) => `<p>🐾 ${l}</p>`).join('')}</div>` : '';
  modal(`<div class="sleep"><div class="moon">🌙 ✨</div><h2>${t('sleep.day', { n: state.day })}</h2><p>${note}</p>${soldHtml}${petHtml}
    <p class="rate-line">${t('shop.rate')}: <b>${rate > 1 ? '▲' : rate < 1 ? '▼' : '●'} ${Math.round(rate * 100)}%</b></p>
    <button class="btn primary wide" data-close>${t('sleep.ok')}</button></div>`);
  audio.chime();
  renderTop();
  renderStuga();
  renderBeekScene();
  renderControls();
}

// ---------- Rugzak ----------
function langPicker(id) {
  return `<div class="langs" id="${id}" role="group" aria-label="${t('bag.language')}">${LANGS.map((l) =>
    `<button class="lang ${l.code === getLang() ? 'on' : ''}" data-lang="${l.code}" aria-pressed="${l.code === getLang()}"><span aria-hidden="true">${l.flag}</span>${l.label}</button>`).join('')}</div>`;
}
function bindLangPicker(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (b) { audio.unlock(); setLang(b.dataset.lang); }
  });
}

// Het gereedschap voor bij de beek en de partijen concentraat. Wat er in een partij zit, blijft een verrassing.
function sluiceBag() {
  const { owned, batches, panLoad } = state.sluice;
  if (!owned) return '';
  const tools = [['pan', t('sluice.pan')], ['sluice', t('sluice.name')]].map(([k, name]) =>
    `<button class="btn wide ${state.tool === k ? 'gold' : ''}" data-tool="${k}" aria-pressed="${state.tool === k}">${name}</button>`).join('');
  // het laatste uit een partij kan in de pan liggen: dan staat hij zelf niet meer in de rugzak
  const gone = panLoad && !batches.some((b) => b.id === panLoad.batchId);
  const listed = gone ? [...batches, { id: panLoad.batchId, loc: panLoad.loc, status: panLoad.from === 'blacksand' ? 'blacksand' : 'ready' }] : batches;
  return `<h3>${t('sluice.tools')}</h3><div class="two">${tools}</div>
    <h3>${t('sluice.concentrate')}</h3>
    ${listed.length ? `<ul class="list">${listed.map((b) => batchRow(b, b.id === panLoad?.batchId)).join('')}</ul>` : `<p class="muted">${t('sluice.none')}</p>`}
    <button class="btn wide" data-hints aria-pressed="${!state.sluice.hintsOff}">${t(state.sluice.hintsOff ? 'sluice.hintsOff' : 'sluice.hintsOn')}</button>`;
}
function batchRow(batch, inPan) {
  const black = batch.status === 'blacksand';
  const name = `<b>${t(black ? 'sluice.blacksand' : 'sluice.concentrate')}</b>`;
  if (inPan) return `<li class="row"><div class="grow">${name}<small>${locName(batch.loc)}</small><small class="lamp-st">${t('sluice.inPan')}</small></div></li>`;
  const units = black ? batch.blacksand : BULK.reduce((sum, k) => sum + batch.bulk[k], 0);
  const n = Math.max(1, Math.ceil(units / PAN_UNITS));
  return `<li class="row"><div class="grow">${name}<small>${locName(batch.loc)} · ${t(n === 1 ? 'sluice.size1' : 'sluice.size', { n })}</small>${black ? `<small>${t('sluice.xpOnly')}</small>` : ''}</div>
    <div class="batch-btns"><button class="btn small primary" data-topan="${esc(batch.id)}">${t('sluice.toPan')}</button><button class="btn small" data-drop="${esc(batch.id)}">${t('sluice.drop')}</button></div></li>`;
}
function bagClick(e) {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.tool) { audio.unlock(); setTool(d.tool); renderRugzak(); }
  else if ('hints' in d) { state.sluice.hintsOff = !state.sluice.hintsOff; save(); renderRugzak(); }
  else if (d.topan) { audio.unlock(); panConcentrate(d.topan); }
  else if (d.drop) askDrop(d.drop);
}
function askDrop(batchId) {
  modal(`<h2>${t('drop.title')}</h2><p>${t('drop.text')}</p>
    <div class="two"><button class="btn wide" data-close>${t('pack.back')}</button><button class="btn wide danger" id="b-drop2" data-close>${t('sluice.drop')}</button></div>`, () => {
    $('#b-drop2').onclick = () => {
      if (!dropBatch(state.sluice, batchId)) return; // hij ligt in de pan
      save();
      renderRugzak();
    };
  });
}

function renderRugzak() {
  const items = FIND_ORDER.filter((k) => state.inv[k]);
  const found = FIND_ORDER.filter((k) => state.seen[k]).length;
  $('#s-rugzak').innerHTML = `
    <div class="panel">
      ${storageBroken ? `<p class="not-saved">${t('bag.notSaved')}</p>` : ''}
      <h3>${t('bag.pouch')}</h3>
      ${items.length ? `<ul class="grid">${items.map((k) => { const best = LOPPIS_FINDS.includes(k) ? qArr(state, k).reduce((m, n, i) => (n > 0 ? i : m), 0) : 0; return `<li>${findIcon(k, FINDS[k], 38)}<b>${state.inv[k]}×</b><small>${findName(k)}</small>${best ? `<span class="stars small">${stars(best)}</span>` : ''}</li>`; }).join('')}</ul>
        <p class="muted">${t('bag.value', { amount: kr(invValue()) })}</p>` : `<p class="muted">${t('bag.empty')}</p>`}
      <div id="bag-sluice">${sluiceBag()}</div>
      <h3>${t('bag.collection')} <small>${found}/${FIND_ORDER.length}</small></h3>
      <ul class="grid coll">${FIND_ORDER.map((k) => state.seen[k]
        ? `<li>${findIcon(k, FINDS[k], 38)}<small>${findName(k)}</small>${getLang() === 'sv' ? '' : `<i lang="sv">${FINDS[k].sv}</i>`}</li>`
        : `<li class="unknown"><span>?</span><small>${t('bag.unknown')}</small></li>`).join('')}</ul>
      <h3>${t('bag.days')}</h3>
      <ul class="stats">
        <li><span>${t('bag.sDays')}</span><b>${state.day}</b></li>
        <li><span>${t('bag.sPans')}</span><b>${state.stats.pans}</b></li>
        <li><span>${t('bag.sGold')}</span><b>${state.stats.gold}</b></li>
        <li><span>${t('bag.sEarned')}</span><b>${kr(state.stats.earned)}</b></li>
      </ul>
      <h3>${t('bag.settings')}</h3>
      <button class="btn wide" id="b-help2">❓ ${helpLabel(getLang())}</button>
      <p class="label">${t('bag.language')}</p>
      ${langPicker('lang-bag')}
      <button class="btn wide" id="b-3d">${state.view3d !== false ? t('bag.v3dOn') : t('bag.v3dOff')}</button>
      <button class="btn wide" id="b-sound">${state.sound ? t('bag.soundOn') : t('bag.soundOff')}</button>
      ${typeof DeviceMotionEvent !== 'undefined' && navigator.maxTouchPoints > 0 ? `<button class="btn wide" id="b-tapsens">📳 ${t('bag.tapSens', { level: t('sens.' + (state.tapSens || 'mid')) })}</button>` : ''}
      ${'vibrate' in navigator ? `<button class="btn wide" id="b-vib">${state.vib !== false ? t('bag.vibOn') : t('bag.vibOff')}</button>` : ''}
      ${isStandalone() ? '' : `<button class="btn wide" id="b-install">${t('bag.install')}</button>`}
      <button class="btn wide danger" id="b-reset">${t('bag.reset')}</button>
      <p class="version">Lilla Guldbäcken · v2.0</p>
    </div>`;
  bindLangPicker($('#lang-bag'));
  $('#bag-sluice').onclick = bagClick;
  $('#b-3d').onclick = () => {
    state.view3d = state.view3d === false;
    save();
    view3dFailed = false; // uit en weer aan: dan mag het opnieuw, voor de pan en voor de goot
    sluice?.toggled3d();
    apply3d();
    renderRugzak();
  };
  $('#b-sound').onclick = () => { state.sound = !state.sound; audio.setMuted(!state.sound); save(); renderRugzak(); };
  const ts = $('#b-tapsens');
  if (ts) ts.onclick = () => { const order = ['low', 'mid', 'high']; state.tapSens = order[(order.indexOf(state.tapSens || 'mid') + 1) % 3]; save(); renderRugzak(); };
  const vb = $('#b-vib');
  if (vb) vb.onclick = () => { state.vib = state.vib === false; audio.setVibrate(state.vib); audio.buzz(20); save(); renderRugzak(); };
  $('#b-help2').onclick = openHelp;
  const ib = $('#b-install');
  if (ib) ib.onclick = installTip;
  $('#b-reset').onclick = () => modal(`<h2>${t('reset.title')}</h2><p>${t('reset.text')}</p>
    <div class="two"><button class="btn wide" data-close>${t('reset.no')}</button><button class="btn wide danger" id="b-reset2">${t('reset.yes')}</button></div>`, () => {
    $('#b-reset2').onclick = () => { resetting = true; try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(BROKEN_KEY); } catch { /* */ } location.reload(); };
  });
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });
function installTip() {
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; return; }
  modal(`<h2>${t('install.title')}</h2>
    <p>${t('install.ios')}</p>
    <p>${t('install.android')}</p>
    <p class="muted">${t('install.after')}</p>
    <button class="btn primary wide" data-close>${t('ok')}</button>`);
}

// ---------- Help: alle uitleg op één plek ----------
function openHelp() {
  modal(helpHtml(getLang()));
  $('#modal .sheet').classList.add('help-sheet');
  if (!state.helpSeen) { state.helpSeen = true; save(); renderHelpBtn(); }
}
function renderHelpBtn() {
  const b = $('#b-help');
  b.setAttribute('aria-label', helpLabel(getLang()));
  b.classList.toggle('new', !state.helpSeen);
}
$('#b-help').onclick = openHelp;

// ---------- Meldingen en vensters ----------
function toast(html) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), 3000);
  setTimeout(() => el.remove(), 3500);
}

function modal(html, after) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  m.onclick = (e) => {
    if (e.target === m || e.target.closest('[data-close]')) { m.hidden = true; m.innerHTML = ''; syncTool(); }
  };
  syncTool();
  after?.();
  m.querySelector('.btn')?.focus?.({ preventScroll: true });
}

// Na elke tik kan het beginscherm of een venster net dicht zijn
app.addEventListener('click', showNotices);

// ---------- Beginscherm ----------
let titleOpen = true;
let sceneReady = false;
let stopTitleFx = null;
const DEMO = new URLSearchParams(location.search).has('demo');
preloadTitleScene().then(() => {
  sceneReady = true;
  document.querySelector('#title .title-scene')?.classList.add('ready');
});
function renderTitle() {
  const el = $('#title');
  if (!titleOpen) return;
  const returning = state.stats.pans > 0 || state.kr > 0;
  el.innerHTML = `
    <div class="title-scene${sceneReady ? ' ready' : ''}">${titleScene()}</div>
    <div class="title-body">
      <h1 class="vh">Lilla Guldbäcken</h1>
      <p class="sub">${t('title.sub')}</p>
      ${langPicker('lang-title')}
      <button class="btn primary big" id="b-play">${returning ? t('title.continue') : t('title.play')}</button>
      <p class="muted small">${t('title.tagline')}</p>
    </div>
    <footer class="title-foot">${t('title.foot')}</footer>`;
  syncTitleFrame(el);
  window.onresize = () => titleOpen && syncTitleFrame(el);
  stopTitleFx?.();
  const phase = DEMO ? Object.assign(document.createElement('div'), { className: 'ts-demo' }) : null;
  if (phase) el.querySelector('.title-scene').appendChild(phase);
  stopTitleFx = startTitleFx(el.querySelector('.title-scene'), {
    t: state.t,
    demo: DEMO,
    onPhase: phase && ((tt) => { phase.textContent = tt > 0.86 ? 'Demo · nacht' : tt > 0.64 ? 'Demo · avond' : 'Demo · dag'; }),
  });
  bindLangPicker($('#lang-title'));
  $('#b-play').onclick = () => {
    stopTitleFx?.();
    stopTitleFx = null;
    audio.unlock();
    if (!hasSavedLang()) setLang(getLang());
    titleOpen = false;
    playing = true;
    el.classList.add('gone');
    setTimeout(() => el.remove(), 500);
    if (!state.introDone) {
      state.introDone = true;
      save();
      modal(`<div class="letter"><p class="from">${t('letter.from')}</p>
        <p>${t('letter.p1')}</p><p>${t('letter.p2')}</p><p>${t('letter.p3')}</p><p>${t('letter.p4')}</p>
        <p class="sign">${t('letter.sign')}</p></div>
        <button class="btn primary wide" data-close>${t('letter.go')}</button>`);
    }
    syncTool();
  };
}

// ---------- Taal wisselen: alles opnieuw tekenen ----------
onLangChange(() => {
  renderTabs();
  renderHelpBtn();
  renderTop();
  renderBeekScene();
  renderControls();
  if (tab === 'dorp') renderDorp();
  if (tab === 'stuga') renderStuga();
  if (tab === 'rugzak') renderRugzak();
  renderTitle();
});

// ---------- Offline en updates (service worker) ----------
if ('serviceWorker' in navigator && window.isSecureContext && !import.meta.env.DEV) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const offer = (w) => {
        const b = $('#update');
        b.innerHTML = t('update');
        b.hidden = false;
        b.onclick = () => { w.postMessage('skipWaiting'); };
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
    }).catch(() => { /* geen offline-modus, het spel werkt gewoon */ });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  });
}

// iOS: knijp-zoom in het spel voorkomen (de pan gebruikt vegen)
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- Start ----------
renderTabs();
renderHelpBtn();
renderTop();
renderBeekScene();
renderControls();
renderTitle();
syncTool();
loadSluice();
apply3d();
if (import.meta.env.DEV) window.__game = { pan, get sluice() { return sluice?.debug; }, get state() { return state; }, show, spawn: sceneLifeSpawn, cover: sceneLifeCover, setTime(v) { state.t = v; renderBeekScene(); } };

document.addEventListener('visibilitychange', () => {
  syncTool();
  if (document.hidden) save();
});
window.addEventListener('pagehide', () => { sluice?.stop(); save(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) syncTool(); }); // terug uit het geheugen van de browser
