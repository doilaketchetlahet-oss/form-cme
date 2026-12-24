-- Form CME standalone schema
-- Run this in a fresh Supabase SQL editor.

create extension if not exists pgcrypto;

-- Owner-scoped form container. Name kept as `quizzes` for compatibility with
-- the split app code, but the UI treats each row as a form/event container.
create table if not exists quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  owner_id text not null,
  accent_color text,
  logo_url text,
  brand_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_quizzes_owner on quizzes(owner_id);

create table if not exists admin_members (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  role text not null check (role in ('owner', 'admin', 'viewer')),
  active boolean not null default true,
  created_at timestamptz default now()
);

-- Explicit opt-in, including owners. Existing owner-only admin_members RLS
-- protects this column from self-grants by other roles. Safe to run again.
alter table public.admin_members
  add column if not exists prize_draw_enabled boolean not null default false;

notify pgrst, 'reload schema';

create index if not exists idx_admin_members_email_active
  on admin_members (lower(email), active);

create or replace function current_admin_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select am.role
  from admin_members am
  where am.active = true
    and lower(am.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

create or replace function is_admin_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_admin_role() is not null;
$$;

create or replace function can_manage_forms()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_admin_role() in ('owner', 'admin');
$$;

create table if not exists surveys (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid references quizzes(id) on delete cascade,
  form_type text not null default 'registration' check (form_type in ('registration', 'poster_scoring', 'feedback')),
  position numeric not null default 0,
  title text not null default 'Form đăng ký',
  is_anonymous boolean not null default true,
  thank_you_message text not null default 'Cảm ơn bạn đã đăng ký!',
  banner_url text,
  accent_color text default '#10b981',
  redirect_url text,
  redirect_delay int not null default 5,
  email_subject text,
  email_body text,
  checkin_pin text,
  checkin_theme jsonb,
  scoring_config jsonb,
  payment_config jsonb,
  vip_checkin_enabled boolean not null default false,
  is_closed boolean not null default false,
  close_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists survey_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid references surveys(id) on delete cascade,
  position int not null,
  type text not null check (
    type in (
      'rating',
      'nps',
      'choice',
      'text',
      'paragraph',
      'phone',
      'date',
      'province',
      'section',
      'image_banner',
      'file_upload',
      'signature',
      'face_checkin'
    )
  ),
  text text not null,
  options text[],
  required boolean not null default false,
  allow_multiple boolean not null default false,
  show_if jsonb,
  is_hall_selector boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid references surveys(id) on delete cascade,
  answers jsonb not null default '{}',
  submitted_at timestamptz default now(),
  checked_in boolean not null default false,
  checked_in_at timestamptz,
  hall text,
  email text,
  email_status text check (email_status in ('pending', 'sent', 'failed')),
  email_sent_at timestamptz,
  email_last_attempt_at timestamptz,
  email_error text,
  session_checkins jsonb,
  payment_status text not null default 'not_required'
    check (payment_status in ('not_required', 'pending', 'paid', 'cancelled', 'expired', 'failed')),
  payment_amount integer,
  payment_order_code bigint,
  payment_link_id text,
  payment_checkout_url text,
  payment_reference text,
  payment_payer_name text,
  payment_payer_bank text,
  payment_payer_account text,
  payment_transaction_datetime text,
  paid_at timestamptz,
  payment_raw jsonb,
  payment_error text
);

create unique index if not exists uq_survey_response_email
  on survey_responses (survey_id, lower(email))
  where email is not null;

create index if not exists idx_surveys_quiz on surveys(quiz_id, position);
create index if not exists idx_survey_questions_survey on survey_questions(survey_id, position);
create index if not exists idx_survey_responses_survey on survey_responses(survey_id, submitted_at desc);
create index if not exists idx_survey_responses_hall on survey_responses(survey_id, hall);
create unique index if not exists uq_survey_responses_payment_order_code
  on survey_responses(payment_order_code)
  where payment_order_code is not null;
create index if not exists idx_survey_responses_payment_status
  on survey_responses(survey_id, payment_status);

create table if not exists checkin_logs (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid references surveys(id) on delete cascade,
  response_id uuid references survey_responses(id) on delete cascade,
  action text not null check (action in ('checkin', 'undo_checkin', 'session_checkin', 'session_uncheckin')),
  method text not null check (method in ('qr', 'face', 'manual', 'bulk')),
  hall text,
  session_name text,
  created_at timestamptz default now()
);

create index if not exists idx_checkin_logs_survey_created
  on checkin_logs(survey_id, created_at desc);
create index if not exists idx_checkin_logs_response_created
  on checkin_logs(response_id, created_at desc);

create table if not exists face_registrations (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null references survey_responses(id) on delete cascade,
  survey_id uuid not null references surveys(id) on delete cascade,
  photo_url text not null,
  embedding float8[] not null,
  created_at timestamptz default now(),
  constraint uq_face_reg_response unique (response_id)
);

create index if not exists idx_face_reg_survey on face_registrations(survey_id);

-- Atomic helpers for per-session check-in from scanner/attendee screens.
create or replace function checkin_session(resp_id uuid, session_name text)
returns void
language sql
security definer
set search_path = public
as $$
  update survey_responses
  set session_checkins = coalesce(session_checkins, '{}'::jsonb)
    || jsonb_build_object(session_name, now())
  where id = resp_id;
$$;

create or replace function uncheckin_session(resp_id uuid, session_name text)
returns void
language sql
security definer
set search_path = public
as $$
  update survey_responses
  set session_checkins = coalesce(session_checkins, '{}'::jsonb) - session_name
  where id = resp_id;
$$;

-- Realtime
alter table survey_responses replica identity full;
do $$
begin
  alter publication supabase_realtime add table survey_responses;
exception when duplicate_object then
  null;
end $$;

-- Storage bucket for uploads/signatures/theme/face photos/email attachments.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'survey-uploads',
  'survey-uploads',
  true,
  10485760,
  array[
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = case
    when storage.buckets.allowed_mime_types is null then null
    else array(
      select distinct mime
      from unnest(storage.buckets.allowed_mime_types || excluded.allowed_mime_types) as accepted(mime)
      order by mime
    )
  end;

-- RLS
alter table quizzes enable row level security;
alter table admin_members enable row level security;
alter table surveys enable row level security;
alter table survey_questions enable row level security;
alter table survey_responses enable row level security;
alter table face_registrations enable row level security;
alter table checkin_logs enable row level security;

drop policy if exists "owners read quizzes" on quizzes;
drop policy if exists "admin members read quizzes" on quizzes;
create policy "admin members read quizzes" on quizzes
  for select to authenticated
  using (is_admin_member());

drop policy if exists "owners insert quizzes" on quizzes;
drop policy if exists "admins insert quizzes" on quizzes;
create policy "admins insert quizzes" on quizzes
  for insert to authenticated
  with check (can_manage_forms());

drop policy if exists "owners update quizzes" on quizzes;
drop policy if exists "admins update quizzes" on quizzes;
create policy "admins update quizzes" on quizzes
  for update to authenticated
  using (can_manage_forms())
  with check (can_manage_forms());

drop policy if exists "owners delete quizzes" on quizzes;
drop policy if exists "admins delete quizzes" on quizzes;
create policy "admins delete quizzes" on quizzes
  for delete to authenticated
  using (can_manage_forms());

drop policy if exists "admin members read own or owner" on admin_members;
create policy "admin members read own or owner" on admin_members
  for select to authenticated
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or current_admin_role() = 'owner'
  );

drop policy if exists "owners insert admin members" on admin_members;
create policy "owners insert admin members" on admin_members
  for insert to authenticated
  with check (current_admin_role() = 'owner');

drop policy if exists "owners update admin members" on admin_members;
create policy "owners update admin members" on admin_members
  for update to authenticated
  using (current_admin_role() = 'owner')
  with check (current_admin_role() = 'owner');

drop policy if exists "owners delete admin members" on admin_members;
create policy "owners delete admin members" on admin_members
  for delete to authenticated
  using (current_admin_role() = 'owner');

drop policy if exists "public read surveys" on surveys;
create policy "public read surveys" on surveys for select using (true);

drop policy if exists "owners write surveys" on surveys;
drop policy if exists "admins write surveys" on surveys;
create policy "admins write surveys" on surveys
  for all to authenticated
  using (can_manage_forms())
  with check (can_manage_forms());

drop policy if exists "public read survey_questions" on survey_questions;
create policy "public read survey_questions" on survey_questions for select using (true);

drop policy if exists "owners write survey_questions" on survey_questions;
drop policy if exists "admins write survey_questions" on survey_questions;
create policy "admins write survey_questions" on survey_questions
  for all to authenticated
  using (can_manage_forms())
  with check (can_manage_forms());

drop policy if exists "public insert survey_responses" on survey_responses;
create policy "public insert survey_responses" on survey_responses
  for insert with check (true);

drop policy if exists "public read survey_responses" on survey_responses;
create policy "public read survey_responses" on survey_responses
  for select using (true);

drop policy if exists "public update survey_responses" on survey_responses;
create policy "public update survey_responses" on survey_responses
  for update using (true) with check (true);

drop policy if exists "public delete survey_responses" on survey_responses;
create policy "public delete survey_responses" on survey_responses
  for delete using (true);

drop policy if exists "public insert checkin logs" on checkin_logs;
create policy "public insert checkin logs" on checkin_logs
  for insert with check (true);

drop policy if exists "public read checkin logs" on checkin_logs;
create policy "public read checkin logs" on checkin_logs
  for select using (true);

drop policy if exists "public insert face registrations" on face_registrations;
create policy "public insert face registrations" on face_registrations
  for insert with check (true);

drop policy if exists "public read face registrations" on face_registrations;
create policy "public read face registrations" on face_registrations
  for select using (true);

drop policy if exists "public upload survey files" on storage.objects;
create policy "public upload survey files" on storage.objects
  for insert with check (bucket_id = 'survey-uploads');

drop policy if exists "public read survey files" on storage.objects;
create policy "public read survey files" on storage.objects
  for select using (bucket_id = 'survey-uploads');

drop policy if exists "authenticated delete survey files" on storage.objects;
create policy "authenticated delete survey files" on storage.objects
  for delete to authenticated using (bucket_id = 'survey-uploads');

-- Reusable email templates (shared across the admin workspace)
create table if not exists email_templates (
  id uuid primary key default gen_random_uuid(),
  owner_email text,
  name text not null,
  subject text,
  body text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_email_templates_updated
  on email_templates (updated_at desc);

alter table email_templates enable row level security;

drop policy if exists "admin members read email templates" on email_templates;
create policy "admin members read email templates" on email_templates
  for select to authenticated
  using (is_admin_member());

drop policy if exists "admins write email templates" on email_templates;
create policy "admins write email templates" on email_templates
  for all to authenticated
  using (can_manage_forms())
  with check (can_manage_forms());

-- Events group multiple forms belonging to the same real-world event
-- and power auto-generated customizable Event Landing Pages.
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  owner_email text,
  name text not null,
  description text,
  event_date date,
  event_end_date date,
  venue_name text,
  form_ids jsonb not null default '[]'::jsonb,
  primary_survey_id uuid references surveys(id) on delete set null,
  slug text check (
    slug is null or (
      slug = lower(slug)
      and char_length(slug) between 3 and 80
      and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    )
  ),
  custom_domain text check (
    custom_domain is null or (
      custom_domain = lower(custom_domain)
      and char_length(custom_domain) <= 253
      and custom_domain ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$'
    )
  ),
  landing_enabled boolean not null default true,
  landing_status text not null default 'draft' check (landing_status in ('draft', 'published')),
  landing_config jsonb not null default '{}'::jsonb check (jsonb_typeof(landing_config) = 'object'),
  landing_published_config jsonb check (landing_published_config is null or jsonb_typeof(landing_published_config) = 'object'),
  portal_mode text not null default 'hscc' check (portal_mode in ('hscc', 'builder')),
  hscc_config jsonb not null default '{}'::jsonb check (jsonb_typeof(hscc_config) = 'object'),
  hscc_published_config jsonb check (hscc_published_config is null or jsonb_typeof(hscc_published_config) = 'object'),
  landing_published_at timestamptz,
  landing_updated_at timestamptz,
  from_name text,
  from_email text,
  reply_to text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_events_updated
  on events (updated_at desc);
create unique index if not exists uq_events_slug
  on events (slug)
  where slug is not null;
create unique index if not exists uq_events_custom_domain
  on events (custom_domain)
  where custom_domain is not null;
create index if not exists idx_events_published_domain
  on events (custom_domain)
  include (slug, id)
  where custom_domain is not null and landing_enabled = true and landing_status = 'published';
create index if not exists idx_events_primary_survey_id
  on events (primary_survey_id)
  where primary_survey_id is not null;

alter table events enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.events from anon;
  end if;
end $$;

drop policy if exists "admin members read events" on events;
create policy "admin members read events" on events
  for select to authenticated
  using ((select is_admin_member()));

drop policy if exists "admins write events" on events;
create policy "admins write events" on events
  for all to authenticated
  using ((select can_manage_forms()))
  with check ((select can_manage_forms()));

-- Server-managed public-read bucket for Event Landing Page images and PDF brochures.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'event-landing-assets',
      'event-landing-assets',
      true,
      10485760,
      array['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'application/pdf']
    )
    on conflict (id) do nothing;
  end if;
  if to_regclass('storage.objects') is not null then
    drop policy if exists "public read event landing assets" on storage.objects;
    create policy "public read event landing assets" on storage.objects
      for select
      using (bucket_id = 'event-landing-assets');
  end if;
end $$;

-- HSCC Multi-Event Conference Portal tables (scoped by event_id, zero anon access).
create table if not exists event_speakers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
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

create index if not exists idx_event_speakers_event_order
  on event_speakers (event_id, sort_order, name);
create index if not exists idx_event_speakers_event_landing
  on event_speakers (event_id, sort_order)
  where show_on_landing = true;

create table if not exists event_session_groups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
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
  on event_session_groups (event_id, session_date, sort_order);

create table if not exists event_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  title text not null,
  time text not null default '',
  session_date date not null,
  hall_name text not null,
  speaker_id uuid references event_speakers(id) on delete restrict,
  group_id uuid references event_session_groups(id) on delete set null,
  poster_session smallint,
  report_pdf_url text not null default '',
  report_pdf_label text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_sessions_title_nonempty check (char_length(trim(title)) > 0),
  constraint event_sessions_hall_nonempty check (char_length(trim(hall_name)) > 0),
  constraint event_sessions_poster_check check (poster_session is null or poster_session in (1, 2))
);

alter table event_sessions
  add column if not exists report_pdf_url text not null default '',
  add column if not exists report_pdf_label text not null default '';

create index if not exists idx_event_sessions_event_date_hall
  on event_sessions (event_id, session_date, hall_name, sort_order);
create index if not exists idx_event_sessions_speaker_id
  on event_sessions (speaker_id)
  where speaker_id is not null;
create index if not exists idx_event_sessions_group_id
  on event_sessions (group_id)
  where group_id is not null;

alter table event_speakers enable row level security;
alter table event_session_groups enable row level security;
alter table event_sessions enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.event_speakers from anon;
    revoke all on public.event_session_groups from anon;
    revoke all on public.event_sessions from anon;
  end if;
end $$;

drop policy if exists "admin members read event speakers" on event_speakers;
create policy "admin members read event speakers" on event_speakers
  for select to authenticated
  using ((select is_admin_member()));
drop policy if exists "admins write event speakers" on event_speakers;
create policy "admins write event speakers" on event_speakers
  for all to authenticated
  using ((select can_manage_forms()))
  with check ((select can_manage_forms()));

drop policy if exists "admin members read event session groups" on event_session_groups;
create policy "admin members read event session groups" on event_session_groups
  for select to authenticated
  using ((select is_admin_member()));
drop policy if exists "admins write event session groups" on event_session_groups;
create policy "admins write event session groups" on event_session_groups
  for all to authenticated
  using ((select can_manage_forms()))
  with check ((select can_manage_forms()));

drop policy if exists "admin members read event sessions" on event_sessions;
create policy "admin members read event sessions" on event_sessions
  for select to authenticated
  using ((select is_admin_member()));
drop policy if exists "admins write event sessions" on event_sessions;
create policy "admins write event sessions" on event_sessions
  for all to authenticated
  using ((select can_manage_forms()))
  with check ((select can_manage_forms()));

-- Booth allocation tool. Client access is intentionally denied by RLS;
-- authenticated admin APIs use the server-only service role.
create table if not exists booth_draw_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete cascade,
  name text not null default 'Bốc thăm gian hàng',
  status text not null default 'draft'
    check (status in ('draft', 'active', 'exchange', 'finalized')),
  access_mode text not null default 'admin'
    check (access_mode in ('admin', 'public')),
  passcode_hash text,
  passcode_lookup text,
  expires_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  venue text,
  public_note text,
  share_token uuid not null default gen_random_uuid(),
  share_enabled boolean not null default true,
  constraint booth_public_access_check check (
    access_mode = 'admin' or (passcode_hash is not null and expires_at is not null)
  ),
  map_path text,
  layout jsonb,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists booth_pools (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  code text not null,
  name text not null,
  color text not null default '#0ea5e9',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (session_id, code)
);

create table if not exists booth_companies (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  pool_id uuid not null references booth_pools(id) on delete cascade,
  preferred_booth_id uuid,
  name text not null,
  draw_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (session_id, name)
);

create table if not exists booth_zones (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  pool_id uuid not null references booth_pools(id) on delete cascade,
  booth_code text not null,
  x numeric not null default 5 check (x >= 0 and x <= 100),
  y numeric not null default 5 check (y >= 0 and y <= 100),
  width numeric not null default 10 check (width > 0 and width <= 100),
  height numeric not null default 8 check (height > 0 and height <= 100),
  rotation numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (session_id, booth_code)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'booth_companies_preferred_booth_id_fkey'
  ) then
    alter table booth_companies
      add constraint booth_companies_preferred_booth_id_fkey
      foreign key (preferred_booth_id) references booth_zones(id) on delete set null;
  end if;
end;
$$;

-- Original draws are immutable. Current positions are updated separately so
-- exchanges never erase the result that each company actually drew.
create table if not exists booth_draw_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  pool_id uuid not null references booth_pools(id) on delete no action,
  company_id uuid not null references booth_companies(id) on delete no action,
  booth_id uuid not null references booth_zones(id) on delete no action,
  request_key uuid not null unique,
  drawn_by text,
  drawn_at timestamptz not null default now(),
  unique (session_id, company_id)
);

