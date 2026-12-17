// Multiple-choice quiz for a vocabulary page (courses/<slug>/vocab-map/#quiz; Ethan 2026-12-17: "quiz mcq for both…
// def choose vocab and the other way around"). Same cards as the flashcards (build.py's vocab_cards()). A question shows
// a definition and four terms, or a term and four definitions (or, in a language deck, the English and four Spanish
// words, or the other way round), or a mix. Wrong choices come from the same topic first, then the same unit, so they
// are close enough to make you think, and never one that would also be right (two words that share an English
// meaning, like el compás and el ritmo). The term is blanked out of any definition shown, so it can't give itself away.
// The setup is kept in localStorage <KEY>-quiz. Nothing is written to the "I know it" list.

import { esc, lessMotion } from './ui.js';
import { blank, speak, pickVoice, unitLabels } from './flashcards.js';

const SPK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const shuffle = (a) => { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
const text = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' ').trim(); };

// a definition short enough to be a choice: its first paragraph, whole sentences up to ~240 characters
function gist(html) {
  const first = (html.match(/<p>([\s\S]*?)<\/p>/) || [, html])[1];
  const sents = first.split(/(?<=[.!?])\s+(?=[A-Z<])/);
  let out = '';
  for (const s of sents) { if (out && text(out + ' ' + s).length > 240) break; out = out ? `${out} ${s}` : s; if (text(out).length >= 90) break; }
  return out;
}
// the meanings in an English gloss, for spotting two words that would both be right: "to flex, to stretch" -> flex, stretch
const glosses = (h) => text(h).toLowerCase().replace(/\(.*?\)/g, '').split(/[,;/]|\bor\b/).map((g) => g.replace(/^\s*(to|the|a|an)\s+/, '').replace(/[.…!¡¿?]/g, '').trim()).filter(Boolean);

