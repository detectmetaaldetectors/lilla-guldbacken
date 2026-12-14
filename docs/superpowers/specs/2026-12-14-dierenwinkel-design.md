# Dierenwinkel en huisdieren — ontwerp

Datum: 14-12-2026. Status: ter goedkeuring.

## Waarom

Als de stuga vol meubels staat, is er weinig meer om voor te zorgen of goud aan uit te geven. Huisdieren geven de speler iets om elke dag een beetje aandacht aan te besteden. Het past bij het gezellige karakter van het spel en geeft goud een blijvende bestemming.

## Wat de speler krijgt

- **Kanelbulle** (de kat uit de openingsbrief) blijft precies wie hij is. Hij woont vanaf het begin in de stuga, maar heeft nu eten en aandacht nodig. Zijn tevredenheid telt mee in de gezelligheid. Je kunt hem niet kwijtraken.
- **De dierenwinkel** (*Djuraffär*) is een nieuw tabblad in het dorp, met verkoopster **Maja**. Ze verkoopt eten, snacks en spullen voor de kat en voor de hond. De artikelen zijn herkenbaar Zweeds: Lovikka-wol, elandgewei, emaille, reflectievest, Dala-patroon en Falu-rood.
- **Een hond** kun je gratis adopteren in de dierenwinkel. Je kiest zelf een naam (voorstel: *Bamse*). Hij komt met een zak hondenvoer (5 porties), zodat hij niet de eerste nacht al sip is *(keuze van Claude)*. Daarna eet hij elke nacht mee, en dat kost geld. Daar staan twee dingen tegenover:
  1. de stuga kan gezelliger worden dan zonder hond;
  2. een tevreden hond helpt bij de beek.

## Doelen, niet-doelen en wat absoluut niet mag

- **Doel:** dagelijkse verzorging die licht en gezellig voelt, en een hond die een echte afweging is (kost geld, levert iets op).
- **Niet-doel:** meerdere honden of katten, andere diersoorten, of het dier wegdoen.
- **Mag niet:** het spel mag nooit straffen of naar worden.
  - Geen dood, ziekte of weglopen.
  - Geen schuldgevoel-meldingen.
  - Een vergeten dag mag maar een klein beetje schelen.
  - Een sip dier ziet er sip en hongerig uit, niet ziek.

## Tevredenheid (0 tot 100, per dier)

Elke nacht (bij **Slapen tot de ochtend**) berekent het spel een dagscore:

| Onderdeel | Punten |
|---|---|
| Heeft vannacht gegeten (1 portie uit de voorraad) | 40, anders 0 |
| Spullen die je ooit kocht (5 per dier, 6 punten elk) | 0–30 |
| Vandaag geaaid | 10 |
| Vandaag een snack gekregen | 20 |

De tevredenheid schuift elke nacht een stuk naar die dagscore toe: `nieuw = 0,6 × oud + 0,4 × dagscore`. Er wordt afgerond in de richting van de dagscore (omhoog als die hoger is, omlaag als die lager is), zodat 100 en 0 echt bereikbaar zijn *(keuze van Claude, na de review)*. Daardoor:

- kost één vergeten dag weinig;
- zakt een week zonder eten flink;
- komt het snel weer goed als je opnieuw zorgt.

Een nieuw dier begint op 60.

Aaien en snacks tellen pas mee bij het slapen; de balk verandert dus 's nachts. Overdag zie je in het stuga-paneel vinkjes "vandaag geaaid ✓" en "snack gehad ✓", en een hartje bij het dier, zodat je ziet dat het gelukt is *(keuze van Claude)*.

**Hoe je het ziet:**

| Tevredenheid | Weergave |
|---|---|
| 70 of meer | blij (normaal plaatje, af en toe een hartje bij aaien) |
| 30–69 | gewoon |
| onder 30 | sip plaatje, in de stuga en bij de beek. De grens was eerst 40; verlaagd na de review, zodat één nacht zonder voer (60 → 36) nog geen sip dier geeft. |

**Aaien:** tik op het dier in de stuga of bij de beek, of gebruik de knop in de stuga. Aaien kan altijd, maar telt één keer per dag mee. Bij de beek is alleen Kanelbulle aaibaar, tenzij er ook een hond is.

**Snack geven:** met de knop *Snack* in de stuga. Eén per dier per dag telt mee. Kan het niet, dan is de knop grijs, met de reden erbij ("geen snacks" of "al gehad vandaag").

## Gezelligheid in de stuga

De meter wordt een puntentelling:

- elk meubel: 1 punt (15 meubels, zie hieronder);
- Kanelbulle: `floor(tevredenheid / 25)` punten, dus 0–4;
- de hond: ook 0–4 punten, maar alleen als je hem hebt.

Het maximum is altijd 23. Zonder hond kom je dus nooit verder dan 19. Dat is precies de reden om een hond te nemen.

