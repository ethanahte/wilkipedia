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

export function mountQuiz({ cards, units, KEY, lang, el }) {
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

  function wrongs(c, dir) {
    const g = lang ? new Set(glosses(c[4])) : null;
    const ok = (x) => x !== c && x[1].toLowerCase() !== c[1].toLowerCase()
      && (!lang || !glosses(x[4]).some((y) => g.has(y)));
    const pick = [], seen = new Set();
    for (const pool of [cards.filter((x) => x[3] === c[3]), cards.filter((x) => x[2] === c[2]), cards]) {
      for (const x of shuffle(pool.filter(ok))) {
        const k = dir === 't2d' ? text(x[4]).toLowerCase() : x[1].toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k); pick.push(x);
        if (pick.length === 3) return pick;
      }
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
