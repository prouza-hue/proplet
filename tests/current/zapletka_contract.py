"""Verify exactly the Zápletka calendar and authenticated result contract before historical API hashing."""

PATH = "/api/zapletka"


def normalize_zapletka_routes(routes):
    routes = list(routes)
    added = [r for r in routes if r[0] == PATH or r[0].startswith(PATH + "/")]
    assert sorted(added) == [(PATH, ("GET",), "zapletka"), (PATH + "/result", ("POST",), "complete_zapletka")], added
    return [r for r in routes if r[0] not in {PATH, PATH + "/result"}]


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
