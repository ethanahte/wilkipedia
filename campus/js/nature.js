// Plants, built the way they grow: trunk, limbs, twigs, leaves. The big deodar cedar is the one exception in silhouette
// (tall, tiered, drooping) and is built tier by tier.

import * as THREE from 'three';
import { color, rng } from './geo.js';
import { addCircle, addBrush } from './collide.js';
import { S as SEASONAL, SL, LOOK, SEASON, WINTER, seasonal, treeCols, noteCrown, ratio } from './season.js';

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
// ── wood ──
// A trunk or branch as one continuous skin along a curve (never cylinders stuck together: Ethan 2026-12-24). pts: where
// it goes; r(t): how thick, t 0 at the foot to 1 at the tip; lobe(a, t): swells it round its girth (roots, flutes).
// The bark picture goes round it a whole number of times, at the same size along as across.
const _crv = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
let BARK = 'bark';               // which bark tubes are skinned with: 'pine' while a conifer is being drawn
export function tube(W, pts, r, col, { seg = 8, rings = pts.length * 3, lobe = null, mat = BARK } = {}) {
  const c = _crv(pts), P = [], T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3(), L = c.getLength();
  if (!(L > 0.01)) return;
  const n = Math.max(1, Math.round((6.283 * r(0.3)) / 0.8)), dens = (n * 1.2) / Math.max(0.05, 6.283 * r(0.3)), V = [];
  c.getTangent(0, T); N.set(1, 0, 0); if (Math.abs(T.x) > 0.9) N.set(0, 0, 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; c.getPoint(t, q); c.getTangent(t, T);
    N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(N, T);
    const row = [], R = r(t);
    for (let j = 0; j < seg; j++) { const a = (j / seg) * 6.28319, k = R * (lobe ? lobe(a, t) : 1), x = Math.cos(a) * k, z = Math.sin(a) * k; row.push([q.x + N.x * x + B.x * z, q.y + N.y * x + B.y * z, q.z + N.z * x + B.z * z]); }
    P.push(row); V.push(t * L * dens);
  }
  const nor = P.map((row, i) => row.map((_, j) => {
    const a = row[(j + 1) % seg], b = row[(j + seg - 1) % seg], u = P[Math.min(rings, i + 1)][j], d = P[Math.max(0, i - 1)][j];
    const ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], ux = u[0] - d[0], uy = u[1] - d[1], uz = u[2] - d[2];
    const x = uy * az - uz * ay, y = uz * ax - ux * az, z = ux * ay - uy * ax, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l];
  }));
  const pos = [], nn = [], uv = [], U = (j) => (j / seg) * n * 1.2;
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg, A = P[i][j], Bq = P[i][k], C = P[i + 1][k], D = P[i + 1][j];
    pos.push(A, C, Bq, A, D, C); nn.push(nor[i][j], nor[i + 1][k], nor[i][k], nor[i][j], nor[i + 1][j], nor[i + 1][k]);
    uv.push([U(j), V[i]], [U(j + 1), V[i + 1]], [U(j + 1), V[i]], [U(j), V[i]], [U(j), V[i + 1]], [U(j + 1), V[i + 1]]);
  }
  W.tris(mat, pos, nn, uv, col);
}
// A limb between two points, thinner at its far end; `sag` bows it (up in the middle if positive).
export function limb(W, a, b, r0, r1, col, seg = 6, sag = 0) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + sag, (a[2] + b[2]) / 2];
  tube(W, sag ? [a, m, b] : [a, b], (t) => r0 + (r1 - r0) * t, col, { seg, rings: sag ? 4 : 1 });
}
// Roots spreading into the ground round a trunk's foot.
const rootLobe = (r, n, deep, h) => {
  const at = Array.from({ length: n }, (_, i) => [(i + (r() - 0.5) * 0.7) * (6.283 / n), 0.6 + r() * 0.8]), ph = r() * 6.283;
  return (a, t) => {
    let k = 0; const f = Math.exp(-(t / h));
    for (const [c, w] of at) { const d = Math.cos(a - c - t * 0.8); k += w * Math.pow(Math.max(0, d), 7); }
    return 1 + f * f * deep * (0.35 + k) + 0.05 * Math.sin(a * 5 + ph + t * 3) + 0.03 * Math.sin(a * 9 - ph + t * 7);
  };
};
// A trunk: it flares into its roots and is never quite straight. Returns its top.
function trunk(W, x, y, z, h, r0, r1, col, seg = 10) {
  const r = own(x + 3, z), w = h * 0.045, pt = (f) => [x + (r() - 0.5) * w * 2 * f, y + h * f, z + (r() - 0.5) * w * 2 * f], t = pt(1);
  tube(W, [[x, y - 0.08, z], pt(0.3), pt(0.65), t], (k) => r0 + (r1 - r0) * k, col, { seg, rings: r0 > 0.15 ? 14 : 8, lobe: rootLobe(r, 5, 0.6, 0.16) });
  return t;
}
// A crown: clumps of leaves of different sizes out on their own limbs, uneven all round, with gaps between them.
// It turns with the season (col and top may be functions, asked each time).
// (rx, ry: its reach, leaves included.) stems: where the limbs start; several for a tree that forks at the ground.
export function crown(W, ...args) { seasonal(W, (V) => drawCrown(V, ...args)); }
function drawCrown(W, x, y, z, rx, ry, col, { n = 8, per = 30, size = 0.8, from, th = 0.05, bark = G.bark, top = null } = {}) {
  if (typeof col === 'function') col = col(); if (typeof top === 'function') top = top();
  const r = own(x, z), a0 = r() * 6.283, about = [x, y - ry * 0.15, z, rx, ry], tint = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const v = (i + 0.5) / n, u = i === 0 ? 0.95 : 0.85 - 1.55 * v, q = Math.sqrt(Math.max(0, 1 - u * u)), a = a0 + i * 2.4 + (r() - 0.5) * 0.9;
    const k = 0.5 + r() * 0.14, s = 0.36 + r() * 0.16;
    const c = [x + Math.cos(a) * q * rx * k, y + u * ry * 0.58, z + Math.sin(a) * q * rx * k], sx = rx * s, sy = Math.min(ry * s, sx * 1.25);
    const f = typeof from[0] === 'number' ? from : from[i % from.length], mid = [(f[0] * 0.45 + c[0] * 0.55), f[1] + (c[1] - f[1]) * 0.42, f[2] * 0.45 + c[2] * 0.55];
    tube(W, [f, mid, c], (t) => th * (1 - 0.75 * t), bark, { seg: th > 0.08 ? 7 : 5, rings: 5 });
    if (!WINTER) for (let k2 = 0; k2 < 3; k2++) { const a2 = r() * 6.283; limb(W, [f[0] * 0.3 + c[0] * 0.7, f[1] * 0.3 + c[1] * 0.7, f[2] * 0.3 + c[2] * 0.7], [c[0] + Math.cos(a2) * sx * 0.7, c[1] + (r() - 0.3) * sy * 0.8, c[2] + Math.sin(a2) * sx * 0.7], th * 0.35, th * 0.08, bark, 3); }
    if (WINTER) continue;
    tint.copy(col).multiplyScalar(0.88 + r() * 0.26);
    cards(W, ...c, sx, sy, sx, tint, r, Math.round(per * (0.7 + s)), size, { about });
    if (top) cards(W, c[0], c[1] + sy * 0.4, c[2], sx * 1.02, sy * 0.8, sx * 1.02, top, r, Math.round(per * 0.75), size * 0.62, { about, shade: 0.25 });
  }
}

