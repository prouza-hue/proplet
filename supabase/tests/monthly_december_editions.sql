-- Roll back every synthetic account, receipt and change to the competition clock.
begin;
set local timezone = 'Europe/Prague';
-- Small fixtures cannot reproduce a player with thousands of sessions.
-- Guard the three run-local keys even when the planner prefers a seq scan.
do $$
declare
  src text := pg_get_functiondef('proplet_private.monthly_editions_v4(date,timestamptz)'::regprocedure);
begin
  assert position('s.actor_key=''p:''||pr.player_id::text' in src)>0
     and position('s.challenge_key=pr.challenge_key' in src)>0
     and position('s.puzzle_id=pr.puzzle_id' in src)>0,
     'Monthly lookup must bind the full play session key to the same run';
end $$;
update public.monthly_competition_settings set enabled = true, rules_approved = true,
  launch_month = date '2026-11-01', late_sync_policy = 'review-close', scoring_version = 3,
  isolated = true, preview_now = '2026-12-13 23:59:59', preview_anchor_at = null where singleton;

create function pg_temp.dec_clock(t timestamptz) returns void language sql as $$
  update public.monthly_competition_settings set preview_now = t where singleton
$$;

-- Seed the durable evidence consumed by the leaderboard. An optional measured Extra
-- goes through the normal play-session RPC so the timing guards run on insert.
create function pg_temp.dec_result(p uuid, game text, board text, challenge text, played timestamptz,
  synced timestamptz, flags jsonb default '{}', measured_ms integer default null) returns void language plpgsql as $$
declare
  cmd uuid := gen_random_uuid(); attempt text := 'qa-' || cmd::text; owner_id uuid := gen_random_uuid();
  receipt jsonb := jsonb_build_object('firstCompletion', true, 'awardedPoints', 200) || flags;
  b public.daily_special_bindings; difficulty_value text := 'medium';
begin
  if game = 'daily_special' then
    select * into strict b from public.daily_special_bindings where puzzle_id = board;
    difficulty_value := b.difficulty;
  end if;
  if measured_ms is not null then
    perform public.proplet_play_session_v1('p:'||p,p,challenge,board,game,attempt,owner_id,1,'open',
      '{"elapsedMs":0,"hints":0,"maxHintLevel":0,"calmMode":false,"found":[]}');
    perform public.proplet_play_session_v1('p:'||p,p,challenge,board,game,attempt,owner_id,2,'finish',
      jsonb_build_object('elapsedMs',measured_ms,'hints',0,'maxHintLevel',0,'calmMode',false,'found','[]'::jsonb));
    update public.play_sessions set last_seen = played where player_id = p and attempt_id = attempt;
  end if;
  insert into public.result_commands(id,player_id,idempotency_key,request_digest,command_digest,receipt,created_at,committed_at)
    values(cmd,p,attempt,repeat('a',64),repeat('b',64),receipt,played,synced);
  insert into public.results(id,player_id,puzzle_id,challenge_key,mode,difficulty,daily_date,best_elapsed_ms,best_moves,
    points,hints_used,clean_solve,completed_at) values(gen_random_uuid(),p,board,challenge,game,difficulty_value,b.daily_date,
    coalesce(measured_ms,31000),12,200,0,true,played) on conflict(player_id,challenge_key) do nothing;
  insert into public.puzzle_runs(id,attempt_id,result_command_id,player_id,puzzle_id,challenge_key,mode,difficulty,
    elapsed_ms,moves,hints_used,clean_solve,completed_at) values(gen_random_uuid(),attempt,cmd,p,board,challenge,game,
    difficulty_value,coalesce(measured_ms,31000),12,0,true,played);
end $$;

create function pg_temp.dec_spojky(p uuid, board text, at_time timestamptz, measured_ms int default null)
returns void language plpgsql as $$
begin
  insert into public.account_rewards(id,player_id,reward_key,reward_type,puzzle_id,granted_at,points)
    values(gen_random_uuid(),p,'spojky_v1:'||board,'spojky',board,at_time,200)
    on conflict(player_id,reward_key) do nothing;
  if measured_ms is not null then
    insert into public.spojky_attempts(player_id,board_id,owner_id,sequence,elapsed_ms,completed_at,hints_used,moves)
      values(p,board,gen_random_uuid(),1,measured_ms,at_time,0,12);
  end if;
