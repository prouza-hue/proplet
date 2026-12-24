"""Use a standalone app and a synthetic ticket authority, never the live survey."""

import unittest
from unittest.mock import ANY, Mock
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.zapletka_poll import install


PATH = "/api/zapletka/poll"
AUTH = {"Authorization": "Bearer synthetic"}
NOTE = "Soukromá poznámka"
BALLOT = dict(rating=5, difficulty=1, frequency="alternate", note=NOTE)


class PollTests(unittest.TestCase):
    def setUp(self):
        self.player, self.ticket, self.guest = (str(uuid4()) for _ in range(3))
        self.auth = Mock(return_value={"id": self.player})
        self.rpc = Mock(return_value={"state": "ok", "answers": BALLOT, "player_id": self.player})
        self.rate = Mock()
        self.live = self.client("production")

    def client(self, environment):
        app = FastAPI()
        install(app, auth_player=self.auth, db_rpc=self.rpc, enforce_rate_limit=self.rate, environment=environment)
        return TestClient(app)

    def post(self, action, headers=AUTH, **fields):
        response = self.live.post(PATH, headers=headers, json={"ticket": self.ticket, "action": action, **fields})
        self.assertIn("no-store", response.headers["cache-control"])
        for secret in (self.player, self.guest, self.ticket, NOTE):
            self.assertNotIn(secret, response.text)
        return response

    def test_only_production_can_consume_a_ticket(self):
        for environment in ("preview", "development", None):
            response = self.client(environment).post(
                PATH, headers=AUTH, json=dict(ticket=self.ticket, action="submit", answers=BALLOT))
            self.assertEqual(response.json(), {"state": "closed"})
            self.assertIn("no-store", response.headers["cache-control"])
        self.auth.assert_not_called()
        self.rpc.assert_not_called()
        self.rate.assert_not_called()

    def test_account_claim_trusts_database_window_and_exposes_only_receipt(self):
        end = "2027-01-02T23:00:00+00:00"
        self.rpc.return_value = dict(state="claimed", endsAt=end, answers=BALLOT, ticket=self.ticket)
        response = self.post("claim")
        self.assertEqual(response.json(), dict(state="claimed", endsAt=end))
        self.auth.assert_called_once_with(AUTH["Authorization"])
        self.rate.assert_called_once_with(ANY, "zapletka_poll", limit=60, window_seconds=3600)
        self.rpc.assert_called_once_with("proplet_zapletka_poll_v1", dict(
            p_player=self.player, p_guest=None, p_ticket=self.ticket, p_action="claim", p_local="none", p_answers=None))
        self.rpc.return_value = {"state": "ok"}
        self.assertEqual(self.post("dismiss").json(), {"state": "ok"})
        self.rpc.assert_called_with("proplet_zapletka_poll_v1", dict(
            p_player=self.player, p_guest=None, p_ticket=self.ticket, p_action="dismiss", p_local="none", p_answers=None))
        for state in ("closed", "busy", "ineligible", "seen"):
            self.rpc.return_value = dict(state=state, endsAt=end, answers=BALLOT)
            self.assertEqual(self.post("claim").json(), {"state": state})

    def test_guest_lifecycle_and_adoption_never_replay_answers(self):
        for action, extra in (("claim", {"activity": "completed"}), ("shown", {}), ("submit", {"answers": BALLOT})):
            self.rpc.reset_mock()
            receipt = dict(state="claimed", endsAt="2027-01-03T00:00:00+01:00") if action == "claim" else {"state": "ok"}
            self.rpc.return_value = dict(receipt, guest_id=self.guest, answers=BALLOT)
            self.assertEqual(self.post(action, headers={}, guest=self.guest, **extra).json(), receipt)
            self.rpc.assert_called_once_with("proplet_zapletka_poll_v1", dict(
                p_player=None, p_guest=self.guest, p_ticket=self.ticket, p_action=action,
                p_local=extra.get("activity", "none"), p_answers=extra.get("answers")))
        self.auth.assert_not_called()
        for state in ("missing", "seen"):
            self.rpc.return_value = dict(state=state, previous=NOTE)
            self.assertEqual(self.post("adopt", guest=self.guest).json(), {"state": state})
            self.rpc.assert_called_with("proplet_zapletka_poll_v1", dict(
                p_player=self.player, p_guest=self.guest, p_ticket=self.ticket, p_action="adopt",
                p_local="none", p_answers=None))

    def test_mixed_identities_forged_commands_and_expired_auth_fail_closed(self):
        for action in ("claim", "shown", "dismiss", "submit"):
            data = dict(answers=BALLOT) if action == "submit" else {}
            self.assertEqual(self.post(action, headers={}, **data).status_code, 400)
            self.assertEqual(self.post(action, guest=self.guest, **data).status_code, 400)
        self.assertEqual(self.post("adopt", headers={}, guest=self.guest).status_code, 400)
        self.assertEqual(self.post("adopt").status_code, 400)
        self.assertEqual(self.post("adopt", guest=self.guest, answers=BALLOT).status_code, 400)
        self.assertEqual(self.post("dismiss", answers=BALLOT).status_code, 400)
        self.assertEqual(self.post("submit").status_code, 400)
        for invalid in (dict(ticket=None), dict(ticket=NOTE), dict(guest="bad"), dict(player=self.player),
                        dict(activity="played"), dict(now="2026-12-27"), dict(test=True)):
            self.assertEqual(self.post("claim", **invalid).status_code, 422)
        self.auth.side_effect = HTTPException(401)
        for header in ("Bearer expired", ""):
            response = self.post("claim", headers={"Authorization": header}, guest=self.guest)
            self.assertEqual(response.status_code, 401)
        self.rpc.assert_not_called()

    def test_strict_answer_choices_note_length_and_private_errors(self):
        for invalid in (
            dict(rating=True), dict(rating=0), dict(rating="5"), dict(rating=6),
            dict(difficulty=0), dict(difficulty=6), dict(difficulty=False), dict(difficulty=2.5),
            dict(frequency="4"), dict(frequency=NOTE), dict(note=NOTE * 20), dict(note=NOTE + "\x00"),
            dict(note=42), dict(extra=NOTE),
        ):
            with self.subTest(invalid=invalid):
                response = self.post("submit", answers={**BALLOT, **invalid})
                self.assertEqual(response.status_code, 422, response.text)
        self.rpc.assert_not_called()
        for frequency in ("daily", "alternate", "twice_weekly", "weekly", "never", "any"):
            vote = dict(rating=1, difficulty=5, frequency=frequency)
            self.assertEqual(self.post("submit", answers=vote).json(), {"state": "ok"})
            self.assertEqual(self.rpc.call_args.args[1]["p_answers"], dict(vote, note=""))
        vote = dict(BALLOT, note="ř" * 300)
        self.assertEqual(self.post("submit", answers=vote).json(), {"state": "ok"})
        self.assertEqual(self.rpc.call_args.args[1]["p_answers"], vote)

    def test_wrong_ticket_or_bad_receipt_never_echoes_a_ballot(self):
        for value in (None, {"state": "invalid", "note": NOTE}, {"state": NOTE},
                      {"state": "claimed"}, {"state": "claimed", "endsAt": NOTE},
                      {"state": "claimed", "endsAt": "2027-02-31T12:00:00Z"}):
            self.rpc.return_value = value
            self.assertEqual(self.post("claim").status_code, 409)
        self.rpc.side_effect = HTTPException(400, detail=NOTE, headers={"x-diagnostic": NOTE})
        response = self.post("submit", answers=BALLOT)
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("x-diagnostic", response.headers)
        self.rate.side_effect = HTTPException(429, headers={"Retry-After": "60"})
        response = self.post("dismiss")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["retry-after"], "60")


if __name__ == "__main__":
    unittest.main()
