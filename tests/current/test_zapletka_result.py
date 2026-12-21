"""Only released, verifiably solved boards may reach the award RPC."""
import os
import unittest
from datetime import datetime
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

import server
from backend import db, zapletka


class ResultTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(server.app)
        self.step = self.enterContext(patch.object(server, "enforce_rate_limit"))
        self.login = self.enterContext(patch.object(server, "auth_player", return_value={"id": "test-owner"}))
        self.credit = self.enterContext(patch.object(server, "db_rpc"))
        self.clock = self.enterContext(patch.object(server, "datetime", wraps=datetime))
        self.enterContext(patch.object(server, "VERCEL_ENV", "production"))
        self.enterContext(patch.dict(os.environ, {"VERCEL_ENV": "production"}))
        self.source = self.enterContext(patch.object(db, "db_rpc"))
        self.addCleanup(zapletka._published_bank.cache_clear)
        zapletka._published_bank.cache_clear()
        self.today = "2026-12-24"
        self.key = "z-easy-001"
        self.board = {
            "id": self.key, "pack": "easy", "sourceIndex": 0, "published": self.today,
            "rows": [["Včera kamarád přišel.", "stopa", "RAK", "další", "věta"] for _ in range(4)],
            "answer": "Výsledek", "forms": {"Jinak": ["jinak"]}, "xp": 100,
            "alternatives": {"0": ["RAKA"]},
        }
        self.point_in_time("2026-12-23T23:00:00+00:00")
        self.proof = {"boardId": self.key, "finds": [[0, 3, 5]], "solution": "Výsledek"}
        self.grant = {"newlyGranted": True, "boardId": self.key, "points": 100,
                      "grantedAt": "2026-12-24T00:00:00+01:00", "monthlyEditionPoints": 20}
        self.credit.return_value = {**self.grant, "internal_only": "never return"}

    def point_in_time(self, at):
        when = datetime.fromisoformat(at)
        self.clock.now.side_effect = when.astimezone
        day = when.astimezone(server.TZ).date().isoformat()
        issued = day >= self.today
        self.source.return_value = {"version": 1, "serverToday": day, "next": None if issued else self.today,
                                    "boards": [self.board] if issued else []}

    def post(self, **updates):
        return self.client.post("/api/zapletka/result", headers={"Authorization": "Bearer fake"},
                                json={**self.proof, **updates})

    def test_midnight_and_authenticated_idempotent_receipt(self):
        self.point_in_time("2026-12-23T22:59:59+00:00")
        self.assertEqual(self.post().status_code, 404)
        self.assertEqual(self.client.get("/api/zapletka?date=2099-12-31").json()["decks"]["easy"], [])
        self.credit.assert_not_called()
        self.point_in_time("2026-12-23T23:00:00+00:00")
        response = self.post()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), self.grant)
        self.assertIn("no-store", response.headers["cache-control"])
        self.login.assert_called_with("Bearer fake")
        self.credit.assert_called_once_with("proplet_zapletka_award_v1", {"p_player": "test-owner", "p_board": self.key})
        self.credit.return_value = {**self.grant, "newlyGranted": False}
        self.assertFalse(self.post(finds=[[0, 3, 6]], solution="Jinak").json()["newlyGranted"])
        self.assertEqual(self.source.call_count, 2)
        self.assertEqual(self.source.call_args.args, ("proplet_zapletka_catalogue_v1", {}))

    def test_unsupported_claims_do_not_credit(self):
        for bad in ({"points": 200}, {"owner": "other"}, {"grantedAt": self.today}, {"solution": " "},
                    {"solution": "Konec"}, {"finds": []}, {"finds": [[0, 0, 2]]},
                    {"finds": [[0, 3, 4]]}, {"finds": [[0, 3, 50]]}, {"finds": [[0, -1, 5]]},
                    {"finds": [[4, 3, 5]]}, {"finds": [[0, 3, 5], [0, 3, 5]]},
                    {"finds": [[True, 3, 5]]}, {"finds": [[0, "3", 5]]}):
            with self.subTest(bad=bad):
                self.assertEqual(self.post(**bad).status_code, 422)
        self.assertEqual(self.post(boardId="z-hard-111").status_code, 404)
        with patch.object(server, "VERCEL_ENV", "preview"):
            self.assertEqual(self.post().status_code, 403)
        self.login.side_effect = HTTPException(401, "anonymous")
        self.assertEqual(self.post().status_code, 401)
        self.credit.assert_not_called()

    def test_reject_future_data_and_malformed_receipts(self):
        self.board["published"] = "2026-12-26"
        self.assertEqual(self.client.get("/api/zapletka").status_code, 503)
        self.assertEqual(self.post().status_code, 503)
        self.credit.assert_not_called()
        self.board["published"] = self.today
        self.credit.return_value = {**self.grant, "points": 101}
        self.assertEqual(self.post().status_code, 503)
        self.credit.return_value = self.grant
        self.assertEqual(self.post().status_code, 200)


if __name__ == "__main__":
    unittest.main()
