# Dierenwinkel en huisdieren — bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kanelbulle en een adopteerbare hond krijgen verzorging (eten, snacks, spullen) via een dierenwinkel; hun tevredenheid telt mee in de gezelligheid, de stuga wordt een brede kamer met bewegende dieren en de hond helpt bij de beek.

**Architecture:** Alle regels (artikelen, nachtberekening, punten, kansen, migratie) staan als pure functies in `src/pets.js`, zonder imports uit de browser, zodat ze met `node --test` te testen zijn. `main.js` roept ze aan vanuit winkel, stuga en slapen. De kamer blijft één SVG uit `scenes.js`; de dieren zijn `<image>`-elementen in die SVG die `src/petroom.js` per frame verplaatst.

**Tech Stack:** Vite, vanilla JS (ES modules), SVG, `node:test` voor de regels, Playwright-scripts (scratchpad) voor de schermen.

**Spec:** `docs/superpowers/specs/2026-12-14-dierenwinkel-design.md`

## Global Constraints

- Nooit straffen: geen dood, ziekte of weglopen; geen schuldgevoel-teksten.
- Tevredenheid 0–100; nieuw dier 60; nacht: `oud + 0,4 × (dagscore − oud)`, afgerond richting de dagscore.
- Dagscore: gegeten 40, spullen 6 per stuk (max 5 per dier, borstel telt voor beide), geaaid 10, snack 20.
- Gezelligheid: 15 meubels × 1 + kat 0–4 + hond 0–4 (`floor(happy / 25)`); maximum altijd 23.
- Stuga-teksten op punten: 0 / 1–5 / 6–11 / 12–22 / 23.
- Hond bij de beek: extra vondst 10% bij 50–74, 20% bij ≥ 75; klompje redden bij ≥ 75, hooguit 1× per dag.
- Prijzen en aantallen exact uit de spec (tabel "Winkelartikelen").
- Start: kat 7 porties; geadopteerde hond 5 porties; hondennaam standaard "Bamse".
- Alle teksten in nl, sv en en. Namen die de speler typt altijd HTML-escapen.
- Niets naar `main` pushen zonder akkoord van de gebruiker.

## Review Focus

1. Oude opslag zonder `pets`, met `catbed` in `owned` of op de loppis-kraam → mand wordt spullen van de kat, niets verdwijnt, geen crash. (Taak 2)
2. Hondennaam met `<`, `&`, alleen spaties of 60 tekens → geëscapet, ingekort tot 16, leeg wordt "Bamse". (Taak 2 en 3)
3. Zeven nachten slapen zonder voer → tevredenheid daalt maar blijft ≥ 0, spel blijft speelbaar, geen negatieve voorraad. (Taak 2)
4. Twee keer aaien of twee snacks op één dag → telt één keer; snackvoorraad daalt niet bij de tweede. (Taak 2)
5. "Minder beweging" aan en smalle/brede schermen → kamer toont dieren stil, schuift zonder horizontale scroll van de hele pagina. (Taak 5)

---

### Taak 1: Plaatjes in het spel

**Files:**
- Create: `tools/pets-art.py` (herhaalbaar script; bron = uploads-map als argument)
- Create: `src/assets/game/` → `shop-maja`, `dog`, `dog-sad`, `cat-sad`, `cat-walk1..4`, `dog-walk1..4`, `cat-eat`, `cat-play`, `cat-scratch`, `cat-sleep`, `dog-eat`, `dog-play`, `dog-lie`, `dog-bed`, `pet-catbed-empty`, `pet-catfood`, `pet-shrimp`, `pet-mouse`, `pet-scratch`, `pet-brush`, `pet-waterbowl`, `pet-dogfood`, `pet-antler`, `pet-ball`, `pet-leash`, `pet-dogbed`, `pet-dogbowl`, `room-wide` (alle `.webp`)

**Interfaces:**
- Produces: bovenstaande namen voor `art(name)`. Loopframes van één dier hebben exact dezelfde afmetingen en uitlijning. `room-wide` is 1400×600 met doorzichtige ruiten.

- [ ] Stap 1: script schrijven: magenta eruit (met ontmengen en randje weg), kattenvacht bijkleuren naar `cat.webp`, donkerrood randje van de lege mand weg, loopframes uitlijnen, verkleinen (dieren max 256 hoog, artikelen max 192, kamer 1400×600, q88).
- [ ] Stap 2: draaien en controleblad bekijken (geen paarse randen, kat heeft Kanelbulle-kleur).
- [ ] Stap 3: `npm run build` slaagt; commit.

### Taak 2: Regels in `src/pets.js` (test-first)

**Files:**
- Create: `src/pets.js`, `tests/pets.test.js`
- Modify: `package.json` (script `"test": "node --test tests/"`), `src/data.js` (`catbed` uit `FURNITURE`)

