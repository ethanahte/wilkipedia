// Plants, built the way they grow: trunk, limbs, twigs, leaves. The big deodar cedar is the one exception in silhouette
// (tall, tiered, drooping) and is built tier by tier.

import * as THREE from 'three';
import { color, rng } from './geo.js';
import { addCircle, addBrush } from './collide.js';
import { S as SEASONAL, WINTER, treeCols } from './season.js';

export const G = {
  leaf: ['#5f9c43', '#6fae4c', '#4f8a3a', '#7bb853'].map(color),
  dark: ['#3f6f37', '#4a7d3d', '#355f31'].map(color),
  cedar: ['#3b6557', '#467363', '#528070', '#33594c', '#5b8a76'].map(color),
  bark: color('#6a5140'), barkDark: color('#4f3d31'), stake: color('#b8915f'),
  palm: ['#6c8f45', '#7d9f4f', '#5a7d3b'].map(color), palmTrunk: color('#8d7c68'), skirt: color('#8c6d4d'),
  flax: ['#6b2f3a', '#552634', '#7a3a43', '#5f7f3c', '#8a8f4c'].map(color),
  grass: ['#b9a86b', '#a39a5c', '#8fa05a', '#c7b981'].map(color),
  pink: ['#e38aae', '#d9739c', '#eea3c0'].map(color),
};
// A plant's own random numbers, from where it stands: extra leaves never move the plants after it.
const own = (x, z) => rng(Math.abs(Math.round(x * 1310 + z * 9770)) % 999983 + 7);
const pick = (arr, R) => arr[Math.floor(R() * arr.length) % arr.length];

