-- Row presence means started. Never replace an existing valid route or lower a hint.
create table public.spojky_progress (
    player_id uuid not null references public.players(id) on delete cascade,
    board_id text not null,
    paths jsonb not null,
    hints integer[] not null,
    primary key (player_id, board_id)
);
alter table public.spojky_progress enable row level security;
revoke all on public.spojky_progress from public, anon, authenticated;
grant select, insert, update on public.spojky_progress to service_role;

create function public.proplet_spojky_progress_v1(
    p_player uuid, p_board text, p_started boolean, p_paths jsonb, p_hints integer[]
) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
    saved public.spojky_progress%rowtype;
begin
    if p_started then
        insert into public.spojky_progress as prior (player_id, board_id, paths, hints)
        values (p_player, p_board, p_paths, p_hints)
        on conflict (player_id, board_id) do update set
            paths = (select jsonb_agg(coalesce(nullif(prior.paths->i, '[]'::jsonb), p_paths->i) order by i)
                     from generate_series(0,2) i),
            hints = array(select greatest(prior.hints[i], p_hints[i]) from generate_series(1,3) i order by i)
        where exists (select from generate_series(0,2) i
                      where (prior.paths->i = '[]'::jsonb and p_paths->i <> '[]'::jsonb)
                         or prior.hints[i+1] < p_hints[i+1]);
    end if;
    select * into saved from public.spojky_progress where player_id = p_player and board_id = p_board;
    return jsonb_build_object(
        'started', saved.player_id is not null,
        'paths', coalesce(saved.paths, '[[],[],[]]'::jsonb),
        'hints', coalesce(saved.hints, array[0,0,0]),
        'rewardSynced', exists(select from public.account_rewards
            where player_id = p_player and reward_key = 'spojky_v1:' || p_board and reward_type = 'spojky')
    );
end;
$$;
revoke all on function public.proplet_spojky_progress_v1(uuid,text,boolean,jsonb,integer[]) from public, anon, authenticated;
grant execute on function public.proplet_spojky_progress_v1(uuid,text,boolean,jsonb,integer[]) to service_role;
