// The science building (S101–S120), the Lecture Hall and the ground round them, from Ethan's photos IMG_2411–2452.
// The outline is OpenStreetMap's (layout.js, 'S…'); sizes on the walls are read off doors (2.15 m) and the photos.
//   faces     cream plaster with real joints; a blue-grey band round the ends and the hall (IMG_2412, 2438)
//   canopy()  four runs of curved standing-seam roof on square posts, each post carrying two arched beams; left open beside
//             the wall over the tiled bays; the two in the court meet in a mitre (IMG_2415, 2430, 2439)
//   bays()    pairs of maroon-tiled window bays under one arch, a scupper high on the wall above each (IMG_2430)
//   office()  the teal glass box on the corner (IMG_2423, 2424), with the taller, arched block behind it
//   tower(), hall()   the maroon tower with its sail of glass, and the hall under one long arc (IMG_2411, 2412)
//   ramp()    the curved ramp up to the hall's stage doors, and the court inside it (IMG_2412, 2413)
//   (the curved roofs are 'metal': collide.js lets you stand on that one where it slopes)
//   strips(), south()   turf, bark, chairs, log fence, bike racks; the court's oaks; the redwoods (IMG_2434–2450)
// Judged from the photos, not measured: how far back the raised roofs stand, and where each door falls between two bays.
// Left out: people, cars, posters.

import * as THREE from 'three';
import { color, rng } from './geo.js';
import { BUILDINGS, SCI, sciHill } from './layout.js';
import { wallEdges, onWall, courses, slats, rim, bar, glassIn, deepDoor, rWall, LIT, DARK } from './buildings.js';
import { canvasTex, decalMat } from './toon.js';
import { LIGHTS } from './lights.js';
import { seat, tap } from './things.js';
import { addCircle, addHeight, addOBB, addSegment, addBox } from './collide.js';
import { shadeTree, forked, conifer, shrub, flax, grassTuft } from './nature.js';
import { picnic, poppies } from './quad.js';
import { brute } from './quadwear.js';
import { curb, arc } from './frontlot.js';

const CREAM = color('#efe7d0'), JOINT = color('#cbc2ab'), BAND = color('#8b918d'), CAP = color('#e0dac8'), ROOFG = color('#bfc2be'), UNDER = color('#8b959c'), PALE = color('#d9dad8'),
  POST = color('#d2d6d0'), DOOR = color('#a4aaa6'), DFRAME = color('#939a96'), GROUT = color('#c9b3b0'), BRONZE = color('#2a2624'), BLACK = color('#1b1c1f'), TEAL = color('#4fc6d6'), TEAL_D = color('#3cb0c8'), BLIND = color('#7fc3c6'),
  NAVY = color('#25345f'), RAIL = color('#6d7376'), CONC = color('#cbc6bb'), WHITE = color('#eceae3'), RED = color('#b3282d'), STEEL = color('#b3b8bd'), SHADE = color('#8d9297'), GALV = color('#a9aeb3'), LOG = color('#b39674');
const TILE = ['#8d5562', '#925a67', '#87505d', '#965f6b', '#8f5764'].map(color), CAP_M = color('#703a44');
const Y1 = 2.4, Y2 = 3.7, ROOF = 4.75, TOP = 5.35, GAP = 0.009;                       // the level joints, the roof, the parapet
const D = 4.1, PD = 3.1, RR = 6.35, roofY = (d) => Y2 - RR + Math.sqrt(RR * RR - d * d);   // the canopies' curve, d metres from the wall: level at the wall, the eave down at 2.2 (measured off IMG_2415, 2430, 2439); PD: the posts
const signs = [];

export function buildScience(W, decals) {
  W.bevel = false; signs.length = 0;
  body(W);
  north(W); west(W); courtFaces(W); ends(W);
  office(W);
  // the raised roofs with clerestory windows (IMG_2412, 2424, 2442) and the plain shafts
  clere(W, [-78.8, 91.9, -71.4, 100.3], 4.4, 7.1, -75.6, { n: [[4.45, 7.2, 4], [2.9, 4.15, 2]], w: [[0.3, 3.2, 4], [3.5, 4.9, 2]] }, 0.5);   // (placed by solving IMG_2423 and 2424 together)
  clere(W, [-50, 97.2, -38, 105.6], ROOF, 7.8, -44.5, { n: [[1, 5.4, 4], [6.6, 11, 4]], s: [[1, 5.4, 4], [6.6, 11, 4]], e: [[1, 3.8, 3], [4.6, 7.4, 3]] });
  for (const [x, z, w, d, h] of [[-34, 99.2, 2.4, 2.4, 9.1], [-44.8, 108.2, 2.3, 2, 7.9], [-41.8, 108.2, 1.5, 1.8, 7.7], [-63, 113, 2, 2, 8.2], [-66, 138.8, 2.8, 2.2, 7.9], [-72.6, 138.8, 2.8, 2.2, 7.9]]) shaft(W, x, z, w, d, h);
  tower(W); hall(W);
  ramp(W); court(W); strips(W); south(W);
  putSigns(decals);
}

// ── small parts ──
const face = (W, e, y0, y1, o = {}) => {
  courses(W, e, o.t0 ?? 0, o.t1 ?? e.len, y0, y1, { mat: 'plaster', col: CREAM, groove: JOINT, ...o, ts: [] });
  onWall(W, e, 0, 0, 0.0315, () => { for (const t of o.ts || []) if (!(o.holes || []).some((h) => t > h[0] && t < h[1])) W.quad('line', [t - 0.006, y0, 0], [t + 0.006, y0, 0], [t + 0.006, y1, 0], [t - 0.006, y1, 0], JOINT); });   // (the panels' joints are hairlines: IMG_2430)
};
// a stretch of wall, its two level joints and the band between them when it has one
function wall(W, e, { band = false, top = TOP, ts = [], holes = [], t0, t1 } = {}) {
  face(W, e, 0, Y1 - GAP, { ts, holes, t0, t1 }); face(W, e, Y1 + GAP, Y2 - GAP, { ts, holes, t0, t1, col: band ? BAND : CREAM }); face(W, e, Y2 + GAP, top, { ts, holes, t0, t1 });
  onWall(W, e, 0, 0, 0.002, () => { for (const y of [Y1, Y2]) W.quad('line', [t0 ?? 0, y - GAP, 0], [t1 ?? e.len, y - GAP, 0], [t1 ?? e.len, y + GAP, 0], [t0 ?? 0, y + GAP, 0], JOINT); });
}
const DW = 0.95, DH = 2.15, hole = (t, w = DW, h = DH) => [t - w / 2 - 0.08, t + w / 2 + 0.08, -0.1, h + 0.07];
// a plain steel door with its round sticker; `name`: the navy plate beside it, s: which side
function door(W, e, t, name = null, s = -1, { w = DW, kick = false } = {}) {
  deepDoor(W, e, t, w, DH, DOOR, { glass: false, frameCol: DFRAME, single: true, plain: true });
  onWall(W, e, t, 0, 0.03, () => {
    if (kick) W.box('steel', 0, 0.16, 0.062, w - 0.1, 0.26, 0.006, STEEL);
    W.box('coat', s * (w / 2 + 0.34), 1.55, 0.008, 0.3, 0.13, 0.014, NAVY);
  });
  if (name) signs.push([e, t + s * (w / 2 + 0.34), 1.55, 0.05, 0.29, 0.12, name]);
}
// the black half-shade lamps by the bays
function lamp(W, e, t, y = 2.55, lit = true) {
  onWall(W, e, t, y, 0.03, () => {
    W.bevel = true; W.box('coat', 0, 0.02, 0.07, 0.2, 0.3, 0.14, BLACK); W.bevel = false;                        // (a flat black wall pack with a pale lens: IMG_2417)
    W.quad('glow', [-0.075, -0.1, 0.142], [0.075, -0.1, 0.142], [0.075, 0.06, 0.142], [-0.075, 0.06, 0.142], color('#ffe6bd'));
  });
  if (lit) LIGHTS.push([e.ax + e.dx * t + e.nx * 0.25, e.az + e.dz * t + e.nz * 0.25, y - 0.15, 3.6]);
}
function flood(W, e, t) {                                                            // up on the parapet
  onWall(W, e, t, TOP, -0.1, () => { W.box('coat', 0, 0.12, 0, 0.05, 0.2, 0.05, BLACK); W.box('coat', 0, 0.3, 0.06, 0.34, 0.24, 0.1, BLACK); W.quad('glass', [-0.14, 0.2, 0.115], [0.14, 0.2, 0.115], [0.14, 0.4, 0.115], [-0.14, 0.4, 0.115], DARK, 'auto'); });
}
const camera = (W, e, t, y = 4.9) => onWall(W, e, t, y, 0.03, () => { W.box('coat', 0, 0.06, 0.08, 0.07, 0.07, 0.16, WHITE); W.cyl('coat', 0, -0.07, 0.17, 0.04, 0.075, 0.09, 12, BLACK, { bottom: true }); });
const bell = (W, e, t, y = 2.7) => onWall(W, e, t, y, 0.03, () => { W.box('coat', 0, 0, 0.03, 0.14, 0.14, 0.06, RED); W.with(0, 0, 0.06, 0, () => disc(W, 0, 0, 0.025, 0.1, RED)); });
function disc(W, x, y, z, r, col, mat = 'coat') {
  const P = [], N = [], n = 16; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319; P.push([x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z]); N.push([0, 0, 1], [0, 0, 1], [0, 0, 1]); } W.tris(mat, P, N, null, col);
}
// glazed tiles over a face in the x-y plane, with pale grout between; up(x): the top edge
function tiles(W, x0, x1, y0, up, z, s, R, skip = () => false, sy = s) {
  const n = Math.max(1, Math.round((x1 - x0) / s)), w = (x1 - x0) / n, g = 0.009, hi = Math.max(up(x0), up(x1), up((x0 + x1) / 2));
  for (let j = 0; y0 + j * sy < hi - 0.03; j++) for (let i = 0; i < n; i++) {
    const c = TILE[(R() * 5) | 0]; if (skip(i, j)) continue;
    const a = x0 + i * w + g, b = x0 + (i + 1) * w - g, p = y0 + j * sy + g, q = y0 + (j + 1) * sy - g, qa = Math.min(q, up(a) - g), qb = Math.min(q, up(b) - g);
    if (qa > p && qb > p) W.quad('steel', [a, p, z], [b, p, z], [b, qb, z], [a, qa, z], c);
  }
}

