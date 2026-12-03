// The study timer's faces, drawn on a canvas: a ring, a pixel hourglass, pixel trees, a candle and drinks.
// The hourglass and trees are original pixel drawings (Ethan's Study Clock app has the
// same ones). They move with the block:
// - hourglass: 48 grains drain at an even pace, one at a time (about one a minute in a
//   50-minute block); every grain takes the same 1.2 s to fall, so a shorter block just drops them more often. The caller turns it over
//   between blocks (see turnOver in timer.js).
// - tree (sixteen kinds, TREES): every leaf falls once over the block, swaying down onto a pile; at the end it's
//   bare. When the next block starts there's a short rain and the leaves grow back.

const hash = (a, b, c = 0) => {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16;
  return ((h >>> 0) % 10000) / 10000;
};
// When each grain or leaf falls. Every one takes the same `fall` seconds whatever the block's
// length; a shorter block only shortens the wait between them (in a very short one, several
// are in the air at once). The k-th leaves at (k + ½)·gap, so the last lands as the block ends.
function fallSchedule(e, total, n, fall) {
  const f = Math.min(fall, total * 0.5), gap = Math.max(0.0001, (total - f) / n);
  const left = Math.min(n, Math.max(0, Math.floor(e / gap + 0.5)));
  const landed = Math.min(left, Math.max(0, Math.floor((e - f) / gap + 0.5)));
  const flying = [];
  for (let k = landed; k < left; k++) flying.push([k, Math.max(0, Math.min(1, (e - (k + 0.5) * gap) / f))]);
  return { left, landed, flying };
}

const hex = (v) => '#' + v.toString(16).padStart(6, '0');

/** A grid painter: fits a w × h pixel drawing into the canvas, crisp. */
function grid(ctx, W, H, w, h) {
  const cell = Math.max(1, Math.floor(Math.min(W / w, H / h)));
  const ox = Math.round((W - cell * w) / 2), oy = Math.round((H - cell * h) / 2);
  return (x, y, color, a = 1) => {
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = color;
    ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    ctx.globalAlpha = 1;
  };
}

// ── the ring ─────────────────────────────────────────────────────────────────────

/** Just the arc that empties as the block runs down; no track. */
export function drawRing(ctx, W, H, { fraction, color }) {
  const d = Math.min(W, H), line = Math.max(2.5, d * 0.022);
  ctx.lineWidth = line;
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.beginPath();
  // from 12 o'clock, anticlockwise by the share left, so the gap opens clockwise
  ctx.arc(W / 2, H / 2, d / 2 - line, -Math.PI / 2, -Math.PI / 2 - fraction * Math.PI * 2, true);
  if (fraction > 0.001) ctx.stroke();
}

// ── the hourglass (16 × 28) ──────────────────────────────────────────────────────

const HG = (() => {
  const edge = { 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 2, 10: 3, 11: 4, 12: 5, 13: 6 };
  const left = (y) => edge[y] ?? (y >= 14 && y <= 24 ? edge[27 - y] : null);
  const frame = [], glass = [];
  const wood = { d: '#2B160D', D: '#5B2F1C', W: '#7B4A2B', L: '#9E6A3C', H: '#C9803F' };
  const board = 'DWWWLLHHHHLLWWWD', band = 'dDDDDDDDDDDDDDDd';
  for (const [row, pat] of [[0, board], [1, band], [2, board], [25, board], [26, band], [27, board]]) {
    [...pat].forEach((ch, x) => frame.push([x, row, wood[ch]]));
  }
  for (let y = 3; y <= 24; y++) {
    const l = left(y), r = 15 - l;
    const tone = y === 3 || y === 24 ? '#5B636C' : l === 1 ? '#A8B3BC' : '#BCC7CF';
    frame.push([l, y, tone], [r, y, tone]);
    for (let x = l + 1; x < r; x++) glass.push([x, y]);
  }
  const mid = (x) => Math.abs(x - 7.5);
  const key = ([x, y]) => 24 - y + 0.6 * mid(x);
  const pile = glass.filter(([, y]) => y >= 15).sort((a, b) => key(a) - key(b) || mid(a[0]) - mid(b[0])).slice(0, 48);
  const height = ([x, y]) => 12 - y + 0.35 * (6 - mid(x));
  const upper = glass.filter(([, y]) => y <= 12).sort((a, b) => height(a) - height(b) || a[0] - b[0]).slice(0, 48);
  const top = upper.sort((a, b) => height(b) - height(a) || a[0] - b[0]);
  // after turning over, the k-th lowest grain against the cap falls to the k-th lowest place on the slopes,
  // so grains drop straight down without crossing
  const byLow = (list, flip) => list.map((c, k) => [k, flip ? 15 - c[0] : c[0], flip ? 27 - c[1] : c[1]])
    .sort((a, b) => b[2] - a[2] || a[1] - b[1]).map(([k]) => k);
  const from = byLow(pile, true), to = byLow(top, false);
  const settle = from.map((k, i) => [k, to[i]]);
  return { frame, glass, pile, top, settle, neck: [[7, 13], [8, 13]], shine: [[3, 5], [3, 6], [3, 7]] };
})();

const SAND = ['#FFD18A', '#FFB87F', '#FA9E6E'];
const sand = (x, y) => { const h = (x * 7 + y * 13 + x * y) % 7; return SAND[h < 3 ? 0 : h < 6 ? 1 : 2]; };

/** `settle`: 0…1 while the sand, just turned over against the top cap, slides down onto the slopes. */
export function drawHourglass(ctx, W, H, { elapsed, total, done, turning, glass = '#ffffff', settle = 1 }) {
  const px = grid(ctx, W, H, 16, 28);
  for (const [x, y] of HG.glass) px(x, y, glass, 0.07);
  const n = HG.pile.length;
  // each grain keeps its colour all the way: grain k drains from top[k] and lands on pile[k]
  const colour = (k) => sand(HG.pile[k][0], HG.pile[k][1]);
  if (!turning && !done && settle < 1) {
    const q = Math.max(0, settle), e = q * q * (3 - 2 * q);
    for (const [x, y] of HG.shine) { px(x, y, '#ffffff', 0.13 * q); px(15 - x, 27 - y, '#ffffff', 0.13 * (1 - q)); }
    for (const [k, j] of HG.settle) {
      const [px0, py0] = HG.pile[k], [tx, ty] = HG.top[j], fx = 15 - px0, fy = 27 - py0;
      px(Math.round(fx + (tx - fx) * e), Math.round(fy + (ty - fy) * q * q), colour(q < 0.5 ? k : j));
    }
    for (const [x, y, c] of HG.frame) px(x, y, c);
    return;
  }
  for (const [x, y] of HG.shine) px(x, y, '#ffffff', 0.13);
  // each grain takes 1.2 s to fall, whatever the block's length
  let fallen = n, inBottom = n, grains = [];
  if (!turning && !done) {
    const s = fallSchedule(elapsed, total, n, 1.2);
    fallen = s.left; inBottom = s.landed; grains = s.flying;
  }
  for (let k = Math.min(fallen, n); k < n; k++) px(HG.top[k][0], HG.top[k][1], colour(k));
  for (let k = 0; k < Math.min(inBottom, n); k++) px(HG.pile[k][0], HG.pile[k][1], colour(k));
  if (fallen < n) for (const [x, y] of HG.neck) px(x, y, colour(Math.min(fallen, n - 1)));
  for (const [k, p] of grains) {
    const [tx, ty] = HG.pile[k], y = 14 + Math.floor((ty - 14) * Math.min(1, p));
    px(tx < 8 ? 7 : 8, Math.min(y, ty), colour(k));
  }
  for (const [x, y, c] of HG.frame) px(x, y, c);
}

// ── the trees (32 × 36) ──────────────────────────────────────────────────────────

export const TREES = [['maple', 'Maple'], ['cherry', 'Cherry blossom'], ['birch', 'Birch'], ['oak', 'Oak'], ['pine', 'Pine'],
  ['willow', 'Willow'], ['ginkgo', 'Ginkgo'], ['jacaranda', 'Jacaranda'], ['apple', 'Apple'], ['redwood', 'Redwood'],
  ['jmaple', 'Japanese maple'], ['banyan', 'Banyan'], ['palm', 'Palm'], ['baobab', 'Baobab'], ['acacia', 'Acacia'], ['olive', 'Olive']];
const treeCache = {};

