// The parking lot in front of the school (IMG_2402, IMG_2403, both taken from the flagpole): crisp painted lines, real curbs,
// the solar carports, the hatched corner with its yellow posts, the signs, the school's sign out by Monroe Street, and cars.
//   lines      thin painted strips on the asphalt, with worn edges (the painted ground map is too coarse to hold them)
//   carports() one slope, 5.7 m up on Monroe's side and 3.2 on the school's (measured off IMG_2403), on a row of blue-grey
//              columns standing on concrete piers, two stalls apart
//   car()      plain cars of no make, a body drawn through a dozen cross-sections, glass, wheels, lamps
// The photos were taken on a school day with cones and orange posts out for road works: those are left out.

import * as THREE from 'three';
import { color, rng } from './geo.js';
import { CARPORTS, LOTS } from './layout.js';
import { grassTuft, flax } from './nature.js';
import { addBox, addCircle } from './collide.js';
import { WINTER, seasonal } from './season.js';

const WHITE = color('#dcdcd6'), YELLOW = color('#dca928'), RED = color('#a63d3a'), TAR = color('#33363a');
const STEEL = color('#7c868f'), STEEL_D = color('#626c75'), UNDER = color('#3d4348'), CONC = color('#cfcac0');
const UP = [0, 1, 0], Y = 0.012;
const under = (col) => (WINTER ? col.clone().lerp(color('#dfe3e8'), 0.8) : col);       // paint shows faintly through the snow

// ── paint ──
function strip(W, x0, z0, x1, z1, w, col, y = Y, hide = false) {      // hide: gone under the snow
  const l = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / l) * w / 2, nz = ((x1 - x0) / l) * w / 2;
  const a = [x0 + nx, y, z0 + nz], b = [x1 + nx, y, z1 + nz], c = [x1 - nx, y, z1 - nz], d = [x0 - nx, y, z0 - nz];
  seasonal(W, (W) => { if (!hide || !WINTER) W.tris('chip', [a, b, c, a, c, d], [UP, UP, UP, UP, UP, UP], null, under(col)); });
}
// a line laid in lengths, each a little more or less worn than the next
function line(W, x0, z0, x1, z1, col, R, w = 0.1) {
  const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.8));
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n; strip(W, x0 + (x1 - x0) * a, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, z0 + (z1 - z0) * b, w, col.clone().multiplyScalar(0.8 + R() * 0.2));
  }
}
function shape(W, x, z, rot, pts, col, hide = false) {              // a flat shape (fan from its first point), drawn pointing to -z
  const c = Math.cos(rot), s = Math.sin(rot), at = ([a, b]) => [x + a * c - b * s, Y, z + a * s + b * c];
  seasonal(W, (W) => { if (!hide || !WINTER) for (let i = 1; i + 1 < pts.length; i++) W.tris('chip', [at(pts[0]), at(pts[i + 1]), at(pts[i])], [UP, UP, UP], null, under(col)); });
}
function arrow(W, x, z, rot, col) { shape(W, x, z, rot, [[-0.09, 1.3], [0.09, 1.3], [0.09, -0.2], [-0.09, -0.2]], col); shape(W, x, z, rot, [[0, -1.2], [-0.42, -0.15], [0.42, -0.15]], col); }

// ── curbs ──
// A rounded lip of concrete along a line, cast in lengths; `paint` colours it.
export function curb(W, pts, paint = null) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3)), rot = -Math.atan2(z1 - z0, x1 - x0);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, l = L / n;
      W.with(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, rot, () => {
        const c = paint || CONC, a = -l / 2 + 0.006, b = l / 2 - 0.006, P = [[0.09, 0], [0.085, 0.075], [0.06, 0.1], [-0.06, 0.1], [-0.085, 0.075], [-0.09, 0]], N = [[1, 0.1], [0.9, 0.45], [0.3, 0.95], [-0.3, 0.95], [-0.9, 0.45], [-1, 0.1]];
        for (let j = 0; j + 1 < P.length; j++) {
          const [p, u] = P[j], [q, v] = P[j + 1], m = [0, N[j][1], N[j][0]], o = [0, N[j + 1][1], N[j + 1][0]];
          W.tris('conc', [[a, u, p], [b, u, p], [b, v, q], [a, u, p], [b, v, q], [a, v, q]], [m, m, o, m, o, o], null, c);
        }
      });
    }
  }
}
export const arc = (x, z, r, a0, a1, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });

