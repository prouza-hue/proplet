"""Publish the cumulative Zápletka catalogue on Prague calendar days."""

import json
import os
import time
from datetime import date
from functools import lru_cache
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
# This fixture is used only by the local build and isolated tests.
BANK = ROOT / "data" / "zapletka.json"
if not BANK.is_file():
    BANK = ROOT / "tests" / "fixtures" / "zapletka" / "bank.json"
XP = {"easy": 100, "hard": 150, "master": 200}
LAUNCH = date(2026, 12, 24)
PACKS = ("easy", "hard", "master")


def calendar_from_bank(source: dict) -> tuple[dict, ...]:
    if (not isinstance(source, dict) or type(source.get("version")) is not int
            or source["version"] != 1 or not isinstance(source.get("boards"), list)):
        raise ValueError("Neplatný formát banky Zápletky.")

    ids, slots = set(), set()
    for board in source["boards"]:
        if not isinstance(board, dict):
            raise ValueError("Neplatná partie Zápletky.")
        key, pack, index = board.get("id"), board.get("pack"), board.get("sourceIndex")
        if not isinstance(key, str) or not key or key.strip() != key or key in ids:
            raise ValueError("Každá partie Zápletky potřebuje jedinečné ID.")
        if pack not in PACKS or type(index) is not int or index < 0 or (pack, index) in slots:
            raise ValueError("Každá partie Zápletky potřebuje jedinečné číslo v sadě.")
        published = board.get("published")
        if not isinstance(published, str) or date.fromisoformat(published).isoformat() != published:
            raise ValueError("Datum vydání Zápletky musí mít tvar RRRR-MM-DD.")
        rows = board.get("rows")
        if not isinstance(rows, list) or len(rows) != 4 or any(
            not isinstance(row, list) or len(row) != 5
            or not all(isinstance(field, str) and field.strip() for field in row)
            for row in rows
        ):
            raise ValueError("Partie Zápletky potřebuje čtyři úplné věty se stopami.")
        ids.add(key)
        slots.add((pack, index))

    # Stable sort retains the authored order within a single release.
    return tuple(sorted(source["boards"], key=lambda board: board["published"]))


@lru_cache(maxsize=1)
def load_calendar() -> tuple[dict, ...]:
    return calendar_from_bank(json.loads(BANK.read_text(encoding="utf-8")))


@lru_cache(maxsize=4)
def _published_bank(day: date, bucket: int):
    # The cache key contains the Prague day, so waiting until tomorrow never
    # requires a deploy or an expiration of the 5-minute editorial cache.
    from backend.db import db_rpc
    result = db_rpc("proplet_zapletka_catalogue_v1", {})
    if not isinstance(result, dict) or result.get("serverToday") != day.isoformat():
        raise ValueError("Čas serveru se právě změnil.")
    calendar = calendar_from_bank(result)
    if day >= LAUNCH and not calendar:
        raise ValueError("Chybí vydané partie.")
    if any(row["published"] > day.isoformat() or row.get("xp") != XP[row["pack"]] for row in calendar):
        raise ValueError("Neplatná vydaná partie.")
    upcoming = result.get("next")
    if upcoming is not None and (not isinstance(upcoming, str) or date.fromisoformat(upcoming) <= day):
        raise ValueError("Neplatné datum další partie.")
    return calendar, upcoming


def published_on(day: date) -> dict:
    """Never look in the test bank on a deployed client."""
    today = day.isoformat()
    decks = {pack: [] for pack in PACKS}
    latest = upcoming = None
    if os.getenv("VERCEL_ENV") == "production":
        calendar, upcoming = _published_bank(day, int(time.monotonic() // 300))
    elif os.getenv("VERCEL") == "1" or os.getenv("VERCEL_ENV") == "preview":
        # No unpublished content or synthetic scores on public preview URLs.
        calendar = ()
    else:
        calendar = load_calendar()
    for board in calendar:
        if board["published"] > today:
            upcoming = board["published"]
            break
        decks[board["pack"]].append(board)
        latest = board["published"]
    return {
        "available": latest is not None,
        "serverToday": today,
        "latest": latest,
        "next": upcoming,
        "decks": decks,
    }
