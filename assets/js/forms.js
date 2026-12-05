// The submission templates. Each `kind` is one thing a student can contribute,
// and its fields ARE the definition of "complete": required fields must be
// filled before the form will submit. The course page renders the same keys,
// so adding a field here is the whole change.

export function schoolYear(offset = 0) {
  const d = new Date();
  const start = (d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1) + offset;
  return `${start}–${String((start + 1) % 100).padStart(2, '0')}`;
}
const YEARS = () => [schoolYear(0), schoolYear(-1), schoolYear(1)];

// Wilcox's class periods (data/bell.json: Monday runs all seven)
export const PERIODS = [1, 2, 3, 4, 5, 6, 7];

// Room schedules written before the Period grid existed are free text, e.g.
// "P1 Civics\nP3 Civics\nP4 AP Macro" or "P1 AP Chem · P2 Chemistry · P3 prep".
// Returns {1: 'Civics', …} when the whole text reads as periods, else null (shown as written).
export function parseSchedule(text) {
  const out = {};
  const rest = String(text || '').replace(/\b(?:P|Per\.?|Period)\s*([1-7])(?:st|nd|rd|th)?\s*[:.\-–]?\s*([^\n·,;|]*?)\s*(?=\b(?:P|Per\.?|Period)\s*[1-7]\b|[\n·,;|]|$)/gi,
    (_, n, what) => { if (what.trim()) out[n] = what.trim(); return ''; });
  return Object.keys(out).length && !/[a-z0-9]/i.test(rest) ? out : null;
}

export const GUIDE = 'Study guide (student-made)';

// SAT posts (the SAT page filters and labels by these, so keep the wording in step)
export const SAT_PLAN = 'How I studied', SAT_NOTES = 'Study notes (PDF)', SAT_LINK = 'Resource (link)';
export const SAT_TYPES = ['Tip', SAT_PLAN, SAT_NOTES, SAT_LINK];
export const SAT_SECTIONS = ['Reading and Writing', 'Math', 'Both sections', 'Test day & planning'];

// Fields that were retired: never shown, and dropped from a post when it's next edited. The data stays
// in the database (nothing is deleted), it just isn't used. Syllabi are PDFs only (Ethan, 2026-10-19):
// a syllabus link was public, and a syllabus often lists the teacher's email or phone.
export const RETIRED = { teacher_section: ['syllabus_url'] };
export const withoutRetired = (kind, payload) => {
  const out = { ...payload };
  for (const k of RETIRED[kind] || []) delete out[k];
  return out;
};

