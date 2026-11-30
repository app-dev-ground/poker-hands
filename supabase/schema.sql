-- Poker Hand Keeper: cloud storage for accounts.
-- Run once in Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- One table holds every saved item. Each row is one hand, one session, one player
-- note, or the account's settings, stored as JSON exactly as the app keeps it on the device.
-- Deleted items stay as small "deleted" rows so other devices learn about the delete.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('hand', 'session', 'player', 'settings')),
  id         text        not null check (length(id) <= 64),
  data       jsonb       check (data is null or pg_column_size(data) < 256000),
  deleted    boolean     not null default false,
  mtime      bigint      not null default 0,   -- when the device made the change (ms)
  updated_at timestamptz not null default clock_timestamp(),  -- when the server stored it
  primary key (user_id, kind, id)
);

-- Allow every kind the app saves (also updates a table made by an earlier version of this file).
alter table public.records drop constraint if exists records_kind_check;
alter table public.records add constraint records_kind_check check (kind in ('hand', 'session', 'player', 'settings'));

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- Row-level security: each account can only see and change its own rows.
alter table public.records enable row level security;

drop policy if exists "records: read own"   on public.records;
drop policy if exists "records: insert own" on public.records;
drop policy if exists "records: update own" on public.records;

create policy "records: read own"   on public.records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "records: insert own" on public.records for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "records: update own" on public.records for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Stamp the server time on every write, and ignore a write that is older than
-- what is already stored (a phone that was offline sending a stale edit).
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.mtime < old.mtime then
    return null;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();
