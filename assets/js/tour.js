// The welcome tour: speech bubbles that point at the header's buttons and say
// what each one is for. It starts right after a member agrees to the Terms,
// which happens once per person on their first sign-in (termsGate in ui.js),
// and More → Take the tour or Settings → Pages replays it. The What's new tour
// (below) uses the same bubbles.
//
// Steps whose button isn't on screen (a phone layout, a hidden Contribute
// button, review-team links for everyone else) are skipped, so one list serves
// every visitor. A step's `sel` is a list: the first visible match wins.

import { $, esc, lessMotion } from './ui.js';

const STEPS = (name) => [
  { title: name && name !== 'there' ? `Welcome, ${name}!` : 'Welcome to Wilkipedia!', text: 'Here’s a 30-second look at where everything is. You can leave any time.', next: 'Show me' },
  { sel: ['.main-nav a[href$="map/"]'], title: 'Campus map',
    text: 'Find any room, who teaches there and when. There’s a 3D campus you can walk around, too.' },
  { sel: ['.main-nav a[href$="subjects/"]'], title: 'Classes',
    text: 'Every class at Wilcox, by subject: test style, grading, homework and tips from students who took it.' },
  { sel: ['.main-nav a[href$="guides/"]'], title: 'Study guides', text: 'Study guides students made, connected by class and topic.' },
  { sel: ['.main-nav .more summary'], title: 'More',
    text: 'The bell schedule, calendar, cafeteria menu, clubs, sports, teachers and Settings.' },
  { sel: ['.hsearch', '.search-btn', '.hero .big-search'], title: 'Search',
    text: navigator.platform?.startsWith('Mac') ? 'Classes, teachers, rooms, clubs and more. Press ⌘K from any page.'
      : 'Classes, teachers, rooms, clubs and more. Press Ctrl K from any page.' },
  { sel: ['#theme-toggle'], title: 'Night mode', text: 'The moon switches Wilkipedia to night mode, and the sun switches it back.' },
  { sel: ['.main-nav .more summary', '.menu-btn'], title: 'Language', text: 'Read Wilkipedia in 15 other languages: it’s at the bottom of More.' },
  { sel: ['.acct .who', '.menu-btn'], title: 'Your menu', text: 'Your Dashboard, your profile and Settings (language, text size, motion, class colour, cookies and the rest) are all in here.' },
  { sel: ['#contribute-fab'], title: 'Contribute',
    text: 'Know something about a class? Add info, a tip or a study guide. Reviewers check it, and you earn points on the Leaderboard.' },
  { sel: ['#bounty-tab'], title: 'Bounties', text: 'Pages that still need writing. Claim one and write it up.' },
  { sel: ['.nav-review'], title: 'Review', text: 'Check what students send in before it’s published. It opens the review part of your Dashboard.' },
  { sel: ['.auth .who'], title: 'Your account', text: 'Change your name, pick a picture, set your class year and see your notifications.' },
  { title: 'That’s it!', text: 'Take this tour again any time: More → Take the tour. Thanks for helping build Wilkipedia.', next: 'Done' },
];

// ── What's new (Ethan, 2026-12-04: "for all the new updates and functions give them a tour, and notification") ──
// When something new ships, bump NEWS_V and rewrite NEWS_STEPS. Members who signed in before see a notice once
// ("New on Wilkipedia … Show me"), which opens this tour; new members skip it (the welcome tour marks it seen).
// Anyone can replay it from More → What's new or Settings → Pages. Stored: localStorage wilkipedia-news-seen.
export const NEWS_V = 1;
export const NEWS_DATE = 'December 2026';
const NEWS_STEPS = () => [
  { title: `What’s new · ${NEWS_DATE}`, text: 'A few new things on Wilkipedia. A quick look, and you can leave any time.', next: 'Show me' },
  { sel: ['.main-nav .more summary', '.menu-btn'], title: 'My classes',
    text: 'In More. With a school account, save your schedule once: each class shows its teacher, room, your teacher’s version and what’s new, and the home page tells you which class you’re in now. Only you can see it.' },
  { sel: ['.acct .who', '.menu-btn', '.auth .who'], title: 'A daily summary',
    text: 'One notification a day on your phone or computer, only when something’s new: replies, your posts, your classes. Off until you turn it on in Settings → Notifications.' },
  { sel: ['#contribute-fab'], title: 'Start with the syllabus',
    text: 'Adding a teacher’s version? Pick the syllabus PDF first: we black out the teacher’s email and phone for you, then suggest answers to the questions, reworded from the syllabus.' },
  { sel: ['.main-nav a[href$="subjects/"]'], title: 'Teacher versions, by year',
    text: 'On every class page: who wrote it and which school year, a tab for each year, answers grouped by topic, and an “Anything else” section.' },
  { title: 'That’s what’s new', text: 'See this again any time: More → What’s new.', next: 'Done' },
];
const NEWS_KEY = 'wilkipedia-news-seen';
const newsSeen = () => { try { return Number(localStorage.getItem(NEWS_KEY)) || 0; } catch { return NEWS_V; } };
const markNewsSeen = () => { try { localStorage.setItem(NEWS_KEY, String(NEWS_V)); } catch { /* storage blocked */ } };

