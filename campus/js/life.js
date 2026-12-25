// What moves, and the sky: a painted anime sky with streaks of cirrus and a
// warm glow toward the sun, drifting two-tone cumulus, a few birds, the flags on
// the front flagpole, leaves and crape-myrtle petals drifting down near you,
// and at night the lamps' light cones hanging in the air.

import * as THREE from 'three';
import { S as SEASONAL, WINTER } from './season.js';
import { World, color, rng } from './geo.js';
import { gbuffer, SOFT, TOON, canvasTex, SUN_VIEW, DAY } from './toon.js';
import { FRONT, STAGE } from './layout.js';
import { DUSK, MOON } from './night.js';

export const SUN = new THREE.Vector3(-0.66, 0.37, 0.66).normalize();   // golden-afternoon sun, ~22° up in the south-west
export const HORIZON = new THREE.Color('#f6dccb');

// ── sky dome ──
// A vertical gradient painted like an anime background: deep saturated blue
// overhead, pale at the horizon and warm gold on the sun's side, with streaks
// of cirrus drawn by noise and a big soft halo round the sun. (No mountains:
// the owner asked for an open horizon.)
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { sun: { value: SUN }, moon: { value: MOON }, time: { value: 0 }, night: { value: 0 }, overcast: { value: 0 }, pixel: { value: 0 }, real: { value: 0 }, aloft: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: `layout(location = 1) out highp vec4 gNormalDepth;
      uniform vec3 sun, moon; uniform float time, night, overcast, pixel, real, aloft; varying vec3 vDir;
      vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + 1.0), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
      ${DUSK}
      // one layer of stars: the sky in squares, some with a star at a spot of its own. Round, never smaller than the
      // screen can show, each with its own brightness, colour and flicker.
      vec3 stars(vec3 d, float n, float share, float size, float px){
        vec3 a = abs(d); float f; vec2 uv;
        if (a.x > a.y && a.x > a.z) { f = d.x > 0.0 ? 1.0 : 2.0; uv = d.yz / a.x; } else if (a.y > a.z) { f = d.y > 0.0 ? 3.0 : 4.0; uv = d.xz / a.y; } else { f = d.z > 0.0 ? 5.0 : 6.0; uv = d.xy / a.z; }
        vec2 id = floor(uv * n), k = id + f * 37.0;
        if (hash(k) > share) return vec3(0.0);
        vec2 p = (id + 0.2 + 0.6 * vec2(hash(k + 11.3), hash(k + 23.7))) / n;
        vec3 s = normalize(f < 2.5 ? vec3(f < 1.5 ? 1.0 : -1.0, p) : f < 4.5 ? vec3(p.x, f < 3.5 ? 1.0 : -1.0, p.y) : vec3(p, f < 5.5 ? 1.0 : -1.0));
        float m = pow(hash(k + 5.1), 7.0), r = size * (0.6 + m), R = max(r, px), q = length(d - s) / R, c = hash(k + 41.9);
        return mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.84, 1.0), c) * exp(-q * q * 1.6) * (0.1 + 1.9 * m) * (r * r / (R * R) * 0.6 + 0.4) * (0.78 + 0.22 * sin(time * (1.5 + c * 3.0) + c * 60.0));
      }
      void main(){
        vec3 d = normalize(vDir);
        float px = max(length(dFdx(d)), length(dFdy(d))) * 0.85;
        float h = clamp(d.y, -0.2, 1.0);
        // a warm peach haze all round, a little rosier overhead (the diorama-game sky)
        vec3 zen = toLin(vec3(0.95, 0.78, 0.69)), mid = toLin(vec3(0.97, 0.85, 0.77)), hor = toLin(vec3(0.99, 0.91, 0.85));
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.24, h));
        c = mix(c, zen, smoothstep(0.24, 0.95, h));
        // the sun's side of the sky is warmer and brighter low down
        float s = max(dot(d, sun), 0.0);
        vec2 dh = normalize(d.xz + 1e-4), sh = normalize(sun.xz);
        float side = pow(max(dot(dh, sh), 0.0), 2.5) * (1.0 - smoothstep(0.0, 0.45, h));
        c = mix(c, toLin(vec3(1.0, 0.93, 0.84)), side * 0.6);
        // cirrus: long wisps, projected onto a high flat layer and stretched
        // (only where they can show: below the horizon and overhead the noise is never read, so it isn't worked out)
        float w = 0.0;
        if (d.y > 0.02 && d.y < 0.95) {
          vec2 uv = d.xz / max(d.y, 0.04);
          uv = mat2(0.87, -0.5, 0.5, 0.87) * uv;
          w = fbm(vec2(uv.x * 0.9, uv.y * 3.6) + vec2(time * 0.004, 0.0));
          w = smoothstep(0.52, 0.86, w) * smoothstep(0.02, 0.22, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
        }
        c = mix(c, mix(toLin(vec3(1.0, 0.96, 0.93)), toLin(vec3(1.0, 0.95, 0.88)), side), w * 0.55);
        // the sun: a wide warm halo, a tighter glow and a small white disc
        c += toLin(vec3(1.0, 0.9, 0.72)) * (pow(s, 6.0) * 0.2 + pow(s, 60.0) * 0.45 + pow(s, 1400.0) * 6.0);
        // the natural sky, late on a clear afternoon: soft blue overhead, milky toward the horizon, gold round the sun,
        // and thin high cloud lit from the sun's side
        if (real > 0.0 && night < 1.0) {
          vec3 rz = toLin(vec3(0.42, 0.56, 0.73)), rm = toLin(vec3(0.66, 0.75, 0.82)), rh = toLin(vec3(0.90, 0.87, 0.80));
          vec3 rc = mix(rh, rm, smoothstep(0.0, 0.26, h)); rc = mix(rc, rz, smoothstep(0.2, 0.85, h));
          rc = mix(rc, toLin(vec3(1.0, 0.87, 0.66)) * 1.25, pow(max(dot(dh, sh), 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.55, h)) * 0.8);
          float cl = 0.0, lt = 0.0;
          if (d.y > 0.015) {
            vec2 q = d.xz / (d.y + 0.16) * 1.1 + vec2(time * 0.002, 0.0);
            float n0 = fbm(q + fbm(q * 1.7) * 0.5), n1 = fbm(q + sh * 0.12 + fbm(q * 1.7) * 0.5);
            cl = smoothstep(0.5, 0.78, n0) * smoothstep(0.015, 0.14, d.y);
            lt = clamp(0.62 + (n0 - n1) * 3.2, 0.0, 1.0);
          }
          rc = mix(rc, mix(toLin(vec3(0.72, 0.72, 0.77)), toLin(vec3(1.0, 0.95, 0.87)) * 1.15, lt), cl * 0.8);
          rc = mix(rc, mix(rc, vec3(1.0), 0.35), w * 0.4);
          rc += toLin(vec3(1.0, 0.82, 0.55)) * (pow(s, 8.0) * 0.22 + pow(s, 80.0) * 0.8 + pow(s, 2200.0) * 14.0);
          c = mix(c, rc, real);
        }
        // the pixel style's sky: a clear, deep summer blue (Summerhouse), white wisps
        if (pixel > 0.0) {
          vec3 bz = toLin(vec3(0.14, 0.33, 0.8)), bm = toLin(vec3(0.27, 0.52, 0.92)), bh = toLin(vec3(0.5, 0.7, 0.94));
          vec3 blue = mix(bh, bm, smoothstep(0.0, 0.22, h));
          blue = mix(blue, bz, smoothstep(0.22, 0.9, h));
          blue = mix(blue, vec3(1.0), w * 0.9);
          blue += toLin(vec3(1.0, 0.95, 0.8)) * (pow(s, 60.0) * 0.3 + pow(s, 1400.0) * 5.0);
          c = mix(c, blue, pixel);
        }
        // rain by day: a flat grey overcast
        c = mix(c, mix(toLin(vec3(0.72, 0.76, 0.8)), toLin(vec3(0.55, 0.6, 0.66)), smoothstep(0.0, 0.8, h)), overcast * (1.0 - night) * 0.85);
        // night: the sun is just gone (night.js). Afterglow, high cloud lit from under it, stars, the moon coming up
        if (night > 0.0) {
          float w1 = duskWest(d), dark = smoothstep(0.1, 0.62, d.y + (1.0 - w1) * 0.22), clr = 1.0 - overcast;
          vec3 nc = duskSky(d);
          float cl = 0.0, lt = 0.0;
          if (d.y > 0.012 && clr > 0.0) {
            vec2 q = d.xz / (d.y + 0.15) * vec2(0.95, 1.0) + vec2(time * 0.002, 3.7), wv = vec2(-0.7071, 0.7071), bend = vec2(fbm(q * 1.6), fbm(q * 1.6 + 9.2)) * 0.75;
            vec2 k = vec2(dot(q, wv), dot(q, vec2(0.7071, 0.7071)) * 0.62);                        // drawn out across the sunset
            float n0 = fbm(k * 1.5 + bend), n1 = fbm(k * 1.5 + bend + vec2(0.16, 0.0));
            cl = smoothstep(0.46, 0.76, n0) * smoothstep(0.012, 0.1, d.y); lt = clamp(0.5 + (n0 - n1) * 3.4, 0.0, 1.0);
          }
          float md = max(dot(d, moon), 0.0), open = (1.0 - cl) * clr;
          if (d.y > 0.0) {
            nc += (stars(d, 17.0, 0.34, 0.0011, px) + stars(d, 60.0, 0.3, 0.0006, px) * 0.5) * dark * open * (1.0 - smoothstep(0.985, 0.998, md));
            float band = dot(d, normalize(vec3(0.62, 0.35, 0.70)));                                  // the Milky Way, faint
            if (abs(band) < 0.36) nc += nLin(vec3(0.42, 0.44, 0.62)) * exp(-band * band * 34.0) * smoothstep(0.3, 0.8, fbm(d.xy * 7.0 + d.z * 5.0)) * dark * open * 0.42;
          }
          float low = 1.0 - smoothstep(0.08, 0.6, d.y);
          vec3 under = mix(nLin(vec3(0.42, 0.48, 0.68)), nLin(vec3(1.0, 0.62, 0.50)) * 1.1, w1 * w1 * low), top = mix(nLin(vec3(0.17, 0.22, 0.42)), nLin(vec3(0.42, 0.32, 0.48)), w1 * w1 * low);
          nc = mix(nc, mix(top, under, lt), cl * 0.82 * clr);
          // the moon: a round disc with its grey seas, a ring of light in the air, silver on the cloud near it
          vec3 mr = normalize(cross(moon, vec3(0.0, 1.0, 0.0))), mu = cross(mr, moon); vec2 mp = vec2(dot(d, mr), dot(d, mu)) / 0.03;
          float disc = (1.0 - smoothstep(1.0 - px / 0.03 * 1.5, 1.0, length(mp))) * step(0.5, md);
          vec3 face = nLin(vec3(1.0, 0.95, 0.86)) * 1.9 * mix(0.62, 1.0, smoothstep(0.62, 0.38, fbm(mp * 1.5 + 4.0))) * (1.0 - 0.25 * dot(mp, mp));
          nc = mix(nc, face, disc * clr * (1.0 - cl * 0.55));
          nc += nLin(vec3(0.72, 0.76, 0.9)) * (pow(md, 900.0) * 0.5 + pow(md, 90.0) * 0.16 + pow(md, 12.0) * 0.05) * (1.0 + cl * 1.2) * (1.0 - disc) * clr;
          nc = mix(nc, mix(nLin(vec3(0.33, 0.33, 0.42)), nLin(vec3(0.17, 0.2, 0.3)), smoothstep(0.0, 0.7, h)), overcast * 0.92);
          // the home page's island hangs in the sky, so there the dark and the stars go on below the horizon (and stay deep, for the words over it)
          if (aloft > 0.0) {
            float dn = smoothstep(0.16, -0.1, d.y);
            vec3 deep = mix(nLin(vec3(0.05, 0.075, 0.17)), nLin(vec3(0.17, 0.12, 0.23)), w1 * w1 * smoothstep(-0.42, 0.0, d.y));
            deep += (stars(d, 40.0, 0.3, 0.0008, px) + stars(d, 110.0, 0.3, 0.0004, px) * 0.5) * dn * 0.8;
            nc = mix(nc, mix(nc * 0.45, deep, dn), aloft);
          }
          c = mix(c, nc, night);
        }
        gl_FragColor = vec4(c, 1.0);
        gNormalDepth = vec4(0.5, 0.5, 1.0, 5000.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(2500, 48, 24), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  m.userData.update = (dt) => { mat.uniforms.time.value += dt; };
  return m;
}

// ── clouds: hand-painted cumulus, drifting east ──
// Drawn the way a background painter would: lumpy, a little messy (puffs of
// every size, stray bits breaking off, flat wisps trailing from the base),
// and shaded in three painted tones (sunlit, shade, a deeper underside) whose
// edges are broken up by brush strokes instead of computed smoothly. They
// count as far-away sky for the outlines, but NOT as open sky for the
// sunbeams, so light shafts fall between them.
let STROKES = null;
function strokeTex() {
  if (STROKES) return STROKES;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  for (let i = 0; i < 520; i++) {                 // short loaded-brush dabs, mostly on one slant
    const x = r() * S, y = r() * S, len = 10 + r() * 46, w = 3 + r() * 10, a = -0.55 + (r() - 0.5) * 0.9;
    const v = r() < 0.5 ? 55 + r() * 40 : 190 + r() * 50;
    g.strokeStyle = `rgba(${v},${v},${v},${0.12 + r() * 0.22})`; g.lineWidth = w;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {   // wrap, so it tiles
      g.beginPath(); g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + Math.cos(a) * len * 0.5 + (r() - 0.5) * 6, y + oy + Math.sin(a) * len * 0.5 + (r() - 0.5) * 6,
        x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      g.stroke();
    }
  }
  STROKES = new THREE.CanvasTexture(c);
  STROKES.wrapS = STROKES.wrapT = THREE.RepeatWrapping;
  STROKES.colorSpace = THREE.NoColorSpace;
  return STROKES;
}

// One lumpy puff: an icosphere pushed in and out by a few random waves.
const PUFF = new THREE.IcosahedronGeometry(1, 2);
function puff(P, N, H, I, R, cx, cy, cz, rx, ry, rz, base, top) {
  const pos = PUFF.attributes.position, start = P.length / 3;
  const f = [1.3 + R() * 0.9, 1.3 + R() * 0.9, 1.3 + R() * 0.9], ph = [R() * 6, R() * 6, R() * 6], amp = 0.08 + R() * 0.08;
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // broad, rounded lobes (low frequencies), so it stays soft and puffy, never crumpled
    const bump = 1 + amp * (Math.sin(x * f[0] + ph[0]) * Math.sin(y * f[1] + ph[1]) + 0.7 * Math.sin(z * f[2] + ph[2]) * Math.cos(x * f[1] + ph[0])
      + 0.3 * Math.sin((x - y + z) * 2.6 + ph[1]));
    arr.set([x * bump, y * bump, z * bump], i * 3);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  geo.setIndex(PUFF.index ? PUFF.index.clone() : null);
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const px = cx + arr[i * 3] * rx, py = cy + arr[i * 3 + 1] * ry, pz = cz + arr[i * 3 + 2] * rz;
    P.push(px, py, pz);
    const nx = n.getX(i) / rx, ny = n.getY(i) / ry, nz = n.getZ(i) / rz, l = Math.hypot(nx, ny, nz) || 1;
    N.push(nx / l, ny / l, nz / l);
    H.push(THREE.MathUtils.clamp((py - base) / Math.max(1, top - base), 0, 1));
  }
  if (geo.index) for (const k of geo.index.array) I.push(start + k);
  else for (let k = 0; k < pos.count; k++) I.push(start + k);
}

function cloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tBrush: { value: strokeTex() }, uSunView: SUN_VIEW, uDay: DAY,
      lit: { value: color('#fff4ec') }, mid: { value: color('#f0d0c8') }, deep: { value: color('#dcb0b0') },
      nLit: { value: color('#474d7c') }, nMid: { value: color('#2d3259') }, nDeep: { value: color('#1f2344') },   // moonlit
      uFade: { value: 1 },   // thinned out, grain by grain, as you climb past them
    },
    vertexShader: `attribute float hgt; varying vec3 vN, vNW, vW, vV; varying float vH;
      void main(){
        vN = normalize(normalMatrix * normal); vNW = normalize(mat3(modelMatrix) * normal); vH = hgt;
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `layout(location = 1) out highp vec4 gNormalDepth;
      uniform sampler2D tBrush; uniform vec3 uSunView, lit, mid, deep, nLit, nMid, nDeep; uniform float uDay, uFade;
      varying vec3 vN, vNW, vW, vV; varying float vH;
      void main(){
        if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;
        vec3 N = normalize(vN);
        // brush strokes painted on from three sides, so they never stretch
        vec3 an = abs(normalize(vNW)) + 1e-3;
        float b = (texture2D(tBrush, vW.xy * 0.011).r * an.z + texture2D(tBrush, vW.zy * 0.011).r * an.x
                 + texture2D(tBrush, vW.xz * 0.011).r * an.y) / (an.x + an.y + an.z);
        float t = dot(N, uSunView) * 0.5 + 0.5 + (b - 0.5) * 0.6 + (vH - 0.45) * 0.45;
        // three painted tones with ragged edges; the edge of a cloud catches the light
        float a1 = smoothstep(0.40, 0.44, t), a2 = smoothstep(0.60, 0.64, t);
        float day = clamp(uDay, 0.0, 1.0);
        vec3 L = mix(nLit, lit, day), M = mix(nMid, mid, day), D = mix(nDeep, deep, day);
        vec3 col = mix(mix(D, M, a1), L, a2);
        col += L * pow(1.0 - abs(dot(N, normalize(vV))), 3.0) * 0.18;
        col *= 1.0 + (b - 0.5) * 0.08;
        gl_FragColor = vec4(col, 1.0);
        gNormalDepth = vec4(0.5, 0.5, 1.0, 4000.0);
      }`,
  });
}

