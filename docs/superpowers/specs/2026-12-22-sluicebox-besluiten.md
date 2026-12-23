# Sluicebox — besluiten en afwijkingen van de specificatie

Hoort bij `2026-12-22-sluicebox-specificatie.md` (het document van de gebruiker, ongewijzigd overgenomen). Waar dit bestand iets anders zegt, gaat dit bestand voor.

## Besluiten van de gebruiker (22-12-2026)

- **Nieuwe versie, de huidige blijft.** De sluicebox komt in de tak `LillaGuldbacken_sluicebox`, afgesplitst van `LillaGuldbacken_3d` op commit `0448e29`. De takken `LillaGuldbacken_3d` en `LillaGuldbacken_2d` krijgen geen sluicebox-code.
- **Prijs:** de sluicebox kost evenveel als alle pannen bij elkaar. Nu is dat 0 + 250 + 800 + 2.200 + 5.000 = 8.250 kr. De prijs wordt uit `PANS` berekend, zodat hij meeloopt als een panprijs verandert. (De 3.500 kr uit §4.4 vervalt.)
- **Zwaartepunt:** "Besteed vooral aandacht aan het gedrag van water en sediment. Dat bepaalt uiteindelijk of de sluicebox aanvoelt als een echt goudzoekgereedschap."
- **Conceptplaatjes:** `C:\Users\Detect\Downloads\8dc6dc1a-65a9-4579-9d2c-7d8fde19f95a.png` (hoofdrichting) en `C:\Users\Detect\Downloads\Goudzoeken in Ädelfors-beek.png` (opzet op de telefoon). Ze zijn richting, geen plaatjes om in het spel te plakken.
- Niets online zetten zonder akkoord van de gebruiker.

## Wat de code anders doet dan de specificatie aanneemt (verkenning 22-12-2026)

- In de rugzak kun je nu niets kiezen; een pan kies je alleen in de ijzerwinkel (`src/main.js`, rond regel 572–596 en 680–715). "Backpack selection" uit §4.4 is dus nieuw werk.
- De lopende pan wordt nergens opgeslagen; na herladen is hij weg. Voor concentraat mag dat niet (§4.3).
- `save()` slikt opslagfouten stil in; de specificatie wil ze zichtbaar.
- Opslaan voegt ondiep samen (`{...fresh(), ...opgeslagen}`) en heeft geen versienummer: een genest `sluice`-object moet zelf genormaliseerd worden.
- `startDust` in `src/pan.js` halveert stof bij een verkeerde zonevolgorde, vermenigvuldigt met een lampbonus (kan stof bijmaken) en laat minder dan 2 stof stil verdwijnen. In concentraat-modus mag geen van drie.
- `onLoss` meldt alleen het eerste verlies per pan: te weinig voor een sluitende boekhouding.
- `travel()` controleert niet op lopend werk.
- Uitrol: `.github/workflows/pages.yml` staat op `LillaGuldbacken_3d` en bouwt 3D en 2D naar `site/3d` en `site/2d`. Een derde versie vraagt een aanpassing van die workflow op `LillaGuldbacken_3d` (alleen het workflow-bestand en de keuzepagina, geen spelcode). De cachenaam van de nieuwe versie mag niet met `guldbacken-` beginnen, anders wissen de versies elkaars cache.
- Opslag: in de broncode blijft de sleutel `lilla-guldbacken-v1` (§4.3); bij uitrol krijgt de sluicebox-versie een eigen sleutel, net als de 2D-versie, zodat de versies elkaars spelstand niet delen.

## Keuzes van Claude

- **Drie plannen**, elk met werkende, geteste software: (A) het rekenmodel: batches, boekhouding, stroming, sediment, fasen en opruimen, zonder scherm; (B) inbouw in het spel: opslag, winkel, rugzak, gereedschap kiezen, concentraat in de pan, teksten, en een eenvoudige 2D-weergave waarmee de hele lus speelbaar is; (C) de 3D-werkplek met water en sediment in beeld, invoer, geluid, afwerking, schermafbeeldingen en uitrol als derde versie.
- **Stof (fijn goud)** zit in elke emmer ruw grind, in dezelfde hoeveelheid per pan-inhoud als de XP-pan nu als voorraad neemt (26–34). De goot vangt daar maar een deel van, afhankelijk van de afstelling. Dit is nieuwe waarde in het spel en dus een balanskeuze die de gebruiker kan terugdraaien.
- **Fijn stof en de pan (23-12-2026).** Alleen de XP-pan kan stof uit concentraat halen, net als nu bij gewoon pannen. Was je concentraat uit met een andere pan, dan blijft het zwarte zand over en gaat het terug in de rugzak, met het stof er nog in. Het spel laat niet zien of er stof in zit. Zwart zand kun je later met de XP-pan uitwassen of weggooien.
- **Verlies in de pan.** Wat je uit een concentraatpan opraapt, telt meteen. Wat aan het eind niet is opgeraapt, is verloren. Herlaad je het spel midden in zo'n pan, dan gaat alles wat nog niet was opgeraapt terug in het concentraat.
- **Tijd.** Een ronde met een volle emmer kost 0,16 dag (neerzetten 0,03, emmer 0,03, voeren 0,06, opruimen 0,04), plus de gewone tijd per concentraatpan. Zes losse pannen kosten nu 0,39 dag. De lamp telt één keer per emmer en één keer per concentraatpan.
- **Reizen.** Ligt er nog goud of ander materiaal in de goot, dan vraagt het spel of je eerst wilt opruimen. Een lege goot gaat ongemerkt mee. Concentraat in de rugzak reist mee.
- **Geen hoekgetal in beeld.** De speler ziet twee meters zonder cijfers (waterstroom en belading), een waterpas en een hint die beschrijft wat er te zien is. Cijfers staan alleen in het hulpscherm voor ontwikkelaars.
- **Eén pan-inhoud** is de eenheid voor ruw grind; een emmer is 6 pan-inhouden. Geen panbonus, geen noodkorrel, geen lamp- of hondbonus bij het vullen van de emmer.

## Keuzes van Claude voor de 3D-fase (23-12-2026)

- **Eén 3D-beeld tegelijk.** De pan en de goot delen nooit tegelijk een 3D-beeld; wie wisselt, krijgt het andere. Dat spaart een telefoon.
- **2D blijft compleet.** Het 2D-beeld van de goot blijft bestaan als terugval: zonder 3D op het toestel, na een storing in het beeld, of als de speler 3D uitzet.
- **Slepen én knoppen.** In het 3D-beeld kun je de uiteinden van de goot, de omleidingssteen en de schep met je vinger bedienen. De knoppen blijven en kunnen alles ook.
- **Derde versie heet "goot".** Online komt de versie met goot op `/goot/`, naast `/3d/` en `/2d/`, met een eigen spelstand. Dat wordt voorbereid en pas online gezet na akkoord van de gebruiker.
