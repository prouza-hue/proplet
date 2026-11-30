-- Read only. One player identity per published board, including guests.
WITH play AS (
    SELECT context->>'puzzle_id' AS board_id,
           coalesce('p:'||player_id::text, 'a:'||anonymous_id) AS actor,
           min(created_at) FILTER (WHERE event_type='spojky_started') AS started_at,
           max(created_at) FILTER (WHERE event_type='spojky_completed') AS completed_at
    FROM public.product_events
    WHERE environment='production' AND NOT is_test
      AND event_type IN ('spojky_started','spojky_completed')
      AND context->>'puzzle_id' ~ '^spojky-cross-[0-9]+-v[0-9]+$'
      AND (player_id IS NOT NULL OR anonymous_id IS NOT NULL)
    GROUP BY 1,2
)
SELECT board_id,
       count(started_at) AS started,
       count(completed_at) AS completed,
       count(*) FILTER (WHERE completed_at>=started_at) AS completed_after_start,
       count(*) FILTER (WHERE completed_at IS NOT NULL
                          AND (started_at IS NULL OR completed_at<started_at)) AS completed_without_observed_start
FROM play
GROUP BY board_id
ORDER BY board_id;
