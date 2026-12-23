# Sluicebox C — 3D-werkplek, geluid, afwerking en uitrol: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sluice box, already playable in 2D, gets its 3D worksite in the stream with flowing water, sediment, hands and tools, sound and direct touch control, is polished and measured, and is prepared for release as a third version beside the existing 2D and 3D versions.

**Architecture:** The sluice screen is first split into a DOM-free controller (commands, holds, loop, saving, a tap for the tick summary), a view host (which canvas, which view, fallback) and the pages (buttons per phase). The 3D view is a second implementation of the existing view contract `draw(session, field, look, dt)`; it reads the same sensed arrays as the 2D view (`view2d-sense.js`) and never writes. What the pan's 3D view and the sluice's 3D view share (renderer set-up, noise, stone geometry, hands, day and night) moves into one kit. Only one WebGL view is alive at a time.

**Tech Stack:** Vite 6, vanilla JS ES modules, Three.js ^0.187 (already a dependency), Web Audio (synthesised, as `src/audio.js` does), `node:test`. No new dependencies, no external assets.

**Spec:** `docs/superpowers/specs/2026-12-22-sluicebox-specificatie.md` (sections 5.1–5.3, 6, 7.5, 8, 9, 11.2, 11.3, 12), amended by `docs/superpowers/specs/2026-12-22-sluicebox-besluiten.md`. Plans A and B and their ledgers (`.superpowers/sdd/2026-12-22-sluicebox-A-rekenmodel/progress.md`, `.superpowers/sdd/2026-12-22-sluicebox-B-inbouw/progress.md`) hold the rulings this plan builds on; the last block of Plan B's ledger lists what was carried here.

## Global Constraints

- Work only in `C:\Users\Detect\Projects\lilla-guldbacken`, branch `LillaGuldbacken_sluicebox`, except Task 11, which prepares one local commit in the worktree `C:\Users\Detect\Projects\lilla-guldbacken-3d`. **Nothing is pushed and nothing is deployed in this plan.**
- The model (`src/sluice/session.js`, `sediment.js`, `flow.js`, `cleanup.js`, `batch.js`, `ledger.js`), the store (`store.js`, `handoff.js`) and `src/savegame.js` change only where a task names it. Every command still goes through `apply` with a fresh `tx`; every transfer is one synchronous state change and one save.
- A view reads and never writes: `draw` must work on a deep-frozen session, field and look. No view reads `parcels`, `finds`, a find type or a count. **Gold is never drawn** in the bucket, the scoop, the box, the pockets, the parts or the tailings.
- The outcome of a round must not depend on which view is active, on its quality tier or on the frame rate.
- One `requestAnimationFrame` loop and at most one WebGL context are alive at any time. Everything a view creates is released in `dispose()`.
- Water, sediment and tailings always move in one direction, the one the model gives (`s` runs from inlet to outlet). The creek around the box flows the same way.
- The game's look is the authority: the existing painted scenes, palette, Nunito, compact controls. No photographic textures, no HDR photo, no new visual theme. Original procedural meshes only; the hands are the existing GLB files in `src/assets/models`.
- The existing 3D pan must look and behave as before after any shared code is moved (compared on screenshots at a fixed seed and time).
- The 2D view stays complete and is the fallback when WebGL cannot be created, the context is lost, or the player has 3D switched off (`state.view3d === false`).
- All visible text through `t()` with keys in nl, sv and en (`tests/i18n.test.js` guards parity). Touch targets at least 44 CSS px; every drag has a button alternative; no sensor is required.
- Budget on screen: 1,500 to 3,000 drawn sediment particles on the high tier, 400 to 900 on the low tier; device pixel ratio capped at 2 and lowered when frames are slow; no allocation per frame in the draw path.
- Numbers reported for speed are measured where they were measured (the test browser on this computer) and are never presented as phone figures.
- Comments and commit messages in Dutch in the style of the existing commits; `npm test` in full before every commit; `npm run build` at the end of every task that touches `src/`.

## Review Focus

1. **A phone without WebGL, or one that loses the context in the middle of feeding.** The round goes on in 2D with the same session, without a reload and without a lost command. (Task 3.)
2. **Switching between pan and sluice, 3D on and off, tab away and back, fifty times.** One loop, one context, no growth in canvases, textures, geometries or listeners. (Tasks 2, 3, 10.)
3. **A slow phone.** The tier drops, particles thin out, the simulation and its result are unchanged, the controls stay responsive. (Tasks 5, 10.)
4. **Water that contradicts the model.** A dry box with drawn water, water through a wall, a creek flowing against the channel, an eddy over a packed pocket. (Task 4.)
5. **A drag that sends a flood of commands or leaves a hold stuck.** One command per 5 mm step, release on every way of losing the pointer, no command while the settle window after a phase change is open. (Task 7.)

