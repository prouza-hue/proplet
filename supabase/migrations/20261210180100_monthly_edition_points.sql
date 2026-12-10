begin;

-- Permanent gameplay IDs follow the published December catalog. Tajenka runtime
-- IDs are numbered by the original puzzle week, even after the daily rollout.
create view proplet_private.monthly_december_editions_v4 as
select date '2026-12-14' + n as issue_date, 'tajenka'::text as mode,
       'tajenka-v2-week-' || (39+n) as puzzle_id,
       'tajenka:tajenka-v2-week-' || (39+n) as challenge_key
from generate_series(0,17) n
union all
select date '2026-12-01' + (s.day-1), 'spojky', 'spojky-cross-' || s.code || '-v1', null
from (values (14,'03'), (15,'09'), (17,'100'), (19,'10'),
             (21,'04'), (22,'101'), (24,'14'), (26,'103'),
             (28,'05'), (29,'15'), (31,'34')) s(day,code)
union all
select b.daily_date, 'daily_special', b.puzzle_id, b.challenge_key
from public.daily_special_bindings b
where b.daily_date between date '2026-12-14' and date '2026-12-31';

revoke all on proplet_private.monthly_december_editions_v4 from public, anon, authenticated;
grant select on proplet_private.monthly_december_editions_v4 to service_role;

create function proplet_private.monthly_editions_v4(p_month date, p_as_of timestamptz)
returns table(player_id uuid, edition_points integer, stamp_points integer, feature_points integer, rounds jsonb)
language sql stable security invoker set search_path = '' as $$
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
  left join public.play_sessions s on c.mode='tajenka' and s.player_id=pr.player_id
            and s.actor_key='p:'||pr.player_id::text and s.mode=c.mode and s.puzzle_id=c.puzzle_id
            and s.challenge_key=c.challenge_key and s.attempt_id=pr.attempt_id and s.finished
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
), completions as materialized (
  -- First receipts and reward keys are unique. Dedup also covers recovered data.
  select distinct on (e.player_id,e.mode,e.puzzle_id)
         e.player_id,e.mode,e.puzzle_id,e.number,e.round_end,e.finished_at,e.confirmed_at
  from (
    select player_id,mode,puzzle_id,number,issued_at,round_end,finished_at,confirmed_at from command_runs
    union all
    select player_id,mode,puzzle_id,number,issued_at,round_end,finished_at,confirmed_at from grants
  ) e
  where e.finished_at >= e.issued_at and e.finished_at <= p_as_of
    and e.finished_at < timestamptz '2027-01-01 00:00 Europe/Prague'
  order by e.player_id,e.mode,e.puzzle_id,e.confirmed_at,e.finished_at
), edition_counts as (
  select e.player_id,e.number, count(*) filter (where e.mode='tajenka')::int as tajenky,
         count(*) filter (where e.mode='spojky')::int as spojky,
         count(*) filter (where e.mode='daily_special')::int as extras
  from completions e group by e.player_id,e.number
), weekly as materialized (
  select e.* from completions e
  where e.finished_at < e.round_end and e.confirmed_at < e.round_end + interval '48 hours'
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
         coalesce(e.extras,0) as extras,coalesce(s.modes,array[]::text[]) as modes,
         b.rank,b.field_size,b.puzzle_id,
         case when w.number=3 then case when s.tajenky>=2 then 10 else 0 end
              else case b.rank when 1 then 10 when 2 then 6 when 3 then 3 else 0 end end as feature,
         w.number=3 or p_as_of >= (w.until_day::timestamp at time zone 'Europe/Prague') + interval '48 hours' as settled
  from (select distinct e.player_id from edition_counts e) p cross join rounds w
  left join edition_counts e on e.player_id=p.player_id and e.number=w.number
  left join stamps s on s.player_id=p.player_id and s.number=w.number
  left join best b on b.player_id=p.player_id and b.number=w.number
)
select x.player_id,sum(x.tajenky*20+x.spojky*35+x.extras*45)::integer,
       sum(cardinality(x.modes)*10)::integer,sum(case when x.settled then x.feature else 0 end)::integer,
       jsonb_agg(jsonb_build_object(
         'round',x.number,'editionCounts',jsonb_build_object('tajenka',x.tajenky,'spojky',x.spojky,'daily_special',x.extras),
         'stampedModes',x.modes,'stampPoints',cardinality(x.modes)*10,
         'featurePoints',case when x.settled then x.feature else 0 end,
         'pendingFeaturePoints',case when x.settled then 0 else x.feature end,
         'bestRank',x.rank,'fieldSize',x.field_size,'featurePuzzleId',x.puzzle_id
       ) order by x.number)
from player_rounds x group by x.player_id
$$;

revoke all on function proplet_private.monthly_editions_v4(date,timestamptz) from public, anon, authenticated;
grant execute on function proplet_private.monthly_editions_v4(date,timestamptz) to service_role;

commit;
