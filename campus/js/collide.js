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
//   walls      every upright face in the same geometry that no collider already covers (a wall's thick piers, a
//              trunk, a post, a sign), so whatever you can see, you bump into. Nothing has to be listed by hand.
//   ceilings   and every underside, so a jump stops at a canopy.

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
const SOLID = new Set(['flat', 'conc', 'stucco', 'panel', 'plaster', 'pine', 'roof', 'metal', 'solar', 'siding', 'mosaic', 'bark', 'coat', 'steel']);
const WALLS = new Set([...SOLID, 'glass', 'teal', 'louver', 'brick', 'fence']);
const ceils = new Map(), under = [];       // undersides, stored like the floors
const walls = new Map(), seg = [];         // ax, az, bx, bz, foot, top — by the same 2 m cells
function put(map, k, x0, z0, x1, z1) {
  const i1 = Math.floor(x1 / FC), j1 = Math.floor(z1 / FC);
  for (let u = Math.floor(x0 / FC); u <= i1; u++) for (let v = Math.floor(z0 / FC); v <= j1; v++) {
    const key = u * 4096 + v; let a = map.get(key); if (!a) map.set(key, (a = [])); a.push(k);
  }
}
// Does a collider made by hand already stand for this bit of wall, all the way up? (One with no
// top of its own takes its height from the floors, so it can't be trusted for what stands on it.)
function covered(x, z, foot, top) {
  for (const c of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) {
    if (c.foot > foot + 0.2 || !(c.top >= top - 0.7)) continue;
    if (c.t === 'c' ? Math.hypot(x - c.x, z - c.z) < c.r + 0.1 : inside(x, z, c.pts) || nearest(x, z, c.pts).d < 0.1) return true;
  }
  return false;
}
function addWall(P, i) {
  const y0 = Math.min(P[i + 1], P[i + 4], P[i + 7]), y1 = Math.max(P[i + 1], P[i + 4], P[i + 7]);
  if (y1 - y0 < 0.45) return;
  // an upright triangle seen from above is a line: its two furthest corners
  let best = -1, a = 0, b = 3;
  for (const [p, q] of [[0, 3], [3, 6], [6, 0]]) { const l = (P[i + p] - P[i + q]) ** 2 + (P[i + p + 2] - P[i + q + 2]) ** 2; if (l > best) { best = l; a = p; b = q; } }
  const ax = P[i + a], az = P[i + a + 2], bx = P[i + b], bz = P[i + b + 2];
  if ([0.1, 0.5, 0.9].every((t) => covered(ax + (bx - ax) * t, az + (bz - az) * t, y0, y1))) return;
  const k = seg.length; seg.push(ax, az, bx, bz, y0, y1);
  put(walls, k, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
}
// The walls within r of (x, z) that are in the way of feet at y: fn(index, nearest point on it, how far)
function eachWall(x, z, r, y, fn) {
  const i1 = Math.floor((x + r) / FC), j1 = Math.floor((z + r) / FC);
  for (let u = Math.floor((x - r) / FC); u <= i1; u++) for (let v = Math.floor((z - r) / FC); v <= j1; v++) for (const k of walls.get(u * 4096 + v) || []) {
    if (seg[k + 5] <= y + STEP || seg[k + 4] > y + 1.7) continue;
    const q = closestOnSeg(x, z, seg[k], seg[k + 1], seg[k + 2], seg[k + 3]), d = Math.hypot(x - q[0], z - q[1]);
    if (d < r) fn(k, q, d);
  }
}
// Things that move (doors and gates, interact.js): { ax, az, bx, bz, y0, y1, on }, each a line you can't pass while it's on.
export const LIVE = [];
function eachLive(x, z, r, y, fn) {
  for (const w of LIVE) {
    if (!w.on || w.y1 <= y + STEP || w.y0 > y + 1.7) continue;
    const q = closestOnSeg(x, z, w.ax, w.az, w.bx, w.bz), d = Math.hypot(x - q[0], z - q[1]);
    if (d < r) fn(w, q, d);
  }
}
const jobs = [];
// slope: how level a top must be to count as somewhere to stand (its normal's y)
export function queueFloors(meshes, slope = 0.985) { for (const m of meshes) if (WALLS.has(m.name.split('|')[0])) jobs.push([m, slope]); }
// Index a few more meshes (all of them with no limit); called each frame while you fly in, finished as you land.
export function indexFloors(ms = Infinity) {
  const t0 = performance.now();
  while (jobs.length && performance.now() - t0 < ms) {
    const [m, slope] = jobs.pop(), P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
    const min = m.name.startsWith('metal') ? 0.5 : slope;    // (vaulted and gabled metal roofs slope)
    const flat = SOLID.has(m.name.split('|')[0]);
    for (let i = 0; i < P.length; i += 9) {
      const up = N[i + 1];
      if (up < 0.2 && up > -0.2) { addWall(P, i); continue; }
      if (!flat || (up < min && up > -0.8)) continue;
      const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3], by = P[i + 4], bz = P[i + 5], cx = P[i + 6], cy = P[i + 7], cz = P[i + 8];
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 0.004 || Math.max(ay, by, cy) < 0.03) continue;
      if (up < 0) {
        if (Math.abs(det) < 0.2 || Math.min(ay, by, cy) < 1.8) continue;
        const k = under.length; under.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        put(ceils, k, Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz));
        continue;
      }
      const k = tri.length;
      tri.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      put(floors, k, Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz));
    }
  }
  return !jobs.length;
}
function eachFloor(x, z, fn, map = floors, T = tri) {
  for (const k of map.get(Math.floor(x / FC) * 4096 + Math.floor(z / FC)) || []) {
    const ax = T[k], az = T[k + 2], ux = T[k + 3] - ax, uz = T[k + 5] - az, vx = T[k + 6] - ax, vz = T[k + 8] - az;
    const det = ux * vz - vx * uz, px = x - ax, pz = z - az;
    const s = (px * vz - vx * pz) / det, t = (ux * pz - px * uz) / det;
    if (s < -1e-4 || t < -1e-4 || s + t > 1.0002) continue;
    fn(T[k + 1] + s * (T[k + 4] - T[k + 1]) + t * (T[k + 7] - T[k + 1]));
  }
}
// The underside over your head, for feet at y (Infinity in the open).
export function ceilingAt(x, z, y) {
  let c = Infinity;
  eachFloor(x, z, (v) => { if (v > y + 1.5 && v < c) c = v; }, ceils, under);
  return c;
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
  // walls read off the geometry: up to the top of what's stacked there, if it's wide enough to be a wall and not a pole
  const near = []; eachWall(x, z, r, y, (k) => near.push(k));
  if (near.length) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, t = y + STEP;
    for (const k of near.sort((a, b) => seg[a + 4] - seg[b + 4])) {
      x0 = Math.min(x0, seg[k], seg[k + 2]); x1 = Math.max(x1, seg[k], seg[k + 2]); z0 = Math.min(z0, seg[k + 1], seg[k + 3]); z1 = Math.max(z1, seg[k + 1], seg[k + 3]);
      if (seg[k + 4] <= t + 0.3) t = Math.max(t, seg[k + 5]);
    }
    h = Math.max(h ?? 0, Math.hypot(x1 - x0, z1 - z0) > 1 || t < y + 1.6 ? t : Infinity);
  }
  eachLive(x, z, r, y, (w) => { h = Math.max(h ?? 0, w.y1); });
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

