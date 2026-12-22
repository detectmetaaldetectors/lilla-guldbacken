# Lilla Guldbäcken — Production Sluicebox Implementation Specification
**Status:** implementation brief for Claude Code  
**Target:** `detectmetaaldetectors/lilla-guldbacken`, branch `LillaGuldbacken_3d`  
**Repository:** https://github.com/detectmetaaldetectors/lilla-guldbacken/tree/LillaGuldbacken_3d  
**Repository snapshot inspected:** commit `391e585f6ee27a23877b4d37b09fcdaeaaf79af4` (21 December 2026)  
**Priority:** authentic tool behavior, visual quality, integration, mobile reliability; in that order where they conflict.

## 0. Read this first

Implement a complete, playable **gravity-fed river sluicebox** in the existing game. The owner wants the experience of prospecting in a Swedish stream: observing the water, choosing a good spot, setting up the box, slowly feeding classified gravel, watching sediment separate, carefully lifting and cleaning the box, and finally panning its concentrate. Skill should influence what is recovered. It should be satisfying and peaceful, not an idle reward machine or a physics tech demo.

**Do not rebuild the game.** Never use a separate game screen/engine project or replace the existing game progression, pan mechanics, artwork, pets, inventory, localization, save state or economy. Add the tool within the existing Beek/Rugzak/Dorp loop. Keep regular gold panning independently playable.

Before edits, read repository instructions, check the checked-out branch and worktree, inspect the current implementations and run the existing tests/build. The file names and symbols below were observed in the repository as of the stated commit; verify them against HEAD rather than treating pseudocode as the actual API. Do not overwrite concurrent user changes; work on the requested 3D branch or a new feature branch from it, following repo conventions. Do not deploy/push to production without explicit authorization.

**Deliver a working implementation, not just a plan.** Work in reversible, validated vertical slices and iterate through actual gameplay. Report limitations honestly. If a hardware-specific behavior cannot be tested, distinguish it from verified behavior. The requirements marked MUST are acceptance requirements. Values marked “initial tuning” are adjustable game parameters, not measurements or claims of real-world recovery performance.

## 1. Product and UX decisions

### 1.1 Complete gameplay loop

1. Use the existing gold pan for reconnaissance and normal prospecting.
2. Own/select a sluicebox through the existing equipment flow.
3. Choose a suitable position at the current creek; place, orient, support and stabilize the box.
4. Adjust the setup using stones and observe the actual current. Test with a little sediment.
5. Collect a bucket of local gravel; wet, break up and classify it.
6. Feed the box in small controlled amounts. Watch settling, recirculation and tailings.
7. Let surplus light material clear. Adjust the setup or remove obstructions if needed.
8. Stop feeding, prepare an empty catch bucket, remove the ballast and lift the sluicebox carefully.
9. Rinse its contents, riffle assembly, screen and capture mat into the bucket.
10. Store a **specific, persistent concentrate batch** in the backpack; choose to process it in an existing gold pan.
11. Pan, expose, pick or collect the actual retained finds; add only these to the existing inventory.
12. Sell recovered finds using the existing economy. Repeat elsewhere.

The box processes more raw material than one normal pan, but takes setup, in-game time, careful operation and cleanup. It is not automatically more profitable in every situation. Its advantage is throughput, not magical enrichment. No pump, fuel system, offline mining or industrial highbanker is required. Implement one excellent conventional box first. Keep future upgrades config-driven but do not build multiple models now.

### 1.2 Design philosophy

- Real-world-inspired behavior, tuned for enjoyable mobile play. **Observe, decide, act, observe again.**
- Make setup and bad technique materially consequential but recoverable; no arbitrary instant punishment.
- Let users experiment without a forced tutorial on every session. First-use help, optional hints and meaningful visual feedback.
- Never reveal exact gold in the raw bucket, hidden mat or concentrate before actual recovery. No visible “gold chance” or fictitious recovery percentage.
- No mandatory accelerometer. All interactions MUST work using touch, mouse and accessible button/keyboard alternatives.
- The player should never need to hold their phone at an awkward angle for long periods. Gyroscope control is optional, calibrated and context-dependent.

## 2. Source-informed physical behavior

