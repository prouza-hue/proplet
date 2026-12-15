-- Read only. Set from_local to the Prague deployment time. For a day/week use
-- an exclusive until_local (+1/+7/+14 calendar days). Set take_n to 10, 25 or 50
-- to examine the first N assignments, including those without further signals.
-- Leave as_of at the actual read time for 24h maturation. Late claims and sync
-- can change results on a later read. Unknown attribution does not mean organic.
WITH params AS (
  SELECT timestamp '2026-11-27 00:00' AT TIME ZONE 'Europe/Prague' AS from_local,
         NULL::timestamp AT TIME ZONE 'Europe/Prague' AS until_local,
         NULL::integer AS take_n, statement_timestamp() AS as_of,
         ARRAY[]::text[] AS excluded_flows -- known technical runs only, supply locally
), assignments AS MATERIALIZED (
  -- Detect account sharing BEFORE filtering the date range or taking N.
  SELECT a.anonymous_id, a.first_steps_run_id::text AS flow, a.assigned_at, a.variant,
         r.player_id, r.client_release, r.id IS NULL AS missing_receipt,
         count(r.player_id) OVER (PARTITION BY r.player_id)>1 AS shared_account
  FROM proplet_experiment_internal.entry_assignments a
  JOIN proplet_experiment_internal.entry_direct_control c USING (environment)
  LEFT JOIN public.product_events r ON r.id=a.event_id AND r.environment='production' AND r.is_test=false
    AND r.event_type='entry_experiment_assigned' AND r.context->>'first_steps_run_id'=a.first_steps_run_id::text
    AND r.context->>'entry_allocation_policy'=a.allocation_policy AND r.context->>'entry_variant'=a.variant
    AND (r.anonymous_id=a.anonymous_id OR (r.anonymous_id IS NULL AND r.player_id IS NOT NULL))
  WHERE a.environment='production' AND a.is_test=false AND a.allocation_policy='direct_entry_v1'
    AND a.assigned_at>=c.starts_at AND a.assigned_at<(SELECT as_of FROM params)
), cohort AS MATERIALIZED (
  SELECT a.*, a.assigned_at+interval '24 hours'<=p.as_of AS mature,
         least(p.as_of,a.assigned_at+interval '24 hours') AS stop_at,
         -- 4.13.5 introduced these signals. Review the boundary on a rollback.
         string_to_array(substring(a.client_release from '^proplet-v([0-9]{1,4}[.][0-9]{1,4}[.][0-9]{1,4})-'),'.')::int[]
            >= ARRAY[4,13,5] AS instrumented,
         b.event_id IS NOT NULL AS assigned_board,
         b.event_id IS NOT NULL AND (b.first_steps_run_id::text<>a.flow OR rb.context->>'puzzle_id' IS NULL) AS broken_board,
         rb.context->>'puzzle_id' AS puzzle
  FROM assignments a CROSS JOIN params p
  LEFT JOIN proplet_experiment_internal.first_board_assignments b ON b.environment='production' AND b.is_test=false
    AND b.anonymous_id=a.anonymous_id AND b.assigned_at>=a.assigned_at AND b.assigned_at<least(p.as_of,a.assigned_at+interval '24 hours')
  LEFT JOIN public.product_events rb ON rb.environment='production' AND rb.is_test=false AND rb.id=b.event_id
    AND rb.event_type='first_board_experiment_assigned' AND rb.context->>'first_steps_run_id'=a.flow
    AND (rb.anonymous_id=a.anonymous_id OR (rb.anonymous_id IS NULL AND rb.player_id=a.player_id))
  WHERE a.assigned_at>=p.from_local AND a.assigned_at<coalesce(p.until_local,p.as_of)
    AND a.flow<>ALL(p.excluded_flows)
  ORDER BY a.assigned_at,a.flow LIMIT (SELECT take_n FROM params)
), events AS MATERIALIZED (
  SELECT a.flow,e.event_type AS event,e.context AS ctx,e.created_at,e.client_release,
         e.context->>'run_id' AS run_id,
         coalesce(e.anonymous_id=a.anonymous_id OR (e.anonymous_id IS NULL AND e.player_id=a.player_id),false) AS owned,
         (e.event_type IN ('first_board_experiment_started','first_board_experiment_completed')
           OR starts_with(e.event_type,'first_steps_v1_demo_')
           OR (starts_with(e.event_type,'first_steps_v1_direct_') AND e.event_type NOT IN
               ('first_steps_v1_direct_requested','first_steps_v1_direct_data_ready'))) AS needs_attempt
  FROM cohort a JOIN public.product_events e ON e.environment='production' AND e.is_test=false
    AND e.context->>'first_steps_run_id'=a.flow
    -- Client clocks can precede the server. Never relax the server attempt window.
    AND e.created_at>=a.assigned_at-interval '2 minutes' AND e.created_at<a.stop_at
), games AS MATERIALIZED (
  SELECT a.flow,g.id,g.started_at,g.completed_at,g.completion_received_at,g.first_correct_ms,
         g.mode='free' AND g.puzzle_id=a.puzzle AS first_puzzle,
         g.anonymous_id IS NOT NULL OR NOT a.shared_account AS exclusive_owner
  FROM cohort a JOIN public.puzzle_attempts g ON g.environment='production' AND g.is_test=false
    AND (g.anonymous_id=a.anonymous_id OR (g.anonymous_id IS NULL AND g.player_id=a.player_id))
    AND g.started_at>=a.assigned_at AND g.started_at<a.stop_at
    AND g.mode IN ('free','daily','daily_special','tajenka') AND g.puzzle_id<>'starter-v1'
), links AS (
  -- A later direct milestone can verify a missing start. Do not infer the ID
  -- from matching clocks or from a generic app_open carrying a stale run.
  SELECT a.flow,count(DISTINCT g.id) AS attempts,
         CASE WHEN count(DISTINCT g.id)=1 THEN min(g.id) END AS first_id
  FROM cohort a JOIN events e USING(flow) JOIN games g ON g.flow=a.flow AND g.id=e.run_id
  WHERE e.needs_attempt AND e.owned AND e.ctx->>'puzzle_id'=a.puzzle AND g.first_puzzle AND NOT a.broken_board
  GROUP BY a.flow
), signals AS (
  SELECT a.flow, l.first_id, l.attempts,
         bool_or(NOT e.owned OR (e.needs_attempt AND (e.run_id IS DISTINCT FROM l.first_id
           OR e.run_id IS NULL OR e.ctx->>'puzzle_id' IS DISTINCT FROM a.puzzle))) AS broken_link,
         bool_or(e.client_release IS DISTINCT FROM a.client_release) AS changed_release,
         -- Opt-in acquisition only. Multiple campaigns on a flow are ambiguous.
         CASE WHEN count(DISTINCT e.ctx->'acquisition') FILTER (WHERE e.owned)>1 THEN 'multiple'
              ELSE coalesce(min((e.ctx#>>'{acquisition,source}')||'/'||(e.ctx#>>'{acquisition,campaign}'))
                FILTER (WHERE e.owned),'unknown') END AS source,
         coalesce(array_agg(DISTINCT tag) FILTER (WHERE ok AND tag IS NOT NULL),'{}') AS tags,
         count(tag) FILTER (WHERE ok AND tag NOT IN ('valid_nonsolution_detected','entry_board_load_failed'))
          -count(DISTINCT tag) FILTER (WHERE ok AND tag NOT IN ('valid_nonsolution_detected','entry_board_load_failed')) AS duplicates,
         min((ctx->>'open_ms')::int) FILTER (WHERE ok AND tag='available') AS open_ms,
         min((ctx->>'since_available_ms')::int) FILTER (WHERE ok AND tag='touch') AS touch_ms,
         min((ctx->>'since_available_ms')::int) FILTER (WHERE ok AND tag='move') AS move_ms,
         min((ctx->>'since_available_ms')::int) FILTER (WHERE ok AND tag='correct') AS word_ms,
         min((ctx->>'since_available_ms')::int) FILTER (WHERE ok AND tag='first_board_experiment_completed') AS win_ms
  FROM cohort a LEFT JOIN links l USING(flow) LEFT JOIN events e USING(flow)
  CROSS JOIN LATERAL (
    SELECT e.owned AND ((e.needs_attempt IS FALSE AND e.event<>'valid_nonsolution_detected')
             OR e.event='first_steps_v1_direct_interrupted' -- even if attempt creation failed
             OR (e.run_id=l.first_id AND e.ctx->>'puzzle_id'=a.puzzle)) AS ok,
           CASE WHEN e.event='first_steps_v1_direct_interrupted' THEN 'stop_'||(e.ctx->>'reason')
                WHEN starts_with(e.event,'first_steps_v1_direct_') THEN replace(e.event,'first_steps_v1_direct_','')
                WHEN starts_with(e.event,'first_steps_v1_demo_') THEN replace(e.event,'first_steps_v1_','')
                WHEN e.event IN ('first_board_experiment_started','first_board_experiment_completed',
                                 'entry_board_load_failed','valid_nonsolution_detected') THEN e.event END AS tag
  ) t
  GROUP BY a.flow,l.first_id,l.attempts
),
scored AS (
  SELECT a.*,s.source,s.first_id,s.tags,s.duplicates,s.changed_release,
         s.open_ms,s.touch_ms,s.move_ms,s.word_ms,s.win_ms,
         s.first_id IS NOT NULL AND g.first_correct_ms IS NOT NULL AS word_recorded,
         g.completed_at>=g.started_at AND g.completed_at<a.stop_at AS won,
         g.completion_received_at>=a.stop_at AS received_later,
         a.broken_board OR a.missing_receipt OR a.variant<>'B' OR s.broken_link OR s.attempts>1
           OR (s.first_id IS NULL AND hits.candidate) AS check_link,
         hits.completed OR extra.tajenka AS core_win,
         hits.completed OR extra.tajenka OR extra.spojky AS any_win,
         EXISTS(SELECT FROM public.operational_events o WHERE o.environment='production' AND o.is_test=false
           AND o.event_type='client_error' AND o.created_at>=a.assigned_at AND o.created_at<a.stop_at
           AND (o.metadata->>'reported_first_steps_run_id'=a.flow OR o.metadata->>'attempt_id'=s.first_id)) AS client_error
  FROM cohort a JOIN signals s USING(flow)
  LEFT JOIN games g ON g.flow=a.flow AND g.id=s.first_id
  CROSS JOIN LATERAL (
    SELECT bool_or(x.first_puzzle) AS candidate,
           bool_or(x.completed_at>=x.started_at AND x.completed_at<a.stop_at) AS completed
    FROM games x WHERE x.flow=a.flow AND (x.exclusive_owner OR x.id=s.first_id)
  ) hits
  CROSS JOIN LATERAL (
    SELECT bool_or(e.event_type='tajenka_completed') AS tajenka,
           bool_or(e.event_type='spojky_completed' AND e.context->>'puzzle_id' ~ '^spojky-cross-[0-9]+-v[0-9]+$') AS spojky
    FROM public.product_events e WHERE e.environment='production' AND e.is_test=false
      AND e.event_type IN ('tajenka_completed','spojky_completed')
      AND e.created_at>=a.assigned_at AND e.created_at<a.stop_at
      AND (e.anonymous_id=a.anonymous_id OR (e.anonymous_id IS NULL AND e.player_id=a.player_id
           AND (NOT a.shared_account OR e.context->>'first_steps_run_id'=a.flow)))
  ) extra
), counts AS (
  SELECT CASE WHEN grouping(client_release)=0 THEN coalesce(client_release,'unverified') ELSE 'ALL' END AS client,
         CASE WHEN grouping(source)=0 THEN source ELSE 'ALL' END AS acquisition,
         count(*) AS assigned, count(*) FILTER (WHERE assigned_board) AS assigned_board,
         count(first_id) AS linked_attempt, count(*) FILTER (WHERE word_recorded) AS word_on_attempt,
         count(*) FILTER (WHERE won) AS first_wins, count(*) FILTER (WHERE won AND received_later) AS late_receipts,
         count(*) FILTER (WHERE mature) AS mature_24h,
         count(*) FILTER (WHERE mature AND won) AS first_wins_24h,
         count(*) FILTER (WHERE mature AND core_win) AS core_wins_24h,
         count(*) FILTER (WHERE mature AND any_win) AS any_wins_24h,
         -- Only the following subcohort supports the new steps. No exposure
         -- means that zero counts are unavailable, not a 0% conversion rate.
         count(*) FILTER (WHERE instrumented) AS measured,
         count(*) FILTER (WHERE instrumented AND 'requested'=ANY(tags)) AS requested,
         count(*) FILTER (WHERE instrumented AND 'data_ready'=ANY(tags)) AS data_ready,
         count(*) FILTER (WHERE instrumented AND 'rendered'=ANY(tags)) AS rendered,
         count(*) FILTER (WHERE instrumented AND 'available'=ANY(tags)) AS available,
         count(*) FILTER (WHERE instrumented AND 'touch'=ANY(tags)) AS touched,
         count(*) FILTER (WHERE instrumented AND tags && ARRAY['drag','link']) AS connected,
         count(*) FILTER (WHERE instrumented AND 'move'=ANY(tags)) AS moved,
         count(*) FILTER (WHERE instrumented AND 'correct'=ANY(tags)) AS correct,
         count(*) FILTER (WHERE instrumented AND won) AS completed,
         -- The first touch prevents any later demo on this attempt, even if
         -- events share a timestamp. Early touch is inferred, subject to loss.
         -- Ended and interrupted can overlap when a repeat is interrupted.
         count(*) FILTER (WHERE 'demo_eligible'=ANY(tags)) AS demo_eligible,
         count(*) FILTER (WHERE tags @> ARRAY['demo_eligible','touch']
           AND NOT tags && ARRAY['demo_shown','demo_ended','demo_interrupted','demo_repeated']) AS touch_before_demo,
         count(*) FILTER (WHERE 'demo_shown'=ANY(tags)) AS demo_shown,
         count(*) FILTER (WHERE 'demo_ended'=ANY(tags)) AS demo_ended,
         count(*) FILTER (WHERE 'demo_interrupted'=ANY(tags)) AS demo_interrupted,
         count(*) FILTER (WHERE 'demo_repeated'=ANY(tags)) AS demo_repeated,
         count(*) FILTER (WHERE tags @> ARRAY['demo_shown','move']) AS moved_after_demo,
         count(*) FILTER (WHERE tags @> ARRAY['demo_shown','correct']) AS correct_after_demo,
         count(*) FILTER (WHERE 'demo_shown'=ANY(tags) AND won) AS won_after_demo,
         count(*) FILTER (WHERE tags @> ARRAY['demo_eligible','move']) AS moved_if_eligible,
         count(*) FILTER (WHERE tags @> ARRAY['demo_eligible','correct']) AS correct_if_eligible,
         count(*) FILTER (WHERE 'demo_eligible'=ANY(tags) AND won) AS won_if_eligible,
         count(*) FILTER (WHERE 'invalid'=ANY(tags)) AS invalid,
         count(*) FILTER (WHERE 'valid_nonsolution_detected'=ANY(tags)) AS non_target,
         count(*) FILTER (WHERE 'repeat_tap'=ANY(tags)) AS repeat_tap,
         count(*) FILTER (WHERE 'short'=ANY(tags)) AS short_path,
         count(*) FILTER (WHERE 'idle_5'=ANY(tags)) AS idle_5,
         count(*) FILTER (WHERE 'idle_15'=ANY(tags)) AS idle_15,
         count(*) FILTER (WHERE tags && ARRAY['stop_navigation','stop_paused','stop_pagehide','stop_hidden','stop_blur']) AS interrupted,
         count(*) FILTER (WHERE tags && ARRAY['stop_obscured','stop_not_visible']) AS obscured,
         count(*) FILTER (WHERE 'entry_board_load_failed'=ANY(tags)) AS load_failed,
         count(*) FILTER (WHERE client_error OR tags && ARRAY['entry_board_load_failed','stop_input_missing','stop_attempt_failed']) AS technical,
         count(*) FILTER (WHERE shared_account) AS shared_account,
         count(*) FILTER (WHERE changed_release) AS changed_release,
         count(*) FILTER (WHERE check_link) AS check_link,
         count(*) FILTER (WHERE assigned_board AND first_id IS NULL) AS board_without_link,
         coalesce(sum(duplicates),0)::bigint AS extra_rows,
         count(*) FILTER (WHERE missing_receipt OR (first_id IS NOT NULL AND NOT 'first_board_experiment_started'=ANY(tags))
           OR (won IS TRUE)<>('first_board_experiment_completed'=ANY(tags))
           OR ('demo_shown'=ANY(tags) AND NOT 'demo_eligible'=ANY(tags))
           OR (tags && ARRAY['demo_ended','demo_interrupted','demo_repeated'] AND NOT 'demo_shown'=ANY(tags))
           OR (instrumented AND (NOT 'requested'=ANY(tags)
             OR (first_id IS NOT NULL AND NOT tags @> ARRAY['data_ready','rendered'])
             OR ('touch'=ANY(tags) AND NOT 'available'=ANY(tags))
             OR (tags && ARRAY['drag','link'] AND NOT 'touch'=ANY(tags))
             OR ('move'=ANY(tags) AND NOT tags && ARRAY['drag','link'])
             OR ('correct'=ANY(tags) AND NOT 'move'=ANY(tags))
             OR word_recorded<>('correct'=ANY(tags))))) AS missing_signals,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY open_ms) AS p50_open_ms,
         count(touch_ms) AS touch_timed, percentile_cont(0.5) WITHIN GROUP (ORDER BY touch_ms) AS p50_touch_ms,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY move_ms) AS p50_move_ms,
         count(word_ms) AS words_timed, percentile_cont(0.5) WITHIN GROUP (ORDER BY word_ms) AS p50_word_ms,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY win_ms) AS p50_win_ms
  FROM scored GROUP BY GROUPING SETS ((),(client_release),(source))
)
-- Largest difference in observed coverage only. Review gaps and duplicate
-- counts before interpretation. Each row represents identities, never people.
SELECT c.*,d.step,d.gap
FROM counts c LEFT JOIN LATERAL (
  SELECT * FROM (VALUES
    ('assigned > requested',measured-requested),('requested > data_ready',requested-data_ready),
    ('data_ready > rendered',data_ready-rendered),('rendered > available',rendered-available),
    ('available > touched',available-touched),('touched > connected',touched-connected),
    ('connected > moved',connected-moved),('moved > correct',moved-correct),('correct > completed',correct-completed)
  ) v(step,gap) WHERE gap>0 ORDER BY gap DESC,step LIMIT 1
) d ON true ORDER BY c.client<>'ALL',c.acquisition<>'ALL',c.client,c.acquisition;
