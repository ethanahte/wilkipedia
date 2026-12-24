// Where the creek leaves the island at each end, and the concrete spout its channel runs out on (water.js draws
// it; island.js cuts the rim round it).

import { CREEK, ISLAND, ISLAND_C } from './layout.js';

function creekExits() {
  const out = [];
  const P = CREEK.pts;
  for (let i = 0; i < ISLAND.length; i++) {
    const [ax, az] = ISLAND[i], [bx, bz] = ISLAND[(i + 1) % ISLAND.length];
    for (let k = 0; k < P.length - 1; k++) {
      const [cx, cz] = P[k], [dx, dz] = P[k + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      let nx = x - ISLAND_C.x, nz = z - ISLAND_C.z; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
      out.push({ x, z, nx, nz, south: z > ISLAND_C.z });
    }
  }
  return out;
}

// ── the spouts: at each end of the creek, its direction there and how far the channel must run to clear the rim ──
export const SPOUTS = creekExits().map((e) => {
  const P = CREEK.pts, C = e.south ? CREEK.south : CREEK;
  let k = 0; while (k < P.length - 2 && P[k + 1][1] < e.z) k++;
  let dx = P[k + 1][0] - P[k][0], dz = P[k + 1][1] - P[k][1]; const l = Math.hypot(dx, dz) * (e.south ? 1 : -1); dx /= l; dz /= l;
  // the furthest the rim gets, along the channel, anywhere across its width
  let far = 0;
  for (let i = 0; i < ISLAND.length; i++) for (let s = 0; s < 1; s += 0.1) {
    const [ax, az] = ISLAND[i], [bx, bz] = ISLAND[(i + 1) % ISLAND.length];
    const x = ax + (bx - ax) * s - e.x, z = az + (bz - az) * s - e.z, u = x * dx + z * dz, v = -x * dz + z * dx;
    if (Math.abs(v) < C.top + 1 && Math.abs(u) < 40) far = Math.max(far, u);
  }
  return { x: e.x, z: e.z, dx, dz, C, far: far + 1.2, south: e.south };
});
