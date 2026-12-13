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

export function buildIsland(scene) {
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
    const gr = shade('#86b25c', 0.08), gd = gr.clone().multiplyScalar(0.86), st = shade('#ffffff', 0.06);
    tri(grassB, top[i], lip[i], lip[j], gr); tri(grassB, top[i], lip[j], top[j], gr);
    tri(grassB, lip[i], soil[i], soil[j], gd); tri(grassB, lip[i], soil[j], lip[j], gd);
    tri(stoneB, soil[i], band[i], band[j], st); tri(stoneB, soil[i], band[j], soil[j], st);
  }

  // ── the rock: rings at every other rim point, each turned half a step from the last, so the
  // faces meet as diamonds. The texture carries the colour; the rings only darken it toward the tip. ──
  const M = Math.floor(N / 2), rings = [
    [-8, 0.03, '#ffffff'], [-34, 0.16, '#f4ece4'], [-72, 0.38, '#e2d2c4'], [-116, 0.62, '#c9b2a2'], [-156, 0.84, '#ad9282'],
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
      const c1 = shade(rings[ri][2], 0.06), c2 = shade(rings[ri + 1][2], 0.06);
      if (!odd) { tri(stoneB, A[i], B[i], A[i1], c1); tri(stoneB, A[i1], B[i], B[i1], c2); }
      else { tri(stoneB, A[i], B[(i + M - 1) % M], B[i], c1); tri(stoneB, A[i], B[i], A[i1], c2); }
    }
  }
  const tip = [cx + 8, -205, cz - 4], last = R2[R2.length - 1];
  for (let i = 0; i < M; i++) tri(stoneB, last[i], tip, last[(i + 1) % M], shade('#968070', 0.05));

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
  const greens = ['#6f9a45', '#5d8a3c', '#84ad55', '#4f7a35'].map((h) => new THREE.Color(h));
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
  const grass = unclipped(new THREE.MeshToonMaterial({ color: '#86b25c', gradientMap: TOON, flatShading: true }));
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