// a leafy crown in winter: bare branches, no leaves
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
    limb(W, base, tip, th * 0.62, th * 0.16, col, 5, rx * 0.09);
    for (let k = 0; k < 4; k++) {
      const t = 0.35 + k * 0.17, from = base.map((v, q) => v + (tip[q] - v) * t), b = a + (k % 2 ? 1 : -1) * (0.5 + r() * 0.6), L = rx * (0.55 - k * 0.07);
      const lift = 4 * t * (1 - t) * rx * 0.075, to = [from[0] + Math.cos(b) * L, from[1] + ry * (0.15 + r() * 0.35), from[2] + Math.sin(b) * L];
      from[1] += lift; limb(W, from, to, th * 0.34, th * 0.08, col, 4, -L * 0.06);
      for (let j = 1; j < 4; j++) {                                                      // and its twigs
        const u = j * 0.28, p = from.map((v, q) => v + (to[q] - v) * u), e = b + (j % 2 ? 1 : -1) * (0.5 + 0.13 * j), l = L * (0.5 - j * 0.08);
        limb(W, p, [p[0] + Math.cos(e) * l, p[1] + l * 0.55, p[2] + Math.sin(e) * l], th * 0.16, th * 0.05, col, 3);
      }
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
  const u = R(), of = (list) => list[Math.floor(u * list.length) % list.length], col = () => of(treeCols(cols, 'young', SEASON));
  noteCrown(x, cy, z, rx * 1.12, ry * 1.12, ratio(of(treeCols(cols, 'young', LOOK)), col()));
  seasonal(W, (V) => { if (WINTER) branches(V, x, y + trunkH * 0.9, z, cy, rx * 1.1, ry, 0.035, G.bark); });
  crown(W, x, cy, z, rx * 1.12, ry * 1.12, col, { n: 9, per: 30, size: 0.72, from: top, th: 0.04 });
}

