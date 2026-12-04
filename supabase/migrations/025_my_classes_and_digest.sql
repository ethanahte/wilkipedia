-- Migration 025: your own class schedule, and the daily summary on your phone or computer
-- (Ethan, 2026-12-04: "for the students that have SCUSD accounts, they can add their own schedule…
-- a notification function that they can agree to or not").
-- Run once in Supabase → SQL Editor, after a backup (python3 tools/backup.py).
-- Adds three tables, their policies and one trigger. Nothing is dropped or changed.
--
-- my_classes: what you take each period, one school year (and, for semester classes, one term) at a
--   time. PRIVATE: only you can read it, never the review team or other students, so there is no
--   "who else is in my class". Saving needs a school (@scusd.net) account.
-- push_subscriptions: the devices where you turned the daily summary on (the browser's own push
--   address and keys). Only you see yours; the daily-digest Edge Function reads them with the service key.
-- notify_prefs: whether you get the daily summary, at what hour, and what goes in it.

begin;

create table public.my_classes (
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  school_year text not null check (school_year ~ '^[0-9]{4}–[0-9]{2}$'),
  term        text not null default 'year' check (term in ('year', 'fall', 'spring')),
  period      smallint not null check (period between 0 and 8),
  course_slug text not null check (char_length(course_slug) between 1 and 80),
  teacher     text check (teacher is null or char_length(teacher) <= 80),
  room        text check (room is null or char_length(room) <= 12),
  updated_at  timestamptz not null default now(),
  primary key (user_id, school_year, term, period)
);
alter table public.my_classes enable row level security;
create policy "read your own schedule" on public.my_classes for select using (user_id = auth.uid());
create policy "add to your own schedule" on public.my_classes for insert with check (
  user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.school_verified));
create policy "change your own schedule" on public.my_classes for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "remove from your own schedule" on public.my_classes for delete using (user_id = auth.uid());
create trigger require_terms before insert on public.my_classes for each row execute function public.require_terms();

create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://'),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "read your own devices" on public.push_subscriptions for select using (user_id = auth.uid());
create policy "add your own device" on public.push_subscriptions for insert with check (user_id = auth.uid());
create policy "remove your own device" on public.push_subscriptions for delete using (user_id = auth.uid());

create table public.notify_prefs (
  user_id    uuid primary key default auth.uid() references public.profiles on delete cascade,
  digest     boolean not null default false,          -- the daily summary, off until you turn it on
  hour       smallint not null default 16 check (hour between 6 and 21),   -- Pacific time
  mine       boolean not null default true,           -- replies, your posts, edits (your unread notifications)
  classes    boolean not null default true,           -- new guides, tips and teacher versions for your classes
  news       boolean not null default true,           -- announcements
  last_sent  timestamptz,                             -- set by the daily-digest function
  updated_at timestamptz not null default now()
);
alter table public.notify_prefs enable row level security;
create policy "read your own notification choices" on public.notify_prefs for select using (user_id = auth.uid());
create policy "make your notification choices" on public.notify_prefs for insert with check (user_id = auth.uid());
create policy "change your notification choices" on public.notify_prefs for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- signed-in members only; visitors (anon) get nothing from these tables
grant select, insert, update, delete on public.my_classes to authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, insert, update on public.notify_prefs to authenticated;

commit;
