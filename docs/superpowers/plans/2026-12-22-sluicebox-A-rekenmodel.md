# Sluicebox A: het rekenmodel — bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een volledig rekenmodel van de goudwasgoot (ruw grind, stroming, sediment, vangen en loslaten, opruimen, concentraat) dat zonder scherm met `npm test` te bewijzen is.

**Architecture:** Pure ES-modules in `src/sluice/`, zonder iets uit de browser en zonder `Math.random`: al het toeval komt uit een eigen generator met opgeslagen toestand. Eén sessie-object is de enige waarheid; opdrachten (`apply`) en vaste tijdstappen (`tick`, 30 per seconde) veranderen het. Waardevolle vondsten zijn losse pakketjes met een vast nummer die op elk moment op precies één plek zijn; zand en grind zijn hele eenheden per vakje. Het beeld (plan C) leest dit model alleen.

**Tech Stack:** JavaScript ES-modules met JSDoc, `node:test`. Geen nieuwe pakketten.

**Spec:** `docs/superpowers/specs/2026-12-22-sluicebox-specificatie.md` (§2, §4, §5, §7, §11.1) en `docs/superpowers/specs/2026-12-22-sluicebox-besluiten.md` (gaat voor).

## Global Constraints

- Tak `LillaGuldbacken_sluicebox`. Niets pushen. Bestaande bestanden buiten `src/sluice/`, `tests/sluice-*.test.js` en `tools/sluice-report.mjs` niet wijzigen (uitzondering: niets; plan B doet de inbouw).
- Geen `Math.random`, geen `Date`, geen `performance` in `src/sluice/`. Zelfde zaad + zelfde opdrachten = zelfde uitkomst, ongeacht beeldsnelheid.
- Vondsten gebruiken alleen sleutels uit `FINDS` (`src/data.js`). Aantallen zijn hele getallen. Er wordt nooit een vondst bijgemaakt na het vullen van de emmer: geen noodkorrel, geen panbonus, geen lamp- of hondbonus.
- Behoud per soort, op elk moment: `ingevoerd = emmer + onderweg + vakken + zeefbak + opvangemmer + concentraat + uitloop (tailings) + gemorst`. Geen negatieve of niet-eindige getallen, nergens.
- Eenheden in het model: meters, seconden, m/s; zand en grind in hele "korrels" (1 pan-inhoud = 1000 korrels).
- Commentaar en testnamen in het Nederlands, in gewone taal, zoals de rest van het project. Namen van functies en velden in het Engels, zoals hieronder.
- De getallen onder "begin-afstelling" zijn startwaarden. Een taak mag ze bijstellen om zijn tests te halen, maar meldt elke wijziging met de reden.

## Het model in het kort (geldt voor alle taken)

**Goot** (`SLUICE` in `config.js`): lengte `L = 0.90`, binnenbreedte `W = 0.22`, wandhoogte `wall = 0.05`, inloop verbreedt naar `0.34` over de eerste `0.18` m. Zones langs `s` (0 = inloop, `L` = uitloop): inloop met ribbelmat `0–0.18`, overgang `0.18–0.24`, vangbed `0.24–0.84` met 8 riffles (hart op hart `0.075`, hoogte `0.012`), uitloop `0.84–0.90`. Vakken (`pockets`): 1 ribbelmat + 8 achter de riffles = 9, elk met `capacity = 400` korrels. Rooster: 45 cellen van `0.02` m; 3 banen in de breedte.

**Opstelling** (`setup`): `zUp`, `zDown` = hoogte van de bodem van de goot bij inloop en uitloop ten opzichte van het wateroppervlak ter plaatse (negatief = onder water); `roll` in graden (±6); `yaw` in graden (scheef op de stroom, 0–60); `divert` 0–1 (stenen die water naar de inloop leiden); `ballast` ja/nee. Werkplek (`site`): `{ depth, speed, drop }` van de beek op die plek; `drop` is het verval: hoeveel het wateroppervlak bij de uitloop lager ligt dan bij de inloop. Helling `pitch = asin((zUp − zDown + site.drop) / L)`, begrensd op 0–12°. Een plek met weinig verval laat dus geen steile goot toe zonder de inloop droog te tillen of de uitloop te verdrinken: dat is de afweging bij het kiezen van een plek.