// A full-grown shade tree: fat trunk, limbs, and a broad uneven crown.
export function shadeTree(W, x, z, R, { h = 9, y = 0, cols = G.dark, bark = G.barkDark, rad = 0.3, limbs = 0.13, leaf = false } = {}) {      // leaf: cols are its leaves in spring too
  const trunkH = h * 0.36, cr = h * 0.3, cy = y + trunkH + cr * 1.1;
  const top = trunk(W, x, y, z, trunkH, rad, rad * 0.77, bark, rad > 0.35 ? 14 : 9), look = (s) => (leaf && s === 'spring' ? cols : treeCols(cols, 'shade', s));
  const u = R(), of = (list) => list[Math.floor(u * list.length) % list.length], col = () => of(look(SEASON));
  noteCrown(x, cy, z, cr * 1.5, cr * 1.2, ratio(of(look(LOOK)), col()));
  seasonal(W, (V) => { if (WINTER) branches(V, x, y + trunkH, z, cy + cr * 0.3, cr * 1.4, cr * 1.25, 0.09, bark, 13); });
  crown(W, x, cy, z, cr * 1.5, cr * 1.2, col, { n: 13, per: Math.round(20 + cr * 7), size: 1.05 + cr * 0.12, from: top, th: limbs, bark });
}

// A big smooth-barked shade tree that forks about 3 m up into three heavy stems, its crown wide and hanging low (the
// science building's court: IMG_2439, 2442, 2444).
export function forked(W, x, z, R, { h = 11.5, fork = 3.1, rad = 0.32, wide = 0.56, cols, bark }) {
  const r = own(x, z + 7), a0 = r() * 6.283, sm = { seg: 14, rings: 12 }, lx = (r() - 0.5) * 0.3, lz = (r() - 0.5) * 0.3, F = [x + lx, fork, z + lz];
  tube(W, [[x, -0.08, z], [x + lx * 0.2, fork * 0.4, z + lz * 0.2], [x + lx, fork + 0.25, z + lz]], (k) => rad * (1.12 - 0.22 * Math.sin(Math.min(1, k * 1.15) * 3.14) - 0.06 * k), bark, { ...sm, lobe: rootLobe(r, 5, 0.45, 0.12) });
  const tips = [0, 1, 2].map((i) => {
    const a = a0 + i * 2.1 + (r() - 0.5) * 0.5, o = i ? 1.5 + r() * 0.6 : 0.5, y1 = fork + (i ? 1.9 : 2.7) + r() * 0.4, at = (k, y) => [F[0] + Math.cos(a) * o * k, y, F[2] + Math.sin(a) * o * k], th = rad * (i ? 0.56 : 0.7);
    tube(W, [[F[0], fork - 0.25, F[2]], at(0.42, fork + (i ? 0.45 : 0.9)), at(0.75, fork + (y1 - fork) * 0.55), at(1, y1)], (k) => th * (1 - 0.35 * k), bark, { ...sm, seg: 11 });
    return at(1, y1);
  });
  const rx = h * wide, ry = (h - fork) * 0.56, cy = fork + ry * 1.02, u = R(), of = (list) => list[Math.floor(u * list.length) % list.length], look = (s) => (s === 'spring' ? cols : treeCols(cols, 'shade', s)), col = () => of(look(SEASON));
  noteCrown(x, cy, z, rx, ry, ratio(of(look(LOOK)), col()));
  seasonal(W, (V) => { if (WINTER) for (const t of tips) branches(V, ...t, cy + ry * 0.3, rx * 0.62, ry * 0.8, 0.045, bark, 7); });
  crown(W, x, cy, z, rx, ry, col, { n: 20, per: 62, size: 0.95, from: tips, th: rad * 0.24, bark });
}

