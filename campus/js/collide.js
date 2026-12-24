// Walking rules: go anywhere (Ethan 2026-12-24, "like the early GTA").
//
//   colliders  things you bump into: polygons (walls, planters, tables, fences) and circles (trunks, poles).
//              Each has a TOP: with your feet at or above it you're over it or standing on it, so nothing is an
//              endless invisible wall. Polygons can all be climbed (controls.js); trunks and poles can't.
//   base       the ground itself: 0, the creek's channel and its culvert, the pool, and nothing past the rim.
//   heights    surfaces given as functions (the stage, the lawns' mounds, the P building's terrace).
//   floors     every flat top in the merged geometry (roofs, tables, bleachers, bridge decks), indexed the first
//              time you go in. You stand on the highest one within a step of your feet, so the same spot can be
//              on a bridge or under it.

const CELL = 10;
const grid = new Map();
const heights = [];          // functions (x, z) => height | null
export const STEP = 0.46;

function cells(x0, z0, x1, z1, fn) {
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) fn(`${i},${j}`);
}
function insert(c, x0, z0, x1, z1) {
  cells(x0, z0, x1, z1, (k) => { let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(c); });
}

// (climb: false for something you can hop over but not climb onto, like a bush)
export function addCircle(x, z, r, top = Infinity, { climb = true, foot = -Infinity } = {}) { insert({ t: 'c', x, z, r, top, foot, edge: climb ? top : Infinity }, x - r, z - r, x + r, z + r); }
// top: how high it is (left out: read off the geometry the first time it matters). edge: what you climb over to get
// on it, when that's higher (a roof's parapet).
export function addPoly(pts, top, edge = top, foot = -Infinity) {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  insert({ t: 'p', pts, top, edge, foot }, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
}
export function addBox(x0, z0, x1, z1, top) { addPoly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], top); }
// A rotated box from its centre.
export function addOBB(cx, cz, w, d, rot, top) {
  const c = Math.cos(rot), s = Math.sin(rot);
  addPoly([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]), top);
}
// A thin wall/fence between two points.
// (foot: what it stands on, when you can pass underneath: a bridge's railing)
export function addSegment(x0, z0, x1, z1, t = 0.2, top, foot) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * t / 2, nz = (dx / l) * t / 2;
  addPoly([[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]], top, top, foot);
}
// Tall grass and flax: nothing you bump into, but wading through it slows you (controls.js).
const brush = new Map();
export function addBrush(x, z, r, y0, y1) { const c = { x, z, r, y0, y1 }; cells(x - r, z - r, x + r, z + r, (k) => { let a = brush.get(k); if (!a) brush.set(k, (a = [])); a.push(c); }); }
export function brushAt(x, z, y) {
  for (const c of brush.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) if (y < c.y1 - 0.2 && y > c.y0 - 1 && Math.hypot(x - c.x, z - c.z) < c.r) return 1;
  return 0;
}
export function addHeight(fn) { heights.push(fn); }

let base = () => 0;
export function setBase(fn) { base = fn; }
let water = () => null;
export function setWater(fn) { water = fn; }
export const waterAt = (x, z, y = 0) => water(x, z, y);      // the water's surface there, or null

// ── floors: flat tops from the merged meshes, in 2 m cells ──
const FC = 2, floors = new Map(), tri = [];
const SOLID = new Set(['flat', 'stucco', 'roof', 'metal', 'solar', 'siding', 'mosaic']);
let jobs = [];
export function queueFloors(meshes) { jobs = meshes.filter((m) => SOLID.has(m.name.split('|')[0])); }
// Index a few more meshes (all of them with no limit); called each frame while you fly in, finished as you land.
export function indexFloors(ms = Infinity) {
  const t0 = performance.now();
  while (jobs.length && performance.now() - t0 < ms) {
    const m = jobs.pop(), P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
    const min = m.name.startsWith('metal') ? 0.5 : 0.985;    // (vaulted and gabled metal roofs slope)
    for (let i = 0; i < P.length; i += 9) {
      if (N[i + 1] < min) continue;
      const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3], by = P[i + 4], bz = P[i + 5], cx = P[i + 6], cy = P[i + 7], cz = P[i + 8];
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 0.004 || Math.max(ay, by, cy) < 0.03) continue;
      const k = tri.length;
      tri.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      const i1 = Math.floor(Math.max(ax, bx, cx) / FC), j1 = Math.floor(Math.max(az, bz, cz) / FC);
      for (let u = Math.floor(Math.min(ax, bx, cx) / FC); u <= i1; u++) for (let v = Math.floor(Math.min(az, bz, cz) / FC); v <= j1; v++) {
        const key = u * 4096 + v; let a = floors.get(key); if (!a) floors.set(key, (a = [])); a.push(k);
      }
    }
  }
  return !jobs.length;
}
function eachFloor(x, z, fn) {
  for (const k of floors.get(Math.floor(x / FC) * 4096 + Math.floor(z / FC)) || []) {
    const ax = tri[k], az = tri[k + 2], ux = tri[k + 3] - ax, uz = tri[k + 5] - az, vx = tri[k + 6] - ax, vz = tri[k + 8] - az;
    const det = ux * vz - vx * uz, px = x - ax, pz = z - az;
    const s = (px * vz - vx * pz) / det, t = (ux * pz - px * uz) / det;
    if (s < -1e-4 || t < -1e-4 || s + t > 1.0002) continue;
    fn(tri[k + 1] + s * (tri[k + 4] - tri[k + 1]) + t * (tri[k + 7] - tri[k + 1]));
  }
}

