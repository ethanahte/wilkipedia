// The quad: the most photographed place on campus, so the most detailed.
// The big deodar cedar in its mulch bed; the half-round stage south-west of it
// (from Ethan and his photos IMG_2324–2331: a raised platform with a low wall
// round its curve, three long steps along its straight north edge between two
// square concrete blocks, a straight stair up the middle of the south side, a
// curved ramp round the east half from the plaza up to that stair's landing, and
// planting everywhere else: grasses, poppies, crape myrtles, young trees); the
// two lawns; young staked trees and umbrella tables in the spots the satellite
// shows; green picnic tables, the one red/yellow/blue table; black lamp posts
// on concrete bases; trash cans.

import { color, rng, inPoly } from './geo.js';
import * as THREE from 'three';
import { STAGE, CEDAR, R_FRONT, CEDAR_PICNIC, CEDAR_CANS, CEDAR_TABLES, CEDAR_TREES, QUAD_SPOTS, LAWN_TREES, LAMPS, PICNIC, PICNIC_COLOR, PICNIC_LIB, lawnHeight, cedarMound, HOLES, BED_POLYS, R_BED, isTreeSpot, holeY, polyBedY } from './layout.js';
import { wear, brute, paintedTable, chain } from './quadwear.js';
import { canvasTex, decalMat } from './toon.js';
import { seat } from './things.js';
import { cedar, groundcover, youngTree, crapeMyrtle, grassTuft, shrub, shadeTree, flax, G } from './nature.js';
import { addCircle, addOBB, addBox, addHeight } from './collide.js';
import { LIGHTS } from './lights.js';
import { WINTER, seasonal } from './season.js';

const concrete = color('#d9d5cd'), concreteDark = color('#c4bfb6'), black = color('#26282b'),
  stageTop = color('#dcd8cf'), nosing = color('#55585c'),
  GRASS = ['#8a9a5c', '#9aa465', '#7f8f55', '#a8a06a'].map(color), POPPY = [color('#f29a1d'), color('#f5b52a')],
  AUTUMN = ['#c9a13a', '#d98a32', '#9aa03e', '#c0702f'].map(color),
  RED_TIPS = ['#8e3a33', '#7a4a3a', '#5f6b3a', '#a0473c'].map(color),
  C_SEAM = color('#6d6961'), green = color('#3f7d4f'), greenDark = color('#2f5f3c'), galv = color('#a9aeb3'), lampLight = color('#fff4cf');

export const STAIR_A = Math.PI / 2;   // the south stair, in the very middle of the curve (Ethan)

// Loose strips of bark lying on a bed, and the few that get kicked out over the paving (IMG_2334).
function chips(W, ...args) { seasonal(W, (V) => drawChips(V, ...args)); }
function drawChips(W, x, z, R0, n, yAt = cedarMound, bare = 0.9, poly = null) {
  let sd = 4242 + Math.abs(Math.round(x * 97 + z * 61)); const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const cols = ['#a8774c', '#8f5f3d', '#c29a6c', '#6f452e', '#b58a60', '#9c8570'].map(color), pos = [], nor = [], col = [];
  if (WINTER) return;                                                                     // (under the snow)
  for (let i = 0; i < n; i++) {
    const out = !poly && i % 14 === 0, a = r() * 6.283, d = out ? R0 + r() * r() * 1.3 : bare + Math.sqrt(r()) * (R0 - bare - 0.05), cx = poly ? x + r() * poly.w : x + Math.cos(a) * d, cz = poly ? z + r() * poly.d : z + Math.sin(a) * d;
    if (poly && !inPoly(cx, cz, poly.P)) continue;
    const L = 0.025 + r() * 0.05, w = 0.005 + r() * 0.009, t = 0.003 + r() * 0.004, b = r() * 6.283, tilt = (r() - 0.5) * (out ? 0.05 : 0.5), ux = Math.cos(b), uz = Math.sin(b), y = 0.026 + (out ? 0 : yAt(cx, cz)) + Math.abs(tilt) * L + r() * (out ? 0 : 0.008);
    const P = (l, s, h) => [cx + ux * l - uz * s, y + h + tilt * l, cz + uz * l + ux * s], c = cols[(r() * 6) | 0].clone().multiplyScalar(0.8 + r() * 0.35);
    const T = [P(-L, -w * 0.4, t), P(-L * 0.6, -w, t), P(L * 0.7, -w * 0.9, t), P(L, w * 0.3, t), P(L * 0.5, w, t), P(-L * 0.8, w * 0.8, t)], up = [-ux * tilt, 1, -uz * tilt];
    for (let k = 1; k < 5; k++) { pos.push(T[0], T[k + 1], T[k]); nor.push(up, up, up); col.push(c, c, c); }
    T.forEach((A, k) => { const B = T[(k + 1) % 6], A0 = [A[0], A[1] - 0.012, A[2]], B0 = [B[0], B[1] - 0.012, B[2]], m = [(A[0] + B[0]) / 2 - cx, 0.15 * L, (A[2] + B[2]) / 2 - cz], q = Math.hypot(...m), N = m.map((v) => v / q), e = c; pos.push(A, B, B0, A, B0, A0); for (let j = 0; j < 6; j++) { nor.push(N); col.push(e); } });
  }
  for (let i = 0; i < pos.length; i += 48) W.tris('chip', pos.slice(i, i + 48), nor.slice(i, i + 48), null, col[i]);
}

