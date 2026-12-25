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

import { color, rng, inPoly, ensureCCW } from './geo.js';
import * as THREE from 'three';
import { STAGE, CEDAR, R_FRONT, CEDAR_PICNIC, CEDAR_CANS, CEDAR_TABLES, CEDAR_TREES, QUAD_SPOTS, LAWN_TREES, LAMPS, PICNIC, PICNIC_COLOR, PICNIC_LIB, lawnHeight } from './layout.js';
import { canvasTex, decalMat } from './toon.js';
import { cedar, groundcover, youngTree, crapeMyrtle, grassTuft, shrub, shadeTree, flax, G } from './nature.js';
import { addCircle, addOBB, addBox, addHeight, addPoly } from './collide.js';
import { LIGHTS } from './lights.js';

const concrete = color('#d9d5cd'), concreteDark = color('#c4bfb6'), black = color('#26282b'),
  stageTop = color('#dcd8cf'), nosing = color('#55585c'),
  GRASS = ['#8a9a5c', '#9aa465', '#7f8f55', '#a8a06a'].map(color), POPPY = [color('#f29a1d'), color('#f5b52a')],
  AUTUMN = ['#c9a13a', '#d98a32', '#9aa03e', '#c0702f'].map(color),
  RED_TIPS = ['#8e3a33', '#7a4a3a', '#5f6b3a', '#a0473c'].map(color),
  green = color('#3f7d4f'), greenDark = color('#2f5f3c'), galv = color('#a9aeb3'), lampLight = color('#fff4cf');

export const STAIR_A = Math.PI / 2;   // the south stair, in the very middle of the curve (Ethan)