export const KINDS = {
  course_overview: {
    label: 'Course overview',
    blurb: 'What the class is like no matter who teaches it.',
    scope: 'course',
    groups: [['In your words', ['summary', 'good_for', 'prep']], ['How much work', ['workload', 'difficulty']], ['Details', ['ap_exam', 'school_year']]],
    fields: [
      { key: 'summary', label: 'What is this class actually like?', type: 'textarea', required: true,
        hint: '2–4 sentences in your own words. Not the catalog description.' },
      { key: 'workload', label: 'Time outside class', type: 'select', required: true, scale: true,
        options: ['Under 1 hr/week', '1–2 hrs/week', '2–4 hrs/week', '4–6 hrs/week', '6+ hrs/week'] },
      { key: 'difficulty', label: 'Difficulty compared to your other classes', type: 'select', scale: true,
        options: ['Easier than most', 'About average', 'Harder than most', 'One of the hardest'] },
      { key: 'good_for', label: 'Who should take it', type: 'textarea',
        hint: 'e.g. "Anyone thinking about nursing or pre-med."' },
      { key: 'prep', label: 'How to prepare', type: 'textarea',
        hint: 'What to review or know before day one.' },
      { key: 'ap_exam', label: 'AP exam date (AP classes only)', type: 'text',
        hint: 'From the College Board AP calendar, e.g. "Mon, May 3 · 8 AM".' },
      { key: 'school_year', label: 'School year this is about', type: 'select', required: true, options: YEARS },
    ],
  },

  teacher_section: {
    label: "A teacher's version of the class",
    blurb: "Grading, tests and homework for one teacher, from their syllabus (you’ll need it as a PDF). Facts only: nothing personal.",
    scope: 'teacher',
    // The questions under topic headings (Ethan, 2026-12-05: "make it easier… choose rather than type
    // everything"); quick choices for some of them are in picks.js. Same topics as the class page's cards.
    groups: [
      ['The syllabus', ['syllabus_pdf']],
      ['Grades', ['grading', 'grade_scale', 'extra_credit']],
      ['Tests', ['test_style', 'retakes', 'makeup']],
      ['Homework and late work', ['homework', 'late_policy']],
      ['In class', ['routine', 'materials', 'devices']],
      ['Getting help', ['online', 'help']],
      ['About this version', ['length', 'room', 'school_year', 'source', 'schedule']],
      ['Anything else', ['other']],
    ],
    // The fields follow the parts most Wilcox syllabi have (AP Macro, AP Stats, AP Calc BC, 2025–27).
    fields: [
      // First, so it can answer the rest (Ethan, 2026-12-04). Public on the class page since migration 023
      // (shown last there, course.js). `redact`: picking a file opens redact.js, which blacks out emails,
      // phone numbers and join codes in the browser, so only the cleaned copy is uploaded; then
      // syllabus.js offers answers to the questions below, quoted from it, each with "Use this".
      // `requiredNew`: needed to post a NEW version (Ethan, 2026-12-04: it's how the facts are checked), but
      // not to suggest an edit to one that's up, or to edit an older one that never had it.
      { key: 'syllabus_pdf', label: 'Start with the syllabus (a PDF or photos)', type: 'pdf', redact: true, requiredNew: true,
        missing: 'A new teacher’s version needs the teacher’s syllabus: it’s how reviewers check the facts. Don’t have it? Share a tip about this teacher instead (Tip, at the top), or use “Suggest an edit” on a version that’s already up.',
        hint: 'Needed for a new version, and it saves typing: we read it, black out the teacher’s email, phone number and class join codes before anything is uploaded, and suggest answers to the questions below. A paper copy? Take a photo of each page (pick them all at once). Everyone can open it on the class page. Up to 5 MB.' },
      // Some classes are one semester and run again the next (AP Macroeconomics), so a "final" or a
      // "per quarter" rule means something different than in a year-long class.
      { key: 'length', label: 'How long the class runs', type: 'select',
        options: ['Full year', 'One semester'],
        hint: 'Some classes, like AP Macroeconomics, last one semester and start over with new students in the spring.' },
      { key: 'test_style', label: 'Test style', type: 'textarea', required: true,
        hint: 'Format, length, how often, the final. e.g. "Unit test every ~2 weeks: 30 MC + 2 FRQ. Semester final."' },
      { key: 'grading', label: 'Grading policy', type: 'textarea', required: true,
        hint: 'Category weights exactly as the syllabus names them, e.g. “Summative 70%, Formative 30%”.' },
      { key: 'grade_scale', label: 'Grade cutoffs', type: 'text', max: 160,
        hint: 'The lowest score for each letter. Wilcox grades are A to F.' },
      { key: 'homework', label: 'Homework style and load', type: 'textarea', required: true,
        hint: 'e.g. "Reading and notes almost every night, posted ahead in a class log."' },
      { key: 'late_policy', label: 'Late work policy', type: 'textarea',
        hint: 'e.g. "Late: up to 70%. A month or more late: up to 50%."' },
      { key: 'retakes', label: 'Retakes / test corrections', type: 'textarea',
        hint: 'e.g. "One retake for each test under 70%, scored up to 70%."' },
      { key: 'makeup', label: 'Missed tests and absences', type: 'textarea',
        hint: 'How long you have to make up work or a test, and whether an unexcused absence lowers the score.' },
      { key: 'extra_credit', label: 'Extra credit', type: 'text', max: 200,
        hint: 'e.g. "One extra credit chance a semester" or "None".' },
      { key: 'materials', label: 'What you need', type: 'textarea',
        hint: 'Textbook, calculator, notebook. e.g. "TI-84 recommended. A handwritten notebook, checked several times a semester."' },
      { key: 'devices', label: 'Phones, laptops and AI', type: 'textarea',
        hint: 'The class’s own rules, e.g. "No AI tools unless an assignment says so. Calculators only on tests."' },
      { key: 'online', label: 'Where work and grades are posted', type: 'text', max: 200,
        hint: 'e.g. "Google Classroom for assignments, AP Classroom for practice, grades in Aeries." Never post a class or AP Classroom join code.' },
      { key: 'help', label: 'When to get help', type: 'text', max: 200,
        hint: 'Times and place only, e.g. "SSR, before 7th period, or by appointment." No email or phone number.' },
      { key: 'routine', label: 'Class routine', type: 'textarea',
        hint: 'e.g. "Warm-up quiz every Monday." Describe the class, not the person.' },
      // Ethan, 2026-12-04: "a section to add additional info, or the info that doesn't have a category yet"
      { key: 'other', label: 'Anything else', type: 'textarea', max: 1500,
        hint: 'Anything from the syllabus or the class that doesn’t fit above, e.g. “Notebook checks with a table of contents”, “Restroom passes not in the first or last 10 minutes”. Facts about the class, not the teacher as a person.' },
      { key: 'room', label: 'Room number', type: 'text',
        hint: 'As it appears on the campus map, e.g. B204 or P116. This puts the class on the map. The period-by-period schedule is its own form: Room schedule.' },
      // Replaced by the room_schedule kind. Old sections keep and show theirs; new forms don't ask.
      { key: 'schedule', label: 'Schedule', type: 'textarea', legacy: true },
      { key: 'source', label: 'Source for the facts above', type: 'text', required: true,
        hint: 'e.g. "Syllabus handed out Aug 2026" or a link. Reviewers check this.' },
      { key: 'school_year', label: 'School year this is about', type: 'select', required: true, options: YEARS },
    ],
  },

  // One teacher's schedule for one school year. Kept per year: next year's is a
  // new submission, and the old one stays under "Past years" on the map and the
  // teacher's page. Not tied to a course, since a schedule spans several.
  room_schedule: {
    label: 'Room schedule',
    blurb: 'Which class a teacher has each period, and in which room. One school year at a time.',
    scope: 'staff',
    fields: [
      { key: 'school_year', label: 'School year', type: 'select', required: true, options: YEARS,
        hint: 'Schedules change every year, so each year’s is kept separately. Older years stay viewable.' },
      { key: 'room', label: 'Room', type: 'text', required: true, max: 12,
        hint: 'As it appears on the campus map, e.g. B106 or S112.' },
      { key: 'periods', label: 'Class each period', type: 'periods', required: true,
        hint: 'Use each class’s full name, picked from the list (e.g. “AP Macroeconomics”, not “AP Macro”), type “Prep” for a planning period, or press No class if there’s no class that period. Leave a period blank only if you don’t know it.' },
      { key: 'source', label: 'How do you know?', type: 'text', max: 120,
        hint: 'e.g. "I’m in their 3rd period" or "Posted on the classroom door".' },
    ],
  },

  resource: {
    label: 'Resource or study guide',
    blurb: 'A study guide you made, or a useful link. Never actual tests or answer keys.',
    scope: 'course-or-teacher',   // optional teacher: guides often follow one teacher's units
    groups: [['What it is', ['type', 'title']], ['The file or link', ['pdf', 'url']], ['Who it’s for', ['also', 'note']], ['Credit', ['author']]],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'type', label: 'Type', type: 'select', required: true,
        options: [GUIDE, 'Textbook (link)', 'Practice problems', 'Video', 'Website', 'Other'] },
      // A study guide is uploaded, so it outlives the author's school account; a link
      // to its live version is optional. Guides shared as links before PDFs keep working.
      { key: 'pdf', label: 'The study guide (PDF)', type: 'pdf', required: true, when: ['type', GUIDE],
        hint: 'In Google Docs: File → Download → PDF Document. Up to 5 MB. Check it doesn’t show your full name or email if you’d rather it didn’t.' },
      { key: 'url', label: 'Link', type: 'url', required: true,
        whenAlt: ['type', GUIDE, 'Link to the live version (optional)', 'If you keep updating a Google Doc, link it here too. The PDF stays up even if the link stops working.'] },
      // One guide can serve several classes (Chemistry and AP Chemistry): it shows on each
      // class page and links to each class in the Study guides graph
      { key: 'also', label: 'Which other classes does it apply to?', type: 'courses', max: 3,
        hint: 'Optional, up to 3 more. For example, an AP Spanish conjugation guide also works for Spanish III. Type a class name and pick it from the list.' },
      { key: 'author', label: 'Who made it?', type: 'text',
        hint: 'Leave blank if you made it yourself. If someone else made it, put their name so they get the credit, and check they’re OK with it being shared.' },
      { key: 'note', label: 'What it is good for', type: 'textarea' },
    ],
  },

  tip: {
    label: 'Tip',
    blurb: 'One piece of advice for next year’s students.',
    scope: 'course-or-teacher',
    fields: [
      { key: 'text', label: 'Your tip', type: 'textarea', required: true, max: 500,
        hint: 'How to do well: what to start early, what counts most, how to study. Not ways to skip the work or get around the teacher.' },
    ],
  },

  summer_hw: {
    label: 'Summer homework',
    blurb: 'What’s assigned over the summer, where to get it, and when it’s due.',
    scope: 'course-or-teacher',
    groups: [['What’s assigned', ['what']], ['Where and when', ['where', 'due', 'school_year']]],
    fields: [
      { key: 'what', label: 'What is assigned', type: 'textarea', required: true },
      { key: 'where', label: 'Where to get it', type: 'text', required: true,
        hint: 'e.g. "Google Classroom code posted on the Wilcox site" or a link.' },
      { key: 'due', label: 'When it’s due', type: 'text', required: true },
      { key: 'school_year', label: 'For the school year', type: 'select', required: true, options: YEARS },
    ],
  },

  school_info: {
    label: 'School info',
    blurb: 'Something every Wilcox student should know.',
    scope: 'school',
    fields: [
      { key: 'topic', label: 'Topic', type: 'select', required: true,
        options: ['Counselor appointments', 'Passes & attendance', 'Tech & accounts',
                  'Clubs & activities', 'Getting around', 'Other'] },
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'text', label: 'Details', type: 'textarea', required: true },
      { key: 'source', label: 'Where this comes from', type: 'text',
        hint: 'e.g. the student handbook, the counseling office page, or "from experience".' },
    ],
  },

  // The SAT page (sat/, migration 019). Not tied to a class. Like everything else, it links to
  // College Board's material and never copies it: no real test questions, no answer keys.
  sat: {
    label: 'SAT post',
    blurb: 'A tip, how you studied, your own notes or a useful link for the SAT.',
    scope: 'school',
    groups: [['What it is', ['type', 'section']], ['Your post', ['title', 'text', 'pdf', 'url', 'score']]],
    fields: [
      { key: 'type', label: 'What is it?', type: 'select', required: true, options: SAT_TYPES },
      { key: 'section', label: 'Which part of the SAT?', type: 'select', required: true, options: SAT_SECTIONS },
      { key: 'title', label: 'Title', type: 'text', required: true, max: 90,
        hint: 'e.g. "Do the Bluebook practice tests under real timing".' },
      { key: 'text', label: 'Details', type: 'textarea', required: true, max: 3000,
        hint: 'What to do and why it helped. Never paste real SAT questions or answers: link to them instead.' },
      { key: 'pdf', label: 'Your notes (PDF)', type: 'pdf', required: true, when: ['type', SAT_NOTES],
        hint: 'Notes you made yourself. Up to 5 MB. No copied College Board or prep-book pages.' },
      { key: 'url', label: 'Link', type: 'url', required: true, when: ['type', SAT_LINK] },
      { key: 'score', label: 'Your score, if you want to share it', type: 'text', max: 40, when: ['type', SAT_PLAN],
        hint: 'Optional, e.g. "1280 → 1430". It gives your plan context. Leave it blank if you’d rather not.' },
    ],
  },

  club: {
    label: 'Club',
    blurb: 'When and where a club meets, what it does, and how to join.',
    scope: 'activity',
    groups: [['The club', ['name', 'what']], ['When and where', ['meets', 'room', 'advisor']], ['Joining', ['join', 'link']], ['About this', ['school_year']]],
    fields: [
      { key: 'name', label: 'Club name', type: 'text', required: true, suggest: 'clubs',
        hint: 'Pick it from the list if it’s there, so your info lands on the right club.' },
      { key: 'what', label: 'What the club does', type: 'textarea', required: true },
      { key: 'meets', label: 'When it meets', type: 'text', hint: 'e.g. "Tuesdays at lunch" or "Every other Friday after school".' },
      { key: 'room', label: 'Room', type: 'text', hint: 'As it appears on the campus map, e.g. B204. This puts the club on the map.' },
      { key: 'advisor', label: 'Advisor', type: 'text' },
      { key: 'join', label: 'How to join', type: 'textarea', hint: 'Sign-up form, Club Rush, just show up…' },
      { key: 'link', label: 'Club link', type: 'url', hint: 'Its official page, Google Classroom, or public account. Optional.' },
      { key: 'school_year', label: 'School year this is about', type: 'select', required: true, options: YEARS },
    ],
  },

  sport: {
    label: 'Sports team',
    blurb: 'Tryouts, practice, and what being on the team is like.',
    scope: 'activity',
    groups: [['The team', ['name']], ['Joining', ['tryouts', 'practice']], ['What it’s like', ['experience', 'tips']], ['About this', ['school_year']]],
    fields: [
      { key: 'name', label: 'Team', type: 'text', required: true, suggest: 'sports',
        hint: 'Pick it from the list if it’s there, e.g. "Girls Volleyball".' },
      { key: 'tryouts', label: 'Tryouts', type: 'textarea', hint: 'When, what they test, whether there are cuts.' },
      { key: 'practice', label: 'Practice schedule', type: 'textarea', hint: 'e.g. "Mon–Fri 3:30–5:30, games Tue/Thu".' },
      { key: 'experience', label: 'What it’s like', type: 'textarea', required: true,
        hint: 'Time commitment, vibe, whether beginners can join. About the team, not individual people.' },
      { key: 'tips', label: 'Tips for new players', type: 'textarea' },
      { key: 'school_year', label: 'School year this is about', type: 'select', required: true, options: YEARS },
    ],
  },
};

// Kinds that belong to no class: they live on their own pages
export const ACTIVITY_KINDS = ['club', 'sport'];

export const optionsOf = (f) => (typeof f.options === 'function' ? f.options() : f.options);

// A section is stale once it is more than about a semester old, or when it
// describes an earlier school year than the current one.
export function staleness(sub) {
  const age = (Date.now() - new Date(sub.reviewed_at || sub.created_at)) / 864e5;
  const yr = sub.payload?.school_year;
  if (yr && yr < schoolYear(0)) return `This describes ${yr}. It may have changed.`;
  if (age > 150) return 'Last checked over a semester ago. It may be outdated.';
  return null;
}
