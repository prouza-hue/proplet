"""Transport and publication boundaries for Zápletka. All content and users are synthetic."""

import os
import unittest
from datetime import datetime
from unittest.mock import ANY, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

import server
from backend import db, zapletka


class ProgressTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(server.app)
        self.rate = self.enterContext(patch.object(server, "enforce_rate_limit"))
        self.auth = self.enterContext(patch.object(server, "auth_player", return_value={"id": "test-owner"}))
        self.rpc = self.enterContext(patch.object(server, "db_rpc"))
        self.source = self.enterContext(patch.object(db, "db_rpc"))
        self.clock = self.enterContext(patch.object(server, "datetime", wraps=datetime))
        self.enterContext(patch.object(server, "VERCEL_ENV", "production"))
        self.enterContext(patch.dict(os.environ, {"VERCEL_ENV": "production"}))
        zapletka._published_bank.cache_clear()
        self.addCleanup(zapletka._published_bank.cache_clear)
        self.board = {
            "id": "z-easy-001", "pack": "easy", "sourceIndex": 0, "published": "2026-12-24",
            "rows": [[line, "stopa", "MÁK", "další", "věta"] for line in
                     ["Sama\u0301 kočka.", "Mák, samá kočka.", "Samá káva.", "Samá kola."]],
            "answer": "Rozuzlení", "forms": {"Jinak": ["jinak"]}, "xp": 100,
            "alternatives": {"0": ["MÁKO"]},
        }
        self.second = dict(self.board, id="z-hard-001", pack="hard", xp=150)
        self.at("2026-12-23T23:00:00+00:00")
        play = dict(h=[0, 0, 0, 0, 0], blocked=0, blockedRows=[], guesses=0, pad=[[], [], [], []], groups=[])
        self.save = dict(play, boardId=self.board["id"], revision=0, finds=[[0, 2, 4]])
        self.round = dict(play, solved={"0": "MÁK"}, first=True, win=False, alt="")
        self.row = dict(boardId=self.board["id"], revision=1, round=self.round)
        self.award = dict(boardId=self.board["id"], grantedAt="2026-12-23T23:00:00+00:00",
                          points=100, newlyGranted=False, monthlyEditionPoints=20)
        self.rpc.return_value = {"rounds": [self.row], "awards": []}

    def at(self, instant):
        when = datetime.fromisoformat(instant)
        self.clock.now.side_effect = when.astimezone
        day = when.astimezone(server.TZ).date().isoformat()
        self.source.return_value = dict(version=1, serverToday=day, next=None,
                                        boards=[b for b in (self.board, self.second) if b["published"] <= day])

    def post(self, *rounds, **extra):
        return self.client.post("/api/zapletka/progress", headers={"Authorization": "Bearer fake"},
                                json=dict(rounds=list(rounds), **extra))

    def test_signed_batch_canonicalizes_cross_word_finds_and_workspace(self):
        second = dict(self.save, boardId=self.second["id"], revision=8, finds=[[0, 2, 5], [2, 2, 4]],
                      h=[0, 3, 0, 0, 1], blocked=1, blockedRows=[2], guesses=1,
                      groups=[2, 0], pad=[[3, 0, 2], [], [2, 1], []])
        state = dict(self.round, solved={"0": "MÁKO", "2": "MÁK"}, h=second["h"], blocked=1,
                     blockedRows=[2], guesses=1, groups=[2, 0], pad=second["pad"])
        row = dict(boardId=second["boardId"], revision=9, round=state)
        self.rpc.return_value = {"rounds": [row, self.row], "awards": []}
        response = self.post(self.save, second)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("no-store", response.headers["cache-control"])
        self.assertEqual(response.json(), self.rpc.return_value)
        self.auth.assert_called_once_with("Bearer fake")
        self.rate.assert_called_once_with(ANY, "zapletka_progress", limit=900, window_seconds=3600)
        self.source.assert_called_once_with("proplet_zapletka_catalogue_v1", {})
        self.rpc.assert_called_once_with("proplet_zapletka_progress_v1", {
            "p_player": "test-owner", "p_rounds": [dict(self.row, revision=0), dict(row, revision=8)],
        })

    def test_hint_only_and_early_or_legacy_win_never_request_xp(self):
        at = dict(found=1, early=True, assisted=False)
        for update, expected in (
            (dict(finds=[], h=[1, 0, 0, 0, 0]), dict(solved={}, h=[1, 0, 0, 0, 0])),
            (dict(guesses=1, blocked=1), dict(guesses=1, blocked=1)),
            (dict(guesses=1, solution="Rozuzlení"), dict(guesses=1, win=True)),
            (dict(guesses=1, solution="Jinak", winAt=at), dict(guesses=1, win=True, alt="Jinak", winAt=at)),
        ):
            with self.subTest(update=update):
                row = dict(self.row, round=dict(self.round, **expected))
                self.rpc.return_value = {"rounds": [row], "awards": []}
                self.rpc.reset_mock()
                response = self.post(dict(self.save, **update))
                self.assertEqual(response.json(), self.rpc.return_value)
                self.rpc.assert_called_once_with("proplet_zapletka_progress_v1", {
                    "p_player": "test-owner", "p_rounds": [dict(row, revision=0)],
                })

    def test_preview_identity_and_prague_release_boundary(self):
        with patch.object(server, "VERCEL_ENV", "preview"):
            self.assertEqual(self.post().status_code, 403)
        with patch.object(server, "VERCEL_ENV", "development"), patch.dict(os.environ, {"VERCEL": "1"}):
            self.assertEqual(self.post().status_code, 403)
        self.auth.assert_not_called()
        self.auth.side_effect = HTTPException(401, "anonymous")
        self.assertEqual(self.post().status_code, 401)
        self.auth.side_effect = None
        self.source.assert_not_called()
        self.at("2026-12-23T22:59:59+00:00")
        self.assertEqual(self.post(self.save).status_code, 404)
        self.at("2026-12-23T23:00:00+00:00")
        self.assertEqual(self.post(self.save, dict(self.save, boardId="unpublished")).status_code, 404)
        self.rpc.assert_not_called()
        self.assertEqual(self.post(self.save).status_code, 200)

    def test_reject_entire_invalid_batch_without_echoing_input(self):
        winning = dict(guesses=1, solution="Jinak")
        at = dict(early=True, found=1, assisted=False)
        for bad in (
            {"points": 100}, {"solved": {"0": "MÁK"}}, {"first": True}, {"win": True},
            {"alt": "private-text"}, {"solution": "private-text", "guesses": 1}, {"solution": None},
            {"finds": [[1, 0, 2]]}, {"finds": [[0, 2, 4], [0, 2, 5]]}, {"finds": [[0, 2, 99]]},
            {"finds": [[0, "2", 4]]}, {"finds": [[False, 2, 4]]}, {"finds": [[0, 2, 3]]},
            {"h": [0] * 6}, {"h": [0, 0, 4, 0, 0]}, {"h": [0, False, 0, 0, 0]},
            {"revision": -1}, {"revision": False}, {"revision": 2**53}, {"guesses": 2**31}, {"blocked": 2},
            {"blockedRows": [0]}, {"blocked": 1, "blockedRows": [2]},
            {"finds": [[0, 2, 4], [2, 2, 4]], "blocked": 2, "blockedRows": [2, 2]},
            {"pad": [[0, 0], [], [], []]}, {"pad": [[3], [], [], []]}, {"pad": [[], [0], [], []]},
            {"groups": [1]}, {"groups": [0, 0]}, {"solution": "Rozuzlení"},
            dict(winning, finds=[]), {"winAt": at}, {"winAt": None}, dict(winning, winAt=dict(at, found=2)),
            dict(winning, winAt=dict(at, early=False)), dict(winning, winAt=dict(at, assisted=1)),
            dict(winning, winAt=dict(at, guess="private-text")),
        ):
            with self.subTest(bad=bad):
                response = self.post(dict(self.save, **bad))
                self.assertEqual(response.status_code, 422, response.text)
                self.assertNotIn("private-text", response.text)
        self.assertEqual(self.post(self.save, self.save).status_code, 422)
        self.assertEqual(self.post(*([self.save] * 33)).status_code, 422)
        response = self.post(player="private-text")
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("private-text", response.text)
        self.rpc.assert_not_called()

    def test_read_only_restores_valid_history_and_hides_unknown_boards(self):
        self.rpc.return_value = {
            "rounds": [dict(self.row, boardId="future", round={"secret": "secret"})],
            "awards": [dict(self.award, boardId="future"), dict(self.award, internal="secret")],
            "secret": "secret",
        }
        self.assertEqual(self.post().json(), {"rounds": [], "awards": [self.award]})
        self.rpc.assert_called_once_with("proplet_zapletka_progress_v1", {"p_player": "test-owner", "p_rounds": []})
        self.auth.return_value = {"id": "other-owner"}
        self.rpc.return_value = {"rounds": [], "awards": []}
        self.assertEqual(self.post().json(), self.rpc.return_value)
        self.rpc.assert_called_with("proplet_zapletka_progress_v1", {"p_player": "other-owner", "p_rounds": []})

    def test_malformed_storage_cannot_expose_user_text_or_false_grants(self):
        for broken in (
            None, {"rounds": []}, {"rounds": [self.row, self.row], "awards": []},
            {"rounds": [dict(self.row, round=dict(self.round, solved={"0": "private-text"}))], "awards": []},
            {"rounds": [dict(self.row, round=dict(self.round, alt="private-text", win=True, guesses=1))], "awards": []},
            {"rounds": [dict(self.row, revision=False)], "awards": []},
            {"rounds": [dict(self.row, revision=0)], "awards": []},
            *({"rounds": [], "awards": [dict(self.award, **change)]} for change in (
                dict(points=200), dict(newlyGranted=True), dict(monthlyEditionPoints=False),
                dict(grantedAt="private-text"), dict(grantedAt="2026-12-23T22:59:59Z"))),
        ):
            with self.subTest(broken=broken):
                self.rpc.return_value = broken
                response = self.post()
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("private-text", response.text)


if __name__ == "__main__":
    unittest.main()