// ── leaf sprays ──
// Foliage is made the way it grows: limbs, and on their ends sprays of leaves, each a small twig standing by its foot,
// folded along its middle and cupped, so it has a face for every light. There is no ball inside (Ethan 2026-12-24): the
// inner sprays are in shade, and between the clumps you see through to branches and sky.
const UV = [[0, 1 / 3], [1 / 3, 2 / 3]];      // atlas columns: a leafy twig, needles
export const SOLID_UV = [0.844, 0.5];
const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
// n sprays filling an ellipsoid. about: the middle of the whole crown this clump belongs to, [x, y, z, rx, ry], which
// it shares some of its light with, so a tree is one volume and still made of clumps.
export function cards(W, cx, cy, cz, rx, ry, rz, col, R, n, size, { variant = 0, droop = 0, shade = 0.4, keep = 1, about = null } = {}) {
  const [u0, u1] = UV[variant], c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const u = R() * 2 - 1, th = R() * Math.PI * 2, sq = Math.sqrt(1 - u * u), a1 = R(), a2 = R(), a3 = R(), a4 = R(), a5 = R();
    if ((i * 0.618) % 1 >= keep) continue;
    const dx = sq * Math.cos(th), dy = u, dz = sq * Math.sin(th);
    const inner = i % 3 === 0, k = inner ? 0.1 + 0.4 * a1 : 0.5 + 0.38 * Math.sqrt(a1);
    const foot = [cx + dx * rx * k, cy + dy * ry * k - droop * (1 - dy) * 0.5, cz + dz * rz * k];
    const L = size * (0.75 + a2 * 0.5), H = L * 0.5;
    // the way it points: outward, leaning off to one side, a little up; needles hang
    if (variant === 1) { _b.set(0, 1, 0); _n.set(dx + a3 - 0.5, 0, dz + a4 - 0.5).normalize(); foot[1] -= H; }
    else {
      _b.set(dx + (a3 - 0.5) * 1.9, dy + (a4 - 0.35) * 1.3, dz + (a5 - 0.5) * 1.9).normalize();
      // and its face, turned to the outside and the sky
      _n.set(dx + (a5 - 0.5) * 0.8, dy + 0.35 + (a3 - 0.5) * 0.8, dz + (a4 - 0.5) * 0.8).addScaledVector(_b, -_n.dot(_b)).normalize();
      if (Math.abs(_n.dot(_b)) > 0.8) _n.crossVectors(_b, Math.abs(_b.y) > 0.8 ? new THREE.Vector3(1, 0, 0) : _up).normalize();
    }
    _t.crossVectors(_b, _n).normalize(); _n.crossVectors(_t, _b).normalize();
    const at = (s, l, o) => [foot[0] + _t.x * s * H + _b.x * l * L + _n.x * o * L, foot[1] + _t.y * s * H + _b.y * l * L + _n.y * o * L, foot[2] + _t.z * s * H + _b.z * l * L + _n.z * o * L];
    const curl = variant ? 0.05 : 0.16;
    const A = at(-1, 0, -curl), B = at(1, 0, -curl), C = at(1, 1, -curl * 1.3), D = at(-1, 1, -curl * 1.3), M = at(0, 0.55, curl * 0.6);
    const nrm = (v) => {
      let x = (v[0] - cx) / rx, y = (v[1] - cy) / ry, z = (v[2] - cz) / rz; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      if (about) { let X = (v[0] - about[0]) / about[3], Y = (v[1] - about[1]) / about[4], Z = (v[2] - about[2]) / about[3]; const q = Math.hypot(X, Y, Z) || 1; x = x * 0.6 + X / q * 0.6; y = y * 0.6 + Y / q * 0.6; z = z * 0.6 + Z / q * 0.6; }
      x += _n.x * 0.35; y += _n.y * 0.35; z += _n.z * 0.35; const m = Math.hypot(x, y, z) || 1; return [x / m, y / m, z / m];
    };
    const nA = nrm(A), nB = nrm(B), nC = nrm(C), nD = nrm(D), nM = nrm(M), um = (u0 + u1) / 2, uM = [um, 0.55];
    const high = about ? 0.5 + 0.5 * Math.max(-1, Math.min(1, (foot[1] - about[1]) / about[4])) : dy * 0.5 + 0.5;
    c.copy(col).multiplyScalar((0.9 + a2 * 0.2) * (inner ? 0.7 : 1.08) * (1 - shade + shade * 1.4 * high));
    W.tris('foliage', [A, B, M, B, C, M, C, D, M, D, A, M], [nA, nB, nM, nB, nC, nM, nC, nD, nM, nD, nA, nM],
      [[u0, 0], [u1, 0], uM, [u1, 0], [u1, 1], uM, [u1, 1], [u0, 1], uM, [u0, 1], [u0, 0], uM], c);
  }
}
// Shuffle a mesh's sprays (12 corners each), so drawing only the first part of it thins every plant evenly: slower
// computers draw fewer leaves (main.js applyQuality, `userData.sprays`).
export function shuffleSprays(g) {
  const at = ['position', 'normal', 'uv', 'color'].map((k) => g.attributes[k]), n = at[0].count / 12, r = rng(77), tmp = new Float32Array(36);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    for (const { array: A, itemSize: s } of at) { const w = 12 * s; tmp.set(A.subarray(i * w, i * w + w)); A.copyWithin(i * w, j * w, j * w + w); A.set(tmp.subarray(0, w), j * w); }
  }
  g.userData.sprays = at[0].count; return g;
}
// A round limb between two points, thinner at its far end.
export function limb(W, a, b, r0, r1, col, seg = 6) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(); if (l < 0.01) return;
  const m = new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()), new THREE.Vector3(1, 1, 1));
  W.withM(m, () => W.cyl('flat', 0, 0, 0, r0, r1, l, seg, col, { top: false }));
}
// A trunk: it flares at the foot and is never quite straight. Returns its top.
function trunk(W, x, y, z, h, r0, r1, col, seg = 8) {
  const r = own(x + 3, z), b = [x + (r() - 0.5) * h * 0.07, y + h * 0.5, z + (r() - 0.5) * h * 0.07], t = [x + (r() - 0.5) * h * 0.05, y + h, z + (r() - 0.5) * h * 0.05];
  W.cyl('flat', x, y - 0.05, z, r0 * 1.55, r0, h * 0.09 + 0.08, seg, col, { top: false });
  limb(W, [x, y + h * 0.08, z], b, r0, (r0 + r1) / 2, col, seg); limb(W, b, t, (r0 + r1) / 2, r1, col, seg);
  return t;
}
// A crown: clumps of leaves of different sizes out on their own limbs, uneven all round, with gaps between them.
// (rx, ry: its reach, leaves included.) stems: where the limbs start; several for a tree that forks at the ground.
export function crown(W, x, y, z, rx, ry, col, { n = 8, per = 30, size = 0.8, from, th = 0.05, bark = G.bark, top = null } = {}) {
  const r = own(x, z), a0 = r() * 6.283, about = [x, y - ry * 0.15, z, rx, ry], tint = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const v = (i + 0.5) / n, u = i === 0 ? 0.95 : 0.85 - 1.55 * v, q = Math.sqrt(Math.max(0, 1 - u * u)), a = a0 + i * 2.4 + (r() - 0.5) * 0.9;
    const k = 0.5 + r() * 0.14, s = 0.36 + r() * 0.16;
    const c = [x + Math.cos(a) * q * rx * k, y + u * ry * 0.58, z + Math.sin(a) * q * rx * k], sx = rx * s, sy = Math.min(ry * s, sx * 1.25);
    const f = typeof from[0] === 'number' ? from : from[i % from.length], mid = [(f[0] * 0.45 + c[0] * 0.55), f[1] + (c[1] - f[1]) * 0.42, f[2] * 0.45 + c[2] * 0.55];
    limb(W, f, mid, th, th * 0.65, bark, 5); limb(W, mid, c, th * 0.65, th * 0.3, bark, 4);
    if (WINTER) continue;
    tint.copy(col).multiplyScalar(0.88 + r() * 0.26);
    cards(W, ...c, sx, sy, sx, tint, r, Math.round(per * (0.7 + s)), size, { about });
    if (top) cards(W, c[0], c[1] + sy * 0.4, c[2], sx * 1.02, sy * 0.8, sx * 1.02, top, r, Math.round(per * 0.75), size * 0.62, { about, shade: 0.25 });
  }
}