export function makeClouds(n = 16) {
  const R = rng(5);
  const group = new THREE.Group();
  const mat = cloudMaterial();
  for (let i = 0; i < n; i++) {
    const P = [], N = [], H = [], I = [];
    const k = 38 + R() * 46;               // big: they sit a kilometre out
    const tall = i % 4 === 0;
    const top = k * (tall ? 4.2 : 1.9), bottom = -k * 0.2;
    const add = (x, y, z, rx, ry, rz) => puff(P, N, H, I, R, x, y, z, rx, ry, rz, bottom, top);
    // a cauliflower heaped on a dome: puffs of every size, loosely placed
    const puffs = 26 + Math.floor(R() * 14);
    for (let j = 0; j < puffs; j++) {
      const u = R() * 2 - 1, v = R() * 2 - 1;
      const dome = Math.max(0, 1 - u * u);
      const r = k * (0.14 + dome * 0.36 + R() * 0.22);
      add(u * k * (1.5 + R() * 0.5), dome * k * (tall ? 1.4 : 0.75) + R() * k * 0.3, v * k * 0.8, r * (0.9 + R() * 0.3), r * (0.75 + R() * 0.2), r * (0.85 + R() * 0.2));
    }
    if (tall) {                            // a towering one: puffs stacked up the middle, drifting off-centre
      for (let j = 0; j < 6; j++) {
        const r = k * (0.85 - j * 0.09) * (0.85 + R() * 0.3);
        add((R() - 0.5) * k * 0.7 + j * k * 0.06, k * (1.3 + j * 0.55), (R() - 0.5) * k * 0.5, r, r * 0.82, r * 0.88);
      }
    }
    // stray bits breaking away round the edges
    for (let j = 0; j < 3 + Math.floor(R() * 4); j++) {
      const a = R() * Math.PI * 2, r = k * (0.12 + R() * 0.16);
      add(Math.cos(a) * k * (1.9 + R() * 0.6), k * (0.1 + R() * 0.9), Math.sin(a) * k * 0.9, r * 1.3, r * 0.8, r);
    }
    // a lumpy base, and flat wisps trailing off it sideways
    add(0, k * 0.08, 0, k * 1.5, k * 0.34, k * 0.8);
    for (let j = 0; j < 2 + Math.floor(R() * 2); j++) {
      const s = R() < 0.5 ? -1 : 1;
      add(s * k * (1.4 + R() * 0.8), k * (0.02 + R() * 0.15), (R() - 0.5) * k * 0.6, k * (0.7 + R() * 0.6), k * (0.1 + R() * 0.08), k * (0.3 + R() * 0.2));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('hgt', new THREE.Float32BufferAttribute(H, 1));
    geo.setIndex(I);
    geo.computeBoundingSphere();
    const g = new THREE.Mesh(geo, mat);
    g.rotation.y = R() * Math.PI * 2;
    // most sit out by the horizon; a few drift low round the diorama's edge,
    // level with it, so the model floats among them (the diorama-game look)
    const low = i % 3 === 1;
    const a = R() * Math.PI * 2, d = low ? 480 + R() * 140 : 760 + R() * 700;
    g.position.set(75 + Math.cos(a) * d, low ? -35 + R() * 45 : 150 + R() * 150, 78 + Math.sin(a) * d);
    if (low) g.scale.setScalar(0.45 + R() * 0.25);
    g.userData.speed = 1.2 + R() * 1.6;
    Object.assign(g.userData, { low, a, d });
    group.add(g);
  }
  group.userData.fade = mat.uniforms.uFade;
  group.userData.update = (dt) => {
    for (const c of group.children) {
      if (c.userData.low) {                                   // the low ones circle slowly instead of crossing the model
        c.userData.a += dt * 0.004;
        c.position.x = 75 + Math.cos(c.userData.a) * c.userData.d; c.position.z = 78 + Math.sin(c.userData.a) * c.userData.d;
        continue;
      }
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 1575) c.position.x = -1425;
    }
  };
  return group;
}

