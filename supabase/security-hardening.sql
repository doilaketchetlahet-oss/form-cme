-- Whole-site security hardening (idempotent, re-runnable).
-- 1. Restrict survey-uploads DELETE to verified admin managers (can_manage_forms()).
-- 2. Revoke PUBLIC / anon / authenticated EXECUTE on legacy SECURITY DEFINER check-in RPCs.
-- 3. Drop public DELETE on survey_responses and restrict DELETE to admin managers.
-- 4. Guard sensitive payment & check-in columns on survey_responses against unauthorized
--    INSERT/UPDATE tampering (allows service_role, DB maintenance roles, and verified
--    can_manage_forms() admins; blocks anon & non-admin authenticated callers while
--    preserving public registration inserts and non-sensitive attendee edits).

-- 1. Storage bucket DELETE policy: any signed-up non-admin authenticated user must NOT delete files.
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "authenticated delete survey files" on storage.objects;
    create policy "authenticated delete survey files" on storage.objects
      for delete to authenticated
      using (bucket_id = 'survey-uploads' and (select public.can_manage_forms()));
  end if;
end $$;

-- 2. Legacy SECURITY DEFINER session check-in helpers: service_role only.
do $$
begin
  if to_regprocedure('public.checkin_session(uuid, text)') is not null then
    revoke execute on function public.checkin_session(uuid, text) from public, anon, authenticated;
    grant execute on function public.checkin_session(uuid, text) to service_role;
  end if;

  if to_regprocedure('public.uncheckin_session(uuid, text)') is not null then
    revoke execute on function public.uncheckin_session(uuid, text) from public, anon, authenticated;
    grant execute on function public.uncheckin_session(uuid, text) to service_role;
  end if;
end $$;

-- 3. Drop anonymous/public DELETE on survey_responses; restrict to admin managers.
drop policy if exists "public delete survey_responses" on public.survey_responses;
drop policy if exists "admins delete survey_responses" on public.survey_responses;
create policy "admins delete survey_responses" on public.survey_responses
  for delete to authenticated
  using ((select public.can_manage_forms()));

-- 4. Protect payment & check-in columns on survey_responses from anon / non-admin tampering.
create or replace function public.guard_survey_response_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
  new_json jsonb;
  old_json jsonb;
  protected_col text;
  protected_cols constant text[] := array[
    'payment_status',
    'payment_order_code',
    'payment_checkout_url',
    'payment_amount',
    'paid_at',
    'payment_link_id',
    'payment_reference',
    'payment_raw',
    'payment_payer_name',
    'payment_payer_bank',
    'payment_payer_account',
    'payment_transaction_datetime',
    'checked_in',
    'checked_in_at',
    'session_checkins'
  ];
begin
  -- Allow server-side service_role calls, direct database maintenance roles (no PostgREST JWT),
  -- and verified owner/admin sessions (can_manage_forms()).
  if current_user = 'service_role'
     or jwt_role = 'service_role'
     or (jwt_role = '' and current_user in ('postgres', 'supabase_admin'))
     or (jwt_role = 'authenticated' and public.can_manage_forms()) then
    return new;
  end if;

  new_json := to_jsonb(new);

  if tg_op = 'INSERT' then
    if coalesce(new_json ->> 'payment_status', 'not_required') <> 'not_required'
       or (new_json ->> 'payment_order_code') is not null
       or (new_json ->> 'payment_checkout_url') is not null
       or (new_json ->> 'payment_amount') is not null
       or (new_json ->> 'paid_at') is not null
       or (new_json ->> 'payment_link_id') is not null
       or (new_json ->> 'payment_reference') is not null
       or coalesce((new_json ->> 'checked_in')::boolean, false) = true
       or (new_json ->> 'checked_in_at') is not null
       or (
         new_json ? 'session_checkins'
         and new_json -> 'session_checkins' is not null
         and new_json -> 'session_checkins' <> 'null'::jsonb
         and new_json -> 'session_checkins' <> '{}'::jsonb
       ) then
      raise exception 'Sensitive payment or check-in fields cannot be set directly by unauthenticated requests.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE: allow non-sensitive registration fields (answers, hall, email, email_status...)
  -- while blocking anon / non-admin mutations to payment or check-in audit columns.
  old_json := to_jsonb(old);
  foreach protected_col in array protected_cols loop
    if (new_json -> protected_col) is distinct from (old_json -> protected_col) then
      raise exception 'Column % on survey_responses can only be modified by server APIs or administrators.', protected_col
        using errcode = '42501';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_guard_survey_response_sensitive_columns on public.survey_responses;
create trigger trg_guard_survey_response_sensitive_columns
  before insert or update on public.survey_responses
  for each row
  execute function public.guard_survey_response_sensitive_columns();

notify pgrst, 'reload schema';
