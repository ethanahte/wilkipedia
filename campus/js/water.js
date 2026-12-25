// The creek, its waterfalls and the pool as real water (Ethan 2026-12-24: they looked like a pasted-on
// picture), and the ground under and round them, so you can go in (Ethan: "go anywhere you want").
//
//   channel()   the creek's cross-section at a point: how far from its middle, how deep
//   ground      0 on land, the channel, the culvert's tunnel, the pool's basin, nothing past the rim
//   creek       see-through water: what is really behind it is copied off the picture just before it is drawn (grab()),
//               bent through the ripples, tinted by how much water it is seen through, with the sun's web on the bed;
//               and what is really round it (banks, fences, trees, bridges) is mirrored by following the ray through
//               that same picture. On Low and in pixel style a plain see-through surface instead.
//   falls       at each end the channel runs out past the rim as a concrete spout and the water tips over: a glassy
//               tongue at the lip, then white strands that stretch as they speed up and tear apart, drops and mist
//   pool        a basin with lane lines under clear water
//
// Every shader writes zero (alpha 0) to the normal/depth target, so water is never inked.

import * as THREE from 'three';
import { CREEK, creekAt, ISLAND, FIELDS } from './layout.js';
import { distToLine, inPoly } from './geo.js';
import { gbuffer, TOON, DAY, PIXEL, REAL } from './toon.js';
import { setBase, setWater } from './collide.js';
import { SPOUTS } from './spouts.js';
import { PT } from './island.js';

const DEEP = 0.45;                                  // the creek's depth over its bed (metres)
const POOL = { y: -0.1, floor: -1.8 };
const [c0, c1] = CREEK.culvert;
const [[px0, pz0], , [px1, pz1]] = FIELDS.pool.water;
const inPool = (x, z) => x > px0 && x < px1 && z > pz0 && z < pz1;

const spoutAt = (x, z) => SPOUTS.find((s) => {
  const u = (x - s.x) * s.dx + (z - s.z) * s.dz, v = -(x - s.x) * s.dz + (z - s.z) * s.dx;
  return u > -1 && u < s.far && Math.abs(v) < s.C.top;
});
export const onLand = (x, z) => inPoly(x, z, ISLAND) || !!spoutAt(x, z);

// { d: metres from the creek's middle, top, bottom, depth }, or null when you're nowhere near it
export function channel(x, z) {
  if (Math.abs(x - CREEK.x) > 60) return null;
  const d = distToLine(x, z, CREEK.pts), C = creekAt(z);
  return d < C.top ? { d, ...C } : null;
}
const tunnel = (z) => { const k = (z - c0) / (c1 - c0); return { half: CREEK.bottom + (CREEK.south.bottom - CREEK.bottom) * k, floor: -CREEK.depth + (CREEK.depth - CREEK.south.depth) * k }; };
const TUNNEL_TOP = -0.5;
export const inTunnel = (x, z, y) => z > c0 && z < c1 && y < -1.2 && Math.abs(x - CREEK.x) < 3;

setBase((x, z, y) => {
  if (!onLand(x, z)) return -1000;
  if (inPool(x, z)) return POOL.floor;
  const c = channel(x, z);
  if (!c) return 0;
  if (z > c0 && z < c1) {
    if (y > -1.2) return 0;                                   // on the ground over the culvert
    const t = tunnel(z); return c.d < t.half - 0.25 ? t.floor : 0;
  }
  return c.d < c.bottom ? -c.depth : -c.depth * (c.top - c.d) / (c.top - c.bottom);
});
setWater((x, z, y) => {
  if (inPool(x, z)) return POOL.y;
  if (!onLand(x, z)) return null;
  const c = channel(x, z); if (!c) return null;
  if (z > c0 && z < c1) return y < -1.2 ? tunnel(z).floor + DEEP : null;
  return c.d < c.bottom + DEEP * (c.top - c.bottom) / c.depth ? -c.depth + DEEP : null;
});

