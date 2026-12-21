from __future__ import annotations

import json
import logging
import os
import uuid
from datetime import date, datetime
from typing import Optional
from urllib.parse import urlparse

from fastapi import Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
import free_expansion_push as expansion_push
from backend.content import weekly_push_copy
from backend import push_cadence, zapletka_push

try:
    from pywebpush import webpush
except Exception:
    webpush = None


class PushTestRequest(BaseModel):
    endpoint: str = Field(min_length=20, max_length=2048)


def install_push_diagnostics(
    app,
    *,
    tz,
    db_select,
    db_select_bounded=None,
    db_insert,
    db_update,
    db_delete,
    auth_player,
    enforce_rate_limit,
    db_rpc=None,
    save_quality_snapshot_if_monday=None,
    current_prague_date=None,
    released_batches=None,
    logger=None,
    clock=None,
    free_expansion_content=None,
    **_kwargs,
):
    """v3.32.9: observable Daily push delivery + per-device self test.

    Uses the existing push_delivery_log table. No schema migration is required.
    """
    log = logger or logging.getLogger("proplet")
    vapid_public = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
    vapid_private = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    vapid_subject = os.environ.get("VAPID_SUBJECT", "https://hrajproplet.cz").strip()
    cron_secret = os.environ.get("CRON_SECRET", "").strip()
    vercel_env = os.environ.get("VERCEL_ENV", "").strip().lower()
    tajenka_release_enabled = vercel_env == "production" and os.environ.get("PROPLET_TAJENKA_RELEASE_ENABLED", "true").strip().lower() in {"1", "true", "yes"}
    tajenka_first_saturday = date(2026, 8, 29)
    tajenka_twice_weekly_start = date(2026, 9, 12)
    canonical_origin = str(_kwargs.get("canonical_origin") or "https://hrajproplet.cz").rstrip("/")

    def now():
        return clock() if callable(clock) else datetime.now(tz)

    def diagnostic_rows(table, *, columns="*", max_rows=5000):
        if callable(db_select_bounded):
            return db_select_bounded(table, columns=columns, filters={}, max_rows=max_rows)
        # Historical direct installers keep working; production wires the bounded seam.
        return db_select(table)

    def today_iso():
        if callable(current_prague_date):
            return current_prague_date().isoformat()
        return now().date().isoformat()

    def push_ready():
        return bool(webpush and vapid_public and vapid_private)

    def is_admin(player: dict) -> bool:
        try:
            rows = db_select("admin_accounts", player_id=player["id"])
            return any(row.get("active") is not False for row in rows)
        except HTTPException:
            return False

    def reserve_delivery(sub: dict, event_key: str, category: str, slot=None):
        existing = db_select("push_delivery_log", subscription_id=sub["id"], event_key=event_key)
        if existing:
            row = existing[0]
            status = str(row.get("status") or "pending")
            # Both 3 November variants share one atomic per-device identity.
            # A pending/failed attempt may already have reached the provider.
            if slot or event_key == expansion_push.DELIVERY_KEY:
                return row["id"], "duplicate"
            if status == "sent":
                return row["id"], "duplicate"
            if status == "removed":
                return row["id"], "removed"
            db_update("push_delivery_log", {"id": row["id"]}, {"status": "pending", "sent_at": None})
            return row["id"], "retry"
        delivery_id = slot or str(uuid.uuid4())
        row = {
            "id": delivery_id,
            "subscription_id": sub["id"],
            "player_id": sub["player_id"],
            "anonymous_id": sub.get("anonymous_id"),
            "event_key": event_key,
            "category": category,
            "status": "pending",
            "created_at": now().isoformat(),
        }
        try:
            db_insert("push_delivery_log", row)
        except HTTPException as error:
            if (slot or event_key == expansion_push.DELIVERY_KEY) and error.status_code == 409:
                return delivery_id, "duplicate"
            raise
        return delivery_id, "new"

    def mark_delivery(delivery_id: str, status: str):
        body = {"status": status}
        if status == "sent":
            body["sent_at"] = now().isoformat()
        db_update("push_delivery_log", {"id": delivery_id}, body)

    def disable_dead_subscription(sub: dict):
        try:
            db_update("push_subscriptions", {"id": sub["id"]}, {
                "daily_enabled": False,
                "content_enabled": False,
                "updated_at": now().isoformat(),
            })
        except HTTPException:
            pass

    def send_one(sub: dict, payload: dict, *, event_key: str, category: str, ttl: int, slot=None):
        campaign = {expansion_push.CAMPAIGN_ID: expansion_push,
                    zapletka_push.CAMPAIGN_ID: zapletka_push}.get(payload.get("campaignId"))
        if campaign and not campaign.in_window(now()):
            return "skippedWindow"
        # Do not let a delayed/retried Daily cron double-notify release recipients.
        if event_key == "daily:2026-10-04" and db_select(
            "push_delivery_log", subscription_id=sub["id"],
            event_key="content:refresh300-gen6-20261004",
        ):
            return "duplicate"
        if today_iso() == "2026-10-14" and category != "test" and db_select(
            "push_delivery_log", subscription_id=sub["id"],
            event_key="content:extra-archive-launch-v1",
        ):
            return "duplicate"
        delivery_id, reservation = reserve_delivery(sub, event_key, category, slot)
        if reservation == "duplicate":
            return "duplicate"
        if reservation == "removed":
            return "removed"
        if slot:
            # Re-read after reservation too. Never pass a transferred or revoked
            # browser endpoint to the provider, even if the snapshot was valid.
            fresh = db_select("push_subscriptions", id=sub["id"])
            if not push_cadence.still_subscribed(sub, fresh, category == "content"):
                mark_delivery(delivery_id, "skipped")
                return "skippedConsent"
        info = {
            "endpoint": sub.get("endpoint"),
            "keys": {"p256dh": sub.get("p256dh"), "auth": sub.get("auth")},
        }
        delivery_payload = {**payload, "deliveryId": delivery_id}
        if campaign:
            current = now()
            if not campaign.in_window(current):
                mark_delivery(delivery_id, "expired")
                return "skippedWindow"
            ttl = min(ttl, max(1, int((campaign.END - current).total_seconds())))
        try:
            webpush(
                subscription_info=info,
                data=json.dumps(delivery_payload, ensure_ascii=False),
                vapid_private_key=vapid_private,
                vapid_claims={"sub": vapid_subject},
                ttl=ttl,
            )
        except Exception as exc:
            status_code = getattr(getattr(exc, "response", None), "status_code", None)
            if status_code in (404, 410):
                mark_delivery(delivery_id, "removed")
                disable_dead_subscription(sub)
                return "removed"
            mark_delivery(delivery_id, "failed")
            log.warning("Push v3.32.9 failed category=%s subscription=%s status=%s error=%s", category, sub.get("id"), status_code, exc)
            return "failed"
        mark_delivery(delivery_id, "sent")
        return "sent"

    @app.post("/api/push/open")
    def push_open(
        request: Request,
        delivery_id: str = Query(min_length=36, max_length=36, pattern=r"^[0-9a-fA-F-]{36}$"),
    ):
        enforce_rate_limit(request, "push_open", limit=120, window_seconds=3600)
        rows = db_select("push_delivery_log", id=delivery_id)
        if not rows:
            # A stale or forged click must not reveal whether any player/subscription exists.
            return {"ok": True, "tracked": False}
        row = rows[0]
        if not row.get("opened_at"):
            db_update("push_delivery_log", {"id": delivery_id}, {"opened_at": now().isoformat()})
        return {"ok": True, "tracked": True}

    def run_housekeeping():
        snapshot = None
        housekeeping = None
        if callable(save_quality_snapshot_if_monday):
            try:
                snapshot = save_quality_snapshot_if_monday()
            except Exception as exc:
                log.warning("Push diagnostics snapshot hook failed: %s", exc)
                snapshot = {"saved": False, "reason": "failed"}
                try:
                    db_insert("operational_events", {"id": str(uuid.uuid4()), "event_type": "analytics_snapshot_failed", "severity": "warning", "code": "snapshot_build", "created_at": now().isoformat()})
                except Exception:
                    log.warning("Could not record snapshot failure")
        if callable(db_rpc):
            try:
                housekeeping = db_rpc("proplet_launch_housekeeping")
            except HTTPException:
                housekeeping = None
        return snapshot, housekeeping

    @app.get("/api/cron/daily-push-v2")
    def cron_daily_push_v2(request: Request, authorization: Optional[str] = Header(default=None)):
        if not cron_secret or authorization != f"Bearer {cron_secret}":
            raise HTTPException(401, "Neplatné cron oprávnění")
        snapshot, housekeeping = run_housekeeping()
        if vercel_env == "preview":
            return {"ok": True, "preview": True, "sent": 0, "message": "Preview Daily push neposílá", "qualitySnapshot": snapshot, "housekeeping": housekeeping}
        if not push_ready():
            return {"ok": False, "sent": 0, "message": "VAPID není nakonfigurovaný", "qualitySnapshot": snapshot, "housekeeping": housekeeping}

        today = today_iso()
        today_date = date.fromisoformat(today)
        expansion_window = (vercel_env == "production" and today == expansion_push.DAY
                            and expansion_push.in_window(now()))
        if expansion_window:
            content = free_expansion_content() if callable(free_expansion_content) else expansion_push.load_content()
            if not expansion_push.validate_content(content):
                raise HTTPException(503, "Schválených 600 nových úrovní není dostupných")
        tajenka_week = None
        if tajenka_release_enabled and today_date >= tajenka_first_saturday:
            release_day = today_date.weekday() == 5 if today_date < tajenka_twice_weekly_start else today_date.weekday() in {2, 5}
            if release_day:
                if today_date < tajenka_twice_weekly_start:
                    candidate_week = (today_date - tajenka_first_saturday).days // 7 + 1
                else:
                    cadence_offset = (today_date - tajenka_twice_weekly_start).days
                    candidate_week = 3 + (cadence_offset // 7) * 2 + (1 if cadence_offset % 7 >= 4 else 0)
                tajenka_week = candidate_week if 1 <= candidate_week <= 10 else None
        tajenka_id = f"tajenka-v2-week-{tajenka_week:02d}" if tajenka_week else None
        batch = None
        if callable(released_batches):
            try:
                released, _ = released_batches(today_date)
                latest = released[-1] if released else None
                if latest and str(latest.get("availableFrom") or "") == today:
                    batch = latest
            except Exception as exc:
                log.warning("Unified weekly push lookup failed: %s", exc)

        limited = today_date >= push_cadence.START
        if limited:
            if vercel_env != "production":
                return {"ok": True, "sent": 0, "skipped": "not-production"}
            if batch or today_date.weekday() == 0:
                if not push_cadence.valid_monday(batch, today_date):
                    return {"ok": False, "sent": 0, "skipped": "no-verified-edition"}

        # A Thursday gift replaces only the ordinary Daily. Keep its event key
        # and actor reservation even if an earlier/later invocation is ordinary.
        gift_window = (vercel_env == "production" and today == zapletka_push.DAY and not batch
                       and not tajenka_id and zapletka_push.in_window(now()))
        if gift_window and not zapletka_push.release_ready():
            return {"ok": False, "sent": 0, "skipped": "no-verified-edition"}

        if tajenka_id and not batch:
            completed = {
                f"p:{row.get('player_id')}"
                for row in db_select("results", mode="tajenka", challenge_key=f"tajenka:{tajenka_id}")
                if row.get("player_id")
            }
        else:
            completed = {f"p:{row.get('player_id')}" for row in db_select("results", mode="daily", daily_date=today) if row.get("player_id")}
            try:
                for row in db_select("puzzle_attempts", mode="daily", challenge_key=f"daily:{today}"):
                    if not row.get("completed_at"):
                        continue
                    if row.get("player_id"):
                        completed.add(f"p:{row['player_id']}")
                    elif row.get("anonymous_id"):
                        completed.add(f"a:{row['anonymous_id']}")
            except HTTPException:
                pass
        subscriptions = db_select("push_subscriptions")
        recipients = subscriptions
        if limited:
            try:
                recipients = push_cadence.select_devices(
                    subscriptions, push_cadence.read_activity(), now(), bool(batch), prefer_content=gift_window)
            except Exception as exc:
                log.warning("Morning notifications paused: %s", type(exc).__name__)
                raise HTTPException(503, "Nelze bezpečně ověřit příjemce oznámení") from exc
        if batch:
            payload = {
                **weekly_push_copy(batch),
                "url": f"{canonical_origin}/?open=free&new={batch.get('id')}&via=push-weekly",
                "tag": f"proplet-content-{batch.get('id')}",
            }
            event_key = f"content:{batch.get('id')}"
            category = "content"
        elif tajenka_id:
            payload = {
                "title": "✨ Nová Tajenka je tady",
                "body": "Pět slov, jedna myšlenka a 200 XP. Odhalíš ji?",
                "url": f"{canonical_origin}/?open=tajenka&via=push-tajenka",
                "tag": f"proplet-{tajenka_id}",
            }
            event_key = f"tajenka:{tajenka_id}"
            category = "tajenka"
        else:
            payload = {
                "title": "☀️ Dnešní Proplet čeká",
                "body": "Stejná deska pro všechny. Zahraješ ji dnes čistě?",
                "url": f"{canonical_origin}/?open=daily&via=push-daily",
                "tag": f"proplet-daily-{today}",
            }
            event_key = f"daily:{today}"
            category = "daily"
        if today == expansion_push.DAY:
            event_key = expansion_push.DELIVERY_KEY
        opted_in = already_completed = eligible = 0
        counts = {"sent": 0, "failed": 0, "removed": 0, "duplicate": 0}
        for sub in recipients:
            if expansion_window:
                fresh = db_select("push_subscriptions", id=sub["id"])
                if not fresh:
                    continue
                sub = fresh[0]
            expansion_variant = (expansion_window and sub.get("content_enabled") is True
                                 and expansion_push.in_window(now()))
            gift_variant = gift_window and sub.get("content_enabled") is True
            content_message = bool(batch or tajenka_id or expansion_variant or gift_variant)
            enabled = bool(sub.get("daily_enabled", True) or (content_message and sub.get("content_enabled", False)))
            if not enabled:
                continue
            opted_in += 1
            actor_key = f"p:{sub['player_id']}" if sub.get("player_id") else f"a:{sub.get('anonymous_id')}"
            if not expansion_variant and not gift_variant and not batch and actor_key in completed:
                already_completed += 1
                continue
            eligible += 1
            target_payload, target_category = payload, category
            if gift_variant:
                target_payload, target_category = zapletka_push.payload(), "content"
            elif expansion_variant:
                target_payload, target_category = expansion_push.payload(canonical_origin), "content"
            slot = push_cadence.reservation_id(cron_secret, actor_key, today) if limited else None
            outcome = send_one(sub, target_payload, event_key=event_key, category=target_category,
                               ttl=86400 if (batch or tajenka_id) else 43200, slot=slot)
            counts[outcome] = counts.get(outcome, 0) + 1
        return {
            "ok": counts["failed"] == 0,
            "date": today,
            "eventKey": event_key,
            "category": category,
            "retentionTargeted": 0,
            "batch": batch.get("id") if batch else None,
            "tajenka": tajenka_id,
            "subscriptions": len(subscriptions),
            "optedIn": opted_in,
            "alreadyCompleted": already_completed,
            "eligible": eligible,
            **counts,
            "qualitySnapshot": snapshot,
            "housekeeping": housekeeping,
            "audited": True,
        }

    @app.post("/api/push/test")
    def push_test(payload: PushTestRequest, request: Request, authorization: Optional[str] = Header(default=None)):
        enforce_rate_limit(request, "push_self_test", limit=8, window_seconds=3600)
        player = auth_player(authorization)
        if not push_ready():
            raise HTTPException(503, "Push notifikace nejsou nakonfigurované")
        rows = db_select("push_subscriptions", endpoint=payload.endpoint)
        sub = next((row for row in rows if row.get("player_id") == player["id"]), None)
        if not sub:
            raise HTTPException(404, "Toto zařízení nemá aktivní push subscription")
        test_id = uuid.uuid4().hex[:12]
        outcome = send_one(
            sub,
            {
                "title": "🔔 Test Propletu",
                "body": "Funguje to. Takhle dorazí připomínka na Denní výzvu.",
                "url": f"{canonical_origin}/?open=daily&via=push-test",
                "tag": f"proplet-test-{test_id}",
            },
            event_key=f"test:{player['id']}:{test_id}",
            category="test",
            ttl=300,
        )
        if outcome == "removed":
            return {"ok": False, "status": "removed", "message": "Push subscription už u poskytovatele neplatí. Vypni a znovu zapni upozornění."}
        if outcome == "failed":
            raise HTTPException(503, "Testovací upozornění se nepodařilo odeslat")
        return {"ok": True, "status": outcome, "message": "Testovací upozornění bylo přijato push službou."}

    def device_label(ua: str) -> str:
        ua = str(ua or "")
        if "iPhone" in ua:
            os_name = "iPhone"
        elif "iPad" in ua:
            os_name = "iPad"
        elif "Android" in ua:
            os_name = "Android"
        elif "Windows" in ua:
            os_name = "Windows"
        elif "Macintosh" in ua:
            os_name = "macOS"
        else:
            os_name = "jiné zařízení"
        if "CriOS" in ua:
            browser = "Chrome iOS"
        elif "FxiOS" in ua:
            browser = "Firefox iOS"
        elif "EdgiOS" in ua:
            browser = "Edge iOS"
        elif "Chrome/" in ua:
            browser = "Chrome"
        elif "Safari/" in ua:
            browser = "Safari"
        else:
            browser = "browser"
        return f"{os_name} · {browser}"

    @app.get("/api/admin/push-diagnostics")
    def admin_push_diagnostics(request: Request, authorization: Optional[str] = Header(default=None)):
        enforce_rate_limit(request, "admin_push_diagnostics", limit=120, window_seconds=3600)
        player = auth_player(authorization)
        if not is_admin(player):
            raise HTTPException(403, "Administrátorský přístup je potřeba")
        subscriptions = diagnostic_rows(
            "push_subscriptions",
            columns="player_id,anonymous_id,endpoint,user_agent,daily_enabled,content_enabled,created_at,updated_at",
            max_rows=5000,
        )
        logs = diagnostic_rows(
            "push_delivery_log",
            columns="category,event_key,status,opened_at,created_at,sent_at",
            max_rows=20000,
        )
        players = {
            str(row.get("id")): row
            for row in diagnostic_rows("players", columns="id,name", max_rows=5000)
        }

        daily_groups = {}
        for row in logs:
            category = str(row.get("category") or "")
            if category not in {"daily", "return"}:
                continue
            key = str(row.get("event_key") or "")
            group = daily_groups.setdefault(key, {"eventKey": key, "eligible": 0, "sent": 0, "opened": 0, "failed": 0, "removed": 0, "pending": 0, "returnTargeted": 0, "firstAt": row.get("created_at"), "lastAt": row.get("created_at")})
            group["eligible"] += 1
            if category == "return":
                group["returnTargeted"] += 1
            status = str(row.get("status") or "pending")
            group[status] = group.get(status, 0) + 1
            if row.get("opened_at"):
                group["opened"] += 1
            stamp = str(row.get("created_at") or "")
            if stamp and (not group.get("firstAt") or stamp < group["firstAt"]): group["firstAt"] = stamp
            if stamp and (not group.get("lastAt") or stamp > group["lastAt"]): group["lastAt"] = stamp
        recent_daily = sorted(daily_groups.values(), key=lambda row: row.get("eventKey") or "", reverse=True)[:14]

        subscription_rows = []
        for sub in subscriptions:
            owner = players.get(str(sub.get("player_id"))) or {}
            try:
                host = urlparse(str(sub.get("endpoint") or "")).hostname or ""
            except Exception:
                host = ""
            subscription_rows.append({
                "playerName": owner.get("name") or ("Anonymní hráč" if sub.get("anonymous_id") else "Hráč"),
                "device": device_label(sub.get("user_agent") or ""),
                "dailyEnabled": sub.get("daily_enabled", True) is not False,
                "contentEnabled": sub.get("content_enabled", False) is True,
                "pushHost": host,
                "createdAt": sub.get("created_at"),
                "updatedAt": sub.get("updated_at"),
            })
        subscription_rows.sort(key=lambda row: str(row.get("updatedAt") or row.get("createdAt") or ""), reverse=True)

        tests = [row for row in logs if row.get("category") == "test"]
        tests.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
        return {
            "auditingSinceVersion": "3.32.9",
            "meta": {"generatedAt": now().isoformat(),
                     "period": {"from": min((r.get("created_at") for r in logs if r.get("created_at")), default=None),
                                "to": now().isoformat(), "timeZone": "Europe/Prague"},
                     "source": "push_subscriptions+push_delivery_log", "status": "ready" if subscriptions or logs else "empty",
                     "coverage": "Bounded ledger <=20000 rows and subscriptions <=5000 or error; latest 14 daily groups. Provider acceptance does not prove display on device.",
                     "unit": "subscriptions-and-delivery-events", "definitionVersion": "push-ledger-v1"},
            "cronPath": "/api/cron/daily-push-v2",
            "dailyScheduleUtc": "0 7 * * *",
            "latestDaily": recent_daily[0] if recent_daily else None,
            "recentDaily": recent_daily,
            "subscriptions": {
                "total": len(subscriptions),
                "dailyEnabled": sum(1 for sub in subscriptions if sub.get("daily_enabled", True) is not False),
                "contentEnabled": sum(1 for sub in subscriptions if sub.get("content_enabled", False) is True),
                "rows": subscription_rows,
            },
            "tests": {
                "total": len(tests),
                "recent": [{"status": row.get("status"), "createdAt": row.get("created_at"), "sentAt": row.get("sent_at")} for row in tests[:10]],
            },
            "historicalNote": "Daily push před v3.32.9 neměl per-device delivery ledger.",
        }
