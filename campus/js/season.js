// The home page's island follows the real season (Ethan 2026-12-24). Read once at boot, from the date at
// Wilcox (so everyone sees the school's season), changing on the equinoxes and solstices:
//   spring  blossom on the pears and some of the meadow's trees, fresh greens, wildflowers, petals in the air
//   summer  the island as it was first drawn, with fireflies at night
//   autumn  the broad-leaved trees turn, dry grass, leaves blowing off the edge
//   winter  bare trees, snow on everything that faces up, snow falling
// Evergreens (the cedar, conifers, palms, hedges) keep their colour. ?season=winter previews one.
// Snow is the drawing's idea of winter, not a claim about Santa Clara. The ordinary 3D map (js/classic) has no seasons.
//
// Colours live here; nature.js, props.js, ground.js, island.js, life.js and toon.js (the snow) read them.

import * as THREE from 'three';

const NAMES = ['spring', 'summer', 'autumn', 'winter'];
export function seasonOf(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'numeric', day: 'numeric' })
    .formatToParts(date).map((q) => [q.type, +q.value]));
  const d = p.month * 100 + p.day;
  return d >= 1221 || d < 320 ? 'winter' : d < 621 ? 'spring' : d < 922 ? 'summer' : 'autumn';
}
const asked = new URLSearchParams(location.search).get('season');
export const SEASON = NAMES.includes(asked) ? asked : seasonOf();
export const WINTER = SEASON === 'winter';

const cs = (...hex) => hex.map((h) => new THREE.Color(h));
// (the leaf cards' painted texture is mid-grey and darkens whatever it tints: crowns are lifted to come out as named)
const lit = (k, list) => list.map((c) => c.multiplyScalar(k));
const TWIG = lit(1.9, cs('#a39488', '#94857a', '#b3a69b'));
// young: the small quad and street trees (ornamental pears) · shade: the big ones · meadow: the groves (null = as drawn)
// rim / lip / bushes: the island's grassy edge · air: what drifts in the wind · myrtle: crape myrtle [leaves, top]
export const S = {
  spring: {
    young: lit(1.9, cs('#f7e6ea', '#f3d3dc', '#fbf1f0', '#efc3d1')), shade: lit(1.9, cs('#86b84e', '#79ad49', '#94c25c')),
    meadow: lit(1.9, cs('#8abb50', '#f0b4c8', '#7bb04a', '#9cc862', '#f8dde4', '#86b84e', '#e99ab6')), myrtle: lit(1.9, cs('#86b84e', '#9cc862')),
    rim: cs('#86bd55', '#6ba344'), lip: '#8cc05c', bushes: cs('#79ad49', '#8fc058', '#6a9c40', '#efb3c6'),
    air: cs('#f6c6d5', '#fbe3e9', '#efa5bf'),
  },
  summer: {
    young: null, shade: null, meadow: null, myrtle: null,
    rim: cs('#7fae57', '#5f8f40'), lip: '#86b25c', bushes: cs('#6f9a45', '#5d8a3c', '#84ad55', '#4f7a35'),
    air: null,
  },
  autumn: {
    young: lit(1.7, cs('#d9912f', '#c65a2c', '#e0b03c', '#b9432b')), shade: lit(1.7, cs('#c8792b', '#b4562a', '#d39a35', '#a8482a')),
    meadow: lit(1.7, cs('#cf7f2c', '#b84a2a', '#dba83a', '#8c8f3e', '#c2602b', '#e0b545', '#9d3f2a')), myrtle: lit(1.7, cs('#c65a2c', '#d9852f')),
    rim: cs('#b9a052', '#99813c'), lip: '#b8a055', bushes: cs('#b06a2e', '#94863c', '#c08a35', '#8f4a2c'),
    air: cs('#d9822f', '#c4502c', '#e2b13e', '#a8482a'),
  },
  winter: {
    young: TWIG, shade: TWIG, meadow: TWIG, myrtle: TWIG,
    rim: cs('#f1f5fb', '#d9e3ef'), lip: '#e9eff7', bushes: cs('#e6edf5', '#cbd8e4', '#8fa58c', '#f2f6fb'),
    air: cs('#ffffff', '#eef4fc'),
  },
}[SEASON];

