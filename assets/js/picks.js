// Choose instead of type (Ethan, 2026-12-05: "not just enter everything through text… you can just
// choose"). Above the questions of a teacher's version (`picks: true` on the kind in forms.js) sit
// quick choices that WRITE the answer into the question's own box, where it can still be read and
// changed. The saved answer is still plain text, so class pages, editing and the review desk work as
// before, and suggestions from the syllabus still fill the same box.
//
//   - Grade cutoffs: an A–F ladder (Wilcox grades A–F, no plus or minus) with the two usual scales one
//     tap away, written as "A 90+, B 80+, C 70+, D 60+." (the form course.js turns into chips).
//   - Grading weights: rows you TYPE (category as the syllabus names it + %), a few common names one tap
//     away, and a bar that shows when they add up to 100%, written as "Tests 40%, Homework 20%, …".
//   - A few short factual questions: chips. A group is "one of" or "any of"; a chip with `n` asks for a
//     number. Descriptive questions stay plain text.
//
// How the box is kept: each builder remembers the text it wrote last. When a choice changes, that text
// is swapped for the new one; if the reader rewrote it meanwhile, the new text goes in front instead.
// Nothing the reader typed is ever removed.
import { esc } from './ui.js';

const one = (name, options) => ({ name, one: true, options });
const any = (name, options, say) => ({ name, options, say });
const list = (xs, and = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs.at(-1)}`);
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());

// key → groups. One-of options: [label, sentence]; any-of options: [label, word], and the group's
// say(words) makes the sentence. "{n}" in a sentence is the chip's number box.
// Only for short facts with a few real answers (Ethan, 2026-12-05: "have this balance"). Questions that
// describe something (test format, homework, materials, the routine) stay plain text: every teacher says
// them differently, and a list of presets would push everyone into the same words.
export const PICKS = { teacher_section: {
  test_style: [
    one('The final', [['Final each semester', 'A final exam each semester.'], ['One final in June', 'One final exam at the end of the year.'],
      ['Final project', 'A final project instead of an exam.'], ['No final', 'No final exam.']]),
  ],
  homework: [
    one('How much', [['None', 'No homework is assigned.'], ['Only unfinished classwork', 'Homework is only classwork not finished in class.'],
      ['Under 30 min a night', 'Under 30 minutes of homework most nights.'], ['30–60 min a night', 'About 30–60 minutes of homework most nights.'],
      ['Over an hour a night', 'More than an hour of homework most nights.']]),
  ],
  late_policy: [
    one('Late work', [['Not accepted', 'Late work isn’t accepted.'], ['Full credit', 'Late work can still get full credit.'],
      ['Loses points', 'Late work loses points.'], { label: 'Scored up to…', say: 'Late work is scored up to {n}%.', n: 70 }]),
  ],
  retakes: [
    one('Retakes', [['No retakes', 'No retakes or test corrections.'], ['Retakes allowed', 'Retakes are allowed.'],
      { label: 'Retakes scored up to…', say: 'Retakes are scored up to {n}%.', n: 70 }, ['Test corrections', 'Test corrections earn points back.']]),
  ],
  makeup: [
    one('Missed work', [['Days missed = days to make up', 'As many days to make up work as days missed.'],
      { label: 'Within … days', say: 'Missed work and tests are made up within {n} school days.', n: 5 }]),
  ],
  extra_credit: [one('Extra credit', [['None', 'None.'], ['Sometimes', 'Sometimes offered.'], ['Often', 'Offered often.']])],
  devices: [
    one('Phones', [['Yondr pouch all day', 'Phones stay in a Yondr pouch all day.'], ['Collected in class', 'Phones are collected at the start of class.'],
      ['Away unless allowed', 'Phones stay away unless the teacher allows them.']]),
    one('AI', [['Not allowed', 'No AI tools: AI-written work counts as cheating.'], ['Only when allowed', 'AI tools only when an assignment allows them.'],
      ['Allowed for some work', 'AI tools are allowed for some work.']]),
  ],
  online: [
    any('Posted on', [['Google Classroom', 'Google Classroom'], ['Aeries', 'Aeries'], ['AP Classroom', 'AP Classroom'], ['Canvas', 'Canvas']],
      (w) => `${list(w)}.`),
  ],
},

// Clubs, teams and summer homework (same day: "redesign all the categories"). Where several groups make one
// sentence ("Tuesdays and Thursdays at lunch, every other week."), `sentence` gets each group's pick: a word for
// a one-of group, a list of words for an any-of group. The clubs page reads meeting days from this text.
club: {
  meets: { groups: [
    any('Days', [['Mon', 'Mondays'], ['Tue', 'Tuesdays'], ['Wed', 'Wednesdays'], ['Thu', 'Thursdays'], ['Fri', 'Fridays']]),
    one('Time', [['Lunch', 'at lunch'], ['After school', 'after school'], ['Before school', 'before school']]),
    one('How often', [['Every week', 'every week'], ['Every other week', 'every other week'], ['Once a month', 'once a month']]),
  ], sentence: ([days, time, often]) => {
    const d = days.length ? list(days) : '';
    const head = [d, time].filter(Boolean).join(' ');
    return head || often ? `${cap([head, often].filter(Boolean).join(', '))}.` : '';
  } },
  join: [any('How to join', [['Just show up', 'Just show up.'], ['Sign-up form', 'Fill out the sign-up form.'], ['Club Rush', 'Sign up at Club Rush.'],
    ['Ask the advisor', 'Ask the advisor.']], (w) => w.join(' '))],
},
sport: {
  tryouts: [one('Cuts', [['Has cuts', 'There are cuts.'], ['No cuts', 'No cuts: everyone who comes out makes a team.']])],
  practice: { groups: [
    any('Days', [['Mon', 'Mon'], ['Tue', 'Tue'], ['Wed', 'Wed'], ['Thu', 'Thu'], ['Fri', 'Fri'], ['Sat', 'Sat']]),
    one('Time', [['After school', 'after school'], ['Mornings', 'in the morning']]),
  ], sentence: ([days, time]) => (days.length || time ? `Practice ${[days.length ? list(days) : '', time].filter(Boolean).join(' ')}.` : '') },
},
summer_hw: {
  where: [one('Where', [['Google Classroom', 'On Google Classroom.'], ['Wilcox website', 'On the Wilcox website.'], ['Handed out in June', 'Handed out in class in June.']])],
  due: [one('Due', [['First day of school', 'The first day of school.'], ['First week', 'The first week of school.']])],
},
};

const SCALES = [['The usual', [90, 80, 70, 60]], ['Rounds up (89.5 is an A)', [89.5, 79.5, 69.5, 59.5]]];
// A few common names, one tap each. Most teachers name their own categories, so typing a row is the main way in.
const CATS = ['Tests', 'Homework', 'Classwork', 'Final exam'];

// Write `out` into the box, in place of what this builder wrote before
function write(input, b, out) {
  let v = input.value;
  if (b.last && v.includes(b.last)) v = v.replace(b.last, out);
  else if (out) v = v.trim() ? `${out} ${v.trim()}` : out;
  v = v.replace(/\s{2,}/g, ' ').trim();
  b.last = out || null;
  if (input.value === v) return;
  input.value = v;
  b.writing = true;
  input.classList.remove('invalid');
  input.dispatchEvent(new Event('input', { bubbles: true }));     // drafts, the "still needed" line
  b.writing = false;
}

const chip = (label, on, extra = '') => `<button type="button" class="pk-chip" aria-pressed="${on}" ${extra}>${esc(label)}</button>`;

// Chips for one question
function chips(box, input, entry) {
  const groups = Array.isArray(entry) ? entry : entry.groups;
  const b = { last: null, picked: groups.map(() => new Set()), nums: groups.map((g) => g.options.map((o) => o.n ?? null)) };
  const opt = (o) => (Array.isArray(o) ? { label: o[0], say: o[1] } : o);
  const compose = () => (entry.sentence ? entry.sentence(groups.map((g, gi) => {
    const on = [...b.picked[gi]].sort((x, y) => x - y).map((k) => opt(g.options[k]).say);
    return g.one ? on[0] || '' : on;
  })) : groups.map((g, gi) => {
    const on = [...b.picked[gi]].sort((x, y) => x - y);
    if (!on.length) return '';
    if (g.one) { const o = opt(g.options[on[0]]); return o.say.replace('{n}', b.nums[gi][on[0]]); }
    return g.say(on.map((k) => opt(g.options[k]).say));
  }).filter(Boolean).join(' '));
  const paint = () => {
    box.innerHTML = groups.map((g, gi) => `<div class="pk-row"><span class="pk-name">${esc(g.name)}</span><div class="pk-chips" role="group" aria-label="${esc(g.name)}">${g.options.map((o, k) => {
      const x = opt(o), on = b.picked[gi].has(k);
      return chip(x.n != null && on ? x.label.replace('…', '') : x.label, on, `data-g="${gi}" data-k="${k}"`)
        + (x.n != null && on ? `<input type="number" class="pk-n" data-g="${gi}" data-k="${k}" value="${b.nums[gi][k]}" min="0" max="100" aria-label="${esc(x.label)}">` : '');
    }).join('')}</div></div>`).join('');
  };
  box.addEventListener('click', (e) => {
    const c = e.target.closest('.pk-chip'); if (!c) return;
    const gi = Number(c.dataset.g), k = Number(c.dataset.k), set = b.picked[gi];
    if (set.has(k)) set.delete(k); else { if (groups[gi].one) set.clear(); set.add(k); }
    paint(); write(input, b, compose());
    box.querySelector(`.pk-n[data-g="${gi}"][data-k="${k}"]`)?.select();
  });
  box.addEventListener('input', (e) => {
    const n = e.target.closest('.pk-n'); if (!n) return;
    e.stopPropagation();
    b.nums[n.dataset.g][n.dataset.k] = n.value || 0;
    write(input, b, compose());
  });
  paint();
}

// The A–F ladder for grade cutoffs
function scale(box, input) {
  const b = { last: null, v: null };
  const out = () => (b.v ? `A ${b.v[0]}+, B ${b.v[1]}+, C ${b.v[2]}+, D ${b.v[3]}+.` : '');
  const read = () => {                               // what's in the box (typed, or from the syllabus)
    const m = {}; for (const x of input.value.matchAll(/\b([A-D])\s*(\d{2,3}(?:\.\d+)?)\s*%?\s*\+/g)) m[x[1]] ??= Number(x[2]);
    if (['A', 'B', 'C', 'D'].every((l) => m[l] != null)) { b.v = ['A', 'B', 'C', 'D'].map((l) => m[l]); b.last = out(); }
  };
  const paint = () => {
    const v = b.v || [];
    box.innerHTML = `<div class="pk-row"><span class="pk-name">Scale</span><div class="pk-chips">${SCALES.map(([label, s], i) =>
      chip(`${label}: ${s.join(' / ')}`, String(v) === String(s), `data-s="${i}"`)).join('')}</div></div>
      <div class="pk-ladder" role="group" aria-label="Lowest score for each grade">${['A', 'B', 'C', 'D'].map((l, i) =>
        `<label class="pk-rung"><b>${l}</b><span><input type="number" class="pk-cut" data-i="${i}" value="${v[i] ?? ''}" min="0" max="100" step="0.5" placeholder="${[90, 80, 70, 60][i]}" aria-label="Lowest score for ${l}">%+</span></label>`).join('')}
        <div class="pk-rung pk-f"><b>F</b><span>below ${v[3] ?? 'D'}${v[3] != null ? '%' : ''}</span></div></div>`;
  };
  box.addEventListener('click', (e) => {
    const c = e.target.closest('[data-s]'); if (!c) return;
    b.v = [...SCALES[Number(c.dataset.s)][1]];
    paint(); write(input, b, out());
  });
  box.addEventListener('input', (e) => {
    const c = e.target.closest('.pk-cut'); if (!c) return;
    e.stopPropagation();
    b.v = [0, 1, 2, 3].map((i) => Number(box.querySelector(`.pk-cut[data-i="${i}"]`).value) || [90, 80, 70, 60][i]);
    write(input, b, out());
    box.querySelectorAll('.pk-chip').forEach((x, i) => x.setAttribute('aria-pressed', String(b.v) === String(SCALES[i][1])));
    const f = box.querySelector('.pk-f span'); if (f) f.textContent = `below ${b.v[3]}%`;
  });
  input.addEventListener('input', () => { if (!b.writing) { read(); paint(); } });
  read(); paint();
}

// Category weights for the grading policy
function weights(box, input) {
  const b = { last: null, rows: [], points: false };
  const out = () => {
    const rows = b.rows.filter((r) => r.name.trim() && r.pct !== '');
    const w = rows.map((r) => `${cap(r.name.trim())} ${r.pct}%`).join(', ');
    return [b.points ? 'Points, not weighted categories.' : '', w ? `${b.points ? 'Roughly: ' : ''}${w}.` : ''].filter(Boolean).join(' ');
  };
  const total = () => b.rows.reduce((a, r) => a + (Number(r.pct) || 0), 0);
  const paintTotal = () => {
    const t = total(), el = box.querySelector('.pkw-total'); if (!el) return;
    el.hidden = !b.rows.some((r) => r.pct !== '');
    el.querySelector('i').style.width = `${Math.min(100, t)}%`;
    el.classList.toggle('ok', Math.abs(t - 100) < 0.01);
    el.classList.toggle('over', t > 100);
    el.querySelector('.pkw-t').textContent = Math.abs(t - 100) < 0.01 ? `${t}% ✓ adds up` : t > 100 ? `${t}%: ${t - 100}% too many` : `${t}%: ${100 - t}% to go`;
  };
  const paint = () => {
    if (!b.rows.length) b.rows.push({ name: '', pct: '' });   // always one row to type in
    box.innerHTML = `<p class="pk-say">Type each category the way the syllabus names it, with its %.</p>
      <div class="pkw-rows">${b.rows.map((r, i) => `<div class="pkw-row"><input class="pkw-name" data-i="${i}" value="${esc(r.name)}" aria-label="Category" placeholder="${i ? 'Another category' : 'Category, e.g. Summative assessments'}">
        <span class="pkw-pct"><input type="number" data-i="${i}" value="${esc(r.pct)}" min="0" max="100" aria-label="Percent of the grade">%</span>
        <button type="button" class="pkw-x" data-x="${i}" aria-label="Remove ${esc(r.name || 'this row')}">✕</button></div>`).join('')}</div>
      <div class="pkw-more"><button type="button" class="pk-chip" data-add>＋ Add a category</button>
        <span class="pk-name">or tap:</span>${CATS.map((c) => chip(c, b.rows.some((r) => r.name.toLowerCase() === c.toLowerCase()), `data-cat="${esc(c)}"`)).join('')}
        ${chip('Points, not weighted', b.points, 'data-points')}</div>
      <div class="pkw-total" hidden><span class="pkw-bar" aria-hidden="true"><i></i></span><span class="pkw-t" aria-live="polite"></span></div>`;
    paintTotal();
  };
  const read = () => {                               // "Tests 40%, Homework 20%" or one per line
    const rows = [...input.value.matchAll(/(?:^|[,;\n:]\s*|\.\s+)([A-Z][\w/& ]{1,30}?)\s*[:–-]?\s*(\d{1,3}(?:\.\d)?)\s*%/g)].map((m) => ({ name: m[1].trim(), pct: m[2] }));
    if (rows.length >= 2) { b.rows = rows; b.points = /\bpoints?\b[^.]*not weighted|not weighted/i.test(input.value); if (input.value.includes(out())) b.last = out(); }
  };
  box.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cat]'), x = e.target.closest('[data-x]'), p = e.target.closest('[data-points]');
    const add = e.target.closest('[data-add]');
    if (add) {
      b.rows.push({ name: '', pct: '' });
      paint();
      box.querySelector('.pkw-row:last-child .pkw-name')?.focus();
      return;
    }
    if (c) {
      const i = b.rows.findIndex((r) => r.name.toLowerCase() === c.dataset.cat.toLowerCase());
      if (i >= 0) b.rows.splice(i, 1);
      else {
        const row = { name: c.dataset.cat, pct: total() < 100 ? String(Math.max(0, 100 - total())) : '' };
        const empty = b.rows.findIndex((r) => !r.name.trim() && r.pct === '');
        if (empty >= 0) b.rows[empty] = row; else b.rows.push(row);
      }
    } else if (x) b.rows.splice(Number(x.dataset.x), 1);
    else if (p) b.points = !b.points;
    else return;
    paint(); write(input, b, out());
    if (c) [...box.querySelectorAll('.pkw-name')].find((n) => n.value === c.dataset.cat)?.closest('.pkw-row').querySelector('input[type="number"]')?.select();
  });
  box.addEventListener('input', (e) => {
    const t = e.target, i = Number(t.dataset.i);
    if (!b.rows[i]) return;
    e.stopPropagation();
    if (t.classList.contains('pkw-name')) b.rows[i].name = t.value; else b.rows[i].pct = t.value;
    paintTotal(); write(input, b, out());
  });
  input.addEventListener('input', () => { if (!b.writing && !box.contains(document.activeElement)) { read(); paint(); } });
  read(); paint();
}

// Called by renderFields for every field; does nothing where there are no quick choices
export function mountPicks(field, key, kind) {
  const input = field.querySelector(`[name="${key}"]`);
  const teacher = kind === 'teacher_section';
  const entry = PICKS[kind]?.[key];
  if (!input || input.type === 'file' || !(entry || (teacher && (key === 'grade_scale' || key === 'grading')))) return;
  const box = document.createElement('div');
  box.className = 'pk';
  input.before(box);
  if (teacher && key === 'grade_scale') scale(box, input);
  else if (teacher && key === 'grading') weights(box, input);
  else chips(box, input, entry);
  field.classList.add('has-pk');
}