// What you'd stand on at (x, z) with your feet at y.
export function heightAt(x, z, y = 0) {
  let h = base(x, z, y);
  if (h < -500) return h;                                     // past the rim: nothing
  for (const f of heights) { const v = f(x, z); if (v != null) h = Math.max(h, v); }
  eachFloor(x, z, (v) => { if (v > h && v <= y + STEP) h = v; });
  return h;
}
// A solid top between knee and chest height there (a table, a low wall): it's in the way. Its height, or null.
export function lowTop(x, z, y) {
  let h = null;
  eachFloor(x, z, (v) => { if (v > y + STEP && v < y + 1.3 && (h == null || v > h)) h = v; });
  return h;
}
function topOf(c) {
  if (c.top === undefined) {
    if (jobs.length || !tri.length) return Infinity;          // not indexed yet: solid
    // the lowest real surface over the middle of it (not the roof it may stand under); rails and pickets have
    // no flat top, and are waist high
    const n = c.pts.length, mx = c.pts.reduce((a, p) => a + p[0], 0) / n, mz = c.pts.reduce((a, p) => a + p[1], 0) / n;
    let top = 0;
    for (const [x, z] of [[mx, mz], ...c.pts.map((p) => [mx + (p[0] - mx) * 0.8, mz + (p[1] - mz) * 0.8])]) {
      let lo = Infinity; eachFloor(x, z, (v) => { if (v > 0.2 && v < lo) lo = v; });
      if (lo < Infinity) top = Math.max(top, lo);
    }
    c.top = c.edge = top || 1.1;
  }
  return c.top;
}
// How high you'd have to climb to get onto or over whatever is at (x, z): null if nothing there, Infinity if you can't.
export function climbTop(x, z, y, r = 0.2) {
  let h = null;
  cells(x - r, z - r, x + r, z + r, (k) => {
    for (const c of grid.get(k) || []) {
      if (topOf(c) <= y + STEP || c.foot > y + 1.7) continue;
      if (c.t === 'c' ? Math.hypot(x - c.x, z - c.z) < c.r + r : inside(x, z, c.pts) || nearest(x, z, c.pts).d < r) h = Math.max(h ?? 0, c.edge);
    }
  });
  const l = lowTop(x, z, y); if (l != null) h = Math.max(h ?? 0, l);
  const g = base(x, z, y); if (g > y + STEP) h = Math.max(h ?? g, g);
  return h;
}

function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return [ax + dx * t, az + dz * t];
}

function inside(px, pz, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[i], [bx, bz] = P[j];
    if ((az > pz) !== (bz > pz) && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) c = !c;
  }
  return c;
}
function nearest(x, z, P) {
  let q = null, d = Infinity;
  for (let i = 0; i < P.length; i++) {
    const w = closestOnSeg(x, z, ...P[i], ...P[(i + 1) % P.length]), e = Math.hypot(x - w[0], z - w[1]);
    if (e < d) { d = e; q = w; }
  }
  return { q, d };
}

// Push a circle (pos.x, pos.z, radius r) out of everything it overlaps that
// stands higher than its feet (y) can step.
export function resolve(pos, r, y = 0) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    const seen = new Set();
    cells(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (k) => {
      for (const c of grid.get(k) || []) {
        if (seen.has(c)) continue;
        seen.add(c);
        if (topOf(c) <= y + STEP || c.foot > y + 1.7) continue;
        if (c.t === 'c') {
          const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
          if (d < m) { const k2 = d > 1e-6 ? (m - d) / d : 1; pos.x += dx * k2; pos.z += dz * k2; moved = true; }
        } else {
          const P = c.pts;
          const { q: best, d: bd } = nearest(pos.x, pos.z, P);
          const isIn = inside(pos.x, pos.z, P);
          if (isIn || bd < r) {
            let nx = pos.x - best[0], nz = pos.z - best[1];
            const l = Math.hypot(nx, nz) || 1;
            nx /= l; nz /= l;
            if (isIn) { nx = -nx; nz = -nz; }
            const push = isIn ? bd + r : r - bd;
            pos.x += nx * push; pos.z += nz * push; moved = true;
          }
        }
      }
    });
    if (!moved) break;
  }
}
