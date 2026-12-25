// The ground round the cedar, close up (Ethan 2026-12-24: "先做广场样板"), all of it from his photos:
//   sunken beds   the young trees stand in round holes in the slab, the bark a few cm below it and the cut edge of the
//                 concrete showing (IMG_2336, 2339); the cedar's bark is heaped a little toward its trunk (IMG_2332)
//   wear          hairline cracks, old gum, dry leaves, a small steel cover by the lamp (IMG_2334, 2335, 2339)
//   brute()       the grey plastic cans with a clear bag folded over the rim; one is chained to the painted table (IMG_2333)
//   paintedTable  the blue table: a painted concrete slab and benches on round posts, the paint chipped (IMG_2333)

import * as THREE from 'three';
import { CEDAR, CEDAR_TABLES, QUAD_SPOTS, CEDAR_CANS, LAWN_W, LAWN_E, HOLES } from './layout.js';
import { inPoly } from './geo.js';
import { SEASON, WINTER } from './season.js';

const C = (h) => new THREE.Color(h);
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
export const ZONE = 17;                              // metres round the cedar that this covers
export const inZone = (x, z, r = ZONE) => Math.hypot(x - CEDAR.x, z - CEDAR.z) < r;

const [lx0, lz0, lx1, lz1] = LAWN_W.box;
const paved = (x, z, m = 0.05) => inZone(x, z) && !inPoly(x, z, LAWN_E) && !(x > lx0 && x < lx1 && z > lz0 && z < lz1)
  && HOLES.every(([a, b, r]) => Math.hypot(x - a, z - b) > r + m);

// a flat irregular patch lying on something, y up
function patch(W, x, y, z, r, col, rnd, { n = 7, sx = 1, turn = 0, rough = 0.35, mat = 'chip' } = {}) {
  // (few corners: a chip. Many: worn paint, its edge wandering in and out, never a polygon)
  const w = n > 14 ? [2, 3, 5, 8, 13].map((f) => [f, rnd() * 6.283, (0.6 + rnd() * 0.6) / Math.sqrt(f)]) : null;
  const P = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.28319, q = r * (w ? 1 + rough * 0.4 * w.reduce((t, [f, o, k]) => t + Math.sin(a * f + o) * k, 0) : 1 - rough / 2 + rnd() * rough), u = Math.cos(a) * q * sx, v = Math.sin(a) * q; return [x + u * Math.cos(turn) - v * Math.sin(turn), y, z + u * Math.sin(turn) + v * Math.cos(turn)]; });
  const pos = [], nor = [];
  for (let i = 0; i < n; i++) { pos.push([x, y, z], P[(i + 1) % n], P[i]); nor.push([0, 1, 0], [0, 1, 0], [0, 1, 0]); }
  W.tris(mat, pos, nor, null, col);
}