// ── birds ──
export function makeBirds(n = 7) {
  const R = rng(8);
  const group = new THREE.Group();
  const mat = gbuffer(new THREE.MeshToonMaterial({ color: '#3a3d45', gradientMap: TOON, side: THREE.DoubleSide }));
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.18, 0, 0, 0.18, 0.95, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const bodyGeo = new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.8, 2.2);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(bodyGeo, mat));
    const l = new THREE.Mesh(wingGeo, mat), r = new THREE.Mesh(wingGeo, mat);
    r.scale.x = -1;
    b.add(l, r);
    b.userData = { l, r, phase: R() * 6, speed: 9 + R() * 5, dir: R() * Math.PI * 2 };
    reset(b, R, true);
    group.add(b);
  }
  function reset(b, R, first) {
    const a = R() * Math.PI * 2;
    b.userData.dir = a + Math.PI + (R() - 0.5) * 0.8;
    const d = first ? R() * 250 : 320;
    b.position.set(Math.cos(a) * d, 35 + R() * 45, Math.sin(a) * d);
    b.rotation.y = -b.userData.dir + Math.PI / 2;
    b.scale.setScalar(1.6);
  }
  group.userData.update = (dt, t) => {
    for (const b of group.children) {
      const u = b.userData;
      b.position.x += Math.cos(u.dir) * u.speed * dt;
      b.position.z += Math.sin(u.dir) * u.speed * dt;
      b.position.y += Math.sin(t * 0.7 + u.phase) * 0.02;
      const f = Math.sin(t * 9 + u.phase) * 0.6;
      u.l.rotation.z = f; u.r.rotation.z = -f;
      if (b.position.length() > 420) reset(b, R, false);
    }
  };
  return group;
}

