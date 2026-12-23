# Sluicebox B — inbouw in het spel: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sluice box from Plan A becomes buyable, selectable and fully playable in the existing game with a simple 2D view, and its concentrate is panned in the existing gold pan without any invented finds.

**Architecture:** All game rules that move valuable material live in pure modules under `src/sluice/` (`store.js` for the save and the transfers, `runner.js` for fixed-step time, `observe.js` for meters and hints) and in a pure `src/savegame.js`; they are tested with `node --test`. `src/main.js` only wires them to the existing screens. `src/pan.js` gets one new entry point, `loadConcentrate`, that fills the pan from a fixed list and never runs the raw-scoop branch. The 2D view reads the session and the flow field and never changes them.

**Tech Stack:** Vite 6, vanilla JS ES modules, Canvas 2D, `node:test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-sluicebox-specificatie.md`, amended by `docs/superpowers/specs/2026-12-22-sluicebox-besluiten.md` (the decisions file wins where they differ). Plan A: `docs/superpowers/plans/2026-12-22-sluicebox-A-rekenmodel.md`.

## Global Constraints

- Work only in `C:\Users\Detect\Projects\lilla-guldbacken`, branch `LillaGuldbacken_sluicebox`. Verify with `git branch --show-current` before the first edit. Never push, never touch the branches `LillaGuldbacken_3d` or `LillaGuldbacken_2d`.
- The save key stays `lilla-guldbacken-v1`. No second wallet or inventory: finds enter `state.inv` only through the pan's `onCollect` hook.
- No price or balance change to existing equipment. The sluice box costs the sum of all `PANS` prices, computed, never typed as a number.
- Regular panning must behave exactly as before: `Pan.scoop()` and everything it calls keep their behaviour.
- In concentrate mode the pan creates nothing: no random find, no fallback grain, no pan bonus, no lamp or dog extra, no generated dust pool, no dust multiplier, no dust halving, no silent loss below 2 dust.
- Find ids are unique within one session only; a batch or pan load always comes from one session. Transaction ids must be unique across all command types: a repeated id returns no events, so the concentrate that `takeConcentrate` hands over is delivered once and must be stored in that same state change.
- Every find parcel has one stable id and is in exactly one place. Every transfer is one synchronous state change followed by one save, and is safe to repeat.
- Pure modules (`src/sluice/store.js`, `runner.js`, `observe.js`, `sites.js`, `src/savegame.js`) use no `Math.random`, `Date`, `performance`, DOM or `localStorage`. Seeds and ids come in from the caller.
- All visible text goes through `t()` with keys in `nl`, `sv` and `en` in `src/i18n.js`. No hardcoded Dutch in markup. The tool is called "Goudwasgoot" (nl), "Vaskränna" (sv), "Sluice box" (en).
- Never show the gold in a raw bucket, in the box or in a concentrate before it is recovered. No recovery percentage anywhere outside the dev-only debug panel.
- Touch targets at least 44 CSS px. Every drag or tilt has a button alternative. No sensor is required.
- Comments and commit messages in Dutch, in the style of the existing commits. Tests: `npm test` must pass in full before every commit; `npm run build` must pass at the end of every task that touches `src/main.js`, `src/pan.js` or `src/style.css`.
- Commits end with the attribution lines the dispatcher gives.

## Review Focus

1. **Reload in the middle of a concentrate pan.** The uncollected finds and dust must be back in the batch exactly once; collected ones must not come back. (Task 2, Task 3 tests.)
2. **Double tap on "In de goudpan" or on a find.** One portion leaves the batch; one credit per parcel id. (Task 2 tests.)
3. **An old save without `sluice`, and a save whose `sluice` is damaged.** Money, pans, pets and statistics survive; a damaged session is dropped with a visible message, never a crash on start. (Task 1 tests.)
4. **A non-XP pan with a portion that holds dust.** The dust stays in the black sand that returns to the batch; nothing is destroyed and nothing is shown. (Task 2 tests.)
5. **Storage full or blocked.** The player sees it once; the game keeps running; nothing claims to be saved. (Task 4 tests on `writeSave`.)

---

## File structure

| File | Responsibility |
|---|---|
| `src/sluice/store.js` (new) | The `state.sluice` object: fresh, normalise, save form, concentrate batches, pan load, claims, discard, ledger. Pure. |
| `src/savegame.js` (new) | `readSave(text)`, `writeSave(storage, key, state)`: the merge with `fresh()`, repairs, error reporting. Pure except the storage object passed in. |
| `src/sluice/sites.js` (new) | Three work spots per location. Data only. |
| `src/sluice/runner.js` (new) | Fixed-step time with bounded catch-up. Pure. |
| `src/sluice/observe.js` (new) | Meters (water flow, bed load, bucket left) and hint keys from session and flow field. Pure. |
| `src/sluice/view2d.js` (new) | Canvas drawing of the channel, water and sediment. Reads only. |
| `src/sluice/ui.js` (new) | The sluice controls per phase, input, lifecycle. Calls `apply` and the store. |
| `src/pan.js` | `loadConcentrate(load)`, `abandon()`, fixed mode in `startDust`. |
| `src/main.js` | Save through `savegame.js`, shop row, tool choice, backpack list, travel guard, `advanceTime`, mounting the sluice UI. |
| `src/data.js` | `sluicePrice()`. |
| `src/sluice/config.js` | `SLUICE.time`, `SLUICE.hints`. |
| `src/sluice/session.js` | `tick` also returns the last flow field; `peekFlow(session)`. |
| `src/i18n.js`, `src/help.js`, `LEESMIJ.md`, `src/style.css` | Texts, help section, styles. |
| `tests/sluice-store.test.js`, `tests/savegame.test.js`, `tests/sluice-runner.test.js`, `tests/sluice-observe.test.js`, `tests/pan-concentrate.test.js`, `tests/sluice-loop.test.js`, `tests/helpers/fake-canvas.js` (new) | Tests. |

---

### Task 1: The sluice in the save game

**Files:**
- Create: `src/sluice/store.js`, `src/savegame.js`, `tests/sluice-store.test.js`, `tests/savegame.test.js`
- Modify: `src/main.js` (`fresh`, `load`, `save`, reset), `src/i18n.js`

