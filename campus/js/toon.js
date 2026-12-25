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
import { SNOW_GLSL } from './season.js';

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
const PX_FNS = `uniform float uPixel;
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
    } else {
      vec3 an2 = abs(dn) + 1e-3;
      float gz = (texture2D(tDetail, vPaintPos.xy * 0.9).r * an2.z + texture2D(tDetail, vPaintPos.zy * 0.9).r * an2.x) / (an2.x + an2.z);
      diffuseColor.rgb *= 1.0 + (gz - 0.5) * 0.2 * dnear;
    }
  }`;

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
  rim = ink === 'normal' || ink === 'soft', streaks = false, detail = paint } = {}) {
  mat.userData.snow = paint && detail;   // (island.js: the particles sampled off it get the same snow)
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.(s, r);
    const hasNormal = /normal_fragment_begin/.test(s.fragmentShader);
    const n = hasNormal && ink !== 'none' && ink !== 'sky' && ink !== 'cloud' ? 'normalize(normal) * 0.5 + 0.5' : 'vec3(0.5, 0.5, 1.0)';
    const depth = ink === 'sky' ? '5000.0' : ink === 'cloud' ? '4000.0' : ink === 'soft' ? '-1.0 / gl_FragCoord.w' : '1.0 / gl_FragCoord.w';
    let fs = OUT + s.fragmentShader.replace(/}\s*$/, ink === 'add' ? '  gNormalDepth = vec4(0.0);\n}' : `  gNormalDepth = vec4(${n}, ${depth});\n}`);
    if (emissiveByColor) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= smoothstep(0.9, 1.0, vColor.r);');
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
      s.uniforms.uPixel = PIXEL;
      if (detail) s.uniforms.tDetail = { value: detailTex() };
      fs = (detail ? 'uniform sampler2D tDetail;\n' : '') + 'uniform sampler2D tPaint;\nvarying vec3 vPaintPos;\nvarying vec3 vPaintNrm;\n' + PX_FNS + fs.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 an = abs(normalize(vPaintNrm)) + 1e-3;
    float pz = texture2D(tPaint, vPaintPos.xz * 0.085).r * an.y + texture2D(tPaint, vPaintPos.xy * 0.085).r * an.z + texture2D(tPaint, vPaintPos.zy * 0.085).r * an.x;
    pz /= an.x + an.y + an.z;
    diffuseColor.rgb *= 1.0 + (pz - 0.5) * 0.17 * (1.0 - uPixel);   // hand-painted, a little weathered
    ${detail ? SURFACE_DETAIL + SNOW_GLSL : ''}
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
  diffuseColor *= textureGrad(map, mUv, gx, gy);
