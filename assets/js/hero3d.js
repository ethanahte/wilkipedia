// The 3D campus behind the home page's cover (Ethan 2026-12-12): the floating island turns
// slowly behind the title; a drag turns it; a click flies you in. Everything on the page
// bursts outward past the edges of the screen, as if you were flying forward through it,
// while the camera dives down into the quad. "← Wilkipedia" (or the browser's Back) flies
// back out and the page falls back into place.
//
// The campus runs in its own frame (campus/?hero=day|night: no buttons, no keys, no zoom,
// see main.js `hero()`), so its keys and styles never touch this page. Computers only: on
// phones, with Save-Data, or without WebGL 2 the line drawing stays. It pauses whenever
// the cover is scrolled away or the tab is hidden.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};
const still = () => document.documentElement.dataset.motion === 'reduce'
  || (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);

export function canHero3d() {
  if (!matchMedia('(pointer: fine) and (min-width: 900px)').matches) return false;
  if (navigator.connection?.saveData) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

export function mountHero3d(root) {
  const hx = $('.hx');
  if (!hx || !canHero3d()) return;
  const f = document.createElement('iframe');
  f.className = 'campus-bg';
  f.title = 'Wilcox campus in 3D';
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.src = `${root}campus/?hero=${isDark() ? 'night' : 'day'}${still() ? '&still' : ''}`;
  document.body.prepend(f);
  // The browser's rubber band at the page's edges must show paper, never the island behind (Ethan 2026-12-13). At the
  // very top the frame is part of the page (absolute at 0, the same place as fixed there, so nothing jumps), so a pull
  // down moves it with the page and paper shows above; scrolled down it is fixed again. Past the cover it is hidden,
  // so a pull past the bottom shows the page's own background.
  const top = () => f.classList.toggle('at-top', scrollY <= 0 && !document.body.classList.contains('in-3d'));
  addEventListener('scroll', top, { passive: true });
  top();
  const send = (cmd, extra = {}) => f.contentWindow?.postMessage({ cmd, ...extra }, location.origin);

  // (no "drag to look around / click to fly in" hint: people find it on their own, Ethan 2026-12-13)

  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== f.contentWindow) return;
    const wk = e.data?.wk;
    if (wk === 'ready') { f.classList.add('on'); document.body.classList.add('has-3d'); run(); }
    // a press on the island is a press outside every open dropdown: the page never sees it, so pass it on
    else if (wk === 'down') document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    else if (wk === 'enter') enter();
    else if (wk === 'exit') { if (history.state?.campus) history.back(); else leave(); }
  });

  // only draw while the cover can be seen
  let seen = true;
  const run = () => send('run', { on: !document.hidden && (seen || document.body.classList.contains('in-3d')) });
  const show = () => { f.classList.toggle('away', !seen && !document.body.classList.contains('in-3d')); top(); };
  new IntersectionObserver(([en]) => { seen = en.isIntersecting; run(); show(); }).observe(hx);
  new MutationObserver(show).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', run);
  new MutationObserver(() => send('night', { on: isDark() })).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ── flying in: the page bursts outward ──
  // Every separate thing goes its own way (Ethan 2026-12-13: "every button, every shape… each letter"): the page is
  // copied into a layer of loose pieces, each letter of every word (the search box's placeholder too), each icon and
  // each box (a button's, the search field's, the chip's) on its own, while the real page waits hidden underneath.
  // Nothing in the page itself is cut up, so its live text (the countdown) carries on. Paths are uneven on purpose:
  // each piece its own angle off the line from the middle, its own distance, spin, tumble, size, blur, timing and
  // curve, and the way back is drawn fresh, not the way out played backwards.
  const ROOTS = 'header.site .bar, .hx-live, .hx-title, .hx-search, body > .fab, .cookie-note, #announce:not([hidden])';
  const WHOLE = '.hx-sheet, footer.site';
  const onScreen = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const clear = (c) => !c || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
  let layer = null, hidden = [], anims = [], busy = false;

  function dropLayer() { if (layer) { layer.remove(); layer = null; } }
  function snapshot() {
    dropLayer();
    layer = document.createElement('div');
    layer.className = 'hx-shards';
    const out = [];
    let op = 1;   // (the opacity a piece inherits, e.g. the hint's)
    const put = (el, r, small) => {
      Object.assign(el.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: 0 });
      layer.append(el); out.push({ el, r, small, op });
    };
    const letter = (ch, cs, extra) => {
      const s = document.createElement('span');
      s.textContent = ch; s.className = 'hx-sh-t';
      Object.assign(s.style, { font: cs.font, color: cs.color, textTransform: cs.textTransform || 'none', textShadow: cs.textShadow || 'none' }, extra);
      return s;
    };
    const visit = (el) => {
      if (el.matches('.menu, .results-pop, [hidden], script, template')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return;
      const r = el.getBoundingClientRect(), op0 = op;
      op *= parseFloat(cs.opacity);
      try { inside(el, cs, r); } finally { op = op0; }
    };
    const inside = (el, cs, r) => {
      if (el instanceof SVGSVGElement) {
        if (onScreen(r)) { const c = el.cloneNode(true); c.style.color = cs.color; c.removeAttribute('class'); put(c, r, true); }
        return;
      }
      const box = !clear(cs.backgroundColor) || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0
        || parseFloat(cs.borderBottomWidth) > 0 || cs.boxShadow !== 'none';
      if (box && cs.display !== 'inline' && onScreen(r)) {
        const d = document.createElement('div');
        for (const k of ['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderRadius', 'boxShadow', 'backdropFilter'])
          d.style[k] = cs[k];
        d.style.boxSizing = 'border-box';
        put(d, r, r.width * r.height < 1600);
      }
      if (el.tagName === 'INPUT') {   // a placeholder has no range to measure: lay its letters out with the font
        const text = el.value || el.placeholder, color = (el.value ? cs : getComputedStyle(el, '::placeholder')).color;
        const g = document.createElement('canvas').getContext('2d'); g.font = cs.font;
        const h = parseFloat(cs.fontSize) * 1.25, y = r.top + (r.height - h) / 2;
        let x = r.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        for (const ch of text) {
          const w = g.measureText(ch).width;
          if (ch.trim()) put(letter(ch, { font: cs.font, color }, { lineHeight: `${h}px` }), { left: x, top: y, width: w, height: h }, true);
          x += w;
        }
        return;
      }
      for (const n of el.childNodes) {
        if (n.nodeType === 1) visit(n);
        else if (n.nodeType === 3 && n.textContent.trim()) {
          const rg = document.createRange(), t = n.textContent;
          for (let k = 0; k < t.length; k++) {
            if (!t[k].trim()) continue;
            rg.setStart(n, k); rg.setEnd(n, k + 1);
            const cr = rg.getBoundingClientRect();
            if (onScreen(cr)) put(letter(t[k], cs, { lineHeight: `${cr.height}px`, webkitTextFillColor: cs.webkitTextFillColor }), cr, true);
          }
        }
      }
    };
    const roots = $$(ROOTS).filter((el) => onScreen(el.getBoundingClientRect()));
    for (const el of roots) visit(el);
    document.body.append(layer);
    hidden = roots.map((el) => [el, el.style.visibility]);
    for (const [el] of hidden) el.style.visibility = 'hidden';
    const whole = $$(WHOLE).filter((el) => onScreen(el.getBoundingClientRect())).map((el) => ({ el, r: el.getBoundingClientRect(), small: false, op: 1 }));
    return [...out, ...whole];
  }
  function restore() {
    for (const [el, v] of hidden) el.style.visibility = v;
    hidden = [];
    dropLayer();
  }

  const EASE = ['cubic-bezier(.55, 0, .8, .2)', 'cubic-bezier(.7, 0, .9, .4)', 'cubic-bezier(.4, 0, .9, .1)', 'cubic-bezier(.3, -0.3, .8, .2)'];
  const BACK = ['cubic-bezier(.15, .8, .25, 1)', 'cubic-bezier(.2, .6, .3, 1)', 'cubic-bezier(.1, .9, .3, 1.08)', 'cubic-bezier(.3, .7, .2, 1)'];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  // a piece's far-away pose: off the screen, its own way
  const away = ({ r, small }) => {
    const cx = innerWidth / 2, cy = innerHeight * 0.45, far = Math.hypot(innerWidth, innerHeight);
    let dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
    const l = Math.hypot(dx, dy);
    let a = l < 20 ? Math.random() * Math.PI * 2 : Math.atan2(dy, dx);
    a += (Math.random() - 0.5) * (small ? 2.4 : 1.2);   // up to ±70° off the line from the middle
    dx = Math.cos(a); dy = Math.sin(a);
    const d = far * (0.5 + Math.pow(Math.random(), 0.7) * 1.3) + l * 0.5;
    const wob = (Math.random() - 0.5) * far * 0.35;   // a curve sideways on the way
    const spin = (Math.random() - 0.5) * (small ? 900 : 140), tx = (Math.random() - 0.5) * (small ? 540 : 60), ty = (Math.random() - 0.5) * (small ? 540 : 60);
    const sc = small ? 0.4 + Math.random() * 3.2 : 1.2 + Math.random() * 1.4;
    const end = `translate(${dx * d - dy * wob}px, ${dy * d + dx * wob}px) rotate(${spin}deg) rotateX(${tx}deg) rotateY(${ty}deg) scale(${sc})`;
    const o = 0.2 + Math.random() * 0.3, f = 0.1 + Math.random() * 0.2;
    const mid = `translate(${dx * d * f - dy * wob * 0.7}px, ${dy * d * f + dx * wob * 0.7}px) rotate(${spin * 0.25}deg) scale(${1 + (sc - 1) * 0.2})`;
    return { end, mid, o, blur: 2 + Math.random() * 10 };
  };
  const flyOut = (p) => {
    const a = away(p);
    return p.el.animate([
      { transform: 'none', opacity: p.op, filter: 'blur(0)' },
      { transform: a.mid, opacity: p.op, filter: 'blur(0)', offset: a.o },
      { transform: a.end, opacity: 0, filter: `blur(${a.blur}px)` },
    ], { duration: 700 + Math.random() * 750, delay: Math.random() * (p.small ? 320 : 160), easing: pick(EASE), fill: 'both' });
  };
  const flyBack = (p, wait) => {
    const a = away(p);
    return p.el.animate([
      { transform: a.end, opacity: 0, filter: `blur(${a.blur}px)` },
      { transform: a.mid, opacity: p.op, filter: 'blur(0)', offset: 1 - a.o * 0.6 },
      { transform: 'none', opacity: p.op, filter: 'blur(0)' },
    ], { duration: 800 + Math.random() * 800, delay: wait + Math.random() * (p.small ? 480 : 260), easing: pick(BACK), fill: 'both' });
  };
  const settle = () => { anims.forEach((a) => a.cancel()); anims = []; restore(); document.body.classList.remove('bursting'); busy = false; };

  function enter() {
    if (busy || document.body.classList.contains('in-3d')) return;
    busy = true;
    anims = still() ? [] : snapshot().map(flyOut);
    document.body.classList.add('in-3d', 'bursting');
    history.pushState({ campus: 1 }, '');
    send('enter');
    // the frame comes forward (and takes the keys) once the page has flown out past the edges
    setTimeout(() => { f.classList.add('live'); f.focus(); document.body.classList.remove('bursting'); busy = false; }, still() ? 0 : 1600);
  }
  function leave() {
    if (!document.body.classList.contains('in-3d')) return;
    busy = true;
    send('exit');
    anims.forEach((a) => a.cancel()); anims = []; restore();
    document.body.classList.remove('in-3d');
    f.classList.remove('live');
    document.body.classList.add('bursting');
    if (still()) { settle(); run(); return; }
    // the pieces fall back into place, each its own way, as the camera rises
    anims = snapshot().map((p) => flyBack(p, 700));
    Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(settle);
    run();
  }
  addEventListener('popstate', () => { if (document.body.classList.contains('in-3d')) leave(); });
}