**Stroming** (`flow.js`, begin-afstelling):
- Waterhoogte op de inlooprand `hIn = clamp(−zUp, 0, wall) × (1 + 0.5 × divert)`, hooguit `wall`.
- Doel-debiet `Qdoel = 0.34 × hIn × (0.9 × site.speed × cos(yaw) + 0.35 × √(g × hIn)) × (1 − 0.75 × scoopBlock)`.
- Het echte debiet `Q` loopt naar `Qdoel` toe met tijdconstante 0,6 s. Water dat een ondergedompelde schep tegenhoudt, hoopt zich op (`pond`, m³) en komt na het weghalen in ongeveer 0,5 s extra door de goot: een echte, eindige golf.
- Per cel: breedte `w(s)`, `q = Q / w`, normale diepte `h = (q × n / √S)^0.6` met `S = sin(pitch)` (ondergrens 0.004) en ruwheid `n = 0.035`; snelheid `u = q / h`. Diepte is nooit meer dan `wall`: wat er niet in past, stroomt over de rand (`overflow`).
- Stuwing: een verstopte uitloop maakt het water daar dieper, `h × (1 + 2.5 × outletBlock)`, aflopend stroomopwaarts. Ligt de uitloop onder het water van de beek (`tail = max(0, −zDown)`), dan staat daar een vlakke plas: de diepte is minstens `tail − S × (L − s)`. Meer diepte bij gelijk debiet betekent lagere snelheid.
- Scheef (`roll`): de drie banen krijgen diepte `h ± tan(roll) × x` (niet onder 0) en een deel van het debiet naar rato van `diepte^(5/3)`.
- Schuifsnelheid uit de wrijving van het stromende water, niet uit de bodemhelling: `uStar = √g × n × u / h^(1/6)`. In vrij stromend water is dat gelijk aan `√(g × h × S)`; in opgestuwd, traag water wordt het kleiner (traag water laat sediment liggen). Per vak: `bedFactor = (0.2 + 0.25 × f²) × (1 + 0.6 × max(0, h / (4 × riffelhoogte) − 1))`, hooguit 1, met `f` de vulgraad; de bodemsnelheid in het vak is `uStarPocket = uStar × bedFactor`. Een leeg vak onder ondiep water is goed beschut; een vol vak of een dikke waterlaag die eroverheen schiet niet.
- Zonder ballast en met `u > 1.2` of `|roll| > 4` verschuift de goot: `roll` en `yaw` lopen elke seconde een beetje weg (vast patroon uit de generator).

**Sediment** (`sediment.js`): soorten met dichtheid en korrel: licht zand (2650, 0.8 mm), zwart zand (5200, 0.4 mm), grof grind (2650, 12 mm, alleen als er niet gezeefd is), kleiklont (1900, 15 mm). Vondsten: goud 19300 met korrel stof 0.1 mm (plat, vormfactor 0.4), korrel 1 mm, vlok 2 mm (plat, 0.5), picker 4 mm, klompje 8 mm; overige vondsten met een redelijke dichtheid (granaat 4000, kwarts en amethist 2650, koper 4200, magnetiet 5200, fossiel 2700, munt 8900, kraal 2500, meteoriet 7800) en korrel 6–10 mm.
- Bezinksnelheid: Stokes `(ρ − 1000) × g × d² / (18 × 0.001)` maal vormfactor, begrensd door `√(4/3 × (ρ/1000 − 1) × g × d / 1.0)`.
- Beweeglijkheid: `theta = uStar² / ((ρ/1000 − 1) × g × d)`; drempel `thetaC = 0.05` (platte deeltjes 0.035).
- Onderweg schuift een deel van de korrels per stap een cel verder: snelheid `u × 0.6` voor licht, `u × 0.35` voor zwart zand, `u × 0.15` voor grind en klonten (alleen als `theta > thetaC` in de hoofdstroom, anders blijven ze liggen en vullen ze de goot).
- Vangen boven een vak: kans `1 − exp(−ws × open × dx / (u × h))` per cel, waarbij `open = (1 − f²) / (1 + lading / 150)` en `lading` de korrels zijn die op dat moment in de cel onderweg zijn. Volle vakken en een overladen stroom vangen slecht.
- Loslaten uit een vak: per seconde `0.8 × max(0, theta_vak / thetaC − 1) × blootstelling`, met `theta_vak` berekend met `uStarPocket`. Zwaar materiaal ligt onderin: voor goud is de blootstelling `(1 − f) × 0.5 + 0.1`, voor zwart zand `0.6`, voor licht zand `1`. Tijdens een golf telt de hogere snelheid gewoon mee.
- Zwart zand verdringt licht zand uit een vol vak (één op één).
- Hele korrels, geen breuken: per cel en soort een restteller die doorschuift, zodat er nooit iets bijkomt of verdwijnt.
- Wat voorbij `s = L` komt, gaat naar de uitloop (`tailings`). De hoop daar blokkeert de uitloop: `outletBlock = min(1, tailingsKorrels / 6000)`. Vrijmaken zet de hoop opzij (`tailingsCleared`), de vondsten erin blijven verloren maar geboekt.
- Vondsten in klei reizen met hun klont mee tot die breekt (kans 2% per seconde in stromend water); een klont die de uitloop haalt, neemt zijn vondst mee.