export function buildQuad(W, decals) {
  const R = rng(2024);
  W.bevel = true;
  stage(W, R);

  // the cedar in a round bed of bark mulch, flush with the paving: no curb, no
  // planting (IMG_2334). The mulch is painted on the ground (ground.js).
  cedar(W, CEDAR.x, CEDAR.z, R);
  addCircle(CEDAR.x, CEDAR.z, 0.9);
  chips(W, CEDAR.x, CEDAR.z, CEDAR.bed, 1500);
  HOLES.slice(1).forEach((h) => chips(W, h[0], h[1], h[2], h[2] > 1 ? 80 : 30, (x, z) => holeY(h, x, z) - 0.02, 0.12));
  for (const P of BED_POLYS) { const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), x = Math.min(...xs), z = Math.min(...zs), w = Math.max(...xs) - x, d = Math.max(...zs) - z; chips(W, x, z, 1, w * d * 7, (a, b) => polyBedY(a, b) - 0.02, 0, { P, w, d }); }
  wear(W);
  for (const [x, z, rot, kind] of CEDAR_PICNIC) {
    if (kind === 'blue') picnic(W, x, z, rot, color('#7fb2de'), color('#7fb2de'), color('#7fb2de'), color('#5f93c4'));
    else picnic(W, x, z, rot, green, green, green);
  }
  for (const [x, z] of CEDAR_CANS) can(W, x, z);
  { const [cx, cz] = CEDAR_CANS[0], [tx, tz] = CEDAR_PICNIC[0]; for (const [y, d] of [[0.3, 0.2], [0.42, 0.12]]) chain(W, [tx - 0.06, y, tz + 0.72], [cx + 0.12, 0.67, cz - 0.27], d); }
  for (const [x, z] of CEDAR_TABLES) umbrellaTable(W, x, z, R);
  for (const [x, z] of CEDAR_TREES) { youngTree(W, x, z, R, { h: 4.4 + R() * 1.2, stake: R() < 0.5 }); addCircle(x, z, 0.25); }

  // trees and umbrella tables where the satellite shows them
  QUAD_SPOTS.forEach(([x, z], i) => {
    if (isTreeSpot(x, z, i)) {
      youngTree(W, x, z, R, { h: 4.2 + R() * 1.4, stake: R() < 0.6, y: lawnHeight(x, z) });
      addCircle(x, z, 0.25);
      // near the cafeteria the beds are planted with low groundcover (IMG_2362, IMG_2366)
      if (z < -12) groundcover(W, x, z, 1.3, G.leaf[i % 4], { y: 0.03, n: 230, size: 0.3 });
    } else umbrellaTable(W, x, z, R);
  });
  for (const [x, z] of LAWN_TREES) { youngTree(W, x, z, R, { h: 4.6 + R(), stake: true, y: lawnHeight(x, z) }); addCircle(x, z, 0.25); }   // up on the lawn's mound
  frontOfR(W, R);
  hydrant(W, 38.0, -24.9);

  for (const [x, z, rot] of PICNIC) picnic(W, x, z, rot, green, green, green);
  for (const [x, z, rot] of PICNIC_LIB) picnic(W, x, z, rot, green, green, green, greenDark, 2.8);
  for (const [x, z, rot] of PICNIC_COLOR) picnic(W, x, z, rot, color('#d0413a'), color('#e7b52f'), color('#2f68b5'));
  LAMPS.forEach(([x, z], i) => lamp(W, decals, x, z, i, R));
  for (const [x, z] of LAMPS) LIGHTS.push([x, z, 4.6, 6.5]);
  W.bevel = false;
  [[-24, -1], [-9, -4], [18, 12], [-29, 18], [5, -17], [-36, -8], [23, 26]].forEach(([x, z]) => can(W, x, z, color('#3c4247')));
}

