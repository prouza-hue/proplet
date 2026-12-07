#!/usr/bin/env python3
"""Check weekly publication, playable progress slots and the historical cutover."""
from datetime import date, timedelta
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server


def main() -> None:
    rolling = server.load_rolling_content()
    assert rolling.get("releaseEnabled") is True
    assert rolling.get("contentGeneration") == 4
    assert rolling.get("firstRelease") == "2026-08-31"
    assert server.rolling_content_release_enabled() is True

    before = date(2026, 8, 30)
    base = server.load_puzzles().get("free") or {}
    for difficulty in ("easy", "medium", "hard", "hardcore"):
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
    assert len(batches) >= 15
    for difficulty in server.ROLLING_DIFFICULTIES:
        boards = base[difficulty] + rolling["puzzles"][difficulty]
        assert len({p["id"] for p in boards}) == len(boards)
        assert sorted(p["meta"]["level"] for p in boards) == list(range(1, len(boards) + 1))

    for week, batch in enumerate(batches):
        day = launch + timedelta(weeks=week)
        assert batch["availableFrom"] == day.isoformat()
        assert batch["id"] == day.strftime("%G-W%V")
        levels = batch["levels"]
        assert batch["count"] == len(levels) == 5
        assert {row["difficulty"] for row in levels} == set(server.ROLLING_DIFFICULTIES)
        assert batch["extraDifficulty"] == rolling["extraRotation"][week % 4]
        assert sum(row["difficulty"] == batch["extraDifficulty"] for row in levels) == 2

        previous = server.released_rolling_payload(day - timedelta(days=1))
        current = server.released_rolling_payload(day)
        previous_ids = {p["id"] for boards in previous["puzzles"].values() for p in boards}
        current_boards = {p["id"]: p for boards in current["puzzles"].values() for p in boards}
        assert len(current_boards) == 5 * (week + 1)
        assert previous["nextRelease"] == day.isoformat()
        assert current["latestBatch"] == batch
        assert set(current_boards) - previous_ids == {row["id"] for row in levels}
        for position, row in enumerate(levels, 1):
            board = current_boards[row["id"]]
            assert board["difficulty"] == row["difficulty"] and board["answers"]
            meta = board["meta"]
            assert (meta["availableFrom"], meta["releaseBatch"], meta["releaseIndex"], meta["level"]) == (
                day.isoformat(), batch["id"], week * 5 + position, row["level"])
            info = server.free_puzzle_info(row["id"], row["difficulty"])
            assert info["rolling"] and info["generation"] == 4 and info["level"] == row["level"]

    assert current["nextRelease"] is None
    print(f"PASS weekly publication: {len(batches)} complete batches through {rolling['reservedThrough']}.")


if __name__ == "__main__":
    main()
