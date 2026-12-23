// De hele keten: van de emmer grind via de goot, de rugzak en de goudpan tot in de voorraad. Spelstand, sessie en de
// echte goudpan werken hier samen zoals src/main.js ze aan elkaar knoopt; elk onderdeel apart heeft zijn eigen test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FINDS, LOCATIONS, PANS } from '../src/data.js';
import { ensurePets } from '../src/pets.js';
import { readSave, writeSave } from '../src/savegame.js';
import { SLUICE, BUCKET_PANS, PAN_UNITS } from '../src/sluice/config.js';
import { createRawBatch } from '../src/sluice/batch.js';
import { COMPONENTS, SIDES } from '../src/sluice/cleanup.js';
import { assertConserved, countByType } from '../src/sluice/ledger.js';
import { createSession, apply, tick, placesOf, inputOf } from '../src/sluice/session.js';
import {
  freshSluice, saveForm, nextId, storeConcentrate, startPanLoad, claimFind, claimDust, loseFind, loseDust, finishPanLoad, returnPanLoad,
  dropBatch, discardSession, assertSluiceConserved,
} from '../src/sluice/store.js';
import { siteFor, GOOD, Z_DOWN } from '../tools/sluice-report.mjs';
import { installFakeDom, fakeCanvas, seedRandom, playTo } from './helpers/fake-canvas.js';

installFakeDom();
const { Pan, LARGE } = await import('../src/pan.js');

const KEY = 'lilla-guldbacken-v1';
const STEP = 1 / 30;
const isGold = (type) => FINDS[type].kind === 'gold';
const asList = (counts) => Object.entries(counts).map(([type, count]) => ({ type, count }));
const sum = (values) => Object.values(values).reduce((total, value) => total + value, 0);

const fresh = () => ensurePets({
  kr: 100, day: 1, loc: 'adelfors', pan: 'tin', pans: ['tin'], large: [], tools: [], inv: {}, owned: [],
  stats: { pans: 0, earned: 0, gold: 0 }, lampFuel: {}, stall: [], tool: 'pan', sluice: freshSluice(),
});

// ---- het spel zonder scherm ----

/**
 * De spelstand met de goudpan eraan, geknoopt zoals in src/main.js: opslaan, `onCollect`, `onDone` en `panConcentrate`.
 * `reloads`: na elke opdracht, bij het gieten, in elke stap van de pan en na elke vondst wordt de bladzijde opnieuw geladen.
 * `large`: de grote versie van de pan.
 * `twice`: elke opdracht, elke overdracht en elke vondst komt twee keer binnen.
 */
class Game {
  constructor(timers, { saved = null, pan = 'xp', large = false, reloads = false, twice = false } = {}) {
    Object.assign(this, { timers, reloads, twice, storage: new Map(), tray: [], picked: [], loads: [], past: { input: [], places: [], taken: [] }, seenStages: new Set() });
    this.load(saved);
    this.startInv = { ...this.state.inv };
    this.state.sluice.owned = true;
    if (large) this.state.large.push(pan);
    this.usePan(pan);
  }

  get sluice() { return this.state.sluice; }
  get session() { return this.sluice.session; }
  get large() { return this.state.large.includes(this.state.pan); }

  load(text) {
    const { state, problems } = readSave(text, fresh);
    assert.deepEqual(problems, []);
    this.state = state;
    this.pan?.abandon(); // de oude bladzijde is weg
    this.pan = this.newPan();
  }

  save() {
    const storage = { setItem: (key, text) => this.storage.set(key, text) };
    assert.ok(writeSave(storage, KEY, { ...this.state, sluice: saveForm(this.sluice) }).ok);
  }

  /** Herladen mag niets veranderen aan wat je hebt, wat er nog ligt en wat er verloren is. */
  reload() {
    const all = () => structuredClone([this.state.inv, this.sluice.ledger, this.uncollected()]);
    const before = all();
    this.load(this.storage.get(KEY));
    assert.deepEqual(all(), before);
    this.check();
    assert.equal(this.sluice.panLoad, null);
  }

  /** Doet iets wat bij `twice` twee keer binnenkomt; de eerste uitkomst telt. */
  repeat(run) {
    const result = run();
    if (this.twice) run();
    return result;
  }

