// Buildings: every footprint in layout.js becomes stucco walls, a gravel roof
// with a parapet and rooftop units, and a facade "kit" picked by its style.
// The kits come from the photos:
//   b      Building B: tan pilasters, light recessed panels, grey-framed window
//          bands on both floors, tall louvre panels, a grey steel entry canopy
//   r      Building R (Ethan's photos IMG_2342–2361): cream precast panels with
//          reveals, grey concrete towers with louvers, bays of white panels with
//          teal glass, recessed entrances with grey canopies; see rFace()
//   caf/p  single-storey wings with a covered walkway, warm yellow doors and a
//          band of clerestory windows
//   s      the science building: white walls, curved metal barrel roofs
//   theatre, gym, mn, admin, library, plain
// Special one-off pieces (the sign wall, ASB awning, gym lettering…) live in
// landmarks.js.

import * as THREE from 'three';
import { color, rng, ensureCCW } from './geo.js';
import { BUILDINGS, YARD, COURT } from './layout.js';
import { LIGHTS } from './lights.js';
import { addBox, addPoly } from './collide.js';
import { tube } from './nature.js';
import { leaf, tap } from './things.js';

const C = {
  cream: color('#f0e5cc'), tan: color('#e0cca2'), panel: color('#f5eedf'), frame: color('#5f6368'),
  roof: color('#d6d3cc'), parapet: color('#e9dfc8'), hvac: color('#e7e1d3'), hvacTop: color('#9da1a6'),
  white: color('#f1f0ea'), fin: color('#f6f2e8'), door: color('#e6b43c'), doorTan: color('#c8a767'),
  glassTint: color('#ffffff'), steel: color('#6f747a'), awning: color('#e8b930'), louver: color('#ffffff'),
  metalRoof: color('#c7ccd2'), dark: color('#3b3f45'), lobbyGlass: color('#8fb2c8'),
};

// Walls as seen from outside: A→B along the wall, n = outward normal.
function edges(poly) {
  const P = ensureCCW(poly);
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    const len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    out.push({ ax, az, bx, bz, len, dx, dz, nx: -dz, nz: dx, rot: -Math.atan2(dz, dx) });
  }
  return out;
}
export { edges as wallEdges };

// ── where one building meets another ──
// A kit spaces its windows evenly along a wall, and knows nothing about what stands against it. While a kit is
// drawing (KIT), anything that would land on a stretch another building covers, or be cut by its roofline, is left
// out: no window ends up inside a wall, or half sunk behind the library's roof (Ethan 2026-12-24).
let KIT = null;
function inP(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
}
function meets(e, t, y0, w) {          // y0: its foot
  if (!KIT) return false;
  for (const o of BUILDINGS) {
    if (o === KIT || o.h + 0.35 < y0) continue;
    for (const s of [-w / 2 - 0.2, -w / 4, 0, w / 4, w / 2 + 0.2]) for (const off of [0.12, 0.6])
      if (inP(e.ax + e.dx * (t + s) + e.nx * off, e.az + e.dz * (t + s) + e.nz * off, o.poly)) return true;
  }
  return false;
}

// Put something on a wall: t metres along it, y up, `off` metres out from the face.
function onWall(W, e, t, y, off, fn) {
  W.with(e.ax + e.dx * t + e.nx * off, y, e.az + e.dz * t + e.nz * off, e.rot, fn);
}

// About 60% of rooms have their lights on at night: those panes are pure white
// (the glass shader only glows where the vertex colour is white); the rest are
// a touch darker and stay dark.
const WR = rng(99);
const LIT = color('#ffffff'), DARK = color('#b9bec8');
const pane = () => (WR() < 0.6 ? LIT : DARK);

// ── B and R close up (Ethan 2026-12-24: 按照片做窗框、百叶和接缝的凹凸, walls stay smooth) ──
// All in a wall's own coordinates (inside onWall): x along it, y up, z out. Real depth, not drawn lines: frames stand
// 11 cm out with the glass set back between them, louvers are tilted blades over a dark shaft, seams are cut 3 cm deep.
let DEEP = false;                 // drawing B, its entry block or R
const BACK = new Set(['n']), BACKTOP = new Set(['n', 'top']);
const bar = (W, x, y, w, h, col, z1 = 0.11, z0 = 0) => W.box('coat', x, y, (z0 + z1) / 2, w, h, z1 - z0, col, 0, BACK);
function rim(W, x0, x1, y0, y1, t, col, z1 = 0.11, z0 = 0) {
  for (const x of [x0 + t / 2, x1 - t / 2]) bar(W, x, (y0 + y1) / 2, t, y1 - y0, col, z1, z0);
  for (const y of [y0 + t / 2, y1 - t / 2]) bar(W, (x0 + x1) / 2, y, x1 - x0 - 2 * t, t, col, z1, z0);
}
const glassIn = (W, a, b, p, q, col = pane(), z = 0.036) => W.quad('glass', [a, p, z], [b, p, z], [b, q, z], [a, q, z], col, [[0, 0], [b - a, 0], [b - a, q - p], [0, q - p]]);
// Part of a window: nc × nr cells with bars between them (its outer edge is the caller's). kind: 'glass'; 'sash', panes
// that open, each in its own frame (IMG_2374); 'white', the solid panels.
function cells(W, x0, x1, y0, y1, nc, nr, kind, col, tint) {
  const cw = (x1 - x0) / nc, ch = (y1 - y0) / nr;
  for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) {
    const a = x0 + i * cw, b = a + cw, p = y0 + j * ch, q = p + ch;
    if (kind === 'white') { W.box('panel', (a + b) / 2, (p + q) / 2, 0.03, cw, ch, 0.06, CC.white, 0, BACK); continue; }
    glassIn(W, a, b, p, q, tint || pane());
    if (kind === 'sash') rim(W, a + 0.03, b - 0.03, p + 0.03, q - 0.03, 0.045, col, 0.085, 0.036);
  }
  for (let i = 1; i < nc; i++) bar(W, x0 + i * cw, (y0 + y1) / 2, 0.055, y1 - y0, col);
  for (let j = 1; j < nr; j++) bar(W, (x0 + x1) / 2, y0 + j * ch, x1 - x0, 0.045, col, 0.1);
}
// A louver: a steel frame, a dark shaft behind, and blades leaning out and down, each with a lit lip (IMG_2352, IMG_2377).
function slats(W, x, y, w, h, { pitch = 0.13, col = RC.blade, frame = RC.grid, out = 0.12 } = {}) {
  W.box('line', x, y, 0.005, w, h, 0.01, RC.shaft, 0, BACK);
  const n = Math.max(2, Math.round(h / pitch)), p = h / n, a = x - w / 2, b = x + w / 2, zb = 0.015, zf = out - 0.02, lip = Math.min(0.022, p * 0.2);
  for (let k = 0; k < n; k++) {
    const y0 = y - h / 2 + k * p + p * 0.1, y1 = y0 + p * 0.62;
    W.quad('coat', [a, y0 + lip, zf], [b, y0 + lip, zf], [b, y1, zb], [a, y1, zb], col);
    W.quad('coat', [a, y0, zf], [b, y0, zf], [b, y0 + lip, zf], [a, y0 + lip, zf], col);
  }
  rim(W, a - 0.06, b + 0.06, y - h / 2 - 0.06, y + h / 2 + 0.06, 0.06, frame, out);
}
// Precast laid in panels: the joints between them are real grooves, G deep, dark at the back, with a sloping lower lip
// that catches the sun (IMG_2347). The panels' outer face is at `off`. ys / ts: where the joints run. holes: [ta, tb, ya, yb].
const G = 0.03, GW = 0.022;
function courses(W, e, t0, t1, y0, y1, { off = G, ys = [], ts = [], holes = [], col = RC.wall, groove = RC.groove, mat = 'panel' } = {}) {
  ys = ys.filter((y) => y > y0 + 0.15 && y < y1 - 0.15); ts = ts.filter((t) => t > t0 + 0.15 && t < t1 - 0.15);
  const bands = (a, b, cuts) => { const c = [a - GW, ...cuts, b + GW]; return c.slice(1).map((v, i) => [c[i] + GW, v - GW]); };
  // the stretches of [a, b] that no hole covers, for a strip between p and q across the other way
  const free = (a, b, list) => { const out = []; let at = a; for (const [u, v] of list.sort((m, n) => m[0] - n[0])) { if (u > at + 0.004) out.push([at, Math.min(u, b)]); at = Math.max(at, v); } if (b > at + 0.004) out.push([at, b]); return out.filter(([u, v]) => v > u); };
  onWall(W, e, 0, 0, off - G, () => {
    for (const [ta, tb] of bands(t0, t1, ts)) for (const [ya, yb] of bands(y0, y1, ys)) {
      const near = holes.filter((h) => h[0] < tb && h[1] > ta && h[2] < yb && h[3] > ya);
      const xs = [...new Set([ta, tb, ...near.flatMap((h) => [h[0], h[1]])])].filter((t) => t >= ta && t <= tb).sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
        if (b - a < 0.004) continue;
        for (const [p, q] of free(ya, yb, near.filter((h) => h[0] < m && h[1] > m).map((h) => [h[2], h[3]]))) {
          const lip = q === yb && yb < y1 - 0.01;
          W.box(mat, m, (p + q) / 2, G / 2, b - a, q - p, G, col, 0, lip ? BACKTOP : BACK);
          if (lip) W.quad('line', [a, q, G], [b, q, G], [b, q + GW * 1.1, 0.002], [a, q + GW * 1.1, 0.002], col);
        }
      }
    }
    for (const y of ys) for (const [a, b] of free(t0, t1, holes.filter((h) => h[2] < y && h[3] > y).map((h) => [h[0], h[1]]))) W.quad('line', [a, y - GW, 0.0015], [b, y - GW, 0.0015], [b, y + GW, 0.0015], [a, y + GW, 0.0015], groove);
    for (const t of ts) for (const [p, q] of free(y0, y1, holes.filter((h) => h[0] < t && h[1] > t).map((h) => [h[2], h[3]]))) W.quad('line', [t - GW, p, 0.0015], [t + GW, p, 0.0015], [t + GW, q, 0.0015], [t - GW, q, 0.0015], groove);
  });
}
const every = (a, b, d) => { const o = []; for (let t = a + d; t < b - 0.4; t += d) o.push(t); return o; };

// A window: dark frame box and a glass pane just in front of it. (x,y) = centre.
function windowAt(W, e, t, y, w, h, { frame = C.frame, depth = 0.12 } = {}) {
  if (meets(e, t, y - h / 2, w)) return;
  if (DEEP) {                      // B and R: a tall narrow one is four panes high (IMG_2345)
    onWall(W, e, t, y, 0.03, () => {
      cells(W, -w / 2, w / 2, -h / 2, h / 2, Math.max(1, Math.round(w / 1.3)), h > 1.9 && w < 1 ? 4 : 1, 'glass', frame);
      rim(W, -w / 2 - 0.05, w / 2 + 0.05, -h / 2 - 0.05, h / 2 + 0.05, 0.07, frame);
    });
    return;
  }
  onWall(W, e, t, y, 0.03, () => {
    W.box('flat', 0, 0, 0, w + 0.16, h + 0.16, depth, frame);
    W.quad('glass', [-w / 2, -h / 2, depth / 2 + 0.01], [w / 2, -h / 2, depth / 2 + 0.01], [w / 2, h / 2, depth / 2 + 0.01], [-w / 2, h / 2, depth / 2 + 0.01], pane(),
      [[0, 0], [w, 0], [w, h], [0, h]]);
    // mullions: split wide windows into panes
    const panes = Math.max(1, Math.round(w / 1.3));
    for (let i = 1; i < panes; i++) W.box('flat', -w / 2 + (w * i) / panes, 0, depth / 2 + 0.03, 0.07, h, 0.05, frame);
  });
}

function doorAt(W, e, t, w, h, col, { glass = false, frameCol = C.frame, single = false, plain = false } = {}) {
  if (meets(e, t, 0, w)) return;
  if (DEEP) { deepDoor(W, e, t, w, h, col, { glass, frameCol, single, plain }); return; }
  onWall(W, e, t, h / 2, 0.02, () => {
    W.box('flat', 0, 0, 0, w + 0.2, h + 0.1, 0.1, frameCol);
    if (glass) {
      for (const s of single ? [0] : [-1, 1]) {
        const a = s > 0 ? 0 : -w / 2, b = s < 0 ? 0 : w / 2;
        kit(W, a, b, h, s > 0 ? 1 : -1, (W) => {
          W.quad('glass', [a, -h / 2, 0.06], [b, -h / 2, 0.06], [b, h / 2, 0.06], [a, h / 2, 0.06], C.glassTint, [[a, 0], [b, 0], [b, h], [a, h]]);
          if (s) W.box('flat', -s * -0.02, 0, 0.08, 0.04, h, 0.04, frameCol);
          W.box('flat', (a + b) / 2, -h / 2 + 1.0, 0.1, b - a, 0.05, 0.04, color('#c9ccd0'));   // push bar
        });
      }
    } else for (const s of w > 1.5 ? [-1, 1] : [1]) {                    // (a wide one is a pair that meets in the middle)
      const n = w > 1.5 ? 2 : 1, lw = w / n - (n > 1 ? 0.006 : 0), m = n > 1 ? s * w / 4 : 0;
      kit(W, m - lw / 2, m + lw / 2, h, s, (W) => {
        W.box('flat', m, 0, 0.05, lw, h, 0.04, col);
        // narrow vertical window, as on every American hallway door
        const a = m + Math.min(s * lw * 0.12, s * lw * 0.28), b = a + lw * 0.16;
        if (!plain) W.quad('glass', [a, 0.1, 0.075], [b, 0.1, 0.075], [b, h * 0.42, 0.075], [a, h * 0.42, 0.075], DARK, 'auto');
        W.box('flat', m - s * lw * 0.32, -0.05, 0.09, 0.05, 0.3, 0.05, color('#b9bcc0'));   // handle
      });
    }
  });
}
// (these are drawn round their middle; a leaf's own height starts at its foot)
const kit = (W, a, b, h, hinge, draw) => W.with(0, -h / 2, 0, 0, () => leaf(W, a, b, h, hinge, (W) => W.with(0, h / 2, 0, 0, () => draw(W)), { back: 0.056 }));

// A door on B or R: a steel frame, leaves with their own stiles and rails and the glass set back in them, a push bar on
// brackets (IMG_2345); a plain one is a flush slab with three hinges and a lever (IMG_2347).
function deepDoor(W, e, t, w, h, col, { glass, frameCol, single, plain }) {
  onWall(W, e, t, 0, 0.02, () => {
    rim(W, -w / 2 - 0.08, w / 2 + 0.08, -0.05, h + 0.07, 0.08, frameCol, 0.12);
    if (!glass) { leaf(W, -w / 2, w / 2, h, 1, (W) => {
      W.box('coat', 0, h / 2, 0.03, w, h, 0.06, col, 0, BACK);
      if (!plain) { const x = -w * 0.26; glassIn(W, x - 0.06, x + 0.06, 1.15, h - 0.25, DARK, 0.066); rim(W, x - 0.085, x + 0.085, 1.125, h - 0.225, 0.025, col, 0.078, 0.06); }
      for (const y of [0.25, h / 2, h - 0.25]) W.cyl('steel', w / 2 - 0.01, y - 0.06, 0.068, 0.013, 0.013, 0.12, 6, RC.galv);
      W.box('steel', -w / 2 + 0.09, 1.02, 0.065, 0.045, 0.24, 0.012, RC.galv);
      W.box('steel', -w / 2 + 0.14, 1.0, 0.115, 0.13, 0.022, 0.022, RC.galv); W.box('steel', -w / 2 + 0.09, 1.0, 0.09, 0.03, 0.03, 0.05, RC.galv);
    }); return; }
    const n = single ? 1 : 2, lw = w / n;
    for (let k = 0; k < n; k++) {
      const a = -w / 2 + k * lw + 0.006, b = a + lw - 0.012;
      leaf(W, a, b, h, k ? 1 : -1, (W) => {
      glassIn(W, a + 0.08, b - 0.08, 0.2, h - 0.09, C.glassTint);
      rim(W, a, b, 0.01, h - 0.005, 0.09, frameCol, 0.085);
      bar(W, (a + b) / 2, 0.15, b - a - 0.18, 0.12, frameCol, 0.085);
      W.box('steel', (a + b) / 2, 1.02, 0.125, b - a - 0.12, 0.04, 0.03, color('#c9ccd0'));
      for (const x of [a + 0.08, b - 0.08]) W.box('steel', x, 1.02, 0.1, 0.05, 0.06, 0.05, color('#aeb2b6'));
      });
    }
  });
}

function louverAt(W, e, t, y, w, h) {
  if (meets(e, t, y - h / 2, w)) return;
  if (DEEP) { onWall(W, e, t, y, 0.02, () => slats(W, 0, 0, w, h, { frame: C.frame })); return; }
  onWall(W, e, t, y, 0.02, () => {
    W.box('flat', 0, 0, 0, w + 0.14, h + 0.14, 0.1, C.frame);
    W.box('louver', 0, 0, 0.06, w, h, 0.04, C.louver);
  });
}

