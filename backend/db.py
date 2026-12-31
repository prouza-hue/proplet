"""Small, injectable PostgREST/RPC transport for the Proplet API.

No domain decisions live here.  The optional dependency injection hooks let
``server.py`` retain its historical monkeypatch/re-export contract while the
actual HTTP transport is isolated and directly characterizable.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Any, Callable, Optional

import httpx
from fastapi import HTTPException

from .config import settings, monthly_preview_qa_enabled
from . import measurement, postgres_rpc
from .referrals import signup_invite


logger = logging.getLogger("proplet")
DEFAULT_HTTP_CLIENT = httpx.Client(
    timeout=12.0,
    limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
)


def _values(
    supabase_url: Optional[str],
    supabase_secret_key: Optional[str],
) -> tuple[str, str]:
    return (
        settings.supabase_url if supabase_url is None else supabase_url,
        settings.supabase_secret_key if supabase_secret_key is None else supabase_secret_key,
    )


def supabase_ready(supabase_url: Optional[str] = None, supabase_secret_key: Optional[str] = None) -> bool:
    url, key = _values(supabase_url, supabase_secret_key)
    return bool(url and key)


def supabase_headers(supabase_secret_key: Optional[str] = None) -> dict[str, str]:
    """Build server-only Supabase headers for current and legacy keys."""
    _, secret_key = _values(None, supabase_secret_key)
    headers = {
        "apikey": secret_key,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    if secret_key.count(".") == 2 and secret_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {secret_key}"
    return headers


def db_request(
    method: str,
    table: str,
    *,
    params=None,
    body=None,
    prefer=None,
    supabase_url: Optional[str] = None,
    supabase_secret_key: Optional[str] = None,
    http_client=None,
):
    url_base, secret_key = _values(supabase_url, supabase_secret_key)
    if not supabase_ready(url_base, secret_key):
        raise HTTPException(503, "Supabase ještě není připojený")
    headers = supabase_headers(secret_key)
    if monthly_preview_qa_enabled(url_base):
        headers["X-Proplet-Monthly-Preview"] = "codex/monthly-competition-202611"
    if str(method).upper() == "POST" and table == "players":
        # Server-owned provenance for the atomic account-created DB trigger.
        # Never forward arbitrary browser headers or OAuth/user profile data.
        headers["X-Proplet-Signup-Environment"] = settings.vercel_env or "local"
        headers["X-Proplet-Signup-Version"] = settings.app_version
        referral_code = signup_invite.get()
        if referral_code:
            headers["X-Proplet-Referral-Invite"] = referral_code
        provenance=measurement.context.get() or {}
        details=provenance.get('_event_context',{})
        headers['X-Proplet-Signup-Test']='1' if provenance.get('is_test') else '0'
        headers['X-Proplet-Signup-Release']=provenance.get('client_release','legacy')
        headers['X-Proplet-Signup-Onboarding']=provenance.get('onboarding_version','legacy')
        if details.get('creation_source')=='first_steps_v1' and details.get('first_steps_run_id'):
            headers['X-Proplet-Signup-Source']='first_steps_v1'
            headers['X-Proplet-Signup-Run']=details['first_steps_run_id']
    if prefer:
        headers["Prefer"] = prefer
    url = f"{url_base}/rest/v1/{table}"
    client = http_client or DEFAULT_HTTP_CLIENT
    method = str(method).upper()

    def send():
        return client.request(method, url, params=params, json=body, headers=headers)

    # Only the existing UUID-backed queue paths request duplicate suppression.
    queued_event_write = (
        method == "POST"
        and table == "product_events"
        and "resolution=ignore-duplicates" in (prefer or "").split(",")
    )
    event_rows = body if isinstance(body, list) else [body]
    stable_event_ids = queued_event_write and bool(event_rows) and all(
        isinstance(row, dict) and isinstance(row.get("id"), str) and bool(row["id"])
        for row in event_rows
    )

    retried = False
    try:
        response = send()
    except httpx.HTTPError as exc:
        if method != "GET":
            raise HTTPException(503, "Databáze je momentálně nedostupná") from exc
        # Reads are idempotent. One immediate retry covers a dropped pooled
        # connection without risking a duplicated write or RPC side effect.
        logger.warning("Supabase read transport retry table=%s", table)
        retried = True
        try:
            response = send()
        except httpx.HTTPError as retry_exc:
            raise HTTPException(503, "Databáze je momentálně nedostupná") from retry_exc
    if method == "GET" and not retried and response.status_code >= 500:
        logger.warning("Supabase read status retry table=%s status=%s", table, response.status_code)
        retried = True
        try:
            response = send()
        except httpx.HTTPError as exc:
            raise HTTPException(503, "Databáze je momentálně nedostupná") from exc
    if (method == "GET" or (queued_event_write and stable_event_ids)) and not retried and response.status_code == 401:
        try:
            auth_error = response.json()
        except Exception:
            auth_error = {}
        if (
            isinstance(auth_error, dict)
            and isinstance(auth_error.get("code"), str)
            and auth_error.get("code") in {"PGRST301", "PGRST303"}
            and auth_error.get("message") == "JWT issued at future"
        ):
            # Opaque secret keys are exchanged for a JWT by Supabase's gateway.
            # PostgREST can briefly validate that token against a stale clock.
            # Retry once on the same connection without changing credentials.
            # The only eligible write carries stable event IDs and an explicit
            # duplicate-ignore preference; an ambiguous write failure is never retried.
            logger.warning("Supabase %s JWT timing retry table=%s status=401",
                           "read" if method == "GET" else "queued event", table)
            time.sleep(1.0)
            try:
                response = send()
            except httpx.HTTPError as exc:
                raise HTTPException(503, "Databáze je momentálně nedostupná") from exc
    if response.status_code >= 400:
        internal_detail = "database error"
        try:
            payload = response.json()
            internal_detail = payload.get("message") or payload.get("hint") or internal_detail
        except Exception:
            pass
        logger.warning(
            "Supabase request failed method=%s table=%s status=%s detail=%s",
            method,
            table,
            response.status_code,
            str(internal_detail)[:300],
        )
        if response.status_code == 409:
            raise HTTPException(409, "Konflikt při ukládání dat")
        # A PostgREST 401 here concerns our database credentials, not the
        # player's event. Keep UUID-backed events queued for later delivery
        # instead of returning 400 (discard), even after a failed timing retry.
        queued_event_unavailable = queued_event_write and response.status_code in {401, 408, 429}
        if response.status_code >= 500 or queued_event_unavailable:
            raise HTTPException(503, "Databáze je momentálně nedostupná")
        raise HTTPException(400, "Data se nepodařilo zpracovat")
    if not response.content:
        return []
    return response.json()


def db_select(
    table: str,
    request_fn: Optional[Callable[..., Any]] = None,
    /,
    *,
    columns: str = "*",
    **filters,
):
    requester = request_fn or db_request
    params = {"select": columns}
    for key, value in filters.items():
        if value is not None:
            params[key] = f"eq.{value}"
    # Account history must be complete: PostgREST otherwise silently caps reads.
    # Keep point lookups and public/bounded ranking queries unchanged.
    player_history = table in {"results", "account_rewards", "streak_rescues"} and set(params) == {"select", "player_id"}
    board_reward_history = (table == "account_rewards" and set(params) == {"select", "player_id", "puzzle_id"}
                            and (columns == "*" or "id" in columns.split(",")))
    if board_reward_history and isinstance(filters["puzzle_id"], tuple):
        # Bound the URL and permit only plain PostgREST list members. Unknown
        # historical IDs retain the full paginated read for this player.
        ids = filters["puzzle_id"]
        if 2 <= len(ids) <= 10 and all(isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", v) for v in ids):
            params["puzzle_id"] = "in.(" + ",".join(ids) + ")"
        else:
            del params["puzzle_id"]
    if player_history or board_reward_history:
        params.update({"order": "id.asc", "limit": "1000"})
        rows = []
        while True:
            page = requester("GET", table, params=dict(params))
            if not page:
                return rows
            cursor = str(page[-1]["id"])
            if params.get("id") == f"gt.{cursor}":
                raise HTTPException(502, "Account history pagination did not advance")
            rows.extend(page)
            # Continue even after a short page (the configured server cap may
            # be lower than 1000). Stable primary-key cursors avoid offset drift.
            params["id"] = f"gt.{cursor}"
    return requester("GET", table, params=params)


def db_select_all(table: str, request_fn: Optional[Callable[..., Any]] = None, /, **filters):
    """Read complete analytics/admin datasets past PostgREST's 1,000-row page."""
    requester = request_fn or db_request
    rows: list[dict] = []
    page_size = 1000
    offset = 0
    while True:
        params = {"select": "*", "limit": str(page_size), "offset": str(offset)}
        for key, value in filters.items():
            if value is not None:
                params[key] = f"eq.{value}"
        page = requester("GET", table, params=params)
        rows.extend(page)
        if len(page) < page_size:
            return rows
        offset += page_size