// a leafy crown in winter: bare branches, no leaves
const BARE = WINTER ? 0 : 1;
// Branches forking twice, filling a crown of (rx, ry) round (x, cy, z). Its own random numbers, from where it stands,
// so the trees and plants after it stay where they are in the other seasons.
export function branches(W, x, y0, z, cy, rx, ry, th, col, n = 9) {
  let s = (Math.abs(Math.round(x * 131 + z * 977)) % 99991) + 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  r();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r() * 0.6, up = -0.35 + 1.25 * ((i * 0.618) % 1), out = Math.sqrt(Math.max(0.12, 1 - up * up)) * (0.75 + r() * 0.25);
    const base = [x, y0 + (cy - y0) * (0.2 + 0.8 * ((i * 0.382) % 1)), z];
    const tip = [x + Math.cos(a) * rx * out, cy + ry * up, z + Math.sin(a) * rx * out];
    W.rod('flat', base, tip, th, col);
    for (let k = 0; k < 4; k++) {
      const t = 0.35 + k * 0.17, from = base.map((v, q) => v + (tip[q] - v) * t), b = a + (k % 2 ? 1 : -1) * (0.5 + r() * 0.6), L = rx * (0.55 - k * 0.07);
      W.rod('flat', from, [from[0] + Math.cos(b) * L, from[1] + ry * (0.15 + r() * 0.35), from[2] + Math.sin(b) * L], th * 0.5, col);
    }
  }
}
const darker = (col, k = 0.72) => col.clone().multiplyScalar(k);

