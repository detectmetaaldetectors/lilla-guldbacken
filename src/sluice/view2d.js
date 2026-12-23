// Een eenvoudige tekening van de goot van opzij: het water stroomt van links naar rechts. Kijkt alleen, verandert niets.
import { SLUICE } from './config.js';
import { bedState } from './sediment.js';

const G = SLUICE.geometry;
const INSIDE = 2.2; // wat er in de goot zit is zoveel keer hoger getekend, anders is het niet te zien
const SLIDE_FROM = 3; // vanaf zoveel graden schuift het zand al, nog voor er iets valt
const COLOR = {
  sky: '#2c5a49', stream: '#4a8b97', deep: '#2d6672', bed: '#5d4b39', box: '#c9c3b4', water: 'rgba(120, 205, 230, .6)',
  riffle: '#6b6f70', sand: '#d8bd8a', scoop: '#8d9499', bucket: '#7a5a3a', stone: '#7f8583',
};

export function createView2d(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 1, h = 1, time = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function shape(color, points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }

  const box = () => ({ x0: w * 0.12, length: w * 0.62 });
  const perMeter = () => h * 1.3;
  const surface = () => h * 0.42;

  function drawStream(site) {
    const { x0, length } = box();
    const drop = (site?.drop ?? 0.1) * perMeter();
    const depth = (site?.depth ?? 0.18) * perMeter();
    const level = (x) => surface() + drop * Math.min(1, Math.max(0, (x - x0) / length));
    const xs = [0, x0, x0 + length, w];
    shape(COLOR.stream, [...xs.map((x) => [x, level(x)]), [w, h], [0, h]]);
    shape(COLOR.bed, [...xs.map((x) => [x, level(x) + depth]), [w, h], [0, h]]);
    ctx.strokeStyle = 'rgba(255, 255, 255, .35)';
    ctx.lineWidth = 2;
    const run = (time * 60 * (site?.speed ?? 0.5)) % 60;
    for (let x = run - 60; x < w; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, level(x) + 5);
      ctx.lineTo(x + 18, level(x + 18) + 5);
      ctx.stroke();
    }
  }

  /** De goot met de bodem langs de x-as, vanaf (0, 0). `slide` van -1 tot 1: zover ligt het zand naar één kant. */
  function drawBox(session, field, length, slide) {
    const unit = perMeter() * INSIDE * 0.45;
    const at = (s) => (s / G.length) * length;
    const wall = G.wall * unit;
    shape(COLOR.box, [[0, -wall], [length, -wall], [length, 4], [0, 4]]);
    shape('rgba(30, 45, 45, .55)', [[2, -wall + 3], [length - 2, -wall + 3], [length - 2, 0], [2, 0]]);
    if (!session) return;
    const { fill, load } = bedState(session.bed);
    const lying = Object.values(session.parts).reduce((sum, { bulk }) => sum + bulk.light + bulk.heavy + bulk.gravel + bulk.clay, 0);
    if (field && !field.dry) shape(COLOR.water, [[0, 0], ...field.cells.map((c) => [at(c.s), -c.h * unit]), [length, 0]]);
    ctx.fillStyle = COLOR.sand;
    load.forEach((grains, i) => {
      const height = Math.min(wall * 0.7, grains * 0.12);
      if (height > 0) ctx.fillRect(at(i * G.cellLength), -height, at(G.cellLength) + 0.5, height);
    });
    const [riffles] = G.zones.riffles;
    fill.forEach((share, k) => {
      const from = k === 0 ? 0 : riffles + (k - 1) * G.riffleSpacing;
      const wide = k === 0 ? G.zones.mat[1] : G.riffleSpacing;
      const height = share * G.riffleHeight * unit * 1.6;
      ctx.fillRect(at(from) + 2, -height, at(wide) - 4, height);
    });
    if (lying > 0) { // opgetild: het zand ligt los en schuift naar de lage kant
      const height = wall * Math.min(0.8, 0.15 + lying / 2500);
      const middle = length / 2 + slide * length * 0.32;
      shape(COLOR.sand, [[middle - length * 0.3, 0], [middle, -height], [middle + length * 0.3, 0]].map(([x, y]) => [Math.min(length, Math.max(0, x)), y]));
    }
    ctx.fillStyle = COLOR.riffle;
    for (let k = 0; k <= G.riffleCount; k++) ctx.fillRect(at(riffles + k * G.riffleSpacing) - 1.5, -G.riffleHeight * unit * 1.8, 3, G.riffleHeight * unit * 1.8);
  }

  function drawBucket(x, y, share, size = Math.min(w * 0.16, h * 0.28)) {
    shape(COLOR.bucket, [[x - size / 2, y - size], [x + size / 2, y - size], [x + size * 0.38, y], [x - size * 0.38, y]]);
    const top = size * 0.85 * Math.min(1, share);
    if (top > 0) shape(COLOR.sand, [[x - size * 0.38 - top * 0.1, y - 3 - top], [x + size * 0.38 + top * 0.1, y - 3 - top], [x + size * 0.36, y - 3], [x - size * 0.36, y - 3]]);
  }

  function drawScoop({ pour, submerged }, x, y) {
    const by = submerged ? y + 6 : y - 34;
    ctx.save();
    ctx.translate(x, by);
    ctx.rotate(0.45);
    shape(COLOR.scoop, [[-26, -10], [8, -10], [14, 4], [-26, 4]]);
    ctx.restore();
    ctx.fillStyle = COLOR.sand;
    for (let i = 0; i < pour * 7; i++) {
      const fall = (time * 2 + i * 0.37) % 1;
      ctx.fillRect(x + 12 + ((i * 5) % 11), by + 4 + fall * (submerged ? 10 : 34), 3, 3);
    }
  }

  /** Van boven gezien hoe de goot tegen de stroom in gedraaid ligt. */
  function drawTurned(yaw) {
    ctx.save();
    ctx.translate(w - 46, 34);
    ctx.fillStyle = COLOR.stream;
    ctx.fillRect(-36, -24, 72, 48);
    ctx.strokeStyle = 'rgba(255, 255, 255, .6)';
    ctx.beginPath();
    for (const y of [-16, 0, 16]) { ctx.moveTo(-32, y); ctx.lineTo(32, y); }
    ctx.stroke();
    ctx.rotate(((yaw + 8) * Math.PI) / 180); // iets overdreven, anders zie je een paar graden niet
    ctx.fillStyle = COLOR.box;
    ctx.fillRect(-26, -7, 52, 14);
    ctx.restore();
  }

  /**
   * Tekent één beeld. `look` = { pour: 0..3, submerged, fetch, lift: { tilt, carry } | null }; `fetch` loopt van 0 naar 1
   * terwijl de schep naar de emmer gaat en terug, en is anders null.
   */
  function draw(session, field, look, dt) {
    time += dt;
    ctx.fillStyle = COLOR.sky;
    ctx.fillRect(0, 0, w, h);
    drawStream(session?.site);
    const { x0, length } = box();
    const inStream = ['adjusting', 'preparing', 'feeding', 'rinsing'].includes(session?.phase);
    if (inStream) {
      const { setup, site, bed } = session;
      const y0 = surface() - setup.zUp * perMeter();
      const y1 = surface() + (site.drop - setup.zDown) * perMeter();
      const pile = Math.min(1, bedState(bed).outletBlock * 1.5) * h * 0.16;
      const ground = surface() + site.depth * perMeter();
      const lower = ground + site.drop * perMeter();
      if (pile > 1) shape(COLOR.sand, [[x0 + length, lower], [x0 + length + 34, lower - pile], [x0 + length + 80, lower]]);
      // de stenen onder de twee kanten
      shape(COLOR.stone, [[x0 + 2, y0 + 4], [x0 + 30, y0 + 4], [x0 + 36, ground], [x0 - 4, ground]]);
      shape(COLOR.stone, [[x0 + length - 30, y1 + 4], [x0 + length - 2, y1 + 4], [x0 + length + 4, lower], [x0 + length - 36, lower]]);
      ctx.save();
      ctx.translate(x0, y0);
      ctx.rotate(Math.atan2(y1 - y0, length));
      drawBox(session, field, Math.hypot(length, y1 - y0), 0);
      ctx.restore();
      if (session.phase === 'feeding') {
        const size = w * 0.1;
        const share = session.batch ? Object.values(session.batch.bulk).reduce((a, b) => a + b) / Object.values(session.batch.full).reduce((a, b) => a + b) : 0;
        shape(COLOR.stone, [[2, surface() - 6], [size + 6, surface() - 6], [size + 12, ground], [0, ground]]);
        drawBucket(size / 2 + 4, surface() - 6, share, size);
        const away = look.fetch === null ? 0 : Math.sin(Math.PI * look.fetch); // 1 = bij de emmer
        if (session.scoop) drawScoop(look, x0 + 8 - away * (x0 - size / 2), y0 - away * size * 0.6);
      }
      if (session.setup.yaw !== 0) drawTurned(session.setup.yaw);
      return;
    }
    const done = session?.concentrate?.bulk ?? session?.catchBucket.bulk;
    drawBucket(w * 0.84, h * 0.94, done ? (done.light + done.heavy + done.gravel) / 1500 : 0);
    // op de kant, in de handen of boven de emmer
    const carry = look.lift ? look.lift.carry : session?.phase === 'cleanup' ? 1 : 0;
    const tilt = look.lift?.tilt ?? 0;
    ctx.save();
    ctx.translate(x0 + length / 2 + carry * w * 0.12, h * (look.lift || carry ? 0.46 : 0.3) - Math.sin(Math.PI * carry) * h * 0.08);
    ctx.rotate((tilt * Math.PI) / 180);
    ctx.translate(-length / 2, 0);
    const over = Math.max(0, Math.abs(tilt) - SLIDE_FROM) / (SLUICE.tuning.cleanup.spill.channel.angle - SLIDE_FROM);
    drawBox(session, null, length, Math.sign(tilt) * Math.min(1, over));
    ctx.restore();
  }

  resize();
  return { draw, resize, dispose() { ctx.clearRect(0, 0, w, h); } };
}
