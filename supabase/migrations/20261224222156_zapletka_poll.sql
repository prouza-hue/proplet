begin;
set local lock_timeout = '3s';

-- One campaign. A reservation is not an impression and never implies an answer.
create table proplet_private.zapletka_poll (
  ticket uuid primary key,
  player_id uuid unique references public.players(id) on delete cascade,
  guest_id uuid unique,
  claimed_at timestamptz not null,
  shown_at timestamptz,
  dismissed_at timestamptz,
  submitted_at timestamptz,
  rating smallint check (rating between 1 and 5),
  difficulty smallint check (difficulty between 1 and 5),
  frequency text check (frequency in ('daily','alternate','twice_weekly','weekly','never','any')),
  note text check (char_length(note)<=300),
  check (num_nonnulls(player_id,guest_id)=1),
  check (dismissed_at is null or (shown_at is not null and submitted_at is null)),
  check ((submitted_at is null and num_nonnulls(rating,difficulty,frequency,note)=0)
      or (submitted_at is not null and shown_at is not null and num_nonnulls(rating,difficulty,frequency)=3))
);
alter table proplet_private.zapletka_poll enable row level security;
revoke all on proplet_private.zapletka_poll from public, anon, authenticated, service_role;
-- DELETE is used only to collapse two proven identities during guest adoption.
grant select,insert,update,delete on proplet_private.zapletka_poll to service_role;

