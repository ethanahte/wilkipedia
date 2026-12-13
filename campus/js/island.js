// The campus as a floating island (Ethan, 2026-12-12). Round, not the campus's triangle
// (ISLAND in layout.js: the meadow round the school is grass and groves, props.js
// `meadow`). The island's body is made of particles (Ethan: "粒子效果… 几万个粒子组成的"):
// tens of thousands of soft points shell the rock under the grass, a grass-green edge on
// top, dust drifting off the tip, waterfalls that are streams of falling points where the
// creek runs off, and clusters of points floating beside it. On the home page the whole
// island, the campus included, is particles (`heroPoints`, sampled off every surface), and
// they burst outward as you fly in, leaving the solid campus to walk in.
//
// The cut is done in the shaders: every built-in material (and its shadow pass)
// discards what lies outside the outline above y −6, so nothing painted past the edge
// shows. Materials that must not be cut set the define NO_ISLAND_CLIP.

import * as THREE from 'three';
import { ISLAND, ISLAND_C, CREEK } from './layout.js';
import { rng } from './geo.js';
import { gbuffer, groundDetail, DAY, TOON } from './toon.js';
import { addSegment } from './collide.js';

export { ISLAND };

// Patch the shader chunks before any material compiles: the world position of each
// vertex goes to the fragment shader, which drops anything outside the island.
export function clipToIsland() {
  const C = THREE.ShaderChunk;
  const pts = ISLAND.map(([x, z]) => `vec2(${x.toFixed(1)}, ${z.toFixed(1)})`).join(', ');
  const N = ISLAND.length;
  C.clipping_planes_pars_vertex += '\nvarying vec3 vIslandW;\n';
  C.clipping_planes_vertex += '\nvIslandW = (inverse(viewMatrix) * mvPosition).xyz;\n';
  C.clipping_planes_pars_fragment += `
varying vec3 vIslandW;
bool onIsland(vec2 p) {
  const vec2 P[${N}] = vec2[${N}](${pts});
  bool c = false;
  for (int i = 0, j = ${N - 1}; i < ${N}; j = i++) {
    if (((P[i].y > p.y) != (P[j].y > p.y)) && (p.x < (P[j].x - P[i].x) * (p.y - P[i].y) / (P[j].y - P[i].y) + P[i].x)) c = !c;
  }
  return c;
}
`;
  C.clipping_planes_fragment += '\n#ifndef NO_ISLAND_CLIP\nif (vIslandW.y > -6.0 && !onIsland(vIslandW.xz)) discard;\n#endif\n';
}

const unclipped = (m, opts = { paint: false }) => { m.defines = { ...(m.defines || {}), NO_ISLAND_CLIP: '' }; return gbuffer(m, opts); };