let WM = 'stucco';                // what the building being drawn is faced with
function parapet(W, poly, h, col, t = 0.32, rise = 0.55, skip = () => false) {
  for (const e of edges(poly)) {
    if (skip(e)) continue;
    W.beam(WM, e.ax - e.nx * t / 2, e.az - e.nz * t / 2, e.bx - e.nx * t / 2, e.bz - e.nz * t / 2, h - rise, h, t, col);
    // coping: a lighter cap
    W.beam('flat', e.ax - e.nx * t / 2, e.az - e.nz * t / 2, e.bx - e.nx * t / 2, e.bz - e.nz * t / 2, h, h + 0.08, t + 0.06, C.fin);
  }
}

function rooftop(W, b, R, y) {
  const xs = b.poly.map((p) => p[0]), zs = b.poly.map((p) => p[1]);
  const x0 = Math.min(...xs) + 2, x1 = Math.max(...xs) - 2, z0 = Math.min(...zs) + 2, z1 = Math.max(...zs) - 2;
  if (x1 - x0 < 3 || z1 - z0 < 3) return;
  const n = Math.max(1, Math.round(((x1 - x0) * (z1 - z0)) / 140));
  for (let i = 0; i < n; i++) {
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0);
    if (R() < 0.7) {
      const w = 1.6 + R() * 1.4, d = 1.1 + R() * 0.8, h = 0.9 + R() * 0.7, rot = R() < 0.5 ? 0 : Math.PI / 2;
      W.box('flat', x, y + h / 2, z, w, h, d, C.hvac, rot);
      W.box('flat', x, y + h + 0.03, z, w * 0.8, 0.06, d * 0.8, C.hvacTop, rot);
      W.cyl('flat', x + w * 0.2, y + h, z, 0.28, 0.28, 0.12, 10, C.hvacTop);
    } else {
      W.cyl('flat', x, y, z, 0.18, 0.18, 0.7, 8, C.hvacTop);
      W.cyl('flat', x, y + 0.7, z, 0.3, 0.05, 0.25, 8, C.hvacTop);
    }
  }
}

// Evenly spaced bays along a wall, leaving `margin` at the ends.
function bays(len, spacing, margin = 1.2) {
  const n = Math.max(0, Math.floor((len - margin * 2) / spacing));
  const start = (len - n * spacing) / 2 + spacing / 2;
  return Array.from({ length: n }, (_, i) => ({ i, t: start + i * spacing }));
}

// ── facade kits ──
const KITS = {
  b(W, b, e, R) {
    const h = b.h, fl = [0, 4.5];
    if (e.len < 4) return;
    // B's glass doors at the end of the office's covered walk (adminSouth()) have that stretch of
    // B's east wall to themselves: no kit window, louver or pilaster lands on them
    const wz = (COURT.porch.z0 + COURT.porch.z1) / 2;
    const atDoors = (t, half) => b.id === 'B' && e.nx > 0.5 && Math.abs(e.az + e.dz * t - wz) < half;
    // ...and bQuad() and bCourtAC() draw two more stretches of it whole
    const own = (t, half) => {
      if (b.id !== 'B' || e.nx < 0.5) return false;
      const z = e.az + e.dz * t;
      return (z + half > BQ.z0 && z - half < BQ.z1) || Math.abs(z - BCA.z) < BCA.w / 2 + half;
    };
    const bs = bays(e.len, 4.0, 1.0);
    for (const { i, t } of bs) {
      if (i % 3 === 0) {
        // pilaster: tan, proud of the wall, rising past the parapet
        if (!atDoors(t - 2.0, 2.9) && !own(t - 2.0, 0.85) && !meets(e, t - 2.0, 0, 1.7)) onWall(W, e, t - 2.0, 0, 0.22, () => W.box('stucco', 0, (h + 0.7) / 2, 0, 1.7, h + 0.7, 0.45, C.tan));
        continue;
      }
      if (i % 3 === 2 && R() < 0.55) { if (!atDoors(t, 2.6) && !own(t, 0.7)) louverAt(W, e, t, h / 2 - 0.2, 1.25, h - 2.6); continue; }
      if (own(t, 1.4)) continue;
      for (const f of fl) if (!(f === 0 && atDoors(t, 3.3))) windowAt(W, e, t, f + 2.0, 2.8, 1.55);
    }
    // belt course between the floors
    // (not on the quad face: IMG_2382 has none)
    const q = b.id === 'B' && e.nx > 0.5 ? [(BQ.z0 - e.az) * e.dz, (BQ.z1 - e.az) * e.dz].sort((m, n) => m - n) : [e.len, e.len];
    for (const [p, r] of [[0, Math.min(q[0], e.len)], [Math.max(0, q[1]), e.len]]) if (r - p > 0.1) onWall(W, e, (p + r) / 2, 4.35, 0.06, () => W.box('flat', 0, 0, 0, r - p, 0.16, 0.12, C.fin));
  },
  r() {},                                       // buildR() draws R whole
  yard() {},                                    // the teachers' yard walls: plain (cafFront() adds what's on the quad side)
  bentry() {},                                  // B's entry block: bEntry() draws it whole
  libblock() {},                                // the library's block: libFront() adds its door and fittings
  caf() {},                                     // cafFront() draws its four sides
  p(W, b, e, R) {
    if (e.len < 4) return;
    for (const { i, t } of bays(e.len, 4.6, 1.4)) {
      if (i % 2 === 1) doorAt(W, e, t, 1.0, 2.2, C.door);
      else windowAt(W, e, t, 1.8, 2.6, 1.2);
      windowAt(W, e, t, 3.25, 2.4, 0.45);
    }
  },
  library(W, b, e) {
    if (e.len < 4) return;
    if (b.id === 'LIB' && (e.nz < -0.5 || e.nx > 0.5)) {
      // the quad (north) side and the side toward the math portables (east) are plain precast
      // panels, no windows (IMG_2378, IMG_2385; Ethan); the north side's west end, under the
      // entrance canopy, is libFront()'s
// Real joints, in pairs with a narrow strip between them (IMG_2381, IMG_2383)
      const N = e.nz < -0.5, end = N ? tAt(e, LC.x1, LC.z) : e.len, ts = []; for (let t = 3.3; t < end - 0.8; t += 3.3) ts.push(t, t + 0.42);
      courses(W, e, 0, e.len, 0, b.h - 0.52, { off: 0.032, ts, holes: N ? [[end, e.len + 1, -1, LC.y1]] : [], col: WALL.library });
      return;
    }
    for (const { t } of bays(e.len, 3.4, 1.5)) windowAt(W, e, t, 3.3, 2.6, 4.6);
  },
  admin(W, b, e) {
    if (e.len < 4 || e.nz < -0.5) return;   // the north face is the sign wall (landmarks.js)
    if (e.nx < -0.5) return;                 // the west face is against B
    if (e.nz > 0.5 || e.nx > 0.5) return;    // the south and east faces are adminSouth()'s (IMG_2392/2395/2402)
    for (const { t } of bays(e.len, 3.6, 1.2)) windowAt(W, e, t, 2.0, 2.6, 1.6);
  },
  gym(W, b, e, R) {
    if (e.len < 5) return;
    for (const { i, t } of bays(e.len, 6, 2)) {
      if (i % 4 === 1) doorAt(W, e, t, 2.0, 2.4, C.steel);
      if (b.h > 8) windowAt(W, e, t, b.h - 2.2, 3.4, 0.8);
      else if (i % 2 === 0) louverAt(W, e, t, 2.6, 1.4, 1.4);
    }
  },
  gymlobby(W, b, e) {
    if (e.len < 5) return;
    for (const { i, t } of bays(e.len, 6, 2)) if (i % 3 === 0) louverAt(W, e, t, 2.6, 1.4, 1.4);
  },
  plain(W, b, e) {
    if (e.len < 4) return;
    for (const { i, t } of bays(e.len, 4.4, 1.2)) {
      if (i % 4 === 2) doorAt(W, e, t, 1.0, 2.2, C.door);
      else windowAt(W, e, t, 1.9, 2.2, 1.3);
    }
  },
  mn(W, b, e) {
    if (e.len < 4) return;
    for (const { i, t } of bays(e.len, 4.2, 1.2)) {
      if (e.nx > 0.5 && i % 2 === 0) doorAt(W, e, t, 1.0, 2.2, C.doorTan);   // tan doors facing the creek walk
      else windowAt(W, e, t, 2.0, 2.0, 1.2);
    }
  },
  s(W, b, e) {
    if (e.len < 4) return;
    for (const { i, t } of bays(e.len, 4.0, 1.2)) {
      if (i % 4 === 3) doorAt(W, e, t, 1.0, 2.2, C.doorTan);
      else windowAt(W, e, t, 2.0, 2.4, 1.4);
    }
  },
  theatre(W, b, e) {
    // mostly blank walls; brick wainscot on the street and parking sides
    if (e.nz < -0.5 || e.nx < -0.5) onWall(W, e, e.len / 2, 1.5, 0.05, () => W.box('brick', 0, 0, 0, e.len, 3, 0.1, color('#ffffff')));
    if (b.h < 13 && e.len > 8 && e.nx < -0.5) for (const { t } of bays(e.len, 8, 3)) doorAt(W, e, t, 1.9, 2.4, C.steel);
  },
  'theatre-lobby'() {},
};

const WALL = {
  b: C.cream, r: color('#ece0c4'), caf: color('#efe6d0'), p: color('#efe5cf'), library: color('#efe5cf'),
  admin: color('#efe8d6'), gym: color('#eee6d3'), gymlobby: color('#eee6d3'), plain: color('#efe5cf'), mn: color('#f1efe7'),
  yard: color('#efe6d0'), bentry: color('#e6dfce'), libblock: color('#ebe6da'), s: color('#f3f3ef'), theatre: color('#eef0ef'), 'theatre-lobby': color('#3d4e5a'),
};

// ── Building R ──
// Built piece by piece from Ethan and his photos (IMG_2342–2361), placed by world
// position rather than by a repeating rhythm. The numbers match R's outline in
// layout.js: the quad face at x 33.2, the thick blocks out to 31.6, the step at
// x 41.1, the pool face at 54.7, the narrow ends at z -21.6 / 25.2, the wide ends
// at -23.75 / 27.3 with their entrances set 0.9 m in between x 43.1 and 46.2.
const RC = {
  reveal: color('#d2c6ab'), tower: color('#a4a8aa'), towerLine: color('#8e9294'), panel: color('#eef0eb'),
  grid: color('#7c8186'), teal: color('#a9dcd6'), canopy: color('#8a8f94'), sconce: color('#6f7378'), cap: color('#ece0c4'),
  groove: color('#a3967a'), blade: color('#a9adb1'), shaft: color('#23262a'), towerGroove: color('#6d7174'),   // the joints' backs, the louvers
  wall: color('#ece0c4'), steel: color('#b8bcc0'), galv: color('#a9aeb3'), dark: color('#5f6368'),
};
const R_FLOORS = [0, 4.4, 8.8], R_TEAL = [color('#a9dcd6'), color('#a9dcd6'), null];   // the panes' tint by floor: blinds down behind the lower two (IMG_2352)
// where the cream walls' level joints run (IMG_2345): four at each floor's windows, then a tall blank band
const RY = [0.9, 1.6, 2.3, 3.03, 4.47, 5.15, 5.85, 6.55, 7.23, 8.47, 9.12, 9.78, 10.42, 11.03], RYG = [3.55, 5.25, 7.95, 9.65];   // RYG: the grey shafts', at their louvers' heads and sills
const RD = 0.22;             // the precast skin laid over R's end walls: its openings are set this far in
const RQ = 33.2, RF = 31.6, RS = 41.1, RE = 54.7, RN = -21.6, RNW = -23.75, RSN = 25.2, RSW = 27.3, RX0 = 43.1, RX1 = 46.2, RIN = 0.9;

// The cream walls' joints: level ones at RY, upright ones every 2.7 m.
function reveals(W, e, t0, t1, top, off = G) {
  if (t1 - t0 >= 0.3) courses(W, e, t0, t1, 0, top, { off, ys: RY, ts: every(t0, t1, 2.7) });
}
// The triangular wall lamps (Ethan): a dark three-sided shade, lit underneath at night.
function sconce(W, e, t, y, off = 0) {
  onWall(W, e, t, y, off + 0.02, () => {
    // half a pyramid, its point up against the wall and an edge toward you (IMG_2345, IMG_2377)
    const A = [0, 0.27, 0], L = [-0.25, 0, 0], F = [0, 0, 0.28], Q = [0.25, 0, 0], nl = [-0.6, 0.55, 0.58], nr = [0.6, 0.55, 0.58], dn = [0, -1, 0];
    W.tris('coat', [L, F, A, F, Q, A], [nl, nl, nl, nr, nr, nr], null, RC.sconce);
    W.tris('glow', [[-0.21, 0.015, 0.02], [0.21, 0.015, 0.02], [0, 0.015, 0.24]], [dn, dn, dn], null, color('#ffe6bd'));
  });
  LIGHTS.push([e.ax + e.dx * t + e.nx * (off + 0.3), e.az + e.dz * t + e.nz * (off + 0.3), y - 0.2, 3.5]);
}

// A wall face with outward normal (nx, nz) between two points; t runs as edges() would.
export function rWall(ax, az, bx, bz, nx, nz) {
  const dx = nz, dz = -nx;
  if ((bx - ax) * dx + (bz - az) * dz < 0) [ax, az, bx, bz] = [bx, bz, ax, az];
  return { ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az), dx, dz, nx, nz, rot: -Math.atan2(dz, dx) };
}
const tAt = (e, x, z) => (x - e.ax) * e.dx + (z - e.az) * e.dz;
const span = (e, p, q) => { const a = tAt(e, ...p), b = tAt(e, ...q); return [Math.min(a, b), Math.max(a, b)]; };

// A skin of precast RD thick laid over a wall from t0 to t1, ground to `top`,
// with openings [ta, tb, ya, yb]: the windows and doors set in them sit back
// from its face, as the real ones do (Ethan). Its reveals break at the openings.
// face: how far its panels run, where they go on past the skin to close a corner (the skin round it then starts G in).
function rSkin(W, e, t0, t1, top, holes = [], face = [t0, t1]) {
  const ts = [...new Set([t0, t1, ...holes.flatMap(([a, b]) => [a, b])])].filter((t) => t >= t0 && t <= t1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < ts.length; i++) {
    const a = ts[i], b = ts[i + 1], m = (a + b) / 2;
    if (b - a < 0.005) continue;
    const cut = holes.filter(([ha, hb]) => ha < m && hb > m).map(([, , ya, yb]) => [ya, yb]).sort((p, q) => p[0] - q[0]);
    const pieces = [];
    let y = 0;
    for (const [ya, yb] of cut) { if (ya > y + 0.005) pieces.push([y, ya]); y = Math.max(y, yb); }
    if (top > y + 0.005) pieces.push([y, top]);
    for (const [ya, yb] of pieces) onWall(W, e, m, 0, 0, () => W.box('panel', 0, (ya + yb) / 2, (RD - G) / 2, b - a, yb - ya, RD - G, RC.wall));
  }
  courses(W, e, ...face, 0, top, { off: RD, ys: RY, ts: every(t0, t1, 2.7), holes });
  // a thin metal drip over each opening, and one under each window (IMG_2345, IMG_2347)
  for (const [ta, tb, ya, yb] of holes) onWall(W, e, (ta + tb) / 2, 0, RD, () => {
    W.box('flat', 0, yb + 0.015, 0.02, tb - ta + 0.1, 0.03, 0.06, C.fin);
    if (ya > 0.12) W.box('flat', 0, ya - 0.01, 0.02, tb - ta + 0.1, 0.025, 0.06, C.fin);
  });
  onWall(W, e, (t0 + t1) / 2, top + 0.04, RD / 2, () => W.box('flat', 0, 0, 0, t1 - t0, 0.08, RD + 0.06, C.fin));
}
// An opening for a window drawn by windowAt at (t, y, w, h).
const winHole = (t, y, w, h) => [t - w / 2 - 0.08, t + w / 2 + 0.08, y - h / 2 - 0.08, y + h / 2 + 0.08];
// A window with its mullions where they really are: cols are the columns' shares
// of the width, rows equal.
function gridWindow(W, e, t, y, w, h, cols, rows) {
  onWall(W, e, t, y, 0.03, () => {
    let x = -w / 2;
    cols.forEach((c, i) => { cells(W, x, x + c * w, -h / 2, h / 2, 1, rows, 'glass', RC.grid); x += c * w; if (i < cols.length - 1) bar(W, x, 0, 0.06, h, RC.grid, 0.115); });
    rim(W, -w / 2 - 0.05, w / 2 + 0.05, -h / 2 - 0.05, h / 2 + 0.05, 0.07, RC.grid, 0.12);
  });
}

