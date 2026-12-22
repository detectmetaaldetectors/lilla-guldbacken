# Dieren ín het landschap — kort ontwerp

Datum: 22-12-2026. Status: goedgekeurd door de gebruiker in het gesprek ("prima").

## Waarom

De dieren bij de beek lopen nu als een laag bovenop het schilderij. Een eland loopt daardoor vóór een boomstam langs waar hij achter hoort. Het doel is geloofwaardigheid: een dier loopt ín het landschap, achter het ene voorwerp langs en voor het andere.

## Wat de speler ziet

- Een dier verdwijnt achter alles wat dichterbij staat (stam, rots, varens, struik) en loopt voor alles wat verder weg is.
- Elk dier gaat op zijn route minstens één keer ergens achterlangs.
- Drie dieptes: **ver** (eland, rendieren), **midden** (vos, poolvos, haas, sneeuwhaas, ree, das, eekhoorn, uilen) en **voor** (kat, hond, ijsvogel).
- Zonnestralen, mist, maan, sterren en noorderlicht blijven zoals ze zijn.

## Doelen, niet-doelen, mag niet

- **Doel:** de vier plekken met dieren (Ädelfors, Falun, Lannavaara, Kiruna), in de 2D- en de 3D-versie.
- **Niet-doel:** het landschap zelf in de diepte laten bewegen, nieuwe schilderijen, nieuwe dieren, het dorp.
- **Mag niet:** een zichtbare naad of verkleuring in het schilderij (ook niet in de schemer of 's nachts), een dier dat half door een voorwerp heen steekt waar dat niet klopt, of een wild dier dat over de zittende kat of hond heen loopt.

## Aanpakken

1. **Uitsnedes uit het bestaande schilderij (gekozen).** Per plek krijgen vier tot zes voorwerpen een omtrek en een diepte. Geen nieuwe plaatjes, het schilderij blijft zoals het is. Nadeel: de rand van rafelige dingen (varens) is minder fijn; op de smalle strook valt dat naar verwachting weinig op.
2. **Het schilderij opnieuw in lagen laten maken.** Geeft ook diepte-beweging, maar is veel nieuw tekenwerk en de stijl wordt snel net anders. Afgevallen.

Gekozen is 1: het lost precies het probleem op, zonder nieuw tekenwerk.

## Volgorde

Eerst Ädelfors als proef in de 3D-versie. De gebruiker kijkt of het klopt. Daarna Falun, Lannavaara en Kiruna, en dan hetzelfde in de 2D-versie.

## Keuzes van Claude (aan de bouwer)

- **Verbergen in plaats van overplakken.** Het dier wordt onzichtbaar gemaakt op de plek van het voorwerp (een masker op de dierenlaag), in plaats van een stukje schilderij er opnieuw overheen te leggen. Voor de speler is het resultaat gelijk, maar de kleur van ochtend, schemer en nacht klopt dan vanzelf en er kan geen naad ontstaan.
- **Diepte als getal.** Elk voorwerp en elke route krijgt een dieptegetal; een voorwerp verbergt een dier als het voorwerp dichterbij is. Zo kan een voorwerp tussen twee routes in staan.
- **Omtrekken met de hand,** in de maten van het schilderij (900 breed), met een zachte rand. Controle met een testweergave die de omtrekken gekleurd over het schilderij toont (alleen bij `npm run dev`).
- **Routes** worden per plek verlegd waar dat nodig is om achter een voorwerp langs te komen; ze blijven uit de buurt van de plek waar de kat en de hond zitten.
- In het noorden staat weinig hoogs: daar gaat het vooral om rotsblokken, lage berken en de heuvelrand.