function treeShape(kind) {
  if (treeCache[kind]) return treeCache[kind];
  const wood = new Map();
  const put = (x, y, c) => wood.set(x + ',' + y, [x, y, c]);
  const column = (x, y0, y1, c) => { for (let y = y0; y <= y1; y++) put(x, y, c); };
  const line = ([x0, y0], [x1, y1], c) => {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      put(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  const clumps = (list, squash = 1) => (x, y) => list.some(([cx, cy, r]) => Math.hypot(x - cx, (y - cy) * squash) < r - hash(x, y, 1) * 1.6);
  let inCrown, tones, holes = 0.05, base = [14, 17], sway = 1.6, fallTime = 3, fruit = null, fruitRate = 0.07;

  if (kind === 'cherry') {
    const bark = '#3F2B28', lit = '#5A3F3A';
    column(15, 20, 33, lit); column(16, 20, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 25], [9, 21], bark); line([9, 21], [4, 18], bark); line([9, 21], [8, 16], bark);
    line([16, 24], [22, 21], bark); line([22, 21], [27, 18], bark); line([22, 21], [23, 16], bark);
    line([15, 21], [13, 13], bark); line([16, 20], [19, 12], bark); line([13, 13], [11, 9], bark); line([19, 12], [21, 8], bark);
    inCrown = clumps([[16, 11, 7], [9, 14, 6], [23, 14, 6], [4, 15, 3.6], [28, 15, 3.6], [11, 8, 5.2], [21, 8, 5.2], [16, 5, 4.8]]);
    tones = [0xC2557E, 0xDB7398, 0xEE95B4, 0xF8B8CF, 0xFFDDE9]; holes = 0.09; sway = 2.6; fallTime = 3.8;
  } else if (kind === 'birch') {
    const white = '#EAE6DC', shade = '#CBC6BB', mark = '#2A2A2A', twig = '#B5B0A6';
    for (let y = 12; y <= 33; y++) { put(15, y, hash(15, y, 6) < 0.22 ? mark : white); put(16, y, hash(16, y, 6) < 0.18 ? mark : shade); }
    column(14, 32, 33, shade); column(17, 32, 33, shade);
    line([16, 22], [20, 17], twig); line([15, 24], [11, 19], twig); line([15, 18], [13, 12], twig);
    line([16, 17], [18, 11], twig); line([16, 13], [16, 5], twig);
    inCrown = clumps([[16, 12, 6.4], [12, 15, 4.8], [20, 15, 4.8], [16, 6, 5.2], [12, 9, 4.6], [20, 9, 4.6], [16, 18, 4.2]]);
    tones = [0x3F6B22, 0x578A2C, 0x75A83A, 0x9CC653, 0xC8E07A];
  } else if (kind === 'oak') {
    const bark = '#4A3322', lit = '#6B4A30';
    for (let x = 14; x <= 17; x++) column(x, 18, 33, x < 16 ? lit : bark);
    for (let x = 12; x <= 19; x++) column(x, 31, 33, bark);
    column(13, 29, 30, bark); column(18, 29, 30, bark);
    line([14, 23], [8, 17], bark); line([14, 24], [8, 18], bark); line([8, 17], [4, 14], bark);
    line([17, 22], [23, 17], bark); line([17, 23], [23, 18], bark); line([23, 17], [27, 14], bark);
    line([15, 19], [11, 10], bark); line([16, 19], [20, 10], bark); line([15, 18], [15, 6], bark);
    inCrown = clumps([[16, 11, 9.5], [7, 14, 6.6], [25, 14, 6.6], [10, 6, 6.4], [22, 6, 6.4], [16, 4, 6], [4, 10, 4], [28, 10, 4]]);
    tones = [0x24461A, 0x2F5C22, 0x40762D, 0x5A923C, 0x7FB052]; base = [12, 19];
  } else if (kind === 'pine') {
    const bark = '#4A2E1E', lit = '#6A4430';
    column(15, 2, 33, lit); column(16, 2, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 21], [9, 23], bark); line([16, 21], [22, 23], bark); line([15, 15], [10, 17], bark);
    line([16, 15], [21, 17], bark); line([15, 9], [12, 11], bark); line([16, 9], [19, 11], bark);
    const tiers = [[0, 9, 4.5], [4, 15, 7.5], [9, 21, 10.5], [14, 27, 13]];
    inCrown = (x, y) => tiers.some(([a, b, w]) => y >= a && y <= b && Math.abs(x - 15.5) < w * (y - a) / (b - a) + 0.6 - hash(x, y, 1));
    tones = [0x163D25, 0x1F5232, 0x2A673F, 0x3A7F50, 0x56A06A]; holes = 0.04;
  } else if (kind === 'willow') {
    // a low dome with long curtains of thin leaves hanging almost to the ground
    const bark = '#4A3A28', lit = '#6B5538';
    column(15, 16, 33, lit); column(16, 16, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 18], [9, 9], bark); line([16, 18], [22, 9], bark); line([15, 16], [14, 6], bark);
    line([16, 16], [18, 6], bark); line([9, 9], [6, 8], bark); line([22, 9], [25, 8], bark);
    inCrown = (x, y) => {
      const dx = x - 15.5, dy = y - 9;
      if ((dx * dx) / 156.25 + (dy * dy) / 56.25 < 1 - hash(x, y, 1) * 0.25) return true;
      if (!(y > 8 && Math.abs(dx) < 13.5 && (Math.abs(dx) > 3.5 || y < 15) && hash(x, 0, 10) < 0.72)) return false;
      return y <= 21 + hash(x, 0, 11) * 7 - Math.abs(dx) * 0.15;
    };
    tones = [0x4C7323, 0x648F2E, 0x80AA3C, 0xA0C553, 0xC4DC7A]; holes = 0.06; sway = 1.2; fallTime = 3.4;
  } else if (kind === 'ginkgo') {
    // an upright, uneven crown of golden fan leaves
    const bark = '#5A4632', lit = '#7A6146';
    column(15, 15, 33, lit); column(16, 15, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 24], [10, 17], bark); line([16, 22], [22, 15], bark); line([15, 19], [11, 11], bark);
    line([16, 18], [20, 9], bark); line([15, 16], [15, 4], bark);
    inCrown = clumps([[16, 11, 7.5], [10, 17, 5], [22, 15, 5], [11, 10, 5.2], [21, 8, 5], [15, 4, 4.6], [16, 17, 5]]);
    tones = [0xC4850C, 0xDDA118, 0xEEBC2B, 0xF8D452, 0xFFE88A]; sway = 2; fallTime = 3.4;
  } else if (kind === 'jacaranda') {
    // a wide, flat umbrella of purple flowers on a forked trunk
    const bark = '#47362D', lit = '#634C3F';
    column(15, 19, 33, lit); column(16, 19, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 23], [8, 15], bark); line([8, 15], [4, 13], bark); line([16, 22], [23, 15], bark);
    line([23, 15], [27, 13], bark); line([15, 19], [12, 9], bark); line([16, 19], [20, 9], bark);
    inCrown = clumps([[16, 10, 6.5], [9, 12, 5.5], [23, 12, 5.5], [4, 13, 3.8], [28, 13, 3.8], [12, 7, 5], [20, 7, 5], [16, 6, 4.5]], 1.35);
    tones = [0x55389A, 0x6E4FB4, 0x8B6CCB, 0xAA8EDD, 0xCBB5EE]; holes = 0.08; sway = 2.4; fallTime = 3.6;
  } else if (kind === 'apple') {
    // a round, compact crown with red apples in it (they fall too)
    const bark = '#4E3524', lit = '#6E4C34';
    column(15, 21, 33, lit); column(16, 21, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 24], [10, 18], bark); line([16, 23], [22, 17], bark); line([15, 21], [13, 12], bark); line([16, 21], [19, 11], bark);
    inCrown = clumps([[16, 13, 8.6], [9, 15, 6], [23, 15, 6], [11, 9, 6], [21, 9, 6], [16, 7, 5.6]]);
    tones = [0x2C5A1E, 0x3A7027, 0x4E8832, 0x69A140, 0x8FBD5A]; fruit = [0xC8302A, 0xE8493A];
  } else if (kind === 'redwood') {
    // very tall and narrow: a red-brown trunk and dark sprays in layers
    const dark = '#5E2616', bark = '#7F3720', lit = '#A04B2C';
    column(15, 4, 33, lit); column(16, 4, 33, bark);
    column(14, 25, 33, lit); column(17, 25, 33, dark); column(13, 31, 33, dark); column(18, 31, 33, dark);
    for (let y = 8; y <= 22; y += 4) {
      const w = 3 + Math.floor((y - 8) / 3);
      line([15, y], [15 - w, y + 1], bark); line([16, y], [16 + w, y + 1], bark);
    }
    inCrown = (x, y) => y >= 1 && y <= 25 && Math.abs(x - 15.5) < 1.5 + (y - 1) * 0.27 + Math.sin(y * 1.3) * 1.3 - hash(x, y, 1) * 1.2;
    tones = [0x16381F, 0x1E4A2A, 0x2A5F36, 0x3A7546, 0x558E5C]; base = [13, 18]; sway = 1.2; fallTime = 3.2;
  } else if (kind === 'jmaple') {
    // a low, layered crown of deep red on a curving trunk
    const bark = '#3E2A22', lit = '#5C4034';
    column(15, 22, 33, lit); column(16, 22, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 24], [8, 17], bark); line([16, 23], [24, 16], bark); line([15, 22], [12, 12], bark);
    line([16, 22], [20, 11], bark); line([8, 17], [4, 17], bark); line([24, 16], [28, 16], bark);
    inCrown = clumps([[16, 11, 8], [8, 15, 6], [24, 14, 6], [11, 8, 5], [21, 8, 5], [4, 17, 3.5], [28, 16, 3.5]], 1.4);
    tones = [0x7E1420, 0xA51E2A, 0xC92E35, 0xE24A45, 0xF27A62]; holes = 0.08; sway = 1.8;
  } else if (kind === 'banyan') {
    // a huge flat crown on a thick trunk, with roots hanging down from the branches
    const bark = '#4F3B28', lit = '#6E5438', root = '#7A6246';
    for (let x = 13; x <= 18; x++) column(x, 20, 33, x < 16 ? lit : bark);
    column(12, 30, 33, bark); column(19, 30, 33, bark);
    line([14, 22], [6, 15], bark); line([17, 22], [25, 15], bark); line([15, 20], [11, 8], bark); line([16, 20], [21, 8], bark);
    for (const [x, top] of [[6, 16], [8, 17], [10, 18], [21, 18], [23, 17], [25, 16]]) column(x, top, hash(x, 0, 13) < 0.5 ? 33 : 28, root);
    inCrown = clumps([[16, 10, 8], [7, 12, 6.5], [25, 12, 6.5], [3, 13, 4], [29, 13, 4], [11, 6, 5.5], [21, 6, 5.5]], 1.3);
    tones = [0x1F4A1C, 0x2B6125, 0x3B7A30, 0x55963F, 0x7BB25A]; base = [12, 19];
  } else if (kind === 'palm') {
    // a leaning, ringed trunk with long fronds and coconuts at the top
    const ring = '#8A6A45', lit = '#A8875C';
    for (let y = 9; y <= 33; y++) {
      const x = 14 + Math.round(((33 - y) / 24) ** 2 * 5);
      put(x, y, y % 2 === 0 ? ring : lit); put(x + 1, y, y % 2 === 0 ? lit : ring);
    }
    for (const [x, y] of [[18, 10], [20, 10], [19, 11]]) put(x, y, '#6B4A2A');
    const fronds = new Set();
    for (const [deg, len] of [[-160, 11], [-125, 10], [-80, 7], [-40, 10], [-10, 12], [15, 11], [165, 12], [190, 11]]) {
      const a = deg * Math.PI / 180;
      for (let i = 0; i <= len * 2; i++) {
        const t = i / 2, x = Math.round(19.5 + Math.cos(a) * t), y = Math.round(8 + Math.sin(a) * t + 0.045 * t * t);
        fronds.add(x + ',' + y);
        if (i % 2 === 0 && t > 2) fronds.add(x + ',' + (y + 1));
      }
    }
    inCrown = (x, y) => fronds.has(x + ',' + y);
    tones = [0x2E6B2A, 0x3D8533, 0x52A03F, 0x6FBA4F, 0x96D06A]; holes = 0; sway = 1.4;
  } else if (kind === 'baobab') {
    // a huge bottle-shaped trunk with a small crown of branches at the top
    const bark = '#8C6F5A', lit = '#AC8F78', dark = '#6E5444';
    for (let y = 13; y <= 33; y++) {
      const half = 3 + (y - 13) / 20 * 2.2;
      for (let x = Math.round(15.5 - half); x <= Math.round(15.5 + half); x++) put(x, y, x < 14.5 ? lit : x > 17 ? dark : bark);
    }
    line([13, 13], [8, 8], bark); line([8, 8], [5, 9], bark); line([13, 13], [10, 5], bark);
    line([18, 13], [23, 8], bark); line([23, 8], [26, 9], bark); line([18, 13], [21, 5], bark); line([15, 13], [15, 3], bark);
    inCrown = clumps([[8, 7, 3.5], [10, 4, 3], [23, 7, 3.5], [21, 4, 3], [15, 3, 3.2], [5, 9, 2.6], [26, 9, 2.6]]);
    tones = [0x3D5A1E, 0x4F7027, 0x678A33, 0x83A444, 0xA6BF62]; holes = 0.1; base = [10, 21];
  } else if (kind === 'acacia') {
    // the savanna's flat umbrella on a thin, forked trunk
    const bark = '#4A3626', lit = '#6A5038';
    column(15, 18, 33, lit); column(16, 18, 33, bark); column(14, 31, 33, bark); column(17, 31, 33, bark);
    line([15, 19], [9, 10], bark); line([16, 19], [23, 10], bark); line([15, 21], [12, 11], bark); line([16, 20], [19, 10], bark);
    inCrown = (x, y) => ((x - 16) ** 2) / 210.25 + ((y - 8) ** 2) / 14.44 < 1 - hash(x, y, 1) * 0.3;
    tones = [0x4F6B23, 0x66832C, 0x7F9C38, 0x9DB44C, 0xBFCC6E]; sway = 1.4;
  } else if (kind === 'olive') {
    // a gnarled, twisting trunk under a soft, silvery crown with dark olives
    const bark = '#5A4C3C', lit = '#7E6E5A';
    for (let x = 14; x <= 17; x++) for (let y = 24; y <= 33; y++) if (hash(x, y, 14) > 0.15 || y > 30) put(x, y, x < 16 ? lit : bark);
    line([14, 26], [12, 20], lit); line([12, 20], [14, 15], lit); line([17, 25], [19, 19], bark); line([19, 19], [17, 14], bark);
    line([14, 15], [10, 11], bark); line([17, 14], [22, 10], bark); line([15, 18], [16, 8], bark);
    inCrown = clumps([[16, 11, 7.5], [10, 13, 5.5], [22, 13, 5.5], [12, 7, 5], [20, 7, 5]]);
    tones = [0x4E5E3C, 0x66764F, 0x7F9066, 0x9CAB84, 0xBFCBA8]; holes = 0.12; fruit = [0x2E2A3A, 0x45395A]; fruitRate = 0.04;
  } else {                                                    // maple
    const bark = '#4E2C1B', lit = '#6E4129';
    column(15, 18, 33, lit); column(16, 18, 33, bark); column(14, 30, 33, bark); column(17, 30, 33, bark);
    line([15, 24], [10, 18], bark); line([10, 18], [7, 15], bark); line([10, 18], [9, 13], bark);
    line([16, 23], [21, 17], bark); line([21, 17], [25, 14], bark); line([21, 17], [22, 12], bark);
    line([15, 19], [12, 11], bark); line([16, 18], [19, 10], bark); line([15, 18], [16, 7], bark);
    line([12, 11], [10, 8], bark); line([19, 10], [21, 7], bark);
    inCrown = clumps([[16, 12, 9.2], [9, 15, 6.2], [23, 15, 6.4], [11, 8, 6.2], [21, 8, 6.3], [16, 5.5, 5.8], [6, 12, 4], [26, 11, 4]]);
    tones = [0xB8401A, 0xD9541E, 0xEE7426, 0xF6942F, 0xFFB547];
  }

  const ground = [];
  for (let x = 5; x <= 26; x++) ground.push([x, 34, hash(x, 34) < 0.5 ? '#D8A066' : '#CF9558']);
  for (let x = 7; x <= 24; x++) ground.push([x, 35, '#A8713F']);

  const leaves = [];
  for (let y = 0; y < 29; y++) {
    for (let x = 0; x < 32; x++) {
      if (!inCrown(x, y) || hash(x, y, 2) <= holes) continue;
      const shade = 2 + (hash(x, y, 3) - 0.5) * 2.2 - (x - 16) / 16 * 0.9 - (y - 11) / 12;
      let tone = tones[Math.max(0, Math.min(4, Math.round(shade)))];
      if (fruit && hash(x, y, 11) < fruitRate) tone = fruit[hash(x, y, 12) < 0.5 ? 0 : 1];
      leaves.push({ x, y, c: hex(tone), k: hash(x, y, 4), d: Math.hypot(x - 15.5, y - 14) });
    }
  }
  leaves.sort((a, b) => a.k - b.k);                         // a scattered order, so the crown thins evenly
  const far = Math.max(...leaves.map((l) => l.d));
  leaves.forEach((l) => { l.grow = Math.min(1, (l.d / far) * 0.85 + hash(l.x, l.y, 5) * 0.15); });

  const inBase = (x) => x >= base[0] && x <= base[1];
  const slots = [];
  for (let x = 7; x <= 24; x++) if (!(['oak', 'redwood', 'banyan', 'baobab'].includes(kind) && inBase(x))) slots.push([x, 33]);
  for (let x = 10; x <= 21; x++) if (!inBase(x)) slots.push([x, 32]);
  for (let x = 12; x <= 19; x++) if (!inBase(x)) slots.push([x, 31]);
  slots.sort((a, b) => b[1] - a[1] || Math.abs(a[0] - 15.5) - Math.abs(b[0] - 15.5));

  return (treeCache[kind] = { wood: [...wood.values()], ground, leaves, slots, sway, fallTime });
}

