"""Keep the old calendar as a public test fixture, never a production fallback."""
import os
from unittest.mock import patch
from datetime import date
import json
import unittest

from backend import spojky
from backend import spojky_release as release
from tools.check_spojky_release import check


class ReleaseContract(unittest.TestCase):
    def test_preview_cannot_issue_the_retired_future_puzzles(self):
        with patch.dict(os.environ, {"VERCEL": "1", "VERCEL_ENV": "preview"}, clear=True):
            legacy = json.loads(spojky.BANK.read_bytes())
            visible = release.load_bank(spojky.BANK)
            self.assertEqual(visible["boards"], legacy["boards"][:8])
            editions = spojky.editions_from_bank(visible)
            self.assertEqual(editions[-1].end.isoformat(), "2026-12-23")
            check()

    def test_production_does_not_fall_back_to_the_old_games(self):
        with patch.dict(os.environ, {"VERCEL_ENV": "production"}, clear=True):
            with self.assertRaises(ValueError):
                release.load_bank(spojky.BANK)
            with self.assertRaises(ValueError):
                check()

    def test_a_replacement_cannot_change_existing_slots(self):
        base = json.loads(spojky.BANK.read_bytes())
        tail = [dict(row) for row in base["boards"][8:]]
        for row in tail:
            row["difficulty"] = {0:"easy", 1:"medium", 3:"medium", 5:"hard"}[date.fromisoformat(row["start"]).weekday()]
        replacement = {"launchDate": base["launchDate"], "boards": tail}
        result = release.assemble(base, replacement)
        self.assertEqual(result["boards"][:8], base["boards"][:8])
        for bad in [{"start": "2026-12-22"}, {"id": base["boards"][7]["id"]}, {"difficulty": "hard"}]:
            with self.subTest(bad=bad):
                broken = {**replacement, "boards": [{**tail[0], **bad}, *tail[1:]]}
                with self.assertRaises(ValueError):
                    release.assemble(base, broken)


if __name__ == "__main__":
    unittest.main()
