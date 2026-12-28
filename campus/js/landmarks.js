// One-off pieces that make the campus recognisable, each from a photo:
//   the front sign wall with its concrete planter, flax, fan palms and flags;
//   the grey steel canopy from Building B to the cafeteria; the cafeteria's
//   covered walkway; the ASB Office awning;
//   Building R's solar roof; the solar carports; the totems by B's entry block;
//   "WILCOX" on the main gym and the "WILCOX CHARGERS" entrance with its mosaic.
// Lettering is drawn on canvases at load, so it stays sharp up close.

import * as THREE from 'three';
import { color, rng } from './geo.js';
import { canvasTex, decalMat } from './toon.js';
import { FRONT, BUILDINGS, COURT, B_BED, B_QUAD } from './layout.js';
import { wallEdges, ROOM_SIGNS, OFFICE_SIGNS, frostFront, rWall } from './buildings.js';
import { LIGHTS } from './lights.js';
import { WINTER, seasonal } from './season.js';
import { tube, palm, flax, grassTuft, shrub, shadeTree, youngTree, crapeMyrtle, cards, crown, limb, blade, G, queenPalm, clipped } from './nature.js';
import { umbrellaTable, poppies, bench } from './quad.js';
import { brute } from './quadwear.js';
import { leaf } from './things.js';
import { frontLot } from './frontlot.js';
import { addCircle, addPoly, addSegment, addBox } from './collide.js';
import { inPoly, ensureCCW } from './geo.js';

const concrete = color('#cfcbc3'), soil = color('#5b4636'), steel = color('#6f747a'), fin = color('#f4efe4');

// A lettering plane. Returns the mesh so main.js can add it to the scene.
function decal(tex, x, y, z, w, h, rotY = 0, lit = true) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(tex, { lit }));
  m.position.set(x, y, z); m.rotation.y = rotY;
  m.receiveShadow = true;
  return m;
}

function textCanvas(w, h, draw) { return canvasTex(w, h, draw, { mips: true }); }

