// Using things (Ethan 2026-12-24: "加入一些互动的…比如说像开门啊、关门啊"). Stand near a door, a gate, a bench or a drinking
// fountain and look at it: one quiet line at the bottom says what E does (on a phone, tap the line).
//
// The buildings aren't built inside yet, so an open door shows a plain corridor (a portable, a plain room), painted by a shader on the doorway (HALL),
// and you can't go through it. Gates you can. What there is to use is listed by whoever draws it (things.js).
import * as THREE from 'three';
import { DOORS, SEATS, TAPS } from './things.js';
import { LIVE, indexFloors } from './collide.js';
import { mat as wetMat } from './water.js';
import { NIGHT } from './night.js';
import { YARD } from './layout.js';

const REACH = 2.7, SWING = 1.52, PIVOT = 0.09;         // metres; radians; the hinges are at the leaf's front
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A plain corridor behind the doorway: floor, walls, a lit strip in the ceiling. No furniture, no signs: nobody has photographed it.
const HALL = () => new THREE.ShaderMaterial({
  uniforms: { uW: { value: 1 }, uRoom: { value: 0 }, uFog: { value: new THREE.Color() }, uFogD: { value: 0 }, uNight: NIGHT, uDay: { value: 1 } },
  vertexShader: `varying vec3 vP, vE, vW; varying float vZ;
    void main(){ vP = position; vE = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; vW = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 v = viewMatrix * vec4(vW, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`,
  fragmentShader: `layout(location = 1) out highp vec4 gNormalDepth;
    uniform float uW, uRoom, uFogD, uNight, uDay; uniform vec3 uFog; varying vec3 vP, vE, vW; varying float vZ;
    void main(){
      vec3 d = normalize(vP - vE); float X = mix(uW * 0.5 + 0.7, 3.4, uRoom), H = 2.75, D = mix(9.0, 7.0, uRoom);
      d.x = abs(d.x) < 1e-4 ? 1e-4 : d.x; d.y = abs(d.y) < 1e-4 ? 1e-4 : d.y;
      float tx = ((d.x > 0.0 ? X : -X) - vP.x) / d.x, ty = ((d.y > 0.0 ? H : 0.0) - vP.y) / d.y, tz = D / max(-d.z, 1e-4);
      float t = min(tz, min(tx, ty)); vec3 h = vP + d * t; float in_ = -h.z;
      vec3 c;
      if (t == ty && d.y > 0.0) { c = vec3(0.5); float g = abs(fract(in_ / 2.4) - 0.5); c += 2.4 * step(abs(uRoom > 0.5 ? mod(h.x + 1.2, 2.4) - 1.2 : h.x), 0.3) * smoothstep(0.26, 0.24, g); }
      else if (t == ty) { vec2 g = abs(fract(h.xz / 0.45) - 0.5); c = vec3(0.36, 0.33, 0.29) * (1.0 - 0.13 * step(0.485, max(g.x, g.y))) + 0.12 * step(abs(h.x), 0.28) * exp(-2.0 * abs(fract(in_ / 2.4) - 0.5)); }
      else if (t == tz) c = vec3(0.4, 0.38, 0.34);
      else c = vec3(0.6, 0.56, 0.48) * (h.y < 0.12 ? 0.5 : 1.0) * mix(0.8, 1.05, h.y / H);
      c *= 1.0 - 0.045 * in_;                                                        // darker further in
      vec3 lit = c * mix(vec3(0.5, 0.5, 0.49), vec3(2.1, 1.42, 0.88), uNight);
      lit += c * vec3(1.0, 0.92, 0.78) * 0.75 * exp(-in_ * 0.9) * uDay;             // daylight falling in at the door
      float f = 1.0 - exp(-vZ * vZ * uFogD * uFogD);
      gl_FragColor = vec4(mix(lit, uFog, f), 1.0); gNormalDepth = vec4(0.5, 0.5, 1.0, vZ);
    }`,
});

