// The study timer's faces, drawn on a canvas: a ring, a pixel hourglass, pixel trees and a candle.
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
  return { frame, glass, pile, top, neck: [[7, 13], [8, 13]], shine: [[3, 5], [3, 6], [3, 7]] };
})();

const SAND = ['#FFD18A', '#FFB87F', '#FA9E6E'];
const sand = (x, y) => { const h = (x * 7 + y * 13 + x * y) % 7; return SAND[h < 3 ? 0 : h < 6 ? 1 : 2]; };

export function drawHourglass(ctx, W, H, { elapsed, total, done, turning, glass = '#ffffff' }) {
  const px = grid(ctx, W, H, 16, 28);
  for (const [x, y] of HG.glass) px(x, y, glass, 0.07);
  for (const [x, y] of HG.shine) px(x, y, '#ffffff', 0.13);
  const n = HG.pile.length;
  // each grain takes 1.2 s to fall, whatever the block's length
  let fallen = n, inBottom = n, grains = [];
  if (!turning && !done) {
    const s = fallSchedule(elapsed, total, n, 1.2);
    fallen = s.left; inBottom = s.landed; grains = s.flying.map(([k, p]) => [HG.pile[k], p]);
  }
  for (const [x, y] of HG.top.slice(Math.min(fallen, n))) px(x, y, sand(x, y));
  for (const [x, y] of HG.pile.slice(0, Math.min(inBottom, n))) px(x, y, sand(x, y));
  if (fallen < n) for (const [x, y] of HG.neck) px(x, y, sand(x, y + 1));
  for (const [[tx, ty], p] of grains) {
    const y = 14 + Math.floor((ty - 14) * Math.min(1, p));
    px(tx < 8 ? 7 : 8, Math.min(y, ty), sand(tx, ty));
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