// Where the creek's centre line crosses the rim: the point and the way out.
function creekExits() {
  const out = [];
  const P = CREEK.pts;
  for (let i = 0; i < ISLAND.length; i++) {
    const [ax, az] = ISLAND[i], [bx, bz] = ISLAND[(i + 1) % ISLAND.length];
    for (let k = 0; k < P.length - 1; k++) {
      const [cx, cz] = P[k], [dx, dz] = P[k + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      let nx = x - ISLAND_C.x, nz = z - ISLAND_C.z; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
      out.push({ x, z, nx, nz, south: z > ISLAND_C.z });
    }
  }
  return out;
}

// ── the particles ──
// One material for every kind: soft round points sized in metres, a slow shimmer, a twinkle now and then, and a
// burst (uSpread 0 → 1) that throws them outward and up while they fade. They draw on top of nothing in the
// normal/depth target (ink 'add' with normal blending leaves it as it was), so no outlines, mist or blur touch them.
// The cursor moves them through the air they sit in (flow.js: a small fluid the cursor stirs; Ethan wanted it
// natural, no circle, no pull between points). uFlow holds how far the air has carried each spot of the screen.
// uCur / uCurK: the cursor itself thins the points round it, like a finger in sand (never empty), and uWake (its
// last WAKE positions, z = how open, fading) keeps its path parted for a moment, closing behind it like water.
export const WAKE = 14;
export const PT = { uBoom: { value: 0 }, uWake: { value: Array.from({ length: WAKE }, () => new THREE.Vector3(9, 9, 0)) }, uTime: { value: 0 }, uScale: { value: 800 }, uFlow: { value: null }, uFlowN: { value: new THREE.Vector2(96, 60) },
  uCur: { value: new THREE.Vector2(9, 9) }, uCurK: { value: 0 }, uAspect: { value: 1.6 } };
const SUN_XZ = new THREE.Vector2(-0.8, 0.6).normalize();   // the light comes from the south-west

function pointsMat({ size = 1, alpha = 1, drift = 0.12, defines = {}, uniforms = {}, solid = true } = {}) {
  const m = new THREE.ShaderMaterial({
    defines: { NO_ISLAND_CLIP: '', ...defines },
    uniforms: {
      uTime: PT.uTime, uScale: PT.uScale, uFlow: PT.uFlow, uFlowN: PT.uFlowN, uCur: PT.uCur, uCurK: PT.uCurK, uAspect: PT.uAspect, uWake: PT.uWake, uDay: DAY, uSize: { value: size }, uAlpha: { value: alpha },
      uDrift: { value: drift }, uSpread: { value: 0 }, uBoom: PT.uBoom, uC: { value: new THREE.Vector2(ISLAND_C.x, ISLAND_C.z) }, ...uniforms,
    },
    vertexShader: `
attribute vec3 color;
attribute float seed;
uniform float uTime, uScale, uSize, uAlpha, uDrift, uSpread, uBoom, uCurK, uAspect;
uniform vec2 uC, uFlowN, uCur;
uniform vec3 uWake[${WAKE}];
uniform sampler2D uFlow;
#ifdef FALL
uniform vec3 uE; uniform vec2 uN, uS; uniform float uHW, uLen;
#endif
varying vec3 vCol;
varying float vA, vPx;
vec3 h3(float s) { return fract(sin(vec3(s * 12.9898, s * 78.233, s * 37.719)) * 43758.5453) * 2.0 - 1.0; }
void main() {
  vec3 p = position;
  vec3 r = h3(seed);
  float a = uAlpha;
  vCol = color;
#ifdef FALL
  // position = (phase, across, jitter): run down the fall's arc
  float s = fract(position.x + uTime * 0.13);
  float o = -2.0 + s * 6.0 + pow(s, 0.4) * 22.0 + position.z * 3.0 * s;
  p = vec3(uE.x + uN.x * o, uE.y - pow(s, 1.7) * uLen, uE.z + uN.y * o);
  p.xz += uS * position.y * uHW * (1.0 + s * 0.9);
  vCol = mix(vec3(0.95, 1.0, 1.0), color, smoothstep(0.0, 0.06, s));
  a *= smoothstep(0.0, 0.01, s) * (1.0 - smoothstep(0.7, 1.0, s));
#endif
#ifdef DUST
  // falling like snow and fading. Slow at first (f = 150·u^1.8), so they crowd right under the island and thin out
  // steadily with depth: no band where the ground stops and the snow starts
  float u = fract((uTime * (2.0 + 1.5 * fract(seed * 3.7)) + seed * 997.0) / 150.0);
  float f = 150.0 * pow(u, 1.8);
  p.y -= f;
  p.x += sin(uTime * 0.5 + seed * 40.0) * f * 0.05 + r.x * f * 0.06;   // swaying as it falls, like snow
  p.z += cos(uTime * 0.43 + seed * 23.0) * f * 0.05 + r.z * f * 0.06;
  a *= pow(1.0 - u, 1.3) * smoothstep(0.0, 0.03, u);
#endif
  p += r * uDrift * sin(uTime * 0.8 + seed * 6.2831);
  // the burst: out from the middle, and up
  vec3 dir = normalize(vec3(p.x - uC.x, 0.0, p.z - uC.y) + r * 0.7);
  float sp = (uSpread + uBoom) * (uSpread + uBoom);   // (uBoom: the way out's explosion, every point, no fading)
  p += (dir * 260.0 + r * 90.0 + vec3(0.0, 120.0, 0.0)) * sp;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // carried by the air the cursor stirred; each point a little more or less, so it reads as loose grains
  vec2 ndc = gl_Position.xy / gl_Position.w;
  vec2 g = clamp((ndc * 0.5 + 0.5) * uFlowN - 0.5, vec2(0.0), uFlowN - 1.001);
  ivec2 gi = ivec2(floor(g)); vec2 gf = fract(g);
  vec2 d = mix(mix(texelFetch(uFlow, gi, 0).xy, texelFetch(uFlow, gi + ivec2(1, 0), 0).xy, gf.x),
               mix(texelFetch(uFlow, gi + ivec2(0, 1), 0).xy, texelFetch(uFlow, gi + ivec2(1, 1), 0).xy, gf.x), gf.y);
  ndc += d * (0.4 + 1.3 * fract(seed * 13.7));   // (some grains fly much further than others)
  // the cursor pushes them away, and so does the path it just took (closing up behind it like water). Kept LOCAL:
  // a short push, u = a·r·exp(−r²/W²), which is zero past ~2W (a push that conserves every point reaches across the
  // whole island and scrambles it), and the thinning itself is done by grains dissolving: a share of them, most at
  // the cursor and fewer further out, shrink away, so the density rises smoothly with no ring.
  vec2 q = ndc * vec2(uAspect, 1.0);
  float rn = fract(seed * 7.31);
  float near = 0.0;
  {
    vec2 best = vec2(0.0); float bm = 0.0, bt = 0.0;
    for (int i = 0; i < ${WAKE} - 1; i++) {
      float A = uWake[i].z;
      if (A < 0.01) continue;
      A = A * A * (3.0 - 2.0 * A);
      vec2 a = uWake[i].xy * vec2(uAspect, 1.0), b = uWake[i + 1].xy * vec2(uAspect, 1.0);
      vec2 ab = b - a; float l2 = max(dot(ab, ab), 1e-6);
      vec2 off = q - (a + ab * clamp(dot(q - a, ab) / l2, 0.0, 1.0));
      float o = length(off), W = 0.09 * (0.6 + 0.4 * A);
      float u = 0.4 * A * o * exp(-o * o / (W * W));
      float t = 0.55 * A * exp(-o * o / (1.2 * W * W));
      if (t > bt) { bt = t; bm = u; best = off / max(o, 1e-4) * u; }
    }
    q += best; near = bt;
  }
  {
    vec2 dm = q - uCur * vec2(uAspect, 1.0);
    float r2 = dot(dm, dm), W = 0.13;
    q += dm * 0.45 * uCurK * exp(-r2 / (W * W));
    near = max(near, 0.6 * uCurK * exp(-r2 / (1.3 * W * W)));
  }
  ndc = q / vec2(uAspect, 1.0);
  gl_Position.xy = ndc * gl_Position.w;
  float px = uSize * uScale / max(-mv.z, 1.0) * (1.0 + sp * 2.0);
  gl_PointSize = clamp(px, 1.2, 10.0) * smoothstep(near - 0.08, near + 0.08, rn);   // (a share of grains dissolve near it)   // (grains a little finer where it's thinned)
  vPx = gl_PointSize;
  // a few twinkle
  float tw = pow(0.5 + 0.5 * sin(uTime * 1.7 + seed * 41.0), 24.0);
  vCol *= 1.0 + tw * 0.8;
  vA = a * (1.0 - smoothstep(0.35, 1.0, uSpread));
}`,
    fragmentShader: `
uniform float uDay;
varying vec3 vCol;
varying float vA, vPx;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c);
  float a = vA;
  if (vPx > 3.0) { if (d > 0.25) discard; a *= smoothstep(0.25, 0.19, d); }
  if (a < 0.02) discard;
  vec3 col = mix(vCol * vec3(0.32, 0.36, 0.55) + vec3(0.02, 0.025, 0.05), vCol, uDay);
  gl_FragColor = vec4(col, a);
}`,
    transparent: true, depthWrite: solid,   // (solid ones hide what's behind them; drifting dust doesn't)
  });
  gbuffer(m, { ink: 'add', paint: false, detail: false });
  const key = m.customProgramCacheKey.bind(m), tag = 'pts|' + Object.keys(defines).join(',');
  m.customProgramCacheKey = () => tag + key();
  return m;
}

function cloud(scene, P, C, S, mat, layers = [0, 1]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(S, 1));
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.layers.disableAll(); for (const l of layers) pts.layers.enable(l);
  scene.add(pts);
  return pts;
}
const lin = (hex) => new THREE.Color(hex);   // (THREE.Color takes hex as sRGB and keeps it linear)

