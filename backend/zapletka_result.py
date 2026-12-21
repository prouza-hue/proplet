"""Validate a successful, released round before asking the ledger for the one-off award."""

import os
import unicodedata
from datetime import date
from typing import Optional

from fastapi import Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr

from backend.zapletka import PACKS, XP, published_on


class ZapletkaResult(BaseModel):
    # Server selects the account, date, issuance, reward and competition rules.
    model_config = ConfigDict(extra="forbid")
    boardId: StrictStr = Field(min_length=1, max_length=80)
    finds: list[tuple[StrictInt, StrictInt, StrictInt]] = Field(min_length=1, max_length=4)
    solution: StrictStr = Field(min_length=1, max_length=120)


def winning_selection(board: dict, result: ZapletkaResult) -> bool:
    """Check one or more exact cross-word finds and the canonical successful answer."""
    labels = board.get("forms") or {}
    if result.solution != board["answer"] and not (result.solution.strip() and labels.get(result.solution)):
        return False
    seen = set()
    for row_index, first, last in result.finds:
        if row_index in seen or not (0 <= row_index < 4 and 0 <= first < last):
            return False
        seen.add(row_index)
        row = board["rows"][row_index]
        tokens = unicodedata.normalize("NFC", row[0]).upper().split()
        indexed = [(ch, i) for i, word in enumerate(tokens) for ch in word if ch.isalpha()]
        if last >= len(indexed) or indexed[first][1] == indexed[last][1]:
            return False
        selected = "".join(ch for ch, _ in indexed[first:last + 1])
        variants = (board.get("alternatives") or {}).get(str(row_index), [])
        if selected != row[2] and selected not in variants:
            return False
    return True


def catalogue(day: date) -> dict:
    try:
        return published_on(day)
    except (ValueError, KeyError, TypeError) as exc:
        raise HTTPException(503, "Partie se právě nepodařilo načíst.") from exc


def install(ns):
    @ns["app"].post("/api/zapletka/result")
    def complete_zapletka(payload: ZapletkaResult, request: Request,
                          authorization: Optional[str] = Header(default=None)):
        if ns["VERCEL_ENV"] == "preview" or (os.getenv("VERCEL") == "1" and ns["VERCEL_ENV"] != "production"):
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
