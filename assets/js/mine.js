// Your classes (Ethan, 2026-12-04: "students that have SCUSD accounts can add their own schedule, and based
// on those schedules it can help them with suggestions"). Migration 025, table my_classes.
//
//   - PRIVATE: only you read your schedule (RLS), and there's no "who else is in my class": that would be a
//     list of students, which the site keeps out of reach (CLAUDE.md, members-only pages).
//   - Saving needs a school (@scusd.net) account; the database checks it too.
//   - One schedule per school year; a period can change at the semester (a one-semester class like AP
//     Macroeconomics): term 'year', or 'fall' + 'spring'.
//
// The My classes page (my/): your periods with each class's teacher and room, what's new since you last
// looked, your teacher's version and the newest guides and tips. The home page's "Right now" line
// (mountMyNow): which of your classes is on, and where you go next.
//
// A period can be "No class" (Ethan, 2026-12-06: some people don't have every period): saved as the row
// course_slug 'none' (NONE), so the page says so instead of looking unfinished. Nothing links to it, the
// home line skips it, and the daily summary ignores it.
import { $, $$, esc, courses, courseUrl, root, guard, byLastName, fmtDate, collectSchedules, normRoom, NO_CLASS, surname } from './ui.js';
import { PERIODS, schoolYear } from './forms.js';
import { loadBell, dayPlan, nextSchoolDay, clock, mins } from './bell.js';

export const NONE = 'none';
const isNone = (r) => r?.course_slug === NONE;

const SEEN = 'wilkipedia-mine-seen';             // {slug: ISO date you last opened it from here}
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || {}; } catch { return {}; } };
const markSeen = (slug) => { try { localStorage.setItem(SEEN, JSON.stringify({ ...seen(), [slug]: new Date().toISOString() })); } catch { /* blocked */ } };
export const termNow = (d = new Date()) => (d.getMonth() >= 6 ? 'fall' : 'spring');   // Jul–Dec fall, Jan–Jun spring
const digit = (name) => Number((/\d/.exec(name) || [])[0]) || null;
const roomLink = (r) => (r ? `<a href="${root}map/#${encodeURIComponent(normRoom(r))}">${esc(r)}</a>` : '');

// This term's classes from a year's rows: {period: row}
export function thisTerm(rows, term = termNow()) {
  const out = {};
  for (const r of rows) if (r.term === 'year' || r.term === term) out[r.period] = r;
  return out;
}

// Your schedule, shared by the home page, class pages and the bell strip (Ethan, 2026-12-06: "people are not
// gonna try to find this page", so the site changes around it once you've added it). Fetched once per person:
// null when you can't have one (signed out, or not a school account), {rows: []} when you haven't added one.
let mineP = null, mineFor = null;
export function myClasses(s) {
  const u = s.user();
  if (!u?.school) return Promise.resolve(null);
  if (mineFor !== u.id) {
    mineFor = u.id;
    mineP = s.mySchedule(schoolYear(0)).then((rows) => ({ rows, now: thisTerm(rows) })).catch(() => null);
  }
  return mineP;
}
const forgetMine = () => { mineFor = null; };
// Your row for a class this term (or either semester), and the period it's in
export async function myRowFor(s, slug) {
  const m = await myClasses(s);
  if (!m) return null;
  return Object.values(m.now).find((r) => r.course_slug === slug) || m.rows.find((r) => r.course_slug === slug) || null;
}
// period number → short class name, for the bell strip
export async function myLabels(s) {
  const m = await myClasses(s);
  if (!m?.rows.length) return null;
  const { courses: list } = await courses();
  const name = Object.fromEntries(list.map((c) => [c.slug, c.call || c.name]));
  return Object.fromEntries(Object.entries(m.now).map(([p, r]) => [p, isNone(r) ? 'No class' : name[r.course_slug] || r.course_slug]));
}

