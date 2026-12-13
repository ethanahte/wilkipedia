// The campus as a floating island (Ethan, 2026-12-12). Round, not the campus's triangle
// (ISLAND in layout.js: the meadow round the school is grass and groves, props.js
// `meadow`), and drawn like a cartoon, not a geology lesson: a thick grass lip, a thin
// band of soil, then big flat facets of sandstone in a diamond pattern tapering to a
// point. The creek pours off the edge as two waterfalls, and a few faceted rocks float
// beside it.
//
// The cut is done in the shaders: every built-in material (and its shadow pass)
// discards what lies outside the outline above y −6, so nothing painted past the edge
// shows. Materials that must not be cut (the island itself, the waterfalls) set the
// define NO_ISLAND_CLIP.

import * as THREE from 'three';
import { ISLAND, ISLAND_C, CREEK } from './layout.js';
import { rng } from './geo.js';
import { gbuffer, TOON } from './toon.js';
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

export function buildIsland(scene) {
  const R = rng(2026);
  const N = ISLAND.length;
  const cx = ISLAND_C.x, cz = ISLAND_C.z;
  const pos = [], col = [];
  const tri = (a, b, d, c) => { pos.push(...a, ...b, ...d); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); };
  const shade = (hex, k = 0.1) => new THREE.Color(hex).multiplyScalar(1 - k + R() * k * 1.6);
  const at = ([x, z], k, y, out = 0) => {   // a point toward the middle by k, at height y, pushed out by `out` metres
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    return [x - dx * k + (dx / l) * out, y, z - dz * k + (dz / l) * out];
  };

  // the creek's exits: the grass lip dips to the water there, so the falls pour over a notch
  const exits = creekExits();
  const near = ISLAND.map(([x, z]) => exits.reduce((m, e) => Math.min(m, Math.hypot(x - e.x, z - e.z)), 1e9));
  const dip = (i) => (near[i] < 14 ? 2.8 : 0);

  // ── the grass lip and the soil band, all the way round ──
  const top = ISLAND.map((p, i) => at(p, 0, -dip(i) * 0.9));
  const lip = ISLAND.map((p, i) => at(p, 0, -2.2 - dip(i), 2.4 + R() * 0.8));
  const soil = ISLAND.map((p) => at(p, 0.008, -5.5 - R() * 1.2, 0.6));
  const band = ISLAND.map((p) => at(p, 0.02, -9, -0.5));
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const gr = shade('#86b25c', 0.08), d = shade('#9a6f4b', 0.08), gd = gr.clone().multiplyScalar(0.86);
    tri(top[i], lip[i], lip[j], gr); tri(top[i], lip[j], top[j], gr);
    tri(lip[i], soil[i], soil[j], gd); tri(lip[i], soil[j], lip[j], gd);
    tri(soil[i], band[i], band[j], d); tri(soil[i], band[j], soil[j], d);
  }

  // ── the rock: rings at every other rim point, each turned half a step from the last, so the
  // faces meet as diamonds ──
  const M = Math.floor(N / 2), rings = [
    [-8, 0.03, '#d7a86f'], [-34, 0.16, '#c48f5e'], [-72, 0.38, '#ad7652'], [-116, 0.62, '#8f5f48'], [-156, 0.84, '#764d40'],
  ];
  const radial = (a) => {   // the rim's point at angle a (the rim is evenly spaced by angle)
    const f = (((a / (Math.PI * 2)) * N) % N + N) % N, i = Math.floor(f), t = f - i;
    const [x0, z0] = ISLAND[i], [x1, z1] = ISLAND[(i + 1) % N];
    return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
  };
  const R2 = rings.map(([y, k], ri) => Array.from({ length: M }, (_, i) => {
    const a = ((i + (ri % 2) * 0.5) / M) * Math.PI * 2;
    return at(radial(a), Math.min(0.95, k + (ri ? (R() - 0.5) * 0.05 : 0)), y + (ri ? (R() - 0.5) * 10 : 0));
  }));
  for (let ri = 0; ri < R2.length - 1; ri++) {
    const A = R2[ri], B = R2[ri + 1], odd = ri % 2;
    for (let i = 0; i < M; i++) {
      const i1 = (i + 1) % M;
      const c1 = shade(rings[ri][2]), c2 = shade(rings[ri + 1][2]);
      if (!odd) { tri(A[i], B[i], A[i1], c1); tri(A[i1], B[i], B[i1], c2); }
      else { tri(A[i], B[(i + M - 1) % M], B[i], c1); tri(A[i], B[i], A[i1], c2); }
    }
  }
  const tip = [cx + 8, -205, cz - 4], last = R2[R2.length - 1];
  for (let i = 0; i < M; i++) tri(last[i], tip, last[(i + 1) % M], shade('#66443a'));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const rock = unclipped(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON, flatShading: true, side: THREE.DoubleSide }));
  const m = new THREE.Mesh(g, rock);
  m.receiveShadow = true; m.castShadow = true;
  m.frustumCulled = false;
  scene.add(m);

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
  const grass = unclipped(new THREE.MeshToonMaterial({ color: '#86b25c', gradientMap: TOON, flatShading: true }));
  const stone = unclipped(new THREE.MeshToonMaterial({ color: '#c48f5e', gradientMap: TOON, flatShading: true }));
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
