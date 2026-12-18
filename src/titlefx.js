// Bewegende laag voor het beginscherm (WebGL).
// Gebruikt de geschilderde scène + een dieptekaart (rood = diepte, groen = water) om:
// - parallax te maken (kantel je telefoon: voorgrond schuift meer dan achtergrond)
// - zonnestralen achter de voorgrond, mist tussen de verre bomen
// - rimpelend water met glinsteringen, alleen op het water
// - dag, avond en nacht (verlichte ramen, vuurvliegjes)
// - twinkelend goud en sterretjes bij het logo, op de juiste diepte
// Lukt WebGL niet, dan blijft de gewone afbeelding staan.
import sceneUrl from './assets/title-scene.webp';
import depthUrl from './assets/title-depth.webp';

const IMG_W = 896;
const IMG_H = 736;
const FOCUS = 0.45; // diepte van de pan: die blijft stil staan bij kantelen
const STRENGTH = 0.022; // hoeveel de scène verschuift

// [x, y] in pixels van de afbeelding, grootte, fase, diepte
const SPARKLES = [
  [428, 336, 18, 0.0, 0.44], [470, 362, 11, 1.9, 0.44], [362, 384, 10, 3.4, 0.44], [410, 398, 8, 4.6, 0.44],
  [568, 538, 15, 1.0, FOCUS], [668, 562, 12, 2.8, FOCUS], [612, 548, 8, 4.1, FOCUS], [520, 548, 7, 5.3, FOCUS],
];
// Ramen en deur van het huisje (gloeien 's avonds)
const WINDOWS = [[616, 112, 13], [707, 168, 14], [616, 180, 12]];

