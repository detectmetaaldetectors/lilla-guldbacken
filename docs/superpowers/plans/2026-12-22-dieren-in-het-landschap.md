# Dieren ín het landschap — bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wilde dieren bij de beek lopen achter voorwerpen uit het schilderij langs (stam, rots, varens) in plaats van overal voorlangs.

**Architecture:** De plekgegevens verhuizen van `src/scenelife.js` naar een nieuw bestand `src/sceneplaces.js` zonder browser-imports, zodat ze met `node --test` te controleren zijn. Elke plek krijgt een lijst voorwerpen (`cover`): een omtrek in de maten van het schilderij plus een dieptegetal. `scenelife.js` zet de dieren per diepte in een eigen groep met een SVG-masker dat het dier onzichtbaar maakt waar een dichterbij staand voorwerp is. Er wordt niets over het schilderij heen getekend, dus dag- en nachtkleur kloppen vanzelf.

**Tech Stack:** Vite, vanilla JS (ES modules), SVG (`<mask>`), `node:test`, de browser voor de kijkproef.

**Spec:** `docs/superpowers/specs/2026-12-22-dieren-in-het-landschap-design.md`

## Global Constraints

- Werk in de tak `proef-dieren-diepte` (afgesplitst van `LillaGuldbacken_3d`). Niets pushen zonder akkoord van de gebruiker.
- Geen nieuwe plaatjes, geen wijziging aan de schilderijen.
- Zonnestralen, mist, maan, sterren, noorderlicht, rook en stofjes blijven zoals ze zijn.
- Geen naad of verkleuring in het schilderij, ook niet in de schemer of 's nachts.
- Een wild dier loopt nooit over de zittende kat of hond heen.
- De strook toont niet het hele schilderij. Beeldverhouding 2,63 tot 2,95 (breedte : hoogte). In Ädelfors is daardoor alleen x ≈ 81–819 (telefoon) tot 37–863 (breed) te zien; in Falun, Lannavaara en Kiruna valt op een brede strook tot 35 eenheden van boven en onder weg. Routes en voorwerpen moeten binnen het telefoonbeeld werken.
- Commentaar in de code in het Nederlands, in gewone taal, zoals de rest van het project.

## Review Focus

1. Smalle telefoon (320–390 breed): het voorwerp waar een dier achterlangs gaat, ligt buiten beeld → het dier moet ook binnen x 81–819 (Ädelfors) ergens achterlangs gaan. (Taak 2, gegevenstest "binnen telefoonbeeld")
2. Brede strook: de route schuift omhoog (`lift` in `spawn`) → het dier mag daardoor niet zwevend boven een rots of half in een stam uitkomen. (Taak 2 en 3, kijkproef op 560 breed)
3. Nacht en schemer: geen lichtere of donkerdere vlek op de plek van een voorwerp. (Taak 2, kijkproef met `__game.setTime(0.95)`)
4. De kudde rendieren (drie plaatjes, de achterste twee staan tot 2 × 150 × k eenheden achter het voorste): alle drie moeten achter hetzelfde voorwerp verdwijnen, niet alleen het voorste. (Taak 3, kijkproef)
5. Het schilderij wordt bij elke stap opnieuw getekend terwijl een dier loopt → het dier blijft achter het voorwerp en springt niet naar voren. (Taak 2, kijkproef: pan schudden terwijl de vos loopt)

---

### Taak 1: plekgegevens en diepteregels in `src/sceneplaces.js`

**Files:**
- Create: `src/sceneplaces.js`, `tests/sceneplaces.test.js`
- Modify: `src/scenelife.js` (PLACES en PAINT weg, importeren), `src/scenes.js` (`cat` uit PAINTED weg, `petSpot` leest `PET_SPOT`)

**Interfaces — Produces:**

```js
export const DEPTH = { far: 10, owl: 20, ground: 30, kingfisher: 45, pet: 90 };
export const COVER_Z = [25, 40, 50]; // 25: achter loopdieren, voor uil en eland; 40: voor loopdieren; 50: ook voor de ijsvogel
export const PLACES;   // ongewijzigd overgenomen, plus per plek cover: [{ name, z, pts: [[x, y], ...] }] (begint leeg)
export const PAINT;    // ongewijzigd overgenomen
export const PET_SPOT; // { adelfors: [628, 252, 64], falun: [668, 306, 62], lannavaara: [756, 344, 60], kiruna: [742, 392, 58] }
export function depthOf(kind);        // moose, reindeer → 10; owl, snowyowl → 20; kingfisher → 45; cat, dog → 90; de rest → 30
export function coversOver(P, z);     // de voorwerpen van plek P met cover.z > z
export function inside(pts, x, y);    // ligt het punt in de veelhoek (even-oneven)
export function hiddenAt(P, kind, x, y); // ligt (x, y) achter een voorwerp dat dichterbij staat dan dit dier
export function bodyOf(P, kind);      // { from: [x, y], to: [x, y], h } — de voetenlijn van de route en de hoogte van het dier in schilderij-eenheden
```