export function mountQuiz({ cards, units, KEY, lang, el, xlinks }) {
  if (lang) pickVoice(lang);
  const PREF = KEY + '-quiz';
  const { span, uname } = unitLabels(cards, units, lang);
  const [T, D] = lang ? ['Español', 'English'] : ['Term', 'Definition'];
  const DIRS = [['d2t', `${D} → ${T}`], ['t2d', `${T} → ${D}`], ['mix', 'Mixed']];
  let pref = { unit: 'all', dir: 'd2t', n: 10 };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch { /* storage blocked */ }
  if (pref.unit !== 'all' && units[pref.unit] == null) pref.unit = 'all';
  const keep = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { /* storage blocked */ } };

  let qs = [], at = 0, picked = null, score = 0, missed = [];

  // Wrong choices that are easy to mix up (Ethan 2026-12-17: "make the choices more confusing… put easy to mix up terms
  // together"). Every other card gets a score: the same topic and unit; for a language deck the same kind of word (a verb
  // with verbs, a noun with nouns: "to …" in the English, or an article in front); terms that look alike (shared letter
  // runs: confirmation bias / hindsight bias, entrenarse / entrenamiento); definitions that use the same words (the two
  // nerve cells, two memory processes); and the map's own "same word, different idea" links. The best few, with a little
  // randomness so a retry isn't the same three, are the wrong answers.
  const STOP = new Set('the a an to of and or in on for with by is are be as at it its that this from into their they them his her one someone something when which who what how than more most not can also your you'.split(' '));
  const bare = (t) => t.toLowerCase().replace(/\b(el|la|los|las|un|una)\b\s*(\/\s*(el|la)\b)?\s*/g, '').replace(/\(.*?\)|,\s*-as?\b|,\s*pl\..*$/g, '').replace(/[^\p{L} ]/gu, ' ').trim();
  const tri = (t) => { const w = ` ${bare(t)} `, o = new Set(); for (let i = 0; i < w.length - 2; i++) o.add(w.slice(i, i + 3)); return o; };
  const stem = (w) => w.replace(/(ing|ed|es|s|ly|al|ion|ive)$/, '');
  const words = (h) => new Set(text(h).toLowerCase().replace(/[^\p{L} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map(stem));
  const jac = (A, B) => { if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / (A.size + B.size - n); };
  const kindOf = (c) => /^\s*to\s/i.test(text(c[4])) ? 'v' : /^(el|la|los|las)\b/i.test(c[1]) ? 'n' : /,\s*-a\b/.test(c[1]) || /^\p{L}+$/u.test(c[1]) && /(o|e|l|z|ble|ista|ente|ante)$/.test(c[1]) && !/\s/.test(text(c[4])) ? 'a' : 'x';
  const F = new Map(cards.map((c) => [c, { tri: tri(c[1]), words: words(lang ? c[4] : gist(c[4])), kind: lang ? kindOf(c) : '' }]));
  // the map's links: "is the same idea as" would be two right answers, so never together; "same word, different idea"
  // is the classic mix-up; any other link (hypothalamus → pituitary gland) is a related idea worth a little
  const pair = (a, b) => [a, b].map((x) => x.toLowerCase()).sort().join('|');
  const LINK = new Map((xlinks || []).map(([a, w, b]) => [pair(a, b), /same idea/i.test(w) && !/different/i.test(w) ? 'same' : /different/i.test(w) ? 'mix' : 'rel']));

  function wrongs(c, dir) {
    const g = lang ? new Set(glosses(c[4])) : null;
    const ok = (x) => x !== c && x[1].toLowerCase() !== c[1].toLowerCase() && LINK.get(pair(x[1], c[1])) !== 'same'
      && (!lang || !glosses(x[4]).some((y) => g.has(y)));
    const fc = F.get(c), [wt, wd] = dir === 'd2t' ? [9, 4] : [4, 9];
    const scored = cards.filter(ok).map((x) => {
      const fx = F.get(x);
      const sc = (x[3] === c[3] ? 2.5 : 0) + (x[2] === c[2] ? 1 : 0) + (lang && fx.kind === fc.kind && fc.kind !== 'x' ? 3 : 0)
        + wt * jac(fx.tri, fc.tri) + wd * jac(fx.words, fc.words)
        + ({ mix: 8, rel: 3 }[LINK.get(pair(x[1], c[1]))] || 0) + Math.random() * 1.2;
      return [sc, x];
    }).sort((p, q) => q[0] - p[0]);
    const pick = [], seen = new Set();
    for (const [, x] of scored) {
      const k = dir === 't2d' ? text(x[4]).toLowerCase() : x[1].toLowerCase();
      if (seen.has(k) || pick.some((y) => LINK.get(pair(x[1], y[1])) === 'same')) continue;   // two of the same idea: both easy to rule out
      seen.add(k); pick.push(x);
      if (pick.length === 3) break;
    }
    return pick;
  }

  function start(set) {
    const pool = set || cards.filter((c) => pref.unit === 'all' || c[2] === pref.unit);
    const chosen = shuffle(pool.slice()).slice(0, set ? pool.length : (pref.n === 'all' ? pool.length : pref.n));
    qs = chosen.map((c) => {
      const dir = pref.dir === 'mix' ? (Math.random() < 0.5 ? 'd2t' : 't2d') : pref.dir;
      return { c, dir, opts: shuffle([c, ...wrongs(c, dir)]) };
    });
    at = 0; score = 0; missed = []; picked = null;
    paint();
    el.querySelector('.qz-q')?.focus({ preventScroll: true });
  }

  const def = (c, short) => lang ? text(c[4]) : blank(short ? gist(c[4]) : c[4].replace(/<a [^>]*>(.*?)<\/a>/g, '$1'), c[1]);
  const say = (c) => lang ? `<button type="button" class="fc-say qz-say" data-say="${esc(c[1])}" aria-label="Listen to ${esc(c[1])}">${SPK} Listen</button>` : '';

  function setup() {
    const chip = (v, b, s) => `<button type="button" data-unit="${v}" aria-pressed="${pref.unit === v}"><b>${esc(b)}</b>${s ? `<span>${esc(s)}</span>` : ''}
      <small>${cards.filter((c) => v === 'all' || c[2] === v).length} ${lang ? 'words' : 'terms'}</small></button>`;
    el.innerHTML = `<div class="qz-setup">
      <h2 class="qz-h">Quiz yourself</h2>
      <p class="qz-lab">Which ${lang ? 'chapters' : 'units'}</p>
      <div class="fc-units qz-units">${chip('all', span, '')}${units.map((u, i) => chip(i, ...uname(u, i))).join('')}</div>
      <p class="qz-lab">Questions</p>
      <div class="qz-seg" role="group" aria-label="Question type">${DIRS.map(([v, l]) => `<button type="button" data-dir="${v}" aria-pressed="${pref.dir === v}">${esc(l)}</button>`).join('')}</div>
      <p class="qz-lab">How many</p>
      <div class="qz-seg" role="group" aria-label="How many questions">${[10, 20, 30, 'all'].map((n) => `<button type="button" data-n="${n}" aria-pressed="${pref.n === n}">${n === 'all' ? 'All' : n}</button>`).join('')}</div>
      <p class="qz-go"><button class="btn" type="button" data-act="start">Start the quiz</button></p>
    </div>`;
  }

  function paint() {
    if (at >= qs.length) return end();
    const q = qs[at], { c, dir, opts } = q, done = picked != null;
    const prompt = dir === 'd2t'
      ? `<span class="qz-kind">${lang ? 'Which word means' : 'Which term is this?'}</span><div class="qz-def${lang ? ' qz-big' : ''}">${def(c)}</div>`
      : `<span class="qz-kind">${lang ? 'What does it mean?' : 'Which definition fits?'}</span><div class="qz-term" ${lang ? `lang="${lang}" translate="no"` : ''}>${esc(c[1])}</div>${say(c)}`;
    const opt = (x, i) => {
      const right = x === c, cls = done ? (right ? ' right' : i === picked ? ' wrong' : ' dim') : '';
      const body = dir === 'd2t' ? `<span ${lang ? `lang="${lang}" translate="no"` : ''}>${esc(x[1])}</span>` : `<span>${def(x, true)}</span>`;
      return `<button type="button" class="qz-opt${dir === 't2d' && !lang ? ' long' : ''}${cls}" data-i="${i}" ${done ? 'aria-disabled="true"' : ''}><kbd>${i + 1}</kbd>${body}</button>`;
    };
    el.innerHTML = `<div class="qz-run">
      <div class="qz-top"><span class="qz-pos"><b>${at + 1}</b> / ${qs.length}</span><span class="qz-score">${score} right</span>
        <button type="button" class="fc-opt" data-act="quit">End quiz</button></div>
      <div class="fc-bar" aria-hidden="true"><i style="width:${(at / qs.length) * 100}%"></i></div>
      <div class="qz-q" tabindex="-1">${prompt}</div>
      <div class="qz-opts${dir === 't2d' && !lang ? ' qz-col' : ''}">${opts.map(opt).join('')}</div>
      <p class="qz-next" aria-live="polite">${done ? `<span class="qz-verdict ${opts[picked] === c ? 'ok' : 'no'}">${opts[picked] === c ? 'Right.' : 'Not quite. The right answer is marked.'}</span>
        <button class="btn" type="button" data-act="next">${at + 1 < qs.length ? 'Next' : 'See your score'}</button>` : '<span class="qz-tip">Press 1–4 to answer</span>'}</p>
    </div>`;
  }

  function end() {
    const n = qs.length, pct = n ? Math.round((score / n) * 100) : 0;
    el.innerHTML = `<div class="qz-end">
      <p class="fc-big">${score}<span> of ${n} right · ${pct}%</span></p>
      <div class="fc-row-btns">${missed.length ? `<button class="btn" type="button" data-act="retry">Retry the ${missed.length} you missed</button>` : ''}
        <button class="btn ghost" type="button" data-act="again">New quiz</button></div>
      ${missed.length ? `<h3 class="fc-h">Missed <span>${missed.length}</span></h3><ul class="fc-list">${missed.map((c) => `<li><span class="fc-lterm" ${lang ? `lang="${lang}" translate="no"` : ''}>${esc(c[1])}</span>
        <div class="fc-ldef">${lang ? c[4] : c[4].replace(/<a [^>]*>(.*?)<\/a>/g, '$1')}</div><span></span></li>`).join('')}</ul>` : ''}
    </div>`;
  }

  function answer(i) {
    if (picked != null || at >= qs.length) return;
    picked = i;
    const q = qs[at];
    if (q.opts[i] === q.c) score++; else missed.push(q.c);
    paint();
    el.querySelector('[data-act="next"]')?.focus({ preventScroll: true });
  }
  function next() { at++; picked = null; paint(); if (!lessMotion()) el.querySelector('.qz-q')?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); }

  el.addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]'); if (s) { speak(s.dataset.say, lang); return; }
    const o = e.target.closest('.qz-opt'); if (o) { answer(+o.dataset.i); return; }
    const u = e.target.closest('[data-unit]'); if (u) { pref.unit = u.dataset.unit === 'all' ? 'all' : +u.dataset.unit; keep(); setup(); return; }
    const d = e.target.closest('[data-dir]'); if (d) { pref.dir = d.dataset.dir; keep(); setup(); return; }
    const n = e.target.closest('[data-n]'); if (n) { pref.n = n.dataset.n === 'all' ? 'all' : +n.dataset.n; keep(); setup(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'start') start();
    else if (a === 'next') next();
    else if (a === 'retry') start(missed.slice());
    else if (a === 'again' || a === 'quit') setup();
  });
  document.addEventListener('keydown', (e) => {
    if (el.closest('[hidden]') || e.metaKey || e.ctrlKey || e.altKey || !qs.length || at >= qs.length || !el.querySelector('.qz-run')) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (/^[1-4]$/.test(e.key) && picked == null) { e.preventDefault(); answer(+e.key - 1); }
    else if ((e.key === 'Enter' || e.key === 'ArrowRight') && picked != null) { e.preventDefault(); next(); }
    else if (lang && (e.key === 'l' || e.key === 'L')) speak(qs[at].c[1], lang);
  });
  setup();
}
