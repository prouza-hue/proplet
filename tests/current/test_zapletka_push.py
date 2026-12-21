"""Use the existing synthetic morning sender and in-memory reservation ledger."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import patch

from test_free_expansion_push import Harness, HTTPException, pushes
from backend import push_cadence, zapletka, zapletka_push as gift


DAY = timedelta(days=1)
KEY = "daily:2026-12-24"


class ChristmasPushTests(unittest.TestCase):
    def setUp(self):
        provider = patch.object(pushes, "webpush")
        activity = patch.object(push_cadence, "read_activity")
        self.provider = provider.start()
        self.read = activity.start()
        self.addCleanup(provider.stop)
        self.addCleanup(activity.stop)

    def sender(self, *, when=gift.START, choices=None, environment="production"):
        h = Harness(self.provider, when=when, choices=choices, environment=environment)
        self.read.return_value = {
            "p:" + sub["player_id"]: dict(active=when - DAY, first_game=when - 30 * DAY,
                                          last_send=when - DAY, last_weekly=None, last_return=None,
                                          verified={sub["id"]: when - DAY})
            for sub in h.tables["push_subscriptions"]
        }
        return h

    def test_exact_prague_window_and_production_only(self):
        self.assertEqual(gift.START.astimezone(timezone.utc), datetime(2026, 12, 24, 7, tzinfo=timezone.utc))
        self.assertEqual(gift.END - gift.START, timedelta(hours=1))
        with self.assertRaises(ValueError):
            gift.in_window(datetime(2026, 12, 24, 8))
        for when in (gift.START - DAY, gift.START - timedelta(seconds=1), gift.END, gift.START + DAY):
            with self.subTest(when=when):
                h = self.sender(when=when)
                h.invoke()
                self.assertEqual({m["subscription"] for m in h.messages}, {"daily", "both"})
                self.assertTrue(all("campaignId" not in m["payload"] for m in h.messages))
        for env in ("preview", ""):
            h = self.sender(environment=env)
            self.assertEqual(h.invoke()["sent"], 0)
            self.assertEqual(h.tables["push_delivery_log"], [])

    def test_only_content_consent_receives_the_gift(self):
        h = self.sender(when=gift.END - timedelta(seconds=12), choices={
            "daily": (True, False), "both": (True, True), "guest": (False, True),
            "off": (False, False), "unknown": (None, None), "legacy": (True, None),
        })
        guest = next(s for s in h.tables["push_subscriptions"] if s["id"] == "guest")
        guest.update(player_id=None, anonymous_id="anon")
        self.read.return_value["a:anon"] = self.read.return_value.pop("p:p-guest")
        self.assertEqual(h.invoke()["sent"], 4)
        messages = {m["subscription"]: m for m in h.messages}
        self.assertEqual(set(messages), {"daily", "both", "guest", "legacy"})
        for key in ("daily", "legacy"):
            self.assertNotIn("campaignId", messages[key]["payload"])
            self.assertIn("open=daily&via=push-daily", messages[key]["payload"]["url"])
        for key in ("both", "guest"):
            payload = messages[key]["payload"]
            self.assertEqual(payload["title"], "Vánoční dárek pro všechny 🎁")
            self.assertEqual(payload["body"], "V Propletu na tebe čeká Zápletka. Čtyři věty, čtyři schovaná slova. Co je spojuje?")
            self.assertEqual(payload["url"], "https://hrajproplet.cz/?open=zapletka&via=push-content")
            self.assertEqual(payload["tag"], "proplet-" + gift.CAMPAIGN_ID)
            self.assertEqual(messages[key]["ttl"], 12)
        rows = h.tables["push_delivery_log"]
        self.assertEqual({r["event_key"] for r in rows}, {KEY})
        self.assertEqual({r["subscription_id"] for r in rows if r["category"] == "content"}, {"both", "guest"})
        for row in rows:
            self.assertEqual(row["id"], messages[row["subscription_id"]]["payload"]["deliveryId"])

    def test_content_is_independent_of_daily_completion_and_respects_pause(self):
        h = self.sender()
        h.tables["results"] = [{"mode": "daily", "daily_date": gift.DAY, "player_id": "p-" + key}
                               for key in ("daily", "both", "content")]
        self.assertEqual(h.invoke()["sent"], 2)
        self.assertEqual({m["subscription"] for m in h.messages}, {"both", "content"})
        for inactive in (3, 14, 45):
            h = self.sender(choices={"both": (True, True)})
            self.read.return_value["p:p-both"].update(first_game=gift.START - 60 * DAY,
                                                       active=gift.START - inactive * DAY,
                                                       last_send=gift.START - 20 * DAY)
            self.assertEqual(h.invoke()["sent"], 0, "a Thursday gift cannot use the Monday exception")

    def test_only_the_six_actual_launch_boards_can_trigger_the_variant(self):
        self.assertTrue(gift.release_ready())
        self.assertFalse(zapletka.published_on(gift.START.date() - DAY)["available"])
        launch = zapletka.published_on(gift.START.date())
        for defect in ("unavailable", "missing", "extra", "duplicate", "future", "wrong-pack",
                       "no-answer", "no-hint", "bad-order", "bad-text"):
            with self.subTest(defect=defect):
                h = self.sender()
                data = deepcopy(launch)
                deck = data["decks"]["master"]
                if defect == "unavailable":
                    data["available"] = False
                elif defect == "missing":
                    deck.pop()
                elif defect == "extra":
                    deck.append(deck[0])
                elif defect == "duplicate":
                    deck[1] = deck[0]
                elif defect == "future":
                    deck[1]["published"] = "2026-12-26"
                elif defect == "wrong-pack":
                    deck[1]["pack"] = "hard"
                elif defect == "no-answer":
                    deck[1].pop("answer")
                elif defect == "no-hint":
                    deck[1]["hints"] = None
                elif defect == "bad-order":
                    deck[1]["order"] = [0, 1, 2, 2]
                elif defect == "bad-text":
                    deck[1]["question"] = "<invalid>"
                with patch.object(zapletka, "published_on", return_value=data):
                    self.assertEqual(h.invoke()["sent"], 0)
                self.assertEqual(h.tables["push_delivery_log"], [])
        h = self.sender()
        with patch.object(zapletka, "published_on", side_effect=ValueError("broken bank")):
            self.assertEqual(h.invoke()["skipped"], "no-verified-edition")
        self.provider.assert_not_called()

    def test_one_slot_across_devices_and_ordinary_daily_even_after_timeout(self):
        for fail in (False, True):
            with self.subTest(fail=fail):
                h = self.sender(choices={"daily": (True, False), "news": (False, True)})
                h.tables["push_subscriptions"][1]["player_id"] = "p-daily"
                self.read.return_value["p:p-daily"]["verified"]["news"] = gift.START - 2 * DAY
                h.fail_provider = fail
                first = h.invoke()
                self.assertEqual(first["failed" if fail else "sent"], 1)
                self.assertEqual(h.tables["push_delivery_log"][0]["subscription_id"], "news")
                h.fail_provider = False
                self.assertEqual(h.invoke()["sent"], 0)
                h.time = gift.END
                self.assertEqual(h.invoke()["sent"], 0)
                self.assertEqual(len(h.tables["push_delivery_log"]), 1)
                self.assertEqual(len(h.messages), 0 if fail else 1)
        early = self.sender(when=gift.START - timedelta(seconds=1), choices={"both": (True, True)})
        self.assertEqual(early.invoke()["sent"], 1)
        early.time = gift.START
        self.assertEqual(early.invoke()["sent"], 0)
        self.assertNotIn("campaignId", early.messages[0]["payload"])

    def test_consent_ownership_and_deadline_rechecked_before_handoff(self):
        for change in ({"content_enabled": False}, {"player_id": "other"}, {"endpoint": "https://push.example/other"}):
            h = self.sender(choices={"both": (True, True)})
            h.after_insert = lambda: h.tables["push_subscriptions"][0].update(change)
            self.assertEqual(h.invoke()["skippedConsent"], 1)
            self.assertEqual(h.tables["push_delivery_log"][0]["status"], "skipped")
        h = self.sender(choices={"both": (True, True)})
        h.after_insert = lambda: setattr(h, "time", gift.END)
        self.assertEqual(h.invoke()["skippedWindow"], 1)
        self.assertEqual(h.tables["push_delivery_log"][0]["status"], "expired")
        h = self.sender()
        self.read.side_effect = HTTPException(503, "synthetic outage")
        with self.assertRaises(HTTPException) as unavailable:
            h.invoke()
        self.assertEqual(unavailable.exception.status_code, 503)
        self.provider.assert_not_called()


if __name__ == "__main__":
    unittest.main()