function stage(W, R) {
  const { x: cx, z: cz, r, ring, lip, plant, h } = STAGE;
  const WALL = 0.45, T = 0.3;                  // the low wall round the curve: height above the platform, thickness
  const HW = 1.15;                             // half the south stair's width
  const A = STAIR_A, ux = Math.cos(A), uz = Math.sin(A), px = -uz, pz = ux;   // across > 0 is west
  const at = (along, across, y = 0) => [cx + ux * along + px * across, y, cz + uz * along + pz * across];
  const P = (d, a, y) => [cx + Math.cos(a) * d, y, cz + Math.sin(a) * d];
  const gap = Math.asin(HW / r);               // the wall's opening onto the stair landing
  // the ramp: round the east half from the plaza (a = 0) up to the landing
  const aTop = A - Math.asin(HW / ((r + ring) / 2)) - 0.02;
  const rampY = (a) => h * Math.min(1, Math.max(0, a / aTop));
  const lipY = (a) => Math.max(rampY(a) + 0.2, 0.45);
  const eastCheek = (a, d) => Math.sin(A - a) * d < HW + 0.3;         // inside the east cheek wall's line

  // the platform, and the low wall round its curve with an opening onto the landing
  const plat = [];
  for (let i = 0; i <= 40; i++) { const a = (Math.PI * i) / 40; plat.push([cx + Math.cos(a) * (r - T), cz + Math.sin(a) * (r - T)]); }
  W.prism('conc', plat, 0, h, stageTop, { walls: false });
  W.ring('conc', cx, cz, r - T, r, 0, h + WALL, concrete, 22, 0, A - gap);
  W.ring('conc', cx, cz, r - T, r, 0, h + WALL, concrete, 22, A + gap, Math.PI);
  W.ring('conc', cx, cz, r - T, r, 0, h, stageTop, 3, A - gap, A + gap);
  // close the wall's two ends at the opening (ring() leaves its ends open)
  W.quad('conc', P(r - T, A - gap, h), P(r, A - gap, h), P(r, A - gap, h + WALL), P(r - T, A - gap, h + WALL), concrete);
  W.quad('conc', P(r, A + gap, h), P(r - T, A + gap, h), P(r - T, A + gap, h + WALL), P(r, A + gap, h + WALL), concrete);
  // square concrete blocks at both ends of the long steps, as tall as the wall
  // (IMG_2330: a thick coping on each, standing a little proud over a seam)
  for (const s of [-1, 1]) {
    const a = cx + (s > 0 ? r - 1.2 : -r), b = a + 1.2, y = h + WALL;
    W.slab('conc', a + 0.03, cz - 1.17, b - 0.03, cz + 0.05, 0, y - 0.17, concreteDark); W.slab('line', a + 0.045, cz - 1.155, b - 0.045, cz + 0.04, y - 0.17, y - 0.155, C_SEAM); W.slab('conc', a, cz - 1.2, b, cz + 0.05, y - 0.155, y, concreteDark);
  }
  // the joints in the curved wall, where one pour met the next
  for (let k = 1; k < 10; k++) { const a = (Math.PI * k) / 10; if (Math.abs(a - A) < gap + 0.05) continue; W.with(cx + Math.cos(a) * (r - T / 2), 0, cz + Math.sin(a) * (r - T / 2), -a, () => W.box('line', 0, (h + WALL + 0.003) / 2, 0, T + 0.008, h + WALL + 0.003, 0.012, C_SEAM)); }
  // three long steps between them, a dark strip on each nosing
  for (let i = 0; i < 3; i++) {
    const z0 = cz - 1.2 + i * 0.4, y = (h / 3) * (i + 1);
    W.slab('conc', cx - r + 1.2, z0, cx + r - 1.2, cz, 0, y, concrete);
    // four grooves along each nosing for grip (IMG_2330): a dark strip with fine ribs of concrete standing in it
    W.slab('line', cx - r + 1.2, z0 + 0.03, cx + r - 1.2, z0 + 0.125, y, y + 0.002, nosing);
    for (let k = 0; k < 5; k++) W.slab('conc', cx - r + 1.2, z0 + 0.02 + k * 0.0235, cx + r - 1.2, z0 + 0.0335 + k * 0.0235, y, y + 0.009, concrete);
  }
  // two handrails down them beside the east block (IMG_2328, IMG_2330)
  for (const x of [cx + r - 1.9, cx + r - 3.3]) {
    // one bent pipe: at each end it runs on level past its post, turns down and comes back to it (IMG_2330)
    const lo = cz - 1.45, hi = cz + 0.25, y0 = 0.9, y1 = h + 0.9, L = 0.34, D = 0.27, q = 0.07;
    const loop = (z, y, s) => [[x, y, z + s * (L - q)], [x, y - 0.02, z + s * (L - 0.02)], [x, y - q, z + s * L], [x, y - D + q, z + s * L], [x, y - D + 0.02, z + s * (L - 0.02)], [x, y - D, z + s * (L - q)], [x, y - D, z]];
    bent(W, [...loop(lo, y0, -1).reverse(), [x, y0, lo - 0.05], [x, y0 + 0.02, lo + 0.05], [x, y1 - 0.02, hi - 0.05], [x, y1, hi + 0.05], ...loop(hi, y1, 1)], 0.05, galv);
    for (const [z, y] of [[lo, 0], [hi, h]]) { W.cyl('steel', x, y, z, 0.022, 0.022, 0.89, 12, galv); W.cyl('steel', x, y, z, 0.034, 0.03, 0.012, 12, galv); }
    addBox(x - 0.05, cz - 1.6, x + 0.05, cz + 0.4);
  }
  // the dark cans with their clear bags in front of the blocks (IMG_2330)
  for (const s of [-1, 1]) {
    const x = cx + s * (r - 0.6), z = cz - 1.8;
    can(W, x, z, color('#3c4247'));
  }

  // the ramp round the east half, with a low lip wall along its outside; its top
  // end is the stair's landing, level with the platform
  const m = 40, aEnd = A + gap;
  for (let i = 0; i < m; i++) {
    const t0 = (aEnd * i) / m, t1 = (aEnd * (i + 1)) / m, y0 = Math.max(0.012, rampY(t0)), y1 = Math.max(0.012, rampY(t1));
    // (one smooth slope, not forty facets)
    for (let k = 0; k < 5; k++) { const U = [0, 1, 0], a = t0 + (t1 - t0) * k / 5, b = t0 + (t1 - t0) * (k + 1) / 5, ya = Math.max(0.012, rampY(a)), yb = Math.max(0.012, rampY(b)); W.tris('conc', [P(r, a, ya), P(r, b, yb), P(ring, b, yb), P(r, a, ya), P(ring, b, yb), P(ring, a, ya)], [U, U, U, U, U, U], null, concrete); }
    if (eastCheek((t0 + t1) / 2, lip)) continue;
    const l0 = lipY(t0), l1 = lipY(t1);
    W.quad('conc', P(ring, t0, l0), P(ring, t1, l1), P(lip, t1, l1), P(lip, t0, l0), concrete);
    W.quad('conc', P(lip, t0, 0), P(lip, t0, l0), P(lip, t1, l1), P(lip, t1, 0), concreteDark);
    W.quad('conc', P(ring, t0, y0), P(ring, t1, y1), P(ring, t1, l1), P(ring, t0, l0), concrete);
  }
  // the east bed's end: a low wall along the stage's straight edge, in line with
  // the long steps and facing the quad, closing the bed and the lip (Ethan)
  const endT = 0.35;
  W.slab('conc', cx + ring, cz - endT, cx + plant, cz, 0, lipY(0), concrete);

  // the south stair: two steps up from the outer walk to the landing between two
  // cheek walls, a galvanised handrail each side (IMG_2324)
  const s1 = ring + 0.8, s2 = ring + 1.6;     // where the two steps start; the pad runs on to the outer walk
  for (const [a0, a1, y] of [[ring, s1, (2 * h) / 3], [s1, s2, h / 3]]) {
    W.with(cx + ux * (a0 + a1) / 2, 0, cz + uz * (a0 + a1) / 2, -A, () => W.box('conc', 0, y / 2, 0, a1 - a0, y, HW * 2, concrete));
  }
  // the concrete pad at the foot of the steps, between the cheek walls (not mulch).
  // 5 cm up: the ground's painted detail layer lies at 2 cm and is pulled forward, so it hides anything lower
  W.with(cx + ux * (s2 + plant) / 2, 0, cz + uz * (s2 + plant) / 2, -A, () => W.box('conc', 0, 0.025, 0, plant - s2, 0.05, HW * 2, concrete));
  // the landing's front, above the top step
  W.quad('conc', at(ring, HW, (2 * h) / 3), at(ring, -HW, (2 * h) / 3), at(ring, -HW, h), at(ring, HW, h), concrete);
  for (const s of [-1, 1]) {
    const from = s > 0 ? r : ring;             // the west one also closes the landing's side
    // one flat low wall each side, not stepped (Ethan)
    const y = h + 0.15;
    W.with(cx + ux * (from + plant) / 2 + px * s * (HW + 0.15), 0, cz + uz * (from + plant) / 2 + pz * s * (HW + 0.15), -A,
      () => W.box('conc', 0, y / 2, 0, plant - from, y, T, concrete));
    const lo = at(plant - 0.5, s * 0.8, 0.9), hi = at(ring, s * 0.8, h + 0.9), top = at(ring - 0.5, s * 0.8, h + 0.9);
    W.rod('steel', lo, hi, 0.05, galv);
    W.rod('steel', hi, top, 0.05, galv);
    W.cyl('flat', lo[0], 0, lo[2], 0.03, 0.03, 0.9, 6, galv);
    W.cyl('flat', top[0], h, top[2], 0.03, 0.03, 0.9, 6, galv);
  }

  // the planting: outside the ramp on the east, right up to the stage's wall on
  // the west. Grasses all round, poppies, crape myrtles east, young trees west.
  const bedFrom = (a) => (a < A ? lip : r) + 0.3;
  const clear = (a, d) => Math.abs(Math.sin(a - A) * d) > HW + 0.6 || Math.cos(a - A) < 0;
  const spot = (a0, a1, slack = 0.4) => {
    const a = a0 + R() * (a1 - a0), d = bedFrom(a) + slack + R() * (plant - bedFrom(a) - slack * 2);
    return clear(a, d) ? [cx + Math.cos(a) * d, cz + Math.sin(a) * d] : null;
  };
  for (let i = 0; i < 110; i++) { const q = spot(0.05, Math.PI - 0.05); if (q) grassTuft(W, q[0], q[1], R, { h: 0.6 + R() * 0.5, cols: GRASS }); }
  for (let i = 0; i < 34; i++) { const q = spot(A + 0.2, Math.PI - 0.15); if (q) poppies(W, q[0], q[1], R); }
  for (let i = 0; i < 8; i++) { const q = spot(0.3, A - 0.25); if (q) poppies(W, q[0], q[1], R); }
  const eMid = (lip + plant) / 2, wMid = (r + plant) / 2 + 0.3;
  for (const a of [0.3, 0.85, 1.3]) crapeMyrtle(W, cx + Math.cos(a) * eMid, cz + Math.sin(a) * eMid, R, { h: 3.6 + R() });
  for (const a of [2.05, 2.5, 2.95]) youngTree(W, cx + Math.cos(a) * wMid, cz + Math.sin(a) * wMid, R, { h: 5 + R(), stake: false, cols: AUTUMN });
  crapeMyrtle(W, cx + Math.cos(2.75) * (r + 1.3), cz + Math.sin(2.75) * (r + 1.3), R, { h: 3.4 });

  // walking: every surface at its real height, so the low walls, the blocks and
  // the lip can be stepped or jumped over and the planting crossed (Ethan)
  addHeight((x, z) => {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (z < cz) {
      if (dx >= ring && dx <= plant && z >= cz - endT) return lipY(0);   // the east bed's end wall
      if (z < cz - 1.2 || Math.abs(dx) > r) return null;
      if (Math.abs(dx) > r - 1.2) return h + WALL;                       // the square blocks
      return (h / 3) * (Math.floor((z - (cz - 1.2)) / 0.4) + 1);
    }
    if (d > plant) return null;
    if (d <= r - T) return h;
    const a = Math.atan2(dz, dx), along = Math.cos(a - A) * d, across = Math.sin(a - A) * d;
    const ahead = Math.cos(a - A) > 0, stair = ahead && Math.abs(across) < HW;
    if (d <= r) return stair ? h : h + WALL;                              // the low wall, or the opening
    if (d <= ring && a <= aEnd && (a < A || stair)) return rampY(a);
    if (stair) return along < s1 ? (2 * h) / 3 : along < s2 ? h / 3 : 0;
    const cheek = ahead && Math.abs(across) <= HW + T && along <= plant && (across > 0 ? along >= r : along >= ring);
    if (cheek) return h + 0.15;
    if (a < A && d <= lip) return lipY(a);
    return null;                                                          // the planting
  });
}

