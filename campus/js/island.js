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
import { LIGHTS } from './lights.js';
import { S as SEASONAL, SEASON, WINTER, SNOW, snowAt } from './season.js';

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
  uCur: { value: new THREE.Vector2(9, 9) }, uCurK: { value: 0 }, uAspect: { value: 1.6 },
  // (switches, so the vertex shader skips work that would add nothing: the air is still, no wake is open)
  uFlowOn: { value: 0 }, uWakeOn: { value: 0 } };
const SUN_XZ = new THREE.Vector2(-0.8, 0.6).normalize();   // the light comes from the south-west

function pointsMat({ size = 1, alpha = 1, drift = 0.12, defines = {}, uniforms = {}, solid = true } = {}) {
  const m = new THREE.ShaderMaterial({
    defines: { NO_ISLAND_CLIP: '', ...defines },
    uniforms: {
      uTime: PT.uTime, uScale: PT.uScale, uFlow: PT.uFlow, uFlowN: PT.uFlowN, uCur: PT.uCur, uCurK: PT.uCurK, uAspect: PT.uAspect, uWake: PT.uWake, uFlowOn: PT.uFlowOn, uWakeOn: PT.uWakeOn, uDay: DAY, uSize: { value: size }, uAlpha: { value: alpha },
      uDrift: { value: drift }, uSpread: { value: 0 }, uBoom: PT.uBoom, uFall: { value: 150 }, uFallK: { value: 1 }, uBase: { value: 0 }, uWind: { value: 0 }, uC: { value: new THREE.Vector2(ISLAND_C.x, ISLAND_C.z) }, ...uniforms,
    },
    vertexShader: `
attribute vec3 color;
attribute float seed;
attribute float glow;   // (0 for most grains; lit windows and lamps glow at night; 2 + k: a grain that exists only at night)
uniform float uTime, uScale, uSize, uAlpha, uDrift, uSpread, uBoom, uCurK, uAspect, uFall, uFallK, uBase, uWind, uFlowOn, uWakeOn;
uniform vec2 uC, uFlowN, uCur;
uniform vec3 uWake[${WAKE}];
uniform sampler2D uFlow;
#ifdef FALL
uniform vec3 uE; uniform vec2 uN, uS; uniform float uHW, uLen;
#endif
varying vec3 vCol;
varying float vA, vPx, vGlow;
uniform float uDay;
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
  float u = fract((uTime * (2.0 + 1.5 * fract(seed * 3.7)) * uFallK + seed * 997.0) / uFall);
  float f = uFall * pow(u, 1.8);
  p.y -= f;
  p.x += sin(uTime * 0.5 + seed * 40.0) * f * 0.05 + r.x * f * 0.06;   // swaying as it falls, like snow
  p.z += cos(uTime * 0.43 + seed * 23.0) * f * 0.05 + r.z * f * 0.06;
  a *= pow(1.0 - u, 1.3) * smoothstep(0.0, 0.03, u);
#endif
#ifdef AIR
  // the season's air: falling at an even pace from uBase + uFall to uBase, swaying, carried a little by the wind
  float v = fract(uTime * uFallK * (0.75 + 0.5 * fract(seed * 3.7)) / uFall + seed * 997.0);
  p.y += uBase + uFall * (1.0 - v);
  p.x += uWind * v + sin(uTime * 0.7 + seed * 40.0) * 2.2;
  p.z += uWind * 0.45 * v + cos(uTime * 0.55 + seed * 23.0) * 2.2;
  a *= smoothstep(0.0, 0.12, v) * (1.0 - smoothstep(0.86, 1.0, v));
#endif
#ifdef FIREFLY
  a *= smoothstep(0.35, 0.9, sin(uTime * (0.6 + fract(seed * 7.7)) + seed * 90.0));
#endif
  p += r * uDrift * sin(uTime * 0.8 + seed * 6.2831);
  // the burst: out from the middle, and up
  // (Performance: every block below that would add nothing this frame is skipped on a uniform, so all the GPU's
  // threads take the same branch. At rest that is the burst, the explosion, the cursor's air and its wake.)
  float sp = uSpread * uSpread;
  vec3 dir = vec3(0.0);
  if (uSpread > 0.0 || uBoom > 0.0) {
    dir = normalize(vec3(p.x - uC.x, 0.0, p.z - uC.y) + r * 0.7);
    p += (dir * 260.0 + r * 90.0 + vec3(0.0, 120.0, 0.0)) * sp;
  }
  // the way out's explosion (uBoom, no fading), uneven on purpose: the island breaks into chunks (neighbouring points
  // share a direction, from a slow wave over the island), each point flies its own distance (most a little, a few
  // very far), and some go up while others drop
  if (uBoom > 0.0) {
    float t0 = fract(seed * 5.3);                       // (some go at once, some a moment later)
    float b = uBoom * uBoom * pow(clamp(uBoom / 2.2, 0.0, 1.0), 1.4 * t0);
    // whole regions blast hard while others barely shift
    float region = smoothstep(-0.4, 0.9, sin(p.x * 0.017 + p.z * 0.041) * sin(p.z * 0.013 - p.x * 0.029 + 1.0) + 0.35 * sin(p.x * 0.05 + 2.0));
    b *= 0.25 + 1.9 * region;
    vec3 chunk = vec3(sin(p.x * 0.031 + p.z * 0.017 + 1.0) + 0.6 * sin(p.z * 0.011 + 3.0),
                      0.35 + sin(p.z * 0.029 - p.x * 0.013) + 0.4 * sin(p.y * 0.05),
                      sin((p.x + p.z) * 0.023 + 2.0) + 0.6 * sin(p.x * 0.009 - 1.0));
    vec3 bd = normalize(dir * 0.7 + chunk + r * 0.55);
    float far = 0.06 + 3.6 * pow(fract(seed * 91.7), 3.2) * (0.6 + 0.4 * sin(p.x * 0.02 + p.z * 0.027));
    p += bd * 330.0 * b * far + vec3(0.0, 140.0 * b * sin(seed * 31.0 + p.x * 0.01), 0.0);
    sp += min(b * far, 2.0) * 0.6;   // (they grow as they fly at you)
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // carried by the air the cursor stirred; each point a little more or less, so it reads as loose grains
  vec2 ndc = gl_Position.xy / gl_Position.w;
  if (uFlowOn > 0.5) {
  vec2 g = clamp((ndc * 0.5 + 0.5) * uFlowN - 0.5, vec2(0.0), uFlowN - 1.001);
  ivec2 gi = ivec2(floor(g)); vec2 gf = fract(g);
  vec2 d = mix(mix(texelFetch(uFlow, gi, 0).xy, texelFetch(uFlow, gi + ivec2(1, 0), 0).xy, gf.x),
               mix(texelFetch(uFlow, gi + ivec2(0, 1), 0).xy, texelFetch(uFlow, gi + ivec2(1, 1), 0).xy, gf.x), gf.y);
  // Like a fist through a pile of sand in space (Ethan 2026-12-14: the edges still felt sticky): no grain is half
  // dragged. Each one has its own threshold: where the air moves less than that it stays put, where it moves more
  // it's knocked loose all at once and flies its own distance in its own slightly turned direction. So the edge of a
  // stir is a ragged scatter of loose grains, not a smear, and as the air settles they drop back one by one.
  float m = length(d);
  float th = 0.003 + 0.035 * fract(seed * 29.3);
  float hit = smoothstep(th, th * 1.35 + 0.002, m);
  float an = (fract(seed * 53.1) - 0.5) * 1.3, ca = cos(an), sa = sin(an);
  vec2 dd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
  ndc += dd * hit * (0.7 + 1.9 * pow(fract(seed * 13.7), 1.6));   // (some grains fly much further than others)
  }
  // the cursor pushes them away, and so does the path it just took (closing up behind it like water). Kept LOCAL:
  // a short push, u = a·r·exp(−r²/W²), which is zero past ~2W (a push that conserves every point reaches across the
  // whole island and scrambles it), and the thinning itself is done by grains dissolving: a share of them, most at
  // the cursor and fewer further out, shrink away, so the density rises smoothly with no ring.
  vec2 q = ndc * vec2(uAspect, 1.0);
  float rn = fract(seed * 7.31);
  float near = 0.0;
  if (uWakeOn > 0.5) {
    vec2 best = vec2(0.0); float bm = 0.0, bt = 0.0;
    for (int i = 0; i < ${WAKE} - 1; i++) {
      float A = uWake[i].z;
      if (A < 0.01) continue;
      A = A * A * (3.0 - 2.0 * A);
      vec2 a = uWake[i].xy * vec2(uAspect, 1.0), b = uWake[i + 1].xy * vec2(uAspect, 1.0);
      vec2 ab = b - a; float l2 = max(dot(ab, ab), 1e-6);
      vec2 off = q - (a + ab * clamp(dot(q - a, ab) / l2, 0.0, 1.0));
      float o = length(off), W = 0.09 * (0.6 + 0.4 * A);
      float u = 0.4 * A * o * exp(-o * o / (W * W)) * (0.35 + 1.3 * fract(seed * 3.71));   // (grains, not a sheet)
      float t = 0.55 * A * exp(-o * o / (1.2 * W * W));
      if (t > bt) { bt = t; bm = u; best = off / max(o, 1e-4) * u; }
    }
    q += best; near = bt;
  }
  if (uCurK > 0.0005) {
    vec2 dm = q - uCur * vec2(uAspect, 1.0);
    float r2 = dot(dm, dm), W = 0.13;
    q += dm * 0.45 * uCurK * exp(-r2 / (W * W)) * (0.35 + 1.3 * fract(seed * 3.71));
    near = max(near, 0.6 * uCurK * exp(-r2 / (1.3 * W * W)));
  }
  ndc = q / vec2(uAspect, 1.0);
  gl_Position.xy = ndc * gl_Position.w;
  // at night the light grains glow: a little bigger, lamps flickering very slightly
  float night = 1.0 - smoothstep(0.0, 0.3, uDay), only = step(1.5, glow);
  float lit = (glow - 2.0 * only) * night;
  a *= mix(1.0, night * (0.55 + 0.45 * lit), only);
  vGlow = lit * (0.88 + 0.12 * sin(uTime * (2.0 + 3.0 * fract(seed * 17.0)) + seed * 60.0));
  float px = uSize * uScale / max(-mv.z, 1.0) * (1.0 + sp * 2.0) * (1.0 + 1.6 * lit);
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
varying float vA, vPx, vGlow;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c);
  float a = vA;
  if (vPx > 3.0) { if (d > 0.25) discard; a *= smoothstep(0.25, 0.19, d); }
  if (a < 0.02) discard;
  vec3 col = mix(vCol * vec3(0.26, 0.29, 0.47) + vec3(0.015, 0.02, 0.045), vCol, uDay);
  col = mix(col, vec3(1.0, 0.74, 0.4) * (0.9 + 1.8 * vGlow), min(1.0, vGlow * 1.6));   // (warm lamplight)
  gl_FragColor = vec4(col, a);
}`,
    transparent: true, depthWrite: solid,   // (solid ones hide what's behind them; drifting dust doesn't)
  });
  gbuffer(m, { ink: 'add', paint: false, detail: false });
  const key = m.customProgramCacheKey.bind(m), tag = 'pts|' + Object.keys(defines).join(',');
  m.customProgramCacheKey = () => tag + key();
  return m;
}