export function wear(W) {
  const r = seeded(9091), Y = 0.0225;
  // the cut edge of the slab round each sunken bed
  for (const [x, z, R] of HOLES.slice(1)) {
    const pos = [], nor = [], n = 56, at = (a, y) => [x + Math.cos(a) * R, y, z + Math.sin(a) * R];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319, N = [[-Math.cos(a), 0, -Math.sin(a)], [-Math.cos(b), 0, -Math.sin(b)]];
      pos.push(at(a, -0.09), at(b, -0.09), at(b, 0.021), at(a, -0.09), at(b, 0.021), at(a, 0.021)); nor.push(N[0], N[1], N[1], N[0], N[1], N[0]);
    }
    const soil = [], sn = [];                         // earth splashed up it, higher in places
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319, h = (q) => -0.035 + 0.012 * Math.sin(q * 5 + x) + 0.01 * Math.sin(q * 11 + z), q = (t, y) => [x + Math.cos(t) * (R - 0.003), y, z + Math.sin(t) * (R - 0.003)];
      soil.push(q(a, -0.09), q(b, -0.09), q(b, h(b)), q(a, -0.09), q(b, h(b)), q(a, h(a))); for (let k = 0; k < 6; k++) sn.push([-Math.cos(a), 0, -Math.sin(a)]); }
    W.tris('line', pos, nor, null, C('#8f887d')); W.tris('line', soil, sn, null, C('#4a3c30'));
  }
  if (WINTER) return;                                 // (the rest is under the snow)
  // hairline cracks: they start at a bed or a joint and wander off
  for (let k = 0; k < 13; k++) {
    let a = r() * 6.283, x, z;
    if (k < 6) { const h = HOLES[k % HOLES.length]; x = h[0] + Math.cos(a) * (h[2] + 0.02); z = h[1] + Math.sin(a) * (h[2] + 0.02); }
    else { x = (r() - 0.5) * 26; z = (r() - 0.6) * 24; }
    let w = 0.0022 + r() * 0.0022; const n = 10 + (r() * 22 | 0), col = C('#5f5a52');
    for (let i = 0; i < n; i++) {
      a += (r() - 0.5) * 0.9; const L = 0.05 + r() * 0.13, x1 = x + Math.cos(a) * L, z1 = z + Math.sin(a) * L, w1 = w * (i === n - 1 ? 0.1 : 0.8 + r() * 0.4);
      if (!paved(x1, z1, 0)) break;
      const px = -Math.sin(a), pz = Math.cos(a), A = [x + px * w, Y, z + pz * w], B = [x - px * w, Y, z - pz * w], D = [x1 - px * w1, Y, z1 - pz * w1], E = [x1 + px * w1, Y, z1 + pz * w1], U = [0, 1, 0];
      W.tris('chip', [A, E, D, A, D, B], [U, U, U, U, U, U], null, col);
      if (r() < 0.1) { patch(W, x1, Y, z1, 0.012 + r() * 0.02, C('#7a746a'), r, { n: 5 }); a += r() < 0.5 ? 0.5 : -0.5; }
      x = x1; z = z1; w = w1;
    }
  }
  // old gum, trodden flat: thickest where people sit
  const seats = [...CEDAR_TABLES, ...QUAD_SPOTS.filter(([x, z]) => inZone(x, z))], GUM = ['#6d6962', '#5c5852', '#7d7870', '#857a74', '#4f4c47'].map(C);
  for (let i = 0; i < 420; i++) {
    const s = seats[(r() * seats.length) | 0], near = i % 3, a = r() * 6.283, d = 0.9 + r() * 1.9;
    const x = near ? s[0] + Math.cos(a) * d : (r() - 0.5) * 30, z = near ? s[1] + Math.sin(a) * d : (r() - 0.6) * 28;
    if (paved(x, z)) patch(W, x, Y, z, 0.007 + r() * r() * 0.018, GUM[(r() * 5) | 0], r, { n: 7, sx: 0.8 + r() * 0.5, turn: r() * 3 });
  }
  // dry leaves: blown against the beds and under the tables, more of them in autumn
  const LEAF = (SEASON === 'autumn' ? ['#b5612a', '#c98a35', '#8f4326', '#a87b3c', '#d0a043'] : SEASON === 'spring' ? ['#e8c6cd', '#d9b98a', '#a98c5a', '#efdcdc', '#8f8a4a'] : ['#a98c5a', '#c2a878', '#8a6b40', '#94894a', '#b59a68']).map(C);
  for (let i = 0; i < (SEASON === 'autumn' ? 620 : 240); i++) {
    const h = i % 4 ? HOLES[(r() * HOLES.length) | 0] : [...seats[(r() * seats.length) | 0], 0.4], a = r() * 6.283, d = h[2] + r() * r() * 2.6, x = h[0] + Math.cos(a) * d, z = h[1] + Math.sin(a) * d;
    fall(x, z);
  }
  for (const [x, z, R] of HOLES.slice(1)) for (let i = 0; i < (SEASON === 'autumn' ? 46 : 20); i++) { const a = r() * 6.283, d = 0.15 + Math.sqrt(r()) * (R - 0.2); fall(x + Math.cos(a) * d, z + Math.sin(a) * d, -0.055 + 0.06 * Math.max(0, 1 - (d / R) * 1.3) + 0.006); }
  function fall(x, z, y0) {
    if (y0 === undefined && !paved(x, z, -0.02)) return;
    const Y = y0 ?? 0.0225;
    // a leaf: two halves folded along its midrib, its tip and one edge curled off the ground
    const L = 0.022 + r() * 0.022, w = L * (0.42 + r() * 0.2), b = r() * 6.283, c = Math.cos(b), s = Math.sin(b), f = 0.006 + r() * 0.014, q = (u, v, y) => [x + u * c - v * s, Y + y, z + u * s + v * c];
    const col = LEAF[(r() * 5) | 0].clone().multiplyScalar(0.8 + r() * 0.35), T0 = q(-L, 0, 0.003), T1 = q(L, 0, f * 1.2), M = q(0, 0, 0.001), A = q(0.42 * L, w * 0.8, f), A2 = q(-0.3 * L, w, f * 0.8), B = q(0.42 * L, -w * 0.8, f * 0.7), B2 = q(-0.3 * L, -w, f * 0.6), n1 = [-0.2 * s, 0.96, 0.2 * -c], n2 = [0.2 * s, 0.96, 0.2 * c];
    W.tris('coat', [T0, A2, M, M, A2, A, M, A, T1, T0, M, B2, M, B, B2, M, T1, B], [...Array(9).fill(n1), ...Array(9).fill(n2)], null, col);
  }
  // the small steel cover in the slab by the lamp (IMG_2335)
  W.with(4.7, 0, -5.0, 0, () => {
    const U = [0, 1, 0], quad = (x0, z0, x1, z1, y, col) => W.tris('chip', [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z1], [x1, y, z0], [x0, y, z0]], [U, U, U, U, U, U], null, col);
    quad(-0.26, -0.18, 0.26, 0.18, Y, C('#4b4843')); quad(-0.245, -0.165, 0.245, 0.165, Y + 0.002, C('#7f7c76'));
    for (let i = -5; i <= 5; i++) quad(i * 0.042 - 0.008, -0.13, i * 0.042 + 0.008, 0.13, Y + 0.004, C('#55524d'));
  });
}