/** `renewal`: seconds since the block started if within the rain and regrowth, else Infinity. */
export function drawTree(ctx, W, H, { kind, elapsed, total, done, renewal = Infinity, gen = 0 }) {
  const t = treeShape(kind);
  const px = grid(ctx, W, H, 32, 36);
  const at = (x, y, c, a) => px(Math.round(x), Math.round(y), c, a);
  for (const [x, y, c] of t.ground) px(x, y, c);
  for (const [x, y, c] of t.wood) px(x, y, c);
  const n = t.leaves.length;

  if (renewal < TREE_RENEWAL) {
    // rain; the fallen leaves wash away; the crown grows back from the middle out
    const s = renewal, washed = Math.max(0, Math.min(1, (s - 0.3) / 1));
    t.slots.forEach(([x, y], i) => { if (i < n) px(x, y, t.leaves[i].c, 1 - washed); });
    for (const l of t.leaves) px(l.x, l.y, l.c, Math.max(0, Math.min(1, (s - (1.1 + l.grow * 1.6)) / 0.3)));
    if (s < 1.7) {
      const fade = s < 1.3 ? 1 : Math.max(0, 1 - (s - 1.3) / 0.4);
      for (let i = 0; i < 30; i++) {
        const x = Math.floor(hash(i, gen, 7) * 30) + 1;
        const y = ((s * (22 + hash(i, gen, 8) * 8) + hash(i, gen, 9) * 40) % 40) - 4;
        if (y < 34) { at(x, y, '#ADD6FF', 0.75 * fade); at(x, y - 1, '#ADD6FF', 0.4 * fade); }
      }
    }
    return;
  }

  // the leaves drift down at the same pace whatever the block's length; a short block just
  // sends them more often (several at once if it's very short)
  let landed = n, left = n, falling = [];
  if (!done) ({ landed, left, flying: falling } = fallSchedule(elapsed, total, n, t.fallTime));
  for (let i = 0; i < Math.min(landed, t.slots.length); i++) px(t.slots[i][0], t.slots[i][1], t.leaves[i].c);
  for (const l of t.leaves.slice(Math.min(left, n))) px(l.x, l.y, l.c);
  for (const [i, p] of falling) {
    const l = t.leaves[i];
    const [tx, ty] = i < t.slots.length ? t.slots[i] : [l.x, 33];
    const e = p * p * (3 - 2 * p);
    at(l.x + (tx - l.x) * e + Math.sin(p * Math.PI * 3) * t.sway, l.y + (ty - l.y) * e, l.c);
  }
}
export const TREE_RENEWAL = 3.2;

// ── the candle (23 × 36) ─────────────────────────────────────────────────────────
// A cream candle in a brass dish. Over the block it burns down from tall to a stub, a
// flame flickering on top. Every so often a drip of wax runs down its side at a steady
// pace (a shorter block just sends them more often) and the melted wax pools in the dish.
// When the next block starts, the flame gutters out in a curl of smoke, the wax in the
// dish flows back up into a tall candle, and a spark lights the wick again.
export const CANDLE_RENEWAL = 3.4;
const CD = { x0: 8, x1: 14, mid: 11, base: 31, full: 22, stub: 3, drips: 14, speed: 2.2 };
const WAX = ['#FFF6E2', '#FFF6E2', '#F7E7C6', '#F7E7C6', '#F0DDB8', '#E6D0A6', '#CDB287'];   // x0 … x1, lit from the left
const smooth = (v) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };

function candleDish(px) {
  for (let x = 3; x <= 19; x++) px(x, 32, x <= 6 ? '#F0C470' : x >= 18 ? '#B57A30' : '#D9A24A');
  for (let x = 4; x <= 18; x++) px(x, 33, x === 4 || x === 18 ? '#8A5A22' : x <= 7 ? '#C98C3A' : '#B57A30');
  for (let x = 6; x <= 16; x++) px(x, 34, '#8A5A22');
  for (let x = 8; x <= 14; x++) px(x, 35, '#5E3C17');
}

/** The flame: `size` 0…1 grows it from the wick; `t` (seconds) makes it flicker. */
function candleFlame(px, top, size, t) {
  if (size <= 0) return;
  const tick = Math.floor(t * 9), tall = 5 + (hash(tick, 3, 21) < 0.3 ? 1 : hash(tick, 4, 21) < 0.2 ? -1 : 0);
  const lean = hash(tick, 5, 21) < 0.22 ? -1 : hash(tick, 6, 21) < 0.22 ? 1 : 0;
  const rows = Math.max(1, Math.round(tall * size)), m = CD.mid, y0 = top - 2;
  // a soft glow round it
  const gy = top - 4;
  for (let y = gy - 8; y <= gy + 8; y++) for (let x = m - 8; x <= m + 8; x++) {
    const d = Math.hypot(x - m, (y - gy) * 0.9);
    if (d < 8) px(x, y, '#FFB860', 0.16 * size * (1 - d / 8) ** 1.6);
  }
  const shape = [
    [[-1, '#FFB347'], [0, '#8DB8FF'], [1, '#FFB347']],
    [[-1, '#FFD34E'], [0, '#FFF6C8'], [1, '#FFD34E']],
    [[-1, '#FFB347'], [0, '#FFF6C8'], [1, '#FFB347']],
    [[0, '#FFD34E']], [[0, '#FF9A2E']], [[0, '#FF8A2A', 0.6]],
  ];
  for (let r = 0; r < Math.min(rows, shape.length); r++) {
    const dx = r >= 3 ? lean : 0;
    for (const [o, c, a = 1] of shape[r]) px(m + o + dx, y0 - r, c, a);
  }
}

/** `renewal`: seconds since the block started if within the relight, else Infinity; `t`: a clock for the flicker. */
export function drawCandle(ctx, W, H, { elapsed, total, done, renewal = Infinity, t = 0 }) {
  const px = grid(ctx, W, H, 23, 36);
  const { x0, x1, mid, base, full, stub } = CD;
  const heightAt = (frac) => Math.round(full - (full - stub) * Math.max(0, Math.min(1, frac)));
  const body = (h) => {
    const top = base - h + 1;
    for (let y = top; y <= base; y++) for (let x = x0; x <= x1; x++) px(x, y, WAX[x - x0]);
    for (let x = x0 + 1; x < x1; x++) px(x, top, x === x0 + 1 ? '#FFF1D2' : '#FFE6B0');   // the melted pool on top
    return top;
  };
  const pool = (frac) => {
    const w = Math.round(frac * 6);
    for (let k = 1; k <= w; k++) { px(x0 - k, base, k === w ? '#E6D0A6' : '#F4E2BE'); px(x1 + k, base, k === w ? '#D8BF92' : '#EAD6AE'); }
    if (frac > 0.45) { px(x0 - 1, base - 1, '#F4E2BE'); px(x1 + 1, base - 1, '#EAD6AE'); }
  };

  const glowBehind = (top, size) => candleFlame((x, y, c, a) => { if (c === '#FFB860') px(x, y, c, a); }, top, size, t);
  const flameOnly = (top, size) => candleFlame((x, y, c, a) => { if (c !== '#FFB860') px(x, y, c, a); }, top, size, t);

  if (renewal < CANDLE_RENEWAL) {
    const s = renewal;
    const g = smooth((s - 1.0) / 1.4);                     // the wax flows back up into a tall candle
    const h = Math.round(stub + (full - stub) * g);
    const top = base - h + 1;
    const lit = s < 0.6 ? 1 - s / 0.6 : s > 2.6 ? Math.min(1, (s - 2.6) / 0.6) : 0;
    glowBehind(top, lit);
    candleDish(px);
    pool(1 - g);
    body(h);
    px(mid, top - 1, '#2A2018');
    // smoke curling up from the wick as it goes out
    for (let i = 0; i < 7; i++) {
      const p = (s - 0.45 - i * 0.13) / 1.3;
      if (p > 0 && p < 1) px(mid + Math.round(Math.sin(p * 5 + i * 0.7) * 1.6), top - 2 - Math.round(p * 13), '#BDB8B2', 0.6 * (1 - p));
    }
    if (s > 2.45 && s < 2.8) {                             // the spark
      const a = 1 - (s - 2.45) / 0.35;
      for (const [dx, dy, c] of [[0, -3, '#FFFFFF'], [0, -2, '#FFE58A'], [-1, -3, '#FFE58A'], [1, -3, '#FFE58A'], [0, -4, '#FFE58A'],
                                 [-2, -5, '#FFB347'], [2, -5, '#FFB347']]) px(mid + dx, top + dy, c, a);
    }
    flameOnly(top, lit);
    return;
  }

  const frac = done ? 1 : Math.max(0, Math.min(1, elapsed / total));
  const h = heightAt(frac), top = base - h + 1;
  if (!done) glowBehind(top, 1);
  candleDish(px);
  pool(frac);
  body(h);
  px(mid, top - 1, '#2A2018');

  // drips: each starts at the top when its turn comes and runs down at the same speed in any block
  const n = CD.drips, gap = total / n;
  for (let k = 0; k < n; k++) {
    const s0 = (k + 0.5) * gap, e = done ? Infinity : elapsed;
    if (e < s0) break;
    const y0 = base - heightAt(s0 / total) + 2;
    const L = 3 + Math.floor(hash(k, 1, 22) * 8), len = Math.min(L, Math.floor((e - s0) * CD.speed) + 1);
    const side = hash(k, 2, 22);
    const x = side < 0.35 ? x0 - 1 : side < 0.7 ? x1 + 1 : x0 + 1 + Math.floor(hash(k, 3, 22) * 5);
    const front = x >= x0 && x <= x1;
    for (let i = 0; i < len; i++) {
      const y = Math.min(base, y0 + i);
      if (y <= top) continue;                              // melted away with the top
      const tip = i === len - 1;
      if (front) { px(x, y, tip ? '#FFFFFF' : '#FFFBF0'); px(x + 1, y, tip ? '#D9C399' : '#E6D0A6'); }
      else px(x, y, tip ? '#D6BC8C' : '#F1E0BC');
    }
  }
  if (!done) flameOnly(top, 1);
}

