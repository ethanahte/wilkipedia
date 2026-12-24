// The creek, its waterfalls and the pool as real water (Ethan 2026-12-24: they looked like a pasted-on
// picture), and the ground under and round them, so you can go in (Ethan: "go anywhere you want").
//
//   channel()   the creek's cross-section at a point: how far from its middle, how deep
//   ground      0 on land, the channel, the culvert's tunnel, the pool's basin, nothing past the rim
//   creek       see-through water over the real concrete bed: ripples carried by the current, the sky and the
//               banks reflected in it, froth at the edges, faster and whiter toward the fall, rings round you
//   falls       at each end the channel runs out past the rim as a concrete spout and the same water tips over:
//               three sheets that fall as fast as real water does and tear into strands, then spray
//   pool        a basin with lane lines under clear water
//
// Every shader writes zero (alpha 0) to the normal/depth target, so water is never inked.

import * as THREE from 'three';
import { CREEK, creekAt, ISLAND, FIELDS } from './layout.js';
import { distToLine, inPoly } from './geo.js';
import { gbuffer, TOON, DAY, PIXEL } from './toon.js';
import { setBase, setWater } from './collide.js';
import { SPOUTS } from './spouts.js';
import { PT } from './island.js';

const DEEP = 0.45;                                  // the creek's depth over its bed (metres)
const POOL = { y: -0.1, floor: -1.8 };
const [c0, c1] = CREEK.culvert;
const [[px0, pz0], , [px1, pz1]] = FIELDS.pool.water;
const inPool = (x, z) => x > px0 && x < px1 && z > pz0 && z < pz1;

const spoutAt = (x, z) => SPOUTS.find((s) => {
  const u = (x - s.x) * s.dx + (z - s.z) * s.dz, v = -(x - s.x) * s.dz + (z - s.z) * s.dx;
  return u > -1 && u < s.far && Math.abs(v) < s.C.top;
});
export const onLand = (x, z) => inPoly(x, z, ISLAND) || !!spoutAt(x, z);

// { d: metres from the creek's middle, top, bottom, depth }, or null when you're nowhere near it
export function channel(x, z) {
  if (Math.abs(x - CREEK.x) > 60) return null;
  const d = distToLine(x, z, CREEK.pts), C = creekAt(z);
  return d < C.top ? { d, ...C } : null;
}
const tunnel = (z) => { const k = (z - c0) / (c1 - c0); return { half: CREEK.bottom + (CREEK.south.bottom - CREEK.bottom) * k, floor: -CREEK.depth + (CREEK.depth - CREEK.south.depth) * k }; };
const TUNNEL_TOP = -0.5;
export const inTunnel = (x, z, y) => z > c0 && z < c1 && y < -1.2 && Math.abs(x - CREEK.x) < 3;

setBase((x, z, y) => {
  if (!onLand(x, z)) return -1000;
  if (inPool(x, z)) return POOL.floor;
  const c = channel(x, z);
  if (!c) return 0;
  if (z > c0 && z < c1) {
    if (y > -1.2) return 0;                                   // on the ground over the culvert
    const t = tunnel(z); return c.d < t.half - 0.25 ? t.floor : 0;
  }
  return c.d < c.bottom ? -c.depth : -c.depth * (c.top - c.d) / (c.top - c.bottom);
});
setWater((x, z, y) => {
  if (inPool(x, z)) return POOL.y;
  if (!onLand(x, z)) return null;
  const c = channel(x, z); if (!c) return null;
  if (z > c0 && z < c1) return y < -1.2 ? tunnel(z).floor + DEEP : null;
  return c.d < c.bottom + DEEP * (c.top - c.bottom) / c.depth ? -c.depth + DEEP : null;
});

