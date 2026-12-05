// The contribution form. Arrives pre-filled from links elsewhere:
//   ?course=<slug>&kind=<kind>&teacher=<name>   (from a course page)
//   ?bounty=<id>                                 (from a claimed bounty)

import { initHeader, requireUser, renderFields, withUploads, showResult, suggestions, refreshPeriodOptions, drafts, courses, dataUrl, $, $$, esc, guard, courseUrl, root, byLastName } from './ui.js';
import { KINDS, schoolYear, optionsOf } from './forms.js';

const s = await initHeader();
import('./charts.js').then((m) => m.mountCascade(s));
const q = new URLSearchParams(location.search);
const data = await courses();
// Club and team names, so club/sport submissions land on the right card
const acts = await fetch(dataUrl('data/activities.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null);
suggestions.clubs = acts?.clubs?.map((c) => c.name) ?? [];
suggestions.sports = acts?.sports?.map((c) => c.name) ?? [];
// 'staff' (a room schedule) names a teacher but no course: a schedule spans several
const noCourse = (scope) => scope === 'school' || scope === 'activity' || scope === 'staff';
const bySlug = Object.fromEntries(data.courses.map((c) => [c.slug, c]));
const allTeachers = [...new Set(data.courses.flatMap((c) => c.teachers || []))].sort(byLastName);
// The Period grid suggests the chosen teacher's classes first, then every class
function periodSuggestions() {
  // each class followed by any separate sections Wilcox runs under it (String Orchestra, Chamber Orchestra)
  const names = (list) => list.flatMap((c) => [c.name, ...(c.sections || [])]);
  const mine = names(data.courses.filter((c) => state.teacher && (c.teachers || []).includes(state.teacher)));
  suggestions.courses = data.courses;
  suggestions.periods = [...mine, ...names(data.courses).filter((n) => !mine.includes(n))];
  refreshPeriodOptions();
}
let bounties = [];
let form = null;

const state = {
  kind: q.get('kind') in KINDS ? q.get('kind') : null,
  course: bySlug[q.get('course')] ? q.get('course') : '',
  teacher: q.get('teacher') || '',
  bounty: q.get('bounty') || '',
};

// Kind picker (Ethan, 2026-12-05: the page felt complicated). The four things people add most are cards;
// the rest are small choices under them. Once one is picked the picker folds to that one card and a
// "Change" link, so the page is about the form.
const MAIN = ['resource', 'tip', 'teacher_section', 'course_overview'];
// Typographic, no icons (Ethan, 2026-12-05: "get rid of the random emoji… 更加有设计感"): the main four are a
// numbered index, the rest a quiet list of names.
const no = (i) => `<span class="kind-no" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>`;
const radio = (k) => `<input type="radio" name="kind" value="${k}" ${state.kind === k ? 'checked' : ''}>`;
$('#kinds').innerHTML = `<div class="kinds-main">${MAIN.filter((k) => KINDS[k]).map((k, i) => `
  <label class="kind-card">${radio(k)}${no(i)}<b>${esc(KINDS[k].label)}</b><span>${esc(KINDS[k].blurb)}</span><i class="kind-go" aria-hidden="true">→</i></label>`).join('')}</div>
  <div class="kinds-more"><span class="kinds-more-h">Or something else</span><div class="kinds-more-list">${Object.entries(KINDS).filter(([k]) => !MAIN.includes(k)).map(([k, d]) => `
    <label class="kind-chip" title="${esc(d.blurb)}">${radio(k)}<b>${esc(d.label)}</b><span>${esc(d.blurb)}</span></label>`).join('')}</div></div>
  <button type="button" class="add-link kind-change" id="kind-change">Change</button>`;
let choosing = false;
const foldKinds = () => $('#kinds').classList.toggle('picked', !!state.kind && !choosing);
$('#kind-change').addEventListener('click', () => { choosing = true; foldKinds(); $('#kinds input:checked')?.focus(); });

// "Still needed": the required questions not answered yet, next to the button
function paintTodo() {
  const el = $('#todo');
  if (!el || !form || !state.kind) return;
  const scope = KINDS[state.kind].scope;
  const left = [
    ...(!noCourse(scope) && !courseFromInput() ? ['Class'] : []),
    ...((scope === 'teacher' || scope === 'staff') && !($('#teacher').value && ($('#teacher').value !== '__other' || $('#teacher-other').value.trim())) ? ['Teacher'] : []),
    ...form.todo(),
  ];
  el.classList.toggle('ok', !left.length);
  el.textContent = left.length ? `Still needed: ${left.join(' · ')}` : '✓ Everything needed is filled in. Read it over, then send it.';
}

// Course picker: a <datalist> over the whole catalog
$('#course-list').innerHTML = data.courses.map((c) => `<option value="${esc(c.name)}">`).join('');
if (state.course) $('#course').value = bySlug[state.course].name;

function courseFromInput() {
  const v = $('#course').value.trim().toLowerCase();
  return data.courses.find((c) => c.name.toLowerCase() === v)?.slug || '';
}

function paintTeacher() {
  const scope = state.kind && KINDS[state.kind].scope;
  const wants = scope === 'teacher' || scope === 'course-or-teacher' || scope === 'staff';
  $('#teacher-row').hidden = !wants;
  if (!wants) return;
  const list = scope === 'staff' ? allTeachers : [...(bySlug[state.course]?.teachers || [])].sort(byLastName);
  $('#teacher-label').innerHTML = scope === 'teacher' || scope === 'staff'
    ? 'Teacher <span class="req">*</span>' : 'Teacher <span class="hint-inline">(optional)</span>';
  $('#teacher').innerHTML = `<option value="">${scope === 'teacher' || scope === 'staff' ? 'Choose…' : 'All teachers / not specific'}</option>`
    + list.map((t) => `<option ${t === state.teacher ? 'selected' : ''}>${esc(t)}</option>`).join('')
    + `<option value="__other" ${state.teacher && !list.includes(state.teacher) ? 'selected' : ''}>Someone not listed…</option>`;
  $('#teacher-other').hidden = $('#teacher').value !== '__other';
  if (!$('#teacher-other').hidden) $('#teacher-other').value = state.teacher;
}

// The draft is keyed by what's being written, so two different forms don't mix
const draftKey = () => `submit:${state.kind}:${courseFromInput() || '-'}:${state.bounty || '-'}`;
function saveDraft() {
  if (!state.kind || !form) return;
  const v = form.values();
  const teacher = $('#teacher-row').hidden ? '' : ($('#teacher').value === '__other' ? $('#teacher-other').value : $('#teacher').value);
  if (Object.keys(v).some((k) => k !== 'school_year')) drafts.set(draftKey(), { values: v, teacher });
}

function paint() {
  const scope = state.kind && KINDS[state.kind].scope;
  $('#step2').hidden = !state.kind;
  if (!state.kind) return;
  const same = form && $('#fields').dataset.kind === state.kind;
  const keep = same ? form.values() : null;                          // never wipe typing
  const keepFiles = same ? form.files() : {};                        // nor a PDF already picked
  $('#course-row').hidden = noCourse(scope);
  paintTeacher();
  const preset = {};
  if (q.get('room')) preset.room = q.get('room').toUpperCase();
  if (q.get('name')) preset.name = q.get('name');
  if (q.get('topic')) preset.topic = q.get('topic');                  // from School info's "Not written yet"
  for (const k of ['type', 'section']) {                               // from the SAT page's "Write one" links
    const f = KINDS[state.kind].fields.find((x) => x.key === k && x.type === 'select');
    if (f && q.get(k) && optionsOf(f).includes(q.get(k))) preset[k] = q.get(k);
  }
  if (state.kind === 'room_schedule') preset.school_year = schoolYear(0);   // this year's, unless they change it
  const draft = drafts.get(draftKey());
  if (draft?.teacher && !state.teacher) state.teacher = draft.teacher;
  periodSuggestions();
  form = renderFields($('#fields'), state.kind, { ...preset, ...(draft?.values || {}), ...(keep || {}) }, keepFiles, { fresh: true });
  $('#fields').dataset.kind = state.kind;
  $('#draft-note').hidden = !draft;
  foldKinds();
  setTimeout(paintTodo);
  const mine = bounties.filter((b) => b.status === 'open' && (b.claims.some((c) => c.user_id === s.user()?.id) || b.id === state.bounty));
  $('#bounty').innerHTML = '<option value="">Not part of a bounty</option>'
    + mine.map((b) => `<option value="${esc(b.id)}" ${b.id === state.bounty ? 'selected' : ''}>${esc(b.id)} · ${esc(b.title)}</option>`).join('');
  $('#bounty-row').hidden = !mine.length;
}

$('#kinds').addEventListener('change', (e) => {
  state.kind = e.target.value; choosing = false; paint();
  $('#step2').scrollIntoView?.({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
$('#course').addEventListener('change', () => { state.course = courseFromInput(); state.teacher = ''; paintTeacher(); });
$('#teacher').addEventListener('change', () => {
  $('#teacher-other').hidden = $('#teacher').value !== '__other';
  state.teacher = $('#teacher').value === '__other' ? '' : $('#teacher').value;
  periodSuggestions();
});

$('#submit-form').addEventListener('input', () => { saveDraft(); paintTodo(); });
$('#submit-form').addEventListener('change', () => { saveDraft(); paintTodo(); });
$('#discard-draft').addEventListener('click', () => {
  drafts.clear(draftKey());
  form = null;
  $('#fields').dataset.kind = '';
  paint();
});

// "Also useful for" never repeats the class it's filed under
const alsoWithout = (p, main) => {
  if (!p.also) return p;
  const also = p.also.filter((x) => x !== main);
  const { also: _, ...rest } = p;
  return also.length ? { ...rest, also } : rest;
};

$('#submit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const scope = KINDS[state.kind].scope;
  const err = (m) => { $('#form-error').textContent = m; $('#form-error').hidden = false; };
  $('#form-error').hidden = true;

  state.course = courseFromInput();
  if (!noCourse(scope) && !state.course) return err('Pick a course from the list.');
  const teacher = $('#teacher-row').hidden ? null
    : ($('#teacher').value === '__other' ? $('#teacher-other').value.trim() : $('#teacher').value) || null;
  if ((scope === 'teacher' || scope === 'staff') && !teacher) return err('Pick which teacher this is about.');
  const missing = form.check();
  if (missing) return err(missing);
  if (!$('#rules-ok').checked) return err('Please confirm the two rules at the bottom.');
  if (!(await requireUser(s, 'to submit'))) return;

  const btn = $('#submit-form button[type="submit"], #submit-form .btn:not([type="button"])');
  if (btn) btn.disabled = true;
  const ok = await guard(async () => s.submit({
    kind: state.kind,
    course_slug: noCourse(scope) ? null : state.course,
    teacher,
    bounty_id: $('#bounty').value || null,
    payload: await withUploads(s, form, alsoWithout(form.values(), state.course)),   // a study guide's PDF goes up first
  }));
  if (btn) btn.disabled = false;
  if (!ok) return;
  drafts.clear(draftKey());
  $('#submit-form').hidden = true;
  // a clear result, and the way back to where it'll live
  const back = { club: [`${root}clubs/`, 'clubs'], sport: [`${root}sports/`, 'sports'], room_schedule: [`${root}map/`, 'the map'], sat: [`${root}sat/`, 'the SAT page'] }[state.kind]
    || (!noCourse(scope) && state.course ? [courseUrl(state.course), bySlug[state.course].name] : null);
  const again = () => {
    $('#submit-form').reset();
    if (state.course) $('#course').value = bySlug[state.course].name;
    $('#submit-form').hidden = false;
    $('#done').hidden = true;
    paint();
    scrollTo(0, 0);
  };
  showResult($('#done'), { status: 'good', title: 'Sent for review. Thank you!',
    text: 'A reviewer will look at it soon. You’ll get a notification when it’s published, or if they ask for a change. You can reply to them in your Dashboard.',
    actions: [back ? { label: `Back to ${back[1]}`, href: back[0], primary: true } : { label: 'Back to the home page', href: root, primary: true },
      { label: 'Track it in your Dashboard', href: `${root}dashboard/#work` }, { label: 'Share something else', run: again }] });
  scrollTo(0, 0);
});

bounties = await s.bounties();
if (state.bounty) {
  const b = bounties.find((x) => x.id === state.bounty);
  if (b) {
    state.kind ??= b.kind in KINDS ? b.kind : null;
    if (b.course_slug && bySlug[b.course_slug]) { state.course = b.course_slug; $('#course').value = bySlug[b.course_slug].name; }
    state.teacher ||= b.teacher || '';
    $('#bounty-brief').hidden = false;
    $('#bounty-brief').innerHTML = `<b>${esc(b.id)} · ${esc(b.title)}</b>
      ${b.done_means ? `<p><b>Done means:</b> ${esc(b.done_means)}</p>` : ''}
      <p class="meta">A big bounty can take several submissions (an overview, a teacher section, tips…). Tag each one with this bounty.</p>`;
    $$('#kinds input').forEach((i) => (i.checked = i.value === state.kind));
  }
}
s.onAuth(() => { saveDraft(); paint(); });
paint();
