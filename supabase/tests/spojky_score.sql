begin;
do $$
declare
    a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
    owner_a uuid := gen_random_uuid(); owner_b uuid := gen_random_uuid();
    board text := 'spojky-clock-qa'; receipt jsonb; first_ms bigint;
begin
    insert into public.players(id,name,family_code,token_hash)
    select id,'Spojky-'||left(id::text,8),'SOLO_'||left(id::text,8),id::text from unnest(array[a,b,c]) id;
    receipt := public.proplet_spojky_attempt_v1(a,board,'resume',owner_a,1,0,0);
    assert receipt->>'status'='ineligible';
    receipt := public.proplet_spojky_attempt_v1(a,board,'open',owner_a,2,0,0);
    assert receipt->>'status'='running';
    update public.spojky_attempts set running_since=clock_timestamp()-interval '6 seconds' where player_id=a and board_id=board;
    receipt := public.proplet_spojky_attempt_v1(a,board,'pause',owner_a,3,2,7);
    first_ms := (receipt->>'elapsedMs')::bigint;
    assert receipt->>'status'='paused' and first_ms between 6000 and 6250;
    assert public.proplet_spojky_attempt_v1(a,board,'pause',owner_a,3,0,0)=receipt;
    assert public.proplet_spojky_attempt_v1(a,board,'finish',owner_a,4,0,0)->>'status'='conflict';
    assert public.proplet_spojky_attempt_v1(a,board,'resume',owner_b,1,0,0)->>'elapsedMs'=first_ms::text;
    assert public.proplet_spojky_attempt_v1(a,board,'pause',owner_a,5,0,0)->>'status'='conflict';
    -- XP may arrive on the parallel award request just before an official finish.
    insert into public.account_rewards(id,player_id,reward_key,reward_type,puzzle_id,points)
        values(gen_random_uuid(),a,'spojky_v1:'||board,'spojky',board,200);
    insert into public.spojky_progress(player_id,board_id,paths,hints)
        values(a,board,'[[],[],[]]',array[1,2,0]);
    receipt := public.proplet_spojky_attempt_v1(a,board,'finish',owner_b,2,0,0);
    assert receipt->>'status'='finished' and receipt->>'moves'='7' and receipt->>'hintsUsed'='3';
    assert public.proplet_spojky_attempt_v1(a,board,'finish',owner_b,3,0,0)=receipt;
    assert public.proplet_spojky_attempt_v1(a,board,'open',owner_a,6,0,0)=receipt;
    assert (select count(*)=1 from public.account_rewards where player_id=a and reward_key='spojky_v1:'||board);

    insert into public.spojky_progress(player_id,board_id,paths,hints,recorded_at)
        values(b,board||'-legacy','[[],[],[]]',array[0,0,0],null);
    assert public.proplet_spojky_attempt_v1(b,board||'-legacy','open',owner_b,1,0,0)->>'status'='ineligible';
    insert into public.account_rewards(id,player_id,reward_key,reward_type,puzzle_id,points)
        values(gen_random_uuid(),c,'spojky_v1:'||board||'-legacy','spojky',board||'-legacy',200);
    assert public.proplet_spojky_attempt_v1(c,board||'-legacy','open',owner_b,1,0,0)->>'status'='ineligible';

    perform public.proplet_spojky_attempt_v1(b,board||'-offline','open',owner_b,1,0,0);
    update public.spojky_attempts set running_since=clock_timestamp()-interval '2 hours' where player_id=b and board_id=board||'-offline';
    assert public.proplet_spojky_attempt_v1(b,board||'-offline','finish',owner_b,2,0,0)->>'status'='ineligible';
    assert public.proplet_spojky_attempt_v1(b,board||'-offline','open',owner_b,3,0,0)->>'status'='ineligible';
    insert into public.spojky_attempts(player_id,board_id,owner_id,sequence,elapsed_ms,completed_at,hints_used,moves)
        values(b,board,owner_b,1,6100,now(),3,7),(c,board,owner_b,1,6010,now(),4,3);
    receipt := public.proplet_spojky_rankings_v1(board,c,0,3);
    assert receipt->>'total'='3' and receipt->'mine'->>'rank'='3';
    assert receipt->'rows'->0->>'rank'='1' and receipt->'rows'->1->>'rank'='1';
    assert jsonb_array_length(public.proplet_spojky_rankings_v1(board,null,2,50)->'rows')=1;
    assert public.proplet_spojky_rankings_v1(board||'-offline',b,0,3)->>'total'='0';
    assert not has_table_privilege('anon','public.spojky_attempts','select');
    assert not has_function_privilege('authenticated','public.proplet_spojky_attempt_v1(uuid,text,text,uuid,bigint,integer,integer)','execute');
end;
$$;
rollback;