// A bay (IMG_2352): on each floor a row of teal panes at the head, each in its own opening frame; a column of four panes
// up both sides; white panels between, two across and three high; and a plain white spandrel with one joint below.
function rBay(W, e, t0, t1, { storefront = false } = {}) {
  const w = t1 - t0, mid = (t0 + t1) / 2;
  R_FLOORS.forEach((f, k) => {
    if (k === 0 && storefront) return;
    const y0 = f + 0.8, y1 = f + 3.4, x0 = -w / 2 + 0.15, x1 = -x0, sw = 0.72, yh = y1 - 0.62, a = x0 + sw, b = x1 - sw;
    onWall(W, e, mid, 0, 0.03, () => {
      for (const [p, q] of [[x0, a], [b, x1]]) { cells(W, p, q, y0, yh, 1, 3, 'glass', RC.grid, R_TEAL[k]); cells(W, p, q, yh, y1, 1, 1, 'glass', RC.grid, R_TEAL[k]); }
      cells(W, a, b, yh, y1, 4, 1, 'sash', RC.grid, R_TEAL[k]);
      cells(W, a, b, y0, yh, 2, 3, 'white', RC.grid);
      for (const x of [a, b]) bar(W, x, (y0 + y1) / 2, 0.065, y1 - y0, RC.grid, 0.12);
      bar(W, 0, yh, x1 - x0, 0.065, RC.grid, 0.12);
      rim(W, x0 - 0.04, x1 + 0.04, y0 - 0.04, y1 + 0.04, 0.075, RC.grid, 0.13);
      if (k) for (const d of [-1, 1]) W.box('panel', d * (w / 4), f - 0.07, 0, w / 2 - 0.012, 1.68, 0.05, CC.white, 0, BACK);   // the white spandrel, in two
    });
  });
  if (storefront) asbFront(W, e, t0 + 0.3, t1 - 0.3);
}

// The ASB Office's front under its awning (IMG_2342, IMG_2350; landmarks.js draws
// the awning). North to south: a glass side light, the glass door, then five
// columns of windows: a transom row, a middle row (blinds, posters), a row of
// small service windows over a white counter on two legs, and a cream knee wall.
function asbFront(W, e, t0, t1) {
  const H = 2.95, frame = RC.grid, glass = (x0, x1, y0, y1, col = DARK) =>
    W.quad('glass', [x0, y0, 0.05], [x1, y0, 0.05], [x1, y1, 0.05], [x0, y1, 0.05], col, [[0, 0], [x1 - x0, 0], [x1 - x0, y1 - y0], [0, y1 - y0]]);
  const bar = (x, y, w, h) => W.box('flat', x, y, 0.07, w, h, 0.06, frame);
  onWall(W, e, 0, 0, 0.03, () => {
    W.box('flat', (t0 + t1) / 2, H / 2, 0, t1 - t0, H, 0.06, frame);          // the frame behind it all
    const sl = t0 + 0.55, dr = sl + 1.0;
    // side light and door, each with a transom
    glass(t0 + 0.06, sl - 0.04, 0.12, 2.3); glass(t0 + 0.06, sl - 0.04, 2.38, H - 0.06);
    glass(sl + 0.08, dr - 0.08, 0.1, 2.25); glass(sl + 0.04, dr - 0.04, 2.38, H - 0.06);
    W.box('flat', dr - 0.2, 1.0, 0.1, 0.04, 0.3, 0.05, color('#c9ccd0'));      // the door's handle
    W.box('flat', (t0 + sl) / 2, 1.25, 0.08, 0.3, 0.38, 0.005, color('#f4f2ea'));   // notices taped up
    W.box('flat', (sl + dr) / 2, 1.55, 0.08, 0.22, 0.28, 0.005, color('#f4f2ea'));
    for (const x of [sl, dr]) bar(x, H / 2, 0.08, H);
    bar((t0 + dr) / 2, 2.34, dr - t0, 0.07);
    // the windows: five columns
    const n = 5, cw = (t1 - dr) / n;
    for (let k = 0; k < n; k++) {
      const x0 = dr + k * cw, x1 = x0 + cw;
      glass(x0 + 0.04, x1 - 0.04, 2.38, H - 0.06);                               // transom
      glass(x0 + 0.04, x1 - 0.04, 1.48, 2.3, k % 2 ? LIT : DARK);                  // middle row
      if (k >= 2) W.box('louver', (x0 + x1) / 2, 1.9, 0.06, cw - 0.12, 0.78, 0.01, color('#e9e6dc'));   // blinds
      for (const j of [0, 1]) glass(x0 + 0.04 + (j * cw) / 2, x0 + ((j + 1) * cw) / 2 - 0.04, 0.9, 1.42);   // service windows
      W.box('panel', (x0 + x1) / 2, 0.43, 0.06, cw - 0.06, 0.8, 0.05, RC.wall);  // knee wall
      bar(x1, H / 2, 0.07, H);
    }
    bar((dr + t1) / 2, 2.34, t1 - dr, 0.07); bar((dr + t1) / 2, 1.45, t1 - dr, 0.06); bar((dr + t1) / 2, 0.86, t1 - dr, 0.06);
    // posters in the windows (IMG_2342)
    const poster = (x, y, w, h, col) => W.box('flat', x, y, 0.075, w, h, 0.005, col);
    poster(dr + cw * 0.5, 1.9, 0.42, 0.55, color('#5da0c9')); poster(dr + cw * 0.3, 1.15, 0.36, 0.44, color('#6fb3a4'));
    poster(dr + cw * 0.12, 1.95, 0.2, 0.26, color('#e2b43b')); poster(dr + cw * 1.3, 1.1, 0.32, 0.4, color('#8fc2df'));
    // the service counter under the small windows, on two legs
    W.box('flat', (dr + cw + t1) / 2, 0.9, 0.25, t1 - dr - cw - 0.4, 0.06, 0.4, color('#f1efe8'));
    for (const x of [dr + cw + 0.3, t1 - 0.3]) W.box('flat', x, 0.44, 0.35, 0.08, 0.88, 0.08, color('#e8e5dc'));
  });
}

// A single glass door with a panel over it: a grey louver (the ends' side doors)
// or glass (the quad corners' doors). Returns its opening for rSkin.
function rSideDoor(W, e, t, glassTop = false) {
  doorAt(W, e, t, 0.95, 2.3, null, { glass: true, frameCol: RC.grid, single: true });
  onWall(W, e, t, 2.72, 0.02, () => {
    if (glassTop) { glassIn(W, -0.5, 0.5, -0.31, 0.31); rim(W, -0.57, 0.57, -0.37, 0.37, 0.08, RC.grid, 0.12); }
    else slats(W, 0, 0, 1.0, 0.62, { pitch: 0.045, out: 0.09 });                    // fine blades (IMG_2347)
  });
  return [t - 0.58, t + 0.58, 0, 3.09];
}
// The stainless bottle-filler fountain (IMG_2347, IMG_2355): the filler above,
// the bowl, the housing below; and the pipe guard beside it.
function rFountain(W, e, t, off) {
  onWall(W, e, t, 0, off, () => {
    W.box('flat', 0, 1.36, 0.06, 0.42, 0.62, 0.12, RC.steel);
    W.box('flat', 0, 1.32, 0.122, 0.28, 0.36, 0.01, RC.dark);
    W.box('flat', 0, 0.96, 0.2, 0.52, 0.13, 0.4, RC.steel);
    W.box('flat', 0, 1.027, 0.22, 0.4, 0.006, 0.28, RC.dark);
    W.cyl('flat', 0.1, 1.02, 0.3, 0.02, 0.02, 0.07, 6, RC.steel); tap(W, [[[0.1, 1.09, 0.3], [-0.1, 1.03, 0.29]]]);
    W.box('flat', 0, 0.68, 0.15, 0.4, 0.42, 0.3, color('#9ea3a8'));
    for (let y = 0.55; y < 0.85; y += 0.06) W.box('flat', -0.12, y, 0.302, 0.1, 0.015, 0.006, RC.dark);
  });
}
function rGuard(W, e, t, off) {
  onWall(W, e, t, 0, off, () => {
    for (const z of [0.1, 0.56]) W.cyl('flat', 0, 0, z, 0.024, 0.024, 0.88, 8, RC.galv);
    W.box('flat', 0, 0.88, 0.33, 0.05, 0.05, 0.5, RC.galv);
  });
}
const serviceDoor = (W, e, t) => doorAt(W, e, t, 0.9, 2.2, color('#e8dcc2'), { frameCol: color('#d9ccb0'), plain: true });

// A thick block standing out from the quad face (Ethan: "much thicker"), half a
// grey AC shaft with louvers, half plain cream wall (IMG_2344, IMG_2349, IMG_2352).
function rBlock(W, h, z0, z1, kind, { louvers = [], door = false, sides = [] } = {}) {
  const front = rWall(RF, z0, RF, z1, -1, 0), [a, b] = span(front, [RF, z0], [RF, z1]);
  const sideFaces = sides.map((z) => rWall(RF, z, RQ, z, 0, z === z0 ? -1 : 1));
  addBox(RF, Math.min(z0, z1), RQ, Math.max(z0, z1), h);
  // the block is drawn G short of its faces, and its panels bring them out to where they are
  const core = (top, col) => W.slab('panel', RF + G, Math.min(z0, z1) + (sides.includes(Math.min(z0, z1)) ? G : 0), RQ, Math.max(z0, z1) - (sides.includes(Math.max(z0, z1)) ? G : 0), 0, top, col);
  const faces = [[front, a, b], ...sideFaces.map((e) => [e, ...span(e, [RF + G, e.az], [RQ, e.az])])];
  if (kind === 'grey') {
    core(h, RC.tower);
    for (const [e, p, q] of faces) {
      courses(W, e, p, q, 0, h - 0.7, { off: 0, ys: RYG, col: RC.tower, groove: RC.towerGroove });
      courses(W, e, p, q, h - 0.7, h + 0.08, { off: 0 });
    }
    for (const f of louvers) onWall(W, front, (a + b) / 2, R_FLOORS[f] + 2.2, 0, () => slats(W, 0, 0, b - a - 0.55, 2.45, { col: color('#a4a8ac') }));
    if (door) doorAt(W, front, (a + b) / 2, 0.95, 2.2, color('#8f9496'), { frameCol: RC.grid });
    return;
  }
  if (kind === 'cream') {
    core(h, RC.wall);
    W.slab('flat', RF - 0.03, z0, RQ, z1, h, h + 0.08, C.fin);
    for (const [e, p, q] of faces) reveals(W, e, p, q, h, 0);
    sconce(W, front, (a + b) / 2, 3.1);
    return;
  }
  // a corner: the cream block has narrow windows up it and a glass door at the
  // foot, set in a skin like the ends (IMG_2348, IMG_2352)
  W.slab('panel', RF + RD, z0, RQ, z1, 0, h, RC.wall);
  const inner = rWall(RF + RD, z0, RF + RD, z1, -1, 0), m = inner.len / 2, holes = [rSideDoor(W, inner, m, true)];
  for (const f of [4.4, 8.8]) { windowAt(W, inner, m, f + 2.1, 0.62, 2.6, { frame: RC.grid }); holes.push(winHole(m, f + 2.1, 0.62, 2.6)); }
  const zc = z0 === RN ? RN - RD : RSN + RD, zi = z0 === RN ? z1 : z0;
  rSkin(W, inner, 0, inner.len, h, holes, span(inner, [RF, zc], [RF, zi]));
  sconce(W, front, m - 1.0, 3.1);
}

// One end of R (north or south): the narrow block's end, the step, and the wide
// block's end with its entrance set in beside the step.
function rEnd(W, h, north) {
  const s = north ? -1 : 1, zN = north ? RN : RSN, zW = north ? RNW : RSW, zR = zW - s * RIN;
  // the narrow end: blank but for the side door with two small windows above,
  // a lamp, and by the inside corner the fountain and its guard (Ethan; IMG_2344,
  // IMG_2346, IMG_2347, IMG_2355). k = metres from the inside corner.
  const nE = rWall(RF, zN, RS, zN, 0, s), kx = (k) => tAt(nE, RS - RD - k, zN);   // from the corner as seen
  const holes = [rSideDoor(W, nE, kx(1.75))];
  for (const f of [4.4, 8.8]) { windowAt(W, nE, kx(1.75), f + 2.4, 0.75, 0.7, { frame: RC.grid }); holes.push(winHole(kx(1.75), f + 2.4, 0.75, 0.7)); }
  rSkin(W, nE, ...span(nE, [RF + G, zN], [RS, zN]), h, holes);
  rFountain(W, nE, kx(0.42), RD);
  rGuard(W, nE, kx(1.0), RD);
  sconce(W, nE, kx(3.4), 3.1, RD);
  // the step: the white service door by the inside corner, a card reader, the fire bell
  const st = rWall(RS, zN, RS, zW, -1, 0), [p0, p1] = span(st, [RS, zN + s * RD], [RS, zW]);
  const sk = (k) => tAt(st, RS, zN + s * (RD + k));
  serviceDoor(W, st, sk(0.75));
  rSkin(W, st, p0, p1, h, [[sk(0.75) - 0.55, sk(0.75) + 0.55, 0, 2.3]], span(st, [RS, zN + s * RD], [RS, zW + s * RD]));
  onWall(W, st, sk(1.55), 1.3, RD + 0.01, () => W.box('flat', 0, 0, 0, 0.12, 0.16, 0.04, color('#26282b')));
  onWall(W, st, sk(0.95), 3.8, RD + 0.03, () => W.box('flat', 0, 0, 0, 0.24, 0.24, 0.06, color('#c8352e')));
  // the wide end: a pier by the step with a lamp and camera, the entrance, then
  // tall narrow windows (the lowest reaching the ground) with a lamp either side
  const wE = rWall(RS - RD, zW, RE, zW, 0, s), wx = (x) => tAt(wE, x, zW);
  rSkin(W, wE, ...span(wE, [RS - RD + G, zW], [RX0, zW]), h);
  sconce(W, wE, wx(42.4), 3.1, RD);
  onWall(W, wE, wx(42.6), 3.9, RD, () => { W.box('flat', 0, 0, 0.08, 0.05, 0.05, 0.16, C.white); W.cyl('flat', 0, -0.1, 0.18, 0.07, 0.07, 0.1, 8, C.white); });
  onWall(W, wE, wx(RX0 - 0.12), 0, RD + 0.08, () => W.cyl('flat', 0, 0, 0, 0.05, 0.05, 3.25, 8, color('#efe7d6')));
  const wholes = [], nx = 51.0;
  for (const [y, hh] of [[1.55, 2.95], [5.85, 2.75], [9.75, 2.55]]) { windowAt(W, wE, wx(nx), y, 0.7, hh, { frame: RC.grid }); wholes.push(winHole(wx(nx), y, 0.7, hh)); }
  if (north) {
    // the big cream louver panel beside the north entrance (IMG_2357)
    onWall(W, wE, wx(47.75), 2.05, 0.03, () => { slats(W, 0, 0, 2.12, 3.32, { pitch: 0.12, col: color('#efe6d2'), frame: RC.cap, out: 0.14 }); });
    wholes.push([...span(wE, [46.6, zW], [48.9, zW]), 0.3, 3.8]);
  } else sconce(W, wE, wx(49.2), 3.1, RD);
  sconce(W, wE, wx(54.0), 3.1, RD);
  rSkin(W, wE, ...span(wE, [RX1, zW], [RE, zW]), h, wholes);
  // the entrance, set 0.9 m in under a band at the top: canopy, glass doors and
  // side lights, and a big gridded window on each floor above (IMG_2345)
  const bE = rWall(RX0, zR, RX1, zR, 0, s), bm = bE.len / 2;
  onWall(W, bE, bm, 0, 0, () => {
    W.box('flat', 0, 3.3, (RIN + RD + 1.3) / 2, 4.3, 0.26, RIN + RD + 1.3, RC.canopy);
    W.box('flat', 0, 3.165, (RIN + RD + 1.3) / 2, 4.1, 0.02, RIN + RD + 1.1, color('#5b5f63'));
  });
  LIGHTS.push([bE.ax + bE.dx * bm + bE.nx * 1.2, bE.az + bE.dz * bm + bE.nz * 1.2, 3.1, 4.5]);
  doorAt(W, bE, bm, 1.9, 2.4, null, { glass: true, frameCol: RC.grid });
  for (const d of [-1.18, 1.18]) windowAt(W, bE, bm + d, 1.25, 0.45, 2.35, { frame: RC.grid });
  windowAt(W, bE, bm, 2.85, bE.len - 0.3, 0.5, { frame: RC.grid });
  // the big windows: narrow side lights either side of a wide middle, four rows (IMG_2345)
  for (const [y, hh] of [[5.8, 3.2], [9.9, 2.8]]) gridWindow(W, bE, bm, y, bE.len - 0.3, hh, [0.16, 0.68, 0.16], 4);
  for (const [x, n] of [[RX0, 1], [RX1, -1]]) reveals(W, rWall(x, zR, x, zW + s * RD, n, 0), 0, RIN + RD, 12.2);
  W.slab('panel', RX0, Math.min(zR, zW + s * RD), RX1, Math.max(zR, zW + s * RD), 12.2, h, RC.wall);
  onWall(W, wE, (wx(RX0) + wx(RX1)) / 2, h + 0.04, RD / 2, () => W.box('flat', 0, 0, 0, RX1 - RX0, 0.08, RD + 0.06, C.fin));
}

