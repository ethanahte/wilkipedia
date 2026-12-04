// Supabase connection. Both values are PUBLIC by design: they ship to every
// visitor's browser, and the database's row-level security (supabase/schema.sql)
// is what actually protects data.
//
// NEVER put the service_role / secret key or the database password here.
//
// Leave both empty to run in DEMO MODE: everything works, but claims,
// submissions and comments are saved only in your own browser.
export const SUPABASE_URL = 'https://lhkfwzmybqqxjtuubzvb.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_I9fukEJb8kqP9wjIGyrU_Q_rnM5d48V';

// Web Push (the daily summary, migration 025). PUBLIC by design, like the keys above: browsers use it to
// check that a notification really comes from us. Make the pair with `python3 tools/vapid_keys.py`; the
// PRIVATE half goes only into Supabase (Edge Functions → Secrets), never here. Empty: Settings says the
// summary isn't switched on yet.
export const VAPID_PUBLIC_KEY = 'BEZFBvrIYoTV719VoypBJV2IP0w9uWzAs4RNDJWo5mZPglqUjpVw519AGsYV-dR0xay5Y9H9eC81a8tKcGnwI8g';