// ── the building's bulk ──
const plain = [[-71.6, 87.8], [-30, 87.8], [-30, 114.5], [-57, 114.5], [-57, 141.8], [-84.4, 141.8], [-84.4, 100.4], [-71.6, 100.4]];   // (without the two niches)
function body(W) {
  const S = BUILDINGS.find((b) => b.id === 'S').poly;
  W.prism('plaster', S, 0, Y1, CREAM, { top: false });
  W.prism('plaster', plain, Y1, ROOF, CREAM, { topMat: 'roof', topCol: color('#d9d8d3'), bottom: true });
  for (const e of wallEdges(plain)) {
    const a = 0.13, k = (d) => [e.ax + e.dx * 0 - e.nx * d, e.az - e.nz * d, e.bx - e.nx * d, e.bz - e.nz * d], [x0, z0, x1, z1] = k(a);
    W.beam('plaster', x0, z0, x1, z1, ROOF, TOP, 0.26, CREAM);
    W.beam('coat', x0 + e.nx * 0.03 - e.dx * 0.03, z0 + e.nz * 0.03 - e.dz * 0.03, x1 + e.nx * 0.03 + e.dx * 0.03, z1 + e.nz * 0.03 + e.dz * 0.03, TOP, TOP + 0.05, 0.4, CAP);
  }
}

// ── the canopies ──
// posts: where along the wall. open: the stretches (over the bays) where the roof starts 95 cm out from the wall. m0, m1:
// this end is mitred into the other run.
const DS = [0, 0.5, 0.95, 1.5, 2.05, 2.6, PD, 3.65, D];
function canopy(W, e, t0, t1, posts, open, { m0 = false, m1 = false } = {}) {
  const A = (d) => (m0 ? t0 + d : t0), B = (d) => (m1 ? t1 - d : t1), nor = (d) => [0, Math.sqrt(RR * RR - d * d) / RR, d / RR], neg = (v) => v.map((q) => -q);
  const isOpen = (t) => open.some(([a, b]) => t > a && t < b);
  W.with(e.ax, 0, e.az, e.rot, () => {
    const cuts = [t0, ...open.flat(), t1];
    for (let k = 0; k + 1 < cuts.length; k++) for (let i = 0; i + 1 < DS.length; i++) {
      const p = cuts[k], q = cuts[k + 1], u = DS[i], v = DS[i + 1]; if (isOpen((p + q) / 2) && v < 0.96) continue;
      const a0 = Math.max(p, A(u)), a1 = Math.max(p, A(v)), b0 = Math.min(q, B(u)), b1 = Math.min(q, B(v)), yu = roofY(u), yv = roofY(v), n0 = nor(u), n1 = nor(v);
      W.tris('metal', [[a1, yv, v], [b1, yv, v], [b0, yu, u], [a1, yv, v], [b0, yu, u], [a0, yu, u]], [n1, n1, n0, n1, n0, n0], null, ROOFG);
      const h = 0.05, m0_ = neg(n0), m1_ = neg(n1);
      W.tris('coat', [[a1, yv - h, v], [b0, yu - h, u], [b1, yv - h, v], [a1, yv - h, v], [a0, yu - h, u], [b0, yu - h, u]], [m1_, m0_, m1_, m1_, m0_, m0_], null, UNDER);
    }
    // the standing seams, and the deck's ribs under them
    for (let t = t0 + 0.2; t < t1; t += 0.42) {
      const lim = Math.min(m0 ? t - t0 : D, m1 ? t1 - t : D, D), from = isOpen(t) ? 0.95 : 0; if (lim < from + 0.1) continue;
      const n = 6; for (let i = 0; i < n; i++) {
        const u = from + ((lim - from) * i) / n, v = from + ((lim - from) * (i + 1)) / n, yu = roofY(u), yv = roofY(v), h = 0.055, w = 0.018;
        W.quad('coat', [t - w, yu, u], [t - w, yv, v], [t - w, yv + h, v], [t - w, yu + h, u], ROOFG); W.quad('coat', [t + w, yv, v], [t + w, yu, u], [t + w, yu + h, u], [t + w, yv + h, v], ROOFG);
        W.quad('coat', [t - w, yv + h, v], [t + w, yv + h, v], [t + w, yu + h, u], [t - w, yu + h, u], PALE);
        if (i % 2 === 0) { const v2 = from + ((lim - from) * (i + 2)) / n, y2 = roofY(v2); W.quad('coat', [t + 0.06, yu - 0.085, u], [t + 0.2, yu - 0.085, u], [t + 0.2, y2 - 0.085, v2], [t + 0.06, y2 - 0.085, v2], SHADE); }
      }
    }
    // the eave: a flat fascia with a lip, in lengths; the arched ends, in segments
    const ye = roofY(D), a = A(D), b = B(D);
    W.box('coat', (a + b) / 2, ye - 0.08, D + 0.02, b - a, 0.2, 0.05, PALE); W.box('coat', (a + b) / 2, ye + 0.03, D + 0.045, b - a, 0.03, 0.1, PALE);
    for (let t = a + 3; t < b - 1; t += 3) W.box('coat', t, ye - 0.08, D + 0.028, 0.03, 0.205, 0.05, SHADE);
    for (const [t, s, on] of [[t0, -1, !m0], [t1, 1, !m1]]) if (on) for (let i = 0; i < 9; i++) {
      const u = (D + 0.04) * i / 9 + 0.004, v = (D + 0.04) * (i + 1) / 9 - 0.004, yu = roofY(Math.min(u, D)), yv = roofY(Math.min(v, D)), x = t + s * 0.03;
      const P = [[x, yu - 0.2, u], [x, yv - 0.2, v], [x, yv + 0.05, v], [x, yu + 0.05, u]]; W.quad('coat', ...(s < 0 ? P : [P[1], P[0], P[3], P[2]]), PALE);
      W.quad('coat', [x - 0.05, yv + 0.05, v], [x + 0.05, yv + 0.05, v], [x + 0.05, yu + 0.05, u], [x - 0.05, yu + 0.05, u], PALE);
    }
    for (const [p, q] of open) {                                                       // the opening's own edges
      W.box('coat', (p + q) / 2, roofY(0.95) - 0.03, 0.94, q - p, 0.13, 0.03, PALE);
      for (const t of [p, q]) W.rod('coat', [t, roofY(0.05) - 0.05, 0.02], [t, roofY(0.95) - 0.05, 0.95], 0.08, PALE);
    }
    // purlins, the wall plate, the deep beam over the posts
    for (const [d, h, w] of [[0.95, 0.14, 0.09], [1.95, 0.14, 0.09], [PD, 0.24, 0.12], [3.85, 0.1, 0.09]]) { const p = A(d) + 0.1, q = B(d) - 0.1; W.box('coat', (p + q) / 2, roofY(d) - 0.09 - h / 2, d, q - p, h, w, POST); }
    // the posts, and a pair of arched beams from each to one plate on the wall
    const beam = (t, f, w, d0 = 0.05, d1 = PD) => { let l = null; for (let i = 0; i <= 6; i++) { const d = d0 + ((d1 - d0) * i) / 6, c = [t, f(d), d]; if (l) W.rod('coat', l, c, w, POST); l = c; } };
    const low = (d) => 2.24 + 1.0 * Math.sqrt(Math.max(0, 1 - (d / 3.36) ** 2));      // from the same plate on the wall down to the post's top (IMG_2417, 2438)
    posts.forEach((t, i) => {
      W.box('coat', t, 1.26, PD, 0.13, 2.52, 0.13, POST); W.box('coat', t, 0.012, PD, 0.24, 0.024, 0.24, POST);
      const corner = (m0 && t - t0 < 3.6) || (m1 && t1 - t < 3.6);
      if (corner) return;
      beam(t, (d) => roofY(d) - 0.17, 0.13, 0.05, 3.95); beam(t, low, 0.12);
      W.box('coat', t, 3.36, 0.04, 0.24, 0.5, 0.03, PALE);
      const n = posts[i + 1]; if (n) beam((t + n) / 2, (d) => roofY(d) - 0.15, 0.11, 0.05, 3.95);
    });
  });
  for (const t of posts) addBox(...[0, 1].flatMap((k) => [e.ax + e.dx * t + e.nx * 3 + (k ? 0.08 : -0.08), e.az + e.dz * t + e.nz * 3 + (k ? 0.08 : -0.08)]), 2.7);
}
const evenly = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