// One flat branchlet of needles, lying along `dir` from its foot and hanging a little at the tip. (12 corners, like
// every other spray.) `top`: how much its face takes the sky's light rather than the crown's.
function frond(W, foot, dir, L, wide, hang, col, out, roll = 0) {
  _b.set(...dir).normalize(); _t.crossVectors(_up, _b); if (_t.lengthSq() < 0.01) _t.set(1, 0, 0); _t.normalize(); _n.crossVectors(_b, _t).normalize();
  _t.addScaledVector(_n, roll).normalize(); _n.crossVectors(_b, _t).normalize();
  const [u0, u1] = UV[1], H = wide / 2, at = (s, l, d) => [foot[0] + _t.x * s * H + _b.x * l * L, foot[1] + _t.y * s * H + _b.y * l * L - d, foot[2] + _t.z * s * H + _b.z * l * L];
  const A = at(-1, 0, 0.08 * L), B = at(1, 0, 0.08 * L), C = at(1, 1, hang + 0.1 * L), D = at(-1, 1, hang + 0.1 * L), M = at(0, 0.55, hang * 0.25);
  const nr = (s, l) => { let x = _n.x * 0.75 + out[0] * 0.55 + _t.x * s * 0.3 + _b.x * l * 0.3, y = _n.y * 0.75 + out[1] * 0.55 + 0.1, z = _n.z * 0.75 + out[2] * 0.55 + _t.z * s * 0.3 + _b.z * l * 0.3; const q = Math.hypot(x, y, z) || 1; return [x / q, y / q, z / q]; };
  const a = nr(-1, 0), b = nr(1, 0), c = nr(1, 1), d = nr(-1, 1), m = nr(0, 0.5), um = (u0 + u1) / 2, uM = [um, 0.55];
  W.tris('foliage', [A, B, M, B, C, M, C, D, M, D, A, M], [a, b, m, b, c, m, c, d, m, d, a, m],
    [[u0, 0], [u1, 0], uM, [u1, 0], [u1, 1], uM, [u1, 1], [u0, 1], uM, [u0, 1], [u0, 0], uM], col);
}
// A conifer's bough: it leaves the trunk, arches and droops, with side shoots getting shorter toward its tip, each
// carrying flat sprays of needles; hanging sprays under it fill the shade.
function bough(W, r, from, a, L, { rise = 0.12, dip = 0.3, th = 0.08, col, deep, size = 1, dense = 1, floor = -1e3, axis }) {
  const at = (t, side = 0) => { const d = L * t, bend = a + side; return [from[0] + Math.cos(bend) * d, Math.max(floor, from[1] + L * (rise * Math.sin(Math.min(1, t * 1.25) * 2.2) - dip * t * t * t)), from[2] + Math.sin(bend) * d]; };
  const sw = (r() - 0.5) * 0.35, pts = [0, 0.3, 0.62, 1].map((t) => at(t, sw * t));
  tube(W, pts, (t) => th * Math.pow(1 - t * 0.93, 0.8), G.barkDark, { seg: th > 0.07 ? 7 : 4, rings: 7 });
  const tint = new THREE.Color(), n = Math.max(4, Math.round((L / 0.34) * dense));
  for (let i = 0; i <= n; i++) {
    const t = 0.2 + (i / n) * 0.8, p = at(t, sw * t), side = i === n ? 0 : i % 2 ? 1 : -1, l = i === n ? 0.7 * size : Math.min(L * 0.5, (0.35 + L * 0.42 * Math.pow(1 - t, 0.7)) * (0.75 + r() * 0.5)), b = a + sw * t + side * (1.0 - t * 0.35 + (r() - 0.5) * 0.3);
    const m = Math.max(1, Math.round(l / (0.42 * size)));
    if (l > 0.8) limb(W, p, [p[0] + Math.cos(b) * l * 0.85, Math.max(floor, p[1] - l * 0.1), p[2] + Math.sin(b) * l * 0.85], th * 0.24, th * 0.06, G.barkDark, 3);
    for (let k = 0; k < m; k++) {
      const u = m === 1 ? 0 : (k / m) * l, f = [p[0] + Math.cos(b) * u, Math.max(floor, p[1] - u * 0.12 + (r() - 0.5) * 0.08), p[2] + Math.sin(b) * u], c = b + (r() - 0.5) * 0.9, sz = size * (0.8 + r() * 0.5);
      const o = [f[0] - axis[0], (f[1] - axis[1]) * 0.5, f[2] - axis[2]], q = Math.hypot(...o) || 1, out = o.map((v) => v / q);
      const tip = t * 0.5 + (k / m) * 0.5;                                               // new growth is paler, and out at the ends
      tint.copy(deep).lerp(col, 0.45 + tip * 0.85).multiplyScalar(0.85 + r() * 0.3);
      frond(W, f, [Math.cos(c), 0.1 - r() * 0.3, Math.sin(c)], sz, sz * 0.95, sz * (0.1 + r() * 0.22), tint, out, (r() - 0.5) * 0.7);
      if (k % 2 === 0) { tint.copy(deep).multiplyScalar(0.7 + r() * 0.3); frond(W, [f[0], f[1] - 0.05, f[2]], [Math.cos(c + 0.6), -0.75 - r() * 0.8, Math.sin(c + 0.6)], sz * 0.75, sz * 0.8, 0.02, tint, out, (r() - 0.5) * 1.6); }
    }
  }
}

