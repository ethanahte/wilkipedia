// Vocabulary map (courses/<slug>/vocab-map/, built by build_vocab_maps in build.py; Ethan 2026-12-02).
// A class's vocabulary as a tree you open branch by branch: groups are pills, terms have a checkbox
// ("I know this", kept in this browser), and dashed lines show connections across branches. Clicking a
// term opens its definition in the side panel; linked words in a definition jump to that term.
// Data: data/vocab/<slug>.json via the page data (outline, xlinks, defs). No libraries: the layout,
// pan and zoom are hand-written.

import { initHeader, $, esc, lessMotion, toast } from './ui.js';
import { mountCards } from './flashcards.js';
import { mountQuiz } from './vocabquiz.js';

initHeader();                          // header, theme and account; the map needs no account
const data = JSON.parse($('#page-data').textContent);
const SVGNS = 'http://www.w3.org/2000/svg';

/* ---------- the tree ---------- */
let uid = 0;
function parse(src) {
  const root = { name: '', children: [] };
  const stack = [{ depth: -1, node: root }];
  for (const raw of src.split('\n')) {
    if (!raw.trim()) continue;
    const depth = raw.match(/^ */)[0].length / 2;
    let t = raw.trim(), link = null, group = false;
    const m = t.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (m) { link = m[1]; t = m[2]; }
    if (t.startsWith('# ')) { group = true; t = t.slice(2); }
    t = t.replace(/\*$/, '').trim();
    const node = { id: uid++, name: t, link, group, children: [] };
    while (stack[stack.length - 1].depth >= depth) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ depth, node });
  }
  return root.children[0];
}
const ROOT = parse(data.outline);
const ALL = [];
(function walk(n, parent, unit, depth) {
  n.parent = parent; n.unit = unit; n.depth = depth; ALL.push(n);
  n.children.forEach((c, i) => walk(c, n, depth === 0 ? i : unit, depth + 1));
})(ROOT, null, -1, 0);
const UNITS = ROOT.children;
const byId = new Map(ALL.map((n) => [n.id, n]));
const byName = new Map();
for (const n of ALL) { const k = n.name.toLowerCase(); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(n); }
const isTerm = (n) => !n.group;
const termSet = (n, set) => { if (isTerm(n)) set.add(n.name); n.children.forEach((c) => termSet(c, set)); return set; };
for (const n of ALL) { const s = new Set(); n.children.forEach((c) => termSet(c, s)); n.below = [...s]; }
const allTerms = [...termSet(ROOT, new Set())];

// connections across branches, plus a term that appears in two places
const CONNS = new Map(ALL.map((n) => [n.id, []]));
for (const [a, phrase, b] of data.xlinks) {
  const A = byName.get(a.toLowerCase())?.[0], B = byName.get(b.toLowerCase())?.[0];
  if (!A || !B) continue;
  CONNS.get(A.id).push({ other: B, from: A, to: B, phrase });
  CONNS.get(B.id).push({ other: A, from: A, to: B, phrase });
}
for (const list of byName.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
  CONNS.get(list[i].id).push({ other: list[j], from: list[i], to: list[j], phrase: 'also appears in', dup: true });
  CONNS.get(list[j].id).push({ other: list[i], from: list[j], to: list[i], phrase: 'also appears in', dup: true });
}

// definitions
const DEF_BY_ID = new Map(), DEF_BY_LABEL = new Map();
for (const [id, label, unit, kind, h] of data.defs) {
  const d = { id, label, unit, kind, h };
  DEF_BY_ID.set(id, d);
  const k = label.toLowerCase();
  if (!DEF_BY_LABEL.has(k)) DEF_BY_LABEL.set(k, []);
  DEF_BY_LABEL.get(k).push(d);
}
const sameUnit = (list, unit) => list && (list.find((x) => x.unit === unit) || list[0]);
const defFor = (n) => { if (n.depth < 2) return null; const d = sameUnit(DEF_BY_LABEL.get(n.name.toLowerCase()), n.unit); return d?.h ? d : null; };
const nodeForDef = (id) => { const d = DEF_BY_ID.get(id); return d ? sameUnit(byName.get(d.label.toLowerCase())?.filter((x) => x.depth >= 2), d.unit) || null : null; };