// ── the drinks (24 × 36) ─────────────────────────────────────────────────────────
// Boba milk tea, lemonade in a mason jar, an iced matcha latte, iced coffee, strawberry
// milk, hot cocoa, cherry lemonade, a sunset mocktail, pink lemonade, a pumpkin spice latte, and three hot
// teas (green, black and oolong) that steep from clear water to their colour when they're made. Over the block the
// drink goes down as if sipped through the straw (the boba's pearls go last). When the
// next block starts it's made again, like at a bar but with no hands: the straw comes
// out, the ingredients go in one by one (pearls drop, syrup runs down the sides, the tea
// pours), and the straw goes back in.
export const DRINKS = [['boba', 'Boba tea'], ['lemonade', 'Lemonade'], ['matcha', 'Matcha latte'],
  ['coffee', 'Iced coffee'], ['strawberry', 'Strawberry milk'], ['cocoa', 'Hot cocoa'], ['cherry', 'Cherry lemonade'],
  ['sunset', 'Sunset mocktail'], ['pink', 'Pink lemonade'], ['pumpkin', 'Pumpkin spice latte'],
  ['greentea', 'Green tea'], ['blacktea', 'Black tea'], ['oolong', 'Oolong']];
export const DRINK_RENEWAL = 4.6;
const drinkCache = {};
const mixHex = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