export function buildQuad(W, decals) {
  const R = rng(2024);
  stage(W, R);

  // the cedar in a round bed of bark mulch, flush with the paving: no curb, no
  // planting (IMG_2334). The mulch is painted on the ground (ground.js).
  cedar(W, CEDAR.x, CEDAR.z, R);
  addCircle(CEDAR.x, CEDAR.z, 0.9);
  for (const [x, z, rot, kind] of CEDAR_PICNIC) {
    if (kind === 'blue') picnic(W, x, z, rot, color('#7fb2de'), color('#7fb2de'), color('#7fb2de'), color('#5f93c4'));
    else picnic(W, x, z, rot, green, green, green);
  }
  for (const [x, z] of CEDAR_CANS) can(W, x, z);
  for (const [x, z] of CEDAR_TABLES) umbrellaTable(W, x, z, R);
  for (const [x, z] of CEDAR_TREES) { youngTree(W, x, z, R, { h: 4.4 + R() * 1.2, stake: R() < 0.5 }); addCircle(x, z, 0.25); }

  // trees and umbrella tables where the satellite shows them
  QUAD_SPOTS.forEach(([x, z], i) => {
    const nearCedar = Math.hypot(x, z - 8.5) < 12 && z > 7;
    if (!nearCedar && (i % 5 === 0 || i % 5 === 2 || i % 5 === 3)) {
      youngTree(W, x, z, R, { h: 4.2 + R() * 1.4, stake: R() < 0.6, y: lawnHeight(x, z) });
      addCircle(x, z, 0.25);
      // near the cafeteria the beds are planted with low groundcover (IMG_2362, IMG_2366)
      if (z < -12) groundcover(W, x, z, 1.25, G.leaf[i % 4]);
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
  [[-24, -1], [-9, -4], [18, 12], [-29, 18], [5, -17], [-36, -8], [23, 26]].forEach(([x, z]) => trash(W, x, z, R));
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
  W.prism('flat', plat, 0, h, stageTop, { walls: false });
  W.ring('flat', cx, cz, r - T, r, 0, h + WALL, concrete, 22, 0, A - gap);
  W.ring('flat', cx, cz, r - T, r, 0, h + WALL, concrete, 22, A + gap, Math.PI);
  W.ring('flat', cx, cz, r - T, r, 0, h, stageTop, 3, A - gap, A + gap);
  // close the wall's two ends at the opening (ring() leaves its ends open)
  W.quad('flat', P(r - T, A - gap, h), P(r, A - gap, h), P(r, A - gap, h + WALL), P(r - T, A - gap, h + WALL), concrete);
  W.quad('flat', P(r, A + gap, h), P(r - T, A + gap, h), P(r - T, A + gap, h + WALL), P(r, A + gap, h + WALL), concrete);
  // square concrete blocks at both ends of the long steps, as tall as the wall
  for (const s of [-1, 1]) W.slab('flat', cx + (s > 0 ? r - 1.2 : -r), cz - 1.2, cx + (s > 0 ? r : -r + 1.2), cz, 0, h + WALL, concreteDark);
  // three long steps between them, a dark strip on each nosing
  for (let i = 0; i < 3; i++) {
    const z0 = cz - 1.2 + i * 0.4, y = (h / 3) * (i + 1);
    W.slab('flat', cx - r + 1.2, z0, cx + r - 1.2, cz, 0, y, concrete);
    W.slab('flat', cx - r + 1.2, z0, cx + r - 1.2, z0 + 0.06, y, y + 0.004, nosing);
  }
  // two handrails down them beside the east block (IMG_2328, IMG_2330)
  for (const x of [cx + r - 1.9, cx + r - 3.3]) {
    W.rod('flat', [x, 0.9, cz - 1.6], [x, 0.9, cz - 1.25], 0.05, galv);
    W.rod('flat', [x, 0.9, cz - 1.25], [x, h + 0.9, cz + 0.05], 0.05, galv);
    W.rod('flat', [x, h + 0.9, cz + 0.05], [x, h + 0.9, cz + 0.4], 0.05, galv);
    for (const [z, y] of [[cz - 1.6, 0], [cz + 0.4, h]]) W.cyl('flat', x, y, z, 0.03, 0.03, 0.9, 6, galv);
    addBox(x - 0.05, cz - 1.6, x + 0.05, cz + 0.4);
  }
  // galvanised trash cans in front of the blocks
  for (const s of [-1, 1]) {
    const x = cx + s * (r - 0.6), z = cz - 1.8;
    W.cyl('flat', x, 0, z, 0.3, 0.32, 0.9, 12, galv);
    W.cyl('flat', x, 0.9, z, 0.33, 0.33, 0.05, 12, galv);
    addCircle(x, z, 0.36, 0.95);
  }

  // the ramp round the east half, with a low lip wall along its outside; its top
  // end is the stair's landing, level with the platform
  const m = 40, aEnd = A + gap;
  for (let i = 0; i < m; i++) {
    const t0 = (aEnd * i) / m, t1 = (aEnd * (i + 1)) / m, y0 = Math.max(0.012, rampY(t0)), y1 = Math.max(0.012, rampY(t1));
    W.quad('flat', P(r, t0, y0), P(r, t1, y1), P(ring, t1, y1), P(ring, t0, y0), concrete);
    if (eastCheek((t0 + t1) / 2, lip)) continue;
    const l0 = lipY(t0), l1 = lipY(t1);
    W.quad('flat', P(ring, t0, l0), P(ring, t1, l1), P(lip, t1, l1), P(lip, t0, l0), concrete);
    W.quad('flat', P(lip, t0, 0), P(lip, t0, l0), P(lip, t1, l1), P(lip, t1, 0), concreteDark);
    W.quad('flat', P(ring, t0, y0), P(ring, t1, y1), P(ring, t1, l1), P(ring, t0, l0), concrete);
  }
  // the east bed's end: a low wall along the stage's straight edge, in line with
  // the long steps and facing the quad, closing the bed and the lip (Ethan)
  const endT = 0.35;
  W.slab('flat', cx + ring, cz - endT, cx + plant, cz, 0, lipY(0), concrete);

  // the south stair: two steps up from the outer walk to the landing between two
  // cheek walls, a galvanised handrail each side (IMG_2324)
  const s1 = ring + 0.8, s2 = ring + 1.6;     // where the two steps start; the pad runs on to the outer walk
  for (const [a0, a1, y] of [[ring, s1, (2 * h) / 3], [s1, s2, h / 3]]) {
    W.with(cx + ux * (a0 + a1) / 2, 0, cz + uz * (a0 + a1) / 2, -A, () => W.box('flat', 0, y / 2, 0, a1 - a0, y, HW * 2, concrete));
  }
  // the concrete pad at the foot of the steps, between the cheek walls (not mulch).
  // 5 cm up: the ground's painted detail layer lies at 2 cm and is pulled forward, so it hides anything lower
  W.with(cx + ux * (s2 + plant) / 2, 0, cz + uz * (s2 + plant) / 2, -A, () => W.box('flat', 0, 0.025, 0, plant - s2, 0.05, HW * 2, concrete));
  // the landing's front, above the top step
  W.quad('flat', at(ring, HW, (2 * h) / 3), at(ring, -HW, (2 * h) / 3), at(ring, -HW, h), at(ring, HW, h), concrete);
  for (const s of [-1, 1]) {
    const from = s > 0 ? r : ring;             // the west one also closes the landing's side
    // one flat low wall each side, not stepped (Ethan)
    const y = h + 0.15;
    W.with(cx + ux * (from + plant) / 2 + px * s * (HW + 0.15), 0, cz + uz * (from + plant) / 2 + pz * s * (HW + 0.15), -A,
      () => W.box('flat', 0, y / 2, 0, plant - from, y, T, concrete));
    const lo = at(plant - 0.5, s * 0.8, 0.9), hi = at(ring, s * 0.8, h + 0.9), top = at(ring - 0.5, s * 0.8, h + 0.9);
    W.rod('flat', lo, hi, 0.05, galv);
    W.rod('flat', hi, top, 0.05, galv);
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

// A steel tube round the edge of a seat or a back, [w, d] about its middle: what gives a mesh chair its thickness.
function frame(W, y, w, d, t, col) {
  for (const s of [-1, 1]) { W.box('flat', 0, y, s * d / 2, w + t, t, t, col); W.box('flat', s * w / 2, y, 0, t, t, d - t, col); }
}
// A seat with a rolled front, a leaning back in its own frame, arms and four legs. It faces -x; `w` along z.
function chair(W, w, { arms = true, seat = 0.45, d = 0.46, back = 0.46 } = {}) {
  const mesh = black.clone().multiplyScalar(1.7);
  W.box('flat', 0, seat - 0.015, 0, d, 0.045, w, mesh);
  W.with(0, 0, 0, 0, () => frame(W, seat, d, w, 0.05, black));
  W.box('flat', -d / 2 - 0.015, seat - 0.045, 0, 0.035, 0.07, w, black);
  for (let k = 1, n = Math.max(3, Math.round(w / 0.16)); k < n; k++) W.box('flat', 0, seat + 0.012, -w / 2 + (w * k) / n, d - 0.05, 0.014, 0.022, black);   // its ribs
  const m = new THREE.Matrix4().makeTranslation(d / 2 - 0.01, seat + 0.05, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.2 - Math.PI / 2));
  W.withM(m, () => W.with(-back / 2, 0, 0, 0, () => {
    W.box('flat', 0, 0, 0, back, 0.03, w, mesh); frame(W, 0, back, w, 0.05, black);
    for (let k = 1, n = Math.max(3, Math.round(w / 0.16)); k < n; k++) W.box('flat', 0, 0, -w / 2 + (w * k) / n, back - 0.05, 0.05, 0.02, black);
  }));
  for (const s of [-1, 1]) {
    const z = s * (w / 2 - 0.03);
    W.rod('flat', [-d / 2 + 0.03, 0, z], [-d / 2 + 0.05, seat, z], 0.045, black);
    W.rod('flat', [d / 2 + 0.03, 0, z], [d / 2 - 0.02, seat, z], 0.045, black);
    W.rod('flat', [-d / 2 + 0.03, 0.12, z], [d / 2 + 0.02, 0.12, z], 0.03, black);
    if (arms) { W.rod('flat', [-d / 2 + 0.05, seat, z], [-d / 2 + 0.05, seat + 0.22, z], 0.04, black); W.box('flat', 0.02, seat + 0.23, z, d + 0.02, 0.04, 0.06, black); }
  }
}

// The umbrella: one canvas canopy, dark on top and white underneath (as in the photos), stretched over eight ribs. It
// is a single skin with a real edge: curved from the cap to the rim, sagging a little between the ribs, a valance
// hanging from the rim, and the ribs lying right under the cloth.
function umbrella(W, x, z) {
  const dark = color('#34373b'), white = color('#ecebe7'), inside = color('#8d8e8f');
  W.cyl('flat', x, 0.76, z, 0.032, 0.028, 1.93, 10, black);
  const P = [[0.05, 2.7], [0.42, 2.63], [0.82, 2.5], [1.14, 2.35], [1.38, 2.2]], SEG = 4;      // the canopy along a rib: how far out, how high
  const at = (j, q, drop = 0, inset = 0) => {                                                    // j along the rib, q round (8 ribs, SEG steps between)
    const a = (q / (8 * SEG)) * Math.PI * 2, f = (q % SEG) / SEG, sag = 4 * f * (1 - f), [r, y] = P[j], rr = (r - inset) * (1 - 0.075 * sag * (r / 1.38));
    return [x + Math.cos(a) * rr, y - drop - 0.035 * sag * (r / 1.38), z + Math.sin(a) * rr];
  };
  const T = 0.022, N = 8 * SEG;
  for (let q = 0; q < N; q++) {
    const q1 = q + 1;
    for (let j = 0; j < P.length - 1; j++) {
      W.quad('flat', at(j + 1, q1), at(j + 1, q), at(j, q), at(j, q1), dark);
      W.quad('flat', at(j + 1, q, T), at(j + 1, q1, T), at(j, q1, T), at(j, q, T), white);
    }
    const e = P.length - 1;                                                                       // the valance: outside, inside, its hem
    W.quad('flat', at(e, q1, 0.15), at(e, q, 0.15), at(e, q), at(e, q1), dark);
    W.quad('flat', at(e, q, 0.15, T), at(e, q1, 0.15, T), at(e, q1, T, T), at(e, q, T, T), inside);
    W.quad('flat', at(e, q, 0.15), at(e, q1, 0.15), at(e, q1, 0.15, T), at(e, q, 0.15, T), dark);
  }
  W.cyl('flat', x, 2.685, z, 0.075, 0.05, 0.035, 10, dark, { bottom: true }); W.cyl('flat', x, 2.72, z, 0.022, 0.012, 0.09, 6, black);
  W.cyl('flat', x, 1.92, z, 0.055, 0.055, 0.07, 10, black, { bottom: true });                     // the runner the struts slide on
  for (let i = 0; i < 8; i++) {
    const p = P.map((_, j) => at(j, i * SEG, T + 0.012)), a = (i * Math.PI) / 4;
    for (let j = 0; j < 4; j++) W.rod('flat', p[j], p[j + 1], 0.02, black);
    W.rod('flat', [x + Math.cos(a) * 0.05, 1.96, z + Math.sin(a) * 0.05], p[2], 0.016, black);
  }
}

export function umbrellaTable(W, x, z, R) {
  const rot = R() * Math.PI, y0 = lift(W);
  W.cyl('flat', x, 0, z, 0.3, 0.26, 0.06, 14, black);                                       // the foot
  W.cyl('flat', x, 0.06, z, 0.07, 0.06, 0.68, 8, black);
  W.cyl('flat', x, 0.685, z, 0.6, 0.65, 0.05, 20, black, { bottom: true });                  // a dished top with a rolled rim
  W.cyl('flat', x, 0.735, z, 0.65, 0.63, 0.035, 20, black.clone().multiplyScalar(1.7));
  for (let i = 0; i < 4; i++) { const a = rot + Math.PI / 4 + (i * Math.PI) / 2; W.rod('flat', [x, 0.4, z], [x + Math.cos(a) * 0.5, 0.68, z + Math.sin(a) * 0.5], 0.035, black); }
  // four black mesh chairs with backs, joined to the table's frame (IMG_2334, IMG_2339)
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2, sx = x + Math.cos(a) * 0.98, sz = z + Math.sin(a) * 0.98;
    W.rod('flat', [x, 0.12, z], [sx, 0.12, sz], 0.05, black);
    W.with(sx, 0, sz, -a, () => chair(W, 0.46, { arms: false, d: 0.42 }));
    addOBB(sx, sz, 0.5, 0.52, -a, y0 + 0.475);                                            // each one its own thing to bump into, or climb on
  }
  umbrella(W, x, z);
  const ring = Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * 0.6283) * 0.64, z + Math.sin(i * 0.6283) * 0.64]);
  addPoly(ring, y0 + 0.77);
  addCircle(x, z, 0.05);
}