/* ---------- terms you know (this browser only) ---------- */
const KEY = `wilkipedia-vocab-${data.course}`;
let known = new Set();
try { known = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* storage blocked */ }
const saveKnown = () => { try { localStorage.setItem(KEY, JSON.stringify([...known])); } catch { /* storage blocked */ } };

/* ---------- state ---------- */
const startOpen = () => new Set(ALL.filter((n) => n.depth <= 1).map((n) => n.id));
let open = startOpen(), hideKnown = false, selected = null, focusId = null;
let view = { x: 0, y: 0, k: 1 };
let shown = new Map();                 // id → laid-out node

/* ---------- measuring and layout ---------- */
const ctx = document.createElement('canvas').getContext('2d');
let FAM = getComputedStyle(document.body).fontFamily;
const FONT = { root: () => `700 16px ${FAM}`, pill: () => `600 13px ${FAM}`, term: () => `400 13px ${FAM}`, badge: () => `600 11px ${FAM}`, link: () => `italic 400 11px ${FAM}` };
const mcache = new Map();
const measure = (text, f) => { const font = FONT[f](); const k = font + text; if (!mcache.has(k)) { ctx.font = font; mcache.set(k, ctx.measureText(text).width); } return mcache.get(k); };
const kind = (n) => (n.depth === 0 ? 'root' : n.depth === 1 ? 'unit' : n.group ? 'pill' : 'term');
const hidden = (c) => hideKnown && isTerm(c) && !c.children.length && known.has(c.name);
const kids = (n) => (open.has(n.id) ? n.children.filter((c) => !hidden(c)) : []);
const ROWH = { root: 46, unit: 38, pill: 32, term: 25 };

function parts(n) {
  const k = kind(n);
  const tw = measure(n.name, k === 'root' ? 'root' : k === 'term' ? 'term' : 'pill');
  let x = k === 'term' ? 19 : 12;
  const textX = x; x += tw;
  let badge = null, badgeX = null;
  if (n.children.length) { badge = open.has(n.id) ? '−' : `+${n.below.length}`; x += 8; badgeX = x; x += measure(badge, 'badge'); }
  x += k === 'term' ? 4 : 12;
  return { k, tw, textX, badge, badgeX, w: x, h: k === 'root' ? 34 : k === 'unit' ? 28 : k === 'pill' ? 26 : 20 };
}

function layout() {
  const list = [], maxW = [], gap = [];
  (function collect(n) {
    n.p = parts(n); list.push(n);
    maxW[n.depth] = Math.max(maxW[n.depth] || 0, n.p.w);
    if (n.depth > 0) gap[n.depth] = Math.max(gap[n.depth] || 56, n.link ? measure(n.link, 'link') + 26 : 0);
    kids(n).forEach(collect);
  })(ROOT);
  const col = [0];
  for (let i = 1; i < maxW.length; i++) col[i] = col[i - 1] + maxW[i - 1] + gap[i];
  let cursor = 0, prevParent = null;
  (function place(n) {
    n.x = col[n.depth];
    const k = kids(n);
    if (!k.length) {
      if (prevParent && prevParent !== n.parent) cursor += 12;      // a little air between branches
      n.y = cursor + ROWH[n.p.k] / 2; cursor += ROWH[n.p.k]; prevParent = n.parent;
    } else {
      k.forEach(place);
      n.y = (k[0].y + k[k.length - 1].y) / 2;
    }
  })(ROOT);
  shown = new Map(list.map((n) => [n.id, n]));
  return list;
}

/* ---------- drawing ---------- */
const svg = $('#vm-svg'), g = document.createElementNS(SVGNS, 'g');
svg.appendChild(g);
const stage = $('#vm-stage'), panel = $('#vm-panel');
const curve = (x1, y1, x2, y2) => { const m = (x1 + x2) / 2; return `M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`; };