**Toeval:** kansen worden per vaste tijdstap getrokken uit de generator van de sessie, in vaste volgorde (vondsten op nummer). Kans over een stap van `dt` bij tempo `k` per seconde is `1 − exp(−k × dt)`.

## Review Focus

1. Een emmer zonder goud, of een lege emmer: nergens in de keten mag goud of stof ontstaan (ook niet door afronding). (Taak 1 en 5)
2. Halverwege een stap opslaan en herstellen, dan verder spelen: de uitkomst moet gelijk zijn aan doorspelen zonder opslaan. (Taak 4)
3. Onmogelijke opstelling (inloop boven water, helling 0, alles scheef, uitloop dicht) en een uur lang laten lopen: geen NaN, geen negatieve aantallen, geen vastloper. (Taak 2 en 3)
4. Dezelfde spoelopdracht of dezelfde overdracht twee keer (dubbel tikken): er komt niets dubbel in de emmer. (Taak 4 en 5)
5. Heel veel in één keer voeren (de hele emmer in twee seconden): de goot loopt vol en vangt slecht, maar de boekhouding blijft kloppen. (Taak 3)

---

### Task 1: instellingen, toeval, ruw grind en boekhouding

**Files:**
- Create: `src/sluice/config.js`, `src/sluice/rng.js`, `src/sluice/batch.js`, `src/sluice/ledger.js`
- Test: `tests/sluice-batch.test.js`

**Interfaces — Produces:**

```js
// config.js
export const SLUICE;            // alle getallen uit "Het model in het kort": geometry, pockets, classes, finds, tuning, TICK = 1 / 30
export const BULK = ['light', 'heavy', 'gravel', 'clay'];
export const PAN_UNITS = 1000;  // korrels per pan-inhoud
export const BUCKET_PANS = 6;   // pan-inhouden per emmer
// rng.js
export function makeRng(seed);  // { next(): [0,1), int(a, b) inclusief, pick(tabel met gewichten), state: getal (lezen en zetten) }
export function seedFrom(text); // vaste hash van een tekst naar een geheel getal
// batch.js
export function createRawBatch({ id, loc, seed, pans = BUCKET_PANS });
//  → { id, loc, seed, pans, moisture: 0, broken: 0, classified: false,
//      bulk: { light, heavy, gravel, clay },
//      finds: [{ id, type, count, inClay, oversize, order }] }   // order = vaste plek in de emmer, 0..1
export function wetBatch(batch, amount);          // moisture omhoog, hooguit 1
export function breakClay(batch, rng);            // broken omhoog; bevrijdt vondsten uit klei naar rato; geeft het aantal bevrijde vondsten
export function classify(batch, sieve);           // sieve: 'none' | 'sieve' | 'xpsieve' → { rejects: { gravel, finds: [...] } }; zet classified
// ledger.js
export function countByType(finds);               // { type: aantal }
export function totals(session);                  // { type: { bucket, transit, pockets, rejects, catchBucket, concentrate, tailings, spilled } }
export function assertConserved(session);         // gooit een fout met de soort en de aantallen als input ≠ som
```

