"""Private ballot boundary: identity, preview isolation and constrained answers."""
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.spojky_poll import install

path = "/api/spojky/poll"
account, ticket, guest = (str(uuid4()) for _ in range(3))
calls = []


def authenticate(header):
    if header != "Bearer valid":
        raise HTTPException(401)
    return {"id": account}


def rpc(name, data):
    calls.append((name, data))
    return {"state": "ok", "player_id": account, "note": "private"}


def client(environment):
    app = FastAPI()
    install(app, db_rpc=rpc, auth_player=authenticate, environment=environment,
            enforce_rate_limit=lambda *a, **k: None)
    return TestClient(app)


answers = dict(rating=5, frequency="4", modes="varies", note="Jen tak dál")
submit = dict(ticket=ticket, action="submit", answers=answers)
auth = {"Authorization": "Bearer valid"}
assert client("preview").post(path, headers=auth, json=submit).json() == {"state": "closed"}
live = client("production")
assert live.post(path, json=submit).status_code == 400
assert live.post(path, headers=auth, json=dict(submit, guest=guest)).status_code == 400
assert live.post(path, headers={"Authorization": "Bearer expired"}, json=submit).status_code == 401
assert live.post(path, headers=auth, json=dict(submit, player_id=guest)).status_code == 422
assert live.post(path, headers=auth, json=dict(submit, action="dismiss")).status_code == 400
for change in [dict(rating=True), dict(rating=6), dict(note="a" * 301), dict(frequency="x"), dict(modes="x")]:
    assert live.post(path, headers=auth, json=dict(submit, answers={**answers, **change})).status_code == 422
assert not calls
assert live.post(path, headers=auth, json=submit).json() == {"state": "ok"}
assert calls[-1][1]["p_player"] == account and calls[-1][1]["p_answers"] == answers
assert live.post(path, json=dict(submit, guest=guest)).json() == {"state": "ok"}
assert calls[-1][1]["p_guest"] == guest and calls[-1][1]["p_player"] is None
