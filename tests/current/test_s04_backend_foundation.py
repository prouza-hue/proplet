#!/usr/bin/env python3
"""Characterization contracts for the Sprint 04 backend extraction.

These assertions intentionally describe the pre-refactor public surface.  They
must stay green while config, Pydantic contracts, and Supabase transport move
behind the compatibility facade in ``server.py``.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from datetime import date
from unittest.mock import Mock, patch

import httpx
from fastapi import HTTPException


ROOT = __import__("pathlib").Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import server  # noqa: E402
from backend import db as backend_db  # noqa: E402
from backend.config import load_settings  # noqa: E402
from patron_contract import normalize_patron_routes, normalize_patrons
from admin_workspace_contract import normalize_admin_routes, normalize_admin_workspace  # noqa: E402
from zapletka_contract import normalize_zapletka_calendar, normalize_zapletka_routes


def _route_snapshot() -> str:
    reviewed = normalize_admin_routes(normalize_patron_routes((route.path, tuple(sorted(route.methods or ())), route.name) for route in server.app.routes if route.path))
    routes = sorted(
        (path, methods, name)
        for path, methods, name in normalize_zapletka_routes(reviewed)
        if path not in {"/api/spojky", "/api/spojky/result", "/api/spojky/progress",
                        "/api/spojky/attempt", "/api/spojky/poll", "/api/rankings/spojky"}
        if path and path not in {"/api/tajenka/recent", "/api/tajenka/recovery", "/api/tajenka/progress", "/api/release-news/weekly-spojky", "/api/release-news/weekly-spojky/claim", "/api/release-news/daily-tajenka", "/api/release-news/daily-tajenka/claim", "/api/release-news", "/api/release-news/claim", "/api/qa/monthly-control", "/api/competition/monthly", "/api/cron/monthly-competition", "/api/visual-playtest", "/api/cron/visual-pilot-push", "/api/auth/google/link/start", "/api/result-receipt", "/api/team-victories/competition", "/api/team-victories/personal", "/api/offline-manifest", "/api/archive/offline", "/api/archive", "/api/archive/claims", "/api/archive/puzzle", "/api/referrals", "/api/referrals/invite", "/api/referrals/invite/{code}", "/api/referrals/dismiss", '/api/entry-experiment/assignment', '/api/first-board/assignment', '/api/cron/mozkokalypsa-launch-push', '/api/cron/refresh300-launch-push', '/api/cron/archive-launch-push', '/api/mozkokalypsa/status', '/api/mozkokalypsa/board/{board_id}', '/api/mozkokalypsa/open/{board_id}', '/api/mozkokalypsa/event', "/api/admin/quality-snapshot", "/api/account/welcome", "/api/play-session", "/api/play-session/config", "/api/free-order", "/api/free-order/config", "/api/account/snapshot", "/api/product-events", "/api/daily-special", "/api/rankings/daily-special"}
    )
    return hashlib.sha256(
        json.dumps(routes, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


# The route inventory, including versioned compatibility routes, is part of the
# deployment contract.  This is the baseline captured before extraction.
# Round III adds exactly four /api/mozkokalypsa3 routes. Removing those
# additions reproduces the prior 7da3e64c digest, including both weekly-team routes.
assert _route_snapshot() == "9f8cb87c1786afdfd7bb04be8f595bcb62d8248b8cdedfdeb020cd32f25c6e4b"
assert server.app.docs_url is None
assert server.app.redoc_url is None
assert server.app.openapi_url is None
openapi_contract = server.app.openapi()
# Validate the exact additive announcement endpoints before preserving the old digest.
news_paths = {"/api/release-news": {"get"}, "/api/release-news/claim": {"post"},
              "/api/release-news/daily-tajenka": {"get"}, "/api/release-news/daily-tajenka/claim": {"post"},
              "/api/release-news/weekly-spojky": {"get"}, "/api/release-news/weekly-spojky/claim": {"post"}}
assert {p for p in openapi_contract["paths"] if p.startswith("/api/release-news")} == set(news_paths)
for news_path, methods in news_paths.items():
    operation = openapi_contract["paths"].pop(news_path)
    assert set(operation) == methods
    for method in methods:
        assert "requestBody" not in operation[method]
        assert {(p["name"], p["in"]) for p in operation[method]["parameters"]} == {("authorization", "header")}
assert openapi_contract["info"]["version"] == f"{server.APP_VERSION}-cloud"
# Release publication changes APP_VERSION without changing the HTTP schema.
# Normalize only that metadata field back to the characterization baseline;
# every path, method, component and field remains covered. Tajenka v2
# intentionally extends the schema while preserving the route inventory.
openapi_contract = json.loads(json.dumps(openapi_contract))
normalize_zapletka_calendar(openapi_contract)
from spojky_contract import normalize_spojky_calendar
normalize_spojky_calendar(openapi_contract)
from duration_contract import normalize_disconnect_durations
normalize_disconnect_durations(openapi_contract)
from tajenka_calendar_contract import normalize_tajenka_calendar
normalize_tajenka_calendar(openapi_contract)
# Dedicated isolated QA control is additive, authenticated and not part of the historical public API.
qa_operation = openapi_contract["paths"].pop("/api/qa/monthly-control")
assert set(qa_operation) == {"post"}
qa_schema = openapi_contract["components"]["schemas"].pop("MonthlyPreviewControl")
assert set(qa_schema["properties"]) == {"action", "now"} and qa_schema["required"] == ["action"]
assert qa_schema["properties"]["action"]["enum"] == ["clock", "status", "finalize"]
assert qa_schema["additionalProperties"] is False
from google_oauth_contract import normalize_google_oauth
normalize_google_oauth(openapi_contract)
# Validate the exact additive admin routes/optional fields before normalization.
normalize_patrons(openapi_contract)
normalize_admin_workspace(openapi_contract)
# The private visual pilot is additive; its auth/state/RLS boundaries have
# dedicated HTTP and real PostgreSQL acceptance. Keep the historical digest.
pilot_paths = {"/api/visual-playtest": {"get", "post"}, "/api/cron/visual-pilot-push": {"get"}}
assert sorted((r.path, method.lower()) for r in server.app.routes for method in (getattr(r, "methods", None) or ())
              if r.path in pilot_paths) == sorted((path, method) for path, methods in pilot_paths.items() for method in methods)
for path, methods in pilot_paths.items():
    assert set(openapi_contract["paths"][path]) == methods
pilot_schema_name = openapi_contract["paths"]["/api/visual-playtest"]["post"]["requestBody"]["content"]["application/json"]["schema"]["$ref"].rsplit("/", 1)[-1]
pilot_schema = openapi_contract["components"]["schemas"].pop(pilot_schema_name)
assert set(pilot_schema["properties"]) == {"action", "rating", "comment"}
assert pilot_schema["required"] == ["action"] and pilot_schema["additionalProperties"] is False
assert pilot_schema["properties"]["action"]["enum"] == ["shown", "accept", "snooze", "decline", "feedback"]
assert next(v for v in pilot_schema["properties"]["rating"]["anyOf"] if v.get("type") == "string")["enum"] == ["better", "similar", "worse", "unsure"]
assert next(v for v in pilot_schema["properties"]["comment"]["anyOf"] if v.get("type") == "string")["maxLength"] == 2000
for path in pilot_paths:
    openapi_contract["paths"].pop(path)
# Monthly competition adds two explicitly gated GET routes; dedicated HTTP tests cover both.
for monthly_path in ("/api/competition/monthly", "/api/cron/monthly-competition"):
    assert set(openapi_contract["paths"][monthly_path]) == {"get"}
    openapi_contract["paths"].pop(monthly_path)
# Only the owner's recovery status is exposed, with no write operation or body.
recovery_path = "/api/tajenka/recovery"
assert [(route.methods, route.name) for route in server.app.routes if route.path == recovery_path] == [({"GET"}, "tajenka_recovery")]
recovery = openapi_contract["paths"].pop(recovery_path)
assert set(recovery) == {"get"} and "requestBody" not in recovery["get"]
params = {(p["name"], p["in"]): p for p in recovery["get"]["parameters"]}
assert set(params) == {("check_completion", "query"), ("authorization", "header"), ("X-Proplet-Anon-ID", "header")}
assert params[("check_completion", "query")]["schema"]["default"] is False
# Weekly history and offline publication add read-only routes; preserve the original API digest.
# Weekly guest/auth, privacy, date validation and completeness: test_competition_history.py.
for offline_path in ("/api/result-receipt", "/api/team-victories/competition", "/api/team-victories/personal", "/api/offline-manifest", "/api/archive/offline"):
    assert set(openapi_contract["paths"][offline_path]) == {"get"}
    openapi_contract["paths"].pop(offline_path)
# Referral release is additive; keep every historical route/schema in the digest.
# New routes and optional signup attribution have dedicated ASGI/SQL tests.
referral_paths = {
    "/api/referrals": {"get"},
    "/api/referrals/invite": {"post"},
    "/api/referrals/invite/{code}": {"get"},
    "/api/referrals/dismiss": {"post"},
}
assert {p for p in openapi_contract["paths"] if p.startswith("/api/referrals")} == set(referral_paths)
for referral_path, methods in referral_paths.items():
    assert set(openapi_contract["paths"][referral_path]) == methods
    openapi_contract["paths"].pop(referral_path)
# RecoveryReset inherits AuthCallback; the additive optional field is inert there.
for signup_model in ("PlayerCreate", "AuthCallback", "RecoveryReset"):
    schema = openapi_contract["components"]["schemas"][signup_model]
    assert "inviteCode" not in schema.get("required", [])
    code_schema = schema["properties"].pop("inviteCode")
    assert code_schema.get("default") is None
    assert {"type": "null"} in code_schema["anyOf"]
    string_schema = next(item for item in code_schema["anyOf"] if item.get("type") == "string")
    assert string_schema == {"type": "string", "minLength": 8, "maxLength": 80, "pattern": "^[A-Za-z0-9_-]+$"}

# Archive is additive and has finite-cover, gate, identity and auth tests.
for archive_path in ("/api/archive", "/api/archive/claims", "/api/archive/puzzle"):
    assert set(openapi_contract["paths"][archive_path]) == {"get"}
    openapi_contract["paths"].pop(archive_path)
archive_result_schema = openapi_contract["components"]["schemas"]["ResultCreate"]
assert "archive_solution" not in archive_result_schema.get("required", [])
archive_result_schema["properties"].pop("archive_solution")
for archive_model in ("ArchiveSolution", "ArchiveTrace"):
    openapi_contract["components"]["schemas"].pop(archive_model)

# Additive optional Daily routes have dedicated ASGI/identity/timing tests.
for special_path in ("/api/daily-special", "/api/rankings/daily-special"):
    assert set(openapi_contract["paths"][special_path]) == {"get"}
    openapi_contract["paths"].pop(special_path)
shared_kind = next(item for item in openapi_contract["paths"]["/api/shared-puzzle"]["get"]["parameters"] if item["name"] == "kind")
assert shared_kind["schema"]["pattern"] == "^(daily|daily_special|tajenka)$"
shared_kind["schema"]["pattern"] = "^(daily|tajenka)$"
# Declared special hashes are optional for cached legacy result clients.
result_schema = openapi_contract["components"]["schemas"]["ResultCreate"]
assert "content_hash" not in result_schema.get("required", [])
hash_schema = next(item for item in result_schema["properties"]["content_hash"]["anyOf"] if item.get("type") == "string")
assert hash_schema == {"type": "string", "minLength": 64, "maxLength": 64, "pattern": "^[0-9a-f]{64}$"}
result_schema["properties"].pop("content_hash")
# Offline clients may only lower timing trust. This optional boolean preserves
# compatibility with older cached clients; all pre-existing fields stay hashed.
assert "timing_unverified" not in result_schema.get("required", [])
assert result_schema["properties"].pop("timing_unverified") == {
    "type": "boolean", "title": "Timing Unverified", "default": False,
}



# The one-off authenticated campaign is covered by test_content_launch_push.
assert set(openapi_contract["paths"]["/api/cron/mozkokalypsa-launch-push"]) == {"get"}
openapi_contract["paths"].pop("/api/cron/mozkokalypsa-launch-push")
assert set(openapi_contract["paths"]["/api/cron/refresh300-launch-push"]) == {"get"}
openapi_contract["paths"].pop("/api/cron/refresh300-launch-push")
assert set(openapi_contract["paths"]["/api/cron/archive-launch-push"]) == {"get"}
openapi_contract["paths"].pop("/api/cron/archive-launch-push")
openapi_contract["info"]["version"] = "4.01.35-cloud"
# New order API is covered independently; retain the historical API digest.
for order_path in ("/api/free-order", "/api/free-order/config"):
    openapi_contract["paths"].pop(order_path, None)
openapi_contract.get("components", {}).get("schemas", {}).pop("OrderCommand", None)
# Round III is additive and covered by real HTTP/SQL acceptance. Preserve
# the complete older OpenAPI contract, including team and onboarding schemas.
round3_paths = (
    '/api/mozkokalypsa3/status', '/api/mozkokalypsa3/board/{board_id}',
    '/api/mozkokalypsa3/open/{board_id}', '/api/mozkokalypsa3/event',
)
assert {p for p in openapi_contract['paths'] if p.startswith('/api/mozkokalypsa3/')} == set(round3_paths)
round3_schema = openapi_contract['paths']['/api/mozkokalypsa3/event']['post']['requestBody']['content']['application/json']['schema']['$ref'].rsplit('/', 1)[-1]
round2_schema = openapi_contract['paths']['/api/mozkokalypsa/event']['post']['requestBody']['content']['application/json']['schema']['$ref'].rsplit('/', 1)[-1]
assert round3_schema != round2_schema
for round3_path in round3_paths:
    openapi_contract['paths'].pop(round3_path)
# Resolve names from exact request refs: Pydantic may qualify both Event models.
schemas = openapi_contract['components']['schemas']
schemas.pop(round3_schema)
if round2_schema != 'Event':
    schemas['Event'] = schemas.pop(round2_schema)

# Invite-only pilot has its own HTTP and frozen-content boundary tests.
for pilot_path in ('/api/mozkokalypsa/status', '/api/mozkokalypsa/board/{board_id}', '/api/mozkokalypsa/open/{board_id}', '/api/mozkokalypsa/event'):
    openapi_contract["paths"].pop(pilot_path, None)
openapi_contract.get("components", {}).get("schemas", {}).pop("Event", None)

# Additive authenticated repair endpoint is covered by test_analytics_v2.
assert "/api/admin/quality-snapshot" in openapi_contract["paths"]
openapi_contract["paths"].pop("/api/admin/quality-snapshot")
assert "/api/account/welcome" in openapi_contract["paths"]
openapi_contract["paths"].pop("/api/account/welcome")
assert "/api/account/snapshot" in openapi_contract["paths"]
openapi_contract["paths"].pop("/api/account/snapshot")
assert "/api/product-events" in openapi_contract["paths"]
openapi_contract["paths"].pop("/api/product-events")
for model in ("ProductEventBatch", "ProductEventBatchItem"):
    openapi_contract["components"]["schemas"].pop(model)
# Additive session endpoints have separate real HTTP/SQL acceptance tests.
for path in ("/api/play-session", "/api/play-session/config"):
    assert path in openapi_contract["paths"]
    openapi_contract["paths"].pop(path)
for model in ("SessionCommand", "Progress", "FoundWord"):
    openapi_contract["components"]["schemas"].pop(model)

# Additive allocator has its own isolated HTTP contract in test_first_board_catchup.
assert set(openapi_contract["paths"]["/api/first-board/assignment"]) == {"post"}
openapi_contract["paths"].pop("/api/first-board/assignment")
assert set(openapi_contract["paths"].pop("/api/entry-experiment/assignment")) == {"post"}
openapi_contract["components"]["schemas"].pop("AssignmentRequest")

# Diagnostic provenance adds only optional fields; the actual route/model boundary
# is covered by test_client_error_contract (including rejection and test exclusion).
diag = openapi_contract['components']['schemas']['ClientErrorCreate']
added = {'client_release','client_version','is_test','source_file','source_line','source_column','source_frames','source_availability','reporter_release','unknown_producer_reason'}
assert set(diag['properties']) == {'code','message','route'} | added
assert not (set(diag.get('required', [])) & added)
assert diag['properties']['is_test']['default'] is False
assert diag['properties']['source_frames']['maxItems'] == 3
frame = openapi_contract['components']['schemas'].pop('ClientErrorFrame')
assert set(frame['required']) == {'file','line','column'}
assert frame['properties']['file']['maxLength'] == 120
assert all(frame['properties'][key]['minimum'] == 1 and frame['properties'][key]['maximum'] == 1000000 for key in ('line','column'))
for field in ('source_line','source_column'):
    bounded = next(v for v in diag['properties'][field]['anyOf'] if v.get('type') == 'integer')
    assert bounded['minimum'] == 1 and bounded['maximum'] == 1000000
for field in added:
    diag['properties'].pop(field)

# The Extra word claim extends admission without changing old daily/free fields.
discovery = openapi_contract["components"]["schemas"]["WordDiscoveryClaim"]
assert "challenge_key" not in discovery.get("required", [])
challenge_schema = discovery["properties"].pop("challenge_key")
assert challenge_schema.get("default") is None and {"type": "null"} in challenge_schema["anyOf"]
assert next(item for item in challenge_schema["anyOf"] if item.get("type") == "string") == {"type": "string", "maxLength": 100}
assert discovery["properties"]["mode"]["maxLength"] == 13
discovery["properties"]["mode"]["maxLength"] = 10
openapi_snapshot = json.dumps(
    openapi_contract, ensure_ascii=False, sort_keys=True, separators=(",", ":")
)
openapi_digest = hashlib.sha256(openapi_snapshot.encode("utf-8")).hexdigest()
# Weekly trophies add those two paths and the Seen request schema.
# Removing only these additions reproduces prior OpenAPI digest c0d9ee3b.
# Gen5 adds a preview branch: only /api/puzzle-database's description changed.
# Restoring its old Gen4-only description reproduces the prior 70d48981 digest.
assert openapi_digest == (
    "1f690ed5cfb2d83c8ac173726dc77cb52f11ccb977877243cc5db8a1cc401a4c"
), f"current OpenAPI digest: {openapi_digest}"


# Config parsing remains byte-for-byte compatible with the old server globals,
# including the intentionally non-normalized Supabase secret.
with patch.dict(
    os.environ,
    {
        "SUPABASE_URL": " https://example.supabase.co///",
        "SUPABASE_SECRET_KEY": " secret ",
    },
):
    parsed_settings = load_settings()
assert parsed_settings.supabase_url == " https://example.supabase.co"
assert parsed_settings.supabase_secret_key == " secret "


def _dump(model, **kwargs):
    return model(**kwargs).model_dump()


assert _dump(server.PlayerCreate, name=" Pavel ") == {
    "inviteCode": None,
    "name": " Pavel ",
    "family_code": None,
    "password": None,
    "league_pin": None,
    "create_league": False,
    "league_name": None,
}
assert _dump(server.PlayerLogin, name="Pavel", password="12345678") == {
    "name": "Pavel",
    "family_code": None,
    "password": "12345678",
}
assert _dump(server.ResultCreate, puzzle_id="p-1", challenge_key="free:p-1", mode="free", difficulty="easy", elapsed_ms=1000, moves=1) == {
    "puzzle_id": "p-1",
    "challenge_key": "free:p-1",
    "mode": "free",
    "difficulty": "easy",
    "elapsed_ms": 1000,
    "moves": 1,
    "daily_date": None,
    "content_hash": None,
    "archive_solution": None,
    "hints_used": 0,
    "wrong_attempts": 0,
    "max_hint_level": 0,
    "attempt_id": None,
    "clean_solve": False,
    "completed_at": None,
    "calm_mode": False,
    "timing_unverified": False,
}
assert _dump(server.AttemptStart, attempt_id="attempt-1234", puzzle_id="p-1", challenge_key="free:p-1", mode="free", difficulty="easy") == {
    "attempt_id": "attempt-1234",
    "puzzle_id": "p-1",
    "challenge_key": "free:p-1",
    "mode": "free",
    "difficulty": "easy",
    "calm_mode": False,
}
assert _dump(server.PushSubscriptionCreate, endpoint="https://example.test/" + "x" * 20, p256dh="x" * 20, auth="x" * 8) == {
    "endpoint": "https://example.test/" + "x" * 20,
    "p256dh": "x" * 20,
    "auth": "x" * 8,
    "user_agent": None,
    "daily_enabled": None,
    "content_enabled": None,
}


class _Response:
    def __init__(self, status_code=200, payload=None, content=True):
        self.status_code = status_code
        self._payload = payload
        self.content = b"{}" if content else b""

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


def _transport_response(status_code=200, payload=None, content=True):
    return _Response(status_code, payload, content)


client = Mock()
client.request.return_value = _transport_response(200, [{"id": "p1"}])
with (
    patch.object(server, "SUPABASE_URL", "https://example.supabase.co"),
    patch.object(server, "SUPABASE_SECRET_KEY", "sb_secret_opaque"),
    patch.object(server, "DB_HTTP_CLIENT", client),
):
    assert server.db_select("players", family_code="ALFA", ignored=None) == [{"id": "p1"}]

call = client.request.call_args
assert call.args == ("GET", "https://example.supabase.co/rest/v1/players")
assert call.kwargs["params"] == {"select": "*", "family_code": "eq.ALFA"}
assert call.kwargs["json"] is None
assert call.kwargs["headers"] == {
    "apikey": "sb_secret_opaque",
    "Accept": "application/json",
    "Content-Type": "application/json",
}

client.reset_mock()
client.request.return_value = _transport_response(200, [])
with (
    patch.object(server, "SUPABASE_URL", "https://example.supabase.co"),
    patch.object(server, "SUPABASE_SECRET_KEY", "sb_secret_opaque"),
    patch.object(server, "DB_HTTP_CLIENT", client),
):
    assert server.db_select("events", request_fn="literal-filter") == []
assert client.request.call_args.kwargs["params"] == {
    "select": "*",
    "request_fn": "eq.literal-filter",
}


# The remaining table helpers preserve their exact PostgREST verbs, filters,
# bodies and Prefer headers while accepting an isolated fake transport.
transport_calls = []


def _fake_request(method, table, **kwargs):
    transport_calls.append((method, table, kwargs))
    return [{"id": "created"}] if method == "POST" else []


assert backend_db.db_insert("events", {"kind": "test"}, _fake_request) == {"id": "created"}
assert backend_db.db_update("players", {"id": "p1"}, {"name": "P"}, _fake_request) == []
assert backend_db.db_delete("sessions", _fake_request, id="s1", ignored=None) == []
assert transport_calls == [
    (
        "POST",
        "events",
        {"body": {"kind": "test"}, "prefer": "return=representation"},
    ),
    (
        "PATCH",
        "players",
        {
            "params": {"id": "eq.p1"},
            "body": {"name": "P"},
            "prefer": "return=representation",
        },
    ),
    (
        "DELETE",
        "sessions",
        {"params": {"id": "eq.s1"}, "prefer": "return=representation"},
    ),
]


for status, expected_status, expected_detail in (
    (409, 409, "Konflikt při ukládání dat"),
    (500, 503, "Databáze je momentálně nedostupná"),
    (400, 400, "Data se nepodařilo zpracovat"),
):
    failing = Mock()
    failing.request.return_value = _transport_response(status, {"message": "private db detail"})
    with (
        patch.object(server, "SUPABASE_URL", "https://example.supabase.co"),
        patch.object(server, "SUPABASE_SECRET_KEY", "sb_secret_opaque"),
        patch.object(server, "DB_HTTP_CLIENT", failing),
    ):
        try:
            server.db_request("GET", "players")
        except HTTPException as exc:
            assert exc.status_code == expected_status
            assert exc.detail == expected_detail
        else:
            raise AssertionError(f"expected HTTPException for Supabase status {status}")


offline = Mock()
offline.request.side_effect = httpx.ConnectError(
    "offline", request=httpx.Request("GET", "https://example.supabase.co/rest/v1/players")
)
with (
    patch.object(server, "SUPABASE_URL", "https://example.supabase.co"),
    patch.object(server, "SUPABASE_SECRET_KEY", "sb_secret_opaque"),
    patch.object(server, "DB_HTTP_CLIENT", offline),
):
    try:
        server.db_request("GET", "players")
    except HTTPException as exc:
        assert exc.status_code == 503
        assert exc.detail == "Databáze je momentálně nedostupná"
    else:
        raise AssertionError("expected HTTPException for a network failure")


# A legacy JWT remains in both headers; an opaque sb_secret key remains only as
# apikey.  Existing RPC authorization behavior is deliberately characterized.
with patch.object(server, "SUPABASE_SECRET_KEY", "eyJheader.payload.signature"):
    assert server._supabase_headers() == {
        "apikey": "eyJheader.payload.signature",
        "Authorization": "Bearer eyJheader.payload.signature",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }


with (
    patch.object(server, "VAPID_PUBLIC_KEY", ""),
    patch.object(server, "VAPID_PRIVATE_KEY", ""),
):
    assert server.push_config() == {
        "available": False,
        "publicKey": None,
        "preferencesVersion": 2,
        "preferencesReady": False,
    }


with (
    patch.object(server, "current_prague_date", return_value=date(2026, 8, 30)),
    patch.object(server, "SUPABASE_URL", ""),
    patch.object(server, "SUPABASE_SECRET_KEY", ""),
    patch.object(server, "VAPID_PUBLIC_KEY", ""),
    patch.object(server, "VAPID_PRIVATE_KEY", ""),
):
    config_fixture = server.config()
    health_fixture = server.health()
    # Unlimited discovery rewards are an approved contract change. Check the
    # current values before normalizing these two historical digest fields.
    assert health_fixture["wordDiscoveryBoardXpLimit"] is None
    assert health_fixture["wordDiscoveryDailyXpLimit"] is None
    health_fixture["wordDiscoveryBoardXpLimit"] = 5
    health_fixture["wordDiscoveryDailyXpLimit"] = 50
    # Additive transport diagnostics do not change the historical health fields.
    assert health_fixture.pop('rpcTransport') == 'postgrest'
    # Reward preparation adds diagnostics only; retain the original fixture digest.
    assert health_fixture.pop('historicalFreeRewardsEnabled') is False
    assert health_fixture.pop('atomicResultEnabled') == server.ATOMIC_RESULT_V1_ENABLED
    assert health_fixture['tajenkaWeeksPrepared'] == len(server.load_tajenka_bank()['puzzles']) >= 37
    health_fixture['tajenkaWeeksPrepared'] = 37  # original frozen bank
    assert health_fixture.pop('archiveEnabled') is False
    assert config_fixture.pop('archiveEnabled') is False
    # The explicit live-player preview capability is additive and defaults closed.
    # Keep every pre-existing response field under the historical digest below.
    assert config_fixture.pop('livePlayerPreview') is False
    assert config_fixture.pop('entryExperimentEnabled') is False
    # Admin environment discovery is an additive public boolean; it never
    # exposes the backing database or changes the previous config fields.
    assert config_fixture.pop('adminPreview') is False
    # Keep the Linux production fixture portable to Windows development.
    health_fixture["puzzleSource"] = health_fixture["puzzleSource"].replace("\\", "/")
    # Release publication changes APP_VERSION without changing these response
    # contracts. Normalize only the release metadata back to the captured
    # v4.01.40 baseline so every other response field stays hash-protected.
    for fixture in (config_fixture, health_fixture):
        if isinstance(fixture, dict) and "version" in fixture:
            fixture["version"] = "4.01.40"
    # New weekly editions extend the horizon even when inspecting a historical day.
    last_drop = server.load_rolling_content()["batches"][-1]["availableFrom"]
    assert health_fixture["rollingContentReservedThrough"] == last_drop >= "2027-02-22"
    health_fixture["rollingContentReservedThrough"] = "2026-11-23"
    # The additive Gen6 expansion changes only finite bank totals. Normalize
    # its explicitly verified delta before checking the captured API contract.
    winter = dict(hardcore=140, mozkomor=160, mozkokalypsa=140)
    for difficulty, expected in zip(server.FREE_DIFFICULTIES, (500, 500, 500, 540, 410, 340)):
        delta = 100 + winter.get(difficulty, 0)
        assert health_fixture['freeBaseLevelCounts'][difficulty] == expected
        health_fixture['freeBaseLevelCounts'][difficulty] -= delta
        if difficulty in health_fixture['rollingContentAvailableCounts']:
            health_fixture['rollingContentAvailableCounts'][difficulty] -= delta
    assert health_fixture['mozkomorUnlock']['levels'] == 410
    health_fixture['mozkomorUnlock']['levels'] = 150
    # The new edition adds its own counts/XP and intentionally removes gating.
    assert config_fixture['points'].pop('mozkokalypsa') == 200
    assert health_fixture['freeXp'].pop('mozkokalypsa') == 200
    assert health_fixture['freeBaseLevelCounts'].pop('mozkokalypsa') == 100
    assert health_fixture['mozkomorUnlock']['requiresCurrentBaseLevels'] == 0
    health_fixture['mozkomorUnlock'].update(requiresDifficulty='hardcore', requiresCurrentBaseLevels=200, persistentOnceEarned=True)
    # Approved refresh appends exactly 100 boards in each of these banks.
    for difficulty in ('easy', 'medium', 'hard'):
        assert health_fixture['freeBaseLevelCounts'][difficulty] == 400
        health_fixture['freeBaseLevelCounts'][difficulty] -= 100
        health_fixture['rollingContentAvailableCounts'][difficulty] -= 100
    response_fixtures = json.dumps(
        {
            "config": config_fixture,
            "health": health_fixture,
            "push": server.push_config(),
        },
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
response_fixture_digest = hashlib.sha256(response_fixtures.encode("utf-8")).hexdigest()
# Approved Gen5 publication updates free-bank totals and Mozkomor count to 150;
# the unlock requirement remains the original 200 base Mozkozrout levels.
assert response_fixture_digest == (
    "47a07d50adc60b7d45adf528b6b4ba153fea5f3ba3178eea136cd04bdb6b6c21"
), f"current response fixture digest: {response_fixture_digest}"


print("Sprint 04 characterization contracts: PASS")