// A low mound of California poppies: blue-green leaves dotted with orange cups.
export function poppies(W, x, z, R) {
  const s = 0.35 + R() * 0.25;
  shrub(W, x, z, rng(Math.abs(Math.round(x * 131 + z * 977)) + 1), { s: s * 0.95, y: -s * 0.25, cols: [color('#7f9a6a')], solid: false });
  for (let k = 0; k < 7; k++) {
    const a = R() * Math.PI * 2, d = R() * s * 0.85;
    W.blob('flat', x + Math.cos(a) * d, 0.12 + s * 0.35 * (1 - d / s), z + Math.sin(a) * d, 0.06, 0.04, 0.06, POPPY[k % 2]);
  }
}

// Where things written under a transform really stand (the P building's terrace is 0.45 m up), for their colliders.
const lift = (W) => (W.matrix ? W.matrix.elements[13] : 0);

// A bent steel tube through these points (chair frames, legs, arms).
const bent = (W, pts, t, col = black, closed = false) => {
  const v = pts.map((p) => new THREE.Vector3(...p)), c = new THREE.CatmullRomCurve3(v, closed, 'catmullrom', 0.35), n = Math.max(3, pts.length * 3 - (closed ? 0 : 2)), S = 6;
  const P = [], T = new THREE.Vector3(), q = new THREE.Vector3(), N = new THREE.Vector3(0.31, 0.87, 0.38), B = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    c.getPoint(i / n, q); c.getTangent(i / n, T); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(N, T);
    P.push(Array.from({ length: S }, (_, k) => { const a = (k / S) * 6.28319, x = Math.cos(a), y = Math.sin(a), d = [N.x * x + B.x * y, N.y * x + B.y * y, N.z * x + B.z * y]; return [[q.x + d[0] * t / 2, q.y + d[1] * t / 2, q.z + d[2] * t / 2], d]; }));
  }
  const pos = [], nor = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < S; k++) { const l = (k + 1) % S; for (const [p, d] of [P[i][k], P[i + 1][l], P[i][l], P[i][k], P[i + 1][k], P[i + 1][l]]) { pos.push(p); nor.push(d); } }
  W.tris('steel', pos, nor, null, col);
};
// A tube that runs straight and turns a tight right-angle bend at each inner point, as the tables' legs do (IMG_2334, 2339).
const elbows = (W, pts, t, r = 0.075) => {
  const v = pts.map((p) => new THREE.Vector3(...p)); let from = v[0];
  for (let i = 1; i < v.length; i++) {
    if (i === v.length - 1) { W.rod('steel', from.toArray(), v[i].toArray(), t, black); break; }
    const u = v[i].clone().sub(v[i - 1]).normalize(), w = v[i + 1].clone().sub(v[i]).normalize();
    const a = v[i].clone().addScaledVector(u, -r), c = a.clone().addScaledVector(w, r);
    W.rod('steel', from.toArray(), a.toArray(), t, black);
    const arc = [0, 1, 2, 3, 4].map((k) => { const q = (k / 4) * Math.PI / 2; return c.clone().addScaledVector(u, Math.sin(q) * r).addScaledVector(w, -Math.cos(q) * r).toArray(); });
    bent(W, arc, t); from = new THREE.Vector3(...arc[4]);
  }
};
// A mesh chair: one sheet of steel mesh bent from the seat's rolled front edge up into its back, held in a round tube
// frame, on two bent legs. It faces -x; `w` along z.
function chair(W, w, { arms = true, legs = true, seat: seat0 = 0.45, d = 0.46, back = 0.46 } = {}) {
  const col = black.clone().multiplyScalar(1.9), hw = w / 2;
  const side = [[-d / 2 - 0.03, seat0 - 0.07], [-d / 2, seat0 - 0.005], [-d / 2 + 0.1, seat0 + 0.005], [d / 2 - 0.12, seat0 - 0.02], [d / 2 - 0.02, seat0 + 0.015], [d / 2 + 0.035, seat0 + 0.13], [d / 2 + 0.11, seat0 + back]];
  const pos = [], nor = [], uv = []; let run = 0;
  for (let i = 0; i < side.length - 1; i++) {
    const [ax, ay] = side[i], [bx, by] = side[i + 1], l = Math.hypot(bx - ax, by - ay), n = [-(by - ay) / l, (bx - ax) / l, 0];
    for (const [z0, z1] of [[-hw, 0], [0, hw]]) {
      const sg = (z) => (z === 0 ? 0.014 : 0), A = [ax + n[0] * -sg(z0), ay - n[1] * sg(z0), z0], B = [ax - n[0] * sg(z1), ay - n[1] * sg(z1), z1], C = [bx - n[0] * sg(z1), by - n[1] * sg(z1), z1], D = [bx - n[0] * sg(z0), by - n[1] * sg(z0), z0];
      pos.push(A, B, C, A, C, D); for (let k = 0; k < 6; k++) nor.push(n); uv.push([z0, run], [z1, run], [z1, run + l], [z0, run], [z1, run + l], [z0, run + l]);
    }
    run += l;
  }
  W.tris('mesh', pos, nor, uv, col); seat(W, -0.02, seat0, 0, [-1, 0], [0, 1], hw - 0.27);
  const up = (z) => side.map(([x, y]) => [x, y, z]), r = 0.045, S = side[side.length - 1];
  // the frame, all the way round: up one side, over the top, down the other, and under the front edge
  bent(W, [...up(-hw), [S[0] + 0.008, S[1] + r * 0.6, -hw + r], [S[0] + 0.008, S[1] + r * 0.6, hw - r], ...up(hw).reverse()], 0.028);
  bent(W, [[side[0][0], side[0][1], -hw], [side[0][0], side[0][1], hw]], 0.026);
  if (w > 1) for (const z of [-w / 6, w / 6]) bent(W, side.map(([x, y]) => [x + 0.012, y - 0.014, z]), 0.022);
  if (legs) for (const s of [-1, 1]) {
    const z = s * (hw - 0.02), o = s * (hw + 0.03);
    bent(W, [[-d / 2 - 0.01, 0.015, o], [-d / 2 + 0.03, seat0 * 0.55, z], [-d / 2 + 0.05, seat0 - 0.02, z]], 0.032);
    bent(W, [[d / 2 + 0.07, 0.015, o], [d / 2 + 0.02, seat0 * 0.55, z], [d / 2 - 0.02, seat0 - 0.02, z]], 0.032);
    for (const x of [-d / 2 - 0.01, d / 2 + 0.07]) W.cyl('steel', x, 0, o, 0.026, 0.02, 0.02, 8, black);       // its feet
    if (arms) bent(W, [[-d / 2 + 0.05, seat0 - 0.02, z], [-d / 2 + 0.02, seat0 + 0.16, o], [-d / 2 + 0.08, seat0 + 0.23, o], [d / 2 - 0.05, seat0 + 0.23, o], [d / 2 + 0.06, seat0 + 0.2, z]], 0.034);
  }
  bent(W, [[0, seat0 - 0.05, -hw + 0.02], [0, seat0 - 0.05, hw - 0.02]], 0.026);
}