**Interfaces:**
- Consumes: `serialize(session)`, `restore(data)` from `src/sluice/session.js` (restore returns `null` on bad data); `LOCATIONS`, `FINDS`, `PANS` from `src/data.js`.
- Produces, in `src/sluice/store.js`:
  - `SLUICE_VERSION = 1`
  - `freshSluice()` → `{ version: 1, owned: false, session: null, batches: [], panLoad: null, seq: 0, introSeen: false, ledger: { taken: {}, claimed: {}, lost: {} }, stats: { rounds: 0, rawPans: 0, concentratePans: 0 } }`. `session` is the live session object at run time.
  - `normalizeSluice(raw)` → `{ sluice, problems }` with `problems` a list of `'session' | 'batch' | 'panLoad' | 'shape'`. Never throws.
  - `saveForm(sluice)` → a JSON-safe copy with `session: serialize(session)` or `null`.
  - `nextId(sluice, prefix)` → `` `${prefix}-${++sluice.seq}` ``.
- Produces, in `src/savegame.js`:
  - `readSave(text, fresh)` → `{ state, problems }`; `text` may be `null`. `problems` may hold `'unreadable'` plus the store's problems.
  - `writeSave(storage, key, state)` → `{ ok: true }` or `{ ok: false, error }`. Never throws.
  - `state.tool` is `'pan'` or `'sluice'`; `'sluice'` only when `state.sluice.owned`.

Rules for `normalizeSluice`: a missing or non-object value gives `freshSluice()` without a problem (old save). A wrong `version` or broken shape gives a fresh object with `'shape'`, keeping `owned` when it is a boolean. A session that `restore` rejects becomes `null` with `'session'`. A batch is kept only when its `id` is a string, its `loc` is a key of `LOCATIONS`, every bulk value is a non-negative integer and every find has an integer `id`, a `type` that is a key of `FINDS` and an integer `count` of at least 1; a bad batch is dropped with `'batch'`. A stored `panLoad` is never resumed: its unclaimed content goes back to its batch through `returnPanLoad` (Task 2; until Task 2 exists, drop it with `'panLoad'`). `seq` is repaired to at least the highest number used in any id.

Rules for `readSave`: move the existing merge from `load()` in `src/main.js` here unchanged (shallow merge with `fresh()`, nested merge of `stats`, repair of `loc` and `pan`, lamp fuel and `xpsieve` backfills, `ensurePets`), then `state.sluice = normalizeSluice(saved.sluice).sluice` and repair `state.tool`. Unparseable text gives `fresh()` with `'unreadable'`.

In `src/main.js`: `load()` calls `readSave`; when `'unreadable'` is reported and the stored text was not empty, the raw text is copied to the key `lilla-guldbacken-v1-kapot` before anything is written, and a toast `toast.saveUnreadable` is shown after start. Other problems show `toast.sluiceRepaired` once. `save()` calls `writeSave` with `{ ...state, sluice: saveForm(state.sluice) }`; the first failure shows `toast.saveFailed` and sets a module flag `storageBroken` that Task 4 shows in the backpack; later failures are silent. The existing `resetting` guard stays; reset also removes the `-kapot` key.

- [ ] **Step 1: Write the failing tests** in `tests/sluice-store.test.js` and `tests/savegame.test.js`:
  - `een oude spelstand zonder goot krijgt een lege goot en houdt al het andere`: `readSave(JSON.stringify({ kr: 4321, pans: ['tin','copper'], pan: 'copper', stats: { pans: 7, earned: 99, gold: 3 }, inv: { grain: 5 } }), fresh)` → no problems, `kr === 4321`, `pan === 'copper'`, `stats.gold === 3`, `inv.grain === 5`, `sluice` deep-equals `freshSluice()`, `tool === 'pan'`.
  - `onleesbare tekst geeft een nieuw spel en meldt het`: `readSave('{kapot', fresh)` → `problems` includes `'unreadable'`.
  - `geen spelstand is geen probleem`: `readSave(null, fresh)` → `problems` is empty.
  - `een lopende sessie komt precies terug`: build a session with the Plan A API up to mid-feeding (place, confirm, collect, wet, classify, startFeeding, scoop, pour, 300 ticks), `saveForm`, `JSON.parse(JSON.stringify(...))`, `normalizeSluice` → `serialize(result.session)` deep-equals `serialize(original)`.
  - `een beschadigde sessie valt weg met een melding en de rest blijft`: same save with `session.phase = 'vliegen'` → `sluice.session === null`, `problems` deep-equals `['session']`, `owned` and `batches` unchanged.
  - `een partij met een onbekende vondst valt weg`: a batch with find type `'diamant'` → dropped, `'batch'` reported, the other batch kept.
  - `de goot als gereedschap kan alleen als je hem hebt`: `tool: 'sluice'` with `owned: false` → `'pan'`.
  - `normalizeSluice gooit nooit`: for each of `null`, `7`, `'x'`, `[]`, `{ version: 9 }`, `{ batches: 'nee' }`, `{ ledger: null }` → returns an object whose `sluice.version === 1`.
  - `writeSave meldt een volle opslag`: a storage whose `setItem` throws → `{ ok: false }` with the error; a working one → `{ ok: true }` and the stored text parses back.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/sluice-store.test.js tests/savegame.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `src/sluice/store.js` and `src/savegame.js` as specified, then switch `load()`/`save()`/reset in `src/main.js` and add the three toast keys in nl, sv and en.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass.
- [ ] **Step 5: Check in the browser** (dev server on port 5199): the game starts with an existing save, money and pans intact; put `{kapot` in the save key and reload: a new game starts, the toast shows, the `-kapot` key holds the old text.
- [ ] **Step 6: Commit.**

---

### Task 2: Concentrate, pan load and the ledger

**Files:**
- Modify: `src/sluice/store.js`, `tests/sluice-store.test.js`

