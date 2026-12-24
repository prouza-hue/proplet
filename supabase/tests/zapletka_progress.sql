-- Disposable PostgreSQL only. Both the synthetic catalogue and the clock roll back.
begin;
set local timezone = 'Europe/Prague';
set local proplet_test.zapletka_now = '2026-12-24 12:00:00+01';
create or replace function proplet_private.zapletka_clock_v1() returns timestamptz
  language sql stable security invoker set search_path = '' as $$
    select current_setting('proplet_test.zapletka_now')::timestamptz
  $$;

insert into proplet_private.zapletka_editions(board_id,pack,source_index,issue_date,payload)
  select id,pack,slot,issued,jsonb_build_object('id',id,'pack',pack,'sourceIndex',slot,
    'published',issued,'title','Fixture','rows','[
      ["Samo stylove.","A","MOST","A","A"],["Maso vari.","B","SOVA","B","B"],
      ["Pudra klouze.","C","DRAK","C","C"],["Byli parta.","D","LIPA","D","D"]]'::jsonb,
    'alternatives','{"0":["MOSTY"]}'::jsonb,'answer','Aha','accept','["Aha"]'::jsonb,
    'forms','{"Jinak":["jinak"]}'::jsonb)
  from (values
    ('z-easy-001','easy',0,date '2026-12-24'),
    ('z-easy-002','easy',1,date '2026-12-30')
  ) as fixture(id,pack,slot,issued);

set local role service_role;
create function pg_temp.save_zapletka(p uuid, board text, rev bigint, data jsonb)
  returns jsonb language sql security invoker as $$
    select public.proplet_zapletka_progress_v1(p,jsonb_build_array(
      jsonb_build_object('boardId',board,'revision',rev,'round',data)))
  $$;

do $test$
declare
  rpc regprocedure := 'public.proplet_zapletka_progress_v1(uuid,jsonb)'::regprocedure;
  tab regclass := 'proplet_private.zapletka_progress'::regclass;
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  board text := 'z-easy-001'; future_board text := 'z-easy-002';
  empty_state jsonb := '{"rounds":[],"awards":[]}';
  fresh jsonb := '{"first":true,"solved":{},"h":[0,0,0,0,0],"blocked":0,"blockedRows":[],
                  "guesses":0,"win":false,"alt":"","pad":[[],[],[],[]],"groups":[]}';
  phone jsonb := fresh || '{"solved":{"0":"MOST"},"h":[0,2,0,0,0],"blocked":1,
                           "blockedRows":[0],"guesses":1,"groups":[0],"pad":[[2,1],[],[],[]]}'::jsonb;
  desktop jsonb := fresh || '{"solved":{"1":"SOVA"},"h":[3,0,0,0,0],"blocked":1,
                             "blockedRows":[1],"guesses":1,"groups":[1]}'::jsonb;
  response jsonb; merged jsonb; stored jsonb; winning jsonb; receipt jsonb; legacy jsonb;
  rev bigint;
