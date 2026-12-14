"""Check the reviewed Spojky additions before comparing the legacy API surface."""


def normalize_spojky_calendar(contract):
    route = contract["paths"].pop("/api/spojky")
    assert set(route) == {"get"} and "requestBody" not in route["get"]
    assert route["get"]["parameters"] == [{
        "name": "review", "in": "query", "required": False,
        "schema": {"anyOf": [{"type": "string"}, {"type": "null"}], "title": "Review"},
    }]

    result = contract["paths"].pop("/api/spojky/result")
    assert set(result) == {"post"}
    claim = result["post"]
    assert [(p["name"], p["in"]) for p in claim["parameters"]] == [("authorization", "header")]
    assert claim["requestBody"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/SpojkyResult"
    model = contract["components"]["schemas"].pop("SpojkyResult")
    assert set(model["required"]) == {"boardId", "paths"} == set(model["properties"])

    progress = contract["paths"].pop("/api/spojky/progress")
    assert set(progress) == {"post"}
    sync = progress["post"]
    assert sync["parameters"] == claim["parameters"]
    assert sync["requestBody"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/SpojkyProgress"
    model = contract["components"]["schemas"].pop("SpojkyProgress")
    assert set(model["required"]) == {"boardId"}
    assert set(model["properties"]) == {"boardId", "paths", "hints", "started"}

    attempt = contract["paths"].pop("/api/spojky/attempt")
    assert set(attempt) == {"post"}
    assert attempt["post"]["parameters"] == claim["parameters"]
    assert attempt["post"]["requestBody"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/ClockCommand"
    command = contract["components"]["schemas"].pop("ClockCommand")
    assert set(command["required"]) == {"boardId", "action", "ownerId", "sequence"}
    assert set(command["properties"]) == set(command["required"]) | {"hintsUsed", "moves", "paths"}
    assert command["properties"]["action"]["enum"] == ["open", "resume", "pause", "pulse", "finish"]

    rankings = contract["paths"].pop("/api/rankings/spojky")
    assert set(rankings) == {"get"} and "requestBody" not in rankings["get"]
    assert [(p["name"], p["in"], p["required"]) for p in rankings["get"]["parameters"]] == [
        ("boardId", "query", True), ("offset", "query", False), ("authorization", "header", False),
    ]


    poll = contract["paths"].pop("/api/spojky/poll")
    assert set(poll) == {"post"}
    assert poll["post"]["parameters"] == claim["parameters"]
    assert poll["post"]["requestBody"]["content"]["application/json"]["schema"]["$ref"] == "#/components/schemas/SpojkyPollCommand"
    command = contract["components"]["schemas"].pop("SpojkyPollCommand")
    assert set(command["required"]) == {"action", "ticket"}
    assert set(command["properties"]) == {"action", "guest", "ticket", "activity", "answers"}
    assert command["properties"]["action"]["enum"] == ["claim", "shown", "dismiss", "submit", "adopt"]
    ballot = contract["components"]["schemas"].pop("SpojkyBallot")
    assert set(ballot["properties"]) == {"rating", "frequency", "modes", "note"}
    assert set(ballot["required"]) == {"rating", "frequency", "modes"}
    assert ballot["properties"]["note"]["maxLength"] == 300
    assert command["additionalProperties"] is ballot["additionalProperties"] is False
