// The 三渲二 look, part 1: materials.
//
// Every surface is MeshToonMaterial with a hard light ramp, so light falls off in
// bands instead of gradients. Each material is also patched to write a second
// output: the view-space normal and the distance from the camera. post.js reads
// that to draw ink outlines wherever the depth jumps or a crease folds, which
// works at every distance and costs no extra render of the scene.
//
// Textures are painted on canvases at load, so the whole look downloads as code.

import * as THREE from 'three';
import { LAMP_FNS, ROOM_FNS, nightUniforms } from './night.js';
import { QBOX, bedDist, lawnDist } from './layout.js';
import { SNOW_GLSL, SNOW_K, DRY_K, WINTER } from './season.js';

export let maxAniso = 4;
export const setAniso = (n) => { maxAniso = n; };

// Light ramp over (N·L)*0.5+0.5, eight bins: far side, a narrow terminator band, lit.
// The far side gets no sunlight at all, exactly like a cast shadow, so a wall
// turned away from the sun and a wall in a building's shadow are the same
// flat colour (the anime way), and shadow-map acne can't show on it.
function ramp(values) {
  const t = new THREE.DataTexture(new Uint8Array(values), values.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;   // soft painted falloff, not hard cel bands
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
export const TOON = ramp([46, 46, 52, 70, 150, 225, 255, 255]);
export const SOFT = ramp([150, 150, 150, 190, 225, 255, 255, 255]);
// The pixel style lights in hard steps (pixel art never shades smoothly).
export function setHardLight(on) {
  for (const t of [TOON, SOFT]) { t.minFilter = t.magFilter = on ? THREE.NearestFilter : THREE.LinearFilter; t.needsUpdate = true; }
}

// ── the painted-surface patch ──
// Every toon material gets a hand-painted grain: a watercolour noise texture
// sampled in world space from three sides (so it never stretches), nudging the
// colour a few percent lighter or darker. Walls also darken a little where they
// meet the ground, like the contact shading a background painter adds.
let PAINT = null;
function paintTex() {
  if (PAINT) return PAINT;
  const W = 256, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, W, W);
  let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const blot = (x, y, rx, ry, a, v) => {
    for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) {   // wrap, so the texture tiles
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, Math.max(rx, ry));
      gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr; g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }
  };
  for (let i = 0; i < 260; i++) blot(r() * W, r() * W, 8 + r() * 40, 6 + r() * 30, 0.18 + r() * 0.2, r() < 0.5 ? 70 : 200);
  for (let i = 0; i < 600; i++) blot(r() * W, r() * W, 1.5 + r() * 4, 1 + r() * 3, 0.25, r() < 0.5 ? 60 : 210);   // fine grain
  PAINT = new THREE.CanvasTexture(c);
  PAINT.wrapS = PAINT.wrapT = THREE.RepeatWrapping;
  PAINT.colorSpace = THREE.NoColorSpace;
  return PAINT;
}