`bodyOf`: verre dieren `P.far` met `h = PAINT.h × P.far[2]` (rendier × 1,1); loopdieren `P.ground` met `h = PAINT.h × P.ground[2] / 0,5`; uilen een horizontale lijn over de hele `view` op `P.sky[1] + 0,675 × P.sky[3]`, ijsvogel op `P.fly[0]`, beide met `h = PAINT.h` en het midden van het dier óp de lijn.

- [ ] **Stap 1: tests schrijven** in `tests/sceneplaces.test.js`:
  - `depthOf`: de vijf gevallen hierboven.
  - `inside`: vierkant `[[0,0],[10,0],[10,10],[0,10]]` → (5,5) waar, (15,5) onwaar; L-vorm met een punt in de inham → onwaar.
  - `coversOver` en `hiddenAt` met een proefplek `{ cover: [{ z: 25, pts: vierkant }, { z: 40, pts: vierkant }] }`: `hiddenAt(P, 'moose', 5, 5)` waar, `hiddenAt(P, 'fox', 5, 5)` waar (door z 40), `hiddenAt(P, 'kingfisher', 5, 5)` onwaar, `hiddenAt(P, 'fox', 50, 50)` onwaar.
  - `bodyOf(PLACES.adelfors, 'moose').h` ≈ 59,4 en `bodyOf(PLACES.adelfors, 'fox').h` = 60.
- [ ] **Stap 2:** `npm test` → de nieuwe tests falen (bestand bestaat niet).
- [ ] **Stap 3:** `src/sceneplaces.js` maken; PLACES en PAINT knippen uit `scenelife.js` (dat ze nu importeert); `PAINTED.*.cat` in `scenes.js` vervangen door `PET_SPOT` (`petSpot = (key) => PET_SPOT[key]`, en `paintedScene` gebruikt `PET_SPOT[key]`).
- [ ] **Stap 4:** `npm test` → alles groen. `npm run build` → slaagt.
- [ ] **Stap 5:** in de browser (`npm run dev`): de beek ziet er precies zo uit als eerst, `__game.spawn('fox')` laat de vos lopen, de kat zit op haar plek.
- [ ] **Stap 6: commit** "Plekgegevens van het landschap in een eigen bestand, met diepteregels".

### Taak 2: maskers per diepte, testweergave, en Ädelfors als proef

**Files:**
- Modify: `src/scenelife.js`, `src/sceneplaces.js` (cover en routes van Ädelfors), `src/style.css`, `src/main.js` (testhaak), `tests/sceneplaces.test.js`

**Interfaces:**
- Consumes: alles uit Taak 1.
- Produces: in de laag `.sl-animals` per gebruikte diepte een groep `<g class="sl-depth" data-z="…">`; `spawn` hangt het dier in de groep van `depthOf(kind)`. `window.__game.cover(aan)` (alleen bij `npm run dev`) toont de omtrekken gekleurd over het schilderij: z 25 blauw, 40 oranje, 50 rood, half doorzichtig.

- [ ] **Stap 1: gegevenstests schrijven** (voor elke plek die al `cover` heeft; plekken met een lege lijst worden overgeslagen, zodat Taak 3 ze één voor één aanzet). Voor elk dier in `P.animals`, met 41 punten gelijk verdeeld over `bodyOf`; het meetpunt is het midden van het lijf (voeten − h/2; bij vogels de lijn zelf):
  - *achterlangs:* minstens één meetpunt is `hiddenAt`.
  - *binnen telefoonbeeld:* dat geldt ook als alleen de meetpunten binnen het middelste stuk van de `view` meetellen (breedte = `vh × 2,63`).
  - *goed te zien:* minstens de helft van de meetpunten binnen het telefoonbeeld is niet verborgen.
  - *niet over de huisdieren:* voor loopdieren en verre dieren overlapt het vak van het dier (x ± h, van voeten − h tot voeten) nergens het vak van de zittende dieren (x van `cx − 1,5h` tot `cx + 0,3h`, y van `by − 1,2h` tot `by`, met `[cx, by, h] = PET_SPOT`).
  - *voorwerpen:* elk voorwerp heeft een naam, een `z` uit `COVER_Z`, minstens 3 punten, en alle punten liggen binnen de `view` plus 60 eenheden.
