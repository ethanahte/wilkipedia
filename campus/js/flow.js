// The air the island's particles sit in (Ethan 2026-12-12: the cursor should move them naturally, no circle, no
// pull between them). A tiny 2D fluid over the screen, run on the CPU: the cursor stirs it, the stir is advected
// and kept divergence-free (so points are swirled, never squeezed together), and it calms down. The particles read
// a displacement field from it: how far the air has carried each spot, which drifts back to nothing over about three seconds.

import * as THREE from 'three';

const NX = 96, NY = 60, N = NX * NY;
const at = (x, y) => y * NX + x;

export function makeFlow() {
  let u = new Float32Array(N), v = new Float32Array(N), u2 = new Float32Array(N), v2 = new Float32Array(N);
  let dx = new Float32Array(N), dy = new Float32Array(N), dx2 = new Float32Array(N), dy2 = new Float32Array(N);
  const p = new Float32Array(N), div = new Float32Array(N);
  const data = new Float32Array(N * 4);
  const tex = new THREE.DataTexture(data, NX, NY, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;

  // sample a field at a point in cell units (bilinear, clamped at the edges)
  const sample = (f, x, y) => {
    x = Math.min(NX - 1.001, Math.max(0, x)); y = Math.min(NY - 1.001, Math.max(0, y));
    const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
    return (f[at(i, j)] * (1 - s) + f[at(i + 1, j)] * s) * (1 - t) + (f[at(i, j + 1)] * (1 - s) + f[at(i + 1, j + 1)] * s) * t;
  };

  let active = 0;
  const flow = {
    tex, size: new THREE.Vector2(NX, NY),
    get on() { return active > 0; },   // (still air: the particles needn't read it)
    // the cursor moved from a to b (NDC), over dt seconds, on a screen of this aspect
    stir(a, b, dt, aspect) {
      const mx = (b.x - a.x) / Math.max(dt, 1e-3), my = (b.y - a.y) / Math.max(dt, 1e-3);
      const sp = Math.hypot(mx, my);
      if (sp < 0.02) return;
      const k = Math.min(1, 3 / sp) * 0.6;   // (a very fast flick doesn't throw everything off the screen)
      const steps = Math.max(1, Math.ceil(Math.hypot((b.x - a.x) * NX, (b.y - a.y) * NY) / 2));
      const R = 0.08, R2 = R * R;
      for (let s = 1; s <= steps; s++) {
        const cx = a.x + (b.x - a.x) * (s / steps), cy = a.y + (b.y - a.y) * (s / steps);
        const gx = (cx * 0.5 + 0.5) * NX - 0.5, gy = (cy * 0.5 + 0.5) * NY - 0.5;
        const rx = Math.ceil(R / aspect * NX), ry = Math.ceil(R * NY);
        for (let y = Math.max(0, Math.floor(gy - ry)); y <= Math.min(NY - 1, Math.ceil(gy + ry)); y++) {
          for (let x = Math.max(0, Math.floor(gx - rx)); x <= Math.min(NX - 1, Math.ceil(gx + rx)); x++) {
            const ex = ((x - gx) / NX) * 2 * aspect, ey = ((y - gy) / NY) * 2;
            const w = Math.exp(-(ex * ex + ey * ey) / R2) / steps;
            u[at(x, y)] += mx * k * w; v[at(x, y)] += my * k * w;
          }
        }
      }
      active = 4;
    },
    step(dt) {
      if (active <= 0) return;
      dt = Math.min(dt, 1 / 30);
      const sx = (NX / 2) * dt, sy = (NY / 2) * dt;   // NDC per second → cells this step
      // carry the stir and the displacement along with the air
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        const i = at(x, y), bx = x - u[i] * sx, by = y - v[i] * sy;
        u2[i] = sample(u, bx, by); v2[i] = sample(v, bx, by);
        dx2[i] = sample(dx, bx, by); dy2[i] = sample(dy, bx, by);
      }
      [u, u2] = [u2, u]; [v, v2] = [v2, v]; [dx, dx2] = [dx2, dx]; [dy, dy2] = [dy2, dy];
      // keep it divergence-free: it swirls round, never piles points up or pulls them in
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        const l = u[at(Math.max(0, x - 1), y)], r = u[at(Math.min(NX - 1, x + 1), y)];
        const d = v[at(x, Math.max(0, y - 1))], t = v[at(x, Math.min(NY - 1, y + 1))];
        div[at(x, y)] = 0.5 * (r - l + t - d); p[at(x, y)] = 0;
      }
      for (let k = 0; k < 18; k++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        p[at(x, y)] = (p[at(Math.max(0, x - 1), y)] + p[at(Math.min(NX - 1, x + 1), y)] + p[at(x, Math.max(0, y - 1))] + p[at(x, Math.min(NY - 1, y + 1))] - div[at(x, y)]) / 4;
      }
      const calm = Math.exp(-dt * 3.2), back = Math.exp(-dt * 0.9);   // (the air stops quickly, not sticky: Ethan 2026-12-14, it felt like 年糕; the grains then take ~3 s to settle home, Ethan the same day: "go back time longer")
      let energy = 0;
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        const i = at(x, y);
        u[i] = (u[i] - 0.5 * (p[at(Math.min(NX - 1, x + 1), y)] - p[at(Math.max(0, x - 1), y)])) * calm;
        v[i] = (v[i] - 0.5 * (p[at(x, Math.min(NY - 1, y + 1))] - p[at(x, Math.max(0, y - 1))])) * calm;
        // how far the air has carried this spot, drifting slowly home
        dx[i] = (dx[i] + u[i] * dt) * back; dy[i] = (dy[i] + v[i] * dt) * back;
        const m = Math.hypot(dx[i], dy[i]);
        if (m > 0.11) { dx[i] *= 0.11 / m; dy[i] *= 0.11 / m; }
        energy += Math.abs(u[i]) + Math.abs(v[i]) + m * 20;
      }
      // a soft blur on what the particles read, so neighbouring grains move together (no seams or stripes)
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        let sx2 = 0, sy2 = 0, n = 0;
        for (let j = -1; j <= 1; j++) for (let i2 = -1; i2 <= 1; i2++) {
          const xx = x + i2, yy = y + j;
          if (xx < 0 || yy < 0 || xx >= NX || yy >= NY) continue;
          const w = (i2 || j) ? 1 : 2; sx2 += dx[at(xx, yy)] * w; sy2 += dy[at(xx, yy)] * w; n += w;
        }
        data[at(x, y) * 4] = sx2 / n; data[at(x, y) * 4 + 1] = sy2 / n;
      }
      tex.needsUpdate = true;
      if (energy < 0.01) active -= dt; else active = 4;
      if (active <= 0) { data.fill(0); dx.fill(0); dy.fill(0); u.fill(0); v.fill(0); tex.needsUpdate = true; }
    },
  };
  return flow;
}