Regels voor `createRawBatch`: per pan-inhoud `randInt(loc.finds[0], loc.finds[1])` trekkingen uit `LOCATIONS[loc].table` (zoals `Pan.scoop()` in `src/pan.js` rond regel 228–241, maar zonder panbonus en zonder noodkorrel), plus `randInt(26, 34)` stof per pan-inhoud, samengevoegd tot pakketjes van hooguit 12 stof. Per pan-inhoud zand en grind: licht 760–840, zwart 40–80, grind 80–120, klei 30–50. `inClay`: elke vondst met kans 0.25. `oversize`: klompje, fossiel, munt, kraal, meteoriet, granaat, kwarts, amethist, koper, magnetiet (alles van 6 mm en groter). `classify` met een zeef haalt al het grind en de te grote vondsten eruit naar `rejects`; zonder zeef blijft alles in de emmer. `breakClay` werkt alleen op nat materiaal (moisture ≥ 0.5): elke keer breekt 60% van wat nog vastzit, de derde keer alles.

- [ ] **Stap 1: tests schrijven**
  - zelfde zaad → gelijke emmer (diepe vergelijking); ander zaad → andere emmer.
  - voor alle vier de plekken en 50 zaden: alleen bekende soorten uit `FINDS`, hele aantallen ≥ 1, nummers uniek, `order` in [0, 1).
  - een plek met een tabel zonder goud (proeftabel `{ quartz: 1 }` via een tweede argument of een testplek) levert wel stof maar geen korrel: er bestaat geen noodkorrel. Met `pans: 0`: geen vondsten, geen korrels.
  - `classify(batch, 'sieve')`: daarna geen `oversize` vondst en geen grind meer in de emmer; de som van emmer en zeefbak is per soort gelijk aan ervoor.
  - `breakClay` op droog materiaal bevrijdt niets; nat, drie keer: geen enkele vondst zit nog in klei; aantallen per soort onveranderd.
  - `makeRng`: toestand opslaan, 100 getallen trekken, toestand terugzetten → dezelfde 100 getallen.
- [ ] **Stap 2:** `npm test` → de nieuwe tests falen omdat de bestanden ontbreken.
- [ ] **Stap 3:** de vier bestanden schrijven. Generator: mulberry32.
- [ ] **Stap 4:** `npm test` → alles groen (ook de 107 bestaande tests).
- [ ] **Stap 5: commit** "Sluicebox: ruw grind, toeval met vaste toestand en de boekhouding".

### Task 2: de stroming

**Files:**
- Create: `src/sluice/flow.js`
- Test: `tests/sluice-flow.test.js`

**Interfaces:**
- Consumes: `SLUICE` uit Taak 1.
- Produces:

```js
export function newFlowState();                       // { Q: 0, pond: 0 }
export function computeFlow(state, setup, site, bed, dt);
//  bed: { fill: [9 vulgraden 0..1], outletBlock: 0..1, scoopBlock: 0..1 }
//  → werkt state.Q en state.pond bij en geeft
//  { Q, pitch, overflow, cells: [{ s, w, h, u, uStar, pocket: index of -1 }],
//    pockets: [{ bedFactor, uStarPocket, h, u }], bands: [3 × { depthFactor, share }], dry: boolean }
export function sampleFlow(field, s, x, hRel);        // { u, v, w, depth, turbulence, pocket } — vloeiend tussen cellen, begrensd
```

