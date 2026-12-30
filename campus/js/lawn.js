// Short grass that stands up out of the turf round your feet, so the lawns, fields and meadow have a nap to them
// (Ethan 2026-12-24: the grass felt like a picture on the floor). Not clumps: an even pile a few centimetres high.
//
// One instanced mesh of small blades in a square patch that travels with you: each blade keeps its place in the
// world and wraps to the other side when you leave it behind, so nothing slides. Each one reads the painted ground
// under it for its colour and for whether there is grass there at all, so lines on a pitch, paths and mulch stay as
// painted. On foot only; none in winter (it's under the snow) and none on low quality.

import * as THREE from 'three';
import { gbuffer, TOON } from './toon.js';
import { MAPS } from './ground.js';
import { WORLD, CREEK, creekAt, FIELDS, SCI, lawnHeight, sciHill } from './layout.js';
import { distToLine, rng } from './geo.js';
import { WINTER, DRY_K } from './season.js';

const SIZE = 16;                                     // (beyond it the photographed turf carries on: groundDetail in toon.js)

// metres to the creek's edge (negative inside it), over the whole island: the ground is cut away there
function creekTex() {
  const S = 2, w = Math.ceil((WORLD.x1 - WORLD.x0) / S), h = Math.ceil((WORLD.z1 - WORLD.z0) / S), d = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = WORLD.x0 + (i + 0.5) * S, z = WORLD.z0 + (j + 0.5) * S;
    const far = Math.abs(x - CREEK.x) > 90 || z > CREEK.culvert[0] && z < CREEK.culvert[1];
    d[j * w + i] = THREE.DataUtils.toHalfFloat(far ? 20 : Math.min(20, distToLine(x, z, CREEK.pts) - creekAt(z).top));
  }
  return data(d, w, h);
}
function hillTex([x0, z0, x1, z1], lawnHeight) {
  const w = 256, h = 192, d = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = THREE.DataUtils.toHalfFloat(lawnHeight(x0 + ((i + 0.5) / w) * (x1 - x0), z0 + ((j + 0.5) / h) * (z1 - z0)));
  return data(d, w, h);
}
function data(d, w, h) {
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function buildLawn(scene) {
  const MAX = 30000, R = rng(404);
  // three blades to a clump, each two flat faces folded down the middle and bent over
  const P = [], K = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1 + 0.4, ca = Math.cos(a), sa = Math.sin(a), ox = (b - 1) * 0.035, oz = ((b * 7) % 3 - 1) * 0.03, tall = [1, 0.8, 0.9][b];
    const at = (side, t) => { const w = 0.0036 * (1 - t * t * 0.9) * side, out = 0.35 * t * t; return [ox - sa * w + ca * out * 0.12, t * tall, oz + ca * w + sa * out * 0.12, t]; };
    const q = [[-1, 0], [1, 0], [1, 0.55], [-1, 0], [1, 0.55], [-1, 0.55], [-1, 0.55], [1, 0.55], [0, 1]];
    for (const [s, t] of q) { const v = at(s, t); P.push(v[0], v[1], v[2]); K.push(v[3]); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(K, 1));
  const off = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) off.set([R() * SIZE, R() * SIZE, R() * 6.283, R()], i * 4);
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = 0;

  const [world, quad, field] = [MAPS.world, MAPS.quad, MAPS.stadium];
  const V4 = (b) => ({ value: new THREE.Vector4(...b) });
  const U = {
    uAt: { value: new THREE.Vector2() }, uTime: { value: 0 }, uDry: DRY_K, uFeet: { value: new THREE.Vector3() },
    tWorld: { value: world.tex }, bWorld: V4(world.b), tQuad: { value: quad.tex }, bQuad: V4(quad.b), tField: { value: field.tex }, bField: V4(field.b),
    tHill: { value: hillTex(quad.b, lawnHeight) }, tSci: { value: MAPS.sci.tex }, bSci: V4(SCI.box), tHillS: { value: hillTex(SCI.box, sciHill) }, tCreek: { value: creekTex() },
  };
  const T = FIELDS.tennis;
  const mat = gbuffer(new THREE.MeshToonMaterial({ gradientMap: TOON, side: THREE.DoubleSide }), { ink: 'soft', paint: false, rim: false });
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev(s, r);
    Object.assign(s.uniforms, U);
    s.vertexShader = `attribute vec4 aOff; attribute float aT; varying vec3 vBlade;
uniform vec2 uAt; uniform float uTime, uDry; uniform vec3 uFeet; uniform vec4 bWorld, bQuad, bField, bSci;
uniform sampler2D tWorld, tQuad, tField, tHill, tCreek, tSci, tHillS;
bool inB(vec2 p, vec4 b) { return p.x > b.x && p.x < b.z && p.y > b.y && p.y < b.w; }
vec2 uvB(vec2 p, vec4 b) { vec2 u = (p - b.xy) / (b.zw - b.xy); return vec2(u.x, 1.0 - u.y); }
` + s.vertexShader.replace('#include <begin_vertex>', `
  vec2 wp = aOff.xy + floor((uAt - aOff.xy) / ${SIZE.toFixed(1)} + 0.5) * ${SIZE.toFixed(1)};
  float gy = 0.0; vec3 gc;
  if (inB(wp, bQuad)) { gc = textureLod(tQuad, uvB(wp, bQuad), 0.0).rgb; gy = texture2D(tHill, (wp - bQuad.xy) / (bQuad.zw - bQuad.xy)).r + 0.02; }
  else if (inB(wp, bField)) { gc = textureLod(tField, uvB(wp, bField), 0.0).rgb; gy = 0.02; }
  else if (inB(wp, bSci)) { gc = textureLod(tSci, uvB(wp, bSci), 0.0).rgb; gy = texture2D(tHillS, (wp - bSci.xy) / (bSci.zw - bSci.xy)).r + 0.02; }
  else gc = textureLod(tWorld, uvB(wp, bWorld), 0.0).rgb;
  // grass is what's painted green, or the season's dry gold; paint, paving, soil and courts are not
  float grass = step(gc.r * mix(0.86, 0.62, uDry), gc.g) * step(gc.b, gc.g * 0.55) * step(0.03, gc.g);
  vec2 tq = wp - vec2(${T.x.toFixed(1)}, ${T.z.toFixed(1)});
  vec2 tn = abs(vec2(tq.x * ${Math.cos(T.rot).toFixed(4)} + tq.y * ${Math.sin(T.rot).toFixed(4)}, tq.y * ${Math.cos(T.rot).toFixed(4)} - tq.x * ${Math.sin(T.rot).toFixed(4)}));
  if (tn.x < ${(T.w / 2 + 0.2).toFixed(1)} && tn.y < ${(T.l / 2 + 0.2).toFixed(1)}) grass = 0.0;
  if (texture2D(tCreek, (wp - bWorld.xy) / (bWorld.zw - bWorld.xy)).r < 0.35) grass = 0.0;
  float away = length(wp - uAt) / ${(SIZE / 2).toFixed(1)};
  // mown turf is short, the meadow longer, with patches
  float patchy = 0.75 + 0.5 * sin(wp.x * 0.7 + sin(wp.y * 0.43) * 2.0) * sin(wp.y * 0.61);
  float tall = mix(0.05, 0.12 * patchy, smoothstep(0.12, 0.34, gc.r)) * (0.65 + 0.7 * aOff.w) * grass * (1.0 - smoothstep(0.6, 1.0, away));
  float ca = cos(aOff.z), sa = sin(aOff.z), wide = 1.0 + 0.9 * smoothstep(0.1, 0.7, away);
  vec3 q = position; q.xz = mat2(ca, sa, -sa, ca) * q.xz * wide * step(0.004, tall);
  vec2 lean = vec2(sin(uTime * 1.3 + wp.x * 0.35 + wp.y * 0.2), cos(uTime * 1.1 + wp.y * 0.3)) * 0.16;
  // pressed flat and aside where you're standing
  vec2 fd = wp - uFeet.xz; float fl = length(fd), under = (1.0 - smoothstep(0.12, 0.55, fl)) * step(abs(uFeet.y - gy), 0.3);
  lean += fd / max(fl, 0.05) * under * 1.4;
  vec3 transformed = vec3(wp.x + q.x + lean.x * q.y * tall, gy + q.y * tall * (1.0 - under * 0.6), wp.y + q.z + lean.y * q.y * tall);
  vBlade = gc * mix(0.4, 0.92 + (aOff.w - 0.5) * 0.5, aT);`);
    s.fragmentShader = 'varying vec3 vBlade;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = vBlade;')
      // both sides of a blade are lit like the ground it grows from
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'lawn4';
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.receiveShadow = true; m.userData.noHero = true; m.name = 'lawn'; m.visible = false;
  scene.add(m);
  let n = 0;
  return {
    count(q) { n = q === 'high' ? MAX : q === 'medium' ? MAX * 0.5 : 0; g.instanceCount = Math.round(n); },
    update(dt, on, cam, feet, yaw) {
      m.visible = on && n > 0 && !WINTER;
      if (!m.visible) return;
      U.uTime.value += dt; U.uFeet.value.copy(feet);
      U.uAt.value.set(cam.x - Math.sin(yaw) * SIZE * 0.3, cam.z - Math.cos(yaw) * SIZE * 0.3);   // mostly ahead of you
    },
  };
}