function cloud(scene, P, C, S, mat, layers = [1], G = null) {   // (particles are only for the hero's camera)
  const g = new THREE.BufferGeometry();
  g.setAttribute('glow', G ? new THREE.Float32BufferAttribute(G, 1) : new THREE.Float32BufferAttribute(new Float32Array(P.length / 3), 1));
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

// how deep the underside reaches at this angle and fraction of the way out: a soft bowl with lumps
export function underDepth(a, f) {
  // an upside-down mountain: a rounded shoulder near the rim, then a long uneven peak hanging down, with ridges
  const lump = 1 + 0.16 * Math.sin(a * 3 + 1.3) + 0.12 * Math.sin(a * 7 - f * 6) + 0.08 * Math.sin(a * 13 + f * 11);
  const ridge = 1 + 0.18 * Math.pow(Math.abs(Math.sin(a * 5 + f * 4)), 3) * f;
  const g = Math.max(0, 1 - f);
  return (8 + 34 * Math.pow(Math.max(0, 1 - f * f), 0.75) + 125 * Math.pow(g, 1.6)) * lump * ridge;
}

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
  const top = lin('#e9c690'), mid = lin('#cf9460'), deep = lin('#8c5a48'), soil = lin('#7a5238'), [grass, grass2] = SEASONAL.rim;
  const tmp = new THREE.Color();
  const depthAt = underDepth;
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
    const fallMat = pointsMat({ size: 1.2, alpha: 0.85, drift: 0.15, defines: { DUST: '' }, solid: false, uniforms: { uFall: { value: 55 }, uFallK: { value: 0.55 } } });
    mats.push(mat, fallMat);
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
      {   // grains falling from its underside too, like the big island's, a shorter way
        const D = [], DC = [], DS = [];
        for (let i = 0; i < 700; i++) {
          const a = R() * Math.PI * 2, t = Math.sqrt(R()), rr = s * Math.sqrt(1 - t * t) * 0.95;
          D.push(Math.cos(a) * rr, -t * s * deepK * 0.55 + R() * 1.5, Math.sin(a) * rr);
          const c = tmp.copy(top).lerp(deep, t).lerp(top, 0.3); DC.push(c.r, c.g, c.b); DS.push(R());
        }
        const dust = cloud(scene, D, DC, DS, fallMat);
        scene.remove(dust); pts.add(dust);
      }
      floaters.push({ pts, y: pts.position.y, ph: R() * 6 });
    }
  }

  // ── the season in the air (season.js): petals, leaves or snow over the island and blowing off its edge; in
  // summer, fireflies at night ──
  {
    const air = (n, f0, f1, cols, opts, glow = 0) => {
      const P = [], C = [], S = [], G = [];
      for (let i = 0; i < n; i++) {
        const [x, z] = place(R() * Math.PI * 2, Math.sqrt(f0 * f0 + R() * (f1 * f1 - f0 * f0))), c = cols[Math.floor(R() * cols.length)];
        P.push(x, R() * 2, z); C.push(c.r, c.g, c.b); S.push(R()); G.push(glow);
      }
      const { fall = 1, speed = 1, base = 0, wind = 0, ...o } = opts;
      mats.push(pointsMat({ solid: false, ...o, uniforms: { uFall: { value: fall }, uFallK: { value: speed }, uBase: { value: base }, uWind: { value: wind } } }));
      cloud(scene, P, C, S, mats[mats.length - 1], [1], G);
    };
    const AIR = { AIR: '' }, cols = SEASONAL.air;
    if (WINTER) {
      air(15000, 0, 1, cols, { defines: AIR, size: 1.25, alpha: 0.95, fall: 70, speed: 5, wind: 10 });
      air(7000, 0.97, 1.12, cols, { defines: AIR, size: 1.25, alpha: 0.9, fall: 150, speed: 5, base: -85, wind: 10 });
    } else if (cols) {
      const leaf = SEASON === 'autumn';
      air(leaf ? 6000 : 5000, 0, 1, cols, { defines: AIR, size: leaf ? 1.6 : 1.4, fall: 16, speed: 2, wind: 22 });
      air(leaf ? 3600 : 2600, 0.94, 1.03, cols, { defines: AIR, size: leaf ? 1.7 : 1.5, fall: 90, speed: 4, base: -78, wind: 55 });
    } else air(1100, 0, 0.97, [lin('#ffe08a')], { defines: { FIREFLY: '' }, size: 2.2, drift: 5 }, 3);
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

  const P = [], C = [], S = [], G = [];
  const col = new THREE.Color(), vc = new THREE.Color(), ic = new THREE.Color();
  const nv = new THREE.Vector3(), uv = new THREE.Vector2(), u0 = new THREE.Vector2(), u1 = new THREE.Vector2(), u2 = new THREE.Vector2();
  for (const o of meshes) {
    const g = o.geometry, mats = Array.isArray(o.material) ? o.material : null;
    const colA = g.attributes.color, uvA = g.attributes.uv, nrA = g.attributes.normal;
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
      // what glows at night: lamp heads (the unlit 'glow' material) and window panes the map lights (pure white)
      const lamp = m.isMeshBasicMaterial && m.vertexColors, pane = !!m.emissiveMap;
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
        if (WINTER && m.userData.snow && nrA) {   // the same snow as the solid campus, grain by grain
          nv.set(nrA.getX(a) * r0 + nrA.getX(b) * r1 + nrA.getX(c) * r2, nrA.getY(a) * r0 + nrA.getY(b) * r1 + nrA.getY(c) * r2,
            nrA.getZ(a) * r0 + nrA.getZ(b) * r1 + nrA.getZ(c) * r2).transformDirection(W4);
          if (R() < snowAt(nv.y, y)) col.copy(SNOW).multiplyScalar(0.92 + R() * 0.1);
        }
        let gl = lamp ? 1 : 0;
        if (pane && colA && vc.r >= 0.9) gl = R() < 0.8 ? 0.6 + 0.4 * R() : 0;   // (most rooms lit, a few dark)
        P.push(x, y, z); C.push(col.r, col.g, col.b); S.push(R()); G.push(gl);
      }
    });
  }
  // each light: a small bright knot of grains at the fitting, and a soft pool of them on the ground under it
  for (const [lx, lz, ly, rad] of LIGHTS) {
    if (!inside(lx, lz)) continue;
    for (let q = 0; q < 34; q++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * 0.9;
      P.push(lx + Math.cos(a) * d, ly + (R() - 0.5) * 0.4, lz + Math.sin(a) * d); C.push(1, 0.85, 0.6); S.push(R()); G.push(3);
    }
    const n = Math.round(rad * rad * 5);
    for (let q = 0; q < n; q++) {
      const a = R() * 6.283, d = rad * Math.pow(R(), 0.75);
      P.push(lx + Math.cos(a) * d, 0.12 + R() * 0.15, lz + Math.sin(a) * d); C.push(0.5, 0.5, 0.45); S.push(R()); G.push(2.1 + 0.55 * (1 - d / rad));
    }
  }
  const mat = pointsMat({ size: 1.45, drift: 0.12 });
  const pts = cloud(scene, P, C, S, mat, [1], G);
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