// ── a pair of tiled bays, and the scupper on the wall above ──
const HW = 3, BD = 0.6, TS = 1 / 3;                                                    // nine tiles across a half, four under its windows (IMG_2417, 2430)
function bays(W, e, tc) {
  const R = rng(700 + Math.round(e.ax * 3 + e.az * 7 + tc * 11)), top = (u) => 2.86 - 0.44 * (u / HW) ** 2;
  onWall(W, e, tc, 0, 0.02, () => {
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -HW - 0.05 : 0.05, x1 = x0 + HW, z = BD + (s > 0 ? 0.04 : 0), N = 8;     // (one half stands a little prouder)
      for (let i = 0; i < N; i++) {
        const a = x0 + (HW * i) / N, b = x0 + (HW * (i + 1)) / N;
        W.quad('flat', [a, 0, z], [b, 0, z], [b, top(b), z], [a, top(a), z], GROUT);
        const l = 0.05, h = 0.045;                                                  // the metal cap along the arch
        W.quad('coat', [a, top(a) + h, z + l], [b, top(b) + h, z + l], [b, top(b) + h, 0], [a, top(a) + h, 0], PALE);
        W.quad('coat', [a, top(a) - 0.03, z + l], [b, top(b) - 0.03, z + l], [b, top(b) + h, z + l], [a, top(a) + h, z + l], PALE);
      }
      W.quad('flat', [x1, 0, z], [x1, 0, 0], [x1, top(x1), 0], [x1, top(x1), z], GROUT); W.quad('flat', [x0, 0, 0], [x0, 0, z], [x0, top(x0), z], [x0, top(x0), 0], GROUT);
      const wide = [1, 4], slim = [5, 8];                                             // two windows a half, each three tiles by three
      const win = (i, j) => j >= 4 && j < 7 && ((i >= wide[0] && i < wide[1]) || (i >= slim[0] && i < slim[1]));
      tiles(W, x0, x1, 0, top, z + 0.005, TS, R, win);
      for (const [p, q] of [wide, slim]) {
        const a = x0 + p * TS, b = x0 + q * TS, y0 = 4 * TS, y1 = 7 * TS;
        W.with(0, 0, z, 0, () => { glassIn(W, a + 0.05, b - 0.05, y0 + 0.05, y1 - 0.05, LIT, 0.004); rim(W, a, b, y0, y1, 0.055, BRONZE, 0.045); for (let y = y0 + 0.12; y < y1 - 0.6; y += 0.05) W.quad('line', [a + 0.08, y + 0.5, 0.012], [b - 0.08, y + 0.5, 0.012], [b - 0.08, y + 0.512, 0.012], [a + 0.08, y + 0.512, 0.012], color('#6f7478')); });
      }
      if (s > 0) W.with(x1, 0, z, Math.PI / 2, () => tiles(W, 0.01, z, 0, () => top(x1), 0.005, 0.6, R, undefined, TS));
      else W.with(x0, 0, 0, -Math.PI / 2, () => tiles(W, 0, z - 0.01, 0, () => top(x0), 0.005, 0.6, R, undefined, TS));
    }
    // the arch's flashing, a line on the wall just above
    for (let i = 0; i < 12; i++) { const a = -HW + i * HW / 6, b = a + HW / 6; W.quad('coat', [a, top(a) + 0.1, 0.03], [b, top(b) + 0.1, 0.03], [b, top(b) + 0.13, 0.03], [a, top(a) + 0.13, 0.03], CAP); }
  });
  if (e.nx < 0) onWall(W, e, tc, 0, 0.02, () => { W.box('plaster', 0, 1.36, BD + 0.04, 0.09, 2.7, 0.09, CREAM); });   // (IMG_2430)
  scupper(W, e, tc);
}
function scupper(W, e, t) {
  onWall(W, e, t, 4.38, 0.03, () => {
    const w = 0.62, n = 14, hi = (x) => 0.2 * (x / w) ** 2, lo = (x) => 0.2 * (x / w) ** 2 - 0.34 * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)), out = (x) => 0.3 * Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
    const P = (x, k) => [x, hi(x) + (lo(x) - hi(x)) * k, out(x) * (1 - k * k * 0.85) + 0.005], no = (x, k) => { const v = [x * 0.5, -0.7 * k - 0.05, 1 - k * 0.4], l = Math.hypot(...v); return v.map((q) => q / l); };
    for (let i = 0; i < n; i++) {
      const a = -w + (2 * w * i) / n, b = a + (2 * w) / n;
      for (let k = 0; k < 4; k++) { const u = k / 4, v = (k + 1) / 4; W.tris('plaster', [P(a, v), P(b, v), P(b, u), P(a, v), P(b, u), P(a, u)], [no(a, v), no(b, v), no(b, u), no(a, v), no(b, u), no(a, u)], null, CREAM); }
      W.quad('plaster', P(a, 0), P(b, 0), [b, hi(b), 0], [a, hi(a), 0], CREAM);
    }
    W.quad('line', [-0.1, -0.12, 0.293], [0.1, -0.12, 0.293], [0.1, -0.09, 0.3], [-0.1, -0.09, 0.3], BLACK);
    W.box('plaster', 0, -0.5, 0.05, 0.11, 0.5, 0.1, CREAM);
  });
}
const pairs = (tcs) => tcs.map((t) => [t - HW - 0.1, t + HW + 0.1]);

