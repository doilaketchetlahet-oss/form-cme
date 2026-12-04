-- Event Landing Pages: modular page builder config, custom domains, primary survey FK,
-- zero-anon RLS hardening, and server-managed asset bucket.
-- Idempotent and safe to run on existing installations. Does not modify existing registrations.

alter table public.events
  add column if not exists description text,
  add column if not exists event_end_date date,
  add column if not exists venue_name text,
  add column if not exists slug text,
  add column if not exists custom_domain text,
  add column if not exists landing_enabled boolean not null default true,
  add column if not exists landing_status text not null default 'draft',
  add column if not exists landing_config jsonb not null default '{}'::jsonb,
  add column if not exists landing_published_config jsonb,
  add column if not exists primary_survey_id uuid,
  add column if not exists landing_published_at timestamptz,
  add column if not exists landing_updated_at timestamptz;

-- Backfill URL-safe ASCII slugs for pre-existing events before adding constraints/unique index.
-- Legacy events stay in 'draft' status until explicitly reviewed and published.
do $$
declare
  rec record;
  raw_ascii text;
  base_slug text;
  candidate text;
  reserved text[] := array[
    'admin', 'api', 'login', 'signup', 's', 'e', 'scan', 'checkin', 'attendees',
    'face-checkin', 'payment', 'prize-draw', 'booth-draw', 'booth-map', 'games',
    'studio', 'flap', 'wish', 'wish-preview', '_next', 'domain-not-found', 'favicon', 'robots', 'sitemap'
  ];
begin
  for rec in
    select id, name
    from public.events
    where slug is null
    order by created_at asc nulls last, id asc
  loop
    raw_ascii := lower(coalesce(rec.name, ''));
    raw_ascii := translate(
      raw_ascii,
      'đàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ',
      'daaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy'
    );
    base_slug := regexp_replace(raw_ascii, '[^a-z0-9]+', '-', 'g');
    base_slug := trim(both '-' from base_slug);
    base_slug := left(base_slug, 72);
    base_slug := trim(both '-' from base_slug);

    if char_length(base_slug) < 3 or base_slug = any(reserved) then
      base_slug := 'su-kien-' || left(replace(rec.id::text, '-', ''), 8);
    end if;

    candidate := base_slug;
    if exists (select 1 from public.events where slug = candidate and id <> rec.id) then
      candidate := left(base_slug, 73) || '-' || left(replace(rec.id::text, '-', ''), 6);
    end if;

    update public.events set slug = candidate where id = rec.id;
  end loop;
end $$;

-- Idempotent constraints (PostgreSQL does not support ADD CONSTRAINT IF NOT EXISTS).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'events_slug_format_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_slug_format_check
      check (
        slug is null or (
          slug = lower(slug)
          and char_length(slug) between 3 and 80
          and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_custom_domain_format_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_custom_domain_format_check
      check (
        custom_domain is null or (
          custom_domain = lower(custom_domain)
          and char_length(custom_domain) <= 253
          and custom_domain ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_landing_status_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_landing_status_check
      check (landing_status in ('draft', 'published'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_landing_config_object_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_landing_config_object_check
      check (jsonb_typeof(landing_config) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_landing_published_config_object_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_landing_published_config_object_check
      check (landing_published_config is null or jsonb_typeof(landing_published_config) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'events_primary_survey_id_fkey'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_primary_survey_id_fkey
      foreign key (primary_survey_id) references public.surveys(id) on delete set null;
  end if;
end $$;

-- Partial, covering, and FK indexes
create unique index if not exists uq_events_slug
  on public.events (slug)
  where slug is not null;

create unique index if not exists uq_events_custom_domain
  on public.events (custom_domain)
  where custom_domain is not null;

-- Index-only scan for Next.js proxy custom-domain resolution
create index if not exists idx_events_published_domain
  on public.events (custom_domain)
  include (slug, id)
  where custom_domain is not null and landing_enabled = true and landing_status = 'published';

create index if not exists idx_events_primary_survey_id
  on public.events (primary_survey_id)
  where primary_survey_id is not null;

-- Strict RLS & zero anon exposure on public.events (protects owner_email, sender config, drafts).
-- Public landing pages are fetched strictly server-side via service_role with a column allowlist.
alter table public.events enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.events from anon;
  end if;
end $$;

drop policy if exists "public read published events" on public.events;

drop policy if exists "admin members read events" on public.events;
create policy "admin members read events" on public.events
  for select to authenticated
  using ((select is_admin_member()));

drop policy if exists "admins write events" on public.events;
create policy "admins write events" on public.events
  for all to authenticated
  using ((select can_manage_forms()))
  with check ((select can_manage_forms()));

-- Server-managed public-read bucket for event landing images and PDF brochures (no SVG, no anon write).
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
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = greatest(coalesce(storage.buckets.file_size_limit, 0), excluded.file_size_limit),
      allowed_mime_types = excluded.allowed_mime_types;
  end if;

  if to_regclass('storage.objects') is not null then
    drop policy if exists "public read event landing assets" on storage.objects;
    create policy "public read event landing assets" on storage.objects
      for select
      using (bucket_id = 'event-landing-assets');
  end if;
end $$;

notify pgrst, 'reload schema';
