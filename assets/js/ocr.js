// Reading the words in a photo or scan of a syllabus (Ethan, 2026-12-05: a photographed syllabus gave
// almost no suggested answers, because a picture has no text for pdf.js to read). Everything runs in the
// browser: tesseract.js (jsdelivr, loaded only when a picture or scan needs reading) finds the words and
// where they sit, so redact.js can black out the email and phone number by itself and syllabus.js can
// suggest answers. Nothing is sent anywhere.
//
//   readCanvas(canvas, {turns})  → {text, words, conf, turn}: words as fractions of the (turned) picture
//   photosToPdf(files, progress) → a PDF File with one upright page per photo, its words kept in OCRED
//
// A photo is often sideways (a phone held flat over the page). With `turns`, a picture that reads badly is
// tried a quarter turn each way, and the reading with the best confidence wins.
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';
const CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1';
const LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int';
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js';

// PDF File made from photos → [{text, words}] per page, so the redactor doesn't read them twice
export const OCRED = new WeakMap();

let worker = null;
const load = () => (worker ??= import(`${TESS}tesseract.esm.min.js`)
  .then((m) => (m.default || m).createWorker('eng', 1, { workerPath: `${TESS}worker.min.js`, corePath: CORE, langPath: LANG }))
  .catch((e) => { worker = null; throw e; }));

// A canvas turned a quarter turn: 90 = clockwise, 270 = anticlockwise
export function turned(src, turn) {
  if (!turn) return src;
  const c = document.createElement('canvas');
  c.width = src.height; c.height = src.width;
  const x = c.getContext('2d');
  if (turn === 90) { x.translate(c.width, 0); x.rotate(Math.PI / 2); } else { x.translate(0, c.height); x.rotate(-Math.PI / 2); }
  x.drawImage(src, 0, 0);
  return c;
}