// Young street/quad tree (the ornamental pears): thin trunk, upright oval crown, a stake.
export function youngTree(W, x, z, R, { h = 4.4, stake = true, y = 0, cols = G.leaf, rx = 0.95 } = {}) {
  const trunkH = h * 0.4, cy = y + trunkH + (h - trunkH) * 0.5, ry = (h - trunkH) * 0.55;
  const top = trunk(W, x, y, z, trunkH + 0.35, 0.085, 0.06, G.bark, 7);
  if (stake) {
    W.cyl('flat', x + 0.3, y, z + 0.03, 0.032, 0.03, 1.75, 6, G.stake);
    W.rod('flat', [x + 0.3, y + 1.5, z + 0.03], [x, y + 1.5, z], 0.03, color('#3a3a38'));                          // its tie
  }
  const col = pick(treeCols(cols, 'young'), R);
  if (WINTER) branches(W, x, y + trunkH * 0.9, z, cy, rx * 1.1, ry, 0.035, G.bark);
  crown(W, x, cy, z, rx * 1.12, ry * 1.12, col, { n: 9, per: 30, size: 0.72, from: top, th: 0.04 });
}

// A full-grown shade tree: fat trunk, limbs, and a broad uneven crown.
export function shadeTree(W, x, z, R, { h = 9, y = 0, cols = G.dark } = {}) {
  const trunkH = h * 0.36, cr = h * 0.3, cy = y + trunkH + cr * 1.1;
  const top = trunk(W, x, y, z, trunkH, 0.3, 0.23, G.barkDark, 9);
  const col = pick(treeCols(cols, 'shade'), R);
  if (WINTER) branches(W, x, y + trunkH, z, cy + cr * 0.3, cr * 1.4, cr * 1.25, 0.09, G.barkDark, 13);
  crown(W, x, cy, z, cr * 1.5, cr * 1.2, col, { n: 13, per: Math.round(20 + cr * 7), size: 1.05 + cr * 0.12, from: top, th: 0.13, bark: G.barkDark });
}

// Tall conifer (the pines and redwoods along the edges of campus): drooping branches hung with needles, all the way up.
export function conifer(W, x, z, R, { h = 16, y = 0 } = {}) {
  const col = pick(G.dark, R), r = own(x, z), deep = darker(col, 0.55);
  W.cyl('flat', x, y - 0.05, z, 0.5, 0.34, 0.5, 8, G.barkDark, { top: false });
  W.cyl('flat', x, y + 0.4, z, 0.34, 0.05, h * 0.95, 8, G.barkDark);
  // every branch starts at its own height, so they overlap into one ragged spire instead of a stack of rings
  const N = 74;
  for (let i = 0; i < N; i++) {
    const t = Math.pow(i / N, 0.86), a = i * 2.4 + (r() - 0.5) * 0.7, L = ((1 - t) * h * 0.19 + 0.45) * (0.72 + r() * 0.5), yy = y + h * (0.15 + t * 0.81), dip = L * (0.2 + (1 - t) * 0.12);
    limb(W, [x, yy + 0.2, z], [x + Math.cos(a) * L, yy - dip, z + Math.sin(a) * L], 0.045, 0.012, G.barkDark, 3);
    for (let j = 1; j <= 2; j++) {
      const f = 0.38 * j + 0.1, w = L * (0.34 - 0.07 * j);
      cards(W, x + Math.cos(a) * L * f, yy + 0.15 - dip * f, z + Math.sin(a) * L * f, w, 0.2, w, j === 1 ? deep : col, r, 2 + j, 1.25 + L * 0.16, { variant: 1, droop: 0.2 });
    }
  }
  cards(W, x, y + h * 0.98, z, 0.25, 0.5, 0.25, col, r, 7, 1.0, { variant: 1 });
}

export function crapeMyrtle(W, x, z, R, { h = 4, y = 0 } = {}) {
  const r = own(x + 1, z), cy = y + h * 0.7, pink = pick(G.pink, R), my = SEASONAL.myrtle;   // (it flowers in summer)
  // several smooth stems from one root, leaning apart
  const from = Array.from({ length: 4 }, (_, i) => {
    const a = i * 1.571 + r() * 0.8, b = [x + Math.cos(a) * 0.09, y - 0.03, z + Math.sin(a) * 0.09], t = [x + Math.cos(a) * (0.28 + r() * 0.16), y + h * (0.42 + r() * 0.08), z + Math.sin(a) * (0.28 + r() * 0.16)];
    limb(W, b, t, 0.05, 0.034, G.bark, 6); return t;
  });
  if (WINTER) branches(W, x, y + h * 0.5, z, cy, 1.2, 0.95, 0.03, G.bark);
  crown(W, x, cy, z, 1.45, 1.1, my ? my[0] : G.leaf[0], { n: 9, per: 24, size: 0.6, from, th: 0.03, top: my ? my[1] : pink });
}

