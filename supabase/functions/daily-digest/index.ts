// daily-digest: the daily summary notification (migration 025; Settings → Notifications, notify.js).
// Ethan chose one daily summary over instant notifications (2026-12-04).
//
// Two ways in:
//   - The hourly cron job (docs/notifications-setup.md) POSTs with the header x-cron-secret. Everyone whose
//     chosen hour (Pacific) it is, and who wasn't sent one in the last 20 hours, gets a summary of what's new
//     since their last one: unread notifications, new posts for the classes in their schedule, announcements.
//     Nothing new → nothing is sent.
//   - A signed-in member POSTs {test: true} (Settings → "Send a test"): a summary goes to their own devices now.
//
// Secrets (Supabase → Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (from
// tools/vapid_keys.py), CRON_SECRET (any long random string, also put in the cron job). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. Never log or return a subscription's keys.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

const SITE = Deno.env.get('SITE_URL') ?? 'https://wilcoxwiki.org/';
// The admin key: the legacy service_role key, or the new secret key (this project uses the new
// sb_publishable/sb_secret keys; Supabase provides them to functions as JSON in SUPABASE_SECRET_KEYS)
const adminKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || (() => {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); return k.default ?? Object.values(k)[0]; } catch { return undefined; }
})();
// "Verify JWT" is OFF for this function (the new keys aren't JWTs, so the cron job couldn't pass it). It checks
// its callers itself: the cron job by x-cron-secret, "Send a test" by the member's own sign-in token.

// Set up on the first request, so a missing or mistyped secret answers with a plain reason (never the secret's
// value) instead of crashing the whole function. Stray spaces or line breaks from pasting are trimmed.
let db: ReturnType<typeof createClient>;
let ready = false, setupError: string | null = null;
function setup() {
  if (ready) return setupError;
  ready = true;
  if (!adminKey) return (setupError = 'The admin key is missing (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEYS).');
  db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey as string);
  const pub = (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim(), priv = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim();
  if (!pub || !priv) return (setupError = `Missing secret: ${!pub ? 'VAPID_PUBLIC_KEY' : 'VAPID_PRIVATE_KEY'}.`);
  try { webpush.setVapidDetails(SITE, pub, priv); } catch (e) { return (setupError = `The VAPID keys were rejected: ${(e as Error).message}`); }
  if (!Deno.env.get('CRON_SECRET')) return (setupError = 'Missing secret: CRON_SECRET.');
  return null;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const pacificHour = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const schoolYear = () => { const d = new Date(); const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}–${String((y + 1) % 100).padStart(2, '0')}`; };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let names: Record<string, string> | null = null;   // class slug → everyday name, from the site's own data
async function classNames() {
  if (names) return names;
  try {
    const d = await (await fetch(new URL('data/courses.json', SITE))).json();
    names = Object.fromEntries(d.courses.map((c: { slug: string; name: string; call?: string }) => [c.slug, c.call || c.name]));
  } catch { names = {}; }
  return names!;
}

type Prefs = { user_id: string; mine: boolean; classes: boolean; news: boolean; last_sent: string | null };

// What's new for one person since `since`: {title, body, url} or null
async function summary(p: Prefs, since: string) {
  const parts: string[] = [];
  let url = '';                                     // where a tap goes: your Dashboard, else My classes
  if (p.mine) {
    const { count } = await db.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', p.user_id).eq('read', false).gt('created_at', since);
    if (count) { parts.push(plural(count, 'update') + ' for you'); url = 'dashboard/'; }
  }
  if (p.classes) {
    const { data: mine } = await db.from('my_classes').select('course_slug').eq('user_id', p.user_id).eq('school_year', schoolYear());
    const slugs = [...new Set((mine ?? []).map((r) => r.course_slug).filter((x) => x !== 'none'))];   // 'none' = a No class period
    if (slugs.length) {
      const { data: subs } = await db.from('submissions').select('course_slug').eq('status', 'approved')
        .in('course_slug', slugs).in('kind', ['resource', 'tip', 'teacher_section', 'course_overview']).gt('reviewed_at', since);
      const per: Record<string, number> = {};
      for (const s of subs ?? []) per[s.course_slug] = (per[s.course_slug] ?? 0) + 1;
      const n = Object.values(per).reduce((a, b) => a + b, 0);
      if (n) {
        const nm = await classNames();
        const which = Object.keys(per).map((k) => nm[k] ?? k);
        parts.push(`${plural(n, 'new post')} for ${which.slice(0, 2).join(' and ')}${which.length > 2 ? ` and ${which.length - 2} more` : ''}`);
        url ||= 'my/';
      }
    }
  }
  if (p.news) {
    const { count } = await db.from('announcements').select('id', { count: 'exact', head: true }).eq('active', true).gt('created_at', since);
    if (count) parts.push(plural(count, 'announcement'));
  }
  if (!parts.length) return null;
  return { title: 'Wilkipedia today', body: `${parts.join(' · ')}.`, url };
}

async function sendTo(userId: string, msg: { title: string; body: string; url: string }) {
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 6 * 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);   // the device unsubscribed
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' } });
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const broken = setup();
  if (broken) return new Response(JSON.stringify({ error: broken }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  const body = await req.json().catch(() => ({}));

  // "Send a test" from Settings: the caller's own devices, right now
  if (body.test) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return json({ error: 'Sign in first.' }, 401);
    const { data: p } = await db.from('notify_prefs').select('*').eq('user_id', user.id).maybeSingle();
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const msg = (p && await summary(p as Prefs, since)) ?? { title: 'Wilkipedia today', body: 'This is a test. Your daily summary will look like this.', url: '' };
    return new Response(JSON.stringify({ sent: await sendTo(user.id, msg) }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  }

  // the hourly cron job
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return json({ error: 'Not allowed.' }, 403);
  const hour = pacificHour(), cutoff = new Date(Date.now() - 20 * 3600e3).toISOString();
  const { data: due } = await db.from('notify_prefs').select('*').eq('digest', true).eq('hour', hour)
    .or(`last_sent.is.null,last_sent.lt.${cutoff}`);
  let people = 0, sent = 0;
  for (const p of (due ?? []) as Prefs[]) {
    const since = p.last_sent ?? new Date(Date.now() - 864e5).toISOString();
    const msg = await summary(p, since);
    if (!msg) continue;
    const n = await sendTo(p.user_id, msg);
    if (n) { people++; sent += n; }
    await db.from('notify_prefs').update({ last_sent: new Date().toISOString() }).eq('user_id', p.user_id);
  }
  return json({ hour, due: due?.length ?? 0, people, sent });
});