De teksten in de stuga ("Het wordt echt gezellig hier") gaan uit van dit puntentotaal, met de grenzen 0 / 1–5 / 6–11 / 12–22 / 23.

## De hond bij de beek

Alleen als je een hond hebt en hij minstens 50 tevreden is:

- **Snuffelen:** bij elke schep is er een kans op 1 extra vondst uit de tabel van die plek. Die kans is 10% bij tevredenheid 50–74 en 20% bij 75 of meer. Er komt een melding: "🐕 Bamse snuffelt iets op!".
- **Klompje redden:** gooi je een vuil klompje weg en is de hond minstens 75 tevreden, dan brengt hij het terug en krijg je het alsnog. Dit gebeurt maximaal één keer per dag, met de melding "🐕 Bamse brengt je klompje terug!".

Is de hond minder dan 50 tevreden, dan ligt hij sip naast de beek en helpt hij niet. De hond is te zien naast Kanelbulle in elke beekscène.

## Winkelartikelen (prijzen zijn een voorstel, bij te stellen na testen)

### Voor Kanelbulle

| Artikel | Soort | Prijs |
|---|---|---|
| Kattenvoer, zak (5 porties) | eten | 40 kr |
| Garnalensnacks, zakje (3 snacks) | snack | 30 kr |
| Lovikka-muis | spullen | 40 kr |
| Krabpaal van berkenstam | spullen | 120 kr |
| Blauwe emaille waterbak | spullen | 30 kr |
| Kattenmand (verhuist van de timmerman) | spullen | 70 kr |
| Borstel van berkenhout (telt voor beide dieren) | spullen | 35 kr |

### Voor de hond

| Artikel | Soort | Prijs |
|---|---|---|
| Adopteren | | gratis |
| Hondenvoer, zak (5 porties) | eten | 90 kr |
| Kluif van elandgewei (3 snacks) | snack | 45 kr |
| Bal in blauw en geel | spullen | 30 kr |
| Riem met reflectievest | spullen | 80 kr |
| Hondenmand met Dala-patroon | spullen | 150 kr |
| Falu-rode emaille voerbak | spullen | 30 kr |
| Borstel (zelfde als hierboven) | spullen | |

**Wat het kost:**

- Kanelbulle: ongeveer 8 kr per dag aan voer, plus 10 kr als hij elke dag een snack krijgt.
- De hond: ongeveer 18 kr per dag aan voer, plus 15 kr voor snacks.
- Een beginner verdient in Ådelfors een paar honderd kronen per dag. Kanelbulle is dus geen geldzorg.
- De hond kost in het begin ongeveer evenveel als hij oplevert.
- Op de dure plekken (Lannavaara, Kiruna) levert de hond duidelijk meer op, omdat zijn extra vondsten daar meer waard zijn.

Spullen koop je één keer. Hetzelfde spul nog eens kopen kan niet, de knop toont dan "Al gekocht".

## Voorraad en meldingen

- **Startvoorraad:** een nieuwe speler (en een bestaande opslag bij de eerste keer laden) begint met 7 porties kattenvoer. Dat is de zak die de vorige bewoner achterliet.
- **Ochtendscherm:** het slaapscherm meldt per dier
  - "Kattenvoer: nog N nachten" als er 2 of minder over zijn;
  - "Kanelbulle had vannacht niets te eten" als het op was.

  De toon blijft vriendelijk.
- **Stuga-paneel:** een blokje *Huisdieren*, met per dier:
  - de naam en een tevredenheidsbalk;
  - "Voer: N nachten";
  - de knoppen *Aaien* en *Snack (N)*.

## De kamer in de stuga (breder, met diepte)

- **Brede kamer:** de kamer wordt een brede stuga, ongeveer 2,4 keer zo breed als het scherm (nieuw plaatje `room-wide`, 2400x1000, met de ruiten van het raam in magenta). Bij het openen zie je het midden met het raam. Met vegen schuif je naar links en naar rechts, en een paar stipjes onderaan tonen waar je bent. De positie blijft onthouden zolang het spel open is.
- **Indeling:**
  - links de keukenhoek met kakelugn, kast en klok;
  - in het midden raam, tafel, stoelen, lamp en kleed;
  - rechts de slaaphoek met bed en boekenkast, de deur, en de haak met riem en reflectievest.
- **Diepte:** zachte perspectief: een diepere vloer, en zijwanden aan de uiterste randen. Meubels blijven recht van voren getekend, en wat verder naar voren staat is iets groter en ligt over wat erachter staat.
- **Huisdierspullen:** gekochte spullen staan op een vaste plek in de kamer:
  - de bakjes bij de kakelugn;
  - de kattenmand en de krabpaal links;
  - de hondenmand rechts bij het bed;
  - de bal en de muis op het kleed;
  - de riem met het vest aan de haak bij de deur.

  De voerzakken staan niet in de kamer.
- **Lege kattenmand:** als Kanelbulle niet in zijn mand ligt, is de mand leeg (nieuw plaatje).

