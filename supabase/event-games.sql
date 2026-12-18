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
