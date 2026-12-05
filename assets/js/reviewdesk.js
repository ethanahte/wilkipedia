// The review desk, as sections of the Dashboard (dashboard.js calls deskTab): posts waiting
// for review, published work, held comments, reports, feedback and announcements. (Bounties
// are posted and edited on the Bounty board itself.)
// The database only answers these queries for reviewers (see is_reviewer() in schema.sql).

import { THREADS, popconfirm, courses, toast, placeOf, openEditor, linkPdfs, fileSize, openBountyEditor, $, $$, esc, byline, prose, safeUrl, ago, guard, courseUrl, fmtDate, paintAnnouncements, announceHref, ANNOUNCE_KINDS, scheduleBlock } from './ui.js';
import { KINDS } from './forms.js';

let s, data, bySlug = {}, tab = 'submissions', panelEl, redraw = () => {};
// Words that often mean "how to get credit without doing the work" (Community rule 2). Only a
// hint for the reviewer: it never blocks or rejects anything, and plenty of fine tips match.
const SHORTCUT = /\bfull (points|credit|marks)\b|\bwithout (doing|reading|studying|actually)\b|\b(don'?t|doesn'?t|never|not|aren'?t|isn'?t|rarely|barely)( really| fully| even| actually)? (check|checked|read|grade|graded|look at)\b|\bskip(ping)? (the )?(homework|reading|assignments?|work)\b|\bcheat|\bcopy (the |someone|answers|off)|\bget away with\b|\b(chatgpt|ai) (to )?(do|write)s?\b/i;
const shortcutFlag = (p) => (SHORTCUT.test(Object.values(p || {}).filter((v) => typeof v === 'string').join(' '))
  ? '<p class="upd-note shortcut-flag"><span class="tag st-changes">Check</span> This might be a way around the work (<a href="../rules/" target="_blank">rule 2</a>). Tips on doing the work well are fine; ways to skip it aren’t.</p>' : '');
const courseName = (slug) => bySlug[slug]?.name || THREADS[slug]?.[0] || slug || 'School-wide';

// Draw one desk section into `panel`. `again` redraws it (after an action).
export async function deskTab(panel, store, name, again) {
  s = store; tab = name; panelEl = panel; redraw = again;
  if (!data) { data = await courses(); bySlug = Object.fromEntries(data.courses.map((c) => [c.slug, c])); }
  panel.innerHTML = await guard(() => (tabs[name] || tabs.submissions)()) || '';
  linkPdfs(panel, s);
  wireAnnounceForm();
  $('#pub-q', panel)?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('.pub-row', panel).forEach((r) => (r.hidden = q && !r.dataset.hay.includes(q)));
  });
  panel.onclick = onClick;
}

// `before`: the live version an author's update would replace. Changed fields are
// marked, with what's live now underneath.
function payloadHtml(kind, p, before = null) {
  const same = (k) => JSON.stringify(p[k] ?? '') === JSON.stringify(before[k] ?? '');
  const plain = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(courseName).join(' · ') : v?.path ? v.name : Object.entries(v || {}).map(([k, x]) => `${k}: ${x}`).join(' · '));
  return KINDS[kind].fields.filter((f) => p[f.key] || (before && before[f.key])).map((f) => {
    const v = p[f.key];
    const body = !v ? '<span class="meta">(removed)</span>'
      : f.type === 'courses' ? (Array.isArray(v) ? v.map((x) => esc(courseName(x))).join(' · ') : esc(v))
      : f.type === 'pdf' ? `<a class="btn ghost small" data-pdf="${esc(v.path || '')}" href="#" aria-disabled="true" target="_blank" rel="noopener">📄 Open ${esc(v.name || 'PDF')}</a>
          <span class="meta">${fileSize(v.size)} · ${f.reviewOnly ? 'only the review team can open this; check the facts against it' : 'read it all the way through'}</span>`
      : f.type === 'periods' ? scheduleBlock([{ year: p.school_year, periods: v }])
      : f.type === 'url' ? (safeUrl(v) ? `<a href="${esc(safeUrl(v))}" target="_blank" rel="noopener">${esc(v)}</a>` : `<span class="bad">${esc(v)}</span>`)
      : f.type === 'textarea' ? prose(v) : esc(v);
    const changed = before && !same(f.key);
    return `<div class="kv${changed ? ' changed' : ''}"><div class="k">${esc(f.label)}${changed ? ' <span class="tag st-changes">changed</span>' : ''}</div>
      <div class="v">${body}${changed && before[f.key] ? `<div class="was">Live now: ${esc(plain(before[f.key]))}</div>` : ''}</div></div>`;
  }).join('');
}