// A box in the turned picture's fractions → the same box in the original's
export function unturn(b, turn) {
  if (!turn) return b;
  const pts = [[b.x, b.y], [b.x + b.w, b.y + b.h]].map(([x, y]) => (turn === 90 ? [y, 1 - x] : [1 - y, x]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { ...b, x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[1] - xs[0]), h: Math.abs(ys[1] - ys[0]) };
}

async function readOnce(canvas) {
  const w = await load();
  const { data } = await w.recognize(canvas);
  const W = canvas.width, H = canvas.height;
  // lines in reading order (tesseract keeps a two-column page's columns apart), words with their boxes
  const lines = data.lines?.length ? data.lines
    : (data.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
  // each line's words as boxes in fractions of the picture
  let frags = lines.map((line) => (line.words || []).filter((wd) => wd.text?.trim()).map((wd) => {
    const { x0, y0, x1, y1 } = wd.bbox;
    return { t: wd.text, x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
  })).filter((l) => l.length);
  // Two columns (most syllabi): tesseract sometimes reads straight across both, which mixes their
  // sentences. Find the empty strip down the middle, split every line there, and read the left column
  // top to bottom, then the right one.
  const gutAt = gutters(frags.flat());
  if (gutAt) {
    const left = [], right = [];
    for (const l of frags) {
      const a = l.filter((w) => w.x + w.w / 2 < gutAt(w.y)), b = l.filter((w) => w.x + w.w / 2 >= gutAt(w.y));
      if (a.length) left.push(a);
      if (b.length) right.push(b);
    }
    const top = (l) => l.reduce((s, w) => s + w.y + w.h, 0) / l.length;
    frags = [...left.sort((p, q) => top(p) - top(q)), ...right.sort((p, q) => top(p) - top(q))];
  }
  let text = '';
  const words = [];
  for (const line of frags) {
    for (const wd of line) {
      if (text && !text.endsWith('\n')) text += ' ';
      words.push({ from: text.length, to: text.length + wd.t.length, x: wd.x, y: wd.y, w: wd.w, h: wd.h });
      text += wd.t;
    }
    text += '\n';
  }
  return { text, words, conf: data.confidence || 0 };
}

// The x (0–1) of an empty strip running down the middle of some words, or null if they're one column.
// Counts how many words cover each sliver of the width; a gutter is a sliver between 30% and 70% that
// almost nothing crosses, with plenty of words on each side.
function gutter(ws, strict = 0.08) {
  if (ws.length < 12) return null;
  const N = 100, cover = new Array(N).fill(0);
  for (const w of ws) for (let i = Math.max(0, Math.floor(w.x * N)); i <= Math.min(N - 1, Math.floor((w.x + w.w) * N)); i++) cover[i]++;
  const peak = Math.max(...cover);
  let best = null;
  for (let i = 30; i <= 70; i++) if (best == null || cover[i] < cover[best]) best = i;
  const l = ws.filter((w) => w.x + w.w / 2 < best / N).length, r = ws.length - l;
  return cover[best] <= peak * strict && l > ws.length * 0.2 && r > ws.length * 0.2 ? (best + 0.5) / N : null;
}

// A photo is rarely square to the page, so the gutter leans. Find it in horizontal bands (each a sixth
// of the page) and give every word its own band's gutter; a band without a clear one borrows the nearest.
// Null when the page as a whole isn't two columns.
function gutters(ws) {
  if (ws.length < 60) return null;
  const B = 6, at = [];
  for (let k = 0; k < B; k++) at[k] = gutter(ws.filter((w) => Math.min(B - 1, Math.floor((w.y + w.h / 2) * B)) === k), 0.12);
  const found = at.filter((g) => g != null);
  if (found.length < Math.ceil(B / 2) && gutter(ws) == null) return null;
  const whole = gutter(ws, 0.2) ?? found.sort((a, b) => a - b)[Math.floor(found.length / 2)];
  for (let k = 0; k < B; k++) if (at[k] == null || Math.abs(at[k] - whole) > 0.12) {
    let d = 1; while (d < B && at[k - d] == null && at[k + d] == null) d++;
    const near = at[k - d] ?? at[k + d];
    at[k] = near != null && Math.abs(near - whole) <= 0.12 ? near : whole;
  }
  return (y) => at[Math.max(0, Math.min(B - 1, Math.floor(y * B)))];
}

// Good enough to stop trying other turns
const good = (r) => r.conf >= 70 && r.words.length >= 25;

export async function readCanvas(canvas, { turns = false } = {}) {
  let best = { ...(await readOnce(canvas)), turn: 0 };
  if (turns && !good(best)) {
    for (const turn of [90, 270]) {
      const r = { ...(await readOnce(turned(canvas, turn))), turn };
      if (r.conf * Math.min(1, r.words.length / 25) > best.conf * Math.min(1, best.words.length / 25)) best = r;
      if (good(best)) break;
    }
  }
  return best;
}

// A picture file → a canvas no bigger than `max` px on its long side, the right way up per its EXIF
async function decode(file, max = 2200) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    // HEIC and the like: let an <img> try (Safari can draw HEIC)
    const url = URL.createObjectURL(file);
    try {
      bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  // small photos are enlarged (up to 2×): the reader does much better at about 300 dots per inch
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, k = Math.min(2, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

export const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);

// Photos of the pages → one PDF, each page turned upright, with what was read on each page in OCRED.
// progress(i, n, what) is told as it goes, since reading a page takes a few seconds.
export async function photosToPdf(files, progress = () => {}) {
  const lib = await import(PDFLIB);
  const doc = await lib.PDFDocument.create();
  const pages = [];
  for (let i = 0; i < files.length; i++) {
    progress(i, files.length, 'reading');
    const raw = await decode(files[i]);
    const r = await readCanvas(raw, { turns: true });
    const c = turned(raw, r.turn);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
    const img = await doc.embedJpg(await blob.arrayBuffer());
    const W = 612, H = (612 * c.height) / c.width;
    doc.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
    pages.push({ text: r.text, words: r.words, turn: r.turn });
  }
  doc.setCreator('Wilkipedia'); doc.setProducer('Wilkipedia');
  const name = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Syllabus (from photos).pdf';
  const file = new File([await doc.save()], name, { type: 'application/pdf' });
  OCRED.set(file, pages);
  return file;
}
