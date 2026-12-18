-- Limit lock acquisition; never wait behind long-running writers.
set local lock_timeout = '2s';

-- A common time range scan for the quality and launch readers, without
-- fetching large event contexts. Exclude preview and diagnostic rows.
create index product_events_admin_window_idx on public.product_events (created_at)
  include (event_type, player_id, anonymous_id, measurement_version, onboarding_version, environment)
  where environment in ('production','legacy') and not is_test;

-- Budget per sort, scoped only to the 90-day reader. Its lifetime attempt
-- selection and ordered JSON aggregation otherwise spill even at 32k rows.
alter function public.proplet_quality_dataset_v1(timestamptz,timestamptz)
  set work_mem = '12MB';

-- All recent events count. Older events are needed only for lifetime firsts,
-- onboarding and the earliest measurement marker (any board-v2 event).
create or replace function public.proplet_launch_dataset(p_until timestamptz default now())
returns jsonb language sql stable security invoker set search_path='' as $$
with ev as materialized (
  select coalesce('p:'||player_id::text,'a:'||anonymous_id) actor,event_type,created_at,measurement_version,onboarding_version,environment
  from public.product_events where environment in ('production','legacy') and not is_test and created_at<=p_until
    and (created_at>=p_until-interval '30 days' or event_type in ('app_open','app_session_started','onboarding_started')
         or (environment='production' and measurement_version=2 and onboarding_version='board-v2'))
), atts as materialized (
  select coalesce('p:'||player_id::text,'a:'||anonymous_id) actor,started_at,completed_at,last_activity_at,mode,difficulty,app_version
  from public.puzzle_attempts where environment in ('production','legacy') and not is_test and started_at<=p_until
), firsts as (
  select actor,min(stamp) first_seen from (
    select actor,created_at stamp from ev where event_type in ('app_open','app_session_started','onboarding_started')
    union all select actor,started_at from atts
  ) x where actor is not null group by actor
), onboard as (
  select actor,min(created_at) started from ev where event_type='onboarding_started'
    and measurement_version=2 and onboarding_version='board-v2' and environment='production' group by actor
), et as (
  select actor,event_type,jsonb_agg(created_at order by created_at) stamps
  from ev where created_at>=p_until-interval '30 days' and actor is not null group by actor,event_type
), ea as (
  select actor,jsonb_object_agg(event_type,stamps) events from et group by actor
), aa as (
  select actor,jsonb_agg(jsonb_build_array(started_at,completed_at,last_activity_at,mode,difficulty,app_version) order by started_at) attempts
  from atts where greatest(started_at,completed_at,last_activity_at)>=p_until-interval '30 days' and actor is not null group by actor
), actors as (select actor from ea union select actor from aa), ops as (
  select * from public.operational_events where environment in ('production','legacy') and not is_test
    and created_at between p_until-interval '7 days' and p_until
)
select jsonb_build_object(
  'actors',coalesce((select jsonb_agg(jsonb_build_object('key',a.actor,'first_seen',f.first_seen,'onboarding',o.started,'events',coalesce(e.events,'{}'::jsonb),'attempts',coalesce(g.attempts,'[]'::jsonb))) from actors a left join firsts f using(actor) left join onboard o using(actor) left join ea e using(actor) left join aa g using(actor)),'[]'::jsonb),
  'reliability',jsonb_build_object(
    'available',true,
    'errors24h',(select count(*) from ops where event_type in ('client_error','server_error','analytics_snapshot_failed') and created_at>=p_until-interval '24 hours'),
    'errors7d',(select count(*) from ops where event_type in ('client_error','server_error','analytics_snapshot_failed')),
    'rateLimits24h',(select count(*) from ops where event_type='rate_limit' and created_at>=p_until-interval '24 hours'),
    'rateLimits7d',(select count(*) from ops where event_type='rate_limit'),
    'openSupportReports',(select count(*) from public.support_reports where status in ('new','reviewing')),
    'lastSnapshot',(select max(created_at) from public.quality_snapshots)
  ),
  'newAccounts24h',(select count(*) from public.players where created_at between p_until-interval '24 hours' and p_until),
  'rawEvents30d',(select count(*) from ev where created_at>=p_until-interval '30 days'),
  'legacyEvents30d',(select count(*) from ev where created_at>=p_until-interval '30 days' and (environment='legacy' or measurement_version<2)),
  'measurementStartedAt',(select min(created_at) from ev where environment='production' and measurement_version=2 and onboarding_version='board-v2')
);
$$;
