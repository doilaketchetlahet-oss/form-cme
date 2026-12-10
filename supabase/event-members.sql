-- Per-event portal access control (`event_members`) for Form CME / HSCC Event Portal.
-- Grants scoped access (`manager` | `viewer`) to specific events without granting
-- global system admin privileges (`admin_members`).
--
-- Safe to run multiple times (idempotent).

create extension if not exists pgcrypto;

create table if not exists public.event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager', 'viewer')),
  active boolean not null default true,
  granted_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_event_members_event_email_unique
  on public.event_members (event_id, lower(email));

create index if not exists idx_event_members_email_active
  on public.event_members (lower(email), active);

create index if not exists idx_event_members_event_active
  on public.event_members (event_id, active);

alter table public.event_members enable row level security;

drop policy if exists "event members read own or global admin" on public.event_members;
create policy "event members read own or global admin" on public.event_members
  for select to authenticated
  using (
    lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    or (select public.current_admin_role()) in ('owner', 'admin')
  );

drop policy if exists "owners write event members" on public.event_members;
create policy "owners write event members" on public.event_members
  for all to authenticated
  using ((select public.current_admin_role()) = 'owner')
  with check ((select public.current_admin_role()) = 'owner');

notify pgrst, 'reload schema';
