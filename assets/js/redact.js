// Hiding a teacher's contact details in a syllabus before it's uploaded (Ethan, 2026-12-04: blacking
// them out by hand was enough work that people would give up). Everything happens in the browser;
// the original file never leaves the device.
//
//   1. pdf.js reads the words on each page and finds emails, phone numbers and class join codes
//      ("Fall Code: 46DLPX", "Class code abc12de": the code must have a letter and a digit).
//   2. The pages are shown with black boxes on them. Tap a box to show it again, or switch on
//      "Hide something else" and drag a box over anything we missed (scans have no words to find).
//   3. pdf-lib rebuilds ONLY the pages with a box as a picture with the boxes painted in, so the hidden
//      text is really gone from the file, not covered. Other pages stay as they were. Email/phone
//      links (mailto:, tel:) and the file's author/title are dropped too. The result is read again
//      and checked for anything left.
//
// Both libraries come from jsdelivr, loaded only when a syllabus is picked (no installs, no bundler).
// Used by renderFields for a pdf field with `redact: true` (forms.js: teacher_section.syllabus_pdf).
import { CLEANED, $, esc, toast } from './ui.js';
import { OCRED } from './ocr.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js';
let libs = null;
const load = () => (libs ??= Promise.all([import(`${PDFJS}pdf.min.mjs`), import(PDFLIB)])
  .then(([pdfjs, lib]) => { pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`; return { pdfjs, lib }; })
  .catch((e) => { libs = null; throw e; }));

// What we look for. `code` boxes only the code itself (group 1), never the words before it.
export const RULES = [
  ['email', /[A-Z0-9._%+-]+\s?@\s?[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi],
  ['phone', /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}\b(?:\s*(?:x|ext\.?)\s*\d{1,5})?/gi],
  ['phone', /\bext(?:ension)?\.?\s*#?\s*\d{3,5}\b/gi],   // "Room B-217, ext 2585": a school extension on its own
  ['code', /\bcode\s*[:#-]?\s*([A-Z0-9]{5,8})\b/gi],
];
const WHAT = { email: ['an email', 'emails'], phone: ['a phone number', 'phone numbers'], code: ['a join code', 'join codes'], mark: ['something you marked', 'things you marked'] };
export const describe = (boxes) => {
  const n = {};
  for (const b of boxes) n[b.kind] = (n[b.kind] || 0) + 1;
  const parts = Object.entries(n).map(([k, c]) => (c === 1 ? WHAT[k][0] : `${c} ${WHAT[k][1]}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
};

// The words on one page as a string, plus where each piece of it sits (pdf.js gives text in runs)
export async function pageText(page) {
  const tc = await page.getTextContent();
  let text = '', prev = null;
  const spans = [];
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    const t = it.transform, h = Math.hypot(t[2], t[3]) || it.height || 10;
    if (prev && it.str) {
      if (Math.abs(t[5] - prev.t[5]) > h * 0.5) text += '\n';
      else if (t[4] - (prev.t[4] + prev.w) > h * 0.2) text += ' ';
    }
    if (it.str) { spans.push({ from: text.length, it, h }); text += it.str; prev = { t, w: it.width }; }
    if (it.hasEOL) { text += '\n'; prev = null; }
  }
  return { text, spans };
}

// Boxes (fractions of the page, so they fit any drawing size) over everything RULES finds
async function find(page) {
  const vp = page.getViewport({ scale: 1 });
  const { text, spans } = await pageText(page);
  const boxes = [];
  for (const [kind, re] of RULES) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) {
      let s = m.index, e = s + m[0].length;
      if (kind === 'code') {
        const tok = m[1];
        if (!/\d/.test(tok) || !/[a-z]/i.test(tok)) continue;
        s = m.index + m[0].lastIndexOf(tok); e = s + tok.length;
      }
      for (const { from, it, h } of spans) {
        const len = it.str.length, a = Math.max(s, from) - from, b = Math.min(e, from + len) - from;
        if (b <= a) continue;
        const x0 = it.transform[4] + it.width * (a / len), x1 = it.transform[4] + it.width * (b / len), y = it.transform[5];
        const [p, q, r, u] = vp.convertToViewportRectangle([x0, y - 0.28 * h, x1, y + 0.98 * h]);
        const pad = 2;
        boxes.push({ kind, x: (Math.min(p, r) - pad) / vp.width, y: (Math.min(q, u) - pad) / vp.height,
          w: (Math.abs(r - p) + 2 * pad) / vp.width, h: (Math.abs(u - q) + 2 * pad) / vp.height });
      }
    }
  }
  return { boxes, words: text.replace(/\s/g, '').length };
}

