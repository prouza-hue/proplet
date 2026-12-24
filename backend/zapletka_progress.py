"""Canonical progress for released Zápletka boards. This path never grants XP."""

import unicodedata
from datetime import datetime
from typing import Annotated

from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field, StrictBool, StrictInt, StrictStr

from backend.zapletka import XP


class ProgressRoute(APIRoute):
    """Keep rejected guesses and unexpected fields out of FastAPI's 422 body."""
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request):
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(422, "Neplatný postup Zápletky.") from None

        return handle


Row = Annotated[StrictInt, Field(ge=0, le=3)]
Letter = Annotated[StrictInt, Field(ge=0, le=79)]
Pad = Annotated[list[Letter], Field(max_length=80)]
Revision = Annotated[StrictInt, Field(le=9_007_199_254_740_991)]
BoardId = Annotated[StrictStr, Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,79}$", max_length=80)]


class ZapletkaWinAt(BaseModel, extra="forbid"):
    early: StrictBool
    found: StrictInt = Field(ge=1, le=4)
    assisted: StrictBool


class _PlayState(BaseModel, extra="forbid"):
    h: list[Row] = Field(min_length=5, max_length=5)
    blocked: StrictInt = Field(ge=0, le=4)
    blockedRows: list[Row] = Field(max_length=4)
    guesses: StrictInt = Field(ge=0, le=2_147_483_647)
    pad: list[Pad] = Field(min_length=4, max_length=4)
    groups: list[Row] = Field(max_length=4)
    winAt: ZapletkaWinAt | None = None


class ZapletkaSave(_PlayState):
    boardId: BoardId
    revision: Revision = Field(ge=0)
    finds: list[tuple[Row, StrictInt, StrictInt]] = Field(max_length=4)
    solution: StrictStr | None = Field(default=None, min_length=1, max_length=120)


class ZapletkaSync(BaseModel, extra="forbid"):
    rounds: list[ZapletkaSave] = Field(max_length=32)


def valid_solution(board, solution):
    labels = board.get("forms")
    return solution == board["answer"] or bool(solution.strip() and isinstance(labels, dict) and labels.get(solution))


def valid_word(board, index, word):
    alternatives = board.get("alternatives")
    variants = alternatives.get(str(index)) if isinstance(alternatives, dict) else None
    return word == board["rows"][index][2] or (isinstance(variants, list) and word in variants)


def selected_words(board, finds):
    """Use the same NFC letter offsets and word boundaries for progress and XP."""
    solved = {}
    for row_index, first, last in finds:
        key = str(row_index)
        if key in solved or not (0 <= row_index < 4 and 0 <= first < last):
            return None
        row = board["rows"][row_index]
        tokens = unicodedata.normalize("NFC", row[0]).upper().split()
        indexed = [(ch, i) for i, word in enumerate(tokens) for ch in word if ch.isalpha()]
        if last >= len(indexed) or indexed[first][1] == indexed[last][1]:
            return None
        selected = "".join(ch for ch, _ in indexed[first:last + 1])
        if not valid_word(board, row_index, selected):
            return None
        solved[key] = selected
    return solved


class _Round(_PlayState):
    solved: dict[StrictStr, StrictStr] = Field(max_length=4)
    first: StrictBool
    win: StrictBool
    alt: StrictStr = Field(max_length=120, pattern=r"^[^<>]*$")

    def checked(self, board):
        # Also validate the merged RPC state, including legacy wins without winAt.
        found = len(self.solved)
        if not self.first or not len(self.blockedRows) <= self.blocked <= found:
            raise ValueError
        for key, word in self.solved.items():
            if (key not in ("0", "1", "2", "3") or not word.isalpha() or len(word) > 80
                    or not valid_word(board, int(key), word)):
                raise ValueError
        for indices in (self.groups, self.blockedRows):
            if len(set(indices)) != len(indices) or any(str(i) not in self.solved for i in indices):
                raise ValueError
        for i, order in enumerate(self.pad):
            if len(set(order)) != len(order) or any(n >= len(self.solved.get(str(i), "")) for n in order):
                raise ValueError
        if self.win and (not found or not self.guesses):
            raise ValueError
        if self.alt and (not self.win or self.alt == board["answer"] or not valid_solution(board, self.alt)):
            raise ValueError
        if "winAt" in self.model_fields_set:
            at = self.winAt
            if not self.win or not at or at.found > found or at.early != (at.found < 4):
                raise ValueError
        return self.model_dump(exclude_none=True)


def uploads(saves, boards):
    rows = []
    seen = set()
    for save in saves:
        board = boards.get(save.boardId)
        if board is None:
            raise HTTPException(404, "Tato Zápletka ještě nevyšla.")
        try:
            solved = selected_words(board, save.finds)
            if solved is None or save.boardId in seen:
                raise ValueError
            seen.add(save.boardId)
            win = "solution" in save.model_fields_set
            if win and (not save.solution or not valid_solution(board, save.solution)):
                raise ValueError
            # Only a verified alternate label belongs in the round. Never send
            # raw guesses, positional proofs or the standard answer to storage.
            alt = save.solution if win and save.solution != board["answer"] else ""
            state = save.model_dump(include=set(_PlayState.model_fields), exclude_unset=True)
            value = _Round(**state, first=True, win=win, alt=alt, solved=solved).checked(board)
            rows.append({"boardId": save.boardId, "revision": save.revision, "round": value})
        except ValueError:
            raise HTTPException(422, "Neplatný postup Zápletky.") from None
    return rows


class _Stored(BaseModel):
    boardId: BoardId
    revision: Revision = Field(ge=1)
    round: _Round


class _Award(BaseModel):
    boardId: BoardId
    newlyGranted: StrictBool
    points: StrictInt
    monthlyEditionPoints: StrictInt
    grantedAt: StrictStr = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$")


def published_progress(result, boards, today, tz):
    """Keep the RPC's resume order. Unknown or unpublished IDs never leave the server."""
    clean = {"rounds": [], "awards": []}
    try:
        for key in clean:
            if not isinstance(result[key], list):
                raise ValueError
            seen = set()
            for entry in result[key]:
                board_id = entry["boardId"]
                if board_id not in boards:
                    continue
                if board_id in seen:
                    raise ValueError
                seen.add(board_id)
                board = boards[board_id]
                if key == "rounds":
                    row = _Stored.model_validate(entry)
                    clean[key].append({"boardId": board_id, "revision": row.revision, "round": row.round.checked(board)})
                else:
                    award = _Award.model_validate(entry)
                    day = datetime.fromisoformat(award.grantedAt).astimezone(tz).date()
                    if (award.newlyGranted or award.points != XP[board["pack"]]
                            or award.monthlyEditionPoints not in (0, 20)
                            or not board["published"] <= day.isoformat() <= today.isoformat()):
                        raise ValueError
                    clean[key].append(award.model_dump())
    except (ValueError, KeyError, TypeError, OverflowError):
        raise HTTPException(503, "Postup Zápletky se nepodařilo načíst.") from None
    return clean
