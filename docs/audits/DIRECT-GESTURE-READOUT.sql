-- Aggregate only. One row per enrolling client release, one observation per assigned flow.
WITH cohort AS MATERIALIZED (
    SELECT a.first_steps_run_id::text AS flow, a.assigned_at, a.anonymous_id, receipt.player_id, receipt.client_release
    FROM proplet_experiment_internal.entry_assignments a
    JOIN public.product_events receipt ON receipt.id=a.event_id
    JOIN proplet_experiment_internal.entry_direct_control control ON control.environment=a.environment
    WHERE a.environment='production' AND NOT a.is_test AND a.variant='B'
      AND a.allocation_policy='direct_entry_v1' AND a.assigned_at>=control.starts_at
      AND receipt.environment='production' AND NOT receipt.is_test
      AND receipt.event_type='entry_experiment_assigned'
      AND receipt.context->>'first_steps_run_id'=a.first_steps_run_id::text
), events AS MATERIALIZED (
    SELECT c.flow, e.event_type, e.context->>'run_id' AS attempt_id, e.created_at
    FROM cohort c JOIN public.product_events e ON e.context->>'first_steps_run_id'=c.flow
    WHERE e.environment='production' AND NOT e.is_test
      -- A device time can precede server allocation. Require the exact flow
      -- and owner, and check the actual attempt against server time below.
      AND e.created_at>=c.assigned_at-interval '2 minutes'
      AND (e.anonymous_id=c.anonymous_id OR (e.anonymous_id IS NULL AND e.player_id=c.player_id))
      AND e.created_at<c.assigned_at+interval '24 hours'
      AND e.event_type IN ('first_board_experiment_started','first_steps_v1_direct_coach',
                           'first_steps_v1_direct_drag','entry_board_load_failed')
), signals AS (
    SELECT flow, bool_or(event_type='first_steps_v1_direct_coach') AS shown,
           bool_or(event_type='first_steps_v1_direct_drag') AS dragged,
           bool_or(event_type='entry_board_load_failed') AS failed
    FROM events GROUP BY flow
), first_attempt AS (
    SELECT DISTINCT ON (e.flow) e.flow, g.*
    FROM events e JOIN cohort c ON c.flow=e.flow
    JOIN public.puzzle_attempts g ON g.id=e.attempt_id
    WHERE e.event_type='first_board_experiment_started' AND g.environment='production' AND NOT g.is_test
      AND g.mode='free' AND g.puzzle_id='g4-e-009'
      AND (g.anonymous_id=c.anonymous_id OR (g.anonymous_id IS NULL AND g.player_id=c.player_id))
      AND g.started_at>=c.assigned_at AND g.started_at<c.assigned_at+interval '24 hours'
    ORDER BY e.flow, g.started_at, g.id
), observed AS (
    SELECT c.*, s.shown, s.dragged, s.failed, g.started_at, g.completed_at,
           g.first_correct_ms, g.last_activity_at, g.resume_count,
           c.assigned_at+interval '24 hours'<=statement_timestamp() AS mature
    FROM cohort c LEFT JOIN signals s USING (flow) LEFT JOIN first_attempt g USING (flow)
)
SELECT client_release, count(*) AS assigned,
       count(started_at) AS linked_starts_24h,
       count(first_correct_ms) AS first_word_recorded_all_linked,
       count(*) FILTER (WHERE failed) AS load_failures_24h,
       count(*) FILTER (WHERE shown) AS coach_shown_24h,
       count(*) FILTER (WHERE dragged AND shown) AS coach_dragged_24h,
       count(*) FILTER (WHERE shown AND mature) AS coach_observed_24h,
       count(*) FILTER (WHERE shown AND mature AND completed_at>=started_at
                         AND completed_at<assigned_at+interval '24 hours') AS first_board_completed_24h,
       count(first_correct_ms) FILTER (WHERE shown) AS first_word_observed,
       percentile_disc(0.5) WITHIN GROUP (ORDER BY first_correct_ms)
           FILTER (WHERE shown AND first_correct_ms IS NOT NULL) AS median_first_word_ms,
       count(*) FILTER (WHERE shown AND resume_count>0) AS first_board_resume_signal,
       count(*) FILTER (WHERE shown AND mature AND completed_at IS NULL AND coalesce(resume_count,0)=0
                         AND last_activity_at BETWEEN started_at AND started_at+interval '30 seconds') AS last_signal_within_30s
FROM observed GROUP BY client_release ORDER BY client_release;