create table if not exists booth_assignments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  pool_id uuid not null references booth_pools(id) on delete no action,
  company_id uuid not null references booth_companies(id) on delete no action,
  booth_id uuid not null references booth_zones(id) on delete no action,
  original_result_id uuid not null references booth_draw_results(id) on delete no action,
  source text not null default 'draw' check (source in ('draw', 'swap', 'move')),
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint booth_assignments_session_company_key unique (session_id, company_id)
    deferrable initially immediate,
  constraint booth_assignments_session_booth_key unique (session_id, booth_id)
    deferrable initially immediate
);

create table if not exists booth_exchange_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_draw_sessions(id) on delete cascade,
  pool_id uuid not null references booth_pools(id) on delete no action,
  action text not null check (action in ('swap', 'move')),
  company_a_id uuid not null references booth_companies(id) on delete no action,
  company_b_id uuid references booth_companies(id) on delete no action,
  booth_a_before_id uuid not null references booth_zones(id) on delete no action,
  booth_b_before_id uuid references booth_zones(id) on delete no action,
  booth_a_after_id uuid not null references booth_zones(id) on delete no action,
  booth_b_after_id uuid references booth_zones(id) on delete no action,
  reason text,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists idx_booth_sessions_event on booth_draw_sessions(event_id, created_at desc);
create index if not exists idx_booth_sessions_expiry on booth_draw_sessions(expires_at)
  where access_mode = 'public';
create unique index if not exists idx_booth_sessions_share_token on booth_draw_sessions(share_token);
create unique index if not exists idx_booth_sessions_passcode_lookup on booth_draw_sessions(passcode_lookup)
  where passcode_lookup is not null;
create index if not exists idx_booth_pools_session on booth_pools(session_id, sort_order);
create index if not exists idx_booth_companies_pool on booth_companies(pool_id, draw_order);
create unique index if not exists idx_booth_companies_preferred_booth
  on booth_companies(session_id, preferred_booth_id)
  where preferred_booth_id is not null;
create index if not exists idx_booth_zones_pool on booth_zones(pool_id, booth_code);
create index if not exists idx_booth_draw_results_session on booth_draw_results(session_id, drawn_at);
create index if not exists idx_booth_exchange_logs_session on booth_exchange_logs(session_id, created_at desc);

alter table booth_draw_sessions enable row level security;
alter table booth_pools enable row level security;
alter table booth_companies enable row level security;
alter table booth_zones enable row level security;
alter table booth_draw_results enable row level security;
alter table booth_assignments enable row level security;
alter table booth_exchange_logs enable row level security;

-- A booth may appear in the draw history more than once: its first company
-- can move away, after which the booth is drawn again. Current occupancy is
-- enforced by booth_assignments (one company per booth).
alter table booth_draw_results drop constraint if exists booth_draw_results_session_id_booth_id_key;
create index if not exists idx_booth_draw_results_booth on booth_draw_results(session_id, booth_id);

