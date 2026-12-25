// Night, just after sunset (Ethan 2026-12-24: the old one was "太生硬太暗", its sky had no detail; his reference is norio's
// Tokyo platform at 17:24, where the lamps are already on and the sky still glows). The sky keeps an afterglow in the
// south-west, where the sun went down, with a full moon coming up opposite it; every lamp on campus really lights what's round it
// (ground, walls, leaves, from the right side), and the lit windows have a room behind them.

import * as THREE from 'three';

export const MOON = new THREE.Vector3(0.66, 0.4, -0.66).normalize();       // straight across from the sunset, as a full moon is
export const NIGHT = { value: 0 };                                         // 0 day … 1 night; main.js eases it

// What colour the sky is that way (life.js draws it; windows and water mirror it).
export const DUSK = `
vec3 nLin(vec3 c){ return pow(c, vec3(2.2)); }
float duskWest(vec3 d){ return dot(normalize(d.xz + 1e-4), vec2(-0.7071, 0.7071)) * 0.5 + 0.5; }
vec3 duskSky(vec3 d){
  float h = max(d.y, 0.0), w = duskWest(d);
  vec3 c = mix(nLin(vec3(0.40, 0.45, 0.64)), nLin(vec3(0.24, 0.33, 0.57)), smoothstep(0.0, 0.26, h));
  c = mix(c, nLin(vec3(0.11, 0.17, 0.38)), smoothstep(0.18, 0.9, h));
  c = mix(c, nLin(vec3(0.60, 0.43, 0.58)), w * w * (1.0 - smoothstep(0.04, 0.5, h)) * 0.75);
  c = mix(c, nLin(vec3(0.97, 0.60, 0.43)), pow(w, 4.0) * (1.0 - smoothstep(0.0, 0.27, h)) * 0.9);
  c = mix(c, nLin(vec3(1.0, 0.82, 0.55)) * 1.15, pow(w, 9.0) * (1.0 - smoothstep(0.0, 0.11, h)) * 0.85);
  return mix(c, nLin(vec3(0.52, 0.43, 0.60)), (1.0 - w) * (1.0 - w) * smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(0.12, 0.34, h)) * 0.55);   // the pink band across from the sunset
}
`;