let pubList = [], pendList = [];
const tabs = {
  async submissions() {
    const list = pendList = await s.pending();
    return list.length ? list.map((x) => `
      <article class="card review" data-id="${x.id}">
        <div class="r-head"><span class="tag">${esc(KINDS[x.kind].label)}</span>
          ${(([w, h]) => `<a href="${h}" target="_blank">${esc(w)}</a>`)(placeOf(x, Object.fromEntries(data.courses.map((c) => [c.slug, c.name]))))}
          ${x.teacher ? ` · ${esc(x.teacher)}` : ''}
          ${x.bounty_id ? ` · <span class="tag">${esc(x.bounty_id)}</span>` : ''}
          <span class="meta">by ${byline(x.author, x.verified)} · ${ago(x.created_at)}</span>
          <a class="r-talk" href="#thread/submission:${x.id}">Conversation</a></div>
        ${x.replaces ? (() => {
          const theirs = x.original && x.original.user_id !== x.user_id, self = x.user_id === s.user()?.id;
          return `<p class="upd-note"><span class="tag st-changes">${theirs ? 'Suggested edit' : 'Update to live work'}</span> ${x.original?.status === 'approved'
            ? `${theirs ? `${esc(x.author)} suggests a change to ${esc(x.original.author || 'a former student')}’s post. Approving replaces the live version and tells ${esc(x.original.author || 'the author')}` : 'The author wants to change something already on the site. Approving replaces the live version'}; it stays up until then.`
            : 'The live version it was meant to update has been unpublished, so approving publishes this on its own.'}</p>
            ${x.edit_note ? `<p class="upd-note">Their note: “${esc(x.edit_note)}”</p>` : ''}
            ${self ? `<p class="upd-note meta">${s.user()?.role === 'admin' ? 'You suggested this edit. As an admin you can approve it yourself.' : 'You suggested this edit, so another reviewer or an admin approves it.'}</p>` : ''}`; })() : ''}
        ${x.review_note ? `<p class="upd-note meta">Resubmitted. Last time a reviewer asked: “${esc(x.review_note)}”</p>` : ''}
        ${payloadHtml(x.kind, x.payload, x.original?.status === 'approved' ? x.original.payload : null)}
        ${shortcutFlag(x.payload)}<div class="checklist meta">Check: facts have a source · no real test questions or answer keys · no ways to skip the work · nothing personal about a teacher · links work${x.payload?.pdf ? ' · the whole PDF, including any names or emails in it' : ''}${x.payload?.syllabus_pdf ? ' · <b>the syllabus is public: no teacher email or phone number in it</b>' : ''}</div>
        <div class="r-actions">
          ${x.replaces && x.user_id === s.user()?.id && s.user()?.role !== 'admin' ? '' : '<button class="btn" data-act="approved">Approve</button>'}
          <button class="btn ghost" data-act="changes">Needs changes…</button>
          <button class="btn ghost" data-editpub>Edit…</button>
          <button class="btn ghost danger" data-act="rejected">Reject…</button>
        </div>
      </article>`).join('') : '<div class="empty">Nothing waiting. Nice.</div>';
  },
  async published() {
    const showOff = location.hash === '#published-off';
    const list = await s.byStatus(showOff ? 'rejected' : 'approved');
    pubList = list;
    const names = Object.fromEntries(data.courses.map((c) => [c.slug, c.name]));
    const summary = (x) => { const p = x.payload || {}; return p.title || p.summary || p.text || p.test_style || p.what || p.name || ''; };
    return `<div class="list-tools"><input id="pub-q" type="search" placeholder="Filter by class, teacher, author or text" aria-label="Filter">
        <div class="vtabs" role="group" aria-label="Show"><a class="vtab" href="#published" aria-pressed="${!showOff}">Live on the site${showOff ? '' : `<span class="c">${list.length}</span>`}</a>
        <a class="vtab" href="#published-off" aria-pressed="${showOff}">Unpublished / rejected${showOff ? `<span class="c">${list.length}</span>` : ''}</a></div></div>
      ${list.length ? list.map((x) => `
      <article class="card review pub-row" data-id="${x.id}" data-hay="${esc(`${placeOf(x, names)[0]} ${x.teacher || ''} ${x.author} ${JSON.stringify(x.payload)}`.toLowerCase())}">
        <div class="r-head"><span class="tag">${esc(KINDS[x.kind]?.label || x.kind)}</span>
          ${(([w, h]) => `<a href="${h}" target="_blank">${esc(w)}</a>`)(placeOf(x, names))}
          ${x.teacher ? ` · ${esc(x.teacher)}` : ''}
          <span class="meta">by ${byline(x.author, x.verified)} · ${ago(x.reviewed_at || x.created_at)}</span></div>
        <p class="pub-sum">${esc(summary(x).slice(0, 220))}${summary(x).length > 220 ? '…' : ''}</p>
        ${x.review_note ? `<p class="meta">Note: ${esc(x.review_note)}</p>` : ''}
        <div class="r-actions">${showOff
          ? '<button class="btn ghost small" data-act="approved">Republish</button>'
          : '<button class="btn ghost small" data-editpub>Edit…</button><button class="btn ghost danger small" data-act="rejected">Unpublish…</button>'}</div>
      </article>`).join('') : `<div class="empty">${showOff ? 'Nothing unpublished.' : 'Nothing published yet.'}</div>`}`;
  },
  async comments() {
    const list = await s.heldComments();
    return list.length ? list.map((c) => `
      <article class="card review" data-cid="${c.id}">
        <div class="r-head"><a href="${courseUrl(c.course_slug)}#comments" target="_blank">${esc(courseName(c.course_slug))}</a>
          <span class="tag ${c.status === 'hidden' ? 'warn' : ''}">${c.status === 'hidden' ? 'Reported' : c.verified ? 'New member' : 'Personal account'}</span>
          <span class="meta">by ${byline(c.author, c.verified)} · ${ago(c.created_at)}</span></div>
        ${c.prompt && c.prompt !== 'General' ? `<div class="meta">${esc(c.prompt)}</div>` : ''}
        ${prose(c.body)}
        <div class="r-actions">
          <button class="btn" data-cact="visible">Publish</button>
          <button class="btn ghost danger" data-cact="delete">Delete</button>
        </div>
      </article>`).join('') : '<div class="empty">No comments waiting.</div>';
  },
  async reports() {
    const list = await s.reports();
    return list.length ? list.map((r) => `
      <article class="card review" data-rid="${r.id}">
        <div class="r-head"><span class="tag ${r.kind === 'inappropriate' ? 'warn' : ''}">${esc(r.kind)}</span>
          ${r.course_slug ? `<a href="${courseUrl(r.course_slug)}" target="_blank">${esc(courseName(r.course_slug))}</a>` : ''}
          · <code>${esc(r.target)}</code>
          <span class="meta">by ${esc(r.author)} · ${ago(r.created_at)}</span></div>
        ${r.note ? prose(r.note) : '<p class="meta">No note.</p>'}
        <div class="r-actions">
          ${r.kind === 'outdated' && s.user()?.role === 'admin' ? `<button class="btn ghost" data-tobounty="${r.id}">Turn into a bounty</button>` : ''}
          <button class="btn" data-resolve="${r.id}">Mark resolved</button>
        </div>
      </article>`).join('') : '<div class="empty">No open reports.</div>';
  },
  // Three views (Ethan): New (just posted), Planned, and Finished (done, or closed as won't-do)
  async feedback() {
    const all = await s.feedbackList();
    const view = location.hash === '#feedback-planned' ? 'planned' : location.hash === '#feedback-done' ? 'done' : 'new';
    const inView = (f) => (view === 'done' ? f.status === 'done' || f.status === 'closed' : f.status === view);
    const n = (v) => all.filter((f) => (v === 'done' ? f.status === 'done' || f.status === 'closed' : f.status === v)).length;
    const list = all.filter(inView);
    const label = { idea: '💡 Idea', bug: '🐞 Bug', feature: '✨ Feature', other: '💬 Other' };
    const STATUS = { new: 'New', planned: 'Planned', done: 'Done', closed: 'Closed · won’t do' };
    // what each item can move to, from where it is
    const moves = { new: ['planned', 'done', 'closed'], planned: ['new', 'done', 'closed'], done: ['new', 'closed'], closed: ['new', 'done'] };
    const BTN = {
      new: ['Back to New', 'Put it back in New'], planned: ['Mark planned', 'We’re going to do this'], done: ['Mark done', 'It’s done (the sender is told)'],
      closed: ['Close (won’t do)', 'Not doing this one. The sender gets a notice that it was closed, so reply first to say why.'],
    };
    // a pipeline across the top: where feedback is, and how it moves (Ethan: not pill buttons)
    const step = (v, href, name, desc) => `<a class="fb-step" href="${href}"${view === v ? ' aria-current="page"' : ''}>
        <span class="n">${n(v)}${v === 'new' && n('new') ? '<i class="fb-live" aria-hidden="true"></i>' : ''}</span>
        <span class="l">${name}</span><span class="d">${desc}</span></a>`;
    const chips = `<nav class="fb-steps" aria-label="Feedback">${step('new', '#feedback', 'New', 'Just sent in, to look at')}
        <span class="fb-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        ${step('planned', '#feedback-planned', 'Planned', 'We’re going to do it')}
        <span class="fb-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        ${step('done', '#feedback-done', 'Finished', 'Done, or closed as won’t do')}</nav>`;
    const EMPTY = { new: 'No new feedback. Nice.', planned: 'Nothing planned yet. Mark feedback planned when you decide to do it.', done: 'Nothing finished yet.' };
    return chips + (list.length ? list.map((f) => `
      <article class="card review fb-${f.status}" data-fid="${f.id}">
        <div class="r-head"><span class="tag">${label[f.kind] || esc(f.kind)}</span>
          <span class="tag ${f.status === 'new' ? 'warn' : ''}">${STATUS[f.status] || esc(f.status)}</span>
          ${f.page ? `<code>${esc(f.page)}</code>` : ''}
          <span class="meta">${f.name ? `from ${esc(f.name)} · ` : ''}${ago(f.created_at)}</span></div>
        ${prose(f.message)}
        <div class="r-actions">${f.user_id
            ? `<a class="btn small" href="#thread/feedback:${f.id}">Reply…</a>`
            : '<span class="meta">Sent without signing in, so there’s no one to reply to.</span>'}
          ${(moves[f.status] || moves.new).map((x) => `<button class="btn ghost small" data-fstatus="${x}" title="${BTN[x][1]}">${BTN[x][0]}</button>`).join('')}
          <button class="btn ghost danger small" data-fdel>Delete</button></div>
      </article>`).join('') : `<div class="empty">${EMPTY[view]}</div>`);
  },
  async announcements() {
    // admins only (the Dashboard doesn't list it for reviewers: they see the live ones on every page)
    const list = await s.allAnnouncements();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const state = (a) => (!a.active ? 'Hidden' : a.ends_on && new Date(a.ends_on + 'T00:00') < today ? 'Ended' : 'Showing');
    return `<form class="ann-form card" id="ann-form">
        <h2>Post an announcement</h2>
        <p class="meta">It shows in a bar under the header on every page, for everyone. Keep it short and only post what you can source.</p>
        <div class="grid2">
          <div class="field"><label for="an-kind">About</label><select id="an-kind" name="kind"><option value="school">School news (Wilcox)</option><option value="site">Wilkipedia news</option></select></div>
          <div class="field"><label for="an-end">Stop showing after (optional)</label><input id="an-end" name="ends_on" type="date"></div>
        </div>
        <div class="field"><label for="an-msg">Message <span class="meta" id="an-count">0 / 280</span></label><textarea id="an-msg" name="message" rows="2" maxlength="280" required placeholder="e.g. AP exam registration closes Friday. See your counselor."></textarea></div>
        <div class="field"><label for="an-link">Link (optional)</label><input id="an-link" name="link" placeholder="https://… or a page on this site like /summer/"></div>
        <input type="hidden" name="id" value="">
        <div class="r-actions"><button class="btn" id="an-save">Post announcement</button><button type="button" class="btn ghost" id="an-cancel" hidden>Cancel editing</button></div>
      </form>
      <h2 class="label-h">All announcements</h2>
      <div class="ann-list">${list.map((a) => `<article class="card ${a.active ? '' : 'off'}" data-aid="${a.id}">
          <div class="ann-body"><div><span class="tag">${ANNOUNCE_KINDS[a.kind]}</span> <b>${state(a)}</b>
            <span class="meta">· posted ${fmtDate(a.created_at)}${a.ends_on ? ` · until ${fmtDate(a.ends_on + 'T00:00')}` : ''}</span></div>
            <p>${esc(a.message)}${a.link ? ` <span class="meta">→ ${esc(a.link)}</span>` : ''}</p></div>
          <div class="r-actions"><button class="btn ghost small" data-aedit>Edit</button>
            <button class="btn ghost small" data-atoggle>${a.active ? 'Hide' : 'Show'}</button>
            <button class="btn ghost danger small" data-adel>Delete</button></div>
        </article>`).join('') || '<div class="empty">No announcements yet.</div>'}</div>`;
  }
};