// ── flags on the front flagpole ──
function usFlag() {
  return canvasTex(512, 270, (g, w, h) => {
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#b3202f'; g.fillRect(0, (i * h) / 13, w, h / 13 + 1); }
    g.fillStyle = '#2b3a6b'; g.fillRect(0, 0, w * 0.4, (h * 7) / 13);
    g.fillStyle = '#fff';
    for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) {
      g.beginPath(); g.arc(12 + c * 34 + (r % 2 ? 17 : 0), 10 + r * 15.5, 3.4, 0, 7); g.fill();
    }
  });
}
function caFlag() {
  return canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b3202f'; g.fillRect(0, h * 0.82, w, h * 0.18);
    // star
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 11 : 26; g.lineTo(52 + Math.cos(a) * r, 46 + Math.sin(a) * r); }
    g.fill();
    // the bear, as a simple silhouette
    g.fillStyle = '#6b4a2e';
    g.beginPath(); g.ellipse(w / 2, h * 0.47, 120, 52, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(w / 2 + 128, h * 0.42, 38, 30, 0, 0, 7); g.fill();
    for (const x of [-80, -40, 50, 95]) g.fillRect(w / 2 + x, h * 0.55, 22, 42);
    g.fillStyle = '#5d8a3a'; g.fillRect(w / 2 - 170, h * 0.68, 340, 8);
    g.fillStyle = '#6b4a2e'; g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center';
    g.fillText('CALIFORNIA REPUBLIC', w / 2, h * 0.78);
  });
}