// A flat sheet of steel mesh with round corners in a tube rim (table tops, picnic benches): `l` along x, `w` along z.
function sheet(W, y, cz, l, w, col, { r = 0.09, t = 0.04, skirt = 0.045 } = {}) {
  const pts = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 4; k++) {
    const a = (a0 + k / 4) * Math.PI / 2; pts.push([sx * (l / 2 - r) + Math.cos(a) * r, cz + sz * (w / 2 - r) + Math.sin(a) * r]);
  }
  const n = pts.length, pos = [], nor = [], uv = [];
  pts.forEach(([x, z], i) => { const [p, q] = pts[(i + 1) % n]; pos.push([0, y, cz], [p, y, q], [x, y, z]); nor.push([0, 1, 0], [0, 1, 0], [0, 1, 0]); uv.push([0, 0], [p, q - cz], [x, z - cz]); });
  W.tris('mesh', pos, nor, uv, col);
  // the rim: a rounded edge rolled over and down
  const prof = [[-0.03, 0.004], [-0.008, 0.008], [0.006, 0], [0.012, -0.014], [0.008, -skirt], [-0.012, -skirt]], P = [], N = [], U = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const [px, pz] = pts[(i + n - 1) % n], [qx, qz] = pts[(i + 1) % n], dx = qx - px, dz = qz - pz, h = Math.hypot(dx, dz) || 1, ox = dz / h, oz = -dx / h;
    P.push(prof.map(([o, v]) => [pts[i][0] + ox * o, y + v, pts[i][1] + oz * o]));
    N.push(prof.map((_, k) => { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(5, k + 1)], u = b[0] - a[0], v = b[1] - a[1], m = Math.hypot(u, v); return [ox * -v / m, u / m, oz * -v / m]; }));
  }
  const p2 = [], n2 = [];
  for (let i = 0; i < n; i++) { const q = (i + 1) % n; for (let k = 0; k < 5; k++) for (const [a, b] of [[i, k], [q, k], [q, k + 1], [i, k], [q, k + 1], [i, k + 1]]) { p2.push(P[a][b]); n2.push(N[a][b]); } }
  W.tris('coat', p2, n2, null, col);
}
// The umbrellas (IMG_2333, 2336, 2337, 2339): a wide, nearly flat round canopy, thin at its edge like a lens, dark on top
// and pale underneath, on one slim pole through the middle of the table.
function umbrella(W, x, z) {
  const dark = color('#33363a'), pale = color('#dcdbd6'), H = 2.42, RR = 1.4, SEG = 40, rows = [0, 0.35, 0.7, 0.9, 1];
  W.cyl('steel', x, 0.7, z, 0.024, 0.022, H - 0.72, 10, black);
  const y = (f) => H + 0.17 * (1 - f * f), at = (f, a, dy) => [x + Math.cos(a) * RR * f, y(f) + dy, z + Math.sin(a) * RR * f];
  const n = (f, a, s) => { const k = (0.34 * f) / RR, l = Math.hypot(k, 1); return [(Math.cos(a) * k / l) * s, s / l, (Math.sin(a) * k / l) * s]; };
  const up = [], un = [], dn = [], dd = [];
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * 6.28319, b = ((i + 1) / SEG) * 6.28319;
    for (let k = 0; k < 4; k++) {
      const f = rows[k], g = rows[k + 1];
      for (const [q, c] of [[f, a], [g, b], [g, a], [f, a], [f, b], [g, b]]) { up.push(at(q, c, 0)); un.push(n(q, c, 1)); }
      for (const [q, c] of [[f, a], [g, a], [g, b], [f, a], [g, b], [f, b]]) { dn.push(at(q, c, -0.028)); dd.push(n(q, c, -1)); }
    }
  }
  W.tris('coat', up, un, null, dark); W.tris('coat', dn, dd, null, pale);
  for (let i = 0; i < 8; i++) { const a = i * 0.7854 + 0.2; W.rod('coat', at(0.04, a, -0.03), at(0.55, a, -0.03), 0.013, color('#aeada8')); W.rod('coat', at(0.55, a, -0.03), at(0.99, a, -0.03), 0.013, color('#aeada8')); }   // the seams underneath (IMG_2335)
  bent(W, Array.from({ length: 20 }, (_, i) => at(1, i * 0.314159, -0.014)), 0.036, dark, true);
  W.cyl('steel', x, H + 0.165, z, 0.07, 0.04, 0.025, 12, dark); W.cyl('steel', x, H + 0.02, z, 0.05, 0.05, 0.12, 12, black, { bottom: true });
}