function buildR(W, b) {
  const h = b.h;
  // the quad face: the thick blocks, and between them the window bays; the ASB
  // Office is the southernmost (Ethan: "on the very right side")
  const q = rWall(RQ, RN, RQ, RSN, -1, 0), T = (z) => tAt(q, RQ, z);
  rBlock(W, h, RN, -19.0, 'corner');
  rBlock(W, h, -19.0, -16.8, 'grey', { door: true, sides: [-16.8] });
  for (const [z0, zm, z1, lv] of [[-9.9, -7.9, -6.7, [0, 1, 2]], [0.2, 2.2, 3.4, [0, 2]], [10.3, 12.3, 13.5, [0, 2]]]) {
    rBlock(W, h, z0, zm, 'grey', { louvers: lv, sides: [z0] });
    rBlock(W, h, zm, z1, 'cream', { sides: [z1] });
  }
  rBlock(W, h, 20.4, 22.6, 'grey', { louvers: [0, 2], sides: [20.4] });
  rBlock(W, h, 22.6, RSN, 'corner');
  for (const [z0, z1, sf] of [[-16.8, -9.9], [-6.7, 0.2], [3.4, 10.3], [13.5, 20.4, true]]) rBay(W, q, T(z0), T(z1), { storefront: !!sf });
  rEnd(W, h, true);
  rEnd(W, h, false);
  // the pool side: a sawtooth of grey towers with cream caps, the cream wall
  // between with a few doors and lights (IMG_2356, IMG_2361)
  const e = rWall(RE, RNW, RE, RSW, 1, 0);
  reveals(W, e, -RD, e.len + RD, h);
  for (let t = 3.5, k = 0; t < e.len - 2; t += 7, k++) {
    onWall(W, e, t, 0, 0.45, () => {
      W.box('panel', 0, (h - 0.7) / 2, 0, 1.8, h - 0.7, 0.92, RC.tower);
      W.box('panel', 0, h - 0.3, 0, 1.8, 0.8, 0.92, RC.cap);
    });
    if (k % 2 === 0) sconce(W, e, t + 2.6, 3.1);
    if (k % 3 === 1) serviceDoor(W, e, t + 3.5);
  }
}

// ── the cafeteria's quad side ──
// From Ethan's photos IMG_2362–2371: under the covered walkway a one-storey front of
// dark-framed storefront (glass over a solid lower panel, a transom row, glass
// doors) in groups between cream piers; the tall dining hall set 2.4 m back above
// it with a band of clerestory windows, white panels over glass; the lower wings
// either side plain cream with yellow doors, a notice board and a box fountain.
const CC = { frame: color('#5d6166'), caf: color('#868a8e'), panel: color('#ebe7dc'), pier: color('#ece3cc'), white: color('#f4f3ee') };
const southWall = (x0, x1, z) => rWall(x0, z, x1, z, 0, 1);        // t = x - x0

// A grey steel leaf with two panes, one over the other, between broad rails, and a black pull on a steel plate
// (IMG_2364, IMG_2368). hand: the side its pull is on.
function paneLeaf(W, a, b, h, hand) { leaf(W, a, b, h, -hand, (W) => paneDraw(W, a, b, h, hand)); }
function paneDraw(W, a, b, h, hand) {
  for (const [p, q] of [[0.34, 0.98], [1.3, h - 0.17]]) { glassIn(W, a + 0.13, b - 0.13, p, q, DARK, 0.045); rim(W, a + 0.11, b - 0.11, p - 0.02, q + 0.02, 0.025, CC.caf, 0.098, 0.08); }
  for (const x of [a + 0.065, b - 0.065]) bar(W, x, h / 2, 0.13, h, CC.caf, 0.085);
  for (const [p, q] of [[0.01, 0.34], [0.98, 1.3], [h - 0.17, h]]) bar(W, (a + b) / 2, (p + q) / 2, b - a - 0.26, q - p, CC.caf, 0.085);
  const x = hand > 0 ? b - 0.075 : a + 0.075;
  W.box('steel', x, 1.14, 0.09, 0.07, 0.3, 0.012, RC.steel);
  W.box('coat', x - hand * 0.035, 1.14, 0.125, 0.07, 0.24, 0.05, RC.shaft);
}
// A run of storefront along a south-facing wall from x0 to x1. parts: 'p' a window bay (a white knee panel and three
// panes up), 'd' a pair of doors, 's' a single door, 'S' a wide one, each door with a pane over it; they stretch to fit.
// twin: the dining hall's, every bay the same width, with a pair of steel fins between bays running up to the soffit
// (IMG_2363, IMG_2364). The snack bar's has plain bars (IMG_2368).
function storefront(W, z, x0, x1, parts, top = 3.1, twin = false) {
  const want = twin ? { p: 1, d: 1, s: 1, S: 1 } : { p: 1.35, d: 1.9, s: 1.0, S: 2.0 };
  const k = (x1 - x0) / [...parts].reduce((a, c) => a + want[c], 0), knee = 0.86, rows = (top - knee) / 3, m = twin ? 0.1 : 0.035;
  onWall(W, southWall(x0, x1, z), 0, 0, 0.02, () => {
    let t = 0;
    const post = (x) => { if (twin) fins(W, x, 0, 3.5); else bar(W, x, top / 2, 0.07, top, CC.caf, 0.13); };
    [...parts].forEach((c, i) => {
      const w = want[c] * k, a = t + m, b = t + w - m, mid = (a + b) / 2;
      if (c === 'p') {
        W.box('panel', mid, (0.1 + knee) / 2, 0.025, b - a, knee - 0.1, 0.05, CC.panel, 0, BACK);
        cells(W, a, b, knee, top, 1, 3, 'glass', CC.caf);
        bar(W, mid, 0.05, b - a, 0.1, CC.caf, 0.1); bar(W, mid, knee, b - a, 0.07, CC.caf, 0.11);
      } else {
        const h = 2.3;
        if (c === 'd') { paneLeaf(W, a + 0.03, mid - 0.004, h, 1); paneLeaf(W, mid + 0.004, b - 0.03, h, -1); }
        else paneLeaf(W, a + 0.03, b - 0.03, h, i ? -1 : 1);
        glassIn(W, a, b, h + 0.05, top);
        bar(W, mid, h + 0.035, b - a, 0.07, CC.caf, 0.12);
      }
      bar(W, mid, top - 0.03, b - a, 0.06, CC.caf, 0.11);
      post(t); t += w;
    });
    post(t);
  });
}
// The hall's mullions: two steel fins with a dark slot between them, standing well out of the glass.
function fins(W, x, y0, y1) {
  for (const d of [-0.07, 0.07]) bar(W, x + d, (y0 + y1) / 2, 0.06, y1 - y0, CC.caf, 0.19);
  bar(W, x, (y0 + y1) / 2, 0.08, y1 - y0, RC.dark, 0.1);
}
// Small room signs beside doors, [x, y, z, lines], lettered by landmarks.js.
export const ROOM_SIGNS = [];
const cafPier = (W, z, x0, x1, top) => W.slab('plaster', x0, z, x1, z + 0.14, 0, top, CC.pier);

// ── B's entry block (layout.js B-entry) ──
// From Ethan and his photos IMG_2372, IMG_2374, IMG_2387, IMG_2390, IMG_2392 and IMG_2394:
//  · Cream precast with horizontal reveals, as tall as the rest of B.
//  · East face, toward the V roof: framed by a pier at each end and a band across the top, all
//    0.5 m proud. Inside the frame, from the south: two narrow windows stacked by the south pier
//    (IMG_2390), a lamp, a small BUILDING B sign and a vent; then the entrance set back full
//    height (glass double doors and a side light under a transom, a big grid window above) up
//    to the north pier, which carries a camera, with an accessibility push-button post at its foot.
//  · North face: a narrow strip of windows by the corner, a grid window upstairs and dark glass
//    below (IMG_2394).
//  · Quad (south) face: nearly blank. A narrow window high by B (a window, not a vent: Ethan), a
//    lamp, a small vent, a conduit along it, and a camera on the corner pier.
//  · Where it meets B, B carries a tall louvered air-conditioning shaft (IMG_2372, IMG_2374).
const BE = { x0: -54.7, xf: -47.7, xe: -48.2, xr: -48.8, zN: -35.8, zS: -26.5, pS: -27.3, pN: -35.0, rS: -32.2, h: 9.6, band: 8.4 };
function bEntry(W) {
  const rev = color('#9c927c'), frame = CC.frame, steelC = color('#b8bcc0'), wall = WALL.bentry;
  const S = rWall(BE.x0, BE.zS, BE.xf, BE.zS, 0, 1);               // t = x - x0
  const N = rWall(BE.xf, BE.zN, BE.x0, BE.zN, 0, -1);              // t = xf - x
  const E = rWall(BE.xe, BE.pS, BE.xe, BE.rS, 1, 0);               // inside the frame, south of the entrance: t = pS - z
  const Rw = rWall(BE.xr, BE.rS, BE.xr, BE.pN, 1, 0);              // the entrance's back: t = rS - z
  const PS = rWall(BE.xf, BE.zS, BE.xf, BE.pS, 1, 0), PN = rWall(BE.xf, BE.pN, BE.xf, BE.zN, 1, 0);   // the piers' faces
  // the joints (IMG_2374): close together at each floor's windows, a taller band between
  const ys = [0.9, 1.75, 2.6, 3.4, 4.85, 5.6, 6.35, 7.1, 7.9], lay = (e, a, b, top, ts = []) => courses(W, e, a, b, 0, top, { ys, ts, col: wall, groove: rev });
  lay(S, 0, S.len + G, BE.h, [-52.9 - BE.x0, -49.8 - BE.x0]); lay(N, -G, N.len, BE.h, [N.len - 1.9]);
  lay(PS, 0, PS.len, BE.band); lay(PN, 0, PN.len, BE.band); lay(E, 0, E.len, BE.band);
  // the frame's top band, across the face and over the entrance
  W.box('panel', (BE.xr + BE.xf) / 2, (BE.band + BE.h) / 2, (BE.pS + BE.pN) / 2, BE.xf - BE.xr, BE.h - BE.band, BE.pS - BE.pN, wall);
  courses(W, rWall(BE.xf, BE.zS, BE.xf, BE.zN, 1, 0), 0, BE.zS - BE.zN, BE.band, BE.h, { col: wall });
  // two narrow windows stacked by the south pier, below and above the V roof (IMG_2390)
  for (const [y, h] of [[2.5, 2.0], [6.3, 2.4]]) windowAt(W, E, 0.35, y, 0.42, h);
  // lamp, sign and vent
  sconce(W, E, BE.pS - -30.4, 2.7);
  onWall(W, E, BE.pS - -31.1, 1.7, 0.02 + G, () => W.box('flat', 0, 0, 0, 0.34, 0.12, 0.02, color('#f4f4f2')));
  onWall(W, E, BE.pS - -29.6, 3.7, G, () => slats(W, 0, 0, 0.22, 0.22, { pitch: 0.055, col: C.white, frame: C.white, out: 0.05 }));
  // the entrance: glass double doors, a side light to the north, a transom, a big grid window above
  doorAt(W, Rw, 1.0, 1.8, 2.3, null, { glass: true, frameCol: frame });
  onWall(W, Rw, 2.3, 1.2, 0.03, () => {
    glassIn(W, -0.29, 0.29, -1.1, 1.1, LIT); rim(W, -0.33, 0.33, -1.15, 1.15, 0.065, frame);
  });
  onWall(W, Rw, 1.35, 2.72, 0.03, () => {
    cells(W, -1.27, 1.27, -0.28, 0.28, 3, 1, 'glass', frame, LIT); rim(W, -1.3, 1.3, -0.31, 0.31, 0.065, frame);
  });
  gridWindow(W, Rw, 1.4, 6.4, 2.5, 3.5, [1 / 3, 1 / 3, 1 / 3], 3);
  // cameras on the corner piers, and the push-button post at the north pier's foot
  const cam = (x, y, z) => { W.box('flat', x, y + 0.12, z, 0.16, 0.2, 0.16, color('#f2f2f0')); W.blob('flat', x, y, z, 0.1, 0.08, 0.1, color('#e6e7e8')); };
  cam(BE.xf + 0.12, 4.4, BE.zS + 0.12);
  cam(BE.xf + 0.12, 4.6, BE.pN - 0.15);
  W.box('flat', BE.xf + 0.35, 0.55, BE.pN + 0.25, 0.12, 1.1, 0.1, steelC);
  // north face, toward the office: the window by the corner — a grid window upstairs, three panes
  // across, dark glass below; wider than first drawn (Ethan, IMG_2394)
  gridWindow(W, N, 2.0, 6.5, 2.6, 3.4, [1 / 3, 1 / 3, 1 / 3], 4);
  windowAt(W, N, 2.0, 2.0, 2.6, 2.2);
  // quad face: a narrow window high by B, a lamp, a small vent, a conduit
  windowAt(W, S, -53.3 - BE.x0, 7.4, 0.5, 1.5);
  sconce(W, S, -50.9 - BE.x0, 4.6);
  onWall(W, S, -53.4 - BE.x0, 3.0, G, () => slats(W, 0, 0, 0.32, 0.26, { pitch: 0.065, col: C.white, frame: C.white, out: 0.05 }));
  for (const y of [3.75, 3.62]) {                               // two conduits, on their clips (IMG_2374)
    W.rod('steel', [BE.x0 + 0.7, y, BE.zS + G + 0.04], [BE.xf - 0.1, y, BE.zS + G + 0.04], 0.035, color('#cfd1d3'));
    for (let x = BE.x0 + 1.2; x < BE.xf - 0.2; x += 1.5) W.box('steel', x, y, BE.zS + G + 0.03, 0.03, 0.07, 0.06, color('#b9bcbf'));
  }
  // B's louvered air-conditioning shaft in the corner where the block meets it (IMG_2372, IMG_2374)
  const sx0 = BE.x0, sx1 = BE.x0 + 0.7, sz0 = BE.zS, sz1 = BE.zS + 1.5;
  W.slab('panel', sx0, sz0, sx1, sz1, 0, BE.h, WALL.b);
  const SH = rWall(sx1, sz1, sx1, sz0, 1, 0), SF = rWall(sx0, sz1, sx1, sz1, 0, 1);
  for (const e of [SH, SF]) for (const [y, h] of [[2.3, 2.8], [6.7, 3.0]]) {
    onWall(W, e, e.len / 2, y, 0, () => slats(W, 0, 0, e.len - 0.34, h, { frame: color('#6b6f74') }));
  }
}

// B's air-conditioning shaft on its courtyard wall, behind the courtyard bed (Ethan: this is the
// "wind pipe" to build like R's grey AC blocks): a grey tower standing out from B with a cream cap,
// fine grey lines round it, and a framed louver panel on each floor. B's kit leaves its stretch bare.
const BCA = { z: -46.3, w: 2.2, d: 1.1 };
function bCourtAC(W) {
  const x0 = -54.7, x1 = x0 + BCA.d, z0 = BCA.z - BCA.w / 2, z1 = BCA.z + BCA.w / 2, h = 9.6;
  W.slab('panel', x0, z0 + G, x1 - G, z1 - G, 0, h + 0.08, RC.tower);
  addBox(x0, z0, x1, z1);
  const F = rWall(x1, z1, x1, z0, 1, 0), S1 = rWall(x0, z1, x1, z1, 0, 1), S0 = rWall(x1, z0, x0, z0, 0, -1);
  for (const [e, a, b] of [[F, 0, F.len], [S1, 0, S1.len - G], [S0, G, S0.len]]) {
    courses(W, e, a, b, 0, h - 0.7, { off: 0, ys: [3.65, 5.35, 8.05], col: RC.tower, groove: RC.towerGroove });
    courses(W, e, a, b, h - 0.7, h + 0.08, { off: 0 });
  }
  for (const y of [2.3, 6.7]) onWall(W, F, F.len / 2, y, 0, () => slats(W, 0, 0, F.len - 0.55, 2.45, { col: color('#a4a8ac') }));
}