// ── every lamp's light, on everything ──
// A map of the campus in 2 m squares says which lamps (up to four) reach each square, so all of them shine at once and
// each surface works out only its own few.
const CELL = 2, REACH = 2.7;
export const LAMPS = { map: { value: null }, org: { value: new THREE.Vector2() } };
// (one texture for both, since the ground's material has no room for two: the squares, and the lamps themselves in its last row)
LAMPS.build = (lights, { x0, z0, x1, z1 }) => {
  const L = lights.slice(0, 255), w = Math.max(L.length, Math.ceil((x1 - x0) / CELL)), h = Math.ceil((z1 - z0) / CELL), at = new Float32Array(w * (h + 1) * 4).fill(255), best = new Float32Array(w * h * 4);
  L.forEach(([x, z, y, r], n) => {
    const R = r * REACH + CELL;
    for (let j = Math.max(0, Math.floor((z - R - z0) / CELL)); j <= Math.min(h - 1, (z + R - z0) / CELL); j++) for (let i = Math.max(0, Math.floor((x - R - x0) / CELL)); i <= Math.min(w - 1, (x + R - x0) / CELL); i++) {
      const d = Math.hypot(x0 + (i + 0.5) * CELL - x, z0 + (j + 0.5) * CELL - z); if (d > R) continue;
      const k = (j * w + i) * 4, v = y * y / (d * d + 1) * (1 - d / R) + 1e-6;
      let s = 0; while (s < 4 && best[k + s] >= v) s++;
      if (s === 4) continue;
      for (let q = 3; q > s; q--) { best[k + q] = best[k + q - 1]; at[k + q] = at[k + q - 1]; }
      best[k + s] = v; at[k + s] = n;
    }
    at.set([x, z, y, r], (h * w + n) * 4);
  });
  const t = LAMPS.map.value = new THREE.DataTexture(at, w, h + 1, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  LAMPS.org.value.set(x0, z0);
};
LAMPS.build([[0, 0, 1, 0]], { x0: 0, z0: 0, x1: CELL, z1: CELL });
export const nightUniforms = { uNight: NIGHT, tLampAt: LAMPS.map, uLampOrg: LAMPS.org };

export const LAMP_FNS = `uniform float uNight; uniform highp sampler2D tLampAt; uniform vec2 uLampOrg;
${DUSK}
vec3 gLampSheen;
// p, n: the point and which way it faces, v: toward the eye. Leaves take light from both sides.
vec3 lampLight(vec3 p, vec3 n, vec3 v, float shine, float leafy){
  gLampSheen = vec3(0.0);
  if (uNight <= 0.0) return vec3(0.0);
  vec3 sum = vec3(0.30, 0.125, 0.085) * max(dot(n, vec3(-0.68, 0.27, 0.68)), 0.0) * 0.34;        // the last of the sunset on what faces it
  ivec2 c = ivec2(floor((p.xz - uLampOrg) / ${CELL.toFixed(1)}));
  ivec2 T = textureSize(tLampAt, 0) - ivec2(0, 1);
  if (all(greaterThanEqual(c, ivec2(0))) && all(lessThan(c, T))) {
    vec4 at = texelFetch(tLampAt, c, 0);
    for (int i = 0; i < 4; i++) {
      int k = int(at[i] + 0.5); if (k > 254) break;
      vec4 L = texelFetch(tLampAt, ivec2(k, T.y), 0);
      vec3 l = vec3(L.x, L.z, L.y) - p; float d2 = dot(l, l) + 0.03, d = sqrt(d2), q = d / (L.w * ${REACH.toFixed(1)}); l /= d;
      if (q >= 1.0) continue;
      float e = L.z * L.z / d2, low = step(L.z, 4.0), win = 1.0 - q * q * q * q;
      e = mix(1.9, 0.58, low) * e / (1.0 + e * 0.4) * win * win * (1.0 - smoothstep(mix(2.0, 0.3, low), mix(7.0, 1.2, low), p.y - L.z));   // (its shade keeps it from shining up)
      float nd = dot(n, l);
      vec3 tone = mix(vec3(1.0, 0.51, 0.25), vec3(1.0, 0.60, 0.36), fract(float(k) * 0.618));
      sum += tone * e * (mix(max((nd + 0.15) / 1.15, 0.0), 0.35 + 0.45 * abs(nd), leafy) + 0.07);
      gLampSheen += tone * e * pow(max(dot(n, normalize(l + v)), 0.0), shine);
    }
  }
  gLampSheen *= uNight;
  return sum * uNight;
}
`;

// ── a lit window ──
// Behind the pane there's a plain room (walls, floor, a ceiling with rows of light panels), found by following the look
// through the glass, so it shifts as you walk past. Some rooms are dark, some blinds are part way down.
export const ROOM_FNS = `
float rmHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 roomGlow(vec3 p, vec3 n){
  vec3 e = p - cameraPosition, d = normalize(e); bool sx = abs(n.x) > abs(n.z);
  float dd = max(sx ? abs(d.x) : abs(d.z), 0.05), t = sx ? p.z : p.x;
  vec2 S = vec2(7.2, 4.6), q = vec2(t, p.y) / S, id = floor(q), f = (q - id) * S, v = vec2(sx ? d.z : d.x, d.y) / dd;
  vec3 key = vec3(id + 40.0, floor((sx ? p.x : p.z) / 5.0) + (sx ? 90.0 : 40.0));
  float r = rmHash(key), r2 = rmHash(key + 7.3), H = 3.7, D = 6.5;
  f.y = min(f.y, H - 0.02);
  float tx = v.x > 0.0 ? (S.x - f.x) / max(v.x, 1e-3) : f.x / max(-v.x, 1e-3), ty = v.y > 0.0 ? (H - f.y) / max(v.y, 1e-3) : f.y / max(-v.y, 1e-3), hit = min(D, min(tx, ty));
  vec2 h = f + v * hit; vec3 c;
  if (hit == ty && v.y > 0.0) {
    vec2 g = vec2(fract(h.x / 2.4), fract(hit / 2.1));
    c = vec3(0.62) + 2.0 * smoothstep(0.24, 0.3, g.x) * (1.0 - smoothstep(0.7, 0.76, g.x)) * smoothstep(0.36, 0.42, g.y) * (1.0 - smoothstep(0.6, 0.66, g.y));
  } else if (hit == ty) c = vec3(0.24, 0.2, 0.17);
  else if (hit == D) {
    c = vec3(0.6, 0.57, 0.5) * mix(0.7, 1.05, h.y / H);
    vec2 b = abs(h - vec2(3.6, 1.75)); c = mix(c, vec3(0.88, 0.9, 0.92), step(b.x, 1.7) * step(b.y, 0.6));          // a board on the far wall
  } else c = vec3(0.5, 0.46, 0.4) * mix(0.65, 1.0, h.y / H);
  c = mix(c * (1.0 - hit * 0.045), vec3(0.62, 0.57, 0.5), smoothstep(45.0, 110.0, length(e)));
  float bl = rmHash(vec3(floor(t / 1.7) + 31.0, id.y, key.z)), drop = bl > 0.62 ? H * mix(0.35, 0.8, r2) : H + 1.0;
  c = mix(c, vec3(0.78, 0.7, 0.56) * (0.86 + 0.14 * smoothstep(0.2, 0.5, abs(fract(p.y * 12.0) - 0.5))), smoothstep(drop - 0.01, drop + 0.01, f.y));
  vec3 tone = mix(vec3(1.0, 0.49, 0.23), vec3(1.0, 0.66, 0.42), r2) * 2.0;
  return c * tone * (r < 0.2 ? 0.07 : mix(0.75, 1.25, r));
}
`;