// Tall conifer (the pines and redwoods along the edges of campus): drooping boughs of needles, all the way up.
export function conifer(W, x, z, R, { h = 16, y = 0, bare = 0.14, bark = G.barkDark } = {}) {      // bare: how much of the trunk has no boughs
  BARK = 'pine';
  const col = pick(G.dark, R).clone().multiplyScalar(1.7), r = own(x, z), deep = darker(col, 0.5), rt = 0.34 * Math.min(1.3, h / 14);
  tube(W, [[x, y - 0.1, z], [x + (r() - 0.5) * 0.25, y + h * 0.35, z + (r() - 0.5) * 0.25], [x + (r() - 0.5) * 0.2, y + h * 0.7, z + (r() - 0.5) * 0.2], [x, y + h, z]], (t) => rt * (1 - t * 0.94) + 0.01, bark, { seg: 9, rings: 18, lobe: rootLobe(r, 6, 0.7, 0.05) });
  // every bough starts at its own height, so they overlap into one ragged spire instead of a stack of rings
  const N = 58, axis = [x, y + h * 0.4, z];
  for (let i = 0; i < N; i++) {
    const t = Math.pow(i / N, 0.86), L = ((1 - t) * h * 0.19 + 0.45) * (0.72 + r() * 0.5);
    bough(W, r, [x, y + h * (bare + t * (0.96 - bare)), z], i * 2.4 + (r() - 0.5) * 0.7, L, { rise: 0.05, dip: 0.34, th: 0.02 + L * 0.013, col, deep, size: 0.75 + L * 0.13, dense: 0.62, axis });
  }
  for (let k = 0; k < 5; k++) frond(W, [x, y + h * (0.93 + k * 0.012), z], [Math.cos(k * 1.3) * 0.35, 1, Math.sin(k * 1.3) * 0.35], 0.8, 0.5, 0, col, [0, 1, 0]);
  BARK = 'bark';
}

export function crapeMyrtle(W, x, z, R, { h = 4, y = 0 } = {}) {
  const r = own(x + 1, z), cy = y + h * 0.7, pink = pick(G.pink, R), my = SEASONAL.myrtle;   // (it flowers in summer)
  // several smooth stems from one root, leaning apart
  const from = Array.from({ length: 4 }, (_, i) => {
    const a = i * 1.571 + r() * 0.8, b = [x + Math.cos(a) * 0.09, y - 0.03, z + Math.sin(a) * 0.09], t = [x + Math.cos(a) * (0.28 + r() * 0.16), y + h * (0.42 + r() * 0.08), z + Math.sin(a) * (0.28 + r() * 0.16)];
    limb(W, b, t, 0.05, 0.034, G.bark, 6); return t;
  });
  seasonal(W, (V) => { if (WINTER) branches(V, x, y + h * 0.5, z, cy, 1.2, 0.95, 0.03, G.bark); });
  { const l = SL.myrtle, a = my ? my[0] : G.leaf[0]; noteCrown(x, cy, z, 1.45, 1.1, ratio(l ? l[0] : G.leaf[0], a), ratio(l ? l[1] : pink, my ? my[1] : pink)); }
  crown(W, x, cy, z, 1.45, 1.1, () => (SEASONAL.myrtle || G.leaf)[0], { n: 9, per: 24, size: 0.6, from, th: 0.03, top: () => (SEASONAL.myrtle ? SEASONAL.myrtle[1] : pink) });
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
  const q = own(x, z), bx = (q() - 0.5) * 0.5, bz = (q() - 0.5) * 0.5;
  tube(W, [[x, y - 0.1, z], [x + bx * 0.5, y + h * 0.35, z + bz * 0.5], [x + bx * 0.6, y + h * 0.7, z + bz * 0.6], [x, y + h - 0.5, z]], (t) => 0.2 + 0.06 * (1 - t), G.palmTrunk, { seg: 10, rings: 22, lobe: (a, t) => 1 + 0.75 * Math.exp(-t * 26) + 0.03 * Math.sin(t * h * 22) });
  // the skirt: last years' fans, dead and folded down against the trunk
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4, yy = y + h - 0.9 - (i / 30) * 1.7;
    W.withM(new THREE.Matrix4().makeTranslation(x + Math.cos(a) * 0.18, yy, z + Math.sin(a) * 0.18).multiply(new THREE.Matrix4().makeRotationY(-a)).multiply(new THREE.Matrix4().makeRotationZ(-1.2 - q() * 0.22)).multiply(new THREE.Matrix4().makeScale(0.72, 0.72, 0.5)).multiply(new THREE.Matrix4().makeTranslation(0.55, 0, 0)), () => fan(W, darker(G.skirt, 0.75 + q() * 0.5)));
  }
  const cy = y + h;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + R() * 0.3;
    const up = -0.5 + R() * 1.3;               // elevation: some fronds droop, some stand up
    const m = new THREE.Matrix4().makeTranslation(x, cy - 0.6, z)
      .multiply(new THREE.Matrix4().makeRotationY(-a))
      .multiply(new THREE.Matrix4().makeRotationZ(up))
      .multiply(new THREE.Matrix4().makeTranslation(1.25, 0, 0));
    W.withM(m, () => {
      limb(W, [-1.35, 0, 0], [-0.05, 0, 0], 0.045, 0.02, G.palmTrunk, 5, 0.06);          // petiole
      fan(W, pick(G.palm, R));
    });
  }
}