export function buildIsland(scene) {
  const R = rng(2026);
  const N = ISLAND.length;
  const cx = ISLAND_C.x, cz = ISLAND_C.z;
  const radial = (a) => {   // the rim's point at angle a (the rim is evenly spaced by angle)
    const f = (((a / (Math.PI * 2)) * N) % N + N) % N, i = Math.floor(f), t = f - i;
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N];
    return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
  };
  const gauss = () => (R() + R() + R() - 1.5) / 1.5;
  const mats = [];

  // ── the body: not a pyramid (Ethan) but a shallow, uneven, rounded underside, filled with points ──
  const P = [], C = [], S = [];
  const add = (x, y, z, c, k = 1) => { P.push(x, y, z); C.push(c.r * k, c.g * k, c.b * k); S.push(R()); };
  const top = lin('#e9c690'), mid = lin('#cf9460'), deep = lin('#8c5a48'), soil = lin('#7a5238'), grass = lin('#7fae57'), grass2 = lin('#5f8f40');
  const tmp = new THREE.Color();
  // how deep the underside reaches at this angle and fraction of the way out: a soft bowl with lumps
  const depthAt = (a, f) => {
    // an upside-down mountain: a rounded shoulder near the rim, then a long uneven peak hanging down, with ridges
    const lump = 1 + 0.16 * Math.sin(a * 3 + 1.3) + 0.12 * Math.sin(a * 7 - f * 6) + 0.08 * Math.sin(a * 13 + f * 11);
    const ridge = 1 + 0.18 * Math.pow(Math.abs(Math.sin(a * 5 + f * 4)), 3) * f;
    const g = Math.max(0, 1 - f);
    return (8 + 34 * Math.pow(Math.max(0, 1 - f * f), 0.75) + 125 * Math.pow(g, 1.6)) * lump * ridge;
  };
  const rockCol = (d) => tmp.copy(d < 3 ? soil : d < 24 ? top : mid).lerp(d < 24 ? mid : deep, d < 3 ? 0 : d < 24 ? (d - 3) / 21 : Math.min(1, (d - 24) / 36));
  const place = (a, f) => { const [rx, rz] = radial(a); return [cx + (rx - cx) * f, cz + (rz - cz) * f]; };
  const BODY = 150000;
  for (let i = 0; i < BODY; i++) {
    const a = R() * Math.PI * 2, kind = i % 3;
    let f, y;
    if (kind === 0) { f = Math.sqrt(R()); y = -3 - depthAt(a, f) * (1 - Math.abs(gauss()) * 0.02) - (R() < 0.45 ? -Math.log(1 - R() * 0.995) * 4.5 : 0); }   // the underside, its lowest grains loosening
    else if (kind === 1) { f = 1 - Math.abs(gauss()) * 0.01; y = -3 - R() * depthAt(a, 1); }              // the side
    else { f = Math.sqrt(R()); y = -3 - R() * depthAt(a, f); }                                           // the inside
    const [x, z] = place(a, f);
    const d = -3 - y;
    const ox = Math.cos(a), oz = Math.sin(a), lit = 0.8 + 0.3 * Math.max(0, ox * SUN_XZ.x + oz * SUN_XZ.y) * f - (kind === 0 ? 0.12 : 0);
    add(x, y, z, rockCol(d), lit * (0.92 + R() * 0.16));
  }
  // the grass edge on top, a little proud of the rim
  for (let i = 0; i < 24000; i++) {
    const a = R() * Math.PI * 2, [rx, rz] = radial(a), f = 1 + R() * 0.012, y = -R() * 3.2 + 0.2;
    add(cx + (rx - cx) * f, y, cz + (rz - cz) * f, R() < 0.5 ? grass : grass2, 0.9 + R() * 0.2);
  }
  mats.push(pointsMat({ size: 2.0, drift: 0.08 }));
  cloud(scene, P, C, S, mats[mats.length - 1]);

  // ── and from every part of the underside, grains keep falling away, slowly, like snow, fading as they go ──
  {
    const P = [], C = [], S = [];
    for (let i = 0; i < 60000; i++) {
      const a = R() * Math.PI * 2, f = Math.sqrt(R()), [x, z] = place(a, f), d = depthAt(a, f);
      P.push(x, -3 - d + R() * 6, z);
      const c = rockCol(d).lerp(top, 0.35);
      C.push(c.r, c.g, c.b); S.push(R());
    }
    mats.push(pointsMat({ size: 1.5, alpha: 0.9, drift: 0.2, defines: { DUST: '' }, solid: false }));
    cloud(scene, P, C, S, mats[mats.length - 1]);
  }

  // ── waterfalls where the creek runs off the edge: streams of falling points ──
  for (const e of creekExits()) {
    const Cr = e.south ? CREEK.south : CREEK;
    const P = [], C = [], S = [];
    const teal = lin('#4db3b6'), light = lin('#9fe3dc');
    for (let i = 0; i < 14000; i++) {
      P.push(R(), gauss() * 0.7, gauss());
      const c = tmp.copy(teal).lerp(light, R() < 0.25 ? 1 : R() * 0.4);
      C.push(c.r, c.g, c.b); S.push(R());
    }
    mats.push(pointsMat({ size: 1.2, drift: 0.2, defines: { FALL: '' }, uniforms: {
      uE: { value: new THREE.Vector3(e.x, 0.35, e.z) }, uN: { value: new THREE.Vector2(e.nx, e.nz) },
      uS: { value: new THREE.Vector2(-e.nz, e.nx) }, uHW: { value: (Cr.bottom + 0.6) * 2.6 }, uLen: { value: 215 },
    } }));
    cloud(scene, P, C, S, mats[mats.length - 1]);
  }

  // ── a few small islands of points floating beside it, bobbing ──
  const floaters = [];
  {
    const mat = pointsMat({ size: 1.3 });
    mats.push(mat);
    for (let n = 0; n < 8; n++) {
      const [x, z] = ISLAND[Math.floor(R() * N)];
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
      const out = 40 + R() * 90, s = 6 + R() * 10, deepK = 1.5 + R() * 0.7;
      const P = [], C = [], S = [];
      for (let i = 0; i < 2600; i++) {
        const a = R() * Math.PI * 2, t = Math.pow(R(), 1.2), rr = s * Math.sqrt(1 - t * t) * (1 - Math.abs(gauss()) * 0.03);
        const y = -t * s * deepK * 0.55, c = t < 0.04 ? (R() < 0.5 ? grass : grass2) : tmp.copy(top).lerp(deep, t);
        const lit = 0.8 + 0.3 * Math.max(0, Math.cos(a) * SUN_XZ.x + Math.sin(a) * SUN_XZ.y);
        P.push(Math.cos(a) * rr, y, Math.sin(a) * rr); C.push(c.r * lit, c.g * lit, c.b * lit); S.push(R());
      }
      for (let i = 0; i < 900; i++) {   // the grass top, filled in
        const a = R() * Math.PI * 2, rr = s * Math.sqrt(R());
        const c = R() < 0.5 ? grass : grass2;
        P.push(Math.cos(a) * rr, R() * 0.4, Math.sin(a) * rr); C.push(c.r, c.g, c.b); S.push(R());
      }
      const pts = cloud(scene, P, C, S, mat);
      pts.position.set(x + (dx / l) * out, 10 - R() * 45, z + (dz / l) * out);
      floaters.push({ pts, y: pts.position.y, ph: R() * 6 });
    }
  }

  // walking stops at the edge
  for (let i = 0; i < N; i++) {
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N];
    addSegment(x0, z0, x1, z1, 1);
  }

  let t = 0;
  return {
    mats,
    update(dt) {
      t += dt; PT.uTime.value = t;
      for (const f of floaters) f.pts.position.y = f.y + Math.sin(t * 0.4 + f.ph) * 1.6;
    },
  };
}

