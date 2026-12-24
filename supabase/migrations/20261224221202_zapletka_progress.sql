begin;
set local lock_timeout = '3s';

-- No client tokens, typed guesses, unpublished content or points live here.
create table proplet_private.zapletka_progress (
  player_id uuid not null references public.players(id) on delete cascade,
  board_id text not null references proplet_private.zapletka_editions(board_id),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  saved_at timestamptz not null default clock_timestamp(),
  primary key (player_id, board_id)
);
create index zapletka_progress_board_idx on proplet_private.zapletka_progress(board_id);
alter table proplet_private.zapletka_progress enable row level security;
revoke all on proplet_private.zapletka_progress from public, anon, authenticated, service_role;
grant select,insert,update on proplet_private.zapletka_progress to service_role;

-- The server derives p_player from the bearer token and validates the chosen
-- ranges, hint levels and successful answers against the published catalogue.
-- Only the existing result endpoint can grant XP or monthly points.
create function public.proplet_zapletka_progress_v1(p_player uuid, p_rounds jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  today date := (proplet_private.zapletka_clock_v1() at time zone 'Europe/Prague')::date;
  prior proplet_private.zapletka_progress;
  board text;
  item jsonb;
  incoming jsonb;
  combined jsonb;
  hints jsonb;
  blocked_rows jsonb;
  letters jsonb;
  latest boolean;
  result jsonb;
begin
  if p_player is null or jsonb_typeof(p_rounds) is distinct from 'array' or jsonb_array_length(p_rounds)>32 then
    raise exception 'Invalid progress request' using errcode='22023';
  end if;
  -- Serialize offline batches from the same player, including the first
  -- insert. A plain read does not change recency or acquire a game lease.
  if jsonb_array_length(p_rounds)>0 then
    perform pg_advisory_xact_lock(hashtextextended('zapletka:' || p_player::text,0));
  end if;
  for item in select value from jsonb_array_elements(p_rounds) loop
    board := item->>'boardId';
    if not exists (select from proplet_private.zapletka_editions where board_id=board and issue_date<=today) then
      continue;
    end if;
    incoming := item->'round';
    select * into prior from proplet_private.zapletka_progress
      where player_id=p_player and board_id=board for update;
    if not found then
      insert into proplet_private.zapletka_progress(player_id,board_id,state)
        values (p_player,board,incoming);
      continue;
    end if;

    -- The same row can have two valid solutions. Keep its first recorded
    -- spelling and the matching letter pad. A stale copy must not undo an
    -- intentional rearrangement or clearing of the scratchpad.
    latest := (item->>'revision')::bigint = prior.revision;
    select jsonb_agg(greatest((prior.state->'h'->>i)::int,(incoming->'h'->>i)::int) order by i)
      into hints from generate_series(0,4) i;
    select jsonb_agg(case
      when not (prior.state->'solved' ? i::text) or
        (latest and prior.state->'solved'->>(i::text) = incoming->'solved'->>(i::text))
        then incoming->'pad'->i else prior.state->'pad'->i end order by i)
      into letters from generate_series(0,3) i;

    -- Two offline mistakes after *different* discoveries should not grant
    -- another try just because their device-local counts were both one.
    select coalesce(jsonb_agg(distinct v order by v),'[]'::jsonb) into blocked_rows
      from jsonb_array_elements((prior.state->'blockedRows') || (incoming->'blockedRows')) t(v);
    combined := (case when (prior.state->>'win')::boolean then prior.state else incoming end)
      || jsonb_build_object(
        'solved',(incoming->'solved') || (prior.state->'solved'),
        'first',true, 'h',hints, 'pad',letters,
        'groups',case when latest then incoming->'groups' else prior.state->'groups' end,
        'blockedRows',blocked_rows,
        'blocked',greatest((prior.state->>'blocked')::int,(incoming->>'blocked')::int,jsonb_array_length(blocked_rows)),
        'guesses',greatest((prior.state->>'guesses')::int,(incoming->>'guesses')::int));
    if combined is distinct from prior.state then
      update proplet_private.zapletka_progress
        set state=combined, revision=revision+1, saved_at=clock_timestamp()
        where player_id=p_player and board_id=board;
    end if;
  end loop;

  -- A pre-sync win proves the award only. Never invent its four finds.
  select jsonb_build_object(
    'rounds',coalesce((
      select jsonb_agg(jsonb_build_object('boardId',s.board_id,'revision',s.revision,'round',s.state)
                        order by s.saved_at desc,s.board_id)
        from proplet_private.zapletka_progress s
        join proplet_private.zapletka_editions e on e.board_id=s.board_id and e.issue_date<=today
        where s.player_id=p_player
    ),'[]'::jsonb),
    'awards',coalesce((
      select jsonb_agg(jsonb_build_object(
        'boardId',e.board_id,'points',r.points,'grantedAt',r.granted_at,'newlyGranted',false,
        'monthlyEditionPoints',case when r.granted_at<timestamptz '2027-01-01 00:00 Europe/Prague'
                                  then e.december_points else 0 end) order by e.board_id)
        from proplet_private.zapletka_editions e
        join public.account_rewards r on r.player_id=p_player and r.reward_key='zapletka_v1:' || e.board_id
          and r.reward_type='zapletka' and r.puzzle_id=e.board_id
        where e.issue_date<=today
    ),'[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.proplet_zapletka_progress_v1(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.proplet_zapletka_progress_v1(uuid,jsonb) to service_role;
commit;
