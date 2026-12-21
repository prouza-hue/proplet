-- Production data lives outside the public Git tree. Only this metadata and
-- the already released gameplay payloads are visible to the application role.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create table proplet_private.zapletka_editions (
  board_id text primary key,
  pack text not null check (pack in ('easy','hard','master')),
  source_index integer not null check (source_index between 0 and 998),
  issue_date date not null check (issue_date >= date '2026-12-24'),
  payload jsonb not null,
  xp integer generated always as (case pack when 'easy' then 100 when 'hard' then 150 when 'master' then 200 end) stored,
  -- A fixed allowlist prevents later editorial additions changing a running competition.
  december_points integer generated always as (case when (board_id,issue_date) in (
    ('z-easy-001',date '2026-12-24'),
    ('z-easy-003',date '2026-12-24'),
    ('z-hard-002',date '2026-12-24'),
    ('z-hard-006',date '2026-12-24'),
    ('z-master-001',date '2026-12-24'),
    ('z-master-006',date '2026-12-24'),
    ('z-hard-001',date '2026-12-26'),
    ('z-master-003',date '2026-12-28'),
    ('z-easy-002',date '2026-12-30')
  ) then 20 else 0 end) stored,
  unique (pack,source_index),
  check (board_id = 'z-' || pack || '-' || lpad((source_index + 1)::text,3,'0')),
  check ((
    payload->>'id'=board_id and payload->>'pack'=pack
    and (payload->>'sourceIndex')::integer=source_index and (payload->>'published')::date=issue_date
    and jsonb_typeof(payload->'rows')='array' and jsonb_array_length(payload->'rows')=4
    and jsonb_typeof(payload->'accept')='array' and jsonb_array_length(payload->'accept')>0
    and length(payload->>'title')>0 and length(payload->>'answer')>0
  ) is true)
);
alter table proplet_private.zapletka_editions enable row level security;
revoke all on proplet_private.zapletka_editions from public, anon, authenticated, service_role;
grant select on proplet_private.zapletka_editions to service_role;
create policy read_published_zapletka on proplet_private.zapletka_editions
  for select to service_role using (issue_date <= (now() at time zone 'Europe/Prague')::date);

-- No client timestamp or preview calendar may select a future game or credit.
create function proplet_private.zapletka_clock_v1() returns timestamptz
  language sql stable security invoker set search_path = '' as $$ select now() $$;

create function public.proplet_zapletka_catalogue_v1() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with clock as (select (proplet_private.zapletka_clock_v1() at time zone 'Europe/Prague')::date as today)
  select jsonb_build_object(
    'version',1,'serverToday',clock.today,
    'boards',coalesce((
      select jsonb_agg(z.payload || jsonb_build_object('xp',z.xp,'editionPoints',z.december_points)
                       order by z.issue_date,z.source_index,z.board_id)
        from proplet_private.zapletka_editions z
        where z.issue_date <= clock.today
    ),'[]'::jsonb),
    'next',(select min(issue_date) from proplet_private.zapletka_editions where issue_date > clock.today)
  ) from clock
$$;

-- Reuse the gameplay-team snapshot already attached to Spojky rewards. The
-- historical column name stays intact for clients and old league settlements.
create trigger snapshot_zapletka_team before insert on public.account_rewards
for each row when (new.reward_type = 'zapletka')
execute function proplet_private.snapshot_spojky_team_v1();
create index account_rewards_zapletka_granted_idx on public.account_rewards(granted_at)
where reward_type = 'zapletka';

-- Server validates the word boundaries and the winning form before this call.
-- A retry always reports the original grant. Never trust a client-supplied XP value.
create function public.proplet_zapletka_award_v1(p_player uuid, p_board text) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  credited_at timestamptz := proplet_private.zapletka_clock_v1();
  balance integer;
  extra integer;
  was_new boolean;
  earned_at timestamptz;
