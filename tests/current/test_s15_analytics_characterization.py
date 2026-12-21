#!/usr/bin/env python3
from __future__ import annotations

import json
import re
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = json.loads((ROOT / "tests/current/s15-product-events-baseline.json").read_text(encoding="utf-8"))
APP = (ROOT / "public/app.js").read_text(encoding="utf-8")
CONTRACTS = (ROOT / "backend/contracts.py").read_text(encoding="utf-8")
INDEX = (ROOT / "public/index.html").read_text(encoding="utf-8")
SW = (ROOT / "public/sw.js").read_text(encoding="utf-8")
REGISTRY_PATH = ROOT / "public/analytics-event-registry.json"
ADAPTER_PATH = ROOT / "public/app/analytics.js"
SERVICE_PATH = ROOT / "backend/analytics.py"

old_transport = (
    "function trackProductEvent(eventType){if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW)return;"
    "api('/api/product-event',{method:'POST',body:JSON.stringify({event_type:eventType})}).catch(()=>{})}"
)
implemented = REGISTRY_PATH.is_file() and ADAPTER_PATH.is_file() and SERVICE_PATH.is_file()

assert FIXTURE["endpoint"] == "/api/product-event"
assert FIXTURE["method"] == "POST"
assert FIXTURE["request_fields"] == ["event_type"]
assert FIXTURE["pii_policy"]["custom_properties_sent"] is False
assert "class ProductEventCreate(BaseModel):\n    event_type: str = Field(min_length=2, max_length=40)" in CONTRACTS

if implemented:
    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    # Keep all historical names unchanged; the reviewed referral extension is additive.
    from backend.analytics import REFERRAL_EVENT_NAMES, GROWTH_EVENT_NAMES, STARTER_DIAGNOSTIC_EVENT_NAMES
    assert registry["events"] == FIXTURE["events"] + list(REFERRAL_EVENT_NAMES) + list(GROWTH_EVENT_NAMES) + list(STARTER_DIAGNOSTIC_EVENT_NAMES) + [
        "entry_board_load_failed", "first_steps_v1_direct_coach", "first_steps_v1_direct_drag",
        "spojky_started", "spojky_completed",
        "zapletka_started", "zapletka_completed",
        "free_exhausted", "archive_offer_shown", "archive_opened", "archive_selected",
        "first_steps_v1_direct_requested",
        "first_steps_v1_direct_data_ready",
        "first_steps_v1_direct_rendered",
        "first_steps_v1_direct_available",
        "first_steps_v1_direct_touch",
        "first_steps_v1_direct_link",
        "first_steps_v1_direct_move",
        "first_steps_v1_direct_repeat_tap",
        "first_steps_v1_direct_short",
        "first_steps_v1_direct_invalid",
        "first_steps_v1_direct_correct",
        "first_steps_v1_direct_idle_5",
        "first_steps_v1_direct_idle_15",
        "first_steps_v1_direct_interrupted",
        "first_steps_v1_demo_eligible",
        "first_steps_v1_demo_shown",
        "first_steps_v1_demo_ended",
        "first_steps_v1_demo_interrupted",
        "first_steps_v1_demo_repeated",
    ]
    assert STARTER_DIAGNOSTIC_EVENT_NAMES == ('starter_v1_presentation_checked', 'starter_v1_idle', 'starter_v1_input_outcome')
    assert registry["request_fields"] == ["event_type"]
    assert registry["pii_policy"]["custom_properties_sent"] is False
    # A revision must be present, unique and identical on a cold and offline start.
    analytics_assets = re.findall(r'<script src="(/app/analytics\.js\?v=[\w.-]+)"', INDEX)
    assert len(analytics_assets) == 1
    assert re.findall(r"'(/app/analytics\.js\?v=[\w.-]+)'", SW) == analytics_assets
    assert "let productAnalyticsController=null;" in APP
    assert "function productAnalytics()" in APP
    assert "controller.track(eventType,properties)" in APP
    # Mixed-cache fallback preserves the exact old wire contract if the new adapter is unavailable.
    assert "api('/api/product-event',{method:'POST',body:JSON.stringify({event_type:eventType})}).catch(()=>{});" in APP
    service = SERVICE_PATH.read_text(encoding="utf-8")
    assert 'REGISTRY_PATH = ROOT / "public" / "analytics-event-registry.json"' in service
    assert 'insert_fn("product_events", row)' in service
else:
    assert old_transport in APP

# Baseline quirk: callers may pass a second argument, but product analytics sends event_type only.
assert "trackProductEvent('starter_hint_used',{level})" in APP

# Navigation events, including duplicate views and game screens, are exercised
# through the router in test_mobile_resume_navigation.cjs.
assert "if(last?.day===day&&now-last.at<1800000)return;" in APP
assert "if(show&&!button.dataset.impression)" in APP
assert "trackProductEvent('win_account_cta_shown')" in APP

# Critical gameplay telemetry stays outside product analytics.
for endpoint in FIXTURE["out_of_scope_telemetry"][:5]:
    assert endpoint in APP

import server
from backend import analytics as product_analytics

events = product_analytics.load_registry()["events"]
assert len(FIXTURE["events"]) == 157
assert len(events) == 157 + len(product_analytics.REFERRAL_EVENT_NAMES) + len(product_analytics.GROWTH_EVENT_NAMES) + len(product_analytics.STARTER_DIAGNOSTIC_EVENT_NAMES) + 30
assert len(events) == len(set(events))
inserted = []

with (
    patch.object(server, "enforce_rate_limit", lambda *a, **k: None),
    patch.object(server, "telemetry_actor", return_value={"player_id": None, "anonymous_id": "anon-hash"}),
    patch.object(server, "client_app_version", return_value="4.01.40"),
    patch.object(server, "db_insert", side_effect=lambda table, row: inserted.append((table, row)) or row),
):
    for name in events:
        out = server.product_event(server.ProductEventCreate(event_type=name), __import__("types").SimpleNamespace(headers={}), x_proplet_anon_id="anon")
        assert out == {"ok": True}
    try:
        server.product_event(server.ProductEventCreate(event_type="s15_unknown_event"), __import__("types").SimpleNamespace(headers={}), x_proplet_anon_id="anon")
    except HTTPException as exc:
        assert exc.status_code == 400
        assert exc.detail == "Neplatný product event"
    else:
        raise AssertionError("Unknown product event must be rejected")

# Vercel Python functions do not bundle public/ static files. The embedded
# mirror must preserve the exact canonical registry when that file is absent.
product_analytics.load_registry.cache_clear()
product_analytics.allowed_event_names.cache_clear()
with patch.object(product_analytics, "REGISTRY_PATH", ROOT / "public" / "__missing_s15_registry__.json"):
    assert product_analytics.allowed_event_names() == frozenset(events)
product_analytics.load_registry.cache_clear()
product_analytics.allowed_event_names.cache_clear()

assert len(inserted) == len(events)
for (table, row), expected in zip(inserted, events):
    assert table == "product_events"
    assert set(row) == set(FIXTURE["server_row_fields"])
    assert row["event_type"] == expected
    assert row["player_id"] is None
    assert row["anonymous_id"] == "anon-hash"
    assert row["app_version"] == "4.01.40"

print(f"PASS analytics characterization: {len(events)} events, legacy transport/dedup and bounded provenance parity")