**Interfaces (Produces):**
```js
export const PET_ITEMS   // id → { pet: 'cat'|'dog'|'both', kind: 'food'|'snack'|'item', price, n?, sv }
// ids: catfood 40/5, shrimp 30/3, mouse 40, scratch 120, waterbowl 30, catbed 70, brush 35 (both),
//      dogfood 90/5, antler 45/3, ball 30, leash 80, dogbed 150, dogbowl 30
export const PET_SHOP = { cat: [...ids in winkelvolgorde], dog: [...] }
export const MYS_MAX = 23
export function ensurePets(state)            // migratie, idempotent; geeft state terug
export function cleanName(s)                 // trim, max 16 tekens, leeg → 'Bamse'
export function adopt(state, name)           // false als er al een hond is
export function buy(state, id)               // betaalt zelf; false bij te weinig geld, al gekocht of hond ontbreekt
export function owns(state, who, id)         // spullen-item, borstel via state.petBrush
export function itemCount(state, who)        // 0..5
export function petNow(state, who)           // true als dit de eerste aai van vandaag is
export function giveSnack(state, who)        // 'ok' | 'none' | 'done'
export function dayScore(state, who, fed)    // 0..100
export function nightly(state)               // vóór day++ aanroepen; [{ who, fed, before, happy, food }]
export function mood(pet)                    // 'happy' (≥70) | 'ok' | 'sad' (<30)
export function mysPoints(state)             // meubels + punten van de dieren
export function dogFindChance(state)         // 0 | 0.1 | 0.2
export function rescueNugget(state)          // true en markeert de dag, anders false
```
Toestand: `state.pets = { cat: Pet, dog: Pet|null }`, `Pet = { name, happy, food, snacks, items: [], pettedDay, snackDay }`, `state.petBrush`, `state.rescueDay`.

- [ ] Stap 1: tests schrijven (falend). Per test de waarden uit de spec:
  - `ensurePets`: lege stand → kat "Kanelbulle", happy 60, food 7, dog null; `owned: ['catbed','rug']` → owned `['rug']`, kat-items `['catbed']`; kraam met `{kind:'furn', key:'catbed'}` → uit de kraam, in kat-items; tweede aanroep verandert niets.
  - `cleanName`: `'  '` → `'Bamse'`; 60 tekens → 16; `'<b>'` blijft `'<b>'` (escapen gebeurt bij tonen).
  - `buy`: catfood met 40 kr → food +5, kr 0; met 39 kr → false; mouse twee keer → tweede false; dogfood zonder hond → false; brush → `petBrush` true en telt in `itemCount` voor kat én hond.
  - `adopt`: hond met food 5, happy 60; tweede keer false.
  - `dayScore`: gevoed + 5 spullen + geaaid + snack = 100; niets = 0.
  - `nightly`: happy 60, dagscore 100 → 76; happy 99, dagscore 100 → 100; happy 60, dagscore 0 → 36; food daalt met 1 en nooit onder 0; zeven nachten zonder voer en zonder spullen → happy ≥ 0 en dalend.
  - `petNow`/`giveSnack`: tweede keer op dezelfde dag → false / `'done'`, snacks daalt één keer; zonder snacks `'none'`.
  - `mysPoints`: 15 meubels, kat 100, hond 100 → 23; zonder hond → 19; kat 74 → 2 punten.
  - `dogFindChance`: geen hond 0; 49 → 0; 50 → 0.1; 75 → 0.2.
  - `rescueNugget`: hond 75 → true, daarna dezelfde dag false, volgende dag weer true; hond 74 → false.
- [ ] Stap 2: `npm test` → faalt (module ontbreekt).
- [ ] Stap 3: `src/pets.js` schrijven; `catbed` uit `FURNITURE`.
- [ ] Stap 4: `npm test` → alles groen. Commit.

### Taak 3: Winkel, stuga-paneel, slapen en teksten

**Files:**
- Modify: `src/main.js`, `src/i18n.js`, `src/style.css`, `src/loppis.js` (geen `catbed` meer als meubel)

**Interfaces:**
- Consumes: alles uit Taak 2; `art('shop-maja')`, `art('pet-*')`.
- Produces: `SHOPS = ['guldsmed','jarn','snickare','djur','station','loppis']`; knoppen `data-buypet="<id>"`, `data-adopt`, invoer `#dog-name`; stuga-knoppen `data-pet="cat|dog"`, `data-snack="cat|dog"`; `esc(s)` voor HTML.