---

## File structure

| File | Responsibility |
|---|---|
| `src/sluice/controller.js` (new) | Session access, `send`, time and lamp charges, holds and repeats, the loop step, saving cadence, events. No DOM. |
| `src/sluice/host.js` (new) | The canvas, choosing and swapping the view (3D, 2D), lazy import, fallback, context loss. |
| `src/sluice/pages.js` (new) | Markup and bindings of the controls per phase. |
| `src/sluice/ui.js` | Becomes the thin mount that wires controller, host and pages to `main.js`. |
| `src/three-kit.js` (new) | Shared by both 3D views: renderer set-up, noise, stone geometry, canvas textures, hands, day and night, slow-device adaptation. |
| `src/pan3d.js` | Uses the kit; otherwise unchanged. |
| `src/sluice/view3d.js` (new) | The 3D view: scene, camera, per-frame update; delegates to the files below. |
| `src/sluice/view3d-box.js`, `-stream.js`, `-water.js`, `-sediment.js`, `-tools.js`, `-camera.js`, `-pick.js` (new) | The box and its parts; stream bed, stones, banks and supports; channel water, creek and outfall; deposits, grains and tailings; hands, scoop, buckets, lifting and cleanup; framing per phase; picking for touch. |
| `src/sluice/sense.js` | `view2d-sense.js` renamed, since both views use it. |
| `src/audio.js` | Sluice sounds. |
| `src/sluice/config.js` | `SLUICE.view3d` (camera, tiers, budgets), `SLUICE.audio`. |
| `tests/sluice-controller.test.js`, `tests/sluice-host.test.js`, `tests/sluice-view3d.test.js`, `tests/sluice-audio.test.js` (new) | Tests. |
| `.github/workflows/pages.yml`, `.github/pages/index.html` (in the 3D worktree) | Third version in the Pages build. Prepared, not pushed. |

---

### Task 1: The screen split into controller, host and pages

**Files:**
- Create: `src/sluice/controller.js`, `src/sluice/host.js`, `src/sluice/pages.js`, `tests/sluice-controller.test.js`, `tests/sluice-host.test.js`
- Modify: `src/sluice/ui.js`, `src/main.js`, `src/sluice/view2d.js` and `view2d-*.js` (import path only), rename `src/sluice/view2d-sense.js` → `src/sluice/sense.js`