// ── light shared by every material, updated each frame by main.js ──
// SUN_VIEW: direction to the sun in view space. DAY: 1 by day, 0 at night
// (the rim light and the window streaks are sunlight things).
export const SUN_VIEW = { value: new THREE.Vector3(0, 1, 0) };
export const DAY = { value: 1 };
// PIXEL: 1 in the pixel-art style. Every painted surface then gets a pixel grid
// fixed in the world (PX_D pixels a metre, so the pixels grow and shrink with
// the model as you zoom, like a pixel-art object): textures are read one whole
// pixel at a time, each pixel gets its own slight colour and the odd speck, and
// the light steps through a small palette with an ordered dither on the grid.
export const PIXEL = { value: 0 };
// REAL: 1 = the natural look (Ethan 2026-12-24: the material quality of norio's Tokyo station): light falls off the way it
// does, surfaces have relief and a sheen, leaves let the sun through, glass mirrors the sky. 0 = the soft painted ramp,
// kept for the home page's island seen from the air. main.js eases it between the two.
export const REAL = { value: 1 };
// PHOTO: photographed materials laid over the drawn ones (Poly Haven, CC0; Ethan picked them 2026-12-24). 0 until the files
// are in, in the pixel style and on Low. Each picture is used as a ratio to its own average, so it brings the grain and the
// stains while the colour stays the school's.
export const PHOTO = { value: 0 };
const PH = {};
export const photo = (name) => PH[name] || (PH[name] = [128, 255].map((b) => { const t = new THREE.DataTexture(new Uint8Array([128, 128, b, 255]), 1, 1); t.needsUpdate = true; return { value: t }; }));
export async function loadPhotos() {
  await Promise.all(Object.keys(PH).flatMap((name) => [name, `${name}-n`].map(async (f, i) => {
    const t = await new THREE.TextureLoader().loadAsync(new URL(`../tex/${f}.jpg`, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (!i) t.colorSpace = THREE.SRGBColorSpace;
    PH[name][i].value = t;
  })));
}
// GI: the light that isn't straight from the sun, worked out beforehand all over the quad (tools/bake_light.py): what the sky
// gives where the branches and umbrellas let it in, and what the paving, the walls and the leaves throw back, from every
// side, at 65 x 52 x 8 points 1.5 m apart (closer together near the ground). Each point holds the average light and which way
// it mostly comes from, per colour. Read as one 3D texture, the three colours stacked. 0 = the plain sky light.
export const GI = { k: { value: new THREE.Vector3(1, 1, 1) }, on: { value: 0 }, tex: { value: null }, x0: -57.5, z0: -36, step: 1.5, nx: 65, nz: 52, rows: 8, top: 16 };
GI.set = (f32) => { const full = f32.length > 4, t = new THREE.Data3DTexture(Uint16Array.from(f32, (v) => THREE.DataUtils.toHalfFloat(v)), full ? GI.nx : 1, full ? GI.nz : 1, full ? GI.rows * 3 : 1);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; GI.tex.value?.dispose(); GI.tex.value = t; };
GI.set(new Float32Array(4));
export async function loadLight() {
  const res = await fetch(new URL(`../light/${WINTER ? 'winter' : 'summer'}.bin`, import.meta.url)); if (!res.ok) throw new Error('no light');
  const b = await res.arrayBuffer(), top = new Float32Array(b, 0, 1)[0], d = new Uint8Array(b, 4); if (d.length !== GI.nx * GI.nz * GI.rows * 12) throw new Error('another grid');      // (an older file still in someone's cache)
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) { const a = (d[i] / 255) ** 2 * top; out[i] = a; for (let k = 1; k < 4; k++) out[i + k] = (d[i + k] / 127.5 - 1) * a; }
  GI.set(out);
}
const GI_FNS = `uniform highp sampler3D tGI; uniform float uGI; uniform vec3 uGIK;
float giOf(vec4 c, vec3 n){ return max(c.x + 2.0 * dot(c.yzw, n), c.x * 0.2); }
vec3 giLight(vec3 was, vec3 p, vec3 n){
  if (uGI <= 0.0) return was;
  vec2 lo = p.xz - vec2(${GI.x0.toFixed(1)}, ${GI.z0.toFixed(1)}), hi = vec2(${((GI.nx - 1) * GI.step).toFixed(1)}, ${((GI.nz - 1) * GI.step).toFixed(1)}) - lo; float w = smoothstep(0.0, 4.0, min(min(lo.x, lo.y), min(hi.x, hi.y))) * (1.0 - smoothstep(14.0, 17.5, p.y)) * uGI;
  if (w <= 0.0) return was;
  vec3 q = p + n * 0.4; vec2 uv = ((q.xz - vec2(${GI.x0.toFixed(1)}, ${GI.z0.toFixed(1)})) / ${GI.step.toFixed(1)} + 0.5) / vec2(${GI.nx.toFixed(1)}, ${GI.nz.toFixed(1)}); float t = sqrt(clamp((q.y - 0.12) / 16.0, 0.0, 1.0)) * 7.0 + 0.5;
  return mix(was, uGIK * 3.14159 * vec3(giOf(texture(tGI, vec3(uv, t / 24.0)), n), giOf(texture(tGI, vec3(uv, (t + 8.0) / 24.0)), n), giOf(texture(tGI, vec3(uv, (t + 16.0) / 24.0)), n)), w);
}
`;
export const PHOTO_FNS = `uniform float uPhoto;
vec3 phRatio(sampler2D t, vec2 uv){ return texture2D(t, uv).rgb / max(textureLod(t, vec2(0.5), 10.0).rgb, vec3(0.02)); }
vec3 barkTone(vec3 c){ return pow(mix(vec3(dot(c, vec3(0.33))), c, 0.3), vec3(1.35)); }      // (greyer, its furrows deeper)
vec2 phSlope(sampler2D t, vec2 uv){ vec3 n = texture2D(t, uv).xyz * 2.0 - 1.0; return -n.xy / max(n.z, 0.35); }
`;
const REAL_FNS = `uniform float uReal;
uniform sampler2D tRelief;
// the way a surface point's own axes lie (u, v in the world), and its relief: slope along each, from the material's grain
vec3 reliefSlope(vec3 p, vec3 n, float soil, float amt){
  vec3 a = abs(n), U, V; vec2 q;
  if (a.y > max(a.x, a.z)) { U = vec3(1.0, 0.0, 0.0); V = vec3(0.0, 0.0, 1.0); q = p.xz; }
  else if (a.x > a.z) { U = vec3(0.0, 0.0, 1.0); V = vec3(0.0, 1.0, 0.0); q = p.zy; }
  else { U = vec3(1.0, 0.0, 0.0); V = vec3(0.0, 1.0, 0.0); q = p.xy; }
  float fw = max(length(dFdx(q)), length(dFdy(q)));
  if (fw > 0.03) return vec3(0.0);                              // (too far off to show)
  vec2 qx = dFdx(q), qy = dFdy(q); float qk = mix(1.7, 0.7, soil);
  vec4 f = textureGrad(tRelief, q * qk, qx * qk, qy * qk) - 0.5, c = textureGrad(tRelief, q * 0.31 + 0.37, qx * 0.31, qy * 0.31) - 0.5;
  vec2 d = mix(f.rg + c.rg * 0.6, (f.ba + c.ba * 0.4) * 3.0, soil) * (1.0 - smoothstep(0.003, 0.03, fw)) * amt;
  return U * d.x + V * d.y;
}
`;
// (the toon ramp below reads REAL too: natural light is N·L, and through a leaf from behind)
const RAMP = (leaf) => `#include <gradientmap_pars_fragment>
vec3 realIrradiance(vec3 n, vec3 l){
  float d = dot(n, l);
  ${leaf ? 'vec3 lit = vec3(0.85 * max(d * 0.8 + 0.2, 0.0)) + ' + (leaf === 'petal' ? 'vec3(1.3, 1.2, 0.62)' : 'mix(vec3(0.75, 0.8, 0.22), vec3(0.3, 0.32, 0.34), uSnow)') + ' * max(-d * 0.7 + 0.3, 0.0);' : 'vec3 lit = vec3(max(d, 0.0));'}
  return mix(getGradientIrradiance(n, l), lit, uReal);
}`;
const PX_FNS = `uniform float uPixel;
uniform float uSnow;
#define PX_D 8.0
float pxHash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float pxBayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float pxBayer(vec2 a){ return pxBayer2(0.5 * a) * 0.25 + pxBayer2(a); }
// the two world axes a surface is laid out on (ground: x/z, walls: x/y or z/y)
vec2 pxPlane(vec3 p, vec3 n){ vec3 a = abs(n); return a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy); }
// how many grid pixels one screen pixel covers (above ~1 the grid is too fine to show)
float pxFade(vec2 pp){ float fw = max(length(dFdx(pp)), length(dFdy(pp))) * PX_D; return 1.0 - smoothstep(0.35, 0.9, fw); }
`;

// Surface detail on every painted material (not the ground meshes, which have groundDetail()):
// on tops, bark chips and fallen-leaf flecks on soil and mulch, aggregate on grey concrete, blades
// on green; on everything upright a fine sand grain, triplanar. Read off the surface's own colour,
// strongest close up, gone with distance.
const SURFACE_DETAIL = `{
    vec3 dn = normalize(vPaintNrm), sc = diffuseColor.rgb;
    float dfw = max(length(dFdx(vPaintPos)), length(dFdy(vPaintPos))), dnear = 1.0 - smoothstep(0.012, 0.09, dfw);
    float smx = max(sc.r, max(sc.g, sc.b)), smn = min(sc.r, min(sc.g, sc.b)), ssat = (smx - smn) / max(smx, 1e-4);
    float sgrass = smoothstep(0.03, 0.12, sc.g - max(sc.r, sc.b));
    float ssoil = smoothstep(0.01, 0.045, sc.r - sc.g) * (1.0 - smoothstep(0.25, 0.45, smx));
    float shard = (1.0 - smoothstep(0.14, 0.28, ssat)) * (1.0 - sgrass);
    if (dn.y > 0.6) {
      vec2 wp = vPaintPos.xz;
      vec4 t3 = texture2D(tDetail, wp * 0.5), t1 = texture2D(tDetail, wp * 0.33), t2 = texture2D(tDetail, wp * 0.085 + 0.31);
      diffuseColor.rgb *= 1.0 + ssoil * ((t3.b - 0.5) * 1.3 * mix(0.35, 1.0, dnear) + (t2.b - 0.5) * 0.45)
                            + shard * ((t1.r - 0.5) * 0.45 * dnear + (t2.r - 0.5) * 0.25)
                            + sgrass * (t3.g - 0.5) * 0.9 * mix(0.4, 1.0, dnear);
      // a few fallen leaves in the soil: straw and rust flecks where the chips are brightest
      float fl = smoothstep(0.74, 0.8, texture2D(tDetail, wp * 0.21 + 0.57).b) * ssoil * dnear;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.52, 0.36, 0.1), vec3(0.45, 0.16, 0.06), t2.g), fl * 0.8);
      /*soil*/
    } else {
      vec3 an2 = abs(dn) + 1e-3;
      float gz = (texture2D(tDetail, vPaintPos.xy * 0.9).r * an2.z + texture2D(tDetail, vPaintPos.zy * 0.9).r * an2.x) / (an2.x + an2.z);
      diffuseColor.rgb *= 1.0 + (gz - 0.5) * 0.2 * dnear;
    }
  }`;

// (planted beds: the shredded bark itself, see mulchTex)
const SOIL_TOP = 'diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tMulch, wp / 1.4).rgb * clamp(dot(sc, vec3(0.33)) / 0.085, 0.5, 1.2), ssoil * (1.0 - uPixel));';

// ── the G-buffer patch ──
// ink: 'normal' | 'soft' (foliage: only its outline against what's behind it) |
// 'none' (decals) | 'sky' (pretend to be sky, so no outline at all) |
// 'cloud' (like sky for the outlines, but it blocks the sunbeams: depth 4000)
const OUT = 'layout(location = 1) out highp vec4 gNormalDepth;\n';
// 'add' is for additive glows (rain, light pools): they write zero, which adds
// nothing to the normal/depth target, so they never disturb the ink.
// emissiveByColor: only vertices coloured pure white glow (lit windows at night).
// rim: a warm edge of sunlight where a sunlit surface turns away from you, the
// cel-animation highlight. streaks: the diagonal white glints anime draws on glass.
export function gbuffer(mat, { noInk = false, ink = noInk ? 'none' : 'normal', paint = true, emissiveByColor = false,
  rim = ink === 'normal' || ink === 'soft', streaks = false, detail = paint, relief = detail ? 0.3 : 0, gloss = 0.1, shine = 24, leaf = false, snow = 1, smooth = false, wallPhoto = '', barkPhoto = '', soil = false, tint = '' } = {}) {
  if (ink === 'normal') mat.shadowSide = THREE.DoubleSide;   // (back faces alone let light leak in a saw-tooth where a roof meets its wall)
  mat.userData.snow = paint && detail;   // (island.js: the particles sampled off it get the same snow)
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.(s, r);
    const hasNormal = /normal_fragment_begin/.test(s.fragmentShader);
    const n = hasNormal && ink !== 'none' && ink !== 'sky' && ink !== 'cloud' ? 'gFlat * 0.5 + 0.5' : 'vec3(0.5, 0.5, 1.0)';
    const depth = ink === 'sky' ? '5000.0' : ink === 'cloud' ? '4000.0' : ink === 'soft' ? '-1.0 / gl_FragCoord.w' : '1.0 / gl_FragCoord.w';
    let fs = OUT + s.fragmentShader.replace(/}\s*$/, ink === 'add' ? '  gNormalDepth = vec4(0.0);\n}' : `  gNormalDepth = vec4(${n}, ${depth});\n}`);
    const real = hasNormal && /#include <lights_toon_pars_fragment>/.test(fs);
    if (n.startsWith('gFlat')) fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  vec3 gFlat = normalize(normal);');
    if (streaks && real) fs = fs.replace('#include <normal_fragment_begin>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.042, 0.046), uReal);\n#include <normal_fragment_begin>');
    if (emissiveByColor) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (uNight > 0.0 && vColor.r > 0.9) totalEmissiveRadiance = roomGlow(vPaintPos, normalize(vPaintNrm)) * uNight * smoothstep(0.9, 1.0, vColor.r);');
    if (paint && hasNormal && /#include <project_vertex>/.test(s.vertexShader) && /#include <beginnormal_vertex>/.test(s.vertexShader)) {
      s.uniforms.tPaint = { value: paintTex() };
      s.vertexShader = 'varying vec3 vPaintPos;\nvarying vec3 vPaintNrm;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 pw = vec4(transformed, 1.0);
  vec3 pn = objectNormal;
  #ifdef USE_INSTANCING
    pw = instanceMatrix * pw; pn = mat3(instanceMatrix) * pn;
  #endif
  vPaintPos = (modelMatrix * pw).xyz;
  vPaintNrm = mat3(modelMatrix) * pn;`);
      s.uniforms.uPixel = PIXEL; s.uniforms.uSnow = SNOW_K;
      if (detail) s.uniforms.tDetail = { value: detailTex() };
      if (soil) s.uniforms.tMulch = { value: mulchTex() };
      const ph = real && (wallPhoto || barkPhoto);
      if (ph) { s.uniforms.uPhoto = PHOTO; [s.uniforms.tPhC, s.uniforms.tPhN] = photo(ph); }
      if (real) {
        s.uniforms.tGI = GI.tex; s.uniforms.uGI = GI.on; s.uniforms.uGIK = GI.k;
        s.uniforms.uReal = REAL; s.uniforms.tRelief = { value: reliefTex() };
        fs = GI_FNS + REAL_FNS + fs.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n  #if defined(RE_IndirectDiffuse)\n  irradiance = giLight(irradiance, vPaintPos, inverseTransformDirection(geometryNormal, viewMatrix));\n  #endif')
          .replace('#include <gradientmap_pars_fragment>', RAMP(leaf))
          .replace('#include <lights_toon_pars_fragment>', THREE.ShaderChunk.lights_toon_pars_fragment.replace('getGradientIrradiance( geometryNormal, directLight.direction )', 'realIrradiance( geometryNormal, directLight.direction )'));
        if (relief) fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uReal > 0.0) {
    vec3 rc = diffuseColor.rgb; float rm = max(rc.r, max(rc.g, rc.b));
    float soil = smoothstep(0.01, 0.045, rc.r - rc.g) * (1.0 - smoothstep(0.2, 0.4, rm)) * step(0.7, normalize(vPaintNrm).y);
    normal = normalize(normal - mat3(viewMatrix) * reliefSlope(vPaintPos, normalize(vPaintNrm), soil, ${relief.toFixed(2)} * uReal) * faceDirection);
  }`);
      }
      // the photograph's own relief: on walls it is laid out in the world, on bark it follows the trunk round
      if (ph && wallPhoto) fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 a = abs(normalize(vPaintNrm)); vec2 sl = phSlope(tPhN, pxPlane(vPaintPos, vPaintNrm) / 2.0) * 0.8 * uPhoto * uReal;
    vec3 sw = a.y > max(a.x, a.z) ? vec3(sl.x, 0.0, sl.y) : a.x > a.z ? vec3(0.0, sl.y, sl.x) : vec3(sl.x, sl.y, 0.0);
    normal = normalize(normal - mat3(viewMatrix) * sw * faceDirection); }`);
      if (ph && barkPhoto) fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uPhoto * uReal > 0.0) {
    vec2 bu = vMapUv * vec2(1.0, 2.0), s0 = dFdx(bu), s1 = dFdy(bu);
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), q1p = cross(q1, gFlat), q0p = cross(gFlat, q0);
    vec3 bT = q1p * s0.x + q0p * s1.x, bB = q1p * s0.y + q0p * s1.y; float dt = max(dot(bT, bT), dot(bB, bB)), sc = dt == 0.0 ? 0.0 : inversesqrt(dt);
    vec3 bn = texture2D(tPhN, bu).xyz * 2.0 - 1.0;
    normal = normalize(mix(normal, normalize((bT * bn.x + bB * bn.y) * sc * 2.2 + gFlat * bn.z), uPhoto * uReal));
  }`);
      if (ph) fs = PHOTO_FNS + 'uniform sampler2D tPhC;\nuniform sampler2D tPhN;\n' + fs;
      if (soil) fs = 'uniform sampler2D tMulch;\n' + fs;
      fs = (detail ? 'uniform sampler2D tDetail;\n' : '') + 'uniform sampler2D tPaint;\nvarying vec3 vPaintPos;\nvarying vec3 vPaintNrm;\n' + PX_FNS + fs.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 an = abs(normalize(vPaintNrm)) + 1e-3;
    float pz = texture2D(tPaint, vPaintPos.xz * 0.085).r * an.y + texture2D(tPaint, vPaintPos.xy * 0.085).r * an.z + texture2D(tPaint, vPaintPos.zy * 0.085).r * an.x;
    pz /= an.x + an.y + an.z;
    diffuseColor.rgb *= 1.0 + (pz - 0.5) * 0.17 * (1.0 - uPixel);   // hand-painted, a little weathered
    ${ph && wallPhoto ? 'diffuseColor.rgb *= mix(vec3(1.0), phRatio(tPhC, pxPlane(vPaintPos, vPaintNrm) / 2.0), uPhoto * uReal);' : ''}
    ${detail ? (soil ? SURFACE_DETAIL.replace('/*soil*/', SOIL_TOP) : smooth ? SURFACE_DETAIL.replace('* 0.2 * dnear', '* 0.06 * dnear') : SURFACE_DETAIL) + (snow < 1 ? SNOW_GLSL.replace('0.3, 0.75', '0.7, 1.1') : SNOW_GLSL) : ''}
    ${real && detail ? `{
      // weather: rain streaks down the walls, a dirty foot, soft stains. (natural look)
      vec3 wn = normalize(vPaintNrm); float up = clamp(abs(wn.y), 0.0, 1.0);
      float along = abs(wn.x) > abs(wn.z) ? vPaintPos.z : vPaintPos.x;
      float run = texture2D(tPaint, vec2(along * 0.31, vPaintPos.y * 0.022)).r, blot = texture2D(tPaint, vPaintPos.xz * 0.021 + vPaintPos.y * 0.017).r;
      float dirt = (1.0 - up) * smoothstep(0.5, 0.78, run) * 0.2 + smoothstep(0.5, 0.75, blot) * 0.12;
      dirt += (1.0 - up) * (1.0 - smoothstep(0.0, 0.35, vPaintPos.y + (run - 0.5) * 0.5)) * 0.25;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.46), dirt * uReal${smooth ? ' * 0.5' : ''});
    }` : ''}
    float wall = 1.0 - clamp(an.y, 0.0, 1.0);
    float wy = uPixel > 0.5 ? floor(vPaintPos.y * PX_D) / PX_D : vPaintPos.y;   // stepped, in pixel art
    diffuseColor.rgb *= mix(1.0, mix(0.78, 1.0, smoothstep(0.0, 1.5, wy)), wall);
    if (uPixel > 0.5) {
      // each grid pixel its own slight shade, and the odd darker or lighter speck
      vec2 pp = pxPlane(vPaintPos, vPaintNrm);
      float layer = floor(dot(vPaintPos, step(max(an.yzx, an.zxy), an)) * 2.0 + 0.5);   // which face (so parallel walls differ)
      // (clustered in 2×2 blocks so it reads as texture, not static)
      float h = pxHash(floor(pp * PX_D * 0.5) + layer * 17.0), h2 = pxHash(floor(pp * PX_D) + layer * 31.0);
      float speck = (h - 0.5) * 0.06 + (h2 > 0.965 ? -0.09 : 0.0) + (h2 < 0.03 ? 0.07 : 0.0);
      diffuseColor.rgb *= 1.0 + speck * pxFade(pp);
    }
  }`);
      // read textures one whole grid pixel at a time: move the lookup to the
      // centre of this pixel (the surface's own texture mapping, solved from
      // screen derivatives, so it works for any flat textured surface)
      fs = fs.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec2 mUv = vMapUv;
  vec2 gx = dFdx(vMapUv), gy = dFdy(vMapUv);
  if (uPixel > 0.5) {
    vec2 pp0 = pxPlane(vPaintPos, vPaintNrm);
    vec2 sp0 = (floor(pp0 * PX_D) + 0.5) / PX_D;
    mat2 mw = mat2(dFdx(pp0), dFdy(pp0));
    if (abs(determinant(mw)) > 1e-12) mUv += mat2(gx, gy) * (inverse(mw) * (sp0 - pp0));
  }
  vec4 mTx = textureGrad(map, mUv, gx, gy);
  ${ph && barkPhoto ? `mTx.rgb = mix(mTx.rgb, 0.26 * barkTone(phRatio(tPhC, vMapUv * vec2(1.0, 2.0))), uPhoto * uReal);` : ''}
  diffuseColor *= mTx;
#endif`);
    }
    const toon = /#include <opaque_fragment>/.test(fs) && /vViewPosition/.test(fs) && hasNormal;
    if (toon && (rim || streaks)) {
      s.uniforms.uSunView = SUN_VIEW;
      s.uniforms.uDay = DAY;
      const R1 = real && paint, soft = R1 ? '(1.0 - uReal)' : '1.0';
      fs = 'uniform vec3 uSunView;\nuniform float uDay;\n' + fs.replace('#include <opaque_fragment>', `${R1 ? `if (uReal > 0.0) {
    // the sheen: sunlight where it isn't in shadow (how lit this point is, read back from its diffuse light), and the sky
    vec3 Vr = normalize(vViewPosition), Hr = normalize(Vr + uSunView);
    vec3 lightIn = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
    float fr = pow(1.0 - clamp(dot(normal, Vr), 0.0, 1.0), 5.0);
    vec3 Rw = inverseTransformDirection(reflect(-Vr, normal), viewMatrix);
    vec3 skyR = mix(vec3(0.16, 0.15, 0.14), mix(vec3(0.95, 0.8, 0.62), vec3(0.42, 0.52, 0.66), smoothstep(0.1, 0.8, Rw.y)), smoothstep(-0.02, 0.14, Rw.y));
    skyR = mix(skyR, duskSky(Rw) * smoothstep(-0.05, 0.05, Rw.y), uNight);
    ${streaks ? `float sunR = pow(max(dot(reflect(-Vr, normal), uSunView), 0.0), 900.0);
    float hedge = texture2D(tPaint, vec2(atan(Rw.z, Rw.x) * 0.45, 0.3)).r * 0.5 - 0.12;                            // what stands across from it
    skyR = mix(vec3(0.10, 0.11, 0.09) * mix(1.0, 0.3, uNight), skyR, smoothstep(hedge, hedge + 0.14, Rw.y));
    outgoingLight += skyR * ${tint ? `vec3(${tint}) * (0.34 + 0.66 * fr)` : '(0.16 + 0.84 * fr)'} * uReal + vec3(1.0, 0.85, 0.6) * sunR * 7.0 * uDay * uReal;`
    : `float sp = pow(max(dot(normal, Hr), 0.0), ${shine.toFixed(1)});
    outgoingLight += ((lightIn * sp * (1.0 - uNight) + gLampSheen) * ${(gloss * 1.6).toFixed(3)} + skyR * fr * ${(gloss * 1.2).toFixed(3)}) * uReal;`}
  }` : ''}${rim ? `{
    vec3 Vv = normalize(vViewPosition);
    float ndv = clamp(dot(normal, Vv), 0.0, 1.0);
    float lit = smoothstep(0.02, 0.3, dot(normal, uSunView));
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.7) * pow(1.0 - ndv, 3.0) * lit * 0.3 * uDay * ${soft};
  }` : ''}${streaks && /vPaintPos/.test(fs) ? `{
    float st = fract(dot(vPaintPos, vec3(0.45, 0.9, 0.45)) * 0.42);
    float band = smoothstep(0.0, 0.03, st) * (1.0 - smoothstep(0.12, 0.15, st)) + smoothstep(0.22, 0.24, st) * (1.0 - smoothstep(0.27, 0.29, st));
    outgoingLight = mix(outgoingLight, vec3(1.0), band * 0.5 * uDay * ${soft});
  }` : ''}
  #include <opaque_fragment>`);
    }
    // pixel art: the light steps through a small palette, dithered on the grid
    if (/uniform float uPixel;/.test(fs) && /#include <opaque_fragment>/.test(fs)) {
      fs = fs.replace('#include <opaque_fragment>', `if (uPixel > 0.5) {
    vec2 pq = pxPlane(vPaintPos, vPaintNrm);
    float bd = mix(0.5, pxBayer(floor(pq * PX_D)), pxFade(pq));
    vec3 gq = pow(max(outgoingLight, 0.0), vec3(1.0 / 2.2));
    gq = floor(gq * 16.0 + 0.5 + (bd - 0.5) * 0.45) / 16.0;
    outgoingLight = pow(gq, vec3(2.2));
  }
  #include <opaque_fragment>`);
    }
    if (real) {          // the lamps, at night (night.js)
      Object.assign(s.uniforms, nightUniforms);
      fs = LAMP_FNS + (emissiveByColor ? ROOM_FNS : '') + fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if (uNight > 0.0) { vec3 vw = vViewPosition * mat3(viewMatrix); reflectedLight.directDiffuse += diffuseColor.rgb * lampLight(cameraPosition - vw, inverseTransformDirection(normal, viewMatrix), normalize(vw), ${shine.toFixed(1)}, ${leaf ? '1.0' : '0.0'}); }`);
    }
    s.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `gbufA|${smooth ? 1 : 0}|${wallPhoto}|${barkPhoto}|${soil ? 1 : 0}|${snow}|${relief}|${gloss}|${shine}|${leaf === 'petal' ? 2 : leaf ? 1 : 0}|${detail ? 1 : 0}|${ink}|${paint ? 1 : 0}|${emissiveByColor ? 1 : 0}|${rim ? 1 : 0}|${streaks ? 1 : 0}|${mat.type}|${mat.map ? 1 : 0}|${mat.alphaTest}|${tint}`;
  return mat;
}

// ── ground detail ──
// What the painted ground maps are too coarse to hold, added in world space: sand and aggregate
// and soft stains on concrete and asphalt, blades on grass, chips in the mulch, and on the quad's
// slabs saw-cut joints with a little depth (a dark groove, a lit lip). Which is which is read off
// the ground's own colour (grey: hard; green: grass; brown and dark: soil), so every painted map
// gets it. Fine detail fades out with distance, so nothing shimmers.
let DETAIL = null;
function detailTex() {
  if (DETAIL) return DETAIL;
  const S = 512;
  let sd = 21; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  // draw fn at (x, y) and again wherever it crosses an edge, so each layer tiles
  const wrapAt = (x, y, m, fn) => {
    for (const ox of x < m ? [0, S] : x > S - m ? [0, -S] : [0]) for (const oy of y < m ? [0, S] : y > S - m ? [0, -S] : [0]) fn(x + ox, y + oy);
  };
  const layer = (base, draw) => {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'); g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, S, S);
    draw(g); return g.getImageData(0, 0, S, S).data;
  };
  const conc = layer(128, (g) => {
    const img = g.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = (r() - 0.5) * 40; d[i] = d[i + 1] = d[i + 2] = 128 + k; }   // sand
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 2200; i++) {                              // aggregate: small stones, dark and light
      const x = r() * S, y = r() * S, rr = 1.1 + r() * 2.4, e = 0.55 + r() * 0.45, a = r() * 3, v = r() < 0.55 ? 64 + r() * 40 : 176 + r() * 50;
      g.fillStyle = `rgba(${v},${v},${v},0.85)`;
      wrapAt(x, y, 4, (X, Y) => { g.beginPath(); g.ellipse(X, Y, rr, rr * e, a, 0, Math.PI * 2); g.fill(); });
    }
    for (let i = 0; i < 26; i++) {                                // soft stains and wear
      const x = r() * S, y = r() * S, rr = 30 + r() * 90, v = r() < 0.7 ? 88 : 168;
      wrapAt(x, y, rr, (X, Y) => {
        const gr = g.createRadialGradient(X, Y, 0, X, Y, rr);
        gr.addColorStop(0, `rgba(${v},${v},${v},${0.3 + r() * 0.2})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = gr; g.fillRect(X - rr, Y - rr, rr * 2, rr * 2);
      });
    }
  });
  const grass = layer(112, (g) => {                              // brush strokes of blades, lighter toward their tips
    g.lineCap = 'round';
    for (let i = 0; i < 6400; i++) {
      const big = i < 1400;                                      // broad painterly strokes first, then fine blades over them
      const x = r() * S, y = r() * S, L = big ? 16 + r() * 26 : 6 + r() * 12, a = -Math.PI / 2 + (r() - 0.5) * 1.2;
      const v = big ? 60 + r() * 140 : 70 + r() * 150, w = big ? 3 + r() * 4 : 1.1 + r() * 1.6;
      const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L;
      const gr = g.createLinearGradient(x, y, x2, y2);
      gr.addColorStop(0, `rgb(${v * 0.6},${v * 0.6},${v * 0.6})`); gr.addColorStop(1, `rgb(${v},${v},${v})`);
      g.strokeStyle = gr; g.lineWidth = w;
      wrapAt(x, y, 16, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + x2 - x, Y + y2 - y); g.stroke(); });
    }
  });
  const mulch = layer(128, (g) => {                              // bark chips, every which way
    for (let i = 0; i < 2600; i++) {
      const x = r() * S, y = r() * S, w = 3 + r() * 8, h = 1.4 + r() * 3, a = r() * Math.PI, v = 55 + r() * 160;
      g.fillStyle = `rgb(${v},${v},${v})`;
      wrapAt(x, y, 8, (X, Y) => { g.save(); g.translate(X, Y); g.rotate(a); g.fillRect(-w / 2, -h / 2, w, h); g.restore(); });
    }
  });
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), out = g.createImageData(S, S);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = conc[i]; out.data[i + 1] = grass[i]; out.data[i + 2] = mulch[i]; out.data[i + 3] = 255; }
  g.putImageData(out, 0, 0);
  DETAIL = new THREE.CanvasTexture(c);
  DETAIL.wrapS = DETAIL.wrapT = THREE.RepeatWrapping;
  DETAIL.colorSpace = THREE.NoColorSpace;
  DETAIL.anisotropy = maxAniso;
  return DETAIL;
}
// The same grains as relief: how the surface slopes, along u and v. rg: concrete, stucco, paint; ba: bark chips.
let RELIEF = null;
function reliefTex() {
  if (RELIEF) return RELIEF;
  detailTex();
  const S = 512, d = DETAIL.image.getContext('2d').getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  const h = [0, 2].map((ch) => {                              // a little smoothed, so grains are rounded
    const a = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += d[(((y + j) & 511) * S + ((x + i) & 511)) * 4 + ch]; a[y * S + x] = v / 9; }
    return a;
  });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h.forEach((a, k) => {
    const o = (y * S + x) * 4 + k * 2, g = [2.6, 1.3][k];
    out[o] = Math.max(0, Math.min(255, 128 + (a[y * S + ((x + 1) & 511)] - a[y * S + ((x - 1) & 511)]) * g));
    out[o + 1] = Math.max(0, Math.min(255, 128 + (a[((y + 1) & 511) * S + x] - a[((y - 1) & 511) * S + x]) * g));
  });
  RELIEF = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  RELIEF.wrapS = RELIEF.wrapT = THREE.RepeatWrapping; RELIEF.magFilter = THREE.LinearFilter; RELIEF.minFilter = THREE.LinearMipmapLinearFilter;
  RELIEF.generateMipmaps = true; RELIEF.anisotropy = maxAniso; RELIEF.needsUpdate = true;
  return RELIEF;
}
// Shredded bark, from Ethan's photo of the cedar's bed (IMG_2334; "大块的长条… 不是细粉"): long torn strips lying every which
// way, each with its grain, its lit and its shaded edge, and a shadow under it. One tile is 1.4 m; alpha is the height.
let MULCH = null;
function mulchTex() {
  if (MULCH) return MULCH;
  const S = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d'); };
  const g = mk(), h = mk(); let sd = 77; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#2b1a11'; g.fillRect(0, 0, S, S); h.fillStyle = '#000'; h.fillRect(0, 0, S, S);
  const COL = [[176, 130, 90], [152, 106, 70], [198, 154, 110], [128, 84, 56], [166, 114, 76], [212, 176, 132], [104, 70, 50], [160, 138, 116]], N = 3300;
  for (let i = 0; i < N; i++) {
    const up = i / N, L = 24 + Math.pow(r(), 1.6) * 74, w = 5 + r() * 10, a = r() * 6.283, x = r() * S, y = r() * S, bend = (r() - 0.5) * L * 0.22, c = COL[(r() * COL.length) | 0], v = (0.62 + up * 0.42) * (0.85 + r() * 0.3);
    const n = 6, top = [], bot = [];
    for (let k = 0; k <= n; k++) { const t = k / n, q = Math.min(1, Math.min(t, 1 - t) * 5 + 0.25), px = (t - 0.5) * L, b = bend * (1 - 4 * (t - 0.5) * (t - 0.5)); top.push([px, b - w / 2 * q * (0.75 + r() * 0.35)]); bot.unshift([px, b + w / 2 * q * (0.75 + r() * 0.35)]); }
    const P = [...top, ...bot], fib = Array.from({ length: 3 }, () => [r() - 0.5, r() < 0.6 ? 0 : 1, 0.15 + r() * 0.25]), flip = Math.sin(a) + Math.cos(a) > 0 ? 1 : -1;
    const path = (q, dx, dy) => { q.beginPath(); P.forEach(([X, Y], k) => (k ? q.lineTo(X + dx, Y + dy) : q.moveTo(X + dx, Y + dy))); q.closePath(); };
    const rgb = (k) => `rgb(${c.map((e) => Math.min(255, e * v * k) | 0).join()})`;
    for (const ox of x < 60 ? [0, S] : x > S - 60 ? [0, -S] : [0]) for (const oy of y < 60 ? [0, S] : y > S - 60 ? [0, -S] : [0]) {
      for (const q of [g, h]) { q.save(); q.translate(x + ox, y + oy); q.rotate(a); }
      g.fillStyle = 'rgba(16,8,4,0.5)'; path(g, 1.5 * flip, 2.5 * flip); g.fill();
      const e = g.createLinearGradient(0, -w / 2, 0, w / 2), lo = flip > 0 ? [1.18, 1, 0.66] : [0.66, 1, 1.18]; lo.forEach((k, j) => e.addColorStop(j / 2, rgb(k)));
      g.fillStyle = e; path(g, 0, 0); g.fill();
      for (const [o, b, al] of fib) { g.strokeStyle = b ? `rgba(255,226,186,${al})` : `rgba(40,20,10,${al})`; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-L * 0.44, o * w * 0.7); g.quadraticCurveTo(0, o * w * 0.7 + bend * 1.6, L * 0.44, o * w * 0.7); g.stroke(); }
      const H = 60 + up * 150, he = h.createLinearGradient(0, -w / 2, 0, w / 2); [0.72, 1, 0.72].forEach((k, j) => he.addColorStop(j / 2, `rgb(${(H * k) | 0},0,0)`));
      h.fillStyle = he; path(h, 0, 0); h.fill();
      g.restore(); h.restore();
    }
  }
  const im = g.getImageData(0, 0, S, S).data, hi = h.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = im[i]; out[i + 1] = im[i + 1]; out[i + 2] = im[i + 2]; out[i + 3] = hi[i]; }
  MULCH = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  MULCH.colorSpace = THREE.SRGBColorSpace; MULCH.wrapS = MULCH.wrapT = THREE.RepeatWrapping; MULCH.magFilter = THREE.LinearFilter; MULCH.minFilter = THREE.LinearMipmapLinearFilter;
  MULCH.generateMipmaps = true; MULCH.anisotropy = maxAniso; MULCH.needsUpdate = true;
  return MULCH;
}
// Apply it to a ground material (after gbuffer()). grid: [x0, z0, dx, dz] of the slab joints.
// bed: [x, z, r], a round planted bed the joints stop at (they showed through the snow lying on it).
// The beds are cut out of it wherever bedMap() says (ground.js lays the bark in them); bark: this is that bark.
let BEDS = null;
function bedMap() {                       // metres to the nearest bed's edge, and to the nearest lawn's or the stage's: 15 cm apart
  if (BEDS) return BEDS;
  const [x0, z0, x1, z1] = QBOX, w = Math.round((x1 - x0) / 0.15), h = Math.round((z1 - z0) / 0.15), d = new Uint16Array(w * h * 2), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + ((i + 0.5) / w) * (x1 - x0), z = z0 + ((j + 0.5) / h) * (z1 - z0), k = (j * w + i) * 2; d[k] = H(bedDist(x, z)); d[k + 1] = H(lawnDist(x, z)); }
  BEDS = new THREE.DataTexture(d, w, h, THREE.RGFormat, THREE.HalfFloatType); BEDS.magFilter = BEDS.minFilter = THREE.LinearFilter; BEDS.unpackAlignment = 4; BEDS.needsUpdate = true;
  return BEDS;
}
// (grid's fifth value: no joints where snow lies, for ground that is part asphalt)
export function groundDetail(mat, { grid = null, bark = false } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.(s, r);
    s.uniforms.tDetail = { value: detailTex() }; s.uniforms.uRealG = REAL; s.uniforms.uPixel = PIXEL; s.uniforms.uDry = DRY_K; s.uniforms.uSnowG = SNOW_K;
    s.uniforms.uPhoto = PHOTO; s.uniforms.tMulch = { value: mulchTex() };
    [s.uniforms.tCoC, s.uniforms.tCoN] = photo('concrete'); [s.uniforms.tAsC, s.uniforms.tAsN] = photo('asphalt'); [s.uniforms.tGrC, s.uniforms.tGrN] = photo('grass');
    s.uniforms.tBeds = { value: bedMap() }; s.uniforms.uQBox = { value: new THREE.Vector4(...QBOX) };
    s.uniforms.uGrid = { value: grid ? new THREE.Vector4(...grid) : new THREE.Vector4(0, 0, 0, 0) };
    s.vertexShader = 'varying vec3 vGW;\nflat varying vec3 vCoA, vAsA, vGrA;\nuniform sampler2D tCoC, tAsC, tGrC;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;
  // (each photograph's own average: the same everywhere, so it is read here and not at every point)
  vCoA = 1.0 / max(textureLod(tCoC, vec2(0.5), 10.0).rgb, vec3(0.02)); vAsA = 1.0 / max(textureLod(tAsC, vec2(0.5), 10.0).rgb, vec3(0.02)); vGrA = 1.0 / max(textureLod(tGrC, vec2(0.5), 10.0).rgb, vec3(0.02));`);
    s.fragmentShader = PHOTO_FNS + 'uniform float uDry, uSnowG;\nuniform sampler2D tCoC;\nuniform sampler2D tCoN;\nuniform sampler2D tAsC;\nuniform sampler2D tAsN;\nuniform sampler2D tMulch;\nuniform sampler2D tGrC;\nuniform sampler2D tGrN;\nfloat gGr = 0.0;\nvec3 gMix = vec3(0.0);\nuniform sampler2D tDetail;\nuniform vec4 uGrid;\nuniform sampler2D tBeds;\nuniform vec4 uQBox;\nvec2 gSl = vec2(0.0);\nuniform float uRealG;\nvarying vec3 vGW;\nflat varying vec3 vCoA, vAsA, vGrA;\nvec2 gDx, gDy;\nvec3 phC(sampler2D t, vec2 uv, float k){ return textureGrad(t, uv, gDx * k, gDy * k).rgb; }\nvec2 phS(sampler2D t, vec2 uv, float k){ vec3 n = phC(t, uv, k) * 2.0 - 1.0; return -n.xy / max(n.z, 0.35); }\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // gMix: how much of this point is concrete, asphalt, bark
    // (only what is really here is read: this shader covers half the screen)
    vec2 gp = vGW.xz, sl = vec2(0.0);
    if (uPhoto * uRealG > 0.0) {
      if (gMix.x > 0.004) sl += phS(tCoN, gp / 3.0, 1.0 / 3.0) * 1.35 * gMix.x;
      if (gGr > 0.004) sl += (phS(tGrN, gp / 1.4, 1.0 / 1.4) * 0.8 + phS(tGrN, vec2(gp.y, -gp.x) / 5.3, 1.0 / 5.3) * 0.35) * gGr;
      if (gMix.y > 0.004) sl += phS(tAsN, gp / 2.1, 1.0 / 2.1) * 0.9 * gMix.y;
      sl *= uPhoto * uRealG;
    }
    if (gMix.z > 0.0) {
      vec2 q = gp / 1.4; float e = 1.0 / 1024.0;
      vec2 hs = vec2(texture2D(tMulch, q + vec2(e, 0.0)).a - texture2D(tMulch, q - vec2(e, 0.0)).a, texture2D(tMulch, q + vec2(0.0, e)).a - texture2D(tMulch, q - vec2(0.0, e)).a);
      sl += clamp(hs * 2.4, -1.1, 1.1) * gMix.z * uRealG;
    }
    sl += gSl * uRealG;
    normal = normalize(normal - mat3(viewMatrix) * vec3(sl.x, 0.0, sl.y));
  }`).replace('#include <alphamap_fragment>', `{
    vec3 c = diffuseColor.rgb;
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / max(mx, 1e-4);
    float grass = smoothstep(0.03, 0.12, c.g - max(c.r, c.b));
    ${!bark ? 'if (uDry > 0.5) grass = max(grass, step(c.r * 0.62, c.g) * step(c.b, c.g * 0.55) * step(0.03, c.g) * step(mx, 0.6));' : ''}      // (gone dry: as lawn.js reads it)
    float soil = smoothstep(0.015, 0.06, c.r - c.g) * (1.0 - smoothstep(0.25, 0.45, mx));
    float hard = (1.0 - smoothstep(0.14, 0.28, sat)) * (1.0 - grass);
    ${bark ? 'float sn = smoothstep(0.12, 0.34, mn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.92), sn); hard = 0.0; grass = 0.0; soil = 1.0 - sn;' : ''}      // (a bed: bark, or snow lying on it)
    float dry = 1.0 - smoothstep(0.7, 0.82, mn), tar = 1.0 - smoothstep(0.2, 0.34, mx);   // (not snow; dark grey is asphalt)
    gMix = vec3(hard * (1.0 - tar) * dry, hard * tar, soil * (1.0 - uPixel));
    gGr = grass;
    vec2 wp = vGW.xz; gDx = dFdx(wp); gDy = dFdy(wp);
    vec4 qe = vec4(wp - uQBox.xy, uQBox.zw - wp); vec2 bd = min(min(qe.x, qe.y), min(qe.z, qe.w)) > 0.0 ? textureLod(tBeds, qe.xy / (uQBox.zw - uQBox.xy), 0.0).rg : vec2(9.0);
    float rimD = bd.r;
    ${bark ? 'if (rimD > 0.03) discard;' : 'if (rimD < 0.0) discard;'}
    // the quad's worked-over concrete, easing into the plain ground at its open sides
    float zone = uGrid.z > 0.0 ? smoothstep(0.0, 1.2, qe.x) * smoothstep(0.0, 3.0, min(qe.y, min(qe.z, qe.w))) * uRealG * (1.0 - uPixel) : 0.0;
    float fw = max(length(gDx), length(gDy));            // metres per screen pixel
    float near = 1.0 - smoothstep(0.02, 0.12, fw);
    vec4 f1 = texture2D(tDetail, wp * 0.33), f2 = texture2D(tDetail, wp * 0.085 + 0.31), f3 = texture2D(tDetail, wp * 0.5);
    float k = 1.0 + hard * ((f1.r - 0.5) * 0.5 * near * (1.0 - 0.8 * uPhoto * uRealG) + (f2.r - 0.5) * 0.36)
                  + grass * (1.0 - 0.6 * uPhoto * uRealG) * ((f3.g - 0.5) * 1.1 * mix(0.4, 1.0, near) + (f2.g - 0.5) * 0.5)
                  + soil * (f3.b - 0.5) * 1.1 * mix(0.35, 1.0, near);
    diffuseColor.rgb *= k;
    // the photographs, each laid twice (once much larger and turned) so the tile never shows
    if (uPhoto * uRealG > 0.0) {
      vec2 wq = vec2(wp.y, -wp.x);
      if (grass > 0.004) {      // mown turf (ambientCG): its blades close up, its thin and thick patches further off
        vec3 gr = phC(tGrC, wp / 1.4, 1.0 / 1.4) * vGrA * mix(vec3(1.0), phC(tGrC, wq / 5.3, 1.0 / 5.3) * vGrA, 0.45);
        diffuseColor.rgb *= mix(vec3(1.0), clamp(gr, 0.25, 2.4), grass * uPhoto * uRealG);
      }
      if (gMix.x > 0.004) {
        vec3 co = pow(phC(tCoC, wp / 3.0, 1.0 / 3.0) * vCoA * mix(vec3(1.0), phC(tCoC, wq / 13.0, 1.0 / 13.0) * vCoA, 0.7), vec3(1.5));
        co = mix(co, vec3(1.0 + (dot(co, vec3(0.333)) - 1.0) * 0.55), zone);
        diffuseColor.rgb *= mix(vec3(1.0), co, gMix.x * uPhoto * uRealG);
      }
      if (gMix.y > 0.004) diffuseColor.rgb *= mix(vec3(1.0), phC(tAsC, wp / 2.1, 1.0 / 2.1) * vAsA * mix(vec3(1.0), phC(tAsC, wq / 9.0, 1.0 / 9.0) * vAsA, 0.6), gMix.y * uPhoto * uRealG);
    }
    diffuseColor.rgb *= mix(vec3(1.0), mix(mix(vec3(0.74, 0.69, 0.62), vec3(0.75, 0.75, 0.74), zone), vec3(0.72, 0.73, 0.76), tar), hard * uRealG * (1.0 - smoothstep(0.7, 0.82, mn)));   // (not snow)
    if (gMix.z > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, phC(tMulch, wp / 1.4, 1.0 / 1.4) * mix(vec3(1.0), vec3(0.98, 0.42, 0.43), smoothstep(3.6, 4.6, c.r / max(c.g, 0.002))) * clamp(dot(c, vec3(0.33)) / 0.085, 0.5, 1.2) * (0.85 + (f2.b - 0.5) * 0.9), gMix.z);   // (torn bark)
    diffuseColor.rgb += grass * (f2.g - 0.5) * vec3(0.07, 0.04, -0.04);      // patches a touch yellower or bluer
    if (uGrid.z > 0.0) {
      vec2 fq = fract((wp - uGrid.xy) / uGrid.zw) * uGrid.zw, d2 = min(fq, uGrid.zw - fq);
      float d = min(d2.x, d2.y), w = 0.012 * (1.0 - zone * (0.35 + 0.4 * f1.r)) + fw * mix(0.5, 0.3, zone), e = min(fq.x, fq.y);
      float groove = 1.0 - smoothstep(w, w * 2.2, d);
      float lip = smoothstep(w, w * 1.6, e) * (1.0 - smoothstep(w * 1.6, w * 3.4, e));
      float pave = hard * smoothstep(0.35, 0.5, mx) * (1.0 - smoothstep(0.05, 0.14, fw))${grid?.[4] ? ' * (1.0 - uSnowG)' : ''};
      vec2 cell = floor((wp - uGrid.xy) / uGrid.zw);
      float tone = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;   // each slab poured a shade apart
      diffuseColor.rgb *= (1.0 - (0.5 + 0.2 * zone) * groove * pave) * (1.0 + 0.14 * lip * pave) * (1.0 + tone * 0.08 * hard * smoothstep(0.35, 0.5, mx));
      if (zone * hard * dry > 0.0) {
        float zh = zone * hard * dry;
        // broomed while it was wet: fine lines all one way (IMG_2339)
        float bf = 1.0 - smoothstep(0.0015, 0.009, fw), b0 = texture2D(tDetail, vec2(wp.x * 0.05, wp.y * 1.7)).r, b1 = texture2D(tDetail, vec2(wp.x * 0.05, wp.y * 1.7 + 0.006)).r;
        gSl.y += (b1 - b0) * 0.55 * bf * zh; diffuseColor.rgb *= 1.0 + (b0 - 0.5) * 0.22 * bf * zh;
        // no slab is quite level, and none quite flat
        vec2 tl = fract(sin(vec2(dot(cell, vec2(41.3, 17.7)), dot(cell, vec2(12.1, 63.9)))) * 9631.7) - 0.5;
        gSl += (tl * 0.035 + 0.014 * vec2(sin(wp.x * 0.9 + 1.3 * sin(wp.y * 0.7)), sin(wp.y * 1.1 + wp.x * 0.4))) * zh;
        gSl += vec2(fq.x < d2.x + 1e-4 ? 1.0 : -1.0, fq.y < d2.y + 1e-4 ? 1.0 : -1.0) * (1.0 - smoothstep(w, w + 0.03, vec2(d2))) * -0.3 * zh * pave;   // eased at the joints
        // where water stood, where it runs off the beds, and the traffic between
        float wet = smoothstep(0.52, 0.66, texture2D(tDetail, wp * 0.037 + 0.71).r) * 0.16 + smoothstep(0.55, 0.7, texture2D(tDetail, wp * 0.13 + 0.2).r) * 0.08;
        wet += (exp(-rimD * 3.2) + step(0.0, bd.g) * exp(-bd.g * 3.6) * 0.8) * (0.16 + 0.35 * f1.r * f1.r);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.53, 0.46), wet * zh);
      }
    }
  }
  #include <alphamap_fragment>`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `gdet|${bark ? 1 : 0}${grid?.[4] ? 's' : ''}|` + key();
  return mat;
}