// A queen palm (IMG_2400, 2401, 2403): a smooth grey ringed trunk, long arching feather fronds whose leaflets hang, dead
// ones folded down, and heavy bunches of seed under the crown.
export function queenPalm(W, x, z, { h = 11, y = 0 } = {}) {
  const r = own(x, z), bx = (r() - 0.5) * 0.4, bz = (r() - 0.5) * 0.4, grey = color('#a39d95'), rachis = color('#8f9a58');
  tube(W, [[x, y - 0.1, z], [x + bx * 0.6, y + h * 0.35, z + bz * 0.6], [x + bx, y + h * 0.7, z + bz], [x, y + h, z]], (t) => 0.15 + 0.05 * (1 - t), grey, { mat: 'conc', seg: 12, rings: Math.round(h * 4), lobe: (a, t) => 1 + 0.5 * Math.exp(-t * 30) + 0.045 * Math.sin(t * h * 12) });
  for (let i = 0; i < 14; i++) { const a = i * 2.4; limb(W, [x + Math.cos(a) * 0.1, y + h - 0.9 + (i % 5) * 0.17, z + Math.sin(a) * 0.1], [x + Math.cos(a) * 0.34, y + h - 0.1 + (i % 5) * 0.12, z + Math.sin(a) * 0.34], 0.06, 0.025, darker(G.skirt, 0.8 + r() * 0.4), 4); }   // old leaf bases
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.3, dead = i >= n - 3, up = dead ? -0.5 : 1.15 - 1.5 * (i / n), L = 3.0 + r() * 0.8, ux = Math.cos(a), uz = Math.sin(a);
    // the frond's rib: out and up, then over under its own weight
    const P = (s) => { const q = L * s, e = up - 1.35 * s; return [x + ux * q * Math.max(0.25, Math.cos(e * 0.7)), y + h + 0.1 + q * Math.sin(up) * (1 - s * 0.35) - 1.5 * s * s, z + uz * q * Math.max(0.25, Math.cos(e * 0.7))]; };
    tube(W, [P(0), P(0.3), P(0.65), P(1)], (t) => 0.032 * (1 - 0.8 * t), dead ? darker(G.skirt, 0.9) : rachis, { seg: 4, rings: 6 });
    const c0 = dead ? darker(G.skirt, 1.05) : pick(G.palm, r), m = 19;
    for (let k = 0; k < m; k++) for (const sd of [-1, 1]) {
      const s = 0.14 + 0.86 * (k + r() * 0.6) / m, p = P(s);
      blade(W, p[0], p[1], p[2], a + sd * (1.25 - 0.6 * s) + (r() - 0.5) * 0.3, 1.15 + r() * 0.5, (0.78 - 0.5 * Math.abs(s - 0.45)) * (0.85 + r() * 0.3), 0.05, darker(c0, 0.85 + r() * 0.35), 1.1, 2);
    }
  }
  for (let i = 0; i < 2; i++) {                                   // the bunches of seed
    const a = r() * 6.283, cx = x + Math.cos(a) * 0.42, cz = z + Math.sin(a) * 0.42;
    for (let k = 0; k < 46; k++) { const t = r(), q = r() * 6.283, w = 0.2 * Math.sin(Math.PI * (0.15 + 0.8 * t)); W.blob('flat', cx + Math.cos(q) * w, y + h - 0.35 - t * 0.75, cz + Math.sin(q) * w, 0.035, 0.035, 0.035, darker(color('#a08a58'), 0.75 + r() * 0.5), 0); }
  }
}
// A clipped shrub (IMG_2401, 2403): small leaves packed into a skin, green with gold patches where the new growth is.
export function clipped(W, x, z, rx, ry, rz, { y = 0, col = color('#86b23c'), gold = color('#e0d552') } = {}) {
  const r = own(x, z), n = Math.round(330 * (rx + rz) * ry * 1.6), about = [x, y, z, rx, ry], c = new THREE.Color();
  const put = (a, u, k, sz, tint) => { const q = Math.sqrt(1 - u * u); cards(W, x + Math.cos(a) * q * rx * k, y + (0.06 + u * 0.94) * ry * k, z + Math.sin(a) * q * rz * k, 0.07, 0.06, 0.07, tint, r, 2, sz, { about, shade: 0.3 }); };
  const g0 = r() * 6.283;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, a = i * 2.39996;
    const patch = Math.sin(a * 2 + g0) * Math.sin(u * 7 + g0 * 2) + (r() - 0.5) * 0.5 > 0.45 && u > 0.25;
    c.copy(patch ? gold : col).multiplyScalar(0.85 + r() * 0.3);
    put(a, u, 0.95 + r() * 0.03, 0.105, c);
  }
  for (let i = 0; i < n / 3; i++) put(i * 2.4, r(), 0.84, 0.2, c.copy(col).multiplyScalar(0.55));     // dark leaf behind, so there's no seeing through
  addCircle(x, z, Math.min(rx, rz) * 0.85, y + ry * 0.9, { climb: false });
}