end $$;

create function pg_temp.expect_score(p uuid, editions integer, stamps integer, feature integer, label text)
returns jsonb language plpgsql as $$
declare s jsonb; r jsonb;
begin
  s := public.proplet_monthly_state_v1(p, date '2026-12-01'); r := s->'me';
  if (s->>'scoringVersion')::int is distinct from 4 or s->>'rulesVersion' is distinct from 'monthly-editions-v4'
    or (s#>>'{scoring,totalMax}')::int is distinct from
       (case when public.proplet_monthly_now_v1() >= timestamptz '2026-12-24 00:00 Europe/Prague' then 3830 else 3650 end)
    or (s->>'competitionDate')::date
      is distinct from (public.proplet_monthly_now_v1() at time zone 'Europe/Prague')::date
    or (r->>'editionPoints')::int is distinct from editions or (r->>'stampPoints')::int is distinct from stamps
    or (r->>'featurePoints')::int is distinct from feature or (r->>'points')::numeric is distinct from
       ((r->>'dailyPoints')::numeric + (r->>'otherPoints')::numeric + editions + stamps + feature) then
    raise exception 'December %: expected % editions, % stamps, % confirmed feature; actual %', label, editions, stamps, feature, r;
  end if;
  return r;
end $$;

do $$
declare
  players uuid[]; main uuid; edge uuid; i integer; s jsonb; r jsonb; frozen jsonb; podium jsonb;
  month_start constant date := date '2026-12-01';
  board_a constant text := 'spojky-cross-03-v1'; board_b constant text := 'spojky-cross-09-v1';
  t39 constant text := 'tajenka-v2-week-39'; t53 constant text := 'tajenka-v2-week-53';
  t54 constant text := 'tajenka-v2-week-54';
  extra_a public.daily_special_bindings; extra_b public.daily_special_bindings;
begin
  select jsonb_object_agg(mode,n) into r from (
    select mode,count(distinct puzzle_id) as n from proplet_private.monthly_december_editions_v4 group by mode
  ) editions;
  assert r = '{"tajenka":18,"spojky":11,"daily_special":7}'::jsonb;
  assert (r->>'tajenka')::int*20+(r->>'spojky')::int*35+(r->>'daily_special')::int*45=1060;
  select array_agg(gen_random_uuid()) into players from generate_series(1,7);
  main := players[1]; edge := players[7];
  insert into public.players(id,name,family_code,token_hash)
    select id,'December QA '||n,'SOLO_DEC_QA',id::text from unnest(players) with ordinality as p(id,n);
  -- 30 old first solves at 200 XP fill the 6,000 XP pool before rollout.
  for i in 1..30 loop
    perform pg_temp.dec_result(main,'free','qa-free-'||i,'free:qa-free-'||i,'2026-12-10 10:00','2026-12-10 10:01');
  end loop;
  r := pg_temp.expect_score(main,0,0,0,'before launch');
  assert (r->>'otherPoints')::numeric = 500 and (r->>'points')::numeric = 500;
  -- The old and new formula agree on every participant's pre-launch total and rank.
  assert not exists(select 1 from jsonb_array_elements(public.proplet_monthly_standings_v1(month_start)) d
    full join jsonb_array_elements(public.proplet_monthly_standings_quality_v2(month_start)) old
      on d->>'playerId' = old->>'playerId'
    where (d->'points',d->'rank') is distinct from (old->'points',old->'rank'));
  assert public.proplet_monthly_state_v1(main,date '2026-11-01')->>'rulesVersion' = 'monthly-independence-v3';

  perform pg_temp.dec_clock('2026-12-14 12:00');
  perform pg_temp.dec_spojky(main,board_a,'2026-12-14 09:00',30010);
  perform pg_temp.dec_spojky(main,board_a,'2026-12-14 10:00');
  r := pg_temp.expect_score(main,35,10,0,'first Spojky and duplicate');
  assert (r->>'points')::numeric = 545 and (r->>'dailyPoints')::numeric = 0;
  perform pg_temp.dec_clock('2026-12-16 12:00');
  perform pg_temp.dec_spojky(main,board_b,'2026-12-15 09:00',50001);
  perform pg_temp.expect_score(main,70,10,0,'second different Spojky');
  perform pg_temp.dec_result(main,'tajenka',t39,'tajenka:'||t39,'2026-12-14 11:00','2026-12-14 11:00');
  perform pg_temp.dec_result(main,'tajenka',t39,'tajenka:'||t39,'2026-12-15 11:00','2026-12-15 11:00',
    '{"firstCompletion":false,"awardedPoints":0}');
  perform pg_temp.expect_score(main,90,20,0,'second mode plus replay');
  select * into strict extra_a from public.daily_special_bindings where daily_date = '2026-12-16';
  perform pg_temp.dec_result(main,'daily_special',extra_a.puzzle_id,extra_a.challenge_key,'2026-12-16 09:00','2026-12-16 09:01');
  perform pg_temp.expect_score(main,135,20,0,'third mode awards its edition without a third stamp');

  -- A made-up Tajenka key, a mismatched puzzle, an old edition, a practice run,
  -- a migrated slot and future publication cannot produce December points.
  perform pg_temp.dec_spojky(edge,'spojky-qa-unscheduled','2026-12-14 10:00');
  perform pg_temp.dec_result(edge,'tajenka',t39,'tajenka:unknown','2026-12-14 11:00','2026-12-14 11:00');
  perform pg_temp.dec_result(edge,'tajenka','wrong-board','tajenka:'||t39,'2026-12-14 11:15','2026-12-14 11:15');
  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-38','tajenka:tajenka-v2-week-38','2026-12-14 12:00','2026-12-14 12:00');
  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-40','tajenka:tajenka-v2-week-40','2026-12-15 11:00','2026-12-15 11:00','{"transferredSlot":true}');
  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-41','tajenka:tajenka-v2-week-41','2026-12-16 11:00','2026-12-16 11:00','{"practice":true}');
  perform pg_temp.dec_result(edge,'tajenka',t53,'tajenka:'||t53,'2026-12-16 11:00','2026-12-16 11:00');
  perform pg_temp.expect_score(edge,0,0,0,'untrusted identity, publication date and receipt exclusions');

  -- Board A has a native first-place tie. Board B is a different result and
  -- contributes no second feature award to the same player.
  for i in 2..4 loop
    perform pg_temp.dec_spojky(players[i],board_a,'2026-12-14 10:00',case when i=2 then 30990 else 30000+i*1000 end);
  end loop;
  r := pg_temp.expect_score(main,135,20,0,'four measured players');
  assert coalesce((r#>>'{decemberRounds,0,pendingFeaturePoints}')::int,0) = 0;
  perform pg_temp.dec_spojky(players[5],board_a,'2026-12-14 10:00',45000);
  for i in 2..5 loop
    perform pg_temp.dec_spojky(players[i],board_b,'2026-12-15 10:00',case when i<=3 then i*10000 when i=5 then 50900 else 50000+i*1000 end);
  end loop;
  r := pg_temp.expect_score(main,135,20,0,'open leaderboard');
  assert (r#>>'{decemberRounds,0,pendingFeaturePoints}')::int = 10;
  perform pg_temp.dec_clock('2026-12-22 23:59:59');
  perform pg_temp.expect_score(main,135,20,0,'feature pending throughout sync window');
  perform pg_temp.dec_clock('2026-12-23 00:00');
  r := pg_temp.expect_score(main,135,20,10,'best single board when round closes');
  assert (r#>>'{decemberRounds,0,bestRank}')::int = 1 and (r#>>'{decemberRounds,0,fieldSize}')::int = 5;
  assert ((public.proplet_monthly_state_v1(players[2],month_start))#>>'{me,featurePoints}')::int = 10;
  assert ((public.proplet_monthly_state_v1(players[3],month_start))#>>'{me,featurePoints}')::int = 6;
  assert ((public.proplet_monthly_state_v1(players[5],month_start))#>>'{me,featurePoints}')::int = 3;
  -- A first edition credited exactly at the weekly deadline can still earn
  -- its monthly rate, but cannot change that week's stamp or podium.
  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-45','tajenka:tajenka-v2-week-45',
    '2026-12-20 23:00','2026-12-23 00:00','{}',32000);
  perform pg_temp.expect_score(edge,20,0,0,'late first edition and weekly deadline');

  -- Extra uses native verified timing. An unmeasured fifth solve counts as
  -- an edition, but cannot open the bonus podium for four measured players.
  select * into strict extra_b from public.daily_special_bindings where daily_date = '2026-12-23';
  perform pg_temp.dec_clock('2026-12-23 23:00');
  for i in 1..5 loop
    perform pg_temp.dec_result(players[i],'daily_special',extra_b.puzzle_id,extra_b.challenge_key,
      '2026-12-23 10:00','2026-12-23 10:05', '{}',case when i<=4 then 30000+i*1000 end);
  end loop;
  r := pg_temp.expect_score(main,180,30,10,'fresh stamp in second round');
  assert coalesce((r#>>'{decemberRounds,1,pendingFeaturePoints}')::int,0) = 0;
  perform pg_temp.dec_result(players[6],'daily_special',extra_b.puzzle_id,extra_b.challenge_key,
    '2026-12-23 10:00','2026-12-23 11:00','{}',31000);
  r := pg_temp.expect_score(main,180,30,10,'verified Extra cohort');
  assert (r#>>'{decemberRounds,1,pendingFeaturePoints}')::int = 10;
  perform pg_temp.dec_clock('2026-12-29 23:59:59');
  perform pg_temp.expect_score(main,180,30,10,'second round provisional');
  perform pg_temp.dec_clock('2026-12-30 00:00');
  perform pg_temp.expect_score(main,180,30,20,'second round confirmed');
  perform pg_temp.dec_result(main,'tajenka',t53,'tajenka:'||t53,'2026-12-28 11:00','2026-12-28 11:00');
  perform pg_temp.dec_result(main,'tajenka',t53,'tajenka:'||t53,'2026-12-29 11:00','2026-12-29 11:00',
    '{"firstCompletion":false,"awardedPoints":0}');
  perform pg_temp.expect_score(main,200,40,20,'finale needs two distinct editions');
  perform pg_temp.dec_result(main,'tajenka',t54,'tajenka:'||t54,'2026-12-29 12:00','2026-12-29 12:00');
  r := pg_temp.expect_score(main,220,40,30,'second distinct finale Tajenka');
  assert (r#>>'{decemberRounds,2,editionCounts,tajenka}')::int = 2;

  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-44','tajenka:tajenka-v2-week-44',
    '2026-12-29 12:00','2026-12-29 12:00');
  r := pg_temp.expect_score(edge,40,0,0,'playing a previous round in the finale');
  assert (r#>>'{decemberRounds,0,editionCounts,tajenka}')::int=2;

  -- On-time first completions can synchronize until (but not including) the
  -- close. The earlier, authenticated play-session finish supplies the date.
  perform pg_temp.dec_result(main,'tajenka','tajenka-v2-week-55','tajenka:tajenka-v2-week-55',
    '2026-12-31 16:00','2027-01-02 23:59:59','{}',35000);
  perform pg_temp.dec_result(main,'tajenka','tajenka-v2-week-56','tajenka:tajenka-v2-week-56',
    '2026-12-31 17:00','2027-01-03 00:00','{}',35000);
  perform pg_temp.dec_result(edge,'tajenka','tajenka-v2-week-56','tajenka:tajenka-v2-week-56',
    '2026-12-31 16:00','2027-01-02 13:00');
  perform pg_temp.dec_clock('2027-01-02 23:59:58');
  perform pg_temp.expect_score(edge,40,0,0,'client time alone cannot establish December completion');
  perform pg_temp.expect_score(main,220,40,30,'unsynced results stay out');
  perform pg_temp.dec_clock('2027-01-02 23:59:59');
  perform pg_temp.expect_score(main,240,40,30,'last valid second');
  perform public.proplet_finalize_monthly_competition_v1();
  assert not exists(select 1 from public.monthly_competition_rounds where month=month_start);
  perform pg_temp.dec_clock('2027-01-03 00:00');
  perform pg_temp.expect_score(main,240,40,30,'exact cutoff excluded');
  perform public.proplet_finalize_monthly_competition_v1();
  s := public.proplet_monthly_state_v1(main,month_start);
  assert s->>'status' = 'closed' and (s#>>'{me,points}')::numeric = 810;
  assert (select scoring_version = 4 from public.monthly_competition_rounds where month=month_start);
  select standings into strict frozen from public.monthly_competition_rounds where month=month_start;
  select jsonb_agg(to_jsonb(b) order by b.player_id) into podium from public.monthly_competition_badges b where month=month_start;
  assert jsonb_array_length(podium)=3 and exists(select from jsonb_array_elements(podium) b
    where b->>'player_id'=main::text and b->>'rank'='1' and (b->>'points')::numeric=810);
  assert not exists(select from jsonb_array_elements(s->'standings') entry where entry ? 'decemberRounds');
  assert jsonb_array_length(s#>'{me,decemberRounds}')=3;
  -- Source records can subsequently change: ordinary reads and finalizer retries must serve the sealed standings.
  delete from public.spojky_attempts where player_id=main and board_id=board_a;
  assert (public.proplet_finalize_monthly_competition_v1()->>'finalized')::int=0;
  assert frozen=(select standings from public.monthly_competition_rounds where month=month_start);
  assert s->'me'=public.proplet_monthly_state_v1(main,month_start)->'me';
  s:=public.proplet_monthly_state_v1(null,'2027-01-01');
  assert s->>'rulesVersion'='monthly-independence-v3' and jsonb_array_length(s->'previousPodium')=3;
  assert not exists(select from jsonb_array_elements(s->'previousPodium') entry where entry ? 'decemberRounds');

  -- The audited correction is the deliberate exception. Recompute from the
  -- corrected clock while retaining the draw and updating the stored badge.
  r := proplet_private.correct_monthly_competition_v1(month_start,main,month_start,1,
    'december-qa-correction','qa-operator','Test retraction of a duplicate clock');
  assert (r->>'scoringVersion')::int=4 and (r->>'revision')::int=2;
  assert (r->>'drawSeed')::uuid=(select seed from proplet_private.monthly_draws where month=month_start);
  s := public.proplet_monthly_state_v1(main,month_start);
  assert (s#>>'{me,points}')::numeric=803 and (s#>>'{me,featurePoints}')::int=23;
  assert exists(select from public.monthly_competition_badges where player_id=main and month=month_start and points=803);
  assert r=proplet_private.correct_monthly_competition_v1(month_start,main,month_start,1,
    'december-qa-correction','qa-operator','Test retraction of a duplicate clock');
end $$;
set local role service_role;
do $$ declare s jsonb;begin
  s := public.proplet_monthly_state_v1(null,date '2026-12-01');
  assert (s->>'scoringVersion')::int=4 and jsonb_array_length(s->'standings')>=7;
  assert jsonb_typeof(public.proplet_monthly_standings_v1(date '2026-12-01'))='array';
end $$;
reset role;
-- The range predicate must not move either Prague midnight to UTC midnight.
do $$
declare
  p uuid := gen_random_uuid();
  m date;
  t timestamptz;
  i integer := 0;
  xp bigint;
begin
  insert into public.players(id,name,family_code,token_hash)
    values(p,'Monthly boundary QA','SOLO_DEC_QA',p::text);
  perform pg_temp.dec_clock('2027-01-05 12:00');
  foreach m in array array[date '2026-03-01',date '2026-10-01',date '2026-12-01'] loop
    foreach t in array array[m::timestamptz - interval '1 second', m::timestamptz,
                             (m + interval '1 month')::timestamptz - interval '1 second',
                             (m + interval '1 month')::timestamptz] loop
      i := i+1;
      perform pg_temp.dec_result(p,'free','boundary-'||i,'free:boundary-'||i,t,t,
        jsonb_build_object('awardedPoints', 1 << ((i-1)%4)));
    end loop;
    select earned_xp into strict xp from proplet_private.monthly_other_xp_v2(m) where player_id=p;
    assert xp=2+4, 'Only the first and last seconds of the local month count';
  end loop;
end $$;
rollback;
