-- Migration 026: signed-out visitors (anon) get no access at all to the private tables from 025.
-- Run once in Supabase → SQL Editor. Nothing is dropped and no data changes.
--
-- Supabase grants anon every new table in public by default. Row-level security already returned no rows
-- to visitors (every policy needs auth.uid()), so nothing was exposed; this makes it a plain "not allowed",
-- like the leaderboard since migration 018.

begin;
revoke all on public.my_classes, public.push_subscriptions, public.notify_prefs from anon;
commit;
