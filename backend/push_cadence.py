"""Rules for the existing morning slot. No new recipients, schedules or stored consent."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import hashlib
import hmac
import json
from pathlib import Path
import uuid

from . import postgres_rpc
from .config import settings


START = date(2026, 12, 14)
PAUSE = timedelta(days=14)
# Read only aggregates from the existing production pool. No new public RPC.
# Reservations include pending/failed sends: a provider timeout is ambiguous.
ACTIVITY_SQL = """
WITH owners AS (
    SELECT DISTINCT coalesce('p:' || player_id::text, 'a:' || nullif(anonymous_id, '')) AS actor
    FROM public.push_subscriptions WHERE daily_enabled OR content_enabled
), games AS (
    SELECT o.actor, min(g.started_at) FILTER (WHERE g.completed_at IS NOT NULL) AS first_game,
           max(greatest(g.started_at, g.last_activity_at, g.completed_at)) AS played
    FROM owners o JOIN public.puzzle_attempts g
      ON coalesce('p:' || g.player_id::text, 'a:' || g.anonymous_id) = o.actor
    WHERE g.environment='production' AND NOT g.is_test AND g.puzzle_id <> 'starter-v1'
      AND g.mode IN ('daily','daily_special','free','tajenka','spojky')
    GROUP BY o.actor
), events AS (
    SELECT o.actor, max(e.created_at) AS seen
    FROM owners o JOIN public.product_events e
      ON coalesce('p:' || e.player_id::text, 'a:' || e.anonymous_id) = o.actor
    WHERE e.environment='production' AND NOT e.is_test
      AND e.event_type IN ('app_open','tajenka_started','tajenka_completed','spojky_started','spojky_completed',
                           'zapletka_started','zapletka_completed')
    GROUP BY o.actor
), ledger AS (
    SELECT o.actor, l.subscription_id, max(l.opened_at) AS clicked,
           max(greatest(l.created_at,l.sent_at)) AS last_send,
           max(l.created_at) FILTER (WHERE l.category='content' AND l.event_key LIKE 'content:____-W__') AS last_weekly,
           max(l.created_at) FILTER (WHERE l.category='return') AS last_return,
           max(l.sent_at) FILTER (WHERE l.status='sent') AS verified
    FROM owners o JOIN public.push_delivery_log l
      ON coalesce('p:' || l.player_id::text, 'a:' || l.anonymous_id) = o.actor
    WHERE l.category IN ('return','daily','content','tajenka') AND l.event_key NOT LIKE 'test:%'
    GROUP BY o.actor, l.subscription_id
)
SELECT o.actor, greatest(g.played,e.seen,max(l.clicked)) AS active, g.first_game,
       max(l.last_send) AS last_send, max(l.last_weekly) AS last_weekly, max(l.last_return) AS last_return,
       jsonb_object_agg(l.subscription_id::text,l.verified) FILTER (WHERE l.verified IS NOT NULL) AS verified