// A shrub: stems from the ground, and clumps of leaves at uneven heights down to the soil. It's solid (you go round
// it, or hop over).
export function shrub(W, x, z, R, { s = 0.8, y = 0, cols = G.dark, solid = s >= 0.55 } = {}) {
  const col = pick(cols, R), r = own(x, z), a0 = r() * 6.283, about = [x, y + s * 0.1, z, s, s], tint = new THREE.Color();
  for (let i = 0; i < 7; i++) {
    const a = a0 + i * 2.4 + (r() - 0.5) * 0.7, d = i ? s * (0.36 + r() * 0.2) : 0, k = s * (0.36 + r() * 0.12), up = y + s * (i ? 0.26 + r() * 0.26 : 0.58);
    if (i < 4) limb(W, [x, y, z], [x + Math.cos(a) * d, up, z + Math.sin(a) * d], 0.03 * s + 0.008, 0.01, G.barkDark, 4);
    tint.copy(col).multiplyScalar(0.86 + r() * 0.3);
    cards(W, x + Math.cos(a) * d, up, z + Math.sin(a) * d, k, k * 0.8, k, tint, r, 15, 0.3 + s * 0.3, { about });
  }
  if (solid && !W.matrix) addCircle(x, z, s * 0.5, y + s * 0.8, { climb: false });
}
// Low plants knitted together over the soil.
export function groundcover(W, x, z, r, col, { y = 0, n = 34, size = 0.34 } = {}) {
  cards(W, x, y + 0.03, z, r, 0.09, r, col, own(x, z), n, size, { shade: 0.2 });
}

// One arching blade: flax, grasses, palm leaflets. Folded down its midrib like a real leaf, so each half
// catches the light its own way and it has a body from every side, never a paper strip.
export function blade(W, x, y, z, ang, lean, len, width, col, curve = 0.8, seg = 3) {
  const ux = Math.cos(ang), uz = Math.sin(ang), px = -uz, pz = ux;
  let prev = null;
  for (let i = 0; i <= seg; i++) {
    const s = i / seg, a = lean + curve * s * s;
    // integrate a curved path: position along the blade
    const r = len * s, py = y + Math.cos(a) * r * (1 - 0.25 * s), out = Math.sin(a) * r;
    const cx = x + ux * out, cz = z + uz * out, w = width * (0.75 + 0.5 * s) * (1 - s * s * 0.95), k = w * 0.42;
    const L = [cx - px * w / 2, py, cz - pz * w / 2], Rr = [cx + px * w / 2, py, cz + pz * w / 2];
    const mid = [cx + ux * k * Math.cos(a), py - k * Math.sin(a), cz + uz * k * Math.cos(a)];
    if (prev) {
      const c = col.clone().multiplyScalar(0.62 + 0.5 * s);                          // darker at the base
      W.quad('leaf', prev[0], prev[1], mid, L, c); W.quad('leaf', prev[1], prev[2], Rr, mid, c);
    }
    prev = [L, mid, Rr];
  }
}

export function flax(W, x, z, R, { y = 0, h = 1.5 } = {}) {
  const col = pick(G.flax, R), r = own(x, z);
  const n = 9 + Math.floor(R() * 6);
  for (let i = 0; i < n; i++) {
    blade(W, x + (R() - 0.5) * 0.2, y, z + (R() - 0.5) * 0.2, R() * Math.PI * 2, 0.15 + R() * 0.35, h * (0.7 + R() * 0.5), 0.12, R() < 0.8 ? col : pick(G.flax, R), 0.9);
  }
  // the thick of it: a root clump, and shorter blades standing close round the middle
  for (let i = 0; i < 12; i++) blade(W, x + (r() - 0.5) * 0.34, y, z + (r() - 0.5) * 0.34, r() * 6.283, 0.08 + r() * 0.4, h * (0.4 + r() * 0.45), 0.1, darker(col, 0.8 + r() * 0.3), 0.7);
  if (!W.matrix) addBrush(x, z, h * 0.42, y, y + h);
}

