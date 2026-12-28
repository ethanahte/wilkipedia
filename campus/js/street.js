// The houses across Monroe Street from the school, close up. Their outlines are OpenStreetMap's, like every other house
// (props.js draws the rest simply). The look is from IMG_2403: one-storey ranch houses with low hipped roofs, wide eaves and
// white fascias, white window frames, a garage and its driveway to the street. The two in that photo have their own colours
// (GREY and BUFF); the others are the same kind of house, not portraits of real ones.

import { color, rng, ensureCCW } from './geo.js';
import { shrub, limb, G } from './nature.js';
import { addPoly, addCircle } from './collide.js';
import { car } from './frontlot.js';
import { WINTER, seasonal } from './season.js';

const WHITE = color('#e9e7df'), GLASS = color('#b9bec8'), LIT = color('#ffffff'), CONC = color('#c3beb3'), SEAM = color('#8f8a80'), IRON = color('#8b8f92');
const WALLS = ['#d9cfbd', '#c9cdca', '#e2d9c6', '#b9bcb6', '#d6c4a6', '#cfd3d3', '#dcd2c4'].map(color), ROOFS = ['#6a6763', '#7b6a5a', '#5d5e5e', '#84705c', '#716c66'].map(color), DOORS = ['#6d3b2e', '#33485c', '#4a4038', '#e6e3da'].map(color);
export const GREY = { wall: color('#8d8a84'), roof: color('#8b8d8e'), garage: color('#3b3b3d'), door: color('#4a4038'), rocks: true };
export const BUFF = { wall: color('#d9cdb0'), roof: color('#97775a'), garage: WHITE, panes: true, door: color('#8b5a34'), bins: true, fence: true };

function frame(W, x, y, w, h, night, lit) {              // a window: white casing, a sash bar, a sill
  W.box('coat', x, y, 0.02, w + 0.2, h + 0.2, 0.04, WHITE); W.box('coat', x, y - h / 2 - 0.12, 0.06, w + 0.3, 0.05, 0.12, WHITE);
  W.quad('glass', [x - w / 2, y - h / 2, 0.045], [x + w / 2, y - h / 2, 0.045], [x + w / 2, y + h / 2, 0.045], [x - w / 2, y + h / 2, 0.045], lit ? LIT : GLASS, 'auto');
  for (const q of w > 1.5 ? [-w / 6, w / 6] : [0]) W.box('coat', x + q, y, 0.055, 0.05, h, 0.03, WHITE);
  for (const s of [-1, 1]) W.box('coat', x + s * (w / 2 + 0.02), y, 0.055, 0.04, h + 0.06, 0.05, WHITE);
  W.box('coat', x, y + h / 2 + 0.02, 0.055, w + 0.08, 0.04, 0.05, WHITE);
}

