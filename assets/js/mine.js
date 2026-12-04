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
import { $, $$, esc, courses, courseUrl, root, guard, byLastName, fmtDate, collectSchedules, normRoom } from './ui.js';
import { PERIODS, schoolYear } from './forms.js';
import { loadBell, dayPlan, clock, mins } from './bell.js';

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
    if (!row) continue;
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
  let year = schoolYear(0), rows = [], editing = false, rooms = null;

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

  // ── your classes ──
  const view = async () => {
    const mine = thisTerm(rows), term = termNow();
    const periods = Object.keys(mine).map(Number).sort((a, b) => a - b);
    el.innerHTML = `<div class="mc-bar"><p class="mc-year">${esc(year)}${rows.some((r) => r.term !== 'year') ? ` · ${term === 'fall' ? 'Fall' : 'Spring'} semester` : ''}</p>
        <button type="button" class="btn ghost small" id="mc-edit">Edit schedule</button></div>
      <p class="my-now" id="mc-now" hidden></p>
      <ol class="mc-list">${periods.map((p) => `<li class="mc-card" data-slug="${esc(mine[p].course_slug)}"><div class="meta">Loading…</div></li>`).join('')}</ol>
      <p class="set-note">Only you can see your schedule. It’s saved to your account, so it follows you to your phone.</p>`;
    $('#mc-edit', el).onclick = () => { editing = true; draw(); };
    mountMyNow($('#mc-now', el), s);
    const last = seen();
    await Promise.all(periods.map(async (p, i) => {
      const r = mine[p], card = $$('.mc-card', el)[i];
      const subs = await s.approved({ course_slug: r.course_slug }).catch(() => []);
      const since = last[r.course_slug];
      if (!since) markSeen(r.course_slug);              // first look: everything up to now counts as seen
      const fresh = since ? subs.filter((x) => (x.reviewed_at || '') > since).length : 0;
      const tv = r.teacher && subs.find((x) => x.kind === 'teacher_section' && x.teacher === r.teacher);
      const items = subs.filter((x) => x.kind === 'resource' || x.kind === 'tip').slice(0, 2);
      const href = courseUrl(r.course_slug);
      card.innerHTML = `<header class="mc-h"><span class="mc-p">Period ${p}</span>
          <h3><a href="${href}" data-mc-open="${esc(r.course_slug)}">${esc(nameOf(r.course_slug))}</a></h3>
          ${fresh ? `<span class="mc-new">${fresh} new</span>` : ''}</header>
        <p class="mc-who">${[r.teacher && esc(r.teacher), r.room && `Room ${roomLink(r.room)}`].filter(Boolean).join(' · ') || '<span class="meta">No teacher picked</span>'}</p>
        <div class="mc-tv">${tv ? `<a href="${href}#s-teachers" data-mc-open="${esc(r.course_slug)}">Your teacher’s version →</a>
            ${tv.payload.grading ? `<span class="meta">${esc(tv.payload.grading.split('\n')[0].slice(0, 90))}</span>` : ''}`
          : r.teacher ? `<span class="meta">Nobody has written ${esc(r.teacher)}’s version yet.</span> <a href="${root}submit/?course=${esc(r.course_slug)}&kind=teacher_section&teacher=${encodeURIComponent(r.teacher)}">Have the syllabus? Add it →</a>` : ''}</div>
        ${items.length ? `<ul class="mc-items">${items.map((x) => `<li><a href="${href}#${x.kind === 'tip' ? 's-tips' : 's-resources'}" data-mc-open="${esc(r.course_slug)}">${esc(x.kind === 'tip' ? `Tip: ${String(x.payload.text).slice(0, 80)}` : x.payload.title)}</a> <span class="meta">${fmtDate(x.reviewed_at)}</span></li>`).join('')}</ul>` : ''}`;
    }));
    el.onclick = (e) => { const a = e.target.closest('[data-mc-open]'); if (a) markSeen(a.dataset.mcOpen); };
  };

  // ── the schedule editor ──
  const editor = () => {
    const byKey = Object.fromEntries(rows.map((r) => [`${r.period}:${r.term}`, r]));
    const teacherOpts = (slug, cur) => `<option value="">Teacher</option>${(bySlug[slug]?.teachers || []).slice().sort(byLastName)
      .map((t) => `<option ${t === cur ? 'selected' : ''}>${esc(t)}</option>`).join('')}`;
    const line = (p, term, r) => `<div class="mc-line" data-p="${p}" data-term="${term}"${term === 'spring' && !byKey[`${p}:spring`] ? ' hidden' : ''}>
        <span class="mc-n">${term === 'spring' ? 'Spring' : `Period ${p}`}${term === 'fall' ? ' <small>Fall</small>' : ''}</span>
        <input class="mc-class" list="mc-classes" placeholder="Class" value="${esc(r ? nameOf(r.course_slug) : '')}" autocomplete="off" aria-label="Period ${p} class${term !== 'year' ? `, ${term}` : ''}">
        <select class="mc-teacher" aria-label="Period ${p} teacher" data-native>${teacherOpts(r?.course_slug, r?.teacher)}</select>
        <input class="mc-room" placeholder="Room" maxlength="12" value="${esc(r?.room || '')}" aria-label="Period ${p} room">
      </div>`;
    el.innerHTML = `<form class="mc-edit" id="mc-form">
        <div class="mc-bar"><label class="mc-yr">School year <select id="mc-year" data-native>${[schoolYear(0), schoolYear(1)].map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
        <p class="meta">Type each class and pick it from the list, then your teacher. The room fills in when students have added it. Leave free periods empty. A class that changes at the semester? Tick “Changes in spring”.</p>
        <datalist id="mc-classes">${data.courses.map((c) => `<option value="${esc(c.call || c.name)}">`).join('')}</datalist>
        ${PERIODS.map((p) => { const split = !!byKey[`${p}:fall`] || !!byKey[`${p}:spring`];
          return `<div class="mc-period" data-p="${p}">${line(p, split ? 'fall' : 'year', byKey[`${p}:${split ? 'fall' : 'year'}`])}${line(p, 'spring', byKey[`${p}:spring`])}
            <label class="mc-split"><input type="checkbox" ${split ? 'checked' : ''}> Changes in spring</label></div>`; }).join('')}
        <p class="error" id="mc-err" hidden></p>
        <div class="r-actions"><button class="btn">Save my schedule</button>${rows.length ? '<button type="button" class="btn ghost" id="mc-cancel">Cancel</button>' : ''}</div>
        <p class="set-note">Only you can see your schedule: not other students, and not the review team.</p>
      </form>`;
    const form = $('#mc-form', el);
    $('#mc-year', el).onchange = async (e) => { year = e.target.value; rows = await s.mySchedule(year).catch(() => []); editor(); };
    $('#mc-cancel', el)?.addEventListener('click', () => { editing = false; draw(); });
    form.addEventListener('change', async (e) => {
      const ln = e.target.closest('.mc-line');
      if (e.target.matches('.mc-split input')) {
        const per = e.target.closest('.mc-period'), first = $('.mc-line', per), spring = $('.mc-line[data-term="spring"]', per);
        first.dataset.term = e.target.checked ? 'fall' : 'year';
        $('.mc-n', first).innerHTML = `Period ${per.dataset.p}${e.target.checked ? ' <small>Fall</small>' : ''}`;
        spring.hidden = !e.target.checked;
        return;
      }
      if (e.target.matches('.mc-class')) {
        const slug = findSlug(e.target.value);
        e.target.classList.toggle('invalid', !!e.target.value.trim() && !slug);
        $('.mc-teacher', ln).innerHTML = teacherOpts(slug, '');
        const ts = bySlug[slug]?.teachers || [];
        if (ts.length === 1) $('.mc-teacher', ln).value = ts[0];   // the room lookup below then runs for them
      }
      if (e.target.matches('.mc-teacher, .mc-class')) {
        const slug = findSlug($('.mc-class', ln).value), t = $('.mc-teacher', ln).value, room = $('.mc-room', ln);
        if (slug && t && !room.value.trim()) room.value = await roomFor(slug, t);
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#mc-err', el), out = [];
      for (const ln of $$('.mc-line', el)) {
        if (ln.hidden) continue;
        const text = $('.mc-class', ln).value.trim();
        if (!text) continue;
        const slug = findSlug(text);
        if (!slug) { err.textContent = `“${text}” isn’t a class name we know. Pick it from the list.`; err.hidden = false; $('.mc-class', ln).focus(); return; }
        out.push({ period: Number(ln.dataset.p), term: ln.dataset.term, course_slug: slug,
          teacher: $('.mc-teacher', ln).value || null, room: normRoom($('.mc-room', ln).value.trim()) || null });
      }
      err.hidden = true;
      guard(async () => { await s.saveSchedule(year, out); rows = out; editing = false; await draw(); }, 'Schedule saved. Only you can see it.');
    });
  };

  s.onAuth(() => { editing = false; draw(); });
  await draw();
}