- [ ] **Stap 1: tests schrijven** (vaste werkplek `{ depth: 0.12, speed: 0.6, drop: 0.10 }`, standaardopstelling `zUp = −0.03`, `zDown = zUp + drop − L × sin(5°)` (ongeveer −0.008), `roll = 0`, `yaw = 0`, `divert = 0`, lege vakken; eerst 5 s laten inlopen met `dt = 1/30`):
  - standaard: `Q > 0`, in het vangbed `0.5 < u < 1.5` en `0.015 < h < 0.05`, niet droog, geen overloop.
  - inloop boven water (`zUp = +0.01`): `Q = 0`, `dry` waar, alle getallen eindig.
  - meer verval op de plek bij dezelfde hoogtes (`drop` zo dat de helling 9° is) → hogere `u` en hogere `uStar` in het vangbed dan bij 5°; minder verval (2°) → lager.
  - de uitloop 6 cm onder het beekwater laten zakken (`zDown = −0.06`) → in de laatste vakken meer diepte, minder snelheid en een kleinere `uStar` dan bij de standaardopstelling.
  - `divert = 1` → meer `Q` dan `divert = 0`; `yaw = 45` → minder `Q` dan `yaw = 0`.
  - `outletBlock = 0.8` → in de laatste vakken meer diepte, minder snelheid en een kleinere `uStar` dan zonder; `Q` niet hoger.
  - `scoopBlock = 1` gedurende 2 s → `Q` zakt; daarna `scoopBlock = 0` → `Q` komt binnen 1,5 s tijdelijk bóven de evenwichtswaarde en zakt er daarna naar terug; `pond` is nooit negatief.
  - `roll = 5` → de lage baan heeft het grootste aandeel, de hoge het kleinste; de aandelen tellen op tot 1.
  - volle vakken (`fill = 1`) → `bedFactor` en `uStarPocket` groter dan bij lege vakken (een vol vak beschut niet meer).
  - onmogelijk: `zUp = zDown` (helling 0), `roll = 6`, `yaw = 60`, `outletBlock = 1`, 3600 s lang → alles eindig, `h ≤ wall`, niets negatief.
  - `sampleFlow`: `u ≥ 0` overal in de hoofdstroom; dicht bij de bodem in een vak (`hRel < 0.3`) is er een punt met `u < 0` (terugstroming) bij de standaardopstelling; bij `Q = 0` is alles 0.
- [ ] **Stap 2:** `npm test` → faalt (bestand ontbreekt).
- [ ] **Stap 3:** `flow.js` schrijven volgens "Stroming" hierboven.
- [ ] **Stap 4:** `npm test` → groen.
- [ ] **Stap 5: commit** "Sluicebox: stroming door de goot met stuwing, golf en beschutting achter de riffles".

### Task 3: sediment — meevoeren, vangen, loslaten, uitloop

**Files:**
- Create: `src/sluice/sediment.js`
- Test: `tests/sluice-sediment.test.js`

**Interfaces:**
- Consumes: Taak 1 en 2.
- Produces:

```js
export function newBed();
//  → { cells: [45 × { light, heavy, gravel, clay }], rest: zelfde vorm (resttellers),
//      pockets: [9 × { light, heavy, gravel, finds: [nummers] }],
//      tailings: { light, heavy, gravel, clay }, tailingsCleared: zelfde vorm }
export function bedState(bed);                        // { fill: [9], outletBlock, load: [45] } voor computeFlow
export function feed(bed, parcels, amount);           // zet korrels { light, heavy, gravel, clay } en vondsten in cel 0 (inloop)
export function stepSediment(bed, parcels, field, rng, dt);
//  parcels: Map of lijst van { id, type, count, inClay, where: 'transit' | 'pocket' | 'tailings', cell, pocket, band }
//  → { captured: [nummers], released: [nummers], lost: [nummers] } voor deze stap
export function clearOutlet(bed);                     // hoop naar tailingsCleared; outletBlock daalt
```