  /** Wat er buiten de goot nog opgeraapt kan worden, per soort. */
  uncollected() {
    const { batches, panLoad } = this.sluice;
    return countByType([...batches, panLoad].flatMap((part) => part?.finds ?? []));
  }

  usePan(key) {
    this.state.pan = key;
    if (!this.state.pans.includes(key)) this.state.pans.push(key);
    this.save();
  }

  newPan() {
    const pan = new Pan(fakeCanvas(), {
      getOptions: () => ({ location: LOCATIONS[this.state.loc], pan: PANS[this.state.pan], large: this.large, night: 0 }),
      onCollect: (type, n, src) => {
        const { inv, stats } = this.state;
        const { stage } = this.pan;
        let granted = n;
        if (this.pan.fixed) {
          granted = type === 'dust' ? claimDust(this.sluice, n) : claimFind(this.sluice, src)?.count ?? 0;
          if (!granted) return;
        }
        inv[type] = (inv[type] || 0) + granted;
        if (isGold(type)) stats.gold += granted;
        this.picked.push({ type, id: src, stage });
        this.save();
      },
      onLost: (src) => { this.repeat(() => loseFind(this.sluice, src)); this.save(); },
      onDustLost: (n) => { loseDust(this.sluice, n); this.save(); },
      onDone: ({ fixed }) => {
        if (fixed) this.repeat(() => finishPanLoad(this.sluice));
        this.state.stats.pans++;
        this.save();
      },
    });
    return pan;
  }

  // ---- bij de goot ----

  send(command) {
    const order = { ...command, tx: nextId(this.sluice, 'tx') };
    const { ok, reason } = this.repeat(() => apply(this.session, order));
    assert.ok(ok, `${command.type}: ${reason}`);
    this.check();
    this.save();
    if (this.reloads) this.reload();
  }

  /**
   * Een hele ronde tot en met het concentraat in de rugzak. `way` verandert het afstellen (zie GOOD), `refill` de
   * emmer. Slordig: scheef getild naast de emmer, en één kant niet gespoeld.
   */
  playRound(seed, { sloppy = false, way = {}, flush = 5, refill } = {}) {
    const { pitch, zUp, rate } = { ...GOOD, ...way };
    const site = siteFor({ pitch, zUp });
    if (this.session) this.closeRound();
    this.sluice.session = createSession({ id: nextId(this.sluice, 'sessie'), loc: this.state.loc, seed, site });
    this.send({ type: 'place', site });
    this.send({ type: 'setHeights', zUp, zDown: Z_DOWN });
    this.send({ type: 'setBallast', on: true });
    this.send({ type: 'confirmSetup' });
    this.send({ type: 'collect', pans: BUCKET_PANS });
    refill?.(this.session);
    this.save();
    this.send({ type: 'wet', amount: 1 });
    for (let i = 0; i < SLUICE.batch.breakTimes; i++) this.send({ type: 'breakClay' });
    this.send({ type: 'classify', sieve: 'sieve' });
    this.send({ type: 'startFeeding' });
    while (sum(this.session.batch.bulk) > 0) {
      this.send({ type: 'scoop' });
      this.send({ type: 'pour', rate });
      while (this.session.scoop) {
        tick(this.session, 60);
        this.save();
        if (this.reloads) this.reload();
      }
    }
    this.send({ type: 'stopFeeding' });
    tick(this.session, Math.round(flush / SLUICE.TICK));
    this.send({ type: 'beginLift' });
    this.send({ type: 'lift', tilt: sloppy ? 40 : 0, roll: 0, overBucket: !sloppy, dt: 1 });
    this.send({ type: 'endLift' });
    for (const component of COMPONENTS) {
      for (const side of SIDES) if (!sloppy || component !== 'riffles' || side === 'top') this.send({ type: 'rinse', component, side });
    }
    this.tray = this.session.rejects.finds.map(({ id }) => id);
    if (this.tray.length > 0) this.send({ type: 'takeRejects' });
    this.send({ type: 'finishCleanup', id: nextId(this.sluice, 'partij') });
    this.repeat(() => storeConcentrate(this.sluice));
    this.save();
    if (this.reloads) this.reload();
  }

  /** Onthoudt van de vorige ronde wat erin ging en wat er bij de goot achterbleef: de boekhouding loopt door. */
  closeRound() {
    const { concentrate, ...left } = placesOf(this.session);
    this.past.input.push(...inputOf(this.session));
    this.past.places.push(...Object.values(left).flat());
    this.past.taken.push(...asList(this.session.taken.finds));
  }