begin
  select e.xp, e.december_points into balance, extra
    from proplet_private.zapletka_editions e
    where e.board_id=p_board and e.issue_date <= (credited_at at time zone 'Europe/Prague')::date;
  if not found or p_player is null then
    raise exception 'Zápletka dosud není dostupná' using errcode='22023';
  end if;
  insert into public.account_rewards (id, player_id, reward_key, reward_type, puzzle_id, points, granted_at)
    values (gen_random_uuid(),p_player,'zapletka_v1:'||p_board,'zapletka',p_board,balance,credited_at)
    on conflict (player_id,reward_key) do nothing returning granted_at into earned_at;
  was_new := found;
  if not was_new then
    select r.granted_at, r.points into strict earned_at, balance
      from public.account_rewards r
      where r.player_id=p_player and r.reward_key='zapletka_v1:'||p_board
        and r.reward_type='zapletka' and r.puzzle_id=p_board;
  end if;
  return jsonb_build_object('newlyGranted',was_new,'points',balance,'boardId',p_board,
      'grantedAt',earned_at,'monthlyEditionPoints',
      case when earned_at < timestamptz '2027-01-01 00:00 Europe/Prague' then extra else 0 end);
end $$;

revoke all on function proplet_private.zapletka_clock_v1(), public.proplet_zapletka_catalogue_v1(),
  public.proplet_zapletka_award_v1(uuid,text) from public, anon, authenticated;
grant execute on function proplet_private.zapletka_clock_v1(), public.proplet_zapletka_catalogue_v1(),
  public.proplet_zapletka_award_v1(uuid,text) to service_role;

alter table public.monthly_competition_badges
  drop constraint monthly_competition_badges_points_check,
  add constraint monthly_competition_badges_points_check
    check (points between 0 and case when month = date '2026-12-01' then 3830 else 2500 end);

