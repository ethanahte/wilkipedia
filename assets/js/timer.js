// The study timer (timer/): a light web version of Ethan's Study Clock app for the Mac.
// A plan is a list of blocks (focus or break, any name and length) repeated for some
// rounds. The face is a ring, a pixel hourglass or a pixel tree (pixelfaces.js). Full
// screen, or leaving the page alone for a while as the timer runs, opens a calm screen:
// just the face and the time on plain dark or light. The face is picked from a row you
// swipe through, like picking a character in a game. Everything is kept in this browser
// (localStorage `wilkipedia-timer`, `wilkipedia-timer-state`), so no account is needed.

import { $, esc, lessMotion } from './ui.js';
import { drawRing, drawHourglass, drawTree, TREES, TREE_RENEWAL } from './pixelfaces.js';

const KEY = 'wilkipedia-timer', STATE = 'wilkipedia-timer-state';
const FOCUS = '#ff9f0a', REST = '#4fd1a5', DONE = '#34c759';

// The SAT plan is the digital SAT's timing (data/sat.json, from College Board).
const PRESETS = [
  ['Study', [['Focus', 15], ['Break', 10, 1]], 4],
  ['Pomodoro', [['Focus', 25], ['Break', 5, 1], ['Focus', 25], ['Break', 5, 1], ['Focus', 25], ['Break', 5, 1], ['Focus', 25], ['Long break', 20, 1]], 1],
  ['Deep work', [['Focus', 50], ['Break', 10, 1]], 3],
  ['SAT practice', [['Reading & Writing 1', 32], ['Reading & Writing 2', 32], ['Break', 10, 1], ['Math 1', 35], ['Math 2', 35]], 1],
  ['Single timer', [['Timer', 60]], 1],
].map(([name, blocks, rounds]) => ({ name, rounds, blocks: blocks.map(([n, min, rest]) => ({ name: n, min, rest: !!rest })) }));

// Every face in one row for the picker: the ring, the hourglass, then each tree.
const PICKS = [['ring', null, 'Ring'], ['hourglass', null, 'Hourglass'], ...TREES.map(([k, n]) => ['tree', k, n])];
const BACKS = [['dark', 'Dark'], ['light', 'Light']];

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off: still works */ } };

const P = Object.assign({ blocks: PRESETS[0].blocks, rounds: 4, skipLast: true, face: 'ring', tree: 'maple',
                          bg: 'dark', sound: true, calm: true, calmAfter: 20 }, read(KEY) || {});
if (!Array.isArray(P.blocks) || !P.blocks.length) P.blocks = PRESETS[0].blocks;
if (!BACKS.some(([v]) => v === P.bg)) P.bg = 'dark';                 // the old picture backgrounds are gone
if (!TREES.some(([v]) => v === P.tree)) P.tree = 'maple';
const S = Object.assign({ i: 0, cycle: 1, running: false, end: null, left: null, fresh: true, done: false, gen: 0 }, read(STATE) || {});
const savePrefs = () => write(KEY, P);
const saveState = () => write(STATE, S);

// ── the clock ────────────────────────────────────────────────────────────────────
const block = () => P.blocks[Math.min(S.i, P.blocks.length - 1)];
const total = () => Math.max(1, block().min) * 60;
const leftNow = () => (S.done ? 0 : S.running ? Math.max(0, (S.end - Date.now()) / 1000) : (S.left ?? total()));
const paused = () => !S.running && !S.fresh && !S.done;
const fmt = (t) => {
  const s = Math.ceil(t), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
};
const len = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

function next() {
  if (S.done) return null;
  let i = S.i + 1, c = S.cycle;
  if (i >= P.blocks.length) { i = 0; c += 1; }
  if (P.rounds > 0 && c > P.rounds) return null;
  // on the very last round, a trailing break has nothing after it
  if (P.skipLast && P.rounds > 0 && c === P.rounds && P.blocks.slice(i).every((b) => b.rest)) return null;
  return [i, c];
}
function start() {
  if (S.done) reset();
  if (S.running) return;
  S.end = Date.now() + leftNow() * 1000;
  S.running = true; S.fresh = false;
  audio();
  saveState(); paint();
}
function pause() {
  if (!S.running) return;
  S.left = leftNow(); S.running = false; S.end = null;
  saveState(); paint();
}
function reset() {
  Object.assign(S, { i: 0, cycle: 1, running: false, end: null, left: null, fresh: true, done: false, gen: S.gen + 1 });
  saveState(); paint();
}
function advance(chime) {
  const n = next();
  if (n) {
    [S.i, S.cycle] = n;
    S.left = null; S.fresh = !S.running;
    if (S.running) S.end = Date.now() + total() * 1000;
  } else {
    Object.assign(S, { running: false, end: null, left: 0, done: true, fresh: false });
  }
  S.gen += 1;
  if (chime && P.sound) ding(S.done ? 'done' : block().rest ? 'rest' : 'focus');
  saveState(); paint();
}