// Sending back, rejecting or unpublishing asks for a note the author will see: a box opens in the
// card where the buttons were (it used to be the browser's prompt() popup).
const NOTE_ASK = {
  changes: ['What should they fix?', 'Send it back'],
  rejected: ['Why isn’t it accepted?', 'Reject'],
  unpublish: ['Why is it coming down?', 'Unpublish'],
};
function askNote(btn, card) {
  const act = btn.dataset.act, key = act === 'rejected' && tab === 'published' ? 'unpublish' : act;
  const [q, ok] = NOTE_ASK[key];
  const bar = btn.closest('.r-actions');
  if (bar.nextElementSibling?.classList.contains('r-note')) return $('textarea', bar.nextElementSibling).focus();   // already open
  bar.hidden = true;
  bar.insertAdjacentHTML('afterend', `<form class="r-note"><label class="flabel" for="rn-${card.dataset.id}">${q} <span class="meta">The author sees this.</span></label>
    <textarea id="rn-${card.dataset.id}" rows="3" maxlength="1000" required></textarea>
    <div class="r-actions"><button class="btn${act === 'changes' ? '' : ' danger'}">${ok}</button><button type="button" class="btn ghost" data-notecancel>Cancel</button></div></form>`);
  const f = bar.nextElementSibling, box = $('textarea', f);
  box.focus();
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('[data-notecancel]', f).click(); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = box.value.trim();
    if (!note) return box.focus();
    if (await guard(() => s.review(Number(card.dataset.id), act, note), key === 'unpublish' ? 'Unpublished.' : act === 'changes' ? 'Sent back with your note.' : 'Rejected. They’ll see your note.')) redraw();
  });
}