// Is anything solid within r of (x, z), for feet at y?
export function hits(x, z, r, y = 0) {
  let h = false;
  cells(x - r, z - r, x + r, z + r, (k) => {
    if (!h) for (const c of grid.get(k) || []) {
      if (topOf(c) <= y + STEP || c.foot > y + 1.7) continue;
      if (c.t === 'c' ? Math.hypot(x - c.x, z - c.z) < c.r + r : inside(x, z, c.pts) || nearest(x, z, c.pts).d < r) { h = true; break; }
    }
  });
  if (!h) { eachWall(x, z, r, y, () => { h = true; }); eachLive(x, z, r, y, () => { h = true; }); }
  return h;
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
    eachWall(pos.x, pos.z, r, y, (k) => {                    // (measured afresh: the last one may have pushed you)
      const q = closestOnSeg(pos.x, pos.z, seg[k], seg[k + 1], seg[k + 2], seg[k + 3]), dx = pos.x - q[0], dz = pos.z - q[1], d = Math.hypot(dx, dz);
      if (d < r && d > 1e-6) { pos.x += (dx / d) * (r - d); pos.z += (dz / d) * (r - d); moved = true; }
    });
    eachLive(pos.x, pos.z, r, y, (w, q, d) => { if (d > 1e-6) { pos.x += ((pos.x - q[0]) / d) * (r - d); pos.z += ((pos.z - q[1]) / d) * (r - d); moved = true; } });
    if (!moved) break;
  }
}