// The quad's big cedar (Ethan's photos IMG_2332–2342): a short, thick trunk that forks about 3 m up into three leaning
// leaders, and a broad, irregular crown of flat, layered boughs with sky between them, held high enough for picnic tables
// to sit underneath: about 15 m across (the satellite) and 17 m tall. Drawn as it grows: one skin of bark from the roots
// into the fork, leaders that sweep out and then up, boughs that arch and droop, needles on every shoot.
export function cedar(W, x, z, R) {
  const FORK = 3.1, TOP = 17, r = own(x + 5, z + 2), bark = color('#a08f82');
  BARK = 'pine';
  for (let i = 0; i < 400; i++) R();                                                    // (the plants after it stay where they were)
  // the trunk, up to where it parts; its top is as wide as the three leaders standing in it
  tube(W, [[x, -0.12, z], [x + 0.05, 0.9, z - 0.04], [x - 0.02, 2.1, z + 0.05], [x, FORK + 0.35, z]], (t) => 0.66 - 0.16 * Math.sin(t * 2.4) + 0.05 * t, bark, { seg: 30, rings: 22, lobe: ((f) => (a, t) => f(a, t) * (1 + 0.13 * Math.cos(2 * (a - 0.9 - t * 0.5)) - 0.1 * Math.pow(Math.max(0, Math.cos(a - 2.4 - t * 0.5)), 10)))(rootLobe(r, 7, 0.62, 0.17)) });   // (two stems grown into one, a seam between them: IMG_2334)
  // the two big low limbs that leave the trunk under the fork, swing out level and then climb (IMG_2333, 2334, 2337)
  const low = [[-1.75, 2.15, 0.23, 4.9], [1.5, 2.7, 0.17, 4.3]].map(([a, y, th, out]) => {
    const p = (d, h, k = 0) => [x + Math.cos(a + k) * d, h, z + Math.sin(a + k) * d], pts = [p(0.2, y - 0.25), p(0.75, y + 0.12), p(1.7, y + 0.55, 0.05), p(2.8, y + 1.6, 0.12), p(out * 0.8, y + 3.2, 0.1), p(out, y + 5, 0.05)];
    tube(W, pts, (t) => th * (1 - t * 0.8), bark, { seg: 12, rings: 22, lobe: (q, t) => 1 + 0.05 * Math.sin(q * 3 + t * 8) }); return { a, c: _crv(pts), th };
  });
  // surface roots, running out and diving into the mulch
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + (r() - 0.5) * 0.5, L = 1.5 + r() * 1.1, b = a + (r() - 0.5) * 0.7, p = (d, c, y) => [x + Math.cos(c) * d, y, z + Math.sin(c) * d];
    tube(W, [p(0.45, a, 0.34), p(0.95, a, 0.09), p(L * 0.75, (a + b) / 2, 0.02), p(L, b, -0.12)], (t) => 0.17 * (1 - t * 0.7), bark, { seg: 8, rings: 9 });
  }
  const a0 = 0.7, leaders = [0, 1, 2].map((i) => {
    const a = a0 + i * 2.094 + (r() - 0.5) * 0.4, h = [TOP, 14.6, 13.4][i], o = [1.5, 2.6, 2.9][i], w = (r() - 0.5) * 0.5, p = (d, y, k = 0) => [x + Math.cos(a + k) * d, y, z + Math.sin(a + k) * d];
    const pts = [p(0.1, FORK - 0.9), p(0.27, FORK + 0.3), p(o * 0.42, FORK + 2.1, w * 0.4), p(o * 0.78, FORK + (h - FORK) * 0.45, w), p(o * 0.95, FORK + (h - FORK) * 0.75, w * 0.6), p(o, h, w)];
    const th = [0.4, 0.35, 0.33][i], rad = (t) => th * Math.pow(1 - t * 0.96, 0.85) + 0.015;
    tube(W, pts, rad, bark, { seg: 14, rings: 26, lobe: (q, t) => 1 + 0.06 * Math.sin(q * 3 + t * 9 + i) + 0.04 * Math.sin(q * 7 - t * 14) });
    const c = _crv(pts);
    return { a, h, rad, at: (y) => { let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (c.getPoint(m).y < y) lo = m; else hi = m; } const q = c.getPoint(lo); return [[q.x, q.y, q.z], lo]; } };
  });
  // the outline: widest in its lowest tiers, tapering to a rounded top, and not the same on every side
  const span = (y, a) => (7.3 * Math.pow(Math.max(0, 1 - (y - 4) / (TOP - 3.2)), 0.8) + 0.75) * (1 + 0.12 * Math.sin(a * 2 + 1.1) + 0.08 * Math.sin(a * 3 + y));
  const SPRAY = ['#7f9c78', '#8aa87e', '#6f9076', '#9bb07a', '#7a9a80', '#a3b484'].map(color), axis = [x, 7, z];
  const LAMP = Math.atan2(-3.6, 3.3);                                                    // the lamp post at the edge of the bed: no bough through it
  const TIERS = [4.35, 5.7, 7.0, 8.3, 9.6, 10.9, 12.2, 13.4, 14.5, 15.5, 16.3];
  TIERS.forEach((ty, t) => {
    const n = Math.round(3 + span(ty, 0) * 0.95), off = t * 2.1;
    for (let i = 0; i < n; i++) {
      const a = off + ((i + (r() - 0.5) * 0.55) / n) * 6.283, y = ty + (r() - 0.5) * 0.8;
      if (t < 1 && Math.abs(Math.atan2(Math.sin(a - LAMP), Math.cos(a - LAMP))) < 0.3) continue;
      // from the leader standing nearest that way
      const live = leaders.filter((l) => l.h > y + 0.3), L = live.reduce((b, l) => (Math.cos(l.a - a) > Math.cos(b.a - a) ? l : b), live[0]); if (!L) continue;
      const [from, u] = L.at(y - 0.25), tx = x + Math.cos(a) * span(y, a), tz = z + Math.sin(a) * span(y, a), dx = tx - from[0], dz = tz - from[2], len = Math.hypot(dx, dz) * (0.62 + r() * 0.52);   // (ragged: some boughs reach well past the rest)
      const col = pick(SPRAY, r);
      bough(W, r, from, Math.atan2(dz, dx), Math.max(0.9, len), { rise: 0.1 + r() * 0.05, dip: 0.2 + r() * 0.08, th: Math.min(L.rad(u) * 0.62, 0.035 + len * 0.021), col, deep: darker(col, 0.58), size: 0.95, dense: 0.95, floor: 3.25, axis });
    }
  });
  for (const l of low) for (let k = 0; k < 9; k++) {
    const t = 0.42 + k * 0.07, p = l.c.getPoint(t), a = l.a + (k % 2 ? 1 : -1) * (1.15 - k * 0.09) + (r() - 0.5) * 0.3, col = pick(SPRAY, r);
    bough(W, r, [p.x, p.y, p.z], a, 1.7 + r() * 1.5, { rise: 0.12, dip: 0.24, th: 0.055, col, deep: darker(col, 0.58), size: 0.9, dense: 0.95, floor: 3.25, axis });
  }
  for (const l of leaders) { const [p] = l.at(l.h - 0.2); for (let k = 0; k < 9; k++) frond(W, [p[0], p[1] - k * 0.14, p[2]], [Math.cos(k * 2.4), 0.9 - k * 0.1, Math.sin(k * 2.4)], 0.9, 0.7, 0.2, SPRAY[k % 5], [0, 1, 0]); }
}