export function grassTuft(W, x, z, R, { y = 0, h = 0.8, cols = G.grass } = {}) {
  const col = pick(cols, R), r = own(x, z);
  for (let i = 0; i < 7; i++) blade(W, x, y, z, R() * Math.PI * 2, 0.1 + R() * 0.35, h * (0.6 + R() * 0.5), 0.075, col, 0.6, 2);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.283, d = r() * h * 0.2;
    blade(W, x + Math.cos(a) * d, y, z + Math.sin(a) * d, a + (r() - 0.5), 0.1 + r() * 0.5, h * (0.45 + r() * 0.5), 0.06, darker(col, 0.82 + r() * 0.32), 0.75, 2);
  }
  if (!W.matrix) addBrush(x, z, h * 0.45, y, y + h);
}

// A palm's fan: pleated, split into fingers whose ends hang.
function fan(W, col) {
  const pos = [], nor = [], n = 13;
  for (let j = 0; j < n; j++) {
    const at = (q, r, y) => { const a = (q / n - 0.5) * 3.7; return [-0.35 + Math.cos(a) * r, y, Math.sin(a) * r]; };
    const L = 1.32 - Math.abs(j / (n - 1) - 0.5) * 0.7, hub = [-0.35, 0.02, 0], a = at(j, L * 0.62, -0.035), m = at(j + 0.5, L * 0.62, 0.05), b = at(j + 1, L * 0.62, -0.035), tip = at(j + 0.5, L, -0.2);
    for (const t of [[hub, m, a], [hub, b, m], [a, m, tip], [m, b, tip]]) {
      const N = new THREE.Vector3().crossVectors(new THREE.Vector3(...t[1]).sub(new THREE.Vector3(...t[0])), new THREE.Vector3(...t[2]).sub(new THREE.Vector3(...t[0]))).normalize(); if (N.y < 0) N.negate();
      pos.push(...t); nor.push(N.toArray(), N.toArray(), N.toArray());
    }
  }
  W.tris('leaf', pos, nor, null, col);
}
// Mexican fan palm: tall slim trunk, a brown skirt of dead fronds, a round head of fans.
export function palm(W, x, z, R, { h = 15, y = 0 } = {}) {
  const lean = (R() - 0.5) * 0.5;
  const tx = x + Math.sin(lean) * 0.6, tz = z + Math.cos(lean) * 0.6;
  W.cyl('flat', x, y, z, 0.32, 0.22, h - 1.4, 8, G.palmTrunk);
  W.cyl('flat', x, y + h - 2.6, z, 0.3, 0.55, 1.6, 8, G.skirt);
  const cy = y + h;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + R() * 0.3;
    const up = -0.5 + R() * 1.3;               // elevation: some fronds droop, some stand up
    const m = new THREE.Matrix4().makeTranslation(x, cy - 0.6, z)
      .multiply(new THREE.Matrix4().makeRotationY(-a))
      .multiply(new THREE.Matrix4().makeRotationZ(up))
      .multiply(new THREE.Matrix4().makeTranslation(1.25, 0, 0));
    W.withM(m, () => {
      W.box('flat', -0.7, 0, 0, 1.3, 0.06, 0.06, G.palmTrunk);          // petiole
      fan(W, pick(G.palm, R));
    });
  }
  W.blob('flat', x, cy - 0.6, z, 0.3, 0.35, 0.3, G.skirt);
}