// Boxes over everything RULES finds in words read from a picture (ocr.js): [{from, to, x, y, w, h}]
export function boxesInWords(text, words) {
  const boxes = [];
  for (const [kind, re] of RULES) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) {
      let s = m.index, e = s + m[0].length;
      if (kind === 'code') {
        const tok = m[1];
        if (!/\d/.test(tok) || !/[a-z]/i.test(tok)) continue;
        s = m.index + m[0].lastIndexOf(tok); e = s + tok.length;
      }
      // one box per line of the match ("ext 2585" is two words but one thing to hide)
      let cur = null;
      for (const w of words) {
        if (w.to <= s || w.from >= e) continue;
        if (cur && Math.abs((w.y + w.h / 2) - (cur.y + cur.h / 2)) < Math.max(w.h, cur.h) * 0.6) {
          const x1 = Math.max(cur.x + cur.w, w.x + w.w), y1 = Math.max(cur.y + cur.h, w.y + w.h);
          cur.x = Math.min(cur.x, w.x); cur.y = Math.min(cur.y, w.y); cur.w = x1 - cur.x; cur.h = y1 - cur.y;
        } else { cur = { x: w.x, y: w.y, w: w.w, h: w.h }; boxes.push(Object.assign(cur, { kind, raw: true })); }
      }
    }
  }
  return boxes.map(({ raw, ...b }) => {
    const px = b.h * 0.25;                           // a little room round the letters
    return { ...b, x: b.x - px * 0.6, y: b.y - px, w: b.w + px * 1.2, h: b.h + px * 2 };
  });
}

// The new file: pages with boxes become pictures with the boxes painted in
async function build({ pdfjs, lib }, bytes, pdf, boxesByPage, scale = 2, quality = 0.85) {
  let doc, all = false;
  try { doc = await lib.PDFDocument.load(bytes, { updateMetadata: false }); }
  catch { doc = await lib.PDFDocument.create(); all = true; }   // e.g. a locked PDF: rebuild every page
  for (let i = 0; i < pdf.numPages; i++) {
    const boxes = boxesByPage[i] || [];
    if (!all && !boxes.length) continue;
    const page = await pdf.getPage(i + 1), vp = page.getViewport({ scale }), v1 = page.getViewport({ scale: 1 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    ctx.fillStyle = '#000';
    for (const b of boxes) ctx.fillRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    const img = await doc.embedJpg(await blob.arrayBuffer());
    if (!all) doc.removePage(i);
    const np = all ? doc.addPage([v1.width, v1.height]) : doc.insertPage(i, [v1.width, v1.height]);
    np.drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height });
  }
  // email and phone links anywhere in the file
  for (const p of doc.getPages()) {
    try {
      const annots = p.node.Annots();
      for (let k = (annots?.size() || 0) - 1; k >= 0; k--) {
        const a = annots.lookup(k, lib.PDFDict).lookup(lib.PDFName.of('A'));
        const uri = a instanceof lib.PDFDict ? a.lookup(lib.PDFName.of('URI')) : null;
        if (uri && /^(mailto|tel):/i.test(uri.decodeText ? uri.decodeText() : String(uri))) annots.remove(k);
      }
    } catch { /* an odd annotation: leave it */ }
  }
  doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]); doc.setCreator('Wilkipedia'); doc.setProducer('Wilkipedia');
  return doc.save();
}

// Read the finished file back and count anything RULES still finds (should be none)
async function leftover(pdfjs, out) {
  const pdf = await pdfjs.getDocument({ data: out.slice() }).promise;
  let n = 0;
  for (let i = 1; i <= pdf.numPages; i++) n += (await find(await pdf.getPage(i))).boxes.length;
  return n;
}

// For Feature tests (selftest.js): make a one-page PDF in memory and check all three kinds are found.
// Read-only: nothing is uploaded or saved.
export async function selfCheck() {
  const { pdfjs, lib } = await load();
  const doc = await lib.PDFDocument.create(), page = doc.addPage([612, 792]);
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  page.drawText('Email: teacher@scusd.net   Phone: 408-555-0100   Fall Code: AB12CD', { x: 40, y: 700, size: 11, font });
  const pdf = await pdfjs.getDocument({ data: await doc.save() }).promise;
  const kinds = new Set((await find(await pdf.getPage(1))).boxes.map((b) => b.kind));
  const missing = ['email', 'phone', 'code'].filter((k) => !kinds.has(k));
  if (missing.length) throw new Error(`didn’t find: ${missing.join(', ')}`);
  return 'finds emails, phone numbers and join codes';
}

