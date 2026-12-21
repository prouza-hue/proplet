"""Release check for the protected Spojky edition set. Never print puzzle text."""
from collections import Counter
import hashlib
from itertools import combinations
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend import spojky
from backend.spojky_release import KEY_NAME, PRESERVED, SEALED, TOTAL, assemble, open_suffix

DIGEST = "a77082fd0be46ef992039fc91578dc7ea3478bb15be40aeffa501d64f58cb1e8"


def check():
    legacy = json.loads(spojky.BANK.read_bytes())
    blob = spojky.BANK.with_name(SEALED).read_bytes()
    if hashlib.sha256(blob).hexdigest() != DIGEST:
        raise ValueError("Chybná verze chráněné banky Spojek.")
    key = os.environ.get(KEY_NAME)
    if not key:
        if os.environ.get("VERCEL_ENV") == "production":
            raise ValueError("Chybí nastavení produkční banky Spojek.")
        print("Spojky: verified sealed file. Private content is validated only by the release build.")
        return
    content = open_suffix(blob, key)
    bank = assemble(legacy, content)
    entries = spojky.editions_from_bank(bank)
    if len(entries) != TOTAL or len(content["specs"]) != TOTAL - PRESERVED:
        raise ValueError("Nesouhlasí počet desek Spojek.")
    for spec, edition in zip(content["specs"], entries[PRESERVED:], strict=True):
        board = edition.board
        if (any(board[k] != spec[k] for k in ("id", "start", "difficulty", "chain", "shuffle"))
                or spec["answers"] != [{k: v for k, v in answer.items() if k != "path"} for answer in board["answers"]]
                or not spojky.completed_paths(board, [a["path"] for a in board["answers"]])):
            raise ValueError("Vydání Spojek neodpovídá schválenému zadání.")
    words = set()
    pairs = set()
    slots = Counter()
    for edition in entries:
        board = edition.board
        words.update(answer["word"].upper() for answer in board["answers"])
        pairs.update(tuple(sorted(name.upper() for name in board["chain"][i:i+2])) for i in range(3))
        slots.update((i, j) for i, j in combinations(range(4), 2)
                     if abs(board["shuffle"][i] - board["shuffle"][j]) == 1)
    if len(words) != 312 or len(pairs) != 312 or sorted(slots.values()) != [52] * 6:
        raise ValueError("Neodpovídá vyvážení schválených Spojek.")
    print("Spojky: 8 preserved, 96 approved, release dates and paths verified.")


if __name__ == "__main__":
    check()