// ── the carports ──
function carport(W, x0, z0, x1, z1) {
  const mz = (z0 + z1) / 2, yN = 5.7, yS = 3.2, at = (z) => yN + ((yS - yN) * (z - z0)) / (z1 - z0), th = 0.34;
  const tilt = [0, 1, (yN - yS) / (z1 - z0)], len = Math.hypot(...tilt), n = tilt.map((v) => v / len);
  const slope = (mat, a, b, u, v, d, col, flip, uv) => {          // a sheet lying d above the deck's line
    const p = [[a, at(v) + d, v], [b, at(v) + d, v], [b, at(u) + d, u], [a, at(u) + d, u]], t = uv || [[0, 0], [0, 0], [0, 0], [0, 0]];
    const m = flip ? n.map((q) => -q) : n, o = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    W.tris(mat, o.map((k) => p[k]), o.map(() => m), o.map((k) => t[k]), col);
  };
  // the panels on top, in rows with a gap between, over the deck
  for (let k = 0; k < 7; k++) { const u = z0 + 0.14 + k * (z1 - z0 - 0.28) / 7, v = u + (z1 - z0 - 0.28) / 7 - 0.06, d = (v - u) * len; slope('solar', x0 + 0.12, x1 - 0.12, u, v, 0.09, color('#ffffff'), false, [[0, 0], [x1 - x0 - 0.24, 0], [x1 - x0 - 0.24, d], [0, d]]); }
  slope('coat', x0, x1, z0, z1, 0.02, STEEL_D, false); slope('coat', x0, x1, z0, z1, 0, UNDER, true);
  // a deep edge all round, in lengths
  const eave = (z, s) => { const y = at(z); W.box('coat', (x0 + x1) / 2, y - th / 2 + 0.1, z + s * 0.03, x1 - x0 + 0.12, th, 0.06, STEEL); for (let x = x0 + 3; x < x1 - 1; x += 3.05) W.box('coat', x, y - th / 2 + 0.1, z + s * 0.045, 0.05, th + 0.012, 0.06, STEEL_D); };
  eave(z0, -1); eave(z1, 1);
  const along = (x, h, w, dy, col, za = z0, zb = z1) => {        // a beam following the slope
    const a = at(za) + dy, b = at(zb) + dy, o = w / 2;
    for (const s of [-1, 1]) W.quad('coat', ...(s > 0 ? [[x + o, b - h, zb], [x + o, a - h, za], [x + o, a, za], [x + o, b, zb]] : [[x - o, a - h, za], [x - o, b - h, zb], [x - o, b, zb], [x - o, a, za]]), col);
    W.quad('coat', [x - o, a - h, za], [x + o, a - h, za], [x + o, b - h, zb], [x - o, b - h, zb], col);
  };
  for (const [x, s] of [[x0, -1], [x1, 1]]) { along(x + s * 0.03, th, 0.06, 0.1, STEEL); for (let z = z0 + 3; z < z1 - 1; z += 3.05) W.box('coat', x + s * 0.045, at(z) - th / 2 + 0.1, z, 0.06, th + 0.012, 0.05, STEEL_D); }
  // purlins under the deck
  for (let k = 1; k < 9; k++) { const z = z0 + (k * (z1 - z0)) / 9, y = at(z); W.box('coat', (x0 + x1) / 2, y - 0.1, z, x1 - x0 - 0.1, 0.2, 0.07, STEEL_D, 0, new Set(['top'])); W.box('coat', (x0 + x1) / 2, y - 0.195, z + 0.05, x1 - x0 - 0.1, 0.012, 0.1, STEEL_D, 0, new Set(['top'])); }
  // the columns: a beam under the purlins, deep over the column and thin at its tips; the column flares to meet it
  for (let x = x0 + 1.4; x < x1 - 1; x += 5.5) {
    const o = 0.13, yb = at(mz) - 0.2, tip = 0.22, deep = 0.72, J = [[z0 + 0.3, tip], [mz - 0.6, deep], [mz + 0.6, deep], [z1 - 0.3, tip]];
    for (let i = 0; i < 3; i++) {
      const [za, ha] = J[i], [zb, hb] = J[i + 1], a = at(za) - 0.2, b = at(zb) - 0.2;
      W.quad('coat', [x + o, b - hb, zb], [x + o, a - ha, za], [x + o, a, za], [x + o, b, zb], STEEL); W.quad('coat', [x - o, a - ha, za], [x - o, b - hb, zb], [x - o, b, zb], [x - o, a, za], STEEL);
      W.quad('coat', [x - o - 0.05, a - ha, za], [x + o + 0.05, a - ha, za], [x + o + 0.05, b - hb, zb], [x - o - 0.05, b - hb, zb], STEEL_D);
    }
    for (const z of [z0 + 0.3, z1 - 0.3]) W.box('coat', x, at(z) - 0.2 - tip / 2, z, o * 2, tip, 0.03, STEEL);
    const top = yb - deep + 0.12, c = 0.18, f = 0.32;
    W.slab('coat', x - c, mz - c, x + c, mz + c, 0.8, top - 0.45, STEEL);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {      // the flare, and a plate under the beam
      const P = (k, r, y) => dx ? [x + dx * r, y, mz + k * r * dx * -1] : [x + k * r * dz, y, mz + dz * r];
      W.quad('coat', P(-1, c, top - 0.46), P(1, c, top - 0.46), P(1, f, top - 0.02), P(-1, f, top - 0.02), STEEL);
    }
    W.slab('coat', x - f - 0.02, mz - f - 0.02, x + f + 0.02, mz + f + 0.02, top - 0.03, top + 0.02, STEEL_D);
    W.slab('conc', x - 0.31, mz - 0.31, x + 0.31, mz + 0.31, 0, 0.8, CONC); W.slab('steel', x - 0.25, mz - 0.25, x + 0.25, mz + 0.25, 0.8, 0.825, STEEL_D);
    for (const a of [-1, 1]) for (const b of [-1, 1]) W.cyl('steel', x + a * 0.215, 0.825, mz + b * 0.215, 0.018, 0.018, 0.05, 6, color('#9aa3ab'));
    addBox(x - 0.31, mz - 0.31, x + 0.31, mz + 0.31);
  }
}