function render() {
  const list = layout();
  let edges = '', labels = '', nodes = '', xl = '';
  for (const n of list) {
    if (!n.parent) continue;
    const p = n.parent;
    edges += `<path class="vm-edge u${n.unit}" d="${curve(p.x + p.p.w, p.y, n.x - 2, n.y)}"/>`;
    if (n.link) labels += `<text class="vm-elabel" x="${n.x - 10}" y="${n.y - 6}" text-anchor="end">${esc(n.link)}</text>`;
  }
  for (const n of list) {
    const p = n.p, cls = ['vm-node', `u${n.unit}`, p.k];
    if (n.id === selected) cls.push('sel');
    if (isTerm(n) && known.has(n.name)) cls.push('known');
    let inner = `<title>${esc(n.name)}</title>`;
    if (p.k === 'term') {
      if (n.id === selected) inner += `<rect class="vm-hl" x="${p.textX - 5}" y="-11" width="${p.w - p.textX + 6}" height="22" rx="4"/>`;
      inner += `<rect class="vm-focus" x="-4" y="-12" width="${p.w + 6}" height="24" rx="5"/>`
        + `<g class="vm-box"><rect class="vm-boxhit" x="-5" y="-11" width="22" height="22"/><rect class="vm-boxr" x="0" y="-6.5" width="13" height="13" rx="3"/>`
        + (known.has(n.name) ? '<path class="vm-tick" d="M3 0.3 L5.6 3 L10.2 -2.8"/>' : '') + '</g>'
        + `<text class="vm-t" x="${p.textX}" dy="0.35em">${esc(n.name)}</text>`;
    } else {
      inner += `<rect class="vm-pill" x="0" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="${p.k === 'root' ? 8 : 6}"/>`
        + `<rect class="vm-focus" x="-3" y="${-p.h / 2 - 3}" width="${p.w + 6}" height="${p.h + 6}" rx="8"/>`
        + `<text class="vm-t" x="${p.textX}" dy="0.35em">${esc(n.name)}</text>`;
    }
    if (p.badge) inner += `<text class="vm-badge" x="${p.badgeX}" dy="0.35em">${p.badge}</text>`;
    nodes += `<g class="${cls.join(' ')}" transform="translate(${n.x},${n.y})" tabindex="0" role="button" data-id="${n.id}" aria-label="${esc(ariaLabel(n))}">${inner}</g>`;
  }
  if (selected != null && shown.has(selected)) {
    const a = shown.get(selected);
    for (const c of CONNS.get(selected)) {
      const b = shown.get(c.other.id); if (!b) continue;
      const ax = a.x + a.p.w, ay = a.y, bx = b.x + b.p.w, by = b.y;
      const cx = Math.max(ax, bx) + 70 + 0.12 * Math.abs(ay - by);
      xl += `<path class="vm-xl" d="M${ax},${ay} C${cx},${ay} ${cx},${by} ${bx},${by}"/>`
        + `<text class="vm-xlabel" x="${0.75 * cx + 0.125 * (ax + bx) + 6}" y="${(ay + by) / 2}" dy="0.35em">${esc(c.phrase)}</text>`;
    }
  }
  g.innerHTML = `<g>${edges}${labels}</g><g>${nodes}</g><g>${xl}</g>`;
  apply();
  if (focusId != null && stage.contains(document.activeElement)) g.querySelector(`[data-id="${focusId}"]`)?.focus({ preventScroll: true });
  paintProgress();
}
function ariaLabel(n) {
  let s = n.name;
  if (isTerm(n)) s += known.has(n.name) ? ', known' : ', not ticked';
  if (n.children.length) s += open.has(n.id) ? ', open' : `, closed, ${n.below.length} terms inside`;
  return s;
}