// The quad's tables (IMG_2334, 2339; Ethan): a square of black steel mesh, and on each side a BENCH for two with a back,
// nearly as wide as the table. Two tubes carry each one: straight down from the seat, a right angle, along the ground,
// a right angle, and straight up as the table's own legs.
const BENCH = 1.02;
export function umbrellaTable(W, x, z, R) {
  R();                                                                                    // (a draw it used to turn each table by: kept, so what's planted after stays put)
  const rot = 0, y0 = lift(W), top = black.clone().multiplyScalar(1.7);                   // square to the quad and its buildings (Ethan)
  W.with(x, 0, z, rot, () => {
    sheet(W, 0.755, 0, 1.08, 1.08, top, { r: 0.12 });
    for (const s of [-1, 1]) { W.rod('steel', [-0.5, 0.725, s * 0.2], [0.5, 0.725, s * 0.2], 0.035, black); W.rod('steel', [s * 0.2, 0.7, -0.5], [s * 0.2, 0.7, 0.5], 0.035, black); }
  });
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2, sx = x + Math.cos(a) * 1.02, sz = z + Math.sin(a) * 1.02;
    W.with(sx, 0, sz, -a, () => {
      chair(W, BENCH, { arms: false, legs: false, d: 0.42 });
      for (const s of [-1, 1]) {
        elbows(W, [[0.03, 0.43, s * 0.2], [0.03, 0.03, s * 0.2], [-0.7, 0.03, s * 0.2], [-0.7, 0.735, s * 0.2]], 0.05);
        W.rod('steel', [-0.16, 0.428, s * 0.2], [0.17, 0.428, s * 0.2], 0.035, black);           // the bracket under the seat
      }
      W.rod('steel', [-0.7, 0.42, -0.2], [-0.7, 0.42, 0.2], 0.026, black); W.rod('steel', [-0.7, 0.42, 0], [-1.02, 0.42, 0], 0.018, black);   // braced to the umbrella's pole
    });
    addOBB(sx, sz, 0.5, BENCH + 0.04, -a, y0 + 0.475);                                            // each one its own thing to bump into, or climb on
  }
  umbrella(W, x, z);
  addOBB(x, z, 1.1, 1.1, rot, y0 + 0.77);
  addCircle(x, z, 0.05);
}