def db_select_bounded(
    table: str,
    request_fn: Optional[Callable[..., Any]] = None,
    /,
    *,
    columns: str = "*",
    filters: Optional[dict[str, str]] = None,
    order: Optional[str] = None,
    max_rows: int = 5000,
):
    """Read an explicitly scoped PostgREST result with a hard transfer cap.

    ``filters`` contains complete PostgREST operators (for example ``eq.daily``
    or ``gte.2026-08-31T00:00:00Z``).  Fetching one extra row lets callers fail
    closed instead of silently returning a truncated ranking/admin result.
    """
    if not 1 <= max_rows <= 20_000:
        raise ValueError("max_rows must be between 1 and 20000")
    requester = request_fn or db_request
    rows: list[dict] = []
    offset = 0
    while len(rows) <= max_rows:
        remaining = max_rows + 1 - len(rows)
        page_size = min(1000, remaining)
        params = {
            "select": columns,
            "limit": str(page_size),
            "offset": str(offset),
        }
        if order:
            params["order"] = order
        params.update(filters or {})
        page = requester("GET", table, params=params)
        if not isinstance(page, list):
            raise HTTPException(503, "Databáze vrátila neplatný formát")
        rows.extend(page)
        if len(rows) > max_rows:
            logger.warning(
                "Bounded query exceeded table=%s max_rows=%s filters=%s",
                table,
                max_rows,
                sorted((filters or {}).keys()),
            )
            raise HTTPException(503, "Datový dotaz překročil bezpečný limit")
        if len(page) < page_size:
            return rows
        offset += page_size
    raise HTTPException(503, "Datový dotaz překročil bezpečný limit")