// Letters that stand off the wall: the same lettering in thin layers, one mesh.
function raised(tex, x, y, z, w, h, rotY, depth = 0.045, n = 7) {
  const g = new THREE.PlaneGeometry(w, h), P = [], N = [], U = [], I = [];
  for (let k = 0; k < n; k++) {
    const p = g.attributes.position.array;
    for (let i = 0; i < 4; i++) { P.push(p[i * 3], p[i * 3 + 1], (k / (n - 1)) * depth); N.push(0, 0, 1); U.push(g.attributes.uv.array[i * 2], g.attributes.uv.array[i * 2 + 1]); }
    for (const i of g.index.array) I.push(i + k * 4);
  }
  const q = new THREE.BufferGeometry(); q.setIndex(I);
  q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const m = new THREE.Mesh(q, decalMat(tex, { lit: true })); m.position.set(x, y, z); m.rotation.y = rotY; m.receiveShadow = true; return m;
}
// A raised bed of poured concrete round `P` (counter-clockwise): a wall `w` thick with an eased outer edge, soil sunk inside,
// a pour joint every few metres and the small steel clips along its rim (IMG_2400, 2404). skip: sides against a building.
function concBed(W, P, h, w, skip = []) {
  const n = P.length, inn = P.map((p, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = [-u[1] / lu, u[0] / lu], nv = [-v[1] / lv, v[0] / lv], k = 1 + nu[0] * nv[0] + nu[1] * nv[1];
    return (d) => [p[0] + ((nu[0] + nv[0]) / k) * d, p[1] + ((nu[1] + nv[1]) / k) * d];
  });
  const sgn = inPoly(...inn[2](0.02), P) ? 1 : -1, at = (i, d, y) => { const q = inn[i % n](d * sgn); return [q[0], y, q[1]]; };
  const face = (a, b, c, d) => W.quad('conc', a, b, c, d, concrete), e = 0.03;
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue;
    const j = i + 1, L = Math.hypot(P[j % n][0] - P[i][0], P[j % n][1] - P[i][1]);
    const F = (d0, y0, d1, y1) => { if (sgn > 0) face(at(j, d0, y0), at(i, d0, y0), at(i, d1, y1), at(j, d1, y1)); else face(at(i, d0, y0), at(j, d0, y0), at(j, d1, y1), at(i, d1, y1)); };
    F(0, 0, 0, h - e); F(0, h - e, e, h); F(e, h, w, h); F(w, h, w, h - 0.2);
    const ux = (P[j % n][0] - P[i][0]) / L, uz = (P[j % n][1] - P[i][1]) / L, rot = -Math.atan2(uz, ux);
    for (let t = 1.2; t < L - 0.5; t += 1.6) { const m = inn[i](0.05 * sgn); W.box('steel', m[0] + ux * t, h + 0.004, m[1] + uz * t, 0.07, 0.03, 0.12, color('#8f9498'), rot); }
    for (let t = 3.6; t < L - 1; t += 3.6) { W.box('line', P[i][0] + ux * t, h / 2, P[i][1] + uz * t, 0.016, h, 0.006, color('#7f7c76'), rot); const m = inn[i](w / 2 * sgn); W.box('line', m[0] + ux * t, h + 0.001, m[1] + uz * t, 0.016, 0.006, w, color('#7f7c76'), rot); }
  }
  W.prism('flat', P.map((_, i) => inn[i](w * 0.9 * sgn)), 0, h - 0.1, soil, { walls: false });
}
// A weathered boulder: a few lumps run together (IMG_2401, 2404).
function boulder(W, x, y, z, s, R) {
  const c = ['#9a6a4c', '#8d8176', '#a5785a', '#777069'].map(color)[Math.floor(R() * 4)], g = new THREE.IcosahedronGeometry(1, 2).attributes.position.array;
  const a = R() * 6.283, f = [R() * 9, R() * 9, R() * 9], sx = s * (0.5 + R() * 0.15), sy = s * (0.34 + R() * 0.12), sz = s * (0.38 + R() * 0.12), P = [], N = [];
  const at = (i) => {                                                  // broken faces: the ball cut by a few flat planes, then roughened
    const v = [g[i], g[i + 1], g[i + 2]]; let k = 1;
    for (let q = 0; q < 7; q++) { const b = q * 2.4 + f[0], u = ((q * 0.37 + f[1]) % 1.5) - 0.5, w = Math.sqrt(Math.max(0, 1 - u * u)), d = v[0] * Math.cos(b) * w + v[1] * u + v[2] * Math.sin(b) * w; if (d > 0.72) k = Math.min(k, 0.72 / d); }
    k *= 1 + 0.04 * Math.sin(v[0] * 9 + f[2]) * Math.sin(v[1] * 11 + f[0]) * Math.sin(v[2] * 10 + f[1]);
    const X = v[0] * k * sx, Z = v[2] * k * sz; return [x + X * Math.cos(a) - Z * Math.sin(a), y + sy * 0.45 + v[1] * k * sy, z + X * Math.sin(a) + Z * Math.cos(a)];
  };
  for (let i = 0; i < g.length; i += 9) {
    const t = [at(i), at(i + 3), at(i + 6)], u = t[1].map((q, m) => q - t[0][m]), v = t[2].map((q, m) => q - t[0][m]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; n.forEach((q, m) => { n[m] = q / l; });
    P.push(...t); N.push(n, n, n);
  }
  W.tris('conc', P, N, null, c);
}
// Agapanthus: a full clump of broad straps arching over (IMG_2401, 2404).
function agapanthus(W, x, y, z, R) {
  const c = ['#6d9a3c', '#7fae45', '#5d8a38'].map(color), n = 34;
  for (let i = 0; i < n; i++) blade(W, x + (R() - 0.5) * 0.2, y, z + (R() - 0.5) * 0.2, i * 2.4, 0.15 + (i / n) * 0.85, 0.75 + R() * 0.35, 0.06, c[i % 3].clone().multiplyScalar(0.85 + R() * 0.3), 1.1, 4);
}

export function buildLandmarks(W, group, fontFamily) {
  const R = rng(9);
  W.bevel = true;
  const serif = `"${fontFamily}", Georgia, "Times New Roman", serif`;

  // ── the front of the school ──
  const z = FRONT.wallZ;
  const s = FRONT.sign;
  // two layers: the name in letters that stand off the wall, the address in smaller, thinner ones
  const signTex = (part) => textCanvas(2048, 400, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#141414';
    g.textBaseline = 'alphabetic';
    g.font = `600 150px ${serif}`;
    const big = 'ADRIAN WILCOX';
    const bw = g.measureText(big).width;
    g.font = `600 88px ${serif}`;
    const small = 'HIGH SCHOOL', sw = g.measureText(small).width;
    const total = bw + 50 + sw, x0 = (w - total) / 2;
    if (!part) { g.font = `600 150px ${serif}`; g.fillText(big, x0, 200); g.font = `600 88px ${serif}`; g.fillText(small, x0 + bw + 50, 200); return; }
    g.fillStyle = '#9a968e';
    g.font = `500 44px ${serif}`;
    g.textAlign = 'center';
    g.fillText('3250 MONROE STREET   ·   SANTA CLARA UNIFIED SCHOOL DISTRICT', w / 2, 290);
  });
  group.add(raised(signTex(0), s.x, s.y, z - 0.012, s.w, s.w * 400 / 2048, Math.PI, 0.05, 8)); group.add(raised(signTex(1), s.x, s.y, z - 0.012, s.w, s.w * 400 / 2048, Math.PI, 0.02, 4));

  // roof edge over the sign wall, and the stepped-up volume behind it
  W.slab('flat', -47.2, z - 1.3, FRONT.entry.x + FRONT.entry.depth, z, 4.45, 4.85, fin);   // wraps round to the entrance overhang
  W.slab('plaster', -41, -71, -30.4, -62, 4.8, 6.6, color('#efe8d6'));
  // the office's entrance, on its EAST face toward the flagpole (Ethan's photo from the parking lot,
  // IMG_2400, IMG_2404): recessed under a deep overhang that runs the whole face and a little past
  // its south end, thick and flush with the roofline, with ADMINISTRATION in grey letters on its
  // fascia. One square post holds its south corner; the free-standing wall holds its north end.
  // Under it, south to north: a wide pebble-mosaic panel at the corner, then a storefront of frosted
  // glass over white panels with a clear transom row: the WHS public-entrance door in the south bay,
  // a second glass door at the north end, where a short pier meets the wall.
  const e = FRONT.entry, ox = e.x + e.depth;
  const stucco = color('#efe8d6'), cop = color('#d9d6cd');
  W.slab('plaster', e.x, e.z0, ox, e.z1, 3.4, 4.74, stucco);
  // its metal coping, with a cover over each joint
  W.slab('flat', e.x, e.z0 - 0.03, ox + 0.035, e.z1 + 0.035, 4.74, 4.83, cop);
  for (let zz = e.z0 + 1.4; zz < e.z1; zz += 3.05) W.slab('flat', ox - 0.1, zz - 0.05, ox + 0.045, zz + 0.05, 4.73, 4.842, cop);
  W.slab('plaster', ox - 0.7, e.z1 - 0.9, ox - 0.1, e.z1 - 0.3, 0, 3.4, stucco); addBox(ox - 0.7, e.z1 - 0.9, ox - 0.1, e.z1 - 0.3);
  const adm = textCanvas(1024, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#5d6266'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 92px "Helvetica Neue", Arial, sans-serif'; g.fillText('ADMINISTRATION', w / 2, h / 2 + 4);
  });
  group.add(raised(adm, ox + 0.006, 4.05, -67.6, 4.9, 0.61, Math.PI / 2));
  // a blank cover plate just left of the letters, and a small white box nearer the corner (IMG_2400)
  W.slab('panel', ox, -64.95, ox + 0.012, -64.35, 3.72, 4.32, color('#f1ecdf'));
  W.slab('flat', ox, -61.5, ox + 0.09, -61.3, 4.08, 4.36, color('#eceae4'));
  // under it: dark square lights, thin air slots, sprinkler heads (IMG_2400, 2404)
  for (const gz of [-70.0, -63.0]) {
    W.slab('coat', e.x + 1.72, gz - 0.28, e.x + 2.28, gz + 0.28, 3.27, 3.4, color('#55524c')); W.slab('glow', e.x + 1.8, gz - 0.2, e.x + 2.2, gz + 0.2, 3.26, 3.272, color('#ffe6bd'));
    LIGHTS.push([e.x + 2.0, gz, 3.24, 5]);
  }
  for (let zz = e.z1 - 1.9; zz > e.z0 + 1; zz -= 2.4) { W.slab('line', ox - 0.62, zz - 0.3, ox - 0.56, zz + 0.3, 3.394, 3.399, color('#6d6a61')); W.slab('flat', ox - 0.65, zz - 0.33, ox - 0.53, zz + 0.33, 3.395, 3.4, color('#e2dccb')); }
  for (let zz = e.z1 - 3.1; zz > e.z0 + 1; zz -= 3.4) { W.cyl('steel', e.x + 1.1, 3.33, zz, 0.012, 0.03, 0.07, 8, color('#a8a294')); W.cyl('steel', e.x + 1.1, 3.315, zz, 0.035, 0.035, 0.008, 8, color('#a8a294')); }
  const zS = -59.0;                                              // the office's south-east corner (layout COURT.step)
  // the panel at the corner: river stones set in mortar
  {
    const R4 = rng(613), ST = ['#7d6a5c', '#8f7a68', '#6f5a50', '#a08b78', '#6a5a52', '#8a6e60'].map(color);
    W.slab('conc', e.x, zS - 2.5, e.x + 0.05, zS, 0, 3.3, color('#8d8073'));
    for (let row = 0, y = 0.07; y < 3.26; row++, y += 0.118) for (let q = 0.09 + (row % 2) * 0.09; q < 2.44; q += 0.18) {
      W.blob('flat', e.x + 0.055, y + (R4() - 0.5) * 0.03, zS - q + (R4() - 0.5) * 0.03, 0.035 + R4() * 0.03, 0.058 + R4() * 0.012, 0.09 + R4() * 0.014, ST[Math.floor(R4() * 6)].clone().multiplyScalar(0.85 + R4() * 0.3), 1);
    }
  }
  frostFront(W, rWall(e.x, zS - 2.6, e.x, e.z0 + 0.9, 1, 0), 'fdw|fff|ffd');
  W.slab('plaster', e.x, e.z0 + 0.3, e.x + 0.22, e.z0 + 0.9, 0, 3.4, stucco);
  // on its cream piers: a card reader each, and by the first the tall white box (IMG_2400, 2404)
  {
    const k = 11.8 / 11, p1 = zS - 2.6 - (3.4 + 0.15) * k, p2 = zS - 2.6 - (3.4 + 0.3 + 3.6 + 0.15) * k;
    for (const pz of [p1, p2]) { W.slab('coat', e.x + 0.24, pz - 0.06, e.x + 0.3, pz + 0.06, 1.55, 1.72, color('#33363a')); W.slab('glow', e.x + 0.3, pz - 0.012, e.x + 0.303, pz + 0.012, 1.66, 1.68, color('#d8503e')); }
    W.slab('coat', e.x + 0.24, p1 - 0.07, e.x + 0.33, p1 + 0.07, 0.12, 1.02, color('#e4e6e6')); W.slab('line', e.x + 0.331, p1 - 0.02, e.x + 0.334, p1 + 0.02, 0.2, 0.94, color('#5b6b8a'));
  }
  // the twin floodlights on the wall at the far end, under the overhang (IMG_2404)
  for (const q of [-0.32, 0, 0.32]) W.box('coat', e.x + 2.9 + q, q ? 2.98 : 3.0, FRONT.screenWall.z1 + (q ? 0.13 : 0.07), q ? 0.24 : 0.36, q ? 0.2 : 0.16, q ? 0.14 : 0.14, color('#dedcd3'), q * 0.7);
  // a bed at the corner with a big glossy shrub, and a black stone with a sloping face beside it (IMG_2400)
  W.slab('flat', e.x + 0.12, zS - 2.75, e.x + 2.1, zS - 0.1, 0, 0.06, soil);
  shrub(W, e.x + 1.0, zS - 1.5, rng(616), { y: 0.05, s: 1.5, cols: [color('#3d6a35')] }); shrub(W, e.x + 1.0, zS - 1.35, rng(617), { y: 0.8, s: 1.15, cols: [color('#47763b')], solid: false });
  {
    const x0 = e.x + 0.7, x1 = e.x + 1.5, z0 = zS - 3.5, z1 = zS - 2.85, k = color('#2b2d31');
    W.slab('steel', x0, z0, x1, z1, 0, 0.36, k);
    const y0 = 0.38, y1 = 0.72;                                     // the face slopes up toward the wall
    W.quad('steel', [x1, y0, z1], [x1, y0, z0], [x0, y1, z0], [x0, y1, z1], color('#3a3d42'));
    W.quad('steel', [x0, 0.36, z0], [x0, 0.36, z1], [x0, y1, z1], [x0, y1, z0], k); W.quad('steel', [x1, 0.36, z1], [x1, 0.36, z0], [x1, y0, z0], [x1, y0, z1], k);
    W.tris('steel', [[x0, 0.36, z1], [x1, 0.36, z1], [x1, y0, z1], [x0, 0.36, z1], [x1, y0, z1], [x0, y1, z1]], Array(6).fill([0, 0, 1]), null, k);
    W.tris('steel', [[x1, 0.36, z0], [x0, 0.36, z0], [x0, y1, z0], [x1, 0.36, z0], [x0, y1, z0], [x1, y0, z0]], Array(6).fill([0, 0, -1]), null, k);
  }
  // saw cuts in the paving: the entrance court and the covered walk are poured in big squares (IMG_2397, 2401, 2404)
  {
    const cut = color('#77736b'), J = (x0, z0, x1, z1) => W.slab('line', x0, z0, x1, z1, 0, 0.012, cut), P = COURT.porch;
    for (let x = -27.2; x < -11.5; x += 3.05) J(x - 0.009, x > -17 ? -79 : -71.2, x + 0.009, -53.1);
    for (let zz = -68.9; zz < -53; zz += 3.05) J(e.x + 0.1, zz - 0.009, -11.3, zz + 0.009);
    for (const zz of [-71.95, -75, -78.05]) J(-16.4, zz - 0.009, -11.3, zz + 0.009);
    J(P.x0, -55.2, -31, -55.18); for (let x = P.x0 + 2.4; x < -31; x += 3.05) J(x - 0.009, x > COURT.step.x ? COURT.step.z : P.z0, x + 0.009, P.z1);
  }
  // the lettering on the glass
  const whs = textCanvas(256, 144, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#d9dedb'; g.textAlign = 'center'; g.font = '900 86px "Arial Black", "Helvetica Neue", Arial, sans-serif'; g.fillText('WHS', w / 2, 88); g.font = '800 20px "Helvetica Neue", Arial, sans-serif'; g.fillText('WILCOX HIGH SCHOOL', w / 2, 122); });
  const pub = textCanvas(256, 80, (g, w, h) => { g.fillStyle = '#eef2ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b4a3a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 34px "Helvetica Neue", Arial, sans-serif'; g.fillText('Public Entrance', w / 2, h / 2 + 2); });
  const lib = textCanvas(256, 116, (g, w, h) => { g.fillStyle = '#1d3f8f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 44px "Helvetica Neue", Arial, sans-serif'; g.fillText('LIBRARY', w / 2, h / 2 + 3); });
  for (const [x, y, zz, rot, kind] of OFFICE_SIGNS) group.add(kind === 'whs' ? decal(whs, x, y, zz, 0.62, 0.35, rot) : kind === 'lib' ? decal(lib, x, y, zz, 0.2, 0.09, rot) : decal(pub, x, y, zz, 0.6, 0.19, rot));

  for (let i = 0; i < 168; i++) R();                             // (keeps the random numbers after this where they were)
  for (const [x, zz, h] of FRONT.palms) { queenPalm(W, x, zz, { h, y: FRONT.bed.h - 0.1 }); addCircle(x, zz, 0.25); }   // in the bed round the wall (below)
  // blue accessible-parking sign
  const [ax, az] = FRONT.ada;
  W.cyl('flat', ax, 0, az, 0.04, 0.04, 2.3, 6, color('#9a9ea3'));
  const ada = textCanvas(128, 160, (g, w, h) => {
    g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#fff'; g.font = 'bold 96px sans-serif'; g.textAlign = 'center'; g.fillText('♿', w / 2, 112);
  });
  group.add(decal(ada, ax, 2.0, az - 0.05, 0.45, 0.56, Math.PI));
  // the free-standing wall that runs east from the office's north-east corner, flush with its north
  // face, closing the entrance court (it carries the overhang's north end, then stands clear of it),
  // and the ONE raised concrete bed that wraps round it (Ethan, IMG_2401): agapanthus, red-leaf
  // shrubs and boulders in the south leg and the round end, flax along the north side
  {
    const sw = FRONT.screenWall, b = FRONT.bed, r = (b.zs - b.zn) / 2, cz = (b.zs + b.zn) / 2;
    W.slab('plaster', e.x, sw.z0, sw.x1, sw.z1, 0, sw.h, color('#efe8d6'));
    W.slab('flat', ox, sw.z0 - 0.03, sw.x1 + 0.03, sw.z1 + 0.03, sw.h, sw.h + 0.09, cop);
    for (let x = ox + 1.6; x < sw.x1; x += 2.4) W.slab('flat', x - 0.05, sw.z0 - 0.04, x + 0.05, sw.z1 + 0.04, sw.h - 0.01, sw.h + 0.1, cop);
    addBox(e.x, sw.z0, sw.x1, sw.z1);
    const out = [[b.xw, z], [b.xw, b.zn], [b.cx, b.zn]];
    for (let i = 1; i < 12; i++) { const a = -Math.PI / 2 + (Math.PI * i) / 12; out.push([b.cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    out.push([b.cx, b.zs], [b.x0, b.zs], [b.x0, z]);
    concBed(W, out, b.h, 0.32, [out.length - 1]);
    addPoly(ensureCCW(out), b.h);
    const R2 = rng(611), RED = ['#6e2f3a', '#7d3b3f', '#5e3a34'].map(color);
    const mS = (sw.z1 + b.zs) / 2, mN = (z + b.zn) / 2;             // middle lines of the south and north legs
    for (let x = b.x0 + 0.7; x < b.cx + r - 0.8; x += 0.9 + R2() * 0.5) {
      const zz = x < b.cx ? mS + (R2() - 0.5) * 1.4 : cz + (R2() - 0.5) * 4.0;
      const k = R2();
      if (k < 0.62) agapanthus(W, x, b.h - 0.1, zz, R2);
      else if (k < 0.8) shrub(W, x, zz, R2, { y: b.h, s: 1.0, cols: RED });
      else boulder(W, x, b.h - 0.1, zz, 1.0, R2);
    }
    for (let x = b.xw + 0.8; x < b.cx; x += 1.05 + R2() * 0.5) {
      if (R2() < 0.75) flax(W, x, mN + (R2() - 0.5) * 1.2, R2, { y: b.h, h: 1.2 + R2() * 0.7 });
      else shrub(W, x, mN, R2, { y: b.h, s: 0.9, cols: G.leaf });
    }
  }
  // the cafeteria's north wall, toward the flagpole: two blue banners (IMG_2402)
  const ban = textCanvas(512, 280, (g, w, h) => {
    g.fillStyle = '#23407e'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#23407e'; g.fillRect(18, 18, w - 36, h - 36); g.fillStyle = '#ffffff'; g.textAlign = 'center';
    g.font = '800 48px "Helvetica Neue", Arial, sans-serif'; g.fillText('WILCOX HIGH SCHOOL', w / 2, 120, w - 70);
    g.font = '700 40px "Helvetica Neue", Arial, sans-serif'; g.fillText('#CHARGERSTRONG', w / 2, 190);
  });
  for (const [xx, bw] of [[-12.7, 2.3], [-8.6, 1.5]]) group.add(decal(ban, xx, 3.35, -52.86, bw, bw * 280 / 512, Math.PI));
  // the flagpole, in its round planter: a ring of shrubs round a paved circle
  const [fx, fz] = FRONT.flag, fb = FRONT.flagBed;
  // Flush with the paving, not raised (IMG_2403): a thin concrete edge, bark, and a round of yellow paving slabs in the middle.
  W.cyl('flat', fx, 0, fz, fb.r - 0.05, fb.r - 0.05, 0.07, 40, soil);
  W.ring('conc', fx, fz, fb.r - 0.1, fb.r, 0, 0.085, concrete, 48);
  W.cyl('conc', fx, 0, fz, fb.inner, fb.inner, 0.085, 40, color('#d9b877'));
  for (let q = -2.4; q <= 2.41; q += 0.6) { const c = Math.sqrt(fb.inner * fb.inner - q * q) - 0.03; W.slab('line', fx + q - 0.008, fz - c, fx + q + 0.008, fz + c, 0.085, 0.088, color('#9c8250')); W.slab('line', fx - c, fz + q - 0.008, fx + c, fz + q + 0.008, 0.085, 0.088, color('#9c8250')); }
  // big clipped shrubs grown into each other, gold on top, with a gap to walk in by; yellow tree roses; a bench (IMG_2402, 2403)
  {
    const R3 = rng(612);
    for (let k = 0; k < 10; k++) {
      if (k === 7) continue;                                       // the gap
      const a = (k / 10) * Math.PI * 2 + 0.2, d = 3.45 + (R3() - 0.5) * 0.25, big = 0.82 + R3() * 0.32;
      clipped(W, fx + Math.cos(a) * d, fz + Math.sin(a) * d, big, 0.85 + R3() * 0.35, big * 0.95, { y: 0.03 });
    }
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.52; if (Math.abs(a - 4.6) > 0.3) treeRose(W, fx + Math.cos(a) * 2.95, fz + Math.sin(a) * 2.95, R3, color('#f0cf55')); }
    bench(W, fx - 5.2, fz + 0.6, 0);
  }
  // the pole: brushed aluminium, a flared collar at its foot, the halyard down its side to a cleat, a ball on top
  addCircle(fx, fz, 0.16);
  const alu = color('#c9cdd1');
  W.cyl('steel', fx, 0.08, fz, 0.24, 0.13, 0.1, 20, alu); W.cyl('steel', fx, 0.08, fz, 0.115, 0.055, 12.17, 16, alu);
  for (const y of [3.6, 7.6]) W.cyl('steel', fx, y, fz, 0.106 - y * 0.0045, 0.106 - y * 0.0045, 0.02, 16, color('#a5aaaf'));
  W.box('steel', fx + 0.12, 1.35, fz, 0.06, 0.04, 0.04, alu); W.box('steel', fx + 0.15, 1.35, fz, 0.02, 0.22, 0.03, alu);
  for (const q of [-0.025, 0.025]) W.rod('coat', [fx + 0.15, 1.4, fz + q], [fx + 0.09, 12.1, fz + q], 0.012, color('#efeee9'));
  W.cyl('steel', fx + 0.05, 12.08, fz, 0.05, 0.05, 0.07, 8, alu);
  W.blob('steel', fx, 12.36, fz, 0.13, 0.13, 0.13, color('#d9dce0'), 2);

  court(W, group);
  bEntryBed(W);

  // ── B's quad side and the library's entrance (IMG_2376–2386; the rest is buildings.js) ──
  bQuadBeds(W);
  const ccrc = textCanvas(2048, 190, (g, w, h) => {
    g.fillStyle = '#1f2f5c'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f4f4f2'; g.font = '600 64px "Helvetica Neue", Arial, sans-serif';
    g.fillText('CAREER & COLLEGE RESOURCE CENTER     RM B-113', w / 2 - 50, h / 2 + 4);
    g.fillStyle = '#e8c341'; g.font = 'italic 800 130px Georgia, serif'; g.fillText('W', w - 120, h / 2 + 8);
    g.font = 'italic 800 80px Georgia, serif'; g.fillText('W', 70, h / 2 + 6);
  });
  group.add(decal(ccrc, -53.13, 3.47, 20.05, 5.1, 5.1 * 190 / 2048, Math.PI / 2));
  const libSign = textCanvas(512, 180, (g, w, h) => {
    g.fillStyle = '#f7f7f5'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a8f96'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#26292e'; g.font = '600 110px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('Library', w / 2, h / 2 + 6);
  });
  W.slab('coat', -46.16, 33.272, -44.84, 33.298, 3.16, 3.64, color('#e9eae8'));                                              // a sheet on the beam, screwed at its corners (IMG_2381)
  group.add(decal(libSign, -45.5, 3.4, 33.24, 1.28, 1.28 * 180 / 512, Math.PI));
  for (const x of [-46.1, -44.9]) for (const y of [3.21, 3.59]) W.rod('steel', [x, y, 33.272], [x, y, 33.232], 0.022, steel);
  brute(W, -42.75, 33.35); addCircle(-42.75, 33.35, 0.32, 0.77);

  // ── Building B's grey steel canopy, running to the snack bar (IMG_2391, Ethan) ──
  // A butterfly (V) roof on ONE row of posts: the row nearer the parking lot, under the
  // roof's middle (its valley). Each post splits near the top into a Y whose arms hold the
  // two wings. It stands taller than the cafeteria's walkway roof (3.5–3.78) it meets.
  // It runs from B's white entry block (x -48.2, the Apple Maps view) to the snack bar (Ethan),
  // with its posts just in front of the teachers' yard wall (z -32.4).
  const c0 = -48.2, c1 = -17.8, zp = -31.65, hw = 3.0;         // post line; half-width of the roof
  const yv = 3.95, ye = 4.6, th = 0.12;                         // underside at the valley and at the edges
  const under = (d) => yv + (ye - yv) * (Math.abs(d) / hw);     // underside height d metres from the valley
  const post = color('#3d4044'), soffit = color('#e9e7e2'), metal = color('#9ea3a8');
  // (IMG_2391: the deck is corrugated steel, ribs running lengthwise; the beams and the edge channel are cream, the posts
  // dark H-sections with a light on their face)
  const cream = color('#e6dfcd'), deck = color('#b9bbbb'), ribs = (w, l) => [[0, 0], [w * 3.2, 0], [w * 3.2, l], [0, l]], L = c1 - c0;
  for (const s of [-1, 1]) {                                     // the two wings: s -1 north, +1 south
    const zE = zp + s * hw, wl = Math.hypot(hw, ye - yv);
    if (s < 0) {
      W.quad('metal', [c0, ye + th, zE], [c0, yv + th, zp], [c1, yv + th, zp], [c1, ye + th, zE], metal, ribs(wl, L));
      W.quad('metal', [c0, yv, zp], [c0, ye, zE], [c1, ye, zE], [c1, yv, zp], deck, ribs(wl, L));
    } else {
      W.quad('metal', [c0, yv + th, zp], [c0, ye + th, zE], [c1, ye + th, zE], [c1, yv + th, zp], metal, ribs(wl, L));
      W.quad('metal', [c0, ye, zE], [c0, yv, zp], [c1, yv, zp], [c1, ye, zE], deck, ribs(wl, L));
    }
    // the edge: a channel, its web set back between two lips, and a thin grey flashing over it
    W.slab('flat', c0, Math.min(zE, zE - s * 0.05), c1, Math.max(zE, zE - s * 0.05), ye - 0.12, ye + th + 0.1, cream);
    for (const [a, b] of [[ye - 0.15, ye - 0.11], [ye + th + 0.08, ye + th + 0.12]]) W.slab('flat', c0, Math.min(zE + s * 0.05, zE - s * 0.1), c1, Math.max(zE + s * 0.05, zE - s * 0.1), a, b, cream);
    W.slab('steel', c0, Math.min(zE + s * 0.07, zE - s * 0.12), c1, Math.max(zE + s * 0.07, zE - s * 0.12), ye + th + 0.12, ye + th + 0.135, metal);
  }
  W.slab('flat', c0, zp - 0.1, c1, zp + 0.1, yv - 0.34, yv + 0.02, cream);                       // the beam along the valley
  // one post every 6 m; none in front of B's doors (Ethan) — the roof's west end rests on the block
  for (let x = c0 + 7.0; x < c1 - 2; x += 6) {
    W.slab('steel', x - 0.17, zp - 0.02, x + 0.17, zp + 0.02, 0, yv - 0.02, post);                // the post: a web between two flanges
    for (const s of [-1, 1]) W.slab('steel', x + s * 0.17 - 0.02, zp - 0.17, x + s * 0.17 + 0.02, zp + 0.17, 0, yv - 0.02, post);
    W.slab('steel', x - 0.24, zp - 0.24, x + 0.24, zp + 0.24, 0, 0.03, post);
    for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) W.cyl('steel', x + a, 0.03, zp + b, 0.022, 0.02, 0.035, 6, metal);
    for (const s of [-1, 1]) {                                                                      // a beam under each wing, to its edge
      const a = [x, under(0.05) - 0.15, zp + s * 0.05], b = [x, under(hw - 0.05) - 0.12, zp + s * (hw - 0.05)];
      W.rod('flat', a, b, 0.2, cream);
    }
    W.slab('steel', x - 0.07, zp + 0.17, x + 0.07, zp + 0.21, 1.86, 2.64, color('#26282b'));
    W.slab('glow', x - 0.045, zp + 0.21, x + 0.045, zp + 0.225, 1.9, 2.6, color('#ffe6bd'));          // the light on the post
    LIGHTS.push([x, zp + 0.5, 2.3, 4]);
  }
  // (B's entrance itself, on its entry block, is buildings.js bEntry())


  // ── the cafeteria's covered walkway along the quad ──
  const wz0 = -30.4, wz1 = -27.0;
  // it starts at the west wing's corner, where B's canopy ends and the snack bar begins (IMG_2371)
  const wx0 = -17.8;
  const fixture = (x, z) => { W.slab('steel', x - 0.2, z - 0.2, x + 0.2, z + 0.2, 3.39, 3.5, color('#4c463d')); W.slab('glow', x - 0.14, z - 0.14, x + 0.14, z + 0.14, 3.37, 3.39, color('#ffe6bd')); };   // (IMG_2367)
  for (let x = -14; x < 62; x += 7.5) { fixture(x, -28.7); LIGHTS.push([x, -28.7, 3.45, 4]); }
  W.slab('flat', wx0, wz0, 62.6, wz1, 3.5, 3.78, fin);
  // its edge steps in: a gutter with a rolled lip, and under it a deep beam the posts carry (IMG_2363)
  W.slab('flat', wx0, wz1 - 0.14, 62.6, wz1 + 0.02, 3.56, 3.82, color('#e3dccb')); W.slab('flat', wx0, wz1 - 0.02, 62.6, wz1 + 0.06, 3.78, 3.84, color('#e3dccb'));
  W.slab('flat', wx0, wz1 - 0.32, 62.6, wz1 - 0.16, 3.24, 3.52, color('#ddd5c2')); W.slab('flat', wx0, wz1 - 0.36, 62.6, wz1 - 0.12, 3.22, 3.255, color('#ddd5c2'));
  // it reaches back over the snack bar's recess and the door niche beside it (layout.js CAF-w)
  W.slab('flat', -17.8, -32.4, -4.95, wz0, 3.5, 3.78, fin);
  W.slab('flat', -17.8, -33.4, -15.6, -32.4, 3.5, 3.78, fin);
  for (const x of [-13.5, -8.5]) { fixture(x, -31.4); LIGHTS.push([x, -31.4, 3.45, 4]); }
  for (let x = -15; x < 62; x += 5) {
    const g = color('#8b9096'), zc = wz1 - 0.25;                                                     // channel section: a web and two flanges
    W.slab('steel', x - 0.015, zc - 0.12, x + 0.015, zc + 0.12, 0, 3.24, g);
    for (const s of [-1, 1]) W.slab('steel', x - 0.075, zc + s * 0.12 - 0.012, x + 0.075, zc + s * 0.12 + 0.012, 0, 3.24, g);
    W.slab('steel', x - 0.12, zc - 0.17, x + 0.12, zc + 0.17, 0, 0.02, g);
    // the plates that hold it to the beam, and at every third post a downpipe with its foot kicked out (IMG_2363, IMG_2371)
    W.slab('steel', x - 0.13, zc - 0.16, x + 0.13, zc + 0.16, 3.2, 3.225, g);
    if (Math.round((x + 15) / 5) % 3 === 1) {
      W.cyl('steel', x + 0.15, 0.16, wz1 - 0.02, 0.045, 0.045, 3.42, 10, color('#a3a8ad'));
      W.rod('steel', [x + 0.15, 0.2, wz1 - 0.02], [x + 0.15, 0.06, wz1 + 0.17], 0.09, color('#a3a8ad'));
      for (const y of [1.1, 2.6]) W.slab('steel', x + 0.09, wz1 - 0.09, x + 0.21, wz1 + 0.035, y, y + 0.035, g);
    }
  }   // grey steel posts (IMG_2363)
  // the gutter's joint covers, and a deeper line under its lip (IMG_2364)
  for (let x = wx0 + 1.2; x < 62; x += 2.48) W.slab('flat', x - 0.03, wz1 - 0.02, x + 0.03, wz1 + 0.032, 3.55, 3.785, color('#dcd4c1'));
  W.slab('line', wx0, wz1 + 0.021, 62.6, wz1 + 0.024, 3.755, 3.78, color('#8f8672'));
  // under the soffit: the pipe along the beam on its clips, plaster joints, and small vent grilles (IMG_2367, IMG_2368)
  W.rod('steel', [wx0 + 0.3, 3.4, wz1 - 0.44], [62.4, 3.4, wz1 - 0.44], 0.07, color('#d6cfbe'));
  for (let x = wx0 + 1.5; x < 62; x += 2.5) W.slab('steel', x - 0.015, wz1 - 0.49, x + 0.015, wz1 - 0.39, 3.36, 3.5, color('#b9b3a4'));
  for (let x = -12.4; x < 62; x += 7.5) W.slab('line', x - 0.008, wz0 + 0.02, x + 0.008, wz1 - 0.34, 3.494, 3.499, color('#b5ab94'));
  for (const [x, z] of [[-10.6, -30.6], [2.2, -29.4], [24.7, -29.4], [47.2, -29.4]]) {
    W.slab('flat', x - 0.2, z - 0.2, x + 0.2, z + 0.2, 3.48, 3.5, color('#f4f1e8'));
    for (let k = -3; k <= 3; k++) W.slab('line', x - 0.15, z + k * 0.045 - 0.008, x + 0.15, z + k * 0.045 + 0.008, 3.476, 3.481, color('#77726a'));
  }
  // its west end is boarded in two laps with the same beam below (IMG_2371)
  W.slab('flat', wx0 - 0.05, -33.4, wx0 + 0.02, wz1 + 0.03, 3.5, 3.68, color('#e3dccb')); W.slab('flat', wx0 - 0.08, -33.4, wx0 + 0.02, wz1 + 0.06, 3.66, 3.84, color('#e3dccb'));
  W.slab('flat', wx0 + 0.02, wz0, wx0 + 0.18, wz1 - 0.16, 3.24, 3.52, color('#ddd5c2'));
  // the room signs by the doors
  for (const [x, y, z, lines] of ROOM_SIGNS) {
    W.box('flat', x, y, z, 0.38, 0.2, 0.015, color('#b9bcbe'));
    group.add(decal(textCanvas(256, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = '#1b1d20'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '700 38px "Helvetica Neue", Arial, sans-serif';
      lines.forEach((l, i) => g.fillText(l, 18, 42 + i * 46));
    }), x, y, z + 0.012, 0.38, 0.19));
  }

  // ── Building R: the ASB Office awning on the quad side ──
  const asbZ0 = 13.8, asbZ1 = 20.1;            // the southernmost bay (Ethan: "on the very right side")
  roundAwning(W, 33.2, asbZ0, asbZ1, 1.5, 3.0, color('#ecc75a'));
  const asbTex = textCanvas(1024, 96, (g, w, h) => {
    g.fillStyle = '#16181b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8c547'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 66px "Helvetica Neue", Arial, sans-serif'; g.fillText('ASB OFFICE', w / 2, h / 2 + 3);
    g.font = 'italic 800 70px Georgia, serif'; g.fillText('W', 150, h / 2 + 4); g.fillText('W', w - 150, h / 2 + 4);
    g.fillRect(170, h / 2 + 18, 38, 4); g.fillRect(w - 132, h / 2 + 18, 38, 4);
  });
  group.add(decal(asbTex, 33.2 - 1.52, 2.83, (asbZ0 + asbZ1) / 2, asbZ1 - asbZ0, (asbZ1 - asbZ0) * 96 / 1024, -Math.PI / 2));

  // ── Building R's roof: rows of solar panels ──
  solarRows(W, 34.6, -21.5, 53.3, 23.8, 13.15, 0);

  // ── the parking lot in front: lines, curbs, carports, signs, cars ──
  frontLot(W, group, decal, textCanvas);

  // ── the main gym: WILCOX in huge black letters on its east wall ──
  const wilcox = textCanvas(2048, 360, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#111';
    g.font = '900 300px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    g.textBaseline = 'middle';
    const letters = 'WILCOX'.split(''), step = w / letters.length;
    letters.forEach((L, i) => { g.textAlign = 'center'; g.fillText(L, step * (i + 0.5), h / 2 + 10); });
  });
  group.add(decal(wilcox, 133.2 + 0.03, 6.4, -1.9, 32, 32 * 360 / 2048, Math.PI / 2));

  // ── the main gym entrance: glass doors under a dark tiled band, mosaic wall beside ──
  const gz = -31.4, gx0 = 116.2, gx1 = 131.6;
  W.slab('flat', gx0, gz - 0.25, gx1, gz, 2.7, 4.5, color('#3a3d42'));
  const charger = textCanvas(2048, 200, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f2f2ee'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 120px "Helvetica Neue", Arial, sans-serif';
    g.fillText('W I L C O X   C H A R G E R S', w / 2, h / 2 + 6);
  });
  group.add(decal(charger, (gx0 + gx1) / 2, 3.6, gz - 0.27, gx1 - gx0 - 0.6, (gx1 - gx0 - 0.6) * 200 / 2048, Math.PI, false));
  for (let x = gx0 + 0.3; x < gx1 - 1; x += 1.25) {
    W.slab('flat', x, gz - 0.08, x + 0.08, gz, 0, 2.7, steel);
    W.quad('glass', [x + 1.2, 0.05, gz - 0.1], [x + 0.1, 0.05, gz - 0.1], [x + 0.1, 2.6, gz - 0.1], [x + 1.2, 2.6, gz - 0.1], color('#fff'), 'auto');
  }
  W.slab('mosaic', 115.4, -47.2, 115.55, -31.9, 0.2, 5.1, color('#ffffff'));

  // ── the lecture hall's blue glass front, on its curved east side ──
  const lecture = BUILDINGS.find((b) => b.id === 'S-lecture');
  for (const ed of wallEdges(lecture.poly)) {
    if (ed.nx < 0.3) continue;
    W.with(ed.ax + ed.dx * ed.len / 2 + ed.nx * 0.06, 3, ed.az + ed.dz * ed.len / 2 + ed.nz * 0.06, ed.rot, () => {
      const hw = ed.len / 2 - 0.3;
      W.quad('glass', [-hw, -2.8, 0], [hw, -2.8, 0], [hw, 2.8, 0], [-hw, 2.8, 0], color('#b9d3ff'), [[0, 0], [hw * 2, 0], [hw * 2, 5.6], [0, 5.6]]);
      for (let t = -hw; t <= hw + 0.01; t += hw / 3) W.box('flat', t, 0, 0.03, 0.1, 5.6, 0.08, color('#2b3440'));
    });
  }
}