// ── a tiling noise: height, its two slopes, and a second, finer noise ──
function noiseTex() {
  const N = 256, h = new Float32Array(N * N), h2 = new Float32Array(N * N);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const add = (out, cells, amp) => {
    const g = Array.from({ length: cells * cells }, r), sm = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells, i = Math.floor(fx), j = Math.floor(fy), u = sm(fx - i), v = sm(fy - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      out[y * N + x] += amp * ((g[j * cells + i] * (1 - u) + g[j * cells + i1] * u) * (1 - v) + (g[j1 * cells + i] * (1 - u) + g[j1 * cells + i1] * u) * v);
    }
  };
  add(h, 8, 0.5); add(h, 16, 0.27); add(h, 32, 0.15); add(h, 64, 0.08);
  add(h2, 24, 0.5); add(h2, 48, 0.3); add(h2, 96, 0.2);
  const d = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, c = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    d[k] = c(at(x, y)); d[k + 1] = c(0.5 + (at(x + 1, y) - at(x - 1, y)) * 6); d[k + 2] = c(0.5 + (at(x, y + 1) - at(x, y - 1)) * 6); d[k + 3] = c(h2[y * N + x]);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const U = {
  uT: { value: 0 }, uN: { value: null }, uDay: DAY, uPixel: PIXEL, uSun: { value: new THREE.Vector3(0, 1, 0) },
  uFog: { value: new THREE.Color() }, uFogD: { value: 0 }, uMe: { value: new THREE.Vector4() }, uScale: PT.uScale,
  uReal: REAL, uNight: { value: 0 }, uRain: { value: 0 }, uGrab: { value: 0 }, tBack: { value: null }, tBackND: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
};

// ── the picture so far, copied just before the first water is drawn ──
let back = null, backFrame = -1;
function grab(r) {
  if (backFrame === r.info.render.frame) return;
  backFrame = r.info.render.frame; U.uGrab.value = 0;
  const src = r.getRenderTarget();
  if (!src || src.textures.length < 2 || src.scissorTest || PIXEL.value > 0.5) return;        // (Low has no depth to read; the light baker has its own target)
  if (!back || back.width !== src.width || back.height !== src.height || back.texture.type !== src.texture.type) {
    back?.dispose();
    back = new THREE.WebGLRenderTarget(src.width, src.height, { count: 2, type: src.texture.type, depthBuffer: false });
    back.textures.forEach((t, i) => { t.minFilter = t.magFilter = i ? THREE.NearestFilter : THREE.LinearFilter; t.generateMipmaps = false; });
    r.initRenderTarget(back);
  }
  const gl = r.getContext(), S = r.properties.get(src), a = S.__webglMultisampledFramebuffer || S.__webglFramebuffer, b = r.properties.get(back).__webglFramebuffer, w = src.width, h = src.height;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b);
  for (let i = 0; i < 2; i++) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.drawBuffers(i ? [gl.NONE, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.FRAMEBUFFER, a);
  r.state.bindFramebuffer(gl.FRAMEBUFFER, a);          // (three.js keeps its own note of what's bound, and making `back` changed it)
  U.tBack.value = back.textures[0]; U.tBackND.value = back.textures[1]; U.uRes.value.set(w, h); U.uGrab.value = 1;
}
const HEAD = `layout(location = 1) out highp vec4 gNormalDepth;
uniform float uT, uDay, uPixel, uFogD; uniform sampler2D uN; uniform vec3 uSun, uFog; uniform vec4 uMe;
varying vec3 vW;
vec3 lightK(){ return mix(vec3(0.075, 0.1, 0.18), vec3(1.0, 0.95, 0.9), uDay); }
void finish(vec3 c, float a){
  float d = distance(cameraPosition, vW), f = 1.0 - exp(-d * d * uFogD * uFogD);
  gl_FragColor = vec4(mix(c, uFog, f), clamp(a, 0.0, 1.0)); gNormalDepth = vec4(0.0);
}
`;
const mat = (vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({
  uniforms: U, vertexShader, fragmentShader: HEAD + fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...extra });

// What the water sees round it and through it.
const SEE = `
uniform float uReal, uNight, uRain, uGrab; uniform sampler2D tBack, tBackND; uniform vec2 uRes; uniform mat4 projectionMatrix;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float lum(vec3 c){ return dot(c, vec3(0.3, 0.6, 0.1)); }
// daylight on something white: in the shade, and what the sun adds
vec3 shadeK(){ return mix(mix(vec3(0.30, 0.34, 0.39), vec3(0.42, 0.45, 0.48), uRain), vec3(0.03, 0.04, 0.075), uNight); }
vec3 sunK(){ return mix(vec3(1.25, 0.98, 0.7) * (1.0 - uRain), vec3(0.03, 0.045, 0.08), uNight); }
vec3 sky(vec3 d){           // the sky dome's own colours (life.js), without its clouds
  float h = max(d.y, 0.0), sd = pow(max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz)), 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.55, h));
  vec3 c = mix(lin(vec3(0.90, 0.87, 0.80)), lin(vec3(0.66, 0.75, 0.82)), smoothstep(0.0, 0.26, h)); c = mix(c, lin(vec3(0.42, 0.56, 0.73)), smoothstep(0.2, 0.85, h));
  c = mix(c, lin(vec3(1.0, 0.87, 0.66)) * 1.25, sd * 0.8);
  c = mix(uFog, c, uReal); c = mix(c, mix(lin(vec3(0.72, 0.76, 0.8)), lin(vec3(0.55, 0.6, 0.66)), smoothstep(0.0, 0.8, h)), uRain * 0.85);
  return mix(c, mix(lin(vec3(0.09, 0.12, 0.2)), lin(vec3(0.02, 0.035, 0.09)), smoothstep(0.0, 0.5, h)), uNight);
}
vec3 toScreen(vec3 p){ vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.0); return vec3(q.xy / q.w * 0.5 + 0.5, q.w); }     // where a point falls in the picture, and how deep
vec3 fromScreen(vec2 uv, float d){ vec2 n = uv * 2.0 - 1.0; vec3 v = vec3((n.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (n.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0) * d; return cameraPosition + v * mat3(viewMatrix); }
// follow a ray through the picture: rgb of what it meets, a = how sure
vec4 mirror(vec3 p, vec3 d){
  float j = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))), t = 0.12 + 0.2 * j, dt = 0.32, last = 0.0;
  for (int i = 0; i < 14; i++) {
    vec3 q = toScreen(p + d * t);
    if (q.z < 0.1 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) break;
    float sd = abs(texture2D(tBackND, q.xy).a);
    if (q.z > sd + 0.02 && q.z - sd < dt * 1.6 + 0.4) {
      float lo = last, hi = t; for (int k = 0; k < 5; k++) { float m = (lo + hi) * 0.5; vec3 e = toScreen(p + d * m); if (e.z > abs(texture2D(tBackND, e.xy).a) + 0.02) hi = m; else lo = m; }
      vec3 e = toScreen(p + d * hi); vec2 f = smoothstep(vec2(0.0), vec2(0.08), e.xy) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - e.xy);
      return vec4(min(texture2D(tBack, e.xy).rgb, vec3(3.0)), f.x * f.y);
    }
    last = t; t += dt; dt *= 1.42;
  }
  return vec4(0.0);
}
`;

// ── the creek ──
const creekMat = () => mat(`attribute vec4 flow; attribute vec4 dir;
varying vec3 vW; varying vec4 vF; varying vec4 vD;
void main(){ vF = flow; vD = dir; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, SEE + `
varying vec4 vF;   // metres downstream, metres across, half its width, metres to the lip
varying vec4 vD;   // the way it flows (x, z), the banks' height over it, how dark it is (the culvert)
// one train of ripples: how fine, which way it heads (0 = downstream), how fast it rides on the current. Its slope: across, along
vec2 train(vec2 p, float k, float turn, float speed, float off){
  float c = cos(turn), s = sin(turn); mat2 m = mat2(c, -s, s, c);
  vec2 q = m * p; q.y -= uT * speed; return (texture2D(uN, q * vec2(k * 0.8, k) + off).yz - 0.5) * m;
}
void main(){
  float s = vF.x, a = vF.y, lip = max(vF.w, 0.0);
  vec2 D = normalize(vD.xy), X = vec2(-D.y, D.x);
  if (uPixel > 0.5) { s = floor(s * 8.0) / 8.0; a = floor(a * 8.0) / 8.0; }
  float far = distance(cameraPosition, vW), rush = exp(-lip / 5.0), edge = vF.z - abs(a);
  // the current: 0.75 m a second, faster to the lip, slower along the sides; ripples cross it both ways, thrown off the banks
  vec2 p = vec2(a, s - uT * 0.75);
  float gust = texture2D(uN, p * vec2(0.07, 0.035)).r;                               // rougher here, smoother there
  vec2 sl = train(p, 0.16, 0.25, 0.10, 0.0) * 0.55 + train(p, 0.42, 0.95, 0.24, 0.37) * 0.42 + train(p, 0.47, -0.85, 0.22, 0.71) * 0.42;
  sl += train(p, 1.25, 0.35, 0.3, 0.13) * 0.34 * smoothstep(45.0, 8.0, far) + train(p, 2.9, -0.5, 0.34, 0.53) * 0.26 * smoothstep(14.0, 2.5, far);
  sl *= mix(0.42, 1.0, smoothstep(0.38, 0.62, gust)) * (0.62 + rush * 0.9);
  sl.y += rush * (texture2D(uN, vec2(a * 0.5, s * 0.05 - uT * 0.03)).z - 0.5) * 0.9;  // long smooth furrows where it draws down to go over
  // rings round you as you wade
  float md = distance(vW.xz, uMe.xz), ring = sin(md * 8.0 - uT * 9.0) * exp(-md * 0.9) * uMe.w * smoothstep(0.1, 0.5, md);
  vec2 g = X * sl.x + D * sl.y + (vW.xz - uMe.xz) / max(md, 0.05) * ring * 0.45;
  vec3 V = normalize(cameraPosition - vW), N = normalize(vec3(-g.x, 1.0, -g.y));
  float nv = max(dot(N, V), 0.02), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * mix(1.0, 0.72, smoothstep(4.0, 50.0, far));

  // through it
  vec3 T = refract(-V, N, 0.75), bed = vec3(0.16, 0.17, 0.13) * (shadeK() + sunK() * 0.4) * 2.0; float deep = 0.45, shore = 1.0;
  if (uGrab > 0.5) {
    vec2 uv = gl_FragCoord.xy / uRes; float me = toScreen(vW).z, sd = abs(texture2D(tBackND, uv).a);
    deep = clamp(vW.y - fromScreen(uv, sd).y, 0.0, 0.7); shore = smoothstep(0.0, 0.035, deep);
    vec2 u2 = toScreen(vW + T * deep / max(-T.y, 0.3)).xy; float s2 = abs(texture2D(tBackND, u2).a);
    if (s2 > me - 0.03 && u2.y > 0.0 && u2.y < 1.0 && u2.x > 0.0 && u2.x < 1.0) { uv = u2; sd = s2; }
    vec3 B = fromScreen(uv, sd); deep = clamp(vW.y - B.y, 0.0, 0.7); bed = min(texture2D(tBack, uv).rgb, vec3(3.0));
    float sunlit = smoothstep(0.16, 0.42, lum(bed)) * (1.0 - uNight) * (1.0 - uRain);
    // silt lying on the concrete, combed along by the current
    float silt = texture2D(uN, vec2(dot(B.xz, X) * 0.31, dot(B.xz, D) * 0.07)).r * 0.6 + texture2D(uN, B.xz * 0.45).a * 0.4;
    bed = mix(bed, vec3(0.2, 0.21, 0.18) * (shadeK() + sunK() * 0.5), smoothstep(0.55, 0.69, deep)); deep = min(deep, 0.5);   // past the end of the bed: only water there
    bed *= mix(vec3(1.02, 0.94, 0.88), vec3(0.62, 0.52, 0.40), smoothstep(0.4, 0.62, silt) * smoothstep(0.05, 0.4, deep));
    // the sun, gathered into a web by the ripples overhead
    vec2 b1 = vec2(dot(B.xz, X), dot(B.xz, D) - uT * 0.5);
    float w1 = texture2D(uN, b1 * vec2(0.42, 0.3) + vec2(uT * 0.02, 0.0)).r, w2 = texture2D(uN, b1.yx * vec2(0.27, 0.4) + vec2(0.3, uT * 0.03)).r;
    float web = pow(max(1.0 - abs(w1 - w2) * 6.0, 0.0), 3.0);
    bed *= 1.0 + (web * 2.4 - 0.35) * sunlit * smoothstep(0.02, 0.25, deep) * smoothstep(60.0, 15.0, far);
  }
  float path = deep / max(-T.y, 0.35) + deep * 1.2;                                   // (the light came down through it as well)
  vec3 clear = exp(-path * vec3(0.85, 0.48, 0.62)), own = vec3(0.06, 0.085, 0.066) * (shadeK() + sunK() * 0.35);
  vec3 col = bed * clear + own * (1.0 - clear);

  // off it
  vec3 Q = reflect(-V, N); Q.y = abs(Q.y) + 0.004; Q = normalize(Q);
  vec3 refl = sky(Q); float across = dot(Q.xz, X), room = vF.z + vD.z * 1.75 - a * sign(across), blocked = 0.0;
  // (the bank on the ray's way, for when it lies outside the picture)
  float hits = (1.0 - smoothstep(vD.z * 0.75, vD.z * 1.15, Q.y / max(abs(across), 0.02) * room)) * smoothstep(0.02, 0.12, abs(across));
  float sunny = max(dot(normalize(vec3(-sign(across) * X.x, 1.75, -sign(across) * X.y)), uSun), 0.0);
  refl = mix(refl, vec3(0.5, 0.49, 0.46) * (shadeK() * 0.9 + sunK() * sunny * 0.6), hits); blocked = hits;
  if (uGrab > 0.5 && F > 0.045) { vec4 m = mirror(vW, Q); refl = mix(refl, m.rgb, m.a); blocked = max(blocked, m.a); }
  float open = uGrab > 0.5 ? 1.0 : mix(0.62, 1.0, F);
  col = mix(col, refl, F);
  // the sun itself, broken up on the ripples
  col += sunK() * vec3(7.0, 6.0, 4.6) * pow(max(dot(Q, uSun), 0.0), mix(900.0, 260.0, smoothstep(5.0, 60.0, far))) * (1.0 - blocked) * (1.0 - uNight * 0.8);

  // froth: a broken thread along the edge, a few flecks riding the current, and more where it is about to go over
  float f1 = texture2D(uN, p * vec2(0.9, 0.5)).a, f2 = texture2D(uN, p * vec2(2.3, 1.6) + 0.4).a, fr = f1 * 0.55 + f2 * 0.45;
  float line = texture2D(uN, vec2(a * 0.35 + gust * 0.8, (s - uT * 0.75) * 0.045)).r;
  float foam = smoothstep(0.10 + gust * 0.10, 0.0, edge) * smoothstep(0.46, 0.6, fr) * 0.55 + smoothstep(0.64, 0.8, line) * smoothstep(0.5, 0.72, fr) * 0.5;
  foam += smoothstep(3.5, 0.2, lip) * smoothstep(0.60, 0.74, texture2D(uN, vec2(a * 0.8, s * 0.07 - uT * 0.10)).r * 0.6 + fr * 0.5) * 0.7;
  foam += (smoothstep(0.35, 0.9, ring) * 0.6 + smoothstep(0.5, 0.2, md) * uMe.w * 0.9) * smoothstep(0.42, 0.58, fr);
  foam = clamp(foam, 0.0, 0.9);
  col = mix(col, vec3(0.86, 0.9, 0.88) * (shadeK() + sunK() * smoothstep(0.14, 0.4, lum(bed)) * 0.5), foam);
  col *= 1.0 - vD.w * 0.88;
  finish(col, max(max(open, foam), vD.w * 0.8) * shore);
}`, { depthWrite: true });       // (or the falls beyond the lip would paint over it)
// The band of concrete just over the water that never dries: darker, a little green at the very edge.
const wetMat = () => mat(`attribute vec4 flow;
varying vec3 vW; varying vec4 vF;
void main(){ vF = flow; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, `
varying vec4 vF;   // metres downstream, metres over the water, which bank
void main(){
  float n = texture2D(uN, vec2(vF.x * 0.05, vF.z * 0.3)).r * 0.8 + texture2D(uN, vec2(vF.x * 0.11, vF.y * 0.9 + vF.z)).a * 0.2, lap = sin(uT * 0.9 + vF.x * 0.7) * 0.012;
  float h = vF.y + lap, top = 0.05 + n * 0.3, wet = 1.0 - smoothstep(top * 0.45, top, h);
  float slime = 1.0 - smoothstep(0.0, 0.03 + n * 0.12, h);
  finish(mix(vec3(0.035, 0.033, 0.028), vec3(0.03, 0.04, 0.012), slime) * lightK(), wet * 0.42 + slime * 0.28);
}`, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });

// ── the pool, from above ──
const poolMat = () => mat(`attribute vec4 flow;
varying vec3 vW; varying vec4 vF;
void main(){ vF = flow; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, `
varying vec4 vF;
void main(){
  float s = vF.x, a = vF.y;
  if (uPixel > 0.5) { s = floor(s * 8.0) / 8.0; a = floor(a * 8.0) / 8.0; }
  float far = distance(cameraPosition, vW), calm = 1.0 / (1.0 + far * 0.02);
  vec4 n1 = texture2D(uN, vec2(a * 0.23 + uT * 0.021, s * 0.11 - uT * 0.017)), n2 = texture2D(uN, vec2(a * 0.41 + 0.37 - uT * 0.03, s * 0.21 + uT * 0.022 + n1.r * 0.12)), n3 = texture2D(uN, vec2(a * 0.06 + uT * 0.006, s * 0.045 - uT * 0.004));
  vec2 sl = (n1.yz - 0.5) * 0.9 + (n2.yz - 0.5) * 0.8 + (n3.yz - 0.5) * 0.7;
  sl += (texture2D(uN, vec2(a * 1.3 + n1.g * 0.1, s * 0.75 - uT * 0.03)).yz - 0.5) * 0.7 * smoothstep(16.0, 3.0, far);
  sl *= 0.42 * (0.45 + 0.55 * calm);
  float md = distance(vW.xz, uMe.xz), ring = sin(md * 8.0 - uT * 9.0) * exp(-md * 0.9) * uMe.w * smoothstep(0.1, 0.5, md);
  vec2 g = vec2(sl.y, sl.x) + (vW.xz - uMe.xz) / max(md, 0.05) * ring * 0.55;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vW);
  if (V.y < 0.0) N = -N;
  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02;
  vec3 refl = mix(uFog, mix(vec3(0.02, 0.035, 0.09), vec3(0.42, 0.6, 0.78), uDay), smoothstep(0.0, 0.75, R.y));
  vec3 col = mix(vec3(0.03, 0.42, 0.55) * lightK(), refl, clamp(F * 1.15, 0.0, 1.0));
  float alpha = mix(0.42, 0.98, F);
  // light through the ripples, wandering over the floor
  float w1 = texture2D(uN, vW.xz * 0.16 + uT * 0.02).a, w2 = texture2D(uN, vW.zx * 0.19 - uT * 0.017).a;
  float web = smoothstep(0.06, 0.0, abs(w1 - w2)) * (1.0 - F); col += vec3(0.5, 0.7, 0.7) * web * 0.5 * uDay; alpha += web * 0.16 * uDay;
  float foam = clamp(smoothstep(0.35, 0.9, ring) * 0.7 + smoothstep(0.55, 0.2, md) * uMe.w * smoothstep(0.4, 0.6, n2.a * 0.6 + n1.a * 0.4) * 0.8, 0.0, 1.0);
  col = mix(col, vec3(0.93, 0.97, 0.95) * lightK(), foam * 0.85); alpha = mix(alpha, 0.95, foam);
  col += mix(vec3(0.25, 0.32, 0.5), vec3(1.6, 1.35, 1.0), uDay) * pow(max(dot(R, uSun), 0.0), 220.0) * (1.0 - foam);
  finish(col, alpha);
}`);

// ── the falls: k = metres across (-half..half), when it left the lip, which sheet ──
const G = 9.8, T_END = 5.6;
const drop = (t) => (t < 2.6 ? 0.5 * G * t * t : 0.5 * G * 2.6 * 2.6 + G * 2.6 * (t - 2.6));     // (the air holds it back after a while)
const fallMat = (first) => mat(`attribute vec4 k; attribute vec4 dir; uniform float uT;
varying vec3 vW; varying vec4 vK; varying vec3 vOut;
void main(){
  vK = k; vec3 p = position; float t = k.y, L = k.z;          // it sways and billows more the longer it has fallen
  vec2 X = vec2(-dir.y, dir.x); vOut = vec3(dir.x, 0.0, dir.y);
  float w = sin(k.x * 1.3 + t * 5.0 - uT * 5.0 + L * 2.0) * 0.10 + sin(k.x * 0.6 - t * 3.1 + uT * 3.1 + L) * 0.2;
  p.xz += dir.xy * w * t + X * sin(t * 2.3 - uT * 2.3 + L * 3.0) * 0.12 * t * t;
  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, SEE + `
varying vec4 vK; varying vec3 vOut;
void main(){
  float a = vK.x, t = vK.y, L = vK.z, fall = clamp(t / ${T_END.toFixed(1)}, 0.0, 1.0);
  if (uPixel > 0.5) { a = floor(a * 6.0) / 6.0; t = floor(t * 14.0) / 14.0; }
  // the pattern is carried by the water: a point on it is where it left the lip, and when. So every strand is drawn out
  // longer and longer as it speeds up, the way falling water really is.
  float b = t - uT; vec2 o = vec2(L * 0.37, L * 0.61);
  float warp = texture2D(uN, vec2(a * 0.13, b * 0.16) + o).r - 0.5;
  vec4 big = texture2D(uN, vec2(a * 0.22 + warp * 0.12, b * 0.30) + o), mid = texture2D(uN, vec2(a * 0.75 + warp * 0.3, b * 0.42) + o.yx), fine = texture2D(uN, vec2(a * 1.9 + warp * 0.5, b * 0.8) + o * 2.0);
  float thread = texture2D(uN, vec2(a * 2.6 + warp, b * 0.13 + t * 0.02) + o).r;            // the long hair of it
  float body = big.r * 0.42 + mid.r * 0.33 + fine.a * 0.13 + thread * 0.12, e = abs(vK.w);
  // whole at the lip, torn into strands as it falls, only drops and mist at the bottom
  float need = mix(${first ? '0.05' : '0.40 + L * 0.03'}, 0.55 + L * 0.015, smoothstep(0.02, 0.42, fall)) + smoothstep(0.42, 1.0, fall) * 0.17 + pow(e, 6.0) * mix(0.1, 0.3, fall);
  float cover = smoothstep(need, need + mix(0.05, 0.13, fall), body);
  if (cover < 0.015) discard;
  // glass at the lip, white once the air is in it
  float air = clamp(smoothstep(0.06, 0.75, t + (body - 0.5) * 1.5) + smoothstep(0.55, 0.68, mid.r) * smoothstep(0.0, 0.2, t) * 0.5 + L * 0.15, 0.0, 1.0);
  vec3 X = vec3(-vOut.z, 0.0, vOut.x), V = normalize(cameraPosition - vW);
  float sx = (big.g - 0.5) * 1.5 + (mid.g - 0.5) * 1.7 + (fine.g - 0.5) * 1.0;
  vec3 N = normalize(vOut + X * sx * -1.6 + vec3(0.0, 0.35 + (mid.b - 0.5) * 1.6, 0.0)); if (dot(vOut, V) < 0.0) N = reflect(N, vOut);
  // white water: lit where a fold faces the sun, glowing a little where the sun is behind it, blue-grey down in the folds
  float d = dot(N, uSun), hollow = smoothstep(need - 0.02, need + 0.22, body) * 0.55 + smoothstep(0.36, 0.62, mid.r) * 0.45;
  vec3 white = vec3(0.88, 0.93, 0.95) * (shadeK() * mix(vec3(0.72, 0.84, 0.92), vec3(1.6, 1.58, 1.52), hollow) + sunK() * (max(d, 0.0) * 0.95 + max(-dot(vOut, uSun), 0.0) * 0.18 + 0.10) * mix(0.45, 1.0, hollow));
  // clear water: what's behind it, bent and tinted, with the sky on it
  float F = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0); vec3 Q = reflect(-V, N);
  vec3 glass = vec3(0.10, 0.17, 0.15) * (shadeK() * 1.6 + sunK() * 0.4);
  if (uGrab > 0.5) glass = mix(glass, min(texture2D(tBack, clamp(gl_FragCoord.xy / uRes + vec2(sx, mid.b - 0.5) * 0.02, 0.001, 0.999)).rgb, vec3(2.0)) * vec3(0.55, 0.75, 0.68), 0.65);
  glass = mix(glass, sky(vec3(Q.x, abs(Q.y), Q.z)), F * 0.8) + sunK() * 2.5 * pow(max(dot(Q, uSun), 0.0), 90.0) * (1.0 - uNight);
  finish(mix(glass, white, air), cover * mix(0.97, 0.7, smoothstep(0.1, 0.8, fall)) * (1.0 - smoothstep(0.80, 1.0, fall)));
  ${first ? 'if (cover > 0.6 && fall < 0.5) gNormalDepth = vec4(0.5, 0.5, 1.0, 4000.0) * cover;' : ''}
}`);
// drops torn off it (k.w < 0.72: small, streaked along their fall) and the mist lower down (soft, wide)
const sprayMat = () => mat(`attribute vec4 k; attribute vec4 dir; uniform float uT, uScale;
varying vec3 vW; varying vec3 vA;
void main(){
  bool mist = k.w > 0.72; float span = ${(T_END * 1.1).toFixed(2)}, life = fract(k.x + uT / span), t = life * span;
  float d = t < 2.4 ? 4.7 * t * t : 27.1 + 22.6 * (t - 2.4), v = min(9.4 * t, 22.6);
  if (mist) d *= 0.86;
  vec2 X = vec2(-dir.y, dir.x);
  vec3 p = position; p.y -= d;
  p.xz += dir.xy * ((2.5 + k.z * 0.9) * t + 0.1) + X * k.y * (dir.w * (0.98 + t * 0.14) + t * (mist ? 0.7 : 0.35)) + X * sin(uT * 0.7 + k.w * 90.0) * t * 0.2;
  vW = p; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  float r = fract(k.w * 37.0), size = mist ? mix(1.2, 6.5, life) * (0.6 + r) : (0.035 + 0.09 * r * r) * (1.0 + v * 0.09);
  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.5), 1.0, 240.0);
  vA = mist ? vec3(smoothstep(0.22, 0.45, life) * (1.0 - smoothstep(0.6, 1.0, life)) * 0.075, 0.0, 1.0)
            : vec3(smoothstep(0.03, 0.12, life) * (1.0 - smoothstep(0.7, 1.0, life)) * 0.6, 1.0 + v * 0.16, r);
}`, SEE + `
varying vec3 vA;
void main(){
  vec2 q = (gl_PointCoord - 0.5) * 2.0; if (vA.y > 0.0) q.x *= vA.y;
  float r = vA.y > 0.0 ? 1.0 - smoothstep(0.35, 1.0, length(q)) : pow(max(1.0 - length(q), 0.0), 1.5);
  finish(vec3(0.9, 0.94, 0.96) * (shadeK() * 1.2 + sunK() * (0.35 + 0.4 * vA.z)), vA.x * r);
}`);

// A strip mesh from rows of points; attrs: name → rows of values, one per point.
function grid(rows, attrs) {
  const g = new THREE.BufferGeometry(), idx = [], n = rows[0].length;
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < n - 1; c++) { const o = r * n + c; idx.push(o, o + n, o + 1, o + 1, o + n, o + n + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(v.flat(2), 4));
  g.setIndex(idx);
  return g;
}

export function buildWater(root) {
  const scene = new THREE.Group(); scene.userData.noHero = true; root.add(scene);
  U.uN.value = noiseTex();
  const put = (g, m, order) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; if (order > 1) o.onBeforeRender = grab; scene.add(o); return o; };
  const surf = creekMat(), wetBand = wetMat(), sheets = [fallMat(true), fallMat(false)], spray = sprayMat();
  const conc = (hex) => gbuffer(Object.assign(new THREE.MeshToonMaterial({ color: hex, gradientMap: TOON, side: THREE.DoubleSide }), { defines: { NO_ISLAND_CLIP: '' } }), {});
  const flat = (rows, m) => {            // concrete, lit by facet
    const g = grid(rows, {}).toNonIndexed(); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; scene.add(o); return o;
  };
  const wall = conc('#c9c5bb'), dark = conc('#474946');
  let R = 5; const rnd = () => ((R = (R * 16807) % 2147483647) / 2147483647);

  for (const S of SPOUTS) {
    const { C, dx, dz, far } = S, slope = (C.top - C.bottom) / C.depth, X = [-dz, dx];
    const mid = (c0 + c1) / 2, wy = -C.depth + DEEP, half = C.bottom + DEEP * slope;
    // the middle line from inside the culvert to the lip, a point every couple of metres
    const end = [S.x + dx * far, S.z + dz * far], line = [[CREEK.x, mid]];
    for (const p of S.south ? CREEK.pts : [...CREEK.pts].reverse()) if (S.south ? p[1] > mid && p[1] < S.z : p[1] < mid && p[1] > S.z) line.push(p);
    line.push(end);
    const pts = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 2);
      for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    pts.push(end);
    let total = 0; const S_ = pts.map((p, i) => (total += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
    const rows = [], fl = [], dr = [];
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let ux = q[0] - o[0], uz = q[1] - o[1]; const l = Math.hypot(ux, uz); ux /= l; uz /= l;
      const under = p[1] > c0 && p[1] < c1, T = under ? tunnel(p[1]) : null;
      const h = under ? T.half : half, y = (under ? T.floor + DEEP : wy) - Math.max(0, 1 - (total - S_[i]) / 3) ** 2 * 0.12;
      const inside = under ? Math.min(1, Math.min(p[1] - c0, c1 - p[1]) / 6) : 0;
      const row = [], f = [], d = [];
      for (let c = 0; c <= 8; c++) {
        const a = (c / 4 - 1) * (h + 0.06);
        row.push([p[0] - uz * a, y, p[1] + ux * a]); f.push([S_[i], a, h, total - S_[i]]); d.push([ux, uz, C.depth - DEEP, inside]);
      }
      rows.push(row); fl.push(f); dr.push(d);
    });
    put(grid(rows, { flow: fl, dir: dr }), surf, 2);
    // the wet band up each bank (not in the culvert)
    for (const s of [-1, 1]) {
      const rw = [], fw = [];
      pts.forEach((p, i) => {
        if (p[1] > c0 && p[1] < c1) return;
        const [ux, uz] = dr[i][0], y = wy;
        rw.push([-0.02, 0.2, 0.42].map((h) => { const a = s * (half + h * slope - 0.012 / slope); return [p[0] - uz * a, y + h + 0.012, p[1] + ux * a]; })); fw.push([-0.02, 0.2, 0.42].map((h) => [S_[i], h, s * 0.37 + 0.5, 0]));
      });
      put(grid(rw, { flow: fw }), wetBand, 1);
    }

    // the spout: the channel's own concrete, carried out past the rim, with a thick underside
    const at = (u, v, y) => [S.x + dx * u + X[0] * v, y, S.z + dz * u + X[1] * v];
    const lipIn = [[-C.top, 0], [-C.bottom, -C.depth], [C.bottom, -C.depth], [C.top, 0]];
    const out = [[-C.top - 0.7, 0], [-C.top - 0.7, -0.8], [-C.bottom - 0.9, -C.depth - 0.9], [C.bottom + 0.9, -C.depth - 0.9], [C.top + 0.7, -0.8], [C.top + 0.7, 0]];
    flat([lipIn.map(([v, y]) => at(-9, v, y - 0.015)), lipIn.map(([v, y]) => at(far, v, y - 0.015))], wall);
    flat([out.map(([v, y]) => at(-3, v, y)), out.map(([v, y]) => at(far, v, y))], wall);
    // its end face and the tops of its two sides
    flat([[out[1], out[1], out[2], out[3], out[4], out[4]].map(([v, y]) => at(far, v, y)), [out[0], lipIn[0], lipIn[1], lipIn[2], lipIn[3], out[5]].map(([v, y]) => at(far, v, y))], wall);
    for (const s of [-1, 1]) flat([[at(-0.5, s * (C.top - 0.03), -0.02), at(-0.5, s * (C.top + 0.7), 0)], [at(far, s * (C.top - 0.03), -0.02), at(far, s * (C.top + 0.7), 0)]], wall);

    // the water going over
    for (let L = 0; L < 4; L++) {
      const g = [], k = [], d = [], n = 44, out0 = [2.5, 2.8, 3.15, 2.2][L], hw = half - (L % 3) * 0.08;
      for (let r = 0; r <= n; r++) {
        const t = (r / n) ** 1.25 * T_END, y = wy - 0.12 + L * 0.03 - drop(t);
        const G1 = [], K1 = [], D1 = [];
        for (let c = 0; c <= 18; c++) {
          const e = c / 9 - 1, v = e * hw * (1 + t * 0.13), o = far + t * out0 * (1 - 0.22 * e * e) - (r ? 0 : 0.1);
          G1.push(at(o, v, y)); K1.push([e * hw, t, L, e]); D1.push([dx, dz, 0, hw]);
        }
        g.push(G1); k.push(K1); d.push(D1);
      }
      const o = put(grid(g, { k, dir: d }), sheets[L ? 1 : 0], 3 + L); o.frustumCulled = false;
    }
    const n = 4200, P = [], K = [], D = [];
    for (let i = 0; i < n; i++) { P.push(...at(far, 0, wy)); K.push(rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd()); D.push(dx, dz, 0, half); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('k', new THREE.Float32BufferAttribute(K, 4)); sg.setAttribute('dir', new THREE.Float32BufferAttribute(D, 4));
    const pts3 = new THREE.Points(sg, spray); pts3.renderOrder = 8; pts3.frustumCulled = false; scene.add(pts3);
  }

  // ── the culvert: a plain concrete tunnel between its two mouths, so you can walk through it ──
  {
    const rows = [];
    for (let k = 0; k <= 8; k++) {
      const z = c0 + ((c1 - c0) * k) / 8, t = tunnel(z), x = CREEK.x;
      rows.push([[x - t.half, TUNNEL_TOP, z], [x - t.half, t.floor, z], [x + t.half, t.floor, z], [x + t.half, TUNNEL_TOP, z], [x - t.half, TUNNEL_TOP, z]]);
    }
    flat(rows, dark);
  }

  // ── the pool: its basin, and the water in it ──
  {
    const pale = conc('#d9ecee'), F = POOL.floor;
    flat([[[px0, 0, pz1], [px0, F, pz1], [px0, F, pz0], [px0, 0, pz0]], [[px1, 0, pz1], [px1, F, pz1], [px1, F, pz0], [px1, 0, pz0]]], pale);   // floor and the two long sides
    for (const x of [px0, px1]) flat([[[x, 0, pz0], [x, F, pz0]], [[x, 0, pz1], [x, F, pz1]]], pale);
    const lane = conc('#1f5f78');
    for (let i = 0; i < 8; i++) { const z = pz0 + ((i + 0.5) * (pz1 - pz0)) / 8; flat([[[px0 + 1.8, F + 0.02, z - 0.13], [px0 + 1.8, F + 0.02, z + 0.13]], [[px1 - 1.8, F + 0.02, z - 0.13], [px1 - 1.8, F + 0.02, z + 0.13]]], lane); }
    const f = [], rows = [[px0, pz0], [px0, pz1]].map((a, i) => [[px0, POOL.y, i ? pz1 : pz0], [px1, POOL.y, i ? pz1 : pz0]]);
    for (const row of rows) { f.push(row.map(([x, , z]) => [x, z, 99, 99])); }
    put(grid(rows, { flow: f }), poolMat(), 2);
  }

  return {
    // me: { x, z, splash } — splash 0-1, how much you're stirring the water
    update(dt, env) {
      U.uT.value += dt;
      if (!env) return;
      U.uSun.value.copy(env.sun); U.uFog.value.copy(env.fog.color); U.uFogD.value = env.fog.density;
      U.uNight.value = env.night; U.uRain.value = env.rain;
      const m = U.uMe.value; m.x = env.x; m.z = env.z; m.w += (env.splash - m.w) * Math.min(1, dt * 5);
    },
  };
}
// How near moving water is, for its sound: 0-1 for the creek, 0-1 for a waterfall.
export function waterNear(x, z, y) {
  const c = Math.abs(x - CREEK.x) < 80 && !(z > c0 && z < c1 && y > -1) ? Math.max(0, 1 - Math.hypot(Math.max(0, distToLine(x, z, CREEK.pts) - 2), y + 2) / 26) : 0;
  const f = Math.max(...SPOUTS.map((s) => 1 - Math.hypot(x - s.x - s.dx * s.far, z - s.z - s.dz * s.far) / 60), 0);
  return { creek: c * c, fall: f * f };
}