// ── the four long faces ──
function run(W, e, { doors, tcs, ts }) {
  wall(W, e, { ts, holes: doors.map(([t]) => hole(t)) });
  for (const t of tcs) bays(W, e, t);
  for (const [t, name, s, o] of doors) door(W, e, t, name, s, o);
}
function north(W) {
  // (t runs east to west. The rhythm, measured off IMG_2415, 2439 and 2442, is the same from every free end: a door, a pair
  // of bays, two doors, a pair of bays 12.1 m on.)
  const e = rWall(-71.6, 87.8, -30, 87.8, 0, -1), tcs = [6.25, 18.4, 31.2];
  run(W, e, { tcs, ts: [2.4, 9.6, 13.2, 21.8, 25.2, 34.6, 38.9], doors: [[1.27, 'PHYSICS 101', -1], [12.1, null, 1], [14.4, null, -1], [24, null, 1], [26.4, null, -1], [37.9, null, -1], [39.8, 'BOYS', -1]] });
  canopy(W, e, 0.3, 41.2, evenly(0.45, 41.05, 4.25), pairs(tcs));
  lamp(W, e, 2.65); lamp(W, e, 13.25); lamp(W, e, 25.2); camera(W, e, 41.2); camera(W, e, 0.25, 5.1); flood(W, e, 26.5); flood(W, e, 41.0);
  covers(W, e, [10.6, 24.4]); brute(W, -36.9, 85.15);
}
function west(W) {
  const e = rWall(-84.4, 100.4, -84.4, 141.8, -1, 0), tcs = [10.6, 23, 35.2];          // (north to south)
  run(W, e, { tcs, ts: [4.9, 7.2, 16.8, 28.2, 39.0], doors: [[1.9, 'GIRLS', -1], [3.8, 'CHEMISTRY 112', -1], [15.7, null, 1], [17.9, null, -1], [27.1, null, 1], [29.3, null, -1], [40.15, 'SCIENCE LAB 114', 1]] });
  onWall(W, e, 1.9, 0, 0.1, () => slats(W, 0, 0.5, 0.5, 0.4, { col: DOOR, frame: DFRAME, out: 0.05 }));
  onWall(W, e, 0.6, 1.55, 0.035, () => W.box('coat', 0, 0, 0.004, 0.3, 0.13, 0.014, NAVY)); signs.push([e, 0.6, 1.55, 0.05, 0.29, 0.12, 'RISER ROOM']);
  canopy(W, e, 0.5, 41.1, evenly(0.65, 40.95, 4.25), pairs(tcs));
  lamp(W, e, 6.2); lamp(W, e, 16.8); lamp(W, e, 28.2); bell(W, e, 4.7, 3); camera(W, e, 0.4); camera(W, e, 41); flood(W, e, 0.9);
  onWall(W, e, 38.8, 0, 0.03, () => {                                                 // the fire riser
    W.cyl('coat', 0, 0, 0.16, 0.055, 0.055, 2.9, 10, WHITE); W.cyl('coat', 0, 0.75, 0.16, 0.09, 0.09, 0.1, 10, WHITE); W.cyl('coat', 0, 1.35, 0.16, 0.09, 0.09, 0.22, 10, RED);
    W.rod('steel', [-0.16, 1.02, 0.28], [0.16, 1.02, 0.28], 0.03, RED); W.rod('steel', [0, 1.02, 0.16], [0, 1.02, 0.28], 0.03, STEEL);
  });
  covers(W, e, [11.8, 25.2]);
  const p = (t, d) => [e.ax + e.nx * d, e.az + t]; brute(W, ...p(16.8, 0.45));
}
function courtFaces(W) {
  const a = rWall(-57, 114.5, -57, 141.8, 1, 0), ta = [6.2, 18.1];                     // (the west wing's: south to north)
  run(W, a, { tcs: ta, ts: [2.4, 9.6, 13.2, 21.6], doors: [[1.2, 'SCIENCE LAB 115', -1], [12.1, null, 1], [14.3, null, -1], [23.9, null, -1, { kick: true }], [25.7, null, 1]] });
  canopy(W, a, 0.3, 27.3, evenly(0.45, 23.2, 4.3), pairs(ta), { m1: true });
  const b = rWall(-57, 114.5, -30, 114.5, 0, 1), tb = [8.7, 20.7];                     // (the north wing's: west to east)
  run(W, b, { tcs: tb, ts: [5.3, 13.7, 17.3, 24.4], doors: [[1.4, null, 1], [3.2, null, 1], [12.6, null, 1], [14.8, null, -1], [25.75, 'PHYSICS 120', 1]] });
  canopy(W, b, 0, 26.7, evenly(3.8, 26.55, 4.3).slice(1), pairs(tb), { m0: true });
  lamp(W, a, 9.9); lamp(W, a, 22.2); lamp(W, b, 13.7); lamp(W, b, 24.4); camera(W, a, 0.35, 5.0); covers(W, a, [15.6]); covers(W, b, [13.5]);
  brute(W, -54.4, 140.75); brute(W, -29.75, 117.95);
}
function covers(W, e, ts) {                                                            // round brown covers in the walk
  for (const t of ts) { const x = e.ax + e.dx * t + e.nx * 1.9, z = e.az + e.dz * t + e.nz * 1.9; W.with(x, 0.034, z, 0, () => { W.with(0, 0, 0, 0, () => flatDisc(W, 0.31, color('#8f8a80'))); W.with(0, 0.004, 0, 0, () => flatDisc(W, 0.27, color('#6e4a38'))); }); }
}
function flatDisc(W, r, col) { const P = [], N = []; for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.28319, b = ((i + 1) / 22) * 6.28319; P.push([0, 0, 0], [Math.cos(b) * r, 0, Math.sin(b) * r], [Math.cos(a) * r, 0, Math.sin(a) * r]); N.push([0, 1, 0], [0, 1, 0], [0, 1, 0]); } W.tris('chip', P, N, null, col); }

// ── the ends ──
function ends(W) {
  const R = rng(812);
  // the north wing's east end, banded, up to the tower; the sliver past it
  wall(W, rWall(-30, 87.8, -30, 98.8, 1, 0), { band: true, ts: [3.7, 7.4] });
  wall(W, rWall(-30, 112.8, -30, 114.5, 1, 0), {});
  // the south end (IMG_2438): t runs west to east
  const s = rWall(-84.4, 141.8, -57, 141.8, 0, 1);
  wall(W, s, { band: true, ts: [5.4, 10.9, 16.4, 21.9], holes: [hole(15.3), [11.0, 12.0, 0.3, 3.0]] });
  door(W, s, 15.3); lamp(W, s, 15.3, 2.75); bell(W, s, 13.9);
  onWall(W, s, 11.5, 1.65, 0.01, () => slats(W, 0, 0, 0.8, 2.55, { col: color('#cfc9b8'), frame: CAP, out: 0.1 }));
  onWall(W, s, 11.5, 0, 0.03, () => { W.box('coat', 0, 3.4, 0.09, 0.42, 0.55, 0.18, SHADE); W.box('coat', 0.08, 4.4, 0.05, 0.05, 1.5, 0.05, SHADE); });
  onWall(W, s, 19.4, 0, 0.03, () => { for (const x of [0, 0.4]) W.box('coat', x, 0.55, 0.03, 0.09, 0.14, 0.05, SHADE); });
  for (const [t, y] of [[26.9, 3.75], [26.6, 3.4]]) onWall(W, s, t, y, 0.03, () => { W.rod('steel', [0, 0, 0], [0, 0, 0.16], 0.03, SHADE); W.with(0, 0, 0.16, 0, () => { W.box('coat', 0, 0, 0.06, 0.18, 0.18, 0.12, SHADE); disc(W, 0, 0, 0.122, 0.12, BLACK); }); });   // loudspeakers
  camera(W, s, 27.1, 5.15); onWall(W, s, 26.75, 3.75, 0.03, () => {        // two loudspeakers on the blue band (IMG_2438)
    for (const [x, y, d] of [[0, 0, 0.36], [0.16, 0.42, 0.3]]) { W.rod('coat', [x, y, 0], [x, y, d - 0.16], 0.04, BLACK); W.cyl('coat', x, y - 0.13, d, 0.1, 0.17, 0.26, 14, BLACK, { bottom: true }); }
  }); onWall(W, s, 3.4, 4.4, 0.03, () => { for (const x of [0, 0.5]) { W.rod('steel', [x, -0.4, 0.12], [x, 0.7, 0.12], 0.03, WHITE); W.rod('steel', [x, 0, 0], [x, 0, 0.12], 0.03, SHADE); } });   // antennas
  // beside the glass box: a wall each side with a tiled niche, a steel fountain in it, and a hose box (IMG_2423)
  const n1 = rWall(-71.6, 87.8, -71.6, 90.1, -1, 0), n2 = rWall(-84.4, 100.4, -81.5, 100.4, 0, -1);
  for (const [e, t, hx] of [[n1, 1.6, 0.62], [n2, 1.4, 2.2]]) {
    const a = t - 0.4, b = t + 0.4;
    wall(W, e, { holes: [[a, b, -0.1, Y1 + 0.02]] });
    onWall(W, e, 0, 0, -0.55, () => {
      W.quad('flat', [a, 0, 0.004], [b, 0, 0.004], [b, Y1, 0.004], [a, Y1, 0.004], GROUT); tiles(W, a, b, 0, () => Y1, 0.01, 0.4, R, undefined, 0.4);
      W.with(a, 0, 0, Math.PI / 2, () => { W.quad('flat', [-0.55, 0, 0.004], [0, 0, 0.004], [0, Y1, 0.004], [-0.55, Y1, 0.004], GROUT); tiles(W, -0.55, 0, 0, () => Y1, 0.01, 0.275, R, undefined, 0.4); });
      W.with(b, 0, 0, -Math.PI / 2, () => { W.quad('flat', [0, 0, 0.004], [0.55, 0, 0.004], [0.55, Y1, 0.004], [0, Y1, 0.004], GROUT); tiles(W, 0, 0.55, 0, () => Y1, 0.01, 0.275, R, undefined, 0.4); });
      W.box('steel', t, 0.86, 0.12, 0.3, 0.24, 0.24, SHADE); W.cyl('steel', t, 0.9, 0.3, 0.13, 0.2, 0.1, 16, STEEL); W.box('steel', t, 0.95, 0.16, 0.4, 0.1, 0.3, STEEL);
      W.cyl('steel', t - 0.1, 1.0, 0.2, 0.017, 0.013, 0.06, 8, STEEL); tap(W, [[[t - 0.1, 1.06, 0.2], [t + 0.05, 1.005, 0.36]]]);
    });
    onWall(W, e, hx, 0.42, 0.03, () => { W.box('steel', 0, 0, 0.012, 0.26, 0.26, 0.024, STEEL); W.box('steel', 0, 0, 0.026, 0.2, 0.2, 0.008, SHADE); });
  }
}

