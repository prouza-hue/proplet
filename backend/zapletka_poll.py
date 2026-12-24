"""Private Zápletka survey. PostgreSQL owns eligibility, ticket state and campaign time."""

import re
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from fastapi import Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field


class ZapletkaBallot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rating: int = Field(ge=1, le=5)
    difficulty: int = Field(ge=1, le=5)
    frequency: Literal["daily", "alternate", "twice_weekly", "weekly", "never", "any"]
    note: str = Field(default="", max_length=300, pattern=r"^[^\x00]*$")


class ZapletkaPollCommand(BaseModel, extra="forbid"):
    action: Literal["claim", "shown", "dismiss", "submit", "adopt"]
    ticket: UUID
    guest: Optional[UUID] = None
    activity: Literal["none", "completed"] = "none"
    answers: Optional[ZapletkaBallot] = None


class _PollRoute(APIRoute):
    """Keep rejected ballots out of FastAPI's default validation response."""
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def private(request):
            try:
                response = await handler(request)
            except RequestValidationError:
                response = JSONResponse({"detail": "Neplatné údaje pro anketu."}, status_code=422)
            except HTTPException as error:
                # Preserve throttling and auth challenges, never reflect a rejected note.
                headers = {k: v for k, v in (error.headers or {}).items()
                           if k.lower() in ("retry-after", "www-authenticate")}
                response = JSONResponse({"detail": "Anketu se nepodařilo uložit."},
                                        status_code=error.status_code, headers=headers)
            response.headers["Cache-Control"] = "no-store"
            return response

        return private


def _receipt(result):
    state = result.get("state") if isinstance(result, dict) else None
    if state in ("ok", "closed", "busy", "seen", "ineligible", "missing"):
        return {"state": state}
    if state != "claimed":
        raise HTTPException(409)
    end = result.get("endsAt")
    if not isinstance(end, str) or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})", end):
        raise HTTPException(409)
    try:
        datetime.fromisoformat(end)
    except ValueError:
        raise HTTPException(409) from None
    return {"state": state, "endsAt": end}


def install(app, *, auth_player, db_rpc, enforce_rate_limit, environment):
    def zapletka_poll(payload: ZapletkaPollCommand, request: Request,
                      authorization: Optional[str] = Header(default=None)):
        if environment != "production":
            return {"state": "closed"}
        enforce_rate_limit(request, "zapletka_poll", limit=60, window_seconds=3600)
        player = None
        if authorization is not None:
            player = auth_player(authorization).get("id")
            if not player:
                raise HTTPException(401)
        # A guest ticket can follow its holder into a signed-in account only
        # through adopt. The RPC matches the ticket to the original guest.
        adopting = payload.action == "adopt"
        if (adopting and not player) or bool(payload.guest) != (adopting or not player):
            raise HTTPException(400)
        if (payload.action == "submit") != (payload.answers is not None):
            raise HTTPException(400)
        return _receipt(db_rpc("proplet_zapletka_poll_v1", {
            "p_player": player, "p_guest": str(payload.guest) if payload.guest else None,
            "p_ticket": str(payload.ticket), "p_action": payload.action, "p_local": payload.activity,
            "p_answers": payload.answers.model_dump() if payload.answers else None,
        }))

    app.router.add_api_route("/api/zapletka/poll", zapletka_poll,
                             methods=["POST"], route_class_override=_PollRoute)