function drinkShape(kind) {
  if (drinkCache[kind]) return drinkCache[kind];
  const cells = [];          // the drink: { x, y, c, cat }
  const walls = [];          // the glass, drawn over the drink: [x, y, colour, alpha]
  const objects = [];        // things in it that float and sink: { cells: [[dx, dy, c]], y, rest, half, drop: [from, to] }
  let span, surface, straw = [], phases, pourX = 12, lastCat = null, steam = false, fizz = false;

  const strawLine = ([x0, y0], [x1, y1], colour) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
      straw.push([x, y, colour(i, 0)], [x + 1, y, colour(i, 1)]);
    }
  };
  const disc = (r, rim, ring, inner, centre) => {
    const out = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r + 0.3) continue;
      out.push([dx, dy, d > r - 0.7 ? rim : d > r - 1.5 ? ring : d < 0.8 ? centre : inner]);
    }
    return out;
  };
  const cube = (light, mid, edge) => [[-1, -1, light], [0, -1, light], [1, -1, mid], [-1, 0, light], [0, 0, mid], [1, 0, edge], [-1, 1, mid], [0, 1, edge], [1, 1, edge]];

  const berry = (light, mid, dark) => [[0, -1, mid], [-1, 0, mid], [0, 0, light], [1, 0, dark], [0, 1, dark], [-1, -1, light], [1, -1, mid], [-1, 1, mid], [1, 1, dark]];
  const ball = (light, mid, edge) => [[0, -1, light], [-1, 0, light], [0, 0, light], [1, 0, mid], [0, 1, mid], [-1, -1, mid], [1, -1, mid], [-1, 1, mid], [1, 1, edge]];
  const TEAS = {
    greentea: { tea: ['#E8EFAE', '#D4DE7A', '#B9C65A', '#C6D26A'], pale: '#F4F6E4', leaf: ['#7DBE4E', '#5E9E3A', '#3F7A28'] },
    blacktea: { tea: ['#D2683A', '#B5471E', '#8E3415', '#A23E19'], pale: '#F3E7DC', leaf: ['#5A3A24', '#3A2618', '#2A1A10'] },
    oolong: { tea: ['#F0C070', '#E0A040', '#C07F25', '#D3923A'], pale: '#F7EEDC', leaf: ['#8C8640', '#6E6A2E', '#4E4A20'] },
  };
  if (TEAS[kind]) {
    // hot tea in a glass teacup on a saucer: leaves drop in, the water pours clear, then it steeps
    const T = TEAS[kind], left = (y) => (y >= 31 ? 7 : y >= 28 ? 6 : 5);
    span = [14, 31]; surface = 15; steam = true;
    for (let y = 14; y <= 31; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#E6E2DC', 0.9], [r, y, '#CBC5BD', 0.9]);
      if (y < surface) continue;
      for (let x = l + 1; x < r; x++) cells.push({ x, y, cat: 'tea', c: x === l + 1 ? T.tea[0] : x === r - 1 ? T.tea[2] : y >= 27 ? T.tea[3] : T.tea[1] });
    }
    for (let x = 7; x <= 16; x++) walls.push([x, 32, '#CBC5BD', 1]);
    for (const [x, y] of [[19, 17], [20, 18], [20, 19], [20, 20], [19, 21]]) walls.push([x, y, '#D8D2CA', 0.9]);
    for (let x = 3; x <= 20; x++) walls.push([x, 33, x <= 5 ? '#F4F0EA' : '#E8E2DA', 1]);
    for (let x = 5; x <= 18; x++) walls.push([x, 34, '#CFC6BB', 1]);
    const leaf = [[-1, 0, T.leaf[1]], [0, 0, T.leaf[0]], [1, 0, T.leaf[1]], [0, 1, T.leaf[2]], [1, -1, T.leaf[2]]];
    for (const [x, y, rest, a] of [[8, 19, 30, 0.5], [14, 22, 30, 0.65], [11, 25, 29, 0.8], [16, 28, 30, 0.95], [9, 29, 30, 1.1]]) {
      objects.push({ cells: leaf, y, rest, half: 1, x, drop: [a, a + 0.45] });
    }
    phases = [{ cat: 'tea', mode: 'fill', from: 1.5, to: 2.7, colour: T.pale, steep: [2.7, 4.3], pale: T.pale }];
  } else if (kind === 'cherry') {
    // a mason jar of lemon water with cherries, under a lid with mint sticking out
    const left = (y) => (y === 14 || y === 33 ? 6 : y === 15 || y === 32 ? 5 : 4);
    span = [14, 33]; surface = 15;
    for (let y = 12; y <= 13; y++) for (let x = 6; x <= 17; x++) walls.push([x, y, x === 6 ? '#A6E6EC' : x === 17 ? '#6CC6D1' : '#8AD3DA', 0.95]);
    for (let y = 14; y <= 33; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#9EDDE3', 0.95], [r, y, '#7CC7CF', 0.95]);
      if (y < surface) continue;
      for (let x = l + 1; x < r; x++) cells.push({ x, y, cat: 'water', c: x === l + 1 ? '#F6FBE6' : x === r - 1 ? '#D8EBB0' : y >= 28 ? '#DFF0BA' : '#E9F5C9' });
    }
    for (let x = 6; x <= 17; x++) walls.push([x, 34, '#7CC7CF', 1]);
    const ice = cube('#E6F7F9', '#BFE6EC', '#A8D9E0');
    const cherry = [...berry('#FF6B7A', '#D7263D', '#9E1B2C'), [0, -2, '#4E9A2B'], [1, -3, '#4E9A2B']];
    objects.push(
      { cells: ice, y: 20, rest: 31, half: 1, x: 8, drop: [0.5, 1.0] },
      { cells: ice, y: 24, rest: 31, half: 1, x: 15, drop: [0.65, 1.15] },
      { cells: cherry, y: 23, rest: 31, half: 1, x: 10, drop: [1.0, 1.5] },
      { cells: cherry, y: 30, rest: 31, half: 1, x: 7, drop: [1.1, 1.6] },
      { cells: disc(3, '#F2D200', '#FFF06A', '#FBF59A', '#FFFDE0'), y: 27, rest: 29, half: 3, x: 13, drop: [1.25, 1.8] });
    // the lid, with mint leaves and a cherry on a stem: it comes off first and goes back on last
    for (let x = 5; x <= 18; x++) { straw.push([x, 11, x === 5 ? '#4FB3BF' : '#6CC6D1'], [x, 10, x <= 7 ? '#C4F0F4' : '#A6E6EC']); }
    straw.push([11, 9, '#D2F4F7'], [12, 9, '#B9EEF2']);
    for (const [ox, oy, flip] of [[6, 1, 1], [13, 2, -1]]) for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 5; dx++) {
      const w = dy < 4 ? dy + 1 : 8 - dy;
      if (dx >= w) continue;
      const x = flip > 0 ? ox + dx + Math.floor(dy / 2) : ox + 4 - dx - Math.floor(dy / 2) + 2;
      straw.push([x, oy + dy, dx === 0 ? '#4E9A2B' : (dx + dy) % 3 ? '#7CC94A' : '#9AD65A']);
    }
    for (let y = 9; y <= 17; y++) straw.push([18 + (y > 12 ? 1 : 0), y, '#4E9A2B']);
    for (const [dx, dy, c] of berry('#FF6B7A', '#D7263D', '#9E1B2C')) straw.push([19 + dx, 19 + dy, c]);
    phases = [{ cat: 'water', mode: 'fill', from: 1.9, to: 3.7, colour: '#E9F5C9' }];
  } else if (kind === 'sunset') {
    // a coupe of orange juice over grenadine, a lemon wheel and a strawberry on the rim
    const l = (y) => 2 + Math.floor((y - 9) * 9 / 12);
    span = [10, 20]; surface = 11;
    for (let x = 2; x <= 21; x++) walls.push([x, 9, '#EFE3DC', 0.95]);
    for (let y = 10; y <= 21; y++) {
      walls.push([l(y), y, '#E3D3CB', 0.95], [23 - l(y), y, '#CDBDB3', 0.95]);
      if (y < surface || y > 20) continue;
      for (let x = l(y) + 1; x < 23 - l(y); x++) {
        const f = (y - 11) / 9, h = hash(x, y, 81);
        const c = h < 0.06 ? '#FFFFFF' : f < 0.25 ? '#FFE66B' : f < 0.5 ? '#FFC24B' : f < 0.62 ? '#FF9B45' : f < 0.8 ? '#FF6B4E' : '#F0485E';
        cells.push({ x, y, cat: f < 0.55 ? 'juice' : 'grenadine', c });
      }
    }
    for (let y = 22; y <= 31; y++) walls.push([11, y, '#EFE3DC', 1], [12, y, '#D3C3B9', 1]);
    for (let x = 7; x <= 16; x++) walls.push([x, 32, '#E3D3CB', 1]);
    for (let x = 5; x <= 18; x++) walls.push([x, 33, '#C9B5AA', 1]);
    const strawberry = [...berry('#FF6B6B', '#E53A3A', '#B32424'), [-1, -2, '#3FA34D'], [0, -2, '#5CBF5F'], [1, -2, '#3FA34D'], [0, -3, '#3FA34D']];
    objects.push(
      { cells: disc(3, '#E0B800', '#FFE36B', '#FFF0A0', '#FFFBD9'), y: 9, rest: 9, half: 0, x: 19, drop: [3.3, 3.8] },
      { cells: strawberry, y: 7, rest: 7, half: 0, x: 15, drop: [3.45, 3.95] });
    strawLine([17, 9], [20, 0], (i) => (Math.floor(i / 2) % 2 ? '#FFFFFF' : '#E53A3A'));
    phases = [{ cat: 'grenadine', mode: 'fill', from: 0.6, to: 1.6, colour: '#F0485E' },
              { cat: 'juice', mode: 'fill', from: 1.7, to: 3.2, colour: '#FFC24B' }];
    pourX = 11;
  } else if (kind === 'pink') {
    // a tall glass of fizzy pink lemonade: raspberries, ice balls, a grapefruit slice on the rim
    const left = (y) => 4 + Math.floor((y - 10) / 12);
    span = [10, 33]; surface = 11; fizz = true;
    for (let x = 3; x <= 20; x++) walls.push([x, 9, '#F4F4F4', 0.95]);
    for (let y = 10; y <= 33; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#E6E6E6', 0.95], [r, y, '#CFCFCF', 0.95]);
      if (y < surface) continue;
      for (let x = l + 1; x < r; x++) {
        const f = (y - 11) / 22, h = hash(x, y, 91);
        const c = x === l + 1 ? (f < 0.5 ? '#FDE3CC' : '#F8C2D4') : f < 0.25 ? '#F9D2B0' : f < 0.45 ? (h < 0.5 ? '#F8C9B2' : '#F7C1B5') : f < 0.7 ? '#F4B0BE' : h < 0.4 ? '#EE8FB0' : '#F09BB8';
        cells.push({ x, y, cat: f < 0.55 ? 'peach' : 'pink', c });
      }
    }
    for (let x = 5; x <= 18; x++) walls.push([x, 34, '#CFCFCF', 1]);
    const rasp = berry('#F07AA0', '#D9467A', '#B8325E'), lychee = ball('#FFFFFF', '#FBEDE6', '#F1DCD2');
    objects.push(
      { cells: rasp, y: 16, rest: 31, half: 1, x: 8, drop: [0.5, 1.0] },
      { cells: rasp, y: 19, rest: 31, half: 1, x: 15, drop: [0.6, 1.1] },
      { cells: rasp, y: 26, rest: 31, half: 1, x: 14, drop: [0.7, 1.2] },
      { cells: lychee, y: 20, rest: 31, half: 1, x: 11, drop: [0.85, 1.35] },
      { cells: lychee, y: 26, rest: 31, half: 1, x: 8, drop: [1.0, 1.5] });
    const slice = [];
    for (let dy = -4; dy <= 0; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= 4.3) slice.push([dx, dy, d > 3.4 ? '#F08A6E' : d > 2.6 ? '#FFE1D6' : (dx + 8) % 3 ? '#FBB4A2' : '#FFD3C6']);
    }
    objects.push({ cells: slice, y: 9, rest: 9, half: 0, x: 18, drop: [3.4, 3.9] });
    strawLine([7, 22], [5, 0], (i) => (Math.floor(i / 2) % 2 ? '#FFFFFF' : '#F06A8A'));
    phases = [{ cat: 'pink', mode: 'fill', from: 1.6, to: 2.6, colour: '#EE8FB0' },
              { cat: 'peach', mode: 'fill', from: 2.7, to: 3.8, colour: '#F9D2B0' }];
  } else if (kind === 'pumpkin') {
    // a glass mug: pumpkin sauce, espresso and milk under whipped cream with cinnamon, and steam
    span = [9, 32]; surface = 9; steam = true; pourX = 11;
    for (let y = 12; y <= 32; y++) walls.push([5, y, '#E2D8CF', 0.9], [17, y, '#CBBFB4', 0.9]);
    for (let x = 5; x <= 17; x++) walls.push([x, 33, '#CBBFB4', 1]);
    for (const [x, y] of [[18, 15], [19, 15], [20, 16], [20, 17], [20, 18], [20, 19], [19, 20], [18, 20]]) walls.push([x, y, '#D5CABF', 0.9]);
    for (let y = 14; y <= 32; y++) for (let x = 6; x <= 16; x++) {
      const h = hash(x, y, 101);
      if (y >= 29) cells.push({ x, y, cat: 'sauce', c: x === 6 ? '#E89A45' : h < 0.4 ? '#C46E1F' : '#D9822B' });
      else if (y >= 20) cells.push({ x, y, cat: 'espresso', c: x === 6 ? '#A8714A' : x === 16 ? '#6E4022' : h < 0.35 ? '#7E4E2B' : '#8B5A33' });
      else cells.push({ x, y, cat: 'milk', c: x === 6 ? '#F2DDBF' : x === 16 ? '#CFA97C' : h < 0.3 ? '#D9B58A' : '#E6C9A3' });
    }
    for (const [y, a, b] of [[13, 6, 16], [12, 6, 16], [11, 7, 15], [10, 8, 14], [9, 10, 12]]) for (let x = a; x <= b; x++) {
      const h = hash(x, y, 102);
      cells.push({ x, y, cat: 'cream', air: y < 12, c: h < 0.22 ? '#B5652A' : x >= b - 1 ? '#EBDCC6' : '#FFF8EE' });
    }
    phases = [{ cat: 'sauce', mode: 'fill', from: 0.5, to: 1.1, colour: '#D9822B' },
              { cat: 'espresso', mode: 'fill', from: 1.2, to: 2.2, colour: '#7E4E2B' },
              { cat: 'milk', mode: 'fill', from: 2.3, to: 3.0, colour: '#E6C9A3' },
              { cat: 'cream', mode: 'drop', from: 3.1, to: 3.9 }];
  } else if (kind === 'coffee') {
    // a tumbler of iced coffee with cream swirled in from the top
    span = [13, 33]; surface = 14;
    for (let y = 13; y <= 33; y++) {
      walls.push([5, y, '#D3D9DA', 0.9], [18, y, '#B9C2C3', 0.9]);
      if (y < surface) continue;
      for (let x = 6; x <= 17; x++) {
        const h = hash(x, y, 51), wisp = hash(x, 0, 52) < 0.35 && y <= 24 && h < (25 - y) / 9;
        if (h < (20 - y) / 6 || wisp) cells.push({ x, y, cat: 'cream', c: h < 0.15 ? '#E3CDB0' : '#F2E6D3' });
        else cells.push({ x, y, cat: 'coffee', c: x === 6 ? '#6A4326' : x === 17 ? '#2C190F' : h < 0.3 ? '#4A2C1A' : '#3A2214' });
      }
    }
    for (let x = 5; x <= 18; x++) walls.push([x, 34, '#C3CBCC', 1], [x, 35, '#A9B3B4', 1]);
    const ice = cube('#EFE6DA', '#D3C2AE', '#B8A48D');
    objects.push(
      { cells: ice, y: 16, rest: 31, half: 1, x: 8, drop: [0.5, 1.0] },
      { cells: ice, y: 15, rest: 31, half: 1, x: 14, drop: [0.65, 1.15] },
      { cells: ice, y: 19, rest: 28, half: 1, x: 11, drop: [0.8, 1.3] });
    strawLine([13, 26], [17, 3], (i, k) => (k ? '#4A4A4A' : '#2A2A2A'));
    phases = [{ cat: 'coffee', mode: 'fill', from: 1.3, to: 2.8, colour: '#4A2C1A' },
              { cat: 'cream', mode: 'drizzle', from: 2.9, to: 3.8 }];
  } else if (kind === 'strawberry') {
    // a round-bottomed glass: strawberry purée at the bottom, pink milk over it
    const left = (y) => (y === 33 ? 7 : y === 32 ? 6 : 5);
    span = [12, 33]; surface = 13;
    for (let y = 12; y <= 33; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#E4D6DA', 0.9], [r, y, '#CDBCC1', 0.9]);
      if (y < surface) continue;
      for (let x = l + 1; x < r; x++) {
        const h = hash(x, y, 61);
        if (y >= 29 || (y >= 27 && h < (y - 26) / 3)) cells.push({ x, y, cat: 'berry', c: h < 0.12 ? '#FFE08A' : h < 0.5 ? '#D8344A' : '#E85A6B' });
        else cells.push({ x, y, cat: 'milk', c: x === l + 1 ? '#FFF0F3' : x === r - 1 ? '#EBB3BF' : y < 19 ? '#FBE0E5' : '#F7C9D2' });
      }
    }
    for (let x = 7; x <= 16; x++) walls.push([x, 34, '#CDBCC1', 1]);
    const slice = disc(2, '#E0435A', '#F27C8C', '#FFC9D2', '#FFEFF2');
    objects.push(
      { cells: slice, y: 17, rest: 27, half: 2, x: 9, drop: [0.5, 1.0] },
      { cells: slice, y: 21, rest: 27, half: 2, x: 15, drop: [0.65, 1.15] },
      { cells: slice, y: 24, rest: 27, half: 2, x: 11, drop: [0.8, 1.3] });
    strawLine([13, 24], [18, 2], (i) => (Math.floor(i / 2) % 2 ? '#FFFFFF' : '#F06A8A'));
    phases = [{ cat: 'berry', mode: 'fill', from: 1.4, to: 2.2, colour: '#D8344A' },
              { cat: 'milk', mode: 'fill', from: 2.3, to: 3.8, colour: '#FBE0E5' }];
  } else if (kind === 'cocoa') {
    // a glass mug of hot cocoa under whipped cream, marshmallows and steam
    span = [9, 32]; surface = 9; steam = true;
    for (let y = 12; y <= 32; y++) walls.push([5, y, '#E2D8CF', 0.9], [17, y, '#CBBFB4', 0.9]);
    for (let x = 5; x <= 17; x++) walls.push([x, 33, '#CBBFB4', 1]);
    for (const [x, y] of [[18, 15], [19, 15], [20, 16], [20, 17], [20, 18], [20, 19], [19, 20], [18, 20]]) walls.push([x, y, '#D5CABF', 0.9]);
    for (let y = 14; y <= 32; y++) for (let x = 6; x <= 16; x++) {
      cells.push({ x, y, cat: 'cocoa', c: x === 6 ? '#8E5A38' : x === 16 ? '#5A2F1A' : y === 14 ? '#8A5636' : hash(x, y, 71) < 0.3 ? '#6B3A22' : '#7A4429' });
    }
    for (const [y, a, b] of [[13, 6, 16], [12, 6, 16], [11, 7, 15], [10, 8, 14], [9, 10, 12]]) for (let x = a; x <= b; x++) {
      const h = hash(x, y, 72);
      cells.push({ x, y, cat: 'cream', air: y < 12, k: hash(x, y, 73), c: h < 0.15 ? '#8A5A3A' : x >= b - 1 ? '#EFE7DA' : '#FFFDF7' });
    }
    const mallow = [[0, 0, '#FFFFFF'], [1, 0, '#F6E3E8'], [0, 1, '#F6E3E8'], [1, 1, '#E9CFD6']];
    objects.push({ cells: mallow, y: 9, rest: 31, half: 1, x: 7, drop: [3.6, 4.0], melts: true },
                 { cells: mallow, y: 10, rest: 31, half: 1, x: 14, drop: [3.75, 4.15], melts: true });
    phases = [{ cat: 'cocoa', mode: 'fill', from: 0.6, to: 2.5, colour: '#7A4429' },
              { cat: 'cream', mode: 'drop', from: 2.6, to: 3.5 }];
    pourX = 11;
  } else if (kind === 'lemonade') {
    // a mason jar
    const left = (y) => (y === 14 || y === 33 ? 6 : y === 15 || y === 32 ? 5 : 4);
    span = [14, 33]; surface = 15;
    for (let y = 9; y <= 13; y++) for (let x = 6; x <= 17; x++) {
      walls.push([x, y, x === 6 || x === 17 ? '#CDB59E' : y % 2 ? '#DFCBB6' : '#F3E9DC', 1]);
    }
    for (let y = 14; y <= 33; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#E3CDBB', 1], [r, y, '#D6BCA6', 1]);
      for (let x = l + 1; x < r; x++) {
        if (y < surface) continue;
        const c = x === l + 1 ? '#FBEFA8' : x === r - 1 ? '#EDCB55' : y === surface ? '#FFF3B5' : y >= 29 ? '#EFD35E' : '#F6DE6E';
        cells.push({ x, y, c, cat: 'juice' });
      }
    }
    for (let x = 6; x <= 17; x++) walls.push([x, 34, '#D8BFA9', 1]);
    const leaf = [[0, 0, '#2F8540'], [1, 0, '#3FA34D'], [2, 0, '#5CBF5F'], [0, 1, '#3FA34D'], [1, 1, '#2F8540'], [2, 1, '#3FA34D'], [3, 1, '#5CBF5F'], [1, 2, '#3FA34D'], [2, 2, '#2F8540'], [1, -1, '#5CBF5F']];
    const ice = cube('#FFFDF0', '#FFF7CF', '#F3E39A');
    objects.push(
      { cells: ice, y: 29, rest: 31, half: 1, x: 7, drop: [0.5, 1.0] },
      { cells: ice, y: 30, rest: 31, half: 1, x: 16, drop: [0.65, 1.15] },
      { cells: ice, y: 27, rest: 31, half: 1, x: 12, drop: [0.8, 1.3] },
      { cells: disc(3, '#F2C200', '#FFE36B', '#FFF0A0', '#FFFBD9'), y: 23, rest: 29, half: 3, x: 8, drop: [1.1, 1.6] },
      { cells: disc(3, '#3D9A35', '#7FC266', '#D9EDB2', '#BFE08F'), y: 20, rest: 29, half: 3, x: 15, drop: [1.25, 1.75] },
      { cells: leaf, y: 17, rest: 31, half: 1, x: 6, drop: [1.4, 1.9] },
      { cells: leaf, y: 25, rest: 31, half: 1, x: 12, drop: [1.5, 2.0] });
    strawLine([11, 18], [4, 0], (i) => (Math.floor(i / 2) % 2 ? '#FFF3C4' : '#F7C21B'));
    phases = [{ cat: 'juice', mode: 'fill', from: 2.0, to: 3.8, colour: '#F6DE6E' }];
  } else if (kind === 'matcha') {
    // a tall straight glass: milk below, matcha poured over it
    span = [10, 33]; surface = 11;
    for (let y = 10; y <= 33; y++) {
      walls.push([6, y, '#C9D6D6', 0.9], [17, y, '#AFC0C0', 0.9]);
      for (let x = 7; x <= 16; x++) {
        if (y < surface) continue;
        const h = hash(x, y, 41);
        const matcha = y <= 19 || (y <= 23 && h > (y - 19) / 5);
        if (matcha) cells.push({ x, y, cat: 'matcha', c: x === 7 ? '#A9CC6E' : x === 16 ? '#76A042' : y === surface ? '#B6D47E' : h < 0.3 ? '#8AB352' : '#93BB57' });
        else cells.push({ x, y, cat: 'milk', c: x === 7 ? '#FFFFFA' : x === 16 ? '#E6E1D2' : h < 0.25 && y < 26 ? '#DCE6C4' : '#F5F2E8' });
      }
    }
    for (let x = 6; x <= 17; x++) walls.push([x, 34, '#B7C6C6', 1], [x, 35, '#9FB0B0', 1]);
    const ice = cube('#FFFFFF', '#E8F3EA', '#CFE0D2');
    objects.push(
      { cells: ice, y: 13, rest: 31, half: 1, x: 9, drop: [0.5, 1.0] },
      { cells: ice, y: 12, rest: 31, half: 1, x: 13, drop: [0.65, 1.15] },
      { cells: ice, y: 16, rest: 28, half: 1, x: 11, drop: [0.8, 1.3] });
    strawLine([12, 22], [16, 2], (i, k) => (k ? '#DADAD2' : '#F2F2EE'));
    phases = [{ cat: 'milk', mode: 'fill', from: 1.3, to: 2.5, colour: '#F5F2E8' },
              { cat: 'matcha', mode: 'fill', from: 2.6, to: 3.8, colour: '#93BB57' }];
    pourX = 11;
  } else {
    // boba milk tea: a clear cup with a pale rim; pearls, tiger stripes of brown sugar, milk tea
    const left = (y) => 4 + Math.floor((y - 12) / 9);
    span = [12, 33]; surface = 13;
    for (let x = 3; x <= 20; x++) walls.push([x, 11, x === 3 || x === 20 ? '#86B9B6' : '#A8D3D0', 1]);
    const flame = (x) => 28 - (2 + Math.floor(hash(x, 0, 31) * (x % 2 ? 10 : 6)));
    const spots = new Set(['8,15', '9,15', '8,16', '9,16', '15,19', '16,19', '15,20', '16,20', '9,22', '10,22', '13,24', '14,24', '17,23', '17,24']);
    for (let y = 12; y <= 33; y++) {
      const l = left(y), r = 23 - l;
      walls.push([l, y, '#BFE0DE', 0.85], [r, y, '#A3CBC8', 0.85]);
      for (let x = l + 1; x < r; x++) {
        if (y < surface) continue;
        if (y >= 29 || (y === 28 && hash(x, y, 32) < 0.6)) {
          const h = hash(x, y, 33);
          cells.push({ x, y, cat: 'pearl', c: h < 0.2 ? '#6B3E28' : h < 0.6 ? '#43261A' : '#2B1810', k: hash(x, y, 34) });
        } else if (y >= flame(x)) {
          const up = (y - flame(x)) / Math.max(1, 28 - flame(x));
          cells.push({ x, y, cat: 'syrup', c: up < 0.3 ? '#F0A040' : up < 0.7 ? '#DC7A22' : '#B5561A' });
        } else {
          const c = spots.has(x + ',' + y) ? '#3A2116' : x <= l + 2 ? '#FAF3E6' : x === r - 1 ? '#E2CFB2' : y === surface ? '#FFF8EC' : '#F1E3CC';
          cells.push({ x, y, cat: 'tea', c });
        }
      }
    }
    for (let x = left(33); x <= 23 - left(33); x++) walls.push([x, 34, '#A3CBC8', 1]);
    strawLine([13, 27], [18, 3], (i, k) => (i === 0 ? '#6E4522' : k ? '#A8743F' : '#8A5A2E'));
    phases = [{ cat: 'pearl', mode: 'drop', from: 0.5, to: 1.7 },
              { cat: 'syrup', mode: 'drizzle', from: 1.7, to: 2.5 },
              { cat: 'tea', mode: 'fill', from: 2.5, to: 3.9, colour: '#F1E3CC' }];
    lastCat = 'pearl';
  }
  // each layer's top and bottom, for pouring and drizzling
  const extent = {};
  for (const c of cells) {
    const e = (extent[c.cat] ??= { top: 99, bottom: 0 });
    e.top = Math.min(e.top, c.y); e.bottom = Math.max(e.bottom, c.y);
  }
  const colTop = {};
  for (const c of cells) colTop[c.cat + c.x] = Math.min(colTop[c.cat + c.x] ?? 99, c.y);
  for (const c of cells) c.k ??= hash(c.x, c.y, 34);
  return (drinkCache[kind] = { cells, walls, objects, straw, phases, extent, colTop, span, surface, pourX, lastCat, steam, fizz });
}

