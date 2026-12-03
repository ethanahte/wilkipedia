// The study timer (timer/): a light web version of Ethan's Study Clock app for the Mac.
// A plan is a list of blocks (focus or break, any name and length) repeated for some
// rounds. The face is a ring, a pixel hourglass, a candle, a drink, an ice cream or a tree (pixelfaces.js). Full
// screen, or leaving the page alone for a while as the timer runs, opens a calm screen:
// just the face and the time on plain dark or light. The arrows beside the timer change
// its face. Everything is kept in this browser
// (localStorage `wilkipedia-timer`, `wilkipedia-timer-state`), so no account is needed.

import { $, esc, lessMotion } from './ui.js';
import { drawRing, drawHourglass, drawTree, drawCandle, drawDrink, drawIceCream, TREES, DRINKS, ICECREAMS, TREE_RENEWAL, CANDLE_RENEWAL, DRINK_RENEWAL, ICE_RENEWAL } from './pixelfaces.js';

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

// Every face in turn: the ring, the hourglass, the candle, each drink, each ice cream, then each tree.
const PICKS = [['ring', null, 'Ring'], ['hourglass', null, 'Hourglass'], ['candle', null, 'Candle'],
  ...DRINKS.map(([k, n]) => ['drink', k, n]), ...ICECREAMS.map(([k, n]) => ['ice', k, n]), ...TREES.map(([k, n]) => ['tree', k, n])];
const BACKS = [['dark', 'Dark'], ['light', 'Light']];

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off: still works */ } };

const P = Object.assign({ blocks: PRESETS[0].blocks, rounds: 4, skipLast: true, face: 'ring', tree: 'maple', drink: 'boba', ice: 'vanilla',
                          bg: 'dark', sound: true, calm: true, calmAfter: 20 }, read(KEY) || {});
if (!Array.isArray(P.blocks) || !P.blocks.length) P.blocks = PRESETS[0].blocks;
if (!BACKS.some(([v]) => v === P.bg)) P.bg = 'dark';                 // the old picture backgrounds are gone
if (!TREES.some(([v]) => v === P.tree)) P.tree = 'maple';
if (!DRINKS.some(([v]) => v === P.drink)) P.drink = 'boba';
if (!ICECREAMS.some(([v]) => v === P.ice)) P.ice = 'vanilla';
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
      if (P.face === 'tree' || P.face === 'candle' || P.face === 'drink' || P.face === 'ice') f.renewed = now;
    }
  }
  const left = leftNow(), el = total() - left;
  if (P.face === 'hourglass') {
    drawHourglass(ctx, W, H, { elapsed: el, total: total(), done: S.done, turning: now < f.turnUntil, glass,
                               settle: f.turnUntil ? (now - f.turnUntil) / 600 : 1 });
  } else if (P.face === 'drink') {
    const r = (now - f.renewed) / 1000;
    drawDrink(ctx, W, H, { kind: P.drink, elapsed: el, total: total(), done: S.done, glass, t: lessMotion() ? 0 : now / 1000,
                           renewal: r < DRINK_RENEWAL ? r : Infinity });
  } else if (P.face === 'ice') {
    const r = (now - f.renewed) / 1000;
    drawIceCream(ctx, W, H, { kind: P.ice, elapsed: el, total: total(), done: S.done, glass,
                              renewal: r < ICE_RENEWAL ? r : Infinity });
  } else if (P.face === 'candle') {
    const r = (now - f.renewed) / 1000;
    drawCandle(ctx, W, H, { elapsed: el, total: total(), done: S.done, t: lessMotion() ? 0 : now / 1000,
                            renewal: r < CANDLE_RENEWAL ? r : Infinity });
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
      <div class="tm-facebox">
        <button type="button" class="tm-arrow" data-step="-1" aria-label="Previous look">‹</button>
        <div class="tm-face" id="tm-main"><canvas aria-hidden="true"></canvas><span class="tm-time" id="tm-time"></span></div>
        <button type="button" class="tm-arrow next" data-step="1" aria-label="Next look">›</button>
      </div>
      <p class="tm-facename" id="tm-facename" aria-live="polite"></p>
      <p class="tm-sub" id="tm-sub"></p>
      <div class="tm-plan" id="tm-plan" aria-hidden="true"></div>
      <div class="tm-ctl">${btn('tm-go', 'Start')}${btn('tm-skip', 'Skip', ' ghost')}${btn('tm-reset', 'Reset', ' ghost')}${btn('tm-full', 'Full screen', ' ghost')}</div>
    </section>
    <section class="tm-setup" id="tm-setup" aria-label="Set up the timer"></section>`;
  $('#tm-go').onclick = () => (S.running ? pause() : start());
  $('#tm-skip').onclick = () => advance(false);
  $('#tm-reset').onclick = reset;
  $('#tm-full').onclick = () => openCalm(true);
  el.querySelectorAll('.tm-arrow').forEach((b) => { b.onclick = () => stepFace(+b.dataset.step); });
  // swipe the face sideways to change it too
  const face = $('#tm-main');
  face.onpointerdown = (e) => { face._x = e.clientX; };
  face.onpointerup = (e) => {
    const dx = e.clientX - (face._x ?? e.clientX);
    face._x = null;
    if (Math.abs(dx) > 40) stepFace(dx < 0 ? 1 : -1);
  };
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
      <p class="hint">Change how the timer looks with the arrows on either side of it, or swipe it.</p>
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

// ── changing the face ────────────────────────────────────────────────────────────
// The arrows beside the timer (or a swipe) go through every face in turn: the ring, the
// hourglass, the candle, then each tree, and round again. The new one slides in from that
// side and its name shows for a moment.
const N = PICKS.length;
const pickIndex = () => Math.max(0, PICKS.findIndex(([f, k]) => f === P.face && (f === 'tree' ? k === P.tree : f === 'drink' ? k === P.drink : f === 'ice' ? k === P.ice : true)));
let nameTimer = 0;
function stepFace(dir) {
  const k = (((pickIndex() + dir) % N) + N) % N, [face, tree, name] = PICKS[k];
  P.face = face;
  if (face === 'tree') P.tree = tree;
  if (face === 'drink') P.drink = tree;
  if (face === 'ice') P.ice = tree;
  savePrefs();
  paint();
  if (!lessMotion()) {
    $('#tm-main').animate([{ transform: `translateX(${dir * 48}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
                          { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  const label = $('#tm-facename');
  label.textContent = `${name} · ${k + 1} of ${N}`;
  label.classList.add('on');
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => label.classList.remove('on'), 1600);
}

const siteDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