// The home page's "Your classes" section (#yours): your periods as a compact grid, the one on now marked, and how
// much is new in each since you last opened it from here. A school account with no schedule gets one quiet line
// inviting it (dismissable); everyone else never sees the section, so the page stays the same for visitors.
const INVITE = 'wilkipedia-mine-invite';
export async function mountYours(sec, s, after = () => {}) {
  if (!sec) return;
  const box = $('.yours-sec', sec), count = $('#yc-count', sec);
  const paint = async () => {
    const m = await myClasses(s);
    let hide = !m;
    try { if (m && !m.rows.length && localStorage.getItem(INVITE) === 'no') hide = true; } catch { /* blocked */ }
    sec.hidden = hide;
    after();
    if (hide) return;
    if (!m.rows.length) {
      count.textContent = '';
      box.innerHTML = `<div class="yc-invite"><p><b>Make this page yours.</b> Add your schedule once, and the home page puts your own
          classes first: where you are now, your rooms, and what’s new for your classes. Only you can see it.</p>
        <p class="yc-act"><a class="btn small" href="${root}my/">Add your classes</a><button type="button" class="add-link" id="yc-no">Not now</button></p></div>`;
      $('#yc-no', box).onclick = () => { try { localStorage.setItem(INVITE, 'no'); } catch { /* blocked */ } sec.hidden = true; after(); };
      return;
    }
    const { courses: list } = await courses();
    const by = Object.fromEntries(list.map((c) => [c.slug, c]));
    const bell = await loadBell().catch(() => null), d = new Date(), plan = bell ? dayPlan(bell, d) : {};
    const mm = d.getHours() * 60 + d.getMinutes();
    let nowP = null;
    for (const [name, a, b] of plan.periods || []) if (mm >= mins(a) && mm < mins(b)) nowP = digit(name);
    const ps = Object.keys(m.now).map(Number).sort((a, b) => a - b).filter((p) => !isNone(m.now[p]));
    const n = ps.length;
    count.textContent = `${n} class${n === 1 ? '' : 'es'} · ${termNow() === 'fall' ? 'Fall' : 'Spring'}`;
    box.innerHTML = `<ol class="yc-grid">${ps.map((p) => { const r = m.now[p], c = by[r.course_slug];
        return `<li${p === nowP ? ' class="on"' : ''}><a href="${courseUrl(r.course_slug)}" data-mc-open="${esc(r.course_slug)}">
          <span class="yc-p">${p}${p === nowP ? '<i>Now</i>' : ''}</span>
          <b>${esc(c?.call || c?.name || r.course_slug)}</b>
          <small>${[r.teacher && esc(surname(r.teacher)), r.room && esc(r.room)].filter(Boolean).join(' · ') || '&nbsp;'}</small>
          <span class="yc-new" data-yc="${esc(r.course_slug)}" hidden></span></a></li>`; }).join('')}</ol>
      <p class="hg-links"><a href="${root}my/">My classes</a><a href="${root}my/#edit">Edit your schedule</a></p>`;
    box.onclick = (e) => { const a = e.target.closest('[data-mc-open]'); if (a) markSeen(a.dataset.mcOpen); };
    const last = seen();
    for (const p of ps) {
      const slug = m.now[p].course_slug, since = last[slug];
      if (!since) { markSeen(slug); continue; }
      s.approved({ course_slug: slug }).then((subs) => {
        const k = subs.filter((x) => (x.reviewed_at || '') > since).length, b = $(`[data-yc="${CSS.escape(slug)}"]`, box);
        if (b && k) { b.textContent = `${k} new`; b.hidden = false; }
      }).catch(() => {});
    }
  };
  await paint();
  s.onAuth(paint);
}

// What's on now and next from your schedule: {now: {row, ends}, next: {row, starts}} or null
async function nowNext(s) {
  const u = s.user();
  if (!u?.school) return null;
  const rows = await s.mySchedule(schoolYear(0)).catch(() => []);
  if (!rows.length) return null;
  const mine = thisTerm(rows), bell = await loadBell(), d = new Date(), plan = dayPlan(bell, d);
  if (!plan.periods) return { off: true, mine };
  const m = d.getHours() * 60 + d.getMinutes();
  let now = null, next = null;
  for (const [name, a, b] of plan.periods) {
    const p = digit(name), row = p && mine[p];
    if (!row || isNone(row)) continue;
    if (m >= mins(a) && m < mins(b)) now = { row, ends: b };
    else if (m < mins(a) && !next) next = { row, starts: a };
  }
  return { now, next, mine };
}

