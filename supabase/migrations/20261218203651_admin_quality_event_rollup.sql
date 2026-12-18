-- Deduplicate before counting so the planner can hash the much smaller set
-- of event/actor pairs instead of sorting every event in the 90-day window.
-- Preserve the existing owner and grants, inclusive endpoints and legacy data.
create or replace function public.proplet_quality_event_counts(p_from timestamptz, p_until timestamptz)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with unique_actors as (
    select distinct event_type, coalesce('p:' || player_id::text, 'a:' || anonymous_id) as actor
    from public.product_events
    where environment in ('production', 'legacy') and not is_test
      and created_at between p_from and p_until
  ), counts as (
    -- Like count(distinct ...), ignore null actors but keep zero-count keys.
    select event_type, count(actor) as n
    from unique_actors
    group by event_type
  )
  select coalesce(jsonb_object_agg(event_type, n), '{}'::jsonb) from counts;
$$;
