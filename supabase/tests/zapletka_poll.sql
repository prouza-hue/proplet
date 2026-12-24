-- Disposable PostgreSQL. UTC session time checks that both boundaries follow Prague.
begin;
set local timezone = 'UTC';
set local proplet_test.zapletka_now = '2026-12-26 22:59:59+00';
create or replace function proplet_private.zapletka_clock_v1() returns timestamptz
  language sql stable security invoker set search_path = '' as $$
    select current_setting('proplet_test.zapletka_now')::timestamptz
  $$;
insert into proplet_private.zapletka_editions(board_id,pack,source_index,issue_date,payload)
  select id,pack,slot,issued,jsonb_build_object('id',id,'pack',pack,'sourceIndex',slot,
    'published',issued,'title','Fixture','rows','[[],[],[],[]]'::jsonb,'answer','A','accept','["A"]'::jsonb)
  from (values
    ('z-easy-001','easy',0,date '2026-12-24'),
    ('z-hard-005','hard',4,date '2027-01-01')
  ) as fixture(id,pack,slot,issued);

set local role service_role;
create function pg_temp.poll(p uuid, g uuid, t uuid, action text,
                             activity text default 'none', answers jsonb default null)
returns text language plpgsql security invoker as $$
declare reply jsonb := public.proplet_zapletka_poll_v1(p,g,t,action,activity,answers);
begin
  if reply->>'state'='claimed' then
    assert (reply->>'endsAt')::timestamptz = timestamptz '2027-01-02 23:00:00+00';
    assert reply-'endsAt'='{"state":"claimed"}'::jsonb;
  else
    assert reply=jsonb_build_object('state',reply->>'state'), 'private fields escaped in the receipt';
  end if;
  return reply->>'state';
end $$;

do $test$
declare
  rpc regprocedure := 'public.proplet_zapletka_poll_v1(uuid,uuid,uuid,text,text,jsonb)'::regprocedure;
  tab regclass := 'proplet_private.zapletka_poll'::regclass;
  winner uuid := gen_random_uuid(); early uuid := gen_random_uuid(); adopter uuid := gen_random_uuid();
  guest uuid := gen_random_uuid(); other_guest uuid := gen_random_uuid();
  late_guest uuid := gen_random_uuid();
  phone uuid := gen_random_uuid(); desktop uuid := gen_random_uuid(); spare uuid := gen_random_uuid();
  guest_ticket uuid := gen_random_uuid(); extra_ticket uuid := gen_random_uuid();
  first_ballot jsonb := '{"rating":5,"difficulty":1,"frequency":"alternate","note":"  private  "}';
  other_ballot jsonb := '{"rating":1,"difficulty":5,"frequency":"twice_weekly"}';
  unfinished jsonb := '{"first":true,"solved":{"0":"MOST"},"h":[0,0,0,0,0],"blocked":0,
    "blockedRows":[],"guesses":0,"win":false,"alt":"","pad":[[],[],[],[]],"groups":[]}';
  won jsonb := unfinished || '{"win":true,"guesses":1,"winAt":{"early":true,"found":1,"assisted":false}}'::jsonb;
  bad jsonb; original jsonb;