// ── the glass office on the corner ──
function office(W) {
  const [x0, z0, x1, z1] = SCI.office, H = 4.4, rows = [0.15, 1.21, 2.32, 3.36, H - 0.1];
  W.prism('flat', [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0, H, color('#30363c'), { topMat: 'roof', topCol: color('#d9d8d3') });
  const n = rWall(x0, z0, x1, z0, 0, -1), w = rWall(x0, z0, x0, z1, -1, 0);              // (n: east to west; w: north to south)
  for (const [e, nc, dr] of [[n, 11, -1], [w, 11, 1]]) onWall(W, e, 0, 0, 0.02, () => {
    const cw = e.len / nc;
    W.box('conc', e.len / 2, 0.075, 0.06, e.len + (dr < 0 ? 0.2 : 0), 0.15, 0.2, WHITE);
    for (let i = 0; i < nc; i++) for (let j = 0; j < 4; j++) {
      if (i === dr && j < 2) continue;
      const a = i * cw, b = a + cw, p = rows[j], q = rows[j + 1];
      if (j === 0 || j === 3) W.quad('steel', [a, p, 0.02], [b, p, 0.02], [b, q, 0.02], [a, q, 0.02], j ? TEAL : TEAL_D);
      else {                                                                        // clear teal glass, a blind over two thirds of it (IMG_2424, close up)
        W.quad('teal', [a, p, 0.02], [b, p, 0.02], [b, q, 0.02], [a, q, 0.02], LIT, [[0, 0], [cw, 0], [cw, q - p], [0, q - p]]);
        const u = a + (dr < 0 ? 0.26 : 0.05), v = b - (dr < 0 ? 0.05 : 0.26), lo = j === 2 ? p + 0.05 : p + 0.2 + 0.5 * ((i * 7 % 5) / 5);
        for (let y = q - 0.12; y > lo; y -= 0.055) W.quad('line', [u, y - 0.036, 0.024], [v, y - 0.036, 0.024], [v, y, 0.024], [u, y, 0.024], BLIND);
      }
    }
    for (let i = 0; i <= nc; i++) bar(W, Math.min(Math.max(i * cw, 0.04), e.len - 0.04), (rows[0] + H) / 2, 0.055, H - rows[0], BRONZE, 0.06, 0.01);
    for (let j = 0; j < 5; j++) for (const [a, b] of dr > 0 && j < 2 ? [[0, cw], [2 * cw, e.len]] : [[0, e.len]]) bar(W, (a + b) / 2, rows[j], b - a, 0.06, BRONZE, 0.055, 0.01);
    W.box('coat', e.len / 2, H - 0.02, 0, e.len + 0.24, 0.16, 0.3, color('#8f9896'));
  });
  W.box('coat', x0, H / 2 + 0.04, z0, 0.22, H - 0.22, 0.22, BRONZE);
  deepDoor(W, w, (w.len / 11) * 1.5, w.len / 11 - 0.16, 2.2, BLACK, { glass: true, frameCol: BLACK, single: true });
}

// ── a raised block under an arched roof, with clerestory windows whose tops follow the arch ──
// xm, yc: where the arch is highest, and how high. Windows: [from, to, columns] along each face, left to right from outside.
function clere(W, [x0, z0, x1, z1], y0, yc, xm, win, drop = 1) {
  const far = Math.max(x1 - xm, xm - x0), top = (x) => yc - drop * ((x - xm) / far) ** 2, N = 14, xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N);
  for (let i = 0; i < N; i++) {                                                         // the walls under the arch, the roof, its deep grey edge
    const a = xs[i], b = xs[i + 1], ya = top(a), yb = top(b), o = 0.3, k = [(ya - yb), b - a].map((v, _, l) => v / Math.hypot(...l));
    W.quad('plaster', [a, y0, z1], [b, y0, z1], [b, yb, z1], [a, ya, z1], CREAM); W.quad('plaster', [b, y0, z0], [a, y0, z0], [a, ya, z0], [b, yb, z0], CREAM);
    const c = [k[0], k[1], 0]; W.tris('metal', [[a, ya + 0.12, z1 + o], [b, yb + 0.12, z1 + o], [b, yb + 0.12, z0 - o], [a, ya + 0.12, z1 + o], [b, yb + 0.12, z0 - o], [a, ya + 0.12, z0 - o]], Array(6).fill(c), null, ROOFG);
    for (const [z, s] of [[z1 + o, 1], [z0 - o, -1]]) { const P = [[a, ya - 0.24, z], [b, yb - 0.24, z], [b, yb + 0.14, z], [a, ya + 0.14, z]]; W.quad('coat', ...(s > 0 ? P : [P[1], P[0], P[3], P[2]]), ROOFG); W.quad('coat', [a, ya - 0.24, z], [b, yb - 0.24, z], [b, yb - 0.24, z - s * o], [a, ya - 0.24, z - s * o], UNDER); }
  }
  for (const [x, s] of [[x0, -1], [x1, 1]]) { const y = top(x); W.slab('plaster', x - (s > 0 ? 0.1 : 0), z0, x + (s > 0 ? 0 : 0.1), z1, y0, y, CREAM); W.slab('coat', Math.min(x, x + s * 0.3), z0 - 0.3, Math.max(x, x + s * 0.3), z1 + 0.3, y - 0.24, y + 0.13, ROOFG); }
  const E = { n: rWall(x0, z0, x1, z0, 0, -1), s: rWall(x0, z1, x1, z1, 0, 1), w: rWall(x0, z0, x0, z1, -1, 0), e: rWall(x1, z0, x1, z1, 1, 0) };
  for (const k in win) { const e = E[k], yt = (t) => top(e.ax + e.dx * t) - 0.3, b0 = y0 + 0.35;
    for (const [a, b, n] of win[k]) onWall(W, e, 0, 0, 0.01, () => {
      const cw = (b - a) / n;
      for (let i = 0; i < n; i++) { const p = a + i * cw, q = p + cw; W.quad('teal', [p, b0, 0.02], [q, b0, 0.02], [q, yt(q), 0.02], [p, yt(p), 0.02], LIT, 'auto'); W.rod('coat', [p, yt(p), 0.05], [q, yt(q), 0.05], 0.08, BLACK); }
      for (let i = 0; i <= n; i++) { const p = a + i * cw; bar(W, p, (b0 + yt(p)) / 2, 0.07, yt(p) - b0, BLACK, 0.09, 0); }
      bar(W, (a + b) / 2, b0, b - a, 0.07, BLACK, 0.09, 0); const m = b0 + 0.62; for (let y = m; y < Math.min(yt(a), yt(b)) - 0.25; y += 0.62) bar(W, (a + b) / 2, y, b - a, 0.055, BLACK, 0.085, 0);
    });
  }
}
function shaft(W, x, z, w, d, h) {
  W.slab('plaster', x - w / 2, z - d / 2, x + w / 2, z + d / 2, ROOF - 0.02, h, CREAM); W.slab('coat', x - w / 2 - 0.05, z - d / 2 - 0.05, x + w / 2 + 0.05, z + d / 2 + 0.05, h, h + 0.05, CAP);
  W.cyl('steel', x + 0.3, h + 0.05, z + 0.2, 0.32, 0.32, 0.3, 16, GALV); W.cyl('steel', x + 0.3, h + 0.35, z + 0.2, 0.4, 0.36, 0.1, 16, GALV);
}