// ── canvas textures ──
export function canvasTex(w, h, draw, { repeat = null, srgb = true, mips = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / repeat[0], 1 / repeat[1]); }
  t.anisotropy = maxAniso;
  t.generateMipmaps = mips;
  return t;
}

function noise(g, w, h, amount, seed = 7) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (r() - 0.5) * amount;
    d[i] += k; d[i + 1] += k; d[i + 2] += k;
  }
  g.putImageData(img, 0, 0);
}

export function makeTextures() {
  const T = {};
  // B and R: smooth painted precast with a shallow reveal every 1.25 m and a joint every 2.5 m (IMG_2342, 2377). No grain:
  // Ethan, "不是很像", of anything rough.
  T.stucco = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 4);
    let sd = 9; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(90,80,60,${0.05 + r() * 0.08})`; g.fillRect(r() * w, r() * h, 1 + r(), 1 + r()); }   // the odd pinhole
    g.fillStyle = 'rgba(90,70,40,0.26)';
    for (let i = 0; i < 2; i++) g.fillRect(0, i * 256, w, 4);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 2; i++) g.fillRect(0, i * 256 + 4, w, 1);   // the lit lip of each reveal
    g.fillStyle = 'rgba(90,70,40,0.07)'; g.fillRect(0, 0, 3, h);
  }, { repeat: [2.5, 2.5] });

  // Glass: sky-bright at the top, dark below, and an anime glint across it.
  T.glass = canvasTex(128, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#9fc3dd'); gr.addColorStop(0.45, '#56738a'); gr.addColorStop(1, '#2f3f4d');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.moveTo(w * 0.15, h); g.lineTo(w * 0.45, h); g.lineTo(w * 1.1, h * 0.25); g.lineTo(w * 0.8, h * 0.25); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(w * 0.55, h); g.lineTo(w * 0.65, h); g.lineTo(w * 1.2, h * 0.45); g.lineTo(w * 1.1, h * 0.45); g.fill();
  }, { repeat: [1.6, 2.4] });

  // Bark: long broken plates with dark furrows between them, running up the trunk. RGB the colour (tinted per tree), and
  // the same picture as height. Tiles both ways; one tile is 1.2 m round and 2.4 m up.
  T.bark = canvasTex(512, 1024, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data;
    const hs = (x, y) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };
    const N = (x, y, px, py) => {                               // value noise with whole periods, so it tiles
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), m = (p, q) => ((p % q) + q) % q;
      const A = hs(m(i, px), m(j, py)), B = hs(m(i + 1, px), m(j, py)), C = hs(m(i, px), m(j + 1, py)), D = hs(m(i + 1, px), m(j + 1, py));
      return (A * (1 - a) + B * a) * (1 - b) + (C * (1 - a) + D * a) * b;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x / w, Y = y / h, wob = (N(X * 6, Y * 14, 6, 14) - 0.5) * 0.09 + (N(X * 16 + 3, Y * 40, 16, 40) - 0.5) * 0.03;
      const U = (X + wob) * 13, r1 = Math.abs(N(U, Y * 5, 13, 5) * 2 - 1), r2 = Math.abs(N(U * 2 + 5, Y * 13, 26, 13) * 2 - 1);
      const furrow = Math.min(1, r1 * 2.6) * 0.72 + Math.min(1, r2 * 2.2) * 0.28;                   // 0 in the cracks
      const cross = Math.min(1, Math.abs(N(X * 9 + 2, Y * 34 + wob * 40, 9, 34) * 2 - 1) * 5 + 0.45), fine = N(X * 90, Y * 200, 90, 200) * 0.6 + N(X * 180, Y * 90, 180, 90) * 0.4;
      const H = furrow * cross, v = 48 + H * 150 + (fine - 0.5) * 62 * (0.3 + H), warm = N(X * 5 + 7, Y * 7, 5, 7);
      const o = (y * w + x) * 4; d[o] = v * (1.0 + warm * 0.08); d[o + 1] = v * (0.97 + (1 - warm) * 0.05); d[o + 2] = v * (0.94 + (1 - warm) * 0.08); d[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, { repeat: [1.2, 2.4] });

  T.louver = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#d9dadc'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = '#6e7277'; g.fillRect(0, y + 9, w, 5); g.fillStyle = '#f2f2f2'; g.fillRect(0, y, w, 2); }
  }, { repeat: [1, 0.25] });

  T.roof = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); noise(g, w, h, 26, 3);
  }, { repeat: [4, 4] });

  T.solar = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b8c6d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#233a63';
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    g.fillStyle = 'rgba(160,190,230,0.35)';
    for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1, h);
  }, { repeat: [1, 1] });

  T.metal = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 0, 4, h);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(5, 0, 3, h);
  }, { repeat: [0.55, 4] });

  // Board-and-batten siding (the P portables): a groove every 0.4 m, lit on one edge.
  T.siding = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 8, 5);
    g.fillStyle = 'rgba(70,60,45,0.22)'; g.fillRect(0, 0, 3, h);
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(3, 0, 2, h);
  }, { repeat: [0.4, 3] });

  T.brick = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#8f8a86'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 3; col++) {
        const x = col * 64 + (row % 2) * 32, y = row * 16;
        g.fillStyle = ['#4a403d', '#554943', '#3f3735'][(row + col + 3) % 3];
        g.fillRect(x + 2, y + 2, 60, 12);
      }
    }
  }, { repeat: [0.8, 0.4] });

  // Chain-link fence: a diamond mesh, see-through between the wires.
  T.chain = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.closePath(); g.stroke();
  }, { repeat: [0.12, 0.12] });

  // The furniture's coated steel mesh: small diamonds punched through, each wire lit on its upper side.
  T.mesh = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.lineCap = 'round';
    for (const [o, v, lw] of [[2, 120, 15], [-2, 235, 7]]) {
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = lw;
      for (const [a, b] of [[-1, 0], [0, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [1, 1], [-1, 1], [1, -1]]) { const x = a * w, y = b * h + o; g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w / 2, y); g.lineTo(x + w, y + h / 2); g.lineTo(x + w / 2, y + h); g.closePath(); g.stroke(); }
    }
  }, { repeat: [0.055, 0.03] });

  // Foliage atlas, drawn in greys so each tree tints it: [leaf clump | needle clump | solid].
  T.leaves = canvasTex(1536, 512, (g) => {
    let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    g.clearRect(0, 0, 1536, 512);
    g.scale(2, 2);                                              // drawn at twice the size: crisper leaves
    // broad leaves: one spray, as it grows. A stem from the foot of the picture, twigs off it, leaves along the twigs,
    // each darker underneath where the next one shades it. (nature.js stands them on the branches by their foot.)
    const leaf = (x, y, a, w, v) => {
      g.save(); g.translate(x, y); g.rotate(a);
      const h = w * 0.55, q = (k) => `rgb(${v * k | 0},${v * k | 0},${v * k * 0.97 | 0})`;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w * 0.5, -h, w * 1.3, -h * 0.9, w * 2, 0); g.bezierCurveTo(w * 1.3, h * 0.9, w * 0.5, h, 0, 0);
      const gr = g.createLinearGradient(0, -h, 0, h); gr.addColorStop(0, q(1.04)); gr.addColorStop(0.47, q(0.94)); gr.addColorStop(0.53, q(0.8)); gr.addColorStop(1, q(0.9));
      g.fillStyle = gr; g.fill();
      g.lineWidth = 0.35; g.strokeStyle = q(1.18); g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 1.8, 0); g.stroke();
      g.restore();
    };
    // a spray is a branchlet: a stem, side twigs, and on them leaves a few centimetres long, thick inside, loose at the edge
    for (const [pass, n] of [[0, 17], [1, 17]]) for (let i = 0; i < n; i++) {          // the back twigs first, in shadow
      const t = (i + 0.5) / n, side = i % 2 ? 1 : -1, y0 = 250 - t * 178, x0 = 128 + Math.sin(t * 5 + pass) * 7;
      const L = (66 + r() * 52) * Math.sin(0.55 + t * 2.0), a = -Math.PI / 2 + side * (1.2 - t * 0.8 + (r() - 0.5) * 0.4);
      const bend = (r() - 0.5) * 0.5, at = (u) => [x0 + Math.cos(a + bend * u) * L * u, y0 + Math.sin(a + bend * u) * L * u];
      const [x1, y1] = at(1);
      g.strokeStyle = 'rgb(92,84,74)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(...at(0.5), x1, y1); g.stroke();
      for (let k = 0, m = 17; k <= m; k++) {
        const u = 0.1 + (k / m) * 0.9, q = k === m ? 0 : (k % 2 ? 1 : -1) * (0.6 + r() * 0.65), w = 4.2 + r() * 3.4, [lx, ly] = at(u);
        if (lx < 6 || lx > 250 || ly < 6) continue;
        leaf(lx, ly, a + bend * u + q, w, Math.round((pass ? 192 : 116) + r() * 48 + t * 14));
      }
    }
    for (let k = 0; k < 26; k++) leaf(128 + (r() - 0.5) * 40, 96 - r() * 60, -Math.PI / 2 + (r() - 0.5) * 2.2, 4.5 + r() * 3, Math.round(196 + r() * 56));   // its tip
    // needles, a flat cedar branchlet seen from above: stem from the foot, side twigs curving forward, short needles in tufts
    // all along them (a deodar's grow in rosettes)
    g.save(); g.beginPath(); g.rect(258, 0, 252, 256); g.clip(); g.lineCap = 'round';
    for (const pass of [0, 1]) for (let i = 0; i < 21; i++) {
      const t = i / 21, side = i % 2 ? 1 : -1, y0 = 253 - t * 214, x0 = 384 + Math.sin(t * 4) * 6, L = (96 - 70 * t) * (0.65 + r() * 0.5) * (pass ? 1 : 0.9), a0 = -Math.PI / 2 + side * (1.12 - t * 0.35 + (r() - 0.5) * 0.3);
      const at = (u) => { const a = a0 - side * u * 0.45; return [x0 + Math.cos(a) * L * u, y0 + Math.sin(a) * L * u, a]; };
      g.strokeStyle = 'rgb(86,76,64)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(...at(0.5).slice(0, 2)); g.lineTo(...at(1).slice(0, 2)); g.stroke();
      for (let k = 0, m = Math.round(4 + L / 6.5); k <= m; k++) {
        const [x, y, a] = at(k / m), v0 = (pass ? 158 : 84) + r() * 46 + t * 22;
        for (let j = 0; j < 9; j++) {
          const b = a + (j / 8 - 0.5) * 3.6 + (r() - 0.5) * 0.35, l = 4.6 + r() * 4.2, v = Math.min(255, v0 + r() * 30) | 0;
          g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 0.85; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke();
        }
      }
    }
    g.restore();
    g.fillStyle = 'rgb(205,205,205)'; g.fillRect(560, 40, 176, 176);
  }, { mips: true });

  T.mosaic = canvasTex(256, 256, (g, w, h) => {
    const cols = ['#8b7355', '#a89276', '#6f6252', '#c9b89c', '#5c5046', '#b7a58a', '#7d6d5c'];
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      g.fillStyle = cols[((x * 7 + y * 13 + ((x * y) >> 5)) >>> 0) % cols.length]; g.fillRect(x, y, 7, 7);
    }
    // the dark vertical streams from the gym-entrance photo
    g.fillStyle = '#2f2a27';
    for (const x0 of [40, 110, 190]) for (let y = 0; y < h; y += 8) g.fillRect(x0 + Math.sin(y / 30) * 14, y, 16, 7);
  }, { repeat: [3, 3] });
  return T;
}

// ── materials ──
export function makeMaterials(T) {
  const toon = (o = {}) => gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, ...o }));
  const M = {
    flat: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { soil: true, relief: 0.14 }),
    conc: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { relief: 0.2, wallPhoto: 'concrete' }),   // concrete poured in place: the stage, the lamps' bases
    stucco: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.stucco }), { smooth: true, relief: 0.07, gloss: 0.14 }),
    // R, the library, B's entry and quad face: smooth painted precast, nothing drawn on it (IMG_2342, 2385); the reveals are `line`s
    panel: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { smooth: true, relief: 0.05, gloss: 0.18 }),
    plaster: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { smooth: true, relief: 0.1, wallPhoto: 'stucco' }),   // the cafeteria and the front office
    line: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { detail: false }),
    chip: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { detail: false, gloss: 0.03 }),   // loose bark (quad.js)
    glass: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.glass }), { emissiveByColor: true, streaks: true, relief: 0 }),
    // the science building's office: its clear panes are teal glass (IMG_2423, 2424)
    teal: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.glass, color: '#5fc6d6' }), { emissiveByColor: true, streaks: true, relief: 0, tint: '0.55, 0.92, 1.05' }),
    // lamp heads and light fittings: unlit, and turned up at night so they bloom
    glow: gbuffer(new THREE.MeshBasicMaterial({ vertexColors: true }), { ink: 'none', paint: false }),
    louver: toon({ map: T.louver }),
    roof: toon({ map: T.roof }),
    solar: toon({ map: T.solar }),
    metal: toon({ map: T.metal }),
    brick: toon({ map: T.brick }),
    siding: toon({ map: T.siding }),
    mosaic: toon({ map: T.mosaic }),
    bark: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.bark, bumpMap: T.bark, bumpScale: 0.035 }), { relief: 0, gloss: 0.05, snow: 0.5, barkPhoto: 'zelkova' }),
    pine: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.bark, bumpMap: T.bark, bumpScale: 0.035 }), { relief: 0, gloss: 0.05, snow: 0.5, barkPhoto: 'pine' }),   // the cedar and the conifers
    mesh: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.mesh, alphaTest: 0.4, side: THREE.DoubleSide }), { relief: 0, gloss: 0.35, shine: 40 }),
    coat: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, side: THREE.DoubleSide }), { relief: 0.05, gloss: 0.3, shine: 30 }),   // powder-coated steel, stretched canvas
    steel: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { relief: 0.05, gloss: 0.55, shine: 60 }),
    car: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true }), { detail: false, relief: 0, gloss: 0.6, shine: 70 }),   // paint, dark glass, tyres (frontlot.js)
    leaf: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, side: THREE.DoubleSide }), { leaf: true, relief: 0, gloss: 0.16 }),
    petal: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, side: THREE.DoubleSide }), { ink: 'soft', detail: false, leaf: 'petal', relief: 0, gloss: 0.03 }),   // roses, their leaves and canes (landmarks.js)
    foliage: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.leaves, alphaTest: 0.5, side: THREE.DoubleSide }), { ink: 'soft', leaf: true, relief: 0, gloss: 0.05 }),
    fence: toon({ map: T.chain, alphaTest: 0.5, side: THREE.DoubleSide }),
    soft: gbuffer(new THREE.MeshToonMaterial({ gradientMap: SOFT, vertexColors: true })),
  };
  M.fence.userData.noCast = M.line.userData.noCast = true;
  M.chip.polygonOffset = true; M.chip.polygonOffsetFactor = -4; M.chip.polygonOffsetUnits = -12;   // over the painted ground, which is pulled forward too
  M.mesh.userData.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: T.mesh, alphaTest: 0.4, side: THREE.DoubleSide });
  // window panes sit a few cm proud of their walls: nudge them forward in depth
  // too, so far-off windows never flicker into the wall behind
  M.glass.polygonOffset = true; M.glass.polygonOffsetFactor = -1; M.glass.polygonOffsetUnits = -2;
  // leaf cards cast dappled shadows only if the shadow pass also cuts out the clear parts
  M.foliage.userData.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: T.leaves, alphaTest: 0.5, side: THREE.DoubleSide });
  return M;
}

// An unlit textured plane material for signs and lettering.
// It writes the wall's own normal to the G-buffer, so the ink pass sees one
// continuous wall and never outlines the plane's rectangle.
// (Never `transparent`: blending would also mix the depth written beside the picture, and a sign seen at a slant then turned
// white. Its edges are softened by the picture's own smoothing instead.)
export function decalMat(tex, { transparent = true } = {}) {
  const m = new THREE.MeshToonMaterial({ map: tex, gradientMap: TOON, alphaToCoverage: transparent, alphaTest: transparent ? 0.35 : 0 });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  return gbuffer(m, { detail: false });
}
