-- Deliberately dormant until the production deployment is verified.
create table public.spojky_poll_window (
    singleton boolean primary key default true check (singleton),
    starts_at timestamptz not null,
    ends_at timestamptz not null check (ends_at = starts_at + interval '168 hours')
);
create table public.spojky_poll (
    ticket uuid primary key,
    player_id uuid unique references public.players(id) on delete cascade,
    guest_id uuid unique,
    claimed_at timestamptz not null default now(),
    shown_at timestamptz,
    dismissed_at timestamptz,
    submitted_at timestamptz,
    completed boolean not null,
    rating smallint check (rating between 1 and 5),
    frequency text check (frequency in ('0','1-3','4','5-6','7','any')),
    modes text check (modes in ('yes','rather_yes','varies','rather_no','no')),
    note text check (char_length(note) <= 300),
    check (num_nonnulls(player_id, guest_id) = 1),
    check (submitted_at is null or (rating is not null and frequency is not null and modes is not null and dismissed_at is null))
);
alter table public.spojky_poll_window enable row level security;
alter table public.spojky_poll enable row level security;
revoke all on public.spojky_poll_window, public.spojky_poll from public, anon, authenticated;
grant select on public.spojky_poll_window to service_role;
grant select,insert,update on public.spojky_poll to service_role;

create function public.proplet_spojky_poll_v1(p_player uuid, p_guest uuid, p_ticket uuid,
    p_action text, p_local text, p_answers jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
    cutoff timestamptz;
    current_row public.spojky_poll%rowtype;
    finished boolean := p_local = 'completed';
    played boolean := p_local in ('played','completed');
    rows_found int;
begin
    select ends_at into cutoff from public.spojky_poll_window where starts_at <= now() and ends_at > now();
    if cutoff is null then return '{"state":"closed"}'; end if;
    if p_ticket is null or (p_player is null and p_guest is null) then return '{"state":"invalid"}'; end if;
    -- Serialize concurrent devices without holding a lock across HTTP requests.
    if p_player is not null then
        perform pg_advisory_xact_lock(hashtextextended('sp-poll-p:' || p_player::text,0));
    end if;
    if p_guest is not null then
        perform pg_advisory_xact_lock(hashtextextended('sp-poll-g:' || p_guest::text,0));
    end if;
    if p_action = 'adopt' and p_player is not null and p_guest is not null then
        update public.spojky_poll set player_id=p_player, guest_id=null
          where ticket=p_ticket and guest_id=p_guest and shown_at is not null
            and not exists(select 1 from public.spojky_poll where player_id=p_player);
        if exists(select 1 from public.spojky_poll where player_id=p_player and shown_at is not null) then
            return '{"state":"seen"}';
        end if;
        return '{"state":"missing"}';
    end if;
    if num_nonnulls(p_player,p_guest) <> 1 then return '{"state":"invalid"}'; end if;
    select * into current_row from public.spojky_poll
      where player_id=p_player or guest_id=p_guest for update;
    if p_action = 'claim' then
        if current_row.shown_at is not null then return '{"state":"seen"}'; end if;
        if current_row.ticket <> p_ticket and current_row.claimed_at > now()-interval '30 seconds'
          then return '{"state":"busy"}'; end if;
        if p_player is not null and not finished then
            select coalesce(max(n),0), coalesce(bool_or(hinted),false) or played
            into rows_found,played from (
                select (select count(*) from jsonb_array_elements(paths) p
                        where jsonb_array_length(p)>0) n, 0 < any(hints) hinted
                from public.spojky_progress where player_id=p_player
            ) progress;
            finished := rows_found=3 or exists(select 1 from public.spojky_attempts
                        where player_id=p_player and completed_at is not null);
            played := played or rows_found>0 or finished or exists(select 1 from public.spojky_attempts
                        where player_id=p_player and (hints_used>0 or moves>=2 or (moves>=1 and elapsed_ms>=15000)));
        end if;
        if played is not true then return '{"state":"ineligible"}'; end if;
        if current_row.ticket is null then
            insert into public.spojky_poll(ticket,player_id,guest_id,completed) values (p_ticket,p_player,p_guest,finished);
        else
            update public.spojky_poll set ticket=p_ticket,claimed_at=now(),completed=finished where ticket=current_row.ticket;
        end if;
        return jsonb_build_object('state','claimed','endsAt',cutoff);
    end if;
    if current_row.ticket is distinct from p_ticket then return '{"state":"invalid"}'; end if;
    if p_action = 'shown' then
        update public.spojky_poll set shown_at=now() where ticket=p_ticket and shown_at is null;
    elsif p_action = 'dismiss' then
        update public.spojky_poll set shown_at=coalesce(shown_at,now()),dismissed_at=coalesce(dismissed_at,now())
            where ticket=p_ticket and submitted_at is null;
    elsif p_action = 'submit' and current_row.dismissed_at is null then
        -- A retry after a dropped response never changes the original ballot.
        update public.spojky_poll set shown_at=coalesce(shown_at,now()),submitted_at=now(),
            rating=(p_answers->>'rating')::smallint, frequency=p_answers->>'frequency',
            modes=p_answers->>'modes', note=nullif(btrim(p_answers->>'note'),'')
            where ticket=p_ticket and submitted_at is null;
    else return '{"state":"invalid"}';
    end if;
    return '{"state":"ok"}';
end;
$$;
revoke all on function public.proplet_spojky_poll_v1(uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.proplet_spojky_poll_v1(uuid,uuid,uuid,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