  // ---- bij de goudpan ----

  /** `panConcentrate` uit src/main.js. */
  loadPan(batchId) {
    assert.equal(this.pan.phase, 'empty');
    const zones = Boolean(PANS[this.state.pan].zones);
    const capacity = Math.round(PAN_UNITS * (this.large ? LARGE.volume : 1));
    const start = () => startPanLoad(this.sluice, batchId, { capacity, zones });
    const { ok, load, reason } = start();
    assert.ok(ok, reason);
    this.loads.push(sum(load.bulk));
    if (this.twice) assert.deepEqual(start(), { ok: false, reason: 'busy' });
    if (!this.pan.loadConcentrate(load)) returnPanLoad(this.sluice);
    if (this.twice) assert.equal(this.pan.loadConcentrate(load), false);
    // in de pan ligt precies de portie: niets verzonnen en niets vergeten
    const { finds, sieveFinds, dust } = this.pan;
    const shown = [...finds, ...sieveFinds].map(({ type }) => ({ type, count: 1 }));
    assert.deepEqual(countByType([...shown, ...(dust ? [{ type: 'dust', count: dust.pool }] : [])]), countByType(load.finds));
    this.save();
  }

  /** Raapt iets op, en laadt daarna zo nodig opnieuw. Geeft of deze pan er nog is. */
  pick(run) {
    this.repeat(run);
    if (this.reloads) this.reload();
    return !this.reloads;
  }

  /** Bij `reloads` wordt elke stap van de pan één keer afgebroken. Geeft of deze pan er nog is. */
  visit(stage) {
    if (!this.reloads || this.seenStages.has(stage)) return true;
    this.seenStages.add(stage);
    this.reload();
    return false;
  }

  /** Wast één portie zorgvuldig, tot de pan leeg is of de bladzijde opnieuw geladen wordt. */
  washPan(batchId) {
    this.loadPan(batchId);
    const { pan } = this;
    playTo(pan, this.timers, ['reveal'], () => {
      if (!this.visit(pan.stage)) return;
      if (pan.stage === 'stones') this.searchSieve(pan);
      const { sand, settled } = pan.meters();
      if (pan.panZones) pan.setZone(sand > 0.6 ? 'coarse' : sand > 0.35 ? 'fine' : 'snake');
      pan.holdShake = pan.stage === 'pan' && settled < 0.8;
      if (pan.holdShake) pan.holdTilt = false;
    });
    if (pan.stage === 'reveal') this.visit('reveal');
    for (let i = 0; pan.stage !== 'empty'; i++) {
      assert.ok(i < 60 / STEP, 'er komt geen eind aan de pan');
      pan.touchSide = 0.8;
      if (i % 4 === 0) pan.registerTap();
      pan.update(STEP);
      this.timers.tick(33);
      const find = pan.finds.find((f) => !f.taken && !f.lost && f.exposure > 0.7);
      if (find) this.pick(() => pan.take(find));
      else if (pan.dustPend?.sep >= 1) this.pick(() => pan.collectDust());
    }
  }

  /** Wrijft de modder van elk klompje en raapt op wat er in de zeef ligt. */
  searchSieve(pan) {
    for (const find of pan.sieveFinds) {
      if (find.taken || find.discarded) continue;
      const [x, y] = pan.toScreen(find.x, find.y);
      pan.canvas.fire('pointerdown', x, y);
      for (let i = 0; i < 40; i++) pan.canvas.fire('pointermove', x + (i % 2 ? 9 : -9), y);
      pan.canvas.fire('pointerup', x, y);
      if (!this.pick(() => pan.take(find))) return;
      pan.checkStones();
    }
  }

  /** Wast alle partijen die deze pan aankan. Geeft het aantal pannen. */
  washAll() {
    let pans = 0;
    const next = () => this.sluice.batches.find(({ status }) => status === 'ready' || PANS[this.state.pan].zones);
    for (let batch = next(); batch; batch = next()) {
      assert.ok(++pans < 100, 'er komt geen eind aan de partij');
      this.washPan(batch.id);
      if (this.reloads) this.reload();
      this.check();
    }
    return pans;
  }

