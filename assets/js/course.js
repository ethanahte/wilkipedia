// A course page. The static HTML (tools/build.py) carries the catalog facts and
// the teacher list; everything students contributed is fetched and drawn here.

import { initHeader, requireUser, openEditor, suggestLink, linkPdfs, courses, $, esc, byline, prose, safeUrl, fmtDate, guard, root, avatarHtml } from './ui.js';
import { KINDS, staleness, schoolYear } from './forms.js';
import { mountComments } from './comments.js';
import { REVIEWER_ROLES } from './store.js';

const page = JSON.parse($('#page-data').textContent);
const s = await initHeader();
import('./palette.js').then((m) => m.rememberClass(page.slug, page.name));   // for the palette's "Recently opened"
const submitUrl = (kind, teacher) =>
  `${root}submit/?course=${page.slug}&kind=${kind}${teacher ? `&teacher=${encodeURIComponent(teacher)}` : ''}`;

const PROMPTS = ['General', 'What surprised you?', 'How much time did it take each week?',
                 'Advice for next year’s students?', 'Who should (or shouldn’t) take it?'];

// Reviewers get an Unpublish link on everything students wrote
const isMod = () => REVIEWER_ROLES.includes(s.user()?.role);
let subsById = {};
const unpub = (sub) => (isMod() ? ` · <button class="linkish" data-edit="${sub.id}">Edit</button> · <button class="linkish danger-link" data-unpub="${sub.id}">Unpublish</button>` : suggestLink(s, sub));
// edited_by is the author when their own update was approved (migration 014)
const edited = (sub) => (sub.edited_at ? ` · <span class="edited-mark">${sub.edited_by && sub.edited_by === sub.user_id ? 'updated' : 'edited'} ${fmtDate(sub.edited_at)}</span>` : '');

// slim: the card already says who wrote it and when (teacher versions), so just the actions
function meta(sub, target, slim = false) {
  const stale = staleness(sub);
  return `${stale ? `<p class="stale">${esc(stale)}</p>` : ''}
    <div class="meta">${slim ? '' : `By ${byline(sub.author, sub.verified)} · checked ${fmtDate(sub.reviewed_at)}
      ${sub.payload.school_year ? ` · ${esc(sub.payload.school_year)}` : ''}`}
      ${slim ? edited(sub).replace(/^ · /, '') : edited(sub)}${slim && !sub.edited_at ? '' : ' · '}<button class="linkish" data-report="${esc(target)}">Report outdated</button>${unpub(sub)}</div>`;
}

// Review-only files (fields with reviewOnly; none right now: the syllabus PDF went public in migration 023)
// are never shown to readers. The review team and the post's author get a private link to them.
function privateDocs(sub) {
  const me = s.user();
  if (!me || !(isMod() || me.id === sub.user_id)) return '';
  const docs = KINDS[sub.kind].fields.filter((f) => f.reviewOnly && f.type === 'pdf' && sub.payload[f.key]?.path);
  return docs.map((f) => `<p class="private-doc"><a data-pdf="${esc(sub.payload[f.key].path)}" href="#" aria-disabled="true" target="_blank" rel="noopener">📄 ${esc(f.label.replace(/\s*\(.*\)$/, '').replace(/^The /, '').replace(/^./, (c) => c.toUpperCase()))} (PDF)</a>
    <span class="meta">Only the review team${isMod() ? '' : ' and you'} can see this.</span></p>`).join('');
}

function fieldList(kind, payload, skip = []) {
  const facts = KINDS[kind].fields
    .filter((f) => payload[f.key] && !skip.includes(f.key) && f.key !== 'school_year' && !f.reviewOnly)   // review-only files stay off the page
    .map((f) => {
      const v = payload[f.key];
      const body = f.type === 'pdf'
        ? (v?.path ? `<a class="doc-link" data-pdf="${esc(v.path)}" href="#" aria-disabled="true" target="_blank" rel="noopener">📄 Open the PDF ↗</a>` : '')
        : f.type === 'url'
        ? (safeUrl(v) ? `<a href="${esc(safeUrl(v))}" target="_blank" rel="noopener nofollow">Open link ↗</a>` : esc(v))
        : f.type === 'textarea' ? prose(v) : esc(v);
      return `<div><dt>${esc(f.label)}</dt><dd>${body}</dd></div>`;
    }).join('');
  return facts ? `<dl class="flist">${facts}</dl>` : '';
}

