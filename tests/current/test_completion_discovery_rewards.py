"""Historical result totals use the reward ledger without altering base XP."""
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import server

rows = [{"puzzle_id": "special", "reward_key": f"word_discovery_v1:{i}", "points": 1, "granted_at": ("2026-11-01T02:30:00+00:00" if i < 4 else "2026-11-01T04:00:00+00:00")} for i in range(8)]
rows += [
    {"puzzle_id": "special", "reward_key": "word_discovery_v1:old", "points": 1, "granted_at": "2026-10-31T12:00:00+00:00"},
    {"puzzle_id": "special", "reward_key": "word_discovery_v1:next-day", "points": 1, "granted_at": "2026-11-02T04:00:00+00:00"},
    {"puzzle_id": "special", "reward_key": "other", "points": 500, "granted_at": "2026-11-01T02:30:00+00:00"},
]
rows.append({"puzzle_id": "earlier", "reward_key": "word_discovery_v1:earlier", "points": 1, "granted_at": "2026-10-01T12:00:00+00:00"})
for index, row in enumerate(rows):
    row["id"] = f"{index:04}"

def request(method, table, *, params):
    assert method == "GET" and table == "account_rewards"
    assert params["player_id"] == "eq.player"
    after = params.get("id", "gt.").removeprefix("gt.")
    predicate = params.get("puzzle_id", "")
    if predicate.startswith("in.("):
        assert predicate.endswith(")")
        ids = predicate[4:-1].split(",")
    else:
        ids = [predicate.removeprefix("eq.")] if predicate else None
    return [row for row in rows if row["id"] > after
            and (ids is None or row["puzzle_id"] in ids)][:3]

records = [{"puzzleId": "special", "dailyDate": "2026-11-01", "completedAt": "2026-11-01T02:34:15+00:00", "points": 200}, {"puzzleId": "other", "completedAt": "2026-11-01T02:34:15+00:00", "points": 100}]
with patch.object(server, "db_request", side_effect=request) as reads:
    assert server.completion_discovery_rewards("player", []) == []
    reads.assert_not_called()
    result = server.completion_discovery_rewards("player", records)
    assert result[0]["wordDiscoveryXpAwarded"] == 8
    assert result[0]["points"] == 200
    assert result[1]["wordDiscoveryXpAwarded"] == 0
    assert "wordDiscoveryXpAwarded" not in records[0]
    assert all(call.kwargs["params"]["puzzle_id"] == "in.(special,other)" for call in reads.call_args_list)

    # The second board's reward arrives after multiple short pages. Both
    # boards must match the unrestricted history, even for repeated IDs.
    earlier = {**records[1], "puzzleId": "earlier"}
    batch = [records[0], earlier, {**records[0], "dailyDate": None}]
    reads.reset_mock()
    recent = server.completion_discovery_rewards("player", batch)
    assert [r["wordDiscoveryXpAwarded"] for r in recent] == [8, 1, 5]
    assert all(call.kwargs["params"]["puzzle_id"].startswith("in.(") for call in reads.call_args_list)
    for extra in ([records[1]] * 8, [{"puzzleId": "legacy,board"}], [{}], [{"puzzleId": "a" * 81}]):
        reads.reset_mock()
        full = server.completion_discovery_rewards("player", batch + extra)
        assert full[:len(batch)] == recent
        assert all("puzzle_id" not in call.kwargs["params"] for call in reads.call_args_list)

    reads.reset_mock()
    undated = server.completion_discovery_rewards("player", [{"puzzleId":"special", "completedAt":"2026-11-01T02:34:15+00:00", "points":100}])
    assert undated[0]["wordDiscoveryXpAwarded"] == 5, "undated history retains its completion cutoff across pages"
    assert all(call.kwargs["params"].get("puzzle_id") == "eq.special" for call in reads.call_args_list)

print("completion discovery rewards: PASS")