- [ ] **Stap 2:** Ädelfors krijgt één voorlopig voorwerp → `npm test` faalt op "achterlangs".
- [ ] **Stap 3: maskers in `build`.** Per diepte waarvoor `coversOver` iets oplevert: `<mask id="slm{z}" maskUnits="userSpaceOnUse">` over de hele `view` met een wit vlak en daarop de veelhoeken in zwart, samen in een groep met een vervaging van 1,2 eenheden (zachte rand). `applyLight` blijft de helderheid op `.sl-animals` als geheel zetten.
- [ ] **Stap 4: testweergave** `__game.cover(aan)` en de regel in `style.css` die de omtrekken standaard verbergt.
- [ ] **Stap 5: omtrekken en routes van Ädelfors.** Voorwerpen (naam, z): linkerstam met takken (25), struik en rots linksvoor (25), rechterstam met takken (25), varens rechts (40), berk (50). Routes: de eland komt achter de linkerstam vandaan en loopt over de verre oever; de loopdieren komen tussen de varens door en voor de rechterstam langs; de uil vliegt achter de stammen langs; de ijsvogel blijft vooraan. Omtrekken natrekken met `__game.cover(true)` op een uitvergrote strook tot ze binnen ongeveer 4 eenheden op het schilderij liggen.
- [ ] **Stap 6:** `npm test` → groen. `npm run build` → slaagt.
- [ ] **Stap 7: kijkproef** op 390 en 560 breed, overdag (`setTime(0.4)`) en 's nachts (`setTime(0.95)`), voor elk dier van Ädelfors via `__game.spawn(…)`, plus de punten 2, 3 en 5 uit Review Focus. Schermafbeeldingen bewaren voor de gebruiker.
- [ ] **Stap 8: commit** "Ädelfors: dieren lopen achter stammen, varens en rotsen langs".
- [ ] **Stap 9: stoppen en laten zien.** De gebruiker beoordeelt de proef voordat Taak 3 begint.

### Taak 3: Falun, Lannavaara en Kiruna

**Files:**
- Modify: `src/sceneplaces.js`

- [ ] **Stap 1: Falun.** Voorwerpen: de twee dikke stammen (25), struik en rotsen linksvoor (25), rots met mos rechts (25 of 40, afhankelijk van de route), varens en bessen rechtsvoor (40). Eland achter de sparren bij de huizen langs; vos en ree tussen de varens door.
- [ ] **Stap 2: Lannavaara.** Voorwerpen: het berkje en de struik linksvoor (40), de grote rotsblokken langs de beek (25 en 40), de heuvelrand onder het huis (25). De kudde komt over de heuvelrand; let op Review Focus 4.
- [ ] **Stap 3: Kiruna.** Voorwerpen: de berken links (25 en 40), de rotsblokken bij de waterval (40), de struiken linksvoor (40). Eland tussen de berken; poolvos en sneeuwhaas achter de rotsblokken langs.
- [ ] **Stap 4:** per plek `npm test` groen (de gegevenstests gaan vanzelf meedoen) en dezelfde kijkproef als Taak 2 stap 7.
- [ ] **Stap 5: commit** per plek.

### Taak 4: dezelfde wijziging in de 2D-versie

**Files:** geen nieuwe; `src/scenelife.js` en `src/scenes.js` zijn in beide takken gelijk, `src/main.js` en `src/style.css` verschillen op andere plekken.

- [ ] **Stap 1:** na akkoord van de gebruiker: de commits uit Taak 1–3 overnemen op `LillaGuldbacken_2d` (cherry-pick), botsingen in `main.js` en `style.css` met de hand oplossen.
- [ ] **Stap 2:** `npm test`, `npm run build` en een korte kijkproef (één dier per plek) op de 2D-tak.
- [ ] **Stap 3:** de proeftak samenvoegen met `LillaGuldbacken_3d`. Pushen (eerst `_2d`, dan `_3d`) alleen na akkoord.