/* ---------- pan and zoom ---------- */
const apply = () => g.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
const clampK = (k) => Math.min(2.6, Math.max(0.12, k));
let anim = 0;
function animateTo(to) {
  cancelAnimationFrame(anim);
  if (lessMotion()) { view = to; apply(); return; }
  const from = { ...view }, t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / 420), e = 1 - (1 - t) ** 3;
    view = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e };
    apply();
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
function area() {
  const r = svg.getBoundingClientRect(), wide = r.width > 760, sheet = !panel.hidden;
  return { w: r.width - (sheet && wide ? 360 : 0), h: r.height - (sheet && !wide ? r.height * 0.5 : 0) };
}
function fitBox(b, maxK, now) {
  const { w, h } = area();
  const k = clampK(Math.min(maxK, (w - 48) / Math.max(1, b.w), (h - 48) / Math.max(1, b.h)));
  const to = { k, x: (w - b.w * k) / 2 - b.x * k, y: (h - b.h * k) / 2 - b.y * k };
  if (now) { view = to; apply(); } else animateTo(to);
}
function boxOf(list) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const n of list) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x + n.p.w + 40); y0 = Math.min(y0, n.y - 18); y1 = Math.max(y1, n.y + 18); }
  return { x: x0 - 20, y: y0, w: x1 - x0 + 20, h: y1 - y0 };
}
const fitAll = (now) => fitBox(boxOf([...shown.values()]), 1.25, now);
function inView(n) {
  const { w, h } = area(), sx = view.x + n.x * view.k, ex = view.x + (n.x + n.p.w) * view.k, sy = view.y + n.y * view.k;
  return sx > 0 && ex < w && sy > 10 && sy < h - 10;
}
function keepInPlace(n, fn) {
  const before = shown.get(n.id) && { x: n.x, y: n.y };
  fn(); render();
  if (before && shown.has(n.id)) { view.x += (before.x - n.x) * view.k; view.y += (before.y - n.y) * view.k; apply(); }
}

const pointers = new Map();
let panStart = null, moved = false, pinch = null;
svg.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = false;
  if (pointers.size === 1) panStart = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], r = svg.getBoundingClientRect();
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, x: view.x, y: view.y };
  }
});
svg.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()], k = clampK(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
    view = { k, x: pinch.cx - (pinch.cx - pinch.x) * (k / pinch.k), y: pinch.cy - (pinch.cy - pinch.y) * (k / pinch.k) };
    moved = true; apply(); return;
  }
  if (!panStart) return;
  const dx = e.clientX - panStart.px, dy = e.clientY - panStart.py;
  if (!moved && Math.hypot(dx, dy) < 5) return;
  if (!moved) { moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('panning'); }
  cancelAnimationFrame(anim);
  view.x = panStart.x + dx; view.y = panStart.y + dy; apply();
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) { panStart = null; svg.classList.remove('panning'); }
};
svg.addEventListener('pointerup', endPointer);
svg.addEventListener('pointercancel', endPointer);
svg.addEventListener('wheel', (e) => {
  e.preventDefault();
  cancelAnimationFrame(anim);
  const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const k = clampK(view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)));
  view = { k, x: mx - (mx - view.x) * (k / view.k), y: my - (my - view.y) * (k / view.k) };
  apply();
}, { passive: false });

/* ---------- actions ---------- */
const openPath = (n) => { for (let p = n.parent; p; p = p.parent) open.add(p.id); };
function activate(n) {
  keepInPlace(n, () => {
    if (n.children.length) open.has(n.id) ? open.delete(n.id) : open.add(n.id);
    selected = n.id;
    CONNS.get(n.id).forEach((c) => openPath(c.other));
  });
  showPanel(n);
  const pts = [n, ...CONNS.get(n.id).map((c) => c.other)].filter((x) => shown.has(x.id));
  if (pts.length > 1 && pts.some((x) => !inView(x))) fitBox(boxOf(pts), 1.1);
}
function reveal(n) {
  openPath(n);
  selected = n.id;
  CONNS.get(n.id).forEach((c) => openPath(c.other));
  if (hidden(n)) { hideKnown = false; syncHide(); }
  render(); showPanel(n);
  const pts = [n, ...CONNS.get(n.id).map((c) => c.other)].filter((x) => shown.has(x.id));
  fitBox(boxOf(pts), 1.2);
}
function toggleKnown(n) {
  if (!isTerm(n)) return;
  known.has(n.name) ? known.delete(n.name) : known.add(n.name);
  saveKnown(); render();
  if (selected != null) showPanel(byId.get(selected));
}
svg.addEventListener('click', (e) => {
  if (moved) return;
  const el = e.target.closest('.vm-node'); if (!el) return;
  const n = byId.get(+el.dataset.id); focusId = n.id;
  if (e.target.closest('.vm-box')) toggleKnown(n); else activate(n);
});
svg.addEventListener('keydown', (e) => {
  const el = e.target.closest('.vm-node'); if (!el) return;
  const n = byId.get(+el.dataset.id); focusId = n.id;
  if (e.key === 'Enter') { e.preventDefault(); activate(n); }
  else if (e.key === ' ') { e.preventDefault(); isTerm(n) ? toggleKnown(n) : activate(n); }
});