// ── the maroon tower ──
function tower(W) {
  const [x0, z0, x1, z1] = SCI.tower, H = 7.3, R = rng(93);
  W.slab('flat', x0, z0, x1, z1, 0, H, GROUT); W.slab('coat', x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, H, H + 0.1, CAP_M);
  const n = rWall(x0, z0, x1, z0, 0, -1), s = rWall(x0, z1, x1, z1, 0, 1), e = rWall(x1, z0, x1, z1, 1, 0), w = rWall(x0, z0, x0, z1, -1, 0);
  // two sizes of tile, a doubled line of grout where they change
  for (const [f, y0] of [[n, 0], [s, 0], [e, 4.4], [w, ROOF]]) onWall(W, f, 0, 0, 0.006, () => { if (y0 < 3.7) tiles(W, 0, f.len, y0, () => 3.7, 0, 0.42, R, undefined, 0.41); tiles(W, 0, f.len, Math.max(y0, 3.74), () => H, 0, 0.31, R, undefined, 0.51); });
  // north: a sail of glass leaning to a point, its foot upright (IMG_2411)
  const L = (y) => 0.16 + 1.9 * (y / 6) ** 2.1, r = n.len - 0.14, ys = [0.1, 0.7, 1.35, 2.28, 2.72, 3.2, 3.95, 4.6, 5.3, 6];
  onWall(W, n, 0, 0, 0.02, () => {
    for (let i = 0; i + 1 < ys.length; i++) {
      const p = ys[i], q = ys[i + 1], a = L(p), b = L(q), sp = i === 5;
      if (i >= 3) W.quad(sp ? 'coat' : 'glass', [a, p, 0.05], [r, p, 0.05], [r, q, 0.05], [b, q, 0.05], sp ? color('#6b3a30') : LIT, sp ? null : 'auto');
      else W.quad('glass', [a, p, 0.05], [1.12, p, 0.05], [1.12, q, 0.05], [b, q, 0.05], LIT, 'auto');
      W.rod('coat', [a, p, 0.09], [b, q, 0.09], 0.09, BLACK);
    }
    for (const y of [2.28, 2.72, 3.2, 3.95]) bar(W, (L(y) + r) / 2, y, r - L(y), 0.07, BLACK, 0.13, 0.03);
    bar(W, r, 3.05, 0.09, 6, BLACK, 0.14, 0.02); bar(W, 1.12, 1.16, 0.08, 2.3, BLACK, 0.13, 0.03); bar(W, 0.64, 0.1, 1, 0.1, BLACK, 0.13, 0.03); bar(W, 1.6, 4.4, 0.06, 0.95, BLACK, 0.12, 0.03);
  });
  deepDoor(W, n, 1.71, 1.0, 2.15, BLACK, { glass: true, frameCol: BLACK, single: true });
}

// ── the Lecture Hall ──
function hall(W) {
  const [x0, z0, x1, z1] = SCI.hall, top = (x) => 6.4 - 0.0165 * (x + 25) ** 2, N = 18;
  const n = rWall(x0, z0, x1, z0, 0, -1), s = rWall(x0, z1, x1, z1, 0, 1), e = rWall(x1, z0, x1, z1, 1, 0), wn = rWall(x0, z0, x0, 98.8, -1, 0), ws = rWall(x0, 112.8, x0, z1, -1, 0);
  W.prism('plaster', [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0, top(x1) - 0.1, CREAM, { top: false });
  for (const f of [n, s]) {
    const third = [f.len / 3, (f.len * 2) / 3];
    face(W, f, 0, Y1 - GAP, { ts: third }); face(W, f, Y1 + GAP, Y2 - GAP, { ts: third, col: BAND });
    onWall(W, f, 0, 0, 0, () => {
      for (const y of [Y1, Y2]) W.quad('line', [0, y - GAP, 0.002], [f.len, y - GAP, 0.002], [f.len, y + GAP, 0.002], [0, y + GAP, 0.002], JOINT);
      for (let i = 0; i < N; i++) { const a = (f.len * i) / N, b = (f.len * (i + 1)) / N, ya = top(f.ax + f.dx * a), yb = top(f.ax + f.dx * b); W.quad('plaster', [a, Y2 + GAP, 0.03], [b, Y2 + GAP, 0.03], [b, yb, 0.03], [a, ya, 0.03], CREAM);
        W.quad('coat', [a, ya - 0.14, 0.12], [b, yb - 0.14, 0.12], [b, yb + 0.1, 0.12], [a, ya + 0.1, 0.12], ROOFG); W.quad('coat', [b, yb - 0.14, 0.12], [a, ya - 0.14, 0.12], [a, ya - 0.14, 0], [b, yb - 0.14, 0], UNDER); }
      for (const t of third) W.quad('line', [t - GAP, Y2, 0.034], [t + GAP, Y2, 0.034], [t + GAP, top(f.ax + f.dx * t) - 0.14, 0.034], [t - GAP, top(f.ax + f.dx * t) - 0.14, 0.034], JOINT);
    });
  }
  for (let i = 0; i < N; i++) {                                                         // the roof, seams running along it
    const a = x0 + ((x1 - x0) * i) / N, b = x0 + ((x1 - x0) * (i + 1)) / N, ya = top(a) + 0.1, yb = top(b) + 0.1, m = (q) => { const v = [0.033 * (q + 25), 1, 0], l = Math.hypot(...v); return v.map((p) => p / l); }, z = [z0 - 0.12, z1 + 0.12];
    W.tris('metal', [[a, ya, z[1]], [b, yb, z[1]], [b, yb, z[0]], [a, ya, z[1]], [b, yb, z[0]], [a, ya, z[0]]], [m(a), m(b), m(b), m(a), m(b), m(a)], null, ROOFG);
    W.box('coat', a, ya + 0.02, (z0 + z1) / 2, 0.03, 0.05, z[1] - z[0], PALE);
  }
  W.slab('coat', x1, z0 - 0.12, x1 + 0.12, z1 + 0.12, top(x1) - 0.16, top(x1) + 0.1, ROOFG);
  wall(W, e, { band: true, top: top(x1), ts: [5.2, 10.3, 15.4], holes: [] });
  // its west side shows either end of the tower, each with a grey door (IMG_2411, 2444)
  for (const [f, t, name, sd] of [[wn, 0.75, 'PREP ROOM 124', 1], [ws, 0.95, 'LECTURE', 1]]) { wall(W, f, { band: true, top: 6.25, holes: [hole(t)] }); door(W, f, t, name, sd); lamp(W, f, t, 2.75); }
  W.slab('coat', x0 - 0.12, z0 - 0.12, x0 + 0.02, 98.8, 6.2, 6.4, ROOFG); W.slab('coat', x0 - 0.12, 112.8, x0 + 0.02, z1 + 0.12, 6.2, 6.4, ROOFG);
  onWall(W, ws, 2.4, 2.9, 0.03, () => { W.box('coat', 0, 0, 0.05, 0.13, 0.13, 0.1, RED); });
  // the stage doors, up on the landing: two grey ones with a lamp between
  const h = SCI.ramp.h; for (const z of [103, 106.4]) { const t = z1 - z; W.with(0, h, 0, 0, () => deepDoor(W, e, t, 0.95, DH, DOOR, { glass: false, frameCol: DFRAME, single: true, plain: true })); }
  lamp(W, e, z1 - 104.7, 3.9); for (const [t, y] of [[0.5, 3.95], [0.95, 3.95]]) onWall(W, e, t, y, 0.03, () => W.box('coat', 0, 0, 0.1, 0.2, 0.26, 0.2, SHADE));
  onWall(W, n, 6.1, 2.9, 0.03, () => W.box('coat', 0, 0, 0.05, 0.1, 0.16, 0.1, BLACK));
}

// ── the curved ramp to the stage doors ──
function ramp(W) {
  const { x: cx, z: cz, r, w, a0, z1, h } = SCI.ramp, N = 26, ra = r - w;
  // the way up: along the arc, then level beside the hall
  const S = []; for (let i = 0; i <= N; i++) { const a = a0 * (1 - i / N); S.push([Math.cos(a), Math.sin(a), h * (i / N)]); }
  const P = (k, R0) => [cx + S[k][0] * R0, cz + S[k][1] * R0];
  const outer = S.map((s, k) => [...P(k, r), s[2]]), inner = S.map((s, k) => [...P(k, ra), s[2]]);
  outer.push([cx + r, z1, h]);
  for (let k = 0; k < N; k++) {
    const [a, b, c, d] = [P(k, ra), P(k, r), P(k + 1, r), P(k + 1, ra)], y0 = S[k][2] + 0.02, y1 = S[k + 1][2] + 0.02;
    W.quad('conc', [a[0], y0, a[1]], [d[0], y1, d[1]], [c[0], y1, c[1]], [b[0], y0, b[1]], CONC);
  }
  W.quad('conc', [cx + ra, h + 0.02, z1], [cx + r, h + 0.02, z1], [cx + r, h + 0.02, cz], [cx + ra, h + 0.02, cz], CONC);
  // its walls: white plaster outside, bare concrete toward the court, each a hand above the way
  const side = (pts, out, mat, col, lip) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az, ya] = pts[k], [bx, bz, yb] = pts[k + 1], t = 0.2 * out, u = S[Math.min(k, N)], v = S[Math.min(k + 1, N)], A = [ax + u[0] * t, az + u[1] * t], B = [bx + v[0] * t, bz + v[1] * t], p = ya + lip, q = yb + lip;
      const f = (a, b, c, d) => (out > 0 ? W.quad(mat, b, a, d, c, col) : W.quad(mat, a, b, c, d, col));
      f([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], q, B[1]], [A[0], p, A[1]]); f([bx, 0, bz], [ax, 0, az], [ax, p, az], [bx, q, bz]); f([A[0], p, A[1]], [B[0], q, B[1]], [bx, q, bz], [ax, p, az]);
    }
  };
  side(outer, 1, 'plaster', WHITE, 0.22); side(inner, -1, 'conc', CONC, 0.18);
  W.slab('plaster', cx + ra, z1, cx + r + 0.2, z1 + 0.2, 0, h + 0.22, WHITE);
  const o = outer.map(([x, z, y], k) => { const s = S[Math.min(k, N)]; return [x + s[0] * 0.1, y + 0.22, z + s[1] * 0.1]; });
  rail(W, [...o, [cx + ra + 0.1, h + 0.22, z1 + 0.1]], 0.95); rail(W, inner.map(([x, z, y], k) => [x - S[k][0] * 0.1, y + 0.18, z - S[k][1] * 0.1]), 0.95);
  // a handrail along each, standing in from the pickets
  for (const [pts, k] of [[outer, -0.12], [inner, 0.12]]) pts.slice(0, N + 1).forEach(([x, z, y], i, l) => { if (!i) return; const q = l[i - 1], s = S[i], v = S[i - 1]; W.rod('steel', [q[0] + v[0] * k, q[2] + 0.9, q[1] + v[1] * k], [x + s[0] * k, y + 0.9, z + s[1] * k], 0.045, RAIL); });
  addHeight((x, z) => {
    if (z > cz) return z < z1 && x > cx + ra && x < cx + r ? h + 0.02 : null;
    const d = Math.hypot(x - cx, z - cz), a = Math.atan2(z - cz, x - cx); if (d < ra || d > r || a < a0 || a > 0) return null;
    return h * (1 - a / a0) + 0.02;
  });
  curb(W, [[-73.2, SCI.curbZ], [cx, SCI.curbZ], ...arc(cx, cz, SCI.curbR, -Math.PI / 2, 0, 20).slice(1), [cx + SCI.curbR, 119.4]]);
}
// dark steel pickets between two rails; pts: [x, y, z] along the foot
function rail(W, pts, h) {
  let run = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.12)), rot = -Math.atan2(bz - az, bx - ax);
    for (const [y, t] of [[h, 0.05], [h - 0.12, 0.03], [0.1, 0.035]]) W.rod('steel', [ax, ay + y, az], [bx, by + y, bz], t, RAIL);
    for (let k = 0; k < n; k++) { const q = k / n; W.box('coat', ax + (bx - ax) * q, ay + (by - ay) * q + h / 2 + 0.02, az + (bz - az) * q, 0.018, h - 0.14, 0.018, RAIL, rot); }
    run += L; if (run > 1.7 || !i) { run = 0; W.box('coat', ax, ay + h / 2, az, 0.045, h, 0.045, RAIL, rot); }
    addSegment(ax, az, bx, bz, 0.08, Math.max(ay, by) + h, 0);
  }
  const [x, y, z] = pts[pts.length - 1]; W.box('coat', x, y + h / 2, z, 0.055, h, 0.055, RAIL);
}

