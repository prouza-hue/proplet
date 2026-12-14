"""One private feedback campaign. Never return answers or profile information."""
from typing import Literal, Optional
from uuid import UUID

from fastapi import Header, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field


class SpojkyBallot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rating: int = Field(ge=1, le=5)
    frequency: Literal["0", "1-3", "4", "5-6", "7", "any"]
    modes: Literal["yes", "rather_yes", "varies", "rather_no", "no"]
    note: str = Field(default="", max_length=300, pattern=r"^[^\x00]*$")


class SpojkyPollCommand(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["claim", "shown", "dismiss", "submit", "adopt"]
    ticket: UUID
    guest: Optional[UUID] = None
    activity: Literal["none", "played", "completed"] = "none"
    answers: Optional[SpojkyBallot] = None


def install(app, *, auth_player, db_rpc, enforce_rate_limit, environment):
    @app.post("/api/spojky/poll")
    def spojky_poll(payload: SpojkyPollCommand, request: Request, response: Response,
                    authorization: Optional[str] = Header(default=None)):
        response.headers["Cache-Control"] = "no-store"
        if environment != "production":
            return {"state": "closed"}
        enforce_rate_limit(request, "spojky_poll", limit=60, window_seconds=3600)
        player = auth_player(authorization)["id"] if authorization else None
        adopting = payload.action == "adopt"
        if (adopting and not player) or bool(payload.guest) != (adopting or not player):
            raise HTTPException(400, "Chybí nebo nesouhlasí identita hráče")
        if (payload.action == "submit") != (payload.answers is not None):
            raise HTTPException(400, "Neplatné odpovědi")
        result = db_rpc("proplet_spojky_poll_v1", {
            "p_player": player, "p_guest": str(payload.guest) if payload.guest else None,
            "p_ticket": str(payload.ticket), "p_action": payload.action, "p_local": payload.activity,
            "p_answers": payload.answers.model_dump() if payload.answers else None,
        })
        if not isinstance(result, dict) or result.get("state") not in {
                "ok", "closed", "busy", "claimed", "seen", "ineligible", "missing"}:
            raise HTTPException(409, "Anketu nelze uložit")
        if result["state"] == "claimed":
            return {"state": "claimed", "endsAt": result["endsAt"]}
        return {"state": result["state"]}
