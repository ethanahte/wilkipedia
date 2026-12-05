// Suggested answers from a syllabus (Ethan, 2026-12-04: "upload your syllabus first, and it fills
// things in"). The teacher's-version form reads the syllabus when it's picked (redact.js keeps its
// words), and this finds the parts that answer each question. They're only SUGGESTIONS, shown under
// each question as a quote with "Use this": nothing is filled in by itself, because every syllabus is
// laid out differently and the site never posts a fact nobody checked.
//
// Rules:
//   - Only words from the syllabus, never made up. Sentences with an email, phone number or join code
//     are dropped (the same patterns redact.js hides).
//   - A syllabus is split into sections by its headings: a short Title Case line ("Required Materials",
//     "Late Work Policy.") or a line that starts with one ("Grading: 90% of…", "Homework – The…").
//     A question takes the sections whose heading matches it (`head`). Questions a syllabus often answers
//     in passing (devices, make-ups, where work is posted) also look for single sentences (`say`).
//   - Built and tuned on the 2025–27 AP Macroeconomics, AP Statistics and AP Calculus BC syllabi.
import { RULES } from './redact.js';

const SMALL = new Set(['a', 'an', 'and', 'or', 'of', 'the', 'to', 'for', 'in', 'on', 'at', 'by', 'with', '&']);
const titleCase = (s) => {
  const w = s.split(/[\s/]+/).filter(Boolean);
  return w.length >= 1 && w.length <= 6 && !/\d/.test(s)
    && w.every((x, i) => /^[A-Z(“"]/.test(x) || (i > 0 && SMALL.has(x.toLowerCase())));
};
const BULLET = /^(?:[●○•▪◦~☐□*®©»]|-(?=\s)|\d+[.)](?=\s))\s*/;   // ® ©: how a photo's round bullets come out
const ENDS = /[.:!?…)"”]$/;
const contact = (s) => RULES.some(([kind, re]) => {
  const r = new RegExp(re.source, 'i'), m = r.exec(s);
  return m && (kind !== 'code' || (/\d/.test(m[1]) && /[a-z]/i.test(m[1])));
});
const sentences = (text) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])|\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('*'));

// The syllabus as [{head, body}] in reading order
export function sections(text) {
  const lines = text.replace(/(\d)\n(st|nd|rd|th)\b/g, '$1$2').split('\n')
    .map((l) => l.replace(/(?:\s+[|~=]+)+\s*$/, '').trim()).filter(Boolean);   // a photo's page edge reads as " |"
  // How long a full line is in THIS syllabus: a two-column page or a photo read by ocr.js has ~50-character
  // lines, so a fixed 70 would treat every line as its own paragraph and cut sentences in half.
  const lens = lines.map((l) => l.length).sort((a, b) => a - b);
  const FULL = Math.min(70, Math.max(30, 0.8 * (lens[Math.floor(lens.length * 0.75)] || 70)));
  const out = [{ head: '', lines: [] }];
  let prev = '';
  for (const line of lines) {
    // not the middle of a wrapped sentence: the line before ended one, or was a short line of its own
    const fresh = !prev || ENDS.test(prev) || prev.length < FULL || out.at(-1).lines.length === 0;
    const bullet = BULLET.test(line);
    const bare = line.replace(/[:.]$/, '');
    // a heading line: Title Case ("Required Materials", "Technology."), or a short sentence-case one
    // with no full stop ("Extra credit", "Scheduled class work")
    const headLine = line.length <= 48 && !/,/.test(line) && !/:\s*\S/.test(line) && (titleCase(bare)
      || (!/\.$/.test(line) && /^[A-Z]/.test(line) && !/\d/.test(line) && bare.split(/\s+/).length <= 5));
    // a photo read by ocr.js leaves bits of noise ("EL ee", "Gl ebb"): a heading needs a real word in it
    const wordy = /[A-Za-z]{4,}/.test(bare) && /[aeiouy]/i.test(bare);
    let m;
    if (!bullet && fresh && headLine && wordy) {
      out.push({ head: line.replace(/[:.]$/, ''), lines: [] });
    } else if (!bullet && fresh && (m = /^([^.:–—]{2,44}?)(?::|\.(?=\s)|\s[–—-]\s)\s*(.+)$/.exec(line)) && titleCase(m[1].trim())
      && !(m[1] === m[1].toUpperCase() && m[1].trim().split(/\s+/).length >= 4)) {   // not a shouted sentence ("YOU CANNOT CHANGE GRADES IN AERIES.")
      out.push({ head: m[1].trim(), lines: [{ t: m[2], len: line.length }] });
    } else {
      out.at(-1).lines.push({ t: line, len: line.length });
    }
    prev = line;
  }
  // a body: wrapped lines joined back up; list items and short lines (tables) kept on their own lines
  return out.map(({ head, lines: ls }) => {
    const paras = [];
    let last = 0;
    for (const { t: l, len } of ls) {
      if (BULLET.test(l) || !paras.length || last < FULL) paras.push(l.replace(BULLET, ''));
      else paras[paras.length - 1] += ` ${l}`;
      last = len;
    }
    return { head, body: paras.join('\n') };
  });
}