/* ---------- the side panel ---------- */
const trail = (n) => { const t = []; for (let p = n.parent; p && p.depth >= 1; p = p.parent) t.unshift(p.name); return t; };
const tick = (n) => (isTerm(n) && known.has(n.name) ? '<span class="ck" aria-label="known">✓</span>' : '<span class="ck"></span>');
function showPanel(n) {
  panel.className = `vm-panel u${n.unit}`;
  const tr = trail(n), def = defFor(n), cs = CONNS.get(n.id);
  let h = '<button class="vm-close" type="button" aria-label="Close">×</button>';
  h += `<p class="vm-crumb">${esc(n.depth === 0 ? 'All three parts' : tr.join(' › ') || 'Overview')}</p><h2>${esc(n.name)}</h2>`;
  if (n.below.length) { const k = n.below.filter((x) => known.has(x)).length; h += `<p class="vm-meta">${k} of ${n.below.length} terms below known</p>`; }
  if (def) h += `<div class="vm-def">${def.h}</div>`;
  if (isTerm(n)) h += `<button class="btn ghost vm-know" type="button" aria-pressed="${known.has(n.name)}">${known.has(n.name) ? '✓ I know this' : 'I know this'}</button>`;
  if (n.parent) h += `<h3>Sits under</h3><ul><li><button class="vm-go" type="button" data-go="${n.parent.id}"><span class="ck"></span><span><b>${esc(n.parent.name)}</b>${n.link ? ` <em>${esc(n.link)}</em> ${esc(n.name)}` : ''}</span></button></li></ul>`;
  if (cs.length) {
    h += '<h3>Connects to</h3><ul>' + cs.map((c) => `<li><button class="vm-go" type="button" data-go="${c.other.id}">${tick(c.other)}<span>${esc(c.from.name)} <em>${esc(c.phrase)}</em> <b>${esc(c.to.name)}</b>${c.dup ? ` <em>(${esc(trail(c.other)[0] || '')})</em>` : ''}</span></button></li>`).join('') + '</ul>';
  }
  if (n.children.length) {
    h += `<h3>Inside (${n.children.length})</h3><ul>` + n.children.map((c) => `<li><button class="vm-go" type="button" data-go="${c.id}">${tick(c)}<span>${c.group ? `<b>${esc(c.name)}</b>` : esc(c.name)}</span></button></li>`).join('') + '</ul>';
  }
  panel.innerHTML = h;
  panel.hidden = false;
  panel.scrollTop = 0;
  $('.vm-close', panel).onclick = closePanel;
  const kb = $('.vm-know', panel); if (kb) kb.onclick = () => toggleKnown(n);
  panel.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => reveal(byId.get(+b.dataset.go)); });
  panel.querySelectorAll('.vm-def a[data-id]').forEach((a) => {
    const target = nodeForDef(a.dataset.id);
    if (target && target !== n) { a.href = '#'; a.onclick = (e) => { e.preventDefault(); reveal(target); }; } else a.classList.add('plain');
  });
}
function closePanel() { panel.hidden = true; selected = null; render(); }

