"""Publish one edition of Spojky by its authored Prague calendar dates."""

import json
from dataclasses import dataclass
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from backend.daily_specials import DIFFICULTIES as EXTRA_WEEKDAYS
from backend.spojky_release import load_bank


BANK = Path(__file__).resolve().parents[1] / "data" / "spojky_weeks.json"
FOUR_EDITIONS_FROM = date(2026, 12, 14)


@dataclass(frozen=True)
class Edition:
    week: int  # Serial edition number retained under the original client/API field name.
    start: date
    end: date
    board: dict


def next_release_date(start: date) -> date:
    # Published Monday editions kept their full window before the switch.
    if start < FOUR_EDITIONS_FROM:
        return start + timedelta(days=7)
    day = start + timedelta(days=1)
    while day.isoweekday() in EXTRA_WEEKDAYS:
        day += timedelta(days=1)
    return day


def editions_from_bank(source: dict) -> tuple[Edition, ...]:
    launch = date.fromisoformat(source["launchDate"])
    editions = []
    ids = set()
    for number, board in enumerate(source["boards"], start=1):
        scheduled = date.fromisoformat(board["start"])
        if editions:
            if scheduled != editions[-1].end + timedelta(days=1):
                raise ValueError(f"Vydání {board['id']} nenavazuje na rozvrh Spojek.")
        elif scheduled.weekday() != 0 or not 0 <= (scheduled - launch).days < 7:
            raise ValueError("První vydání Spojek musí patřit pondělí po víkendovém spuštění.")
        if not board["id"] or board["id"] in ids:
            raise ValueError("Každé vydání Spojek potřebuje jedinečné ID.")
        # The opening weekend uses the first Monday's board and its permanent ID.
        start = launch if number == 1 else scheduled
        end = next_release_date(scheduled) - timedelta(days=1)
        editions.append(Edition(number, start, end, board))
        ids.add(board["id"])
    if not editions:
        raise ValueError("V bance Spojek chybí první vydání.")
    return tuple(editions)


@lru_cache(maxsize=1)
def load_editions(path: Path = BANK) -> tuple[Edition, ...]:
    source = load_bank(path) if path == BANK else json.loads(path.read_text(encoding="utf-8"))
    return editions_from_bank(source)


def edition_for(day: date) -> dict:
    editions = load_editions()
    current = next((e for e in editions if e.start <= day <= e.end), None)
    upcoming = next((e.start for e in editions if e.start > day), None)
    return {
        "available": current is not None,
        "date": day.isoformat(),
        "week": current.week if current else None,
        "start": current.start.isoformat() if current else None,
        "end": current.end.isoformat() if current else None,
        "nextStart": upcoming.isoformat() if upcoming else None,
        "board": current.board if current else None,
    }


def editorial_calendar() -> dict:
    return {"editions": [{"week": e.week, "start": e.start.isoformat(), "end": e.end.isoformat()}
                         for e in load_editions()]}


def completed_paths(board: dict, paths: list[list[int]]) -> bool:
    letters = "".join(board["rows"])
    cols = len(board["rows"][0])
    if len(paths) != len(board["answers"]):
        return False
    for path, answer in zip(paths, board["answers"]):
        if len(path) != len(answer["word"]) or len(set(path)) != len(path):
            return False
        if any(index < 0 or index >= len(letters) for index in path):
            return False
        if "".join(letters[index] for index in path) != answer["word"]:
            return False
        for a, b in zip(path, path[1:]):
            if abs(a % cols - b % cols) + abs(a // cols - b // cols) != 1:
                return False
    return True