- [ ] **Stap 1: tests schrijven.** Hulp in de test: `run({ pitch, zUp, feedPerSecond, seconds, seed, gezeefd })` (de helling wordt gemaakt met het verval van de plek: `drop = L × sin(pitch) + zUp + 0.008`, zodat de uitloop steeds 8 mm onder het beekwater ligt) die een vaste proefemmer (bekende aantallen: 200 stof in 20 pakketjes, 40 korrels, 12 vlokken, 4 pickers, 3000 licht, 250 zwart) met het gegeven tempo voert, daarna 30 s laat doorstromen, en per soort teruggeeft wat in de vakken, in de uitloop en nog onderweg is.
  - behoud: na elke 30 stappen is per soort `gevoerd = onderweg + vakken + uitloop` (vondsten én korrels), met 5 zaden en 3 opstellingen.
  - goede opstelling (5°, `zUp = −0.03`, 60 korrels/s): gemiddeld over 20 zaden blijft minstens 85% van de goudkorrels en minstens 40% van het stof in de vakken, en gaat minstens 80% van het lichte zand de uitloop in.
  - te weinig stroming (2°, `zUp = −0.008`): gemiddeld blijft meer dan 50% van het lichte zand in de goot liggen (vakken plus onderweg) en is de vulgraad van de eerste vakken ≥ 0.9; er wordt minder stof gevangen dan bij de goede opstelling.
  - te veel stroming (10°, `zUp = −0.045`, `divert = 1`): gemiddeld gaat meer stof en meer zwart zand de uitloop in dan bij de goede opstelling. Geen vaste percentages in de code: de test vergelijkt alleen gemiddelden.
  - overladen (zelfde goede opstelling, 600 korrels/s): gemiddeld minder stof en minder vlokken gevangen dan bij 60 korrels/s; hogere piek-vulgraad.
  - waar het goud ligt: bij de goede opstelling ligt van de gevangen korrels en pickers meer dan de helft in de eerste drie vakken; stof ligt gemiddeld verder naar achteren dan korrels.
  - golf: eerst vangen bij de goede opstelling, dan 3 s lang een veld met het dubbele debiet: er zijn `released` vondsten; elk losgelaten nummer is daarna óf onderweg, óf opnieuw gevangen in een vak met een hoger of gelijk nummer, óf in de uitloop, nooit op twee plekken en nooit weg.
  - ongezeefd: met 400 grind erbij vangen de vakken minder stof dan gezeefd (gemiddeld over 20 zaden) en ligt er grind in de vakken.
  - klei: een vondst met `inClay` die de uitloop bereikt telt als verloren in `tailings`; over 200 zaden komt een deel van de klonten wel los.
  - uitloop: `outletBlock` stijgt met de hoop; `clearOutlet` zet hem terug naar 0 en de korrels staan in `tailingsCleared`.
  - de hele emmer in 2 s, daarna 600 s doorstromen: behoud klopt, alles eindig, geen negatieve aantallen.
- [ ] **Stap 2:** `npm test` → faalt.
- [ ] **Stap 3:** `sediment.js` schrijven volgens "Sediment" hierboven. Als een snelheid meer dan één cel per stap zou geven, de stap in gelijke delen splitsen.
- [ ] **Stap 4:** `npm test` → groen. Haalt een vergelijking het niet, dan eerst de begin-afstelling in `config.js` bijstellen (en melden), niet de test afzwakken.
- [ ] **Stap 5: commit** "Sluicebox: sediment dat meespoelt, in de vakken blijft liggen of weer losraakt".

### Task 4: de sessie — fasen, opdrachten, voeren, opslaan

**Files:**
- Create: `src/sluice/session.js`
- Test: `tests/sluice-session.test.js`

**Interfaces:**
- Consumes: Taak 1–3.
- Produces:

```js
export const PHASES = ['idle', 'placing', 'adjusting', 'preparing', 'feeding', 'rinsing', 'lifting', 'cleanup', 'concentrateReady'];
export function createSession({ id, loc, seed, site });   // fase 'placing'
export function apply(session, command);                   // → { ok, reason?, events: [] }; verandert de sessie alleen als ok
export function tick(session, steps = 1);                  // vaste stappen van SLUICE.TICK; alleen in adjusting, feeding en rinsing
export function serialize(session);                        // gewoon object, geschikt voor JSON, begrensd in omvang
export function restore(data);                             // → sessie of null bij ongeldige gegevens (onbekende soort, fase, bereik)
```

