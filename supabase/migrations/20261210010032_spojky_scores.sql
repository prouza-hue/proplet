-- A pre-existing progress row has no timestamp and cannot establish a timed first attempt.
alter table public.spojky_progress add column recorded_at timestamptz;
alter table public.spojky_progress alter column recorded_at set default now();

create table public.spojky_attempts (
    player_id uuid not null references public.players(id) on delete cascade,
    board_id text not null,
    owner_id uuid not null,
    sequence bigint not null check (sequence > 0),
    elapsed_ms bigint not null default 0 check (elapsed_ms >= 0),
    running_since timestamptz,
    hints_used integer not null default 0 check (hints_used between 0 and 9),
    moves integer not null default 0 check (moves >= 0),
    completed_at timestamptz,
    eligible boolean not null default true,
    primary key (player_id, board_id),
    check (completed_at is null or (running_since is null and eligible))
);
create index spojky_attempts_board_rank on public.spojky_attempts
    (board_id, (elapsed_ms / 1000), hints_used, moves, completed_at, player_id)
    where completed_at is not null;
alter table public.spojky_attempts enable row level security;
revoke all on public.spojky_attempts from public, anon, authenticated;
grant select, insert, update on public.spojky_attempts to service_role;

create function public.proplet_spojky_attempt_v1(
    p_player uuid, p_board text, p_action text, p_owner uuid, p_sequence bigint,
    p_hints integer, p_moves integer
) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
    saved public.spojky_attempts%rowtype;
    at_time timestamptz;
    elapsed bigint;
    saved_hints integer;
begin
    if p_action not in ('open','resume','pause','pulse','finish') or p_owner is null
       or p_sequence < 1 or p_hints not between 0 and 9 or p_moves < 0 then
        raise exception 'Invalid Spojky clock command';
    end if;
    if p_action = 'open' then
        -- New clients can sync an empty progress row as the board first opens.
        -- Old clients, historical completions, and partially solved boards never gain a new official clock.
        insert into public.spojky_attempts (player_id, board_id, owner_id, sequence, running_since)
        select p_player, p_board, p_owner, p_sequence, clock_timestamp()
        where not exists (select from public.account_rewards
                          where player_id = p_player and reward_key = 'spojky_v1:' || p_board)
          and not exists (select from public.spojky_progress
                          where player_id = p_player and board_id = p_board
                            and (recorded_at is null or paths <> '[[],[],[]]'::jsonb or hints <> array[0,0,0]))
        on conflict (player_id, board_id) do nothing;
    end if;
    select * into saved from public.spojky_attempts
        where player_id = p_player and board_id = p_board for update;
    if not found then
        return jsonb_build_object('status','ineligible','elapsedMs',null,'hintsUsed',0,'moves',0);
    end if;
    at_time := clock_timestamp();
    -- An active browser checks in every 25 seconds. A missing pause or a long
    -- offline interval cannot establish how much time the player actually used.
    if saved.running_since < at_time - interval '90 seconds' then
        update public.spojky_attempts set eligible = false, running_since = null
            where player_id = p_player and board_id = p_board returning * into saved;
    end if;
    if not saved.eligible then
        return jsonb_build_object('status','ineligible','elapsedMs',null,'hintsUsed',saved.hints_used,'moves',saved.moves);
    end if;
    elapsed := saved.elapsed_ms + greatest(0, floor(extract(epoch from (at_time - saved.running_since)) * 1000)::bigint);
    if saved.completed_at is null and (saved.owner_id <> p_owner or p_sequence > saved.sequence) then
        if (saved.owner_id <> p_owner and p_action not in ('open','resume'))
           or (saved.running_since is null and p_action in ('finish','pulse')) then
            return jsonb_build_object('status','conflict');
        end if;
        select coalesce(sum(h),0)::integer into saved_hints from public.spojky_progress as p,
            lateral unnest(p.hints) as h where p.player_id = p_player and p.board_id = p_board;
        update public.spojky_attempts set
            owner_id = p_owner, sequence = p_sequence, elapsed_ms = elapsed,
            running_since = case when p_action in ('open','resume','pulse') then at_time end,
            completed_at = case when p_action = 'finish' then at_time end,
            hints_used = greatest(saved.hints_used, saved_hints, p_hints),
            moves = greatest(saved.moves, p_moves, case when p_action = 'finish' then 3 else 0 end)
        where player_id = p_player and board_id = p_board returning * into saved;
    end if;
    return jsonb_build_object('status',case when saved.completed_at is not null then 'finished'
                                            when saved.running_since is not null then 'running' else 'paused' end,
                              'elapsedMs',elapsed,'hintsUsed',saved.hints_used,'moves',saved.moves);
end;
$$;
revoke all on function public.proplet_spojky_attempt_v1(uuid,text,text,uuid,bigint,integer,integer) from public, anon, authenticated;
grant execute on function public.proplet_spojky_attempt_v1(uuid,text,text,uuid,bigint,integer,integer) to service_role;

create function public.proplet_spojky_rankings_v1(p_board text,p_viewer uuid,p_offset integer,p_limit integer)
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
    with ranked as materialized (
        select player_id,elapsed_ms,hints_used,moves,completed_at,
               rank() over (order by elapsed_ms / 1000, hints_used, moves) as rank
        from public.spojky_attempts where board_id = p_board and completed_at is not null
    ), page as (
        select * from ranked order by rank, completed_at, player_id
        offset greatest(0,p_offset) limit least(50,greatest(1,p_limit))
    )
    select jsonb_build_object('total',(select count(*) from ranked),
        'mine',(select to_jsonb(r) from ranked r where player_id=p_viewer),
        'rows',coalesce((select jsonb_agg(to_jsonb(p) order by rank,completed_at,player_id) from page p),'[]'::jsonb));
$$;
revoke all on function public.proplet_spojky_rankings_v1(text,uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.proplet_spojky_rankings_v1(text,uuid,integer,integer) to service_role;