**Interfaces:**
- Consumes: everything `ui.js` uses today (`session.js`, `runner.js`, `observe.js`, `store.js`, `handoff.js`, `sites.js`).
- Produces:
  - `makeController({ getState, save, advanceTime, useLamp, now })` → `{ session(), field(), observed(), send(command) → result, can(command) → boolean, hold(kind, on, value?), frame(seconds) → { steps, summary, changed }, look(), on(event, fn), off(event, fn), settleUntil }`. Events: `'command'` (accepted command and its result), `'phase'`, `'tick'` (the runner's summary for the frame: captured, released, lost, moved, plus the pour state and `field.Q`), `'saved'`. No DOM, no timers of its own: time comes in through `frame(seconds)` and `now()`.
  - `makeHost({ root, wantsThree, onFallback })` → `{ view(), swap(), draw(session, field, look, dt), resize(), dispose(), kind() → '2d' | '3d' }`. It creates the canvas, mounts the 2D view at once, and in Task 3 learns to load the 3D view.
  - `renderPages({ controller, controls, t, toast, modal, onLeave, onPan })` → `{ render(), dispose() }`.
  - `mountSluice(...)` keeps its signature and its return value, so `main.js` changes only where it loads it.
  - `src/main.js`: the sluice modules are loaded with a dynamic `import()` the first time the box is owned (at start-up when the save says so, or right after buying); before that the stream shows the pan as today.

Behaviour is unchanged by this task: every button, hold, hint, meter, charge and save happens exactly as before. The controller holds what was closure state in `ui.js`: the settle window after a phase change, the feeding hold with its scoop pause and pace, the lift hold with carry and sway, repeat-on-hold, the five-second save rule, the tray check, the remembered set-ups. The pages hold only markup and event wiring.

- [ ] **Step 1: Write the failing tests** in `tests/sluice-controller.test.js`, driving the controller with a fake clock and no DOM:
  - `een hele ronde via de controller geeft dezelfde sessie als via de sessie zelf`: the same commands and times through `controller.send` / `frame` and through `apply` / `tick` directly → equal `serialize(session)`.
  - `vasthouden schept vanzelf en stopt bij loslaten`: `hold('feed', true)` then frames for 6 s at pace 60 → `scoop` commands with 0.5 s pauses between them; `hold('feed', false)` in a pause → no further scoop; pour rate 0.
  - `tijd en lamp tellen één keer per echte handeling`: a repeated `tx` and a refused command call neither `advanceTime` nor `useLamp`; `collect` calls both once.
  - `na een fasewissel telt een tik even niet`: two `send` calls 100 ms apart across a phase change → the second is ignored; 400 ms apart → accepted.
  - `tillen stuurt elke tiende seconde één opdracht, de eerste twee seconden naast de emmer`: `hold('lift', true)` for 3 s → 30 `lift` commands, the first 20 with `overBucket: false`.
  - `opslaan gebeurt na elke opdracht behalve tillen, en elke vijf seconden alleen als er iets veranderde`.
  - `de tik meldt wat er gebeurde`: a `'tick'` listener receives the runner's summary with `moved` true while feeding and false in a dry box.
  - `een knop herhaalt bij vasthouden`: `hold('repeat', true, command)` → the command after 0.4 s and then about six times a second until released.
  In `tests/sluice-host.test.js` with `tests/helpers/fake-canvas.js`: the host mounts the 2D view, `draw` reaches it, `dispose` leaves no canvas and no listener.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/sluice-controller.test.js tests/sluice-host.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Move the code.** Extract controller, host and pages out of `ui.js`; rename the sense module; switch `main.js` to the dynamic import.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass; the build output shows the sluice in its own chunk and the start-up chunk smaller than before (report both sizes).
- [ ] **Step 5: Play one whole round in the browser** at 390 by 844 on `http://[::1]:5199/#testgeld=20000` and compare with the behaviour described in Plan B's Task 6 and its fix wave: every phase, the tray check, a refill, a remembered spot, a reload in three phases, ten tool and tab switches with one loop running. A new game without the box must not load the sluice chunk (check the network list).
- [ ] **Step 6: Commit.**

---

### Task 2: One kit for both 3D views

**Files:**
- Create: `src/three-kit.js`
- Modify: `src/pan3d.js`, `src/main.js` (`apply3d`)

**Interfaces:**
- Produces in `src/three-kit.js`: `makeRenderer(canvas)` (the options, colour space, tone mapping, shadow type and pixel-ratio cap `pan3d.js` uses today), `makeEnvironment(renderer)`, `GLSL_NOISE`, `rng(seed)`, `vnoise(x, y, z)`, `lumpGeometry(seed, rough, freq, detail)`, `canvasTex(size, draw, color)`, `buildHands(onReady)` → `{ left, right }` each `{ rig, wrap, bones, rest }` with `poseFingers(hand, curl, thumb)` and a named `grip` object on each wrist to parent a held tool to, `applyDayNight({ night, lamp }, { sun, hemi, scene, renderer })`, `makeSlowGuard(renderer)` → `{ frame(dt) → tier }` (the existing one-way lowering of pixel ratio and shadows, now also reporting a tier `'high' | 'low'`), `disposeScene(scene, renderer)`.
- `Pan3DView` uses these and keeps its public methods.
- `apply3d()` and the sluice host agree on one rule: when the sluice's 3D view mounts, the pan's 3D view is disposed and its canvas replaced, and the other way round; `state.view3d` decides for both.

- [ ] **Step 1: Record the pan as it looks now.** With the pan as tool, 3D on, at 390 by 844 and 1280 by 800, a fixed random seed (replace `Math.random` before the scoop) and fixed times of day (noon, dusk with the storm lamp, night with the UV lamp): screenshots of the stages sieve, soak, pan, reveal. Save them as the reference.
- [ ] **Step 2: Move the shared code** into `src/three-kit.js` without changing a number; `pan3d.js` imports it.
- [ ] **Step 3: Compare.** The same screenshots after the move; any visible difference is a defect to fix before going on. Add the hand `grip` and `poseFingers`, and check the pan's hands are unchanged.
- [ ] **Step 4: Run all tests and the build.** Run: `npm test` then `npm run build`. Expected: all pass; `three` now sits in a chunk that both views can share.
- [ ] **Step 5: Commit.**

---

### Task 3: The worksite in 3D: stream, box, supports, camera

**Files:**
- Create: `src/sluice/view3d.js`, `view3d-box.js`, `view3d-stream.js`, `view3d-camera.js`, `tests/sluice-view3d.test.js`
- Modify: `src/sluice/host.js`, `src/sluice/config.js` (`SLUICE.view3d`), `src/sluice/ui.js`

**Interfaces:**
- Consumes: the kit; `SLUICE.geometry`; `session.setup`, `session.site`, `session.phase`; `sense.js`.
- Produces: `createView3d(canvas)` → `{ draw(session, field, look, dt), resize(), dispose(), stats() }`, the same contract as `createView2d`; `makeHost` loads it with a dynamic import guarded by a generation token, falls back to 2D when creation throws, on `webglcontextlost`, or when a frame throws, and calls `onFallback(reason)` so the screen can toast once.

What is built (spec 6.2, 6.3):
- **The box** at real proportions from `SLUICE.geometry` (0.90 m long, 0.22 m wide inside, 0.05 m walls, flare to 0.34 m over the first 0.18 m): brushed aluminium with a rolled lip, rivets and light wear; a ribbed rubber mat in the flare; then the dark ribbed mat, the expanded-metal mesh lying on it and the removable riffle rack with nine low riffles; an open lip at the outlet. The mesh, the rack and the mat are separate objects, because the cleanup takes them out.
- **The stream** around it: a bed of gravel and rounded, varied, wet stones with moss, shallow near the banks, a hint of bank and plants at the far edge; no tiled look.
- **Supports:** stacked stones under each end whose height follows `zUp` and `zDown`; the box pose follows pitch, roll and yaw exactly as the model has them; the ballast stone lies on the rim; the diversion stone sits upstream in one of its three positions. The creek's surface is at the model's water level, so an end above the water is visibly above it.
- **Camera:** three-quarter view from above at 55° to 65° elevation; on a portrait screen the box runs from the upper far side (inlet) to the lower near side (outlet), slightly diagonal, and fills 65 to 85% of the canvas along its length with room for hands, scoop and bucket; on a wide screen the framing widens so it does not look like a phone picture in the middle. Presets per phase with a smooth move between them: overview for feeding and rinsing, a lower side-on view for adjusting (slope and water line readable), the bucket view for lifting and cleanup. Numbers in `SLUICE.view3d`.
- **Light:** day, dusk and night from `look.night`, the active lamp from `look.lamp` (the controller adds it), contact shadows under box and stones.
- No water and no sediment yet: Tasks 4 and 5.

- [ ] **Step 1: Write the failing tests** in `tests/sluice-view3d.test.js`. Three.js cannot draw without WebGL in Node, so test what is pure: `boxPose(setup, site)` → position and rotation of the box (level set-up → level; `zUp` above `zDown` → slopes down towards the outlet; roll and yaw signs as the model's); `supportHeights(setup, site)`; `framing(aspect, phase)` → the box's ends project inside the viewport with the required fill for 390×844, 358×612, 412×915, 844×390 and 1280×800 (project with a plain perspective matrix in the test). And in `tests/sluice-host.test.js`: when the 3D factory throws, or the canvas fires `webglcontextlost`, the host ends on the 2D view with the same session and `onFallback` was called once; a late-arriving import after `dispose()` or after a swap back to 2D is discarded.
- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/sluice-view3d.test.js tests/sluice-host.test.js`. Expected: FAIL.
- [ ] **Step 3: Build the scene.**
- [ ] **Step 4: Run all tests and the build.**
- [ ] **Step 5: Look at it.** Screenshots at 390×844 and 1280×800 of: the box above the water (placing), a good set-up from the overview and from the adjusting view, a tilted box, a turned box, night with a lamp. Judge against spec 6.2 and 6.3 and the two concept pictures (`C:\Users\Detect\Downloads\8dc6dc1a-65a9-4579-9d2c-7d8fde19f95a.png`, `C:\Users\Detect\Downloads\Goudzoeken in Ädelfors-beek.png`): depth, contact with the stones, nothing floating, the box as the hero. Force a context loss (`WEBGL_lose_context`) in the middle of adjusting and confirm the 2D view takes over with one toast. Report draw time over 300 frames.
- [ ] **Step 6: Commit.**

---

### Task 4: Water in 3D

**Files:**
- Create: `src/sluice/view3d-water.js`
- Modify: `src/sluice/view3d.js`, `view3d-stream.js`, `src/sluice/sense.js` (only if a value the 3D water needs is missing)

**Interfaces:**
- Consumes: `sense.hShown`, `u`, `laneDepth`, `laneSpeed`, pocket `eddy`, `fillShown`, `blockShown`, `overflow`, the flow history for the surge; `field.dry`; the kit's noise.
- Produces: `makeWater(scene, kit)` → `{ update(sense, session, look, dt), dispose() }`.

What must be seen (spec 6.4), in this order of importance:
1. **The channel water is the model's water.** A surface mesh over the inside of the box, one row of vertices per cell and one column per lane edge, at the sensed depth (true scale; the levelling rule keeps a pool level and never uphill). Dry cells have no surface. The water never passes through a wall; where the model reports overflow it runs over the low wall.
2. **Speed and direction are readable.** Streaks and fine ripples ride the surface at the sensed speed per lane; faster water is visibly faster and stretched, slow water glassy. Over each riffle crest the surface dips and brightens; behind it a small swirl turns with the pocket's `eddy` and is gone over a packed pocket. Too much water sheets flat over the pockets.
3. **Clear, shallow and alive.** The bed, the mat and the sand show through; a Fresnel reflection of sky and canopy, soft caustic light on the bed, sparse glints; foam and bubbles only at the outfall and where the water is really rough.
4. **One creek.** The stream around the box flows the same way as the channel, parts around the supports and the diversion stone, is cut out where the box stands, backs up visibly at a blocked outlet, and takes the outfall: a falling sheet from the lip, a plume that drifts downstream and fades.
5. **The surge** after a dipped scoop travels down the box as a bump.
6. **Sediment in the water** shows as a local brown plume that moves with the flow and fades; never a tint over the whole view.

- [ ] **Step 1: Write the failing test** `het wateroppervlak volgt het model` in `tests/sluice-view3d.test.js` for the pure part: `surfaceHeights(sense, out)` fills one height per cell and lane edge; dry cells are marked; no height is above the wall; going downstream the surface in a pool never rises (the same cases as the 2D test for a blocked outlet).
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Build the water.** Reuse the existing stream, pan-water and sheet shaders' reflection, Fresnel, caustic and night/lamp parts through the kit where they fit; the open-channel surface itself is new.
- [ ] **Step 4: Run all tests and the build.**
- [ ] **Step 5: Look at it, in motion.** For each of: good flow; too flat; too steep; too much water; tilted 5°; outlet 70% blocked; dry; the surge; night with a lamp — several frames a fraction of a second apart at 390×844, and one each at 1280×800. For each, say what is seen and whether it differs at a glance from the good state. Check by eye: no water through metal, no two water planes crossing, creek and channel in one direction, the bed visible through the water. Report draw time.
- [ ] **Step 6: Commit.**

---

### Task 5: Sediment in 3D

**Files:**
- Create: `src/sluice/view3d-sediment.js`
- Modify: `src/sluice/view3d.js`, `src/sluice/config.js`

**Interfaces:**
- Consumes: `sense` (cell loads per kind, `mobile`, pocket `fillShown`, `heavy`, `gravel`, `lanesShown`, tailings), `session.bed.tailings`, the pour state in `look`; the kit's slow guard.
- Produces: `makeSediment(scene, kit)` → `{ update(sense, session, look, dt, tier), dispose(), count() }`.

What is drawn:
- **Deposits:** in each pocket, per lane, a small mound whose height is that lane's fill: black sand as the lower dark layer, pale sand over it, gravel as a few larger pieces; the mat's ribs disappear under a packed pocket and show again when it clears. In a tilted box the high side is visibly the loaded one.
- **Grains under way:** instanced specks that ride the sensed flow: pale sand quick and high in the water, black sand low and slow, gravel rolling along the bed and stopping against a riffle before it goes over ("hit, stick, flow"). They are born where the model has load and die at the outlet or in a pocket. High tier 1,500 to 3,000, low tier 400 to 900 (`SLUICE.view3d.tiers`); the tier follows the kit's slow guard and can only go down in a session.
- **The pour:** grains fall from the scoop into the flare and make the plume of Task 4.
- **Tailings:** a mound below the outlet whose volume follows `bed.tailings`, pale with dark specks; it shrinks when the outlet is cleared.
- **Gold: never.**

- [ ] **Step 1: Write the failing tests** in `tests/sluice-view3d.test.js` for the pure parts: `depositHeights(sense, out)` per pocket and lane (level box → equal lanes; rolled 5° after a bucket → the high lane higher in most pockets; nothing above the riffle); `grainBudget(tier, load)` stays inside the tier's range and is 0 for an empty box; the view's update on a deep-frozen session changes nothing (reuse the frozen-session helper of `tests/sluice-view2d.test.js` with the pure update functions).
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Build it.**
- [ ] **Step 4: Run all tests and the build.**
- [ ] **Step 5: Look at it:** feeding gently in a good box (material pauses, moves on, the pockets get their dark bed); a whole bucket too flat (pockets packed to the riffle tops); too steep (grains streak through, pockets bare); tilted; three buckets without clearing (the mound grows, the outlet pools); night. Frames a fraction of a second apart, at both sizes. Force the low tier and show it still reads. Report particle counts and draw time for both tiers.
- [ ] **Step 6: Commit.**

---

### Task 6: Hands, tools, lifting and cleanup

**Files:**
- Create: `src/sluice/view3d-tools.js`
- Modify: `src/sluice/view3d.js`, `view3d-camera.js`, `view3d-box.js`

**Interfaces:**
- Consumes: the kit's hands with `grip` and `poseFingers`; `look.pour`, `look.submerged`, `look.fetch`, `look.lift`; `session.batch`, `session.scoop`, the cleanup state (which part and side was rinsed, the catch bucket's fill).
- Produces: `makeTools(scene, kit)` → `{ update(session, look, dt), dispose() }`.

What is shown:
- **The raw bucket** on the bank with its fill, and **the scoop** held in one hand: it goes to the bucket and back in the half second before each pour, tips over the flare while pouring (lower and into the water when the dipped control is on), and rests when nothing is held. The hand grips the handle; no finger passes through it.
- **Preparing:** water poured into the bucket (wetting), a hand kneading (breaking clay), the sieve on the bucket with stones left on it (sieving) and tipped onto the tray. Short and readable.
- **Lifting:** the catch bucket stands ready; both hands take the box by its rims; the ballast stone is set aside; the box rises out of the water, drains, and travels to the bucket at the tilt `look.lift` gives; what the model spills is seen sliding and falling (sand first), beside the bucket during the carry and into it above it.
- **Cleanup:** the box rests across the bucket; rinsing a part shows that part: the channel sluiced out, the riffle rack unclipped, lifted and rinsed on both sides, the mesh lifted and rinsed, the mat rolled out and rinsed. A part already rinsed looks clean. The catch bucket's content rises with what is rinsed into it, as dark wet sand.
- **Concentrate ready:** the catch bucket with its dark concentrate in view.
- The camera uses the bucket preset for lifting and cleanup.

- [ ] **Step 1: Build it**, one phase at a time.
- [ ] **Step 2: Run all tests and the build.**
- [ ] **Step 3: Look at it:** one screenshot per state above at 390×844 (pouring gently, pouring fast, dipped scoop, each preparing job, the lift level and at 15°, a spill beside the bucket, each part being rinsed, concentrate ready) and three at 1280×800. Check by eye: natural grip, nothing floating, no hand or tool through metal, the spill goes where the model sent it. A reload in the middle of lifting and in the middle of cleanup shows the same state again.
- [ ] **Step 4: Commit.**

---

### Task 7: Touching the worksite

**Files:**
- Create: `src/sluice/view3d-pick.js`
- Modify: `src/sluice/host.js`, `src/sluice/pages.js`, `src/sluice/controller.js`, `src/sluice/view2d.js` (the same targets in 2D), `src/style.css`

**Interfaces:**
- Produces: on both views `pick(x, y)` → `null` or `{ target: 'inlet' | 'outlet' | 'divert' | 'ballast' | 'scoop' | 'box', … }` and `dragAxis(target)`; the host turns pointer events on the canvas into controller calls.

Behaviour (spec 5.1, 8.1): the buttons stay and remain the complete alternative. On the canvas:
- Dragging the inlet or the outlet end up or down raises or lowers it: one `setHeights` command per 5 mm of drag, with the same limits and refusals as the buttons; the stones under the end restack as it moves.
- Dragging the diversion stone snaps it to one of its three positions; tapping the ballast stone puts it on or takes it off.
- While feeding, pressing and holding on the bucket or the scoop is the feeding hold; dragging the held scoop down into the water is the dipped pour.
- While lifting, dragging sideways on the box steers the tilt like the slider.
- A drag that starts on the canvas never scrolls the page or switches tabs; it releases on pointer up, cancel, lost capture, blur and hidden page; nothing is accepted during the settle window after a phase change. Targets are at least 44 CSS px on screen, shown by a soft highlight when they can be used.
- Keyboard: the buttons are reachable and operable with Tab, Enter and Space as today; arrow keys on a focused height button step it.
- `prefers-reduced-motion`: camera moves are cuts, the sway of the lift is halved, streaks and ripples keep moving (they are the information) but foam and camera drift stop.

- [ ] **Step 1: Write the failing tests** in `tests/sluice-controller.test.js`: `een sleep van 23 mm omhoog geeft vier opdrachten van 5 mm en houdt 3 mm over`; `slepen tijdens het rustmoment na een fasewissel doet niets`; `loslaten buiten het doek stopt het voeren`; `een geweigerde hoogte stopt de sleep niet maar schuift ook niet door`. Pure picking maths (`rayToTarget`) in `tests/sluice-view3d.test.js`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Build it.**
- [ ] **Step 4: Run all tests and the build.**
- [ ] **Step 5: Check in the browser** with real pointer events at 390×844: each drag above, a drag that leaves the canvas, a second pointer during a hold, the page not scrolling. The same targets in the 2D view.
- [ ] **Step 6: Commit.**

---

### Task 8: Sound

**Files:**
- Create: `tests/sluice-audio.test.js`
- Modify: `src/audio.js`, `src/sluice/ui.js` (wire the controller's events), `src/sluice/config.js` (`SLUICE.audio`)

**Interfaces:**
- Produces in `src/audio.js`: `setSluiceWater({ flow, rough, outfall })` (a continuous, calm water voice whose loudness and brightness follow the discharge, with more hiss where the water is rough and a lower splashing at the outfall), `gravel(n, kind)` (short ticks of grains on metal as they enter, rate-limited), `scoopSplash(dipped)`, `rinseCloth()`, `clip()`, `stonePlace()`, `stopSluice()` (fades everything out). All synthesised with the existing helpers; all silent when muted or before the context is unlocked; no loop is left audible when the sluice stops.
- A pure mapper `soundFor(summary, field, phase)` → `{ flow, rough, outfall, ticks }` in `src/sluice/observe.js`, so the mapping is tested without audio.

Spec 8.3: calm, no machine noise, no gravel loop when no gravel moves, sound stops on leaving, hiding or switching.

- [ ] **Step 1: Write the failing tests:** `soundFor` gives silence for a dry box, a louder flow for more discharge, ticks only when the tick summary says material entered or moved, nothing in `cleanup` except the rinse events; with a fake `AudioContext`, `stopSluice()` ramps every sluice gain to 0 and `setMuted(true)` silences them.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Build it** and wire it to the controller's `'tick'`, `'command'` and `'phase'` events; `syncTool` stopping the loop also calls `stopSluice()`.
- [ ] **Step 4: Run all tests and the build.**
- [ ] **Step 5: Listen** as far as the test browser allows (it may block audio without a real gesture: say what you could and could not hear) and confirm with the audio graph's gain values that the water follows the flow, that muting silences it and that leaving the stream fades it out.
- [ ] **Step 6: Commit.**

---

### Task 9: The feel pass

**Files:**
- Modify: `src/sluice/config.js`, `src/sluice/sediment.js` (only if a number cannot do it), `src/sluice/sites.js`, `tools/sluice-report.mjs`, `tests/sluice-report.test.js`, `tests/sluice-observe.test.js`

With the water in view, tune what Plans A and B deferred, using the report tool and unseen seeds as before; every guard that exists stays unless this task names it.
- **The shallow side.** Today the inlet 1 cm under water keeps about 84% of the dust and 0.8 cm chokes the box at about 35%. Target: from the best depth towards shallower, dust falls by no more than 25 points per 5 mm step until the inlet is at the surface. Guarded in the depth series.
- **One step off is still playable.** At every one of the twelve spots, each neighbour of the recorded `good` heights on the 5 mm grid (four neighbours) keeps at least 60% of the dust and 95% of the coarse gold. New test.
- **Pace matters a little more.** Feeding fast should cost about 10 to 20 points of dust against feeding gently, at every spot's good set-up.
- **Ballast matters within a few buckets.** Without ballast the drift of a well-set box costs at least 10 points of dust over three buckets unless the player lays it straight and level again.
- The scenario table and the three other series keep their targets; black sand kept and the concentrate size keep theirs.

- [ ] **Step 1: Add the new guards as failing tests.**
- [ ] **Step 2: Tune** (sweeps from a script outside the repository, unseen seeds for the final check; budget about ninety minutes of sweeps; report the best set and what it misses if a target cannot be met).
- [ ] **Step 3: Run all tests.** Re-record the level-box fingerprints at the end, with the reason in the commit message.
- [ ] **Step 4: Commit.**

---

### Task 10: Measuring, the eight pictures and the read-me

**Files:**
- Modify: `LEESMIJ.md`, `src/help.js` (only if the 3D view changed what the help says)
- Create: `docs/sluicebox/` with the pictures and `docs/sluicebox/VERSLAG.md`

- [ ] **Step 1: The eight required pictures** (spec 11.2), each at 390×844 and at 1280×800, from the live game, saved under `docs/sluicebox/`: (1) the box placed in the stream, inlet and outlet complete; (2) good flow with eddies behind several riffles and a sample of sediment; (3) weak flow with a packed bed after overfeeding, and stronger flow clearing it; (4) too much flow, sediment visibly leaving; (5) the scoop feeding with its plume; (6) a close look at a pocket at true scale, no gold; (7) a level lift and the mat rinsed into the bucket; (8) the gold pan loaded with concentrate from a finished round.
- [ ] **Step 2: The viewport matrix:** 358×612, 390×844, 412×915, 844×390 and 1280×800: in every phase nothing is cut off, overlaps or falls outside the screen, in 3D and in 2D; safe-area insets respected.
- [ ] **Step 3: Robustness:** fifty switches between pan and sluice, 3D on and off, tab away and back: one loop, one context, and the renderer's `info.memory` (geometries, textures) and the number of canvases and listeners the same at the end as after the first switch. A context loss in each phase. A whole round with 3D off. A whole round at night with each lamp. Sensors denied.
- [ ] **Step 4: Speed:** mean and worst frame time over 600 frames while feeding, for the high and the low tier, at both sizes, in the test browser; state plainly that these are not phone figures.
- [ ] **Step 5: Write `docs/sluicebox/VERSLAG.md`** in Dutch for the owner: what was built, how to play it, the pictures, the commands run and their results, what was measured and where, what is not verified (a real phone, iOS Safari, two fingers), and the open choices.
- [ ] **Step 6: Update `LEESMIJ.md`.** Run `npm test` and `npm run build`. Commit.

---

### Task 11: A third version, prepared and not pushed

**Files (in the worktree `C:\Users\Detect\Projects\lilla-guldbacken-3d`, branch `LillaGuldbacken_3d`):**
- Modify: `.github/workflows/pages.yml`, `.github/pages/index.html`

The Pages workflow lives on `LillaGuldbacken_3d` and builds the 3D and 2D versions into `site/3d` and `site/2d`. The sluice version becomes `site/goot`:
- A third checkout of `LillaGuldbacken_sluicebox`, `npm ci && npm run build`, copied to `site/goot`.
- Its own save: in its built files `lilla-guldbacken-(v1|lang)` becomes `lilla-guldbacken-goot-\1` (this also renames the `-kapot` copy, which is derived from the save key), and in its `sw.js` the cache prefix `guldbacken-` becomes `guldbackengoot-` (a prefix that does not start with `guldbacken-`, so the versions never delete each other's caches), with the same `grep` guards before and after as the 2D step has.
- The landing page gets a third link, in the style of the other two, with one line that says what it is and that each version has its own save.
- The workflow keeps triggering only on a push to `LillaGuldbacken_3d`; add `LillaGuldbacken_sluicebox` to the trigger so a later push of the sluice branch rebuilds the site.

- [ ] **Step 1: Make the change as one local commit** on `LillaGuldbacken_3d` in that worktree. **Do not push.**
- [ ] **Step 2: Rehearse the build locally** in a temp directory outside both trees: build the three branches the way the workflow does, apply the rewrites, run the guards, and serve the resulting `site/` folder; open `/`, `/3d/`, `/2d/` and `/goot/`; confirm each starts, that the three saves are separate keys in storage, that the three service-worker cache names differ and none deletes another on activation, and that the existing two versions are byte-for-byte what they build to today.
- [ ] **Step 3: Report** the commit, the rehearsal's results, and the exact two pushes the owner would be approving (first `LillaGuldbacken_sluicebox`, then `LillaGuldbacken_3d`), with what each makes public.

---

## After the last task

- `npm test` and `npm run build` on the final commit of `LillaGuldbacken_sluicebox`; both results recorded.
- The owner plays it on his own phone before anything goes online. Pushing and deploying happen only on his explicit approval.