// ── cars ──
// Each kind: how long; body stations [along 0 rear … 1 front, underside, top edge, half width]; the cabin's foot and roof along
// the car, its height, and half widths at the roof.
const KINDS = {
  sedan: { L: 4.65, roof: [0.13, 0.31, 0.55, 0.755], h: 1.44, rw: 0.56, hood: 0, body: [[0, 0.34, 0.93, 0.76], [0.006, 0.3, 0.975, 0.81], [0.05, 0.25, 1.0, 0.87], [0.18, 0.24, 1.02, 0.9], [0.45, 0.22, 0.97, 0.91], [0.7, 0.22, 0.94, 0.9], [0.82, 0.24, 0.87, 0.885], [0.92, 0.24, 0.8, 0.86], [0.985, 0.25, 0.73, 0.8], [1, 0.28, 0.67, 0.72]] },
  hatch: { L: 4.25, roof: [0.02, 0.17, 0.55, 0.77], h: 1.52, rw: 0.58, body: [[0, 0.34, 1.01, 0.77], [0.006, 0.3, 1.04, 0.81], [0.05, 0.25, 1.05, 0.86], [0.2, 0.24, 1.03, 0.89], [0.45, 0.22, 0.98, 0.9], [0.7, 0.22, 0.96, 0.89], [0.83, 0.24, 0.9, 0.875], [0.92, 0.24, 0.84, 0.85], [0.985, 0.25, 0.77, 0.79], [1, 0.28, 0.71, 0.71]] },
  suv: { L: 4.8, roof: [0.015, 0.11, 0.56, 0.735], h: 1.75, rw: 0.63, body: [[0, 0.4, 1.12, 0.84], [0.006, 0.36, 1.15, 0.88], [0.05, 0.32, 1.16, 0.93], [0.2, 0.31, 1.14, 0.94], [0.45, 0.29, 1.12, 0.95], [0.7, 0.29, 1.1, 0.94], [0.84, 0.31, 1.04, 0.93], [0.93, 0.31, 0.99, 0.91], [0.988, 0.32, 0.93, 0.86], [1, 0.35, 0.87, 0.79]] },
};
const RING = [[0.9, 0], [0.985, 0.12], [1, 0.4], [0.985, 0.7], [0.955, 0.86], [0.86, 0.965], [0.5, 1.01], [0, 1.025]];     // half a section, foot to middle of the top
export function car(W, x, z, rot, kind, paint) {
  const K = KINDS[kind], L = K.L, B = K.body, GLASS = color('#1d2125'), DARKC = color('#17191c'), wr = kind === 'suv' ? 0.36 : 0.32;
  const station = (s) => { let i = 0; while (i < B.length - 2 && B[i + 1][0] < s) i++; const [a, b] = [B[i], B[i + 1]], k = (s - a[0]) / (b[0] - a[0]); return a.map((v, j) => v + (b[j] - v) * k); };
  const pt = (st, j, side) => { const [s, y0, y1, w] = st, [u, v] = RING[j]; return [side * u * w, y0 + (y1 - y0) * v, (s - 0.5) * L]; };
  W.with(x, 0, z, rot, () => {
    // the body's skin, both sides, with its normals averaged between neighbours so it shines as one sheet
    const SS = []; for (let i = 0; i + 1 < B.length; i++) { const n = B[i + 1][0] - B[i][0] > 0.15 ? 2 : 1; for (let k = 0; k < n; k++) SS.push(station(B[i][0] + ((B[i + 1][0] - B[i][0]) * k) / n + 1e-6)); } SS.push(B[B.length - 1]);
    const V3 = (a) => new THREE.Vector3(...a), J = RING.length;
    for (const side of [-1, 1]) {
      const P = SS.map((st) => RING.map((_, j) => pt(st, j, side)));
      const N = P.map((row, i) => row.map((_, j) => {
        const u = V3(P[Math.min(i + 1, P.length - 1)][j]).sub(V3(P[Math.max(i - 1, 0)][j])), v = V3(row[Math.min(j + 1, J - 1)]).sub(V3(row[Math.max(j - 1, 0)]));
        const q = u.cross(v).multiplyScalar(-side).normalize(); if (j === J - 1) { q.x = 0; q.normalize(); } return q.toArray();
      }));
      const pos = [], nor = [], posD = [], norD = [];
      for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < J; j++) {
        const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], o = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const k of o) { (j ? pos : posD).push(P[q[k][0]][q[k][1]]); (j ? nor : norD).push(N[q[k][0]][q[k][1]]); }
      }
      W.tris('car', pos, nor, null, paint); W.tris('car', posD, norD, null, DARKC);
      for (const [i, d] of [[0, -1], [P.length - 1, 1]]) { const p = [], m = []; const c = [0, (SS[i][1] + SS[i][2]) / 2, (SS[i][0] - 0.5) * L]; { const f = [0, SS[i][1], c[2]]; p.push(...(side * d > 0 ? [c, f, P[i][0]] : [c, P[i][0], f])); m.push([0, 0, d], [0, 0, d], [0, 0, d]); } for (let j = 0; j + 1 < J; j++) { const t = side * d > 0 ? [c, P[i][j], P[i][j + 1]] : [c, P[i][j + 1], P[i][j]]; p.push(...t); m.push([0, 0, d], [0, 0, d], [0, 0, d]); } W.tris('car', p, m, null, paint); }
      W.quad('car', ...(side > 0 ? [[0, 0.3, -L * 0.48], [P[2][0][0], 0.3, -L * 0.48], [P[2][0][0], 0.3, L * 0.47], [0, 0.3, L * 0.47]] : [[P[2][0][0], 0.3, -L * 0.48], [0, 0.3, -L * 0.48], [0, 0.3, L * 0.47], [P[2][0][0], 0.3, L * 0.47]]), DARKC);
      // sills and bumpers in black, the gaps round the doors, handles, a mirror
      const skin = (s, t) => { const [, y0, y1, w] = station(s), y = y0 + (y1 - y0) * t; let j = 0; while (j < J - 2 && RING[j + 1][1] < t) j++; const k = (t - RING[j][1]) / (RING[j + 1][1] - RING[j][1]); return [side * (RING[j][0] + (RING[j + 1][0] - RING[j][0]) * k) * w, y, (s - 0.5) * L]; };
      const gap = (a, b, w = 0.007) => { const n = 5; for (let i = 0; i < n; i++) { const f = (k) => skin(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n), p = f(i), q = f(i + 1), e = side * 0.004, dz = Math.abs(q[2] - p[2]) > Math.abs(q[1] - p[1]) ? 0 : w, dy = dz ? 0 : w; const c = [[p[0] + e, p[1] - dy, p[2] - dz], [p[0] + e, p[1] + dy, p[2] + dz], [q[0] + e, q[1] + dy, q[2] + dz], [q[0] + e, q[1] - dy, q[2] - dz]]; const m = [side, 0, 0]; W.tris('car', [c[0], c[1], c[2], c[0], c[2], c[3], c[0], c[2], c[1], c[0], c[3], c[2]], Array(12).fill(m), null, DARKC); } };
      const D = kind === 'sedan' ? [0.3, 0.48, 0.67] : kind === 'suv' ? [0.29, 0.47, 0.665] : [0.27, 0.47, 0.67];
      for (const s of D) gap([s, 0.14], [s, 0.9]); gap([D[0], 0.14], [D[2], 0.14]);
      for (const s of [D[0] + 0.045, D[1] + 0.045]) { const p = skin(s, 0.76); W.box('car', p[0] + side * 0.008, p[1], p[2], 0.02, 0.028, 0.17, paint); }
      const mp = skin(K.roof[3] - 0.045, 0.94); W.box('car', mp[0] + side * 0.12, mp[1] + 0.1, mp[2], 0.19, 0.13, 0.1, paint); W.box('car', mp[0] + side * 0.02, mp[1] + 0.05, mp[2], 0.1, 0.04, 0.05, DARKC);
      // lamps wrapping the corners
      const patch = (s0, s1, t0, t1, col) => {
        const n = 6, m = 4, at = (i, j) => { const u = s0 + ((s1 - s0) * i) / n, p = skin(u, t0 + ((t1 - t0) * j) / m); return [p[0] + side * 0.012, p[1], p[2] + (u > 0.5 ? 1 : -1) * 0.006]; }, p = [], q = [], o = [side * 0.8, 0.2, s0 > 0.5 ? 0.55 : -0.55];
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = at(i, j), b = at(i + 1, j), c2 = at(i + 1, j + 1), d = at(i, j + 1); p.push(...(side < 0 ? [a, b, c2, a, c2, d] : [a, c2, b, a, d, c2])); for (let k = 0; k < 6; k++) q.push(o); }
        W.tris('car', p, q, null, col);
      };
      // (each lamp goes round the corner: a patch on the flank and a plate on the flat of the nose or tail)
      const plate = (d, x0, x1, t0, t1, col, e = 0.008) => { const st = d > 0 ? B[B.length - 1] : B[0], y = (t) => st[1] + (st[2] - st[1]) * t, zz = d * (L / 2 + e), q = [[side * x0, y(t0), zz], [side * x1, y(t0), zz], [side * x1, y(t1), zz], [side * x0, y(t1), zz]], o = side * d > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; W.tris('car', o.map((k) => q[k]), Array(6).fill([0, 0, d]), null, col); };
      const nose = B[B.length - 1][3], tail = B[0][3], RL = color('#7d1518'), FL = color('#c9ced2');
      patch(0.0005, 0.045, 0.6, 0.86, RL); plate(-1, tail * 0.62, tail * 0.985, 0.6, 0.86, RL); patch(0.945, 0.9995, 0.64, 0.86, FL); plate(1, nose * 0.6, nose * 0.985, 0.64, 0.86, FL);
      plate(1, nose * 0.66, nose * 0.8, 0.68, 0.82, color('#5b6268'), 0.011); plate(1, 0, nose * 0.56, 0.6, 0.82, DARKC); plate(1, 0, nose * 0.8, 0.08, 0.34, DARKC); plate(-1, 0, nose * 0.8, 0.02, 0.2, DARKC);
      for (const t of [0.66, 0.71, 0.76]) plate(1, 0, nose * 0.55, t, t + 0.012, color('#6d7276'), 0.012);
      // wheels in dark arches
      for (const s of [0.19, 0.815]) {
        const px = side * station(s)[3], cz = (s - 0.5) * L, ring = (r0, r1, xx, col, mat, yy = wr, n = 22) => { const p = [], m = []; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, q = [[r0, a], [r1, a], [r1, b], [r0, b]].map(([r, t]) => [xx, yy + Math.sin(t) * r, cz + Math.cos(t) * r]); for (const k of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { p.push(q[k]); m.push([side, 0, 0]); } } W.tris(mat, p, m, null, col); };
        ring(0, wr + 0.065, px + side * 0.004, DARKC, 'car', wr + 0.01);
        const o = px + side * 0.012; { const p = [], m = []; for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.2832, b = ((i + 1) / 22) * 6.2832, q = [[o, a], [o - side * 0.2, a], [o - side * 0.2, b], [o, b]].map(([xx, t]) => [xx, wr + Math.sin(t) * wr, cz + Math.cos(t) * wr]), c = [a, a, b, b].map((t) => [0, Math.sin(t), Math.cos(t)]); for (const k of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { p.push(q[k]); m.push(c[k]); } } W.tris('car', p, m, null, DARKC); }
        ring(wr * 0.66, wr, o, color('#24262a'), 'car'); ring(0, wr * 0.66, o - side * 0.02, color('#3a3d41'), 'car');
        for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.2832, c = Math.cos(a), t = Math.sin(a), h = 0.034, r = wr * 0.66, q = [[-h, 0.03], [h, 0.03], [h * 1.5, r], [-h * 1.5, r]].map(([u, v]) => [o - side * 0.004, wr + t * v + c * u, cz + c * v - t * u]); W.tris('car', [q[0], q[1], q[2], q[0], q[2], q[3], q[0], q[2], q[1], q[0], q[3], q[2]], Array(12).fill([side, 0, 0]), null, color('#a9adb1')); }
        ring(wr * 0.6, wr * 0.68, o - side * 0.002, color('#a9adb1'), 'car'); ring(0, 0.05, o + side * 0.004, color('#8f9397'), 'car', wr, 10);
      }
    }
    // the cabin: painted posts and roof, glass let into every side
    const [f0, r0, r1, f1] = K.roof, zz = (s) => (s - 0.5) * L, wAt = (s) => station(s)[3] * 0.86, yb = (s) => station(s)[2] - 0.03, H = K.h;
    const foot = (s, side) => [side * wAt(s), yb(s), zz(s)], brow = (s, side) => [side * K.rw, H - 0.05, zz(s)], lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const S = [[foot(f0, 1), brow(r0, 1)], [foot(f1, 1), brow(r1, 1)]], T = [[foot(f0, -1), brow(r0, -1)], [foot(f1, -1), brow(r1, -1)]];
    const pane = (a, b, c, d, e) => {                               // body colour, then its glass inset (a b at the foot, c d at the top)
      W.quad('car', a, b, c, d, paint); const m = new THREE.Vector3().crossVectors(V3(b).sub(V3(a)), V3(d).sub(V3(a))).normalize().multiplyScalar(0.006), g = (u, v) => { const p = lerp(lerp(a, b, u), lerp(d, c, u), v); return [p[0] + m.x, p[1] + m.y, p[2] + m.z]; };
      for (const [u0, u1] of e) W.quad('car', g(u0, 0.1), g(u1, 0.1), g(u1, 0.95), g(u0, 0.95), GLASS);
    };
    const split = kind === 'sedan' ? [[0.08, 0.49], [0.515, 0.93]] : [[0.04, 0.24], [0.265, 0.58], [0.605, 0.94]];
    pane(S[1][0], S[0][0], S[0][1], S[1][1], split.map(([a, b]) => [1 - b, 1 - a])); pane(T[0][0], T[1][0], T[1][1], T[0][1], split);
    pane(T[1][0], S[1][0], S[1][1], T[1][1], [[0.05, 0.95]]); pane(S[0][0], T[0][0], T[0][1], S[0][1], [[0.07, 0.93]]);
    // the roof, crowned
    const RX = [-1, -0.92, -0.5, 0, 0.5, 0.92, 1], RY = [0, 0.03, 0.055, 0.065, 0.055, 0.03, 0], RS = [0, 0.06, 0.5, 0.94, 1], RZ = [0, 0.6, 1, 0.6, 0];
    const rp = (i, j) => [RX[j] * K.rw, H - 0.05 + RY[j] * (0.35 + 0.65 * RZ[i]), zz(r0) + (zz(r1) - zz(r0)) * RS[i]], p = [], m = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { p.push(rp(a, b)); m.push([RX[b] * 0.35, 1, (RS[a] - 0.5) * 0.25]); }
    W.tris('car', p, m, null, paint);
    if (kind === 'suv') for (const s of [-1, 1]) W.box('car', s * (K.rw - 0.07), H + 0.03, zz((r0 + r1) / 2), 0.035, 0.03, (r1 - r0) * L * 0.8, DARKC);
    // grille, plates, the dark of the bumpers
    const fy = (B[B.length - 1][1] + B[B.length - 1][2]) / 2, ry = (B[0][1] + B[0][2]) / 2;
    W.box('car', 0, fy - 0.07, L / 2 + 0.014, 0.3, 0.14, 0.01, color('#d9dbda')); W.box('car', 0, ry + 0.1, -L / 2 - 0.012, 0.3, 0.15, 0.01, color('#d9dbda'));
  });
  addBox(x - 0.88, z - L * 0.485, x + 0.88, z + L * 0.485, K.h * 0.98);
}

