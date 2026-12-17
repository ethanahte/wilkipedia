// Flashcards for a vocabulary map (courses/<slug>/vocab-map/, Ethan 2026-12-13: "like Quizlet… front the word, back the
// definition and a short concrete example… organize through units"). Cards come from build.py's vocab_cards():
// [id, term, unit, topic, definition html, example, example written by Wilkipedia]. "I know it" ticks are the same
// localStorage list as the map's (wilkipedia-vocab-<slug>), so both views agree.

import { esc, lessMotion } from './ui.js';

// A language deck (`lang`, Spanish 3 first, Ethan 2026-12-17: "like the psych one"): the term is a word in that language
// and its "definition" the English, so both sides are big, a Listen button reads the word aloud (the browser's own
// voice, L key), "English first" turns the cards round, and the units are chapters ("Capítulo 1 · Días inolvidables").
let VOICE = null;
export function pickVoice(lang) {
  if (!('speechSynthesis' in window)) return;
  const pick = () => { const vs = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
    VOICE = vs.find((v) => /-(MX|US)/i.test(v.lang)) || vs[0] || null; };
  pick(); speechSynthesis.addEventListener?.('voiceschanged', pick);
}
// "el / la abogado(a)" -> "el abogado", "resolver (o → ue)" -> "resolver", "juntos, -as" -> "juntos"
const spoken = (t) => t.replace(/el \/ la /g, 'el ').replace(/\([^)]*(→|gerund|\bie\b|\bue\b|\bzc\b)[^)]*\)/g, '').replace(/(\S)\(a\)/g, '$1')
  .replace(/\s\(-a\)/g, '').replace(/,\s*-as?\b/g, '').replace(/,\s*pl\..*$/, '').replace(/[()]/g, '').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim();
export function speak(term, lang) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(spoken(term)); u.lang = VOICE?.lang || lang; if (VOICE) u.voice = VOICE; u.rate = 0.9;
  speechSynthesis.speak(u);
}
const SPK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

// "Definition first" (Ethan 2026-12-14: "you get the def and hide the vocab"): the definition is the front, the term
// and the example (which often names it) the back. The term is blanked out of the definition so it doesn't give itself away.
export const blank = (html, term) => {
  const words = term.replace(/\s*\(.*?\)\s*/g, ' ').trim(), alt = (term.match(/\(([^)]+)\)/) || [])[1];
  const pats = [words, alt].filter((w) => w && w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  if (!pats.length) return html;
  const re = new RegExp(`\\b(?:${pats.join('|')})(?:s|es|'s)?\\b`, 'gi');
  return html.split(/(<[^>]+>)/).map((part) => part.startsWith('<') ? part : part.replace(re, '<span class="fc-blank">_____</span>')).join('');
};

// Each unit's short and long name ("Unit 1", "Biological Bases of Behavior"; "Capítulo 1", "Días inolvidables") and the
// deck's span ("Units 0–2", "Capítulos 1–6"), shared with the quiz.
export function unitLabels(cards, units, lang) {
  const unum = units.map((u, i) => { const t = cards.find((c) => c[2] === i && /^\d+\./.test(c[3])); return t ? parseInt(t[3], 10) : null; });
  const nums = unum.filter((n) => n != null);
  const [U1, U2] = lang ? ['Capítulo', 'Capítulos'] : ['Unit', 'Units'];
  const span = nums.length ? (Math.min(...nums) === Math.max(...nums) ? `${U1} ${nums[0]}` : `${U2} ${Math.min(...nums)}–${Math.max(...nums)}`) : 'All units';
  const uname = (u, i) => {
    const [a, b] = u.split(' · ');
    if (/^(unit|cap)/i.test(a)) return [a, b || ''];
    return unum[i] != null ? [`Unit ${unum[i]}`, b ? `${b}` : a] : [b || a, b ? a : ''];
  };
  return { span, uname };
}