let annList = [];
function wireAnnounceForm() {
  const f = $('#ann-form');
  if (!f) return;
  s.allAnnouncements().then((l) => { annList = l; }).catch(() => {});
  const count = () => { $('#an-count').textContent = `${f.message.value.length} / 280`; };
  f.message.addEventListener('input', count);
  $('#an-cancel').addEventListener('click', () => redraw());
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const link = f.link.value.trim();
    if (link && !link.startsWith('/') && !safeUrl(link)) return toast('The link must start with https:// or with / for a page on this site.', 'bad');
    const fields = { kind: f.kind.value, message: f.message.value.trim(), link: link || null, ends_on: f.ends_on.value || null };
    if (fields.message.length < 3) return toast('Write the announcement first.', 'bad');
    const ok = f.id.value
      ? await guard(() => s.updateAnnouncement(Number(f.id.value), fields), 'Announcement saved.')
      : await guard(() => s.postAnnouncement(fields), 'Announcement posted. It’s live now.');
    if (ok) { await redraw(); paintAnnouncements(s); }
  });
}

async function onClick(e) {
  const t = e.target.closest('button');
  if (!t) return;
  const ac = t.closest('[data-aid]');
  if (ac) {
    const aid = Number(ac.dataset.aid);
    const a = annList.find((x) => x.id === aid) || (await s.allAnnouncements()).find((x) => x.id === aid);
    if ('aedit' in t.dataset && a) {
      const f = $('#ann-form');
      f.kind.value = a.kind; f.message.value = a.message; f.link.value = a.link || ''; f.ends_on.value = a.ends_on || ''; f.id.value = a.id;
      f.message.dispatchEvent(new Event('input'));
      $('#an-save').textContent = 'Save changes'; $('#an-cancel').hidden = false;
      f.scrollIntoView({ behavior: 'smooth' }); f.message.focus();
      return;
    }
    if ('atoggle' in t.dataset && a) { await guard(() => s.updateAnnouncement(aid, { active: !a.active }), a.active ? 'Hidden from the site.' : 'Showing again.'); }
    if ('adel' in t.dataset) { if (!(await popconfirm(t, { title: 'Delete this announcement?', text: 'To take it down for now, Hide it instead.', key: 'announcement-delete' }))) return; await guard(() => s.deleteAnnouncement(aid), 'Deleted.'); }
    await redraw(); paintAnnouncements(s); return;
  }
  const card = t.closest('[data-id]');
  if ('editpub' in t.dataset && card) { openEditor(s, [...pubList, ...pendList].find((x) => String(x.id) === card.dataset.id), redraw); return; }
  if ('notecancel' in t.dataset) { const f = t.closest('.r-note'); f.previousElementSibling.hidden = false; f.remove(); return; }
  if (t.dataset.act && card) {
    if (t.dataset.act !== 'approved') return askNote(t, card);      // a note first, in the card
    if (await guard(() => s.review(Number(card.dataset.id), 'approved', null), tab === 'published' ? 'Republished.' : 'Published.')) return redraw();
    return;
  }
  const cc = t.closest('[data-cid]');
  if (t.dataset.cact && cc) {
    const id = Number(cc.dataset.cid);
    if (t.dataset.cact === 'delete' && !(await popconfirm(t, { title: 'Delete this comment?', text: 'It’s gone for good.', key: 'review-comment-delete' }))) return;
    await guard(() => (t.dataset.cact === 'delete' ? s.deleteComment(id) : s.moderateComment(id, 'visible')));
    return redraw();
  }
  const fc = t.closest('[data-fid]');
  if (fc && t.dataset.fstatus) { await guard(() => s.setFeedbackStatus(Number(fc.dataset.fid), t.dataset.fstatus),
    { new: 'Back in New.', planned: 'Moved to Planned.', done: 'Done. It’s in Finished, and the sender is told.', closed: 'Closed. It’s in Finished, and the sender is told.' }[t.dataset.fstatus]); return redraw(); }
  if (fc && 'fdel' in t.dataset) { if (!(await popconfirm(t, { title: 'Delete this feedback?', text: 'Marking it closed keeps it instead.', key: 'feedback-delete' }))) return; await guard(() => s.deleteFeedback(Number(fc.dataset.fid)), 'Deleted.'); return redraw(); }
  if (t.dataset.resolve) { await guard(() => s.resolveReport(Number(t.dataset.resolve)), 'Resolved.'); return redraw(); }
  if (t.dataset.tobounty) {
    const r = (await s.reports()).find((x) => String(x.id) === t.dataset.tobounty);
    // a new bounty, pre-filled from the report (id stays empty for the admin to pick)
    openBountyEditor(s, null, data.courses, redraw);
    const f = $('#bounty-form');
    f.track.value = 'Fix outdated'; f.size.value = 'S'; f.title.value = 'Update outdated info';
    if (r?.course_slug) f.course.value = data.courses.find((c) => c.slug === r.course_slug)?.name || '';
    if (r?.note) f.done_means.value = `Check and update: ${r.note}`;
    return;
  }
}