  /** Wat er sinds het begin in de voorraad bij kwam, per soort. */
  gained() {
    const rows = asList(this.state.inv).map(({ type, count }) => [type, count - (this.startInv[type] ?? 0)]);
    return Object.fromEntries(rows.filter(([, count]) => count !== 0));
  }

  /** Elke vondst uit de emmer is op precies één plek: bij de goot, in de rugzak, in de pan, opgeraapt of verloren. */
  check() {
    const { sluice, session, past } = this;
    assertSluiceConserved(sluice);
    assert.deepEqual(this.gained(), sluice.ledger.claimed);
    assertConserved(inputOf(session), placesOf(session));
    assert.deepEqual(countByType([...past.taken, ...asList(session.taken.finds)]), sluice.ledger.taken); // hier sluiten de twee boekhoudingen op elkaar aan
    assertConserved([...past.input, ...inputOf(session)], {
      ...placesOf(session),
      concentrate: [...past.places, ...(session.concentrate?.finds ?? []), ...[this.gained(), this.uncollected(), sluice.ledger.lost].flatMap(asList)],
    });
  }
}

/** Voert `run` uit met nagemaakte timers en een vaste reeks toevalsgetallen in de pan. */
function seeded(seed, run) {
  const restore = seedRandom(seed);
  try { return run(); } finally { restore(); }
}

/** Een test met nagemaakte timers: `play(zaadje, opties)` begint een spel, en de pan volgt de toevalsgetallen van dat zaadje. */
const loop = (name, run) => test(name, (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  run((seed, options, play) => seeded(seed, () => {
    const game = new Game(t.mock.timers, options);
    play(game);
    return game;
  }));
});

// ---- de keten ----

loop('M03 van emmer tot voorraad klopt elke soort', (play) => {
  const total = { voorraad: 0, stof: 0, uitloop: 0, gemorst: 0, restant: 0, verloren: 0 };
  for (let seed = 1; seed <= 10; seed++) {
    const { state, sluice, session } = play(seed, {}, (game) => {
      game.playRound(seed, { sloppy: seed % 2 === 0 });
      assert.equal(game.sluice.batches.length, 1);
      game.check();
      game.washAll();
    });
    assert.deepEqual([sluice.batches, sluice.panLoad], [[], null]);
    const { tailings, spilled, residue } = placesOf(session);
    // per soort: wat er in de emmer zat = opgeraapt + de uitloop in + gemorst + blijven liggen + in de pan verloren
    const ends = [state.inv, sluice.ledger.lost].flatMap(asList);
    assert.deepEqual(countByType([...ends, ...tailings, ...spilled, ...residue]), countByType(inputOf(session)), `zaadje ${seed}`);
    total.voorraad += sum(state.inv);
    total.stof += state.inv.dust;
    total.uitloop += sum(countByType(tailings));
    total.gemorst += sum(countByType(spilled));
    total.restant += sum(countByType(residue));
    total.verloren += sum(sluice.ledger.lost);
  }
  for (const [place, count] of Object.entries(total)) assert.ok(count > 0, `${place} is nooit gebruikt`);
});

loop('M10 opslaan en herladen in elke fase verdubbelt niets', (play) => {
  for (const seed of [1, 2]) {
    const rounds = [false, true].map((reloads) => {
      let stored;
      const game = play(seed, { reloads }, (g) => {
        g.playRound(seed);
        stored = saveForm(g.sluice);
        g.washAll();
      });
      return { game, stored };
    });
    const [plain, reloaded] = rounds.map(({ game }) => game);
    assert.deepEqual(rounds[1].stored, rounds[0].stored); // tot en met de rugzak is er geen enkel verschil
    assert.deepEqual([...reloaded.seenStages].sort(), ['pan', 'ready', 'reveal', 'sieve', 'soak', 'stones']);
    // opgeraapt en verloren samen is precies wat er uit de goot kwam, en herladen levert van geen enkele soort meer op
    const accounted = ({ state, sluice }) => countByType([state.inv, sluice.ledger.lost].flatMap(asList));
    assert.deepEqual(accounted(reloaded), accounted(plain));
    assert.deepEqual(accounted(plain), plain.sluice.ledger.taken);
    for (const type of Object.keys(plain.sluice.ledger.taken)) {
      assert.ok((reloaded.state.inv[type] ?? 0) <= (plain.state.inv[type] ?? 0), `zaadje ${seed}: meer ${type} na herladen`);
    }
    assert.ok(sum(reloaded.sluice.ledger.lost) >= sum(plain.sluice.ledger.lost));
    // en geen pakketje is twee keer opgeraapt
    const ids = reloaded.picked.filter(({ type }) => type !== 'dust').map(({ id }) => id);
    assert.ok(ids.length > 0);
    assert.equal(new Set(ids).size, ids.length);
  }
});

