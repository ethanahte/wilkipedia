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
  sat: 0.18, inkD: 0.8,
  // Ethan 2026-12-14: "a bit brighter in the dark mode… in the light mode make it better", then "the lines more solid, not
  // the other part become white". At night the lines are solid (sharper, a touch thicker, full strength) and nothing else
  // is filled in; by day the shadows get a graphite wash under the lines. The sky's cloud lines are quieter behind the title.
  // (2026-12-14 later, Ethan: "add back the cloud, get rid of all the 虚化": the clouds are drawn again, day and night, with
  // no sky fade and no stars; skyN / sky / stars stay as switches.)
  // Then "压抑": at night it's airier: fewer, thinner lines in a soft cream (weak edges and lone specks dropped), the cloud
  // lines nearly gone so the sky is open, with a sparse field of soft stars (a few gold). No dark fade round the edges (Ethan, same day:
  // "不要黑色的雾蒙蒙的效果").
  shade: 0.24, sky: 0, skyN: 0, stars: 0, solidN: 1.5, epsN: -0.022, inkN: 0.72 };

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
  const ink = dark ? [236, 229, 214] : [28, 28, 28];   // (night: a soft cream, not stark white)
  const { tau, eps, phi } = P;
  const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // the painting's skyline (roofs, the cedar), traced by hand off home-scene.webp as fractions of its width and height:
  // above it is sky, which at night is left open for stars
  const SKY = [[0, 0.64], [0.17, 0.64], [0.175, 0.622], [0.36, 0.622], [0.385, 0.59], [0.42, 0.48], [0.46, 0.415], [0.5, 0.43],
    [0.53, 0.47], [0.555, 0.535], [0.575, 0.545], [0.915, 0.545], [0.93, 0.615], [1, 0.615]];
  const sky = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const f = x / w; let j = 0; while (j < SKY.length - 2 && SKY[j + 1][0] < f) j++;
    const [x0, y0] = SKY[j], [x1, y1] = SKY[j + 1];
    sky[x] = y0 + (y1 - y0) * Math.max(0, Math.min(1, (f - x0) / (x1 - x0 || 1)));
  }
  // the lines first; at night sharper (solid, not grainy) and spread a pixel so they read as one stroke
  const L = new Float32Array(w * h), ph = dark ? phi * P.solidN : phi, e = dark ? P.epsN : eps;
  for (let i = 0; i < w * h; i++) { const D = g1[i * 4] / 255 - tau * g2[i * 4] / 255; L[i] = D >= e ? 0 : Math.min(1, -Math.tanh(ph * (D - e))); }
  // at night, drop lone specks: a line pixel needs at least two line neighbours
  const LL = dark ? new Float32Array(w * h) : L;
  if (dark) for (let i = w; i < w * h - w; i++) {
    if (L[i] < 0.02) continue;
    let n = 0; for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (L[j] > 0.3) n++;
    LL[i] = n >= 2 ? L[i] : 0;
  }
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, a = g1[p] / 255;
    const fy = Math.floor(i / w) / h, fx = (i % w) / w, quiet = dark ? 1 - P.skyN * ss(-0.004, -0.022, fy - sky[i % w])   // (night: the whole sky, down to the roofs)
      : 1 - P.sky * (1 - ss(0.16, 0.5, fy));   // (the sky, behind the title)
    const line = LL[i] * quiet * (dark ? 1 : P.inkD);   // (no fade at the edges: Ethan didn't want a dark haze round it)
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
  if (dark && P.stars) {   // the open night sky: small soft dots, thinning toward the roofline; a few four-point gold ones
    let sd = 11; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const n = Math.round(w * h / 9000 * P.stars);
    for (let i = 0; i < n; i++) {
      const x = rn() * w, top = sky[Math.floor(x)] - 0.02, fy = 0.3 + rn() * (top - 0.3), y = fy * h;   // (the sky you see: under the title's paper, over the roofs)
      if (fy < 0.3) continue;
      const a = (0.25 + 0.65 * Math.pow(rn(), 2.2)) * ss(top + 0.01, top - 0.05, fy), r = (0.5 + 1.1 * Math.pow(rn(), 3)) * k;
      ctx.fillStyle = `rgba(240, 233, 218, ${a})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = rn() * w, fy = 0.34 + rn() * Math.max(0, sky[Math.floor(x)] - 0.42), y = fy * h, L = (4 + rn() * 6) * k, a = 0.55 + 0.35 * rn();
      const g = ctx.createRadialGradient(x, y, 0, x, y, L);
      g.addColorStop(0, `rgba(226, 196, 136, ${a})`); g.addColorStop(1, 'rgba(226, 196, 136, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x, y - L); ctx.lineTo(x + L * 0.14, y - L * 0.14); ctx.lineTo(x + L, y); ctx.lineTo(x + L * 0.14, y + L * 0.14);
      ctx.lineTo(x, y + L); ctx.lineTo(x - L * 0.14, y + L * 0.14); ctx.lineTo(x - L, y); ctx.lineTo(x - L * 0.14, y - L * 0.14); ctx.closePath(); ctx.fill();
    }
  }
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