// What each question looks for. head: its heading; need: keep only sentences like this;
// drop: leave out sentences another question takes; say: sentences found anywhere.
const SCALE = /\d{2}(?:\.\d)?\s*%?\s*(?:[-–]\s*\d{2,3}(?:\.\d)?\+?\s*%?\s*)?(?:=|\bis\s*an?)\s*[A-D][+-]?(?![a-z])|\b[A-D]\s*=\s*\d{2}/;
const LATE = /\blate\b/i;
const RETAKE = /\b(?:retakes?|re-?take|re-?test|make-?up for each test|test corrections?)\b|earn up to \d+%/i;
const MISSED = /\bmiss(?:ed|es)? (?:an? )?(?:exam|test|quiz)|\bmake ?(?:it )?up (?:an? |that |the )?(?:exam|test|quiz|work)|absence on the day/i;
const DEVICE = /generative|artificial intelligence|\bAI\b|cell ?phones?|electronic devices?|computers?\b[^.]*not allowed/i;
const QUESTIONS = {
  grading: { head: /^(?:grades?|grading(?: policy)?|grades and grading(?: scale)?|course grade|grade weights?)$/i, need: /%|\bpoints?\b|weight/i, drop: [SCALE],
    say: /^[A-Z][\w/ ().,&-]{1,45}\s\d{1,3}(?:\.\d)?\s?%$|\d+\s?% of (?:your|the) (?:final )?grade/ },   // a table row "Assignments 10%"
  grade_scale: { head: /grade breakdown|grading scale|grade scale/i, need: /\d|round/i, say: SCALE },
  test_style: { head: /^(?:tests?|exams?|quizzes|tests? and quizzes|assessments?|unit tests?|final exams?)$/i, drop: [RETAKE, MISSED, DEVICE] },
  homework: { head: /homework/i, drop: [LATE] },
  late_policy: { head: LATE, need: /\blate\b|credit|%|score/i, needIf: /homework/i, say: /\blate\b[^.\n]*(?:%|credit|possible)/i },
  retakes: { head: /retake|re-?test|correction/i, say: RETAKE },
  makeup: { head: /make[- ]?up|absen|missed/i, say: MISSED },
  extra_credit: { head: /^extra credit/i },
  materials: { head: /^(?:required |learning |class )?(?:materials|supplies)\b|^textbooks?$|^calculators?$|^notebooks?$|^electronic devices?$/i, label: true,
    first: /^(?:textbook|calculator|notebook|electronic)/i },   // one item: its first paragraph only
  devices: { head: /^technology$|^(?:cell )?phones?$|^devices?$|^electronics?$|artificial intelligence/i, say: DEVICE, also: true },
  online: { say: /google classroom|\baeries\b|ap classroom|\bcanvas\b|class log/i },
  help: { head: /office hours|extra help|getting help|tutoring|help sessions?/i },
  routine: { head: /^(?:bathroom|restroom|hall ?pass|leaving (?:the )?class|classroom (?:procedures|rules|expectations|policies|norms)|seating|tardies|tardy)/i },
};

