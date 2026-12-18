-- Limit the input before reading receipts. Prague midnights preserve local
-- calendar boundaries while leaving completed_at usable by the planner.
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
   where a.reward_type = 'spojky'
     and a.granted_at >= (p_month::timestamp at time zone 'Europe/Prague')
     and a.granted_at < ((p_month + interval '1 month') at time zone 'Europe/Prague')
     and a.granted_at <= public.proplet_monthly_now_v1()
 ) credits
 group by credits.player_id
$function$;