const JET = () => wetMat(`varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
  `varying vec2 vU; uniform float uOn; void main(){
    if (vU.x > uOn) discard;
    float s = 0.5 + 0.5 * sin(vU.x * 46.0 - uT * 34.0 + sin(vU.y * 6.283) * 1.4);
    finish(lightK() * mix(vec3(0.62, 0.72, 0.76), vec3(1.0), s * s), 0.3 + 0.4 * s);
  }`);

export function makeInteract({ scene, mats, meshes, decals, controls, sound, dirty }) {
  const root = new THREE.Group(); root.name = 'interact'; scene.add(root);
  const byName = new Map(meshes.map((m) => [m.name, m]));
  let act = null, seatNow = null;

  // ── doors ──
  const doors = [];
  for (const d of DOORS) {
    const o = _p.set(0, 0, 0).applyMatrix4(d.m);
    if (o.x > YARD.x0 && o.x < -15 && Math.abs(o.z - YARD.zs) < 3) continue;          // the teachers' yard: there's no corridor behind that one
    const q = { ...d, a: d.open, want: d.open, side: 1, mid: new THREE.Vector3(-d.hinge * d.w / 2, 1.1, 0).applyMatrix4(d.m), n: new THREE.Vector3(0, 0, 1).transformDirection(d.m), inv: d.m.clone().invert(), hold: 0, was: null };
    doors.push(q);
    if (d.gate) { build(q); pose(q); }
  }
  // (a double gate opens both ways at once)
  const mates = (d) => (d.gate ? doors.filter((q) => q.gate && q.mid.distanceTo(d.mid) < 2) : [d]);

  // the door as its own thing, the first time it moves
  function build(d) {
    d.pivot = new THREE.Group(); d.pivot.matrixAutoUpdate = false; d.D.build(mats, d.pivot); root.add(d.pivot);
    d.wall = { ax: 0, az: 0, bx: 0, bz: 0, y0: 0, y1: 0, on: false }; LIVE.push(d.wall);
    if (d.gate) return;
    let low = Infinity; for (const m of d.pivot.children) { const p = m.geometry.attributes.position.array; for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]); }
    for (const m of d.pivot.children) both(m.geometry, low);
    d.pivot.matrix.copy(d.m); d.pivot.updateMatrixWorld(true);
    for (const s of [...decals.children]) {                // the lettering on it goes with it
      _p.copy(s.position).applyMatrix4(d.inv); const x = _p.x * -d.hinge;
      if (x > 0 && x < d.w && _p.y > 0 && _p.y < d.h && Math.abs(_p.z) < 0.2) { d.pivot.attach(s); d.signs = (d.signs || []).concat(s); }
    }
    const x0 = d.hinge < 0 ? 0 : -d.w, g = new THREE.PlaneGeometry(d.w, d.h); g.translate(0, d.h / 2, 0);
    d.hall = new THREE.Mesh(g, HALL()); d.hall.material.uniforms.uW.value = d.w;
    const o = d.mid; d.hall.material.uniforms.uRoom.value = (o.x > 0 && o.x < 16 && o.z > 40 && o.z < 72) || (o.x > 145 && o.x < 210 && o.z > -45 && o.z < 42) ? 1 : 0;      // a portable is one room, not a corridor
    d.hall.matrixAutoUpdate = false; d.hall.matrix.copy(d.m).multiply(new THREE.Matrix4().makeTranslation(x0 + d.w / 2, 0, d.back)); root.add(d.hall);
  }
  // A leaf was drawn to be seen from outside: give it an inner face too, the same again facing the other way and flatter.
  function both(g, low) {
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
      const A = g.attributes[name].array, n = A.length, B = new Float32Array(n * 2); B.set(A);
      for (let i = 0; i < n; i += size * 3) for (let v = 0; v < 3; v++) for (let c = 0; c < size; c++) {
        const x = A[i + [0, 2, 1][v] * size + c]; B[n + i + v * size + c] = c < 2 || name === 'color' ? x : name === 'normal' ? -x : low - (x - low) * 0.45;
      }
      g.setAttribute(name, new THREE.BufferAttribute(B, size));
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
  }
  // Take a door's triangles out of the campus (each folded to a point) and put them back when it has closed again.
  function swap(d, out) {
    if (d.gate || !!d.was === out) return;
    if (out) indexFloors();                                // (the walls are read off these same triangles)
    const keep = [];
    d.spans.forEach(([k, a, b], i) => {
      const at = byName.get(k)?.geometry.attributes.position; if (!at) return;
      if (out) { keep[i] = at.array.slice(a, b); at.array.fill(0, a, b); } else at.array.set(d.was[i], a);
      at.addUpdateRange(a, b - a); at.needsUpdate = true;
    });
    for (const s of d.signs || []) (out ? d.pivot : decals).attach(s);
    d.was = out ? keep : null; d.pivot.visible = d.hall.visible = out;
  }
  function pose(d) {
    const z = d.gate ? 0 : PIVOT, r = d.hinge * d.a * SWING * (d.gate ? -d.side : 1);
    d.pivot.matrix.copy(d.m).multiply(new THREE.Matrix4().makeTranslation(0, 0, z)).multiply(new THREE.Matrix4().makeRotationY(r)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -z));
    d.pivot.matrixWorldNeedsUpdate = true;
    const p = _p.set(0, 0, z).applyMatrix4(d.pivot.matrix), q = _q.set(-d.hinge * d.w, 0, z).applyMatrix4(d.pivot.matrix);
    Object.assign(d.wall, { ax: p.x, az: p.z, bx: q.x, bz: q.z, y0: p.y, y1: p.y + d.h, on: d.gate || d.a > 0.02 });
  }
  const inWay = (d) => {                                   // is the leaf about to touch you?
    const w = d.wall, p = controls.pos; if (controls.mode !== 'walk' || p.y > w.y1 || p.y < w.y0 - 1.7) return false;
    const dx = w.bx - w.ax, dz = w.bz - w.az, t = THREE.MathUtils.clamp(((p.x - w.ax) * dx + (p.z - w.az) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(p.x - w.ax - dx * t, p.z - w.az - dz * t) < 0.4;
  };
  function use(d) {
    const on = d.want < 0.5;
    for (const q of mates(d)) {
      if (!q.pivot) build(q);
      if (on && q.gate && q.a < 0.02) q.side = _p.copy(controls.pos).applyMatrix4(q.inv).z >= 0 ? 1 : -1;      // a gate swings away from you
      swap(q, true); q.want = on ? 1 : 0; q.v = 0;
    }
    sound.latch(d.gate, on);
  }
  function moveDoors(dt) {
    for (const d of doors) {
      if (!d.gate && d.want && _p.copy(d.mid).sub(controls.pos).lengthSq() > 144) d.want = 0;   // left behind, a door closes itself
      if (d.a === d.want) continue;
      const was = d.a, v = d.want > d.a ? 1.55 : -1.35;
      d.v = THREE.MathUtils.lerp(d.v || 0, v, Math.min(1, dt * 6));
      const ease = d.want ? Math.max(0.12, Math.min(1, (1 - d.a) * 4)) : Math.max(0.16, Math.min(1, d.a * 5));       // it slows as it gets there
      d.a = d.want ? Math.min(1, d.a + Math.max(0, d.v) * ease * dt) : Math.max(0, d.a + Math.min(0, d.v) * ease * dt);
      if (lessMotion()) d.a = d.want;
      pose(d);
      if (inWay(d)) { d.a = was; d.v = 0; pose(d); continue; }                                   // it waits for you to move
      if (d.a === 0) { swap(d, false); pose(d); if (!d.gate) sound.latch(false, false, true); else sound.latch(true, false, true); }
      dirty();
    }
    for (const d of doors) if (d.hall?.visible) { const u = d.hall.material.uniforms; u.uFog.value.copy(scene.fog.color); u.uFogD.value = scene.fog.density; u.uDay.value = 1 - NIGHT.value; }
  }

  // ── fountains ──
  const jets = [], wet = JET(); wet.uniforms = { ...wet.uniforms, uOn: { value: 0 } };
  let running = null, left = 0;
  function pour(t) {
    for (const j of jets) { root.remove(j); j.geometry.dispose(); } jets.length = 0;
    for (const [a, b] of t.arcs) {
      const top = a.clone().lerp(b, 0.42); top.y = Math.max(a.y, b.y) + 0.075;
      const j = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().lerp(top, 0.5).setY(a.y + 0.055), top, b]), 20, 0.0048, 7), wet);
      j.frustumCulled = false; j.renderOrder = 6; root.add(j); jets.push(j);
    }
    running = t; left = 4.5; sound.trickle(4.5);
  }

  // ── what you could use from here ──
  // 0..: how much you're looking at (x, z) from within reach; Infinity if you aren't
  const aim = (p, reach, need) => {
    const dx = p.x - controls.pos.x, dz = p.z - controls.pos.z, l = Math.hypot(dx, dz);
    if (l > reach) return Infinity;
    const face = l < 0.35 ? 1 : (-Math.sin(controls.yaw) * dx - Math.cos(controls.yaw) * dz) / l;
    return face < need ? Infinity : l + (1 - face) * 6;
  };
  function find() {
    if (controls.mode !== 'walk' || controls.climb || controls.swimming) return null;
    if (seatNow) return { word: 'Stand up', go: stand };
    const y = controls.pos.y; let best = null, bs = Infinity;
    for (const d of doors) {
      const foot = d.mid.y - 1.1; if (Math.abs(foot - y) > 0.9) continue;
      const s = aim(d.mid, REACH + (d.a > 0.5 ? 0.4 : 0), 0.55); if (s >= bs) continue;
      if (!d.gate && _p.copy(controls.pos).applyMatrix4(d.inv).z < 0) continue;
      bs = s; best = { word: `${d.want ? 'Close' : 'Open'} the ${d.gate ? 'gate' : 'door'}`, go: () => use(d) };
    }
    for (const t of TAPS) {
      if (Math.abs(t.at.y - 1.1 - y) > 0.8) continue;
      const s = aim(t.at, 1.7, 0.6); if (s < bs && !(running === t && left > 0.6)) { bs = s; best = { word: 'Run the water', go: () => pour(t) }; }
    }
    for (const q of SEATS) {
      if (Math.abs(q.at.y - 0.45 - y) > 0.45) continue;
      const dx = controls.pos.x - q.at.x, dz = controls.pos.z - q.at.z; if (dx * dx + dz * dz > 25) continue;
      const k = THREE.MathUtils.clamp(dx * q.axis[0] + dz * q.axis[1], -q.half, q.half);
      _q.set(q.at.x + q.axis[0] * k, q.at.y, q.at.z + q.axis[1] * k);
      const s = aim(_q, 1.55, 0.5) + 0.25; if (s < bs) { bs = s; const at = _q.clone(); best = { word: 'Sit down', go: () => sit(q, at) }; }
    }
    return best;
  }
  function sit(q, at) {
    const f = q.f || (() => { const dx = controls.pos.x - at.x, dz = controls.pos.z - at.z, side = dx * -q.axis[1] + dz * q.axis[0] >= 0 ? 1 : -1; return [-q.axis[1] * side, q.axis[0] * side]; })();
    seatNow = q; controls.sitDown(at.x, at.y, at.z, Math.atan2(-f[0], -f[1])); sound.sit();
  }
  function stand() { controls.standUp(); }

  return {
    doors, seats: SEATS, taps: TAPS,
    get now() { return act; },
    use() { if (!act) return false; act.go(); act = find(); return true; },
    look() { act = find(); return act; },
    update(dt) {
      if (seatNow && !controls.seat) seatNow = null;
      moveDoors(dt);
      if (left > 0) { left -= dt; const u = wet.uniforms.uOn; u.value = Math.min(1, u.value + dt * 4); if (left <= 0) { for (const j of jets) root.remove(j); u.value = 0; running = null; } }
    },
  };
}