export function makeFlags() {
  const group = new THREE.Group();
  const [fx, fz] = FRONT.flag;
  const flags = [];
  for (const [tex, top, w, h] of [[usFlag(), 11.85, 2.6, 1.37], [caFlag(), 10.2, 2.3, 1.35]]) {
    const geo = new THREE.PlaneGeometry(w, h, 16, 6).translate(w / 2, -h / 2, 0);
    const mat = gbuffer(new THREE.MeshToonMaterial({ map: tex, gradientMap: SOFT, side: THREE.DoubleSide }), { detail: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(fx + 0.1, top, fz);
    m.rotation.y = -0.9;       // blowing roughly east-south-east
    m.castShadow = true;
    m.userData.base = geo.attributes.position.array.slice();
    flags.push(m); group.add(m);
  }
  group.userData.update = (dt, t) => {
    for (const m of flags) {
      const p = m.geometry.attributes.position, b = m.userData.base;
      for (let i = 0; i < p.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1];
        const k = x / 2.5;
        p.array[i * 3 + 2] = Math.sin(x * 2.4 - t * 5.5 + y * 0.6) * 0.22 * k + Math.sin(x * 5 - t * 8) * 0.05 * k;
        p.array[i * 3 + 1] = y - k * k * 0.12;
      }
      p.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  };
  return group;
}


// ── drifting leaves (and pink crape-myrtle petals near the stage) ──
export function makeLeaves(n = 80) {
  let seed = 19; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // a small leaf shape (a pointed oval), not a square
  const geo = WINTER ? new THREE.CircleGeometry(0.016, 6) : new THREE.BufferGeometry();   // (or a snowflake)
  if (!WINTER) geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.045, 0, 0, 0, 0.022, 0, 0.045, 0, 0, -0.045, 0, 0, 0.045, 0, 0, 0, -0.022, 0], 3));
  geo.computeVertexNormals();
  const mat = gbuffer(new THREE.MeshToonMaterial({ gradientMap: SOFT, side: THREE.DoubleSide }), { ink: 'none', paint: false });
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  const leafCols = SEASONAL.air || ['#8db84f', '#a9c35a', '#c9b562', '#6f9f45'].map(color);   // petals, leaves or snow
  const pinks = SEASONAL.air || ['#f0a7c3', '#e889ae', '#f6c2d6'].map(color);
  const P = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  const spawn = (p, cam, first) => {
    const a = R() * Math.PI * 2, d = 2 + R() * 22;
    p.x = cam.x + Math.cos(a) * d; p.z = cam.z + Math.sin(a) * d;
    p.y = first ? cam.y - 1 + R() * 9 : cam.y + 4 + R() * 7;
    p.vy = 0.5 + R() * 0.5; p.ph = R() * 6; p.spin = 1 + R() * 3;
    const nearStage = Math.hypot(p.x - STAGE.x, p.z - STAGE.z) < 22;
    im.setColorAt(p.i, nearStage && R() < 0.75 ? pinks[Math.floor(R() * pinks.length)] : leafCols[Math.floor(R() * leafCols.length)]);
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  };
  for (let i = 0; i < n; i++) P.push({ i });
  let started = false;
  im.userData.update = (dt, t, cam, show) => {
    im.visible = show;
    if (!show) return;
    if (!started) { P.forEach((p) => spawn(p, cam, true)); started = true; }
    for (const p of P) {
      p.y -= p.vy * dt;
      p.x += Math.sin(t * 1.3 + p.ph) * 0.35 * dt + 0.25 * dt;
      p.z += Math.cos(t * 0.9 + p.ph) * 0.3 * dt;
      if (p.y < 0.02 || Math.hypot(p.x - cam.x, p.z - cam.z) > 26) spawn(p, cam, false);
      E.set(t * p.spin + p.ph, t * p.spin * 0.7, p.ph);
      M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E), S);
      im.setMatrixAt(p.i, M);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  return im;
}

