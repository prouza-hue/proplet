-- Disposable accounts and synthetic paths. The API validates the paths before this RPC.
begin;
update public.fair_play_policy set enabled=true, daily_from=date '2026-09-17' where singleton;
set local role service_role;

do $test$
declare
  rpc regprocedure := 'public.proplet_tajenka_progress_v1(uuid,text[],jsonb)'::regprocedure;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  desktop uuid := gen_random_uuid();
  board text := 'tajenka-v2-week-49';
  editions text[] := array[board];
  challenge text := 'tajenka:' || board;
  empty_state jsonb := '{"inProgress":[],"completed":[]}';
  phone jsonb := '{"found":[{"answerIndex":2,"word":"MOST","path":[0,1,2,3],"colorIndex":0}],
                   "elapsedMs":14000,"moves":3,"wrongAttempts":1,"hints":2,"maxHintLevel":2}';
  live jsonb := '{"found":[{"answerIndex":1,"word":"KNIHA","path":[6,7,8,9,10],"colorIndex":0}],
                  "elapsedMs":9000,"moves":6,"wrongAttempts":3,"hints":1,"maxHintLevel":1,"calmMode":true}';
  saves jsonb := jsonb_build_array(jsonb_build_object(
    'puzzle_id',board,'attempt_id','phone-attempt','progress',phone));
  response jsonb;
  before_row jsonb;
  after_row jsonb;
  result_row jsonb;
begin
  assert not has_function_privilege('anon',rpc,'execute');
  assert not has_function_privilege('authenticated',rpc,'execute');
  assert has_function_privilege('service_role',rpc,'execute');
  assert not (select prosecdef from pg_proc where oid=rpc);
  insert into public.players(id,name,family_code,token_hash)
    select id,'Tajenka QA','SOLO_'||left(id::text,8),id::text from unnest(array[a,b]) id;

  -- The phone's first upload must not start a clock or invent verified timing.
  response := public.proplet_tajenka_progress_v1(a,editions,saves);
  assert response @> '{"completed":[],"inProgress":[{"puzzle_id":"tajenka-v2-week-49",
          "attempt_id":"phone-attempt","verified":false,"elapsed_ms":14000}]}';
  assert response#>'{inProgress,0,progress,found}' = phone->'found';
  select to_jsonb(s) into strict before_row from public.play_sessions s where player_id=a;
  assert before_row @> '{"active":false,"finished":false,"verified":false}';
  assert public.proplet_tajenka_progress_v1(a,editions,'[]') = response;
  assert public.proplet_tajenka_progress_v1(a,editions,saves) = response;
  assert (select to_jsonb(s) from public.play_sessions s where player_id=a) = before_row;
  assert public.proplet_tajenka_progress_v1(a,array['tajenka-v2-week-48'],'[]') = empty_state;
  assert public.proplet_tajenka_progress_v1(b,editions,'[]') = empty_state, 'account A leaked into B';

  -- A real desktop lease survives account refresh and a newer autosave with no new words.
  perform public.proplet_play_session_v1('p:'||b,b,challenge,board,'tajenka','desktop-attempt',
    desktop,1,'open','{"found":[],"elapsedMs":0}');
  assert public.proplet_tajenka_progress_v1(b,editions,'[]') = empty_state, 'empty open counted as started';
  perform public.proplet_play_session_v1('p:'||b,b,challenge,board,'tajenka','desktop-attempt',
    desktop,2,'pulse',live);
  select to_jsonb(s) into strict before_row from public.play_sessions s where player_id=b;
  assert before_row @> '{"active":true,"verified":true,"sequence":2}';
  perform public.proplet_tajenka_progress_v1(b,editions,
    jsonb_set(saves,'{0,progress}',live || '{"elapsedMs":600000}'::jsonb));
  assert (select to_jsonb(s) from public.play_sessions s where player_id=b) = before_row,
    'an autosave without new discoveries changed verified desktop time';

  -- Recover a different word while the desktop owns the attempt.
  response := public.proplet_tajenka_progress_v1(b,editions,saves);
  assert response#>>'{inProgress,0,attempt_id}' = 'desktop-attempt';
  assert response#>'{inProgress,0,progress}' @> '{"moves":6,"wrongAttempts":3,"hints":2,
    "maxHintLevel":2,"calmMode":true,"found":[{"answerIndex":1},{"answerIndex":2}]}';
  assert jsonb_array_length(response#>'{inProgress,0,progress,found}') = 2;
  select to_jsonb(s) into strict after_row from public.play_sessions s where player_id=b;
  assert not (after_row->>'verified')::boolean;
  assert (after_row->>'elapsed_ms')::bigint = greatest(14000,(before_row->>'elapsed_ms')::bigint);
  assert after_row - array['progress','elapsed_ms','verified'] =
         before_row - array['progress','elapsed_ms','verified'], 'recovery changed lease, clock anchor or attempt';
  assert public.proplet_tajenka_progress_v1(b,editions,saves) = response;
  assert (select to_jsonb(s) from public.play_sessions s where player_id=b) = after_row;
  assert not exists (select from public.results where player_id in (a,b));

  -- A finished clock can precede its result. A committed result can outlive an unfinished clock.
  perform public.proplet_play_session_v1('p:'||b,b,challenge,board,'tajenka','desktop-attempt',
    desktop,3,'finish',after_row->'progress');
  select to_jsonb(s) into strict before_row from public.play_sessions s where player_id=b;
  assert before_row @> '{"finished":true}';
  insert into public.results(id,player_id,puzzle_id,challenge_key,mode,difficulty,best_elapsed_ms,
                             best_moves,points,hints_used,clean_solve,completed_at)
    values(gen_random_uuid(),a,board,challenge,'tajenka','medium',31000,8,200,2,false,now())
    returning to_jsonb(results) into result_row;
  select to_jsonb(s) into strict after_row from public.play_sessions s where player_id=a;
  saves := jsonb_set(saves,'{0,progress}',live || '{"hints":4}'::jsonb);
  assert public.proplet_tajenka_progress_v1(b,editions,saves) = empty_state, 'uncommitted finish became a win';
  assert (select to_jsonb(s) from public.play_sessions s where player_id=b) = before_row;
  response := public.proplet_tajenka_progress_v1(a,editions,saves);
  assert response->'inProgress' = '[]'::jsonb and jsonb_array_length(response->'completed') = 1;
  assert response#>'{completed,0}' @> '{"puzzleId":"tajenka-v2-week-49","points":200,"hintsUsed":2}';
  assert (select to_jsonb(s) from public.play_sessions s where player_id=a) = after_row;
  assert (select to_jsonb(r) from public.results r where player_id in (a,b)) = result_row;
  assert not exists (select from public.account_rewards where player_id in (a,b));
  assert not exists (select from public.puzzle_runs where player_id in (a,b));
end $test$;
rollback;
