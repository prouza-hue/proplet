"""Exercise the dated edition route, Prague midnight, launch weekend and finite content bank."""

import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient

import server
from backend import spojky
from backend.daily_specials import DailySpecials
from tools.build_vercel import SPOJKY_REVIEW_FILES, prepare_spojky_output


bank = json.loads(spojky.BANK.read_text(encoding="utf-8"))
boards = bank["boards"]
launch = date(2026, 11, 27)
first_monday = date(2026, 11, 30)
assert bank["launchDate"] == launch.isoformat()
by_date = {date.fromisoformat(board["start"]): board for board in boards}
assert list(by_date) == sorted(by_date) and len(by_date) == len(boards)
# Preserve all originally announced Mondays, including published IDs used for saved progress and XP.
for i in range(8):
    assert by_date[first_monday + timedelta(weeks=i)]["id"] == f"spojky-cross-{i + 1:02d}-v1"

cutover = date(2026, 12, 14)
extra = DailySpecials.load(spojky.BANK.with_name("daily_specials_private.json"))

client = TestClient(server.app)


def get(iso, query=""):
    with patch.object(server, "current_prague_date", return_value=date.fromisoformat(iso)):
        response = client.get("/api/spojky" + query)
    assert "no-store" in response.headers["cache-control"]
    assert response.status_code == 200, (response.status_code, response.text)
    return response.json()


with patch.object(server, "VERCEL_ENV", "production"):
    before = get("2026-11-26")
    assert before == {"available": False, "date": "2026-11-26", "week": None, "start": None,
                      "end": None, "nextStart": launch.isoformat(), "board": None}

    # Real UTC instants on each side of Prague midnight. Monday inside the launch window keeps the same ID.
    for instant, week in (("2026-11-26T22:59:59+00:00", None), ("2026-11-26T23:00:00+00:00", 1),
                          ("2026-11-29T23:00:00+00:00", 1), ("2026-12-06T22:59:59+00:00", 1),
                          ("2026-12-06T23:00:00+00:00", 2), ("2026-12-14T22:59:59+00:00", 3),
                          ("2026-12-14T23:00:00+00:00", 4)):
        with patch.object(server, "datetime", wraps=datetime) as clock:
            clock.now.side_effect = lambda tz: datetime.fromisoformat(instant).astimezone(tz)
            assert client.get("/api/spojky").json()["week"] == week

    # Released windows stay continuous in Prague, independent of DST or successive non-Extra days.
    # Weekday assertions are independent of the production calendar helper.
    starts = list(by_date)
    last = starts[-1]
    after_bank = last + timedelta(days=1)
    while after_bank.isoweekday() in (3, 5, 7):
        after_bank += timedelta(days=1)
    expected = [first_monday, first_monday + timedelta(weeks=1)] + [
        day for offset in range((last - cutover).days + 1)
        if (day := cutover + timedelta(days=offset)).isoweekday() in (1, 2, 4, 6)
    ]
    assert starts == expected
    assert all(extra.binding(start.isoformat(), today=start) is None for start in starts if cutover <= start <= extra.active_until)
    for i, board in enumerate(boards):
        start = starts[i] if i else launch
        next_slot = starts[i + 1] if i + 1 < len(boards) else after_bank
        end = next_slot - timedelta(days=1)
        following = next_slot.isoformat() if i + 1 < len(boards) else None
        for day in {start, end}:
            assert spojky.edition_for(day) == {"available": True, "date": day.isoformat(), "week": i + 1,
                                               "start": start.isoformat(), "end": end.isoformat(),
                                               "nextStart": following, "board": board}
    for iso, expected_start in (("2026-12-13", "2026-12-07"), ("2026-12-14", "2026-12-14"),
                                ("2026-12-16", "2026-12-15"), ("2026-12-18", "2026-12-17"),
                                ("2026-12-20", "2026-12-19")):
        assert get(iso)["start"] == expected_start
    exhausted = get(after_bank.isoformat())
    assert not exhausted["available"] and exhausted["board"] is None and exhausted["nextStart"] is None

    for selector in ("2027-01-18", "editions", ""):
        response = client.get("/api/spojky", params={"review": selector})
        assert response.status_code == 404 and "no-store" in response.headers["cache-control"]
    # Unknown query parameters must never select a different board.
    assert get("2026-12-06", "?week=8&datum=2027-01-18")["board"] == boards[0]
    for private_path in ("/data/spojky_weeks.json", "/content/spojky/crossings.json"):
        assert client.get(private_path).status_code == 404