// A soft two-note chime, made here (no sound files).
let ac = null;
function audio() { try { ac ??= new AudioContext(); ac.resume(); } catch { ac = null; } }
function ding(kind) {
  if (!ac) return;
  const notes = kind === 'done' ? [784, 988, 1319] : kind === 'rest' ? [880, 1319] : [660, 990];
  notes.forEach((f, k) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + k * 0.18;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.25);
  });
}

// ── words ────────────────────────────────────────────────────────────────────────
const color = () => (S.done ? DONE : block().rest ? REST : FOCUS);
const name = () => (S.done ? 'Done' : block().name);
const roundLine = () => (P.rounds === 1 ? '' : P.rounds === 0 ? `Round ${S.cycle}` : `Round ${Math.min(S.cycle, P.rounds)} of ${P.rounds}`);
function nextLine() {
  if (S.done) return 'All done. Nice work.';
  const n = next();
  if (!n) return P.blocks.length === 1 && P.rounds === 1 ? '' : 'Last block';
  const b = P.blocks[n[0]];
  return `Then ${b.name} · ${len(b.min)}`;
}

// ── faces ────────────────────────────────────────────────────────────────────────
// Each canvas remembers the last block it drew, so it can turn the hourglass over or
// rain on the tree when a new one starts.
function drawFace(canvas, now, glass = '#ffffff') {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
  if (!W || !H) return;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  const f = canvas._face ??= { gen: S.gen, turnUntil: 0, renewed: -Infinity };
  if (f.gen !== S.gen) {
    f.gen = S.gen;
    if (!lessMotion() && !S.done) {
      if (P.face === 'hourglass') turnOver(canvas, f, now);
      if (P.face === 'tree') f.renewed = now;
    }
  }
  const left = leftNow(), el = total() - left;
  if (P.face === 'hourglass') {
    drawHourglass(ctx, W, H, { elapsed: el, total: total(), done: S.done, turning: now < f.turnUntil, glass });
  } else if (P.face === 'tree') {
    drawTree(ctx, W, H, { kind: P.tree, elapsed: el, total: total(), done: S.done, gen: S.gen,
                          renewal: (now - f.renewed) / 1000 < TREE_RENEWAL ? (now - f.renewed) / 1000 : Infinity });
  } else {
    drawRing(ctx, W, H, { fraction: S.done ? 1 : left / total(), color: color() });
  }
}
// The hourglass turns over: rotate half a turn showing the old block's full bottom, hold,
// then snap back upright with the sand dropping onto the slopes.
function turnOver(canvas, f, now) {
  f.turnUntil = now + 1350;
  canvas.style.transition = 'transform 1.1s ease-in-out';
  canvas.style.transform = 'rotate(180deg)';
  setTimeout(() => { canvas.style.transition = 'none'; canvas.style.transform = ''; }, 1350);
}

// ── the page ─────────────────────────────────────────────────────────────────────
let host;
const btn = (id, label, extra = '') => `<button type="button" class="btn${extra}" id="${id}">${label}</button>`;

export function mountTimer(el) {
  host = el;
  el.innerHTML = `
    <section class="tm-stage" aria-label="Timer">
      <p class="tm-name" id="tm-name"></p>
      <div class="tm-face" id="tm-main"><canvas aria-hidden="true"></canvas><span class="tm-time" id="tm-time"></span></div>
      <p class="tm-sub" id="tm-sub"></p>
      <div class="tm-plan" id="tm-plan" aria-hidden="true"></div>
      <div class="tm-ctl">${btn('tm-go', 'Start')}${btn('tm-skip', 'Skip', ' ghost')}${btn('tm-reset', 'Reset', ' ghost')}${btn('tm-full', 'Full screen', ' ghost')}</div>
    </section>
    <section class="tm-setup" id="tm-setup" aria-label="Set up the timer"></section>`;
  $('#tm-go').onclick = () => (S.running ? pause() : start());
  $('#tm-skip').onclick = () => advance(false);
  $('#tm-reset').onclick = reset;
  $('#tm-full').onclick = () => openCalm(true);
  setup();
  paint();
  addEventListener('beforeunload', () => saveState());
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((t) => addEventListener(t, poke, { passive: true }));
  // Ends blocks on time, and keeps the tab title counting while you're in another tab
  // (browsers stop animation frames in background tabs, but still run this about once a second).
  setInterval(() => {
    if (S.running && leftNow() <= 0) advance(true);
    if (document.hidden) text();
  }, 250);
  requestAnimationFrame(loop);
}