/* ---------- progress, search, tools ---------- */
function paintProgress() {
  $('#vm-progress').innerHTML = UNITS.map((u, i) => {
    const k = u.below.filter((x) => known.has(x)).length, t = u.below.length;
    return `<div class="vm-prog u${i}"><span><b>${esc(u.name.split(' · ')[0])}</b> ${k}/${t}</span><span class="vm-meter"><i style="width:${(100 * k / t).toFixed(1)}%"></i></span></div>`;
  }).join('');
}
const q = $('#vm-q'), res = $('#vm-results');
let hits = [], hi = 0;
function search() {
  const s = q.value.trim().toLowerCase();
  if (!s) { res.hidden = true; hits = []; return; }
  hits = ALL.filter((n) => n.depth > 0 && n.name.toLowerCase().includes(s))
    .sort((a, b) => (b.name.toLowerCase().startsWith(s) - a.name.toLowerCase().startsWith(s)) || a.name.length - b.name.length).slice(0, 8);
  hi = 0;
  res.innerHTML = hits.length ? hits.map((n, i) => `<li><button type="button" class="u${n.unit}${i === hi ? ' on' : ''}" data-i="${i}"><span>${esc(n.name)}</span><small>${esc((UNITS[n.unit] || ROOT).name.split(' · ')[0])}</small></button></li>`).join('')
    : `<li class="vm-none">No term matches “${esc(q.value.trim())}”.</li>`;
  res.hidden = false;
  res.querySelectorAll('button').forEach((b) => { b.onmousedown = (e) => { e.preventDefault(); pick(+b.dataset.i); }; });
}
function pick(i) { const n = hits[i]; if (!n) return; res.hidden = true; q.value = n.name; q.blur(); reveal(n); }
q.addEventListener('input', search);
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); pick(hi); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); if (!hits.length) return;
    hi = (hi + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    res.querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', j === hi));
  } else if (e.key === 'Escape') res.hidden = true;
});
q.addEventListener('blur', () => setTimeout(() => { res.hidden = true; }, 120));

const hideBtn = $('#vm-hide');
const syncHide = () => hideBtn.setAttribute('aria-pressed', String(hideKnown));
hideBtn.onclick = () => { hideKnown = !hideKnown; syncHide(); render(); if (hideKnown && !known.size) toast.info('Tick the box next to a term once you know it, and it hides here.'); };
$('#vm-open').onclick = () => { ALL.forEach((n) => n.children.length && open.add(n.id)); render(); fitAll(); };
$('#vm-close').onclick = () => { open = startOpen(); render(); fitAll(); };
$('#vm-fit').onclick = () => fitAll();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && document.activeElement !== q) closePanel(); });

/* ---------- start ---------- */
// The page opens on the flashcards (Ethan 2026-12-13); the map is drawn the first time its tab is shown, since a
// hidden stage has no size to fit to. Both read the same "known" list, so each refreshes when the other changes it.
let started = false;
function startMap() {
  try { known = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* storage blocked */ }
  if (started) { render(); return; }
  started = true;
  $('#vm-count').textContent = `${allTerms.length} terms`;
  stage.classList.add('ready');
  render(); fitAll(true);
  document.fonts?.ready.then(() => { FAM = getComputedStyle(document.body).fontFamily; mcache.clear(); render(); fitAll(true); });
}
const deck = data.cards ? mountCards({ cards: data.cards, units: data.units, KEY, lang: data.lang }) : null;
let quiz = false;   // the quiz is drawn the first time its tab is opened
const TABS = { cards: [$('#vt-cards'), $('#vp-cards')], quiz: [$('#vt-quiz'), $('#vp-quiz')], map: [$('#vt-map'), $('#vp-map')] };
function show(which, push) {
  for (const [k, [t, p]] of Object.entries(TABS)) { t.setAttribute('aria-selected', String(k === which)); p.hidden = k !== which; }
  if (which === 'map') startMap();
  else if (which === 'quiz') { if (!quiz && data.cards) { mountQuiz({ cards: data.cards, units: data.units, KEY, lang: data.lang, el: $('#vp-quiz'), xlinks: data.xlinks }); quiz = true; } }
  else deck?.refresh();
  if (push) history.replaceState(null, '', which === 'cards' ? location.pathname + location.search : '#' + which);
}
TABS.cards[0].onclick = () => show('cards', true);
TABS.map[0].onclick = () => show('map', true);
TABS.quiz[0].onclick = () => show('quiz', true);
show(location.hash === '#map' ? 'map' : location.hash === '#quiz' ? 'quiz' : 'cards');