**Interfaces:**
- Consumes: `apply`, `placesOf` from `session.js`; `takePortion(concentrate, capacity, { id })` → `{ portion: { id, bulk, finds }, rest }` from `cleanup.js`; `countByType`, `addCounts` from `ledger.js`; `PAN_UNITS` from `config.js`.
- Produces, all mutating `sluice` in place:
  - `storeConcentrate(sluice)` → the stored batch, or `null` when the session is not `concentrateReady`. Applies `takeConcentrate` with a fresh tx, pushes `{ id, loc, sessionId, bulk, finds, status: 'ready' }` onto `batches`, adds the finds to `ledger.taken`, raises `stats.rounds`. A concentrate with no sand and no finds is taken from the session but not stored: the function then returns `{ empty: true }` so the screen can say so.
  - `startPanLoad(sluice, batchId, { capacity, zones })` → `{ ok: true, load }` or `{ ok: false, reason }` with reason `'busy' | 'unknown' | 'blacksand'`. `capacity` in grains (`PAN_UNITS`, or 1.5 times that for a large pan, rounded).
  - `claimFind(sluice, findId)` → `{ type, count }` or `null`.
  - `claimDust(sluice, n)` → the number of dust units granted (0 to n).
  - `finishPanLoad(sluice)` → `{ lost }` with counts per type.
  - `returnPanLoad(sluice)` → `true` when something was returned.
  - `dropBatch(sluice, batchId)` → counts per type moved to `ledger.lost`.
  - `holdsFinds(sluice)` → `true` when the session holds any find in bucket, scoop, transit, pockets, rejects, catch bucket, concentrate or on the parts.
  - `discardSession(sluice)` → counts per type moved to `ledger.lost`; `session` becomes `null`.
  - `assertSluiceConserved(sluice)` → throws unless, per find type, `ledger.taken === batches + panLoad + ledger.claimed + ledger.lost` (counting `count` units).

Rules. `panLoad` is `{ id, batchId, loc, sessionId, zones, bulk, finds }`; `finds` holds only what is still unclaimed. **XP pan (`zones` true):** the portion from `takePortion` goes into the load as it is, dust included. **Other pans:** refused with `'blacksand'` when the batch status is `'blacksand'`; otherwise every dust parcel of the portion is put back into the batch before the load is stored. `claimDust` walks the load's dust parcels in id order, lowering counts and removing emptied parcels. `finishPanLoad`: with `zones`, everything left in the load goes to `ledger.lost`. Without `zones`, the non-dust finds left go to `ledger.lost` and the load's `heavy` bulk goes into the batch's own compartment for washed black sand, `batch.blacksand` (grains), never back into `bulk`; the batch is marked `washed`. A batch whose `bulk` is all zero and that has no find other than dust has status `'blacksand'`, and a batch a regular pan has touched is kept, also with zero grains and no dust (the game must not reveal whether there is any). The XP pan on a `'blacksand'` batch takes up to `capacity` grains from that compartment with the dust in proportion (the last portion carries all of it); when nothing is left the batch is removed. A batch only the XP pan ever touched is removed as soon as it holds no bulk and no finds. `returnPanLoad` puts all unclaimed finds and all bulk back into the batch, recreating the batch from the load's `batchId`, `loc` and `sessionId` when it was removed. `finishPanLoad` raises `stats.concentratePans`. A batch emptied by `takePortion` (`rest.status === 'empty'`) leaves `batches` at once.

Repair, added to `normalizeSluice` in this task. A batch is also dropped (with `'batch'`) when its id repeats an earlier batch's id, when two of its finds share an id, or when its status is neither `'ready'` nor `'blacksand'`. After every repair the ledger is balanced again, so that a repaired save never makes `assertSluiceConserved` throw: per find type, what is missing against `ledger.taken` is booked in `ledger.lost`; where the stored ledger is itself too small (more is present than `taken` says), `taken` is raised. Ledger values that are not non-negative integers count as 0.

- [ ] **Step 1: Write the failing tests** in `tests/sluice-store.test.js`. A helper `playRound(sluice, seed)` plays a whole good round with the Plan A API (as `tools/sluice-report.mjs` does for "goed afgesteld") and ends in `concentrateReady`.
  - `na een reparatie klopt de boekhouding weer`: a save with two batches of which one has an unknown find type → after `normalizeSluice` the bad batch is gone, its countable finds are in `ledger.lost`, and `assertSluiceConserved` passes; a save whose `ledger.taken` is `{}` while a batch holds 5 grains → `taken.grain === 5` afterwards and it passes; `ledger: { taken: { grain: -3, dust: 'x' } }` → treated as 0.
  - `dubbele nummers en een onbekende status vallen weg`: two batches with the same id → the first stays; a batch with two finds of id 7 → dropped; a batch with status `'vol'` → dropped; each reports `'batch'`.
  - `een leeg concentraat komt niet in de rugzak`: a round in which nothing was rinsed → `storeConcentrate` returns `{ empty: true }`, `batches` is empty, the session is `idle`.
  - `het concentraat komt één keer in de rugzak`: `storeConcentrate` twice → one batch, the second call returns `null`, `assertSluiceConserved` passes.
  - `een portie verlaat de partij één keer`: `startPanLoad` twice → second is `{ ok: false, reason: 'busy' }`; batch plus load hold exactly what the batch held.
  - `een vondst telt één keer`: `claimFind` with the same id twice → second is `null`; an id that is not in the load → `null`.
  - `stof wordt per eenheid verdeeld`: a load with dust parcels of 10 and 10: `claimDust(13)` → 13, parcels left hold 7; `claimDust(99)` → 7; `claimDust(1)` → 0.
  - `aan het eind is alles opgeraapt of verloren`: claim half the finds, `finishPanLoad` → `lost` equals the other half; `panLoad === null`; conserved.
  - `een gewone pan laat het stof in het zwarte zand`: `startPanLoad` with `zones: false` → the load holds no dust; after `finishPanLoad` the batch still holds every dust unit and, once all portions are done, has status `'blacksand'`; a further `startPanLoad` with `zones: false` → `'blacksand'`; with `zones: true` → ok and the dust is in the load.
  - `zwart zand zonder stof blijft ook bewaard`: a concentrate without dust, panned empty with `zones: false` → one batch with status `'blacksand'` remains.
  - `herladen midden in een pan geeft het ongeraapte terug`: claim three finds, `saveForm` → JSON → `normalizeSluice` → `panLoad === null`, the batch holds everything except the three claimed, conserved, `problems` is empty.
  - `teruggeven maakt een verdwenen partij opnieuw`: a batch that fits in one portion, `startPanLoad`, `returnPanLoad` → the batch is back with the same id and content.
  - `weggooien wordt geboekt`: `dropBatch` and `discardSession` → the counts are in `ledger.lost`, conserved, `holdsFinds` is `false`.
  - `drie rondes met van alles door elkaar blijven kloppen`: three seeds; rounds, portions with both pan kinds, a reload, a drop → `assertSluiceConserved` passes after every step.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/sluice-store.test.js`. Expected: FAIL, functions not exported.
- [ ] **Step 3: Implement** the functions; make `normalizeSluice` call `returnPanLoad` for a stored load.
- [ ] **Step 4: Run all tests.** Run: `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 3: A pan filled with concentrate