// B's quad (east) face from the entry block south to the library's block (IMG_2376–2386). Two
// storeys between tall tan piers, each pier with a grey louver on each floor, a triangle lamp and
// fine reveals; between two piers, two or three bays split by slim cream columns, each bay a grid
// of panes, glass over white panels, on both floors. The glass double doors (IMG_2377) take the
// middle bay south of the entry block's bed, a single door the bay after; the navy CAREER &
// COLLEGE RESOURCE CENTER awning (IMG_2379; its lettering is in landmarks.js) is at the south end,
// over the two bays next to the library's block, where it always was (Ethan).
const BQ = { x: -54.7, z0: -26.5, z1: 24.6, piers: [-21.1, -11.7, -2.3, 7.1, 16.5, 23.6], pw: 2.0, doors: 2.4, side: 5.25, ccrc: [17.5, 22.6] };   // doors: the middle of the face, facing the quad's middle (Ethan)
function bQuad(W, h) {
  const e = rWall(BQ.x, BQ.z1, BQ.x, BQ.z0, 1, 0), tz = (z) => BQ.z1 - z;
  const rev = color('#9b8b68'), lvF = color('#7c8186'), lvS = color('#a3a8ad');
  // the piers
  for (const p of BQ.piers) {
    // its louvers sit toward its south side, with close joints up the strip beside them (IMG_2377, IMG_2382)
    const t = tz(p), top = h + 0.75, hw = BQ.pw / 2, sv = t + 0.5, ys = [0.72, 1.62, 2.52, 3.5, 5.5, 6.2, 6.9, 7.6, 8.3], wide = [3.5, 5.5, 8.3];
    onWall(W, e, t, 0, 0, () => {
      W.box('panel', 0, top / 2, (0.5 - G) / 2, BQ.pw - 2 * G, top, 0.5 - G, C.tan);
      W.box('flat', 0, top + 0.03, 0.26, BQ.pw + 0.06, 0.06, 0.56, C.fin);
      for (const y of [2.1, 6.9]) W.with(0, 0, 0.5, 0, () => slats(W, -0.22, y, 1.26, 2.55, { frame: lvF, col: lvS }));
    });
    const lay = (f, a, b, l, ts = []) => courses(W, f, a, b, 0, top, { off: 0, ys: l, ts, col: C.tan, groove: rev });
    const face = rWall(BQ.x + 0.5, BQ.z1, BQ.x + 0.5, BQ.z0, 1, 0);
    lay(face, t - hw, sv - GW, wide); lay(face, sv + GW, t + hw, ys);
    onWall(W, face, sv, 0, -G, () => W.quad('line', [-GW, 0, 0.0015], [GW, 0, 0.0015], [GW, top, 0.0015], [-GW, top, 0.0015], rev));
    lay(rWall(BQ.x, p + hw, BQ.x + 0.5, p + hw, 0, 1), 0, 0.5 - G, ys); lay(rWall(BQ.x, p - hw, BQ.x + 0.5, p - hw, 0, -1), G, 0.5, ys);
    sconce(W, e, t - 0.22, 4.3, 0.5);
    addBox(BQ.x, p - BQ.pw / 2, BQ.x + 0.5, p + BQ.pw / 2);
  }
  // camera at the top of the southern pier (IMG_2382)
  onWall(W, e, tz(BQ.piers[BQ.piers.length - 1]) + 0.75, 5.6, 0.5, () => { W.box('flat', 0, 0.12, 0.08, 0.16, 0.2, 0.16, color('#f2f2f0')); W.blob('flat', 0, 0, 0.12, 0.1, 0.08, 0.1, color('#e6e7e8')); });
  // the bays between them
  const cuts = [BQ.z0, ...BQ.piers.flatMap((p) => [p - BQ.pw / 2, p + BQ.pw / 2]), BQ.z1];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = cuts[i], g = cuts[i + 1] - a;
    if (g < 1.5) continue;
    const n = g > 6.5 ? 3 : g > 3.8 ? 2 : 1;
    // the beam across the top, from pier to pier; the slim columns stop under it (IMG_2374, IMG_2382)
    onWall(W, e, tz(a + g / 2), 0, 0, () => {
      W.box('panel', 0, (8.75 + h) / 2, 0.16, g, h - 8.75, 0.32, C.cream, 0, BACK);
      W.box('flat', 0, h + 0.04, 0.16, g, 0.08, 0.38, C.fin);
    });
    courses(W, rWall(BQ.x + 0.32, BQ.z1, BQ.x + 0.32, BQ.z0, 1, 0), tz(a + g), tz(a), 8.75, h, { ts: every(tz(a + g), tz(a), 2.45), col: C.cream });
    // the entrance's bay is the wide one: two pairs of doors side by side (IMG_2377)
    const ws = n === 3 && BQ.doors > a && BQ.doors < a + g ? [(g - 4.0) / 2, 3.2, (g - 4.0) / 2] : Array(n).fill((g - 0.4 * (n - 1)) / n);
    let z0 = a;
    for (let k = 0; k < n; k++) {
      const w = ws[k], c = z0 + w / 2;
      if (k < n - 1) onWall(W, e, tz(z0 + w + 0.2), 0, 0, () => W.box('panel', 0, 8.75 / 2, 0.12, 0.4, 8.75, 0.24, CC.white));
      const skip = z0 < -24.9;                                   // behind the entry block's AC shaft
      z0 += w + 0.4;
      if (skip) continue;
      // each window's glass column runs down the side toward the bay's pier (the middle bay: south)
      const side = k === 0 && n > 1 ? 1 : -1, near = (z) => Math.abs(c - z) < 0.3;
      // white panels between the floors, with an upright joint; cream over the upper windows
      const two = w > 1.6 ? 2 : 1, by = near(BQ.side) ? 6.85 : 4.68;
      onWall(W, e, tz(c), 0, 0, () => {
        for (let q = 0; q < two; q++) {
          const x = -w / 2 + ((q + 0.5) * w) / two, pw = w / two - 0.02;
          W.box('panel', x, (3.44 + by) / 2, 0.025, pw, by - 3.44, 0.05, near(BQ.side) ? C.cream : CC.white, 0, BACK);
          W.box('panel', x, (8.04 + 8.75) / 2, 0.025, pw, 0.71, 0.05, C.cream, 0, BACK);
        }
      });
      if (near(BQ.doors)) {
        for (const d of [-0.8, 0.8]) doorAt(W, e, tz(c) + d, 1.55, 2.4, null, { glass: true, frameCol: C.frame });
        onWall(W, e, tz(c), 2.9, 0.03, () => {                 // a transom of four panes over them
          cells(W, -1.57, 1.57, -0.32, 0.32, 4, 1, 'glass', C.frame, LIT); rim(W, -1.6, 1.6, -0.35, 0.35, 0.065, C.frame);
        });
        lWin(W, e, tz(c), 4.75, 7.95, w - 0.3, -1);
      } else if (near(BQ.side)) {
        // one frame across the bay (IMG_2377): a strip of glass along its top, and under it white
        // panels beside a single glass door at the entrance's side; a ribbon of glass high upstairs
        const bw = w - 0.3, dx = bw / 2 - 0.5;
        onWall(W, e, tz(c), 0, 0.03, () => {
          cells(W, -bw / 2, bw / 2, 2.6, 3.36, 3, 1, 'sash', C.frame);
          cells(W, -bw / 2, dx - 0.5, 0.22, 2.6, 1, 3, 'white', C.frame);
          bar(W, 0, 2.6, bw, 0.065, C.frame, 0.12);
          rim(W, -bw / 2 - 0.04, bw / 2 + 0.04, 0.16, 3.4, 0.07, C.frame, 0.12);
        });
        doorAt(W, e, tz(c) + dx, 0.9, 2.45, null, { glass: true, frameCol: C.frame, single: true });
        panelWin(W, e, tz(c), 6.95, 7.95, w - 0.3, 4);
      } else {
        lWin(W, e, tz(c), 4.75, 7.95, w - 0.3, side);
        lWin(W, e, tz(c), 0.25, 3.35, w - 0.3, side);
      }
    }
  }
  // by the side door: a fire bell and a white standpipe (IMG_2377)
  onWall(W, e, tz(BQ.side) - 0.6, 3.9, 0.02, () => W.box('flat', 0, 0, 0, 0.18, 0.18, 0.06, color('#c8352e')));
  W.cyl('flat', BQ.x + 0.25, 0, BQ.side + 0.55, 0.06, 0.06, 0.85, 8, color('#eef0f0'));
  W.rod('flat', [BQ.x + 0.25, 0.75, BQ.side + 0.55], [BQ.x + 0.02, 0.75, BQ.side + 0.55], 0.05, color('#eef0f0'));
  // the CAREER & COLLEGE RESOURCE CENTER awning: a flat grey roof, a navy fascia (lettering: landmarks.js)
  const [ca, cb] = BQ.ccrc;
  onWall(W, e, tz((ca + cb) / 2), 3.45, 0, () => {
    W.box('flat', 0, 0, 0.75, cb - ca + 0.3, 0.12, 1.5, color('#8a8f94'));
    W.box('flat', 0, 0.02, 1.5, cb - ca + 0.3, 0.46, 0.06, color('#1f2f5c'));
  });
}
// B's classroom window (IMG_2377, IMG_2382, IMG_2386): a row of clear panes across the top, a narrow
// glass column down one side (side -1 toward smaller t, +1 toward larger), white panels in the rest.
function lWin(W, e, t, y0, y1, w, side) {
  const h = y1 - y0, th = h * 0.27, cw = Math.max(0.42, w * 0.22), L = -w / 2, split = h / 2 - th;
  onWall(W, e, t, (y0 + y1) / 2, 0.03, () => {
    const [ca, cb] = side < 0 ? [L, L + cw] : [-L - cw, -L], [pa, pb] = side < 0 ? [L + cw, -L] : [L, -L - cw];
    cells(W, L, -L, split, h / 2, w > 1.8 ? 3 : 2, 1, 'sash', C.frame);
    cells(W, ca, cb, -h / 2, split, 1, 3, 'glass', C.frame);
    cells(W, pa, pb, -h / 2, split, 1, 3, 'white', C.frame);
    bar(W, side < 0 ? cb : ca, (split - h / 2) / 2, 0.06, h - th, C.frame, 0.115);
    bar(W, 0, split, w, 0.065, C.frame, 0.12);
    rim(W, L - 0.04, -L + 0.04, -h / 2 - 0.04, h / 2 + 0.04, 0.07, C.frame, 0.125);
  });
}
// A ribbon of opening panes on B's quad face.
function panelWin(W, e, t, y0, y1, w, cols) {
  onWall(W, e, t, (y0 + y1) / 2, 0.03, () => {
    const h = y1 - y0;
    cells(W, -w / 2, w / 2, -h / 2, h / 2, cols, 1, 'sash', C.frame);
    rim(W, -w / 2 - 0.04, w / 2 + 0.04, -h / 2 - 0.04, h / 2 + 0.04, 0.07, C.frame, 0.12);
  });
}

