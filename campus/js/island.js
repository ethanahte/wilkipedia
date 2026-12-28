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
import { ISLAND, ISLAND_C, CREEK, FIELDS, TOWN } from './layout.js';
import { rng, World } from './geo.js';
import { cards } from './nature.js';
import { crownGeometry } from './props.js';
import { gbuffer, groundDetail, DAY, TOON, PHOTO, PHOTO_FNS, photo } from './toon.js';
import { LIGHTS } from './lights.js';
import { SPOUTS } from './spouts.js';
import { S as SEASONAL, SL, LOOK, TURN, CROWNS, WINTER, SNOW, snowAt, onSeason } from './season.js';

export { ISLAND };

// Patch the shader chunks before any material compiles: the world position of each
// vertex goes to the fragment shader, which drops anything outside the island.
// (The ordinary map has no rim to clip to: there it only cuts the pool out of the ground, and the creek out of the slab.)
export function clipToIsland() {
  const C = THREE.ShaderChunk;
  const pts = ISLAND.map(([x, z]) => `vec2(${x.toFixed(1)}, ${z.toFixed(1)})`).join(', ');
  const N = ISLAND.length;
  const [[px0, pz0], , [px1, pz1]] = FIELDS.pool.water.map((p) => p.map((v) => v.toFixed(2)));
  C.clipping_planes_pars_vertex += '\nvarying vec3 vIslandW;\n';
  C.clipping_planes_vertex += '\nvIslandW = (inverse(viewMatrix) * mvPosition).xyz;\n';
  C.clipping_planes_pars_fragment += `
varying vec3 vIslandW;
// the painted pool is a hole in the ground: its basin and water are water.js
bool inPool(vec2 p) { return p.x > ${px0} && p.x < ${px1} && p.y > ${pz0} && p.y < ${pz1}; }
#ifdef SPOUT_CUT
// inside the creek's channel where it runs out over the rim: the rim's grass and rock leave it open
// (and a hand's breadth of the concrete, so no grass shows through the face of it)
bool inSpout(vec3 p) {
${SPOUTS.map((s) => `  { vec2 q = p.xz - vec2(${s.x.toFixed(2)}, ${s.z.toFixed(2)}); float v = abs(dot(q, vec2(${(-s.dz).toFixed(4)}, ${s.dx.toFixed(4)}))), y = p.y + ${s.C.depth.toFixed(2)};
    if (abs(dot(q, vec2(${s.dx.toFixed(4)}, ${s.dz.toFixed(4)}))) < 14.0 && y > -0.12 && v < ${(s.C.bottom + 0.12).toFixed(2)} + y * ${((s.C.top - s.C.bottom) / s.C.depth).toFixed(4)}) return true; }`).join('\n')}
  return false;
}
#endif
bool onIsland(vec2 p) {
  const vec2 P[${N}] = vec2[${N}](${pts});
  bool c = false;
  for (int i = 0, j = ${N - 1}; i < ${N}; j = i++) {
    if (((P[i].y > p.y) != (P[j].y > p.y)) && (p.x < (P[j].x - P[i].x) * (p.y - P[i].y) / (P[j].y - P[i].y) + P[i].x)) c = !c;
  }
  return c;
}
`;
  C.clipping_planes_fragment += '\n#ifdef SPOUT_CUT\nif (inSpout(vIslandW)) discard;\n#endif\n#ifndef NO_ISLAND_CLIP\n' + (TOWN ? '' : 'if (vIslandW.y > -6.0 && !onIsland(vIslandW.xz)) discard;\n') + 'if (abs(vIslandW.y) < 0.012 && inPool(vIslandW.xz)) discard;\n#endif\n';
}

const unclipped = (m, opts = { paint: false }) => { m.defines = { ...(m.defines || {}), NO_ISLAND_CLIP: '', SPOUT_CUT: '' }; return gbuffer(m, opts); };