// ── rain ──
// Streaks falling in a box that follows the camera, animated entirely on the
// GPU. They write nothing to the normal/depth target (additive), so the ink
// pass never outlines raindrops.
const ADD_OUT = 'layout(location = 1) out highp vec4 gNormalDepth;\n';
export function makeRain(n = 9000) {
  const pos = new Float32Array(n * 2 * 3), seed = new Float32Array(n * 2);
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const x = r(), y = r(), z = r();
    for (let k = 0; k < 2; k++) { pos.set([x, y, z], (i * 2 + k) * 3); seed[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('tip', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, size: { value: new THREE.Vector3(70, 40, 70) }, bright: { value: 0.35 } },
    vertexShader: `attribute float tip; uniform float time; uniform vec3 center, size; varying float vA;
      void main(){
        vec3 p = position;
        float fall = time * 0.55 + p.x * 3.1;              // 22 m/s at size.y = 40
        p.y = fract(p.y - fall);
        // each drop keeps its place in the world; the box just shows the ones near you
        vec3 w;
        w.xz = center.xz + mod(p.xz * size.xz - center.xz, size.xz) - size.xz * 0.5;
        w.y = center.y + (p.y - 0.5) * size.y;
        w += tip * vec3(0.08, 0.9, 0.03);                  // streak length, slanted by the wind
        vA = 1.0 - tip * 0.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: ADD_OUT + `uniform float bright; varying float vA;
      void main(){ gl_FragColor = vec4(vec3(0.62, 0.7, 0.85) * bright * vA, 1.0); gNormalDepth = vec4(0.0); }`,
  });
  const m = new THREE.LineSegments(g, mat);
  m.frustumCulled = false;
  m.userData.update = (dt, cam, show, fly) => {
    m.visible = show;
    if (!show) return;
    mat.uniforms.time.value += dt;
    const sz = fly ? [260, 160, 260] : [70, 40, 70];
    mat.uniforms.size.value.set(...sz);
    mat.uniforms.center.value.set(cam.x, fly ? cam.y * 0.5 : cam.y + 6, cam.z);
    mat.uniforms.bright.value = fly ? 0.2 : 0.28;
  };
  return m;
}

// ── ripples where the drops land, near you ──
export function makeRipples(n = 160) {
  const g = new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2);
  const off = new Float32Array(n * 3);
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) off.set([r(), r(), r()], i * 3);
  const ig = new THREE.InstancedBufferGeometry().copy(g);
  ig.instanceCount = n;
  ig.setAttribute('seed', new THREE.InstancedBufferAttribute(off, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() } },
    vertexShader: `attribute vec3 seed; uniform float time; uniform vec3 center; varying float vA;
      void main(){
        float t = fract(time * 0.9 + seed.z);
        float cyc = floor(time * 0.9 + seed.z);
        vec2 j = fract(vec2(sin(cyc * 12.9 + seed.x * 78.2), sin(cyc * 4.1 + seed.y * 31.7)) * 43758.5);
        vec2 p = center.xz + (j - 0.5) * 36.0;
        vec3 w = vec3(p.x, 0.035, p.y) + vec3(position.x, 0.0, position.z) * (0.05 + t * 0.35);
        vA = (1.0 - t) * 0.5;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: ADD_OUT + `varying float vA; void main(){ gl_FragColor = vec4(vec3(0.6, 0.66, 0.78) * vA, 1.0); gNormalDepth = vec4(0.0); }`,
  });
  const m = new THREE.Mesh(ig, mat);
  m.frustumCulled = false;
  m.userData.update = (dt, cam, show) => {
    m.visible = show; if (!show) return;
    mat.uniforms.time.value += dt;
    mat.uniforms.center.value.copy(cam);
  };
  return m;
}

// ── the lamps' light cones at night (the Tyndall effect in misty, rainy air) ──
// One soft cone of light under every lamp in lights.js, brightest along its
// axis and near the lamp, fading to nothing at the ground and at its edges.
export function makeLightCones(lights) {
  const g = new THREE.CylinderGeometry(0.18, 1, 1, 24, 1, true).translate(0, -0.5, 0);   // top at the lamp, unit height and radius
  const ig = new THREE.InstancedBufferGeometry().copy(g);
  ig.instanceCount = lights.length;
  const data = new Float32Array(lights.length * 4);
  lights.forEach(([x, z, h, r], i) => data.set([x, z, h - 0.35, r * 0.42], i * 4));
  ig.setAttribute('light', new THREE.InstancedBufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { strength: { value: 0 } },
    vertexShader: `attribute vec4 light; varying float vT; varying vec3 vN, vV;
      void main(){
        vec3 w = vec3(light.x, light.z, light.y) + vec3(position.x * light.w, position.y * light.z, position.z * light.w);
        vT = -position.y;                                   // 0 at the lamp, 1 at the ground
        vN = normalize(mat3(viewMatrix) * normalize(vec3(position.x, 0.35, position.z)));
        vec4 mv = viewMatrix * vec4(w, 1.0);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: ADD_OUT + `uniform float strength; varying float vT; varying vec3 vN, vV;
      void main(){
        float face = pow(abs(dot(normalize(vN), normalize(vV))), 3.0);   // thicker through the middle, soft at the edges
        float a = face * pow(clamp(1.0 - vT, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.08, vT);
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * a * strength, 1.0);
        gNormalDepth = vec4(0.0);
      }`,
  });
  const m = new THREE.Mesh(ig, mat);
  m.frustumCulled = false;
  m.renderOrder = 5;
  m.userData.set = (k) => { mat.uniforms.strength.value = k; m.visible = k > 0; };
  m.userData.set(0);
  return m;
}
