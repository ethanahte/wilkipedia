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
  f.src = `${root}campus/?hero=${isDark() ? 'night' : 'day'}`;
  document.body.prepend(f);
  const send = (cmd, extra = {}) => f.contentWindow?.postMessage({ cmd, ...extra }, location.origin);

  // a hint, once it's there to drag
  const hint = document.createElement('p');
  hint.className = 'hx-hint';
  hint.innerHTML = '<span>Drag to look around</span><span>Click to fly in</span>';

  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== f.contentWindow) return;
    const wk = e.data?.wk;
    if (wk === 'ready') { f.classList.add('on'); document.body.classList.add('has-3d'); hx.append(hint); run(); }
    else if (wk === 'enter') enter();
    else if (wk === 'exit') { if (history.state?.campus) history.back(); else leave(); }
  });

  // only draw while the cover can be seen
  let seen = true;
  const run = () => send('run', { on: !document.hidden && (seen || document.body.classList.contains('in-3d')) });
  new IntersectionObserver(([en]) => { seen = en.isIntersecting; run(); }).observe(hx);
  document.addEventListener('visibilitychange', run);
  new MutationObserver(() => send('night', { on: isDark() })).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ── flying in: the page bursts outward ──
  let anims = [], busy = false;
  const pieces = () => {
    const title = $('.hx-title');
    if (title && !title.dataset.split) {   // each letter flies on its own
      title.dataset.split = '1';
      title.innerHTML = [...title.textContent].map((ch) => `<span>${ch}</span>`).join('');
    }
    const list = [
      ...$$('header.site .bar > *'),
      ...$$('.hx-live, .hx-title span, .hx-search, .hx-hint span, .hx-sheet, footer.site, body > .fab, .cookie-note, #announce:not([hidden])'),
    ];
    return list.filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < innerHeight; });
  };
  const burst = () => {
    const cx = innerWidth / 2, cy = innerHeight * 0.45, far = Math.hypot(innerWidth, innerHeight);
    return pieces().map((el, i) => {
      const r = el.getBoundingClientRect();
      let dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const l = Math.hypot(dx, dy);
      if (l < 20) { const a = (i * 2.4) % (Math.PI * 2); dx = Math.cos(a); dy = Math.sin(a); } else { dx /= l; dy /= l; }
      const d = far * (0.75 + Math.random() * 0.35) + l * 0.6, rot = (Math.random() - 0.5) * 30, sc = 1.6 + Math.random() * 0.9;
      return el.animate([
        { transform: 'none', opacity: 1, filter: 'blur(0)' },
        { transform: `translate(${dx * d * 0.18}px, ${dy * d * 0.18}px) scale(${1 + (sc - 1) * 0.25})`, opacity: 1, filter: 'blur(0)', offset: 0.35 },
        { transform: `translate(${dx * d}px, ${dy * d}px) rotate(${rot}deg) scale(${sc})`, opacity: 0, filter: 'blur(6px)' },
      ], { duration: 1050, delay: Math.random() * 90, easing: 'cubic-bezier(.55, 0, .8, .2)', fill: 'both' });
    });
  };

  function enter() {
    if (busy || document.body.classList.contains('in-3d')) return;
    busy = true;
    document.body.classList.add('in-3d', 'bursting');
    history.pushState({ campus: 1 }, '');
    anims = still() ? [] : burst();
    send('enter');
    // the frame comes forward (and takes the keys) once the page has flown out past the edges
    setTimeout(() => { f.classList.add('live'); f.focus(); document.body.classList.remove('bursting'); busy = false; }, still() ? 0 : 1150);
  }
  function leave() {
    if (!document.body.classList.contains('in-3d')) return;
    busy = true;
    send('exit');
    document.body.classList.remove('in-3d');
    f.classList.remove('live');
    document.body.classList.add('bursting');
    // fall back into place as the camera rises
    setTimeout(() => {
      for (const a of anims) { a.updatePlaybackRate(1.25); a.reverse(); }
      Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
        anims.forEach((a) => a.cancel()); anims = [];
        document.body.classList.remove('bursting'); busy = false;
      });
      if (!anims.length) { document.body.classList.remove('bursting'); busy = false; }
    }, 700);
    run();
  }
  addEventListener('popstate', () => { if (document.body.classList.contains('in-3d')) leave(); });
}