#endif`);
    }
    const toon = /#include <opaque_fragment>/.test(fs) && /vViewPosition/.test(fs) && hasNormal;
    if (toon && (rim || streaks)) {
      s.uniforms.uSunView = SUN_VIEW;
      s.uniforms.uDay = DAY;
      fs = 'uniform vec3 uSunView;\nuniform float uDay;\n' + fs.replace('#include <opaque_fragment>', `${rim ? `{
    vec3 Vv = normalize(vViewPosition);
    float ndv = clamp(dot(normal, Vv), 0.0, 1.0);
    float lit = smoothstep(0.02, 0.3, dot(normal, uSunView));
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.7) * pow(1.0 - ndv, 3.0) * lit * 0.3 * uDay;
  }` : ''}${streaks && /vPaintPos/.test(fs) ? `{
    float st = fract(dot(vPaintPos, vec3(0.45, 0.9, 0.45)) * 0.42);
    float band = smoothstep(0.0, 0.03, st) * (1.0 - smoothstep(0.12, 0.15, st)) + smoothstep(0.22, 0.24, st) * (1.0 - smoothstep(0.27, 0.29, st));
    outgoingLight = mix(outgoingLight, vec3(1.0), band * 0.5 * uDay);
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
    s.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `gbuf6|${detail ? 1 : 0}|${ink}|${paint ? 1 : 0}|${emissiveByColor ? 1 : 0}|${rim ? 1 : 0}|${streaks ? 1 : 0}|${mat.type}|${mat.map ? 1 : 0}|${mat.alphaTest}`;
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
// Apply it to a ground material (after gbuffer()). grid: [x0, z0, dx, dz] of the slab joints.
export function groundDetail(mat, { grid = null } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.(s, r);
    s.uniforms.tDetail = { value: detailTex() };
    s.uniforms.uGrid = { value: grid ? new THREE.Vector4(...grid) : new THREE.Vector4(0, 0, 0, 0) };
    s.vertexShader = 'varying vec3 vGW;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'uniform sampler2D tDetail;\nuniform vec4 uGrid;\nvarying vec3 vGW;\n' + s.fragmentShader.replace('#include <alphamap_fragment>', `{
    vec3 c = diffuseColor.rgb;
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / max(mx, 1e-4);
    float grass = smoothstep(0.03, 0.12, c.g - max(c.r, c.b));
    float soil = smoothstep(0.015, 0.06, c.r - c.g) * (1.0 - smoothstep(0.25, 0.45, mx));
    float hard = (1.0 - smoothstep(0.14, 0.28, sat)) * (1.0 - grass);
    vec2 wp = vGW.xz;
    float fw = max(length(dFdx(wp)), length(dFdy(wp)));            // metres per screen pixel
    float near = 1.0 - smoothstep(0.02, 0.12, fw);
    vec4 f1 = texture2D(tDetail, wp * 0.33), f2 = texture2D(tDetail, wp * 0.085 + 0.31), f3 = texture2D(tDetail, wp * 0.5);
    float k = 1.0 + hard * ((f1.r - 0.5) * 0.5 * near + (f2.r - 0.5) * 0.36)
                  + grass * ((f3.g - 0.5) * 1.1 * mix(0.4, 1.0, near) + (f2.g - 0.5) * 0.5)
                  + soil * (f3.b - 0.5) * 1.1 * mix(0.35, 1.0, near);
    diffuseColor.rgb *= k;
    diffuseColor.rgb += grass * (f2.g - 0.5) * vec3(0.07, 0.04, -0.04);      // patches a touch yellower or bluer
    if (uGrid.z > 0.0) {
      vec2 fq = fract((wp - uGrid.xy) / uGrid.zw) * uGrid.zw, d2 = min(fq, uGrid.zw - fq);
      float d = min(d2.x, d2.y), w = 0.012 + fw * 0.5, e = min(fq.x, fq.y);
      float groove = 1.0 - smoothstep(w, w * 2.2, d);
      float lip = smoothstep(w, w * 1.6, e) * (1.0 - smoothstep(w * 1.6, w * 3.4, e));
      float pave = hard * smoothstep(0.35, 0.5, mx) * (1.0 - smoothstep(0.05, 0.14, fw));
      vec2 cell = floor((wp - uGrid.xy) / uGrid.zw);
      float tone = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;   // each slab poured a shade apart
      diffuseColor.rgb *= (1.0 - 0.5 * groove * pave) * (1.0 + 0.14 * lip * pave) * (1.0 + tone * 0.08 * hard * smoothstep(0.35, 0.5, mx));
    }
  }
  #include <alphamap_fragment>`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => 'gdet|' + key();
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
  // Stucco: white (tinted per vertex), faint horizontal reveals every 0.625 m and
  // a panel joint every 2.5 m, like the scored stucco on B and R.
  T.stucco = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 16);                                         // sand grain
    let sd = 9; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,80,60,${0.08 + r() * 0.12})`; g.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r() * 1.5); }   // pits
    g.fillStyle = 'rgba(90,70,40,0.10)';
    for (let i = 0; i < 4; i++) g.fillRect(0, i * 128, w, 3);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 4; i++) g.fillRect(0, i * 128 + 3, w, 1);   // the lit lip of each reveal
    g.fillStyle = 'rgba(90,70,40,0.07)'; g.fillRect(0, 0, 3, h);
  }, { repeat: [2.5, 2.5] });

  // Glass: sky-bright at the top, dark below, and an anime glint across it.
  // What a lit classroom looks like through the glass at night: a warm room,
  // a bright band of ceiling lights near the top, darker toward the sill.
  T.glassNight = canvasTex(128, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#fff3cf'); gr.addColorStop(0.35, '#ffd28a'); gr.addColorStop(0.75, '#e79b4f'); gr.addColorStop(1, '#8a5530');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,240,0.9)'; g.fillRect(0, h * 0.08, w, 10);
    g.fillStyle = 'rgba(70,40,25,0.35)'; for (let x = 6; x < w; x += 42) g.fillRect(x, h * 0.62, 26, h * 0.38);
  }, { repeat: [1.6, 2.4] });

  T.glass = canvasTex(128, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#9fc3dd'); gr.addColorStop(0.45, '#56738a'); gr.addColorStop(1, '#2f3f4d');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.moveTo(w * 0.15, h); g.lineTo(w * 0.45, h); g.lineTo(w * 1.1, h * 0.25); g.lineTo(w * 0.8, h * 0.25); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(w * 0.55, h); g.lineTo(w * 0.65, h); g.lineTo(w * 1.2, h * 0.45); g.lineTo(w * 1.1, h * 0.45); g.fill();
  }, { repeat: [1.6, 2.4] });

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

  // Foliage atlas, drawn in greys so each tree tints it: [leaf clump | needle clump | solid].
  T.leaves = canvasTex(1536, 512, (g) => {
    let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    g.clearRect(0, 0, 1536, 512);
    g.scale(2, 2);                                              // drawn at twice the size: crisper leaves
    // broad leaves: one spray, as it grows. A stem from the foot of the picture, twigs off it, leaves along the twigs,
    // each darker underneath where the next one shades it. (nature.js stands them on the branches by their foot.)
    const leaf = (x, y, a, w, v) => {
      g.save(); g.translate(x, y); g.rotate(a);
      const h = w * 0.62;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w * 0.5, -h, w * 1.4, -h * 0.8, w * 2, 0); g.bezierCurveTo(w * 1.4, h * 0.8, w * 0.5, h, 0, 0);
      const gr = g.createLinearGradient(0, -h, 0, h); gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(0.5, `rgb(${v},${v},${v})`); gr.addColorStop(0.52, `rgb(${v * 0.9 | 0},${v * 0.9 | 0},${v * 0.9 | 0})`); gr.addColorStop(1, `rgb(${v * 0.86 | 0},${v * 0.86 | 0},${v * 0.86 | 0})`);
      g.fillStyle = gr; g.fill();
      g.lineWidth = 0.8; g.strokeStyle = `rgba(70,70,70,${0.35 + r() * 0.3})`; g.stroke();
      g.restore();
    };
    for (const [pass, n] of [[0, 15], [1, 13]]) for (let i = 0; i < n; i++) {          // the back twigs first, in shadow
      const t = (i + 0.5) / n, side = i % 2 ? 1 : -1, y0 = 248 - t * 170, x0 = 128 + Math.sin(t * 5 + pass) * 6;
      const L = (62 + r() * 46) * Math.sin(0.5 + t * 2.1), a = -Math.PI / 2 + side * (1.15 - t * 0.75 + (r() - 0.5) * 0.3);
      const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
      g.strokeStyle = 'rgb(84,84,84)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      for (let k = 0, m = 9; k <= m; k++) {
        const u = 0.08 + (k / m) * 0.92, q = k === m ? 0 : (k % 2 ? 1 : -1) * (0.75 + r() * 0.45), w = 8 + r() * 5;
        leaf(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, a + q, w, Math.round((pass ? 206 : 138) + r() * 36 + t * 13));
      }
    }
    for (let k = 0; k < 12; k++) leaf(128 + (r() - 0.5) * 26, 92 - r() * 44, -Math.PI / 2 + (r() - 0.5) * 1.9, 10 + r() * 4, Math.round(200 + r() * 50));   // its tip
    // needles: drooping sprays of short strokes
    for (let i = 0; i < 420; i++) {
      const x = 384 + (r() - 0.5) * 170, y = 70 + r() * 120, L = 18 + r() * 30, a = Math.PI / 2 + (r() - 0.5) * 1.3;
      const v = Math.round(140 + r() * 110 - (y - 70) * 0.35);
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 3.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.6, y + Math.sin(a) * L * 0.3, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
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
    flat: toon(),
    stucco: toon({ map: T.stucco }),
    glass: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.glass,
      emissive: new THREE.Color('#ffc98a'), emissiveMap: T.glassNight, emissiveIntensity: 0 }), { emissiveByColor: true, streaks: true }),
    // lamp heads and light fittings: unlit, and turned up at night so they bloom
    glow: gbuffer(new THREE.MeshBasicMaterial({ vertexColors: true }), { ink: 'none', paint: false }),
    louver: toon({ map: T.louver }),
    roof: toon({ map: T.roof }),
    solar: toon({ map: T.solar }),
    metal: toon({ map: T.metal }),
    brick: toon({ map: T.brick }),
    siding: toon({ map: T.siding }),
    mosaic: toon({ map: T.mosaic }),
    leaf: toon({ side: THREE.DoubleSide }),
    foliage: gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, vertexColors: true, map: T.leaves, alphaTest: 0.5, side: THREE.DoubleSide }), { ink: 'soft' }),
    fence: toon({ map: T.chain, alphaTest: 0.5, side: THREE.DoubleSide }),
    soft: gbuffer(new THREE.MeshToonMaterial({ gradientMap: SOFT, vertexColors: true })),
  };
  M.fence.userData.noCast = true;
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
export function decalMat(tex, { transparent = true } = {}) {
  const m = new THREE.MeshToonMaterial({ map: tex, gradientMap: TOON, transparent, alphaTest: transparent ? 0.35 : 0 });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  return gbuffer(m, { detail: false });
}
