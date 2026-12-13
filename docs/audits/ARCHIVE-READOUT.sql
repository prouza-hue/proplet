-- Read only. Set the two Prague dates to pin a historical interval [first_day, until_day).
WITH dates AS (
    SELECT (now() AT TIME ZONE 'Europe/Prague')::date - 14 AS first_day,
           (now() AT TIME ZONE 'Europe/Prague')::date AS until_day
), bounds AS (
    SELECT first_day::timestamp AT TIME ZONE 'Europe/Prague' AS lo,
           until_day::timestamp AT TIME ZONE 'Europe/Prague' AS hi, until_day
    FROM dates
), events AS (
    SELECT coalesce('p:' || player_id::text, 'a:' || nullif(anonymous_id, '')) AS actor,
           event_type AS kind, created_at AS ts, context->>'archive_source' AS source,
           context->>'archive_difficulty' AS difficulty, context->>'run_id' AS run_id,
           context->>'puzzle_id' AS board, id
    FROM public.product_events CROSS JOIN bounds
    WHERE environment='production' AND is_test=false AND created_at<hi
      AND event_type IN ('free_exhausted','archive_offer_shown','archive_opened','archive_selected')
      AND (created_at>=lo OR event_type='archive_selected')
), attempts AS (
    SELECT coalesce('p:' || player_id::text, 'a:' || nullif(anonymous_id, '')) AS actor,
           id::text AS run_id, puzzle_id AS board, mode, difficulty, started_at, completed_at,
           mode='free' AND puzzle_id ~ '^g3-[emhx]-(00[1-9]|0[1-9][0-9]|1[0-9]{2}|200)$' AS archive
    FROM public.puzzle_attempts CROSS JOIN bounds
    WHERE environment='production' AND is_test=false AND mode IN ('free','daily')
      AND (started_at>=lo AND started_at<hi OR completed_at>=lo AND completed_at<hi)
), origin AS (
    -- Preserve the first known route, even when resuming the same attempt from another screen.
    SELECT DISTINCT ON (actor, run_id, board) actor, run_id, board, source
    FROM events
    WHERE kind='archive_selected' AND run_id IS NOT NULL AND board IS NOT NULL
    ORDER BY actor, run_id, board, ts, id
), facts AS (
    SELECT actor, kind, ts, source, difficulty FROM events
    UNION ALL
    SELECT actor, f.kind, f.ts, coalesce(source, 'unknown'), difficulty
    FROM attempts LEFT JOIN origin USING (actor, run_id, board)
    CROSS JOIN LATERAL (VALUES ('archive_started', started_at), ('archive_completed', completed_at)) f(kind, ts)
    WHERE archive
), people AS (
    SELECT actor, kind, source, difficulty, min(ts) AS first_at, count(*) AS observations
    FROM facts CROSS JOIN bounds
    WHERE ts>=lo AND ts<hi AND actor IS NOT NULL
    GROUP BY actor, kind, source, difficulty
), outcomes AS (
    SELECT p.*, (p.first_at AT TIME ZONE 'Europe/Prague')::date AS day0,
           p.first_at + interval '24 hours' <= hi AS mature24,
           EXISTS (
               SELECT FROM events e
               WHERE e.actor=p.actor AND e.source=p.source AND e.ts>=p.first_at
                 AND e.ts<p.first_at + interval '24 hours'
                 AND (p.difficulty IS NULL OR e.difficulty=p.difficulty)
                 AND (e.kind='archive_opened' AND p.source='free'
                      OR e.kind='archive_selected' AND e.run_id IS NOT NULL AND e.board IS NOT NULL)
           ) AS accepted,
           EXISTS (
               SELECT FROM attempts a
               WHERE a.actor=p.actor AND a.mode='free' AND NOT a.archive AND a.difficulty<>p.difficulty
                 AND a.started_at>=p.first_at AND a.started_at<p.first_at + interval '24 hours'
                 AND a.completed_at>=a.started_at AND a.completed_at<p.first_at + interval '24 hours'
           ) AS switched
    FROM people p CROSS JOIN bounds
), active AS (
    SELECT DISTINCT actor, (completed_at AT TIME ZONE 'Europe/Prague')::date AS d
    FROM attempts CROSS JOIN bounds WHERE completed_at>=lo AND completed_at<hi
)
SELECT kind,
       CASE WHEN grouping(source)=1 THEN 'all' ELSE coalesce(source,'unknown') END AS source,
       CASE WHEN grouping(difficulty)=1 THEN 'all' ELSE coalesce(difficulty,'unspecified') END AS difficulty,
       count(DISTINCT o.actor) AS people,
       count(DISTINCT o.actor) FILTER (WHERE o.actor LIKE 'a:%') AS still_anonymous,
       sum(observations) AS observations,
       count(DISTINCT o.actor) FILTER (WHERE mature24) AS eligible_24h,
       count(DISTINCT o.actor) FILTER (WHERE kind='archive_offer_shown' AND mature24 AND accepted) AS used_offer_24h,
       count(DISTINCT o.actor) FILTER (WHERE kind='free_exhausted' AND mature24 AND switched) AS other_difficulty_24h,
       count(DISTINCT o.actor) FILTER (WHERE day0+1<until_day) AS eligible_d1,
       count(DISTINCT o.actor) FILTER (WHERE day0+1<until_day AND d1.d IS NOT NULL) AS returned_d1,
       count(DISTINCT o.actor) FILTER (WHERE day0+7<until_day) AS eligible_d7,
       count(DISTINCT o.actor) FILTER (WHERE day0+7<until_day AND d7.d IS NOT NULL) AS returned_d7
FROM outcomes o CROSS JOIN bounds
LEFT JOIN active d1 ON d1.actor=o.actor AND d1.d=day0+1
LEFT JOIN active d7 ON d7.actor=o.actor AND d7.d=day0+7
GROUP BY kind, CUBE (source, difficulty)
ORDER BY 1,2,3;