/** `renewal`: seconds since the block started if it's being made again, else Infinity. */
export function drawDrink(ctx, W, H, { kind, elapsed, total, done, renewal = Infinity, glass = '#ffffff', t = 0 }) {
  const d = drinkShape(kind);
  const px = grid(ctx, W, H, 24, 36);
  const [top, bottom] = d.span;
  const remake = renewal < DRINK_RENEWAL, s = renewal;

  // how full it is: the surface's row (bottom + 1 = empty), and how many of the last layer are left
  const frac = done ? 1 : Math.max(0, Math.min(1, elapsed / total));
  const drainTo = d.lastCat ? d.extent[d.lastCat].top : bottom + 1;
  const sip = d.lastCat ? Math.min(1, frac / 0.82) : frac;
  const level = sip >= 1 ? bottom + 1 : Math.round(d.surface + (drainTo - d.surface) * sip);
  const lastGone = d.lastCat ? Math.max(0, (frac - 0.82) / 0.18) : 0;

  // the empty glass
  for (const c of d.cells) if (!c.air) px(c.x, c.y, glass, 0.07);
  for (let y = top; y < d.surface; y++) for (const c of d.cells) if (c.y === d.surface) px(c.x, y, glass, 0.07);

  let surfaceNow = level;
  if (remake) {
    surfaceNow = bottom + 1;
    for (const ph of d.phases) {
      const e = d.extent[ph.cat], p = (s - ph.from) / (ph.to - ph.from);
      for (const c of d.cells) {
        if (c.cat !== ph.cat || s < ph.from) continue;
        if (ph.mode === 'fill') {
          const fy = Math.round(e.bottom + 1 - (e.bottom + 1 - e.top) * smooth(p));
          // tea: clear water first, then its colour comes through as it steeps
          const col = ph.steep ? mixHex(ph.pale, c.c, smooth((s - ph.steep[0]) / (ph.steep[1] - ph.steep[0]))) : c.c;
          if (c.y >= fy) px(c.x, c.y, col);
        } else if (ph.mode === 'drop') {
          // bottom first, each falling in from above the glass
          const t0 = ph.from + (e.bottom - c.y) / Math.max(1, e.bottom - e.top) * (ph.to - ph.from) * 0.65 + c.k * 0.12;
          const q = Math.min(1, Math.max(0, (s - t0) / 0.35));
          if (s >= t0) px(c.x, Math.round(-2 + (c.y + 2) * q * q), c.c);
        } else {
          // syrup runs down the sides from the top of each stripe
          const t0 = ph.from + hash(c.x, 0, 35) * (ph.to - ph.from) * 0.3;
          const start = d.colTop[c.cat + c.x] ?? e.top, len = e.bottom - start + 1;
          if ((s - t0) / ((ph.to - ph.from) * 0.7) * len >= c.y - start) px(c.x, c.y, c.c);
        }
      }
      if (ph.mode === 'fill' && p > 0 && p < 1) {
        const fy = Math.round(e.bottom + 1 - (e.bottom + 1 - e.top) * smooth(p));
        for (let y = 0; y < fy; y++) px(d.pourX, y, ph.colour, 0.95);            // the pour
        surfaceNow = Math.min(surfaceNow, fy);
      } else if (p >= 1) surfaceNow = Math.min(surfaceNow, e.top);
    }
  } else {
    const order = d.lastCat ? d.cells.filter((c) => c.cat === d.lastCat).sort((a, b) => a.k - b.k) : [];
    const gone = new Set(order.slice(0, Math.round(order.length * lastGone)));
    for (const c of d.cells) {
      if (c.cat === d.lastCat) { if (!gone.has(c)) px(c.x, c.y, c.c); }
      else if (c.y >= level) px(c.x, c.y, c.c);
    }
  }

  // things in the drink float at the surface or rest on the bottom
  for (const o of d.objects) {
    if (o.melts && !remake && level > bottom - 8) continue;     // marshmallows melt into the last of it
    let y = Math.min(o.rest, Math.max(o.y, surfaceNow + o.half));
    if (remake) {
      if (s < o.drop[0]) continue;
      const q = Math.min(1, (s - o.drop[0]) / (o.drop[1] - o.drop[0]));
      y = Math.min(y, Math.round(-4 + (y + 4) * q * q));
    }
    for (const [dx, dy, c] of o.cells) px(o.x + dx, y + dy, c);
  }

  // the straw: out at the start of the remake, back in at the end; seen through the drink
  let lift = 0, alpha = 1;
  if (remake) {
    if (s < 0.6) { lift = Math.round(16 * smooth(s / 0.6)); alpha = 1 - smooth(s / 0.6); }
    else if (s < 3.95) alpha = 0;
    else { lift = Math.round(16 * (1 - smooth((s - 3.95) / 0.6))); alpha = smooth((s - 3.95) / 0.35); }
  }
  if (alpha > 0) {
    for (const [x, y, c] of d.straw) {
      const yy = y - lift;
      const inside = yy >= surfaceNow && yy <= bottom && d.cells.some((q) => q.x === x && q.y === yy);
      px(x, yy, c, alpha * (inside ? 0.45 : 1));
    }
  }
  for (const [x, y, c, a] of d.walls) px(x, y, c, a);
  // bubbles rising in a fizzy drink
  if (d.fizz && !remake) {
    for (let i = 0; i < 9; i++) {
      const x = 6 + Math.floor(hash(i, 1, 92) * 12), ph = (t * (0.18 + hash(i, 2, 92) * 0.12) + hash(i, 3, 92)) % 1;
      const y = Math.round(bottom - 1 - ph * (bottom - surfaceNow - 2));
      if (y > surfaceNow && d.cells.some((q) => q.x === x && q.y === y)) px(x, y, '#ffffff', 0.55 * (1 - ph * 0.6));
    }
  }
  // steam off a hot drink, while there's some left and it isn't being made
  if (d.steam && !remake && !done && level <= bottom - 6) {
    for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) {
      const ph = (t * 0.7 + i * 0.33 + k * 0.2) % 1;
      px(8 + i * 3 + Math.round(Math.sin(ph * 6 + i) * 1.2), Math.round(level - 2 - ph * 9), '#ffffff', 0.22 * (1 - ph));
    }
  }
  // a glint down the glass
  for (let y = top + 2; y < bottom - 2; y++) if (y % 7 < 4) px(d.cells.find((c) => c.y === y)?.x ?? 0, y, '#ffffff', 0.18);
}