// A tree's colours this season. `cols` are the ones it was drawn with; a tree given its own colours keeps them if
// they're a purple or red leaf (they are red all year), otherwise it follows the season like the rest.
export function treeCols(cols, kind) {
  if (!S[kind]) return cols;
  const c = cols[0], red = c.r > c.g * 2.4 && c.b > c.g * 0.6;
  return red && !WINTER ? cols : S[kind];
}

// ── snow ──
// How much of a surface is white: `up` is its world normal's y. toon.js does the same in GLSL (SNOW_GLSL).
export const SNOW = new THREE.Color('#f1f5fc');
export const snowAt = (up, y) => (WINTER && y > -0.3 ? THREE.MathUtils.smoothstep(up, 0.3, 0.75) * 0.94 : 0);
export const SNOW_GLSL = !WINTER ? '' : `{
    float sn = smoothstep(0.3, 0.75, normalize(vPaintNrm).y + (pz - 0.5) * 0.5) * 0.94 * step(-0.3, vPaintPos.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SNOW.r.toFixed(3)}, ${SNOW.g.toFixed(3)}, ${SNOW.b.toFixed(3)}) * (1.0 + (pz - 0.5) * 0.12), sn);
  }`;

// ── the painted ground ──
const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
const noise = (x, y) => {   // soft patches, 0–1
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
};
// wildflowers in the meadow, before the campus is painted over it (g: the world canvas, px: its pixels per metre)
export function seasonMeadow(g, W, H, px) {
  if (SEASON !== 'spring') return;
  let s = 41; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const kinds = ['#f08a2c', '#f3c93a', '#a98bd6', '#f7f3ea', '#ee9db8'];
  for (let i = 0; i < 420; i++) {   // drifts of one kind each
    const x = r() * W, y = r() * H, R = (4 + r() * 12) * px;
    g.fillStyle = kinds[Math.floor(r() * kinds.length)];
    for (let k = 0; k < 34; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * R;
      g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, (0.25 + r() * 0.5) * px, 0, 6.283); g.fill();
    }
  }
}
// The finished canvas, recoloured pixel by pixel: what's grass turns with the season, mown turf less than meadow; in
// winter the paving gets a thin, patchy dusting. Water, courts and buildings' colours aren't grass, so they stay.
export function seasonGround(g, W, H, px) {
  if (SEASON === 'summer') return;
  const img = g.getImageData(0, 0, W, H), d = img.data;
  const [tr, tg, tb] = { spring: [140, 190, 84], autumn: [196, 164, 88], winter: [240, 244, 251] }[SEASON];
  const amount = { spring: 0.5, autumn: 0.8, winter: 0.95 }[SEASON];
  const cell = 7 * px;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const R = d[o], G = d[o + 1], B = d[o + 2];
    const n = noise(x / cell, y / cell) * 0.65 + noise(x / cell * 3.1 + 9, y / cell * 3.1) * 0.35;
    let k = 0;
    if (G - B > 38 && G - R > -8) {
      const turf = Math.min(1, Math.max(0, (G - R - 40) / 30));
      k = amount * (1 - turf * (WINTER ? 0.3 : 0.7)) * (0.72 + 0.5 * n);
    } else if (WINTER && !(B > R + 40)) k = THREE.MathUtils.smoothstep(n, 0.4, 0.6) * 0.85;   // (not the pool, nor the blue courts)
    if (k <= 0) continue;
    k = Math.min(1, k);
    const v = 0.93 + n * 0.12;
    d[o] = R + (tr * v - R) * k; d[o + 1] = G + (tg * v - G) * k; d[o + 2] = B + (tb * v - B) * k;
  }
  g.putImageData(img, 0, 0);
}