// The picnic tables (IMG_2333, 2334): coated steel mesh with rolled edges, on legs bent from one tube that runs from
// under the top, down along the ground and up under the bench. The blue one by the cedar is solid and painted, on square
// posts (IMG_2333).
export function picnic(W, x, z, rot, top, benchA, benchB, frame = greenDark, len = 1.85) {
  const solid = top.b > top.r * 1.35 && top.b > top.g && benchA.equals(top);
  if (solid) paintedTable(W, x, z, rot, len);
  W.with(x, 0, z, rot, () => {
    for (const s of [-1, 1]) seat(W, 0, 0.465, s * 0.67, [0, -s], [1, 0], len / 2 - 0.3);
    if (solid) return;
    sheet(W, 0.785, 0, len, 0.76, top); sheet(W, 0.465, 0.67, len, 0.28, benchA, { r: 0.05 }); sheet(W, 0.465, -0.67, len, 0.28, benchB, { r: 0.05 });
    for (const q of [-0.2, 0.2]) W.rod('steel', [-len / 2 + 0.03, 0.75, q], [len / 2 - 0.03, 0.75, q], 0.035, frame);
    for (const sx of len > 2.2 ? [-len / 2 + 0.35, len / 2 - 0.35] : [-0.6, 0.6]) {
      for (const s of [-1, 1]) bent(W, [[sx, 0.75, s * 0.16], [sx, 0.45, s * 0.2], [sx, 0.12, s * 0.25], [sx, 0.03, s * 0.38], [sx, 0.03, s * 0.62], [sx, 0.12, s * 0.76], [sx, 0.32, s * 0.75], [sx, 0.43, s * 0.67]], 0.055, frame);
      W.rod('steel', [sx, 0.72, -0.34], [sx, 0.72, 0.34], 0.05, frame);
    }
    W.rod('steel', [-0.6, 0.4, 0.2], [0.6, 0.4, 0.2], 0.04, frame); W.rod('steel', [-0.6, 0.4, -0.2], [0.6, 0.4, -0.2], 0.04, frame);
  });
  const y0 = lift(W), c = Math.cos(rot), s = Math.sin(rot);
  addOBB(x, z, len, 0.8, rot, y0 + 0.785);                                               // the top, and each bench on its own
  for (const k of [-0.67, 0.67]) addOBB(x + s * k, z + c * k, len, 0.3, rot, y0 + 0.47);
}

// A quad lamp (IMG_2332, IMG_2335): a black pole on a round concrete base, a
// round head held up in a yoke, and a school banner on two arms. The banners
// alternate between CHARGER STRONG and WILCOX CHARGERS.
function lamp(W, decals, x, z, i, R) {
  W.cyl('conc', x, 0, z, 0.3, 0.262, 0.53, 28, concrete); W.cyl('conc', x, 0.53, z, 0.262, 0.245, 0.02, 28, concrete);
  W.cyl('steel', x, 0.55, z, 0.15, 0.145, 0.06, 20, black); W.cyl('steel', x, 0.61, z, 0.1, 0.08, 0.05, 16, black);      // the collar at the pole's foot (IMG_2335)
  W.cyl('steel', x, 0.55, z, 0.075, 0.055, 3.9, 12, black);
  for (const s of [-1, 1]) W.rod('flat', [x, 4.35, z], [x + s * 0.34, 4.75, z], 0.03, black);
  W.cyl('steel', x, 4.72, z, 0.4, 0.4, 0.12, 24, black);
  W.cyl('glow', x, 4.71, z, 0.3, 0.3, 0.02, 14, lampLight, { top: false, bottom: true });
  addCircle(x, z, 0.35);
  if (!decals) return;
  const a = R() * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a), arm = 0.8;
  for (const y of [2.7, 3.85]) W.rod('flat', [x, y, z], [x + ux * arm, y, z + uz * arm], 0.018, black);
  const tex = BANNERS[i % 2]();
  for (const side of [0, Math.PI]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.05), decalMat(tex, { transparent: false }));
    m.position.set(x + ux * (arm / 2 + 0.06), 3.26, z + uz * (arm / 2 + 0.06));
    m.rotation.y = -a + side;                    // hangs along its arm; the two faces back to back
    m.position.x += Math.sin(m.rotation.y) * 0.004; m.position.z += Math.cos(m.rotation.y) * 0.004;
    decals.add(m);
  }
}

