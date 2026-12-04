-- HSCC Multi-Event Conference Portal ("website-inside-a-website")
-- Additive columns on public.events + event-scoped speakers, session groups, and schedule sessions.
-- Zero anon exposure (public micro-sites read strictly server-side via service_role after checking
-- landing_enabled & landing_status='published' or signed HMAC preview tokens).
-- Idempotent and safe to re-run on existing installations. Does not modify existing registrations.

-- 1. Additive portal columns on public.events
alter table public.events
  add column if not exists portal_mode text not null default 'hscc',
  add column if not exists hscc_config jsonb not null default '{}'::jsonb,
  add column if not exists hscc_published_config jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'events_portal_mode_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_portal_mode_check
      check (portal_mode in ('hscc', 'builder'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_hscc_config_object_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_hscc_config_object_check
      check (jsonb_typeof(hscc_config) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_hscc_published_config_object_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_hscc_published_config_object_check
      check (hscc_published_config is null or jsonb_typeof(hscc_published_config) = 'object');
  end if;
end $$;

-- 2. Event-scoped Speakers
create table if not exists public.event_speakers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  slug text not null,
  name text not null,
  title text not null default '',
  hospital text not null default '',
  avatar_url text not null default '',
  bio text not null default '',
  show_on_landing boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_speakers_name_nonempty check (char_length(trim(name)) > 0),
  constraint event_speakers_slug_format check (
    slug = lower(slug)
    and char_length(slug) between 1 and 120
    and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  constraint uq_event_speakers_event_slug unique (event_id, slug)
);

-- Explicit FK + query indexes
create index if not exists idx_event_speakers_event_order
  on public.event_speakers (event_id, sort_order, name);

create index if not exists idx_event_speakers_event_landing
  on public.event_speakers (event_id, sort_order)
  where show_on_landing = true;

-- 3. Event-scoped Session Groups ("Phiên")
create table if not exists public.event_session_groups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  session_date date not null,
  hall_name text not null,
  time text not null default '',
  chair_ids jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_session_groups_name_nonempty check (char_length(trim(name)) > 0),
  constraint event_session_groups_hall_nonempty check (char_length(trim(hall_name)) > 0),
  constraint event_session_groups_chairs_array check (jsonb_typeof(chair_ids) = 'array')
);

create index if not exists idx_event_session_groups_event_date
  on public.event_session_groups (event_id, session_date, sort_order);

-- 4. Event-scoped Schedule Sessions ("Lịch trình & Chương trình tổng thể")
create table if not exists public.event_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  time text not null default '',
  session_date date not null,
  hall_name text not null,
  speaker_id uuid references public.event_speakers(id) on delete restrict,
  group_id uuid references public.event_session_groups(id) on delete set null,
  poster_session smallint,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_sessions_title_nonempty check (char_length(trim(title)) > 0),
  constraint event_sessions_hall_nonempty check (char_length(trim(hall_name)) > 0),
  constraint event_sessions_poster_check check (poster_session is null or poster_session in (1, 2))
);

create index if not exists idx_event_sessions_event_date_hall
  on public.event_sessions (event_id, session_date, hall_name, sort_order);

create index if not exists idx_event_sessions_speaker_id
  on public.event_sessions (speaker_id)
  where speaker_id is not null;

create index if not exists idx_event_sessions_group_id
  on public.event_sessions (group_id)
  where group_id is not null;

-- 5. Strict RLS & zero anon exposure (public micro-sites use service_role allowlisted reads)
alter table public.event_speakers enable row level security;
alter table public.event_session_groups enable row level security;
alter table public.event_sessions enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.event_speakers from anon;
    revoke all on public.event_session_groups from anon;
    revoke all on public.event_sessions from anon;
  end if;
end $$;

-- event_speakers policies (wrapped in SELECT for initPlan caching)
drop policy if exists "admin members read event speakers" on public.event_speakers;
create policy "admin members read event speakers" on public.event_speakers
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event speakers" on public.event_speakers;
create policy "admins write event speakers" on public.event_speakers
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- event_session_groups policies
drop policy if exists "admin members read event session groups" on public.event_session_groups;
create policy "admin members read event session groups" on public.event_session_groups
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event session groups" on public.event_session_groups;
create policy "admins write event session groups" on public.event_session_groups
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- event_sessions policies
drop policy if exists "admin members read event sessions" on public.event_sessions;
create policy "admin members read event sessions" on public.event_sessions
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event sessions" on public.event_sessions;
create policy "admins write event sessions" on public.event_sessions
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

notify pgrst, 'reload schema';
