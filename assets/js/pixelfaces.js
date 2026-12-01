// The study timer's faces, drawn on a canvas: a ring, a pixel hourglass and pixel trees.
// The hourglass and trees are original pixel drawings (Ethan's Study Clock app has the
// same ones). They move with the block:
// - hourglass: 48 grains drain at an even pace, one at a time (about one a minute in a
//   50-minute block); every grain takes the same 1.2 s to fall, so a shorter block just drops them more often. The caller turns it over
//   between blocks (see turnOver in timer.js).
// - tree: every leaf falls once over the block, swaying down onto a pile; at the end it's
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

export function drawHourglass(ctx, W, H, { elapsed, total, done, turning }) {
  const px = grid(ctx, W, H, 16, 28);
  for (const [x, y] of HG.glass) px(x, y, '#ffffff', 0.07);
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

export const TREES = [['maple', 'Maple'], ['cherry', 'Cherry blossom'], ['birch', 'Birch'], ['oak', 'Oak'], ['pine', 'Pine']];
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
  const clumps = (list) => (x, y) => list.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) < r - hash(x, y, 1) * 1.6);
  let inCrown, tones, holes = 0.05, base = [14, 17], sway = 1.6, fallTime = 3;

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
      leaves.push({ x, y, c: hex(tones[Math.max(0, Math.min(4, Math.round(shade)))]), k: hash(x, y, 4), d: Math.hypot(x - 15.5, y - 14) });
    }
  }
  leaves.sort((a, b) => a.k - b.k);                         // a scattered order, so the crown thins evenly
  const far = Math.max(...leaves.map((l) => l.d));
  leaves.forEach((l) => { l.grow = Math.min(1, (l.d / far) * 0.85 + hash(l.x, l.y, 5) * 0.15); });

  const inBase = (x) => x >= base[0] && x <= base[1];
  const slots = [];
  for (let x = 7; x <= 24; x++) if (!(kind === 'oak' && inBase(x))) slots.push([x, 33]);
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
