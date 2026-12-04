// The daily summary on your phone or computer (Ethan, 2026-12-04: "a notification function that they can
// agree to or not… notify them on their computer or phone"; he chose one daily summary over instant pushes).
// Settings → Notifications. Migration 025 (push_subscriptions, notify_prefs); sent by the daily-digest Edge
// Function (supabase/functions/daily-digest), once a day at the hour you pick, only when something's new.
//
//   - Off until you turn it on, per device; the browser asks permission first.
//   - iPhone/iPad: Safari only allows it for a site added to the Home Screen (iOS 16.4+), so we say how.
//   - The public VAPID key is in config.js; empty means the site's sender isn't set up yet.
import { $, esc, root, toast } from './ui.js';
import { VAPID_PUBLIC_KEY } from './config.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const apple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const key = (b64) => { const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
const worker = () => navigator.serviceWorker.register(`${root}sw.js`, { scope: root });
const thisDevice = async () => (await navigator.serviceWorker?.getRegistration(root))?.pushManager?.getSubscription() ?? null;
const HOURS = [[7, 'Morning, 7 am'], [16, 'After school, 4 pm'], [19, 'Evening, 7 pm']];

export async function mountNotifySettings(el, s) {
  if (!el) return;
  const row = (title, hint, control) => `<div class="set-row"><div class="set-l"><b>${title}</b>${hint ? `<small>${hint}</small>` : ''}</div><div class="set-c">${control}</div></div>`;
  const tgl = (id, label, on, off = false) => `<span class="tgl"><input type="checkbox" id="${id}" aria-label="${esc(label)}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span aria-hidden="true"></span></span>`;
  const demo = s.mode === 'demo';

  const draw = async () => {
    const u = s.user();
    if (!u) {
      el.innerHTML = row('Daily summary', 'One notification a day with what’s new for you: replies, your posts, your classes. Sign in to turn it on.',
        '<button type="button" class="btn ghost small" id="nt-signin">Sign in</button>');
      $('#nt-signin', el).onclick = () => s.signIn();
      return;
    }
    const prefs = (await s.notifyPrefs().catch(() => null)) || {};
    const sub = supported() ? await thisDevice().catch(() => null) : null;
    const on = !!(prefs.digest && sub);
    const why = !supported()
      ? (apple() && !installed() ? 'On iPhone or iPad, first add Wilkipedia to your Home Screen: tap Share, then “Add to Home Screen”. Open it from there and come back here.'
        : 'This browser can’t show notifications from websites.')
      : !VAPID_PUBLIC_KEY && !demo ? 'Coming soon: the site’s summary sender is being set up.'
      : Notification.permission === 'denied' ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.'
      : '';
    el.innerHTML = [
      row('Daily summary on this device', why || (on ? 'On. At most one a day, and only when something’s new.' : 'One notification a day with what’s new for you. Off until you turn it on.'),
        tgl('nt-on', 'Daily summary on this device', on, !!why)),
      on ? row('When', 'Pacific time. A day with nothing new sends nothing.', `<div class="seg" id="nt-hour" role="radiogroup" aria-label="When">${HOURS.map(([h, l]) =>
        `<button type="button" role="radio" aria-checked="${(prefs.hour ?? 16) === h}" data-v="${h}">${l}</button>`).join('')}</div>`) : '',
      on ? row('Replies and your posts', 'Unread notifications: replies to you, your posts approved or sent back, edits.', tgl('nt-mine', 'Replies and your posts', prefs.mine !== false)) : '',
      on ? row('New for your classes', `New study guides, tips and teacher versions for the classes in <a href="${root}my/">My classes</a>.`, tgl('nt-classes', 'New for your classes', prefs.classes !== false)) : '',
      on ? row('Announcements', 'School and site announcements.', tgl('nt-news', 'Announcements', prefs.news !== false)) : '',
      on ? row('Try it', 'Sends a summary to your devices now.', '<button type="button" class="btn ghost small" id="nt-test">Send a test</button>') : '',
    ].join('');

    $('#nt-on', el)?.addEventListener('change', async (e) => {
      e.target.disabled = true;
      try { e.target.checked ? await turnOn(prefs) : await turnOff(); }
      catch (err) { toast.bad(err.message || 'That didn’t work. Try again.'); }
      draw();
    });
    $('#nt-hour', el)?.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      await s.setNotifyPrefs({ hour: Number(b.dataset.v) }).then(() => toast('Saved.', 'good', { id: 'set-saved' }), (err) => toast.bad(err.message));
      draw();
    });
    for (const k of ['mine', 'classes', 'news']) {
      $(`#nt-${k}`, el)?.addEventListener('change', (e) => s.setNotifyPrefs({ [k]: e.target.checked })
        .then(() => toast('Saved.', 'good', { id: 'set-saved' }), (err) => toast.bad(err.message)));
    }
    $('#nt-test', el)?.addEventListener('click', async () => {
      try { const r = await s.testDigest(); toast.good(r?.sent ? 'Sent. It should appear in a few seconds.' : 'Nothing was sent: no device found.'); }
      catch (err) { toast.bad(err.message); }
    });
  };

  const turnOn = async (prefs) => {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications weren’t allowed, so the summary stays off.');
    const reg = await worker();
    await navigator.serviceWorker.ready;
    const sub = demo && !VAPID_PUBLIC_KEY
      ? { endpoint: `https://demo.invalid/${crypto.randomUUID()}`, keys: { p256dh: 'demo', auth: 'demo' } }   // demo: no push server
      : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC_KEY) });
    await s.addPushDevice(sub);
    await s.setNotifyPrefs({ digest: true, hour: prefs.hour ?? 16 });
    toast.good('Daily summary on. You’ll get one a day, only when something’s new.');
  };
  const turnOff = async () => {
    const sub = await thisDevice();
    if (sub) { await s.removePushDevice(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    if (!(await s.pushDevices().catch(() => [])).length) await s.setNotifyPrefs({ digest: false });
    toast.good('Daily summary off on this device.');
  };

  s.onAuth(draw);
  await draw();
}