CREATE OR REPLACE FUNCTION public.proplet_rankings_xp_aggregate(p_period_start timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(row_kind text, entity_id text, period_xp bigint, lifetime_xp bigint, badge_count integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with result_points as (
    select
      r.player_id,
      coalesce(sum(r.points), 0)::bigint as lifetime_xp,
      coalesce(
        sum(r.points) filter (
          where r.calm_mode = false
            and (p_period_start is null or r.completed_at >= p_period_start)
        ),
        0
      )::bigint as period_xp
    from public.results r
    group by r.player_id
  ),
  reward_points as (
    select
      a.player_id,
      coalesce(sum(greatest(a.points, 0)), 0)::bigint as lifetime_xp,
      coalesce(
        sum(greatest(a.points, 0)) filter (
          where p_period_start is null or (a.granted_at >= p_period_start and a.reward_key not like 'referral_v1:%')
        ),
        0
      )::bigint as period_xp
    from public.account_rewards a
    group by a.player_id
  ),
  daily_dates as (
    select r.player_id, r.daily_date as played_date
    from public.results r
    where r.mode = 'daily' and r.daily_date is not null
    union
    select s.player_id, s.missed_date as played_date
    from public.streak_rescues s
    where s.status = 'passed'
  ),
  streak_islands as (
    select
      d.player_id,
      d.played_date - (row_number() over (
        partition by d.player_id order by d.played_date
      ))::integer as island
    from daily_dates d
  ),
  streak_lengths as (
    select i.player_id, count(*)::integer as streak_length
    from streak_islands i
    group by i.player_id, i.island
  ),
  longest_streaks as (
    select s.player_id, max(s.streak_length)::integer as longest_streak
    from streak_lengths s
    group by s.player_id
  ),
  badge_counts as (
    select
      s.player_id,
      (
        (s.longest_streak >= 1)::integer
        + (s.longest_streak >= 3)::integer
        + (s.longest_streak >= 5)::integer
        + (s.longest_streak >= 7)::integer
        + (s.longest_streak >= 10)::integer
        + (s.longest_streak >= 14)::integer
        + (s.longest_streak >= 21)::integer
        + (s.longest_streak >= 30)::integer
        + (s.longest_streak >= 50)::integer
        + (s.longest_streak >= 100)::integer
      )::integer as badge_count
    from longest_streaks s
  ),
  player_totals as (
    select
      coalesce(r.player_id, a.player_id) as player_id,
      (coalesce(r.period_xp, 0) + coalesce(a.period_xp, 0))::bigint as period_xp,
      (coalesce(r.lifetime_xp, 0) + coalesce(a.lifetime_xp, 0))::bigint as lifetime_xp
    from result_points r
    full join reward_points a on a.player_id = r.player_id
  ),
  attributed_team_results as (
    select
      r.points,
      case
        when nullif(btrim(r.team_code_at_completion), '') is not null
          and upper(btrim(r.team_code_at_completion)) not like 'SOLO\_%' escape '\'
          then upper(btrim(r.team_code_at_completion))
        when nullif(btrim(p.family_code), '') is not null
          and not (
            p.team_joined_at is null
            and upper(btrim(p.family_code)) like 'SOLO\_%' escape '\'
          )
          and (p.team_joined_at is null or r.completed_at >= p.team_joined_at)
          then upper(btrim(p.family_code))
        else null
      end as team_code
    from public.results r
    join public.players p on p.id = r.player_id
    where r.calm_mode = false
      and (p_period_start is null or r.completed_at >= p_period_start)
    union all
    select a.points, a.spojky_team_code
    from public.account_rewards a
    where a.reward_type in ('spojky','zapletka') and a.spojky_team_code is not null
      and (p_period_start is null or a.granted_at >= p_period_start)
  ),
  team_totals as (
    select t.team_code, sum(t.points)::bigint as period_xp
    from attributed_team_results t
    where t.team_code is not null
    group by t.team_code
  )
  select
    'player'::text as row_kind,
    p.player_id::text as entity_id,
    p.period_xp,
    p.lifetime_xp,
    coalesce(b.badge_count, 0)::integer as badge_count
  from player_totals p
  left join badge_counts b on b.player_id = p.player_id

  union all

  select
    'team'::text as row_kind,
    t.team_code::text as entity_id,
    t.period_xp,
    0::bigint as lifetime_xp,
    0::integer as badge_count
  from team_totals t;
$function$;

CREATE OR REPLACE FUNCTION public.proplet_finalize_team_victories_v1()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_launch date;
  v_week date;
  v_current date := date_trunc('week', now() at time zone 'Europe/Prague')::date;
  v_start timestamptz;
  v_end timestamptz;
  v_standings jsonb;
  v_top bigint;
  v_ties integer;
  v_finalized integer := 0;
  v_award record;
begin
  select launch_date into v_launch from public.team_victory_settings where singleton and enabled;
  if v_launch is null then return jsonb_build_object('enabled', false, 'finalized', 0); end if;
  -- Non-blocking transaction lock: concurrent scheduler retries never double-grant.
  if not pg_try_advisory_xact_lock(873912046502::bigint) then
    return jsonb_build_object('enabled', true, 'finalized', 0, 'busy', true);
  end if;
  -- A scheduler outage can catch up at most eight complete weeks per invocation.
  for v_week in
    select d::date from generate_series(v_launch::timestamp, (v_current - 7)::timestamp, interval '7 days') d
    where not exists (select 1 from public.team_victory_rounds r where r.week_start = d::date)
      and ((d::date + 7)::timestamp at time zone 'Europe/Prague') + interval '10 minutes' <= now()
    order by d limit 8
  loop
    v_start := v_week::timestamp at time zone 'Europe/Prague';
    v_end := (v_week + 7)::timestamp at time zone 'Europe/Prague';
    -- Exact existing ranking attribution, bounded to this completed Prague week.
    with attributed as (
      select r.points,
        case
          when nullif(btrim(r.team_code_at_completion), '') is not null
            and upper(btrim(r.team_code_at_completion)) not like 'SOLO\_%' escape '\'
            then upper(btrim(r.team_code_at_completion))
          when nullif(btrim(p.family_code), '') is not null
            and not (p.team_joined_at is null and upper(btrim(p.family_code)) like 'SOLO\_%' escape '\')
            and (p.team_joined_at is null or r.completed_at >= p.team_joined_at)
            then upper(btrim(p.family_code))
          else null
        end as team_code
      from public.results r join public.players p on p.id = r.player_id
      where r.calm_mode = false and r.completed_at >= v_start and r.completed_at < v_end
      union all
      select a.points, a.spojky_team_code
      from public.account_rewards a
      where a.reward_type in ('spojky','zapletka') and a.spojky_team_code is not null
        and a.granted_at >= v_start and a.granted_at < v_end
    ), totals as (
      select a.team_code, sum(a.points)::bigint as xp from attributed a
      where a.team_code is not null group by a.team_code having sum(a.points) > 0
    ), ranked as (
      select t.team_code, coalesce(nullif(l.public_name, ''), nullif(l.name, ''), t.team_code) as team_name,
        t.xp, rank() over (order by t.xp desc) as rank
      from totals t join public.leagues l on l.code = t.team_code
      where l.public_opt_in = true and (l.public_enabled_at is null or l.public_enabled_at < v_end)
    )
    select coalesce(jsonb_agg(to_jsonb(r) order by r.xp desc, r.team_code), '[]'::jsonb), max(r.xp)
      into v_standings, v_top from ranked r;

    insert into public.team_victory_rounds(week_start, week_end, standings)
      values (v_week, v_week + 7, v_standings);
    select count(*) into v_ties from jsonb_array_elements(v_standings) s
      where (s->>'xp')::bigint = v_top;
    insert into public.team_victory_awards(week_start, team_code, team_name, xp, total_gold, shared_first)
      select v_week, s->>'team_code', s->>'team_name', (s->>'xp')::bigint,
        1 + (select count(*) from public.team_victory_awards a where a.team_code = s->>'team_code'),
        v_ties > 1
      from jsonb_array_elements(v_standings) s where (s->>'xp')::bigint = v_top;
    -- Freeze eligible celebration recipients: membership just before week close.
    -- A new member may view the team's cabinet but cannot claim an old celebration.
    for v_award in select id, team_code from public.team_victory_awards where week_start = v_week loop
      insert into public.team_victory_recipients(award_id, player_id)
        select distinct v_award.id, m.player_id from public.team_memberships m
        join public.players p on p.id = m.player_id
        where upper(btrim(m.team_code)) = v_award.team_code and m.joined_at < v_end
          and (m.left_at is null or m.left_at >= v_end)
        union
        select v_award.id, p.id from public.players p
        where upper(btrim(p.family_code)) = v_award.team_code
          and p.team_joined_at is not null and p.team_joined_at < v_end
          and not exists(select 1 from public.team_memberships m where m.player_id = p.id
            and upper(btrim(m.team_code)) = v_award.team_code)
        on conflict do nothing;
    end loop;
    v_finalized := v_finalized + 1;
  end loop;
  return jsonb_build_object('enabled', true, 'finalized', v_finalized);
end;
$function$;

CREATE OR REPLACE FUNCTION proplet_private.monthly_other_xp_v2(p_month date)
 RETURNS TABLE(player_id uuid, earned_xp bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with month_runs as materialized (
   select player_id, result_command_id, challenge_key, puzzle_id, mode
   from public.puzzle_runs
   where mode in('free','tajenka','daily_special')
     and completed_at >= (p_month::timestamp at time zone 'Europe/Prague')
     and completed_at < ((p_month + interval '1 month') at time zone 'Europe/Prague')
     and completed_at <= public.proplet_monthly_now_v1()
 )
 select credits.player_id, sum(credits.xp)::bigint
 from (
   select pr.player_id,least(greatest(r.points,0),(rc.receipt->>'awardedPoints')::integer) as xp
   from month_runs pr join public.result_commands rc on rc.id=pr.result_command_id and rc.player_id=pr.player_id
   join public.results r on r.player_id=pr.player_id and r.challenge_key=pr.challenge_key and r.puzzle_id=pr.puzzle_id and r.mode=pr.mode
   where rc.committed_at<((p_month+interval '1 month') at time zone 'Europe/Prague')+interval '48 hours'
    and rc.receipt->'firstCompletion'='true'::jsonb
    and coalesce(rc.receipt->'transferredSlot','false'::jsonb)<>'true'::jsonb
    and (rc.receipt->>'awardedPoints')::integer>0 and r.points>0
   union all
   select a.player_id, a.points as xp
   from public.account_rewards a
   where a.reward_type in ('spojky','zapletka')
     and a.granted_at >= (p_month::timestamp at time zone 'Europe/Prague')
     and a.granted_at < ((p_month + interval '1 month') at time zone 'Europe/Prague')
     and a.granted_at <= public.proplet_monthly_now_v1()
 ) credits
 group by credits.player_id
$function$;

CREATE OR REPLACE FUNCTION proplet_private.monthly_editions_v4(p_month date, p_as_of timestamp with time zone)
 RETURNS TABLE(player_id uuid, edition_points integer, stamp_points integer, feature_points integer, rounds jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with rounds(number, first_day, until_day) as (
  values (1,date '2026-12-14',date '2026-12-21'), (2,date '2026-12-21',date '2026-12-28'),
         (3,date '2026-12-28',date '2027-01-01')
), calendar as materialized (
  select c.*, w.number, c.issue_date::timestamp at time zone 'Europe/Prague' as issued_at,
         (c.issue_date+1)::timestamp at time zone 'Europe/Prague' as day_end,
         w.until_day::timestamp at time zone 'Europe/Prague' as round_end
  from proplet_private.monthly_december_editions_v4 c
  join rounds w on c.issue_date >= w.first_day and c.issue_date < w.until_day
  where p_month = date '2026-12-01'
    and c.issue_date::timestamp at time zone 'Europe/Prague' <= p_as_of
), command_runs as materialized (
  select pr.player_id, c.mode, c.puzzle_id, c.number, c.issued_at, c.round_end,
         rc.committed_at as confirmed_at,
         case when c.mode = 'daily_special' then pr.completed_at
              else least(rc.committed_at, s.last_seen, a.completion_received_at) end as finished_at,
         pr.calm_mode, pr.timing_verified, pr.clean_solve, pr.hints_used, pr.elapsed_ms, pr.moves
  from calendar c
  join public.puzzle_runs pr on pr.mode=c.mode and pr.challenge_key=c.challenge_key and pr.puzzle_id=c.puzzle_id
  join public.result_commands rc on rc.id=pr.result_command_id and rc.player_id=pr.player_id
  join public.results r on r.player_id=pr.player_id and r.mode=c.mode
                       and r.challenge_key=c.challenge_key and r.puzzle_id=c.puzzle_id
  -- Tajenka's client time alone cannot establish completion before a deadline.
  -- A matching server-observed finish can predate delivery of the atomic result.
  -- pr already matches the calendar on all three keys. Bind the session to
  -- that single run so PostgreSQL can probe the entire play_sessions_pkey
  -- (actor_key, challenge_key, puzzle_id), not scan each player's history.
  left join public.play_sessions s on c.mode='tajenka' and s.player_id=pr.player_id
            and s.actor_key='p:'||pr.player_id::text and s.mode=pr.mode and s.puzzle_id=pr.puzzle_id
            and s.challenge_key=pr.challenge_key and s.attempt_id=pr.attempt_id and s.finished
            and s.last_seen >= c.issued_at
  left join public.puzzle_attempts a on c.mode='tajenka' and a.id=pr.attempt_id
            and a.player_id=pr.player_id and a.mode=c.mode and a.puzzle_id=c.puzzle_id
            and a.challenge_key=c.challenge_key and a.completed_at is not null
            and a.completion_received_at >= c.issued_at
  where c.mode in ('tajenka','daily_special')
    and rc.receipt->'firstCompletion' = 'true'::jsonb
    and coalesce(rc.receipt->'transferredSlot','false'::jsonb) <> 'true'::jsonb
    and coalesce(rc.receipt->'practice','false'::jsonb) <> 'true'::jsonb
    and rc.committed_at >= c.issued_at and rc.committed_at <= p_as_of
    and rc.committed_at < timestamptz '2027-01-03 00:00 Europe/Prague'
    -- The atomic Extra writer uses the actual session finish on its issue day.
    -- Its existing 24-hour delivery allowance still applies.
    and (c.mode <> 'daily_special' or (pr.completed_at >= c.issued_at and pr.completed_at < c.day_end
                                       and rc.committed_at <= c.day_end + interval '24 hours'))
), clocks as materialized (
  select a.player_id, c.mode, c.puzzle_id, c.number, c.issued_at, c.round_end,
         a.completed_at, a.elapsed_ms, a.hints_used, a.moves
  from calendar c join public.spojky_attempts a on a.board_id=c.puzzle_id
  where c.mode='spojky' and a.completed_at >= c.issued_at
    and a.completed_at <= p_as_of and a.eligible and a.running_since is null
), grants as (
  select a.player_id, c.mode, c.puzzle_id, c.number, c.issued_at, c.round_end,
         a.granted_at as confirmed_at, least(a.granted_at, k.completed_at) as finished_at
  from calendar c
  join public.account_rewards a on a.reward_type='spojky' and a.reward_key='spojky_v1:'||c.puzzle_id
                               and a.puzzle_id=c.puzzle_id and a.points=200
  left join clocks k on k.player_id=a.player_id and k.puzzle_id=c.puzzle_id
  where c.mode='spojky' and a.granted_at >= c.issued_at and a.granted_at <= p_as_of
    and a.granted_at < timestamptz '2027-01-03 00:00 Europe/Prague'
), zapletky as (
  select a.player_id, 'zapletka'::text as mode, z.board_id as puzzle_id, w.number,
         z.issue_date::timestamp at time zone 'Europe/Prague' as issued_at,
         w.until_day::timestamp at time zone 'Europe/Prague' as round_end,
         a.granted_at as finished_at, a.granted_at as confirmed_at
  from proplet_private.zapletka_editions z
  join rounds w on z.issue_date >= w.first_day and z.issue_date < w.until_day
  join public.account_rewards a on a.reward_type='zapletka' and a.puzzle_id=z.board_id
    and a.reward_key='zapletka_v1:'||z.board_id and a.points=z.xp
  where p_month = date '2026-12-01' and z.december_points=20
    and a.granted_at >= (z.issue_date::timestamp at time zone 'Europe/Prague')
    and a.granted_at <= p_as_of
    and a.granted_at < timestamptz '2027-01-01 00:00 Europe/Prague'
), completions as materialized (
  -- First receipts and reward keys are unique. Dedup also covers recovered data.
  select distinct on (e.player_id,e.mode,e.puzzle_id)
         e.player_id,e.mode,e.puzzle_id,e.number,e.round_end,e.finished_at,e.confirmed_at
  from (
    select player_id,mode,puzzle_id,number,issued_at,round_end,finished_at,confirmed_at from command_runs
    union all
    select player_id,mode,puzzle_id,number,issued_at,round_end,finished_at,confirmed_at from grants
    union all
    select player_id,mode,puzzle_id,number,issued_at,round_end,finished_at,confirmed_at from zapletky
  ) e
  where e.finished_at >= e.issued_at and e.finished_at <= p_as_of
    and e.finished_at < timestamptz '2027-01-01 00:00 Europe/Prague'
  order by e.player_id,e.mode,e.puzzle_id,e.confirmed_at,e.finished_at
), edition_counts as (
  select e.player_id,e.number, count(*) filter (where e.mode='tajenka')::int as tajenky,
         count(*) filter (where e.mode='spojky')::int as spojky,
         count(*) filter (where e.mode='daily_special')::int as extras,
         count(*) filter (where e.mode='zapletka')::int as zapletky
  from completions e group by e.player_id,e.number
), weekly as materialized (
  select e.* from completions e
  -- Keep both the stamp pool and the scheduled games of the week unchanged.
  where e.mode <> 'zapletka' and e.finished_at < e.round_end and e.confirmed_at < e.round_end + interval '48 hours'
), modes as (
  select w.player_id,w.number,w.mode,count(*) as editions,
         row_number() over (partition by w.player_id,w.number order by min(w.finished_at),min(w.confirmed_at),w.mode) as position
  from weekly w group by w.player_id,w.number,w.mode
), stamps as (
  select m.player_id,m.number,array_agg(m.mode order by m.position) filter (where m.position<=2) as modes,
         coalesce(sum(m.editions) filter (where m.mode='tajenka'),0) as tajenky
  from modes m group by m.player_id,m.number
), competitive as (
  -- Same ordering as proplet_spojky_rankings_v1 and backend.content.run_rank_tuple.
  -- A valid clock participates in the Spojky board field even while XP syncs.
  select k.player_id,k.number,k.puzzle_id,k.elapsed_ms / 1000 as k1,k.hints_used::bigint as k2,
         k.moves::bigint as k3,0::bigint as k4
  from clocks k where k.number=1 and k.completed_at<k.round_end
  union all
  select r.player_id,r.number,r.puzzle_id,case when r.clean_solve is true then 0 else 1 end,
         coalesce(r.hints_used,0),coalesce(nullif(r.elapsed_ms,0)::bigint,1000000000000) / 1000,
         coalesce(nullif(r.moves,0),1000000000)
  from command_runs r join weekly w on w.player_id=r.player_id and w.mode=r.mode and w.puzzle_id=r.puzzle_id
                                       and w.confirmed_at=r.confirmed_at
  where r.number=2 and r.mode='daily_special' and r.timing_verified is true and r.calm_mode is false
), ranked as (
  select c.player_id,c.number,c.puzzle_id,rank() over (
           partition by c.number,c.puzzle_id order by c.k1,c.k2,c.k3,c.k4
         ) as rank,count(*) over (partition by c.number,c.puzzle_id) as field_size
  from competitive c
), best as (
  select distinct on (r.player_id,r.number) r.*
  from ranked r join weekly w on w.player_id=r.player_id and w.number=r.number and w.puzzle_id=r.puzzle_id
  where r.field_size>=5
  order by r.player_id,r.number,r.rank,r.field_size desc,r.puzzle_id
), player_rounds as (
  select p.player_id,w.number,coalesce(e.tajenky,0) as tajenky,coalesce(e.spojky,0) as spojky,
         coalesce(e.extras,0) as extras,coalesce(e.zapletky,0) as zapletky,
         coalesce(s.modes,array[]::text[]) as modes,
         b.rank,b.field_size,b.puzzle_id,
         case when w.number=3 then case when s.tajenky>=2 then 10 else 0 end
              else case b.rank when 1 then 10 when 2 then 6 when 3 then 3 else 0 end end as feature,
         w.number=3 or p_as_of >= (w.until_day::timestamp at time zone 'Europe/Prague') + interval '48 hours' as settled
  from (select distinct e.player_id from edition_counts e) p cross join rounds w
  left join edition_counts e on e.player_id=p.player_id and e.number=w.number
  left join stamps s on s.player_id=p.player_id and s.number=w.number
  left join best b on b.player_id=p.player_id and b.number=w.number
)
select x.player_id,sum(x.tajenky*20+x.spojky*35+x.extras*45+x.zapletky*20)::integer,
       sum(cardinality(x.modes)*10)::integer,sum(case when x.settled then x.feature else 0 end)::integer,
       jsonb_agg(jsonb_build_object(
         'round',x.number,'editionCounts',jsonb_build_object('tajenka',x.tajenky,'spojky',x.spojky,'daily_special',x.extras)
           || case when p_as_of >= timestamptz '2026-12-24 00:00 Europe/Prague'
              then jsonb_build_object('zapletka',x.zapletky) else '{}'::jsonb end,
         'stampedModes',x.modes,'stampPoints',cardinality(x.modes)*10,
         'featurePoints',case when x.settled then x.feature else 0 end,
         'pendingFeaturePoints',case when x.settled then 0 else x.feature end,
         'bestRank',x.rank,'fieldSize',x.field_size,'featurePuzzleId',x.puzzle_id
       ) order by x.number)
from player_rounds x group by x.player_id
$function$;

CREATE OR REPLACE FUNCTION public.proplet_monthly_state_v1(p_player_id uuid DEFAULT NULL::uuid, p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  s jsonb;
  m date;
  version integer;
  gift_live boolean := public.proplet_monthly_now_v1() >= timestamptz '2026-12-24 00:00 Europe/Prague';
  days jsonb;
  empty_editions jsonb := '{"editionPoints":0,"stampPoints":0,"featurePoints":0,"decemberRounds":[]}';
begin
  s := public.proplet_monthly_state_quality_v2(p_player_id, p_month);
  if not coalesce((s->>'enabled')::boolean, false) then return s; end if;
  m := (s->>'month')::date;
  -- The official snapshot keeps per-player history for authenticated reads.
  -- Never send the other participants' round details to the presentation layer.
  if m = date '2027-01-01' then
    s := jsonb_set(s, '{previousPodium}', (
      select coalesce(jsonb_agg(item - 'decemberRounds' order by position), '[]'::jsonb)
      from jsonb_array_elements(s->'previousPodium') with ordinality as podium(item, position)
    ));
  end if;
  version := proplet_private.monthly_rules_version(m);
  if version not in (3, 4) then return s; end if;
  if p_player_id is not null then
    select coalesce(jsonb_agg(d || jsonb_build_object('independencePoints', l.independence_points)
                              order by d->>'date'), '[]'::jsonb) into days
    from jsonb_array_elements(s#>'{me,days}') d join public.monthly_competition_days l
      on l.month = m and l.player_id = p_player_id and l.daily_date = (d->>'date')::date;
    s := jsonb_set(s, '{me,days}', days);
  end if;
  if version = 3 then return s || jsonb_build_object('scoringVersion', 3, 'rulesVersion', 'monthly-independence-v3'); end if;
  if p_player_id is not null then s := jsonb_set(s, '{me}', empty_editions || (s->'me')); end if;
  s := jsonb_set(s, '{standings}', (
    select coalesce(jsonb_agg(item - 'decemberRounds' order by position), '[]'::jsonb)
    from jsonb_array_elements(s->'standings') with ordinality as leaderboard(item, position)
  ));
  return s || jsonb_build_object('scoringVersion', 4, 'rulesVersion', 'monthly-editions-v4',
    'competitionDate', (public.proplet_monthly_now_v1() at time zone 'Europe/Prague')::date,
    'scoring', (s->'scoring') || jsonb_build_object('editionStart', date '2026-12-14', 'editionMax', case when gift_live then 1240 else 1060 end,
      'stampMax', 60, 'featureMax', 30, 'totalMax', case when gift_live then 3830 else 3650 end,
      'editionRates', jsonb_build_object('tajenka', 20, 'spojky', 35, 'daily_special', 45)
        || case when gift_live then jsonb_build_object('zapletka',20) else '{}'::jsonb end));
end $function$;

commit;