// ── ice cream (24 × 36) ──────────────────────────────────────────────────────────
// Cones and cups, original pixel drawings. A cone melts over the block: the scoop sinks
// from the top with a wet shine, the melt spreads over the cone's lip, and drips run down
// the waffle. At the cone's edge each drip hangs for a moment, then drops off and falls
// out of the picture. A cup goes down a little at a time from the top (no spoon), the
// cherry early and the wafer late. When the next block starts a new one is made with no
// hands: scoops drop in one by one, soft serve swirls out of the machine, sauce runs in,
// then the sprinkles, cherry and wafer.
export const ICECREAMS = [['vanilla', 'Vanilla cone'], ['double', 'Strawberry & chocolate cone'], ['mint', 'Mint chip cone'],
  ['twist', 'Soft serve twist'], ['sundae', 'Sundae'], ['chococup', 'Chocolate cup'], ['mango', 'Mango sorbet']];
export const ICE_RENEWAL = 4.2;
const FLAVOUR = {                        // light, base, shade, edge
  vanilla: ['#FFFBEF', '#FCEBC4', '#EED29E', '#CFAE76'],
  strawberry: ['#FFE0E6', '#F8AFC0', '#E68AA0', '#C0657E'],
  chocolate: ['#B78A70', '#8F5E46', '#714531', '#522F20'],
  mint: ['#E8FBF1', '#BDEED8', '#93D8BA', '#63B392'],
  mango: ['#FFEDB8', '#FFCF6E', '#F7AE48', '#D8892C'],
  cream: ['#FFFFFF', '#FBF6EE', '#ECE3D4', '#D2C6B1'],
};
const SPRINKLES = ['#FF7A8A', '#FFC94D', '#7FC8F8', '#8EDB8A', '#C79BF2'];
const ICE = { lip: 16, coneTop: 18, drips: 8, run: 1.4, hang: 0.7, g: 70 };
const coneHW = (y) => (y < ICE.coneTop ? -1 : 4.5 - (y - ICE.coneTop) * 0.3);   // slim: 9 wide, 14 rows long
const onCone = (x, y) => Math.abs(x + 0.5 - 12) <= coneHW(y);
const DUR = { drop: 0.75, swirl: 1.5, drizzle: 0.8, bits: 0.7 };

const iceCache = {};
function iceShape(kind) {
  if (iceCache[kind]) return iceCache[kind];
  const cells = new Map(), bits = new Map(), parts = [], back = [], front = [], objects = [];
  const key = (x, y) => x * 100 + y;
  const part = (mode) => (parts.push({ mode }), parts.length - 1);
  // a cell keeps the one it covers (`under`), so a scoop still looks whole before the next lands on it
  const put = (x, y, c, p, l) => {
    if (x < 0 || x >= 24 || y < 0) return;
    const old = cells.get(key(x, y));
    cells.set(key(x, y), { x, y, c, p, l, under: old && old.p !== p ? old : old?.under });
  };
  const scoop = (cx, cy, rx, ry, fl, p, cut = 99) => {
    const [L, B, S, D] = FLAVOUR[fl];
    const inside = (x, y) => y < cut && ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (!inside(x, y)) continue;
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, l = -0.55 * nx - 0.8 * ny;
      const edge = (!inside(x + 1, y) && nx > 0.1) || (!inside(x, y + 1) && ny > 0.2);
      put(x, y, edge ? D : l > 0.45 ? L : l > -0.15 ? B : S, p, L);
    }
  };
  // tiers of soft serve or whipped cream, bottom row first: [y, half width]
  const swirl = (rows, cx, p, pick) => {
    rows.forEach(([y, hw], i) => {
      for (let x = 0; x < 24; x++) {
        const rel = (x + 0.5 - cx) / hw;
        if (Math.abs(rel) > 1) continue;
        const [L, B, S, D] = pick(x, y);
        const ledge = i + 1 < rows.length && Math.abs(x + 0.5 - cx) > rows[i + 1][1];   // the top of a tier
        put(x, y, rel > 0.75 ? D : rel > 0.4 ? S : ledge || rel < -0.5 ? L : B, p, L);
      }
    });
  };
  const sprinkle = (p, n, colours, salt, test = () => true) => {
    const pool = [...cells.values()].filter((c) => test(c)).sort((a, b) => hash(a.x, a.y, salt) - hash(b.x, b.y, salt));
    pool.slice(0, n).forEach((c, i) => bits.set(key(c.x, c.y), { c: colours[i % colours.length], p, k: hash(c.x, c.y, salt + 1) }));
  };
  const skirt = (fl, p) => {              // the scoop's edge resting over the cone's lip
    const [, B, S, D] = FLAVOUR[fl];
    for (let x = 6; x <= 17; x++) put(x, ICE.lip, x === 6 || x === 17 ? D : S, p, B);
    for (let x = 7; x <= 16; x++) if (x % 3 === 1) put(x, ICE.lip + 1, D, p, B);
  };
  let type = 'cone', melt = null, floor = 30;

  if (['vanilla', 'double', 'mint', 'twist'].includes(kind)) {
    // the waffle cone: a lip, then a lattice narrowing to the tip
    for (let x = 7; x <= 16; x++) {
      back.push([x, ICE.lip, x === 7 || x === 16 ? '#D9A45E' : '#F4CF8F']);
      back.push([x, ICE.lip + 1, x === 7 || x === 16 ? '#B77A3C' : '#D69A55']);
    }
    for (let y = ICE.coneTop; y < 34; y++) for (let x = 0; x < 24; x++) {
      if (!onCone(x, y)) continue;
      const hw = coneHW(y), rel = x + 0.5 - 12;
      const line = (x + y) % 3 === 0 || (x - y + 42) % 3 === 0;
      back.push([x, y, rel < -hw + 1 ? '#F1BE74' : rel > hw - 1 ? '#B9773A' : line ? '#C98B45' : '#E5A85F']);
    }
    if (kind === 'vanilla') {
      const p = part('drop'); scoop(12, 11.2, 5.8, 5.4, 'vanilla', p, ICE.lip); skirt('vanilla', p);
      sprinkle(part('bits'), 12, SPRINKLES, 71, (c) => c.y < 14 && c.y > 5);
      melt = FLAVOUR.vanilla;
    } else if (kind === 'double') {
      const p0 = part('drop'); scoop(12, 11.8, 5.6, 4.6, 'chocolate', p0, ICE.lip); skirt('chocolate', p0);
      const p1 = part('drop'); scoop(12, 5.9, 5.0, 4.6, 'strawberry', p1);
      melt = FLAVOUR.chocolate;
    } else if (kind === 'mint') {
      const p = part('drop'); scoop(12, 11.2, 5.8, 5.4, 'mint', p, ICE.lip); skirt('mint', p);
      sprinkle(part('bits'), 11, ['#4A3226', '#6B4A38'], 72, (c) => c.y < 15 && c.y > 5);
      melt = FLAVOUR.mint;
    } else {
      const p = part('swirl');
      const rows = [[15, 5.4], [14, 5.2], [13, 4.8], [12, 4.2], [11, 4.2], [10, 3.8], [9, 3.3], [8, 3.3], [7, 2.9], [6, 2.3],
                    [5, 2.0], [4, 1.5], [3, 1.0]];
      const pick = (x, y) => (Math.floor((x + y * 1.3) / 2.5) % 2 ? FLAVOUR.chocolate : FLAVOUR.vanilla);
      for (let x = 6; x <= 17; x++) put(x, ICE.lip, x === 6 || x === 17 ? '#CFAE76' : pick(x, ICE.lip)[2], p, '#FFFBEF');
      for (let x = 7; x <= 16; x++) if (x % 3 === 1) put(x, ICE.lip + 1, pick(x, ICE.lip + 1)[3], p, '#FFFBEF');
      swirl(rows, 12, p, pick);
      put(12, 2, FLAVOUR.vanilla[1], p, FLAVOUR.vanilla[0]);
      put(13, 1, FLAVOUR.vanilla[2], p, FLAVOUR.vanilla[0]);
      melt = FLAVOUR.vanilla;
    }
  } else {
    type = 'cup';
    const cherry = [[-1, 0, '#A8263C'], [0, 0, '#C8324A'], [1, 0, '#9E1F35'], [-1, -1, '#F06A7A'], [0, -1, '#E04A5E'],
                    [1, -1, '#C8324A'], [0, -2, '#E04A5E'], [-1, -2, '#FFB0B8'], [1, -3, '#6E9A45'], [1, -4, '#6E9A45'], [2, -4, '#5C8A3A']];
    if (kind === 'sundae') {
      // a tulip glass on a stem, drawn in the glass colour
      const hw = (y) => 8 - (y - 15) * 0.45;
      for (let y = 15; y <= 26; y++) for (let x = 0; x < 24; x++) {
        const d = Math.abs(x + 0.5 - 12);
        if (d > hw(y)) continue;
        if (d > hw(y) - 1 || y === 26) front.push([x, y, null, x < 12 && y > 16 && y < 23 && d > hw(y) - 1 ? 0.75 : 0.5]);
        else back.push([x, y, null, 0.07]);
      }
      for (let y = 27; y <= 29; y++) for (const x of [11, 12]) front.push([x, y, null, 0.5]);
      for (let x = 8; x <= 15; x++) front.push([x, 30, null, 0.5]);
      for (let x = 6; x <= 17; x++) front.push([x, 31, null, 0.55]);
      const inside = (x, y) => Math.abs(x + 0.5 - 12) <= hw(y) - 1;
      const p0 = part('drizzle'), p1 = part('drizzle'), p2 = part('swirl');
      for (let y = 16; y <= 25; y++) for (let x = 0; x < 24; x++) {
        if (!inside(x, y)) continue;
        const fudge = y >= 23 || (y === 22 && hash(x, 1, 73) < 0.4);
        const sauce = !fudge && (y >= 21 || (y === 20 && hash(x, 2, 73) < 0.5));
        if (fudge) put(x, y, x < 11 ? '#8F5E46' : '#714531', p0, '#B78A70');
        else if (sauce) put(x, y, hash(x, y, 74) < 0.25 ? '#FF8A9C' : '#E24C66', p1, '#FF8A9C');
        else put(x, y, x < 9 ? '#FFFBEF' : x > 15 ? '#EED29E' : '#FCEBC4', p2, '#FFFBEF');
      }
      const p3 = part('drop'); scoop(8.6, 12.4, 4.7, 4.2, 'strawberry', p3, 16);
      const p4 = part('drop'); scoop(15.4, 12.4, 4.7, 4.2, 'chocolate', p4, 16);
      const p5 = part('swirl');
      swirl([[10, 4.8], [9, 4.6], [8, 3.8], [7, 3.0], [6, 2.0], [5, 1.0]], 12, p5, () => FLAVOUR.cream);
      sprinkle(part('bits'), 7, SPRINKLES, 75, (c) => c.p === p5 && c.y < 10);
      objects.push({ x: 12, y: 4, cells: cherry, p: part('drop'), gone: 0.25 });
      const wafer = [];
      for (let i = 0; i < 8; i++) { const x = Math.round(i * 0.6); wafer.push([x, -i, i % 3 ? '#E9B866' : '#C98B45'], [x + 1, -i, '#B9773A']); }
      objects.push({ x: 16, y: 9, cells: wafer, p: part('drop'), gone: 0.8 });
      floor = 25;
    } else if (kind === 'chococup') {
      // a striped paper cup
      for (let y = 21; y <= 31; y++) for (let x = 0; x < 24; x++) {
        const hwy = y === 21 ? 7.6 : 7.2 - (y - 21) * 0.2, rel = x + 0.5 - 12;
        if (Math.abs(rel) > hwy) continue;
        front.push([x, y, y === 21 ? (rel > 5 ? '#DCD3EE' : '#FFFFFF') : rel > hwy - 1.2 ? '#9A84C9' : rel < -hwy + 1.2 ? '#F1EAFD' : x % 3 === 0 ? '#B9A3E3' : '#E7DDFB']);
      }
      const p0 = part('drop'); scoop(8.8, 18.2, 4.3, 3.9, 'chocolate', p0, 21);
      const p1 = part('drop'); scoop(15.2, 18.2, 4.3, 3.9, 'chocolate', p1, 21);
      const p2 = part('drop'); scoop(12, 13.6, 4.6, 4.1, 'chocolate', p2);
      sprinkle(part('bits'), 10, ['#F6E7D2', '#FFF6EA'], 76, (c) => c.y < 16 && c.y > 9);
      floor = 20;
    } else {
      // mango sorbet in a round bowl with a blue band
      const hws = { 23: 9.2, 24: 8.8, 25: 8.4, 26: 7.8, 27: 7.0, 28: 6.0, 29: 4.6, 30: 3.4 };
      for (let y = 23; y <= 30; y++) for (let x = 0; x < 24; x++) {
        const rel = x + 0.5 - 12, hwy = hws[y];
        if (Math.abs(rel) > hwy) continue;
        front.push([x, y, y === 30 ? '#D9D2C6' : y === 23 ? '#FFFFFF' : y === 25 ? '#9DB9DE' : rel > hwy - 1.5 ? '#D9D2C6' : rel < -hwy + 1.5 ? '#FFFFFF' : '#F3EFE8']);
      }
      const p0 = part('drop'); scoop(8.2, 20.0, 4.3, 3.8, 'mango', p0, 23);
      const p1 = part('drop'); scoop(15.8, 20.0, 4.3, 3.8, 'mango', p1, 23);
      const p2 = part('drop'); scoop(12, 15.6, 4.6, 4.1, 'mango', p2);
      objects.push({ x: 12, y: 11, cells: [[0, 0, '#4E9A55'], [1, 0, '#7BC67E'], [-1, -1, '#7BC67E'], [0, -1, '#A8E0A0'], [1, -1, '#7BC67E'], [-1, -2, '#4E9A55']],
                     p: part('drop'), gone: 0.25 });
      floor = 22;
    }
  }

  // when each part goes in during the remake
  const T = parts.reduce((t, ph) => t + DUR[ph.mode], 0), k = Math.min(1, 3.0 / T);
  let at = 0.6;
  for (const ph of parts) { ph.from = at; ph.to = at + DUR[ph.mode] * k; at = ph.to - 0.1 * k; }
  const list = [...cells.values()];
  for (const c of list) for (let u = c; u; u = u.under) u.k = hash(u.x, u.y, 77);
  for (const ph of parts.keys()) {
    const all = list.flatMap((c) => { const out = []; for (let u = c; u; u = u.under) out.push(u); return out; });
    const mine = all.filter((c) => c.p === ph).sort((a, b) => b.y - a.y || (b.y % 2 ? a.x - b.x : b.x - a.x));
    mine.forEach((c, i) => { c.rank = i / Math.max(1, mine.length); });
  }
  // it goes from the top down, each column at its own pace; on a cone the scoop's edge on the lip stays as the puddle
  const meltOrder = list.filter((c) => type === 'cup' || c.y < ICE.lip).sort((a, b) => (a.y + hash(a.x, 0, 80) * 2.5) - (b.y + hash(b.x, 0, 80) * 2.5));
  return (iceCache[kind] = { type, cells: list, bits, parts, back, front, objects, melt, meltOrder, floor, key });
}