// Where the creek's centre line crosses the rim: the point and the way out.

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
  const top = lin('#e9c690'), mid = lin('#cf9460'), deep = lin('#8c5a48'), soil = lin('#7a5238'), [grass, grass2] = SL.rim;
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
  for (const e of SPOUTS) {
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
    const AIR = { AIR: '' }, cols = SL.air;
    if (LOOK === 'winter') {
      air(15000, 0, 1, cols, { defines: AIR, size: 1.25, alpha: 0.95, fall: 70, speed: 5, wind: 10 });
      air(7000, 0.97, 1.12, cols, { defines: AIR, size: 1.25, alpha: 0.9, fall: 150, speed: 5, base: -85, wind: 10 });
    } else if (cols) {
      const leaf = LOOK === 'autumn';
      air(leaf ? 6000 : 5000, 0, 1, cols, { defines: AIR, size: leaf ? 1.6 : 1.4, fall: 16, speed: 2, wind: 22 });
      air(leaf ? 3600 : 2600, 0.94, 1.03, cols, { defines: AIR, size: leaf ? 1.7 : 1.5, fall: 90, speed: 4, base: -78, wind: 55 });
    } else air(1100, 0, 0.97, [lin('#ffe08a')], { defines: { FIREFLY: '' }, size: 2.2, drift: 5 }, 3);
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
      const im = tex.userData.look || tex.image;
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

  // the campus is built in spring; its broad-leaved crowns turn to the real season here, grain by grain. In winter most
  // of a crown's grains go and the rest are its twigs.
  const cells = new Map(), at = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  for (const c of CROWNS) for (let i = Math.floor((c.x - c.rx * 1.3) / 8); i <= Math.floor((c.x + c.rx * 1.3) / 8); i++) for (let j = Math.floor((c.z - c.rx * 1.3) / 8); j <= Math.floor((c.z + c.rx * 1.3) / 8); j++) { const k = `${i},${j}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); }
  const crownAt = (x, y, z) => {
    let best = null, bd = 1.7;                           // (its leaves reach a little past its radius)
    for (const c of cells.get(at(x, z)) || []) { const d = ((x - c.x) ** 2 + (z - c.z) ** 2) / c.rx ** 2 + (y - c.y) ** 2 / c.ry ** 2; if (d < bd) { bd = d; best = c; } }
    return best && (y > best.y + best.ry * 0.15 ? best.top : best.k);
  };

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
        if (TURN && m.userData.depthMat) {
          const k3 = o.userData.turn ? o.userData.turn[k] : !o.isInstancedMesh && uvA.getX(a) < 0.334 && uvA.getX(b) < 0.334 && uvA.getX(c) < 0.334 ? crownAt(x, y, z) : null;   // (leaves, not needles)
          if (k3) { if (LOOK === 'winter' && R() > 0.3) continue; col.r *= k3[0]; col.g *= k3[1]; col.b *= k3[2]; }
        }
        if (LOOK === 'winter' && m.userData.snow && nrA) {   // the same snow as the solid campus, grain by grain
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


// ── The home page's island once you're in it (Ethan 2026-12-13: no particles once you're in): a solid one on layer 0
// (its water is water.js). Its rock is SHAPE, not a picture of rock (Ethan 2026-12-24: the old painted cracks looked
// like a sticker): the same upside-down mountain as the particles, carved into cliffs and ledges, split by gullies,
// with boulders in the ledges, foliage and vines over the rim. The stone's colour is worked out from where it is in
// the world (beds of sandstone, damp streaks, dark in the hollows, green on top), so nothing is stretched or tiled.

// value noise in 3D, 0–1
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function n3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}
const sm = (a, b, t) => THREE.MathUtils.smoothstep(t, a, b);

function rockMat() {
  const m = unclipped(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, side: THREE.DoubleSide }), { detail: false });
  const [rkC, rkN] = photo('rock');                  // (photographed rock face, Poly Haven, over the drawn beds)
  const prev = m.onBeforeCompile, moss = new THREE.Color(SEASONAL.lip); onSeason(() => moss.set(SEASONAL.lip));
  m.onBeforeCompile = (s, r) => {
    prev(s, r);
    s.uniforms.uMoss = { value: moss }; s.uniforms.uRockDay = DAY; s.uniforms.uPhoto = PHOTO; s.uniforms.tRkC = rkC; s.uniforms.tRkN = rkN;
    // (the hollow-ness of each spot comes in as the vertex colour: r = how sheltered, g = its own shade)
    const fns = PHOTO_FNS + `uniform vec3 uMoss; uniform float uRockDay; uniform sampler2D tRkC, tRkN; float gRk = 0.0;
vec3 rkW(vec3 an) { vec3 w = pow(an, vec3(5.0)); return w / (w.x + w.y + w.z); }
vec3 rkC(vec3 p, vec3 w) { return phRatio(tRkC, p.zy) * w.x + phRatio(tRkC, p.xz) * w.y + phRatio(tRkC, p.xy) * w.z; }
vec3 rkS(vec3 p, vec3 w) { vec2 a = phSlope(tRkN, p.zy) * w.x, b = phSlope(tRkN, p.xz) * w.y, c = phSlope(tRkN, p.xy) * w.z; return vec3(b.x + c.x, a.y + c.y, a.x + b.y); }
float tri3(vec3 p, vec3 an) { return (texture2D(tPaint, p.xz).r * an.y + texture2D(tPaint, p.xy).r * an.z + texture2D(tPaint, p.zy).r * an.x) / (an.x + an.y + an.z); }
float rockH(vec3 p, vec3 an) { return tri3(p * vec3(0.05, 0.11, 0.05), an) * 1.5 + tri3(p * vec3(0.17, 0.4, 0.17) + 3.1, an) * 0.7; }
`;
    s.fragmentShader = s.fragmentShader.replace('void main() {', fns + 'void main() {').replace('#include <alphamap_fragment>', `{
    vec3 p = vPaintPos, nn = normalize(vPaintNrm), an = abs(nn) + 1e-3;
    float big = tri3(p * 0.011, an), mid = tri3(p * 0.04 + 0.4, an), fine = tri3(p * 0.16, an);
    // beds of stone: their edges wander, and no two neighbours are quite the same
    float y = p.y + (big - 0.5) * 16.0 + (mid - 0.5) * 3.0, b = y / 5.2, i0 = floor(b), t = fract(b);
    float s0 = fract(sin(i0 * 12.9898) * 43758.5453), s1 = fract(sin((i0 + 1.0) * 12.9898) * 43758.5453);
    float bed = mix(s0, s1, smoothstep(0.7, 1.0, t));
    vec3 c = mix(vec3(0.40, 0.23, 0.14), vec3(0.74, 0.50, 0.30), bed);
    c = mix(c, vec3(0.62, 0.33, 0.19), smoothstep(0.62, 0.9, s0 * 0.6 + big * 0.5) * 0.6);          // a rusty bed here and there
    c *= 0.72 + 0.62 * fine * (0.55 + mid);                                                       // grain
    c *= 1.0 - 0.16 * smoothstep(0.86, 0.97, t) * (1.0 - smoothstep(0.97, 1.0, t)) * step(0.4, mid + fine * 0.4);   // a seam between beds, broken
    float wall = 1.0 - smoothstep(0.35, 0.8, abs(nn.y));
    float streak = texture2D(tPaint, vec2((p.x + p.z) * 0.045, p.y * 0.006)).r;
    c *= 1.0 - 0.3 * wall * smoothstep(0.52, 0.7, streak);                                          // water stains down the cliffs
    c *= mix(1.12, 0.3, smoothstep(0.18, 0.85, vColor.r)) * (0.86 + 0.28 * vColor.g);               // hollows dark, edges light
    c *= mix(vec3(1.0), vec3(0.66, 0.62, 0.74), smoothstep(-10.0, -150.0, p.y));                    // cooler and deeper toward the tip
    float green = smoothstep(0.42, 0.72, nn.y + (mid - 0.5) * 0.9) + smoothstep(-13.0, -4.0, p.y + (big - 0.5) * 14.0) * smoothstep(0.5, 0.62, mid) * 0.75;
    gRk = uPhoto * (1.0 - clamp(green, 0.0, 1.0));
    { vec3 w = rkW(an); c *= mix(vec3(1.0), clamp(rkC(p / 9.0, w) * mix(vec3(1.0), rkC(p.zyx / 41.0, w), 0.6), 0.3, 2.0), gRk); }
    c = mix(c, uMoss * (0.62 + 0.7 * fine), clamp(green, 0.0, 1.0));
    diffuseColor.rgb = c;
  }
  #include <alphamap_fragment>`)
      // chips and pits in the light, finer than the shape itself
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 an = abs(normalize(vPaintNrm)) + 1e-3, vp = -vViewPosition, dx = dFdx(vp), dy = dFdy(vp);
    float px = length(fwidth(vPaintPos)), h0 = rockH(vPaintPos, an);
    float hx = dFdx(h0), hy = dFdy(h0), k = 1.5 * (1.0 - smoothstep(0.4, 2.5, px));
    vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
    normal = normalize(mix(normal, normalize(cross(dx, dy)) * sign(dot(cross(dx, dy), normal)), 0.45));   // broken faces, not draped cloth
    normal = normalize(abs(det) * normal - k * sign(det) * (hx * r1 + hy * r2));
    { vec3 w = rkW(an); normal = normalize(normal - mat3(viewMatrix) * (rkS(vPaintPos / 9.0, w) + rkS(vPaintPos.zyx / 41.0, w).zyx * 0.8) * 0.9 * gRk * faceDirection); }
  }`)
      // the underside never sees the sun: light bounced off the clouds keeps it warm and readable
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.10, 0.11, 0.2), vec3(0.34, 0.26, 0.25) * (0.75 + 0.45 * clamp(-normalize(vPaintNrm).y, 0.0, 1.0)), uRockDay);`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => 'rock2|' + key();
  return m;
}

