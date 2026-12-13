// The campus as a floating island (Ethan, 2026-12-12: "get rid of those neighborhood
// things… don't be a rectangle… put it onto a floating island"). The world is cut to
// the school grounds (CAMPUS, OpenStreetMap's outline, a few metres wider so no
// building is clipped), and under that outline hangs a rocky island: a grass lip, a
// band of soil, then layers of rock tapering to a point, with a few loose rocks
// floating beside it.
//
// The cut is done in the shaders: every built-in material (and its shadow pass)
// discards what lies outside the outline above ground level, so the old painted
// streets and trees past the edge simply aren't there. Materials that must not be
// cut (the island itself) set the define NO_ISLAND_CLIP.

import * as THREE from 'three';
import { CAMPUS } from './layout.js';
import { rng } from './geo.js';
import { gbuffer, TOON } from './toon.js';
import { addSegment } from './collide.js';

// CAMPUS pushed out by about `d` metres (each corner along the mean of its two edge
// normals, whichever way points away from the middle: the outline is near convex).
function grow(P, d) {
  const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[1], 0) / P.length;
  return P.map((p, i) => {
    const q = P[(i + P.length - 1) % P.length], r = P[(i + 1) % P.length];
    const a = norm(p[1] - q[1], q[0] - p[0]), b = norm(r[1] - p[1], p[0] - r[0]);
    let [nx, nz] = norm(a[0] + b[0], a[1] + b[1]);
    if (nx * (p[0] - cx) + nz * (p[1] - cz) < 0) { nx = -nx; nz = -nz; }
    return [p[0] + nx * d, p[1] + nz * d];
  });
}
const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
export const ISLAND = grow(CAMPUS, 4);

// Patch the shader chunks before any material compiles: the world position of each
// vertex goes to the fragment shader, which drops anything outside the island.
export function clipToIsland() {
  const C = THREE.ShaderChunk;
  const pts = ISLAND.map(([x, z]) => `vec2(${x.toFixed(2)}, ${z.toFixed(2)})`).join(', ');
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

// The rim, resampled every few metres, so the cliff can be jagged.
function rim(step) {
  const out = [];
  for (let i = 0; i < ISLAND.length; i++) {
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % ISLAND.length];
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
    for (let k = 0; k < n; k++) out.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
  }
  return out;
}

export function buildIsland(scene) {
  const R = rng(2026);
  const ring = rim(9);
  const N = ring.length;
  let cx = 0, cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  cx /= N; cz /= N;
  // layers: depth below the ground, how far in toward the middle (0..1), how ragged, colour
  // (light and dark strata alternate, so the rock reads as layers)
  const L = [
    [0, 0, 0, '#7f9a5c'],
    [1.4, -0.004, 0.5, '#7f9a5c'],       // the grass lip hangs over a little
    [4, 0.006, 1.4, '#7a5f45'],
    [10, 0.03, 3, '#9a8672'],
    [20, 0.09, 5, '#7c6c5e'],
    [34, 0.18, 7, '#958372'],
    [52, 0.3, 9, '#73665b'],
    [74, 0.45, 10, '#877869'],
    [98, 0.6, 9, '#665b52'],
    [122, 0.75, 8, '#7a6d61'],
    [144, 0.88, 5, '#5b524b'],
  ];
  const tip = [cx + 10, -172, cz - 6];
  // spires: some stretches of the rim hang lower, as rock drips from an island
  const spire = ring.map((_, i) => Math.max(0, Math.sin(i * 0.37) * Math.sin(i * 0.11 + 1)) ** 2 * 38 + (R() < 0.12 ? R() * 22 : 0));
  // one shared wobble per rim point and layer, so the rock reads as strata, not noise
  const rows = L.map(([d, inK, rag], li) => ring.map(([x, z], i) => {
    const w = Math.sin(i * 0.9 + li * 1.7) * 0.5 + Math.sin(i * 0.31 + li) * 0.5 + (R() - 0.5) * 0.9;
    const k = Math.min(0.97, inK + (li > 1 ? w * 0.025 : 0));
    const px = x + (cx - x) * k, pz = z + (cz - z) * k;
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    const out = li > 0 ? w * rag : 0;
    const drop = li > 2 ? Math.abs(w) * rag * 0.9 + spire[i] * Math.min(1, (li - 2) / 5) : 0;
    return [px + (dx / l) * out, -d - drop, pz + (dz / l) * out];
  }));
  const pos = [], col = [];
  const c = new THREE.Color(), c2 = new THREE.Color();
  const tri = (a, b, d, ca, cb, cd) => { pos.push(...a, ...b, ...d); col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cd.r, cd.g, cd.b); };
  for (let li = 0; li < rows.length - 1; li++) {
    c.set(L[li][3]); c2.set(L[li + 1][3]);
    const A = rows[li], B = rows[li + 1];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const sh = 0.86 + R() * 0.26;   // each facet its own slight shade
      const ca = c.clone().multiplyScalar(sh), cb = c2.clone().multiplyScalar(sh);
      tri(A[i], B[i], B[j], ca, cb, cb);
      tri(A[i], B[j], A[j], ca, cb, ca);
    }
  }
  c.set(L[L.length - 1][3]);
  const last = rows[rows.length - 1];
  for (let i = 0; i < N; i++) tri(last[i], tip, last[(i + 1) % N], c, c.clone().multiplyScalar(0.8), c);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mat = (m) => { m.defines = { ...(m.defines || {}), NO_ISLAND_CLIP: '' }; return gbuffer(m, { paint: false }); };
  const rock = mat(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON, flatShading: true, side: THREE.DoubleSide }));
  const m = new THREE.Mesh(g, rock);
  m.receiveShadow = true;
  m.frustumCulled = false;
  scene.add(m);

  // a few loose rocks floating beside it: a grassy top over a jagged cone of rock
  const grass = mat(new THREE.MeshToonMaterial({ color: '#7f9a5c', gradientMap: TOON, flatShading: true }));
  const stone = mat(new THREE.MeshToonMaterial({ color: '#7a6c60', gradientMap: TOON, flatShading: true }));
  for (let n = 0; n < 7; n++) {
    const i = Math.floor(R() * N), [x, z] = ring[i];
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    const out = 45 + R() * 80, s = 8 + R() * 11, h = s * (1.1 + R() * 0.5);
    const px = x + (dx / l) * out, pz = z + (dz / l) * out, py = 6 - R() * 40;
    const cone = new THREE.ConeGeometry(s, h, 7, 3).rotateX(Math.PI).translate(0, -h / 2, 0);
    const v = cone.attributes.position;
    for (let k = 0; k < v.count; k++) {
      if (v.getY(k) > -0.01) continue;   // keep the top flat
      v.setX(k, v.getX(k) * (0.75 + R() * 0.5)); v.setZ(k, v.getZ(k) * (0.75 + R() * 0.5)); v.setY(k, v.getY(k) * (0.85 + R() * 0.3));
    }
    cone.computeVertexNormals();
    const body = new THREE.Mesh(cone, stone);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(s * 1.02, s, s * 0.18, 7), grass);
    body.position.set(px, py, pz); top.position.set(px, py + s * 0.09, pz);
    body.rotation.y = top.rotation.y = R() * 6;
    scene.add(body, top);
  }

  // walking stops at the edge
  for (let i = 0; i < ISLAND.length; i++) {
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % ISLAND.length];
    addSegment(x0, z0, x1, z1, 1);
  }
}