// A picnic table: a top and two benches of planks with their edges turned down, on A-frames of square tube.
function picnic(W, x, z, rot, top, benchA, benchB, frame = greenDark, len = 1.85) {
  const planks = (y, z0, z1, n, t, col) => {
    const w = (z1 - z0) / n, under = col.clone().multiplyScalar(0.7);
    W.box('flat', 0, y - t / 2 - 0.012, (z0 + z1) / 2, len - 0.02, t - 0.02, z1 - z0 - 0.02, under);              // what shows in the gaps
    for (let i = 0; i < n; i++) W.box('flat', 0, y - t / 2, z0 + w * (i + 0.5), len, t, w - 0.014, col.clone().multiplyScalar(0.95 + ((i * 7) % 3) * 0.05));
    for (const s of [-1, 1]) W.box('flat', 0, y - t - 0.02, s > 0 ? z1 - 0.02 : z0 + 0.02, len, 0.06, 0.03, under);
  };
  W.with(x, 0, z, rot, () => {
    planks(0.785, -0.39, 0.39, 5, 0.05, top);
    planks(0.47, 0.51, 0.81, 2, 0.05, benchA);
    planks(0.47, -0.81, -0.51, 2, 0.05, benchB);
    for (const sx of len > 2.2 ? [-len / 2 + 0.25, 0, len / 2 - 0.25] : [-0.68, 0.68]) {
      W.box('flat', sx, 0.385, 0, 0.07, 0.07, 1.6, frame);
      W.box('flat', sx, 0.7, 0, 0.07, 0.06, 0.72, frame);
      for (const s of [-1, 1]) {
        W.rod('flat', [sx, 0.7, s * 0.28], [sx, 0.02, s * 0.62], 0.07, frame);
        W.box('flat', sx, 0.02, s * 0.62, 0.12, 0.04, 0.2, frame);
      }
    }
    W.rod('flat', [-len / 2 + 0.3, 0.36, 0], [len / 2 - 0.3, 0.36, 0], 0.05, frame);
  });
  const y0 = lift(W), c = Math.cos(rot), s = Math.sin(rot);
  addOBB(x, z, len, 0.8, rot, y0 + 0.785);                                               // the top, and each bench on its own
  for (const k of [-0.66, 0.66]) addOBB(x + s * k, z + c * k, len, 0.3, rot, y0 + 0.47);
}

