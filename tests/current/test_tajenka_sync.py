"""Only released, validated partial discoveries belong to an authenticated account."""
from datetime import date
from hashlib import sha256
from unittest.mock import patch
from fastapi.testclient import TestClient

import server


client = TestClient(server.app)
path = "/api/tajenka/progress"
headers = {"Authorization": "Bearer phone"}
player = "00000000-0000-4000-8000-000000000091"
calls = []
board = server.tajenka_puzzle_for_week(18)  # index 0 is an old three-letter word
answer = board["answers"][1]
save = {"puzzleId": board["id"], "attemptId": "phone-save",
        "progress": {"found": [{"answerIndex": 0, "path": answer["path"], "word": "forged"}],
                     "elapsedMs": 6000, "hints": 1}}
future = server.tajenka_puzzle_for_week(50)["id"]


def rpc(name, args):
    if name == "proplet_auth_player_v1":
        assert args == {"p_token_hash": sha256(b"phone").hexdigest()}
        return {"player": {"id": player}, "expired": False}
    assert name == "proplet_tajenka_progress_v1"
    assert args["p_player"] == player
    assert future not in args["p_editions"]
    calls.append(args)
    if not args["p_saves"]:
        return {"inProgress": [], "completed": []}
    stored, = args["p_saves"]
    assert stored["puzzle_id"] == board["id"] and board["id"] in args["p_editions"]
    word, = stored["progress"]["found"]
    assert word["answerIndex"] == 1 and word["word"] == answer["word"]
    return {"inProgress": [{**stored, "verified": False, "elapsed_ms": 7000,
                             "actor_key": "must stay private", "owner_id": "private"}], "completed": []}


with (
    patch.object(server, "enforce_rate_limit"),
    patch.object(server, "TAJENKA_RELEASE_ENABLED", True),
    patch.object(server, "current_prague_date", return_value=date(2026, 12, 24)),
    patch.object(server, "_fair_play_policy", return_value={"enabled": True}),
    patch.object(server, "db_rpc", side_effect=rpc),
):
    assert client.post(path, json={"saves": []}).status_code == 401
    with patch.object(server, "VERCEL_ENV", "preview"), patch.object(server, "LIVE_PLAYER_PREVIEW", False):
        assert client.post(path, json={"saves": [save]}, headers=headers).status_code == 409
    with patch.object(server, "TAJENKA_RELEASE_ENABLED", False):
        assert client.post(path, json={"saves": []}, headers=headers).status_code == 503
    for payload, code in (
        ({"player_id": player, "saves": []}, 422),
        ({"saves": [save] * 8}, 422),
        ({"saves": [{**save, "puzzleId": future}]}, 400),
        ({"saves": [{**save, "progress": {"found": [{"answerIndex": 0, "path": [42]}]}}]}, 400),
        ({"saves": [{**save, "progress": {"found": [
            {"answerIndex": i, "path": a["path"]} for i, a in enumerate(board["answers"][1:])
        ]}}]}, 400),
    ):
        assert client.post(path, json=payload, headers=headers).status_code == code
    assert not calls, "a rejected upload must not reach the progress RPC"
    assert client.post(path, json={"saves": []}, headers=headers).json() == {"inProgress": [], "completed": []}
    assert not calls[0]["p_saves"] and len(calls[0]["p_editions"]) == 7
    response = client.post(path, json={"saves": [save]}, headers=headers)
    assert response.status_code == 200 and "no-store" in response.headers["cache-control"]
    row, = response.json()["inProgress"]
    assert row["puzzleId"] == board["id"] and row["attemptId"] == "phone-save"
    assert row["found"] == [{"answerIndex": 0, "word": answer["word"], "path": answer["path"], "colorIndex": 0}]
    assert row["hints"] == 1 and row["moves"] >= 1 and row["elapsedMs"] == 7000
    assert row["timingUnverified"] and "private" not in response.text and "points" not in row

print("PASS Tajenka authenticated recovery, release calendar, canonical paths and original/playable indices")