def db_insert(table: str, row: dict, request_fn: Optional[Callable[..., Any]] = None, /):
    requester = request_fn or db_request
    rows = requester("POST", table, body=row, prefer="return=representation")
    return rows[0] if rows else row


def db_upsert_push_subscription(
    row: dict,
    rpc_fn: Optional[Callable[..., Any]] = None,
    /,
):
    """Atomically create or refresh one browser endpoint without changing its id."""
    rpc = rpc_fn or db_rpc
    result = rpc("proplet_upsert_push_subscription", {
        "p_endpoint": row["endpoint"],
        "p_player_id": row.get("player_id"),
        "p_anonymous_id": row.get("anonymous_id"),
        "p_p256dh": row["p256dh"],
        "p_auth": row["auth"],
        "p_user_agent": row.get("user_agent"),
        "p_daily_enabled": bool(row.get("daily_enabled", True)),
        "p_content_enabled": bool(row.get("content_enabled", True)),
    })
    if isinstance(result, list) and result:
        return result[0]
    if isinstance(result, dict):
        return result
    raise HTTPException(503, "Registraci upozornění se nepodařilo potvrdit")


def db_update(
    table: str,
    filters: dict,
    values: dict,
    request_fn: Optional[Callable[..., Any]] = None,
    /,
):
    requester = request_fn or db_request
    params = {key: f"eq.{value}" for key, value in filters.items()}
    return requester("PATCH", table, params=params, body=values, prefer="return=representation")


def db_delete(table: str, request_fn: Optional[Callable[..., Any]] = None, /, **filters):
    requester = request_fn or db_request
    params = {key: f"eq.{value}" for key, value in filters.items() if value is not None}
    return requester("DELETE", table, params=params, prefer="return=representation")