- [ ] Stap 1: `ensurePets` in `load()` en `fresh()`.
- [ ] Stap 2: winkeltab `djur`: Maja (zin hangt af van hond/voer bijna op), blok Kanelbulle, blok hond of adoptiekaart. Voorraad tonen bij eten en snacks ("in huis: N").
- [ ] Stap 3: stuga-paneel: gezelligheid via `mysPoints`/`MYS_MAX` met de nieuwe grenzen; blok *Huisdieren* per dier (naam, balk, "Voer: N nachten", vinkjes, knoppen Aaien en Snack met reden als het niet kan).
- [ ] Stap 4: `sleep()`: `nightly(state)` vóór `day++`; ochtendscherm toont "nog N nachten" (≤ 2) of "had niets te eten".
- [ ] Stap 5: teksten nl/sv/en (`shop.djur`, `shop.maja*`, `pet.*`, `petitem.*`, `petdesc.*`, `toast.pet*`).
- [ ] Stap 6: Playwright: oude opslag met mand laden → geen fout; voer kopen, hond "<b>Rex" adopteren → naam als tekst zichtbaar; slapen → balk verandert; schermfoto's. Commit.

### Taak 4: Brede kamer

**Files:**
- Modify: `src/scenes.js` (`roomScene`), `src/main.js` (`renderStuga`), `src/style.css`

**Interfaces:**
- Produces: `roomScene(owned, t, label, pets)` met viewBox `0 0 700 300`; `pets = { items: Set<id> }` voor de spullen; lege groep `<g id="room-pets">` waarin Taak 5 de dieren zet; `ROOM = { w: 700, h: 300, floor: [236, 296] }` geëxporteerd. Kamer in `<div class="room"><div class="room-scroll">…</div><div class="room-dots">`.

- [ ] Stap 1: nieuwe plekken voor de 15 meubels (achterwand loopt van x≈110 tot x≈579, raam 293–407, deur 612–679, haak ≈593,86) en voor de spullen: bakjes links bij de kachel, kattenmand en krabpaal links, hondenmand rechts, bal en muis op het kleed, riem aan de haak. Behang alleen op de achterwand.
- [ ] Stap 2: schuiven: `overflow-x: auto`, begint in het midden, drie stipjes volgen de positie; positie onthouden in een module-variabele.
- [ ] Stap 3: Playwright-schermfoto's links/midden/rechts met alle meubels en spullen, overdag en 's nachts; plekken bijstellen tot niets zweeft of onlogisch overlapt. Commit.

### Taak 5: Bewegende dieren in de kamer

**Files:**
- Create: `src/petroom.js`
- Modify: `src/main.js`, `src/audio.js` (`woof()`), `src/style.css`

**Interfaces:**
- Consumes: `<g id="room-pets">`, `ROOM`, `mood()`, `owns()`.
- Produces: `startPetRoom(svg, { state, onPet(who) })` → `stop()`. Elk dier is `<g data-who>` met één `<image>`.

- [ ] Stap 1: houdingen met hoogtes per dier (zit, loop×4, eet, speel, krab, slaap, mand, sip) en een eenvoudige toestandsmachine: kies om de 3–7 s een bezigheid die kan (eten alleen met voer, spelen/krabben alleen met het speeltje), loop erheen (frame gekoppeld aan afgelegde afstand), doe het, kies opnieuw. 's Nachts (`t ≥ 0.86`) slapen in de mand of op de vloer; sip ligt stil. Dieren en vloerspullen op diepte sorteren op onderkant.
- [ ] Stap 2: tik op een dier → `onPet(who)`: hartjes, spinnen of blaf, telt als aaien.
- [ ] Stap 3: `prefers-reduced-motion` → geen lus, één stille houding.
- [ ] Stap 4: Playwright: 10 s laten lopen, posities veranderen, geen fouten; met reduced motion blijft positie gelijk; pagina heeft geen horizontale scroll. Commit.

### Taak 6: Hond bij de beek

**Files:**
- Modify: `src/scenes.js` (`locationScene(locKey, scene, t, pets)`), `src/pan.js`, `src/main.js`, `src/style.css`

**Interfaces:**
- Consumes: `dogFindChance`, `rescueNugget`, `mood`.
- Produces: pan-optie `dogFind` (kans); hook `onDogFind()`; hook `onNuggetLost()` mag `true` teruggeven = gered, dan roept de pan `onCollect('nugget', 1)` aan en telt het klompje niet als verloren.

- [ ] Stap 1: test in `tests/pets.test.js` is er al (kansen). In `pan.scoop()`: extra vondst bij `Math.random() < o.dogFind`, daarna `onDogFind`.
- [ ] Stap 2: `discardNugget`: gered-pad zoals hierboven.
- [ ] Stap 3: beekscène: hond naast de kat (zit of sip), kat sip als `mood` sad; beide aaibaar; huppel bij een vondst.
- [ ] Stap 4: Playwright: met `dogFind` 1 → melding en een vondst meer; klompje weggooien met hond 80 → klompje in de rugzak, tweede keer die dag niet. Commit.

### Taak 7: Uitleg en eindcontrole

**Files:**
- Modify: `src/help.js`, `LEESMIJ.md`

- [ ] Stap 1: Help in drie talen: dierenwinkel, verzorgen, gezelligheid 23, brede kamer, hond bij de beek.
- [ ] Stap 2: `npm test`, `npm run build`, volledige doorloop met Playwright op 360×640 en 412×915. Commit.