// ── The home page's island once you're in it (Ethan 2026-12-13: no particles once you're in): solid, toon-shaded
// sandstone in diamond facets, cartoon waterfalls and floating rocks, on layer 0 only.
// The falling water, painted like a cartoon (Ethan's reference, 2026-12-12): flat teal with long lighter and darker
// streaks, scrolling down. The crest (a ragged white band where it tips over) and the white edges are separate.
function waterTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#4db3b6'; g.fillRect(0, 0, 128, 512);
  const R = rng(5);
  const streak = (x, y, w, h) => { for (const dy of [0, -512, 512]) { g.beginPath(); g.roundRect(x, y + dy, w, h, w / 2); g.fill(); } };
  for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(126, 214, 208, 0.85)'; streak(R() * 128, R() * 512, 3 + R() * 9, 80 + R() * 220); }
  for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(46, 140, 152, 0.7)'; streak(R() * 128, R() * 512, 1.5 + R() * 3, 60 + R() * 160); }
  for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(235, 252, 250, 0.8)'; streak(R() * 128, R() * 512, 1 + R() * 2, 30 + R() * 70); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// The crest: solid white at the top, breaking into ragged drips below (cut out with alphaTest).
function crestTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  const R = rng(9);
  g.fillStyle = '#fbfffe';
  g.fillRect(0, 0, 256, 14);
  for (let x = 0; x < 256;) {
    const w = 5 + R() * 16, h = 14 + R() * 42;
    g.beginPath(); g.roundRect(x, 0, w, h, Math.min(w / 2, 6)); g.fill();
    if (R() < 0.4) { const r = 2 + R() * 3; g.beginPath(); g.arc(x + w / 2, h + 4 + r, r, 0, 7); g.fill(); }   // a drop just below
    x += w + R() * 7;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The rock's painted texture (Ethan 2026-12-12, from an anime sea-stack picture: "just the texture, not the shape"):
// warm sandstone broken into tall blocks, each lit on top and shaded below, with dark ink cracks between them and a
// few hairline cracks inside. A Voronoi pattern stretched upright, tiling both ways.
function rockTex() {
  const W = 512, H = 512, R = rng(31);
  const sites = Array.from({ length: 38 }, () => [R() * W, R() * H, Math.floor(R() * 5), 0.92 + R() * 0.16]);
  const tones = ['#f0cc92', '#e6bb7c', '#dcad6c', '#ecc488', '#d5a263'].map((h) => new THREE.Color(h));
  const ink = new THREE.Color('#5a3a28');
  const img = new ImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let d1 = 1e9, d2 = 1e9, best = null, bdy = 0;
    for (const s of sites) {
      let dx = Math.abs(x - s[0]); dx = Math.min(dx, W - dx);
      let dy = y - s[1]; if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
      const dd = Math.sqrt(dx * dx + dy * dy * 0.3);   // taller than wide
      if (dd < d1) { d2 = d1; d1 = dd; best = s; bdy = dy; } else if (dd < d2) d2 = dd;
    }
    const edge = d2 - d1, c = tones[best[2]];
    let k = best[3] * (1 - Math.max(-1, Math.min(1, bdy / 70)) * 0.13);   // lit on top, shaded below
    if (edge < 7) k *= 0.82 + (edge / 7) * 0.18;                         // a soft shadow along each crack
    const n = ((x * 73856093) ^ (y * 19349663)) & 255;
    k *= 0.96 + (n / 255) * 0.08;                                         // grain
    let r = c.r * k, g = c.g * k, b = c.b * k;
    if (edge < 3) { r = ink.r; g = ink.g; b = ink.b; }                  // the ink line
    const o = (y * W + x) * 4;
    d[o] = Math.min(255, r * 255); d[o + 1] = Math.min(255, g * 255); d[o + 2] = Math.min(255, b * 255); d[o + 3] = 255;
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.putImageData(img, 0, 0);
  // hairline cracks inside the blocks
  g.strokeStyle = 'rgba(74, 46, 32, 0.75)'; g.lineWidth = 1.4; g.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    let x = R() * W, y = R() * H;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 3; k++) { x += (R() - 0.5) * 18; y += 8 + R() * 16; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildSolidIsland(root) {
  // (in its own group, which the home page's particles skip: they have their own body)
  const scene = new THREE.Group(); scene.userData.noHero = true; root.add(scene);
  const R = rng(2026);
  const N = ISLAND.length;
  const cx = ISLAND_C.x, cz = ISLAND_C.z;
  const grassB = { pos: [], col: [] }, stoneB = { pos: [], col: [], uv: [] };
  // the rock is mapped round the island like a label on a can: across by angle, down by height
  const U = 18, VH = 95;
  const tri = (B, a, b, d, c) => {
    B.pos.push(...a, ...b, ...d);
    for (let k = 0; k < 3; k++) B.col.push(c.r, c.g, c.b);
    if (B.uv) {
      const us = [a, b, d].map(([x, , z]) => ((Math.atan2(z - cz, x - cx) / (Math.PI * 2)) + 1) % 1 * U);
      const mx = Math.max(...us);
      [a, b, d].forEach((p, k) => B.uv.push(mx - us[k] > U / 2 ? us[k] + U : us[k], -p[1] / VH));
    }
  };
  const shade = (hex, k = 0.1) => new THREE.Color(hex).multiplyScalar(1 - k + R() * k * 1.6);
  const at = ([x, z], k, y, out = 0) => {   // a point toward the middle by k, at height y, pushed out by `out` metres
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    return [x - dx * k + (dx / l) * out, y, z - dz * k + (dz / l) * out];
  };

  // the creek's exits: the grass lip dips to the water there, so the falls pour over a notch
  const exits = creekExits();
  const near = ISLAND.map(([x, z]) => exits.reduce((m, e) => Math.min(m, Math.hypot(x - e.x, z - e.z)), 1e9));
  const dip = (i) => (near[i] < 14 ? 2.8 : 0);

  // ── the grass lip, then the rock right under it, all the way round ──
  const top = ISLAND.map((p, i) => at(p, 0, -dip(i) * 0.9));
  const lip = ISLAND.map((p, i) => at(p, 0, -2.2 - dip(i), 2.4 + R() * 0.8));
  const soil = ISLAND.map((p) => at(p, 0.008, -5.5 - R() * 1.2, 0.6));
  const band = ISLAND.map((p) => at(p, 0.02, -9, -0.5));
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const gr = shade(SEASONAL.lip, 0.08), gd = gr.clone().multiplyScalar(0.86), st = shade('#ffffff', 0.06);
    tri(grassB, top[i], lip[i], lip[j], gr); tri(grassB, top[i], lip[j], top[j], gr);
    tri(grassB, lip[i], soil[i], soil[j], gd); tri(grassB, lip[i], soil[j], lip[j], gd);
    tri(stoneB, soil[i], band[i], band[j], st); tri(stoneB, soil[i], band[j], soil[j], st);
  }

  // ── the rock: the same upside-down mountain as the particles (`underDepth`), as many small facets: a ring at
  // every rim point, rings closer together near the rim, each point nudged a little so the facets catch the light
  // unevenly, and darker strata as it goes down ──
  const FR = [0.985, 0.96, 0.93, 0.89, 0.84, 0.78, 0.71, 0.63, 0.55, 0.47, 0.39, 0.31, 0.24, 0.17, 0.11, 0.065, 0.03, 0.01, 0];
  const strata = ['#ffffff', '#f6eee6', '#ece0d4', '#e0d0c2', '#d3c0b0', '#c4ae9e', '#b39c8c', '#a28a7b'].map((h) => new THREE.Color(h));
  const ringPts = FR.map((f, ri) => Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, jf = ri && f > 0 ? (R() - 0.5) * 0.02 : 0;
    const [x, z] = ISLAND[i], ff = Math.max(0, f + jf);
    return [cx + (x - cx) * ff, -3 - underDepth(a, f) + (ri ? (R() - 0.5) * 3 : 0), cz + (z - cz) * ff];
  }));
  const colAt = (y) => { const k = Math.min(1, Math.max(0, (-y - 9) / 160)) * (strata.length - 1), i = Math.floor(k);
    return strata[i].clone().lerp(strata[Math.min(strata.length - 1, i + 1)], k - i).multiplyScalar(0.95 + R() * 0.1); };
  for (let i = 0; i < N; i++) {   // from the soil band down to the first ring
    const j = (i + 1) % N, A = ringPts[0];
    tri(stoneB, band[i], A[i], A[j], colAt(A[i][1])); tri(stoneB, band[i], A[j], band[j], colAt(band[i][1]));
  }
  for (let ri = 0; ri < FR.length - 1; ri++) {
    const A = ringPts[ri], B = ringPts[ri + 1];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if ((i + ri) % 2) { tri(stoneB, A[i], B[i], B[j], colAt(B[i][1])); tri(stoneB, A[i], B[j], A[j], colAt(A[i][1])); }
      else { tri(stoneB, A[i], B[i], A[j], colAt(B[i][1])); tri(stoneB, A[j], B[i], B[j], colAt(A[j][1])); }
    }
  }

  const mesh = (B, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    if (B.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false;
    scene.add(m);
  };
  mesh(grassB, unclipped(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON, flatShading: true, side: THREE.DoubleSide })));
  // (the underside faces away from the sun, so a little of the texture glows on its own, keeping the sandstone warm
  // and readable in shadow, as in a painting)
  const rt = rockTex();
  const stoneMat = (extra = {}) => unclipped(new THREE.MeshToonMaterial({ map: rt, emissiveMap: rt, emissive: '#7a5a3e', gradientMap: TOON, flatShading: true, ...extra }));
  mesh(stoneB, stoneMat({ vertexColors: true, side: THREE.DoubleSide }));

  // ── greenery spilling over the edge: low bushes hanging just under the grass lip ──
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const bushes = new THREE.InstancedMesh(bushGeo, unclipped(new THREE.MeshToonMaterial({ gradientMap: TOON, flatShading: true })), N * 3);
  const greens = SEASONAL.bushes;
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler();
  let nb = 0;
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    if (R() < 0.35 || near[i] < 20) continue;
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N], t = R();
    const p = at([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t], 0, -1.5 - R() * 4.5, 1.6 + R() * 1.6);
    const sz = 1.6 + R() * 2.6;
    mm.compose(new THREE.Vector3(...p), q.setFromEuler(e3.set(R(), R() * 6, R())), new THREE.Vector3(sz, sz * (0.7 + R() * 0.5), sz));
    bushes.setMatrixAt(nb, mm); bushes.setColorAt(nb, greens[Math.floor(R() * greens.length)]);
    nb++;
  }
  bushes.count = nb;
  bushes.castShadow = true; bushes.frustumCulled = false;
  scene.add(bushes);

  // ── waterfalls where the creek runs off the edge ──
  const tex = waterTex();
  const fallMat = unclipped(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  const crestMat = unclipped(new THREE.MeshBasicMaterial({ map: crestTex(), alphaTest: 0.5, transparent: false, side: THREE.DoubleSide }));
  const white = unclipped(new THREE.MeshBasicMaterial({ color: '#f2fffd', side: THREE.DoubleSide }));
  const ribbon = (pts, mat) => {   // pts: [[left, right, v]…]
    const P = [], U = [], idx = [];
    pts.forEach(([a, b, v], k) => { P.push(...a, ...b); U.push(0, v, 1, v); if (k) { const o = (k - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
  };
  for (const e of exits) {
    const C = e.south ? CREEK.south : CREEK;
    const hw = (C.bottom + 0.6) * 2.6, wy = 0.35;   // it tips over the grass lip
    const sx = -e.nz, sz = e.nx;           // across the fall
    const S = 30, len = 215;
    // the fall's centre line: a short run over the lip, then an arc out and down
    const at = (s, lift = 0) => {
      const out = -2 + s * 6 + Math.pow(s, 0.4) * 22 + lift;
      return [e.x + e.nx * out, wy - Math.pow(s, 1.7) * len, e.z + e.nz * out, hw * (1 + s * 0.9)];
    };
    const side = ([x, y, z, w], a, b) => [[x + sx * w * a, y, z + sz * w * a], [x + sx * w * b, y, z + sz * w * b]];
    const body = [], crest = [], edgeL = [], edgeR = [];
    for (let k = 0; k <= S; k++) {
      const s = k / S, c = at(s), [l, r] = side(c, -1, 1);
      body.push([l, r, s * 4]);
      const o = at(s, 0.25);   // the white bits sit just in front of the water
      const [l1, l0] = side(o, -1, -0.93), [r0, r1] = side(o, 0.93, 1);
      edgeL.push([l1, l0, 0]); edgeR.push([r0, r1, 0]);
    }
    // the crest covers the first stretch, from the lip to where it has fallen ~25 m
    const CS = 8, cEnd = Math.pow(14 / len, 1 / 1.7);
    for (let k = 0; k <= CS; k++) {
      const s = (k / CS) * cEnd, [l, r] = side(at(s, 0.3), -1.02, 1.02);
      crest.push([l, r, 1 - k / CS]);   // (canvas top = v 1)
    }
    ribbon(body, fallMat); ribbon(edgeL, white); ribbon(edgeR, white); ribbon(crest, crestMat);
    // white water puffs where it tips over
    for (let k = 0; k < 6; k++) {
      const a = (k / 5 - 0.5) * 2 * hw, f = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), white);
      f.position.set(e.x - e.nx * 0.5 + sx * a, wy + 0.1, e.z - e.nz * 0.5 + sz * a);
      f.scale.setScalar(0.9 + R() * 0.9);
      scene.add(f);
    }
  }

  // ── loose rocks floating beside it: faceted, with a grass top ──
  const grass = unclipped(new THREE.MeshToonMaterial({ color: SEASONAL.lip, gradientMap: TOON, flatShading: true }));
  const stone = stoneMat();
  for (let n = 0; n < 8; n++) {
    const [x, z] = ISLAND[Math.floor(R() * N)];
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    const out = 40 + R() * 90, s = 6 + R() * 10;
    const px = x + (dx / l) * out, pz = z + (dz / l) * out, py = 10 - R() * 45;
    const geo = new THREE.OctahedronGeometry(1, 0);
    const v = geo.attributes.position;
    for (let k = 0; k < v.count; k++) v.setY(k, v.getY(k) > 0 ? v.getY(k) * 0.2 : v.getY(k) * (1.5 + R() * 0.6));
    geo.computeVertexNormals();
    const body = new THREE.Mesh(geo, stone);
    body.scale.set(s, s, s); body.position.set(px, py, pz); body.rotation.y = R() * 6;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.78, s * 0.74, s * 0.16, 6), grass);
    cap.position.set(px, py + s * 0.2, pz); cap.rotation.y = body.rotation.y + 0.5;
    body.castShadow = cap.castShadow = true;
    scene.add(body, cap);
  }

  // walking stops at the edge
  for (let i = 0; i < N; i++) {
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N];
    addSegment(x0, z0, x1, z1, 1);
  }

  return { update(dt) { tex.offset.y -= dt * 0.3; } };
}
