// Everything drawn over the 3D view: thin white icons and words straight on the
// picture, no boxes (Ethan 2026-12-24, after the game Sky). It rests (body.calm)
// after a few seconds alone and wakes when the mouse moves or the screen is tapped.
// Fly, Map and Menu are the only buttons; everything else is in the menu.
//
// The map is drawn from layout.js, the same numbers the 3D world is built
// from, so the arrow is always where you are. White lines on glass, north up.

import { BUILDINGS, LOTS, FIELDS, TRACK, CREEK, CAMPUS, ROADS, LAWN_E, LAWN_W, STAGE, WORLD, TOWN } from './layout.js';
import { OSM_HOUSES } from './osm.js';

const $ = (s, r = document) => r.querySelector(s);
const MKEY = 'wilcox-campus-minimap', REST = 3200;
const FONT = "system-ui, -apple-system, Inter, 'Segoe UI', sans-serif";
const LABELS = [
  ['B', -68, -25], ['R', 44, 1], ['Cafeteria', 22, -42], ['Library', -36, 45], ['P', 8, 59], ['Small gym', 62, 48],
  ['Main gym', 118, -2], ['Pool', 78, 0], ['S', -50, 108], ['M', -125, 75], ['N', -138, 27], ['Theatre', -158, -30],
  ['Front office', -36, -65], ['Stadium', 240, 87], ['P108', 178, -33], ['P111', 179, -2], ['P115', 157, -2], ['P117', 174, 30],
];

export class Hud {
  constructor(root) {
    this.root = root;
    this.mapCanvas = null;
    this.big = false;
    this.onJump = null;       // (x, z) from a click on the big map
    this.onRoomSearch = null; // (id) from the map's search box
  }

  progress(frac, text) {
    const bar = $('#load-bar'), msg = $('#load-msg');
    if (bar) bar.style.transform = `scaleX(${frac})`;
    if (msg && text) msg.textContent = text;
  }
  loaded() {
    const l = $('#loader');
    l?.classList.add('done'); this.ready = true;
    if (this._name) this.place(this._name);
    this.hints(document.body.dataset.mode); this.wake(6000);
    setTimeout(() => l?.remove(), 700);
  }
  fail(err) {
    const msg = $('#load-msg');
    if (msg) msg.innerHTML = `This browser couldn’t start the 3D campus (${String(err?.message || err).replace(/</g, '&lt;')}). Try the <a href="../map/">flat campus map</a> instead.`;
  }

  // where you are, written across the view for a moment: once you've really arrived, and not again for a while
  place(name) {
    this._name = name; clearTimeout(this._pt);
    if (!this.ready) return;
    this._pt = setTimeout(() => {
      const seen = this._seen || (this._seen = new Map()), now = performance.now();
      if (!name || now - (seen.get(name) ?? -1e9) < 90000 || document.body.classList.contains('hero')) return;
      seen.set(name, now);
      const el = $('#place');
      el.classList.remove('in'); void el.offsetWidth;
      el.textContent = name; el.classList.add('in');
    }, 700);
  }