// The library's entrance at the west end of its quad (north) face, by B (IMG_2376, 2378, 2381,
// 2383): a thick flat concrete canopy off the library's block, on two grey steel posts, "Library"
// on its fascia (landmarks.js); under it WHS glass double doors between side lights, a second pair
// with a transom to the east, and square lights in the soffit. The block itself (IMG_2380): plain,
// a dark door on its north face by the corner, a downpipe there, and on its east face an
// electrical box with conduits into the ground and a white standpipe.
const LC = { x0: -51.4, x1: -42.8, z0: 33.3, z: 37.9, y0: 3.0, y1: 3.8 };   // longer than the satellite's roof: Ethan
const LB = { skin: color('#efe8d8'), leaf: color('#b3b1a9'), post: color('#7d8794'), cope: color('#c3c7ca'), white: color('#eceeed'), galv: color('#a4a8ab'), soffit: color('#e6ddca'), film: color('#d9dedb'), dark: color('#4a4c48') };
function libFront(W) {
  DEEP = true;
  const { x0, x1, z0, z, y0, y1 } = LC, sy = 3.44, roof = 3.76;
  // ── the canopy: a deep beam across the front, a thin edge at the open east end with a leg down at the wall, and a
  // ceiling set up between them; a metal edge on top in lengths, with covers over the joints (IMG_2381, IMG_2383)
  W.slab('plaster', x0, z0 + 0.3, x1 - 0.28, z, sy, roof, LB.soffit);
  W.slab('plaster', x0, z0, x1, z0 + 0.3, y0, y1, LB.skin);
  W.slab('plaster', x1 - 0.28, z0 + 0.3, x1, z, sy + 0.02, y1, LB.skin);
  W.slab('plaster', x1 - 0.28, z - 0.62, x1, z, y0, sy + 0.02, LB.skin);
  // the corner's leg, cut at a slant on its inner side
  const cz = z0 + 0.3, cx = x1 - 0.28;
  W.quad('plaster', [x1, y0, cz], [x1, y0 + 0.12, cz + 0.34], [x1, sy + 0.02, cz + 0.34], [x1, sy + 0.02, cz], LB.skin);
  W.quad('plaster', [cx, y0 + 0.12, cz + 0.34], [cx, y0, cz], [cx, sy + 0.02, cz], [cx, sy + 0.02, cz + 0.34], LB.skin);
  W.quad('plaster', [cx, y0, cz], [cx, y0 + 0.12, cz + 0.34], [x1, y0 + 0.12, cz + 0.34], [x1, y0, cz], LB.skin);
  W.quad('plaster', [x1, y0 + 0.12, cz + 0.34], [cx, y0 + 0.12, cz + 0.34], [cx, sy + 0.02, cz + 0.34], [x1, sy + 0.02, cz + 0.34], LB.skin);
  W.slab('coat', x0, z0 - 0.03, x1 + 0.03, z0 + 0.16, y1 - 0.07, y1 + 0.03, LB.cope); W.slab('coat', x1 - 0.14, z0 + 0.16, x1 + 0.03, z, y1 - 0.07, y1 + 0.03, LB.cope);
  for (let x = x0 + 1.9; x < x1 - 0.5; x += 2.4) W.slab('coat', x - 0.05, z0 - 0.036, x + 0.05, z0 + 0.164, y1 - 0.074, y1 + 0.036, LB.cope);
  W.slab('coat', x1 - 0.144, z0 + 2.3, x1 + 0.036, z0 + 2.4, y1 - 0.074, y1 + 0.036, LB.cope);
  // under it: two boxed lights on plates, one small round one, and a long perforated vent beside the beam
  for (const gx of [-49.4, -44.0]) {
    W.slab('coat', gx - 0.3, 35.3, gx + 0.3, 35.9, sy - 0.02, sy, LB.skin); W.slab('coat', gx - 0.19, 35.41, gx + 0.19, 35.79, sy - 0.05, sy - 0.02, color('#8b8678'));
    W.slab('glow', gx - 0.17, 35.43, gx + 0.17, 35.77, sy - 0.14, sy - 0.05, color('#ffe6bd'));
  }
  W.cyl('flat', -46.6, sy - 0.05, 35.4, 0.12, 0.14, 0.05, 20, LB.white, { bottom: true }); W.cyl('glow', -46.6, sy - 0.062, 35.4, 0.085, 0.085, 0.012, 16, color('#ffe6bd'), { bottom: true });
  for (const gx of [-49.4, -46.4, -44.0]) LIGHTS.push([gx, 35.6, sy - 0.2, 4]);
  const va = x0 + 0.5, vb = x1 - 0.7, vz = z0 + 0.95;
  W.slab('flat', va, vz - 0.1, vb, vz + 0.1, sy - 0.006, sy, color('#cfc7b4'));
  for (const q of [-0.115, 0.115]) W.slab('coat', va, vz + q - 0.014, vb, vz + q + 0.014, sy - 0.016, sy, LB.soffit);
  for (let x = va + 0.05; x < vb; x += 0.075) W.quad('line', [x, sy - 0.008, vz - 0.075], [x + 0.022, sy - 0.008, vz - 0.075], [x + 0.022, sy - 0.008, vz + 0.075], [x, sy - 0.008, vz + 0.075], color('#8d8674'));
  // ── three H-shaped steel posts on plates; the middle one carries the roof's drainpipe down to its cover in the paving
  for (const px of [-50.3, -46.8, -43.3]) {
    const pz = z0 + 0.25;
    for (const q of [-0.1, 0.1]) W.slab('coat', px - 0.1, pz + q - 0.012, px + 0.1, pz + q + 0.012, 0, y0, LB.post);
    W.slab('coat', px - 0.011, pz - 0.09, px + 0.011, pz + 0.09, 0, y0, LB.post);
    W.slab('coat', px - 0.13, pz - 0.14, px + 0.13, pz + 0.14, 0, 0.065, LB.post); W.slab('coat', px - 0.14, pz - 0.14, px + 0.14, pz + 0.14, y0 - 0.025, y0, LB.post);
    addBox(px - 0.1, pz - 0.1, px + 0.1, pz + 0.1);
  }
  const dx = -46.8 + 0.17, dz = z0 + 0.25;
  tube(W, [[dx + 0.02, sy, dz + 0.62], [dx + 0.02, 3.1, dz + 0.62], [dx + 0.02, 2.92, dz + 0.52], [dx, 2.8, dz + 0.16], [dx, 2.66, dz], [dx, 2.4, dz]], () => 0.042, LB.post, { mat: 'steel', seg: 10, rings: 24 });
  W.cyl('steel', dx, 0, dz, 0.042, 0.042, 2.42, 10, LB.post);
  for (const y of [0.45, 1.5, 2.4]) W.cyl('steel', dx, y, dz, 0.052, 0.052, 0.05, 10, LB.post);
  const lid = (r, y, col) => { const P = [], N = []; for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, b = (i + 1) * Math.PI / 10; P.push([dx + 0.45, y, dz + 0.1], [dx + 0.45 + Math.cos(b) * r, y, dz + 0.1 + Math.sin(b) * r], [dx + 0.45 + Math.cos(a) * r, y, dz + 0.1 + Math.sin(a) * r]); N.push([0, 1, 0], [0, 1, 0], [0, 1, 0]); } W.tris('chip', P, N, null, col); };
  lid(0.19, 0.05, color('#4b4843')); lid(0.172, 0.053, color('#77756f'));

  // ── the library's own doors: wide leaves in pale frames between side lights with blinds, WHS in the film (IMG_2381, 2383)
  const e = rWall(x1, z, x0, z, 0, -1), t = (x) => x1 - x, H = 2.32, hd = 2.4, m0 = t(-49.2), pale = LB.leaf;
  const sign = (w, tt, y, off, kind) => OFFICE_SIGNS.push([w.ax + w.dx * tt + w.nx * off, y, w.az + w.dz * tt + w.nz * off, w.rot, kind]);
  onWall(W, e, m0, 0, 0.02, () => {
    for (const [a, b, posters] of [[-1.93, -0.97, 2], [0.97, 1.8, 1]]) {
      W.box('panel', (a + b) / 2, 0.51, 0.03, b - a, 0.88, 0.06, color('#dcdcd8'), 0, BACK); rim(W, a + 0.03, b - 0.03, 0.08, 0.93, 0.025, CC.caf, 0.075, 0.05);
      glassIn(W, a, b, 0.97, hd, LIT);
      for (let y = 1.98; y < hd - 0.04; y += 0.05) W.box('flat', (a + b) / 2, y, 0.04, b - a - 0.08, 0.018, 0.006, color('#8f979c'));      // blinds
      for (const [p, q] of [[1.42, 1.5], [1.72, 1.86]]) W.quad('flat', [a, p, 0.05], [b, p, 0.05], [b, q, 0.05], [a, q, 0.05], LB.film);
      bar(W, (a + b) / 2, 0.95, b - a, 0.07, CC.caf); rim(W, a - 0.03, b + 0.03, 0, hd + 0.05, 0.07, CC.caf, 0.13);
      const sheet = (x, y, w, h, c) => W.box('flat', x, y, 0.058, w, h, 0.006, color(c));
      if (posters === 2) { sheet(a + 0.24, 1.27, 0.2, 0.29, '#2a2824'); sheet(a + 0.24, 1.3, 0.12, 0.1, '#d9b23c'); sheet(b - 0.26, 1.3, 0.25, 0.38, '#3f79b8'); sheet(b - 0.26, 1.27, 0.17, 0.2, '#e8e6e0'); sheet(a + 0.17, 1.08, 0.18, 0.2, '#f4f4f1'); sheet(a + 0.4, 1.08, 0.18, 0.2, '#f4f4f1'); }
      else sheet(a + 0.22, 1.12, 0.19, 0.25, '#f4f4f1');
    }
    for (const s of [-1, 1]) {
      const a = s < 0 ? -0.93 : 0.005, b = s < 0 ? -0.005 : 0.93;
      leaf(W, a, b, H, s, (W) => {
      glassIn(W, a + 0.15, b - 0.15, 0.3, H - 0.16, DARK, 0.05); rim(W, a + 0.13, b - 0.13, 0.28, H - 0.14, 0.028, pale, 0.105, 0.085);
      for (const x of [a + 0.07, b - 0.07]) bar(W, x, H / 2, 0.14, H, pale, 0.09);
      bar(W, (a + b) / 2, 0.15, b - a - 0.28, 0.28, pale, 0.09); bar(W, (a + b) / 2, H - 0.075, b - a - 0.28, 0.15, pale, 0.09);
      for (const [p, q] of [[1.42, 1.46], [1.76, 1.86]]) W.quad('flat', [a + 0.16, p, 0.056], [b - 0.16, p, 0.056], [b - 0.16, q, 0.056], [a + 0.16, q, 0.056], LB.film);
      for (const y of [0.28, H / 2, H - 0.25]) W.cyl('steel', s < 0 ? a - 0.005 : b + 0.005, y - 0.07, 0.105, 0.015, 0.015, 0.14, 7, LB.galv);     // hinges
      const hx = s < 0 ? b - 0.07 : a + 0.07;
      W.box('steel', hx, 1.03, 0.094, 0.05, 0.2, 0.012, LB.galv); W.box('steel', hx - 0.0, 1.02, 0.125, 0.026, 0.026, 0.06, LB.galv); W.box('steel', hx + s * 0.055, 1.02, 0.152, 0.13, 0.024, 0.022, LB.galv);
      W.box('flat', (a + b) / 2, 1.24, 0.058, 0.19, 0.27, 0.006, color('#f4f4f1'));
      });
    }
    rim(W, -0.97, 0.97, -0.05, hd + 0.05, 0.05, CC.caf, 0.13);
  });
  for (const d of [-0.47, 0.47]) sign(e, m0 + d, 1.6, 0.082, 'whs');
  sign(e, m0 + 1.55, 1.42, 0.085, 'lib');
  // ── the second pair, to the east, and the wider way into B through the block's east face: two pairs side by side under
  // a row of four panes (Ethan; IMG_2381)
  const bd = rWall(x0, z, x0, z0, 1, 0), bm = 2.15;
  const pairs = (w, tt, n, lw, top) => onWall(W, w, tt, 0, 0.02, () => {
    const L = -n * lw, h = 2.28;
    for (let k = 0; k < 2 * n; k++) {
      const a = L + k * lw + 0.012, b = a + lw - 0.024; glassLeaf(W, a, b, h, k % 2 ? -1 : 1, (W) => {
        if (n > 1 && (k === 1 || k === 3)) W.box('flat', (a + b) / 2, 1.42, 0.054, 0.17, 0.24, 0.006, color('#f4f4f1'));
        W.box('coat', (a + b) / 2, h - 0.1, 0.11, 0.3, 0.055, 0.05, LB.post);                                  // the closers
      });
      glassIn(W, a, b, h + 0.09, top, LIT); rim(W, a + 0.012, b - 0.012, h + 0.1, top - 0.02, 0.045, CC.caf, 0.105, 0.03);
    }
    bar(W, 0, h + 0.045, 2 * n * lw, 0.09, CC.caf, 0.14); for (let k = 1; k < n; k++) bar(W, L + 2 * k * lw, top / 2, 0.07, top, CC.caf, 0.145);
    rim(W, L - 0.08, -L + 0.08, -0.05, top + 0.05, 0.08, CC.caf, 0.14);
  });
  pairs(e, t(-45.4), 1, 0.96, 2.98); pairs(bd, bm, 2, 0.84, 2.98);
  onWall(W, bd, bm + 2.05, 1.5, 0.012, () => W.box('coat', 0, 0, 0, 0.26, 0.12, 0.018, color('#9a9d9c')));         // the room plate
  onWall(W, bd, 0.42, 3.2, 0, () => {                                                                       // a camera
    W.box('coat', 0, 0.05, 0.03, 0.1, 0.13, 0.06, LB.white); W.rod('coat', [0, 0.08, 0.05], [0, 0.08, 0.2], 0.035, LB.white);
    W.cyl('coat', 0, -0.02, 0.2, 0.075, 0.06, 0.1, 16, LB.white, { bottom: true }); W.cyl('glass', 0, -0.085, 0.2, 0.03, 0.062, 0.065, 14, DARK, { bottom: true });
  });
  onWall(W, e, 0.3, 1.75, 0.02, () => { W.box('coat', 0, 0, 0.06, 0.09, 0.36, 0.09, LB.white); W.box('steel', 0.09, 0, 0.04, 0.1, 0.05, 0.03, LB.galv); });

  // ── the block (IMG_2380): smooth, a thin ledge all round near the top, a downpipe down its corner
  const X = -51.4, top = 5.75;
  for (const [a, b, c, d] of [[X, 24.6, X + 0.05, z], [-54.7, 24.55, X + 0.05, 24.6]]) { W.slab('flat', a, b, c, d, top, top + 0.045, LB.skin); W.slab('line', a, b + (c - a > 1 ? 0.035 : 0), c - (c - a > 1 ? 0 : 0.035), d, top - 0.018, top, color('#a79f8c')); }
  const bn = rWall(X, 24.6, -54.7, 24.6, 0, -1), bt = (x) => X - x;
  deepDoor(W, bn, bt(-52.2), 0.95, 2.2, color('#363d4a'), { frameCol: color('#4a5260'), plain: true });
  onWall(W, bn, bt(-52.2), 1.78, 0.082, () => W.box('flat', 0, 0, 0, 0.16, 0.05, 0.006, LB.white));
  onWall(W, bn, 0, 2.62, 0, () => { W.box('coat', 1.75, 0, 0.022, 3.0, 0.05, 0.044, LB.skin); W.quad('line', [0.25, -0.05, 0.002], [3.25, -0.05, 0.002], [3.25, -0.024, 0.002], [0.25, -0.024, 0.002], color('#8f8874')); });   // the ledge over the door
  W.cyl('steel', X - 0.12, 0.05, 24.52, 0.052, 0.052, 5.7, 12, LB.white);
  for (const y of [0.5, 1.9, 3.6, 5.1]) { W.cyl('steel', X - 0.12, y, 24.52, 0.064, 0.064, 0.05, 12, LB.white); W.slab('steel', X - 0.21, 24.55, X - 0.03, 24.6, y, y + 0.05, LB.white); }
  // the electrical cabinet on its east face: two doors under a drip, five pipes sweeping down into the ground
  W.slab('coat', X, 28.78, X + 0.24, 29.82, 0.86, 1.98, LB.white); W.slab('coat', X, 28.74, X + 0.28, 29.86, 1.98, 2.01, LB.white);
  for (const [a, b] of [[28.81, 29.29], [29.31, 29.79]]) { W.slab('coat', X + 0.24, a, X + 0.256, b, 0.9, 1.95, LB.white); for (const y of [1.05, 1.42, 1.8]) W.slab('steel', X + 0.24, a < 29 ? a - 0.012 : b, X + 0.262, a < 29 ? a : b + 0.012, y - 0.05, y + 0.05, LB.galv); }
  W.slab('steel', X + 0.256, 29.32, X + 0.285, 29.36, 1.36, 1.5, LB.galv);
  for (let k = 0; k < 5; k++) { const pz = 28.9 + k * 0.17; tube(W, [[X + 0.12, 0.9, pz], [X + 0.12, 0.6, pz], [X + 0.12, 0.32, pz + 0.07], [X + 0.12, 0.05, pz + 0.24]], () => 0.036, LB.white, { mat: 'steel', seg: 8, rings: 10 }); W.cyl('steel', X + 0.12, 0.8, pz, 0.046, 0.046, 0.06, 8, LB.white); }
  // a galvanised riser with its cap and clamp, and a thin water pipe with a tap
  tube(W, [[X + 0.11, 1.0, 27.4], [X + 0.11, 0.5, 27.4], [X + 0.11, 0.25, 27.46], [X + 0.11, 0.0, 27.56]], () => 0.045, LB.galv, { mat: 'steel', seg: 10, rings: 12 });
  W.cyl('steel', X + 0.11, 0.92, 27.4, 0.072, 0.072, 0.16, 12, LB.galv); W.cyl('steel', X + 0.11, 1.08, 27.4, 0.06, 0.045, 0.03, 12, LB.galv); W.slab('steel', X, 27.28, X + 0.17, 27.52, 0.6, 0.63, LB.galv);
  W.rod('steel', [X + 0.07, 0.03, 26.35], [X + 0.07, 0.6, 26.35], 0.03, LB.white); W.rod('steel', [X + 0.07, 0.6, 26.35], [X + 0.18, 0.6, 26.35], 0.036, LB.galv); W.cyl('steel', X + 0.13, 0.63, 26.35, 0.035, 0.035, 0.02, 8, LB.galv);
  // two small boxes and their wire high by the corner
  for (const [y, w] of [[4.9, 0.26], [4.5, 0.22]]) { W.slab('coat', X, 25.2 - w / 2, X + 0.13, 25.2 + w / 2, y, y + 0.24, LB.skin); }
  tube(W, [[X + 0.05, 5.1, 25.07], [X + 0.05, 4.85, 24.85], [X + 0.03, 4.95, 24.6], [X - 0.08, 5.6, 24.56]], () => 0.012, LB.dark, { mat: 'coat', seg: 5, rings: 12 });
  // the grey cabinet on its slab in the corner with B
  W.slab('conc', -54.62, 23.5, -53.6, 24.5, 0, 0.09, color('#c3bfb6')); W.slab('coat', -54.5, 23.62, -53.74, 24.38, 0.09, 1.12, color('#6f7680')); W.slab('coat', -54.54, 23.56, -53.68, 24.42, 1.12, 1.17, color('#7a818b'));
  W.slab('coat', -53.74, 23.68, -53.725, 24.32, 0.16, 1.05, color('#777e88')); W.slab('steel', -53.725, 23.74, -53.7, 23.78, 0.62, 0.78, LB.galv); W.slab('flat', -53.725, 23.95, -53.72, 24.15, 0.92, 0.97, LB.white);
  addBox(-54.6, 23.56, -53.68, 24.45, 1.17);
  DEEP = false;
}

// The front office's courtyard (south) side, behind its covered walk (IMG_2392, 2395, 2396, 2397):
// cream wall with two yellow doors, a fire bell over an electrical box, a bottle-filler fountain,
// and at the east end the WHS glass entrance with its frosted storefront. The half toward the flag
// is set 1.6 m back (Ethan). B's glass doors close the walk's west end.
// The front office's glass (IMG_2396, 2400, 2404), on both its fronts. parts, from the left as you face it: 'f' a bay (a
// white knee panel, frosted glass with clear stripes through it, a clear pane in its own frame at the top), 'w' the same
// with the WHS lettering, 'd' a glass door with its pull on the left, 'D' a pair of doors, '|' a cream pier.
// OFFICE_SIGNS: where landmarks.js letters them, [x, y, z, rotY, kind].
export const OFFICE_SIGNS = [];
const FROST = color('#d3dad7'), FROST_S = color('#cbd1c8');
function glassLeaf(W, a, b, h, hand, more) { leaf(W, a, b, h, -hand, (W) => { glassDraw(W, a, b, h, hand); more?.(W); }); }      // (more: what's fixed to it)
function glassDraw(W, a, b, h, hand) {
  glassIn(W, a + 0.08, b - 0.08, 0.2, h - 0.08, DARK, 0.045);
  for (const x of [a + 0.045, b - 0.045]) bar(W, x, h / 2, 0.09, h, CC.caf, 0.09);
  bar(W, (a + b) / 2, 0.12, b - a - 0.18, 0.22, CC.caf, 0.09); bar(W, (a + b) / 2, h - 0.05, b - a - 0.18, 0.1, CC.caf, 0.09);
  const x = hand > 0 ? b - 0.05 : a + 0.05;
  W.box('steel', x, 1.08, 0.096, 0.055, 0.3, 0.012, RC.steel); W.box('coat', x - hand * 0.02, 1.1, 0.14, 0.05, 0.22, 0.05, RC.shaft);
}
export function frostFront(W, e, parts, { top = 3.1, knee = 1.0, kneeCol = CC.white, frost = FROST, want = { f: 1.2, w: 1.2, d: 1.0, D: 1.9, '|': 0.3 } } = {}) {
  const k = e.len / [...parts].reduce((q, c) => q + want[c], 0), hd = 2.36;
  const at = (t, y, off, kind) => OFFICE_SIGNS.push([e.ax + e.dx * t + e.nx * off, y, e.az + e.dz * t + e.nz * off, e.rot, kind]);
  onWall(W, e, 0, 0, 0.02, () => {
    let t = 0;
    [...parts].forEach((c, i) => {
      const w = want[c] * k, a = t + 0.035, b = t + w - 0.035, m = (a + b) / 2;
      if (c === '|') { W.box('plaster', m, 1.66, 0.1, w, 3.32, 0.24, WALL.admin); t += w; return; }
      // the row at the top: every pane in a heavier frame of its own
      glassIn(W, a, b, hd + 0.06, top); rim(W, a + 0.01, b - 0.01, hd + 0.07, top - 0.03, 0.06, CC.caf, 0.12, 0.03);
      const film = (x) => (W) => { for (const y of [1.73, 1.33]) W.box('panel', x, y, 0.062, (b - a) / 2 - 0.22, 0.09, 0.03, frost, 0, BACK); };
      if (c === 'd') glassLeaf(W, a + 0.02, b - 0.02, hd, -1);
      else if (c === 'D') { glassLeaf(W, a + 0.02, m - 0.004, hd, 1, film((a + m) / 2)); glassLeaf(W, m + 0.004, b - 0.02, hd, -1, film((m + b) / 2)); bar(W, m, (hd + top) / 2, 0.06, top - hd, CC.caf, 0.12); }
      else {
        W.box('panel', m, (0.07 + knee) / 2, 0.02, b - a, knee - 0.07, 0.04, kneeCol, 0, BACK);
        glassIn(W, a, b, knee, hd);
        // the film on the glass: a strip, a clear line, a broad band, a clear line, a strip
        for (const [p, q] of c === 'w' ? [[knee, knee + 0.26], [hd - 0.3, hd]] : [[knee, knee + 0.25], [knee + 0.34, hd - 0.27], [hd - 0.18, hd]]) W.box('panel', m, (p + q) / 2, 0.052, b - a, q - p, 0.03, frost, 0, BACK);
        bar(W, m, knee, b - a, 0.06, CC.caf, 0.11); bar(W, m, 0.035, b - a, 0.07, CC.caf, 0.1);
        if (c === 'w') at(m, 1.72, 0.075, 'whs');
      }
      if (c === 'D') for (const x of [(a + m) / 2, (m + b) / 2]) at(x, 1.53, 0.085, 'whs');
      if (c === 'd' && parts[i + 1] === 'w') at(m, 1.98, 0.085, 'public');
      bar(W, m, hd + 0.03, b - a, 0.07, CC.caf, 0.12); bar(W, m, top - 0.015, b - a, 0.05, CC.caf, 0.12);
      for (const x of [t, t + w]) bar(W, x, top / 2, 0.07, top, CC.caf, 0.13);
      t += w;
    });
  });
}