begin
  assert not has_function_privilege('anon',rpc,'execute');
  assert not has_function_privilege('authenticated',rpc,'execute');
  assert has_function_privilege('service_role',rpc,'execute');
  assert not (select prosecdef from pg_proc where oid=rpc);
  assert not has_table_privilege('anon',tab,'select, insert, update, delete');
  assert not has_table_privilege('authenticated',tab,'select, insert, update, delete');
  assert not has_table_privilege('service_role',tab,'delete');
  insert into public.players(id,name,family_code,token_hash)
    select id,'Zapletka QA','SOLO_'||left(id::text,8),id::text from unnest(array[a,b]) id;

  assert pg_temp.save_zapletka(a,future_board,0,phone) = empty_state;
  assert not exists (select from proplet_private.zapletka_progress where player_id=a);
  response := pg_temp.save_zapletka(a,board,0,phone);
  assert response#>>'{rounds,0,boardId}'=board and response#>>'{rounds,0,revision}'='1';
  assert response#>'{rounds,0,round}'=phone;
  assert public.proplet_zapletka_progress_v1(b,'[]')=empty_state, 'another account saw the phone save';

  -- Both devices started from revision zero and spent their guess on a different row.
  response := pg_temp.save_zapletka(a,board,0,desktop);
  merged := response#>'{rounds,0,round}';
  rev := (response#>>'{rounds,0,revision}')::bigint;
  assert rev>1 and merged->'solved'='{"0":"MOST","1":"SOVA"}'::jsonb;
  assert merged @> '{"blocked":2,"blockedRows":[0,1],"guesses":1,"h":[3,2,0,0,0]}'::jsonb;
  assert merged->'h'='[3,2,0,0,0]'::jsonb and jsonb_array_length(merged->'blockedRows')=2;

  -- A current edit can change the work pad. Old retries and another variant cannot.
  merged := merged || '{"groups":[1,0],"pad":[[1,3],[2],[],[]]}'::jsonb;
  response := pg_temp.save_zapletka(a,board,rev,merged);
  assert response#>'{rounds,0,round}'=merged and (response#>>'{rounds,0,revision}')::bigint>rev;
  select to_jsonb(s) into strict stored from proplet_private.zapletka_progress s where player_id=a;
  assert pg_temp.save_zapletka(a,board,0,phone)=response;
  assert pg_temp.save_zapletka(a,board,0,desktop)=response;
  assert pg_temp.save_zapletka(a,board,0,jsonb_set(phone,'{solved,0}','"MOSTY"'))=response;
  assert public.proplet_zapletka_progress_v1(a,'[]')=response;
  assert (select to_jsonb(s) from proplet_private.zapletka_progress s where player_id=a)=stored,
    'a read or duplicate upload advanced the revision or touched the save time';

  -- A genuinely new row reopens the guess. Later discoveries must not rewrite the first win.
  response := pg_temp.save_zapletka(a,board,0,jsonb_set(fresh,'{solved,2}','"DRAK"'));
  merged := response#>'{rounds,0,round}';
  assert merged->'solved'='{"0":"MOST","1":"SOVA","2":"DRAK"}'::jsonb and merged->>'blocked'='2';
  winning := merged || '{"win":true,"guesses":2,"alt":"Jinak",
                         "winAt":{"found":3,"early":true,"assisted":true}}'::jsonb;
  response := pg_temp.save_zapletka(a,board,(response#>>'{rounds,0,revision}')::bigint,winning);
  assert response#>'{rounds,0,round}'=winning;
  response := pg_temp.save_zapletka(a,board,0,fresh ||
    '{"solved":{"0":"MOSTY","1":"SOVA","2":"DRAK","3":"LIPA"},"win":true,"guesses":1,
      "winAt":{"found":4,"early":false,"assisted":false}}'::jsonb);
  merged := response#>'{rounds,0,round}';
  assert merged @> '{"win":true,"alt":"Jinak","guesses":2,"solved":{"0":"MOST","3":"LIPA"}}'::jsonb;
  assert merged->'winAt'=winning->'winAt' and response->'awards'='[]'::jsonb;
  assert not exists (select from public.account_rewards where player_id in (a,b)), 'sync awarded XP';

  -- A pre-sync receipt proves a win but contains no evidence of individual finds.
  receipt := public.proplet_zapletka_award_v1(b,board);
  assert receipt->>'newlyGranted'='true';
  legacy := public.proplet_zapletka_progress_v1(b,'[]');
  assert legacy->'rounds'='[]'::jsonb and jsonb_array_length(legacy->'awards')=1;
  assert legacy#>'{awards,0}' @> '{"boardId":"z-easy-001","points":100,
                                "monthlyEditionPoints":20,"newlyGranted":false}'::jsonb;
  assert (legacy#>>'{awards,0,grantedAt}')::timestamptz=(receipt->>'grantedAt')::timestamptz;
  assert public.proplet_zapletka_progress_v1(a,'[]')=response;
  assert pg_temp.save_zapletka(b,board,0,winning)#>'{rounds,0,round}'=winning;

  -- The original grant keeps its December bonus. January credit must never be backdated.
  perform set_config('proplet_test.zapletka_now','2027-01-01 00:01:00+01',true);
  perform public.proplet_zapletka_award_v1(a,board);
  assert public.proplet_zapletka_progress_v1(a,'[]')#>>'{awards,0,monthlyEditionPoints}'='0';
  assert public.proplet_zapletka_progress_v1(b,'[]')->'awards'=legacy->'awards';
  assert (select count(*)=2 and sum(points)=200 from public.account_rewards where player_id in (a,b));

  -- A second edition sorts first once released. Neither its receipt nor its state
  -- may appear if a read falls before the publication boundary.
  update proplet_private.zapletka_progress set saved_at=clock_timestamp()-interval '1 minute'
    where player_id=b and board_id=board;
  perform public.proplet_zapletka_award_v1(b,future_board);
  response := pg_temp.save_zapletka(b,future_board,0,winning);
  assert response#>>'{rounds,0,boardId}'=future_board and response#>>'{rounds,1,boardId}'=board;
  assert jsonb_array_length(response->'awards')=2;
  perform set_config('proplet_test.zapletka_now','2026-12-29 23:59:59+01',true);
  response := public.proplet_zapletka_progress_v1(b,'[]');
  assert jsonb_array_length(response->'rounds')=1 and response#>>'{rounds,0,boardId}'=board;
  assert jsonb_array_length(response->'awards')=1 and response#>>'{awards,0,boardId}'=board;

  delete from public.players where id=a;
  assert not exists (select from proplet_private.zapletka_progress where player_id=a);
  assert public.proplet_zapletka_progress_v1(b,'[]')#>'{rounds,0,round}'=winning;
end $test$;
rollback;
