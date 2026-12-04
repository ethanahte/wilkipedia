# Turning on schedules and the daily summary

Schedules (My classes) need step 1 only. The daily summary needs all of them. About 15 minutes.
Nothing here deletes anything.

## 1. Back up, then run migration 025

```bash
python3 tools/backup.py
```

Then in Supabase → **SQL Editor**, paste all of `supabase/migrations/025_my_classes_and_digest.sql` and run it.
It adds three private tables: `my_classes`, `push_subscriptions`, `notify_prefs`.

My classes works as soon as this is done.

## 2. Make the push keys

```bash
python3 tools/vapid_keys.py
```

It prints a PUBLIC and a PRIVATE key and saves nothing.

- Put the **public** key in `assets/js/config.js` as `VAPID_PUBLIC_KEY = '…'` (it's meant to be public), then
  `python3 tools/build.py` and push.
- The **private** key goes only into Supabase in step 3. Not in the repo, not in a chat.

## 3. Add the secrets

Supabase → **Edge Functions → Secrets** (Manage secrets), add:

| Name | Value |
|---|---|
| `VAPID_PUBLIC_KEY` | the public key from step 2 |
| `VAPID_PRIVATE_KEY` | the private key from step 2 |
| `CRON_SECRET` | any long random string, e.g. from `openssl rand -hex 24` |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are already there.

## 4. Deploy the sender

Easiest: Supabase → **Edge Functions → Deploy a new function → Via Editor**. Delete the sample code, paste all of
`supabase/functions/daily-digest/index.ts`, set the function name (bottom) to exactly `daily-digest`, and deploy.
Then open the function's **Details** and turn **Verify JWT / Enforce JWT verification OFF**: this project uses the
new `sb_publishable` keys, which aren't JWTs, so the cron job couldn't pass that check. The function checks its
callers itself (the cron job by `x-cron-secret`, "Send a test" by the member's sign-in token).

(Or with the Supabase CLI: `supabase functions deploy daily-digest`.)

Test it: on the site, Settings → Notifications → turn on "Daily summary on this device" → **Send a test**.
A notification should appear within a few seconds.

## 5. Run it every hour

Supabase → **Database → Extensions**: turn on `pg_cron` and `pg_net`. Then in the SQL Editor, put your CRON_SECRET in the
`<…>` and run:

```sql
select cron.schedule('wilkipedia-daily-digest', '5 * * * *', $$
  select net.http_post(
    url := 'https://lhkfwzmybqqxjtuubzvb.supabase.co/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<your CRON_SECRET>'),
    body := '{}'::jsonb);
$$);
```

It runs at five past every hour. Each person gets their summary at the hour they picked (Pacific time), at most
once a day, and only when something's new.

To stop it: `select cron.unschedule('wilkipedia-daily-digest');`

## Notes

- **iPhone/iPad**: notifications work only after the student adds Wilkipedia to their Home Screen (Share → Add
  to Home Screen) and opens it from there. Settings explains this on iPhones.
- Free plan: an hourly job is about 720 runs a month, far under the Edge Function limit.
- A device that turns notifications off is removed automatically the next time a summary is sent.