// ── all of it ──
export function frontLot(W, group, decal, textCanvas) {
  const R = rng(2402), [vx0, vz0, , vz1] = LOTS[0].r, [fx0, fz0, fx1, fz1] = LOTS[1].r;
  const IN = [-17.2, -2.6];                                         // the way in from Monroe, either side of the school's sign
  // curbs: yellow along the front and down the flagpole's side (Ethan), red at the start of the cafeteria's walk, then yellow on
  // past the drop-off (IMG_2402); plain round the rest
  const paintY = color('#cfa531'), paintR = color('#a8413d');
  curb(W, [[vx0, vz1], [fx0 - 1.4, vz1]], paintY); curb(W, [...arc(fx0 - 1.4, vz1 + 1.4, 1.4, -Math.PI / 2, 0), [fx0, fz1 - 1.2]], paintY);
  curb(W, [...arc(fx0 + 1.2, fz1 - 1.2, 1.2, Math.PI, Math.PI / 2), [3, fz1]], paintR); curb(W, [[3, fz1], [30, fz1]], paintY); curb(W, [[30, fz1], [fx1, fz1]]);
  curb(W, [[vx0, vz0], [IN[0] - 1.5, vz0], ...arc(IN[0] - 1.5, vz0 - 1.5, 1.5, Math.PI / 2, 0), [IN[0], -96.4]]); curb(W, [[IN[1], -96.4], [IN[1], fz0 - 1.5], ...arc(IN[1] + 1.5, fz0 - 1.5, 1.5, Math.PI, Math.PI / 2), [fx1, fz0]]);

  // ── the lines ──
  const [[cx0, cz0], , [, cz1]] = CARPORTS[0], mid = (cz0 + cz1) / 2, S = 2.75, first = cx0 + 1.4, D = 5.5;
  line(W, first, mid, first + S * 38, mid, WHITE, R);
  for (let k = 0; k <= 38; k++) line(W, first + k * S, mid - D, first + k * S, mid + D, WHITE, R);
  for (let x = 1; x <= 105; x += S) line(W, x, fz0 + 0.4, x, fz0 + 5, WHITE, R);
  for (let x = vx0 + 3; x < IN[0] - 6; x += S) line(W, x, vz0 + 0.4, x, vz0 + 5, WHITE, R);
  // the two lanes past the cafeteria: a white line between, arrows, and yellow bars across (IMG_2402)
  line(W, 0, -63.6, 105, -63.6, WHITE, R, 0.12);
  for (const x of [6, 20, 38, 62, 88]) { arrow(W, x, -60.6, Math.PI / 2, YELLOW); arrow(W, x + 3, -66.3, Math.PI / 2, WHITE); }
  for (const x of [12, 27, 50, 75]) for (const d of [0, 0.5]) line(W, x + d, -69.0, x + d, -57.9, YELLOW, R, 0.16);
  arrow(W, -40, -83, Math.PI / 2, YELLOW); arrow(W, -58, -83, Math.PI / 2, YELLOW); arrow(W, -22, -83, Math.PI / 2, YELLOW);
  // the hatched corner at the curb, a red box in it (its words can't be read in the photo), and four yellow posts
  {
    const a = -8.6, b = -0.6, u = -61.6, v = -57.9;
    line(W, a + 1.6, u, b, u, WHITE, R); line(W, a, v, a + 1.6, u, WHITE, R); line(W, b, u, b, v, WHITE, R);
    for (let x = a + 1.9; x < b + 3.5; x += 0.95) { const x0 = Math.min(x, b), t0 = (x - x0) / 3.7, x1 = Math.max(x - 3.7, a + 0.15); if (x0 > x1 + 0.3) line(W, x0, u + t0 * 3.7, x1, u + ((x - x1) / 3.7) * 3.7, WHITE, R, 0.11); }
    shape(W, -3.4, -59.2, 0, [[-1.0, 0.45], [1.0, 0.45], [1.0, -0.45], [-1.0, -0.45]], RED);
    for (const x of [-6.4, -4.5, -2.6, -0.8]) {
      W.cyl('coat', x, 0, u - 0.1, 0.11, 0.09, 0.035, 14, TAR); W.cyl('coat', x, 0.035, u - 0.1, 0.034, 0.034, 0.98, 10, color('#e5c62a'));
      for (const y of [0.72, 0.86]) W.cyl('coat', x, y, u - 0.1, 0.0355, 0.0355, 0.06, 10, color('#efeee6')); addCircle(x, u - 0.1, 0.06, 1.0);
    }
  }
  // accessible stalls at the carport's near end: blue squares, a striped aisle between, and their signs (IMG_2403)
  for (const k of [0, 2]) { const x = first + (k + 0.5) * S; shape(W, x, mid + 4.2, 0, [[-0.65, 0.65], [0.65, 0.65], [0.65, -0.65], [-0.65, -0.65]], color('#2d62a8')); }
  for (let q = 0; q < 9; q++) line(W, first + S + 0.1, mid + 0.4 + q * 0.6, first + 2 * S - 0.1, mid + 0.4 + q * 0.6 - 0.45 + 0.4, color('#3f73b4'), R, 0.09);
  const blue = textCanvas(128, 200, (g, w, h) => { g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 84px sans-serif'; g.fillText('♿', w / 2, 92); g.font = '700 19px "Helvetica Neue", Arial, sans-serif'; g.fillText('PARKING', w / 2, 132); g.fillText('ONLY', w / 2, 158); });
  const post = (x, z, h) => { W.cyl('steel', x, 0, z, 0.032, 0.032, h, 8, color('#9ea4a9')); addCircle(x, z, 0.06, h); };
  for (const k of [0.5, 2.5]) { const x = first + k * S, z = mid - 0.55; post(x, z, 2.3); W.box('steel', x, 1.98, z + 0.036, 0.36, 0.56, 0.008, color('#c3c8cc')); group.add(decal(blue, x, 1.98, z + 0.055, 0.35, 0.55, 0)); }
  const cross = textCanvas(200, 256, (g, w, h) => { g.fillStyle = '#e6d51f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#15160f'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); g.fillStyle = '#15160f'; g.textAlign = 'center'; g.font = '700 30px "Helvetica Neue", Arial, sans-serif'; g.fillText('PEDESTRIAN', w / 2, 72, 168); g.fillText('CROSSING', w / 2, 122, 168); g.fillRect(34, 180, 96, 13); g.beginPath(); g.moveTo(124, 160); g.lineTo(168, 186); g.lineTo(124, 213); g.fill(); });
  post(-3.6, -70.6, 2.35); W.box('steel', -3.6, 1.98, -70.56, 0.47, 0.6, 0.008, color('#c3c8cc')); group.add(decal(cross, -3.6, 1.98, -70.54, 0.46, 0.59, 0));
  // tar run into the old cracks, and a few dark drips where cars stand
  for (const [x, z, l, a] of [[-46, -88, 7, 0.2], [-30, -86, 5, 1.2], [5, -66.5, 9, 0.1], [24, -86, 8, 0.5], [33, -60, 6, 1.4], [48, -67, 7, -0.3], [-8, -72, 8, 1.1], [70, -87, 9, 0.15], [-7, -86, 6, 0.4]]) {
    let px = x, pz = z, t = a; for (let q = 0; q < l; q += 0.55) { t += (R() - 0.5) * 0.7; t += (a - t) * 0.3; const nx = px + Math.cos(t) * 0.55, nz = pz + Math.sin(t) * 0.55; strip(W, px, pz, nx, nz, 0.035 + R() * 0.035, TAR, 0.009, true); px = nx; pz = nz; }
  }
  for (let k = 0; k < 38; k++) for (const s of [-1, 1]) { const x = first + (k + 0.5) * S + (R() - 0.5) * 0.5, z = mid + s * (3.6 + R()), r = 0.07 + R() * 0.16; shape(W, x, z, R() * 6, Array.from({ length: 9 }, (_, i) => { const a = -(i / 9) * 6.2832, q = r * (0.7 + R() * 0.5); return [Math.cos(a) * q, Math.sin(a) * q * 1.3]; }), color('#4a4c4f'), true); }

  for (const [a, , b] of CARPORTS) carport(W, a[0], a[1], b[0], b[1]);

  // ── the school's sign by the street, in a low bed edged with stone blocks (IMG_2403; its horse is left out) ──
  {
    const [bx, bz, rx, rz] = [-13.0, -94.6, 2.6, 1.15], ring = Array.from({ length: 26 }, (_, i) => [bx + Math.cos((i / 26) * 6.2832) * rx, bz + Math.sin((i / 26) * 6.2832) * rz]);
    curb(W, [...ring.map(([x, z]) => [bx + (x - bx) * 1.12, bz + (z - bz) * 1.25]), [bx + rx * 1.12, bz]], paintR);
    W.prism('flat', ring.slice().reverse(), 0, 0.2, color('#7d7362'), { top: true, topMat: 'chip', topCol: color('#5e4a38') });
    for (let row = 0; row < 2; row++) for (let i = 0; i < 26; i++) { const [ax, az] = ring[i], [cx, cz] = ring[(i + 1) % 26], q = 0.8 + R() * 0.3; if (row && i > 3 && i < 9) continue; W.box('conc', (ax + cx) / 2, 0.09 + row * 0.15, (az + cz) / 2, Math.hypot(cx - ax, cz - az) - 0.012, 0.142, 0.2, color('#b3a58d').multiplyScalar(q), -Math.atan2(cz - az, cx - ax)); }
    for (let k = 0; k < 15; k++) { const a = R() * 6.2832, d = Math.sqrt(R()) * 0.82; const x = bx + Math.cos(a) * rx * d, z = bz + Math.sin(a) * rz * d; if (Math.abs(x - bx) < 0.5 && Math.abs(z - bz) < 0.3) continue; if (k % 3) grassTuft(W, x, z, R, { y: 0.18 }); else flax(W, x, z, R, { y: 0.18, h: 0.7 }); }
    addBox(bx - rx * 0.8, bz - rz * 0.8, bx + rx * 0.8, bz + rz * 0.8, 0.35);
    const sx = bx, sz = bz, rot = 0.5, BLACK = color('#1c1d1f');
    W.with(sx, 0, sz, rot, () => {
      W.box('coat', 0, 0.75, 0, 0.42, 1.2, 0.3, BLACK); W.box('coat', 0, 1.98, 0, 1.75, 1.42, 0.5, BLACK);
      for (const s of [-1, 1]) { W.box('steel', 0, 1.98, s * 0.25, 1.62, 1.29, 0.02, color('#b9bdbf')); W.box('coat', 0, 1.7, s * 0.262, 1.52, 0.66, 0.012, color('#3f4a49')); for (let y = 1.48; y < 2; y += 0.155) W.box('line', 0, y, s * 0.27, 1.5, 0.01, 0.004, color('#5c6866')); }
    });
    const face = textCanvas(768, 270, (g, w, h) => { g.fillStyle = '#f3f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8bd2c'; g.fillRect(0, h * 0.56, w, h * 0.44); g.fillStyle = '#17181a'; g.textBaseline = 'middle'; g.font = '800 128px "Helvetica Neue", Arial, sans-serif'; g.fillText('Wilcox', 34, h * 0.31); g.font = '900 88px "Arial Black", "Helvetica Neue", Arial, sans-serif'; g.fillText('HIGH SCHOOL', 34, h * 0.79, w - 68); });
    for (const s of [0, Math.PI]) { const a = rot + s; group.add(decal(face, sx + Math.sin(a) * 0.272, 2.32, sz + Math.cos(a) * 0.272, 1.52, 0.534, a)); }
    addBox(sx - 0.6, sz - 0.6, sx + 0.6, sz + 0.6, 2.7);
  }

  // ── cars: a school day's worth would fill it; about half ──
  const PAINT = ['#e9eae9', '#e9eae9', '#1d1f22', '#24272b', '#8f959a', '#b4b8bb', '#5f656b', '#7a2226', '#2f4058', '#dfe0dd'].map(color), KIND = ['sedan', 'hatch', 'suv', 'suv', 'sedan'];
  const pick = () => [KIND[Math.floor(R() * KIND.length)], PAINT[Math.floor(R() * PAINT.length)]];
  for (let k = 0; k < 38; k++) for (const s of [-1, 1]) {
    const go = R(), [kind, col] = pick(), nose = R() < 0.85 ? 0 : Math.PI, dx = (R() - 0.5) * 0.25, dz = (R() - 0.5) * 0.3;
    if (s > 0 && k < 3) continue;                                    // the accessible stalls stay free
    if (go < 0.5) car(W, first + (k + 0.5) * S + dx, mid + s * 3.05 + dz, (s > 0 ? Math.PI : 0) + nose + (R() - 0.5) * 0.03, kind, col);
  }
  for (let k = 0; k < 37; k++) { const go = R(), [kind, col] = pick(); if (go < 0.3) car(W, 1 + (k + 0.5) * S, fz0 + 2.9, Math.PI + (R() - 0.5) * 0.03, kind, col); }
  for (let k = 0; k < 17; k++) { const go = R(), [kind, col] = pick(), x = vx0 + 3 + (k + 0.5) * S; if (go < 0.35 && x < IN[0] - 7) car(W, x, vz0 + 2.9, Math.PI + (R() - 0.5) * 0.03, kind, col); }
}