// A rounded fabric awning against a west-facing wall at x (the ASB Office's,
// IMG_2342): a quarter-round of yellow over a dark valance.
function roundAwning(W, x, z0, z1, depth, y, col) {
  const n = 8, P = (k) => { const a = (k / n) * Math.PI / 2; return [x - Math.sin(a) * depth, y + 0.25 + Math.cos(a) * 0.72]; };
  for (let k = 0; k < n; k++) {
    const [xa, ya] = P(k), [xb, yb] = P(k + 1);
    W.quad('flat', [xa, ya, z1], [xa, ya, z0], [xb, yb, z0], [xb, yb, z1], col);
    for (const [z, flip] of [[z0, false], [z1, true]]) {
      const tri = [[x, y + 0.25, z], [xa, ya, z], [xb, yb, z]];
      W.quad('flat', ...(flip ? [tri[0], tri[2], tri[1], tri[1]] : [tri[0], tri[1], tri[2], tri[2]]), col);
    }
  }
  W.slab('flat', x - depth - 0.03, z0, x - depth + 0.03, z1, y - 0.2, y + 0.25, color('#1b1d20'));   // valance
}

// Rows of tilted solar panels between two corners at height y.
function solarRows(W, x0, z0, x1, z1, y, tilt, frames = false) {
  const rowD = 1.8, gap = frames ? 0.05 : 0.7;
  for (let z = z0 + 0.4; z + rowD < z1; z += rowD + gap) {
    const lift = Math.sin(0.17) * rowD;
    W.quad('solar', [x0, y + tilt, z + rowD], [x1, y + tilt, z + rowD], [x1, y + tilt + lift, z], [x0, y + tilt + lift, z], color('#ffffff'),
      [[0, 0], [x1 - x0, 0], [x1 - x0, rowD], [0, rowD]]);
    if (!frames) W.slab('flat', x0, z + 0.05, x1, z + 0.12, y, y + tilt + lift, color('#9aa0a6'));
  }
}