let lastPaint = 0;
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();        // one clock for frames, idling and the face animations
  if (document.hidden || now - lastPaint < 50) return;         // about 20 frames a second
  step(now);
}
// One frame on demand, for testing in a browser that isn't drawing (like window.__campus.frame).
window.__timer = { frame: () => step(performance.now()) };
function step(now) {
  lastPaint = now;
  drawFace($('#tm-main canvas'), now, siteDark() ? '#ffffff' : '#000000');
  if (calm) drawFace(calm.el.querySelector('.tm-face canvas'), now, P.bg === 'light' ? '#000000' : '#ffffff');
  drawPicks(now);
  text();
  idleCheck(now);
}

let lastTitle = '';
function text() {
  const t = S.done ? 'Done' : fmt(leftNow());
  $('#tm-time').textContent = t;
  $('#tm-name').textContent = paused() ? `${name()} · Paused` : name();
  $('#tm-name').style.color = color();
  $('#tm-sub').textContent = [roundLine(), nextLine()].filter(Boolean).join('  ·  ');
  $('#tm-go').textContent = S.running ? 'Pause' : S.fresh || S.done ? 'Start' : 'Resume';
  // the plan, to scale: blocks done, the one you're on filling
  const sum = P.blocks.reduce((a, b) => a + b.min, 0), share = 1 - leftNow() / total();
  [...$('#tm-plan').children].forEach((seg, k) => {
    seg.firstChild.style.width = `${(S.done || k < S.i ? 1 : k === S.i ? share : 0) * 100}%`;
    seg.style.flexGrow = P.blocks[k] ? P.blocks[k].min / sum : 0;
  });
  if (calm) {
    calm.el.querySelector('.tm-time').textContent = t;
    calm.el.querySelector('[data-a=go]').textContent = S.running ? 'Pause' : 'Start';
    calm.el.classList.toggle('is-paused', paused());
  }
  $('#tm-main').classList.toggle('is-paused', paused());
  const title = S.fresh && !S.running ? 'Study timer | Wilkipedia' : `${t} · ${name()} | Wilkipedia`;
  if (title !== lastTitle) { document.title = title; lastTitle = title; }
}

/** Redraws everything that depends on the plan or the look. */
function paint() {
  $('#tm-main').dataset.face = P.face;
  $('#tm-plan').innerHTML = P.blocks.map((b) => `<span style="--c:${b.rest ? REST : FOCUS}"><i></i></span>`).join('');
  if (calm) calm.el.dataset.face = P.face;
  text();
}