loop('M10 wie na het herladen stopt, heeft precies zoveel minder als er terugging', (play) => {
  play(2, {}, (game) => {
    game.playRound(2);
    const { taken } = game.sluice.ledger;
    game.loadPan(game.sluice.batches[0].id);
    const [first, second] = game.sluice.panLoad.finds.filter(({ type }) => type !== 'dust');
    for (const { id, type } of [first, second]) game.pan.hooks.onCollect(type, 1, id);
    game.pan.hooks.onCollect('dust', 5, 'dust');
    game.reload();
    assert.deepEqual(game.state.inv, countByType([first, second, { type: 'dust', count: 5 }]));
    assert.deepEqual(countByType([game.state.inv, game.uncollected()].flatMap(asList)), taken);
    assert.deepEqual(game.sluice.ledger.lost, {});
  });
});

loop('M10 wat al weggespoeld was, komt met herladen of teruggeven niet terug', (play) => {
  const leave = {
    herladen: (game) => game.reload(),
    teruggeven: (game) => { assert.ok(returnPanLoad(game.sluice)); game.pan.abandon(); game.save(); },
  };
  for (const [name, go] of Object.entries(leave)) {
    play(2, {}, (game) => {
      game.playRound(2);
      const { taken } = game.sluice.ledger;
      game.loadPan(game.sluice.batches[0].id);
      const [first, second] = game.sluice.panLoad.finds.filter(({ type }) => type !== 'dust');
      game.pan.hooks.onCollect(first.type, 1, first.id);
      game.pan.hooks.onLost(second.id);
      game.pan.hooks.onDustLost(7);
      const lost = countByType([second, { type: 'dust', count: 7 }]);
      assert.deepEqual(game.sluice.ledger.lost, lost, name);
      go(game);
      assert.deepEqual(game.sluice.ledger.lost, lost, name);
      assert.ok(!game.sluice.batches[0].finds.some(({ id }) => id === second.id), name);
      assert.deepEqual(countByType([game.state.inv, game.uncollected(), lost].flatMap(asList)), taken, name);
      game.washAll();
      for (const [type, count] of Object.entries(lost)) assert.ok((game.state.inv[type] ?? 0) <= taken[type] - count, name);
    });
  }
});

loop('M11 dubbel tikken geeft één overdracht', (play) => {
  const [once, double] = [false, true].map((twice) => play(3, { twice }, (game) => {
    // een ronde die helemaal gewassen wordt
    game.playRound(3);
    game.washAll();
    assert.ok(game.state.inv.dust > 0);
    // een ronde waarvan de portie teruggaat, de partij wordt weggegooid en de goot wordt leeggekiept
    game.playRound(4, { sloppy: true });
    const [{ id }] = game.sluice.batches;
    game.loadPan(id);
    const find = game.sluice.panLoad.finds.find(({ type }) => type !== 'dust');
    game.repeat(() => game.pan.hooks.onCollect(find.type, 1, find.id));
    assert.equal(game.repeat(() => returnPanLoad(game.sluice)), true);
    game.pan.abandon();
    assert.ok(sum(game.repeat(() => dropBatch(game.sluice, id))) > 0);
    assert.ok(sum(game.repeat(() => discardSession(game.sluice))) > 0);
    assertSluiceConserved(game.sluice);
    assert.deepEqual(game.state.inv, game.sluice.ledger.claimed);
    game.save();
  }));
  assert.deepEqual(double.storage.get(KEY), once.storage.get(KEY));
  assert.deepEqual(double.picked, once.picked);
});

