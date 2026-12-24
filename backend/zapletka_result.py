"""Validate released Zápletka rounds. Only /result can request a one-off award."""

import os
from datetime import date
from typing import Optional

from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr

from backend.zapletka import PACKS, XP, published_on
from backend.zapletka_progress import (
    ProgressRoute, ZapletkaSync, published_progress, selected_words, uploads, valid_solution,
)


class ZapletkaResult(BaseModel):
    # Server selects the account, date, issuance, reward and competition rules.
    model_config = ConfigDict(extra="forbid")
    boardId: StrictStr = Field(min_length=1, max_length=80)
    finds: list[tuple[StrictInt, StrictInt, StrictInt]] = Field(min_length=1, max_length=4)
    solution: StrictStr = Field(min_length=1, max_length=120)


def winning_selection(board: dict, result: ZapletkaResult) -> bool:
    """Check one or more exact cross-word finds and the canonical successful answer."""
    return valid_solution(board, result.solution) and bool(selected_words(board, result.finds))


def catalogue(day: date) -> dict:
    try:
        return published_on(day)
    except (ValueError, KeyError, TypeError) as exc:
        raise HTTPException(503, "Partie se právě nepodařilo načíst.") from exc


def install(ns):
    def preview():
        return ns["VERCEL_ENV"] == "preview" or (os.getenv("VERCEL") == "1" and ns["VERCEL_ENV"] != "production")

    @ns["app"].post("/api/zapletka/result")
    def complete_zapletka(payload: ZapletkaResult, request: Request,
                          authorization: Optional[str] = Header(default=None)):
        if preview():
            raise HTTPException(403, "Tento náhled nepřipisuje XP.")
        ns["enforce_rate_limit"](request, "zapletka_result", limit=120, window_seconds=3600)
        player = ns["auth_player"](authorization)
        today = ns["datetime"].now(ns["TZ"]).date()
        decks = catalogue(today)["decks"]
        board = next((b for pack in PACKS for b in decks[pack] if b["id"] == payload.boardId), None)
        if board is None:
            raise HTTPException(404, "Tato Zápletka ještě nevyšla.")
        if not winning_selection(board, payload):
            raise HTTPException(422, "Pro připsání XP chybí správný nález a rozuzlení.")
        receipt = ns["db_rpc"]("proplet_zapletka_award_v1", {
            "p_player": player["id"], "p_board": payload.boardId,
        })
        if (not isinstance(receipt, dict) or receipt.get("boardId") != payload.boardId
                or type(receipt.get("newlyGranted")) is not bool
                or not isinstance(receipt.get("grantedAt"), str)
                or receipt.get("points") != XP[board["pack"]]
                or receipt.get("monthlyEditionPoints") not in (0, 20)):
            raise HTTPException(503, "Odměnu se zatím nepodařilo ověřit.")
        return JSONResponse({k: receipt[k] for k in (
            "boardId", "newlyGranted", "points", "grantedAt", "monthlyEditionPoints"
        )}, headers={"Cache-Control": "private, no-store"})

    def sync_zapletka(payload: ZapletkaSync, request: Request,
                      authorization: Optional[str] = Header(default=None)):
        if preview():
            raise HTTPException(403, "Tento náhled nesynchronizuje Zápletku.")
        ns["enforce_rate_limit"](request, "zapletka_progress", limit=900, window_seconds=3600)
        player = ns["auth_player"](authorization)
        today = ns["datetime"].now(ns["TZ"]).date()
        decks = catalogue(today)["decks"]
        boards = {b["id"]: b for pack in PACKS for b in decks[pack]}
        result = ns["db_rpc"]("proplet_zapletka_progress_v1", {
            "p_player": player["id"], "p_rounds": uploads(payload.rounds, boards),
        })
        return JSONResponse(published_progress(result, boards, today, ns["TZ"]),
                            headers={"Cache-Control": "private, no-store"})

    ns["app"].router.add_api_route("/api/zapletka/progress", sync_zapletka,
                                   methods=["POST"], route_class_override=ProgressRoute)