// The trees: deep green ones with fluted grey-brown trunks by the drive (IMG_2411, 2424); in the court big ones with thick,
// pale trunks that fork at about 3 m (IMG_2439, 2442, 2444)
const PEAR = { cols: ['#7c9c4c', '#88a750', '#709045'].map(color), bark: color('#cdbfa8').multiplyScalar(1.1), rad: 0.2, fork: 1.9, wide: 0.44 };
const OAK = { cols: ['#769a48', '#82a54d', '#6a8d42'].map(color), bark: color('#d6c8b0').multiplyScalar(1.7), rad: 0.31 };

// ── the court inside the ramp ──
const BLK = color('#28292b');
function curbed(W, P, h = 0.24, w = 0.26) {                                             // a low concrete rim round a bed of bark
  P.forEach(([ax, az], i) => { const [bx, bz] = P[(i + 1) % P.length], l = Math.hypot(bx - ax, bz - az), dx = ((bx - ax) / l) * w / 2, dz = ((bz - az) / l) * w / 2; W.bevel = true; W.beam('conc', ax - dx, az - dz, bx + dx, bz + dz, 0, h, w, CONC); W.bevel = false; });
  W.cap('chip', P, Math.max(0.04, h - 0.12), color('#6b4632'), true);
}
function court(W) {
  const R = rng(4451);
  curbed(W, [[-24.9, 90.1], [-21.8, 90.9], [-22.4, 93], [-24.7, 92.8]]);              // (IMG_2413)
  curbed(W, [[-20.6, 90.2], [-18.6, 91.6], [-19.6, 93.6], [-21.2, 92.4]]);
  curbed(W, [[-18.4, 94.2], [-16.6, 94.2], [-16.4, 95.9], [-18.4, 95.9]], 0.1);
  W.cyl('bark', -19.9, 0.05, 92, 0.42, 0.34, 0.26, 14, color('#a08a70'));               // a stump in the middle one
  for (const [x, z, r] of [[-26, 95.1, 0], [-22.9, 95.1, 0], [-20.2, 95.3, 0]]) picnic(W, x, z, r, BLK, BLK, BLK, BLK);
  curbed(W, [[-25.8, 86.1], [-22.9, 86.1], [-22.9, 88.4], [-25.8, 88.4]], 0.2);        // (placed from IMG_2411)
  forked(W, -24.35, 87.25, R, { h: 9.4, ...PEAR }); addCircle(-24.35, 87.25, 0.3);
  W.cyl('steel', -13.4, 0, 79.6, 0.09, 0.09, 1.0, 14, GALV); addCircle(-13.4, 79.6, 0.1, 1.0);   // the bollard out in the drive
}

// a square table with four benches of its own, black mesh in rounded frames, on bent tubes (IMG_2439, 2444)
function table4(W, x, z, rot) {
  W.with(x, 0, z, rot, () => {
    W.bevel = true; W.box('coat', 0, 0.75, 0, 1.22, 0.05, 1.22, BLK); W.bevel = false;
    W.quad('coat', [-0.56, 0.777, 0.56], [0.56, 0.777, 0.56], [0.56, 0.777, -0.56], [-0.56, 0.777, -0.56], color('#55585b'));
    for (let k = 0; k < 4; k++) W.with(0, 0, 0, (k * Math.PI) / 2, () => {
      W.bevel = true; W.box('coat', 0, 0.45, 0.98, 1.1, 0.05, 0.28, BLK); W.bevel = false;
      W.quad('coat', [-0.5, 0.477, 1.08], [0.5, 0.477, 1.08], [0.5, 0.477, 0.88], [-0.5, 0.477, 0.88], color('#55585b'));
      for (const s of [-0.34, 0.34]) { const p = [[s, 0.43, 0.98], [s, 0.14, 0.98], [s, 0.06, 0.9], [s * 0.85, 0.06, 0.42], [s * 0.8, 0.14, 0.34], [s * 0.8, 0.73, 0.34]]; for (let i = 0; i + 1 < p.length; i++) W.rod('coat', p[i], p[i + 1], 0.05, BLK); W.box('coat', s, 0.03, 0.9, 0.05, 0.06, 0.05, BLK); }
      seat(W, 0, 0.475, 0.98, [0, -1], [1, 0], 0);
    });
  });
  addOBB(x, z, 1.22, 1.22, rot, 0.78);
  for (let k = 0; k < 4; k++) { const a = rot + (k * Math.PI) / 2; addOBB(x + Math.sin(a) * 0.98, z + Math.cos(a) * 0.98, 1.1, 0.28, a, 0.48); }
}

