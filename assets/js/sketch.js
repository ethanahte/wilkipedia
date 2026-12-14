// The home page's line drawing (Ethan 2026-12-12: "only the line drawing, that's very good… make that even better").
// Drawn in the browser from the courtyard painting (assets/img/home-scene*.webp), so there's no second picture to keep:
//  - ink lines: an extended difference of Gaussians (XDoG), the usual pen-sketch filter, at up to 2× for thin lines;
//  - a light pencil tone in the darkest places;
//  - soft watercolour washes only where the painting is colourful (trees, flowers, umbrellas), in blotches,
//    like an illustrator's line drawing with a few spots of colour (his Paris / Dorsia references).
// Night redraws it as light lines on charcoal. Until it's ready, CSS shows the painting greyed (body.home::before).

const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

function load(src) {
  return new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; });
}

// a canvas holding the picture drawn through a CSS filter, read back as pixels
function pixels(img, w, h, filter) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.filter = filter; x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}

export const P = { s: 0.8, tau: 0.982, eps: -0.012, phi: 45, tone: 0.16, wash: 0, washN: 0,   // Ethan 2026-12-12: complete black and white (washes off)
  sat: 0.18, inkN: 1, inkD: 0.8,
  // Ethan 2026-12-14: "a bit brighter in the dark mode… in the light mode make it better", then "the lines more solid, not
  // the other part become white". At night the lines are solid (sharper, a touch thicker, full strength) and nothing else
  // is filled in; by day the shadows get a graphite wash under the lines. The sky's cloud lines are quieter behind the title.
  shade: 0.24, sky: 0.5, solidN: 1.9, thickN: 0.75 };

function draw(img, out, dark) {
  // 2× (1.5× on phones, for memory): thin lines, and blur radii under ~1px round to nothing in canvas filters (no lines at all)
  const k = innerWidth < 700 ? 1.5 : 2;
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  out.width = w; out.height = h;
  const s = P.s * k;                                        // edge scale, in output pixels
  const g1 = pixels(img, w, h, `grayscale(1) blur(${s}px)`);
  const g2 = pixels(img, w, h, `grayscale(1) blur(${s * 1.6}px)`);
  const wash = pixels(img, w, h, `blur(${6 * k}px) saturate(1.15)`);
  // blotches: a few random cells, blown up and blurred, so colour lands in patches, not everywhere
  const bw = 28, bh = Math.round(28 * h / w), b = document.createElement('canvas'); b.width = bw; b.height = bh;
  const bx = b.getContext('2d'), bd = bx.createImageData(bw, bh);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < bw * bh; i++) { const v = rnd() > 0.45 ? 255 : 0; bd.data.set([v, v, v, 255], i * 4); }
  bx.putImageData(bd, 0, 0);
  const blot = (() => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
    x.filter = `blur(${w / bw * 0.7}px)`; x.imageSmoothingEnabled = true; x.drawImage(b, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; })();

  const ctx = out.getContext('2d');
  const o = ctx.createImageData(w, h), d = o.data;
  const ink = dark ? [232, 232, 230] : [28, 28, 28];   // neutral: black and white, no tint
  const { tau, eps, phi } = P;
  const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // the lines first; at night sharper (solid, not grainy) and spread a pixel so they read as one stroke
  const L = new Float32Array(w * h), ph = dark ? phi * P.solidN : phi;
  for (let i = 0; i < w * h; i++) { const D = g1[i * 4] / 255 - tau * g2[i * 4] / 255; L[i] = D >= eps ? 0 : Math.min(1, -Math.tanh(ph * (D - eps))); }
  const LL = dark ? new Float32Array(w * h) : L;
  if (dark) for (let i = 0; i < w * h; i++) {
    const x = i % w, n = Math.max(x > 0 ? L[i - 1] : 0, x < w - 1 ? L[i + 1] : 0, i >= w ? L[i - w] : 0, i < w * h - w ? L[i + w] : 0);
    LL[i] = Math.max(L[i], n * P.thickN);
  }
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, a = g1[p] / 255;
    const fy = Math.floor(i / w) / h, quiet = 1 - P.sky * (1 - ss(0.16, 0.5, fy));   // (the sky, behind the title)
    const line = LL[i] * quiet * (dark ? 1 : P.inkD);
    // by day a graphite wash in the shadows, under the lines; at night nothing but the lines
    const lA = dark ? 0 : P.shade * Math.pow(1 - a, 1.6) * quiet;
    const tone = dark ? 0 : Math.max(0, Math.min(1, (0.42 - a) / 0.3)) * P.tone;   // pencil shading in the darkest places
    const inkA = Math.max(line, tone) * (dark ? P.inkN : 1);
    const LA = lA * (1 - inkA);
    // colour wash: where the painting is saturated, and in a blotch
    const r = wash[p], g = wash[p + 1], bl = wash[p + 2], mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
    const sat = mx ? (mx - mn) / mx : 0;
    const wA = Math.max(0, Math.min(1, (sat - P.sat) / 0.3)) * Math.max(0, Math.min(1, (blot[p] / 255 - 0.35) / 0.3)) * (dark ? P.washN : P.wash);
    // compose: wash under ink, on a transparent ground (the page's paper shows through)
    const A = inkA + LA + wA * (1 - inkA - LA);
    if (A <= 0.003) { d[p + 3] = 0; continue; }
    const mix = (ci, li, wi) => (ci * inkA + li * LA + wi * wA * (1 - inkA - LA)) / A;
    d[p] = mix(ink[0], ink[0], r); d[p + 1] = mix(ink[1], ink[1], g); d[p + 2] = mix(ink[2], ink[2], bl); d[p + 3] = A * 255;
  }
  ctx.putImageData(o, 0, 0);
}

export async function mountSketch(root) {
  let img;
  try { img = await load(`${root}assets/img/home-scene.webp`); } catch { return; }
  const out = document.createElement('canvas');
  out.className = 'sketch-bg'; out.setAttribute('aria-hidden', 'true');
  document.body.prepend(out);
  let dark = isDark();
  const paint = () => { try { draw(img, out, dark); requestAnimationFrame(() => out.classList.add('on')); setTimeout(() => out.classList.add('on'), 60); } catch { out.remove(); } };
  paint();
  // redraw for night / day
  const again = () => { const d = isDark(); if (d !== dark) { dark = d; paint(); } };
  new MutationObserver(again).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', again);
  window.__sketch = { P, redraw: () => draw(img, out, dark) };
}