const VERT = `
attribute vec2 aPos;
varying vec2 vP;
void main() { vP = aPos * 0.5 + 0.5; vP.y = 1.0 - vP.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Telefoons rekenen met 'mediump' echt op halve precisie (pc's niet): dan valt de ruis
// voor mist en glinsteringen weg en is de rimpeling te klein om te zien. Daarom highp waar het kan.
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vP;
uniform sampler2D uImg;
uniform sampler2D uDepth;
uniform vec4 uView;      // xy = verschuiving, zw = schaal (scherm -> afbeelding)
uniform vec2 uTilt;
uniform float uTime;
uniform float uNight;
uniform float uDusk;
uniform vec4 uSpark[8];  // x, y, grootte, fase (in afbeelding-uv)
uniform float uSparkD[8];
uniform vec3 uWin[3];
const float FOCUS = ${FOCUS.toFixed(3)};
const float STRENGTH = ${STRENGTH.toFixed(4)};
const float ASPECT = ${(IMG_W / IMG_H).toFixed(4)};

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
vec2 off(float d) { return uTilt * (d - FOCUS) * STRENGTH; }

float star(vec2 q, float r) {
  q /= r;
  float l = length(q);
  float rays = max(0.0, 1.0 - abs(q.x * q.y) * 60.0) * max(0.0, 1.0 - l);
  return rays + exp(-l * l * 18.0) * 0.9;
}

void main() {
  vec2 uv = uView.xy + vP * uView.zw;

  // parallax: een paar stappen zodat voorwerpen netjes voor elkaar schuiven
  // het logo (met bessen en cantharellen) en de onderrand blijven stil staan,
  // zodat ze precies aansluiten op het paneel en de palen eronder
  vec2 suv = uv;
  float d = texture2D(uDepth, uv).r;
  float fixd = clamp(smoothstep(0.6, 0.65, uv.y) * smoothstep(0.86, 0.93, d) + smoothstep(0.8, 0.83, uv.y), 0.0, 1.0);
  float keep = 1.0 - fixd;
  for (int i = 0; i < 3; i++) { suv = uv + off(d) * keep; d = texture2D(uDepth, suv).r; }

  // water: rimpelt licht
  float water = texture2D(uDepth, suv).g;
  vec2 wob = vec2(sin(suv.y * 140.0 + uTime * 2.2) * 0.0016, cos(suv.x * 90.0 + uTime * 1.7) * 0.0008) * water;
  vec3 c = texture2D(uImg, clamp(suv + wob, 0.001, 0.999)).rgb;
  vec3 orig = c;
  // logo en houten balk horen bij het menu: die veranderen niet mee met licht en tijd
  float ui = clamp(smoothstep(0.6, 0.65, suv.y) * smoothstep(0.86, 0.93, d) + smoothstep(0.8, 0.83, suv.y), 0.0, 1.0);
  // goud (geel en verzadigd) blijft 's nachts glanzen
  float gold = smoothstep(0.12, 0.3, (c.r + c.g) * 0.5 - c.b) * smoothstep(0.55, 0.75, c.r) * smoothstep(0.45, 0.62, c.g) * smoothstep(0.0, 0.08, c.r - c.g) * (1.0 - ui);

  float day = 1.0 - uNight;

  // mist tussen de verre bomen
  float far = 1.0 - smoothstep(0.03, 0.22, d);
  float mist = fbm(vec2(suv.x * 5.0 - uTime * 0.04, suv.y * 7.0)) * far;
  vec3 mistCol = mix(vec3(0.95, 0.93, 0.78), vec3(0.35, 0.45, 0.7), uNight);
  c = mix(c, mistCol, mist * 0.28);

  // zonnestralen vanuit linksboven, verstopt achter de voorgrond
  vec2 src = vec2(0.27, -0.08);
  vec2 dv = suv - src;
  float ang = atan(dv.x, dv.y);
  float rays = 0.5 + 0.5 * sin(ang * 23.0 + uTime * 0.25) * sin(ang * 9.0 - uTime * 0.17);
  rays = pow(rays, 3.0) * smoothstep(0.85, 0.05, length(dv)) * (1.0 - smoothstep(0.5, 0.7, d));
  vec3 sunCol = mix(vec3(1.0, 0.96, 0.78), vec3(1.0, 0.68, 0.38), uDusk);
  c += sunCol * rays * 0.22 * day;

  // glinsteringen op het water
  float g = noise(vec2(suv.x * 70.0 + uTime * 0.6, suv.y * 160.0 - uTime * 0.3));
  g = pow(g, 14.0) * 3.0 + pow(noise(vec2(suv.x * 30.0 - uTime * 0.4, suv.y * 80.0)), 10.0) * 1.5;
  c += vec3(1.0, 1.0, 0.95) * g * water * (0.7 * day + 0.25 * uNight);

  // avond: warm, lager licht
  vec3 duskCol = c * vec3(1.12, 0.84, 0.62) * 0.95 + vec3(0.2, 0.07, 0.0) * smoothstep(1.1, 0.0, length(dv));
  c = mix(c, duskCol, uDusk);

  // nacht: koel en donker, verre bomen donkerder
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 nightCol = mix(c * vec3(0.22, 0.27, 0.45), vec3(lum) * vec3(0.3, 0.38, 0.62), 0.45) * (0.75 + 0.35 * d);
  c = mix(c, nightCol, uNight * (1.0 - gold * 0.55));
  // maanlicht op het water
  c += vec3(0.5, 0.6, 0.85) * g * water * uNight * 0.5;

  // verlichte ramen en deur
  vec2 asp = vec2(ASPECT, 1.0);
  for (int i = 0; i < 3; i++) {
    float r = length((suv - uWin[i].xy) * asp) / uWin[i].z;
    c += vec3(1.0, 0.72, 0.32) * (exp(-r * r * 2.2) * 0.9 + exp(-r * 0.9) * 0.18) * uNight;
  }

  // vuurvliegjes ('s nachts), zweven tussen de bomen op middel-diepte
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    vec2 base = vec2(hash(vec2(fi, 1.3)), 0.18 + 0.5 * hash(vec2(fi, 7.1)));
    vec2 p = base + 0.035 * vec2(sin(uTime * (0.3 + 0.2 * hash(vec2(fi, 2.0))) + fi), cos(uTime * (0.25 + 0.2 * hash(vec2(fi, 3.0))) + fi * 1.7));
    float fd = 0.25 + 0.4 * hash(vec2(fi, 5.0));
    vec2 vp = p - off(fd);
    float r = length((uv - vp) * asp);
    float blink = 0.5 + 0.5 * sin(uTime * 2.0 + fi * 2.3);
    c += vec3(0.95, 1.0, 0.55) * exp(-r * r * 9000.0) * blink * uNight * 1.4;
    c += vec3(0.8, 1.0, 0.4) * exp(-r * r * 900.0) * blink * uNight * 0.12;
  }

  // twinkelend goud en sterretjes bij het logo
  for (int i = 0; i < 8; i++) {
    vec4 s = uSpark[i];
    vec2 vp = s.xy - off(uSparkD[i]);
    vec2 q = (uv - vp) * asp;
    float a = uTime * 0.6 + s.w;
    q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
    float tw = pow(0.5 + 0.5 * sin(uTime * 1.8 + s.w * 1.7), 6.0);
    c += vec3(1.0, 0.97, 0.8) * star(q, s.z) * tw * (0.8 + 0.4 * uNight);
  }

  c = mix(c, orig, ui);
  gl_FragColor = vec4(c, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function texture(gl, img, unit) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  return tex;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Licht per moment van de dag (t = 0 ochtend … 1 middernacht, zoals in het spel). */
export function lightFor(t) {
  const night = smooth(0.8, 0.95, t);
  const dusk = smooth(0.6, 0.78, t) * (1 - night * 0.6);
  return { night, dusk };
}

/**
 * Start de bewegende laag in `host` (de .title-scene).
 * opts.t: tijd van de dag in het spel; opts.demo: alles automatisch doorlopen.
 * Geeft een stop-functie terug.
 */
export function startTitleFx(host, opts = {}) {
  // 'Minder beweging' op het toestel: water, mist en glinsteringen blijven bewegen,
  // alleen het meeschuiven van het beeld (parallax) staat dan uit.
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !opts.demo;
  const canvas = document.createElement('canvas');
  canvas.className = 'ts-gl';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  if (!gl) return () => {};

  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn('Beginscherm-effecten uit:', e);
    return () => {};
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const u = {
    img: U('uImg'), depth: U('uDepth'), view: U('uView'), tilt: U('uTilt'), time: U('uTime'),
    night: U('uNight'), dusk: U('uDusk'), spark: U('uSpark'), sparkD: U('uSparkD'), win: U('uWin'),
  };
  gl.uniform4fv(u.spark, SPARKLES.flatMap(([x, y, r, ph]) => [x / IMG_W, y / IMG_H, r / IMG_H, ph]));
  gl.uniform1fv(u.sparkD, SPARKLES.map((s) => s[4]));
  gl.uniform3fv(u.win, WINDOWS.flatMap(([x, y, r]) => [x / IMG_W, y / IMG_H, r / IMG_H]));

  let running = true;
  let raf = 0;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0, last: 0 };
  const start = performance.now();

  // invoer: telefoon kantelen, of muis/vinger bewegen; anders zachte automatische beweging
  const onOrient = (e) => {
    if (e.gamma == null) return;
    tilt.tx = Math.max(-1, Math.min(1, e.gamma / 22));
    tilt.ty = Math.max(-1, Math.min(1, ((e.beta ?? 45) - 45) / 22));
    tilt.last = performance.now();
  };
  const onPointer = (e) => {
    const r = host.getBoundingClientRect();
    tilt.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    tilt.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    tilt.last = performance.now();
  };
  if (!reduce) {
    window.addEventListener('deviceorientation', onOrient);
    window.addEventListener('pointermove', onPointer, { passive: true });
  }

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(host.clientWidth * dpr));
    const h = Math.max(1, Math.round(host.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    // precies dezelfde uitsnede als de afbeelding eronder: midden horizontaal, onderkant vast
    const a = w / h;
    const ia = IMG_W / IMG_H;
    let sw = 1, sh = 1;
    if (a < ia) sw = a / ia; else sh = ia / a;
    gl.uniform4f(u.view, (1 - sw) / 2, 1 - sh, sw, sh);
  };

  const frame = (now) => {
    if (!running) return;
    const sec = (now - start) / 1000;
    const idle = now - tilt.last > 2500;
    if (opts.demo || (idle && !reduce)) {
      tilt.tx = Math.sin(sec * 0.55) * (opts.demo ? 1 : 0.6);
      tilt.ty = Math.sin(sec * 0.37 + 1) * (opts.demo ? 0.6 : 0.35);
    }
    tilt.x += (tilt.tx - tilt.x) * 0.08;
    tilt.y += (tilt.ty - tilt.y) * 0.08;

    let t = opts.t ?? 0.3;
    if (opts.demo) {
      // dag -> avond -> nacht (even vasthouden) -> dag, in 24 seconden
      const keys = [[0, 0.3], [4, 0.3], [8, 0.72], [11, 0.98], [17, 0.98], [20, 0.72], [24, 0.3]];
      const k = sec % 24;
      for (let i = 0; i < keys.length - 1; i++) {
        const [k0, t0] = keys[i]; const [k1, t1] = keys[i + 1];
        if (k >= k0 && k <= k1) { t = t0 + (t1 - t0) * smooth(0, 1, (k - k0) / (k1 - k0)); break; }
      }
      opts.onPhase?.(t);
    }
    const { night, dusk } = lightFor(t);
    resize();
    gl.uniform2f(u.tilt, tilt.x, tilt.y);
    gl.uniform1f(u.time, sec);
    gl.uniform1f(u.night, night);
    gl.uniform1f(u.dusk, dusk);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  };

  const onVis = () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else if (running) raf = requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', onVis);

  Promise.all([loadImage(sceneUrl), loadImage(depthUrl)]).then(([img, dep]) => {
    if (!running) return;
    texture(gl, img, 0);
    texture(gl, dep, 1);
    gl.uniform1i(u.img, 0);
    gl.uniform1i(u.depth, 1);
    host.appendChild(canvas);
    raf = requestAnimationFrame((n) => { frame(n); host.classList.add('gl'); });
  }).catch(() => {});

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', onOrient);
    window.removeEventListener('pointermove', onPointer);
    document.removeEventListener('visibilitychange', onVis);
    canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
