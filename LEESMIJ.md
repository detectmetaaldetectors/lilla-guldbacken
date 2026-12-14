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
`npm test` controleert de regels voor de huisdieren (voer, tevredenheid, gezelligheid, hulp van de hond). De plaatjes voor de dierenwinkel maak je opnieuw met `python3 tools/pets-art.py <map met bronplaatjes>`.

## Via Git (optioneel)
`netlify.toml` staat al klaar: build-commando `npm run build`, publicatiemap `dist`.

## Wat is er nieuw t.o.v. de eerste versie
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
