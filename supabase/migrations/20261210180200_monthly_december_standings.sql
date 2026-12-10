-- December's extra scoring layers on top of v3 daily scoring. Other months
-- keep their original rules, including months which have already been sealed.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

alter table public.monthly_competition_badges
  drop constraint monthly_competition_badges_points_check,
  add constraint monthly_competition_badges_points_check
    check (points between 0 and case when month = date '2026-12-01' then 3650 else 2500 end);

create function proplet_private.monthly_rules_version(p_month date) returns integer
language sql stable security invoker set search_path = '' as $$
  select coalesce(
    (select r.scoring_version from public.monthly_competition_rounds r where r.month = p_month),
    (select case when p_month = date '2026-12-01' and s.scoring_version = 3 then 4 else s.scoring_version end
     from public.monthly_competition_settings s where s.singleton)
  )
$$;

create function proplet_private.monthly_december_standings_v4(p_month date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with base as (
    -- Keep exactly the legacy day selection, XP rounding and evidence rules.
    select (row->>'playerId')::uuid as player_id, row as metrics
    from jsonb_array_elements(public.proplet_monthly_standings_quality_v2(p_month)) as row
  ), editions as (
    select * from proplet_private.monthly_editions_v4(p_month, public.proplet_monthly_now_v1())
  ), totals as (
    select coalesce(b.player_id, e.player_id) as player_id,
           coalesce(b.metrics, jsonb_build_object(
             'playerId', e.player_id, 'otherEarnedXp', 0, 'otherCreditedXp', 0, 'validDays', 0,
             'countedDays', 0, 'cleanCount', 0, 'hintCount', 0, 'unverifiedDays', 0,
             'verifiedTimeMs', 0, 'dailyPoints', 0, 'otherPoints', 0)) as metrics,
           coalesce((b.metrics->>'points')::numeric, 0) + coalesce(e.edition_points, 0)
             + coalesce(e.stamp_points, 0) + coalesce(e.feature_points, 0) as points,
           coalesce(e.edition_points, 0) as edition_points, coalesce(e.stamp_points, 0) as stamp_points,
           coalesce(e.feature_points, 0) as feature_points, coalesce(e.rounds, '[]'::jsonb) as rounds
    from base b full join editions e using (player_id)
  ), quality as (
    select t.*, (metrics->>'dailyPoints')::numeric as daily_points,
           (metrics->>'cleanCount')::int as clean_count, (metrics->>'hintCount')::int as hint_count,
           (metrics->>'verifiedTimeMs')::bigint as verified_time,
           (select seed from proplet_private.monthly_draws where month = p_month) as seed
    from totals t
  ), ranked as (
    select q.*, rank() over w as quality_rank,
           count(*) over (partition by points, daily_points, clean_count, hint_count, verified_time) as equal_count,
           row_number() over (order by points desc, daily_points desc, clean_count desc, hint_count, verified_time nulls last,
                                       md5(coalesce(seed::text, '') || player_id::text)) as drawn_rank
    from quality q
    window w as (order by points desc, daily_points desc, clean_count desc, hint_count, verified_time nulls last)
  ), ordered as (
    select r.*, case when seed is null then quality_rank else drawn_rank end as place,
           jsonb_build_array(points, daily_points, clean_count, hint_count) as criteria
    from ranked r
  ), neighbors as (
    select o.*, lag(criteria) over w as above, lead(criteria) over w as below
    from ordered o window w as (order by place, player_id)
  ), explained as (
    select n.*, case when (above->>0)::numeric = points then above else below end as neighbor
    from neighbors n
  )
  select coalesce(jsonb_agg(metrics || jsonb_build_object(
    'points', points, 'rank', place, 'editionPoints', edition_points, 'stampPoints', stamp_points,
    'featurePoints', feature_points, 'decemberRounds', rounds, 'drawPending', seed is null and equal_count > 1,
    'tieBreakReason', case
      when equal_count > 1 then case when seed is null then 'pendingDraw' else 'draw' end
      when points is distinct from (neighbor->>0)::numeric then 'points'
      when daily_points is distinct from (neighbor->>1)::numeric then 'dailyPoints'
      when clean_count is distinct from (neighbor->>2)::integer then 'cleanCount'
      when hint_count is distinct from (neighbor->>3)::integer then 'hintCount'
      else 'verifiedTime' end
    ) order by place, player_id), '[]'::jsonb)
  from explained
$$;

create or replace function public.proplet_monthly_standings_v1(p_month date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case proplet_private.monthly_rules_version(p_month)
    when 1 then public.proplet_monthly_standings_basic_v1(p_month)
    when 4 then proplet_private.monthly_december_standings_v4(p_month)
    else public.proplet_monthly_standings_quality_v2(p_month) end
$$;

-- Keep the existing lock, audited draw, closed-month correction and badge
-- transaction. Persist v4 in the December snapshot and reuse v3 daily evidence
-- if an authorized correction later rebuilds that closed month.
do $versions$
declare
  source text;
  old_boundary text := 'values(m,v_close,v_now,rows,cfg.scoring_version)';
begin
  source := pg_get_functiondef('public.proplet_finalize_monthly_competition_v1()'::regprocedure);
  if strpos(source, old_boundary) = 0 then raise exception 'MONTHLY_FINALIZER_VERSION_BOUNDARY_CHANGED'; end if;
  execute replace(source, old_boundary, 'values(m,v_close,v_now,rows,proplet_private.monthly_rules_version(m))');
  source := pg_get_functiondef('proplet_private.rebuild_monthly_quality_v2(date,date)'::regprocedure);
  old_boundary := 'if version<>3 then return proplet_private.rebuild_monthly_quality_original_v2';
  if strpos(source, old_boundary) = 0 then raise exception 'MONTHLY_DAILY_VERSION_BOUNDARY_CHANGED'; end if;
  execute replace(source, old_boundary, 'if version not in (3,4) then return proplet_private.rebuild_monthly_quality_original_v2');
end $versions$;

create or replace function public.proplet_monthly_state_v1(p_player_id uuid default null, p_month date default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  s jsonb;
  m date;
  version integer;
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
    'scoring', (s->'scoring') || jsonb_build_object('editionStart', date '2026-12-14', 'editionMax', 1060,
      'stampMax', 60, 'featureMax', 30, 'totalMax', 3650,
      'editionRates', jsonb_build_object('tajenka', 20, 'spojky', 35, 'daily_special', 45)));
end $$;

revoke all on function proplet_private.monthly_rules_version(date), proplet_private.monthly_december_standings_v4(date)
  from public, anon, authenticated;
grant execute on function proplet_private.monthly_rules_version(date), proplet_private.monthly_december_standings_v4(date)
  to service_role;
commit;