// flat: the outline. near(x, z): [distance to the street's edge, unit vector toward it]. inset/hipDepth come from props.js.
// Returns where its driveway is, so no tree is put in it.
export function ranch(W, flat, k, near, { inset, hipDepth }, look = {}) {
  const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const P = ensureCCW(pts), r = rng(4100 + k * 17), wall = look.wall || WALLS[Math.floor(r() * WALLS.length)], roof = look.roof || ROOFS[Math.floor(r() * ROOFS.length)], H = 2.75;
  W.prism('plaster', P, 0, H, wall, { top: false });
  const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[1], 0) / P.length, [, tx, tz] = near(cx, cz);
  const E = P.map(([ax, az], i) => { const [bx, bz] = P[(i + 1) % P.length], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len; return { ax, az, bx, bz, len, nx: -uz, nz: ux, face: ux * tz - uz * tx, mx: (ax + bx) / 2, mz: (az + bz) / 2 }; });
  const on = (e, fn) => W.with(e.mx, 0, e.mz, Math.atan2(e.nx, e.nz), fn), fronts = E.filter((e) => e.face > 0.7 && e.len > 1.6).sort((a, b) => b.len - a.len);
  const G0 = fronts.find((e) => e.len > 5.6 && e.len < 8.5) || fronts[0]; let drive = null;
  for (const e of E) {
    if (e.len < 2.2) continue;
    on(e, () => {
      let a = -e.len / 2 + 0.5, b = e.len / 2 - 0.5;
      if (e === G0 && e.len > 5.4) {                     // the garage: a sectional door in a white frame, a lamp beside it, the drive
        const s = r() < 0.5 ? -1 : 1, w = 4.7, x = s * (e.len / 2 - w / 2 - 0.4), gc = look.garage || (r() < 0.6 ? WHITE : wall.clone().multiplyScalar(1.12));
        W.box('coat', x, 1.12, 0.015, w, 2.2, 0.03, gc); for (const y of [0.56, 1.1, 1.64]) W.box('line', x, y, 0.032, w, 0.018, 0.004, gc.clone().multiplyScalar(0.55));
        for (let q = 0; q < 4; q++) for (let y = 0; y < (look.panes ? 3 : 4); y++) { const px = x + (q - 1.5) * w / 4, py = 0.29 + y * 0.54; W.box('coat', px, py, 0.034, w / 4 - 0.24, 0.32, 0.012, gc.clone().multiplyScalar(0.94)); }
        if (look.panes) for (let q = 0; q < 4; q++) { const px = x + (q - 1.5) * w / 4; W.quad('glass', [px - 0.42, 1.75, 0.036], [px + 0.42, 1.75, 0.036], [px + 0.42, 2.08, 0.036], [px - 0.42, 2.08, 0.036], GLASS, 'auto'); }
        for (const q of [-1, 1]) W.box('coat', x + q * (w / 2 + 0.07), 1.16, 0.04, 0.14, 2.32, 0.08, WHITE); W.box('coat', x, 2.3, 0.04, w + 0.28, 0.16, 0.08, WHITE);
        const [gx, gz] = [e.mx + Math.cos(Math.atan2(e.nx, e.nz)) * x, e.mz - Math.sin(Math.atan2(e.nx, e.nz)) * x], L = Math.max(2, near(gx, gz)[0] - 0.1);
        seasonal(W, (W) => { if (WINTER) return; W.box('conc', x, 0.02, L / 2, w + 0.5, 0.075, L, CONC); W.box('line', x, 0.059, L / 2, 0.02, 0.003, L, SEAM); for (let q = 3; q < L; q += 3) W.box('line', x, 0.059, q, w + 0.5, 0.003, 0.02, SEAM); });
        drive = [gx, gz, L];
        if (r() < 0.55 || look.bins) { const c = [['suv', '#24272b'], ['sedan', '#8f959a'], ['hatch', '#e4e4e0'], ['suv', '#7a2226']][look.bins ? 0 : Math.floor(r() * 4)]; if (Math.abs(e.nx) < 0.35) { const M = W.matrix; W.matrix = null; car(W, gx + e.nx * 4.2 + (look.bins ? 1 : 0), gz + e.nz * 4.2, Math.atan2(e.nx, e.nz) + (r() < 0.6 ? Math.PI : 0), c[0], color(c[1])); W.matrix = M; } }
        if (look.bins) [['#2b5f9a', 0], ['#2f3134', 0.75], ['#3f7a4a', 1.5]].forEach(([c, q]) => { const bx = x - s * (w / 2 + 0.75 + q); W.box('coat', bx, 0.52, 0.5, 0.56, 0.95, 0.6, color(c)); W.box('coat', bx, 1.03, 0.53, 0.62, 0.07, 0.7, color(c).multiplyScalar(0.85)); for (const u of [-1, 1]) W.cyl('coat', bx + u * 0.22, 0, 0.24, 0.09, 0.09, 0.16, 8, color('#1d1e20')); });
        if (s < 0) a = x + w / 2 + (look.bins ? 2.7 : 0.7); else b = x - w / 2 - (look.bins ? 2.7 : 0.7);
      }
      const front = e.face > 0.7;
      if (front && b - a > 2.6 && !on.door) {            // the front door, one step up, with a mat of concrete and a lamp
        on.door = 1; const x = drive && G0 === e ? (a + b) / 2 - (b - a) / 2 + 0.9 : a + 0.9, dc = look.door || DOORS[Math.floor(r() * DOORS.length)];
        W.box('conc', x, 0.08, 0.7, 1.7, 0.16, 1.4, CONC); W.box('coat', x, 1.2, 0.02, 0.92, 2.05, 0.04, dc);
        for (const [y, h] of [[0.68, 0.7], [1.65, 0.85]]) for (const q of [-0.2, 0.2]) W.box('coat', x + q, y, 0.044, 0.3, h, 0.012, dc.clone().multiplyScalar(0.8));
        for (const q of [-1, 1]) W.box('coat', x + q * 0.52, 1.24, 0.04, 0.12, 2.16, 0.07, WHITE); W.box('coat', x, 2.29, 0.04, 1.16, 0.12, 0.07, WHITE);
        W.blob('steel', x + 0.36, 1.1, 0.07, 0.03, 0.03, 0.03, color('#b79d5d'), 1); W.box('coat', x + 0.78, 1.95, 0.08, 0.12, 0.2, 0.12, color('#2c2c2c')); W.box('glow', x + 0.78, 1.93, 0.08, 0.09, 0.12, 0.13, color('#ffe2b0'));
        a = x + 1.2;
      }
      const n = Math.max(0, Math.floor((b - a) / (front ? 2.9 : 3.8))); for (let q = 0; q < n; q++) { const w = front && r() < 0.6 ? 1.9 : 1.15; frame(W, a + ((b - a) * (q + 0.5)) / n, 1.55, Math.min(w, (b - a) / n - 0.5), front ? 1.25 : 1.0, 0, r() < 0.4); }
      if (front) for (let x = a + 0.4; x < b; x += 1.25) if (r() < 0.75) { const y = Math.atan2(e.nx, e.nz); const px = e.mx + Math.cos(y) * x + e.nx * 0.95, pz = e.mz - Math.sin(y) * x + e.nz * 0.95; const M = W.matrix; W.matrix = null; shrub(W, px, pz, r, { y: 0, s: 0.75 + r() * 0.4, cols: r() < 0.5 ? G.leaf : G.dark }); W.matrix = M; }
    });
  }
  // the roof: wide eaves, a white fascia with a gutter, a boarded soffit, shingles in courses, capped hips
  const O = inset(P, -0.6), d = hipDepth(P), Q = inset(P, d * 0.999), pitch = 0.33, y0 = H + 0.06, top = y0 + Math.min((d + 0.6) * pitch, 2.7), n = Math.max(4, Math.round((d + 0.6) / 0.42)), mixP = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length, a = O[i], b = O[j];
    W.quad('coat', [a[0], y0 - 0.2, a[1]], [b[0], y0 - 0.2, b[1]], [b[0], y0 + 0.01, b[1]], [a[0], y0 + 0.01, a[1]], WHITE, 'auto');
    W.quad('coat', [P[i][0], y0 - 0.2, P[i][1]], [P[j][0], y0 - 0.2, P[j][1]], [b[0], y0 - 0.2, b[1]], [a[0], y0 - 0.2, a[1]], WHITE.clone().multiplyScalar(0.8), 'auto');
    for (let q = 0; q < n; q++) {
      const t0 = q / n, t1 = (q + 1) / n, A = mixP(a, Q[i], t0), B = mixP(b, Q[j], t0), C = mixP(b, Q[j], t1), D = mixP(a, Q[i], t1), h = (t) => y0 + (top - y0) * t, c = roof.clone().multiplyScalar(0.9 + r() * 0.2);
      W.quad('flat', [A[0], h(t0) + 0.035, A[1]], [B[0], h(t0) + 0.035, B[1]], [C[0], h(t1), C[1]], [D[0], h(t1), D[1]], c, 'auto');
      W.quad('flat', [A[0], h(t0) - 0.01, A[1]], [B[0], h(t0) - 0.01, B[1]], [B[0], h(t0) + 0.035, B[1]], [A[0], h(t0) + 0.035, A[1]], roof.clone().multiplyScalar(0.45), 'auto');
    }
    W.rod('flat', [a[0], y0 + 0.03, a[1]], [Q[i][0], top + 0.02, Q[i][1]], 0.13, roof.clone().multiplyScalar(0.85));
  }
  W.cap('flat', Q, top + 0.01, roof, true);
  for (let q = 0; q < 3; q++) { const i = Math.floor(r() * P.length), t = 0.55 + r() * 0.3, m = mixP(mixP(O[i], O[(i + 1) % P.length], 0.3 + r() * 0.4), mixP(Q[i], Q[(i + 1) % P.length], 0.5), t), y = y0 + (top - y0) * t; W.cyl('steel', m[0], y - 0.05, m[1], 0.05, 0.05, 0.42, 8, IRON); W.cyl('steel', m[0], y + 0.34, m[1], 0.085, 0.085, 0.06, 8, IRON); }
  addPoly(P, H, H + 0.1);
  // what stands in front of the two houses in the photo
  const F = fronts[0], out = (x, q) => { const y = Math.atan2(F.nx, F.nz); return [F.mx + Math.cos(y) * x + F.nx * q, F.mz - Math.sin(y) * x + F.nz * q]; };
  if (look.rocks) for (let q = 0; q < 34; q++) { const [x, z] = out(-4 + r() * 5, 8.6 + (r() - 0.5) * 1.5), s = 0.13 + r() * 0.16; if (drive && Math.abs(x - drive[0]) < 2.9) continue; W.blob('flat', x, s * 0.45 + (r() < 0.3 ? 0.15 : 0), z, s * 1.3, s * 0.85, s, color(['#b9ab98', '#a5968a', '#c7bba8'][q % 3]), 1); }
  return drive;
}

// The trunk and limbs of a street tree with a broad, round head (its leaves are instanced by props.js).
export function broadTrunk(W, x, z, h, k) {
  const r = rng(700 + k), f = h * 0.24, lean = (r() - 0.5) * 0.3;
  limb(W, [x, -0.05, z], [x + lean, f, z + lean * 0.5], 0.25, 0.19, G.barkDark, 9);
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + r(), d = h * (0.2 + r() * 0.08), m = [x + lean + Math.cos(a) * d * 0.55, h * 0.42, z + Math.sin(a) * d * 0.55]; limb(W, [x + lean, f - 0.05, z + lean * 0.5], m, 0.12, 0.08, G.barkDark, 6); limb(W, m, [x + lean + Math.cos(a) * d * 0.85, h * (0.6 + r() * 0.08), z + Math.sin(a) * d * 0.85], 0.08, 0.03, G.barkDark, 5); }
  addCircle(x, z, 0.32);
}
