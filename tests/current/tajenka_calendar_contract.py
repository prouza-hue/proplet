"""Review the new edition index and the preview selector before hashing legacy HTTP contracts."""


def normalize_tajenka_calendar(contract):
    sync = contract["paths"].pop("/api/tajenka/progress")
    assert set(sync) == {"post"}
    assert [(p["name"], p["in"]) for p in sync["post"]["parameters"]] == [("authorization", "header")]
    body = sync["post"]["requestBody"]
    assert body["required"] and body["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/TajenkaSync"}
    batch = contract["components"]["schemas"].pop("TajenkaSync")
    save = contract["components"]["schemas"].pop("TajenkaSave")
    assert batch["additionalProperties"] is save["additionalProperties"] is False
    assert batch["required"] == list(batch["properties"]) == ["saves"]
    assert batch["properties"]["saves"]["maxItems"] == 7
    assert batch["properties"]["saves"]["items"] == {"$ref": "#/components/schemas/TajenkaSave"}
    assert set(save["required"]) == set(save["properties"]) == {"puzzleId", "attemptId", "progress"}
    assert save["properties"]["progress"] == {"$ref": "#/components/schemas/Progress"}
    assert save["properties"]["puzzleId"]["pattern"] == r"^tajenka-v2-week-[0-9]{2,}$"
    assert save["properties"]["attemptId"]["maxLength"] == 80
    recent = contract["paths"].pop("/api/tajenka/recent")
    assert set(recent) == {"get"} and "requestBody" not in recent["get"]
    assert recent["get"]["parameters"] == [{
        "name": "review", "in": "query", "required": False,
        "schema": {"type": "boolean", "default": False, "title": "Review"},
    }]
    selector = contract["paths"]["/api/tajenka"]["get"]["parameters"][0]
    assert selector["name"] == "week" and selector["required"] is False
    number, optional = selector["schema"]["anyOf"]
    assert number == {"type": "integer", "minimum": 1} and optional == {"type": "null"}
    # A missing edition now gets a 404 in preview instead of a hard-coded limit of 37.
    number["maximum"] = 37
