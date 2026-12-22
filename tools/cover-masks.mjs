#!/usr/bin/env node
// Maakt de maskers waarmee dieren achter voorwerpen uit het schilderij verdwijnen.
//
// Gebruik: node tools/cover-masks.mjs [plek ...]      (zonder plek: alle plekken met voorwerpen)
// Leest src/assets/game/loc-<plek>.webp en de voorwerpen (cover) uit src/sceneplaces.js, en schrijft per
// plek en per diepte src/assets/game/cover-<plek>-<diepte>.webp: zwart waar het voorwerp zit, verder
// doorzichtig, precies zo groot als het stuk schilderij dat in de strook te zien is (view).
// Zo'n plaatje mag je ook met de hand bijwerken in een tekenprogramma: zwart erbij = daar verdwijnt
// een dier, weggummen = daar blijft het te zien. Draai je dit script opnieuw, dan wordt het overschreven.
// Nodig: ffmpeg (voor het lezen en schrijven van webp).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PLACES } from '../src/sceneplaces.js';
import { coverAlpha } from './cover-pixels.mjs';

const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'game');

function ffmpeg(args, input) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.error) throw new Error(`ffmpeg starten lukt niet: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr.toString()}`);
  return r.stdout;
}

const wanted = process.argv.slice(2);
for (const [loc, P] of Object.entries(PLACES)) {
  if (!P.cover?.length || (wanted.length && !wanted.includes(loc))) continue;
  const [vx, vy, vw, vh] = P.view;
  // het schilderij op 900 breed, en daaruit het stuk dat in de strook te zien is
  const px = ffmpeg(['-i', path.join(ART, `loc-${loc}.webp`), '-vf', `scale=900:900,crop=${vw}:${vh}:${vx}:${vy}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  if (px.length !== vw * vh * 4) throw new Error(`${loc}: onverwachte maat van het schilderij`);
  for (const z of [...new Set(P.cover.map((c) => c.z))].sort((a, b) => a - b)) {
    const alpha = coverAlpha(px, vw, vh, P.cover.filter((c) => c.z === z), vx, vy);
    const out = Buffer.alloc(vw * vh * 4); // zwart, met de dekking als doorzichtigheid
    for (let i = 0; i < vw * vh; i++) out[i * 4 + 3] = alpha[i];
    const file = path.join(ART, `cover-${loc}-${z}.webp`);
    ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${vw}x${vh}`, '-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', file], out);
    const covered = alpha.reduce((n, a) => n + (a > 127 ? 1 : 0), 0);
    console.log(`${path.basename(file)}: ${P.cover.filter((c) => c.z === z).map((c) => c.name).join(', ')} (${((covered / alpha.length) * 100).toFixed(1)}% gedekt)`);
  }
}