// ── turf and bark along the canopies ──
function chair(W, x, z, rot) {                                                          // a black Adirondack chair, looking down its local +z
  W.with(x, 0, z, rot, () => {
    for (let i = 0; i < 5; i++) { const d = 0.26 - i * 0.12; W.with(0, 0.36 - i * 0.032, d, 0, () => W.box('coat', 0, 0, 0, 0.52, 0.02, 0.108, BLK)); }
    for (let i = -2; i <= 2; i++) W.rod('coat', [i * 0.1, 0.2, -0.24], [i * 0.125, 1.0 - Math.abs(i) * 0.05, -0.56], 0.09, BLK);
    for (const s of [-1, 1]) { W.box('coat', s * 0.33, 0.56, 0, 0.13, 0.025, 0.72, BLK); W.box('coat', s * 0.29, 0.28, 0.28, 0.03, 0.55, 0.1, BLK); W.rod('coat', [s * 0.27, 0.32, 0.3], [s * 0.27, 0.03, -0.62], 0.08, BLK); W.rod('coat', [s * 0.3, 0.55, -0.3], [s * 0.3, 0.2, -0.3], 0.05, BLK); }
    seat(W, 0, 0.36, 0.05, [0, 1], [1, 0], 0);
  });
  addOBB(x, z, 0.72, 0.7, rot, 0.4);
}
function strips(W) {
  const R = rng(2430);
  // chairs in pairs on the turf, turned to the drive (IMG_2415, 2450)
  chair(W, -37.4, 82.5, Math.PI + 0.35); chair(W, -36.6, 83.5, Math.PI + 0.1);           // (IMG_2415, 2417)
  for (const x of [-45, -49.6, -56.2, -62.9, -70]) { const z = 83.3 + R() * 0.3; chair(W, x, z, Math.PI + 0.12); chair(W, x + 2.2, z + 0.1, Math.PI - 0.14); }
  const edge = (a, b, c, d) => { for (const q of [[a, b, c, b], [c, b, c, d], [c, d, a, d], [a, d, a, b]]) W.beam('conc', ...q, 0, 0.055, 0.09, CONC); };
  for (const q of SCI.turf) edge(...q);
  for (const [a, b, c, d] of SCI.bark) {
    edge(a, b, c, d); if (a < -87 && b < 82) continue;                                  // (the big one is below)
    const wide = c - a < d - b, n = Math.max(2, Math.round(Math.max(c - a, d - b) / 1.1));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = wide ? (a + c) / 2 + (R() - 0.5) * 0.7 : a + (c - a) * u, z = wide ? b + (d - b) * u : (b + d) / 2 + (R() - 0.5) * 1.2, k = R();
      if (k < 0.4) flax(W, x, z, R, { h: 0.75 }); else if (k < 0.75) shrub(W, x, z, R, { s: 0.5, cols: [color('#7f9a62'), color('#8ba86a')], solid: false }); else grassTuft(W, x, z, R, { h: 0.65 });
    }
  }
  // the west end's bed: a wide shade tree, daisies and salvia, stepping stones, a log fence along the drive (IMG_2427, 2428)
  forked(W, -80.6, 83.4, R, { h: 8.8, ...PEAR }); addCircle(-80.6, 83.4, 0.35);
  for (const [x, z, s, c] of [[-86.6, 83.6, 0.75, '#c9a72c'], [-84.6, 84.4, 0.6, '#7d63a8'], [-77.6, 84.2, 0.7, '#7d63a8'], [-75.4, 83.2, 0.65, '#c9a72c'], [-83, 82.9, 0.5, '#7f9a62']]) shrub(W, x, z, R, { s, cols: [color(c).lerp(color('#6f8a44'), 0.55)], solid: false });
  poppies(W, -86, 82.9, R); for (let i = 0; i < 5; i++) W.cyl('conc', -79 + i * 0.75, 0, 82.7 + i * 0.42 + (i % 2) * 0.15, 0.24, 0.22, 0.06, 9, color('#a9a294'));
  for (let x = -88; x <= -73.3; x += 2.45) W.cyl('bark', x, 0, 81.95, 0.09, 0.08, 1.05, 9, LOG);
  for (const y of [0.45, 0.85]) for (let x = -88; x < -73.4; x += 2.45) W.with(0, 0, 0, 0, () => { W.rod('flat', [x, y + (R() - 0.5) * 0.04, 81.95], [x + 2.45, y + (R() - 0.5) * 0.04, 81.95], 0.074, LOG); });
  addSegment(-88, 81.95, -73.3, 81.95, 0.12, 1.0, 0);
  // bike racks along the creek's fence (IMG_2434)
  for (const z of [101.5, 105, 108.5, 112, 121.5, 125, 128.5]) rack(W, -93.05, z);
  brute(W, -88.4, 121.1);
}
function rack(W, x, z) {
  const L = 1.5, h = 0.82, w = 0.32, t = 0.045;
  for (const s of [-1, 1]) {
    const q = z + s * L; let l = null; for (let i = 0; i <= 8; i++) { const a = Math.PI * (i / 8), p = [x + Math.cos(a) * w, h - 0.14 + Math.sin(a) * 0.14, q]; if (l) W.rod('steel', l, p, t, GALV); l = p; }
    for (const k of [-w, w]) W.rod('steel', [x + k, 0, q], [x + k, h - 0.14, q], t, GALV);
  }
  for (const y of [0.16, h - 0.02]) W.rod('steel', [x, y, z - L], [x, y, z + L], t, GALV);
  for (const s of [-1, 1]) W.rod('steel', [x, 0.16, z + s * L], [x - w, 0.16, z + s * L], t, GALV);
  for (let i = 1; i < 14; i++) W.rod('steel', [x, 0.16, z - L + (i * L) / 7], [x, h - 0.02, z - L + (i * L) / 7], 0.024, GALV);
  addOBB(x, z, 0.3, L * 2, 0, 0.82);
}

// ── the court's oaks, the lawn's redwoods ──
function south(W) {
  const R = rng(2442);
  SCI.oaks.forEach(([x, z], i) => { forked(W, x, z, R, { h: 11.4 + (i % 3) * 0.6, ...OAK }); addCircle(x, z, 0.42); });
  for (const [x, z, r] of SCI.tables) table4(W, x, z, r);
  const B = SCI.bed.slice(1); for (let i = 0; i + 1 < B.length - 0; i++) { const [a, b] = [B[i], B[i + 1]]; W.beam('conc', a[0], a[1], b[0], b[1], 0, 0.1, 0.09, color('#c9a896')); }   // the bed's thin edging (IMG_2440, 2442)
  for (const [x, z] of [[-14.9, 125.4], [-16.9, 130.6], [-20, 135.2], [-24.4, 139.2], [-29.8, 142.6], [-36, 145.4], [-42.8, 147.4], [-49.8, 148.8], [-57, 149.8], [-64.2, 150.6]]) {
    const y = sciHill(x, z); conifer(W, x, z, R, { h: 16.5 + R() * 4, y, bare: 0.25, bark: color('#8a5a44') }); addCircle(x, z, 0.42);
  }
  for (const [x, z] of [[-74.6, 149.2], [-81.4, 148.4], [-87.2, 149.6]]) { shadeTree(W, x, z, R, { h: 6.2 + R(), y: sciHill(x, z), cols: [color('#6b2c3c'), color('#5c2634')] }); addCircle(x, z, 0.25); }
}

// ── lettering: every plate on one sheet, one mesh ──
function putSigns(group) {
  const n = signs.length, H = 56, tex = canvasTex(256, H * n, (g) => {
    signs.forEach(([, , , , , , s], i) => { g.fillStyle = '#25345f'; g.fillRect(0, i * H, 256, H); g.fillStyle = '#f2f2ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 30px "Helvetica Neue", Arial, sans-serif'; g.fillText(s, 128, i * H + H / 2 + 1, 240); });
  }, { mips: true });
  const P = [], N = [], U = [];
  signs.forEach(([e, t, y, o, w, h], i) => {
    const c = [e.ax + e.dx * t + e.nx * o, e.az + e.dz * t + e.nz * o], q = (a, b) => [c[0] + e.dx * a, y + b, c[1] + e.dz * a], [A, B, C, E] = [q(-w / 2, -h / 2), q(w / 2, -h / 2), q(w / 2, h / 2), q(-w / 2, h / 2)], v0 = 1 - (i + 1) / n, v1 = 1 - i / n;
    P.push(...A, ...B, ...C, ...A, ...C, ...E); U.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1); for (let k = 0; k < 6; k++) N.push(e.nx, 0, e.nz);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const m = new THREE.Mesh(g, decalMat(tex)); m.receiveShadow = true; group.add(m);
}