// Cutoffs however a syllabus writes them ("100%-89.5% is an A", "90-100 = A", "A: 90-100", "90% = A") as the
// form's own "A 89.5+, B 79.5+, C 69.5+, D 59.5+", so the A–F picker (picks.js) can read them. Null if fewer than 3.
export function cutoffs(text) {
  const min = {};
  const put = (l, ...ns) => { const n = Math.min(...ns.filter((x) => !Number.isNaN(x))); if (n >= 40 && n <= 100) min[l] ??= n; };
  for (const m of text.matchAll(/(\d{2,3}(?:\.\d+)?)\s*%?\s*(?:[-–]|to)\s*(\d{2,3}(?:\.\d+)?)\s*%?\s*(?:=|:|\bis\s*an?|\bfor\s*an?)\s*([A-D])(?![a-z+-])/gi)) put(m[3].toUpperCase(), Number(m[1]), Number(m[2]));
  for (const m of text.matchAll(/\b([A-D])\s*[:=–-]\s*(\d{2,3}(?:\.\d+)?)\s*%?\s*(?:[-–]|to)\s*(\d{2,3}(?:\.\d+)?)/g)) put(m[1], Number(m[2]), Number(m[3]));
  for (const m of text.matchAll(/(\d{2,3}(?:\.\d+)?)\s*%?\s*(?:\+|and (?:above|up)|or (?:above|higher))?\s*(?:=|\bis\s*an?)\s*([A-D])(?![a-z+-])/gi)) put(m[2].toUpperCase(), Number(m[1]));
  const ls = ['A', 'B', 'C', 'D'].filter((l) => min[l] != null);
  return ls.length >= 3 ? `${ls.map((l) => `${l} ${min[l]}+`).join(', ')}.` : null;
}

// Sentences back into text: a new line after one with no full stop (a table row) or before a list item
const join = (list) => list.reduce((out, x) => (out ? `${out}${x.startsWith('•') || !/[.!?:;)]$/.test(out) ? '\n' : ' '}${x}` : x), '');

