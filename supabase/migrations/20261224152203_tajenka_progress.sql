begin;

-- Account refresh is not a play-session open. A recovery may add missing
-- discoveries, but must never take a lease, advance a clock or grant an award.
create function public.proplet_tajenka_progress_v1(
  p_player uuid, p_editions text[], p_saves jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  actor text := 'p:' || p_player::text;
  item jsonb;
  board text;
  challenge text;
  incoming jsonb;
  merged jsonb;
  session_row public.play_sessions;
  result jsonb;
begin
  if p_player is null or p_editions is null or cardinality(p_editions) > 14
     or jsonb_typeof(p_saves) is distinct from 'array' or jsonb_array_length(p_saves) > 7 then
    raise exception 'invalid Tajenka progress request';
  end if;
  -- The API supplies published editions and already validated paths. Lock
  -- in a stable order, using the same key as proplet_play_session_v1.
  for item in select value from jsonb_array_elements(p_saves) order by value->>'puzzle_id' loop
    board := item->>'puzzle_id';
    challenge := 'tajenka:' || board;
    incoming := item->'progress';
    if board is null or board !~ '^tajenka-v2-week-[0-9]{2,}$'
       or (board = any(p_editions)) is not true
       or jsonb_typeof(incoming->'found') is distinct from 'array'
       or coalesce(length(item->>'attempt_id'),0) not between 8 and 80 then
      raise exception 'invalid Tajenka recovery';
    end if;
    if jsonb_array_length(incoming->'found') = 0 and coalesce((incoming->>'hints')::int,0) = 0 then
      continue;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(actor || ':' || challenge || ':' || board, 0));
    if exists (select from public.results where player_id=p_player and challenge_key=challenge) then
      continue;
    end if;
    select * into session_row from public.play_sessions
      where actor_key=actor and challenge_key=challenge and puzzle_id=board for update;
    if not found then
      insert into public.play_sessions(actor_key,player_id,challenge_key,puzzle_id,mode,
                                       attempt_id,owner_id,progress,elapsed_ms,active,verified)
        values(actor,p_player,challenge,board,'tajenka',item->>'attempt_id',gen_random_uuid(),
               incoming,coalesce((incoming->>'elapsedMs')::bigint,0),false,false)
        on conflict (actor_key,challenge_key,puzzle_id) do nothing;
    elsif not session_row.finished and session_row.mode='tajenka' and session_row.player_id=p_player then
      merged := public.proplet_merge_play_progress(session_row.progress,incoming);
      -- A stale copy (including one with just a later local autosave)
      -- cannot change the verification status or timing of a live attempt.
      if jsonb_array_length(merged->'found') > jsonb_array_length(session_row.progress->'found')
         or (merged->>'hints')::int > coalesce((session_row.progress->>'hints')::int,0) then
        update public.play_sessions
           set progress=merged, elapsed_ms=greatest(elapsed_ms,(merged->>'elapsedMs')::bigint),
               verified=false
         where actor_key=actor and challenge_key=challenge and puzzle_id=board;
      end if;
    end if;
  end loop;

  -- Only include results that have actually been committed. A pending
  -- finish keeps its usual receipt and retry path through /api/play-session.
  with done as (
    select r.puzzle_id, jsonb_build_object(
      'puzzleId',r.puzzle_id, 'challengeKey',r.challenge_key, 'mode',r.mode,
      'difficulty',r.difficulty, 'completedAt',r.completed_at, 'points',r.points,
      'elapsedMs',r.best_elapsed_ms, 'moves',r.best_moves, 'hintsUsed',r.hints_used,
      'wrongAttempts',r.wrong_attempts, 'maxHintLevel',r.max_hint_level, 'cleanSolve',r.clean_solve
    ) as record
    from unnest(p_editions) e(id)
    join public.results r on r.player_id=p_player and r.challenge_key='tajenka:' || e.id
      and r.mode='tajenka' and r.puzzle_id=e.id
  ), partial as (
    select jsonb_build_object(
      'puzzle_id',s.puzzle_id,'attempt_id',s.attempt_id,'progress',s.progress,
      'verified',s.verified,'elapsed_ms',s.elapsed_ms
    ) as record
    from unnest(p_editions) e(id)
    join public.play_sessions s on s.actor_key=actor and s.challenge_key='tajenka:' || e.id and s.puzzle_id=e.id
    where s.player_id=p_player and s.mode='tajenka' and not s.finished
      and not exists (select from done where done.puzzle_id=s.puzzle_id)
      and (jsonb_array_length(s.progress->'found')>0 or (s.progress->>'hints')::int>0)
  )
  select jsonb_build_object(
    'inProgress',coalesce((select jsonb_agg(record) from partial),'[]'::jsonb),
    'completed',coalesce((select jsonb_agg(record) from done),'[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.proplet_tajenka_progress_v1(uuid,text[],jsonb)
  from public, anon, authenticated;
grant execute on function public.proplet_tajenka_progress_v1(uuid,text[],jsonb) to service_role;
commit;