FROM owners o LEFT JOIN games g USING (actor) LEFT JOIN events e USING (actor) LEFT JOIN ledger l USING (actor)
WHERE o.actor IS NOT NULL GROUP BY o.actor,g.played,e.seen,g.first_game
"""


def read_activity():
    dsn = postgres_rpc.configured_dsn(settings.supabase_url)
    pool = postgres_rpc._connection_pool(dsn) if dsn else None
    if pool is None:
        raise RuntimeError("Morning audience unavailable")
    with pool.connection() as conn, conn.transaction():
        conn.execute("SET TRANSACTION READ ONLY")
        conn.execute(postgres_rpc.TRANSACTION_SETUP)
        rows = conn.execute(ACTIVITY_SQL).fetchall()
    return {
        actor: dict(active=active, first_game=first, last_send=last, last_weekly=weekly,
                    last_return=previous,
                    verified={key: datetime.fromisoformat(value) for key, value in (verified or {}).items()})
        for actor, active, first, last, weekly, previous, verified in rows
    }


def actor_key(sub):
    if sub.get("player_id"):
        return "p:" + str(sub["player_id"])
    if sub.get("anonymous_id"):
        return "a:" + str(sub["anonymous_id"])
    return None


def reservation_id(secret, actor, day):
    # The ledger primary key also guards concurrent jobs selecting different
    # devices. Open tracking requires a non-guessable UUID, even for known IDs.
    key = f"morning/{day}/{actor}".encode()
    return str(uuid.UUID(bytes=hmac.new(secret.encode(), key, hashlib.sha256).digest()[:16], version=4))


def allowed(sub, weekly):
    return (sub.get("content_enabled" if weekly else "daily_enabled") is True
            and actor_key(sub) and all(sub.get(k) for k in ("id", "endpoint", "auth", "p256dh")))


def still_subscribed(sub, fresh, weekly):
    return bool(fresh and allowed(fresh[0], weekly)
                and actor_key(sub) == actor_key(fresh[0])
                and all(fresh[0].get(k) == sub.get(k) for k in ("endpoint", "auth", "p256dh")))


def select_devices(subscriptions, activity, now, weekly, *, prefer_content=False):
    """A one-off content variant never grants the Monday exception for inactive players."""
    groups = defaultdict(list)
    for sub in subscriptions:
        if allowed(sub, weekly) or (prefer_content and allowed(sub, True)):
            groups[actor_key(sub)].append(sub)
    selected = []
    for actor, choices in groups.items():
        state = activity.get(actor) or {}
        active = state.get("active")
        if not active or active > now:
            continue
        last = state["last_send"]
        if last and last.astimezone(now.tzinfo).date() >= now.date():
            continue
        quiet = now.astimezone(timezone.utc) - active >= PAUSE
        if quiet:
            # A single real Monday release after 14 days of silence. Never
            # follow it with another one until the player has been active.
            if not weekly or not state["first_game"] or not last or now.astimezone(timezone.utc) - last < PAUSE:
                continue
            previous = state["last_weekly"]
            if previous and previous.astimezone(now.tzinfo).date() >= START and previous >= active + PAUSE:
                continue
        elif not weekly:
            # Removing the return copy must not replace it with a Daily push.
            first = state["first_game"]
            if (first and now - first >= timedelta(days=7) and now - active >= timedelta(days=3)):
                continue
            if state["last_return"] and state["last_return"] >= active:
                continue
        verified = state["verified"]
        known = [s for s in choices if str(s["id"]) in verified]
        if known:
            selected.append(max(known, key=lambda s: (prefer_content and s.get("content_enabled") is True,
                                                       verified[str(s["id"])], str(s["id"]))))
        elif not quiet and len(choices) == 1:
            selected.append(choices[0])  # first reminder for an active new subscriber
    return selected


def valid_monday(batch, day):
    """Match the announced edition to the boards in the published Gen6 bank."""
    if day.weekday() != 0 or not batch or batch.get("availableFrom") != day.isoformat():
        return False
    if batch.get("id") != day.strftime("%G-W%V"):
        return False
    size = 5 if day == START else 18
    levels = batch.get("levels") or []
    if len(levels) != size or len({row.get("id") for row in levels}) != size:
        return False
    if size == 18 and {row.get("difficulty") for row in levels} != {
            "easy", "medium", "hard", "hardcore", "mozkomor", "mozkokalypsa"}:
        return False
    bank = json.loads((Path(__file__).resolve().parents[1] / "data/rolling_content_gen6.json").read_bytes())
    live = {(p.get("id"), difficulty) for difficulty, puzzles in bank["puzzles"].items()
            for p in puzzles if p.get("meta", {}).get("releaseBatch") == batch["id"]
            and p["meta"].get("availableFrom") == day.isoformat()
            and not p["meta"].get("candidateOnly") and not p["meta"].get("playtestOnly")}
    return live == {(row.get("id"), row.get("difficulty")) for row in levels}