// ── the courtyard between the front office and B's canopy (layout.js COURT) ──
function court(W, group) {
  const R = rng(613);
  // the raised zig-zag planter: a concrete rim round soil, full of shrubs and grasses
  const P = ensureCCW(COURT.planter), h = 0.45;
  W.prism('flat', P, 0, h, concrete, { top: true, topMat: 'flat', topCol: soil });
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    W.beam('flat', ax, az, bx, bz, h - 0.02, h + 0.05, 0.3, concrete);
  }
  addPoly(P);
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  for (let k = 0; k < 60; k++) {
    const x = Math.min(...xs) + R() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + R() * (Math.max(...zs) - Math.min(...zs));
    if (!inPoly(x, z, P)) continue;
    if (R() < 0.55) shrub(W, x, z, R, { y: h, s: 0.8 + R() * 0.5, cols: R() < 0.5 ? G.leaf : G.dark });
    else grassTuft(W, x, z, R, { y: h });
  }
  // the trees: a big shade tree by B, a small reddish one north of it, a small orange one east of it
  const [bx, bz] = COURT.bigTree; shadeTree(W, bx, bz, R, { h: 11 }); addCircle(bx, bz, 0.45);
  // the purple-leaf tree by the walk's west end is big, its crown high over the walk's roof
  // (IMG_2392, IMG_2395); drawn with a set crown so no leaves cut into B or the roof
  {
    const [rx, rz] = COURT.redTree, pc = color('#5e2b3a');
    limb(W, [rx, -0.05, rz], [rx + 0.1, 2.4, rz], 0.27, 0.2, G.barkDark, 9); limb(W, [rx + 0.1, 2.4, rz], [rx, 4.5, rz], 0.2, 0.14, G.barkDark, 9);
    crown(W, rx, 6.2, rz, 2.45, 2.15, pc.multiplyScalar(1.35), { n: 13, per: 34, size: 0.8, from: [rx, 4.4, rz], th: 0.08, bark: G.barkDark });
    addCircle(rx, rz, 0.3);
  }
  const [sx, sz] = COURT.smallTree; youngTree(W, sx, sz, R, { h: 3.2, stake: false, cols: [color('#c7793f'), color('#b8683a')] }); addCircle(sx, sz, 0.15);
  const [tx, tz] = COURT.table; umbrellaTable(W, tx, tz, R);
  // the bed under the trees: ferns and feather grass, and the small maple by B's entry block
  const CB = ensureCCW(COURT.bed);
  W.prism('flat', CB, 0, 0.07, soil, { top: true, topMat: 'flat', topCol: soil });
  bedFill(W, CB, R, 70, (x, z) => (R() < 0.5 ? fern(W, x, z, R) : grassTuft(W, x, z, R, { y: 0.07, h: 0.7, cols: FEATHER })));
  const [mx, mz] = COURT.maple;
  // it spreads wide, up past the block's first floor (IMG_2392, IMG_2394)
  youngTree(W, mx, mz, R, { h: 6.4, rx: 2.1, stake: false, cols: [color('#6f8a3f'), color('#7d9148'), color('#b8773a')] }); addCircle(mx, mz, 0.25);
  // the covered walk along the office's south face: a flat roof on slim posts
  const c = COURT.porch;
  W.slab('flat', c.x0, c.z0 - 0.3, COURT.step.x, c.z1, 3.24, 3.45, fin); W.slab('flat', COURT.step.x, c.z0, c.x1, c.z1, 3.24, 3.45, fin);
  W.slab('flat', COURT.step.x, COURT.step.z - 0.3, -30.2, c.z0, 3.24, 3.45, fin);    // over the set-back half
  // its edge (IMG_2396): a gutter with a rolled lip and a cover at each joint, over a deep beam on the posts
  const trim = color('#e3dccb'), beam = color('#ddd5c2'), gs = color('#83888e');
  W.slab('flat', c.x0, c.z1 - 0.12, c.x1 + 0.03, c.z1 + 0.02, 3.3, 3.5, trim); W.slab('flat', c.x0, c.z1 - 0.02, c.x1 + 0.05, c.z1 + 0.06, 3.46, 3.52, trim);
  for (let x = c.x0 + 1.5; x < c.x1; x += 3.05) W.slab('flat', x - 0.04, c.z1 - 0.02, x + 0.04, c.z1 + 0.032, 3.29, 3.47, color('#d6cebb'));
  W.slab('flat', c.x0, c.z1 - 0.38, c.x1, c.z1 - 0.2, 2.98, 3.26, beam); W.slab('flat', COURT.step.x + 0.1, c.z0 - 0.09, -31.2, c.z0 + 0.09, 2.98, 3.26, beam);
  W.rod('steel', [c.x0 + 0.3, 3.15, c.z0 + 0.17], [-31.3, 3.15, c.z0 + 0.17], 0.06, color('#d6cfbe'));            // the pipe along the inner beam (IMG_2396, 2397)
  for (let x = c.x0 + 1.4; x < -31.5; x += 2.4) W.slab('steel', x - 0.014, c.z0 + 0.12, x + 0.014, c.z0 + 0.22, 3.1, 3.24, color('#b9b3a4'));
  for (let x = c.x0 + 2.2; x < c.x1; x += 3.1) for (const zz of [c.z0 + 0.75, c.z1 - 0.75]) W.slab('line', x - 0.24, zz - 0.03, x + 0.24, zz + 0.03, 3.232, 3.239, color('#6d6a61'));   // air slots
  // grey steel posts: two flanges and a web, on a plate (IMG_2396, 2397); every other one has a downpipe with its foot kicked out
  const post = (x, zz, pipe) => {
    W.slab('steel', x - 0.02, zz - 0.09, x + 0.02, zz + 0.09, 0, 2.98, gs);
    for (const q of [-0.09, 0.09]) W.slab('steel', x - 0.09, zz + q - 0.012, x + 0.09, zz + q + 0.012, 0, 2.98, gs);
    W.slab('steel', x - 0.13, zz - 0.14, x + 0.13, zz + 0.14, 0, 0.018, gs); W.slab('steel', x - 0.12, zz - 0.13, x + 0.12, zz + 0.13, 2.955, 2.98, gs);
    if (pipe) { W.cyl('steel', x + 0.15, 0.17, c.z1 - 0.06, 0.045, 0.045, 3.14, 10, color('#9ba0a6')); W.rod('steel', [x + 0.15, 0.2, c.z1 - 0.06], [x + 0.15, 0.06, c.z1 + 0.13], 0.09, color('#9ba0a6')); for (const y of [1.0, 2.4]) W.slab('steel', x + 0.09, c.z1 - 0.13, x + 0.21, c.z1, y, y + 0.035, gs); }
  };
  const nP = Math.round((c.x1 - c.x0) / 6);
  for (let i = 0; i <= nP; i++) {
    const x = c.x0 + 1 + (i * (c.x1 - c.x0 - 1.5)) / nP;
    post(x, c.z1 - 0.29, i % 2 === 0);
    if (i < nP) { const lx = x + (c.x1 - c.x0 - 1.5) / nP / 2, lz = c.z0 + 2.1; W.slab('coat', lx - 0.25, lz - 0.2, lx + 0.25, lz + 0.2, 3.13, 3.24, color('#55524c')); W.slab('glow', lx - 0.18, lz - 0.14, lx + 0.18, lz + 0.14, 3.118, 3.131, color('#ffe6bd')); LIGHTS.push([lx, lz, 3.1, 4]); }
  }
  for (const x of [COURT.step.x + 0.35, -34.98]) post(x, c.z0, false);      // the inner row, where the wall steps back (IMG_2396, 2397)
  // and one at its front corner past the office, by the main entrance, where nothing else holds it
  post(c.x1 - 0.3, c.z0 + 0.3, false);
  for (const [x, z, rot] of COURT.benches) bench(W, x, z, rot);
  // the black steel fence from the office to the teachers' yard, with its gates, the PTSA banner
  // and no-smoking signs on the passage side, and a bike rack there (IMG_2396, IMG_2398, IMG_2399)
  const [[fa, fb], [fc, fd], [fe, ff]] = COURT.fence;
  const gw = COURT.gateWall;                                           // the wall out from the office's corner
  W.slab('plaster', gw.x0, gw.z0, gw.x1, gw.z1, 0, gw.h, color('#efe8d6')); addBox(gw.x0, gw.z0, gw.x1, gw.z1);
  steelFence(W, fa, fb, fc, fd, [[0.75, 1.2, true]]);                 // south from its end, the gate first
  steelFence(W, fc, fd, fe, ff, [[(fe - fc) / 2, 3.0, false]]);       // east to the yard's short side
  const ptsa = textCanvas(512, 256, (g, w, h) => {
    g.fillStyle = '#f2cf3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f2330'; g.textAlign = 'center';
    g.font = '800 54px "Helvetica Neue", Arial, sans-serif'; g.fillText('GO CHARGERS!', w / 2, 80);
    g.font = '600 36px "Helvetica Neue", Arial, sans-serif'; g.fillText('We\u2019re stronger together.', w / 2, 140); g.fillText('Join us.', w / 2, 190);
  });
  const nosm = textCanvas(128, 180, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c8352e'; g.lineWidth = 8;
    g.beginPath(); g.arc(w / 2, 70, 40, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(w / 2 - 28, 42); g.lineTo(w / 2 + 28, 98); g.stroke();
    g.fillStyle = '#c8352e'; g.font = '700 20px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('NO SMOKING', w / 2, 140); g.fillText('NO VAPING', w / 2, 165);
  });
  // on the south leg's east face, toward the passage, over the flower bed
  group.add(decal(ptsa, fa + 0.06, 1.3, -51.2, 1.6, 0.8, Math.PI / 2));
  for (const zz of [-50.0, -49.55]) group.add(decal(nosm, fa + 0.06, 1.3, zz, 0.36, 0.5, Math.PI / 2));
  const [kx, kz] = COURT.bikeRack;                       // a grey hoop rack
  W.rod('flat', [kx, 0.75, kz - 1.1], [kx, 0.75, kz + 1.1], 0.05, color('#9ea3a8'));
  for (let k = 0; k < 6; k++) { const zz = kz - 1.0 + k * 0.4; W.rod('flat', [kx - 0.3, 0.05, zz], [kx - 0.3, 0.75, zz], 0.03, color('#9ea3a8')); W.rod('flat', [kx + 0.3, 0.05, zz], [kx + 0.3, 0.75, zz], 0.03, color('#9ea3a8')); W.rod('flat', [kx - 0.3, 0.75, zz], [kx + 0.3, 0.75, zz], 0.03, color('#9ea3a8')); }
  addSegment(kx, kz - 1.1, kx, kz + 1.1, 0.35);
  // a pink crape myrtle and roses in the zig-zag planter, by the fence (IMG_2396, IMG_2398)
  crapeMyrtle(W, -32.6, -50.2, R, { h: 4.6, y: 0.45 });
  for (const [x, zz, c] of [[-31.6, -47.6, '#c8352e'], [-31.6, -46.0, '#e38aae'], [-31.7, -49.2, '#e8784e']]) roseBush(W, x, zz, R, color(c), 0.45);
}