def xp_economy_migrated(
    targets: dict[str, int],
    returning_bonus_xp: int,
    request_fn: Optional[Callable[..., Any]] = None,
    /,
) -> bool:
    """Check that every positive Free reward uses the current XP economy."""
    requester = request_fn or db_request
    for table in ("results", "free_slot_rewards"):
        for difficulty, target in targets.items():
            params = {
                "select": "id,points",
                "difficulty": f"eq.{difficulty}",
                "points": (
                    f"not.in.({target},{target + returning_bonus_xp})"
                    if table == "results"
                    else f"neq.{target}"
                ),
                "order": "points.desc",
                "limit": "1",
            }
            if table == "results":
                params["mode"] = "eq.free"
            rows = requester("GET", table, params=params)
            if rows and int(rows[0].get("points") or 0) > 0:
                return False
    return True


def db_rpc(
    function: str,
    body: Optional[dict] = None,
    *,
    supabase_url: Optional[str] = None,
    supabase_secret_key: Optional[str] = None,
    http_client=None,
    httpx_client_factory: Callable[..., Any] = httpx.Client,
    error_mapper: Optional[Callable[[int, dict], Optional[HTTPException]]] = None,
):
    url_base, secret_key = _values(supabase_url, supabase_secret_key)
    if not supabase_ready(url_base, secret_key):
        raise HTTPException(503, "Supabase ještě není připojený")
    try:
        direct = postgres_rpc.try_execute(function, body or {}, url_base)
    except Exception as exc:
        status, payload = postgres_rpc.error_payload(exc)
        if payload.get("code") == "PT410":
            raise HTTPException(410, "Playtest skončil nebo není otevřený.") from exc
        if payload.get("code") == "PT422":
            raise HTTPException(422, "Nejdřív dokonči desku a vyplň obě hodnocení.") from exc
        if error_mapper:
            mapped = error_mapper(status, payload)
            if mapped is not None:
                raise mapped from exc
        raise HTTPException(503 if status >= 500 else 400, "Bezpečnostní služba databáze není připravená") from exc
    if direct is not postgres_rpc.UNAVAILABLE:
        return direct
    headers = supabase_headers(secret_key)
    if monthly_preview_qa_enabled(url_base):
        headers["X-Proplet-Monthly-Preview"] = "codex/monthly-competition-202611"
    url = f"{url_base}/rest/v1/rpc/{function}"
    client = http_client or DEFAULT_HTTP_CLIENT
    try:
        response = client.post(url, json=body or {}, headers=headers)
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Databáze je momentálně nedostupná") from exc
    if response.status_code == 401:
        # Supabase can transiently reject a newly propagated/rotated secret on one
        # gateway node. A 401 is returned before PostgREST executes the function, so
        # one fresh-connection retry cannot duplicate the RPC side effect.
        logger.warning("Supabase RPC auth retry function=%s status=401", function)
        retry_headers = {**headers, "Connection": "close"}
        try:
            with httpx_client_factory(timeout=12.0) as retry_client:
                response = retry_client.post(url, json=body or {}, headers=retry_headers)
        except httpx.HTTPError as exc:
            raise HTTPException(503, "Databáze je momentálně nedostupná") from exc
    if response.status_code >= 400:
        try:
            error_payload = response.json()
        except Exception:
            error_payload = {}
        logger.warning("Supabase RPC failed function=%s status=%s", function, response.status_code)
        if function in {'proplet_mozkokalypsa2_open','proplet_mozkokalypsa2_event',
                        'proplet_mozkokalypsa3_open','proplet_mozkokalypsa3_event'}:
            code=error_payload.get('code') if isinstance(error_payload,dict) else None
            if code=='PT410':raise HTTPException(410,'Playtest skončil nebo není otevřený.')
            if code=='PT422':raise HTTPException(422,'Nejdřív dokonči desku a vyplň obě hodnocení.')
        if error_mapper:
            mapped = error_mapper(response.status_code, error_payload if isinstance(error_payload, dict) else {})
            if mapped is not None:
                raise mapped
        raise HTTPException(503 if response.status_code >= 500 else 400, "Bezpečnostní služba databáze není připravená")
    if not response.content:
        return None
    return response.json()

