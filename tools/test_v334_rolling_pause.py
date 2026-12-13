#!/usr/bin/env python3
"""Check weekly publication, playable progress slots and both Monday formats."""
from collections import Counter
from datetime import date, timedelta
import hashlib
import json
from pathlib import Path
import sys
from unittest import TestCase
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server
from tools import extend_rolling_reserve as importer

CUTOVER = date(2026, 12, 21)
WINTER = {"easy": 2, "medium": 2, "hard": 2, "hardcore": 4, "mozkomor": 4, "mozkokalypsa": 4}
ORIGINAL = ("easy", "medium", "hard", "hardcore")


def check_next_import(boards):
    # Exercise the intake boundary without opening the real reserve for writing.
    rows = {d: [p for p in boards if p["difficulty"] == d] for d in WINTER}
    checks = TestCase()
    with patch.object(importer, "read", side_effect=lambda path: rows[path.stem]):
        receipt = dict(allPassed=True, editorialApproved=True,
                       contentHash=importer.digest([p for row in rows.values() for p in row]))
        assert importer.reviewed_inputs(ROOT, receipt, 1) == rows
        for flag in ("allPassed", "editorialApproved"):
            with checks.assertRaisesRegex(ValueError, "approval"):
                importer.reviewed_inputs(ROOT, {**receipt, flag: False}, 1)
        rows["easy"].reverse()
        with checks.assertRaisesRegex(ValueError, "hash mismatch"):
            importer.reviewed_inputs(ROOT, receipt, 1)
        rows["mozkokalypsa"].pop()
        with checks.assertRaisesRegex(ValueError, "Incomplete"):
            importer.reviewed_inputs(ROOT, receipt, 1)


def main() -> None:
    rolling = server.load_rolling_content()
    assert rolling.get("releaseEnabled") is True
    assert rolling.get("contentGeneration") == 4
    assert rolling.get("firstRelease") == "2026-08-31"
    assert server.rolling_content_release_enabled() is True

    before = date(2026, 8, 30)
    base = server.load_puzzles().get("free") or {}
    for difficulty in WINTER:
        assert len(server.released_free_bank(difficulty, before)) == len(base.get(difficulty) or [])

    released, next_release = server._released_batches(before)
    assert released == []
    assert next_release == "2026-08-31"
    payload = server.released_rolling_payload(before)
    assert all(not values for values in payload["puzzles"].values())
    assert payload["meta"]["releaseEnabled"] is True

    launch = date(2026, 8, 31)
    released, next_release = server._released_batches(launch)
    assert len(released) == 1
    assert released[0]["availableFrom"] == "2026-08-31"
    assert next_release == "2026-09-07"
    assert sum(len(values) for values in server.released_rolling_payload(launch)["puzzles"].values()) == 5

    # The historic last drop and both missed Mondays belong to one continuous series.
    batches = rolling["batches"]
    assert rolling["weeksReserved"] == len(batches)
    assert rolling["reservedThrough"] == batches[-1]["availableFrom"]
    assert batches[-1]["availableFrom"] >= "2027-02-22"
    assert set(server.ROLLING_DIFFICULTIES) == set(WINTER)
    all_ids = set()
    for difficulty in server.ROLLING_DIFFICULTIES:
        boards = base[difficulty] + rolling["puzzles"][difficulty]
        ids = {p["id"] for p in boards}
        assert len(ids) == len(boards) and ids.isdisjoint(all_ids)
        all_ids.update(ids)
        assert sorted(p["meta"]["level"] for p in boards) == list(range(1, len(boards) + 1))

    published = 0
    historical = []
    for week, batch in enumerate(batches):
        day = launch + timedelta(weeks=week)
        assert batch["availableFrom"] == day.isoformat()
        assert batch["id"] == day.strftime("%G-W%V")
        levels = batch["levels"]
        if day < CUTOVER:
            assert batch["extraDifficulty"] == rolling["extraRotation"][week % 4]
            expected = Counter((*ORIGINAL, batch["extraDifficulty"]))
        else:
            expected = WINTER
        assert batch["count"] == len(levels) == sum(expected.values())
        assert Counter(row["difficulty"] for row in levels) == batch["byDifficulty"] == expected

        previous = server.released_rolling_payload(day - timedelta(days=1))
        current = server.released_rolling_payload(day)
        previous_ids = {p["id"] for boards in previous["puzzles"].values() for p in boards}
        current_boards = {p["id"]: p for boards in current["puzzles"].values() for p in boards}
        assert current["version"] == 2
        assert current["meta"]["levelsPerDrop"] == batch["count"]
        assert set(current["puzzles"]) == set(expected)
        assert len(current_boards) == published + batch["count"]
        assert previous["nextRelease"] == day.isoformat()
        assert current["latestBatch"] == batch
        assert previous_ids.issubset(current_boards)
        assert set(current_boards) - previous_ids == {row["id"] for row in levels}
        if day >= CUTOVER:
            targets = [a["word"].casefold() for row in levels for a in current_boards[row["id"]]["answers"]]
            assert len(targets) == len(set(targets)), f"Repeated target on {day}"
        for position, row in enumerate(levels, 1):
            board = current_boards[row["id"]]
            assert board["difficulty"] == row["difficulty"] and board["answers"]
            meta = board["meta"]
            assert (meta["availableFrom"], meta["releaseBatch"], meta["releaseIndex"], meta["level"]) == (
                day.isoformat(), batch["id"], published + position, row["level"])
            info = server.free_puzzle_info(row["id"], row["difficulty"])
            assert info["rolling"] and info["generation"] == 4 and info["level"] == row["level"]
            if week < 26 and position <= 5:
                historical.append([batch["availableFrom"], row, board["letters"], board["mask"], board["answers"]])
        published += batch["count"]

        if day == CUTOVER:
            check_next_import([current_boards[row["id"]] for row in levels])
            assert previous["meta"]["levelsPerDrop"] == 5
            assert previous["meta"]["extraRotation"] and previous["meta"]["targetCooldownPolicy"]["withinEachBatch"] == 4
            assert "extraRotation" not in current["meta"]
            assert current["meta"]["targetCooldownPolicy"]["withinEachBatch"] == 17
            assert set(previous["puzzles"]) == set(ORIGINAL)
            full = server.released_puzzle_payload(day)
            assert full["contentStatus"]["availableFreeCounts"] == current["availableFreeCounts"]
            assert full["rollingContent"] == current["meta"]
            # The first six-row Monday must respect the same authorization boundary
            # as the four-row editions, even if a future board ID is known.
            with patch.object(server, "current_prague_date", return_value=day - timedelta(days=1)):
                assert not any(server.puzzle_exists(r["id"], "free", r["difficulty"]) for r in levels)
            with patch.object(server, "current_prague_date", return_value=day):
                assert all(server.puzzle_exists(r["id"], "free", r["difficulty"]) for r in levels)

    # Freeze all 130 pre-winter assignments, including the ten previously reserved
    # groups of five. Only the unreleased sequence index changes as new slots fill.
    raw = json.dumps(historical, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    assert hashlib.sha256(raw).hexdigest() == "846903d1de73f69245015fd0499ce2e735a969f25426b392bd310c4e68d4b17e"
    assert current["nextRelease"] is None
    print(f"PASS weekly publication: {len(batches)} complete batches through {rolling['reservedThrough']}.")


if __name__ == "__main__":
    main()