// A quad lamp (IMG_2332, IMG_2335): a black pole on a round concrete base, a
// round head held up in a yoke, and a school banner on two arms. The banners
// alternate between CHARGER STRONG and WILCOX CHARGERS.
function lamp(W, decals, x, z, i, R) {
  W.cyl('flat', x, 0, z, 0.3, 0.26, 0.55, 10, concrete);
  W.cyl('flat', x, 0.55, z, 0.075, 0.055, 3.9, 8, black);
  for (const s of [-1, 1]) W.rod('flat', [x, 4.35, z], [x + s * 0.34, 4.75, z], 0.03, black);
  W.cyl('flat', x, 4.72, z, 0.4, 0.4, 0.12, 16, black);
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
  const F = R_FRONT, BX = F.front, mulch = color('#5e4231');
  const tw = (F.z1 - F.z0) / F.teeth;
  const TEETH = Array.from({ length: F.teeth }, (_, i) => [F.z0 + i * tw, F.z0 + (i + 1) * tw, F.tip, F.z0 + (i + 0.5) * tw]);
  // one outline, peaks and valleys all the way: its two ends run to a point at the strip's back
  // line rather than stopping square (Ethan, the aerial view), with the valleys on the front line
  const OUT = [[F.back, F.z0]];
  TEETH.forEach(([, z1, tx, tz], i) => { OUT.push([tx, tz]); if (i < TEETH.length - 1) OUT.push([BX, z1]); });
  OUT.push([F.back, F.z1]);
  const P = ensureCCW(OUT), inBed = (x, z) => inPoly(x, z, P);
  W.prism('flat', P, 0, 0.06, mulch);
  addPoly(P);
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
  const [, , ltx, ltz] = TEETH[TEETH.length - 1], el = Math.hypot(F.back - ltx, F.z1 - ltz);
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

function can(W, x, z) {
  W.cyl('flat', x, 0, z, 0.3, 0.32, 0.9, 12, galv);
  W.cyl('flat', x, 0.9, z, 0.33, 0.33, 0.05, 12, galv);
  addCircle(x, z, 0.36, 0.95);
}

function trash(W, x, z, R) {
  const col = R() < 0.5 ? galv : color('#3a4a5a');
  W.cyl('flat', x, 0, z, 0.3, 0.32, 0.9, 12, col);
  W.cyl('flat', x, 0.9, z, 0.33, 0.33, 0.05, 12, col);
  W.blob('flat', x, 0.95, z, 0.32, 0.14, 0.32, col);
  addCircle(x, z, 0.36, 0.95);
}

// Used by the ground painter: where the plaza should show mulch rings.
export function treeSpots() {
  const out = [];
  QUAD_SPOTS.forEach(([x, z], i) => {
    const nearCedar = Math.hypot(x, z - 8.5) < 12 && z > 7;
    if (!nearCedar && (i % 5 === 0 || i % 5 === 2 || i % 5 === 3)) out.push([x, z]);
  });
  return out.concat(CEDAR_TREES);
}
