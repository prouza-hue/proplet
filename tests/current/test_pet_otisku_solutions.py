"""The deployable Python function must validate the same boards as the static CDN."""
import json
import re
from pathlib import Path

from backend.pet_otisku import edition_solutions, solutions


def main():
    bank = Path(__file__).resolve().parents[2] / "public/app/content/pet-otisku.json"
    boards = json.loads(bank.read_text(encoding="utf8"))["boards"]
    assert [b["id"] for b in boards] == [f"otisk-2026-11-{n:02}" for n in range(1, 6)]
    assert solutions() == {b["id"]: [a["path"] for a in b["answers"]] for b in boards}
    public = bank.parents[2]
    game = (public / "app/game/pet-otisku.js").read_text(encoding="utf8")
    shell = (public / "sw.js").read_text(encoding="utf8")
    for edition in ("2026-12", "2027-01"):
        boards = json.loads((bank.parent / f"{edition}.json").read_text(encoding="utf8"))["boards"]
        assert [b["id"] for b in boards] == [f"otisk-{edition}-{n:02}" for n in range(1, 6)]
        assert edition_solutions(edition) == {b["id"]: [a["path"] for a in b["answers"]] for b in boards}
        bank_url = re.search(rf"bank: '(/app/content/{edition}\.json\?v=[^']+)'", game)
        assert bank_url, f"The {edition} bank requires a cache revision."
        assert f"'{bank_url.group(1)}'" in shell, "The PWA must preload the same bank as the game."
    print("PASS all five published boards match server validation paths")


if __name__ == "__main__":
    main()
