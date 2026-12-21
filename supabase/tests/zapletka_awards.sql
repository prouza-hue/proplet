-- Synthetic time and a private dummy deck never escape this transaction.
begin;
set local timezone = 'Europe/Prague';
update public.monthly_competition_settings set enabled=true,rules_approved=true,
  launch_month=date '2026-11-01',late_sync_policy='review-close',scoring_version=3,
  isolated=true,preview_now='2026-12-23 23:59:59',preview_anchor_at=null where singleton;
create or replace function proplet_private.zapletka_clock_v1() returns timestamptz
  language sql stable security invoker set search_path = '' as $$ select public.proplet_monthly_now_v1() $$;

insert into proplet_private.zapletka_editions(board_id,pack,source_index,issue_date,payload)
  select id,pack,slot,issued,jsonb_build_object('id',id,'pack',pack,'sourceIndex',slot,
    'published',issued,'title','Fixture','rows','[[],[],[],[]]'::jsonb,'answer','A','accept','["A"]'::jsonb)
  from (values
    ('z-easy-001','easy',0,date '2026-12-24'),
    ('z-easy-003','easy',2,date '2026-12-24'),
    ('z-hard-002','hard',1,date '2026-12-24'),
    ('z-hard-006','hard',5,date '2026-12-24'),
    ('z-master-001','master',0,date '2026-12-24'),
    ('z-master-006','master',5,date '2026-12-24'),
    ('z-hard-001','hard',0,date '2026-12-26'),
    ('z-master-003','master',2,date '2026-12-28'),
    ('z-easy-002','easy',1,date '2026-12-30'),
    ('z-hard-005','hard',4,date '2027-01-01')
  ) as fixture(id,pack,slot,issued);

do $$
declare
  p uuid := gen_random_uuid(); late uuid := gen_random_uuid();
  m date := date '2026-12-01'; b record; before_state jsonb; summary jsonb; result jsonb;
  earned int := 0; start_t timestamptz := '2026-12-24 00:00 Europe/Prague';
  team_week date := date_trunc('week', now() at time zone 'Europe/Prague')::date-14;