// ── setup ────────────────────────────────────────────────────────────────────────
function setup() {
  const seg = (name, list, cur) => `<div class="tm-seg" role="radiogroup" data-set="${name}">${list.map(([v, l]) =>
    `<button type="button" role="radio" aria-checked="${v === cur}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
  const sum = P.blocks.reduce((a, b) => a + b.min, 0);
  $('#tm-setup').innerHTML = `
    <div class="tm-sec"><h2>Plan</h2>
      <div class="tm-presets">${PRESETS.map((p, k) => `<button type="button" class="chip" data-preset="${k}">${esc(p.name)}</button>`).join('')}</div>
      <ol class="tm-blocks">${P.blocks.map((b, k) => `
        <li><button type="button" class="tm-kind${b.rest ? ' rest' : ''}" data-kind="${k}" title="Switch between focus and break">${b.rest ? 'Break' : 'Focus'}</button>
          <input class="tm-bname" data-name="${k}" value="${esc(b.name)}" aria-label="Block name" maxlength="40">
          <input class="tm-min" type="number" min="1" max="600" data-min="${k}" value="${b.min}" aria-label="Minutes"><span class="tm-u">min</span>
          <button type="button" class="tm-del" data-del="${k}" aria-label="Remove this block"${P.blocks.length < 2 ? ' disabled' : ''}>✕</button></li>`).join('')}</ol>
      <div class="tm-add"><button type="button" class="add-link" data-add="focus">+ Focus</button><button type="button" class="add-link" data-add="rest">+ Break</button>
        <span class="tm-total">${P.rounds === 1 ? `Total ${len(sum)}` : `${len(sum)} a round`}</span></div>
      <div class="tm-row"><label>Rounds <input class="tm-min" type="number" min="0" max="50" id="tm-rounds" value="${P.rounds}"></label>
        <span class="tm-u">${P.rounds === 0 ? 'endless' : ''}</span>
        <label class="tm-check"><input type="checkbox" id="tm-skiplast"${P.skipLast ? ' checked' : ''}${P.rounds === 0 ? ' disabled' : ''}> Skip the break at the very end</label></div>
    </div>
    <div class="tm-sec"><h2>Look</h2>
      ${pickerHtml()}
      <div class="tm-row"><span class="tm-l">Full screen</span>${seg('bg', BACKS, P.bg)}</div>
    </div>
    <div class="tm-sec"><h2>Options</h2>
      <label class="tm-check"><input type="checkbox" id="tm-sound"${P.sound ? ' checked' : ''}> Play a chime when a block ends</label>
      <label class="tm-check"><input type="checkbox" id="tm-calm"${P.calm ? ' checked' : ''}> Go calm when I leave the page alone for
        <input class="tm-min" type="number" min="5" max="600" id="tm-calmafter" value="${P.calmAfter}"> seconds (while the timer runs)</label>
      <p class="hint">Calm shows just the timer over the background. Moving the mouse or pressing a key brings the page back. Everything is kept in this browser only.</p>
    </div>`;

  const changed = (redraw) => {
    savePrefs();
    // a block that hasn't started takes its new length now; one under way keeps going
    if (S.i >= P.blocks.length) S.i = P.blocks.length - 1;
    if (!S.running && S.fresh) S.left = null;
    else if (!S.running && S.left > total()) S.left = total();
    saveState();
    if (redraw) setup();
    paint();
  };
  const box = $('#tm-setup');
  box.onclick = (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.dir) { pickGo(pick.pos + +t.dataset.dir); return; }
    if (t.dataset.dot) { pickGo(nearest(+t.dataset.dot)); return; }
    if (t.dataset.preset) {
      const p = PRESETS[+t.dataset.preset];
      P.blocks = p.blocks.map((b) => ({ ...b })); P.rounds = p.rounds;
      savePrefs(); reset(); setup(); paint();
    } else if (t.dataset.kind) {
      const b = P.blocks[+t.dataset.kind]; b.rest = !b.rest;
      if (b.name === 'Focus' && b.rest) b.name = 'Break'; else if (b.name === 'Break' && !b.rest) b.name = 'Focus';
      changed(true);
    } else if (t.dataset.del) {
      P.blocks.splice(+t.dataset.del, 1); changed(true);
    } else if (t.dataset.add) {
      P.blocks.push(t.dataset.add === 'rest' ? { name: 'Break', min: 5, rest: true } : { name: 'Focus', min: 25, rest: false });
      changed(true);
    } else if (t.closest('.tm-seg')) {
      const which = t.closest('.tm-seg').dataset.set;
      P[which] = t.dataset.v;
      changed(false);
      box.querySelectorAll(`[data-set=${which}] button`).forEach((b) => b.setAttribute('aria-checked', b === t));
      if (which === 'bg' && calm) calm.el.dataset.bg = P.bg;
    }
  };
  box.oninput = (e) => {
    const t = e.target, num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || lo));
    if (t.dataset.name) { P.blocks[+t.dataset.name].name = t.value.trim() || 'Block'; changed(false); }
    else if (t.dataset.min) { P.blocks[+t.dataset.min].min = num(t.value, 1, 600); changed(false); }
  };
  box.onchange = (e) => {
    const t = e.target, num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || lo));
    if (t.id === 'tm-rounds') { P.rounds = num(t.value, 0, 50); changed(true); }
    else if (t.id === 'tm-skiplast') { P.skipLast = t.checked; changed(false); }
    else if (t.id === 'tm-sound') { P.sound = t.checked; if (t.checked) { audio(); ding('focus'); } savePrefs(); }
    else if (t.id === 'tm-calm') { P.calm = t.checked; savePrefs(); }
    else if (t.id === 'tm-calmafter') { P.calmAfter = num(t.value, 5, 600); t.value = P.calmAfter; savePrefs(); }
    else if (t.dataset.min) { t.value = P.blocks[+t.dataset.min].min; setup(); }
  };
  wirePicker();
}