// ── the home page: the whole island as particles ──
// Every surface on the island (ground, buildings, trees…) is sampled by area into points, coloured from its material
// (its colour × vertex colours × its texture where it has one). They go on layer 1, which only the hero's camera sees.
export function heroPoints(scene, budget = 460000) {
  const R = rng(77);
  const N = ISLAND.length;
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = N - 1; i < N; j = i++) {
      const [xi, zi] = ISLAND[i], [xj, zj] = ISLAND[j];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c;
    }
    return c;
  };
  const pix = new Map();
  const texPixels = (tex) => {
    if (pix.has(tex)) return pix.get(tex);
    let out = null;
    try {
      const im = tex.image;
      if (im && (im.width || im.videoWidth)) {
        const w = Math.min(1024, im.width), h = Math.min(1024, im.height);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0, w, h);
        out = { w, h, d: g.getImageData(0, 0, w, h).data, srgb: tex.colorSpace === THREE.SRGBColorSpace };
        tex.updateMatrix();
      }
    } catch { out = null; }
    pix.set(tex, out);
    return out;
  };
  const toLin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

  const meshes = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh) || !o.visible || !o.geometry?.attributes?.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((m) => !m || m.isShaderMaterial || m.blending === THREE.AdditiveBlending || (m.transparent && m.opacity < 0.5) || !m.visible)) return;
    let p = o; while (p) { if (p.userData?.noHero) return; p = p.parent; }
    meshes.push(o);
  });

  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cv = new THREE.Vector3(), W4 = new THREE.Matrix4(), IM = new THREE.Matrix4();
  // each triangle of each mesh (each instance), in world space
  const each = (o, fn) => {
    const g = o.geometry, pos = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : pos.count;
    const inst = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < inst; k++) {
      W4.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(k, IM); W4.multiply(IM); }
      for (let i = 0; i + 2 < n; i += 3) {
        const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
        A.fromBufferAttribute(pos, a).applyMatrix4(W4); B.fromBufferAttribute(pos, b).applyMatrix4(W4); Cv.fromBufferAttribute(pos, c).applyMatrix4(W4);
        if (Math.max(A.y, B.y, Cv.y) < -8 || Math.min(A.y, B.y, Cv.y) > 120) continue;
        fn(k, i, a, b, c);
      }
    }
  };
  const E1 = new THREE.Vector3(), E2 = new THREE.Vector3();
  const area = () => E1.subVectors(B, A).cross(E2.subVectors(Cv, A)).length() * 0.5;
  let total = 0;
  for (const o of meshes) each(o, () => { total += area(); });
  const dens = budget / Math.max(total, 1);

  const P = [], C = [], S = [];
  const col = new THREE.Color(), vc = new THREE.Color(), ic = new THREE.Color();
  const uv = new THREE.Vector2(), u0 = new THREE.Vector2(), u1 = new THREE.Vector2(), u2 = new THREE.Vector2();
  for (const o of meshes) {
    const g = o.geometry, mats = Array.isArray(o.material) ? o.material : null;
    const colA = g.attributes.color, uvA = g.attributes.uv;
    const matOf = (i) => {
      if (!mats) return o.material;
      for (const gr of g.groups) if (i >= gr.start && i < gr.start + gr.count) return mats[gr.materialIndex];
      return mats[0];
    };
    each(o, (k, i, a, b, c) => {
      const m = matOf(i);
      if (!m || m.isShaderMaterial || m.blending === THREE.AdditiveBlending) return;
      let n = area() * dens;
      n = Math.floor(n) + (R() < n % 1 ? 1 : 0);
      if (!n) return;
      const px = m.map && uvA ? texPixels(m.map) : null;
      if (o.isInstancedMesh && o.instanceColor) o.getColorAt(k, ic); else ic.setRGB(1, 1, 1);
      for (let q = 0; q < n; q++) {
        let r1 = R(), r2 = R(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
        const r0 = 1 - r1 - r2;
        const x = A.x * r0 + B.x * r1 + Cv.x * r2, y = A.y * r0 + B.y * r1 + Cv.y * r2, z = A.z * r0 + B.z * r1 + Cv.z * r2;
        if (y > -6 && !inside(x, z)) continue;
        col.copy(m.color || col.setRGB(0.7, 0.7, 0.7)).multiply(ic);
        if (m.vertexColors && colA) {
          vc.setRGB(colA.getX(a) * r0 + colA.getX(b) * r1 + colA.getX(c) * r2, colA.getY(a) * r0 + colA.getY(b) * r1 + colA.getY(c) * r2,
            colA.getZ(a) * r0 + colA.getZ(b) * r1 + colA.getZ(c) * r2);
          col.multiply(vc);
        }
        if (px) {
          u0.fromBufferAttribute(uvA, a); u1.fromBufferAttribute(uvA, b); u2.fromBufferAttribute(uvA, c);
          uv.set(u0.x * r0 + u1.x * r1 + u2.x * r2, u0.y * r0 + u1.y * r1 + u2.y * r2).applyMatrix3(m.map.matrix);
          const tx = Math.floor(((uv.x % 1) + 1) % 1 * px.w), ty = Math.floor((1 - (((uv.y % 1) + 1) % 1)) * px.h);
          const o4 = (Math.min(px.h - 1, ty) * px.w + Math.min(px.w - 1, tx)) * 4;
          if (m.alphaTest && px.d[o4 + 3] < m.alphaTest * 255) continue;
          const f = px.srgb ? toLin : (v) => v;
          col.r *= f(px.d[o4] / 255); col.g *= f(px.d[o4 + 1] / 255); col.b *= f(px.d[o4 + 2] / 255);
        }
        P.push(x, y, z); C.push(col.r, col.g, col.b); S.push(R());
      }
    });
  }
  const mat = pointsMat({ size: 1.45, drift: 0.12 });
  const pts = cloud(scene, P, C, S, mat, [1]);
  pts.userData.noHero = true;
  return { pts, mat, count: P.length / 3 };
}


// ── The ordinary 3D map (Ethan 2026-12-12: "no island, just a flat surface"): the painted ground carries on as a flat
// meadow out to the haze. Particles and the island are for the home page only.
export function buildFlat(scene) {
  const g = new THREE.PlaneGeometry(12000, 12000);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, groundDetail(gbuffer(new THREE.MeshToonMaterial({ color: '#b3c38f', gradientMap: TOON }), { detail: false })));
  m.position.set(ISLAND_C.x, -0.06, ISLAND_C.z);   // just under the painted ground
  m.receiveShadow = true;
  scene.add(m);
  return { update() {} };
}