// The deodar cedar in the middle of the quad: about 21 m tall and nearly as
// wide at the bottom, with a clear trunk to ~3 m, and broad, uneven, drooping
// shelves of blue-green foliage that thin out toward a nodding tip.
// The quad's big cedar (Ethan's photos IMG_2332–2337): a short, thick trunk that
// forks about 3 m up into three leaning leaders, and a broad, irregular crown of
// flat, layered sprays held high enough for picnic tables to sit underneath:
// about 15 m across (the satellite) and 17 m tall.
export function cedar(W, x, z, R) {
  const FORK = 3.1, TOP = 17;
  W.cyl('flat', x, 0, z, 0.95, 0.62, 0.6, 12, G.barkDark);                  // root flare
  W.cyl('flat', x, 0.5, z, 0.62, 0.52, FORK - 0.4, 12, G.barkDark);
  const a0 = R() * Math.PI * 2, leaders = [];
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i * Math.PI * 2) / 3 + (R() - 0.5) * 0.5, lean = 0.22 + R() * 0.18, L = 10 + R() * 3;
    const mid = [x + Math.cos(a) * Math.sin(lean) * L * 0.45, FORK + Math.cos(lean) * L * 0.45, z + Math.sin(a) * Math.sin(lean) * L * 0.45];
    const tip = [x + Math.cos(a) * Math.sin(lean) * L * 0.8, FORK + Math.cos(lean) * L, z + Math.sin(a) * Math.sin(lean) * L * 0.8];
    W.rod('flat', [x, FORK - 0.3, z], mid, 0.36, G.barkDark);
    W.rod('flat', mid, tip, 0.2, G.barkDark);
    leaders.push({ a, mid, tip });
  }
  // the crown's outline: widest in its lowest tiers, tapering to a rounded top
  const span = (y) => 8.2 * Math.pow(Math.max(0, 1 - (y - 4) / (TOP - 3.4)), 0.72) + 0.7;
  const SPRAY = [...G.cedar, color('#7d9660'), color('#6b8a57'), color('#86a063')];
  // flat, layered tiers with sky between them; the outer sprays droop at their tips
  const TIERS = [4.3, 5.9, 7.5, 9.1, 10.8, 12.6, 14.4, 16.0];
  TIERS.forEach((ty, t) => {
    const sp = span(ty), n = Math.max(3, Math.round(sp * 1.35)), off = R() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = off + ((i + (R() - 0.5) * 0.6) * Math.PI * 2) / n;
      const d = sp * (0.55 + R() * 0.4), y = ty + (R() - 0.5) * 0.7;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, sc = (0.8 + R() * 0.4) * (t < 5 ? 1 : 0.8);
      const col = SPRAY[Math.floor(R() * SPRAY.length)];
      const m = new THREE.Matrix4().makeTranslation(px, y, pz)
        .multiply(new THREE.Matrix4().makeRotationY(-a + (R() - 0.5) * 0.6))
        .multiply(new THREE.Matrix4().makeRotationZ(-0.15 - R() * 0.15));
      W.withM(m, () => {
        cards(W, 0, 0.12, 0, 1.6 * sc, 0.22 * sc, 1.2 * sc, darker(col, 0.55), R, Math.round(12 * sc), 1.3, { variant: 1, droop: 0.2 });   // the shade inside it
        cards(W, 0, 0.08, 0, 2.2 * sc, 0.55 * sc, 1.6 * sc, col, R, Math.round(24 * sc), 1.8, { variant: 1, droop: 0.7 });
      });
      // every spray hangs off a limb from the nearest leader
      const L = leaders.reduce((b, l) => (Math.cos(l.a - a) > Math.cos(b.a - a) ? l : b));
      const tt = Math.min(1, Math.max(0, (y - FORK) / (L.tip[1] - FORK)));
      const from = tt < 0.45 ? [x + (L.mid[0] - x) * tt / 0.45, FORK + (L.mid[1] - FORK) * tt / 0.45, z + (L.mid[2] - z) * tt / 0.45]
        : [L.mid[0] + (L.tip[0] - L.mid[0]) * (tt - 0.45) / 0.55, L.mid[1] + (L.tip[1] - L.mid[1]) * (tt - 0.45) / 0.55, L.mid[2] + (L.tip[2] - L.mid[2]) * (tt - 0.45) / 0.55];
      W.rod('flat', from, [px - Math.cos(a) * 0.9, y - 0.1, pz - Math.sin(a) * 0.9], Math.max(0.06, 0.16 - t * 0.012), G.barkDark);
    }
  });

}