// Opens the review sheet. Resolves with the cleaned File, or null if they cancel.
// `again` = {file, boxes} to reopen an earlier cleaning from the original with the same boxes.
export async function redactPdf(file, again = null) {
  const wrap = document.createElement('div');
  wrap.className = 'modal rd';
  wrap.innerHTML = `<div class="modal-card rd-card" role="dialog" aria-modal="true" aria-labelledby="rd-title">
      <div class="lang-top"><div><h2 id="rd-title">Hide the teacher’s contact details</h2>
        <p class="meta rd-sum" aria-live="polite">Reading ${esc(file.name)}…</p></div>
        <button type="button" class="icon-btn lang-x" data-close aria-label="Cancel">✕</button></div>
      <div class="rd-tools" hidden><button type="button" class="btn ghost small rd-draw" aria-pressed="false">＋ Hide something else</button>
        <span class="meta rd-tip">Tap a black box to show it again.</span></div>
      <div class="rd-pages"></div>
      <div class="r-actions"><button type="button" class="btn rd-ok" disabled>Use this copy</button><button type="button" class="btn ghost" data-close>Cancel</button></div>
    </div>`;
  document.body.append(wrap);
  const sum = $('.rd-sum', wrap), pagesEl = $('.rd-pages', wrap), ok = $('.rd-ok', wrap), drawBtn = $('.rd-draw', wrap);
  let done;
  const result = new Promise((r) => { done = r; });
  const close = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey); done(v); };
  const onKey = (e) => { if (e.key === 'Escape') close(null); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === wrap) close(null); });

  let L, pdf, bytes;
  const boxes = [];                                         // [{page, kind, x, y, w, h}]
  try {
    L = await load();
    bytes = new Uint8Array(await file.arrayBuffer());
    pdf = await L.pdfjs.getDocument({ data: bytes.slice() }).promise;   // pdf.js takes its copy to the worker
  } catch (e) {
    close(null);
    toast.bad(L ? 'That PDF couldn’t be opened. Try saving it again as a PDF.' : 'The tool that hides contact details didn’t load. Check your connection and pick the file again.');
    return result;
  }

  let words = 0, text = '', read = false;         // the syllabus's words, for suggested answers (syllabus.js)
  const paint = () => {
    for (const el of pagesEl.querySelectorAll('.rd-page')) {
      const i = Number(el.dataset.i);
      el.querySelectorAll('.rd-box:not(.rd-ghost)').forEach((b) => b.remove());
      boxes.forEach((b, k) => {
        if (b.page !== i) return;
        const d = document.createElement('button');
        d.type = 'button'; d.className = 'rd-box'; d.dataset.k = k;
        d.setAttribute('aria-label', `Hidden: ${WHAT[b.kind][0]}. Tap to show it again.`);
        Object.assign(d.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
        el.append(d);
      });
    }
    sum.textContent = boxes.length
      ? `We’ll black out ${describe(boxes)}${read ? ' (read from the picture, so check them)' : ''}. Anything else to hide?`
      : words < 20 * pdf.numPages
        ? 'We couldn’t read the words on these pages. Switch on “Hide something else” and drag a box over the teacher’s email and phone number.'
        : 'We didn’t find an email, phone number or join code. Look over the pages and hide anything we missed.';
  };

  // A scan or photo has no words for pdf.js: read them from the picture (ocr.js). Photos the site turned
  // into a PDF were read already (OCRED); `again` keeps the words from the first time.
  const ocred = OCRED.get(file) || again?.ocr || [];
  const ocrPages = [];
  let ocrFailed = false;
  for (let i = 0; i < pdf.numPages; i++) {
    const page = await pdf.getPage(i + 1);
    const found = again ? { boxes: again.boxes.filter((b) => b.page === i), words: 99 } : await find(page);
    let pageWords = (await pageText(page)).text;
    if (!again && found.words < 20 && !ocrFailed) {
      try {
        let r = ocred[i];
        if (!r) {
          sum.textContent = `Reading the words on page ${i + 1} of ${pdf.numPages}… (a scan takes a few seconds a page)`;
          const { readCanvas } = await import('./ocr.js');
          const big = page.getViewport({ scale: Math.min(3, 2000 / page.getViewport({ scale: 1 }).width) });
          const c = document.createElement('canvas');
          c.width = Math.ceil(big.width); c.height = Math.ceil(big.height);
          const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: cx, viewport: big }).promise;
          const got = await readCanvas(c, { turns: true });
          const { unturn } = await import('./ocr.js');
          r = { text: got.text, words: got.words.map((w) => ({ ...unturn(w, got.turn), from: w.from, to: w.to })) };
        }
        ocrPages[i] = r;
        pageWords = r.text;
        found.boxes = boxesInWords(r.text, r.words);
        found.words = r.text.replace(/\s/g, '').length;
        found.ocr = true;
      } catch { ocrFailed = true; }                // the reader didn't load: fall back to drawing boxes by hand
    } else if (again?.ocr?.[i]) { pageWords = again.ocr[i].text; ocrPages[i] = again.ocr[i]; }
    if (found.ocr) read = true;
    words += found.words;
    text += `${pageWords}\n`;
    boxes.push(...found.boxes.map((b) => ({ ...b, page: i })));
    const el = document.createElement('div');
    el.className = 'rd-page'; el.dataset.i = i;
    const v1 = page.getViewport({ scale: 1 }), cssW = Math.min(pagesEl.clientWidth || 600, 640);
    const vp = page.getViewport({ scale: (cssW * (window.devicePixelRatio || 1)) / v1.width });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    c.setAttribute('aria-label', `Page ${i + 1}`);
    el.style.aspectRatio = `${v1.width} / ${v1.height}`;
    el.append(c);
    pagesEl.append(el);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  $('.rd-tools', wrap).hidden = false;
  ok.disabled = false;
  paint();

  // Tap a box to show that spot again; with drawing on, drag to hide a new spot
  let drawing = false, start = null, ghost = null;
  drawBtn.addEventListener('click', () => {
    drawing = !drawing;
    drawBtn.setAttribute('aria-pressed', drawing);
    wrap.classList.toggle('rd-drawing', drawing);
  });
  pagesEl.addEventListener('click', (e) => {
    const b = e.target.closest('.rd-box:not(.rd-ghost)');
    if (!b || drawing) return;
    boxes.splice(Number(b.dataset.k), 1);
    paint();
  });
  const at = (e, el) => { const r = el.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  pagesEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.rd-page');
    if (!drawing || !el) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    start = { el, ...at(e, el) };
    ghost = document.createElement('div'); ghost.className = 'rd-box rd-ghost'; el.append(ghost);
  });
  pagesEl.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = at(e, start.el);
    Object.assign(ghost.style, { left: `${Math.min(p.x, start.x) * 100}%`, top: `${Math.min(p.y, start.y) * 100}%`,
      width: `${Math.abs(p.x - start.x) * 100}%`, height: `${Math.abs(p.y - start.y) * 100}%` });
  });
  pagesEl.addEventListener('pointerup', (e) => {
    if (!start) return;
    const p = at(e, start.el), b = { page: Number(start.el.dataset.i), kind: 'mark',
      x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
    ghost.remove(); start = null;
    if (b.w > 0.01 && b.h > 0.005) { boxes.push(b); paint(); }
  });

  ok.addEventListener('click', async () => {
    ok.disabled = true;
    sum.textContent = 'Making the cleaned copy…';
    try {
      if (!boxes.length) { CLEANED.set(file, { file, boxes: [], text, ocr: ocrPages }); close(file); return; }
      const byPage = {};
      for (const b of boxes) (byPage[b.page] ||= []).push(b);
      let out = await build(L, bytes, pdf, byPage);
      if (out.length > 5 * 1024 * 1024) out = await build(L, bytes, pdf, byPage, 1.4, 0.7);   // keep under the 5 MB limit
      const left = await leftover(L.pdfjs, out);
      const name = `${file.name.replace(/\.pdf$/i, '')} (contact details hidden).pdf`;
      const clean = new File([out], name, { type: 'application/pdf' });
      CLEANED.set(clean, { file, boxes: boxes.map((b) => ({ ...b })), left, text, ocr: ocrPages });
      close(clean);
    } catch (e) {
      ok.disabled = false;
      paint();
      toast.bad('The cleaned copy couldn’t be made. Try again, or save the syllabus as a new PDF first.');
    }
  });
  return result;
}