// A round grey plastic can with a clear bag folded over its rim.
export function brute(W, x, z, col = C('#6f7a86')) {
  const r = seeded(Math.abs(Math.round(x * 311 + z * 173)) + 7), n = 84, H = 0.74;
  W.cyl('coat', x, 0.0, z, 0.236, 0.24, 0.03, 26, col.clone().multiplyScalar(0.8)); W.cyl('coat', x, 0.03, z, 0.238, 0.28, H - 0.03, 26, col, { top: false });
  W.cyl('coat', x, H - 0.13, z, 0.291, 0.293, 0.025, 26, col, { top: false, bottom: true }); W.cyl('coat', x, H - 0.02, z, 0.302, 0.302, 0.04, 26, col, { top: false, bottom: true });
  const turn = r() * 6.283;                           // its two moulded handles
  for (const s of [0, Math.PI]) W.with(x + Math.cos(turn + s) * 0.305, H - 0.075, z + Math.sin(turn + s) * 0.305, -(turn + s), () => W.box('coat', 0, 0, 0, 0.05, 0.085, 0.15, col));
  const bag = C('#bcc4c8'), ph = Array.from({ length: 9 }, () => r() * 6.283), fold = (q, k) => 0.5 + 0.5 * (0.45 * Math.sin(q * 7 + ph[k]) + 0.33 * Math.sin(q * 13 + ph[k + 3]) + 0.22 * Math.sin(q * 29 + ph[k + 6])), wob = Array.from({ length: n }, (_, i) => { const q = (i / n) * 6.28319; return [fold(q, 0), fold(q, 1), fold(q, 2)]; });
  // the bag's own shape, from inside the can, over the rim and down the outside, crumpled all the way
  const row = (R, y, kr, ky) => wob.map(([a, b, c], i) => { const q = (i / n) * 6.28319, R1 = R + (a - 0.5) * kr, h = y + (b * 0.7 + c * 0.3 - 0.5) * ky; return [x + Math.cos(q) * R1, h, z + Math.sin(q) * R1]; });
  const rows = [row(0.13, 0.42, 0.1, 0.12), row(0.255, H - 0.12, 0.03, 0.05), row(0.288, H + 0.02, 0.01, 0.012), row(0.312, H + 0.028, 0.012, 0.014), row(0.33, H - 0.02, 0.03, 0.03), row(0.338, H - 0.075, 0.035, 0.075)];
  const pos = [], nor = [], N = (A, B, D) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m) || 1; return m.map((e) => e / l); };
  for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = rows[k][i], B = rows[k][j], D = rows[k + 1][j], E = rows[k + 1][i];
    const g = (kk, ii) => { const k0 = Math.max(0, kk - 1), k1 = Math.min(rows.length - 1, kk + 1), a = rows[kk][(ii + n - 1) % n], b = rows[kk][(ii + 1) % n], c = rows[k0][ii], d = rows[k1][ii]; return N([0, 0, 0], [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]); };
    const NA = g(k, i), NB = g(k, j), ND = g(k + 1, j), NE = g(k + 1, i);
    pos.push(A, B, D, A, D, E); nor.push(NA, NB, ND, NA, ND, NE);
  }
  W.tris('coat', pos, nor, null, bag);
  patch(W, x, 0.44, z, 0.17, C('#6f6a62'), r, { n: 9, mat: 'coat' });
}

