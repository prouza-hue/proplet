"""Published boards remain playable, without exposing future editions or relying on accounts."""

import json
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

import server
from backend import zapletka


def board(key, pack, index, published):
    return {
        "id": key, "pack": pack, "sourceIndex": index, "published": published,
        "rows": [[f"{key} věta {i}", "stopa", "SLOVO", "pomoc", "vysvětlení"] for i in range(4)],
        "answer": f"odpověď {key}", "reveal": [f"rozuzlení {key}"],
    }


class CalendarTests(unittest.TestCase):
    def test_published_only_at_prague_midnight(self):
        first = board("first", "easy", 1, "2026-12-24")
        second = board("second", "easy", 0, "2026-12-24")
        hard = board("hard", "hard", 0, "2026-12-24")
        master = board("master", "master", 0, "2026-12-25")
        future = board("future", "easy", 6, "2027-07-01")
        calendar = zapletka.calendar_from_bank({
            "version": 1, "boards": [future, first, master, hard, second],
        })
        client = TestClient(server.app)

        def check(instant, today, latest, upcoming, easy, advanced, masters):
            clock.now.side_effect = datetime.fromisoformat(instant).astimezone
            response = client.get(
                "/api/zapletka?review=editions&date=2099-01-01&sourceIndex=6",
                headers={"X-Proplet-Test": "1", "Authorization": "Bearer fixture"},
            )
            self.assertEqual(response.status_code, 200)
            self.assertIn("no-store", response.headers["cache-control"])
            self.assertEqual(response.json(), {
                "available": latest is not None, "serverToday": today, "latest": latest, "next": upcoming,
                "decks": {"easy": easy, "hard": advanced, "master": masters},
            })

        with (patch.object(zapletka, "load_calendar", return_value=calendar),
              patch.object(server, "datetime", wraps=datetime) as clock,
              patch.object(server, "current_prague_date", side_effect=AssertionError("preview clock")),
              patch.object(server, "auth_player", side_effect=AssertionError("account lookup")),
              patch.object(server, "db_request", side_effect=AssertionError("database request")),
              patch.object(server, "db_rpc", side_effect=AssertionError("database RPC"))):
            launch, extra, summer = "2026-12-24", "2026-12-25", "2027-07-01"
            check("2026-12-23T22:59:59+00:00", "2026-12-23", None, launch, [], [], [])
            check("2026-12-23T23:00:00+00:00", launch, launch, extra, [first, second], [hard], [])
            check("2026-12-24T23:00:00+00:00", extra, extra, summer, [first, second], [hard], [master])
            check("2027-06-30T21:59:59+00:00", "2027-06-30", extra, summer, [first, second], [hard], [master])
            check("2027-06-30T22:00:00+00:00", summer, summer, None, [first, second, future], [hard], [master])
            check("2030-01-01T12:00:00+00:00", "2030-01-01", summer, None, [first, second, future], [hard], [master])

    def test_reject_ambiguous_or_damaged_editions(self):
        original = board("first", "easy", 0, "2026-12-24")
        another = board("another", "easy", 1, "2026-12-25")
        for change in ({"id": "first", "pack": "master"}, {"sourceIndex": 0}, {"sourceIndex": -1},
                       {"pack": "unknown"}, {"published": "20261225"}, {"rows": another["rows"][:-1]}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                zapletka.calendar_from_bank({"version": 1, "boards": [original, {**another, **change}]})

    def test_promised_holiday_editions(self):
        """Keep the original launch window intact when adding later editions."""
        start = date(2026, 12, 24)
        before = zapletka.published_on(start - timedelta(days=1))
        self.assertFalse(before["available"])
        self.assertEqual(before["next"], start.isoformat())
        prior = {pack: [] for pack in zapletka.PACKS}
        for offset in range(25):
            day = start + timedelta(days=offset)
            current = zapletka.published_on(day)
            changes = {}
            for pack, deck in current["decks"].items():
                ids = [row["id"] for row in deck]
                self.assertEqual(ids[:len(prior[pack])], prior[pack])
                changes[pack] = len(ids) - len(prior[pack])
                prior[pack] = ids
            if not offset:
                self.assertEqual(changes, {"easy": 2, "hard": 2, "master": 2})
            elif offset % 2:
                self.assertFalse(any(changes.values()), day)
            else:
                self.assertEqual(sum(changes.values()), 1, day)
                self.assertEqual(changes[("hard", "master", "easy")[(offset // 2 - 1) % 3]], 1, day)
        self.assertEqual([len(ids) for ids in prior.values()], [6, 6, 6])

    def test_shipped_bank(self):
        catalogue = json.loads(zapletka.BANK.read_text(encoding="utf-8"))["boards"]
        self.assertTrue(catalogue)
        days = {board["published"] for board in catalogue}
        first, last = min(days), max(days)
        client = TestClient(server.app)
        self.assertEqual(client.get("/data/zapletka.json").status_code, 404)
        with patch.object(server, "datetime", wraps=datetime) as clock:
            clock.now.side_effect = datetime.fromisoformat(first + "T12:00:00+00:00").astimezone
            response = client.get("/api/zapletka")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["decks"], {
                pack: [b for b in catalogue if b["pack"] == pack and b["published"] == first]
                for pack in ("easy", "hard", "master")
            })
        released = zapletka.published_on(date.max)
        self.assertEqual(released["latest"], last)
        self.assertIsNone(released["next"])
        self.assertCountEqual([b["id"] for deck in released["decks"].values() for b in deck],
                              [b["id"] for b in catalogue])


if __name__ == "__main__":
    unittest.main()