// Whole sentences up to `max` characters
function fit(list, max) {
  let out = '';
  for (const s of list) {
    const next = join(out ? [out, s] : [s]);
    if (next.length > max) break;
    out = next;
  }
  if (!out && list[0]) out = `${list[0].slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
  return out;
}

// Syllabi talk to the student ("I will allow you one make-up…"); the class page talks about the class, so a
// suggestion is reworded into the third person (Ethan, 2026-12-04): I → the teacher, you → students,
// we → the class. Only the pronouns and their verbs change; the rest stays the syllabus's own words.
const MODALS = new Set(['can', 'will', 'may', 'might', 'must', 'should', 'would', 'could', 'shall', 'had', 'did', 'was', 'cannot']);
const IRREG = { am: 'is', have: 'has', do: 'does', go: 'goes', 'don’t': 'doesn’t', "don't": "doesn't", 'haven’t': 'hasn’t', "haven't": "hasn't" };
const verb3 = (w) => {
  const l = w.toLowerCase();
  if (IRREG[l]) return IRREG[l];
  if (MODALS.has(l) || /ed$/.test(l) || /n[’']t$/.test(l)) return w;          // modals, past tense, can't
  if (/[^aeiou]y$/.test(l)) return `${w.slice(0, -1)}ies`;
  if (/(?:s|sh|ch|x|z|o)$/.test(l)) return `${w}es`;
  return `${w}s`;
};
const ADVERB = '(?:also|always|usually|often|never|only|regularly|really|will|generally|typically|sometimes)';
export function thirdPerson(text) {
  return text
    .replace(/\bI[’']m\b/g, 'the teacher is').replace(/\bI[’']ll\b/g, 'the teacher will')
    .replace(/\bI[’']ve\b/g, 'the teacher has').replace(/\bI[’']d\b/g, 'the teacher would')
    .replace(new RegExp(`\\bI\\s+((?:${ADVERB}\\s+)?)([a-z][a-z’']*)`, 'g'), (m, adv, v) => `the teacher ${adv}${adv.trim() === 'will' ? v : verb3(v)}`)
    .replace(/\bmyself\b/gi, 'the teacher').replace(/\bmy\b/gi, 'the teacher’s').replace(/\bme\b/gi, 'the teacher')
    .replace(/\byour(?:self|selves)\b/gi, 'themselves').replace(/\byour (own|responsibility|best)\b/gi, 'their $1').replace(/\byour\b/gi, 'the')
    .replace(/\byou[’']ll\b/gi, 'students will').replace(/\byou[’']re\b/gi, 'students are').replace(/\byou\b/gi, 'students')
    .replace(/\bwe[’']re\b/gi, 'the class is').replace(/\bwe[’']ll\b/gi, 'the class will')
    .replace(/\bwe (are|have|were)\b/gi, (m, v) => `the class ${{ are: 'is', have: 'has', were: 'was' }[v.toLowerCase()]}`)
    .replace(/\bwe\b/gi, 'the class').replace(/\bour\b/gi, 'the class’s').replace(/\bus\b/g, 'the class')
    .replace(/(^|[.!?]\s+|\n|•\s|:\s)([a-z])/g, (m, a, c) => a + c.toUpperCase());   // sentence starts
}

// {fieldKey: suggested text} for a teacher's-version form. `fields` = KINDS.teacher_section.fields.
export function suggest(text, fields, fileName = '') {
  const secs = sections(text);
  const all = secs.flatMap((x) => sentences(x.body).map((s) => ({ s, head: x.head }))).filter((x) => !contact(x.s));
  const out = {};
  for (const f of fields) {
    const q = QUESTIONS[f.key];
    if (!q) continue;
    const max = f.max || 700;
    let picked = [];
    const hits = [];
    // (a stray letter or two in front, as a photo can leave: "N Grading")
    if (q.head) for (const x of secs.filter((y) => { const h = y.head.replace(/[:.;|]+$/, '').trim(); return q.head.test(h) || q.head.test(h.replace(/^(?:\S{1,2}\s+)+/, '')); })) {
      const body = q.first?.test(x.head) ? x.body.split('\n')[0] : x.body;
      let ss = sentences(body).filter((s) => !contact(s));
      if (q.need && (!q.needIf || q.needIf.test(x.head))) ss = ss.filter((s) => q.need.test(s));
      if (q.drop) ss = ss.filter((s) => !q.drop.some((r) => r.test(s)));
      if (ss.length) hits.push([x.head, ss]);
    }
    // several sections answer it: say which is which
    for (const [head, ss] of hits) picked.push(...(q.label || hits.length > 1 ? [`• ${head}: ${join(ss)}`] : ss));
    if (q.say && (!picked.length || q.also)) {
      for (const { s } of all) if (q.say.test(s) && s.length <= 220 && !picked.some((p) => p.includes(s))) picked.push(s);
    }
    picked = [...new Set(picked)].map(thirdPerson);
    if (f.key === 'grade_scale' && picked.length) { out[f.key] = cutoffs(picked.join('\n')) || fit(picked, max); continue; }
    if (picked.length) out[f.key] = fit(picked, max);
  }
  // one-word facts
  const flat = text.replace(/\s+/g, ' ');
  if (/\bsemester[- ]long (?:course|class)\b/i.test(flat)) out.length = 'One semester';
  else if (/\b(?:year[- ]long|full[- ]year) (?:course|class)\b/i.test(flat)) out.length = 'Full year';
  const room = /\broom\b[^A-Za-z0-9]{0,4}(?:phone\W{0,4})?([A-Z])\s?-?\s?(\d{3})\b/i.exec(flat);
  if (room) out.room = `${room[1].toUpperCase()}${room[2]}`;
  const yr = yearOf(`${flat} ${fileName}`);
  if (yr) out.school_year = yr;
  out.source = `The ${yr ? `${yr} ` : ''}syllabus (the PDF above)`;
  for (const k of Object.keys(out)) if (!fields.some((f) => f.key === k)) delete out[k];
  return out;
}

// The school year a syllabus is for: "2026-2027", or August … 2026 and June … 2027, or "Fall 2025"
function yearOf(s) {
  const pair = /\b(20\d\d)\s*[-–]\s*(?:20)?(\d\d)\b/.exec(s);
  if (pair && Number(pair[2]) === (Number(pair[1]) + 1) % 100) return `${pair[1]}–${pair[2]}`;
  const ys = [...new Set((s.match(/\b20\d\d\b/g) || []).map(Number))].sort();
  for (const y of ys) if (ys.includes(y + 1)) return `${y}–${String((y + 1) % 100).padStart(2, '0')}`;
  const fall = /\b(?:fall|autumn|august|september)\b[^.]{0,20}?\b(20\d\d)\b/i.exec(s);
  if (fall) return `${fall[1]}–${String((Number(fall[1]) + 1) % 100).padStart(2, '0')}`;
  const spring = /\bspring\b[^.]{0,20}?\b(20\d\d)\b/i.exec(s);
  if (spring) return `${Number(spring[1]) - 1}–${spring[1].slice(2)}`;
  return '';
}