// The two banners, drawn once each: black over yellow with a yellow W, in the
// Chargers' colours. Plain lettering, not the school's crest.
const banner = (lines) => {
  let tex = null;
  return () => tex || (tex = canvasTex(160, 272, (g, w, h) => {
    g.fillStyle = '#1c1d20'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2b91f'; g.fillRect(0, h * 0.55, w, h * 0.45);
    g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(w / 2, h * 0.5); g.lineTo(w, h * 0.55); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'italic 900 92px Georgia, "Times New Roman", serif'; g.fillText('W', w / 2, h * 0.27);
    g.fillStyle = '#1c1d20'; g.font = 'italic 800 25px "Helvetica Neue", Arial, sans-serif';
    lines.forEach((t, k) => g.fillText(t, w / 2, h * (0.69 + k * 0.14)));
  }, { mips: true }));
};
const BANNERS = [banner(['CHARGER', 'STRONG']), banner(['WILCOX', 'CHARGERS'])];


// In front of Building R (R_FRONT in layout.js): the handsaw bed with its plants
// and two big trees, the umbrella tables in its notches, the long green table,
// benches and pots by the ASB Office.
function frontOfR(W, R) {
  const F = R_FRONT;
  const inBed = (x, z) => inPoly(x, z, R_BED), ltx = F.tip, ltz = F.z0 + (F.teeth - 0.5) * (F.z1 - F.z0) / F.teeth;   // (the bed itself: ground.js; ltx, ltz: the last triangle's tip)
  // plants on a jittered grid: fountain grasses, red-tipped shrubs, flax (IMG_2351)
  const clear = (x, z) => !F.trees.some(([a, b]) => Math.hypot(x - a, z - b) < 1.0);
  for (let z = F.z0 + 0.4; z < F.z1 - 0.3; z += 1.05) {
    for (let x = F.tip + 0.5; x < F.back - 0.3; x += 1.1) {
      const px = x + (R() - 0.5) * 0.6, pz = z + (R() - 0.5) * 0.6;
      if (!inBed(px, pz) || !inBed(px + 0.35, pz) || !inBed(px - 0.35, pz) || !clear(px, pz)) continue;
      const k = R();
      if (k < 0.55) { const hh = 1.0 + R() * 0.6; grassTuft(W, px, pz, R, { h: hh, cols: GRASS }); grassTuft(W, px + 0.12, pz - 0.1, R, { h: hh * 0.9, cols: GRASS }); }
      else if (k < 0.75) shrub(W, px, pz, R, { s: 0.8 + R() * 0.4, cols: RED_TIPS });
      else if (k < 0.9) flax(W, px, pz, R, { h: 1.1 + R() * 0.4 });
      else shrub(W, px, pz, R, { s: 0.7 + R() * 0.3 });
    }
  }
  for (const [x, z] of F.trees) { shadeTree(W, x, z, R, { h: 10 + R(), cols: G.leaf }); addCircle(x, z, 0.5); }
  for (const [x, z] of F.tables) umbrellaTable(W, x, z, R);
  const [lx, lz, lrot, llen] = F.longTable;
  picnic(W, lx, lz, lrot, green, green, green, greenDark, llen);
  for (const [x, z] of F.cans) can(W, x, z);
  // the benches back onto the last triangle's south slanted edge, facing out from it
  const el = Math.hypot(F.back - ltx, F.z1 - ltz);
  const ux = (F.back - ltx) / el, uz = (F.z1 - ltz) / el, rot = Math.atan2(-uz, ux) + Math.PI / 2;
  for (const t of F.benches) bench(W, ltx + ux * t - uz * 0.3, ltz + uz * t + ux * 0.3, rot);
  for (const [x, z, kind] of F.pots) {
    if (kind === 'white') { W.box('flat', x, 0.29, z, 0.5, 0.58, 0.5, color('#f3f2ed')); shrub(W, x, z, R, { s: 0.42, y: 0.56, cols: G.leaf }); }
    else { W.cyl('flat', x, 0, z, 0.2, 0.15, 0.4, 12, color('#b86b45')); shrub(W, x, z, R, { s: 0.4, y: 0.38, cols: G.leaf }); }
    addCircle(x, z, 0.3);
  }
}

// A black mesh bench with a back (IMG_2349). Unrotated it faces -x, its back to +x.
export function bench(W, x, z, rot = 0) {
  W.with(x, 0, z, rot, () => chair(W, 1.8));
  addOBB(x, z, 0.52, 1.85, rot, lift(W) + 0.475);
}

// A red fire hydrant inside a galvanised guard: two rings on three posts (IMG_2365).
function hydrant(W, x, z) {
  const red = color('#c9342c');
  W.cyl('flat', x, 0, z, 0.13, 0.13, 0.62, 10, red);
  W.cyl('flat', x, 0.62, z, 0.15, 0.08, 0.14, 10, red);
  for (const a of [0, Math.PI / 2]) W.cyl('flat', x + Math.cos(a) * 0.14, 0.42, z + Math.sin(a) * 0.14, 0.06, 0.06, 0.1, 6, red);
  for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3; W.cyl('flat', x + Math.cos(a) * 0.55, 0, z + Math.sin(a) * 0.55, 0.035, 0.035, 0.85, 6, galv); }
  for (const y of [0.3, 0.8]) W.ring('flat', x, z, 0.52, 0.58, y, y + 0.06, galv, 18);
  addCircle(x, z, 0.62, 0.86);
}

// The quad's cans: grey plastic with a clear bag (IMG_2333, 2350), and the dark ones (IMG_2336, 2366).
function can(W, x, z, col) { brute(W, x, z, col); addCircle(x, z, 0.32, 0.77); }