const FEATHER = ['#a9b86a', '#b7c27a', '#9aad5e'].map(color);            // Mexican feather grass
const EUPHORBIA = ['#6f8f86', '#7b9a8f', '#62837b'].map(color);          // blue-green euphorbias
// Scatter n plants over a bed polygon (points outside it are skipped).
function bedFill(W, P, R, n, plant) {
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let k = 0; k < n; k++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if (inPoly(x, z, P)) plant(x, z); }
}
// A low fern: a rosette of arching fronds.
function fern(W, x, z, R) {
  const s = 0.55 + R() * 0.3;
  const col = G.dark[Math.floor(R() * G.dark.length)], a0 = R() * 6.283;
  for (let i = 0; i < 11; i++) blade(W, x, 0.07, z, a0 + i * 2.4, 0.35 + (i / 11) * 0.7, s * (0.8 + R() * 0.4), 0.2, col.clone().multiplyScalar(0.8 + R() * 0.5), 1.0, 4);
  cards(W, x, 0.2, z, s * 0.55, s * 0.22, s * 0.55, col, R, 12, 0.45);
}
// A ceramic totem pole (IMG_2374, IMG_2387): a thin rod threaded with glazed blocks and balls.
function totem(W, x, z, R) {
  const cols = ['#2f5fae', '#c8352e', '#e2b43b', '#f2efe6', '#3f8a5a', '#1f2a44', '#8a3b8e', '#d9772e'].map(color);
  const h = 2.2 + R() * 0.8;
  W.cyl('flat', x, 0, z, 0.02, 0.02, h + 0.3, 5, color('#3b3b3b'));
  let y = 0.3;
  while (y < h) {
    const sz = 0.14 + R() * 0.08, c = cols[Math.floor(R() * cols.length)];
    if (R() < 0.3) W.blob('flat', x, y + sz / 2, z, sz * 0.55, sz * 0.5, sz * 0.55, c);
    else W.box('flat', x, y + sz / 2, z, sz, sz, sz, c, R() * Math.PI);
    y += sz + 0.01;
  }
  W.blob('flat', x, h + 0.1, z, 0.08, 0.08, 0.08, cols[Math.floor(R() * 3)]);
  addCircle(x, z, 0.12);
}
// The flower bed on the quad side of B's entry block (layout.js B_BED): mulch at grade, the totems
// in its north end, blue-green euphorbias, feather grass, orange poppies, a red-leaf shrub, dark flax.
export function bEntryBed(W) {
  const R = rng(614), P = ensureCCW(B_BED.poly);                    // (its bark: ground.js)
  for (const [x, z] of B_BED.totems) totem(W, x, z, R);
  // red-leaf trees: bigger and taller than first drawn (Ethan; IMG_2372, IMG_2374)
  const RED = [color('#8e2f33'), color('#9c3a34'), color('#7a2a33')];
  // (set clear of B's wall, the AC shaft and the totems, so no leaves cut through them)
  youngTree(W, -52.0, -20.4, R, { h: 3.6, rx: 1.0, stake: false, y: 0, cols: RED }); addCircle(-52.0, -20.4, 0.15);
  youngTree(W, -51.8, -16.4, R, { h: 3.3, rx: 1.0, stake: false, y: 0, cols: RED }); addCircle(-51.8, -16.4, 0.15);
  bedFill(W, P, R, 110, (x, z) => {
    if (B_BED.totems.some(([a, b]) => Math.hypot(a - x, b - z) < 0.45)) return;
    const r = R();
    if (r < 0.3) shrub(W, x, z, R, { y: 0, s: 0.8 + R() * 0.5, cols: EUPHORBIA });
    else if (r < 0.66) grassTuft(W, x, z, R, { y: 0, h: 0.75, cols: FEATHER });
    else if (r < 0.84) poppies(W, x, z, R);
    else if (x < -52) flax(W, x, z, R, { y: 0, h: 1.2 });
    else shrub(W, x, z, R, { y: 0, s: 0.6, cols: G.leaf });
  });
}