create or replace function draw_booth_for_company(
  p_session_id uuid,
  p_company_id uuid,
  p_request_key uuid,
  p_actor text
)
returns table (
  result_id uuid,
  company_id uuid,
  company_name text,
  booth_id uuid,
  booth_code text,
  pool_id uuid,
  pool_name text,
  pool_color text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session booth_draw_sessions%rowtype;
  v_company booth_companies%rowtype;
  v_booth booth_zones%rowtype;
  v_pool booth_pools%rowtype;
  v_result booth_draw_results%rowtype;
  v_auto_company booth_companies%rowtype;
  v_auto_booth booth_zones%rowtype;
  v_auto_result booth_draw_results%rowtype;
  v_remaining_companies integer;
  v_remaining_booths integer;
begin
  select * into v_session
  from booth_draw_sessions
  where id = p_session_id
  for update;

  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if v_session.status = 'finalized' then raise exception 'SESSION_FINALIZED'; end if;

  select * into v_company
  from booth_companies
  where id = p_company_id and session_id = p_session_id and active = true
  for update;

  if not found then raise exception 'COMPANY_NOT_FOUND'; end if;

  select r.* into v_result
  from booth_draw_results r
  where r.session_id = p_session_id
    and (r.request_key = p_request_key or r.company_id = p_company_id)
  order by (r.request_key = p_request_key) desc
  limit 1;

  if found then
    select * into v_booth from booth_zones where id = v_result.booth_id;
    select * into v_pool from booth_pools where id = v_result.pool_id;
    return query select v_result.id, v_company.id, v_company.name, v_booth.id,
      v_booth.booth_code, v_pool.id, v_pool.name, v_pool.color;
    return;
  end if;

  if v_company.preferred_booth_id is not null then
    select z.* into v_booth
    from booth_zones z
    where z.id = v_company.preferred_booth_id
      and z.session_id = p_session_id
      and z.pool_id = v_company.pool_id
      and z.active = true
      and not exists (
        select 1 from booth_assignments a
        where a.session_id = p_session_id and a.booth_id = z.id
      )
    for update;
  else
    select z.* into v_booth
    from booth_zones z
    where z.session_id = p_session_id
      and z.pool_id = v_company.pool_id
      and z.active = true
      and not exists (
        select 1 from booth_assignments a
        where a.session_id = p_session_id and a.booth_id = z.id
      )
      and not exists (
        select 1
        from booth_companies reserved
        where reserved.session_id = p_session_id
          and reserved.pool_id = v_company.pool_id
          and reserved.preferred_booth_id = z.id
          and reserved.active = true
          and not exists (
            select 1 from booth_assignments assigned
            where assigned.session_id = p_session_id
              and assigned.company_id = reserved.id
          )
      )
    order by gen_random_uuid()
    limit 1
    for update skip locked;
  end if;

  if not found then raise exception 'NO_AVAILABLE_BOOTHS'; end if;

  insert into booth_draw_results (
    session_id, pool_id, company_id, booth_id, request_key, drawn_by
  ) values (
    p_session_id, v_company.pool_id, v_company.id, v_booth.id, p_request_key, p_actor
  ) returning * into v_result;

  insert into booth_assignments (
    session_id, pool_id, company_id, booth_id, original_result_id, source, updated_by
  ) values (
    p_session_id, v_company.pool_id, v_company.id, v_booth.id, v_result.id, 'draw', p_actor
  );

  update booth_draw_sessions
  set status = case when status = 'draft' then 'active' else status end,
      updated_at = now()
  where id = p_session_id;

  select * into v_pool from booth_pools where id = v_company.pool_id;
  return query select v_result.id, v_company.id, v_company.name, v_booth.id,
    v_booth.booth_code, v_pool.id, v_pool.name, v_pool.color;

  -- When this draw leaves exactly one company and one booth in the pool,
  -- assign that unavoidable final pairing in the same locked transaction.
  -- Availability always means "no current assignment": a booth vacated by a
  -- move returns to the draw instead of being lost.
  select count(*) into v_remaining_companies
  from booth_companies c
  where c.session_id = p_session_id
    and c.pool_id = v_company.pool_id
    and c.active = true
    and not exists (
      select 1 from booth_assignments a
      where a.session_id = p_session_id and a.company_id = c.id
    );

  select count(*) into v_remaining_booths
  from booth_zones z
  where z.session_id = p_session_id
    and z.pool_id = v_company.pool_id
    and z.active = true
    and not exists (
      select 1 from booth_assignments a
      where a.session_id = p_session_id and a.booth_id = z.id
    );

  if v_remaining_companies = 1 and v_remaining_booths = 1 then
    select c.* into v_auto_company
    from booth_companies c
    where c.session_id = p_session_id
      and c.pool_id = v_company.pool_id
      and c.active = true
      and not exists (
        select 1 from booth_assignments a
        where a.session_id = p_session_id and a.company_id = c.id
      )
    limit 1
    for update;

    select z.* into v_auto_booth
    from booth_zones z
    where z.session_id = p_session_id
      and z.pool_id = v_company.pool_id
      and z.active = true
      and not exists (
        select 1 from booth_assignments a
        where a.session_id = p_session_id and a.booth_id = z.id
      )
    limit 1
    for update;

    insert into booth_draw_results (
      session_id, pool_id, company_id, booth_id, request_key, drawn_by
    ) values (
      p_session_id, v_auto_company.pool_id, v_auto_company.id,
      v_auto_booth.id, gen_random_uuid(), p_actor
    ) returning * into v_auto_result;

    insert into booth_assignments (
      session_id, pool_id, company_id, booth_id, original_result_id, source, updated_by
    ) values (
      p_session_id, v_auto_company.pool_id, v_auto_company.id,
      v_auto_booth.id, v_auto_result.id, 'draw', p_actor
    );

    return query select v_auto_result.id, v_auto_company.id, v_auto_company.name,
      v_auto_booth.id, v_auto_booth.booth_code, v_pool.id, v_pool.name, v_pool.color;
  end if;
end;
$$;

create or replace function swap_booth_assignments(
  p_session_id uuid,
  p_company_a_id uuid,
  p_company_b_id uuid,
  p_reason text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_a booth_assignments%rowtype;
  v_b booth_assignments%rowtype;
begin
  select status into v_status from booth_draw_sessions where id = p_session_id for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if v_status = 'finalized' then raise exception 'SESSION_FINALIZED'; end if;
  if p_company_a_id = p_company_b_id then raise exception 'SAME_COMPANY'; end if;

  select * into v_a from booth_assignments
  where session_id = p_session_id and company_id = p_company_a_id for update;
  select * into v_b from booth_assignments
  where session_id = p_session_id and company_id = p_company_b_id for update;
  if v_a.id is null or v_b.id is null then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;
  if v_a.pool_id <> v_b.pool_id then raise exception 'POOL_MISMATCH'; end if;

  set constraints booth_assignments_session_booth_key deferred;
  update booth_assignments
  set booth_id = case
      when company_id = p_company_a_id then v_b.booth_id
      else v_a.booth_id
    end,
    source = 'swap', updated_by = p_actor, updated_at = now()
  where session_id = p_session_id
    and company_id in (p_company_a_id, p_company_b_id);

  insert into booth_exchange_logs (
    session_id, pool_id, action, company_a_id, company_b_id,
    booth_a_before_id, booth_b_before_id, booth_a_after_id, booth_b_after_id,
    reason, created_by
  ) values (
    p_session_id, v_a.pool_id, 'swap', p_company_a_id, p_company_b_id,
    v_a.booth_id, v_b.booth_id, v_b.booth_id, v_a.booth_id,
    nullif(trim(p_reason), ''), p_actor
  );

  update booth_draw_sessions set status = 'exchange', updated_at = now() where id = p_session_id;
end;
$$;

create or replace function move_booth_assignment(
  p_session_id uuid,
  p_company_id uuid,
  p_target_booth_id uuid,
  p_reason text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_assignment booth_assignments%rowtype;
  v_target booth_zones%rowtype;
begin
  select status into v_status from booth_draw_sessions where id = p_session_id for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if v_status = 'finalized' then raise exception 'SESSION_FINALIZED'; end if;

  select * into v_assignment from booth_assignments
  where session_id = p_session_id and company_id = p_company_id for update;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;

  select * into v_target from booth_zones
  where id = p_target_booth_id and session_id = p_session_id and active = true for update;
  if not found then raise exception 'BOOTH_NOT_FOUND'; end if;
  if v_assignment.pool_id <> v_target.pool_id then raise exception 'POOL_MISMATCH'; end if;
  if exists (
    select 1 from booth_assignments
    where session_id = p_session_id and booth_id = p_target_booth_id
  ) then raise exception 'BOOTH_OCCUPIED'; end if;
  -- A booth held for a company that has not drawn yet stays held.
  if exists (
    select 1 from booth_companies reserved
    where reserved.session_id = p_session_id
      and reserved.preferred_booth_id = p_target_booth_id
      and reserved.active = true
      and reserved.id <> p_company_id
      and not exists (
        select 1 from booth_assignments assigned
        where assigned.session_id = p_session_id and assigned.company_id = reserved.id
      )
  ) then raise exception 'BOOTH_RESERVED'; end if;

  update booth_assignments
  set booth_id = p_target_booth_id, source = 'move', updated_by = p_actor, updated_at = now()
  where id = v_assignment.id;

  insert into booth_exchange_logs (
    session_id, pool_id, action, company_a_id,
    booth_a_before_id, booth_a_after_id, reason, created_by
  ) values (
    p_session_id, v_assignment.pool_id, 'move', p_company_id,
    v_assignment.booth_id, p_target_booth_id, nullif(trim(p_reason), ''), p_actor
  );

  update booth_draw_sessions set status = 'exchange', updated_at = now() where id = p_session_id;
end;
$$;

create or replace function apply_booth_style_to_pool(
  p_session_id uuid,
  p_pool_id uuid,
  p_width numeric,
  p_height numeric,
  p_rotation numeric
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_count integer;
begin
  select status into v_status
  from booth_draw_sessions
  where id = p_session_id
  for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if v_status = 'finalized' then raise exception 'SESSION_FINALIZED'; end if;
  if p_width <= 0 or p_width > 100 or p_height <= 0 or p_height > 100 then
    raise exception 'INVALID_SIZE';
  end if;
  if not exists (
    select 1 from booth_pools where id = p_pool_id and session_id = p_session_id
  ) then raise exception 'POOL_MISMATCH'; end if;

  update booth_zones
  set width = p_width,
      height = p_height,
      rotation = greatest(-180, least(180, p_rotation)),
      x = least(x, 100 - p_width),
      y = least(y, 100 - p_height)
  where session_id = p_session_id and pool_id = p_pool_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function draw_booth_for_company(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function swap_booth_assignments(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function move_booth_assignment(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function apply_booth_style_to_pool(uuid, uuid, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function draw_booth_for_company(uuid, uuid, uuid, text) to service_role;
grant execute on function swap_booth_assignments(uuid, uuid, uuid, text, text) to service_role;
grant execute on function move_booth_assignment(uuid, uuid, uuid, text, text) to service_role;
grant execute on function apply_booth_style_to_pool(uuid, uuid, numeric, numeric, numeric) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'booth-maps',
  'booth-maps',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';

-- Managed attendance sessions (keep in sync with checkin-sessions.sql).
-- One registration/QR, independent sessions with eligibility and check-in windows.
-- Re-runnable on existing projects; no event/response rows are rewritten.
begin;

create or replace function public.record_session_checkin(
  p_survey_id uuid, p_response_id uuid, p_session_key text,
  p_action text, p_method text, p_hall text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  attendee survey_responses%rowtype;
  form surveys%rowtype;
  config jsonb;
  session jsonb;
  answer jsonb;
  checked_at text;
  allowed boolean;
  recorded_at timestamptz;
begin
  if p_action is null or p_method is null or p_action not in ('preview', 'checkin', 'undo') or p_method not in ('qr', 'face', 'manual')
     or p_session_key is null or length(trim(p_session_key)) = 0 or length(p_session_key) > 120 then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  select * into attendee from survey_responses where id = p_response_id and survey_id = p_survey_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  recorded_at := clock_timestamp();
  select * into form from surveys where id = p_survey_id;
  config := form.checkin_theme -> 'sessionConfig';
  if config is not null and config <> 'null'::jsonb then
    if jsonb_typeof(config -> 'sessions') is distinct from 'array' then
      return jsonb_build_object('ok', false, 'code', 'invalid_config');
    end if;
    select item into session from jsonb_array_elements(config -> 'sessions') item where item ->> 'id' = p_session_key limit 1;
    if session is null and p_action <> 'undo' then
      return jsonb_build_object('ok', false, 'code', 'invalid_session');
    end if;
    if p_action <> 'undo' and coalesce((form.checkin_theme ->> 'sessionsEnabled')::boolean, false) = false then
      return jsonb_build_object('ok', false, 'code', 'disabled');
    end if;
  end if;
  session := coalesce(session, jsonb_build_object('id', p_session_key, 'name', p_session_key, 'hall', coalesce(attendee.hall, '')));
  checked_at := attendee.session_checkins ->> p_session_key;

  -- Operators may undo a recorded arrival after the window or eligibility changes.
  if p_action = 'undo' then
    if checked_at is not null then
      update survey_responses set session_checkins = coalesce(session_checkins, '{}'::jsonb) - p_session_key where id = attendee.id;
      insert into checkin_logs (survey_id, response_id, action, method, hall, session_name)
      values (p_survey_id, attendee.id, 'session_uncheckin', p_method, case when session -> 'checkHall' = 'true'::jsonb then attendee.hall else nullif(session ->> 'hall', '') end, p_session_key);
    end if;
    return jsonb_build_object('ok', true, 'code', 'unchecked', 'session', session, 'checkedInAt', null);
  end if;

  if coalesce(to_jsonb(attendee) ->> 'payment_status', 'not_required') not in ('not_required', 'paid') then
    return jsonb_build_object('ok', false, 'code', 'payment_pending', 'session', session);
  end if;
  if config ->> 'questionId' is not null then
    if not exists (select 1 from survey_questions where id::text = config ->> 'questionId' and survey_id = p_survey_id and type = 'choice' and required and not is_hall_selector and show_if is null) then
      return jsonb_build_object('ok', false, 'code', 'invalid_config');
    end if;
    answer := attendee.answers -> (config ->> 'questionId');
    if jsonb_typeof(answer) = 'number' then answer := jsonb_build_array(answer); end if;
    if jsonb_typeof(answer) is distinct from 'array' or jsonb_typeof(session -> 'optionIndexes') is distinct from 'array' then
      return jsonb_build_object('ok', false, 'code', 'denied', 'session', session);
    end if;
    select exists (
      select 1 from jsonb_array_elements(answer) choice
      join jsonb_array_elements(session -> 'optionIndexes') permitted on choice = permitted
      where jsonb_typeof(choice) = 'number'
    ) into allowed;
    if not allowed then return jsonb_build_object('ok', false, 'code', 'denied', 'session', session); end if;
  end if;
  -- Per-attendee halls and a session's event venue are independent.
  -- Manual check-in from an attendee record uses that record's assigned hall.
  if session -> 'checkHall' = 'true'::jsonb then
    if nullif(trim(attendee.hall), '') is null then
      return jsonb_build_object('ok', false, 'code', 'hall_unassigned', 'session', session);
    end if;
    if p_method = 'manual' and nullif(trim(p_hall), '') is null then p_hall := attendee.hall; end if;
    if nullif(trim(p_hall), '') is null then
      return jsonb_build_object('ok', false, 'code', 'hall_required', 'session', session);
    end if;
    if trim(attendee.hall) <> trim(p_hall) then
      return jsonb_build_object('ok', false, 'code', 'wrong_hall', 'session', session);
    end if;
  end if;
  if checked_at is not null then
    return jsonb_build_object('ok', true, 'code', 'already', 'session', session, 'checkedInAt', checked_at);
  end if;
  if nullif(session ->> 'opensAt', '') is not null and recorded_at < (session ->> 'opensAt')::timestamptz then
    return jsonb_build_object('ok', false, 'code', 'not_open', 'session', session);
  end if;
  if nullif(session ->> 'closesAt', '') is not null and recorded_at >= (session ->> 'closesAt')::timestamptz then
    return jsonb_build_object('ok', false, 'code', 'closed', 'session', session);
  end if;
  if p_action = 'preview' then return jsonb_build_object('ok', true, 'code', 'ready', 'session', session); end if;

  update survey_responses set session_checkins = coalesce(session_checkins, '{}'::jsonb) || jsonb_build_object(p_session_key, recorded_at) where id = attendee.id;
  insert into checkin_logs (survey_id, response_id, action, method, hall, session_name)
  values (p_survey_id, attendee.id, 'session_checkin', p_method, case when session -> 'checkHall' = 'true'::jsonb then attendee.hall else nullif(session ->> 'hall', '') end, p_session_key);
  return jsonb_build_object('ok', true, 'code', 'checked_in', 'session', session, 'checkedInAt', recorded_at);
exception when invalid_datetime_format or datetime_field_overflow then
  return jsonb_build_object('ok', false, 'code', 'invalid_config');
end;
$$;

revoke all on function public.record_session_checkin(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_session_checkin(uuid, uuid, text, text, text, text) to service_role;

-- Preserve older callers, while still enforcing the same rules.
create or replace function public.record_session_checkin(
  p_survey_id uuid, p_response_id uuid, p_session_key text,
  p_action text, p_method text default 'qr'
) returns jsonb language sql security definer set search_path = public as $$
  select public.record_session_checkin(p_survey_id, p_response_id, p_session_key, p_action, p_method, null);
$$;

revoke all on function public.record_session_checkin(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_session_checkin(uuid, uuid, text, text, text) to service_role;

-- Legacy forms retain existing RPC behavior. Configured sessions can only be
-- written through the server's validated, atomic entry point (including old RPCs).
create or replace function public.guard_managed_session_checkins()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and exists (select 1 from surveys where (id = new.survey_id or (tg_op = 'UPDATE' and id = old.survey_id)) and checkin_theme -> 'sessionConfig' is not null and checkin_theme -> 'sessionConfig' <> 'null'::jsonb) then
    if tg_op = 'INSERT' then
      if (new.session_checkins is not null and new.session_checkins <> '{}'::jsonb) or new.checked_in or new.checked_in_at is not null then
        raise exception 'Managed session check-ins must use the check-in API' using errcode = '42501';
      end if;
    elsif new.session_checkins is distinct from old.session_checkins or new.survey_id is distinct from old.survey_id
       or new.checked_in is distinct from old.checked_in or new.checked_in_at is distinct from old.checked_in_at then
      raise exception 'Managed session check-ins must use the check-in API' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_managed_session_checkins on public.survey_responses;
create trigger guard_managed_session_checkins before insert or update on public.survey_responses
for each row execute function public.guard_managed_session_checkins();

notify pgrst, 'reload schema';
commit;

-- Standalone SMTP mail merge (keep in sync with mail-merge.sql).
-- Standalone SMTP mail merge. No links to surveys, responses or QR check-in.
begin;
create table if not exists public.mail_merge_campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null,
  name text not null,
  template jsonb not null,
  smtp_public jsonb not null,
  smtp_secret text not null,
  status text not null default 'draft' check (status in ('draft','running','paused','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.mail_merge_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.mail_merge_campaigns(id) on delete cascade,
  source_row integer not null,
  email text not null,
  fields jsonb not null,
  status text not null check (status in ('pending','sending','sent','failed','uncertain','skipped')),
  attempt_id uuid,
  claimed_at timestamptz,
  sent_at timestamptz,
  message_id text,
  open_token_hash text,
  opened_at timestamptz,
  open_count integer not null default 0 check (open_count >= 0 and open_count <= 1),
  last_opened_at timestamptz,
  last_error text,
  unique(campaign_id, source_row)
);
alter table public.mail_merge_recipients add column if not exists open_token_hash text;
alter table public.mail_merge_recipients add column if not exists opened_at timestamptz;
alter table public.mail_merge_recipients add column if not exists open_count integer not null default 0;
alter table public.mail_merge_recipients add column if not exists last_opened_at timestamptz;
alter table public.mail_merge_campaigns add column if not exists previous_campaign_id uuid references public.mail_merge_campaigns(id) on delete set null;
update public.mail_merge_recipients set open_count=case when opened_at is null then 0 else 1 end where open_count is null or open_count not in (0,1);
alter table public.mail_merge_recipients drop constraint if exists mail_merge_recipients_open_count_check;
alter table public.mail_merge_recipients add constraint mail_merge_recipients_open_count_check check (open_count >= 0 and open_count <= 1);
create index if not exists mail_merge_owner_idx on public.mail_merge_campaigns(owner_email, created_at desc);
create index if not exists mail_merge_queue_idx on public.mail_merge_recipients(campaign_id, status, source_row);
alter table public.mail_merge_campaigns enable row level security;
alter table public.mail_merge_recipients enable row level security;
-- SMTP secrets and recipient data are accessible only via authorized server APIs.
revoke all on public.mail_merge_campaigns, public.mail_merge_recipients from anon, authenticated;
grant all on public.mail_merge_campaigns, public.mail_merge_recipients to service_role;

create or replace function public.save_mail_merge(
  p_id uuid, p_owner text, p_name text, p_template jsonb, p_smtp jsonb, p_secret text, p_rows jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare c mail_merge_campaigns%rowtype;
begin
  select * into c from mail_merge_campaigns where id=p_id for update;
  if found then
    if c.owner_email <> p_owner then raise exception 'NOT_FOUND'; end if;
    if c.status <> 'draft' then raise exception 'LOCKED_CAMPAIGN'; end if;
    update mail_merge_campaigns set name=p_name, template=p_template, smtp_public=p_smtp,
      smtp_secret=p_secret, updated_at=now() where id=p_id;
    delete from mail_merge_recipients where campaign_id=p_id;
  else
    insert into mail_merge_campaigns(id,owner_email,name,template,smtp_public,smtp_secret)
      values(p_id,p_owner,p_name,p_template,p_smtp,p_secret);
  end if;
  insert into mail_merge_recipients(campaign_id,source_row,email,fields,status,last_error)
    select p_id, source_row,email,fields,status,last_error from jsonb_to_recordset(p_rows)
      as r(source_row integer,email text,fields jsonb,status text,last_error text);
  return p_id;
end; $$;

-- Each edited sending campaign becomes a separate draft. Old recipient IDs,
-- tracking tokens and SMTP results stay attached to their original campaign.
create or replace function public.revise_mail_merge(p_source uuid,p_owner text,p_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare c mail_merge_campaigns%rowtype; existing mail_merge_campaigns%rowtype;
begin
  if p_id is null or p_id=p_source then raise exception 'INVALID_ID'; end if;
  select * into c from mail_merge_campaigns where id=p_source and owner_email=p_owner for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  -- Retrying the same request must never make another batch or reset its rows.
  select * into existing from mail_merge_campaigns where id=p_id;
  if found then
    if existing.owner_email <> p_owner or existing.previous_campaign_id is distinct from p_source then raise exception 'NOT_FOUND'; end if;
    return p_id;
  end if;
  if c.status='running' or exists(select 1 from mail_merge_recipients where campaign_id=p_source and status='sending') then
    raise exception 'ACTIVE_DELIVERY';
  end if;
  insert into mail_merge_campaigns(id,owner_email,name,template,smtp_public,smtp_secret,previous_campaign_id)
    values(p_id,p_owner,left(c.name,145) || ' · Đợt mới',c.template,c.smtp_public,c.smtp_secret,p_source);
  insert into mail_merge_recipients(campaign_id,source_row,email,fields,status,last_error)
    select p_id,source_row,email,fields,case when status='skipped' then 'skipped' else 'pending' end,
      case when status='skipped' then last_error else null end
    from mail_merge_recipients where campaign_id=p_source;
  return p_id;
end; $$;

create or replace function public.control_mail_merge(p_id uuid,p_owner text,p_action text,p_recipient uuid default null)
returns text language plpgsql security definer set search_path=public as $$
declare c mail_merge_campaigns%rowtype;
begin
  select * into c from mail_merge_campaigns where id=p_id and owner_email=p_owner for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  -- Interrupted requests are ambiguous: SMTP may have accepted the message.
  update mail_merge_recipients set status='uncertain', last_error='Chưa xác nhận kết quả SMTP. Kiểm tra hộp thư trước khi gửi lại.'
    where campaign_id=p_id and status='sending' and claimed_at < now()-interval '3 minutes';
  if p_action='refresh' then
    if exists(select 1 from mail_merge_recipients where campaign_id=p_id and status='uncertain') then
      update mail_merge_campaigns set status='paused',updated_at=now() where id=p_id and status='running';
    end if;
  elsif p_action='pause' then
    update mail_merge_campaigns set status=case when status='running' then 'paused' else status end,updated_at=now() where id=p_id;
  elsif p_action='start' then
    if exists(select 1 from mail_merge_recipients where campaign_id=p_id and status='uncertain') then raise exception 'UNCERTAIN_DELIVERY'; end if;
    if not exists(select 1 from mail_merge_recipients where campaign_id=p_id and status in ('pending','sending')) then raise exception 'EMPTY_QUEUE'; end if;
    update mail_merge_campaigns set status='running',updated_at=now() where id=p_id;
  elsif p_action='retry_failed' then
    if c.status='running' then raise exception 'LOCKED_CAMPAIGN'; end if;
    update mail_merge_recipients set status='pending',last_error=null,attempt_id=null,claimed_at=null,
      open_token_hash=null,opened_at=null,open_count=0,last_opened_at=null where campaign_id=p_id and status='failed';
    update mail_merge_campaigns set status='paused',updated_at=now() where id=p_id;
  elsif p_action in ('resolve_sent','resolve_retry') then
    if c.status='running' then raise exception 'LOCKED_CAMPAIGN'; end if;
    update mail_merge_recipients set status=case when p_action='resolve_sent' then 'sent' else 'pending' end,
      sent_at=case when p_action='resolve_sent' then now() else null end, last_error=null,attempt_id=null,claimed_at=null,
      open_token_hash=case when p_action='resolve_sent' then open_token_hash else null end,
      opened_at=case when p_action='resolve_sent' then opened_at else null end,
      open_count=case when p_action='resolve_sent' then open_count else 0 end,
      last_opened_at=case when p_action='resolve_sent' then last_opened_at else null end
      where id=p_recipient and campaign_id=p_id and status='uncertain';
    if not found then raise exception 'NOT_FOUND'; end if;
  else raise exception 'INVALID_ACTION';
  end if;
  return (select status from mail_merge_campaigns where id=p_id);
end; $$;

create or replace function public.claim_mail_merge(p_id uuid,p_owner text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c mail_merge_campaigns%rowtype; r mail_merge_recipients%rowtype; open_token text;
begin
  select * into c from mail_merge_campaigns where id=p_id and owner_email=p_owner for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  update mail_merge_recipients set status='uncertain',last_error='Chưa xác nhận kết quả SMTP. Kiểm tra hộp thư trước khi gửi lại.'
    where campaign_id=p_id and status='sending' and claimed_at < now()-interval '3 minutes';
  if exists(select 1 from mail_merge_recipients where campaign_id=p_id and status='uncertain') then
    update mail_merge_campaigns set status='paused',updated_at=now() where id=p_id;
    return null;
  end if;
  if c.status <> 'running' then return null; end if;
  -- A campaign has at most one in-flight SMTP message across tabs/devices.
  if exists(select 1 from mail_merge_recipients where campaign_id=p_id and status='sending') then return null; end if;
  select * into r from mail_merge_recipients where campaign_id=p_id and status='pending' order by source_row limit 1 for update;
  if not found then
    update mail_merge_campaigns set status='completed',updated_at=now() where id=p_id;
    return null;
  end if;
  -- Generate a fresh opaque token for this delivery attempt. Only its hash is
  -- stored; the raw token is returned to the server and embedded in the mail.
  if coalesce(c.template ->> 'trackingEnabled', 'true') <> 'false' then
    -- Two UUIDs provide 256 bits of entropy without requiring a pgcrypto
    -- gen_random_bytes implementation in local migration test runtimes.
    open_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  update mail_merge_recipients set status='sending',attempt_id=gen_random_uuid(),claimed_at=now(),
    open_token_hash=case when open_token is null then null else md5(open_token) end
    where id=r.id returning * into r;
  return jsonb_build_object('recipient',to_jsonb(r),'open_token',open_token,'template',c.template,'smtp_public',c.smtp_public,'smtp_secret',c.smtp_secret);
end; $$;

create or replace function public.record_mail_merge_open(p_recipient uuid,p_token_hash text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{32}$' then return false; end if;
  -- A mailbox may request the same image many times. Count one unique open per
  -- recipient while retaining the most recent timestamp for operator context.
  update mail_merge_recipients set
    opened_at=coalesce(opened_at, now()),
    open_count=case when opened_at is null then 1 else open_count end,
    last_opened_at=now()
    where id=p_recipient and status in ('sending','sent','uncertain') and open_token_hash=p_token_hash;
  return found;
end; $$;

create or replace function public.finish_mail_merge(p_id uuid,p_owner text,p_attempt uuid,p_status text,p_message text,p_error text)
returns boolean language plpgsql security definer set search_path=public as $$
declare campaign uuid;
begin
  if p_status not in ('sent','failed','uncertain') then raise exception 'INVALID_STATUS'; end if;
  select r.campaign_id into campaign from mail_merge_recipients r join mail_merge_campaigns c on c.id=r.campaign_id
    where r.id=p_id and c.owner_email=p_owner;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform 1 from mail_merge_campaigns where id=campaign for update;
  update mail_merge_recipients set status=p_status,message_id=p_message,last_error=p_error,
    sent_at=case when p_status='sent' then now() else null end
    where id=p_id and attempt_id=p_attempt and status in ('sending','uncertain');
  if not found then return false; end if;
  if p_status <> 'sent' then update mail_merge_campaigns set status='paused',updated_at=now() where id=campaign; end if;
  return true;
end; $$;

revoke all on function public.save_mail_merge(uuid,text,text,jsonb,jsonb,text,jsonb),
  public.revise_mail_merge(uuid,text,uuid),
  public.control_mail_merge(uuid,text,text,uuid),public.claim_mail_merge(uuid,text),
  public.finish_mail_merge(uuid,text,uuid,text,text,text),public.record_mail_merge_open(uuid,text) from public,anon,authenticated;
grant execute on function public.save_mail_merge(uuid,text,text,jsonb,jsonb,text,jsonb),
  public.revise_mail_merge(uuid,text,uuid),
  public.control_mail_merge(uuid,text,text,uuid),public.claim_mail_merge(uuid,text),
  public.finish_mail_merge(uuid,text,uuid,text,text,text),public.record_mail_merge_open(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;

-- Registration-linked prize draw. Re-runnable; no sample data is inserted here.
create table if not exists prize_campaigns (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null unique references surveys(id) on delete restrict,
  phone_question_id uuid not null references survey_questions(id) on delete restrict,
  name text not null,
  status text not null default 'draft' check (status in ('draft','active','paused','closed')),
  is_demo boolean not null default true,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  accent_color text not null default '#0284c7',
  banner_url text not null default '',
  instructions text not null default 'Vui lòng đưa mã nhận quà cho nhân viên tại booth.',
  track_redemption boolean not null default true,
  revision integer not null default 1,
  created_by text not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table surveys add column if not exists prize_campaign_id uuid references prize_campaigns(id) on delete restrict;
create table if not exists prize_items (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references prize_campaigns(id) on delete restrict,
  name text not null,
  color text not null,
  total integer not null check (total between 0 and 100000),
  remaining integer not null check (remaining >= 0 and remaining <= total),
  position integer not null
);
create index if not exists prize_items_campaign on prize_items(campaign_id, position);
create table if not exists prize_entries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references prize_campaigns(id) on delete restrict,
  -- Deleting a registration must never erase a draw or allow the phone to replay.
  response_id uuid references survey_responses(id) on delete set null,
  phone text not null check (phone ~ '^0[3-9][0-9]{8}$'),
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  answers jsonb not null,
  prize_id uuid references prize_items(id) on delete restrict,
  prize_name text,
  prize_color text,
  claim_code text not null unique default upper(replace(gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now(),
  drawn_at timestamptz,
  redeemed_at timestamptz,
  redeemed_by text,
  unique(campaign_id, phone),
  unique(campaign_id, token_hash)
);
create index if not exists prize_entries_campaign on prize_entries(campaign_id, created_at desc);
alter table prize_campaigns enable row level security;
alter table prize_items enable row level security;
alter table prize_entries enable row level security;
revoke all on prize_campaigns, prize_items, prize_entries from public, anon, authenticated;
grant all on prize_campaigns, prize_items, prize_entries to service_role;

-- Existing public registration policies remain in place for unrelated forms.
-- RESTRICTIVE prevents those permissive policies from bypassing prize registration.
create or replace function is_prize_form(p_survey uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from prize_campaigns where survey_id = p_survey);
$$;
revoke all on function is_prize_form(uuid) from public;
grant execute on function is_prize_form(uuid) to anon, authenticated, service_role;
drop policy if exists prize_response_boundary on survey_responses;
create policy prize_response_boundary on survey_responses as restrictive for all to anon, authenticated
  using (not is_prize_form(survey_id) or can_manage_forms())
  with check (not is_prize_form(survey_id) or can_manage_forms());

-- Prize ledgers are read through the admin API, including for viewers.
-- Protect the association and the identity question even from older editors.
create or replace function guard_prize_form() returns trigger
language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype;
begin
  if tg_table_name='surveys' then
    select * into c from prize_campaigns where survey_id=new.id;
    if found and (new.prize_campaign_id is distinct from c.id or new.form_type<>'feedback'
      or coalesce((new.payment_config->>'enabled')::boolean,false) or new.vip_checkin_enabled)
      then raise exception 'Form quay quà phải giữ loại khảo sát và liên kết chương trình, không bật thanh toán/khuôn mặt.'; end if;
  else
    select * into c from prize_campaigns where phone_question_id=new.id;
    if found and (new.survey_id<>c.survey_id or new.type<>'phone' or not new.required or new.show_if is not null)
      then raise exception 'Câu hỏi SĐT của vòng quay phải giữ nguyên, bắt buộc và luôn hiển thị.'; end if;
    if exists(select 1 from prize_campaigns where survey_id=new.survey_id) and
      (new.type in ('file_upload','signature','face_checkin') or new.is_hall_selector)
      then raise exception 'Form quay quà không hỗ trợ tệp, chữ ký, khuôn mặt hoặc hội trường.'; end if;
  end if;
  return new;
end;
$$;
revoke all on function guard_prize_form() from public,anon,authenticated;
drop trigger if exists guard_prize_survey on surveys;
create trigger guard_prize_survey before update on surveys for each row execute function guard_prize_form();
drop trigger if exists guard_prize_question on survey_questions;
create trigger guard_prize_question before insert or update on survey_questions for each row execute function guard_prize_form();

create or replace function prize_draw_admin(p_action text, p_id uuid, p_data jsonb, p_actor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c prize_campaigns%rowtype; s surveys%rowtype; q uuid; container uuid;
  item jsonb; old_item prize_items%rowtype; new_id uuid; n integer; used integer; ordinal integer := 0;
begin
  if p_action = 'create' then
    if nullif(p_data->>'survey_id','') is not null then
      select * into s from surveys where id = (p_data->>'survey_id')::uuid for update;
      if not found or s.prize_campaign_id is not null then raise exception 'FORM_UNAVAILABLE'; end if;
      if s.form_type <> 'feedback' or coalesce((s.payment_config->>'enabled')::boolean,false) or s.vip_checkin_enabled
        or exists(select 1 from survey_responses where survey_id = s.id)
        then raise exception 'FORM_UNAVAILABLE'; end if;
      q := (p_data->>'phone_question_id')::uuid;
      if not exists(select 1 from survey_questions where id=q and survey_id=s.id and type='phone' and required and show_if is null)
        then raise exception 'PHONE_QUESTION_INVALID'; end if;
      if exists(select 1 from survey_questions where survey_id=s.id and (type in ('file_upload','signature','face_checkin') or is_hall_selector))
        then raise exception 'FORM_UNAVAILABLE'; end if;
    else
      insert into quizzes(title,owner_id) values(p_data->>'name',p_actor) returning id into container;
      insert into surveys(quiz_id,title,form_type,thank_you_message)
        values(container,p_data->>'name','feedback','Cảm ơn bạn! Mời bạn quay nhận quà.') returning * into s;
      insert into survey_questions(survey_id,position,type,text,required) values(s.id,0,'text','Họ và tên',true);
      insert into survey_questions(survey_id,position,type,text,required) values(s.id,1,'phone','Số điện thoại',true) returning id into q;
      insert into survey_questions(survey_id,position,type,text,required) values(s.id,2,'text','Đơn vị / Công ty',false);
    end if;
    insert into prize_campaigns(survey_id,phone_question_id,name,is_demo,starts_at,ends_at,created_by)
      values(s.id,q,p_data->>'name',coalesce((p_data->>'is_demo')::boolean,true),(p_data->>'starts_at')::timestamptz,(p_data->>'ends_at')::timestamptz,p_actor) returning * into c;
    update surveys set prize_campaign_id=c.id where id=s.id;
  else
    select * into c from prize_campaigns where id=p_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if p_action = 'redeem' then
      if not c.track_redemption then raise exception 'REDEMPTION_DISABLED'; end if;
      update prize_entries set redeemed_at=now(),redeemed_by=p_actor
        where id=(p_data->>'entry_id')::uuid and campaign_id=c.id and prize_id is not null and redeemed_at is null;
      if not found and not exists(select 1 from prize_entries where id=(p_data->>'entry_id')::uuid and campaign_id=c.id and redeemed_at is not null)
        then raise exception 'NOT_FOUND'; end if;
      return c.id;
    end if;
    if p_action <> 'save' then raise exception 'BAD_ACTION'; end if;
    if (p_data->>'revision')::integer is distinct from c.revision then raise exception 'STALE_REVISION'; end if;
    update prize_campaigns set name=p_data->>'name',status=p_data->>'status',
      starts_at=(p_data->>'starts_at')::timestamptz,ends_at=(p_data->>'ends_at')::timestamptz,
      accent_color=p_data->>'accent_color',banner_url=p_data->>'banner_url',instructions=p_data->>'instructions',
      track_redemption=(p_data->>'track_redemption')::boolean,revision=revision+1 where id=c.id;
  end if;
  if jsonb_array_length(p_data->'items') not between 1 and 12 then raise exception 'INVALID_ITEMS'; end if;
  -- Once someone has registered, keep stable prize IDs and never remove history.
  if exists(select 1 from prize_entries where campaign_id=c.id) and exists(
    select 1 from prize_items pi where pi.campaign_id=c.id and not exists(
      select 1 from jsonb_array_elements(p_data->'items') v where v->>'id'=pi.id::text)) then raise exception 'PRIZES_LOCKED'; end if;
  delete from prize_items pi where pi.campaign_id=c.id and not exists(
    select 1 from jsonb_array_elements(p_data->'items') v where v->>'id'=pi.id::text);
  for item in select value from jsonb_array_elements(p_data->'items') loop
    new_id := coalesce(nullif(item->>'id','')::uuid,gen_random_uuid());
    select * into old_item from prize_items where id=new_id;
    if found and old_item.campaign_id<>c.id then raise exception 'INVALID_ITEMS'; end if;
    used := coalesce(old_item.total-old_item.remaining,0);
    n := (item->>'total')::integer;
    if n<used then raise exception 'BELOW_DISTRIBUTED'; end if;
    insert into prize_items(id,campaign_id,name,color,total,remaining,position)
      values(new_id,c.id,item->>'name',item->>'color',n,n-used,ordinal)
      on conflict(id) do update set name=excluded.name,color=excluded.color,total=excluded.total,remaining=excluded.remaining,position=excluded.position;
    ordinal := ordinal+1;
  end loop;
  return c.id;
end;
$$;

create or replace function prize_draw_register(p_id uuid,p_hash text,p_phone text,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype; e prize_entries%rowtype; response uuid; s surveys%rowtype;
begin
  select * into c from prize_campaigns where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into e from prize_entries where campaign_id=c.id and token_hash=p_hash;
  if found then return to_jsonb(e); end if;
  if exists(select 1 from prize_entries where campaign_id=c.id and phone=p_phone) then raise exception 'PHONE_USED'; end if;
  if c.status<>'active' then raise exception 'NOT_ACTIVE'; end if;
  if not c.is_demo and (now()<c.starts_at or now()>=c.ends_at) then raise exception 'OUTSIDE_WINDOW'; end if;
  if not exists(select 1 from prize_items where campaign_id=c.id and remaining>0) then raise exception 'SOLD_OUT'; end if;
  select * into s from surveys where id=c.survey_id;
  if s.is_closed or s.close_at<=now() then raise exception 'FORM_CLOSED'; end if;
  if not exists(select 1 from survey_questions where id=c.phone_question_id and survey_id=c.survey_id and type='phone' and required and show_if is null)
    or p_answers->>c.phone_question_id::text is distinct from p_phone then raise exception 'PHONE_QUESTION_INVALID'; end if;
  insert into survey_responses(survey_id,answers) values(c.survey_id,p_answers) returning id into response;
  insert into prize_entries(campaign_id,response_id,phone,token_hash,answers)
    values(c.id,response,p_phone,p_hash,p_answers) returning * into e;
  return to_jsonb(e);
end;
$$;

create or replace function prize_draw_spin(p_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype; e prize_entries%rowtype; p prize_items%rowtype; total_left bigint; ticket bigint;
begin
  -- Same campaign lock used by registration, stock edits and redemption.
  select * into c from prize_campaigns where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into e from prize_entries where campaign_id=c.id and token_hash=p_hash for update;
  if not found then raise exception 'REGISTRATION_REQUIRED'; end if;
  if e.prize_id is not null then return to_jsonb(e); end if;
  if c.status<>'active' then raise exception 'NOT_ACTIVE'; end if;
  if not c.is_demo and (now()<c.starts_at or now()>=c.ends_at) then raise exception 'OUTSIDE_WINDOW'; end if;
  select sum(remaining) into total_left from prize_items where campaign_id=c.id;
  if coalesce(total_left,0)=0 then raise exception 'SOLD_OUT'; end if;
  ticket := floor(random()*total_left)::bigint;
  select pi.* into p from prize_items pi join (
    select id,sum(remaining) over(order by position,id) cumulative from prize_items where campaign_id=c.id and remaining>0
  ) weighted on weighted.id=pi.id where weighted.cumulative>ticket order by pi.position,pi.id limit 1;
  update prize_items set remaining=remaining-1 where id=p.id;
  update prize_entries set prize_id=p.id,prize_name=p.name,prize_color=p.color,drawn_at=now() where id=e.id returning * into e;
  return to_jsonb(e);
end;
$$;

revoke all on function prize_draw_admin(text,uuid,jsonb,text) from public,anon,authenticated;
revoke all on function prize_draw_register(uuid,text,text,jsonb) from public,anon,authenticated;
revoke all on function prize_draw_spin(uuid,text) from public,anon,authenticated;
grant execute on function prize_draw_admin(text,uuid,jsonb,text) to service_role;
grant execute on function prize_draw_register(uuid,text,text,jsonb) to service_role;
grant execute on function prize_draw_spin(uuid,text) to service_role;
notify pgrst, 'reload schema';

-- Standalone prize registration. Copy configuration once, preserve all entries and
-- awards, and release legacy CME forms so their normal deletion works again.
-- No legacy survey, question, response or container is deleted by this migration.
alter table prize_campaigns add column if not exists form_fields jsonb;
alter table prize_campaigns add column if not exists form_title text not null default 'Đăng ký nhận quà';
alter table prize_campaigns add column if not exists form_description text not null default 'Điền thông tin để nhận một lượt quay và khám phá phần quà dành cho bạn.';
alter table prize_campaigns add column if not exists thank_you_message text not null default 'Cảm ơn bạn! Lượt quay của bạn đã sẵn sàng.';
alter table prize_campaigns add column if not exists legacy_form_id uuid;
alter table prize_campaigns add column if not exists deleted_at timestamptz;
do $$begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='prize_items' and column_name='image_url') then
    alter table prize_items add column image_url text not null default '';
    -- Supply illustrations once for unchanged demo gifts; never restore removed images.
    update prize_items p set image_url='/prize-draw/gifts/' || case p.name
      when 'Bình nước' then 'bottle.svg' when 'Túi vải' then 'bag.svg'
      when 'Ô cầm tay' then 'umbrella.svg' when 'Bộ quà đặc biệt' then 'gift.svg' end
    from prize_campaigns c where c.id=p.campaign_id and c.is_demo
      and p.name in ('Bình nước','Túi vải','Ô cầm tay','Bộ quà đặc biệt');
  end if;
end$$;
alter table prize_entries add column if not exists prize_image_url text;
alter table prize_campaigns alter column survey_id drop not null;
-- Campaigns now open/close manually. Retain historical dates without enforcing them.
alter table prize_campaigns alter column starts_at drop not null;
alter table prize_campaigns alter column ends_at drop not null;
alter table prize_campaigns drop constraint if exists prize_campaigns_survey_id_fkey;
alter table prize_campaigns drop constraint if exists prize_campaigns_phone_question_id_fkey;
alter table prize_entries drop constraint if exists prize_entries_response_id_fkey;
drop trigger if exists guard_prize_survey on surveys;
drop trigger if exists guard_prize_question on survey_questions;
drop policy if exists prize_response_boundary on survey_responses;
drop function if exists guard_prize_form();
drop function if exists is_prize_form(uuid);

update prize_campaigns c set
  form_fields=coalesce((select jsonb_agg(to_jsonb(q)-'survey_id' order by q.position) from survey_questions q where q.survey_id=c.survey_id),'[]'::jsonb),
  form_title=s.title,thank_you_message=coalesce(nullif(s.thank_you_message,''),c.thank_you_message),
  banner_url=coalesce(nullif(c.banner_url,''),s.banner_url,''),legacy_form_id=c.survey_id
from surveys s where s.id=c.survey_id and c.form_fields is null;
update surveys s set prize_campaign_id=null from prize_campaigns c where s.prize_campaign_id=c.id and c.form_fields is not null;
update prize_campaigns set survey_id=null where form_fields is not null;
alter table prize_campaigns alter column form_fields set not null;
create unique index if not exists prize_campaigns_legacy_form on prize_campaigns(legacy_form_id) where legacy_form_id is not null;

-- Keep archived CME response copies private after detaching. Admins can still
-- remove the old form; the independent entry/award ledger survives that deletion.
create or replace function is_prize_form(p_survey uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from prize_campaigns where legacy_form_id=p_survey);
$$;
revoke all on function is_prize_form(uuid) from public;
grant execute on function is_prize_form(uuid) to anon, authenticated, service_role;
create policy prize_response_boundary on survey_responses as restrictive for all to anon, authenticated
  using (not is_prize_form(survey_id) or can_manage_forms())
  with check (not is_prize_form(survey_id) or can_manage_forms());

-- Image writes go through the permission-checked server. Public reads are images only.
do $$begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('prize-assets','prize-assets',true,5242880,array['image/webp'])
      on conflict(id) do nothing;
  end if;
end$$;

create or replace function prize_draw_admin(p_action text, p_id uuid, p_data jsonb, p_actor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c prize_campaigns%rowtype; q uuid; fields jsonb;
  item jsonb; old_item prize_items%rowtype; new_id uuid; n integer; used integer; ordinal integer := 0;
begin
  if p_action = 'create' then
    q := gen_random_uuid();
    fields := jsonb_build_array(
      jsonb_build_object('id',gen_random_uuid(),'position',0,'type','text','text','Họ và tên','required',true,'allow_multiple',false,'options',null,'show_if',null),
      jsonb_build_object('id',q,'position',1,'type','phone','text','Số điện thoại','required',true,'allow_multiple',false,'options',null,'show_if',null),
      jsonb_build_object('id',gen_random_uuid(),'position',2,'type','text','text','Đơn vị / Công ty','required',false,'allow_multiple',false,'options',null,'show_if',null));
    insert into prize_campaigns(phone_question_id,name,is_demo,created_by,form_fields,form_title)
      values(q,p_data->>'name',coalesce((p_data->>'is_demo')::boolean,true),p_actor,fields,'Đăng ký nhận quà') returning * into c;
  else
    select * into c from prize_campaigns where id=p_id for update;
    if not found or c.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    if p_action = 'delete' then
      if (p_data->>'revision')::integer is distinct from c.revision then raise exception 'STALE_REVISION'; end if;
      update prize_campaigns set deleted_at=now(),status='closed',revision=revision+1 where id=c.id;
      return c.id;
    end if;
    if p_action = 'redeem' then
      if not c.track_redemption then raise exception 'REDEMPTION_DISABLED'; end if;
      update prize_entries set redeemed_at=now(),redeemed_by=p_actor
        where id=(p_data->>'entry_id')::uuid and campaign_id=c.id and prize_id is not null and redeemed_at is null;
      if not found and not exists(select 1 from prize_entries where id=(p_data->>'entry_id')::uuid and campaign_id=c.id and redeemed_at is not null)
        then raise exception 'NOT_FOUND'; end if;
      return c.id;
    end if;
    if p_action <> 'save' then raise exception 'BAD_ACTION'; end if;
    if (p_data->>'revision')::integer is distinct from c.revision then raise exception 'STALE_REVISION'; end if;
    fields := coalesce(p_data->'form_fields',c.form_fields);
    if jsonb_typeof(fields)<>'array' or jsonb_array_length(fields) not between 1 and 30 then raise exception 'INVALID_FORM'; end if;
    if not exists(select 1 from jsonb_array_elements(fields) f where f->>'id'=c.phone_question_id::text and f->>'type'='phone' and f->>'required'='true' and coalesce(f->'show_if','null'::jsonb)='null'::jsonb) then raise exception 'PHONE_QUESTION_INVALID'; end if;
    if fields is distinct from c.form_fields and exists(select 1 from prize_entries where campaign_id=c.id) then raise exception 'FORM_LOCKED'; end if;
    update prize_campaigns set form_fields=fields,form_title=coalesce(p_data->>'form_title',c.form_title),
      form_description=coalesce(p_data->>'form_description',c.form_description),
      thank_you_message=coalesce(p_data->>'thank_you_message',c.thank_you_message),name=p_data->>'name',status=p_data->>'status',
      accent_color=p_data->>'accent_color',banner_url=p_data->>'banner_url',instructions=p_data->>'instructions',
      track_redemption=(p_data->>'track_redemption')::boolean,revision=revision+1 where id=c.id;
  end if;
  if jsonb_array_length(p_data->'items') not between 1 and 12 then raise exception 'INVALID_ITEMS'; end if;
  -- Once someone has registered, keep stable prize IDs and never remove history.
  if exists(select 1 from prize_entries where campaign_id=c.id) and exists(
    select 1 from prize_items pi where pi.campaign_id=c.id and not exists(
      select 1 from jsonb_array_elements(p_data->'items') v where v->>'id'=pi.id::text)) then raise exception 'PRIZES_LOCKED'; end if;
  delete from prize_items pi where pi.campaign_id=c.id and not exists(
    select 1 from jsonb_array_elements(p_data->'items') v where v->>'id'=pi.id::text);
  for item in select value from jsonb_array_elements(p_data->'items') loop
    new_id := coalesce(nullif(item->>'id','')::uuid,gen_random_uuid());
    select * into old_item from prize_items where id=new_id;
    if found and old_item.campaign_id<>c.id then raise exception 'INVALID_ITEMS'; end if;
    used := coalesce(old_item.total-old_item.remaining,0);
    n := (item->>'total')::integer;
    if n<used then raise exception 'BELOW_DISTRIBUTED'; end if;
    insert into prize_items(id,campaign_id,name,color,image_url,total,remaining,position)
      values(new_id,c.id,item->>'name',item->>'color',coalesce(item->>'image_url',''),n,n-used,ordinal)
      on conflict(id) do update set name=excluded.name,color=excluded.color,image_url=excluded.image_url,total=excluded.total,remaining=excluded.remaining,position=excluded.position;
    ordinal := ordinal+1;
  end loop;
  return c.id;
end;
$$;

create or replace function prize_draw_register(p_id uuid,p_hash text,p_phone text,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype; e prize_entries%rowtype;
begin
  select * into c from prize_campaigns where id=p_id for update;
  if not found or c.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
  select * into e from prize_entries where campaign_id=c.id and token_hash=p_hash;
  if found then return to_jsonb(e); end if;
  if exists(select 1 from prize_entries where campaign_id=c.id and phone=p_phone) then raise exception 'PHONE_USED'; end if;
  if c.status<>'active' then raise exception 'NOT_ACTIVE'; end if;
  if not exists(select 1 from prize_items where campaign_id=c.id and remaining>0) then raise exception 'SOLD_OUT'; end if;
  if p_answers->>c.phone_question_id::text is distinct from p_phone then raise exception 'PHONE_QUESTION_INVALID'; end if;
  insert into prize_entries(campaign_id,phone,token_hash,answers)
    values(c.id,p_phone,p_hash,p_answers) returning * into e;
  return to_jsonb(e);
end;
$$;

create or replace function prize_draw_spin(p_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype; e prize_entries%rowtype; p prize_items%rowtype; total_left bigint; ticket bigint;
begin
  -- Same campaign lock used by registration, stock edits and redemption.
  select * into c from prize_campaigns where id=p_id for update;
  if not found or c.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
  select * into e from prize_entries where campaign_id=c.id and token_hash=p_hash for update;
  if not found then raise exception 'REGISTRATION_REQUIRED'; end if;
  if e.prize_id is not null then return to_jsonb(e); end if;
  if c.status<>'active' then raise exception 'NOT_ACTIVE'; end if;
  select sum(remaining) into total_left from prize_items where campaign_id=c.id;
  if coalesce(total_left,0)=0 then raise exception 'SOLD_OUT'; end if;
  ticket := floor(random()*total_left)::bigint;
  select pi.* into p from prize_items pi join (
    select id,sum(remaining) over(order by position,id) cumulative from prize_items where campaign_id=c.id and remaining>0
  ) weighted on weighted.id=pi.id where weighted.cumulative>ticket order by pi.position,pi.id limit 1;
  update prize_items set remaining=remaining-1 where id=p.id;
  update prize_entries set prize_id=p.id,prize_name=p.name,prize_color=p.color,prize_image_url=p.image_url,drawn_at=now() where id=e.id returning * into e;
  return to_jsonb(e);
end;
$$;

revoke all on function prize_draw_admin(text,uuid,jsonb,text) from public,anon,authenticated;
revoke all on function prize_draw_register(uuid,text,text,jsonb) from public,anon,authenticated;
revoke all on function prize_draw_spin(uuid,text) from public,anon,authenticated;
grant execute on function prize_draw_admin(text,uuid,jsonb,text) to service_role;
grant execute on function prize_draw_register(uuid,text,text,jsonb) to service_role;
grant execute on function prize_draw_spin(uuid,text) to service_role;
notify pgrst, 'reload schema';

-- Bind API validation to the configuration revision under the same campaign lock.
create or replace function prize_draw_register_current(p_id uuid,p_hash text,p_phone text,p_answers jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c prize_campaigns%rowtype; e prize_entries%rowtype;
begin
  select * into c from prize_campaigns where id=p_id for update;
  if not found or c.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
  select * into e from prize_entries where campaign_id=c.id and token_hash=p_hash;
  if found then return to_jsonb(e); end if;
  if p_revision is distinct from c.revision then raise exception 'STALE_REVISION'; end if;
  return prize_draw_register(p_id,p_hash,p_phone,p_answers);
end;
$$;
revoke all on function prize_draw_register_current(uuid,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function prize_draw_register_current(uuid,text,text,jsonb,integer) to service_role;

-- ============================================================
--  EVENT MINI-GAME HUB — "Mini-game sự kiện"
--  3-game hub (Quiz / Săn Lì Xì Online / Thử Tài Ghi Nhớ)
--  sharing one Employee ID per campaign and one unified Leaderboard.
--  Idempotent and safe to re-run on existing installations.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. BẢNG: event_game_campaigns (chiến dịch mini-game sự kiện)
-- ------------------------------------------------------------
create table if not exists public.event_game_campaigns (
  id                   uuid primary key default gen_random_uuid(),
  code                 text not null unique,
  title                text not null,
  subtitle             text not null default '',
  description          text not null default '',
  status               text not null default 'draft'
                         check (status in ('draft', 'open', 'paused', 'closed')),
  identity_mode        text not null default 'hybrid'
                         check (identity_mode in ('whitelist', 'open', 'hybrid')),
  identity_label       text not null default 'Mã nhân viên',
  identity_placeholder text not null default 'VD: MDT001',
  require_full_name    boolean not null default true,
  require_department   boolean not null default false,
  theme                jsonb not null default '{}'::jsonb,
  settings             jsonb not null default '{}'::jsonb,
  owner_email          text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint event_game_campaigns_code_format check (
    code = upper(code)
    and code ~ '^[A-Z0-9-]{3,24}$'
  ),
  constraint event_game_campaigns_title_nonempty check (char_length(trim(title)) > 0),
  constraint event_game_campaigns_theme_object check (jsonb_typeof(theme) = 'object'),
  constraint event_game_campaigns_settings_object check (jsonb_typeof(settings) = 'object')
);

create index if not exists idx_event_game_campaigns_status
  on public.event_game_campaigns (status, created_at desc);

-- ------------------------------------------------------------
-- 2. BẢNG: event_game_stations (các trạm mini-game trong chiến dịch)
-- ------------------------------------------------------------
create table if not exists public.event_game_stations (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.event_game_campaigns(id) on delete cascade,
  slug        text not null,
  title       text not null,
  subtitle    text not null default '',
  game_type   text not null check (game_type in ('quiz', 'lucky_envelope', 'memory_quiz')),
  sort_order  integer not null default 0,
  status      text not null default 'open' check (status in ('open', 'paused', 'closed')),
  opens_at    timestamptz,
  closes_at   timestamptz,
  config      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint event_game_stations_slug_format check (
    slug = lower(slug)
    and slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'
  ),
  constraint event_game_stations_title_nonempty check (char_length(trim(title)) > 0),
  constraint event_game_stations_config_object check (jsonb_typeof(config) = 'object'),
  constraint event_game_stations_window_check check (
    opens_at is null or closes_at is null or closes_at > opens_at
  ),
  constraint uq_event_game_stations_campaign_slug unique (campaign_id, slug)
);

create index if not exists idx_event_game_stations_campaign_order
  on public.event_game_stations (campaign_id, sort_order, id);

-- ------------------------------------------------------------
-- 3. BẢNG: event_game_players (người chơi / danh sách đối chiếu Excel)
-- ------------------------------------------------------------
create table if not exists public.event_game_players (
  id                 uuid primary key default gen_random_uuid(),
  campaign_id        uuid not null references public.event_game_campaigns(id) on delete cascade,
  employee_code      text not null,
  raw_employee_code  text not null default '',
  full_name          text not null default '',
  department         text not null default '',
  email              text not null default '',
  phone              text not null default '',
  roster_imported    boolean not null default false,
  roster_matched     boolean not null default false,
  reconcile_status   text not null default 'pending'
                       check (reconcile_status in ('pending', 'matched', 'unmatched', 'verified')),
  reconcile_note     text not null default '',
  session_token_hash text,
  base_points        integer not null default 0,
  multiplier         numeric(6,2) not null default 1.00,
  total_score        integer not null default 0,
  total_elapsed_ms   integer not null default 0,
  games_completed    integer not null default 0,
  last_active_at     timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint event_game_players_code_nonempty check (
    char_length(trim(employee_code)) between 1 and 64
  ),
  constraint event_game_players_multiplier_pos check (multiplier > 0),
  constraint uq_event_game_players_campaign_code unique (campaign_id, employee_code)
);

create index if not exists idx_event_game_players_campaign
  on public.event_game_players (campaign_id);

create index if not exists idx_event_game_players_leaderboard
  on public.event_game_players (campaign_id, total_score desc, total_elapsed_ms asc, created_at asc);

create index if not exists idx_event_game_players_reconcile
  on public.event_game_players (campaign_id, reconcile_status);

create index if not exists idx_event_game_players_token
  on public.event_game_players (campaign_id, session_token_hash)
  where session_token_hash is not null;

-- ------------------------------------------------------------
-- 4. BẢNG: event_game_attempts (lượt chơi từng trạm, chống F5 / chơi lại)
-- ------------------------------------------------------------
create table if not exists public.event_game_attempts (
  id                  uuid primary key default gen_random_uuid(),
  campaign_id         uuid not null references public.event_game_campaigns(id) on delete cascade,
  station_id          uuid not null references public.event_game_stations(id) on delete cascade,
  player_id           uuid not null references public.event_game_players(id) on delete cascade,
  status              text not null default 'in_progress'
                        check (status in ('observing', 'in_progress', 'completed')),
  current_index       integer not null default 0 check (current_index >= 0),
  question_started_at timestamptz,
  observe_started_at  timestamptz,
  observe_ends_at     timestamptz,
  answers             jsonb not null default '[]'::jsonb
                        check (jsonb_typeof(answers) = 'array'),
  correct_count       integer not null default 0 check (correct_count >= 0),
  total_questions     integer not null default 0 check (total_questions >= 0),
  raw_points          integer not null default 0 check (raw_points >= 0),
  multiplier_value    numeric(6,2) check (multiplier_value is null or multiplier_value > 0),
  reward_result       jsonb check (reward_result is null or jsonb_typeof(reward_result) = 'object'),
  total_elapsed_ms    integer not null default 0 check (total_elapsed_ms >= 0),
  started_at          timestamptz not null default now(),
  completed_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint uq_event_game_attempts_station_player unique (station_id, player_id)
);

create index if not exists idx_event_game_attempts_campaign
  on public.event_game_attempts (campaign_id, station_id);

create index if not exists idx_event_game_attempts_player
  on public.event_game_attempts (player_id, station_id);

create index if not exists idx_event_game_attempts_station_status
  on public.event_game_attempts (station_id, status);

-- ------------------------------------------------------------
-- 5. STORAGE BUCKET: event-game-assets
--    Public read for logos & memory-quiz artwork; writes strictly
--    through permission-checked server API via service_role.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'event-game-assets',
      'event-game-assets',
      true,
      6291456,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- ------------------------------------------------------------
-- 6. STRICT RLS & ZERO ANON EXPOSURE
--    All public gameplay accesses go through service_role APIs.
-- ------------------------------------------------------------
alter table public.event_game_campaigns enable row level security;
alter table public.event_game_stations  enable row level security;
alter table public.event_game_players   enable row level security;
alter table public.event_game_attempts  enable row level security;

revoke all on public.event_game_campaigns,
              public.event_game_stations,
              public.event_game_players,
              public.event_game_attempts from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.event_game_campaigns,
                  public.event_game_stations,
                  public.event_game_players,
                  public.event_game_attempts from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.event_game_campaigns,
                 public.event_game_stations,
                 public.event_game_players,
                 public.event_game_attempts to service_role;
  end if;
end $$;

-- event_game_campaigns policies (wrapped in SELECT for initPlan caching)
drop policy if exists "admin members read event game campaigns" on public.event_game_campaigns;
create policy "admin members read event game campaigns" on public.event_game_campaigns
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event game campaigns" on public.event_game_campaigns;
create policy "admins write event game campaigns" on public.event_game_campaigns
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- event_game_stations policies
drop policy if exists "admin members read event game stations" on public.event_game_stations;
create policy "admin members read event game stations" on public.event_game_stations
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event game stations" on public.event_game_stations;
create policy "admins write event game stations" on public.event_game_stations
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- event_game_players policies
drop policy if exists "admin members read event game players" on public.event_game_players;
create policy "admin members read event game players" on public.event_game_players
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event game players" on public.event_game_players;
create policy "admins write event game players" on public.event_game_players
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- event_game_attempts policies
drop policy if exists "admin members read event game attempts" on public.event_game_attempts;
create policy "admin members read event game attempts" on public.event_game_attempts
  for select to authenticated
  using ((select public.is_admin_member()));

drop policy if exists "admins write event game attempts" on public.event_game_attempts;
create policy "admins write event game attempts" on public.event_game_attempts
  for all to authenticated
  using ((select public.can_manage_forms()))
  with check ((select public.can_manage_forms()));

-- ------------------------------------------------------------
-- 7. RPC 1: event_games_recompute_player_score(p_player_id uuid)
--    Atomically locks player row and recomputes base_points,
--    multiplier, total_score, total_elapsed_ms, games_completed,
--    and last_active_at across all in_progress/completed attempts.
--    Mirrors TypeScript recomputeScoreFromAttempts() identically.
-- ------------------------------------------------------------
create or replace function public.event_games_recompute_player_score(
  p_player_id uuid
)
returns public.event_game_players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player                public.event_game_players%rowtype;
  v_base_points           integer := 0;
  v_total_elapsed_ms      integer := 0;
  v_games_completed       integer := 0;
  v_display_multiplier    numeric := 1.00;
  v_all_points_multiplier numeric := 1.00;
  v_running_total         numeric := 0;
  v_total_score           integer := 0;
  v_last_active           timestamptz;
  v_rec                   record;
  v_m                     numeric;
begin
  select *
    into v_player
    from public.event_game_players
   where id = p_player_id
   for update;

  if not found then
    raise exception 'PLAYER_NOT_FOUND';
  end if;

  for v_rec in
    with player_attempts as (
      select
        s.sort_order,
        greatest(0, coalesce(a.raw_points, 0))::integer as raw_points,
        greatest(0, coalesce(a.total_elapsed_ms, 0))::integer as elapsed_ms,
        (a.status = 'completed') as is_completed,
        case
          when a.multiplier_value is not null and a.multiplier_value > 0
            then a.multiplier_value::numeric
          else null
        end as mult_val,
        coalesce(nullif(a.reward_result->>'multiplierScope', ''), 'all_points') as mult_scope,
        coalesce(a.completed_at, a.updated_at, a.started_at) as activity_at
      from public.event_game_attempts a
      join public.event_game_stations s
        on s.id = a.station_id
       and s.campaign_id = v_player.campaign_id
      where a.player_id = p_player_id
        and a.status in ('in_progress', 'completed')
    )
    select
      pa.sort_order,
      coalesce(sum(pa.raw_points), 0)::integer as level_raw_points,
      coalesce(sum(pa.elapsed_ms), 0)::integer as level_elapsed_ms,
      count(*) filter (where pa.is_completed)::integer as level_completed,
      max(pa.activity_at) as level_last_active,
      coalesce(
        array_agg(pa.mult_val) filter (where pa.mult_val is not null and pa.mult_scope = 'previous_games'),
        '{}'::numeric[]
      ) as prev_mults,
      coalesce(
        array_agg(pa.mult_val) filter (where pa.mult_val is not null and pa.mult_scope <> 'previous_games'),
        '{}'::numeric[]
      ) as all_mults
    from player_attempts pa
    group by pa.sort_order
    order by pa.sort_order asc
  loop
    v_base_points := v_base_points + v_rec.level_raw_points;
    v_total_elapsed_ms := v_total_elapsed_ms + v_rec.level_elapsed_ms;
    v_games_completed := v_games_completed + v_rec.level_completed;
    if v_rec.level_last_active is not null
       and (v_last_active is null or v_rec.level_last_active > v_last_active) then
      v_last_active := v_rec.level_last_active;
    end if;

    -- Apply previous_games multipliers strictly to points from prior sort_order levels
    if array_length(v_rec.prev_mults, 1) is not null then
      foreach v_m in array v_rec.prev_mults loop
        v_display_multiplier := v_display_multiplier * v_m;
        v_running_total := v_running_total * v_m;
      end loop;
    end if;

    -- Add points earned at this sort_order level
    v_running_total := v_running_total + v_rec.level_raw_points;

    -- Collect all_points multipliers to apply across the full running total
    if array_length(v_rec.all_mults, 1) is not null then
      foreach v_m in array v_rec.all_mults loop
        v_display_multiplier := v_display_multiplier * v_m;
        v_all_points_multiplier := v_all_points_multiplier * v_m;
      end loop;
    end if;
  end loop;

  v_total_score := greatest(0, round(v_running_total * v_all_points_multiplier)::integer);

  update public.event_game_players
     set base_points      = v_base_points,
         multiplier       = least(9999.99, greatest(0.01, round(v_display_multiplier, 2)))::numeric(6,2),
         total_score      = v_total_score,
         total_elapsed_ms = v_total_elapsed_ms,
         games_completed  = v_games_completed,
         last_active_at   = coalesce(v_last_active, last_active_at),
         updated_at       = now()
   where id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

-- ------------------------------------------------------------
-- 8. RPC 2: event_games_draw_envelope(p_station_id uuid, p_player_id uuid)
--    Atomically locks station then player, prevents redraws,
--    enforces per-reward stock caps under the station lock,
--    picks weighted random reward, inserts/completes attempt,
--    and recomputes the player's unified score.
-- ------------------------------------------------------------
create or replace function public.event_games_draw_envelope(
  p_station_id uuid,
  p_player_id  uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_station        public.event_game_stations%rowtype;
  v_player         public.event_game_players%rowtype;
  v_attempt        public.event_game_attempts%rowtype;
  v_total_weight   numeric := 0;
  v_roll           numeric := 0;
  v_picked         jsonb;
  v_now            timestamptz := now();
  v_reward_type    text;
  v_reward_value   numeric;
  v_raw_points     integer := 0;
  v_multiplier_val numeric(6,2);
  v_mult_scope     text;
  v_reward_result  jsonb;
begin
  -- Strict lock ordering: station first, then player (deadlock-free).
  select *
    into v_station
    from public.event_game_stations
   where id = p_station_id
   for update;

  if not found then
    raise exception 'STATION_NOT_FOUND';
  end if;

  select *
    into v_player
    from public.event_game_players
   where id = p_player_id
   for update;

  if not found then
    raise exception 'PLAYER_NOT_FOUND';
  end if;

  if v_station.campaign_id <> v_player.campaign_id then
    raise exception 'CAMPAIGN_MISMATCH';
  end if;

  if v_station.game_type <> 'lucky_envelope' then
    raise exception 'INVALID_STATION_TYPE';
  end if;

  -- Idempotency / anti-redraw check: never redraw once a reward is assigned.
  select *
    into v_attempt
    from public.event_game_attempts
   where station_id = p_station_id
     and player_id = p_player_id
   for update;

  if found and (v_attempt.status = 'completed' or v_attempt.reward_result is not null) then
    return jsonb_build_object(
      'alreadyDrawn', true,
      'attempt', to_jsonb(v_attempt),
      'player', to_jsonb(v_player)
    );
  end if;

  -- Compute total eligible weight among in-stock rewards.
  with used_counts as (
    select
      a.reward_result->>'rewardId' as reward_id,
      count(*)::integer as used
    from public.event_game_attempts a
    where a.station_id = p_station_id
      and a.status = 'completed'
      and a.reward_result is not null
    group by 1
  ),
  eligible as (
    select
      elem as reward,
      ordinality as pos,
      (elem->>'weight')::numeric as weight
    from jsonb_array_elements(coalesce(v_station.config->'rewards', '[]'::jsonb))
         with ordinality as r(elem, ordinality)
    left join used_counts u on u.reward_id = (elem->>'id')
    where coalesce((elem->>'weight')::numeric, 0) > 0
      and (
        elem->'maxStock' is null
        or elem->'maxStock' = 'null'::jsonb
        or nullif(trim(elem->>'maxStock'), '') is null
        or coalesce(u.used, 0) < (elem->>'maxStock')::integer
      )
  )
  select coalesce(sum(weight), 0)
    into v_total_weight
    from eligible;

  if v_total_weight <= 0 then
    raise exception 'NO_REWARD_AVAILABLE';
  end if;

  v_roll := random() * v_total_weight;

  with used_counts as (
    select
      a.reward_result->>'rewardId' as reward_id,
      count(*)::integer as used
    from public.event_game_attempts a
    where a.station_id = p_station_id
      and a.status = 'completed'
      and a.reward_result is not null
    group by 1
  ),
  eligible as (
    select
      elem as reward,
      ordinality as pos,
      (elem->>'weight')::numeric as weight
    from jsonb_array_elements(coalesce(v_station.config->'rewards', '[]'::jsonb))
         with ordinality as r(elem, ordinality)
    left join used_counts u on u.reward_id = (elem->>'id')
    where coalesce((elem->>'weight')::numeric, 0) > 0
      and (
        elem->'maxStock' is null
        or elem->'maxStock' = 'null'::jsonb
        or nullif(trim(elem->>'maxStock'), '') is null
        or coalesce(u.used, 0) < (elem->>'maxStock')::integer
      )
  ),
  weighted as (
    select
      reward,
      pos,
      sum(weight) over (order by pos) as cumulative
    from eligible
  )
  select reward
    into v_picked
    from weighted
   where cumulative > v_roll
   order by pos asc
   limit 1;

  -- Floating-point boundary fallback: select last eligible reward.
  if v_picked is null then
    with used_counts as (
      select
        a.reward_result->>'rewardId' as reward_id,
        count(*)::integer as used
      from public.event_game_attempts a
      where a.station_id = p_station_id
        and a.status = 'completed'
        and a.reward_result is not null
      group by 1
    ),
    eligible as (
      select
        elem as reward,
        ordinality as pos
      from jsonb_array_elements(coalesce(v_station.config->'rewards', '[]'::jsonb))
           with ordinality as r(elem, ordinality)
      left join used_counts u on u.reward_id = (elem->>'id')
      where coalesce((elem->>'weight')::numeric, 0) > 0
        and (
          elem->'maxStock' is null
          or elem->'maxStock' = 'null'::jsonb
          or nullif(trim(elem->>'maxStock'), '') is null
          or coalesce(u.used, 0) < (elem->>'maxStock')::integer
        )
    )
    select reward
      into v_picked
      from eligible
     order by pos desc
     limit 1;
  end if;

  if v_picked is null then
    raise exception 'NO_REWARD_AVAILABLE';
  end if;

  v_reward_type := coalesce(v_picked->>'type', 'points');
  v_reward_value := coalesce((v_picked->>'value')::numeric, 0);

  if v_reward_type = 'multiplier' then
    v_raw_points := 0;
    v_multiplier_val := least(9999.99, greatest(0.01, round(v_reward_value, 2)))::numeric(6,2);
    v_mult_scope := coalesce(nullif(v_picked->>'multiplierScope', ''), 'all_points');
  else
    v_reward_type := 'points';
    v_raw_points := greatest(0, round(v_reward_value)::integer);
    v_multiplier_val := null;
    v_mult_scope := null;
  end if;

  v_reward_result := jsonb_build_object(
    'rewardId', v_picked->>'id',
    'label', coalesce(v_picked->>'label', ''),
    'type', v_reward_type,
    'value', v_reward_value,
    'multiplierScope', v_mult_scope,
    'color', v_picked->>'color',
    'drawnAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  if v_attempt.id is not null then
    update public.event_game_attempts
       set status           = 'completed',
           raw_points       = v_raw_points,
           multiplier_value = v_multiplier_val,
           reward_result    = v_reward_result,
           completed_at     = v_now,
           updated_at       = v_now
     where id = v_attempt.id
    returning * into v_attempt;
  else
    insert into public.event_game_attempts (
      campaign_id,
      station_id,
      player_id,
      status,
      current_index,
      answers,
      correct_count,
      total_questions,
      raw_points,
      multiplier_value,
      reward_result,
      total_elapsed_ms,
      started_at,
      completed_at,
      updated_at
    ) values (
      v_station.campaign_id,
      p_station_id,
      p_player_id,
      'completed',
      0,
      '[]'::jsonb,
      0,
      0,
      v_raw_points,
      v_multiplier_val,
      v_reward_result,
      0,
      v_now,
      v_now,
      v_now
    )
    returning * into v_attempt;
  end if;

  v_player := public.event_games_recompute_player_score(p_player_id);

  return jsonb_build_object(
    'alreadyDrawn', false,
    'attempt', to_jsonb(v_attempt),
    'player', to_jsonb(v_player)
  );
end;
$$;

-- Restrict RPC execution strictly to service_role
revoke all on function public.event_games_recompute_player_score(uuid) from public;
revoke all on function public.event_games_draw_envelope(uuid, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.event_games_recompute_player_score(uuid) from anon;
    revoke all on function public.event_games_draw_envelope(uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.event_games_recompute_player_score(uuid) from authenticated;
    revoke all on function public.event_games_draw_envelope(uuid, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.event_games_recompute_player_score(uuid) to service_role;
    grant execute on function public.event_games_draw_envelope(uuid, uuid) to service_role;
  end if;
end $$;

notify pgrst, 'reload schema';