**Files:**
- Create: `tests/helpers/fake-canvas.js`, `tests/pan-concentrate.test.js`
- Modify: `src/pan.js`

**Interfaces:**
- Consumes: the existing `Pan` class (`src/pan.js`), its hooks and `getOptions()`.
- Produces:
  - `pan.loadConcentrate({ finds, bulk })` → `true` when the pan was empty and is now loaded, else `false`. `finds` is `[{ id, type, count }]`; `bulk` is `{ light, heavy, gravel, clay }` in grains.
  - `pan.fixed` → `true` from `loadConcentrate` until the pan is empty again.
  - `pan.abandon()` → empties the pan at once, without calling `onDone`, `onCollect` or `onWashedOut`.
  - In fixed mode every collect calls `hooks.onCollect(type, n, src)`: `src` is the parcel id for a find and `'dust'` for dust. `hooks.onDone` gets `fixed: true` added to its argument.
  - `tests/helpers/fake-canvas.js`: `installFakeDom()` gives the globals the `Pan` constructor and `src/audio.js` need (a canvas whose 2D context accepts every call, `ResizeObserver`, timers left real), and `seedRandom(seed)` replaces `Math.random` with a seeded generator and returns a restore function.

Rules for `loadConcentrate`: it shares the set-up of `scoop()` (pan size, zones, grains, water, stage change) but never runs the find rolls, the fallback grain, the lamp, dog or dust-pool lines. Extract the shared set-up into a helper so `scoop()` keeps its exact behaviour and its exact order of `Math.random` calls. Each parcel that is not dust becomes one find through `makeFind(type)` with `src` set to the parcel id; parcels of type `nugget`, `fossil` and `meteorite` go to `sieveFinds` as in `scoop()`. The dust parcels become the dust pool: `this.dust = { pool: P, loose: P, held: 0 }` with `P` the summed count, only when the pan has zones; a pan without zones must never be given dust (Task 2 guarantees it; `loadConcentrate` ignores dust then). Sand and black sand on screen follow `bulk` (a concentrate shows clearly more black sand than a raw scoop); stones, clay lumps and roots appear only when `bulk.gravel` or `bulk.clay` is above zero, and no find is hidden in a lump. Every stage must be passable with nothing in it. An empty load (no finds and no sand) is legal: Task 2 hands one out when a regular pan is used on a batch that holds only dust. The pan then goes straight to its end: `onDone` fires once with `fixed: true` and `empty: true`, and `onWashedOut` is not called (nothing was washed away). `panLight` is still set, so a lamp lights what is there. In `startDust()` in fixed mode: `n = Math.min(P, Math.round(held))`, no order factor, no lamp factor, and `n >= 1` is enough to show the dust line; when the load had dust and `n` is 0, `hooks.onDustMissed(P)` is called once. In fixed mode the pan never calls `onWashedOut`: every ending calls `onDone` once with `{ fixed: true, empty, washedOut, collected, lost, large, zones }`, and `pan.fixed` stays true until `onDone` has returned. In a pan with zones a fixed load always shows at least 40% of a raw scoop's light sand on screen, with or without dust, so the pan is not ready to lift before the player has had the chance to catch the dust and the amount of sand reveals nothing.

- [ ] **Step 1: Write the failing tests** in `tests/pan-concentrate.test.js`, with a helper that builds a `Pan` on the fake canvas, records every hook call and can drive it to `reveal` by setting the stage fields the way the existing game does (read `liftPan` and `checkDone`).
  - `een geladen pan bevat precies de opgegeven vondsten`: load 3 grains, 2 flakes, 1 picker, 1 garnet → `pan.finds` holds those seven types and ids, nothing else; repeated for 50 seeds.
  - `een lege lading eindigt meteen en netjes`: `loadConcentrate({ finds: [], bulk: { light: 0, heavy: 0, gravel: 0, clay: 0 } })` → `true`; after the pan's own timers `onDone` was called exactly once with `fixed: true` and `empty: true`, `onWashedOut` and `onCollect` never, and the stage is `empty`.
  - `een leeg concentraat geeft een pan zonder goud`: `loadConcentrate({ finds: [], bulk: { light: 200, heavy: 300, gravel: 0, clay: 0 } })` → no finds, `dust` is `null` or has `pool === 0`; 50 seeds.
  - `lamp en hond voegen niets toe`: options with `light: 'uvlamp'`, `night: 1`, `dogFind: 1` → still exactly the loaded finds, `onDogFind` never called; 50 seeds.
  - `het stof komt uit de partij`: XP pan, load with dust parcels 12 and 8 → `dust.pool === 20`; with `held` set to 14.9 and a wrong zone order and a head lamp, `startDust()` → `dustPend.n === 15`; 14.4 → 14; never above the pool.
  - `één stofje telt ook`: `held = 1.2` → `dustPend.n === 1`.
  - `een pan zonder zones krijgt geen stof`: copper pan, load with dust → `pan.dust === null`.
  - `oprapen meldt het nummer van het pakketje`: take a find → `onCollect` called once with `(type, 1, id)`; collect dust → `('dust', n, 'dust')`.
  - `loslaten roept niets aan`: `abandon()` → stage `empty`, no hook called, `fixed === false`.
  - `laden kan alleen in een lege pan`: `scoop()` then `loadConcentrate(...)` → `false`, the pan content unchanged.
  - `gewoon scheppen is niet veranderd`: for seeds 1 to 30 and each pan in `PANS`, with and without a lamp at night and with `dogFind: 1`: the list of find types after `scoop()` equals a snapshot recorded from the code before this task. Record the snapshot first, in this step, by running the helper against the unchanged `src/pan.js` and writing the result into the test file as a literal.