// What's not written yet goes in one "Help finish this page" block instead of a stack of empty sections
const TODO = {
  overview: ['course_overview', 'Write the overview', 'What the class is really like, the time it takes and how hard it is.'],
  resources: ['resource', 'Share a study guide', 'A guide you made, or a video or site that helped.'],
  tips: ['tip', 'Add a tip', 'What you wish you’d known on day one.'],
  summer: ['summer_hw', 'Report summer homework', 'If the class has any, what it is and when it’s due.'],
};
// A choice from an ordered list (time outside class, difficulty) drawn as a small scale
function scale(kind, key, v) {
  const opts = KINDS[kind].fields.find((f) => f.key === key)?.options || [];
  const at = opts.indexOf(v);
  if (at < 0) return v ? `<span>${esc(v)}</span>` : '';
  return `<span class="c-scale" role="img" aria-label="${esc(v)}, ${at + 1} of ${opts.length}">${opts.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</span><span>${esc(v)}</span>`;
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let teacherTab = null, lastSubs = null, myTeacher = null;   // myTeacher: yours, from your schedule (mine.js)
const teacherYear = {};                           // the school year picked on each teacher's card
// A teacher's version, grouped by topic on the class page (the rest of its fields follow ungrouped)
const TEACHER_GROUPS = [
  ['Grades', ['grading', 'grade_scale', 'extra_credit']],
  ['Tests', ['test_style', 'retakes', 'makeup']],
  ['Homework', ['homework', 'late_policy']],
  ['In class', ['routine', 'materials', 'devices']],
  ['Getting help', ['help', 'online']],
  ['Anything else', ['other']],                 // optional, so it's never in "Not filled in yet"
];
const OPTIONAL_GROUP = new Set(['other']);
// ── one answer on a teacher card ──
// Grading weights ("Tests/Quizzes 50%" lines, or "90% … from exams and … 10% … from homework") become a bar
// when they add up to about 100%; cutoffs ("89 - 100+ = A", "+90% = A", "A 89+") become chips. Only what the
// text says is drawn, and sentences that aren't weights or cutoffs stay as text. Long text folds (clampAnswers).
const PCT_LINE = /^(.{2,60}?)\s*[:\-–]?\s*(\d{1,3}(?:\.\d+)?)\s*%\.?$/;
// "30% Unit Tests", the way most syllabi (and older posts) list it.
const PCT_LEAD = /^(\d{1,3}(?:\.\d+)?)\s*%\s*[:\-–]?\s*(?:of\s+(?:the\s+)?grade\s*[:\-–]?\s*)?([A-Za-z].{1,58}?)\.?$/i;
const PCT_FROM = /(\d{1,3})\s*%[^.%]*?\bfrom\s+(?:the\s+)?([a-z][a-z /&-]{1,30}?)(?=\s+and\b|[.,;]|$)/gi;
function parseWeights(text) {
  const tryParts = (parts) => {
    const out = [], rest = [];
    for (const part of parts) { const t = part.trim(), m = PCT_LINE.exec(t), l = !m && PCT_LEAD.exec(t); m ? out.push([m[1].trim(), Number(m[2])]) : l ? out.push([l[2].trim().replace(/^./, (c) => c.toUpperCase()), Number(l[1])]) : part.trim() && rest.push(part.trim()); }
    return { out, rest };
  };
  let r = tryParts(text.split(/\n|;/));
  if (r.out.length < 2) r = tryParts(text.split(/\n|;|,\s+(?=[^,]*\d\s*%)/));
  if (r.out.length < 2) {
    const out = [...text.matchAll(PCT_FROM)].map((m) => [m[2].trim().replace(/^./, (c) => c.toUpperCase()), Number(m[1])]);
    r = { out, rest: out.length >= 2 ? text.split(/(?<=\.)\s+/).filter((x) => !PCT_FROM.test(x) && (PCT_FROM.lastIndex = 0, true)) : [] };
    PCT_FROM.lastIndex = 0;
  }
  const total = r.out.reduce((a, [, n]) => a + n, 0);
  return r.out.length >= 2 && total >= 95 && total <= 105 ? r : null;
}
function parseCutoffs(text) {
  const marks = {}, sentences = text.split(/(?<=[.!?])\s+|\n/), rest = [];
  for (const s of sentences) {
    let hit = false;
    for (const m of s.matchAll(/(\d{2,3}(?:\.\d)?)\s*(?:[-–]\s*[\d.]+\+?)?\s*%?\s*=\s*([A-D][+-]?)(?![a-z])/g)) { marks[m[2]] ??= m[1]; hit = true; }
    for (const m of s.matchAll(/\b([A-D][+-]?)\s*[:=]?\s*(\d{2,3}(?:\.\d)?)\s*%?\+/g)) { marks[m[1]] ??= m[2]; hit = true; }
    // "A:100-90" / "B = 80-89%": a range after the letter; the lower end is the cutoff.
    for (const m of s.matchAll(/\b([A-D][+-]?)\s*[:=]\s*(\d{2,3}(?:\.\d+)?)\s*%?\s*[-–]\s*(\d{2,3}(?:\.\d+)?)/g)) { marks[m[1]] ??= String(Math.min(+m[2], +m[3])); hit = true; }
    // "A=90%" (the letter first, then a percent)
    for (const m of s.matchAll(/\b([A-D][+-]?)\s*=\s*(\d{2,3}(?:\.\d+)?)\s*%/g)) { marks[m[1]] ??= m[2]; hit = true; }
    // "80% is an A, 70% of B" (AP Chemistry's wording)
    for (const m of s.matchAll(/(\d{2,3}(?:\.\d+)?)\s*%\s+(?:is\s+)?(?:an?|of)\s+([A-D][+-]?)(?![\w+-])/g)) { marks[m[2]] ??= m[1]; hit = true; }
    // Keep words that share a sentence with the cutoffs ("59 - 69.9 = D Grades will not be rounded up.").
    const left = hit ? s.replace(/\b(?:and so (?:on|forth)|etc)\b\.?/gi, ' ').replace(/\d{2,3}(?:\.\d+)?\s*%\s+(?:is\s+)?(?:an?|of)\s+[A-D][+-]?(?![\w+-])/g, ' ').replace(/\b[A-F][+-]?\s*=\s*\d{2,3}(?:\.\d+)?\s*%/g, ' ').replace(/(\d{2,3}(?:\.\d+)?\s*(?:[-–]\s*[\d.]+\+?)?\s*%?\s*=\s*[A-F][+-]?(?![a-z]))|\b[A-F][+-]?\s*[:=]?\s*\d{2,3}(?:\.\d+)?\s*%?\s*(?:[-–]\s*\d{2,3}(?:\.\d+)?\s*%?|\+)/g, ' ').replace(/[\s,;:]+/g, ' ').trim().replace(/\s+(?:of|is|are|and)$/i, '') : s.trim();
    if (left.split(' ').filter((w) => /[a-z]{2,}/i.test(w)).length >= 3) rest.push(left);
  }
  // "A=90%, B=80% and so on": two plain letters a whole step apart, and the text says the pattern goes on, so it
  // goes on down to D. Only then: never a guess from one letter, or from a scale with pluses and minuses.
  const plain = Object.keys(marks).filter((k) => /^[A-D]$/.test(k)).sort();
  if (/\b(?:and so (?:on|forth)|etc)\b/i.test(text) && plain.length >= 2 && plain.length === Object.keys(marks).length) {
    const [a, b] = plain, step = marks[a] - marks[b], gap = b.charCodeAt(0) - a.charCodeAt(0);
    if (gap === 1 && step > 0 && Number.isInteger(+marks[a]) && step === Math.round(step)) {
      for (let c = b.charCodeAt(0) + 1; c <= 68; c++) marks[String.fromCharCode(c)] ??= String(+marks[b] - step * (c - b.charCodeAt(0)));
    }
  }
  const keys = Object.keys(marks).sort();
  return keys.length >= 3 ? { marks: keys.map((k) => [k, marks[k]]), rest } : null;
}
// Grade cutoffs as a number line (Ethan 2026-12-07: "a visual graph rather than just numbers"): each grade a band
// from its cutoff up to the next, F (or "below") a short stub on the left, the cutoffs as ticks under it.
function gradeScale(marks) {
  const m = marks.map(([g, n]) => [g, Number(n)]).sort((a, b) => b[1] - a[1]);
  const low = m[m.length - 1][1], lo = Math.max(0, low - 10), span = 100 - lo;
  const bands = m.map(([g, n], i) => ({ g, n, hi: i ? m[i - 1][1] : 100, i }));
  if (lo < low) bands.push({ g: /^D/.test(m[m.length - 1][0]) ? 'F' : 'Below', n: lo, hi: low, i: bands.length, stub: true });
  const at = (n) => ((n - lo) / span) * 100;
  const label = m.map(([g, n]) => `${g} ${n}+`).join(', ');
  return `<div class="gs" role="img" aria-label="${esc(label)}">
    <div class="gs-bar">${bands.slice().reverse().map((b) =>
      `<i class="${b.stub ? 'stub' : ''}${b.i < 2 && !b.stub ? ' dk' : ''}" style="flex:${b.hi - b.n};--i:${b.i}"><b>${esc(b.g)}</b></i>`).join('')}</div>
    <div class="gs-ticks">${m.map(([, n]) => `<span style="left:${at(n).toFixed(2)}%">${n}</span>`).join('')}<span class="end" style="left:100%">100</span></div>
  </div>`;
}
const fieldLabel = (k) => KINDS.teacher_section.fields.find((f) => f.key === k)?.label || k;
function answer(k, v) {
  const text = String(v), rest = (list) => (list.length ? `<div class="tv-a">${prose(list.join('\n'))}</div>` : '');
  if (k === 'grading') {
    const w = parseWeights(text);
    if (w) return `<div class="tv-qa"><dt>${esc(fieldLabel(k))}</dt><dd>
      <div class="tv-bar" role="img" aria-label="${esc(w.out.map(([l, n]) => `${l} ${n}%`).join(', '))}">${w.out.map(([, n], i) =>
        `<i style="flex:${n};--i:${i}"></i>`).join('')}</div>
      <ul class="tv-legend">${w.out.map(([l, n], i) => `<li style="--i:${i}"><b>${n}%</b> ${esc(l)}</li>`).join('')}</ul>${rest(w.rest)}</dd></div>`;
  }
  // Older posts sometimes put the grade cutoffs in Grading policy; draw them as chips there too.
  if (k === 'grading' || k === 'grade_scale') {
    const c = parseCutoffs(text);
    if (c) return `<div class="tv-qa"><dt>${esc(fieldLabel(k))}</dt><dd>${gradeScale(c.marks)}${rest(c.rest)}</dd></div>`;
  }
  return `<div class="tv-qa"><dt>${esc(fieldLabel(k))}</dt><dd><div class="tv-a">${prose(text)}</div></dd></div>`;
}
// Long answers show four lines and a "Show more". Decided again after fonts load and on resize (a first look
// can come before layout settles), adding the button where text is cut off and removing it where it isn't.
function clampAnswers(root_) {
  for (const a of root_.querySelectorAll('.tv-a:not(.open)')) {
    const btn = a.nextElementSibling?.matches('.tv-more') ? a.nextElementSibling : null;
    const cut = a.scrollHeight > a.clientHeight + 4;
    if (cut && !btn) a.insertAdjacentHTML('afterend', '<button type="button" class="tv-more" data-more>Show more</button>');
    else if (!cut && btn) btn.remove();
  }
}
let clampTimer;
addEventListener('resize', () => { clearTimeout(clampTimer); clampTimer = setTimeout(() => clampAnswers(document), 150); });
document.fonts?.ready.then(() => clampAnswers(document));

// "Study guides & resources", grouped by the resource's Type (forms.js), each with a line on what it is
const RES_GROUPS = [
  ['guide', 'Study guides', 'Notes and summaries students made for this class.'],
  ['practice', 'Practice', 'Questions to practise on. Never real tests or answer keys.'],
  ['video', 'Videos', 'Lessons and explanations to watch.'],
  ['textbook', 'Textbook and readings', 'The class textbook or readings, online.'],
  ['site', 'Websites', 'Sites that helped students in this class.'],
  ['other', 'Other', 'Anything else students found useful.'],
];
const resGroup = (r) => {
  const t = String(r.payload.type || '');
  return r.payload.pdf?.path || /study guide/i.test(t) ? 'guide' : /practice/i.test(t) ? 'practice' : /video/i.test(t) ? 'video'
    : /textbook/i.test(t) ? 'textbook' : /website/i.test(t) ? 'site' : 'other';
};
async function draw(reuse = false) {             // reuse: just redraw (switching a tab), don't fetch again
  const subs = reuse && lastSubs ? lastSubs : await s.approved({ course_slug: page.slug });
  lastSubs = subs;
  subsById = Object.fromEntries(subs.map((x) => [x.id, x]));
  const latest = (kind, pred = () => true) => subs.find((x) => x.kind === kind && pred(x));

  // ── What students say ──
  const ov = latest('course_overview');
  const stat = (label, html) => (html ? `<div><dt>${label}</dt><dd>${html}</dd></div>` : '');
  $('#overview').innerHTML = ov
    ? `<blockquote class="pull">${prose(ov.payload.summary)}</blockquote>
       <dl class="c-gauges">${stat('Time outside class', scale('course_overview', 'workload', ov.payload.workload))}
         ${stat('Difficulty', scale('course_overview', 'difficulty', ov.payload.difficulty))}${stat('AP exam', ov.payload.ap_exam && esc(ov.payload.ap_exam))}</dl>
       ${fieldList('course_overview', ov.payload, ['summary', 'workload', 'difficulty', 'ap_exam'])}
       ${meta(ov, 'overview')}
       <a class="edit" href="${submitUrl('course_overview')}">Suggest an update</a>` : '';

  // ── Teachers: the directory's list first, then anyone who only appears in submissions ──
  const names = [...page.teachers];
  for (const x of subs) if (x.kind === 'teacher_section' && x.teacher && !names.includes(x.teacher)) names.push(x.teacher);
  // One version per school year (Ethan, 2026-12-04): the newest approved post of each year, newest year first
  const versions = (t) => {
    const byYear = new Map();
    for (const x of subs) if (x.kind === 'teacher_section' && x.teacher === t && !byYear.has(x.payload.school_year || '')) byYear.set(x.payload.school_year || '', x);
    return [...byYear.entries()].sort(([a], [b]) => b.localeCompare(a));
  };
  const pickYear = (t) => { const v = versions(t); return (v.find(([y]) => y === teacherYear[t]) || v[0])?.[1] || null; };
  const sections = names.map((t) => [t, pickYear(t)]);
  const tLink = (t) => (page.teacherSlugs?.[t] ? `<a href="${root}teachers/${page.teacherSlugs[t]}/">${esc(t)}</a>` : esc(t));
  const written = sections.filter(([, sec]) => sec), unwritten = sections.filter(([, sec]) => !sec);
  const room = (sec) => (sec.payload.room ? `<a class="t-room" href="${root}map/#${encodeURIComponent(sec.payload.room.toUpperCase().replace(/^ROOM\s*/, '').replace(/[\s-]+/g, ''))}">Room ${esc(sec.payload.room)} · on the map</a>` : '');
  // with tabs the name is already on the tab, so the card leads with the room and the teacher's page
  // A teacher's version as modules (Ethan, 2026-12-04: "更加的模块化", less like lines of words): a header with
  // small tags, a source block (who wrote it, from what, when checked, the syllabus), then a card per topic.
  // Nothing is shown twice: the grading bar and cutoff chips replace their text, they don't repeat it.
  const card = ([t, sec]) => {
    const p = sec.payload, years = versions(t), now = schoolYear(0);
    const yearBar = years.length > 1
      ? `<div class="vtabs tv-years" role="tablist" aria-label="School year">${years.map(([y, x]) =>
        `<button type="button" class="vtab" role="tab" data-tyear="${esc(y)}" data-tteacher="${esc(t)}" aria-selected="${x === sec}">${esc(y || 'Year not given')}</button>`).join('')}</div>` : '';
    const old = years[0]?.[0] && years[0][0] < now;   // the newest version isn't this year's
    const editor = sec.edited_by && sec.edited_by !== sec.user_id && sec.editor ? `<span>Added to by ${byline(sec.editor, sec.editor_verified)}</span>` : '';
    const tags = [years.length > 1 ? '' : `<span class="tv-tag">${esc(p.school_year || 'Year not given')}</span>`,
      p.length ? `<span class="tv-tag">${esc(p.length)}</span>` : '', room(sec)].filter(Boolean).join('');
    const cards = TEACHER_GROUPS.map(([title, keys]) => {
      const have = keys.filter((k) => p[k]);
      return have.length ? `<section class="tv-card${keys.includes('other') ? ' wide' : ''}"><h4>${title}</h4><dl>${have.map((k) => answer(k, p[k])).join('')}</dl></section>` : '';
    }).join('');
    const grouped = TEACHER_GROUPS.flatMap(([, keys]) => keys);
    const rest = fieldList('teacher_section', p, [...grouped, 'room', 'source', 'syllabus_pdf', 'length']);   // e.g. an old free-text schedule
    // Cutoffs written into Grading policy count as filled in (they're drawn there).
    const wanted = grouped.filter((k) => !p[k] && !OPTIONAL_GROUP.has(k) && !(k === 'grade_scale' && p.grading && !parseWeights(String(p.grading)) && parseCutoffs(String(p.grading)))).map((k) => KINDS.teacher_section.fields.find((f) => f.key === k)?.label).filter(Boolean);
    return `<article class="teacher tv">
      <header class="tv-head"><div class="tv-title">${written.length >= 2 ? (page.teacherSlugs?.[t] ? `<a class="t-page" href="${root}teachers/${page.teacherSlugs[t]}/">${esc(t)}’s teacher page →</a>` : '') : `<h3>${tLink(t)}</h3>`}
        <div class="tv-tags">${tags}</div></div>${yearBar}</header>
      <div class="tv-src">${avatarHtml({ name: sec.author, avatar: sec.avatar, color: sec.color }, 'sm')}
        <div class="tv-src-t"><b>Written by ${byline(sec.author, sec.verified)}</b>${editor}
          <span>From ${p.syllabus_pdf?.path ? 'the syllabus' : esc(p.source || 'students')} · checked ${fmtDate(sec.reviewed_at)}</span></div>
        ${p.syllabus_pdf?.path ? `<a class="btn ghost small tv-syl" data-pdf="${esc(p.syllabus_pdf.path)}" href="#" aria-disabled="true" target="_blank" rel="noopener">Open the syllabus</a>` : ''}</div>
      ${old ? `<p class="stale">This is the ${esc(years[0][0])} version. <a href="${submitUrl('teacher_section', t)}">Have the ${esc(now)} syllabus? Add this year’s →</a></p>` : ''}
      <div class="tv-cards">${cards}${rest ? `<section class="tv-card wide"><h4>More</h4>${rest}</section>` : ''}</div>
      ${wanted.length ? `<p class="t-wanted"><span>Not filled in yet:</span> ${wanted.map(esc).join(', ')}.${suggestLink(s, sec) ? ' Know them? Use “Suggest an edit” below.' : ''}</p>` : ''}
      ${privateDocs(sec) + meta(sec, `teacher:${t}`, true)}</article>`;
  };
  // Several written: one at a time, with tabs, and a Compare tab to see them side by side
  const COMPARE = [['length', 'Length'], ['test_style', 'Tests'], ['grading', 'Grading'], ['grade_scale', 'Cutoffs'], ['homework', 'Homework'],
    ['late_policy', 'Late work'], ['retakes', 'Retakes'], ['makeup', 'Make-ups'], ['extra_credit', 'Extra credit'], ['devices', 'Phones & AI']];
  if (!written.some(([t]) => t === teacherTab) && teacherTab !== '__compare') teacherTab = lastFirst = (written.find(([t]) => t === myTeacher) || written[0])?.[0] ?? null;
  if (written.length < 2 && teacherTab === '__compare') teacherTab = written[0]?.[0] ?? null;
  const compare = () => {
    const rows = COMPARE.filter(([k]) => written.some(([, sec]) => sec.payload[k]));
    return `<div class="scroll-x"><table class="compare"><thead><tr><th></th>${written.map(([t]) => `<th scope="col">${esc(t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([k, l]) => `<tr><th scope="row">${l}</th>${written.map(([, sec]) => `<td>${sec.payload[k] ? prose(sec.payload[k]) : '<span class="meta">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  };
  const tabs = written.length >= 2 ? `<div class="vtabs t-tabs" role="tablist" aria-label="Teachers">${written.map(([t]) =>
      `<button type="button" class="vtab" role="tab" data-ttab="${esc(t)}" aria-selected="${teacherTab === t}">${esc(t)}${t === myTeacher ? '<span class="c">yours</span>' : ''}</button>`).join('')}
      <button type="button" class="vtab" role="tab" data-ttab="__compare" aria-selected="${teacherTab === '__compare'}">Compare</button></div>` : '';
  const shown = teacherTab === '__compare' ? compare() : written.filter(([t]) => t === teacherTab).map(card).join('');
  $('#teachers').innerHTML = !names.length
    ? `<p class="empty-line">We don’t know who teaches this yet. <a class="add-link" href="${submitUrl('teacher_section')}">Add a teacher →</a></p>`
    : `${tabs}${shown}
      ${unwritten.length ? `<div class="t-missing">${written.length ? '<p class="t-missing-h">Not written yet</p>' : '<p class="empty-line">Nobody has described a teacher’s version yet. Took it? Pick your teacher:</p>'}
        <ul>${unwritten.map(([t]) => `<li><span>${tLink(t)}</span><a class="add-link" href="${submitUrl('teacher_section', t)}">Fill it in →</a></li>`).join('')}</ul></div>` : ''}`;
  linkPdfs($('#teachers'), s);                    // syllabus PDFs
  setTimeout(() => clampAnswers($('#teachers')), 0);   // after layout, so heights are real (a timer, not rAF, which a background tab pauses)

  // ── Study guides and resources ──
  const res = subs.filter((x) => x.kind === 'resource');
  // study tools written into the page at build time (a vocabulary map: build_vocab_maps in build.py)
  const tools = document.querySelectorAll('.tool-feature').length;
  // A guide shared across classes says which others it's for
  const classNames = res.some((r) => r.payload.also?.length) ? Object.fromEntries((await courses()).courses.map((c) => [c.slug, c.name])) : {};
  const alsoFor = (r) => { const o = [r.course_slug, ...(r.payload.also || [])].filter((x) => x && x !== page.slug);
    return o.length ? ` · Also for ${o.map((x) => esc(classNames[x] || x)).join(', ')}` : ''; };
  // Filter tabs when resources are tied to more than one teacher
  const resTeachers = [...new Set(res.map((r) => r.teacher).filter(Boolean))];
  const resFilter = resTeachers.length >= 2 || (resTeachers.length === 1 && res.some((r) => !r.teacher))
    ? `<div class="vtabs res-filter" role="group" aria-label="Show">${['All', ...resTeachers].map((t, i) =>
        `<button type="button" class="vtab" data-res-t="${i ? esc(t) : ''}" aria-pressed="${!i}">${i ? `${esc(t)}’s class` : 'All'}</button>`).join('')}</div>` : '';
  // One row per guide, like the Study guides index (2026-10-20): title, note, who and which class, and
  // the files as plain links on the right. Only the title is a link, so Edit / Suggest an edit in the
  // meta line can never be swallowed by a card-sized link (they used to open the PDF).
  const ext = 'target="_blank" rel="noopener nofollow"';
  const row = (r) => {
    const u = safeUrl(r.payload.url), pdf = r.payload.pdf?.path;
    const title = pdf ? `<a class="gl-title" data-pdf="${esc(pdf)}" href="#" aria-disabled="true" ${ext}>${esc(r.payload.title)}</a>`
      : u ? `<a class="gl-title" href="${esc(u)}" ${ext}>${esc(r.payload.title)}</a>` : `<span class="gl-title">${esc(r.payload.title)}</span>`;
    // Labels are a last resort (Refactoring UI, 2026-10-23): no "Study guide (student-made)" line over every
    // title. The kind is said only when it isn't a study guide, and the teacher joins the byline.
    const kind = /study guide/i.test(r.payload.type || '') || pdf ? '' : esc(r.payload.type || '');
    const who = [kind, r.teacher ? `${esc(r.teacher)}’s class` : '',
      r.payload.author ? `By ${esc(r.payload.author)}` : `By ${byline(r.author, r.verified)}`].filter(Boolean).join(' · ')
      + (r.payload.author ? ` <span class="gl-by">· shared by ${byline(r.author, r.verified)}</span>` : '');
    const files = [pdf ? `<a data-pdf="${esc(pdf)}" href="#" aria-disabled="true" ${ext}>PDF</a>` : '', u ? `<a href="${esc(u)}" ${ext}>${pdf ? 'Web' : 'Open'}</a>` : ''].filter(Boolean).join('');
    return `<li class="gl-row" data-teacher="${esc(r.teacher || '')}">
      <div class="gl-text">${title}
        ${r.payload.note ? `<p class="gl-note">${esc(r.payload.note)}</p>` : ''}
        <p class="gl-who">${who}${alsoFor(r)}${unpub(r)}</p></div>
      ${files ? `<div class="gl-files">${files}</div>` : ''}</li>`;
  };
  // Grouped by kind, each with a line on what it is (Ethan, 2026-12-04: "each category have a little description")
  const groups = RES_GROUPS.map(([key, title, sub]) => [title, sub, res.filter((r) => resGroup(r) === key)]).filter(([, , list]) => list.length);
  $('#resources').innerHTML = res.length ? `${resFilter}${groups.map(([title, sub, list]) => `<section class="res-group">
      <h3>${title} <span class="rg-n">${list.length}</span></h3><p class="rg-sub">${sub}</p>
      <ol class="gl-rows res-rows">${list.map(row).join('')}</ol></section>`).join('')}<a class="edit" href="${submitUrl('resource')}">Share another</a>`
    : tools ? `<a class="edit" href="${submitUrl('resource')}">Share a study guide</a>` : '';
  linkPdfs($('#resources'), s);
  // what students are asking for in this class (requests.js; quiet until migration 024 is run)
  import('./requests.js').then((m) => m.mountRequests($('#class-requests'), s, { course: page.slug, compact: true })).catch(() => {});

  // ── Tips ──
  const tips = subs.filter((x) => x.kind === 'tip');
  $('#tips').innerHTML = tips.length ? `<div class="tip-list">${tips.map((t) => `<figure class="tip-card">${prose(t.payload.text)}
      <figcaption class="meta">${byline(t.author, t.verified)}${t.teacher ? ` · ${esc(t.teacher)}’s class` : ''}${unpub(t)}</figcaption></figure>`).join('')}</div>
      <a class="edit" href="${submitUrl('tip')}">Add a tip</a>` : '';

  // ── Summer homework ──
  const sh = subs.filter((x) => x.kind === 'summer_hw');
  $('#summer').innerHTML = sh.length ? sh.map((x) => `<div class="summer-item">
      <h4>${x.teacher ? esc(x.teacher) : 'All sections'} <span class="tag">${esc(x.payload.school_year)}</span></h4>
      ${fieldList('summer_hw', x.payload)}${meta(x, `summer:${x.teacher || ''}`)}</div>`).join('') : '';

  // ── empty parts fold into "Help finish this page"; the side index counts what's there ──
  const have = { overview: !!ov, resources: res.length + tools, tips: tips.length, summer: sh.length };
  const missing = Object.keys(TODO).filter((k) => !have[k]);
  for (const k of Object.keys(TODO)) $(`#s-${k}`).hidden = !have[k];
  $('#s-todo').hidden = !missing.length;
  $('#todo').innerHTML = missing.map((k) => { const [kind, title, line] = TODO[k];
    return `<a class="c-todo-item" href="${submitUrl(kind)}"><b>${title}</b><span>${line}</span><i aria-hidden="true">→</i></a>`; }).join('');
  const count = (k, text, done) => { const a = $(`#c-toc [data-sec="${k}"]`); if (!a) return;
    $('.n', a).textContent = text; a.classList.toggle('empty', !done); a.href = done || k === 'teachers' ? `#s-${k}` : '#s-todo'; };
  count('overview', ov ? '✓' : '—', !!ov);
  count('teachers', names.length ? `${written.length}/${names.length}` : '—', true);
  count('resources', res.length + tools || '—', res.length + tools);
  count('tips', tips.length || '—', tips.length);
  count('summer', sh.length || '—', sh.length);
  // how much of the page is written: the overview, the teachers (each counts a share), guides and tips
  const parts = [ov ? 1 : 0, names.length ? written.length / names.length : 0, res.length + tools ? 1 : 0, tips.length ? 1 : 0];
  const pct = Math.round((parts.reduce((x, y) => x + y, 0) / parts.length) * 100);
  $('#c-progress').hidden = false;
  $('#c-progress').innerHTML = `<p><b>${pct}%</b> written</p><span class="c-bar" role="img" aria-label="${pct}% of this page is written"><i style="width:${pct}%"></i></span>
    <p class="meta">${pct >= 100 ? 'Every part has something. Keep it current.' : `${missing.length ? `${plural(missing.length, 'part')} still empty. ` : ''}<a href="#s-todo">Help finish it</a>`}</p>`;
  if (pct >= 100 || !missing.length) $('#c-progress a')?.remove();
  spy();
}

// The side index marks the section you're reading. On wide screens a gold marker rides the rail to
// it and the rail fills in behind (2026-10-23, after Rare UI's Rail TOC): the sections you've passed
// are solid gold and darker text, the rest stay a quiet grey line. Clicking a name still jumps there.
function spy() {
  const secs = [...document.querySelectorAll('.c-main > .c-sec:not([hidden])')];
  const toc = $('#c-toc');
  if (toc && !$('.toc-fill', toc)) toc.insertAdjacentHTML('afterbegin', '<i class="toc-fill" aria-hidden="true"></i><i class="toc-mark" aria-hidden="true"></i>');
  const mark = () => {
    const at = innerHeight + scrollY >= document.documentElement.scrollHeight - 4 ? secs.at(-1)
      : secs.filter((x) => x.getBoundingClientRect().top < 160).at(-1) || secs[0];
    let past = true, cur = null;
    document.querySelectorAll('#c-toc a').forEach((a) => {
      const on = a.getAttribute('href') === `#${at?.id}`;
      a.toggleAttribute('aria-current', on);
      if (on) { cur = a; past = false; }
      a.classList.toggle('passed', past && !on);
    });
    if (toc && cur) {
      const y = cur.offsetTop + cur.offsetHeight / 2;
      toc.style.setProperty('--mark', `${y}px`);
    }
  };
  spy.mark = mark;
  mark();
}
addEventListener('scroll', () => spy.mark?.(), { passive: true });

// ── comments ──
const comments = mountComments(s, { slug: page.slug, prompts: PROMPTS,
  empty: 'No comments yet. Be the first to share what this class is like.',
  onCount: (n) => { const el = $('#c-toc [data-sec="comments"] .n'); if (el) el.textContent = n || '—'; } });
const drawComments = comments.draw;

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if ('more' in t.dataset) { const open = t.previousElementSibling.classList.toggle('open'); t.textContent = open ? 'Show less' : 'Show more'; return; }
  if (t.dataset.ttab) { teacherTab = t.dataset.ttab; draw(true); return; }
  if (t.dataset.tyear != null && t.dataset.tteacher) { teacherYear[t.dataset.tteacher] = t.dataset.tyear; draw(true); return; }
  if ('resT' in t.dataset) {
    const want = t.dataset.resT;
    document.querySelectorAll('.res-filter .vtab').forEach((c) => c.setAttribute('aria-pressed', c === t));
    // "All" shows everything; a teacher shows theirs plus guides for any teacher
    document.querySelectorAll('.res-rows > .gl-row').forEach((c) => (c.hidden = !!want && !!c.dataset.teacher && c.dataset.teacher !== want));
    document.querySelectorAll('.res-group').forEach((g) => (g.hidden = !g.querySelector('.gl-row:not([hidden])')));
    return;
  }
  if (t.dataset.edit) {
    e.preventDefault();
    openEditor(s, subsById[t.dataset.edit], draw);
    return;
  }
  if (t.dataset.suggest) {
    e.preventDefault();                       // it may sit inside a resource link
    if (await requireUser(s, 'to suggest a change')) openEditor(s, subsById[t.dataset.suggest], null, 'author');
    return;
  }
  if (t.dataset.unpub) {
    e.preventDefault();                       // it may sit inside a resource link
    const note = prompt('Unpublish this? It comes off the page but stays saved (you can republish it from Dashboard → Published).\n\nReason (the author will see this):');
    if (note === null) return;
    if (await guard(() => s.review(Number(t.dataset.unpub), 'rejected', note || 'Unpublished by a reviewer'), 'Unpublished.')) draw();
    return;
  }
  if (t.dataset.report) {
    if (!(await requireUser(s, 'to report outdated info'))) return;
    const note = prompt('What looks out of date? (optional)') ;
    if (note === null) return;
    await guard(() => s.report({ kind: 'outdated', course_slug: page.slug, target: t.dataset.report, note: note || null }),
                'Thanks. A reviewer will check it.');
  }
});

// Your class (Ethan 2026-12-06): when it's in your schedule, a line under the title says so (period, teacher,
// room), and the teacher tabs open on your teacher. Nothing changes for anyone else.
async function markMine() {
  const r = await import('./mine.js').then((m) => m.myRowFor(s, page.slug)).catch(() => null);
  $('#c-mine')?.remove();
  myTeacher = r?.teacher || null;
  if (!r) return;
  const when = r.term === 'year' ? '' : r.term === 'fall' ? ' (fall)' : ' (spring)';
  $('.c-hero h1')?.insertAdjacentHTML('afterend', `<p class="c-mine" id="c-mine"><span class="c-mine-k">Your class</span>
    <span>Period ${r.period}${when}${r.teacher ? ` · ${esc(r.teacher)}` : ''}${r.room ? ` · Room <a href="${root}map/#${encodeURIComponent(r.room)}">${esc(r.room)}</a>` : ''}</span>
    <a class="c-mine-go" href="${root}my/">My classes</a></p>`);
  if (myTeacher && (!teacherTab || teacherTab === lastFirst)) { teacherTab = myTeacher; if (lastSubs) draw(true); }
}
let lastFirst = null;   // the tab chosen by default, so your teacher can replace it but a tab you clicked stays

s.onAuth(() => { draw(); drawComments(); markMine(); });
markMine();
await Promise.all([draw(), drawComments()]);