with (patch.object(server, "VERCEL_ENV", "preview"), patch.object(server, "LIVE_PLAYER_PREVIEW", False),
      patch.object(server, "VERCEL_GIT_COMMIT_REF", server.backend_config.SPOJKY_REVIEW_BRANCH)):
    assert get("2026-11-26", "?review=2027-01-18")["board"]["id"] == "spojky-cross-08-v1"
    dates = get("2026-11-26", "?review=editions")["editions"]
    assert dates[0] == {"week": 1, "start": "2026-11-27", "end": "2026-12-06"}
    assert len(dates) == len(boards) and all(set(entry) == {"week", "start", "end"} for entry in dates)
    assert client.get("/api/spojky?review=2026-02-30").status_code == 400
    with patch.object(server, "VERCEL_GIT_COMMIT_REF", "preview/spojky-davka-20270125"):
        assert get("2027-01-18", "?review=editions")["editions"] == dates
    for branch in ("another-preview", "preview/spojky-davka-20270125-extra", "preview/spojky-davka-2027125"):
        with patch.object(server, "VERCEL_GIT_COMMIT_REF", branch):
            assert client.get("/api/spojky?review=editions").status_code == 404
    with patch.object(server, "LIVE_PLAYER_PREVIEW", True):
        assert client.get("/api/spojky?review=2027-01-18").status_code == 404

for branch in (server.backend_config.SPOJKY_REVIEW_BRANCH, "preview/spojky-davka-20270125"):
    with patch.dict(os.environ, {"VERCEL_ENV": "preview", "VERCEL_GIT_COMMIT_REF": branch,
                                 "SUPABASE_URL": "https://production.example", "SUPABASE_SECRET_KEY": "fixture",
                                 "VAPID_PRIVATE_KEY": "fixture", "CRON_SECRET": "fixture"}, clear=True):
        settings = server.backend_config.load_settings()
        assert not any((settings.live_player_preview, settings.supabase_url, settings.supabase_secret_key,
                        settings.vapid_private_key, settings.cron_secret))

# A previous edition can sync offline progress; a future or incomplete one cannot mint XP.
with (patch.object(server, "auth_player", return_value={"id": "player-a"}),
      patch.object(server, "enforce_rate_limit"),
      patch.object(server, "current_prague_date", return_value=date(2026, 12, 7)),
      patch.object(server, "VERCEL_ENV", "production"),
      patch.object(server, "db_request", side_effect=[[{"id": "grant"}], []]) as insert):
    def finish(board, paths):
        return client.post("/api/spojky/result", json={"boardId": board["id"], "paths": paths})

    paths = [a["path"] for a in boards[0]["answers"]]
    with patch.object(server, "db_rpc") as sync:
        def progress(**kwargs):
            return client.post("/api/spojky/progress", json={"boardId": boards[0]["id"], **kwargs})

        assert progress(paths=[paths[0][:-1], [], []]).status_code == 422
        assert progress(hints=[0, 4, 0]).status_code == 422
        assert progress(boardId=boards[2]["id"]).status_code == 404
        sync.assert_not_called()
        sync.return_value = {"started": False, "paths": [[], [], []], "hints": [0, 0, 0], "rewardSynced": True}
        restored = progress().json()
        assert restored["started"] and restored["rewardSynced"] and restored["paths"] == paths
        assert sync.call_args.args[1]["p_player"] == "player-a"
        assert sync.call_args.args[1]["p_started"] is False
        partial = [[], paths[1], []]
        sync.return_value = {"started": True, "paths": partial, "hints": [1, 0, 0], "rewardSynced": False}
        assert progress(paths=partial, hints=[1, 0, 0]).json()["paths"] == partial
        assert sync.call_args.args[1]["p_paths"] == partial

    assert finish(boards[0], [paths[0], paths[1], paths[2][:-1]]).status_code == 422
    assert finish(boards[2], [a["path"] for a in boards[2]["answers"]]).status_code == 404
    insert.assert_not_called()
    assert finish(boards[0], paths).json() == {"newlyGranted": True, "points": 200}
    assert finish(boards[0], paths).json() == {"newlyGranted": False, "points": 200}
    for args, kwargs in insert.call_args_list:
        assert args == ("POST", "account_rewards")
        assert kwargs["params"]["on_conflict"] == "player_id,reward_key"
        assert "resolution=ignore-duplicates" in kwargs["prefer"]
        assert kwargs["body"]["reward_key"] == "spojky_v1:" + boards[0]["id"]
        assert kwargs["body"]["player_id"] == "player-a" and kwargs["body"]["points"] == 200

with TemporaryDirectory() as tmp:
    public = Path(tmp) / "public"
    files = public / "design/spojky"
    copytree(server.ROOT / "public/design/spojky", files)
    original = {p.name: p.read_bytes() for p in files.iterdir() if p.is_file()}
    prepare_spojky_output(public, "preview")
    assert all((files / name).read_bytes() == data for name, data in original.items())
    prepare_spojky_output(public, "production")
    for name, data in original.items():
        packaged = (files / name).read_bytes()
        if name not in SPOJKY_REVIEW_FILES:
            assert packaged == data, name
        elif name.endswith(".html"):
            assert b'/?open=spojky' in packaged and b'<script' not in packaged, name
        else:
            assert packaged == b"", name

print("PASS: Spojky Prague launch, four weekly release days, finite bank, isolated editorial review and production privacy")
