# Lilla Guldbäcken – Netlify-versie (v2.0)

## Uploaden naar Netlify (zonder code)
1. Ga naar https://app.netlify.com/drop
2. Sleep de map **`dist`** (of het bestand `../Lilla-Guldbacken-netlify.zip`) in het venster.
3. Klaar. Open de link op je telefoon en kies "Op beginscherm zetten" voor de app-versie.

## Opnieuw bouwen na een wijziging
```
npm install
npm run build
```
De nieuwe versie staat dan in `dist`. Spelers krijgen automatisch een melding "nieuwe versie, tik om te verversen".

## Testen
`npm test` controleert de regels van het spel. Dat duurt ongeveer een minuut. Wat elk bestand in `tests` bewaakt:

- `pets`: de huisdieren: voer, tevredenheid, gezelligheid en de hulp van de hond.
- `cover-pixels` en `sceneplaces`: de dieren in het landschap staan op de goede plek en verdwijnen netjes achter struiken en stenen.
- `savegame`: een oude of beschadigde spelstand opent gewoon, en je geld en spullen blijven bewaard.
- `pan-concentrate`: in de goudpan zit precies wat er uit de goot kwam, en gewoon scheppen werkt nog als vroeger.
- `sluice-batch`: het grind in de emmer: vullen, nat maken, klei breken en zeven.
- `sluice-flow`: het water in de goot.
- `sluice-sediment`: het zand en het goud in de goot: wat blijft liggen en wat spoelt weg.
- `sluice-cleanup`: optillen en uitspoelen, zonder dat er iets bij komt of zomaar verdwijnt.
- `sluice-session`: een ronde bij de goot van begin tot eind, ook als je tussendoor stopt en later verdergaat.
- `sluice-report`: goed afstellen levert meer op dan slordig werken.
- `sluice-store`: het concentraat en het zwarte zand in de rugzak: elke vondst telt één keer.
- `sluice-handoff`: wat er van de goudpan naar je voorraad gaat, wat verloren is en wat er bij vertrek terug in de rugzak gaat.
- `sluice-runner`: de goot loopt op elk toestel even snel.
- `sluice-observe`: de meters en de aanwijzingen kloppen met wat er in de goot gebeurt.
- `sluice-view2d`: de tekening van de goot verandert niets aan het spel, en het water loopt nooit bergop.
- `sluice-shop`: de goot kost evenveel als alle pannen samen.
- `sluice-loop`: alles achter elkaar, van de emmer tot je voorraad: er raakt niets zoek, er komt niets dubbel bij en zonder goud in de emmer vind je ook geen goud.

De plaatjes voor de dierenwinkel maak je opnieuw met `python3 tools/pets-art.py <map met bronplaatjes>`.

## Via Git (optioneel)
`netlify.toml` staat al klaar: build-commando `npm run build`, publicatiemap `dist`.

## Wat is er nieuw t.o.v. de eerste versie
- De goudwasgoot: een lange bak met ribbels die je in de beek zet. Het stromende water wast een hele emmer grind in één keer.
  - Je koopt hem in het dorp bij IJzerwaren. Hij kost evenveel als alle pannen samen. Bij de beek kies je daarna zelf of je de goot of de goudpan gebruikt.
  - Een ronde gaat zo: kies een plek, stel de goot af, voer het grind beetje bij beetje, laat het lichte zand wegspoelen, til de goot op en spoel hem uit. Wat overblijft is het concentraat. Dat gaat in je rugzak en was je uit in de goudpan.
  - Na een gewone pan blijft er zwart zand over. Daar kan nog heel fijn goud in zitten, en alleen de XP-pan haalt dat eruit. Bewaar het dus tot je die hebt.
  - In het spel staat de uitleg onder Help, bij Goudwasgoot.
- Drie talen: Nederlands, Svenska, English (keuze op het beginscherm en in Rugzak → Instellingen; onthoudt je keuze, kiest automatisch op basis van de telefoontaal).
- Goudprijs per dag (80–130%): verkoop slim op goede dagen.
- 's Avonds een knop "naar huis om te slapen" direct bij de beek.
- Werkt offline en als app op het beginscherm (service worker, echte PNG-iconen, ook voor iPhone).
- Melding als je de telefoon dwars houdt; aangepast voor kleine schermen (iPhone SE).
- Trillen aan/uit-knop, geen per ongeluk tekst selecteren of in-zoomen.
- Bugfix: de landschapjes bij het Station toonden een verkeerde/lege lucht.
- Lange namen in de pan vallen niet meer buiten beeld.
- De Steam-pagina's (/login, /explore …) uit de vorige versie zijn verwijderd.

De `_headers` in `dist` regelt caching op Netlify (spelbestanden lang cachen, `index.html` en `sw.js` altijd vers).