  // the keys, once for walking and once for flying, then gone (they're all under Controls in the menu)
  hints(mode) {
    clearTimeout(this._kt); $('#keys').classList.remove('on');
    if (!this.ready) return;
    this._kt = setTimeout(() => {
      const told = this._told || (this._told = new Set());
      if (told.has(mode) || document.body.dataset.mode !== mode || document.body.classList.contains('hero')) return;
      told.add(mode);
      $('#keys').innerHTML = (mode === 'walk' ? [['WASD', 'Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ['E', 'Use'], ['F', 'Fly'], ['M', 'Map']] : [['Drag', 'Turn'], ['Scroll', 'Zoom'], ['F', 'Walk'], ['M', 'Map']])
        .map(([k, v]) => `<span><b>${k}</b>${v}</span>`).join('');
      $('#keys').classList.add('on');
      this._kt = setTimeout(() => $('#keys').classList.remove('on'), 8000);
    }, 1200);
  }

  // awake: the icons show. Left alone, they fade (not while something is open or the mouse is on them).
  wake(ms = REST) {
    document.body.classList.remove('calm');
    clearTimeout(this._wt);
    this._wt = setTimeout(() => {
      const on = $('.bar .ic:hover'), key = $('.bar :focus-visible');
      if (this.busy || key || (on && !this.touch)) this.wake(); else document.body.classList.add('calm');
    }, ms);
  }
  get busy() { return this.big || !$('#vmenu').hidden || !$('#help').hidden; }
  _over() { document.body.classList.toggle('over', this.big || !$('#help').hidden); this.wake(); }

  menu(on) {
    if (on) this.roomCard(null);
    $('#vmenu').hidden = !on; $('#btn-view').setAttribute('aria-expanded', on);
    $('#btn-view').setAttribute('aria-label', on ? 'Close the menu' : 'Menu');
    $('#btn-view path').setAttribute('d', on ? 'M6 6l12 12M18 6 6 18' : 'M4 8.5h16M4 15.5h16');
    document.body.classList.toggle('menu', on); this.wake();
  }
  help(on) { $('#help').hidden = !on; if (on) this.menu(false); this._over(); }
  // Escape: closes what's open
  close() { this.closeBig(); this.help(false); this.menu(false); this.roomCard(null); }

  toast(text, ms = 3200) {
    const t = $('#toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('on'), ms);
  }

  // what E would do right here (interact.js)
  act(a) {
    const b = $('#act'), w = a?.word || '';
    if (w === this._act) return; this._act = w;
    if (!w) { b.classList.remove('on'); b.tabIndex = -1; return; }
    b.innerHTML = `<b class="keys-only">E</b>${w}`; b.classList.add('on'); b.tabIndex = 0;
    b.onclick = () => this.onAct?.();
  }

  tip(r) {
    const t = $('#tip');
    if (!r) { t.hidden = true; return; }
    t.hidden = false;
    t.innerHTML = `<b>${r.label}</b> <span>${r.buildingName}${r.floor > 1 ? ` · floor ${r.floor}` : ''}</span>`;
  }

  roomCard(r, href) {
    const c = $('#room-card');
    if (!r) { c.hidden = true; return; }
    const kind = { classroom: 'Classroom', office: 'Office', place: 'Place' }[r.kind] || 'Room';
    c.innerHTML = `<button class="x" aria-label="Close">×</button>
      <div class="rc-k">${kind} · ${r.buildingName}${r.floor ? ` · floor ${r.floor}` : ''}</div>
      <h2>${r.label}</h2>
      <p><a class="btn" href="${href}">Open on Wilkipedia</a></p>`;
    c.hidden = false;
    $('.x', c).onclick = () => { c.hidden = true; };
  }

  setMode(mode) {
    document.body.dataset.mode = mode;
    const t = mode === 'fly' ? 'Walk' : 'Fly up';
    $('#btn-fly span').textContent = t; $('#btn-fly').setAttribute('aria-label', t);
    this.hints(mode);
  }

  // the View panel's toggles show what's on
  _seg(set, v) { for (const b of document.querySelectorAll(`.seg[data-set="${set}"] button`)) b.setAttribute('aria-pressed', (b.dataset.v ?? b.dataset.q) === v); }
  setQuality(q) { this._seg('q', q); }

  // ── the map, drawn once, then cropped for the minimap ──
  drawMap() {
    const S = 2;   // pixels per metre
    const W = Math.round((WORLD.x1 - WORLD.x0) * S), H = Math.round((WORLD.z1 - WORLD.z0) * S);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const P = (x, z) => [(x - WORLD.x0) * S, (z - WORLD.z0) * S];
    const poly = (pts, fill, stroke, lw = 2) => {
      g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](...P(x, z))); g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); }
    };
    const line = (pts, w, col) => { g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](...P(x, z))); g.lineWidth = w * S; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); };
    const w = (a) => `rgba(255,255,255,${a})`, green = 'rgba(190,232,190,.2)', blue = 'rgba(165,214,255,.42)';
    poly(CAMPUS, w(0.05), w(0.2), 2);
    for (const r of ROADS) line(r.pts, r.w, w(0.1));
    if (TOWN) for (const [, f] of OSM_HOUSES) { const pts = []; for (let i = 0; i < f.length; i += 2) pts.push([f[i], f[i + 1]]); poly(pts, w(0.05)); }
    line(CREEK.pts, 7, blue);
    for (const L of LOTS) { const [x0, z0, x1, z1] = L.r; poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], w(0.06)); }
    for (const f of [FIELDS.soccer, FIELDS.practice, LAWN_E]) poly(f, green);
    const [a, b, cc, d] = LAWN_W.box; poly([[a, b], [cc, b], [cc, d], [a, d]], green);
    // track: a ring, and the field inside it
    const [tx, tz] = P(TRACK.x, TRACK.z), hl = (TRACK.straight / 2) * S;
    const oval = (r) => { g.beginPath(); g.arc(tx, tz - hl, r, Math.PI, 0); g.arc(tx, tz + hl, r, 0, Math.PI); g.closePath(); };
    oval((TRACK.r + 7.3) * S); g.lineWidth = 2; g.strokeStyle = w(0.6); g.stroke();
    oval(TRACK.r * S); g.fillStyle = green; g.fill(); g.stroke();
    poly(FIELDS.pool.water, blue, w(0.8), 2);
    g.beginPath(); g.arc(...P(STAGE.x, STAGE.z), STAGE.r * S, 0, Math.PI); g.closePath(); g.fillStyle = w(0.16); g.fill(); g.strokeStyle = w(0.8); g.stroke();
    for (const b of BUILDINGS) poly(b.poly, w(0.17), w(0.92), 2);
    this.mapCanvas = c; this.mapScale = S;
  }

  // names, written at their size on screen (so they read on a phone too); one that would run into another is left out
  _names(g, k, ox, oz, dpr) {
    const S = this.mapScale, big = Math.max(11, Math.min(15, 17 * k / dpr)) * dpr, done = [];
    g.save(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(10,14,28,.75)'; g.shadowBlur = 5 * dpr;
    for (const [t, x, z] of LABELS) {
      const size = t.length <= 2 ? big * 1.35 : big;
      g.font = `${t.length <= 2 ? 400 : 500} ${size}px ${FONT}`;
      const X = ox + (x - WORLD.x0) * S * k, Y = oz + (z - WORLD.z0) * S * k, hw = g.measureText(t).width / 2 + 2 * dpr, hh = size * 0.6;
      if (done.some((d) => Math.abs(d[0] - X) < d[2] + hw && Math.abs(d[1] - Y) < d[3] + hh)) continue;
      done.push([X, Y, hw, hh]); g.fillText(t, X, Y);
    }
    g.restore();
  }

  // Minimap: north up, centred on you, your arrow turns as you do.
  minimap(x, z, yaw) {
    if (document.body.dataset.minimap !== 'on') return;
    const cv = $('#minimap canvas'), g = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1), size = cv.clientWidth;
    if (cv.width !== size * dpr) { cv.width = cv.height = size * dpr; }
    const S = this.mapScale, zoom = 0.75 * dpr, M = this.mapCanvas;
    if (!M) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const px = (x - WORLD.x0) * S, pz = (z - WORLD.z0) * S;
    g.setTransform(zoom, 0, 0, zoom, cv.width / 2 - px * zoom, cv.height / 2 - pz * zoom);
    g.drawImage(M, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    this._names(g, zoom, cv.width / 2 - px * zoom, cv.height / 2 - pz * zoom, dpr);
    this._arrow(g, cv.width / 2, cv.height / 2, yaw, 8 * dpr);
  }

  _arrow(g, x, y, yaw, s) {
    g.save(); g.translate(x, y); g.rotate(-yaw);
    g.beginPath(); g.moveTo(0, -s * 1.3); g.lineTo(s * 0.85, s); g.lineTo(0, s * 0.45); g.lineTo(-s * 0.85, s); g.closePath();
    g.fillStyle = '#ffd84a'; g.shadowColor = 'rgba(10,14,28,.8)'; g.shadowBlur = s; g.fill();
    g.restore();
  }

  openBig(x, z, yaw) {
    const o = $('#bigmap'), cv = $('canvas', o);
    this.menu(false); this.roomCard(null);
    o.hidden = false; this.big = true; this._over();
    const draw = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      const g = cv.getContext('2d'), M = this.mapCanvas;
      // fit the campus core (not the whole neighbourhood)
      const fx0 = -200, fz0 = -125, fx1 = 380, fz1 = 300, S = this.mapScale;
      const k = Math.min(cv.width / ((fx1 - fx0) * S), cv.height / ((fz1 - fz0) * S));
      const ox = (cv.width - (fx1 - fx0) * S * k) / 2 - (fx0 - WORLD.x0) * S * k, oz = (cv.height - (fz1 - fz0) * S * k) / 2 - (fz0 - WORLD.z0) * S * k;
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(k, 0, 0, k, ox, oz); g.drawImage(M, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
      this._names(g, k, ox, oz, dpr);
      this._arrow(g, ox + (x - WORLD.x0) * S * k, oz + (z - WORLD.z0) * S * k, yaw, 10 * dpr);
      cv.onclick = (e) => {
        const b = cv.getBoundingClientRect();
        const mx = (e.clientX - b.left) * dpr, mz = (e.clientY - b.top) * dpr;
        const wx = (mx - ox) / (S * k) + WORLD.x0, wz = (mz - oz) / (S * k) + WORLD.z0;
        this.closeBig();
        this.onJump?.(wx, wz);
      };
    };
    this._draw = draw; draw();
    $('#room-q').value = '';
  }
  closeBig() { if (!this.big) return; $('#bigmap').hidden = true; this.big = false; this._over(); }

  setMini(on) { document.body.dataset.minimap = on ? 'on' : 'off'; this._seg('mini', on ? 'on' : 'off'); }

  setEnv(env) { this._seg('time', env.night ? 'night' : 'day'); this._seg('rain', env.rain ? 'rain' : 'clear'); }

  setSeason(s) { this._seg('season', s); }
  setStyle(style) { this._seg('style', style); }
  setSound(p) { this._seg('sfx', p.sfx ? 'on' : 'off'); this._seg('music', p.music ? 'on' : 'off'); }

  bind({ onFly, onMap, onQuality, onHelp, onStyle, onTime, onRain, onSeason, onSfx, onMusic, spots = [], onGo }) {
    this.touch = matchMedia('(pointer: coarse)').matches;
    $('#btn-fly').onclick = onFly;
    $('#btn-map').onclick = onMap;
    let mini = false; try { mini = localStorage.getItem(MKEY) === 'on'; } catch { /* ok */ }
    this.setMini(mini);
    const menu = $('#vmenu');
    $('#btn-view').onclick = () => this.menu(menu.hidden);
    addEventListener('click', (e) => {
      if (!menu.hidden && !e.target.closest('#vmenu, .bar')) this.menu(false);
      if (e.detail && e.target.closest('button')) document.activeElement?.blur();   // (or Space would press it again instead of jumping)
    });
    // waking up: a mouse that moves (not while it's steering the view), a tap, or Tab
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons && !document.pointerLockElement && (e.movementX || e.movementY)) this.wake(); });
    let down = null;
    addEventListener('pointerdown', (e) => { down = { t: e.timeStamp, x: e.clientX, y: e.clientY }; }, true);
    addEventListener('pointerup', (e) => { if (down && !document.pointerLockElement && e.timeStamp - down.t < 300 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) this.wake(); }, true);
    addEventListener('keydown', (e) => { if (e.key === 'Tab') this.wake(); });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { this.menu(false); this.wake(400); } else this.wake(); });
    addEventListener('resize', () => { if (this.big) this._draw?.(); });
    for (const b of menu.querySelectorAll('.seg button')) {
      b.onclick = () => {
        const set = b.parentElement.dataset.set;
        if (set === 'q') onQuality(b.dataset.q);
        else if (set === 'style') onStyle(b.dataset.v);
        else if (set === 'time') onTime(b.dataset.v);
        else if (set === 'rain') onRain(b.dataset.v === 'rain');
        else if (set === 'season') onSeason(b.dataset.v);
        else if (set === 'sfx') onSfx?.(b.dataset.v === 'on');
        else if (set === 'music') onMusic?.(b.dataset.v === 'on');
        else if (set === 'mini') { this.setMini(b.dataset.v === 'on'); try { localStorage.setItem(MKEY, b.dataset.v); } catch { /* ok */ } }
      };
    }
    $('#vgo').innerHTML = spots.map((s, i) => `<button type="button" data-go="${i}">${s}</button>`).join('');
    $('#vgo').onclick = (e) => { const g = e.target.closest('[data-go]'); if (g) { onGo(+g.dataset.go); this.menu(false); } };
    $('#btn-help').onclick = onHelp;
    $('#help .x').onclick = () => this.help(false);
    $('#bigmap .x').onclick = () => this.closeBig();
    $('#room-form').onsubmit = (e) => {
      e.preventDefault();
      const id = $('#room-q').value.trim().toUpperCase().replace(/\s+/g, '');
      if (id) this.onRoomSearch?.(id);
    };
  }
}