// The once-only notice for members who haven't seen this round of news. Never over the Terms screen or
// another tour, and only if the "seen" mark can be saved (otherwise it would come back on every page).
export async function announceNews(s, toast) {
  const u = s.user();
  if (!u || newsSeen() >= NEWS_V || active || document.documentElement.classList.contains('gated') || document.querySelector('#cdx')) return;
  markNewsSeen();
  if (newsSeen() < NEWS_V) return;
  toast(`New on Wilkipedia: My classes, a daily summary and help with syllabi.`, 'info', {
    id: 'news', duration: 0, action: { label: 'Show me', run: () => startTour(u.name, 'news') } });
}

const visible = (el) => {
  if (!el || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};
const find = (sel) => sel?.map((s) => $(s)).find(visible) || null;

let active = null;

// kind: 'welcome' (the first-sign-in tour) or 'news' (What's new)
export function startTour(name = 'there', kind = 'welcome') {
  active?.end();
  if (kind === 'welcome') markNewsSeen();          // a new member doesn't need the news on top of the welcome
  const steps = (kind === 'news' ? NEWS_STEPS() : STEPS(name)).filter((s) => !s.sel || find(s.sel));
  let i = 0;
  let target = null;

  const root = document.createElement('div');
  root.className = 'tour' + (lessMotion() ? ' still' : '');
  root.innerHTML = `<div class="tour-spot"></div>
    <div class="tour-bubble" role="dialog" aria-modal="true" aria-labelledby="tour-t" aria-describedby="tour-x">
      <span class="tour-arrow" aria-hidden="true"></span>
      <p class="tour-n"></p><h2 id="tour-t"></h2><p id="tour-x"></p>
      <div class="tour-acts"><button type="button" class="tour-skip">Skip tour</button><span></span>
        <button type="button" class="btn ghost small tour-back">Back</button><button type="button" class="btn small tour-next">Next</button></div>
    </div>`;
  const spot = $('.tour-spot', root), bubble = $('.tour-bubble', root), arrow = $('.tour-arrow', root);

  function place() {
    const pad = 6, gap = 14, m = 12;
    root.classList.toggle('free', !target);          // before measuring: it changes the width
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    if (!target) {
      bubble.style.left = `${Math.max(m, (innerWidth - bw) / 2)}px`;
      bubble.style.top = `${Math.max(m, (innerHeight - bh) / 2)}px`;
      return;
    }
    const r = target.getBoundingClientRect();
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    // Below the button if it fits, otherwise above (the corner buttons)
    const below = r.bottom + pad + gap + bh <= innerHeight - m || r.top < innerHeight / 2;
    const top = below ? r.bottom + pad + gap : r.top - pad - gap - bh;
    const cx = r.left + r.width / 2;
    const left = Math.min(Math.max(m, cx - bw / 2), innerWidth - bw - m);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${Math.max(m, top)}px`;
    arrow.className = 'tour-arrow ' + (below ? 'up' : 'down');
    arrow.style.left = `${Math.min(Math.max(18, cx - left), bw - 18)}px`;
  }

  function show(n) {
    i = n;
    const s = steps[i];
    target = s.sel ? find(s.sel) : null;
    if (target && !target.closest('header, .fab, .bounty-fab, .contribute-fab')) target.scrollIntoView({ block: 'center' });
    $('.tour-n', root).textContent = s.sel ? `${steps.filter((x) => x.sel).indexOf(s) + 1} of ${steps.filter((x) => x.sel).length}` : '';
    $('#tour-t', root).textContent = s.title;
    $('#tour-x', root).innerHTML = esc(s.text);
    $('.tour-back', root).hidden = i <= 1;       // nothing to go back to before the first button
    $('.tour-skip', root).hidden = i === steps.length - 1;
    $('.tour-next', root).textContent = s.next || (i === steps.length - 2 ? 'Finish' : 'Next');
    place();
    $('.tour-next', root).focus({ preventScroll: true });
  }

  const onKey = (e) => {
    if (e.key === 'Escape') end();
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft' && i > 1) show(i - 1);
    else if (e.key === 'Tab') {                 // keep focus inside the bubble
      const f = [...bubble.querySelectorAll('button:not([hidden])')];
      const k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };
  const next = () => (i < steps.length - 1 ? show(i + 1) : end());
  function end() {
    root.remove();
    removeEventListener('resize', place);
    removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey, true);
    active = null;
  }

  $('.tour-next', root).onclick = next;
  $('.tour-back', root).onclick = () => show(i - 1);
  $('.tour-skip', root).onclick = end;
  // A click on the dimmed page moves on, like most tours; the page itself is
  // blocked until the tour ends so nobody navigates away mid-sentence.
  root.addEventListener('click', (e) => { if (e.target === root || e.target === spot) next(); });
  addEventListener('resize', place);
  addEventListener('scroll', place, true);
  document.addEventListener('keydown', onKey, true);
  document.body.append(root);
  active = { end };
  show(0);
}