// a slab with round corners and an eased top edge
function slab(W, y0, y1, l, w, cz, col) {
  const pts = (k, r) => { const P = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 5; i++) { const a = (a0 + i / 5) * Math.PI / 2; P.push([sx * (l / 2 - r) + Math.cos(a) * (r - k), cz + sz * (w / 2 - r) + Math.sin(a) * (r - k)]); } return P; };
  const e = 0.014, r = Math.min(0.1, w * 0.3), out = pts(0, r), ins = pts(e, r), n = out.length, pos = [], nor = [], c = [0, cz];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = out[i], B = out[j], a = ins[i], b = ins[j], m = [(A[0] + B[0]) / 2 - (a[0] + b[0]) / 2, (A[1] + B[1]) / 2 - (a[1] + b[1]) / 2], q = Math.hypot(...m) || 1, N = [m[0] / q, 0, m[1] / q], K = [N[0] * 0.7, 0.71, N[2] * 0.7], U = [0, 1, 0];
    pos.push([A[0], y0, A[1]], [B[0], y1 - e, B[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], [A[0], y1 - e, A[1]], [B[0], y1 - e, B[1]]); for (let k = 0; k < 6; k++) nor.push(N);
    pos.push([A[0], y1 - e, A[1]], [b[0], y1, b[1]], [B[0], y1 - e, B[1]], [A[0], y1 - e, A[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]); nor.push(N, U, N, N, U, U);
    pos.push([c[0], y1, c[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]); nor.push(U, U, U);
    pos.push([c[0], y0, c[1]], [A[0], y0, A[1]], [B[0], y0, B[1]]); nor.push([0, -1, 0], [0, -1, 0], [0, -1, 0]);
  }
  W.tris('coat', pos, nor, null, col);
}

export function paintedTable(W, x, z, rot, len) {
  const r = seeded(515), blue = C('#3d7dcb'), post = C('#5b9ede'), white = C('#e9ebea'), dark = C('#23262d'), cream = C('#e6d3a8'), bare = C('#b9b6ae');
  W.with(x, 0, z, rot, () => {
    slab(W, 0.68, 0.78, len, 0.78, 0, blue);
    for (const s of [-1, 1]) slab(W, 0.385, 0.47, len, 0.32, s * 0.7, blue);
    for (const sx of [-0.6, 0.6]) {
      W.cyl('coat', sx, 0, 0, 0.125, 0.125, 0.69, 24, post); for (const s of [-1, 1]) W.cyl('coat', sx, 0, s * 0.7, 0.085, 0.085, 0.39, 20, post);
      if (!WINTER) for (const [q, R] of [[0, 0.165], [-0.7, 0.12], [0.7, 0.12]]) patch(W, sx, 0.0225, q, R, C('#c3cdd6'), r, { n: 15, rough: 0.25 });      // paint slopped round the foot
    }
    if (WINTER) return;
    // what's painted on it: white and blue at one end, near black with a pale oval at the other, the benches mostly white
    const on = (px, y, pz, R, c, o) => patch(W, px, y, pz, R, c, r, { mat: 'chip', ...o });
    on(0.44, 0.7812, 0, 0.36, dark, { n: 56, sx: 1.25, rough: 0.05 }); on(0.42, 0.7824, 0.02, 0.15, cream, { n: 48, sx: 1.7, rough: 0.05 }); on(0.42, 0.7834, 0.02, 0.1, white, { n: 48, sx: 1.6, rough: 0.12 });
    on(-0.5, 0.7812, 0.08, 0.24, white, { n: 64, sx: 1.3, rough: 0.4 }); on(-0.3, 0.7822, -0.16, 0.13, C('#7db4e6'), { n: 48, sx: 1.8, rough: 0.4 }); 
    for (const s of [-1, 1]) { on(-0.36, 0.4712, s * 0.7, 0.112, white, { n: 90, sx: 4.0, rough: 0.22 }); on(0.47, 0.4714, s * 0.7, 0.105, white, { n: 80, sx: 2.9, rough: 0.28 }); on(0.12, 0.472, s * 0.7, 0.05, C('#7db4e6'), { n: 40, sx: 2.4, rough: 0.5 }); }
    // chipped down to the concrete, mostly along the edges
    for (let i = 0; i < 90; i++) { const bench = i % 3, s = i % 2 ? 1 : -1, w = bench ? 0.15 : 0.375, e = r() < 0.7 ? (r() < 0.5 ? -1 : 1) * (w - 0.012) : (r() * 2 - 1) * w; on((r() - 0.5) * (len - 0.14), bench ? 0.4722 : 0.7842, (bench ? s * 0.7 : 0) + e, 0.004 + r() * r() * 0.02, r() < 0.7 ? bare : white, { n: 6, sx: 1.5, rough: 0.7 }); }
  });
}

// The chain from the table's post to the can beside it (IMG_2333), hanging in its own curve.
export function chain(W, a, b, sag = 0.16) {
  const steel = C('#8d9196'), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + sag * 0.6, n = Math.round(L / 0.034), p = (t) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t);
  for (let i = 0; i < n; i++) {
    const A = p((i - 0.12) / n), B = p((i + 1.12) / n), d = B.clone().sub(A).normalize(), side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(); if (i % 2) side.cross(d);
    side.multiplyScalar(0.0085);
    for (const s of [-1, 1]) W.rod('steel', A.clone().addScaledVector(side, s).toArray(), B.clone().addScaledVector(side, s).toArray(), 0.0055, steel);
  }
}
