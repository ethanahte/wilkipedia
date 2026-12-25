// Runs in the 3D campus page (see bake_light.py). Every point sees six 16 x 16 pictures of what's round it, drawn into one
// big sheet, and keeps the average light and its main direction for each colour (GI in campus/js/toon.js reads them).
export async function bake({ bounces = 2, save = true } = {}) {
  const C = window.__campus, { THREE, renderer: r, scene, GI, sun, controls } = C, toon = await import(new URL('/campus/js/toon.js', location.href).href);
  // stand where the sun's shadows cover the whole quad, with everything loaded
  controls.mode = 'walk'; controls.autoRotate = false; controls.pos.set(-10, 0, 33); controls.yaw = 0;
  toon.GI.on.value = 0; C.applyQuality('medium', { save: false });      // (three quarters of the leaves: a faster bake, the same light)
  for (let i = 0; i < 30; i++) { C.frame(0.05); await new Promise((d) => setTimeout(d, 20)); }
  const N = 16, G = 32, S = N * G, { nx, nz, rows, x0, z0, step, top } = GI, count = nx * nz * rows;
  const rt = new THREE.WebGLRenderTarget(S, S, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.PerspectiveCamera(90, 1, 0.03, 110);
  const hemi = scene.children.find((o) => o.isHemisphereLight), fog = scene.fog.density; scene.fog.density = 0;
  // the sky as the campus lights itself by it (its hemisphere light), in place of the painted one
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    uniforms: { a: { value: hemi.color.clone().multiplyScalar(hemi.intensity / Math.PI) }, b: { value: hemi.groundColor.clone().multiplyScalar(hemi.intensity / Math.PI) } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'layout(location = 1) out highp vec4 g; uniform vec3 a, b; varying vec3 d; void main(){ gl_FragColor = vec4(mix(b, a, normalize(d).y * 0.5 + 0.5), 1.0); g = vec4(0.0); }' }));
  dome.renderOrder = -10; dome.frustumCulled = false;
  const hidden = scene.children.filter((o) => o.visible && (o.isPoints || o.userData.update || o.userData.set));
  hidden.forEach((o) => { o.visible = false; }); scene.add(dome);
  r.shadowMap.needsUpdate = true; toon.SUN_VIEW.value.set(0, 0, -1);
  const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], UP = [[0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1], [0, 1, 0], [0, 1, 0]];
  // each pixel's direction and how much of the sphere it covers
  const ray = DIR.map((d, f) => { cam.position.set(0, 0, 0); cam.up.set(...UP[f]); cam.lookAt(...d); cam.updateMatrixWorld(); const o = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, l = Math.hypot(u, v, 1), p = new THREE.Vector3(u, v, -1).divideScalar(l).applyQuaternion(cam.quaternion); o.push(p.x, p.y, p.z, 1 / (l * l * l)); } return o; });
  const wAll = ray.flat().reduce((s, v, i) => s + (i % 4 === 3 ? v : 0), 0), px = new Float32Array(S * S * 4), per = Math.floor(G * G / 6);
  const at = (k) => { const i = k % nx, j = Math.floor(k / nx) % nz, t = Math.floor(k / nx / nz); return [x0 + i * step, 0.12 + top * (t / (rows - 1)) ** 2, z0 + j * step]; };
  // points inside a building see nothing but the dark behind its walls: they take their neighbours' light instead
  const { BUILDINGS } = await import(new URL('/campus/js/layout.js', location.href).href), { inPoly } = await import(new URL('/campus/js/geo.js', location.href).href);
  const shut = Uint8Array.from({ length: count }, (_, k) => { const [x, y, z] = at(k); return BUILDINGS.some((b) => y < b.h && inPoly(x, z, b.poly)) ? 1 : 0; });
  const fill = (out) => { const ok = shut.map((v) => 1 - v);
    for (let go = 0; go < 6; go++) { const was = ok.slice();
      for (let k = 0; k < count; k++) if (!was[k]) { const i = k % nx, j = Math.floor(k / nx) % nz, by = [];
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz && was[k + a + b * nx]) by.push(k + a + b * nx);
        if (by.length) { ok[k] = 1; for (let c = 0; c < 3; c++) for (let v = 0; v < 4; v++) out[(k + c * count) * 4 + v] = by.reduce((t, q) => t + out[(q + c * count) * 4 + v], 0) / by.length; } } } };
  let out; const T0 = performance.now();
  for (let b = 0; b < bounces; b++) {
    out = new Float32Array(count * 3 * 4);
    for (let s = 0; s < count; s += per) {
      const m = Math.min(per, count - s);
      for (let q = 0; q < m; q++) for (let f = 0; f < 6; f++) {
        const c = q * 6 + f, X = (c % G) * N, Y = Math.floor(c / G) * N;
        rt.viewport.set(X, Y, N, N); rt.scissor.set(X, Y, N, N); rt.scissorTest = true;
        cam.position.set(...at(s + q)); cam.up.set(...UP[f]); cam.lookAt(cam.position.x + DIR[f][0], cam.position.y + DIR[f][1], cam.position.z + DIR[f][2]); cam.updateMatrixWorld();
        r.setRenderTarget(rt); r.render(scene, cam);
      }
      r.readRenderTargetPixels(rt, 0, 0, S, S, px);
      for (let q = 0; q < m; q++) {
        const e = new Float64Array(12);
        for (let f = 0; f < 6; f++) { const c = q * 6 + f, X = (c % G) * N, Y = Math.floor(c / G) * N;
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = ((Y + y) * S + X + x) * 4, d = (y * N + x) * 4, R = ray[f], w = R[d + 3] / wAll;
            for (let k = 0; k < 3; k++) { const v = Math.min(3, Math.max(0, px[p + k] || 0)) * w; e[k * 4] += v; e[k * 4 + 1] += v * R[d]; e[k * 4 + 2] += v * R[d + 1]; e[k * 4 + 3] += v * R[d + 2]; } } }
        for (let k = 0; k < 3; k++) for (let v = 0; v < 4; v++) out[((s + q) + k * count) * 4 + v] = e[k * 4 + v];
      }
      window.__bake = `${b + 1}/${bounces} ${Math.round((s + m) / count * 100)}% ${Math.round((performance.now() - T0) / 1000)}s`;
      await new Promise((d) => { const c = new MessageChannel(); c.port1.onmessage = d; c.port2.postMessage(0); });      // (not a timer: those crawl in a hidden tab)
    }
    fill(out); GI.set(out); GI.on.value = 1;
  }
  scene.remove(dome); hidden.forEach((o) => { o.visible = true; }); scene.fog.density = fog; r.setRenderTarget(null); rt.dispose();
  let hi = 0; for (let i = 0; i < out.length; i += 4) hi = Math.max(hi, out[i]);
  const file = new Uint8Array(4 + out.length); new Float32Array(file.buffer, 0, 1)[0] = hi;
  for (let i = 0; i < out.length; i += 4) { const a = out[i]; file[4 + i] = Math.round(Math.sqrt(a / hi) * 255); for (let k = 1; k < 4; k++) file[4 + i + k] = Math.round(((a > 1e-6 ? out[i + k] / a : 0) + 1) * 127.5); }
  if (save) await fetch(`/campus/light/${C.season === 'winter' ? 'winter' : 'summer'}.bin`, { method: 'PUT', body: file });
  return window.__bake = `done ${Math.round((performance.now() - T0) / 1000)}s top ${hi.toFixed(2)}`;
}