// A black steel picket fence from (ax, az) to (bx, bz). gates: [distance from a, width, open]:
// heavier posts either side; an open gate leaves the gap walkable.
function steelFence(W, ax, az, bx, bz, gates = [], h = 2.0) {
  const ink = color('#26282b'), L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  const P = (d, y) => [ax + ux * d, y, az + uz * d];
  const inGate = (d) => gates.some(([g, w]) => Math.abs(d - g) < w / 2 + 0.02);
  let r0 = 0; for (const [g, w] of [...gates, [L + 1, 2]]) { const r1 = Math.min(L, g - w / 2); if (r1 > r0) for (const y of [h - 0.1, 0.14]) W.rod('flat', P(r0, y), P(r1, y), 0.04, ink); r0 = g + w / 2; }
  for (let d = 0.06; d < L; d += 0.12) if (!inGate(d)) W.rod('flat', P(d, 0.1), P(d, h), 0.014, ink);
  for (let d = 0; d <= L + 0.01; d += L / Math.max(1, Math.round(L / 2.4))) if (!inGate(d)) { const [x, , z] = P(d, 0); W.box('flat', x, h / 2 + 0.05, z, 0.08, h + 0.1, 0.08, ink); }
  let from = 0;
  for (const [d, w, open] of gates) {
    for (const g of [d - w / 2, d + w / 2]) { const [x, , z] = P(g, 0); W.box('flat', x, (h + 0.15) / 2, z, 0.11, h + 0.15, 0.11, ink); }
    // the gate itself: one leaf, or two that meet in the middle (interact.js swings them)
    const n = w > 2 ? 2 : 1, lw = w / n - 0.07;
    W.with(ax, 0, az, Math.atan2(-uz, ux), () => {
      for (let k = 0; k < n; k++) {
        const a = k ? d + 0.01 : d - w / 2 + 0.06, b = a + lw, free = k ? a + 0.07 : b - 0.07;
        leaf(W, a, b, h, k ? 1 : -1, (W) => {
          for (const y of [h - 0.1, 0.14]) W.rod('flat', [a, y, 0], [b, y, 0], 0.04, ink);
          for (const x of [a + 0.02, b - 0.02]) W.rod('flat', [x, 0.1, 0], [x, h, 0], 0.045, ink);
          for (let x = a + 0.12; x < b - 0.06; x += 0.12) W.rod('flat', [x, 0.1, 0], [x, h, 0], 0.014, ink);
          W.box('flat', free, 1.1, 0, 0.14, 0.22, 0.12, color('#3a3d41'));
        }, { gate: true, open: open ? 1 : 0 });
      }
    });
    { if (d - w / 2 > from) addSegment(...P(from, 0).filter((_, i) => i !== 1), ...P(d - w / 2, 0).filter((_, i) => i !== 1), 0.1, h); from = d + w / 2; }
  }
  addSegment(...P(from, 0).filter((_, i) => i !== 1), ...P(L, 0).filter((_, i) => i !== 1), 0.1, h);
}
// A rose bush: a leafy mound dotted with blooms.
function roseBush(W, x, z, R, bloom, y = 0) {
  shrub(W, x, z, R, { y, s: 1.0, cols: G.leaf });
  for (let k = 0; k < 9; k++) { const a = R() * Math.PI * 2, d = R() * 0.4, Y = y + 0.55 + R() * 0.35; seasonal(W, (W) => { if (!WINTER) rose(W, x + Math.cos(a) * d * 1.15, Y + 0.03, z + Math.sin(a) * d * 1.15, [Math.cos(a) * d, 0.5, Math.sin(a) * d], 0.055, bloom, k, 2); }); }
}
// One rose (IMG_2402, 2403): petals in rings, each a cupped sheet with a turned-back lip, open outside and furled in the
// heart; paler and a little pink toward the edges. to: the way it faces.
const PINK = color('#e9a58c'), CREAM = color('#f7ecc0');
function rose(W, x, y, z, to, s, col, seed, rings = 4) {
  const r = rng(seed * 977 + 13), n = new THREE.Vector3(...to).normalize(), u = new THREE.Vector3(0, 1, 0).cross(n); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize();
  const v = n.clone().cross(u), P = [], N = [], C = new THREE.Color(), open = 0.75 + r() * 0.45, base = [x, y, z];
  const at = (a, d, h) => base.map((q, i) => q + (u.getComponent(i) * Math.cos(a) + v.getComponent(i) * Math.sin(a)) * d + n.getComponent(i) * h);
  for (let k = 0; k < rings; k++) {
    const f = rings > 1 ? k / (rings - 1) : 1, m = 3 + Math.round(f * 2), spread = 0.28 + f * 0.95 * open, tall = 1.05 - f * 0.62 * open;    // 0 the heart … 1 outside
    for (let q = 0; q < m; q++) {
      const a = (q / m) * 6.283 + k * 0.9 + r() * 0.35, half = (Math.PI / m) * (1.25 - f * 0.1), S = [-1, -0.6, 0, 0.6, 1];
      // rows from the foot to the lip: how far out, how high, how wide
      const row = [[0.1, 0, 0.35], [spread * 0.62, tall * 0.55, 0.95], [spread * 0.95, tall * 0.95, 1], [spread * 1.1, tall * (1 - f * 0.12), 0.78]];
      const pt = row.map(([d, h, w], i) => S.map((t) => at(a + t * half * w, s * d * (1 - Math.abs(t) * 0.08), s * (h - (i > 1 ? Math.abs(t) ** 2 * (i - 1) * 0.13 : 0) + (r() - 0.5) * 0.04))));
      C.copy(col).lerp(CREAM, 0.08 + r() * 0.16).multiplyScalar(1.95);
      for (let i = 0; i < 3; i++) {
        P.length = N.length = 0;
        const o = at(a, 1, 0).map((c, w) => c - base[w]), nn = o.map((c, w) => c * (0.35 + f * 0.2) + n.getComponent(w) * 0.8), l = Math.hypot(...nn), nr = nn.map((c) => c / l);
        for (let j = 0; j < 4; j++) for (const w of [pt[i][j], pt[i][j + 1], pt[i + 1][j + 1], pt[i][j], pt[i + 1][j + 1], pt[i + 1][j]]) { P.push(w); N.push(nr); }
        const c = C.clone().multiplyScalar(0.86 + i * 0.1 - (1 - f) * 0.08); if (i === 2) c.lerp(PINK, 0.12 + r() * 0.3); W.tris('petal', P.slice(), N.slice(), null, c);
      }
    }
  }
}
// A leaf of a rose: oval, folded along its middle, glossy above.
function roseLeaf(W, p, dir, up, L, col) {
  const d = new THREE.Vector3(...dir).normalize(), n = new THREE.Vector3(...up).addScaledVector(d, -new THREE.Vector3(...up).dot(d)).normalize(), t = d.clone().cross(n);
  const q = (l, w, h) => p.map((c, i) => c + d.getComponent(i) * l * L + t.getComponent(i) * w * L + n.getComponent(i) * h * L), a = q(0, 0, 0), b = q(0.4, 0, -0.06), e = q(1, 0, -0.16), nn = n.toArray();
  for (const s of [-1, 1]) { const k = q(0.28, s * 0.27, 0.05), m = q(0.62, s * 0.25, 0.02), o = n.clone().addScaledVector(t, -s * 0.35).normalize().toArray(); W.tris('petal', [a, k, b, b, k, m, b, m, e], [nn, o, nn, nn, o, o, nn, o, nn], null, col); }
}
// A tree rose (a standard): a bare, knobbly stem staked upright, forking into thorny canes, a loose head of oval leaves,
// and roses held out on the canes' ends (IMG_2402).
function treeRose(W, x, z, R, bloom) {
  const top = [x + (R() - 0.5) * 0.08, 0.95, z + (R() - 0.5) * 0.08], r = rng(Math.round(Math.abs(x * 97 + z * 31))), cane = color('#8d7a5c'), young = color('#7f8a45');
  limb(W, [x, 0, z], top, 0.045, 0.04, G.bark, 9);
  W.rod('coat', [x + 0.09, 0, z + 0.02], [x + 0.07, 1.15, z + 0.02], 0.022, color('#5d7466'));
  for (let k = 0; k < 5; k++) { const a = k * 1.257 + r(); W.blob('bark', top[0] + Math.cos(a) * 0.04, 0.94 + r() * 0.05, top[2] + Math.sin(a) * 0.04, 0.045, 0.05, 0.045, cane, 1); }
  const greens = G.leaf.concat(G.dark);
  for (let k = 0; k < 16; k++) {
    const a = R() * Math.PI * 2, e = 0.15 + R() * 1.2, s = 0.045 + R() * 0.015, ce = Math.cos(e), se = Math.sin(e), len = (0.92 + r() * 0.25) * (1 - se * 0.18);
    const tip = [x + Math.cos(a) * ce * 0.68 * len, 1.28 + se * 0.62 * len, z + Math.sin(a) * ce * 0.68 * len], mid = [x + Math.cos(a) * ce * 0.27, 1.18 + se * 0.24, z + Math.sin(a) * ce * 0.27];
    tube(W, [top, mid, tip], (t) => 0.016 - 0.011 * t, k % 3 ? young : cane, { mat: 'petal', seg: 6, rings: 7 });
    seasonal(W, (W) => {
    if (WINTER) return;                                                 // bare in winter
    const r = rng(k * 131 + Math.round(Math.abs(x * 97 + z * 31)));
    for (let q = 0; q < 70; q++) {                                      // leaves up the cane, the outer ones largest, none right at the flower
      const t = 0.12 + (q / 70) * 0.86, b = q * 2.4 + a, o = 0.02 + r() * 0.11, p = mid.map((c, i) => c + (tip[i] - c) * t), dir = [Math.cos(b) + Math.cos(a) * 0.5, 0.25 - r() * 0.7, Math.sin(b) + Math.sin(a) * 0.5];
      p[0] += dir[0] * o; p[1] += dir[1] * o; p[2] += dir[2] * o;
      const c = greens[Math.floor(r() * greens.length)].clone().multiplyScalar(1.0 + r() * 0.5 + t * 0.35); if (r() < 0.06) c.lerp(color('#a9742f'), 0.6);
      roseLeaf(W, p, dir, [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.055 + r() * 0.045, c);
    }
    if (k % 4 === 3) { W.blob('petal', tip[0], tip[1] + 0.012, tip[2], 0.013, 0.022, 0.013, bloom, 1); return; }     // a bud
    rose(W, ...tip, [Math.cos(a) * ce, 0.45 + se * 0.6, Math.sin(a) * ce], s * 1.15, bloom, k + Math.round(Math.abs(x * 10)), 4);
    for (let q = 0; q < 5; q++) { const b = q * 1.257; W.tris('petal', [tip, [tip[0] + Math.cos(b) * s * 0.7, tip[1] - s * 0.2, tip[2] + Math.sin(b) * s * 0.7], [tip[0] + Math.cos(b + 0.7) * s * 0.3, tip[1] - s * 0.1, tip[2] + Math.sin(b + 0.7) * s * 0.3]], [[0, 1, 0], [0, 1, 0], [0, 1, 0]], null, young); }
    });
  }
  addCircle(x, z, 0.1);
}
const darker = (c) => c.clone().multiplyScalar(0.62);
// The beds on B's quad side south of the entry block's bed, and the benches by that bed (layout.js
// B_QUAD): crape myrtles set clear of the walls, then flax, feather grass, yellow daisies and small
// shrubs, kept off B's piers.
function bQuadBeds(W) {
  const R = rng(615);
  for (const bed of B_QUAD.beds) {
    const P = ensureCCW(bed.poly);
    for (const [x, z] of bed.trees) { crapeMyrtle(W, x, z, R, { h: 4.4, y: 0 }); addCircle(x, z, 0.2); }
    bedFill(W, P, R, 60, (x, z) => {
      if (x < -54.0 || bed.trees.some(([a, b]) => Math.hypot(a - x, b - z) < 0.6)) return;
      const r = R();
      if (r < 0.3) flax(W, x, z, R, { y: 0, h: 1.1 + R() * 0.5 });
      else if (r < 0.62) grassTuft(W, x, z, R, { y: 0, h: 0.75, cols: FEATHER });
      else if (r < 0.82) roseBush(W, x, z, R, color('#f2c21b'), 0);
      else shrub(W, x, z, R, { y: 0, s: 0.7, cols: G.leaf });
    });
  }
  for (const [x, z, rot] of B_QUAD.benches) bench(W, x, z, rot);
  umbrellaTable(W, ...B_QUAD.table, R);
}