begin
  assert not has_table_privilege('anon','proplet_private.zapletka_editions','select');
  assert not has_table_privilege('authenticated','proplet_private.zapletka_editions','select');
  assert not has_function_privilege('anon','public.proplet_zapletka_catalogue_v1()','execute');
  assert not has_function_privilege('authenticated','public.proplet_zapletka_award_v1(uuid,text)','execute');
  assert has_function_privilege('service_role','public.proplet_zapletka_award_v1(uuid,text)','execute');
  assert has_function_privilege('service_role','public.proplet_zapletka_catalogue_v1()','execute');
  insert into public.leagues(code,name,public_opt_in,public_enabled_at)
    values ('ZATEAM','Zápletka QA',true,least(team_week-7,date '2026-11-01')::timestamptz);
  insert into public.players(id,name,family_code,token_hash,team_joined_at) values
    (p,'Zápletka QA','ZATEAM',p::text,least(team_week-1,date '2026-12-01')::timestamptz),
    (late,'Offline QA','SOLO_ZA',late::text,null);

  before_state := public.proplet_zapletka_catalogue_v1();
  assert jsonb_array_length(before_state->'boards') = 0 and before_state->>'next'='2026-12-24';
  assert (public.proplet_monthly_state_v1(p,m)#>>'{scoring,totalMax}')::int=3650;
  assert (public.proplet_monthly_state_v1(p,m)#>'{scoring,editionRates,zapletka}') is null;
  begin
    perform public.proplet_zapletka_award_v1(p,'z-easy-001');
    raise exception 'An unpublished board earned points';
  exception when invalid_parameter_value then null;
  end;
  update public.monthly_competition_settings set preview_now=start_t where singleton;
  assert jsonb_array_length(public.proplet_zapletka_catalogue_v1()->'boards')=6;
  result:=public.proplet_zapletka_award_v1(p,'z-easy-001');
  assert result->'newlyGranted'='true'::jsonb and (result->>'points')::int=100 and (result->>'monthlyEditionPoints')::int=20;
  summary:=public.proplet_monthly_state_v1(p,m);
  assert (summary#>>'{scoring,totalMax}')::int=3830 and (summary#>>'{scoring,editionMax}')::int=1240;
  assert (summary#>>'{scoring,editionRates,zapletka}')::int=20;
  assert (summary#>>'{me,editionPoints}')::int=20 and (summary#>>'{me,otherPoints}')::numeric=8.3;
  assert not exists(select 1 from jsonb_array_elements(summary->'standings') r where r ? 'decemberRounds');
  assert (select period_xp from public.proplet_rankings_xp_aggregate(start_t) where row_kind='team' and entity_id='ZATEAM')=100;

  update public.monthly_competition_settings set preview_now='2026-12-31 23:59:59' where singleton;
  for b in select * from proplet_private.zapletka_editions where issue_date < '2027-01-01' loop
    result:=public.proplet_zapletka_award_v1(p,b.board_id);
    assert (result->>'points')::int=b.xp and (result->>'monthlyEditionPoints')::int=20;
    assert (result->>'newlyGranted')::boolean=(b.board_id<>'z-easy-001');
    earned:=earned+b.xp;
  end loop;
  assert earned=1350;
  assert (select count(*) from public.account_rewards where player_id=p and reward_type='zapletka')=9;
  assert (select earned_xp from proplet_private.monthly_other_xp_v2(m) where player_id=p)=1350;
  assert (select period_xp from public.proplet_rankings_xp_aggregate(start_t) where row_kind='player' and entity_id=p::text)=1350;
  update public.players set family_code='SOLO_LEFT',team_joined_at=null where id=p;
  assert (select period_xp from public.proplet_rankings_xp_aggregate(start_t) where row_kind='team' and entity_id='ZATEAM')=1350;
  assert (select period_xp from public.proplet_rankings_xp_aggregate(start_t+interval '1 second') where row_kind='team' and entity_id='ZATEAM')=1250;
  summary:=public.proplet_monthly_state_v1(p,m);
  assert (summary#>>'{me,editionPoints}')::int=180 and (summary#>>'{me,otherPoints}')::numeric=112.5;
  assert (summary#>>'{me,points}')::numeric=292.5;
  assert (summary#>>'{me,stampPoints}')::int=0 and (summary#>>'{me,featurePoints}')::int=0;
  assert (summary#>>'{me,decemberRounds,1,editionCounts,zapletka}')::int=7;
  assert (summary#>>'{me,decemberRounds,2,editionCounts,zapletka}')::int=2;

  -- Direct edition points still count after reaching 6,000 gameplay XP.
  insert into public.account_rewards(id,player_id,reward_key,reward_type,puzzle_id,granted_at,points)
    select gen_random_uuid(),p,'spojky_v1:qa-prior-'||i,'spojky','qa-prior-'||i,start_t-interval '15 days',200
    from generate_series(1,30) i;
  summary:=public.proplet_monthly_state_v1(p,m);
  assert (summary#>>'{me,points}')::numeric=680 and (summary#>>'{me,otherPoints}')::numeric=500;
  assert (summary#>>'{me,stampPoints}')::int=0 and (summary#>>'{me,editionPoints}')::int=180;

  -- Crediting an old win in January never backdates the grant or a team membership.
  update public.monthly_competition_settings set preview_now='2027-01-01 00:00' where singleton;
  result:=public.proplet_zapletka_award_v1(late,'z-easy-001');
  assert result->'newlyGranted'='true'::jsonb and (result->>'monthlyEditionPoints')::int=0;
  result:=public.proplet_zapletka_award_v1(p,'z-easy-001');
  assert result->'newlyGranted'='false'::jsonb and (result->>'monthlyEditionPoints')::int=20;
  assert (result->>'grantedAt')::timestamptz=start_t;
  assert not exists(select 1 from public.proplet_rankings_xp_aggregate(start_t) where row_kind='team' and entity_id='SOLO_ZA');
  result:=public.proplet_zapletka_award_v1(late,'z-hard-005');
  assert (result->>'points')::int=150 and (result->>'monthlyEditionPoints')::int=0;
  assert (select earned_xp from proplet_private.monthly_other_xp_v2('2027-01-01') where player_id=late)=250;
  assert not exists(select 1 from proplet_private.monthly_other_xp_v2(m) where player_id=late);
  assert (public.proplet_monthly_state_v1(late,'2027-01-01')#>>'{scoring,totalMax}')::int=2500;

  -- Only the isolated fixture shifts the grant to a completed competition week.
  update public.account_rewards set granted_at=(team_week+1)::timestamptz
    where player_id=p and reward_type='zapletka';
  update public.team_victory_settings set enabled=true,launch_date=team_week where singleton;
  perform public.proplet_finalize_team_victories_v1();
  assert (select xp from public.team_victory_awards a where a.team_code='ZATEAM' and a.week_start=team_week)=1350;
end $$;
rollback;