Reference videos (use their principles, not copied visuals or narration):
- [GPAA — Sluice Box Basics for Finding Gold](https://www.youtube.com/watch?v=NL5E0rsBp2I), Tom Massie. Transcript retrieved in this project conversation. Key segments: 0:22–0:56 layered capture zones and eddies; 1:04–1:21 test sediment, too much current or pitch; 1:21–1:38 gradual feeding; 1:38 onward calm natural atmosphere.
- [GPAA — How To Use A Sluice Box To Find Gold](https://www.youtube.com/watch?v=w6UxUZvJ1A0). Prior discussion notes describe slope, rock-controlled flow, tailings obstructions, wet-on-wet feeding, hit/stick/flow, riffle hydraulics and cleanup. Recheck the video/captions if available; these notes are not a frame-by-frame observation or a measured calibration.

Apply these principles:
- One inch of drop per foot of horizontal run corresponds to about 4.76 degrees. Use ~5° as an **initial setup** for this game model, not an invariably correct angle.
- Water flows continuously downhill and across the riffles. Behind each riffle is a separated recirculation region with lower near-bed speed and localized backflow; it is not a one-way conveyor or a suction force.
- Correct flow lets material briefly settle or slow, then lighter fractions migrate out while heavy fractions preferentially remain (hit, stick and flow).
- Too little energy packs riffle pockets with ordinary sediment. Excessive energy or bursts may wash out fine gold and previously captured material. Particle size, shape, exposure, packing and pocket geometry matter as well as density.
- Feed small amounts of wetted, preferably classified material above the inlet water. A submerged scoop interrupts the flow; an abrupt return of flow may disturb bed material.
- A secure box is level side-to-side and not blocked at the discharge. Rocks can redirect flow; downstream tailings may raise the backwater level.
- During cleanup preserve contents while lifting, then rinse all removable capture components into a container. The contents are concentrate, not finished gold.

## 3. Repository integration map

Observed architecture: **Vite 6 + native ES modules + Three.js ^0.187.0**, not React, no new framework. Nunito typography. The project already has a Canvas 2D pan and lazily loaded 3D rendering, and an existing Node test suite.

| Existing file / observed symbols | Integration responsibility |
|---|---|
| `src/main.js`: `fresh()`, `load()`, `save()`, `state`, `renderControls()`, `renderBeekScene()`, `show()`, `travel()`, `renderRugzak()`, `renderDorp()`, `apply3d()`, `onMotion()`, `onOrient()` | Add active-tool routing, ownership/selection, save migration, persistent batches, location departure behavior, time/consumption, controls and localized feedback. Keep existing shell and tab behavior. |
| `src/pan.js`: `Pan`, `scoop()`, `makeFind()`, `take()`, `collectDust()`, `setView()`, `start()`, `stop()` | Existing simulation. Add a dedicated fixed-content concentrate entry point; preserve regular scooping and the entire original pan loop. Keep real collection hooks as sole inventory transfer path. |
| `src/pan3d.js`: `Pan3DView`, existing procedural creek/water shaders, geometry/material helpers, GLTF hands | Reference and reuse compatible rendering infrastructure, light, palette, materials and hand rigs. This view currently reads the pan's simulation; use the same separation of simulation and view for the new tool. |
| `src/water.js`: `PanWater`, bowl geometry/constants | Reuse shared math where appropriate; do NOT force a circular pan's contained-water model onto a longitudinal open-channel flow. |
| `src/data.js`: `FINDS`, `LOCATIONS`, `PANS`, `TOOLS`, `goldRate()`, `priceOf()` | Source of existing find kinds, prices and location distributions; add equipment definition/config without changing existing prices or pan balance. |
| `src/i18n.js`, `src/help.js`, `LEESMIJ.md` | All visible text/hints in existing languages, including Dutch, English and Swedish. Update actual help. |
| `src/audio.js`, `src/scenes.js`, `src/scenelife.js`, `src/art.js`, `src/style.css`, `src/assets` | Existing ambient audio, current site/day/night look, existing UI styles and licensed art/hand assets. No alternate visual identity. |
| `tests/*.test.js` | Add deterministic Node suite extending current testing style. |
| `vite.config.js`, `netlify.toml`, `.github` | Preserve working build/deployment paths, especially the distinct 2D/3D GitHub Pages builds. |

The existing shell has a scene banner, `.pan-wrap`, `#pan` / `#pan-gl`, water button and `#controls`. Reuse its view region or introduce a sibling mount so only the active tool is visible and running. Preserve the existing CSS layout, Beek/Dorp/Stuga/Rugzak navigation and accessibility. Do not hijack the current pan controls when inactive.

Suggested new modules (names adaptable to repo conventions):

```text
src/sluice/
  config.js          # one tool: geometry, rates, units, tuning bounds
  session.js         # authoritative phases, transactions, serialization
  flow.js            # low-cost continuous/channel velocity field
  sediment.js        # classification, transport, capture, release, ledger
  view3d.js          # Three.js model, water, visual particle pools, hands
  input.js           # pointer/keyboard + optional calibrated sensors
  view2d.js          # lightweight Canvas fallback if WebGL unavailable
  ui.js              # localized phase-specific controls and indicators
tests/sluice-*.test.js
```

Prefer small pure functions; JavaScript ESM + JSDoc data contracts in the project's idiom. Do not install a second physics/rendering engine or introduce external runtime assets/network calls. You may extract genuinely shared math/material helpers only if this reduces duplication without regressions.

## 4. Authority, material economy and persistence (critical)

### 4.1 The actual existing hazard

**Current `Pan.scoop()` creates random finds from `LOCATIONS[...].table` and applies pan bonuses, volume and lamp/dog extras; if no gold was rolled it creates a gold grain. The XP zoned pan also creates a dust pool (and has its own dust collection pipeline).** Directly calling `scoop()` for a concentrate batch would fabricate gold. Calling it and replacing some arrays afterward is also fragile and may leave invented dust or sieve finds.

Implement a separate entry point, e.g. `Pan.loadConcentrate(batch, portion)`, that shares initialization/geometry setup if useful but NEVER runs the raw-scoop generation branch. Preserve `scoop()` behavior for ordinary panning unless the owner later requests rebalance. In concentrate mode:
- NO random find rolls, fallback grain, pan bonus, lamp/UV bonus, dog-find bonus, XP-generated dust, random hidden clay finds or accidental duplicated sieve finds.
- A lamp may expose a real existing find; a better pan may improve retention or handling but cannot add new finds.
- Dust is directly tied to the batch's actual retained dust units. Carefully adapt `dust.pool / loose / held`, `dustPend` and `collectDust()` to this source. If a pan cannot collect dust with its current mechanic, make the rule explicit and preserve uncollected dust for an appropriate pan or a legitimate recorded loss; do not silently invent or destroy it.
- Large classification rejects (including nuggets/relics) remain recoverable in the classifier/reject tray. They are never automatically destroyed or magically forced through a mesh.
- A source find identifier follows the material through every stage into the pan and inventory. Ordinary non-batch pan behavior remains unchanged.

### 4.2 Authoritative ledger

Use existing `FINDS` keys (dust, grain, flake, picker, nugget, etc.). Existing inventory is counts keyed by type and daily selling price; don't invent a mismatched “grams” system as if it were the game's current economy. For physical rendering use size/density attributes separate from existing game-value units.

Create each raw batch once, on a committed collection action. Use location-derived material distribution with a controlled RNG and fixed seed/PRNG state; reuse/extract compatible rolling logic, but scale by raw volume independent of the currently equipped pan. Initial balancing can use “pan-equivalent raw volumes” to stay compatible with the existing game. Don't consume a pan-volume bonus when collecting a raw bucket. Mark any new guarantees/extra rewards as explicit owner-approved balance decisions; default is none for sluicing.

A batch needs stable `batchId`, source location, random seed/state, volume, moisture, clay fraction, non-valuable material amounts and typed unique valuable parcels. Each parcel can represent multiple integer dust units with stable suballocation (no fractional inventory counts). Authoritative state owns each parcel exactly once. Cosmetic particles may be sampled/merged freely; changing render quality cannot change the authoritative result.

Example contracts (illustrative, adapt names and data structures):

```js
// Value units map to FINDS counts, not display geometry or kg.
RawBatch = {
  id, sourceLoc, seed, rngState, volumeUnits, moisture,
  material: { lightUnits, heavyUnits, gravelUnits, clayUnits, organicUnits },
  finds: [{ id, type, count, sizeClass, shapeClass, liberation, zone }]
};

SluiceSession = {
  version: 1, id, loc, phase, setup, sourceBatchIds,
  rawQueue, inTransit, capturedByPocket, classifierRejects,
  tailings, cleanupBucket, lost, remainingFeed,
  simTick, rngState, actionSequence
};

ConcentrateBatch = {
  id, sourceLoc, sourceSessionId, material,
  finds, processedParcelIds, status
};
```

Maintain exact integer find-unit conservation by type across these mutually exclusive states:
```text
input = raw/unfed + in-flight + mat/riffles + classifier rejects
      + collected concentrate + active-pan load + legitimately recovered
      + tailings/recorded losses
```
For bulk sediment use fixed integer mass/volume units or explicitly bounded numerical tolerance; no negative quantities or non-finite numbers. Assert ledger conservation at state transitions and in debug mode, for gold AND non-gold valued finds.

### 4.3 Save/load and transactions

The current save uses `localStorage` key `lilla-guldbacken-v1`, merges `fresh()` with saved values and supports an explicit reset guard. Maintain that key and backward compatibility. Add a versioned nested sluice object, equipment ownership and concentrate batches; normalize older saves and validate known IDs/types/ranges. Do not write a second competing wallet/inventory or a separate save timeline.

Save authoritative state on committed actions and meaningful checkpoints, including active batch, RNG, feed/transport/capture, classifier rejects, cleanup substep, pan portion and collection state. Save a bounded compact snapshot, not GPU buffers or thousands of cosmetic particles. Reconstruct visuals from state after reload. Pause simulation when hidden/inactive; no free offscreen throughput.

- Assign a stable transaction ID to each batch creation, transfer, cleanup and pan collection.
- Transfer source debit + destination credit + processed-ID record in a **single state mutation and save**. Collection retries are idempotent.
- Do not consume a batch until pan start succeeds. If the pan is interrupted, persist its authoritative content/accepted portions and recovered/lost units, or return only the unprocessed remainder to the batch.
- Switching tools, rerendering UI, playing animation twice, double taps, save/reload and resetting must not duplicate valuable material.
- Handle storage errors visibly; don't claim safe persistence if storage is unavailable. Reset clears all new state, respecting the existing no-save-after-reset behavior.
- Before travel, while a session holds material, offer “Opruimen en meenemen” or “Terug” (explicit discard requires confirmation and accounted losses). Never move a placed box silently, spawn a duplicate or abandon a hidden running simulation.
- Integrate with existing day/time, lamp consumption, shop price logic and stats exactly once per real action. Record processed raw volume separately from finished pan counts where useful; don't increment gold stats at capture/cleanup.

### 4.4 Progression

Add one purchasable standard sluicebox in the existing ironmonger/equipment shop and backpack selection. Proposed price: start around 3,500 kr **for tuning**, not an externally determined price; ensure accessible given the existing game balance. Include a scoop and basic cleanup bucket with the box so the feature is not blocked by multiple surprise purchases. Reuse existing classifiers `sieve` / `xpsieve`; if absent, allow slower manual removal. No price changes to existing equipment. Use real location names, location art and `LOCATIONS` configuration. Concentrate batches are not directly sellable as finished gold.

## 5. Interaction state machine

Use explicit guarded states and a single authority; no UI button should directly grant a find. Internal phases need not appear as a large stepper. The compact visible sequence can be **Plaatsen · Afstellen · Voeren · Uitspoelen · Opruimen**.

| State | Primary interaction | Exit / feedback |
|---|---|---|
| `idle` | Select sluice tool; inspect creek. | Place equipment at active location. |
| `placing` | Drag box within playable creek area; orient to local current; select support stones. | Ground contact, stable candidate, no invalid position. |
| `adjusting` | Raise/lower upstream/downstream end, level laterally; move diversion rocks, add ballast. | Water visibly enters, crosses mat and exits. Trial feed possible. |
| `preparing` | Scoop raw gravel into bucket, add water, break clay and classify. | Source batch committed; preview material, not contents of hidden gold. |
| `feeding` | Move scoop above inlet; hold/tilt for continuous finite release. | Refill, pause, adjust, inspect, clear outlet or rinse. |
| `rinsing` | Stop feeding; watch remaining light material clear. | Return to feed or prepare cleanup. |
| `lifting` | Bring catch bucket close, remove stabilizer, lift level through continuous motion. | Trapped material carried, spill if handled badly. |
| `cleanup` | Rinse box, release clips, remove riffles/screen, roll mat, rinse all sides. | Contents moved to catch bucket once per component. |
| `concentrateReady` | Inspect/store container; optionally pan now. | Stable concentrate batch in backpack; tool reusable. |

Inputs during transitions are gated; animate a consequence, not the transaction itself. Cancel/back/pointer loss releases controls immediately. Wrong technique leads to visible problems, not a random fail screen. Preserve partial progress.

### 5.1 Placement and tuning mechanics

Make the first view immediately understandable: inlet upstream, outlet downhill, rocks physically support aluminum channel. Define several plausible local flow sampling spots/patches per location with different depth/current; geometry and incoming current determine admissible box placement. If the existing pan environment has no navigable creek world, implement a small procedural **local worksite** inside its same interaction region instead of inventing a world map.

- Initial tuning: box longitudinal pitch about 5°, controllable roughly 0–12°, lateral roll about ±6°; clamp to geometry and believable rock positions.
- Drag support rocks or tap “Hoger” / “Lager” at an end; move a rock to redirect some stream water to the inlet. Ballast visibly rests on a side/structural part where feasible, not covering the capture field or blocking the very flow it is intended to secure.
- Placement affects inlet depth, orientation alignment, throughput and lateral distribution. No abstract water slider as the sole physical control.
- Show a small spirit-level/physical bubble or side-to-side observation aid if needed; don't advertise an all-knowing optimality score.
- Material buildup at the outlet increases downstream restriction. Player can move visible blocking stones/clear tailings, with a corresponding recovery of discharge.
- Allow a tiny sample feed. In good conditions gravel pauses briefly and advances; underpowered flow packs pockets, excessively fast flow bypasses them. Trial feed is real material, not an infinite source.

### 5.2 Feeding and preparation

- Bucket contains finite volume. Show fill state and scoop animation. One manageable session should take multiple scoop portions, not one click followed by a ten-second cinematic.
- Wet the raw batch using visible water; break clumps, rinse classifier, separate oversized stones. If large valuable objects remain above the mesh, keep them in a separately inspectable reject tray or route to pan; never roll another find.
- Use the scoop with familiar first-person hands, drag above the inlet, press/hold or tilt gradually. Release stops the feed instantly (after the existing in-flight grains settle/exit).
- Advantage of *wet-on-wet*: less dry clumping/float, better liberation and less abrupt turbidity. Unliberated gold travels with its clump until exposed.
- A scoop dipped into the stream constricts local inflow for that interval. Moving it away causes a short transient; a real simulated surge, not a preselected punishment.
- Overfeeding causes sediment load, reduced available pocket volume, burying, short-term turbidity and potentially lower recovery. Let normal flow clear excess rather than forcing instant cleanup.
- If material is exhausted, no fake feeding particles. If the inlet runs dry, feed stops or material piles up visibly and awaits water.

### 5.3 Cleanup

Cleanup is a memorable interactive task but should be concise enough for repeated play.
1. Let free material clear at a stable setting; don't blast the mat clean.
2. Bring the catch bucket beneath the box. Remove ballast without disturbing support.
3. Lift the upstream end/outlet in a coordinated near-level motion. During lifting the box is no longer a creek channel; standing water drains according to tilt and gravity. A spill moves actual parcels to loss or catch bucket depending on geometry.
4. Position above the bucket, pulse-rinse loose sediment from channel.
5. Unclip/remove riffle rack; rinse both sides. Remove expanded metal and rinse. Unroll/remove carpet/mat; visibly rinse it in catch water in both directions. Use discrete component-specific ledgers so repeated rinse cannot mint material.
6. Inspect remaining grit; allow additional rinsing. Transfer the exact remaining concentrate and any deliberately recovered classifier finds into persistent batches. Return empty sluicebox to equipment ownership; reset its pockets only after their contents are assigned.
7. “Concentraat in goudpan” opens current pan selection with a fixed amount; if more than pan capacity, take portions with separate transaction records. Normal existing pan sequence exposes particles and collects through existing hooks.

## 6. 3D art direction and camera (MUST)

### 6.1 Reference hierarchy

1. Existing game in this branch and the user's actual screenshots are the style authority.
2. Concept images illustrate desired composition and physical detail, not exact UI or a texture/background to paste into the game.
   - `Sluicebox-goudwinning in de beek.png` — primary visual direction.
   - `Goudzoeken in Ädelfors-beek.png` — mobile composition/reference.
   - `lilla-guldbacken-voor-na-landschap.webp` and `Schermafbeelding 2026-12-21 195000.webp`, `Schermafbeelding 2026-12-21 194801.webp`, `Schermafbeelding 2026-12-21 194133.webp` — existing game look.
3. Real prospecting principles from §2 determine physical geometry and animation. If a concept image has physically inconsistent water or tool geometry, correct it in 3D.

The workspace may not contain the reference PNGs/WebPs; use them if supplied alongside this brief. Do not block implementation on missing reference files; the visual criteria below are self-contained.

### 6.2 Composition

**Make the installation, not the HUD, the hero.** Reuse the current scenic banner, palette, typography and compact controls. In the interactive creek view render a three-quarter, first-person overhead worksite. Start at ~55–65° camera elevation above horizontal, matching the existing pan view's observed 60° baseline; choose the best framing through screenshots.

- Long axis mainly vertical or slightly diagonal on portrait; every end of the box and a little visible water before inlet and after outlet fit inside the viewport. Propose inlet upper/far in the sluice view, outlet lower/near. If the existing creek water shader/scene coordinates flow away from the player, either orient the box/camera to that actual flow (e.g. side-on or inlet near) or create a consistently transformed sluice-local creek flow direction. **Never show creek, channel, sediment and tailings flowing in contradictory directions.**
- The box fills about 65–85% of the usable interaction region along its major axis in portrait (initial composition target), with room for hands, scoop, a bucket and rock supports. Do not crop outlet or mat during feeding. Desktop should not look like a small centered phone screenshot.
- Establish spatial depth: near rim, side walls, rib edges, visible bottom under water, contact shadows, stone overlap and waterline. Avoid a floating trough, an almost perfectly overhead flat card, or excessive perspective distortion.
- Optional close-up on a chosen riffle pocket: smooth transition, physical angle, no reveal of hidden gold, return without resetting simulation. Use close-up/side view for adjustment and cleanup actions; only one renderer active.
- Respect existing game day/night lighting and equipped lamps; don't introduce an incompatible photorealistic HDR photo or a new visual theme.

### 6.3 Geometry and scale

Build original procedural meshes. Suggested conventional 90 cm long x 22 cm internal width, 5 cm wall height, inlet flares to ~34 cm over first ~18 cm; initial tuning; use consistent world/physical unit conversion (existing pan uses radius-normalized units). Model bevels, lip thickness, rivets, retaining clips and slight realistic wear. Use a straight flow channel with no impossible discontinuities.

Longitudinal zones:
- Flared polished-but-worn aluminum intake, shallow wetted riffled rubber indicator mat.
- Short smooth feed/liberation transition.
- Main capture bed: dark green/charcoal ribbed mat or carpet, open expanded-metal mesh and removable transverse riffle rack. Use 6–9 physically plausible riffles, depending on actual length; low profiles, protected pockets, open flow paths. Mesh sits on/above underlying capture material where physically plausible; not an opaque decorative checkerboard.
- Short discharge zone, open downstream lip, visible continuous outflow/tailings deposition.

Riverside stones are rounded, varied and wet, with moss/tinted shallows, no identical spheres arranged as tiles. Give brushed aluminum directional micro-roughness, realistic reflections/contact shadow, darker wet areas and restrained scratches. Rubber is matte and slightly specular when wet, with repeatable fine relief. Existing GLTF generic hands in `src/assets/models` are already used by the pan; reuse licensed rig/assets and sleeve colors, without importing third-party hands or generating photoreal human cutouts. Natural grip, no hand/mesh interpenetration, no rigid motion floating above handles.

### 6.4 Water — the difference between average and exceptional

Render as a shallow transparent moving volume/surface with the existing aesthetic: natural reflections of sky/trees, subtle refractive distortion or efficient depth-based approximation, refracted submerged stones, moving caustic accents and specular glints. Use existing shader code and light parameters where appropriate. No flat opaque cyan strip, white noise everywhere, infinitely scrolling generic texture, or giant exaggerated foam.

- Use a single world-to-sluice transform, matching inlet/outlet normals, and a single simulation-derived flow description for the creek/intake/channel/outlet.
- Handle intersections properly: water covers wet surfaces but does not render through opaque metal walls, through dry mud or as two intersecting water planes. Clip/mask creek surface within the tool where necessary, while preserving physically submerged regions and contact lines.
- Model flow depth/velocity changes, draw surface deformation around riffles, show longitudinal streaks over each crest and small localized turbulent swirls behind it. Low flow looks shallow/slow or backed up based on obstruction; too-high flow visibly sheets over pockets. Bubble and foam emission only at plausible turbulence/discharge points.
- Introduce local diffuse brown sediment plumes with advection and decay; don't globally tint the whole screen. Outlet plume disperses into creek; visible displaced sand builds tailings by approximate volume.
- Water sheen on wet metal and moist gravel, physically plausible falling grains/spatter. A clean bed can be seen through clear water. Gold should be rare tiny irregular warm glints at correct scale, often hidden below black sand; no golden glow or piles.
- Use existing water rendering strengths: `pan3d.js` has procedural noise, sky/canopy reflection, Fresnel term, caustics, sediment and pouring sheets, plus day/night and lamp uniforms. Extract/reuse only where appropriate. The sluice has flowing open-channel water, not the pan's horizontal contained water and lip spill.

## 7. Physically inspired simulation design

### 7.1 Coordinate system and units

Define sluice-local `s` = downstream distance in meters (0…L), `x` = cross-channel, `h` = elevation above local bed. Positive streamwise velocity always downstream. Keep scene-space and pan-normalized coordinates separate using an explicit transform. Geometry data (bed, width, riffles, supports, matrix) is shared by simulation and view. Model parameters in SI units where useful; game time and material ledger use their own documented units. Never assume a visually magnified particle radius is a real-world radius.

### 7.2 Flow field: cheap but credible

Do NOT run full CFD/SPH or thousands of rigid bodies on phones. A stable quasi-steady open-channel model with local pockets is appropriate. Use a small longitudinal grid (e.g. 32–64 cells), 2–5 lateral bands, per-pocket flow values and interpolated queries. Update setup-dependent field on changes/low-rate ticks; update feed/obstruction/depth and transient state each simulation tick. Use fixed-step, reproducible simulation at 30 or 60 Hz with bounded accumulator and interpolation.

Inputs: measured/cached local inlet depth and velocity, alignment cosine, channel slope and roll, available width, inlet diversion/stones, outlet obstruction, sediment fill, scoop blockage, water depth. Calculate bounded available inflow Q, cross-section A(s), approximate mean velocity u(s) = Q/A(s) with loss terms/roughness and slope/backwater effects; avoid divide by zero. A blocked outlet can increase depth and reduce effective transport, not simply increase speed everywhere. A constricted inlet may reduce Q; removing it introduces a finite transient. Use gradual temporal relaxation to avoid oscillations, clamp water depth/flow to geometry and guard non-finite outputs. Low/no flow reduces downstream transport. Ensure any overflow is routed to a consistent spilled-water region if supported.

For each riffle pocket create a local **recirculation field** shaped by crest height, inter-riffle distance, relative water depth, mean velocity, turbulence and sediment packing. A simplified elliptical vortex/signed analytic curl field with forward flow near the surface and weak upstream component close to the bed is sufficient. Blend smoothly across region edges; keep vectors bounded. Good flow is strong enough to clear light material while pockets still have protected near-bed flow. Very high depth/speed or poor geometry may weaken usable capture; very low flow allows packing.

Use shared authoritative `sampleFlow(s,x,h)` / depth/eddy/cell descriptors for transport AND rendering: same direction, speed class, turbulence and affected pocket matter. GPU streaks and bubbles may approximate rather than individually follow the CPU parcels, but must respond to its state.

### 7.3 Sediment classes and transport

| Class | Representative density (kg/m³) or behavior | Simulation notes |
|---|---:|---|
| Water | ~1,000 | Stream reference |
| Quartz/light sediment | ~2,650 | Rolling/saltation/suspension; usually exits |
| Magnetite-rich black sand | ~5,200 for magnetite | High-density fraction, competes for capture volume |
| Gold | ~19,300 for pure gold | Strong density advantage, but fine/flat flakes behave differently |
| Clay/clumps | variable/cohesive | Require wetting and break-up; may carry hidden gold |
| Organic debris | variable, may float | Separate visual class, potential obstruction |

Density values are nominal physical references, not sufficient alone to predict capture. Characterize each class by effective radius/shape, buoyancy, drag, settling velocity, surface friction and liberation. Match existing find categories. For isolated very small approximately spherical particles in the low-Reynolds regime, Stokes settling v = (rho_p-rho_w) g d²/(18 mu) is a useful scale; it is not valid for all gravel or flat gold. Use capped shape-dependent settling/drag approximation or a documented wider-regime formula. Effective bed shear rises with flow energy; motion/erosion thresholds depend on size, density, shape and cover. Avoid magical magnetism or particles instantly teleporting to riffles.

Representative parcel update:
```text
sample local velocity, depth, eddy and shelter
update velocity toward local water velocity using drag + submerged gravity
apply settling, near-bed friction/rolling/saltation
resolve collision against bed, walls and riffle profile
allow transient residence within pocket recirculation and protected mat
evaluate capture using liberated state, settling, pocket capacity, near-bed shear
if captured: assign exact material/find parcel to pocket (visible position may be sampled)
if bed shear/packing/surge is unfavorable: remobilize actual captured parcel
if crosses outlet or spills: transfer to tailings/loss, exactly once
```

Use substeps/swept collision or conservative cell transition bounds to prevent tunneling through riffles at high speed. Visual material should briefly “hit, stick, flow” rather than all gravel moving at identical speed. Light and heavy fractions differ statistically; exact outcome depends on setup, not predetermined by material type alone.

### 7.4 Capture, packing and tailings

Keep individual pockets/cells with a finite capacity and per-class mass. Evaluate preferential retention with bounded calibrated rate/hazard or deterministic per-parcel tests. If using a rate k per second, event probability over dt is `1 - exp(-k*dt)`; do not reroll per rendered frame. Release rates depend on near-bed shear, deposit exposure and surge; protect some buried particles, but excessive filling reduces useful capture. Capacity cannot be exceeded invisibly. Released material re-enters transport, not deleted or duplicated; it may be recaptured downstream.

- Use visible layering: scattered sand gathers, clears, exposes moving heavy sand. Mat texture/instances become obscured near packed cells.
- Under well-adjusted conditions, recoverable coarse/heavy material tends to concentrate earlier; fine grains may travel farther. Do not hardcode a fixed percentage or guarantee that the first riffle always wins. The capture pattern should emerge from opportunity/flow.
- Tailings accumulate where discharged light material actually exits; after capacity threshold outlet obstruction rises. Clearing action moves tailings aside and records any valuable losses honestly.
- Allow ordinary empty and poor batches, not every scoop showing gold. Gold may remain hidden until final pan. Overall game balance should be validated statistically against existing pan equivalents and tuned in config.

### 7.5 Dual fidelity model

Use bounded CPU authoritative parcels (unique valued finds + aggregated bulk cells), separate cosmetic instanced particles (gravel, suspended grit, black sand, tiny bubbles). A parcel can have a visual representative; many tiny grains can be rendered by batched points/instancing or a dynamic deposit mesh. Don't calculate valuable rewards from GPU pixel positions. Seed game randomness separately from cosmetic RNG so disabling animations or lowering quality never changes gold results. Material visualization still needs to reflect authoritative transport/capture; it must not be a canned loop.

## 8. Input, UI, sound and accessibility

### 8.1 Existing input integration

`main.js` currently routes `onMotion()` to pan shake/taps and `onOrient()` to pan tilt/side plus scoop water; it requests sensor permission and manages `baseBeta`. Route input **only to active tool and active phase**. When sluicing normally, phone tilting must not rotate a box pinned to rocks. Optional motion can tilt held scoop or held box during cleanup; use calibrated neutral pose, dead zones, smoothing and bounds. Pointer/keyboard fallback works if sensor permission denied, API absent or phone held fixed.

For direct manipulations use pointer capture, explicit targets and world-space raycasting. Don't allow accidental swipes to navigate away or trigger a feed when dragging a support rock. Support cancel, lostpointercapture, blur and visibility changes. Inactive canvases, handlers and loops are disabled. Keep navigation accessible outside the canvas. Provide button alternatives for drag and tilt, readable labels, at least ~44 CSS px touch targets, clear focus and reduced-motion behavior.

### 8.2 UI language

Use original colors, Nunito font, compact buttons, existing `.steps`, `.controls` styling, meters and toast behavior. Localize via `t()`, `i18n.js` and existing keys, not hardcoded Dutch strings. Sample Dutch labels (translate naturally to English/Swedish):

- Tool: Goudwasgoot / Sluicebox; Vangmat; Riffles; Concentraat.
- Actions: Plaatsen, Afstellen, Steunsteen verplaatsen, Vullen, Natmaken, Zeven, Materiaal toevoegen, Stop voeren, Doorstromen, Inspecteren, Uitloop vrijmaken, Opruimen, Mat uitspoelen, Concentraat in goudpan.
- Context hints: “Het zand blijft achter de riffles liggen. Probeer iets meer stroming.” / “Het materiaal schiet door de goot. Verminder de stroming of helling.” / “Laat het lichte materiaal eerst wegspoelen.” / “Houd de goot zo horizontaal mogelijk boven de emmer.”

Only show relevant current controls, mild flow/bed-load indicator and remaining raw volume. Beginner hints may describe observed conditions; do not provide a permanent numerical answer. Advanced mode may hide hints. Debug-only view can show actual Q/depth, pocket states, class counts, loss and conservation residual. No visible “recovery %” or instant jackpot animation.

### 8.3 Audio

Use current `audio.js` mute/vibration/unlock conventions. Ambient creek and forest remains calm; water intensity/pitch changes with throughput and outlet turbulence, gravel taps metallic walls as it enters, short scoop/water splashes, subtle cloth/metal rinse and clip clicks. No machinery noise for gravity feed, no constant loud gravel loop when no gravel moves. Stop/fade sluice loops on leave, hide or switch; preserve user settings and browser autoplay restrictions.

## 9. Lifecycle, performance and robustness

- One active simulation/renderer animation loop in Beek, lazy-load Three.js sluice view similarly to `apply3d()`. Cancel pending async mounts via generation token when switching modes. Start/stop/dispose symmetrically; no duplicated `requestAnimationFrame`, listeners or audio.
- Handle WebGL creation failure/context loss with lightweight 2D work view or clear user-controlled fallback; preserve all authoritative session state. The existing 2D/3D setting remains respected. Do not force 3D or break regular panning. A functional Canvas 2D sluice fallback can reuse the same physics and button workflow, depicting the longitudinal channel, moving sediment and capture pockets clearly; visual fidelity lower, results identical.
- Pool particles/arrays and meshes, reuse geometries/materials, use `InstancedMesh`/points, avoid per-particle allocation/draw calls, avoid costly full-screen refraction passes on low tier. Clamp device pixel ratio based on profiling; adapt render particle count, shadow and water detail without affecting simulation.
- Budget initial target ~1,500–3,000 visible material particles on high tier, ~400–900 low tier, with pooled bulk deposition; adjust after profiling. CPU authoritative update must remain bounded regardless of feed duration. No unbounded tailings lists, timers or hidden GPU resources.
- Test mobile portrait at 358×612, 390×844, an Android-size viewport and suitable desktop (also narrow landscape); controls must not cover critical tool areas, content must not clip, pinch/scroll should not break feed, support browser/PWA safe-area insets.
- Target 60 FPS on capable devices, at least stable 30 FPS on representative supported phones with quality adaptation. Record measured frame time/device; don't report target as measured if not tested. No noticeable long freezes during setup, feed, pan handoff or cleanup. No accumulation of resources over repeated tool switches.
- Use testable pure model, fixed timestep, seedable RNG and deterministic command replay. A bounded catch-up time avoids a simulation burst after return to foreground.
- Keep existing game offline-friendly/static; no external model/CDN dependency. Retain Vite output and current Netlify/GitHub Pages compatibility.

## 10. Implementation sequence (recommended)

Complete each vertical slice before refinement. Do not stop after rendering a static box.

1. **Inspect/baseline** — record branch/commit, dirty files, current test/build status; inspect relevant data, save hooks, pan dust and UI/state lifecycle. Define concrete integration names based on existing source. Do not change working pan behavior during inspection.
2. **Ledger + state machine** — deterministic batch and setup commands, ownership/save migration, idempotent transfers, unit tests. Include existing inventory/economy seams.
3. **Playable model first** — local stream field, pockets, classified feeds, capture/release, outlet restrictions, cleanup, concentrate handoff. Debug/pure test fixture with known raw composition. Make the whole loop playable with simple view early.
4. **3D worksite** — original geometry, existing river materials/lighting/hand rig, water connected to flow, particle visualization, input/camera. Get correct visual behavior for 3 setup cases before extra polish.
5. **Full UI and polish** — existing navigation, shop/backpack, localization, accessibility, optional motion, audio, cleanup interaction. Improve textures, camera and water with comparison to owner reference images.
6. **QA and tuning** — run complete regression/test matrix, tune game economics and recovery behavior, repeat desktop/mobile captures. Test context loss and repeated transitions, then produce verified production build. Document decisions and remaining limitations in a concise change summary.

## 11. Acceptance criteria & reproducible tests

### 11.1 Automated tests (MUST)

Use existing `node --test tests/*.test.js`. Add pure fixtures with known IDs/type counts, multiple seeds for probabilistic comparisons, deterministic command streams and invariant assertions. Report actual results.

| ID | Scenario | Required outcome |
|---|---|---|
| M01 | Same seed + same inputs replayed | Same authoritative ledger and outcomes, irrespective of FPS/render tier. |
| M02 | No gold sample / empty sample | No invented gold (including empty XP dust). Feeding empty bucket produces nothing. |
| M03 | Seeded mix run through setup, feed, mat, cleanup, pan | Exact find-unit conservation by type at each stage. |
| M04 | Well-adjusted vs too-low / too-high flow, same input | Correct condition clears light sediment; low packs; high increases fine-gold mobility/loss in aggregate, not hardcoded guaranteed recovery. |
| M05 | Slow small feeds vs overload | Loading/occlusion rises with overload, retention of valuable material generally worsens on ensemble. |
| M06 | Wet classified vs dry cohesive mix | Meaningful differences in liberation and obstruction; no invented finds. Oversize valuable rejects remain accounted for. |
| M07 | Side tilt, ballast, blocked outlet, scoop obstruction | Real changes in local flow, depth, distribution and transient behavior; valid finite states. |
| M08 | Captured parcel dislodged during surge | Parcel moves to transit/recapture/tailings, not cloned or teleported. |
| M09 | Careful vs badly tilted lift; repeated component rinse | Spills enter accountable destination, component cannot be emptied twice. |
| M10 | Save/reload at placement, active feed, captured state, lifting, each rinse, stored concentrate, loaded pan, partial recovery | Correct restoration/remaining content and zero duplication. |
| M11 | Repeat callbacks, double-click, rerender, travel, tool switch, failed mount/storage | At most one legal transfer per transaction; no loss without explicit simulation/discard; no hidden processing. |
| M12 | Old save, language change, reset | Existing possessions/settings/stats preserved on migration; reset clears all state and does not restore old save. |
| M13 | Normal pan, XP pan, classifier, pet/lamp extras unchanged | Existing raw-scoop game regressions pass; special concentrate mode suppresses source creation only in that mode. |
| M14 | Pan portion splits / dust / rejects / non-gold finds | Exact integer counts, legitimate existing prices and collection hooks; no unknown inventory keys or rounding minting. |
| M15 | Degenerate setup, no water, bounds, invalid save, long run | No NaN/negative mass, no runaway state or infinite loop; validated recovery or explicit fail-safe. |

A test should assert conservation, not just a renderer snapshot. Include quantitative comparative results from repeated identical-fixture scenarios; select useful tuning ranges without pretending to have calibrated field data.

### 11.2 Visual/interaction tests (MUST)

Capture live application screenshots, not generated concept art, at desktop and small mobile portrait:
1. Box placed in natural stream, intake/outlet complete and realistic;
2. Good flow with several riffle eddies, sediment sample visible;
3. Weak flow/packed bed after overfeed and stronger wet flow clearing it;
4. Excessive flow (real directional change, visible exiting sediment);
5. First-person scoop feeding and realistic plume;
6. Close inspection (tiny scale, no exaggerated gold);
7. Level lift and mat rinse into bucket;
8. Existing gold pan loaded with concentrate from completed session.

Manually verify that water flows in the same direction as gravel, bottoms show through clear water, supports contact actual stones, no mesh clipping/floating hands, no impossible water crossing walls, no stale controls, labels fit on mobile, water and particles respond to tuning, and audio is muted when requested. Check 2D fallback, night, sensor denied/no sensor, navigation, persistence and repeated tool switching. No broken console errors.

### 11.3 Build and deployment handoff

Observed `package.json` scripts:

```sh
npm ci
npm test
npm run build
npm run preview
```

Use the local environment and existing CI conventions. Confirm actual build output (typically `dist/`; verify config and `netlify.toml`), its assets and base paths on the intended deploy target. Do not alter Pages/Netlify publication or overwrite a working hosted version. Provide production-ready static build; if requested, package only the correct deployable contents for Netlify, excluding node_modules/secrets. Preserve source, tests and reproducibility.

## 12. Definition of done / final report

- One convincing conventional gravity sluicebox is purchasable/selectable, set up in the same Beek experience, works with finite material, actual controllable flow, pocket capture and believable cleanup.
- Concentrate is a persistent object that feeds the existing real pan simulation without any new hidden finds; only final recovered items enter current inventory/economy.
- Correct visual hierarchy, transparent responsive water, visible eddies/sediment, wet materials, hands/tools and no major rendering artifacts; existing atmosphere and layout preserved.
- Mobile and desktop interactions work, optional sensors and fallback verified to available extent, save migration and regular panning regressions pass.
- Existing build/test workflow passes. Provide actual commands/results, changed file list, tuning choices and limitations. Include screenshots demonstrating real implemented states and how to launch/play.
- Do not claim real-world calibrated hydraulic accuracy, true CFD, device FPS or untested compatibility. This is a credible prospecting simulation informed by practice, not professional engineering equipment validation.

**Final quality bar:** an experienced gold prospector should recognize the sequence and the reasons that good/bad technique produces different results; a new player should discover that by watching the water and sediment rather than reading a numerical reward meter. Make the real cleanup and final pan the emotional payoff.