- [ ] **Step 2: Run them.** Run: `node --test tests/pan-concentrate.test.js`. Expected: the snapshot test passes (it describes today's code); every other test fails because `loadConcentrate` does not exist.
- [ ] **Step 3: Implement** `loadConcentrate`, `abandon`, the `fixed` flag, the fixed branch of `startDust` and the `src` argument.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass, the snapshot test included.
- [ ] **Step 5: Commit.**

---

### Task 4: Shop, tool choice, backpack and travel

**Files:**
- Modify: `src/data.js`, `src/main.js`, `src/i18n.js`, `src/style.css`, `src/sluice/config.js`
- Create: `tests/sluice-shop.test.js`

**Interfaces:**
- Consumes: everything Tasks 1 to 3 produce.
- Produces:
  - `sluicePrice()` in `src/data.js` → the sum of `price` over `PANS`.
  - `SLUICE.time = { setup: 0.03, bucket: 0.03, feedPerPan: 0.01, cleanup: 0.04 }` in `config.js` (parts of a day; a round of six pans costs 0.16 plus the concentrate pans).
  - In `src/main.js`: `advanceTime(dt)` (the clamp and the evening and late toasts, moved out of `onDone`, which now calls it), `setTool(tool)`, `panConcentrate(batchId)`.

Behaviour.
- **Shop:** one row in the ironmonger tab under the pans: name, one line of description that says the scoop and the catch bucket come with it, the price, a buy button disabled when unaffordable. Buying uses the existing `pay()`, sets `state.sluice.owned`, saves, toasts. Once owned the row shows "in je bezit". The box does not appear in the loppis lists.
- **Backpack:** when the box is owned, a block "Gereedschap bij de beek" with two buttons, pan and sluice box, the active one marked. Below it a block "Concentraat" that lists each batch with the place it came from and its size in whole pans (the unwashed sand, or for black sand the washed grains, divided by `PAN_UNITS` and rounded up, and never less than 1: a concentrate can hold finds and no sand at all), without any content; a batch with status `'blacksand'` is listed as black sand with the line that only the XP pan can still get fine gold out of it. Each batch has "In de goudpan" and "Weggooien" (the second asks for confirmation in the existing modal). The batch that is in the pan right now shows neither button but the line that it is in the pan (`dropBatch` refuses it with `null`). `onDone` with `empty: true` toasts that there was nothing in it for this pan. When `storageBroken` is set, the backpack shows one line that progress is not being saved.
- **`panConcentrate(batchId)`:** refuses with a toast when the pan is not empty; calls `startPanLoad` with the capacity and zones of `state.pan`; a `'blacksand'` refusal toasts the XP-pan line; on success calls `pan.loadConcentrate(load)`, and when that returns `false` calls `returnPanLoad`; then sets `state.tool = 'pan'`, saves and shows the stream.
- **Messages from a concentrate pan:** `onDustMissed` toasts that the fine gold washed away; `onDone` with `fixed: true`, `washedOut: true` and `collected: 0` toasts that nothing was left in this pan; `abandon()` calls no hook, so the caller redraws the controls itself.
- **Collecting:** `onCollect(type, n, src)`: when `pan.fixed`, first `claimFind(state.sluice, src)` or `claimDust(state.sluice, n)`; a `null` or `0` answer means nothing is credited; otherwise the existing code runs with the granted amount. **Ending:** `onDone` with `fixed: true` calls `finishPanLoad` before the existing lines (pan count, lamp, time, loppis visit all stay, once).
- **Travel:** `travel(k)` and the ticket purchase first check, before any payment: an active pan load is returned (`returnPanLoad`, `pan.abandon()`); when `holdsFinds(state.sluice)` a modal offers "Naar de goot" (shows the stream with the sluice active), "Terug", and "Leegkiepen en inpakken", which asks once more and then calls `discardSession`. A session without finds is set to `null` silently: the box is packed and comes along. A stored concentrate travels with the player.
- **Reset** clears everything, as today.

- [ ] **Step 1: Write the failing test** `tests/sluice-shop.test.js`: `de goot kost evenveel als alle pannen samen` → `sluicePrice() === Object.values(PANS).reduce((s, p) => s + p.price, 0)` and, as a guard against an accidental change, `=== 8250` with today's prices; `de tijd van een ronde staat in de instellingen` → the four `SLUICE.time` values are positive and sum to less than 0.2.
- [ ] **Step 2: Run it and see it fail.** Run: `node --test tests/sluice-shop.test.js`. Expected: FAIL, `sluicePrice` is not exported.
- [ ] **Step 3: Implement** the data, the wiring in `src/main.js`, the texts in three languages and the styles.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass.
- [ ] **Step 5: Check in the browser** with `#testgeld=20000`, at 390 by 844: buy the box; the price reads 8 250 kr and the money drops by that; the backpack shows the tool buttons; with a concentrate batch planted through `window.__game.state.sluice` (dev only) "In de goudpan" loads the pan, the finds can be picked up and arrive in the inventory once, a reload mid-pan puts the rest back in the batch; travel with a filled session shows the modal. Switch the language to Swedish and English: no key names on screen. Save a screenshot of the shop row and of the backpack in the scratchpad and name the paths in the report.
- [ ] **Step 6: Commit.**

---

### Task 5: Work spots, time, meters and hints

**Files:**
- Create: `src/sluice/sites.js`, `src/sluice/runner.js`, `src/sluice/observe.js`, `tests/sluice-runner.test.js`, `tests/sluice-observe.test.js`
- Modify: `src/sluice/session.js`, `src/sluice/sediment.js` (one export), `src/sluice/config.js`

**Interfaces:**
- Consumes: `tick`, `apply`, `createSession` from `session.js`; `computeFlow` from `flow.js`; `bedState` from `sediment.js`; the scenario set-ups of `tools/sluice-report.mjs`.
- Produces:
  - `SITES` in `sites.js`: for every key of `LOCATIONS` exactly three spots `{ id: 'ondiep' | 'midden' | 'diep', depth, speed, drop }` inside the session's `SITE` ranges; `siteOf(loc, id)`.
  - `tick(session, steps)` in `session.js` returns its summary with `field` added (the flow field of the last step, `null` when no step ran); `peekFlow(session)` → a flow field for the current set-up that leaves the session unchanged (`computeFlow` with `dt = 0` returns the field without advancing the flow); `canApply(session, command)` → `{ ok, reason }`, a dry run of `apply` on a copy (`restore(serialize(session))`), so the screen can offer a button only when its command would be accepted, without repeating the session's rules. `SITES` also records for every spot one set-up on the 5 mm grid that works well there: `good: { zUp, zDown }`.
  - `mobility(type, uStarPocket)` exported from `sediment.js` → the ratio θ/θc that `releaseRate` already computes.
  - `makeRunner()` in `runner.js` → `{ advance(session, seconds) → { steps, field, summary } }`. It keeps the unspent time, runs whole ticks of `SLUICE.TICK`, at most `SLUICE.runner.maxSteps = 8` per call, and throws away time beyond `SLUICE.runner.maxCatchUp = 0.25` seconds.
  - `observe(session, field)` in `observe.js` → `{ flow, load, bucket, level, hint }`: `flow`, `load` and `bucket` from 0 to 1, `level` the roll in degrees, `hint` one of `null | 'dry' | 'packing' | 'blowing' | 'tilted' | 'outlet' | 'clearing' | 'lift'`. Thresholds live in `SLUICE.hints`.

Rules. `flow` is the discharge `field.Q` against `SLUICE.hints.flowFull`. `load` is the mean pocket fill. `bucket` is what is left of the raw bucket. Hint priority: `'lift'` in the lifting phase; `'dry'` when `field.dry`; `'outlet'` when the outlet block is above `hints.outlet`; `'tilted'` when the roll is beyond `hints.roll` degrees; `'packing'` when `load` is above `hints.packing`; `'blowing'` when the median over the pockets of `mobility('dust', uStarPocket)` is above `hints.blowing`; `'clearing'` in the rinsing phase while material moves; otherwise `null`. Choose the three spots per place so that the shallow fast one tends to too much energy and the deep slow one to too little; the differences must be visible in `observe`. The stream's speed matters a great deal: heights that keep 93% of the dust at 0.6 m/s keep a quarter of it at 1.2 m/s, and at 0.3 m/s the pockets choke. Every spot therefore needs its own good set-up, reachable with the 5 mm buttons and no deeper than the stream is (the session refuses a height below the bed). Find each with the report tool's method (whole rounds over seeds) and record it in `SITES`.

- [ ] **Step 1: Write the failing tests.**
  - `tests/sluice-runner.test.js`: `de uitkomst hangt niet af van de beeldsnelheid`: the same session and commands advanced over 20 seconds in slices of 1/60, 1/30 and 1/11 second → equal `serialize(session)`; `na lang wegblijven haalt de goot niets in`: `advance(session, 30)` → at most 8 steps, and a following `advance(session, 1/30)` → 1 step; `zonder tijd gebeurt er niets`: `advance(session, 0)` → 0 steps.
  - `tests/sluice-observe.test.js`, with the report's set-ups and 60 seconds of feeding: `goed afgesteld geeft geen waarschuwing` → `hint === null`; `te weinig water` → `'dry'` or `'packing'`; `te vlak` → `'packing'`; `te steil` and `te veel water` → `'blowing'`; `scheef` → `'tilted'`; `uitloop verstopt` → `'outlet'`; `alle meters blijven tussen 0 en 1` for every scenario; `peekFlow verandert de sessie niet` → `serialize` equal before and after; `elke plek heeft drie werkplekken die de sessie aanneemt` → for every location and spot `apply(session, { type: 'place', site })` is ok; `op elke werkplek is een goede afstelling te vinden` → for every spot, a whole sieved 6-pan round at its recorded `good` heights, over 3 seeds, keeps at least 75% of the dust and 97% of the coarse gold, and both heights are multiples of 5 mm and not below the bed; `canApply verandert niets en zegt hetzelfde als apply` → for every command type in three phases, `canApply` leaves `serialize(session)` unchanged and its `ok` equals that of `apply` on a copy.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/sluice-runner.test.js tests/sluice-observe.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Tune only `SLUICE.hints` to make the hint tests pass; do not change the numbers Plan A tuned.
- [ ] **Step 4: Run all tests.** Run: `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 6: The sluice at the stream: controls and lifecycle

**Files:**
- Create: `src/sluice/ui.js`, `src/sluice/view2d.js` (a first schematic drawing; Task 7 makes it good)
- Modify: `src/main.js`, `src/i18n.js`, `src/style.css`, `src/sluice/store.js`, `src/sluice/observe.js`, `src/sluice/session.js` (`canApply` fallback), `src/pan.js` (one export), `tests/sluice-store.test.js`, `tests/sluice-observe.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 5; the command table in `src/sluice/session.js` (the authority for command names and parameters); `COMPONENTS`, `SIDES` from `cleanup.js`.
- Produces:
  - `mountSluice({ root, controls, getState, save, toast, modal, t, advanceTime, useLamp, onLeave })` in `ui.js` → `{ start(), stop(), render(), dispose() }`.
  - `createView2d(canvas)` in `view2d.js` → `{ draw(session, field, look, dt), resize(), dispose() }`; `look` carries what only the screen knows (pour position, lift tilt).

Behaviour.
- **Mount:** a sibling of `.pan-wrap` in `#s-beek` holds the sluice canvas. With `state.tool === 'sluice'` the pan canvas, its 3D canvas and the water button are hidden and the pan loop is stopped; with `'pan'` the sluice loop is stopped and its canvas hidden. Exactly one loop runs. The loop stops on tab switch, on `visibilitychange` hidden and on `pagehide`, and resumes without catching up (the runner sees to that). In the pan's empty state a small button "Goot gebruiken" appears when the box is owned; in the sluice's idle state a button "Goudpan pakken".
- **Steps shown:** Plaatsen · Afstellen · Voeren · Uitspoelen · Opruimen, in the existing `.steps` style.
- **Controls per phase**, each a real session command with a fresh `tx` from `nextId`:
  - `idle` with sand or finds still on a part: "Goot nakijken" issues `resumeCleanup` and shows the cleanup controls again. This is also where the travel guard's "Naar de goot" leads.
  - no session or `idle`: "Goot neerzetten" creates the session when there is none (id from `nextId`, a 32-bit seed drawn here from `crypto.getRandomValues`, `loc` from `state.loc`) and shows the three spots as buttons with a plain description of the water there.
  - `adjusting`: per end "Hoger" and "Lager" in steps of 5 mm, "Links" and "Rechts" for the roll in steps of 1°, a button that moves the diversion stone in three positions, ballast on or off, a bubble level, and "Zo laten staan". Without ballast the box slowly shifts and tilts in the current, which the level shows. Water runs while adjusting, so the player sees the effect at once.
  - `preparing`: "Emmer vullen" (always a full bucket), "Natmaken", "Klei breken", "Zeven" when the player owns `sieve` or `xpsieve` (the best one is used) and the bucket still holds gravel, then "Beginnen met voeren". Each is offered only while `canApply` accepts it and it still does something. When a residue lies in the box from before, "Eerst leegmaken" issues `beginLift`.
  - `feeding`: "Scheppen", then a hold button "Materiaal toevoegen" that pours while held (rate from how long it is held, in three steps of 60, 150 and 400 grains per second, chosen from the feed-rate series of `tools/sluice-report.mjs --gevoeligheid`: slow keeps about 96% of the dust, fast about 86%; a second control dips the scoop in the stream, which is the submerged pour), "Uitloop vrijmaken" when the outlet backs up, "Stop voeren". Releasing stops the pour at once.
  - `rinsing`: "Verder voeren", "Uitloop vrijmaken", "Optillen".
  - In every later phase in which the session still accepts the set-up commands, the adjusting controls stay reachable behind one "Afstellen" button, so the player can feed a little, watch, and correct.
  - `lifting`: a hold button "Til op" with a slider (and two arrow buttons) with which the player keeps the box level against a slow sway; every 0.1 s held sends one `lift` command with the slider's tilt. The first 2 seconds held are the carry to the bucket and are sent with `overBucket: false` (what spills then is lost); after that the box hangs above the bucket and `overBucket` is `true`. "Neerzetten boven de emmer" appears then and ends the lift. Up to 8° nothing spills; the view shows material sliding before it falls, so a slip can be corrected. Nothing is saved while the button is held; one save follows on release.
  - `cleanup`: per part and side one "Uitspoelen" button that greys out once used, "Zeefbak nakijken" when there are rejects, "Klaar". "Klaar" first issues `takeRejects` when the tray still holds finds, with a toast that what lay in the sieve tray comes along, so the tray can never be left full by accident.
  - `concentrateReady`: "Concentraat in de rugzak" (`storeConcentrate`), then the choice "Nog een emmer" or "Goudpan pakken".
- **Meters:** "Waterstroom", "Belading" and what is left in the bucket, as bars without numbers, from `observe`. One hint line under them from `hint`, as a description of what is seen, at most one new hint every five seconds. A switch in the backpack turns hints off (`state.sluice.hintsOff`; add it to `freshSluice` and `normalizeSluice`).
- **First use:** a modal with five short lines, shown once (`introSeen`).
- **Time and lamp:** `advanceTime(SLUICE.time.setup)` on an accepted `confirmSetup`, `.bucket` plus `useLamp()` on `collect`, `.feedPerPan × grains / PAN_UNITS` on each `scoop`, `.cleanup` on `finishCleanup`. A repeated or refused command costs nothing.
- **Saving:** after every accepted command except `lift`, and every five seconds while the loop runs.
- **Debug:** only under `import.meta.env.DEV`, `window.__game.sluice` gives the session, the last field and `observe`'s result.

- **Carried over from the reviews of Tasks 4 and 5** (do these in this task):
  - `holdsMaterial(sluice)` in `store.js`, test-first in `tests/sluice-store.test.js`: true when the session holds any find or any grain of sand in the bucket, the scoop, the box (cells and pockets), the reject tray, the catch bucket, a concentrate not yet taken or on a part; the tailings pile does not count. The travel guard uses it instead of `holdsFinds`, so a box with only sand is not packed silently (which would tell the player there was no find in it). `discardSession` on a session with only sand books nothing and sets the session to `null`. Tests: a session after `collect` and one scoop fed → true; after a full cleanup and `takeConcentrate` with everything rinsed → false; a box with sand in a pocket and no finds → true.
  - The large-pan factor is exported once from `src/pan.js` (`LARGE.volume`) and used in `panConcentrate` instead of a typed `1.5`.
  - `storageBroken` is cleared when a later save succeeds, so the backpack line disappears again.
  - The travel toast about the concentrate being back in the backpack shows only when the batch still exists after `returnPanLoad`.
  - The refusals `'busy'` and `'unknown'` of `startPanLoad` and a failed `loadConcentrate` each give a short toast.
  - `observe` gives a hint only in the phases with running water and in lifting (`adjusting`, `preparing`, `feeding`, `rinsing`, `lifting`); in `placing`, `cleanup`, `concentrateReady` and `idle` the hint is `null` whatever the bed holds. Change `hintFor` in `src/sluice/observe.js` test-first in `tests/sluice-observe.test.js` (a choked, tilted box in `cleanup` gives no hint). Passing `null` as the field does not silence hints today.
  - The text for `'blowing'` describes the water, not the material, because the hint also shows while adjusting with nothing fed yet: "Het water schiet door de goot. Zo spoelt fijn goud mee. Minder stroming of minder helling."
  - `canApply` returns `{ ok: false, reason }` instead of throwing when the copy cannot be made (`restore` gives `null`); one test with a session made unrestorable on purpose.
  - `peekFlow` returns `null` before the box is placed and reads as dry right after `place` and after lifting. `canApply` copies the whole session: call it when the controls are redrawn after a command, never per frame. `advance` gives `field: null` on frames without a step: keep the last field for drawing.
- [ ] **Step 1: Implement** `ui.js`, the schematic `view2d.js` (channel outline, riffles, water level, pocket fill as bars) and the wiring.
- [ ] **Step 2: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass.
- [ ] **Step 3: Play a whole round in the browser** at 390 by 844 with the stepped clock (replace `performance.now` and `requestAnimationFrame` by a manual stepper, because the test browser throttles background tabs): buy, select, place on the middle spot, adjust, fill, wet, break, sieve, feed the whole bucket, rinse, lift, rinse every part, store, pan the concentrate, and check that the inventory rose by exactly what was picked up and that `assertSluiceConserved(state.sluice)` passes at the end. Reload once in every phase and check the phase and its controls come back. Switch tool and tab ten times and check with `window.__game` that only one loop runs. Save one screenshot per phase in the scratchpad and name the paths in the report.
- [ ] **Step 4: Commit.**

---

### Task 7: Water and sediment in the 2D view

**Files:**
- Modify: `src/sluice/view2d.js`, `src/style.css`, `src/sluice/sediment.js`, `src/sluice/flow.js`, `tests/sluice-sediment.test.js`

**Interfaces:**
- Consumes: `sampleFlow(field, s, x, hRel)` from `flow.js`; `field.cells`, `field.pockets`, `field.bands`; `session.bed`, `session.setup`, `session.phase`, `session.pour`; `SLUICE.geometry`.
- Produces: the same `createView2d(canvas)`; and in `src/sluice/sediment.js` an exported `laneFill(bed, field)` → per pocket the fill of each lane (0 to 1), built on the lane rules that are already there, plus one shared helper `laneGrip(band)` that replaces the four copies of the lane speed and shear formula (`sediment.js` and `flow.js`) without changing the order of operations: the level-box identity test in `tests/sluice-sediment.test.js` must still pass unchanged. The view must not re-derive the lane rules itself.

What the drawing must show. This is the fallback for every phone without WebGL and the only view until Plan C, so it has to carry the game: the player must be able to tune by watching.
- **Layout:** a length section of the channel fills the upper two thirds, drawn at its real pitch (exaggerated at most 1.5 times), stream bed and support stones under it, inlet upstream on the left. Under it a narrow top view of the same channel for the sideways spread. In the lifting and cleanup phases the section shows the box above the catch bucket at the lift tilt, and the parts as they are rinsed.
- **Water:** the surface follows `h` per cell; the colour stays clear enough that the bed shows through. Streaks ride the flow at the speed `sampleFlow` gives, so faster water is visibly faster. Behind every riffle a small eddy turns, its speed and size from that pocket's values; with a packed pocket the eddy is gone. A backed-up outlet shows as a raised, slow pool at the outlet end. A dry channel shows no water. The surge after a dipped scoop shows as a travelling bump.
- **Sediment:** at most 400 drawn particles on a strong phone and 150 on a weak one, taken from the cell loads: light sand pale and fast, black sand dark and low, gravel as larger pieces that roll. The pockets fill in layers, black sand under light sand, to the height of their real fill. Material leaving the outlet builds the visible tailings pile from `bed.tailings`. A scoop pouring shows a plume at the inlet.
- **The player's hands and tools:** the scoop goes to the bucket and back in the half second before each pour and tips over the inlet while pouring (dipped into the stream when that control is on); the raw bucket shows how full it is; the ballast stone lies on the box when it is on; the diversion stone sits in one of its three positions upstream; the top view shows the box turned when the current has shifted it, so "Recht leggen" is understood at a glance.
- **Gold:** never drawn in the channel or the pockets.
- **Night:** the palette follows `nightAmount(state.t)` as the stream scene does.
- **Cost:** no allocation per frame in the draw loop; the drawing never changes the session and uses its own random numbers.

- [ ] **Step 1: Write the failing test** `laneFill volgt de scheefstand` in `tests/sluice-sediment.test.js`: on a level box every lane of a pocket has the pocket's own fill; on a box rolled 5° after a whole bucket the high lane is fuller than the low lane in most pockets; the mean over the lanes equals the pocket fill. Run it: FAIL, `laneFill` is not exported. Then implement `laneFill` and `laneGrip` and run `npm test`: all pass, the identity test included.
- [ ] **Step 1b: Implement** the drawing.
- [ ] **Step 2: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass.
- [ ] **Step 3: Look at it** with the stepped clock at 390 by 844 and at 1280 by 800, in these six states, and save a screenshot of each in the scratchpad: good flow with material passing; too flat after a whole bucket (pockets packed, no eddies); too steep (fast streaks, sediment leaving); tilted 5° (the top view shows one side loaded); outlet backed up; night. In each, say in the report what is seen and whether it differs clearly from the good state. Measure the mean frame time of the draw call over 300 frames in the test browser and report it as measured there, not as a phone figure.
- [ ] **Step 4: Commit.**

---

### Task 8: Help, the whole loop under test, and the read-me

**Files:**
- Create: `tests/sluice-loop.test.js`
- Modify: `src/help.js`, `LEESMIJ.md`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the tests** in `tests/sluice-loop.test.js`, driving store, session and the pan on the fake canvas together, the way `src/main.js` wires them:
  - `M03 van emmer tot voorraad klopt elke soort` for seeds 1 to 10: a round, the concentrate stored, every portion panned in the XP pan with everything picked up → per type: `input = inventory gained + session tailings + spilled + residue + ledger.lost`.
  - `M10 opslaan en herladen in elke fase verdubbelt niets`: the same round with `saveForm` → JSON → `normalizeSluice` after every command and after every pick-up → the same final inventory as without reloads, or less by exactly what returned to a batch.
  - `M11 dubbel tikken geeft één overdracht`: every store call and every collect issued twice → the same final state as once.
  - `M12 een oude spelstand houdt alles en reset wist alles`: an old save through `readSave`, a round played, then `fresh()` → no sluice content left.
  - `M14 porties, stof en zeefvondsten in hele aantallen`: a concentrate larger than one pan, with dust and with a nugget from the reject tray → every inventory count is an integer, only keys of `FINDS` appear, and the nugget arrives through the sieve stage.
  - `M02 een emmer zonder goud geeft nergens goud`: a raw batch from a table without gold (the `tableOverride` of `createRawBatch`) through the whole loop → no gold type in the inventory, also not in the XP pan.
- [ ] **Step 2: Run them.** Run: `node --test tests/sluice-loop.test.js`. Expected: PASS when Tasks 1 to 6 are right. A failure here is a defect in an earlier task: fix it there, test-first, and say so in the report.
- [ ] **Step 3: Write the help section** in `src/help.js` in nl, sv and en: what the box is for, the five steps, what to watch in the water, why to lift level, what the black sand is. And a "what is new" entry in `LEESMIJ.md`, plus the new test files in its test list.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit.**

---

## After the last task

- Run `npm test` and `npm run build` once more on the final commit and record both results.
- Play one whole round by hand in the browser in Dutch, then switch to English mid-round: no stale Dutch control stays on screen.
- Nothing is pushed. Deployment as a third version is Plan C and needs the owner's approval.