export function mountCards({ cards, units, KEY, onKnown, lang }) {
  if (lang) pickVoice(lang);
  const load = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
  let known = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...known])); } catch { /* storage blocked */ } onKnown?.(); };

  const st = { unit: 'all', topic: 'all', i: 0, flipped: false, shuffle: false, hide: false, defFirst: false, order: [], done: false };
  const unitEl = document.getElementById('fc-units'), topicEl = document.getElementById('fc-topics');
  const deck = document.getElementById('fc-deck'), list = document.getElementById('fc-list'), setH = document.getElementById('fc-set-h');

  // units are named by number (Ethan 2026-12-14: "Units 0–2", never "All units")
  const { span, uname } = unitLabels(cards, units, lang);
  const inSet = () => cards.filter((c) => (st.unit === 'all' || c[2] === st.unit) && (st.topic === 'all' || c[3] === st.topic));
  const topicName = (t) => { const m = t.match(/^([\d.]+)\s+(.*)$/); return m ? [m[1], m[2]] : ['', t]; };

  function build(keepPlace) {
    const cur = st.order[st.i];
    let set = inSet();
    if (st.hide) set = set.filter((c) => !known.has(c[1]));
    st.order = set.map((c) => cards.indexOf(c));
    if (st.shuffle) for (let k = st.order.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [st.order[k], st.order[j]] = [st.order[j], st.order[k]]; }
    st.i = keepPlace && st.order.includes(cur) ? st.order.indexOf(cur) : 0;
    st.flipped = false; st.done = false;
  }

  function paintUnits() {
    const count = (u) => { const s = cards.filter((c) => u === 'all' || c[2] === u); return [s.filter((c) => known.has(c[1])).length, s.length]; };
    const btn = (u, b, small) => { const [k, n] = count(u);
      return `<button type="button" data-u="${u}" aria-pressed="${st.unit === u}"><b>${esc(b)}</b>${small ? `<span>${esc(small)}</span>` : ''}
        <i class="fc-meter" style="--k:${n ? k / n : 0}"></i><small>${k} of ${n}</small></button>`; };
    unitEl.innerHTML = btn('all', span, 'Every card here') + units.map((u, i) => btn(i, ...uname(u, i))).join('');
    const topics = [...new Set(cards.filter((c) => st.unit === 'all' || c[2] === st.unit).map((c) => c[3]))];
    topicEl.innerHTML = `<button type="button" data-t="all" aria-pressed="${st.topic === 'all'}">All topics</button>` + topics.map((t) => {
      const [n, name] = topicName(t);
      return `<button type="button" data-t="${esc(t)}" aria-pressed="${st.topic === t}">${n ? `<span>${esc(n)}</span>` : ''}${esc(name)}</button>`;
    }).join('');
  }

  function face(c) {
    const [, term, , topic, def, ex, mine] = c;
    const isK = known.has(term);
    if (lang) {
      const tag = isK ? '<span class="fc-known">Known</span>' : '';
      const top = `<span class="fc-topic">${esc(topicName(topic).join(' '))}</span>${tag}`;
      const word = `<span class="fc-term" lang="${lang}" translate="no">${esc(term)}</span><button type="button" class="fc-say" data-act="say" aria-label="Listen to ${esc(term)}">${SPK} Listen</button>`;
      const en = `<span class="fc-term fc-en">${def.replace(/<\/?p>/g, '')}</span>`;
      const [f, b] = st.defFirst ? [en, word] : [word, en];
      return `<div class="fc-card fc-lang${st.flipped ? ' flipped' : ''}" id="fc-card" role="button" tabindex="0" aria-label="${st.flipped ? 'Showing the answer' : 'Flip for the answer'}">
      <div class="fc-inner">
        <div class="fc-face fc-front" aria-hidden="${st.flipped}">${top}${f}<span class="fc-hint">Tap to flip</span></div>
        <div class="fc-face fc-back" aria-hidden="${!st.flipped}">${top}${b}<span class="fc-hint">Tap to flip back</span></div>
      </div>
    </div>`;
    }
    const exHtml = ex ? `<div class="fc-ex"><span class="fc-lab">Example${mine ? ' <i title="Added by Wilkipedia">◦</i>' : ''}</span><p>${esc(ex)}</p></div>` : '';
    if (st.defFirst) return `<div class="fc-card fc-rev${st.flipped ? ' flipped' : ''}" id="fc-card" role="button" tabindex="0" aria-label="${st.flipped ? esc(term) : 'Definition. Flip for the term'}">
      <div class="fc-inner">
        <div class="fc-face fc-front" aria-hidden="${st.flipped}">
          <span class="fc-topic">${esc(topicName(topic).join(' '))}</span>${isK ? '<span class="fc-known">Known</span>' : ''}
          <div class="fc-def">${blank(def, term)}</div>
          <span class="fc-hint">Tap to see the term</span>
        </div>
        <div class="fc-face fc-back" aria-hidden="${!st.flipped}">
          <span class="fc-topic">${esc(topicName(topic).join(' '))}</span>${isK ? '<span class="fc-known">Known</span>' : ''}
          <span class="fc-term" translate="no">${esc(term)}</span>
          ${exHtml}
        </div>
      </div>
    </div>`;
    return `<div class="fc-card${st.flipped ? ' flipped' : ''}" id="fc-card" role="button" tabindex="0" aria-label="${esc(term)}. ${st.flipped ? 'Showing the definition' : 'Flip for the definition'}">
      <div class="fc-inner">
        <div class="fc-face fc-front" aria-hidden="${st.flipped}">
          <span class="fc-topic">${esc(topicName(topic).join(' '))}</span>${isK ? '<span class="fc-known">Known</span>' : ''}
          <span class="fc-term" translate="no">${esc(term)}</span>
          <span class="fc-hint">Tap to flip</span>
        </div>
        <div class="fc-face fc-back" aria-hidden="${!st.flipped}">
          <span class="fc-topic">${esc(term)}</span>${isK ? '<span class="fc-known">Known</span>' : ''}
          <div class="fc-def">${def}</div>
          ${exHtml}
        </div>
      </div>
    </div>`;
  }

  function paintDeck(dir) {
    keep();
    const n = st.order.length;
    if (!n) {
      deck.innerHTML = `<div class="fc-empty"><p><b>Nothing to study here.</b> ${st.hide ? 'You know every card in this set.' : ''}</p>
        ${st.hide ? '<button class="btn ghost" type="button" data-act="unhide">Show all cards</button>' : ''}</div>`;
      return;
    }
    if (st.done) {
      const set = st.order.map((x) => cards[x]), k = set.filter((c) => known.has(c[1])).length;
      deck.innerHTML = `<div class="fc-empty fc-end"><p class="fc-big">${k}<span> of ${n} known</span></p>
        <div class="fc-row-btns">${k < n ? `<button class="btn" type="button" data-act="learning">Study the ${n - k} still learning</button>` : ''}
        <button class="btn ghost" type="button" data-act="restart">Start over</button></div></div>`;
      return;
    }
    const c = cards[st.order[st.i]];
    deck.innerHTML = `${face(c)}
      <div class="fc-ctrl">
        <button class="fc-nav" type="button" data-act="prev" aria-label="Previous card" ${st.i ? '' : 'disabled'}>‹</button>
        <span class="fc-pos"><b>${st.i + 1}</b> / ${n}</span>
        <button class="fc-nav" type="button" data-act="next" aria-label="Next card">›</button>
      </div>
      <div class="fc-judge">
        <button class="btn ghost" type="button" data-act="learning-one">Still learning</button>
        <button class="btn" type="button" data-act="know">I know it</button>
      </div>
      <div class="fc-opts">
        <button type="button" class="fc-opt" data-act="shuffle" aria-pressed="${st.shuffle}">Shuffle</button>
        <button type="button" class="fc-opt" data-act="hide" aria-pressed="${st.hide}">Hide known</button>
        <button type="button" class="fc-opt" data-act="deffirst" aria-pressed="${st.defFirst}">${lang ? 'English first' : 'Definition first'}</button>
      </div>
      <div class="fc-bar" aria-hidden="true"><i style="width:${((st.i + 1) / n) * 100}%"></i></div>`;
    if (dir && !lessMotion()) document.getElementById('fc-card').animate(
      [{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  function paintList() {
    const set = inSet();
    setH.innerHTML = `Terms in this set <span>${set.length}</span>`;
    list.innerHTML = set.map((c) => {
      const [, term, , , def, ex, mine] = c, k = known.has(term);
      return `<li class="${k ? 'known' : ''}"><button type="button" class="fc-lterm" data-go="${cards.indexOf(c)}" translate="no">${esc(term)}</button>
        <div class="fc-ldef">${def}${ex ? `<p class="fc-lex"><span>Example${mine ? ' ◦' : ''}</span>${esc(ex)}</p>` : ''}</div>
        <button type="button" class="fc-tick" data-tick="${esc(term)}" aria-pressed="${k}" aria-label="${k ? 'Known' : 'Mark as known'}: ${esc(term)}">✓</button></li>`;
    }).join('');
  }

  const paint = (dir) => { paintUnits(); paintDeck(dir); paintList(); };
  const go = (d) => {
    if (d > 0 && st.i >= st.order.length - 1) { st.done = true; paintDeck(); return; }
    st.i = Math.max(0, Math.min(st.order.length - 1, st.i + d)); st.flipped = false; paintDeck(d);
  };
  const flip = () => {
    const el = document.getElementById('fc-card'); if (!el) return;
    st.flipped = !st.flipped; el.classList.toggle('flipped', st.flipped);
    el.querySelector('.fc-front').setAttribute('aria-hidden', st.flipped);
    el.querySelector('.fc-back').setAttribute('aria-hidden', !st.flipped);
  };
  const mark = (term, on) => { on ? known.add(term) : known.delete(term); save(); };

  unitEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    st.unit = b.dataset.u === 'all' ? 'all' : +b.dataset.u; st.topic = 'all'; build(); paint();
  });
  topicEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    st.topic = b.dataset.t; build(); paint();
  });
  deck.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) { if (e.target.closest('#fc-card')) flip(); return; }
    const c = cards[st.order[st.i]];
    if (a === 'say') speak(c[1], lang);
    else if (a === 'prev') go(-1);
    else if (a === 'next') go(1);
    else if (a === 'know') { mark(c[1], true); paintUnits(); paintList(); go(1); }
    else if (a === 'learning-one') { mark(c[1], false); paintUnits(); paintList(); go(1); }
    else if (a === 'shuffle') { st.shuffle = !st.shuffle; build(true); paintDeck(); }
    else if (a === 'deffirst') { st.defFirst = !st.defFirst; st.flipped = false; paintDeck(); }
    else if (a === 'hide') { st.hide = !st.hide; build(true); paintDeck(); }
    else if (a === 'unhide') { st.hide = false; build(); paintDeck(); }
    else if (a === 'restart') { build(); paintDeck(); }
    else if (a === 'learning') { st.hide = true; build(); paintDeck(); }
  });
  list.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tick]');
    if (t) { mark(t.dataset.tick, !known.has(t.dataset.tick)); paint(); return; }
    const g = e.target.closest('[data-go]'); if (!g) return;
    const at = st.order.indexOf(+g.dataset.go);
    if (at < 0) { st.hide = false; build(); }
    st.i = Math.max(0, st.order.indexOf(+g.dataset.go)); st.flipped = false; st.done = false; paintDeck();
    deck.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth', block: 'center' });
  });
  document.addEventListener('keydown', (e) => {
    if (deck.closest('[hidden]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const tg = e.target instanceof Element ? e.target : document.body;
    if (tg.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if ((e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') && !tg.closest('button:not(#fc-card), a')) { e.preventDefault(); flip(); }
    else if (e.key === 'Enter' && tg.id === 'fc-card') { e.preventDefault(); flip(); }
    else if (lang && (e.key === 'l' || e.key === 'L')) { const c = cards[st.order[st.i]]; if (c && !st.done) speak(c[1], lang); }
  });
  // a sideways swipe on the card moves to the next or previous one
  let sx = null;
  deck.addEventListener('pointerdown', (e) => { if (e.target.closest('#fc-card') && e.pointerType !== 'mouse') sx = e.clientX; });
  deck.addEventListener('pointerup', (e) => {
    if (sx == null) return; const d = e.clientX - sx; sx = null;
    if (Math.abs(d) > 60) { e.preventDefault(); go(d < 0 ? 1 : -1); deck.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true }); }
  });

  // Where you were (Ethan 2026-12-14: leaving the page started the deck over): the unit, topic, Shuffle, Hide known, the
  // deck's order and the card, in localStorage <KEY>-place. A saved order is used only if it is still exactly this set.
  const PLACE = KEY + '-place';
  function keep() {
    try { localStorage.setItem(PLACE, JSON.stringify({ unit: st.unit, topic: st.topic, shuffle: st.shuffle, hide: st.hide, defFirst: st.defFirst, order: st.order, i: st.i, done: st.done })); } catch { /* storage blocked */ }
  }
  let back = null;
  try { back = JSON.parse(localStorage.getItem(PLACE) || 'null'); } catch { back = null; }
  if (back && (back.unit === 'all' || units[back.unit] != null)) {
    st.unit = back.unit; st.topic = back.topic ?? 'all'; st.shuffle = !!back.shuffle; st.hide = !!back.hide; st.defFirst = !!back.defFirst;
    if (st.topic !== 'all' && !cards.some((c) => c[3] === st.topic)) st.topic = 'all';
  }
  build();
  if (back && Array.isArray(back.order)) {
    const same = back.order.length === st.order.length && [...back.order].sort((a, b) => a - b).join() === [...st.order].sort((a, b) => a - b).join();
    if (same) st.order = back.order.slice();
    const at = back.order[back.i], j = st.order.indexOf(at);
    if (j >= 0) { st.i = j; st.done = !!back.done && j === st.order.length - 1; }
  }
  paint();
  return { refresh() { known = load(); paint(); } };
}