function adminSouth(W, b) {
  const x0 = -54.7, st = COURT.step;
  const e = southWall(x0, st.x, -57.4), t = (x) => x - x0;               // the wider west half
  const e2 = southWall(st.x, -30.2, st.z), t2 = (x) => x - st.x;          // the set-back east half
  DEEP = true;
  for (const x of COURT.yellowDoors) {
    doorAt(W, e, t(x), 1.0, 2.2, color('#d9b264'), { frameCol: color('#7d7363') });
    onWall(W, e, t(x) - 0.85, 1.55, 0.02, () => W.box('flat', 0, 0, 0.008, 0.2, 0.14, 0.016, color('#8b8478')));       // its room plate, blank: not legible in the photo
  }
  // a grey electrical box with its door, latch and conduit, a small one under it, and the fire alarm (IMG_2397)
  onWall(W, e, t(COURT.box), 1.4, 0.02, () => {
    const g = color('#b0b5b6');
    W.box('coat', 0, 0, 0.09, 0.42, 0.56, 0.18, g, 0, BACK); W.box('coat', 0, -0.01, 0.187, 0.37, 0.5, 0.014, color('#bcc0c1'));
    W.box('steel', 0.13, 0.02, 0.21, 0.05, 0.1, 0.035, RC.galv); W.box('coat', 0, 0.29, 0.11, 0.46, 0.025, 0.24, g);
    W.box('steel', -0.05, -0.62, 0.03, 0.12, 0.26, 0.06, color('#7f8385'), 0, BACK);
  });
  onWall(W, e, t(COURT.box + 0.2), 2.7, 0.02, () => { W.box('coat', 0, 0, 0.03, 0.2, 0.2, 0.06, color('#a8332c')); W.box('line', 0, 0, 0.062, 0.06, 0.1, 0.004, color('#f0e9e0')); });
  // the base of the wall steps out a hand's width, with a joint over it (IMG_2395, 2397)
  onWall(W, e, 0, 0, 0, () => W.box('line', t(st.x) / 2, 0.24, 0.004, t(st.x), 0.014, 0.008, color('#b9ae95')));
  onWall(W, e2, t2(COURT.filler), 0, 0.02, () => {                // a bottle filler over its fountain bowl (IMG_2397)
    const s = color('#c3c7c6'), g = color('#8f9596');
    rim(W, -0.27, 0.27, 1.12, 1.95, 0.07, s, 0.17); W.box('steel', 0, 1.54, 0.03, 0.42, 0.72, 0.06, color('#a9aeae'), 0, BACK);
    W.box('steel', 0, 1.82, 0.115, 0.4, 0.14, 0.11, s); W.box('coat', 0, 1.735, 0.12, 0.05, 0.05, 0.05, RC.shaft);
    W.box('steel', 0, 1.04, 0.24, 0.56, 0.05, 0.48, s); rim(W, -0.28, 0.28, 0.94, 1.09, 0.02, s, 0.48, 0.44);
    W.box('steel', 0, 0.9, 0.22, 0.52, 0.24, 0.42, s, 0, BACK); W.cyl('steel', 0.12, 1.06, 0.24, 0.014, 0.012, 0.07, 6, RC.galv); tap(W, [[[0.12, 1.13, 0.24], [-0.07, 1.07, 0.3]]]);
    slats(W, 0, 0.62, 0.4, 0.26, { pitch: 0.04, out: 0.3, col: g, frame: g });
  });
  const [ex0, ex1] = COURT.entry;
  frostFront(W, southWall(ex0, ex1, st.z), 'f|D|fff', { top: 3.0, kneeCol: CC.pier, frost: FROST_S, want: { f: 1.1, D: 1.95, '|': 0.38 } });
  // a narrow upright white box on the pier left of the doors, and the room plate on the one to the right (IMG_2396)
  const kk = (ex1 - ex0) / 7.11;
  onWall(W, southWall(ex0, ex1, st.z), 1.29 * kk, 0, 0.24, () => W.box('coat', 0, 0.62, 0.05, 0.13, 1.0, 0.1, color('#e4e5e2')));
  onWall(W, southWall(ex0, ex1, st.z), 3.62 * kk, 1.6, 0.24, () => W.box('flat', 0, 0, 0.008, 0.26, 0.13, 0.016, color('#6b6a66')));
  // B's glass doors at the walk's west end: four leaves, the middle pair the doors, panes over them (IMG_2397)
  const bw = rWall(x0, COURT.porch.z1 - 0.2, x0, COURT.porch.z0 + 0.4, 1, 0), lw = (bw.len - 0.1) / 4;
  onWall(W, bw, 0.05, 0, 0.02, () => {
    for (let i = 0; i < 4; i++) { glassLeaf(W, i * lw + 0.03, (i + 1) * lw - 0.03, 2.3, i < 2 ? 1 : -1); glassIn(W, i * lw, (i + 1) * lw, 2.4, 2.95); }
    for (let i = 0; i <= 4; i++) bar(W, i * lw, 1.5, i === 2 ? 0.05 : 0.07, 3.0, CC.caf, 0.12);
    for (const y of [2.35, 2.97]) bar(W, lw * 2, y, lw * 4, 0.07, CC.caf, 0.12);
  });
}

// The drinking fountain by the snack bar (IMG_2367, close up): a wide cream concrete base
// against the wall with a thick flat top; a stainless back plate on its face, left of
// centre; two stainless bowls sticking straight out toward the walkway, a high one and a
// longer low one, each rounded at the tip with a bubbler spout on top and a round push
// button on its end.
function cafFountain(W, e, t) {
  const base = color('#e7e0cf'), steel = color('#aeb3b8'), shade = color('#8e9398');
  onWall(W, e, t, 0, 0.02, () => {
    W.box('plaster', 0, 0.6, 0.15, 1.1, 1.2, 0.3, base);                  // the concrete base
    W.box('plaster', 0, 1.25, 0.16, 1.14, 0.1, 0.34, base);               // its thick flat top
    const px = -0.14, face = 0.3;
    W.box('flat', px, 0.84, face + 0.01, 0.52, 0.62, 0.02, steel);       // back plate
    // [height of the bowl's top, width along the wall, reach from the plate, thickness, x offset]
    const arcs = [];
    for (const [top, w, reach, th, dx] of [[1.06, 0.3, 0.4, 0.13, -0.07], [0.8, 0.4, 0.44, 0.15, 0.03]]) {
      const x = px + dx, y = top - th / 2, r = w / 2, z0 = face + 0.02, z1 = z0 + reach - r;
      W.box('flat', x, y, (z0 + z1) / 2, w, th, z1 - z0, steel);
      W.with(0, 0, z1, 0, () => W.cyl('flat', x, top - th, 0, r, r, th, 14, steel, { bottom: true }));
      W.box('flat', x, top - th - 0.005, (z0 + z1 + r) / 2, w * 0.8, 0.01, z1 - z0 + r * 0.8, shade);   // shadowed underside
      W.with(0, 0, z1 + r * 0.55, 0, () => W.cyl('flat', x - r * 0.35, top, 0, 0.018, 0.014, 0.05, 8, steel));   // bubbler spout
      W.box('flat', x, y, z1 + r + 0.005, 0.035, 0.035, 0.012, shade);  // push button
      arcs.push([[x - r * 0.35, top + 0.05, z1 + r * 0.55], [x + r * 0.2, top + 0.004, z1 - 0.06]]);
    }
    tap(W, arcs);
  });
}

// Paned steel doors by themselves in a wall: one leaf or two.
function steelDoor(W, e, t, w, n) {
  onWall(W, e, t, 0, 0.02, () => {
    if (n === 2) { paneLeaf(W, -w / 2, -0.004, 2.3, 1); paneLeaf(W, 0.004, w / 2, 2.3, -1); } else paneLeaf(W, -w / 2, w / 2, 2.3, 1);
    rim(W, -w / 2 - 0.07, w / 2 + 0.07, -0.05, 2.37, 0.07, CC.caf, 0.12);
  });
}

function cafFront(W) {
  const z = -30.4, top = 3.1;
  DEEP = true;
  // The dining hall (IMG_2362–2365): twenty equal bays, the storefront under the walkway and the clerestory over its
  // roof on the same lines. Doors in the first bay, the last, and five from the end; no cream piers.
  const X0 = 0.2, X1 = 49.8, units = 20, uw = (X1 - X0) / units;
  storefront(W, z, X0, X1, 'd' + 'p'.repeat(13) + 'dppppd', top, true);
  ROOM_SIGNS.push([X0 + 15 * uw + 0.34, 1.5, z + 0.075, ['MULTI-USE', 'D-103']]);
  // the clerestory, set back above the front's roof: a white panel over three rows of glass (IMG_2362)
  const ce = southWall(0, 50, -32.8), c0 = 3.95, c1 = 5.45, c2 = 6.35;
  onWall(W, ce, 0, 0, 0.02, () => {
    for (let i = 0; i < units; i++) {
      const a = X0 + i * uw + 0.1, b = a + uw - 0.2;
      cells(W, a, b, c0, c1, 1, 3, 'glass', CC.caf);
      W.box('panel', (a + b) / 2, (c1 + c2) / 2, 0.025, b - a, c2 - c1, 0.05, CC.white, 0, BACK);
      bar(W, (a + b) / 2, c1, b - a, 0.07, CC.caf, 0.11); bar(W, (a + b) / 2, c0 + 0.03, b - a, 0.06, CC.caf, 0.11);
      fins(W, X0 + i * uw, c0, c2);
    }
    fins(W, X1, c0, c2);
    // the stucco band over it, standing out, with its joints (IMG_2363, IMG_2364)
    W.box('plaster', 25, (c2 + 7.2) / 2, 0.15, 50, 7.2 - c2, 0.34, WALL.caf);
    W.box('flat', 25, 7.24, 0.16, 50, 0.08, 0.4, C.fin);
    for (let i = 2; i < units; i += 3) W.box('line', X0 + (i + 0.5) * uw, (c2 + 7.2) / 2, 0.322, 0.02, 7.2 - c2, 0.006, RC.reveal);
  });
  // The west side, west to east (IMG_2367, IMG_2368, IMG_2371, IMG_2391; Ethan). The
  // outlines are in layout.js (YARD-*, CAF-w's notch).
  //  · The teachers' yard: walls all round (layout.js YARD-*); the quad-side one carries the
  //    poster board and, by the niche, a blue accessibility sign.
  const yw = southWall(YARD.x0, -17.8, YARD.zs), yt = (x) => x - YARD.x0;
  onWall(W, yw, yt(-20.0), 1.55, 0.03, () => {
    // an empty cork board behind glass in a black frame (IMG_2370, IMG_2371)
    W.box('flat', 0, 0, 0, 1.4, 1.1, 0.03, color('#b39a78'), 0, BACK); rim(W, -0.75, 0.75, -0.6, 0.6, 0.07, color('#26282b'), 0.07, -0.02);
  });
  onWall(W, yw, yt(-18.3), 1.5, 0.02, () => W.box('flat', 0, 0, 0, 0.2, 0.2, 0.02, color('#2f5fa8')));   // accessibility sign
  //  · The wide (1.9 m) door in its niche between the yard wall and the snack bar, set back
  //    further. It opens into the yard (the building is on your right as you go in).
  //    Two leaves, with black pulls either side of the join (IMG_2370, IMG_2371).
  onWall(W, southWall(-17.8, -15.6, -33.4), 1.1, 0, 0.02, () => {
    rim(W, -1.03, 1.03, -0.05, 2.27, 0.08, color('#d9ccb0'), 0.12);
    for (const d of [-1, 1]) {
      W.box('coat', d * 0.476, 1.1, 0.03, 0.944, 2.18, 0.06, C.door, 0, BACK);
      W.box('coat', d * 0.09, 1.08, 0.1, 0.035, 0.32, 0.03, RC.shaft);
      for (const y of [0.95, 1.21]) W.box('coat', d * 0.09, y, 0.075, 0.03, 0.03, 0.04, RC.shaft);
    }
  });
  //  · The snack bar, a shallow room with its glass front set 2.0 m back under the walkway.
  //    Symmetric (Ethan): a wide single glass door and panes; a pane, glass double doors and
  //    a pane; panes and a wide single glass door, with the SNACK BAR plaque by the right one.
  const RZ = -32.4, P2 = 0.35;
  let rx = -15.6 + 0.025;
  [[3.075, 'Sppp'], [3.75, 'pdp'], [3.075, 'pppS']].forEach(([w, parts], i) => {
    if (i) { cafPier(W, RZ, rx, rx + P2, 3.4); rx += P2; }
    storefront(W, RZ, rx, rx + w, parts, 3.0);
    rx += w;
  });
  const door = 3.075 * 2.0 / (3 * 1.35 + 2.0);                 // the single door's width in that group
  ROOM_SIGNS.push([rx - door - 0.32, 1.45, RZ + 0.075, ['SNACK BAR', 'D-122']], [-15.575 + 3.075 + P2 + 3.75 - 0.75, 1.45, RZ + 0.075, ['SNACK BAR', 'D-122']]);
  //  · The wall comes forward again: a yellow door at the corner, the drinking fountain,
  //    the red fire bell and a yellow notice above it, a white notice, then a dark door.
  const ww = southWall(-17.8, 0, z), wt = (x) => x + 17.8;
  doorAt(W, ww, wt(-4.3), 0.95, 2.2, C.door, { frameCol: color('#d9ccb0') });
  cafFountain(W, ww, wt(-2.85));
  onWall(W, ww, wt(-3.1), 2.95, 0.03, () => W.box('flat', 0, 0, 0, 0.18, 0.18, 0.06, color('#c8352e')));
  onWall(W, ww, wt(-3.2), 1.78, 0.02, () => W.box('flat', 0, 0, 0, 0.14, 0.24, 0.02, color('#e2b43b')));
  onWall(W, ww, wt(-2.25), 1.78, 0.02, () => W.box('flat', 0, 0, 0, 0.2, 0.3, 0.01, color('#f2f2ee')));
  steelDoor(W, ww, wt(-1.3), 0.95, 1);
  onWall(W, ww, wt(-2.0), 0.42, 0.02, () => {                        // the hose tap low on the wall (IMG_2367)
    W.box('steel', 0, 0, 0.01, 0.1, 0.1, 0.02, RC.galv); W.box('steel', 0, 0, 0.06, 0.04, 0.04, 0.1, RC.galv); W.box('steel', 0, -0.03, 0.11, 0.03, 0.07, 0.03, RC.galv);
  });
  // The north wall, toward the parking lot and the flagpole (IMG_2402): plain, with two doors near
  // its east end, a small lamp over each, a red sign near its west end (the two blue banners are in
  // landmarks.js).
  cafNorth(W);
  // The west wall north of the teachers' yard (IMG_2399): a yellow door with a grille in it under a
  // small standing-seam metal awning, and a small sign beside it.
  const wy = rWall(-15.6, -44.9, -15.6, -52.8, -1, 0), wyt = (z) => Math.abs(z - wy.az);
  doorAt(W, wy, wyt(-48.4), 1.0, 2.2, C.door, { frameCol: color('#d9ccb0'), plain: true });
  onWall(W, wy, wyt(-48.4), 1.1, 0.07, () => slats(W, 0, 0, 0.5, 1.1, { pitch: 0.06, out: 0.05 }));
  onWall(W, wy, wyt(-48.4), 2.65, 0.45, () => {
    W.box('flat', 0, 0, 0, 1.7, 0.08, 0.9, color('#7c8187'));
    for (let k = -3; k <= 3; k++) W.box('flat', k * 0.24, 0.05, 0, 0.03, 0.04, 0.9, color('#9aa0a6'));
  });
  onWall(W, wy, wyt(-49.3), 1.6, 0.02, () => W.box('flat', 0, 0, 0, 0.3, 0.14, 0.02, color('#f4f4f2')));
  // The east wing (IMG_2365): blank wall, then a pair of dark doors. (The fountain
  // that used to be drawn here is the west wing's, in IMG_2367.)
  const ew = southWall(50, 62.6, z), et = (x) => x - 50;
  steelDoor(W, ew, et(60.6), 1.8, 2);
  DEEP = false;
}