/** `renewal`: seconds since the block started if it's being made again, else Infinity; `glass` tints a glass dish. */
export function drawIceCream(ctx, W, H, { kind, elapsed, total, done, renewal = Infinity, glass = '#ffffff' }) {
  const d = iceShape(kind);
  const px = grid(ctx, W, H, 24, 36);
  const remake = renewal < ICE_RENEWAL, s = renewal;
  const frac = done ? 1 : Math.max(0, Math.min(1, elapsed / total));
  const e = done ? Infinity : elapsed;
  for (const [x, y, c, a = 1] of d.back) px(x, y, c ?? glass, a);

  let gone = new Set();
  if (remake) {
    if (d.type === 'cone' && s < 0.6) {                      // what was left of the last one fades away
      const a = 1 - s / 0.6;
      for (const c of d.cells) if (c.y >= ICE.lip) px(c.x, c.y, c.c, a);
    }
    // draws a cell as its part goes in; false if it isn't there yet
    const made = (c) => {
      const ph = d.parts[c.p];
      if (s < ph.from) return false;
      const len = ph.to - ph.from, p = (s - ph.from) / len;
      if (ph.mode === 'drop') {                              // the whole scoop falls in, then settles with a little bounce
        const q = Math.min(1, p / 0.7), land = ph.from + len * 0.7;
        let off = -Math.round(32 * (1 - q * q));
        if (q >= 1 && s - land < 0.2) off = -Math.round(1.4 * Math.sin(Math.PI * (s - land) / 0.2));
        px(c.x, c.y + off, c.c);
        return q >= 1;
      }
      if (ph.mode === 'swirl') {                             // row by row from the bottom, out of the machine
        if (p < c.rank) return false;
        px(c.x, c.y, c.c);
        return true;
      }
      const t0 = ph.from + c.rank * len * 0.65 + c.k * 0.1, q = Math.min(1, Math.max(0, (s - t0) / 0.3));
      if (s < t0) return false;                              // sauce: bottom first, each drop falling in
      px(c.x, Math.round(-2 + (c.y + 2) * q * q), c.c);
      return q >= 1;
    };
    for (const c of d.cells) if (!made(c) && c.under) made(c.under);
    // the soft serve's stream from the top while it swirls
    for (const ph of d.parts) {
      if (ph.mode !== 'swirl' || s < ph.from || s > ph.to) continue;
      const p = (s - ph.from) / (ph.to - ph.from);
      const next = d.cells.filter((c) => d.parts[c.p] === ph && c.rank > p).sort((a, b) => a.rank - b.rank)[0];
      if (next) for (let y = 0; y < next.y; y++) px(12, y, next.c, 0.95);
    }
  } else {
    gone = new Set(d.meltOrder.slice(0, Math.round(frac * (d.type === 'cone' ? 0.96 : 1) * d.meltOrder.length)));
  }

  if (!remake) {
    // a wet shine on the top of what's melting
    const shine = new Map();
    if (d.type === 'cone' && frac > 0.04) for (const c of d.cells) if (!gone.has(c) && c.y < ICE.lip && c.y < (shine.get(c.x)?.y ?? 99)) shine.set(c.x, c);
    for (const c of d.cells) if (!gone.has(c)) px(c.x, c.y, shine.get(c.x) === c ? c.l : c.c);
  }
  // sprinkles, chips and drizzle sit on their cell
  for (const c of d.cells) {
    const b = d.bits.get(d.key(c.x, c.y));
    if (!b || gone.has(c)) continue;
    if (!remake) { px(c.x, c.y, b.c); continue; }
    const ph = d.parts[b.p];
    const t0 = ph.from + b.k * (ph.to - ph.from) * 0.7, q = Math.min(1, Math.max(0, (s - t0) / 0.3));
    if (s >= t0) px(c.x, Math.round(-2 + (c.y + 2) * q * q), b.c);
  }

  if (d.type === 'cone' && !remake) {
    // the melt spreads over the lip
    const [L, B, S, D] = d.melt;
    // and slumps into the cone's mouth, so what's left never floats above it
    const slump = [[15, 7, 16, 0.25, 2], [14, 8, 15, 0.5, 0.92], [13, 10, 13, 0.65, 0.85]];
    for (const [y, a0, a1, from, to] of slump) {
      if (frac < from || frac > to) continue;
      for (let x = a0; x <= a1; x++) if (!d.cells.some((c) => c.x === x && c.y === y && !gone.has(c))) {
        const higher = d.cells.some((c) => c.x === x && c.y === y - 1 && !gone.has(c));
        px(x, y, higher ? B : x > 14 ? S : y === 15 && frac > 0.85 ? S : L);
      }
    }
    if (frac > 0.5) for (let x = 7; x <= 16; x++) if (x % 3 === 2) px(x, ICE.lip + 1, D);
    // drips run down the cone; at its edge each one hangs, then falls out of the picture
    const gap = total / ICE.drips;
    for (let k = 0; k < ICE.drips; k++) {
      const s0 = (k + 0.7) * gap;
      if (e < s0) break;
      const x = 6 + Math.floor(hash(k, 1, 79) * 12), y0 = ICE.coneTop;
      const L0 = 2 + Math.floor(hash(k, 2, 79) * 6);
      let yd = y0;
      while (yd < 36 && onCone(x, yd)) yd++;                   // the first row past the cone's edge
      const head = y0 + Math.floor((e - s0) * ICE.run);
      const runs = yd - y0 <= L0;                            // reaches the edge before it runs out
      const end = Math.min(head, runs ? yd - 1 : y0 + L0 - 1);
      for (let y = y0; y <= end; y++) if (onCone(x, y)) px(x, y, y === end && end === head ? L : B);
      if (!runs || head < yd) continue;
      const t1 = s0 + (yd - y0) / ICE.run;                   // when it reached the edge
      const u = e - t1;
      if (u < ICE.hang) {                                    // a bead swelling under the edge
        px(x, yd, B);
        if (u > ICE.hang * 0.5) px(x, yd + 1, S);
      } else {
        const f = u - ICE.hang, y = yd + 1 + Math.round(0.5 * ICE.g * f * f);
        if (y < 40) { px(x, y, B); if (f > 0.15) px(x, y - 1, L, 0.5); }
      }
    }
  }

  // the cherry, the wafer, a leaf: they ride down on what's under them, and go part way through
  const tops = {};
  for (const c of d.cells) if (!gone.has(c)) tops[c.x] = Math.min(tops[c.x] ?? 99, c.y);
  for (const o of d.objects) {
    if (!remake && frac >= o.gone) continue;
    const xs = [...new Set(o.cells.filter(([, dy]) => dy === 0).map(([dx]) => o.x + dx))];
    const under = Math.min(...xs.map((x) => tops[x] ?? d.floor + 1));
    let y = remake ? o.y : Math.min(d.floor, Math.max(o.y, under - 1));
    if (remake) {
      const ph = d.parts[o.p];
      if (s < ph.from) continue;
      const q = Math.min(1, (s - ph.from) / ((ph.to - ph.from) * 0.7));
      y = o.y - Math.round(30 * (1 - q * q));
    }
    for (const [dx, dy, c] of o.cells) px(o.x + dx, y + dy, c);
  }

  for (const [x, y, c, a = 1] of d.front) px(x, y, c ?? glass, a);
}