loop('M12 een oude spelstand houdt alles en reset wist alles', (play) => {
  const { sluice, tool, ...old } = {
    ...fresh(), kr: 4321, day: 9, pan: 'copper', pans: ['tin', 'copper', 'xp'], inv: { grain: 5, garnet: 2 },
    stats: { pans: 7, earned: 99, gold: 5 },
  };
  old.pets.dog = { ...old.pets.cat, name: 'Bosse' };
  play(1, { saved: JSON.stringify(old) }, (game) => {
    game.playRound(1);
    game.washAll();
    game.reload();
    const { state } = game;
    assert.deepEqual([state.kr, state.day, state.pans, state.stats.earned], [4321, 9, ['tin', 'copper', 'xp'], 99]);
    assert.deepEqual([state.pets.cat.name, state.pets.dog.name], [old.pets.cat.name, 'Bosse']);
    const { claimed } = game.sluice.ledger;
    assert.ok(claimed.grain > 0 && claimed.garnet > 0);
    assert.deepEqual(state.inv, countByType([old.inv, claimed].flatMap(asList)));
    assert.deepEqual([state.stats.pans, game.sluice.stats.rounds], [8, 1]);

    // opnieuw beginnen: de spelstand is weg en de bladzijde laadt opnieuw
    game.storage.delete(KEY);
    game.load(game.storage.get(KEY) ?? null);
    assert.deepEqual(game.state, fresh());
    assert.deepEqual(game.sluice, freshSluice());
  });
});

loop('M14 porties, stof en zeefvondsten in hele aantallen', (play) => {
  // te vlak en niet nagespoeld: dan zit er veel zand in het concentraat
  for (const { pans, large = false } of [{ pans: ['xp'] }, { pans: ['copper', 'xp'] }, { pans: ['xp'], large: true }]) {
    const game = play(2, { pan: pans[0], large }, (g) => {
      g.playRound(2, { way: { pitch: 2 }, flush: 0 });
      const [{ bulk, finds }] = g.sluice.batches;
      assert.ok(sum(bulk) > PAN_UNITS);
      assert.ok(finds.some(({ id, type }) => type === 'nugget' && g.tray.includes(id)));
      for (const pan of pans) {
        g.usePan(pan);
        assert.ok(g.washAll() > (pan === pans[0] ? 1 : 0));
        if (pan === 'copper') assert.deepEqual([g.sluice.batches[0].status, g.state.inv.dust], ['blacksand', undefined]);
      }
      assert.deepEqual(g.sluice.batches, []);
    });
    assert.equal(game.loads[0], large ? 1.5 * PAN_UNITS : PAN_UNITS); // de grote pan neemt meer mee
    const { inv } = game.state;
    assert.ok(inv.dust > 0);
    for (const [type, count] of Object.entries(inv)) {
      assert.ok(Object.hasOwn(FINDS, type), type);
      assert.ok(Number.isInteger(count) && count > 0, `${type}: ${count}`);
    }
    const nuggets = game.picked.filter(({ type }) => type === 'nugget');
    assert.equal(nuggets.length, inv.nugget);
    assert.ok(nuggets.some(({ id }) => game.tray.includes(id)));
    assert.ok(nuggets.every(({ stage }) => stage === 'stones'));
  }
});

/** Vervangt de emmer door een van een plek zonder goud. Stof zit er altijd in, op elke plek: dat gaat er hier ook uit. */
function withoutGold(session) {
  const { id, loc, seed, pans } = session.batch;
  const batch = createRawBatch({ id, loc, seed, pans }, { finds: [3, 4], table: { quartz: 3, garnet: 2, fossil: 1 } });
  batch.finds = batch.finds.filter(({ type }) => type !== 'dust');
  session.batch = { ...batch, full: { ...batch.bulk } };
  session.input = countByType(batch.finds);
}

loop('M02 een emmer zonder goud geeft nergens goud', (play) => {
  for (const pans of [['xp'], ['copper', 'xp']]) {
    for (let seed = 1; seed <= 3; seed++) {
      const { state, sluice, picked } = play(seed, { pan: pans[0] }, (game) => {
        game.playRound(seed, { refill: withoutGold });
        for (const pan of pans) {
          game.usePan(pan);
          assert.ok(game.washAll() > 0);
        }
      });
      assert.deepEqual(sluice.batches, []);
      assert.ok(picked.length > 0);
      for (const counts of [state.inv, sluice.ledger.taken, sluice.ledger.lost]) assert.deepEqual(Object.keys(counts).filter(isGold), []);
      assert.equal(state.stats.gold, 0);
    }
  }
});