Opdrachten (`command.type`): `place { site }`, `setHeights { zUp, zDown }`, `setRoll { roll }`, `setYaw { yaw }`, `setDivert { divert }`, `setBallast { on }`, `confirmSetup` (naar `preparing`; alleen als er water door de goot kan), `collect { pans }` (maakt de emmer, één keer per sessie tenzij leeg), `wet { amount }`, `breakClay`, `classify { sieve }`, `startFeeding`, `scoop` (neemt hooguit 250 korrels uit de emmer in de schep, met de vondsten waarvan `order` in dat stuk valt), `pour { rate }` (korrels per seconde uit de schep, 0 = stoppen; `submerged: true` zet `scoopBlock`), `stopFeeding` (naar `rinsing`), `resumeFeeding`, `clearOutlet`, `beginLift`. Elke opdracht kan een `tx` (tekst) dragen: een `tx` die al verwerkt is, doet niets en geeft `{ ok: true, repeated: true }`. Een opdracht die in de huidige fase niet mag, geeft `{ ok: false, reason }` en verandert niets.

- [ ] **Stap 1: tests schrijven**
  - een vaste reeks opdrachten en stappen twee keer afspelen → gelijke `serialize`-uitkomst; dezelfde reeks met `tick(session, 1)` × 300 in plaats van `tick(session, 300)` → gelijk.
  - opslaan en herstellen na elke opdracht van een hele reeks (plaatsen, afstellen, emmer, voeren halverwege een schep, doorstromen) en dan verder → eindstand gelijk aan doorspelen zonder opslaan.
  - `restore` met kapotte gegevens (onbekende vondstsoort, fase `'x'`, `zUp: NaN`, ontbrekende velden) → `null`.
  - opdrachten in de verkeerde fase worden geweigerd en veranderen niets (`scoop` in `placing`, `collect` twee keer, `beginLift` tijdens gieten).
  - dezelfde `tx` twee keer (`collect`, `scoop`, `clearOutlet`) → één effect.
  - lege emmer: `scoop` geeft `{ ok: false }`, `pour` voert niets; er komen geen korrels of vondsten bij.
  - `tick` buiten de fasen met stromend water doet niets (geen verborgen doorwerken).
  - `assertConserved` slaagt na elke opdracht en elke 30 stappen in al deze tests.
  - `serialize` van een sessie na 10 minuten voeren is kleiner dan 60 kB als JSON.
- [ ] **Stap 2:** `npm test` → faalt.
- [ ] **Stap 3:** `session.js` schrijven. De sessie bewaart: `version: 1`, `id`, `loc`, `site`, `phase`, `setup`, `flow` (Q, pond), `batch`, `scoop`, `bed`, `parcels`, `rng` (toestand), `ticks`, `seq`, `txDone` (de laatste 64).
- [ ] **Stap 4:** `npm test` → groen.
- [ ] **Stap 5: commit** "Sluicebox: sessie met fasen, opdrachten en opslaan zonder dubbel tellen".

### Task 5: optillen, uitspoelen en concentraat

**Files:**
- Create: `src/sluice/cleanup.js`
- Modify: `src/sluice/session.js` (opdrachten `lift`, `rinse`, `finishCleanup`, `takeRejects`), `src/sluice/ledger.js`
- Test: `tests/sluice-cleanup.test.js`

**Interfaces:**
- Consumes: Taak 1–4.
- Produces:

```js
export const COMPONENTS = ['channel', 'riffles', 'mesh', 'mat'];
export function startLift(session);                        // verdeelt de inhoud van de vakken over de vier onderdelen; fase 'lifting'
export function liftStep(session, { tilt, roll, overBucket, dt });  // morsen bij scheef houden; naar emmer of naar 'spilled'
export function endLift(session);                          // fase 'cleanup'
export function rinse(session, component, side);           // side: 'top' | 'bottom'; elke kant van elk onderdeel geeft zijn inhoud één keer af
export function finishCleanup(session, { id });            // → ConcentrateBatch { id, loc, sessionId, bulk, finds, status: 'ready' }; fase 'concentrateReady'
export function takePortion(concentrate, capacity, { id }); // → { portion: { id, bulk, finds }, rest } — hele aantallen, niets kwijt
```