// ── the calm screen ──────────────────────────────────────────────────────────────
let calm = null;               // { el, manual }
let lastInput = performance.now(), lastMove = performance.now();

function openCalm(manual) {
  if (calm) return;
  const el = document.createElement('div');
  el.className = manual ? 'tm-calm' : 'tm-calm idle';   // from idling: no buttons, any input ends it
  el.dataset.face = P.face;
  el.dataset.bg = P.bg;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Study timer, full screen');
  el.innerHTML = `
    <div class="tm-face"><canvas aria-hidden="true"></canvas><span class="tm-time"></span></div>
    <div class="tm-c-ctl"><button type="button" data-a="go">Pause</button><button type="button" data-a="skip">Skip</button><button type="button" data-a="exit">Exit</button></div>
    <p class="tm-c-hint">${manual ? 'Space to start or pause · Esc to leave' : 'Move the mouse or press a key to go back'}</p>`;
  document.body.append(el);
  calm = { el, manual };
  el.onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'go') S.running ? pause() : start();
    if (a === 'skip') advance(false);
    if (a === 'exit') closeCalm();
  };
  if (manual) el.requestFullscreen?.().catch(() => {});
  requestAnimationFrame(() => el.classList.add('on'));
  lastMove = performance.now();
  paint();
}
function closeCalm() {
  if (!calm) return;
  const { el } = calm;
  calm = null;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  el.classList.remove('on');
  setTimeout(() => el.remove(), lessMotion() ? 0 : 350);
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && calm?.manual) closeCalm(); });
addEventListener('keydown', (e) => {
  if (!calm) return;
  if (e.key === 'Escape') closeCalm();
  else if (calm.manual && e.key === ' ') { e.preventDefault(); S.running ? pause() : start(); }
  else if (calm.manual && e.key.toLowerCase() === 's') advance(false);
});