## Animaties van de dieren

Er zijn losse houdingen geschilderd. De beweging maakt het spel zelf: verschuiven, een huppeltje bij elke stap, ademen, en wisselen tussen twee loopplaatjes.

- **Kanelbulle:** zitten, twee loopplaatjes, eten, spelen met de muis, krabben aan de krabpaal, opgerold slapen, slapen in de mand, en sip liggen.
- **De hond:** zitten, twee loopplaatjes, eten, speels buigen met de bal, blij liggen, slapen in zijn mand, en sip liggen.
- **Gedrag in de kamer:** elk dier kiest om de paar seconden iets te doen, maar alleen wat kan.
  - Naar de bak lopen en eten, als er voer is.
  - Spelen, als het speeltje gekocht is.
  - Krabben, als de krabpaal er is.
  - Bij het raam zitten.
  - Liggen.

  's Nachts slapen ze in hun mand, of op de vloer als er geen mand is. Een sip dier (tevredenheid onder 30) ligt stil.
- **Aaien:** tik je op een dier, dan blijft het staan, komen er hartjes en hoor je spinnen of een blafje.
- **Bij de beek:** Kanelbulle zit of ligt. De hond zit, ligt, of snuffelt af en toe (een korte huppel en een snuffelwolkje), en bij een gevonden extra vondst springt hij even op. Een sippe hond ligt.
- **Beweging verminderen:** staat op de telefoon "minder beweging" aan, dan blijven de dieren stil in hun houding.

## Winkel

- **Tabbladvolgorde in het dorp:** goudsmid, ijzerwaren, timmerman, **dierenwinkel**, station, loppis.
- **Bovenaan:** Maja met een zin. Die hangt ervan af of je een hond hebt en of het voer bijna op is.
- **Indeling:**
  - het blok **Kanelbulle**;
  - daaronder het blok **Hond**. Zonder hond staat daar één kaart: "Adopteer een hond (gratis)", met een naamveld en een knop.
- **Timmerman:** de kattenmand verdwijnt daar uit de lijst.
- **Loppis:** huisdierspullen kun je niet op de loppis verkopen.

## Bestaande opslag (migratie)

- Had de speler de kattenmand al (`owned` bevat `catbed`)? Dan haalt het spel hem uit `owned` en telt hij als Kanelbulles spullen. Er wordt niets terugbetaald en niets dubbel gekocht.
- Kanelbulle begint op 60 tevredenheid, met 7 porties voer.

## Gekozen aanpak

1. **Gekozen: berekenen 's nachts.** De tevredenheid verandert alleen bij het slapen, plus het aaien en de snacks van die dag. Dat is eenvoudig en voorspelbaar, en het past bij hoe het spel al met dagen werkt (goudprijs, loppiskopers).
2. Doorlopend per pan laten dalen: niet gekozen. Dat geeft meer druk tijdens het wassen, en dat past niet bij een gezellig spel.
3. Elke dag opnieuw vanaf nul: niet gekozen. Dan kost één vergeten dag te veel.

## Techniek (de keuzes van Claude)

- Dezelfde opbouw als de loppis:
  - een nieuw bestand `src/pets.js` met de artikelen, de nachtberekening en de gezelligheidspunten;
  - de winkel, het stuga-paneel en de meldingen in `main.js`;
  - teksten in drie talen in `i18n.js`;
  - de uitleg in `help.js`.
- De dierenwinkel komt als `'djur'` in `SHOPS`.
- **Toestand per dier:** `pets: { cat: {...}, dog: null | {...} }`. Per dier: `name`, `happy`, `food`, `snacks`, `items: []`, `pettedDay`, `snackDay`. Daarnaast `petShared.brush`.
- **Hond bij de beek:**
  - via `getOptions()` krijgt de pan `dogFind` (de kans);
  - de pan laat bij `scoop()` een extra vondst toe, zoals de lamp dat al doet;
  - `discardNugget` krijgt via een hook de kans om het klompje te redden.
- **Plaatjes:**
  - al binnen: `shop-maja`, `dog`, `cat-sad` en `pet-*` (12 artikelen);
  - nog onderweg: `room-wide`, de houdingen van de kat (6), de houdingen van de hond (6), de lege kattenmand en een nieuwe sippe Vallhund;
  - zolang die er niet zijn, gebruik ik emoji als tijdelijke vervanging, zoals bij de loppis;
  - de hond in de beekscène staat naast de kat, met een per-plek positie in `scenes.js`.

## Wat de bouwer zelf invult

- De precieze plek van de hond per beekscène, en de plekken van meubels en spullen in de brede kamer.
- Hoe snel de dieren lopen, en hoe lang ze iets blijven doen.
- De teksten van Maja en de meldingen (vriendelijk, kort, in drie talen).
- Hoe de tevredenheidsbalk eruitziet (in de stijl van de bestaande balken).
