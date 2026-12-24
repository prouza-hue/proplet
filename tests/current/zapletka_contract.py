"""Verify exactly the Zápletka calendar and authenticated result contract before historical API hashing."""

PATH = "/api/zapletka"


def normalize_zapletka_routes(routes):
    routes = list(routes)
    added = [r for r in routes if r[0] == PATH or r[0].startswith(PATH + "/")]
    assert sorted(added) == [(PATH, ("GET",), "zapletka"),
                             (PATH + "/poll", ("POST",), "zapletka_poll"),
                             (PATH + "/progress", ("POST",), "sync_zapletka"),
                             (PATH + "/result", ("POST",), "complete_zapletka")], added
    return [r for r in routes if r not in added]


def normalize_zapletka_calendar(contract):
    path = contract["paths"][PATH]
    assert set(path) == {"get"}
    operation = path["get"]
    assert operation["operationId"] == "zapletka_api_zapletka_get"
    assert not operation.get("parameters") and "requestBody" not in operation
    assert "security" not in operation
    assert operation["responses"] == {
        "200": {"description": "Successful Response", "content": {"application/json": {"schema": {}}}},
    }
    del contract["paths"][PATH]
    poll = contract["paths"].pop(PATH + "/poll")
    assert set(poll) == {"post"}
    endpoint = poll["post"]
    assert endpoint["operationId"] == "zapletka_poll_api_zapletka_poll_post"
    assert [(p["name"], p["in"]) for p in endpoint["parameters"]] == [("authorization", "header")]
    assert endpoint["requestBody"]["required"]
    assert endpoint["requestBody"]["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/ZapletkaPollCommand"}
    ballot = contract["components"]["schemas"].pop("ZapletkaBallot")
    command = contract["components"]["schemas"].pop("ZapletkaPollCommand")
    assert command["additionalProperties"] is ballot["additionalProperties"] is False
    assert set(command["required"]) == {"action", "ticket"}
    assert set(command["properties"]) == {"action", "ticket", "guest", "activity", "answers"}
    assert command["properties"]["ticket"]["format"] == "uuid"
    assert command["properties"]["activity"]["enum"] == ["none", "completed"]
    assert command["properties"]["action"]["enum"] == ["claim", "shown", "dismiss", "submit", "adopt"]
    assert set(ballot["required"]) == {"rating", "difficulty", "frequency"}
    assert set(ballot["properties"]) == set(ballot["required"]) | {"note"}
    assert ballot["properties"]["note"]["maxLength"] == 300
    for name in ("rating", "difficulty"):
        assert ballot["properties"][name]["minimum"] == 1 and ballot["properties"][name]["maximum"] == 5
    assert ballot["properties"]["frequency"]["enum"] == ["daily", "alternate", "twice_weekly", "weekly", "never", "any"]
    sync = contract["paths"].pop(PATH + "/progress")
    assert set(sync) == {"post"}
    operation = sync["post"]
    assert operation["operationId"] == "sync_zapletka_api_zapletka_progress_post"
    assert [(p["name"], p["in"]) for p in operation["parameters"]] == [("authorization", "header")]
    body = operation["requestBody"]
    assert body["required"] and body["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/ZapletkaSync"}
    models = contract["components"]["schemas"]
    batch, state, win = (models.pop(n) for n in ("ZapletkaSync", "ZapletkaSave", "ZapletkaWinAt"))
    assert all(m["additionalProperties"] is False for m in [batch, state, win])
    assert batch["required"] == list(batch["properties"]) == ["rounds"]
    assert batch["properties"]["rounds"]["maxItems"] == 32
    assert batch["properties"]["rounds"]["items"] == {"$ref": "#/components/schemas/ZapletkaSave"}
    assert set(state["required"]) == {"boardId", "revision", "finds", "h", "blocked", "blockedRows", "guesses", "pad", "groups"}
    assert set(state["properties"]) == set(state["required"]) | {"solution", "winAt"}
    assert state["properties"]["finds"]["maxItems"] == 4
    assert set(win["required"]) == set(win["properties"]) == {"early", "found", "assisted"}
    claim = contract["paths"].pop(PATH + "/result")
    assert set(claim) == {"post"}
    post = claim["post"]
    assert post["operationId"] == "complete_zapletka_api_zapletka_result_post"
    assert [(p["name"], p["in"]) for p in post["parameters"]] == [("authorization", "header")]
    assert post["requestBody"]["required"] is True
    assert post["requestBody"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/ZapletkaResult"
    model = contract["components"]["schemas"].pop("ZapletkaResult")
    assert set(model["required"]) == set(model["properties"]) == {"boardId", "finds", "solution"}
    assert model["additionalProperties"] is False
    finds = model["properties"]["finds"]
    assert finds["minItems"] == 1 and finds["maxItems"] == 4
    assert finds["items"]["minItems"] == finds["items"]["maxItems"] == 3
