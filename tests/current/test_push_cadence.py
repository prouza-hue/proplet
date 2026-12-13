"""Exercise the actual scheduled route with a local provider and stale snapshots."""
from datetime import datetime, timedelta
import json
import unittest
from unittest.mock import patch

from test_free_expansion_push import Harness, HTTPException, ROOT, campaign, pushes


MONDAY = datetime(2027, 1, 4, 8, tzinfo=campaign.TZ)
DAY = timedelta(days=1)
BATCHES = {b["availableFrom"]: b for b in
           json.loads((ROOT / "data/rolling_content_gen6.json").read_bytes())["batches"]}


class PushCadenceTests(unittest.TestCase):
    def setUp(self):
        self.state = dict(active=MONDAY - 45 * DAY, first_game=MONDAY - 60 * DAY,
                          last_send=MONDAY - 14 * DAY, last_weekly=None, last_return=None,
                          verified={"both": MONDAY - 14 * DAY})
        activity = patch("backend.push_cadence.read_activity", return_value={"p:p-both": self.state})
        provider = patch.object(pushes, "webpush")
        self.read = activity.start()
        self.provider = provider.start()
        self.addCleanup(provider.stop)
        self.addCleanup(activity.stop)

    def harness(self, when=MONDAY, flags=(True, True), second=False):
        choices = {"both": flags}
        if second:
            choices["other"] = flags
        h = Harness(self.provider, when=when, choices=choices,
                    batch=BATCHES.get(when.date().isoformat()))
        if second:
            h.tables["push_subscriptions"][1]["player_id"] = "p-both"
        return h

    def test_one_weekly_after_quiet_period_then_wait_for_activity(self):
        self.state["last_send"] += timedelta(seconds=1)
        self.assertEqual(self.harness().invoke()["sent"], 0)
        self.state["last_send"] = MONDAY - 14 * DAY
        self.assertEqual(self.harness(flags=(True, False)).invoke()["sent"], 0)
        h = self.harness(flags=(False, True))
        self.assertEqual(h.invoke()["sent"], 1)
        self.assertIn("new=2027-W01&via=push-weekly", h.messages[0]["payload"]["url"])
        self.assertEqual(h.invoke()["sent"], 0)
        self.state.update(last_weekly=MONDAY, last_send=MONDAY, verified={"both": MONDAY})
        later = MONDAY + 21 * DAY
        self.assertEqual(self.harness(later).invoke()["sent"], 0)
        self.state["active"] = later - DAY
        self.assertEqual(self.harness(later).invoke()["sent"], 1)

    def test_no_replacement_daily_for_inactive_players(self):
        tue = MONDAY + DAY
        for days in (3, 14, 45):
            with self.subTest(days=days):
                self.state["active"] = tue - days * DAY
                self.assertEqual(self.harness(tue).invoke()["sent"], 0)
        self.state.update(active=tue - DAY, verified={"both": tue - 4 * DAY, "other": tue - DAY})
        h = self.harness(tue, second=True)
        self.assertEqual(h.invoke()["sent"], 1)
        self.assertEqual(h.messages[0]["subscription"], "other")
        self.assertIn("via=push-daily", h.messages[0]["payload"]["url"])

    def test_ambiguous_send_cannot_retry_on_another_device(self):
        h = self.harness(second=True)
        self.state["verified"]["other"] = MONDAY - 15 * DAY
        h.fail_provider = True
        self.assertEqual(h.invoke()["failed"], 1)
        self.assertEqual(h.tables["push_delivery_log"][0]["subscription_id"], "both")
        h.fail_provider = False
        self.state["verified"]["both"] = MONDAY - 16 * DAY
        self.assertEqual(h.invoke()["sent"], 0)
        self.assertEqual(self.provider.call_count, 1)

    def test_opt_out_during_selection_is_respected(self):
        h = self.harness()
        h.before_fresh = lambda: h.tables["push_subscriptions"][0].update(content_enabled=False)
        self.assertEqual(h.invoke()["sent"], 0)
        self.provider.assert_not_called()

    def test_unavailable_monday_never_falls_back_to_daily(self):
        for defect in ("missing", "duplicate", "not_released"):
            with self.subTest(defect=defect):
                from copy import deepcopy
                batch = deepcopy(BATCHES[MONDAY.date().isoformat()])
                if defect == "missing":
                    batch["levels"].pop()
                elif defect == "duplicate":
                    batch["levels"][0] = batch["levels"][1]
                else:
                    batch["levels"][0]["id"] = "not-real"
                h = Harness(self.provider, when=MONDAY, batch=batch)
                self.assertEqual(h.invoke()["sent"], 0)
                self.assertEqual(h.tables["push_delivery_log"], [])
        self.provider.assert_not_called()

    def test_unlinked_guest_active_and_account_pause_do_not_mix(self):
        h = self.harness(MONDAY + DAY)
        h.tables["push_subscriptions"][0].update(player_id=None, anonymous_id="guest")
        self.read.return_value["a:guest"] = dict(self.state, active=MONDAY)
        self.assertEqual(h.invoke()["sent"], 1)
        self.assertEqual(h.tables["push_delivery_log"][0]["anonymous_id"], "guest")
        self.assertIsNone(h.tables["push_delivery_log"][0]["player_id"])

    def test_quiet_account_without_a_verified_subscription_is_skipped(self):
        self.state["verified"] = {}
        self.assertEqual(self.harness().invoke()["sent"], 0)
        self.provider.assert_not_called()

    def test_missing_activity_and_read_outage_never_fall_back_to_broadcast(self):
        self.state["active"] = None
        self.assertEqual(self.harness().invoke()["sent"], 0)
        self.read.side_effect = HTTPException(503, "synthetic outage")
        try:
            self.assertEqual(self.harness(MONDAY + DAY).invoke()["sent"], 0)
        except HTTPException as error:
            self.assertEqual(error.status_code, 503)
        self.provider.assert_not_called()


if __name__ == "__main__":
    unittest.main()