// The cafeteria toward the parking lot (IMG_2402, looking along it from the flagpole). From the west: plain plaster with a
// notice, a poster, sensors and lamps, and joints in close pairs; two buff doors with steel kick plates; then the hall's
// steel and glass, full height, under two stepped canopies; then a plain volume standing a little forward. What is beyond
// it, and the east side, hasn't been photographed: plain plaster with the same joints, and no windows.
const NIGHTLAMP = color('#33363a');
function cafNorth(W) {
  const z = -52.8, e = rWall(0, z, -15.6, z, 0, -1), at = (x) => Math.abs(x - e.ax), pair = (x) => [at(x) - 0.13, at(x) + 0.13], doors = [-5.4, -2.9];
  const plain = (e2, len, h, ts, holes = []) => courses(W, e2, 0, len, 0, h, { off: 0.045, ts: ts.sort((a, b) => a - b), holes, col: WALL.caf, mat: 'plaster', groove: color('#a9a294') });
  plain(e, 15.6, 4.05, [...pair(-10.7), ...pair(-7.0), at(-4.55), ...pair(-1.75)], doors.map((x) => [at(x) - 0.55, at(x) + 0.55, -1, 2.3]));
  doors.forEach((x, k) => onWall(W, e, at(x), 0, 0.0, () => {
    const buff = color('#dccfae'), jamb = color('#cdbf9d');
    const h = k ? 1 : -1;
    leaf(W, -0.47, 0.47, 2.22, -h, (W) => {
    W.box('coat', 0, 1.12, 0.012, 0.94, 2.2, 0.024, buff);                                          // the leaf, set back in its frame
    W.box('steel', 0, 0.27, 0.027, 0.88, 0.42, 0.006, RC.galv);                                      // kick plate
    for (const s of [-1, 1]) W.box('coat', s * 0.51, 1.15, 0.03, 0.08, 2.3, 0.07, jamb); W.box('coat', 0, 2.26, 0.03, 1.1, 0.08, 0.07, jamb);
    W.box('steel', h * 0.39, 1.02, 0.032, 0.07, 0.24, 0.016, RC.galv); W.box('steel', h * 0.33, 1.05, 0.08, 0.15, 0.022, 0.02, RC.galv); W.box('steel', h * 0.39, 1.05, 0.055, 0.025, 0.025, 0.05, RC.galv);
    for (const y of [0.25, 1.12, 1.98]) W.cyl('steel', -h * 0.47, y - 0.05, 0.032, 0.011, 0.011, 0.1, 6, RC.galv);
    W.box('steel', h * 0.2, 2.1, 0.05, 0.24, 0.05, 0.05, RC.galv);                                   // the closer
    if (k) { W.box('coat', h * 0.3, 1.55, 0.027, 0.15, 0.82, 0.008, color('#a59c85')); W.quad('glass', [h * 0.3 - 0.05, 1.18, 0.034], [h * 0.3 + 0.05, 1.18, 0.034], [h * 0.3 + 0.05, 1.92, 0.034], [h * 0.3 - 0.05, 1.92, 0.034], DARK, 'auto'); }
    }, { back: 0.002 });
    for (const s of [-1, 1]) W.box('coat', s * 0.51, 1.15, 0.03, 0.08, 2.3, 0.07, jamb); W.box('coat', 0, 2.26, 0.03, 1.1, 0.08, 0.07, jamb);
    W.box('steel', 0, 0.012, 0.04, 0.94, 0.024, 0.1, RC.galv);      // sill
  }));
  const pack = (x) => onWall(W, e, at(x), 2.95, 0.03, () => {                                        // a wall lamp: a hooded box, its light underneath
    W.quad('coat', [-0.13, -0.17, 0.07], [0.13, -0.17, 0.07], [0.13, 0.05, 0.19], [-0.13, 0.05, 0.19], NIGHTLAMP);
    W.box('coat', 0, 0.09, 0.095, 0.26, 0.1, 0.19, NIGHTLAMP); W.box('coat', 0, -0.06, 0.035, 0.26, 0.22, 0.07, NIGHTLAMP);
    W.box('glow', 0, 0.02, 0.12, 0.2, 0.02, 0.1, color('#ffe2b0'));
  });
  for (const x of doors) { pack(x - 0.1); LIGHTS.push([x - 0.1, z - 0.4, 2.8, 4]); }
  const small = (x, y, w, h, d, c, m = 'coat') => onWall(W, e, at(x), y, 0.03, () => { W.box(m, 0, 0, d / 2, w, h, d, c); });
  for (const x of doors) { small(x + 0.78, 1.55, 0.2, 0.2, 0.012, color('#8b8f93')); small(x + 0.78, 1.55, 0.17, 0.17, 0.016, color('#6c7276')); }   // room plates (not readable in the photo)
  for (const x of [-4.1, -1.2]) onWall(W, e, at(x), 2.35, 0.03, () => { W.cyl('coat', 0, 0, 0.05, 0.035, 0.05, 0.05, 10, NIGHTLAMP); W.box('coat', 0, 0.03, 0.02, 0.05, 0.05, 0.04, NIGHTLAMP); });
  for (const [x, y] of [[-7.9, 1.5], [-13.9, 1.45]]) { small(x, y, 0.19, 0.25, 0.09, NIGHTLAMP); small(x - 0.03, y + 0.02, 0.06, 0.14, 0.11, color('#8b9094')); }
  small(-14.25, 1.5, 0.22, 0.42, 0.006, color('#2a2f3b')); for (const a of [-0.1, 0.1]) for (const b of [-0.2, 0.2]) small(-14.25 + a, 1.5 + b, 0.05, 0.05, 0.008, color('#3f66a8'));   // a poster on blue tape
  small(-14.95, 2.75, 0.34, 0.5, 0.012, color('#f1efea')); small(-14.95, 2.92, 0.3, 0.12, 0.016, color('#c4443e')); for (const y of [2.6, 2.69, 2.78]) small(-14.95, y, 0.26, 0.035, 0.016, color('#cf6a62'));
  // a drain grate in the walk before the doors
  W.box('steel', -4.2, 0.052, z - 1.5, 0.9, 0.012, 0.22, color('#5b5f63')); for (let k = -8; k <= 8; k++) W.box('line', -4.2 + k * 0.05, 0.06, z - 1.5, 0.018, 0.004, 0.18, color('#22252a'));

  // the hall's glass: steel fins the full height, a rail at each canopy, doors under them
  const g = rWall(9.4, z, 0, z, 0, -1), T = 9.4, n = 8, w = (T - 0.5) / n, blue = CC.caf;
  onWall(W, g, 0, 0, 0.02, () => {
    for (let k = 0; k < n; k++) {
      const a = 0.25 + k * w + 0.1, b = a + w - 0.2, door = k === 2 || k === 5;
      if (door) { paneLeaf(W, a, (a + b) / 2 - 0.004, 2.3, 1); paneLeaf(W, (a + b) / 2 + 0.004, b, 2.3, -1); bar(W, (a + b) / 2, 2.34, b - a, 0.07, blue, 0.12); glassIn(W, a, b, 2.38, 3.1); }
      else cells(W, a, b, 0.12, 3.1, 1, 2, 'glass', blue);
      cells(W, a, b, 3.5, 6.35, 1, 3, 'glass', blue); bar(W, (a + b) / 2, 3.3, b - a, 0.4, blue, 0.08); bar(W, (a + b) / 2, 0.06, b - a, 0.12, blue, 0.11);
      fins(W, 0.25 + k * w, 0, 6.4);
    }
    fins(W, T - 0.25, 0, 6.4);
    for (const [a, b, out, y] of [[T - 4.3, T - 0.1, 1.0, 3.3], [0.5, 4.9, 1.7, 3.12]]) {              // the canopies: a deep steel edge, a flat soffit with lights
      W.box('coat', (a + b) / 2, y, out / 2, b - a, 0.38, out, blue); W.box('coat', (a + b) / 2, y + 0.2, out / 2, b - a + 0.08, 0.04, out + 0.06, color('#777c81'));
      W.box('coat', (a + b) / 2, y - 0.2, out / 2, b - a - 0.16, 0.02, out - 0.12, color('#c9cbca'));
      for (const t of [0.25, 0.75]) W.box('glow', a + (b - a) * t, y - 0.215, out * 0.55, 0.18, 0.012, 0.18, color('#ffe2b0'));
      LIGHTS.push([T - (a + b) / 2, z - out * 0.6, y - 0.3, 5]);
    }
    W.box('plaster', T / 2, 6.8, 0.1, T, 0.8, 0.24, WALL.caf);
  });
  onWall(W, e, at(-0.5), 3.55, 0.03, () => { W.box('coat', 0, 0, 0.08, 0.05, 0.05, 0.16, color('#d8dad9')); W.box('coat', -0.05, -0.04, 0.2, 0.09, 0.09, 0.2, color('#e4e5e3')); });     // the camera at the corner
  // the plain volume beyond, 0.8 m forward, and the wing after it
  W.slab('plaster', 9.4, z - 0.8, 50.02, z + 0.2, 0, 7.2, WALL.caf); W.slab('flat', 9.34, z - 0.86, 50.08, z + 0.2, 7.2, 7.27, color('#c9c4b6'));
  const f = rWall(50.02, z - 0.8, 9.4, z - 0.8, 0, -1), ts = []; for (let t = 3.8; t < 39; t += 4.1) ts.push(t - 0.13, t + 0.13); plain(f, 40.62, 7.05, ts);
  plain(rWall(62.6, z, 50, z, 0, -1), 12.6, 4.05, [4.07, 4.33, 8.27, 8.53]);
  const E = rWall(62.6, -30.4, 62.6, z, 1, 0), te = []; for (let t = 3.7; t < 21; t += 3.75) te.push(t - 0.13, t + 0.13); plain(E, 22.4, 4.05, te);
}

export function buildBuildings(W) {
  const R = rng(42);
  for (const b of BUILDINGS) {
    DEEP = false;
    const wall = WALL[b.style] || C.cream;
    const roofY = b.h - 0.5;
    if (b.style !== 'portable') addPoly(b.poly, b.style === 'theatre-lobby' ? b.h : roofY, b.h + 0.1);   // solid, and its roof can be climbed onto
    if (b.style === 'theatre-lobby') { KIT = b; lobbyGlass(W, b); KIT = null; continue; }
    if (b.style === 'portable') continue;           // portables.js
    WM = { library: 'panel', libblock: 'panel', r: 'panel', bentry: 'panel', caf: 'plaster', admin: 'plaster', yard: 'plaster' }[b.style] || 'stucco';
    DEEP = b.style === 'b' || b.style === 'r' || b.style === 'bentry';
    W.prism(WM, b.poly, 0, roofY, wall, { top: true, topMat: 'roof', topCol: C.roof });
    // no parapet on a wall shared with a neighbour at least as tall: it would be
    // hidden, and its coping would overlap the neighbour's and flicker
    parapet(W, b.poly, b.h, wall, undefined, undefined, (e) => BUILDINGS.some((o) => o !== b && o.h >= b.h - 0.01 && sharesEdge(e, o)));
    if (b.gable) gable(W, b, roofY);
    else if (b.barrel) barrels(W, b, roofY);
    else if (b.style !== 'r' && b.style !== 'yard' && b.style !== 'bentry') rooftop(W, b, R, roofY);
    const kit = KITS[b.style] || KITS.plain;
    KIT = b; for (const e of edges(b.poly)) kit(W, b, e, R); KIT = null;
    if (b.style === 'r') buildR(W, b);
    if (b.id === 'CAF') cafFront(W);
    if (b.id === 'B-entry') bEntry(W);
    if (b.id === 'B') { bQuad(W, b.h); bCourtAC(W); }
    if (b.id === 'LIB') libFront(W);
    if (b.id === 'ADMIN') adminSouth(W, b);
    // single-storey wings get a flat overhang on the long sides (covered walks)
    if (b.style === 'p') overhangs(W, b, 3.7);

  }
}

// Does building o have a wall back to back with edge e (same line, facing the other way, overlapping)?
function sharesEdge(e, o) {
  const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
  return edges(o.poly).some((f) => {
    if (e.nx * f.nx + e.nz * f.nz > -0.99) return false;
    const t = (mx - f.ax) * f.dx + (mz - f.az) * f.dz;
    if (t < 0 || t > f.len) return false;
    return Math.abs((mx - f.ax) * f.nx + (mz - f.az) * f.nz) < 0.05;
  });
}

// Flat roof overhang on the long sides, on square posts.
function overhangs(W, b, y) {
  for (const e of edges(b.poly)) {
    if (e.len < 12) continue;
    const d = 2.2;
    const x0 = e.ax, z0 = e.az;
    W.with(x0 + e.nx * (d / 2), y, z0 + e.nz * (d / 2), e.rot, () => {
      W.box('flat', e.len / 2, 0.12, 0, e.len, 0.24, d, C.fin);
    });
    for (const { t } of bays(e.len, 5, 1)) onWall(W, e, t, y / 2, d - 0.15, () => W.box('flat', 0, 0, 0, 0.18, y, 0.18, C.fin));
  }
}

// A gabled standing-seam metal roof (the theatre's west wing).
function gable(W, b, y) {
  const xs = b.poly.map((p) => p[0]), zs = b.poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const xm = (x0 + x1) / 2, top = y + b.gable, o = 0.4;
  const col = C.metalRoof;
  W.quad('metal', [x0 - o, y, z1 + o], [x0 - o, y, z0 - o], [xm, top, z0 - o], [xm, top, z1 + o], col, 'auto');
  W.quad('metal', [x1 + o, y, z0 - o], [x1 + o, y, z1 + o], [xm, top, z1 + o], [xm, top, z0 - o], col, 'auto');
  // gable ends
  W.tris('stucco', [[x0, y, z0], [xm, top, z0], [x1, y, z0]], [[0, 0, -1], [0, 0, -1], [0, 0, -1]], null, WALL.theatre);
  W.tris('stucco', [[x1, y, z1], [xm, top, z1], [x0, y, z1]], [[0, 0, 1], [0, 0, 1], [0, 0, 1]], null, WALL.theatre);
}

// The science building's curved metal barrel roofs, with a strip of clerestory under each.
function barrels(W, b, y) {
  const xs = b.poly.map((p) => p[0]), zs = b.poly.map((p) => p[1]);
  const x0 = Math.min(...xs) + 0.8, x1 = Math.max(...xs) - 0.8, z0 = Math.min(...zs) + 0.8, z1 = Math.max(...zs) - 0.8;
  const alongX = b.barrel === 'x';
  const span = alongX ? z1 - z0 : x1 - x0, len = alongX ? x1 - x0 : z1 - z0;
  const w = Math.min(6.5, span * 0.6), rise = 1.4, base = y + 0.9, seg = 10;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  W.with(cx, 0, cz, alongX ? 0 : Math.PI / 2, () => {
    // clerestory box under the vault
    W.box('stucco', 0, y + 0.45, 0, len, 0.9, w, WALL.s);
    windowRow(W, len, y + 0.45, w / 2 + 0.01);
    windowRow(W, len, y + 0.45, -(w / 2 + 0.01), true);
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI * (i / seg), a1 = Math.PI * ((i + 1) / seg);
      const p = (a) => [-(w / 2) * Math.cos(a), base + rise * Math.sin(a)];
      const [z_0, y_0] = p(a0), [z_1, y_1] = p(a1);
      W.quad('metal', [-len / 2 - 0.3, y_0, z_0], [-len / 2 - 0.3, y_1, z_1], [len / 2 + 0.3, y_1, z_1], [len / 2 + 0.3, y_0, z_0], C.metalRoof,
        [[0, 0], [0, 1], [len, 1], [len, 0]]);
    }
    // end caps
    for (const s of [-1, 1]) {
      const pos = [], nor = [];
      for (let i = 0; i < seg; i++) {
        const a0 = Math.PI * (i / seg), a1 = Math.PI * ((i + 1) / seg);
        const q = (a) => [s * (len / 2 + 0.3), base + rise * Math.sin(a), -(w / 2) * Math.cos(a)];
        const tri = s > 0 ? [[s * (len / 2 + 0.3), base, 0], q(a0), q(a1)] : [[s * (len / 2 + 0.3), base, 0], q(a1), q(a0)];
        pos.push(...tri); nor.push([s, 0, 0], [s, 0, 0], [s, 0, 0]);
      }
      W.tris('flat', pos, nor, null, C.metalRoof);
    }
  });
}

function windowRow(W, len, y, z, back = false) {
  const n = Math.floor(len / 2.2);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 1.1 + i * 2.2;
    const d = back ? -1 : 1;
    W.quad('glass', [x - 0.9 * d, y - 0.3, z], [x + 0.9 * d, y - 0.3, z], [x + 0.9 * d, y + 0.3, z], [x - 0.9 * d, y + 0.3, z], pane(), 'auto');
  }
}

// The theatre lobby: a dark glass box with a curved flat canopy reaching toward Monroe.
function lobbyGlass(W, b) {
  const [[x0, z0], , [x1, z1]] = b.poly;
  const h = b.h;
  W.slab('flat', x0, z0, x1, z1, h - 0.6, h, color('#e9ecec'));
  W.slab('flat', x0 + 0.2, z0 + 0.2, x1 - 0.2, z1 - 0.2, 0, h - 0.6, color('#33424d'));
  for (const e of edges(b.poly)) {
    for (let t = 1.2; t < e.len - 0.6; t += 2.4) {
      if (meets(e, t, 0.1, 2.0)) continue;                      // (no glass where the lobby stands against the theatre)
      onWall(W, e, t, (h - 0.6) / 2, -0.15, () => W.quad('glass', [-1.15, -(h - 0.6) / 2, 0], [1.15, -(h - 0.6) / 2, 0], [1.15, (h - 0.6) / 2, 0], [-1.15, (h - 0.6) / 2, 0], LIT,
        [[0, 0], [2.3, 0], [2.3, h], [0, h]]));
      onWall(W, e, t + 1.2, (h - 0.6) / 2, -0.1, () => W.box('flat', 0, 0, 0, 0.1, h - 0.6, 0.12, C.dark));
    }
    onWall(W, e, e.len / 2, 3.2, -0.1, () => W.box('flat', 0, 0, 0, e.len, 0.12, 0.14, C.dark));
  }
  // curved canopy: a quarter-disc slab off the lobby's north-east corner, on round columns
  const cx = x1, cz = z0 + 2, r = 13;
  const pos = [], nor = [], segs = 14;
  for (let i = 0; i < segs; i++) {
    const a0 = -Math.PI / 2 + (Math.PI / 2) * (i / segs), a1 = -Math.PI / 2 + (Math.PI / 2) * ((i + 1) / segs);
    const P = (a, rr) => [cx + Math.cos(a) * rr, 4.6, cz + Math.sin(a) * rr * 0.55];
    pos.push(P(a0, 0), P(a1, r), P(a0, r)); nor.push([0, 1, 0], [0, 1, 0], [0, 1, 0]);
    pos.push(P(a0, 0), P(a0, r), P(a1, r)); nor.push([0, -1, 0], [0, -1, 0], [0, -1, 0]);
    // fascia
    const A = P(a0, r), B = P(a1, r);
    W.quad('flat', [A[0], 4.1, A[2]], [B[0], 4.1, B[2]], [B[0], 4.75, B[2]], [A[0], 4.75, A[2]], color('#e9ecec'));
    W.quad('flat', [B[0], 4.1, B[2]], [A[0], 4.1, A[2]], [A[0], 4.75, A[2]], [B[0], 4.75, B[2]], color('#e9ecec'));
  }
  W.tris('flat', pos, nor, null, color('#e9ecec'));
  for (const a of [-1.3, -0.8, -0.3]) W.cyl('flat', cx + Math.cos(a) * (r - 1.2), 0, cz + Math.sin(a) * (r - 1.2) * 0.55, 0.22, 0.22, 4.4, 10, color('#dfe2e2'));
}