begin
  assert not has_function_privilege('anon',rpc,'execute');
  assert not has_function_privilege('authenticated',rpc,'execute');
  assert has_function_privilege('service_role',rpc,'execute');
  assert not (select prosecdef from pg_proc where oid=rpc);
  assert (select relrowsecurity from pg_class where oid=tab);
  assert not has_table_privilege('anon',tab,'select, insert, update, delete');
  assert not has_table_privilege('authenticated',tab,'select, insert, update, delete');
  insert into public.players(id,name,family_code,token_hash)
    select id,'Poll QA','SOLO_'||left(id::text,8),id::text from unnest(array[winner,early,adopter]) id;
  perform public.proplet_zapletka_award_v1(winner,'z-easy-001');
  insert into proplet_private.zapletka_progress(player_id,board_id,state)
    values(early,'z-easy-001',unfinished),(adopter,'z-hard-005',won);
  assert pg_temp.poll(winner,null,phone,'claim')='closed';
  assert pg_temp.poll(null,guest,guest_ticket,'claim','completed')='closed';

  perform set_config('proplet_test.zapletka_now','2026-12-26 23:00:00+00',true);
  assert pg_temp.poll(early,null,spare,'claim','completed')='ineligible', 'a local flag cannot prove a win';
  assert pg_temp.poll(adopter,null,spare,'claim','completed')='ineligible', 'future win accepted';
  assert pg_temp.poll(null,guest,guest_ticket,'claim')='ineligible';
  assert pg_temp.poll(null,guest,guest_ticket,'claim','played')='ineligible';
  assert pg_temp.poll(null,null,phone,'claim','completed')='invalid';
  assert pg_temp.poll(winner,guest,phone,'claim','completed')='invalid';
  assert not exists (select from proplet_private.zapletka_poll);

  -- The old receipt alone qualifies. Two devices cannot both display the invitation.
  assert pg_temp.poll(winner,null,phone,'claim')='claimed';
  assert pg_temp.poll(winner,null,phone,'claim')='claimed';
  assert pg_temp.poll(winner,null,desktop,'claim')='busy';
  assert pg_temp.poll(null,guest,phone,'claim','completed')='invalid';
  assert pg_temp.poll(early,null,phone,'submit','none',first_ballot)='invalid';
  perform set_config('proplet_test.zapletka_now','2026-12-26 23:00:30+00',true);
  assert pg_temp.poll(winner,null,desktop,'claim')='claimed';
  assert pg_temp.poll(winner,null,phone,'shown')='invalid';
  assert pg_temp.poll(winner,null,phone,'submit','none',first_ballot)='invalid';
  foreach bad in array array[
    first_ballot-'rating',first_ballot-'difficulty',first_ballot-'frequency',
    first_ballot||'{"rating":0}'::jsonb,first_ballot||'{"rating":"5"}'::jsonb,
    first_ballot||'{"difficulty":6}'::jsonb,first_ballot||'{"difficulty":true}'::jsonb,
    first_ballot||'{"frequency":"sometimes"}'::jsonb,first_ballot||'{"extra":"identity"}'::jsonb,
    first_ballot||jsonb_build_object('note',repeat('x',301))
  ] loop
    assert pg_temp.poll(winner,null,desktop,'submit','none',bad)='invalid';
  end loop;
  assert (select shown_at is null and submitted_at is null and rating is null
          from proplet_private.zapletka_poll where player_id=winner);

  -- A delayed impression, a second submission and a late dismissal leave the first vote intact.
  assert pg_temp.poll(winner,null,desktop,'submit','none',first_ballot)='ok';
  select to_jsonb(s) into strict original from proplet_private.zapletka_poll s where player_id=winner;
  assert original @> '{"rating":5,"difficulty":1,"frequency":"alternate","note":"private"}'::jsonb;
  assert original->>'shown_at' is not null and original->>'submitted_at' is not null;
  assert pg_temp.poll(winner,null,desktop,'shown')='ok';
  assert pg_temp.poll(winner,null,desktop,'submit','none',other_ballot)='ok';
  assert pg_temp.poll(winner,null,desktop,'dismiss')='ok';
  assert pg_temp.poll(winner,null,phone,'claim')='seen';
  assert (select to_jsonb(s) from proplet_private.zapletka_poll s where player_id=winner)=original;

  -- A validated one-word win qualifies even while the normal award is still in flight.
  perform public.proplet_zapletka_progress_v1(early,jsonb_build_array(
    jsonb_build_object('boardId','z-easy-001','revision',1,'round',won)));
  assert pg_temp.poll(early,null,spare,'claim')='claimed';
  assert pg_temp.poll(early,null,spare,'shown')='ok';
  assert pg_temp.poll(early,null,spare,'dismiss')='ok';
  assert pg_temp.poll(early,null,spare,'submit','none',first_ballot)='invalid';
  assert pg_temp.poll(early,null,phone,'claim')='seen';
  assert (select dismissed_at is not null and submitted_at is null and note is null
          from proplet_private.zapletka_poll where player_id=early);
  assert not exists (select from public.account_rewards where player_id=early);

  -- An unseen reservation on a second device cannot block transfer of a guest's vote.
  perform public.proplet_zapletka_award_v1(adopter,'z-easy-001');
  assert pg_temp.poll(adopter,null,phone,'claim')='claimed';
  assert pg_temp.poll(null,guest,guest_ticket,'claim','completed')='claimed';
  assert pg_temp.poll(adopter,guest,guest_ticket,'adopt')='missing';
  assert pg_temp.poll(null,guest,guest_ticket,'shown')='ok';
  assert pg_temp.poll(null,guest,guest_ticket,'submit','none',other_ballot)='ok';
  assert pg_temp.poll(adopter,other_guest,guest_ticket,'adopt')='missing';
  assert pg_temp.poll(adopter,guest,guest_ticket,'adopt')='seen';
  assert pg_temp.poll(adopter,guest,guest_ticket,'adopt')='seen';
  assert pg_temp.poll(adopter,null,phone,'claim')='seen';
  assert pg_temp.poll(null,guest,guest_ticket,'submit','none',first_ballot)='invalid';
  assert (select ticket=guest_ticket and guest_id is null and note is null and rating=1
          from proplet_private.zapletka_poll where player_id=adopter);

  -- Two separate guests later sign into the same account. Its first vote wins.
  perform set_config('proplet_test.zapletka_now','2027-01-02 22:59:59+00',true);
  assert pg_temp.poll(null,other_guest,extra_ticket,'claim','completed')='claimed';
  assert pg_temp.poll(null,other_guest,extra_ticket,'submit','none',
                      first_ballot||jsonb_build_object('note',repeat('x',300)))='ok';
  assert pg_temp.poll(adopter,other_guest,extra_ticket,'adopt')='seen';
  assert (select rating=1 from proplet_private.zapletka_poll where player_id=adopter);
  assert (select count(*)=3 and count(submitted_at)=2 and count(dismissed_at)=1
          from proplet_private.zapletka_poll);

  assert pg_temp.poll(null,late_guest,phone,'claim','completed')='claimed';
  assert pg_temp.poll(null,late_guest,phone,'shown')='ok';
  perform set_config('proplet_test.zapletka_now','2027-01-02 23:00:00+00',true);
  assert pg_temp.poll(null,late_guest,phone,'submit','none',first_ballot)='closed';
  assert (select submitted_at is null from proplet_private.zapletka_poll where guest_id=late_guest);
  assert pg_temp.poll(winner,null,desktop,'claim')='closed';
  assert pg_temp.poll(winner,null,desktop,'submit','none',other_ballot)='closed';
  assert pg_temp.poll(null,guest,phone,'claim','completed')='closed';
  assert (select to_jsonb(s) from proplet_private.zapletka_poll s where player_id=winner)=original;
  assert (select count(*)=2 and sum(points)=200 from public.account_rewards where player_id in (winner,early,adopter));
  delete from public.players where id=winner;
  assert not exists (select from proplet_private.zapletka_poll where player_id=winner);
  assert (select rating=1 from proplet_private.zapletka_poll where player_id=adopter);
end $test$;
rollback;