export function buildSolidIsland(root, M) {
  // (in its own group, which the home page's particles skip: they have their own body)
  const scene = new THREE.Group(); scene.userData.noHero = true; root.add(scene);
  const below = new THREE.Group(); scene.add(below);       // what you can only see from outside or underneath
  const R = rng(2026), N = ISLAND.length, cx = ISLAND_C.x, cz = ISLAND_C.z;
  const stone = rockMat();
  // (the campus's leaves are cut off at the rim; these hang over it)
  const leaves = unclipped(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: M.foliage.map, alphaTest: 0.5, side: THREE.DoubleSide }), { ink: 'soft' });
  const leavesDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: M.foliage.map, alphaTest: 0.5, side: THREE.DoubleSide });
  leavesDepth.defines = { NO_ISLAND_CLIP: '', SPOUT_CUT: '' };
  const at = ([x, z], y, out) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + (dx / l) * out, y, z + (dz / l) * out]; };
  // the rim at any angle, as evenly as the outline's points
  const rim = (f) => { const q = ((f % 1) + 1) % 1 * N, i = Math.floor(q), t = q - i, [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N]; return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]; };
  const nearCreek = (x, z) => SPOUTS.reduce((m, e) => Math.min(m, Math.hypot(x - e.x, z - e.z)), 1e9);

  // a closed surface from rings of points (each ring A long), in slices so what's out of sight is skipped
  const skin = (rings, A, col, mat, slices, parent) => {
    const K = rings.length, P = new Float32Array(K * (A + 1) * 3), C = new Float32Array(K * (A + 1) * 3), id = (r, i) => r * (A + 1) + i;
    for (let r = 0; r < K; r++) for (let i = 0; i <= A; i++) { P.set(rings[r][i % A], id(r, i) * 3); C.set(col(r, i % A, rings[r][i % A]), id(r, i) * 3); }
    const idx = [];
    for (let r = 0; r < K - 1; r++) for (let i = 0; i < A; i++) { const a = id(r, i), b = id(r, i + 1), c = id(r + 1, i), d = id(r + 1, i + 1); (i + r) % 2 ? idx.push(a, b, d, a, d, c) : idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    // the seam where the ring closes: one normal for both ends
    const n = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let r = 0; r < K; r++) { v.fromBufferAttribute(n, id(r, 0)).add(w.fromBufferAttribute(n, id(r, A))).normalize(); n.setXYZ(id(r, 0), v.x, v.y, v.z); n.setXYZ(id(r, A), v.x, v.y, v.z); }
    for (let q = 0; q < slices; q++) {
      const i0 = Math.floor((q * A) / slices), i1 = Math.floor(((q + 1) * A) / slices), sub = [];
      for (let r = 0; r < K - 1; r++) for (let i = i0; i < i1; i++) sub.push(...idx.slice((r * A + i) * 6, (r * A + i) * 6 + 6));
      const sg = new THREE.BufferGeometry();
      for (const k of ['position', 'color', 'normal']) sg.setAttribute(k, g.attributes[k]);
      sg.setIndex(sub);
      const box = new THREE.Box3(), e = new THREE.Vector3(); for (const k of sub) box.expandByPoint(e.fromArray(P, k * 3));
      sg.boundingBox = box; sg.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(sg, mat); m.receiveShadow = true; parent.add(m);
    }
  };

  // ── the turf: a thick mat of grass that rolls over the edge and hangs in uneven tongues ──
  const TA = 720;
  const hang = Array.from({ length: TA }, (_, i) => { const [x, z] = rim(i / TA); return 1.6 + 2.6 * n3(x * 0.07, 3, z * 0.07) + 2.2 * Math.pow(n3(x * 0.3, 9, z * 0.3), 2); });
  const turf = [[0, 0], [0.02, 0.9], [0.14, 1.75], [0.4, 2.25], [0.72, 2.2], [1, 1.5], [1.02, 0.2], [0.9, -1.2]].map(([d, o], r) =>
    Array.from({ length: TA }, (_, i) => { const p = rim(i / TA), k = 0.75 + 0.6 * n3(p[0] * 0.16, r * 0.5, p[1] * 0.16); return at(p, -hang[i] * d - (r ? 0.02 : 0), o * (r ? k : 1)); }));
  const turfMat = unclipped(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON, side: THREE.DoubleSide }), {});
  turfMat.color.set(SEASONAL.lip); onSeason(() => turfMat.color.set(SEASONAL.lip));
  skin(turf, TA, (r, i, [x, , z]) => { const k = [1, 1.02, 1, 0.92, 0.8, 0.62, 0.45, 0.35][r] * (0.86 + 0.28 * n3(x * 0.4, r, z * 0.4)); return [k, k, k]; }, turfMat, 12, scene);

  // ── the rock ──
  // From just under the turf down to the tip. The mountain's height is cut into beds: in each the rock falls away as
  // a cliff, then runs in as a ledge's underside; gullies split it from top to bottom, deeper lower down.
  const A = 460, F = [];
  for (let f = 1; f > 0.004;) { F.push(f); f -= f > 0.9 ? 0.0085 : f > 0.5 ? 0.0115 : 0.0125; } F.push(0);
  const raw = [Array.from({ length: A }, (_, i) => at(rim(i / A), -1.0, -0.6))];
  for (const f of F) raw.push(Array.from({ length: A }, (_, i) => {
    const a = (i / A) * Math.PI * 2, [x, z] = rim(i / A), X = (x - cx) * f, Z = (z - cz) * f;
    const gully = Math.pow(1 - Math.abs(2 * n3(Math.cos(a) * 9 + 20, f * 1.4, Math.sin(a) * 9 + 20) - 1), 5);
    let d = underDepth(a, f) + (n3(X * 0.02 + 40, 1, Z * 0.02 + 40) - 0.5) * 22 * sm(1, 0.85, f);
    const H = 9 + 9 * n3(X * 0.008 + 9, 5, Z * 0.008 + 9), q = d / H + n3(X * 0.035, 7, Z * 0.035) * 0.7, w = Math.floor(q), t = q - w;
    d = (w + 0.12 * t + 0.88 * sm(0.62, 0.95, t) - n3(X * 0.035, 7, Z * 0.035) * 0.7) * H;
    d -= gully * (5 + 12 * (1 - f)) * sm(0, 0.12, f);
    d += (n3(X * 0.11, 2, Z * 0.11) - 0.5) * 7 + (n3(X * 0.3, 4, Z * 0.3) - 0.5) * 2.6;                  // knobs and chips
    const o = (n3(x * 0.05, f * 9, z * 0.05) - 0.5) * 7 + (n3(X * 0.2 + 7, f * 30, Z * 0.2) - 0.5) * 2.2 - 0.5;
    const [px, , pz] = at([cx + X, cz + Z], 0, o * Math.min(1, f * 4) * (f > 0.995 ? 0.25 : 1));
    return [px, Math.min(-4.2, -3 - Math.max(1, d) - (1 - f) * 2), pz];
  }));
  // how sheltered each spot is: how much further down the rock round it hangs
  const hollow = raw.map((ring, r) => ring.map((p, i) => {
    let s = 0, n = 0;
    for (const [dr, di] of [[-2, 0], [2, 0], [0, 2], [0, -2], [-4, 2], [4, -2], [2, 4], [-2, -4]]) { const q = raw[r + dr]?.[(i + di + A) % A]; if (q) { s += p[1] - q[1]; n++; } }
    return THREE.MathUtils.clamp((s / Math.max(1, n)) / 6 + 0.25, 0, 1);
  }));
  skin(raw, A, (r, i, [x, y, z]) => [r ? hollow[r][i] : 0.8, n3(x * 0.25, y * 0.25, z * 0.25), 0], stone, 10, below);

  // ── boulders lodged in the rock, and rocks floating beside it ──
  const rock = (seed, det, squash = 1) => {
    const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, c = new Float32Array(p.count * 3), n = new Float32Array(p.count * 3);
    const shape = (v) => {   // cut by a few planes, like broken stone, then roughened
      let k = 1.15;
      for (let j = 0; j < 9; j++) { const u = 1 - (2 * (j + 0.5)) / 9, q = Math.sqrt(1 - u * u), a = j * 2.4 + seed; const dd = v.x * Math.cos(a) * q + v.y * u + v.z * Math.sin(a) * q; if (dd > 0.05) k = Math.min(k, (0.7 + 0.28 * h3(j, seed, 3)) / dd); }
      k *= 0.93 + 0.14 * n3(v.x * 4 + seed * 9, v.y * 4 + 5, v.z * 4 + 5);
      const o = v.clone().multiplyScalar(k);
      if (squash !== 1) o.y = o.y > 0 ? Math.min(0.28, o.y * 0.5) + 0.03 * n3(o.x * 5, 1, o.z * 5) : o.y * squash * (1 + 0.5 * n3(o.x * 3 + seed, 2, o.z * 3));
      return o;
    };
    const v = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), e = 0.02;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      t1.set(-v.z, 0, v.x); if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0); t1.normalize(); t2.crossVectors(v, t1);
      const o = shape(v), ax = shape(v.clone().addScaledVector(t1, e).normalize()).sub(o), bx = shape(v.clone().addScaledVector(t2, e).normalize()).sub(o);
      const nn = ax.cross(bx).normalize(); if (nn.dot(v) < 0) nn.negate();
      p.setXYZ(i, o.x, o.y, o.z); n.set([nn.x, nn.y, nn.z], i * 3); c.set([0.25 + 0.3 * sm(0.2, -0.8, v.y), n3(o.x * 3, o.y * 3, o.z * 3), 0], i * 3);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const green = [];                                      // [mesh, each one's place in the season's colours, 1: gone in winter]
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), V = (a) => new THREE.Vector3(...a);
  for (let k = 0; k < 4; k++) {
    const n = 60, im = new THREE.InstancedMesh(rock(k + 1, 2), stone, n);
    for (let j = 0; j < n; j++) {
      const r = 2 + Math.floor(Math.pow(R(), 1.5) * (raw.length * 0.72)), p = raw[r][Math.floor(R() * A)], s = (2 + R() * R() * 7) * (0.7 + 0.5 * Math.min(1, -p[1] / 60));
      mm.compose(new THREE.Vector3(p[0], p[1] + s * 0.25, p[2]), q.setFromEuler(e3.set(R() * 0.6, R() * 6, R() * 0.6)), new THREE.Vector3(s, s * (0.8 + R() * 0.7), s));
      im.setMatrixAt(j, mm);
    }
    im.computeBoundingSphere(); im.receiveShadow = true; below.add(im);
  }
  for (let n = 0; n < 9; n++) {
    const [x, z] = rim(R()), out = 34 + R() * 95, s = 6 + R() * 11, [px, , pz] = at([x, z], 0, out), py = 6 - R() * 48;
    const b = new THREE.Mesh(rock(n + 11, 4, 1.7), stone);
    b.scale.setScalar(s); b.position.set(px, py, pz); b.rotation.y = R() * 6; b.castShadow = true;
    scene.add(b);
    const c = new THREE.InstancedMesh(crown(), leaves, 4); c.customDepthMaterial = leavesDepth;
    for (let j = 0; j < 4; j++) { const a = R() * 6.283, d = s * 0.5 * Math.sqrt(R()), k = s * (0.12 + R() * 0.13); mm.compose(new THREE.Vector3(px + Math.cos(a) * d, py + s * 0.27 + k * 0.4, pz + Math.sin(a) * d), q.setFromEuler(e3.set(0, a, 0)), new THREE.Vector3(k, k * 0.8, k)); c.setMatrixAt(j, mm); c.setColorAt(j, SEASONAL.bushes[j % 4]); }
    green.push([c, [0, 1, 2, 3].map((j) => j / 4 + 0.1), 0]);
    c.computeBoundingSphere(); c.castShadow = true; scene.add(c);
  }

  // ── greenery over the edge: leafy bushes tucked under the turf, and vines hanging down the first cliff ──
  function crown() { return crown.g ??= crownGeometry(rng(9)); }
  const put = (geo, mat, n, place, vines = 0) => {
    const parts = 10, lists = Array.from({ length: parts }, () => []);
    for (let j = 0; j < n; j++) { const f = R(), [x, z] = rim(f), g = place([x, z]); if (nearCreek(x, z) > 20) lists[Math.floor(f * parts)].push([g, R()]); }
    for (const L of lists) {
      if (!L.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, L.length); if (mat === leaves) im.customDepthMaterial = leavesDepth;
      L.forEach(([g, u], j) => { im.setMatrixAt(j, g); im.setColorAt(j, SEASONAL.bushes[Math.floor(u * 4)]); });
      green.push([im, L.map((l) => l[1]), vines]);
      im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; scene.add(im);
    }
  };
  put(crown(), leaves, 330, (p) => { const s = 0.9 + R() * R() * 2.4; return new THREE.Matrix4().compose(V(at(p, -1.2 - R() * 5, 0.9 + R() * 1.2)), q.setFromEuler(e3.set(R() - 0.5, R() * 6, R() - 0.5)), new THREE.Vector3(s, s * 0.85, s)); });
  {
    const W = new World({ chunk: 1e5 }), r = rng(5);
    for (let k = 0; k < 11; k++) cards(W, Math.sin(k * 0.9) * 0.12, -k / 10, Math.cos(k * 1.3) * 0.1, 0.2 * (1 - k * 0.05), 0.07, 0.2 * (1 - k * 0.05), new THREE.Color(1, 1, 1), r, 4, 0.26, { variant: k % 2 });
    const b = [...W.buckets.values()][0], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    put(g, leaves, 170, (p) => { const L = 5 + R() * R() * 16, w = 2.4 + R() * 2; return new THREE.Matrix4().compose(V(at(p, -2.2 - R() * 1.5, 1.1 + R() * 0.9)), q.setFromEuler(e3.set(0, R() * 6, 0)), new THREE.Vector3(w, L, w)); }, 1);
  }
  let snowy = null, lump = null;                         // in winter the bushes are lumps of snow
  const turn = () => {
    if (WINTER && !lump) { lump = rock(77, 2); snowy = unclipped(new THREE.MeshToonMaterial({ gradientMap: TOON }), {}); }
    for (const [im, us, vine] of green) {
      us.forEach((u, j) => im.setColorAt(j, SEASONAL.bushes[Math.floor(u * 4)])); im.instanceColor.needsUpdate = true;
      if (vine) { im.visible = !WINTER; continue; }
      im.geometry = WINTER ? lump : crown(); im.material = WINTER ? snowy : leaves; im.customDepthMaterial = WINTER ? undefined : leavesDepth;
    }
  };
  onSeason(turn); if (WINTER) turn();
  return { update() {}, under(on) { below.visible = on; } };
}