function poke() {
  const now = performance.now();
  lastInput = lastMove = now;
  if (calm && !calm.manual) closeCalm();
  if (calm) calm.el.classList.remove('still');
}
function idleCheck(now) {
  if (calm) {
    // full screen goes still after 3 s without the mouse: the buttons and pointer fade
    if (calm.manual && now - lastMove > 3000) calm.el.classList.add('still');
    return;
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (P.calm && S.running && !typing && now - lastInput > P.calmAfter * 1000) openCalm(false);
}

const siteDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

// ── the face picker ──────────────────────────────────────────────────────────────
// One row of every face, like picking a character in a game: the chosen one big in the
// middle (and moving, as a preview), its neighbours smaller and turned away on either side.
// Swipe or drag it, use the arrows, a trackpad's sideways scroll, the arrow keys, or click
// a face on the side. The row goes round, so after the last tree comes the ring again.
const N = PICKS.length;
const mod = (k) => ((k % N) + N) % N;
const pickIndex = () => Math.max(0, PICKS.findIndex(([f, k]) => f === P.face && (f !== 'tree' || k === P.tree)));
const pick = { pos: pickIndex(), drag: null, wheel: 0, wheelAt: 0 };
/** The way round to item k from where the row is now, the short way. */
const nearest = (k) => { let d = mod(k - pick.pos); if (d > N / 2) d -= N; return pick.pos + d; };

function pickerHtml() {
  return `<div class="tm-pick" id="tm-pick" tabindex="0" role="group" aria-roledescription="carousel" aria-label="Timer face (arrow keys to change)">
    <div class="tm-pick-stage">${PICKS.map((_, k) => `<div class="tm-pick-item" data-k="${k}"><canvas aria-hidden="true"></canvas></div>`).join('')}
      <button type="button" class="tm-pick-arrow" data-dir="-1" aria-label="Previous face">‹</button>
      <button type="button" class="tm-pick-arrow next" data-dir="1" aria-label="Next face">›</button></div>
    <p class="tm-pick-name" aria-live="polite"></p>
    <div class="tm-pick-dots">${PICKS.map(([, , n], k) => `<button type="button" data-dot="${k}" aria-label="${esc(n)}"></button>`).join('')}</div>
  </div>`;
}

function layoutPick() {
  const box = $('#tm-pick');
  if (!box) return;
  box.querySelectorAll('.tm-pick-item').forEach((el) => {
    let d = mod(+el.dataset.k - pick.pos);
    if (d > N / 2) d -= N;
    const a = Math.abs(d);
    el._d = d;
    el.style.transform = `translateX(${d * 92}%) scale(${Math.max(0.3, 1 - a * 0.3)}) rotateY(${Math.max(-70, Math.min(70, -d * 34))}deg)`;
    el.style.opacity = a > 2.3 ? 0 : 1 - a * 0.34;
    el.style.zIndex = String(10 - Math.round(a));
    el.style.visibility = a > 2.6 ? 'hidden' : '';
  });
  const k = mod(Math.round(pick.pos));
  box.querySelector('.tm-pick-name').innerHTML = `${esc(PICKS[k][2])} <span>${k + 1} / ${N}</span>`;
  box.querySelectorAll('[data-dot]').forEach((b) => b.classList.toggle('on', +b.dataset.dot === k));
}

/** Glide to `pos` (a whole number) and choose that face. */
function pickGo(pos) {
  pick.pos = Math.round(pos);
  $('#tm-pick')?.classList.remove('dragging');
  layoutPick();
  const [face, tree] = PICKS[mod(pick.pos)];
  if (face === P.face && (!tree || tree === P.tree)) return;
  P.face = face;
  if (tree) P.tree = tree;
  savePrefs();
  paint();
}

function wirePicker() {
  const box = $('#tm-pick');
  if (!box) return;
  const stage = box.querySelector('.tm-pick-stage');
  const step = () => (box.querySelector('.tm-pick-item')?.offsetWidth || 150) * 0.92;
  pick.pos = nearest(pickIndex());
  layoutPick();
  stage.onpointerdown = (e) => {
    if (e.button || e.target.closest('button')) return;
    pick.drag = { x: e.clientX, pos: pick.pos, moved: false, item: e.target.closest('.tm-pick-item') };
    stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove = (e) => {
    const g = pick.drag;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dx) < 6) return;
    g.moved = true;
    box.classList.add('dragging');
    pick.pos = g.pos - dx / step();
    layoutPick();
  };
  const up = () => {
    const g = pick.drag;
    if (!g) return;
    pick.drag = null;
    if (g.moved) pickGo(pick.pos);
    else if (g.item) pickGo(pick.pos + g.item._d);            // a click on a face beside it
  };
  stage.onpointerup = up;
  stage.onpointercancel = up;
  // a trackpad's sideways swipe: one face per stroke
  stage.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    const now = performance.now();
    if (now - pick.wheelAt < 380) return;
    pick.wheel += e.deltaX;
    if (Math.abs(pick.wheel) > 30) { pickGo(pick.pos + Math.sign(pick.wheel)); pick.wheel = 0; pick.wheelAt = now; }
  }, { passive: false });
  box.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); pickGo(pick.pos + (e.key === 'ArrowLeft' ? -1 : 1)); }
  };
}

/** The faces in the picker: the middle one plays a short loop, the others stand still. */
function drawPicks(now) {
  const box = $('#tm-pick');
  if (!box) return;
  const t = lessMotion() ? 0 : now / 1000;
  box.querySelectorAll('.tm-pick-item').forEach((el) => {
    if (el.style.visibility === 'hidden') return;
    const live = Math.abs(el._d ?? 9) < 0.5 && !pick.drag;
    const canvas = el.firstChild, key = live ? 'live' : 'still';
    if (!live && canvas._drawn === key) return;
    canvas._drawn = key;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    const [face, tree] = PICKS[+el.dataset.k];
    if (face === 'ring') {
      const fr = live ? 1 - (t % 12) / 12 : 0.7, d = Math.min(W, H) * 0.78;
      ctx.save(); ctx.translate((W - d) / 2, (H - d) / 2);
      drawRing(ctx, d, d, { fraction: fr, color: FOCUS });
      ctx.fillStyle = '#fff'; ctx.font = `300 ${Math.round(d * 0.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(live ? fmt(fr * 1500) : '25:00', d / 2, d / 2);
      ctx.restore();
    } else if (face === 'hourglass') {
      drawHourglass(ctx, W, H, { elapsed: live ? t % 24 : 9, total: 24, done: false, turning: false });
    } else {
      // rain and regrowth, then the leaves fall over 24 s, round and round
      const s = live ? t % 28 : 99;
      drawTree(ctx, W, H, { kind: tree, elapsed: live ? s - 3.2 : 0, total: 24.8, done: false, gen: Math.floor(t / 28),
                            renewal: s < TREE_RENEWAL ? s : Infinity });
    }
  });
}
