"""Christmas content variant of the existing Prague morning notification."""
from datetime import datetime
import json
from zoneinfo import ZoneInfo

from . import zapletka


START = datetime(2026, 12, 24, 8, tzinfo=ZoneInfo("Europe/Prague"))
END = START.replace(hour=9)
DAY = START.date().isoformat()
CAMPAIGN_ID = "zapletka-vanoce-20261224"
LAUNCH_SLOTS = {"easy": (0, 2), "hard": (1, 5), "master": (0, 5)}


def in_window(now: datetime) -> bool:
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("Zápletka vyžaduje čas s časovým pásmem.")
    return START <= now < END


def release_ready() -> bool:
    """Check the same six published boards the client gets, never the full future bank."""
    try:
        data = zapletka.published_on(START.date())
    except (OSError, ValueError):
        return False
    if (data["available"] is not True or data["serverToday"] != DAY or data["latest"] != DAY
            or set(data["decks"]) != set(LAUNCH_SLOTS) or "<" in json.dumps(data["decks"])):
        return False
    for pack, slots in LAUNCH_SLOTS.items():
        boards = data["decks"][pack]
        if len(boards) != len(slots):
            return False
        for board, slot in zip(boards, slots):
            # The calendar already validates the four rows. The client also
            # rejects a whole catalogue if any prompt or master order is invalid.
            hints, answers = board.get("hints"), board.get("accept")
            if (board.get("id") != f"z-{pack}-{slot + 1:03d}" or board.get("pack") != pack
                    or board.get("sourceIndex") != slot or board.get("published") != DAY
                    or not isinstance(hints, list) or len(hints) != 3
                    or not isinstance(answers, list) or not answers):
                return False
            fields = (board.get("title"), board.get("question"), board.get("answer"), *answers, *hints)
            if not all(isinstance(value, str) and value.strip() for value in fields):
                return False
            if pack == "master":
                order = board.get("order")
                if (not isinstance(order, list) or not all(type(i) is int for i in order)
                        or sorted(order) != [0, 1, 2, 3]):
                    return False
    return True


def payload() -> dict:
    return {
        "title": "Vánoční dárek pro všechny 🎁",
        "body": "V Propletu na tebe čeká Zápletka. Čtyři věty, čtyři schovaná slova. Co je spojuje?",
        "url": "https://hrajproplet.cz/?open=zapletka&via=push-content",
        "tag": "proplet-" + CAMPAIGN_ID,
        "campaignId": CAMPAIGN_ID,
    }