Regels: bij `startLift` gaat van elk vak het lichte zand naar `channel`, het zware zand en de grove vondsten naar `riffles`, het stof voor 30% naar `mesh` en voor 70% naar `mat` (hele pakketjes, vaste volgorde op nummer). Tijdens het tillen morst per seconde een deel van `channel` en `riffles` zodra `|tilt| > 8°` of `|roll| > 8°`, oplopend met de hoek; boven de emmer valt het in de emmer, anders is het gemorst (`spilled`, geboekt verlies). `rinse` geeft per kant de helft van wat het onderdeel bij het begin van het opruimen had; een kant die al gespoeld is, geeft niets meer. Wat na `finishCleanup` nog op een onderdeel ligt, blijft in de goot (`residue`) en telt bij de volgende sessie op die goot weer mee; het is niet verloren en niet dubbel. `takeRejects` zet de vondsten uit de zeefbak bij het concentraat. `takePortion` verdeelt naar rato van het zand, vondsten in vaste volgorde, en nooit meer dan `capacity` korrels.

- [ ] **Stap 1: tests schrijven**
  - hele keten met een vaste emmer en 5 zaden (plaatsen → afstellen → emmer → nat → breken → zeven → alles voeren → doorstromen → tillen → alles spoelen → afronden): per soort is `ingevoerd = concentraat + zeefbak + uitloop + gemorst + residue`, exact.
  - netjes tillen (tilt en roll onder 5°, boven de emmer) → niets gemorst; scheef tillen (20°, niet boven de emmer) → gemorst > 0 en precies dat aantal ontbreekt in het concentraat.
  - elke kant van elk onderdeel twee keer spoelen → de tweede keer komt er niets bij; na alle acht de kanten is `residue` leeg.
  - afronden zonder de mat te spoelen → het stof van de mat staat in `residue`, niet in het concentraat en niet bij het verlies.
  - emmer zonder goud door de hele keten → concentraat zonder goud en zonder stof.
  - `takePortion` herhaald tot het concentraat op is: de som van alle porties is per soort gelijk aan het concentraat; geen portie boven `capacity`; een leeg concentraat geeft een lege portie.
  - opslaan en herstellen tijdens het tillen en na elke spoelbeurt → gelijke eindstand.
  - `rinse` en `finishCleanup` met dezelfde `tx` twee keer → één effect.
- [ ] **Stap 2:** `npm test` → faalt.
- [ ] **Stap 3:** `cleanup.js` schrijven en de opdrachten in `session.js` aansluiten.
- [ ] **Stap 4:** `npm test` → groen.
- [ ] **Stap 5: commit** "Sluicebox: optillen, onderdelen uitspoelen en concentraat in porties".

### Task 6: afstelrapport

**Files:**
- Create: `tools/sluice-report.mjs`
- Test: `tests/sluice-report.test.js`

**Interfaces — Produces:** `export function report({ seeds = 40 })` → lijst rijen `{ scenario, goudGevangenPct, stofGevangenPct, zandUitloopPct, piekVulgraad, gemorstPct }` voor de scenario's: goed afgesteld, te vlak, te steil, te weinig water, te veel water, scheef (roll 5°), uitloop verstopt, overladen, ongezeefd, droog en ongebroken, slordig getild. Als script gedraaid (`node tools/sluice-report.mjs`) drukt het een tabel af.

- [ ] **Stap 1: tests schrijven:** het rapport heeft alle elf scenario's; "goed afgesteld" heeft het hoogste `stofGevangenPct` van allemaal; elk slecht scenario scoort op minstens één kolom duidelijk slechter (minstens 10 procentpunt) dan "goed afgesteld"; alle getallen liggen tussen 0 en 100.
- [ ] **Stap 2:** `npm test` → faalt.
- [ ] **Stap 3:** het script schrijven; waar een scenario niet duidelijk genoeg afwijkt, de begin-afstelling in `config.js` bijstellen en de eerdere tests groen houden.
- [ ] **Stap 4:** `npm test` → groen; `node tools/sluice-report.mjs` → de tabel in het verslag van deze taak opnemen.
- [ ] **Stap 5: commit** "Sluicebox: rapport dat laat zien wat goede en slechte techniek oplevert".