create function public.proplet_zapletka_poll_v1(
  p_player uuid, p_guest uuid, p_ticket uuid, p_action text, p_local text, p_answers jsonb
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  stamp timestamptz := proplet_private.zapletka_clock_v1();
  cutoff constant timestamptz := timestamptz '2027-01-03 00:00 Europe/Prague';
  today date := (stamp at time zone 'Europe/Prague')::date;
  ballot proplet_private.zapletka_poll;
  guest_ballot proplet_private.zapletka_poll;
begin
  if stamp is null or stamp < timestamptz '2026-12-27 00:00 Europe/Prague' or stamp >= cutoff then
    return '{"state":"closed"}';
  end if;
  if p_ticket is null or p_action is null or p_action not in ('claim','shown','dismiss','submit','adopt')
     or num_nonnulls(p_player,p_guest) <> (case when p_action='adopt' then 2 else 1 end)
     or (p_action='submit') <> (p_answers is not null) then
    return '{"state":"invalid"}';
  end if;

  -- Stable order also serializes first-time claims, before there is a row to lock.
  if p_player is not null then
    perform pg_advisory_xact_lock(hashtextextended('zapletka-poll-p:'||p_player::text,0));
  end if;
  if p_guest is not null then
    perform pg_advisory_xact_lock(hashtextextended('zapletka-poll-g:'||p_guest::text,0));
  end if;
  select * into ballot from proplet_private.zapletka_poll
    where player_id=p_player or (p_player is null and guest_id=p_guest) for update;

  if p_action='adopt' then
    select * into guest_ballot from proplet_private.zapletka_poll
      where guest_id=p_guest and ticket=p_ticket and shown_at is not null for update;
    if not found then
      if ballot.shown_at is not null then return '{"state":"seen"}'; end if;
      return '{"state":"missing"}';
    end if;
    -- A signed-in device may already have responded. Keep the first submitted
    -- ballot, or the account's existing impression if neither was submitted.
    if ballot.shown_at is not null and (guest_ballot.submitted_at is null
        or ballot.submitted_at <= guest_ballot.submitted_at) then
      delete from proplet_private.zapletka_poll where ticket=guest_ballot.ticket;
    else
      delete from proplet_private.zapletka_poll where ticket=ballot.ticket;
      update proplet_private.zapletka_poll set player_id=p_player,guest_id=null
        where ticket=guest_ballot.ticket;
    end if;
    return '{"state":"seen"}';
  end if;

  if p_action='claim' then
    if ballot.shown_at is not null then return '{"state":"seen"}'; end if;
    if ballot.ticket<>p_ticket and ballot.claimed_at>stamp-interval '30 seconds' then
      return '{"state":"busy"}';
    end if;
    -- A signed-in browser cannot qualify itself. Honor old receipts as well as
    -- verified wins waiting for XP, including a solution after just one find.
    if p_player is null then
      if p_local is distinct from 'completed' then return '{"state":"ineligible"}'; end if;
    elsif not exists (
      select from public.account_rewards r
      join proplet_private.zapletka_editions e on e.board_id=r.puzzle_id
      where r.player_id=p_player and r.reward_type='zapletka' and r.reward_key='zapletka_v1:'||e.board_id
        and r.points=e.xp and e.issue_date<=today and r.granted_at<=stamp
        and r.granted_at >= (e.issue_date::timestamp at time zone 'Europe/Prague')
    ) and not exists (
      select from proplet_private.zapletka_progress s
      join proplet_private.zapletka_editions e on e.board_id=s.board_id
      where s.player_id=p_player and e.issue_date<=today and s.state @> '{"win":true}'::jsonb
    ) then
      return '{"state":"ineligible"}';
    end if;
    if ballot.ticket is distinct from p_ticket then
      -- A stale reservation may be replaced, but never by another owner's ticket.
      perform pg_advisory_xact_lock(hashtextextended('zapletka-poll-t:'||p_ticket::text,0));
      if exists (select from proplet_private.zapletka_poll where ticket=p_ticket) then
        return '{"state":"invalid"}';
      end if;
      if ballot.ticket is null then
        insert into proplet_private.zapletka_poll(ticket,player_id,guest_id,claimed_at)
          values(p_ticket,p_player,p_guest,stamp);
      else
        update proplet_private.zapletka_poll set ticket=p_ticket,claimed_at=stamp where ticket=ballot.ticket;
      end if;
    end if;
    return jsonb_build_object('state','claimed','endsAt',cutoff);
  end if;

  if ballot.ticket is distinct from p_ticket then return '{"state":"invalid"}'; end if;
  if p_action='shown' then
    update proplet_private.zapletka_poll set shown_at=stamp where ticket=p_ticket and shown_at is null;
  elsif p_action='dismiss' then
    update proplet_private.zapletka_poll set shown_at=coalesce(shown_at,stamp),dismissed_at=stamp
      where ticket=p_ticket and submitted_at is null and dismissed_at is null;
  else
    if ballot.dismissed_at is not null or jsonb_typeof(p_answers) is distinct from 'object' then
      return '{"state":"invalid"}';
    end if;
    if p_answers - array['rating','difficulty','frequency','note'] <> '{}'::jsonb
       or jsonb_typeof(p_answers->'rating') is distinct from 'number' or p_answers->>'rating' !~ '^[1-5]$'
       or jsonb_typeof(p_answers->'difficulty') is distinct from 'number' or p_answers->>'difficulty' !~ '^[1-5]$'
       or jsonb_typeof(p_answers->'frequency') is distinct from 'string'
       or p_answers->>'frequency' not in ('daily','alternate','twice_weekly','weekly','never','any')
       or (p_answers ? 'note' and (jsonb_typeof(p_answers->'note') is distinct from 'string'
                                  or char_length(p_answers->>'note')>300)) then
      return '{"state":"invalid"}';
    end if;
    -- Submission and dismissal may arrive before the display acknowledgement.
    -- A retried request never changes the original answers or submission time.
    update proplet_private.zapletka_poll
      set shown_at=coalesce(shown_at,stamp),submitted_at=stamp,rating=(p_answers->>'rating')::smallint,
          difficulty=(p_answers->>'difficulty')::smallint,frequency=p_answers->>'frequency',
          note=nullif(btrim(p_answers->>'note'),'')
      where ticket=p_ticket and submitted_at is null;
  end if;
  return '{"state":"ok"}';
end $$;

revoke all on function public.proplet_zapletka_poll_v1(uuid,uuid,uuid,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.proplet_zapletka_poll_v1(uuid,uuid,uuid,text,text,jsonb)
  to service_role;
notify pgrst,'reload schema';
commit;