// ── a tiling noise: height, its two slopes, and a second, finer noise ──
function noiseTex() {
  const N = 256, h = new Float32Array(N * N), h2 = new Float32Array(N * N);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const add = (out, cells, amp) => {
    const g = Array.from({ length: cells * cells }, r), sm = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells, i = Math.floor(fx), j = Math.floor(fy), u = sm(fx - i), v = sm(fy - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      out[y * N + x] += amp * ((g[j * cells + i] * (1 - u) + g[j * cells + i1] * u) * (1 - v) + (g[j1 * cells + i] * (1 - u) + g[j1 * cells + i1] * u) * v);
    }
  };
  add(h, 8, 0.5); add(h, 16, 0.27); add(h, 32, 0.15); add(h, 64, 0.08);
  add(h2, 24, 0.5); add(h2, 48, 0.3); add(h2, 96, 0.2);
  const d = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, c = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    d[k] = c(at(x, y)); d[k + 1] = c(0.5 + (at(x + 1, y) - at(x - 1, y)) * 6); d[k + 2] = c(0.5 + (at(x, y + 1) - at(x, y - 1)) * 6); d[k + 3] = c(h2[y * N + x]);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const U = {
  uT: { value: 0 }, uN: { value: null }, uDay: DAY, uPixel: PIXEL, uSun: { value: new THREE.Vector3(0, 1, 0) },
  uFog: { value: new THREE.Color() }, uFogD: { value: 0 }, uMe: { value: new THREE.Vector4() }, uScale: PT.uScale,
};
const HEAD = `layout(location = 1) out highp vec4 gNormalDepth;
uniform float uT, uDay, uPixel, uFogD; uniform sampler2D uN; uniform vec3 uSun, uFog; uniform vec4 uMe;
varying vec3 vW;
vec3 lightK(){ return mix(vec3(0.075, 0.1, 0.18), vec3(1.0, 0.95, 0.9), uDay); }
void finish(vec3 c, float a){
  float d = distance(cameraPosition, vW), f = 1.0 - exp(-d * d * uFogD * uFogD);
  gl_FragColor = vec4(mix(c, uFog, f), clamp(a, 0.0, 1.0)); gNormalDepth = vec4(0.0);
}
`;
const mat = (vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({
  uniforms: U, vertexShader, fragmentShader: HEAD + fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...extra });

// ── still or flowing water, seen from above (POOL: no current) ──
const surfaceMat = (pool) => mat(`attribute vec4 flow; attribute vec4 dir;
varying vec3 vW; varying vec4 vF; varying vec4 vD;
void main(){ vF = flow; vD = dir; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, `
varying vec4 vF;   // metres downstream, metres across, half its width, metres to the lip
varying vec4 vD;   // the way it flows (x, z), the banks' height over it, how dark it is (the culvert)
void main(){
  float s = vF.x, a = vF.y, lip = vF.w;
  vec2 D = normalize(vD.xy), X = vec2(-D.y, D.x);
  if (uPixel > 0.5) { s = floor(s * 8.0) / 8.0; a = floor(a * 8.0) / 8.0; }
  float far = distance(cameraPosition, vW), calm = 1.0 / (1.0 + far * 0.02);
  float rush = ${pool ? '0.0' : 'exp(-max(lip, 0.0) / 7.0)'};
  // the current: two layers of ripples at their own speeds, stretched along it, and a slower swell
  float sp = ${pool ? '0.0' : '1.0'};
  vec4 n1 = texture2D(uN, vec2(a * 0.23 + ${pool ? 'uT * 0.021' : '0.0'}, s * 0.11 - uT * ${pool ? '0.017' : '0.135'}));
  vec4 n2 = texture2D(uN, vec2(a * 0.41 + 0.37 - ${pool ? 'uT * 0.03' : '0.0'}, s * 0.21 - uT * ${pool ? '-0.022' : '0.19'} + n1.r * 0.12));
  vec4 n3 = texture2D(uN, vec2(a * 0.06 + uT * 0.006, s * 0.045 - uT * ${pool ? '0.004' : '0.03'}));
  vec2 sl = (n1.yz - 0.5) * 0.9 + (n2.yz - 0.5) * 0.8 + (n3.yz - 0.5) * 0.7;      // slopes: across, along
  vec4 n4 = texture2D(uN, vec2(a * 1.3 + n1.g * 0.1, s * 0.75 - uT * ${pool ? '0.03' : '0.8'}));                // fine ripples, close to
  sl += (n4.yz - 0.5) * 0.7 * smoothstep(16.0, 3.0, far);
  sl *= mix(0.42, 0.75, rush) * (0.45 + 0.55 * calm);
  // rings round you as you wade
  float md = distance(vW.xz, uMe.xz), ring = sin(md * 8.0 - uT * 9.0) * exp(-md * 0.9) * uMe.w * smoothstep(0.1, 0.5, md);
  vec2 away = (vW.xz - uMe.xz) / max(md, 0.05);
  vec2 g = X * sl.x + D * sl.y + away * ring * 0.55;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vW);
  if (V.y < 0.0) N = -N;
  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  // what it mirrors: the sky, or the bank if the ray meets it first
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02;
  vec3 hor = uFog, zen = mix(vec3(0.02, 0.035, 0.09), vec3(0.42, 0.6, 0.78), uDay);
  vec3 refl = mix(hor, zen, smoothstep(0.0, 0.75, R.y));
  float across = dot(R.xz, X), bankH = vD.z, slope = ${pool ? '0.0' : '1.75'};
  float room = vF.z + bankH * slope - a * sign(across);
  float hits = 1.0 - smoothstep(bankH * 0.6, bankH * 1.5, R.y / max(abs(across), 0.02) * room);
  hits *= smoothstep(0.03, 0.3, abs(across));
  refl = mix(refl, mix(vec3(0.33, 0.33, 0.27), vec3(0.2, 0.26, 0.12), n3.r) * lightK(), hits * ${pool ? '0.0' : '0.85'});
  // its own colour: clear and green-brown over the bed, more of it where you look along it
  vec3 body = ${pool ? 'vec3(0.03, 0.42, 0.55)' : 'mix(vec3(0.015, 0.2, 0.2), vec3(0.05, 0.3, 0.26), n3.r)'} * lightK();
  vec3 col = mix(body, refl, clamp(F * 1.15, 0.0, 1.0));
  float alpha = mix(${pool ? '0.42' : '0.5'}, 0.98, F);
  ${pool ? `// light through the ripples, wandering over the floor
  float w1 = texture2D(uN, vW.xz * 0.16 + uT * 0.02).a, w2 = texture2D(uN, vW.zx * 0.19 - uT * 0.017).a;
  float web = smoothstep(0.06, 0.0, abs(w1 - w2)) * (1.0 - F); col += vec3(0.5, 0.7, 0.7) * web * 0.5 * uDay; alpha += web * 0.16 * uDay;` : ''}
  // froth: along the edges, in strings down the current, thick where it speeds up to go over
  float edge = vF.z - abs(a), fr = n2.a * 0.6 + n1.a * 0.4;
  float foam = ${pool ? '0.0' : `smoothstep(0.34 + n3.r * 0.3, 0.0, edge) * smoothstep(0.4, 0.62, fr + 0.06)
    + smoothstep(0.62, 0.74, texture2D(uN, vec2(a * 0.5 + n3.r * 0.6, s * 0.06 - uT * 0.075)).r) * smoothstep(0.42, 0.6, n2.a) * 0.5
    + rush * smoothstep(0.62 - rush * 0.3, 0.8 - rush * 0.25, texture2D(uN, vec2(a * 0.35, s * 0.05 - uT * 0.11)).r * 0.65 + fr * 0.42)`};
  foam += smoothstep(0.35, 0.9, ring) * 0.7 + smoothstep(0.55, 0.2, md) * uMe.w * smoothstep(0.4, 0.6, fr) * 0.8;
  foam = clamp(foam, 0.0, 1.0);
  col = mix(col, vec3(0.93, 0.97, 0.95) * lightK(), foam * 0.85); alpha = mix(alpha, 0.95, foam);
  // the sun on the ripples
  float gl = pow(max(dot(R, uSun), 0.0), 220.0) * (1.0 - vD.w);
  col += mix(vec3(0.25, 0.32, 0.5), vec3(1.6, 1.35, 1.0), uDay) * gl * (1.0 - foam);
  col *= 1.0 - vD.w * 0.88;
  finish(col, max(alpha, vD.w * 0.8));
}`);

// ── the falls: k = metres across (-half..half), when it left the lip, which sheet ──
const G = 9.8, T_END = 5.6;
const drop = (t) => (t < 2.6 ? 0.5 * G * t * t : 0.5 * G * 2.6 * 2.6 + G * 2.6 * (t - 2.6));     // (the air holds it back after a while)
const fallMat = (solid) => mat(`attribute vec4 k; attribute vec4 dir; uniform float uT;
varying vec3 vW; varying vec4 vK; varying float vHalf;
void main(){
  vK = k; vHalf = dir.w; vec3 p = position;
  float t = k.y;                                             // it sways and billows more the longer it has fallen
  float w = sin(k.x * 1.3 + t * 5.0 - uT * 5.0 + k.z * 2.0) * 0.12 + sin(k.x * 0.6 - t * 3.1 + uT * 3.1) * 0.22;
  p.xz += dir.xy * w * t; p.xz += vec2(-dir.y, dir.x) * sin(t * 2.3 - uT * 2.3 + k.z * 3.0) * 0.12 * t * t;
  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, `
varying vec4 vK; varying float vHalf;
void main(){
  float a = vK.x, t = vK.y, L = vK.z, fall = clamp(t / ${T_END.toFixed(1)}, 0.0, 1.0);
  if (uPixel > 0.5) { a = floor(a * 6.0) / 6.0; t = floor(t * 14.0) / 14.0; }
  // the pattern is carried by the water: a point on it is where it left the lip, and when
  float born = t - uT;
  vec4 A = texture2D(uN, vec2(a * 0.11 + L * 0.37, born * 0.23)), B = texture2D(uN, vec2(a * 0.31 + L * 0.61 + A.r * 0.05, born * 0.55));
  float strand = texture2D(uN, vec2(a * 0.45 + A.g * 0.1 + L * 0.2, born * 0.1 + t * 0.05)).r;
  float body = A.r * 0.4 + strand * 0.45 + B.a * 0.25;
  float edge = abs(vK.w);
  // whole at the lip, torn into strands as it falls, gone to spray at the bottom
  float need = mix(-0.15 + L * 0.42, 0.5 + L * 0.08, smoothstep(0.0, 0.55, fall)) + smoothstep(0.55, 1.0, fall) * 0.34 + pow(edge, 5.0) * 0.32;
  float cover = smoothstep(need, need + 0.13, body);
  if (cover < ${solid ? '0.5' : '0.02'}) discard;
  float white = clamp(smoothstep(0.36, 0.7, B.a * 0.5 + strand * 0.55 + fall * 0.35) + L * 0.25 + smoothstep(0.0, 0.5, t) * 0.2, 0.0, 1.0);
  vec3 col = mix(vec3(0.16, 0.42, 0.42), vec3(0.95, 0.98, 0.98), white);
  col = mix(col, vec3(0.55, 0.74, 0.8), smoothstep(0.55, 0.35, strand) * 0.55);           // blue in its folds
  col *= lightK() * (0.86 + 0.28 * A.r);
  finish(col, ${solid ? '1.0' : 'cover * mix(0.96, 0.6, fall) * (1.0 - smoothstep(0.86, 1.0, fall))'});
  ${solid ? 'gNormalDepth = vec4(0.5, 0.5, 1.0, 4000.0);   // (like a cloud: whatever is behind it draws no outline through it)' : ''}
}`, solid ? { transparent: false, depthWrite: true } : {});
const sprayMat = () => mat(`attribute vec4 k; attribute vec4 dir; uniform float uT, uScale;
varying vec3 vW; varying float vA;
void main(){
  float life = fract(k.x + uT / ${(T_END * 1.15).toFixed(2)}), t = life * ${(T_END * 1.15).toFixed(2)};
  float d = t < 2.2 ? 4.4 * t * t : 21.3 + 19.4 * (t - 2.2);
  vec2 X = vec2(-dir.y, dir.x);
  vec3 p = position; p.y -= d;
  p.xz += dir.xy * (0.2 + 2.9 * t + k.z * (0.3 + t * 0.9)) + X * k.y * (dir.w * (1.0 + t * 0.12) + t * 0.5) + X * sin(uT * 0.7 + k.w * 20.0) * t * 0.25;
  vW = p; vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = mix(0.25, 4.6, life) * (0.6 + k.w);
  gl_PointSize = min(size * uScale / max(-mv.z, 0.5), 260.0);
  vA = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life)) * mix(0.3, 0.12, smoothstep(0.0, 0.4, life));
}`, `
varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.05, 0.5, length(q)); finish(vec3(0.95, 0.98, 1.0) * lightK(), vA * r); }`);

// A strip mesh from rows of points; attrs: name → rows of values, one per point.
function grid(rows, attrs) {
  const g = new THREE.BufferGeometry(), idx = [], n = rows[0].length;
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < n - 1; c++) { const o = r * n + c; idx.push(o, o + n, o + 1, o + 1, o + n, o + n + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(v.flat(2), 4));
  g.setIndex(idx);
  return g;
}

export function buildWater(root) {
  const scene = new THREE.Group(); scene.userData.noHero = true; root.add(scene);
  U.uN.value = noiseTex();
  const put = (g, m, order) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; scene.add(o); return o; };
  const surf = surfaceMat(false), sheets = [fallMat(true), fallMat(false)], spray = sprayMat();
  const conc = (hex) => gbuffer(Object.assign(new THREE.MeshToonMaterial({ color: hex, gradientMap: TOON, side: THREE.DoubleSide }), { defines: { NO_ISLAND_CLIP: '' } }), {});
  const flat = (rows, m) => {            // concrete, lit by facet
    const g = grid(rows, {}).toNonIndexed(); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; scene.add(o); return o;
  };
  const wall = conc('#c9c5bb'), dark = conc('#474946');
  let R = 5; const rnd = () => ((R = (R * 16807) % 2147483647) / 2147483647);

  for (const S of SPOUTS) {
    const { C, dx, dz, far } = S, slope = (C.top - C.bottom) / C.depth, X = [-dz, dx];
    const mid = (c0 + c1) / 2, wy = -C.depth + DEEP, half = C.bottom + DEEP * slope;
    // the middle line from inside the culvert to the lip, a point every couple of metres
    const end = [S.x + dx * far, S.z + dz * far], line = [[CREEK.x, mid]];
    for (const p of S.south ? CREEK.pts : [...CREEK.pts].reverse()) if (S.south ? p[1] > mid && p[1] < S.z : p[1] < mid && p[1] > S.z) line.push(p);
    line.push(end);
    const pts = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 2);
      for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    pts.push(end);
    let total = 0; const S_ = pts.map((p, i) => (total += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
    const rows = [], fl = [], dr = [];
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let ux = q[0] - o[0], uz = q[1] - o[1]; const l = Math.hypot(ux, uz); ux /= l; uz /= l;
      const under = p[1] > c0 && p[1] < c1, T = under ? tunnel(p[1]) : null;
      const h = under ? T.half : half, y = (under ? T.floor + DEEP : wy) - Math.max(0, 1 - (total - S_[i]) / 3) ** 2 * 0.12;
      const inside = under ? Math.min(1, Math.min(p[1] - c0, c1 - p[1]) / 6) : 0;
      const row = [], f = [], d = [];
      for (let c = 0; c <= 8; c++) {
        const a = (c / 4 - 1) * (h + 0.06);
        row.push([p[0] - uz * a, y, p[1] + ux * a]); f.push([S_[i], a, h, total - S_[i]]); d.push([ux, uz, C.depth - DEEP, inside]);
      }
      rows.push(row); fl.push(f); dr.push(d);
    });
    put(grid(rows, { flow: fl, dir: dr }), surf, 2);

    // the spout: the channel's own concrete, carried out past the rim, with a thick underside
    const at = (u, v, y) => [S.x + dx * u + X[0] * v, y, S.z + dz * u + X[1] * v];
    const lipIn = [[-C.top, 0], [-C.bottom, -C.depth], [C.bottom, -C.depth], [C.top, 0]];
    const out = [[-C.top - 0.7, 0], [-C.top - 0.7, -0.8], [-C.bottom - 0.9, -C.depth - 0.9], [C.bottom + 0.9, -C.depth - 0.9], [C.top + 0.7, -0.8], [C.top + 0.7, 0]];
    flat([lipIn.map(([v, y]) => at(-9, v, y - 0.015)), lipIn.map(([v, y]) => at(far, v, y - 0.015))], wall);
    flat([out.map(([v, y]) => at(-3, v, y)), out.map(([v, y]) => at(far, v, y))], wall);
    // its end face and the tops of its two sides
    flat([[out[1], out[1], out[2], out[3], out[4], out[4]].map(([v, y]) => at(far, v, y)), [out[0], lipIn[0], lipIn[1], lipIn[2], lipIn[3], out[5]].map(([v, y]) => at(far, v, y))], wall);
    for (const s of [-1, 1]) flat([[at(-0.5, s * C.top, 0), at(-0.5, s * (C.top + 0.7), 0)], [at(far, s * C.top, 0), at(far, s * (C.top + 0.7), 0)]], wall);

    // the water going over
    for (let L = 0; L < 3; L++) {
      const g = [], k = [], d = [], n = 44, out0 = [2.5, 2.9, 3.4][L], hw = half - L * 0.12;
      for (let r = 0; r <= n; r++) {
        const t = (r / n) ** 1.25 * T_END, y = wy - 0.12 + L * 0.03 - drop(t);
        const G1 = [], K1 = [], D1 = [];
        for (let c = 0; c <= 14; c++) {
          const e = c / 7 - 1, v = e * hw * (1 + t * 0.13), o = far + t * out0 * (1 - 0.22 * e * e) - (r ? 0 : 0.1);
          G1.push(at(o, v, y)); K1.push([e * hw, t, L, e]); D1.push([dx, dz, 0, hw]);
        }
        g.push(G1); k.push(K1); d.push(D1);
      }
      const o = put(grid(g, { k, dir: d }), sheets[L ? 1 : 0], 3 + L); o.frustumCulled = false;
    }
    const n = 1500, P = [], K = [], D = [];
    for (let i = 0; i < n; i++) { P.push(...at(far, 0, wy)); K.push(rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd()); D.push(dx, dz, 0, half); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('k', new THREE.Float32BufferAttribute(K, 4)); sg.setAttribute('dir', new THREE.Float32BufferAttribute(D, 4));
    const pts3 = new THREE.Points(sg, spray); pts3.renderOrder = 7; pts3.frustumCulled = false; scene.add(pts3);
  }

  // ── the culvert: a plain concrete tunnel between its two mouths, so you can walk through it ──
  {
    const rows = [];
    for (let k = 0; k <= 8; k++) {
      const z = c0 + ((c1 - c0) * k) / 8, t = tunnel(z), x = CREEK.x;
      rows.push([[x - t.half, TUNNEL_TOP, z], [x - t.half, t.floor, z], [x + t.half, t.floor, z], [x + t.half, TUNNEL_TOP, z], [x - t.half, TUNNEL_TOP, z]]);
    }
    flat(rows, dark);
  }

  // ── the pool: its basin, and the water in it ──
  {
    const pale = conc('#d9ecee'), F = POOL.floor;
    flat([[[px0, 0, pz1], [px0, F, pz1], [px0, F, pz0], [px0, 0, pz0]], [[px1, 0, pz1], [px1, F, pz1], [px1, F, pz0], [px1, 0, pz0]]], pale);   // floor and the two long sides
    for (const x of [px0, px1]) flat([[[x, 0, pz0], [x, F, pz0]], [[x, 0, pz1], [x, F, pz1]]], pale);
    const lane = conc('#1f5f78');
    for (let i = 0; i < 8; i++) { const z = pz0 + ((i + 0.5) * (pz1 - pz0)) / 8; flat([[[px0 + 1.8, F + 0.02, z - 0.13], [px0 + 1.8, F + 0.02, z + 0.13]], [[px1 - 1.8, F + 0.02, z - 0.13], [px1 - 1.8, F + 0.02, z + 0.13]]], lane); }
    const f = [], d = [], rows = [[px0, pz0], [px0, pz1]].map((a, i) => [[px0, POOL.y, i ? pz1 : pz0], [px1, POOL.y, i ? pz1 : pz0]]);
    for (const row of rows) { f.push(row.map(([x, , z]) => [x, z, 99, 99])); d.push(row.map(() => [1, 0, 0.1, 0])); }
    put(grid(rows, { flow: f, dir: d }), surfaceMat(true), 2);
  }

  return {
    // me: { x, z, splash } — splash 0-1, how much you're stirring the water
    update(dt, env) {
      U.uT.value += dt;
      if (!env) return;
      U.uSun.value.copy(env.sun); U.uFog.value.copy(env.fog.color); U.uFogD.value = env.fog.density;
      const m = U.uMe.value; m.x = env.x; m.z = env.z; m.w += (env.splash - m.w) * Math.min(1, dt * 5);
    },
  };
}
// How near moving water is, for its sound: 0-1 for the creek, 0-1 for a waterfall.
export function waterNear(x, z, y) {
  const c = Math.abs(x - CREEK.x) < 80 && !(z > c0 && z < c1 && y > -1) ? Math.max(0, 1 - Math.hypot(Math.max(0, distToLine(x, z, CREEK.pts) - 2), y + 2) / 26) : 0;
  const f = Math.max(...SPOUTS.map((s) => 1 - Math.hypot(x - s.x - s.dx * s.far, z - s.z - s.dz * s.far) / 60), 0);
  return { creek: c * c, fall: f * f };
}
