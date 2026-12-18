// Geschilderde spelplaatjes (Nano Banana, uitgesneden en opgeschoond).
// art('find-nugget') geeft de url; artImage('pan-tin') een geladen <img> voor op het canvas.
const files = import.meta.glob('./assets/game/*.webp', { eager: true, import: 'default' });

const urls = {};
for (const [path, url] of Object.entries(files)) urls[path.split('/').pop().replace('.webp', '')] = url;

export const art = (name) => urls[name];
export const hasArt = (name) => name in urls;

const cache = new Map();
export function artImage(name) {
  let img = cache.get(name);
  if (!img && urls[name]) {
    img = new Image();
    img.decoding = 'async';
    img.src = urls[name];
    cache.set(name, img);
  }
  return img && img.complete && img.naturalWidth ? img : null;
}

/** Plaatjes voor het canvas alvast laden, zodat de eerste pan niet zonder plaatjes begint. */
export function preloadArt(prefixes) {
  for (const name of Object.keys(urls)) if (prefixes.some((p) => name.startsWith(p))) artImage(name);
}

/** Vondst-icoon; de vijf maten goud lopen duidelijk op van stof naar klompje. */
const FIND_SCALE = { dust: 0.55, grain: 0.36, flake: 0.52, picker: 0.7, nugget: 0.95 };
export function findImg(type, size) {
  const s = Math.round(size * (FIND_SCALE[type] || 0.9));
  return `<span class="find-ico" style="width:${size}px;height:${size}px"><img src="${urls['find-' + type]}" width="${s}" height="${s}" alt="" loading="lazy" decoding="async"></span>`;
}