// The home page's line under the bell strip
export async function mountMyNow(el, s) {
  if (!el) return;
  const paint = async () => {
    const r = await nowNext(s).catch(() => null);
    if (!r || r.off || (!r.now && !r.next)) { el.hidden = true; return; }
    const names = Object.fromEntries((await courses()).courses.map((c) => [c.slug, c.call || c.name]));
    const bit = (x) => `<a href="${courseUrl(x.row.course_slug)}">${esc(names[x.row.course_slug] || x.row.course_slug)}</a>${x.row.teacher ? ` · ${esc(x.row.teacher)}` : ''}${x.row.room ? ` · ${roomLink(x.row.room)}` : ''}`;
    el.innerHTML = `${r.now ? `<span><b>You’re in</b> ${bit(r.now)} <small>until ${clock(r.now.ends)}</small></span>` : ''}
      ${r.next ? `<span><b>Next</b> ${bit(r.next)} <small>at ${clock(r.next.starts)}</small></span>` : ''}
      <a class="my-now-all" href="${root}my/">My classes →</a>`;
    el.hidden = false;
  };
  paint();
  setInterval(paint, 60000);
  s.onAuth(paint);
}

// ── the My classes page ──
export async function mountMine(el, s) {
  const data = await courses();
  const bySlug = Object.fromEntries(data.courses.map((c) => [c.slug, c]));
  const nameOf = (slug) => bySlug[slug]?.call || bySlug[slug]?.name || slug;
  const lookup = new Map();
  for (const c of data.courses) for (const n of [c.name, c.call, ...(c.also || [])].filter(Boolean)) if (!lookup.has(n.toLowerCase())) lookup.set(n.toLowerCase(), c.slug);
  const findSlug = (text) => lookup.get(String(text || '').trim().toLowerCase()) || null;
  let year = schoolYear(0), rows = [], editing = location.hash === '#edit', rooms = null;

  // the room a teacher is in: their teacher version for the class, else their room schedule
  const roomFor = async (slug, teacher) => {
    if (!teacher) return '';
    rooms ??= await s.approved({ kind: 'room_schedule' }).catch(() => []);
    const sec = (await s.approved({ course_slug: slug, kind: 'teacher_section' }).catch(() => [])).find((x) => x.teacher === teacher && x.payload.room);
    if (sec) return sec.payload.room;
    return collectSchedules(rooms)[teacher]?.list.find((x) => x.room)?.room || '';   // the same lookup the map and teacher pages use, newest year first
  };

  const gate = (title, text, button = '') => { el.innerHTML = `<div class="mc-gate"><h2>${title}</h2><p>${text}</p>${button}</div>`; };

  const draw = async () => {
    const u = s.user();
    if (!u) {
      gate('Sign in to add your schedule', 'Save your classes once, and this page shows each one’s teacher, room, your teacher’s version and what’s new. Only you can see it.',
        '<button type="button" class="btn" id="mc-signin">Sign in</button>');
      $('#mc-signin', el).onclick = () => s.signIn();
      return;
    }
    if (!u.school) {
      gate('Schedules are for school accounts', 'Your schedule needs a Santa Clara Unified account (@scusd.net), so it’s really a Wilcox student’s. Sign out and sign in with your school Google account to add one. Everything else on the site works as it does now.');
      return;
    }
    try { rows = await s.mySchedule(year); } catch (e) { gate('Almost ready', esc(e.message)); return; }
    if (!rows.length || editing) return editor();
    await view();
  };

  // The times to show beside each period: today's, or the next school day's. {label, at: {period: [a, b]}}
  const times = async () => {
    const bell = await loadBell().catch(() => null);
    if (!bell) return { label: '', at: {} };
    const d = new Date();
    let plan = dayPlan(bell, d), day = d, label = 'Today';
    const m = d.getHours() * 60 + d.getMinutes(), last = plan.periods?.at(-1);
    if (!plan.periods || (last && m >= mins(last[2]))) {           // a day off, or school's out: the next school day
      [day, plan] = nextSchoolDay(bell, d);
      label = day ? day.toLocaleDateString('en-US', { weekday: 'long' }) : '';
    }
    const at = {};
    for (const [name, a, b] of plan?.periods || []) { const p = digit(name); if (p && !at[p]) at[p] = [a, b]; }
    return { label, at, today: label === 'Today', adjusted: plan?.adjusted, schedule: plan?.label || '' };
  };

  // ── your classes ──
  const view = async () => {
    const mine = thisTerm(rows), term = termNow(), other = thisTerm(rows, term === 'fall' ? 'spring' : 'fall');
    const split = rows.some((r) => r.term !== 'year');
    const used = Object.keys(mine).map(Number);
    const periods = [...new Set([...PERIODS, ...used])].sort((a, b) => a - b);
    const t = await times(), m = new Date().getHours() * 60 + new Date().getMinutes();
    const when = (p) => t.at[p] ? `${clock(t.at[p][0])}–${clock(t.at[p][1])}` : t.adjusted ? '' : (Object.keys(t.at).length ? 'Not today' : '');
    const nowP = t.today ? periods.find((p) => t.at[p] && m >= mins(t.at[p][0]) && m < mins(t.at[p][1])) : null;
    const row = (p) => {
      const r = mine[p], cls = [!r && 'is-empty', isNone(r) && 'is-none', p === nowP && 'is-now', t.at[p] || !Object.keys(t.at).length ? '' : 'is-off'].filter(Boolean).join(' ');
      const left = `<div class="mc-when"><span class="mc-num">${p}</span><span class="mc-time">${when(p)}</span>${p === nowP ? '<span class="mc-on">Now</span>' : ''}</div>`;
      const body = !r ? `<div class="mc-card mc-blank"><span>Nothing added for period ${p}.</span> <button type="button" class="add-link" data-mc-edit>Add it</button></div>`
        : isNone(r) ? `<div class="mc-card mc-blank"><span>No class</span>${otherLine(p)}</div>`
        : `<div class="mc-card" data-slug="${esc(r.course_slug)}"><div class="meta">Loading…</div></div>`;
      return `<li class="mc-row ${cls}" data-p="${p}">${left}${body}</li>`;
    };
    const otherLine = (p) => {
      const o = other[p]; if (!o || o.term === 'year') return '';
      return `<p class="mc-next">${term === 'fall' ? 'Spring' : 'Fall'}: ${isNone(o) ? 'no class' : `<a href="${courseUrl(o.course_slug)}">${esc(nameOf(o.course_slug))}</a>`}</p>`;
    };
    el.innerHTML = `<div class="mc-bar"><p class="mc-year">${esc(year)}${split ? ` <span>· ${term === 'fall' ? 'Fall' : 'Spring'} semester</span>` : ''}</p>
        <button type="button" class="btn ghost small" id="mc-edit">Edit schedule</button></div>
      <p class="my-now" id="mc-now" hidden></p>
      ${t.label ? `<p class="mc-cap">${t.today ? 'Times for today' : `Times for ${esc(t.label)}`}${t.schedule ? ` · ${esc(t.schedule.split(' · ')[1] || t.schedule)}` : ''}${t.adjusted ? ' · an adjusted day: check with your teachers' : ''}</p>` : ''}
      <ol class="mc-day">${periods.map(row).join('')}</ol>
      <p class="set-note">Only you can see your schedule. It’s saved to your account, so it follows you to your phone.</p>`;
    $('#mc-edit', el).onclick = () => { editing = true; draw(); };
    mountMyNow($('#mc-now', el), s);
    const last = seen();
    await Promise.all(periods.filter((p) => mine[p] && !isNone(mine[p])).map(async (p) => {
      const r = mine[p], card = $(`.mc-row[data-p="${p}"] .mc-card`, el);
      const subs = await s.approved({ course_slug: r.course_slug }).catch(() => []);
      const since = last[r.course_slug];
      if (!since) markSeen(r.course_slug);              // first look: everything up to now counts as seen
      const fresh = since ? subs.filter((x) => (x.reviewed_at || '') > since).length : 0;
      const tv = r.teacher && subs.find((x) => x.kind === 'teacher_section' && x.teacher === r.teacher);
      const items = subs.filter((x) => x.kind === 'resource' || x.kind === 'tip').slice(0, 2);
      const href = courseUrl(r.course_slug);
      card.innerHTML = `<header class="mc-h"><h3><a href="${href}" data-mc-open="${esc(r.course_slug)}">${esc(nameOf(r.course_slug))}</a></h3>
          ${fresh ? `<span class="mc-new">${fresh} new</span>` : ''}</header>
        <p class="mc-who">${[r.teacher && esc(r.teacher), r.room && `Room ${roomLink(r.room)}`].filter(Boolean).join('<span aria-hidden="true"> · </span>') || '<span class="meta">No teacher picked</span>'}</p>
        <div class="mc-tv">${tv ? `<a href="${href}#s-teachers" data-mc-open="${esc(r.course_slug)}">Your teacher’s version →</a>
            ${tv.payload.grading ? `<span class="meta">${esc(tv.payload.grading.split('\n')[0].slice(0, 90))}</span>` : ''}`
          : r.teacher ? `<span class="meta">Nobody has written ${esc(r.teacher)}’s version yet.</span> <a href="${root}submit/?course=${esc(r.course_slug)}&kind=teacher_section&teacher=${encodeURIComponent(r.teacher)}">Have the syllabus? Add it →</a>` : ''}</div>
        ${items.length ? `<ul class="mc-items">${items.map((x) => `<li><a href="${href}#${x.kind === 'tip' ? 's-tips' : 's-resources'}" data-mc-open="${esc(r.course_slug)}">${esc(x.kind === 'tip' ? `Tip: ${String(x.payload.text).slice(0, 80)}` : x.payload.title)}</a> <span class="meta">${fmtDate(x.reviewed_at)}</span></li>`).join('')}</ul>` : ''}
        ${otherLine(p)}`;
    }));
    el.onclick = (e) => {
      const a = e.target.closest('[data-mc-open]'); if (a) markSeen(a.dataset.mcOpen);
      if (e.target.closest('[data-mc-edit]')) { editing = true; draw(); }
    };
  };

  // ── the schedule editor ──
  const editor = async () => {
    const byKey = Object.fromEntries(rows.map((r) => [`${r.period}:${r.term}`, r]));
    const t = await times();
    const teacherOpts = (slug, cur) => `<option value="">${slug ? 'Teacher' : 'Pick the class first'}</option>${(bySlug[slug]?.teachers || []).slice().sort(byLastName)
      .map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
    const line = (p, term, r) => {
      const none = isNone(r), slug = none ? null : r?.course_slug;
      return `<div class="mc-line${none ? ' is-none' : ''}" data-p="${p}" data-term="${term}"${term === 'spring' && !byKey[`${p}:spring`] ? ' hidden' : ''}>
        <span class="mc-term">${term === 'year' ? '' : term === 'fall' ? 'Fall' : 'Spring'}</span>
        <input class="mc-class" list="mc-classes" placeholder="${none ? 'No class' : 'Class'}" value="${esc(r && !none ? nameOf(r.course_slug) : '')}" autocomplete="off" aria-label="Period ${p} class${term !== 'year' ? `, ${term}` : ''}"${none ? ' disabled' : ''}>
        <select class="mc-teacher" aria-label="Period ${p} teacher" data-native${none || !slug ? ' disabled' : ''}>${teacherOpts(slug, r?.teacher)}</select>
        <input class="mc-room" placeholder="Room" maxlength="12" value="${esc(r?.room || '')}" aria-label="Period ${p} room"${none ? ' disabled' : ''}>
        <button type="button" class="mc-none" aria-pressed="${none}" title="No class this period">No class</button>
      </div>`;
    };
    el.innerHTML = `<form class="mc-edit" id="mc-form">
        <div class="mc-bar"><label class="mc-yr"><span>School year</span> <select id="mc-year" data-native>${[schoolYear(0), schoolYear(1)].map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
        <ol class="mc-howto">
          <li>Type each class and pick it from the list. Its teachers come next, and the room fills in when students have added it.</li>
          <li>No class that period? Press <b>No class</b>.</li>
          <li>A class that changes at the semester (like a one-semester AP)? Press <b>Changes in spring</b>.</li>
        </ol>
        <datalist id="mc-classes">${data.courses.map((c) => `<option value="${esc(c.call || c.name)}">`).join('')}</datalist>
        <div class="mc-head" aria-hidden="true"><span>Period</span><span>Class</span><span>Teacher</span><span>Room</span><span></span></div>
        ${PERIODS.map((p) => { const split = !!byKey[`${p}:fall`] || !!byKey[`${p}:spring`];
          return `<div class="mc-period${split ? ' is-split' : ''}" data-p="${p}">
            <div class="mc-when"><span class="mc-num">${p}</span><span class="mc-time">${t.at[p] ? clock(t.at[p][0]) : ''}</span></div>
            <div class="mc-lines">${line(p, split ? 'fall' : 'year', byKey[`${p}:${split ? 'fall' : 'year'}`])}${line(p, 'spring', byKey[`${p}:spring`])}
            <button type="button" class="mc-split add-link" aria-pressed="${split}">${split ? 'Same class all year' : 'Changes in spring'}</button></div></div>`; }).join('')}
        <p class="error" id="mc-err" hidden></p>
        <div class="r-actions"><button class="btn">Save my schedule</button>${rows.length ? '<button type="button" class="btn ghost" id="mc-cancel">Cancel</button>' : ''}</div>
        <p class="set-note">Only you can see your schedule: not other students, and not the review team.</p>
      </form>`;
    const form = $('#mc-form', el);
    const setNone = (ln, on) => {
      ln.classList.toggle('is-none', on);
      $('.mc-none', ln).setAttribute('aria-pressed', on);
      for (const f of $$('input, select', ln)) f.disabled = on;
      $('.mc-class', ln).placeholder = on ? 'No class' : 'Class';
      if (on) { $('.mc-class', ln).value = ''; $('.mc-room', ln).value = ''; $('.mc-class', ln).classList.remove('invalid'); }
      else { $('.mc-teacher', ln).disabled = !findSlug($('.mc-class', ln).value); $('.mc-class', ln).focus(); }
    };
    $('#mc-year', el).onchange = async (e) => { year = e.target.value; rows = await s.mySchedule(year).catch(() => []); editor(); };
    $('#mc-cancel', el)?.addEventListener('click', () => { editing = false; draw(); });
    form.addEventListener('click', (e) => {
      const nb = e.target.closest('.mc-none');
      if (nb) { const ln = nb.closest('.mc-line'); setNone(ln, !ln.classList.contains('is-none')); return; }
      const sb = e.target.closest('.mc-split');
      if (sb) {
        const per = sb.closest('.mc-period'), on = !per.classList.contains('is-split');
        per.classList.toggle('is-split', on);
        $('.mc-line', per).dataset.term = on ? 'fall' : 'year';
        $('.mc-term', per).textContent = on ? 'Fall' : '';
        $('.mc-line[data-term="spring"]', per).hidden = !on;
        sb.setAttribute('aria-pressed', on);
        sb.textContent = on ? 'Same class all year' : 'Changes in spring';
        if (on) $('.mc-line[data-term="spring"] .mc-class', per).focus();
      }
    });
    form.addEventListener('change', async (e) => {
      const ln = e.target.closest('.mc-line');
      if (e.target.matches('.mc-class')) {
        if (NO_CLASS.test(e.target.value.trim())) { setNone(ln, true); return; }   // "free", "none", "-" typed
        const slug = findSlug(e.target.value);
        e.target.classList.toggle('invalid', !!e.target.value.trim() && !slug);
        const sel = $('.mc-teacher', ln);
        sel.innerHTML = teacherOpts(slug, '');
        sel.disabled = !slug;
        const ts = bySlug[slug]?.teachers || [];
        if (ts.length === 1) sel.value = ts[0];   // the room lookup below then runs for them
      }
      if (e.target.matches('.mc-teacher, .mc-class')) {
        const slug = findSlug($('.mc-class', ln).value), tc = $('.mc-teacher', ln).value, room = $('.mc-room', ln);
        if (slug && tc && !room.value.trim()) room.value = await roomFor(slug, tc);
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#mc-err', el), out = [];
      for (const ln of $$('.mc-line', el)) {
        if (ln.hidden) continue;
        const base = { period: Number(ln.dataset.p), term: ln.dataset.term };
        if (ln.classList.contains('is-none')) { out.push({ ...base, course_slug: NONE, teacher: null, room: null }); continue; }
        const text = $('.mc-class', ln).value.trim();
        if (!text) continue;
        const slug = findSlug(text);
        if (!slug) { err.textContent = `“${text}” isn’t a class name we know. Pick it from the list.`; err.hidden = false; $('.mc-class', ln).focus(); return; }
        out.push({ ...base, course_slug: slug, teacher: $('.mc-teacher', ln).value || null, room: normRoom($('.mc-room', ln).value.trim()) || null });
      }
      err.hidden = true;
      guard(async () => { await s.saveSchedule(year, out); forgetMine(); rows = out; editing = false; await draw(); }, 'Schedule saved. Only you can see it.');
    });
  };

  s.onAuth(() => { editing = false; draw(); });
  await draw();
}
