"""Open the approved Daily continuation only in server memory."""
import base64
from datetime import timedelta
import gzip
import json
import os
from pathlib import Path

from backend.dated_daily import DailyPackInvalid, DatedDaily


KEY_NAME = "PROPLET_DAILY_2027_H1_KEY"
SEALED = "daily_gen6_2027h1.enc"
CONTEXT = b"proplet/daily/2027h1/v1"


def open_extension(data: bytes, encoded_key: str) -> dict:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    try:
        key = base64.b64decode(encoded_key, validate=True)
        if len(key) != 32 or len(data) < 28:
            raise ValueError
        compressed = AESGCM(key).decrypt(data[:12], data[12:], CONTEXT)
        return json.loads(gzip.decompress(compressed))
    except (InvalidTag, ValueError, OSError, EOFError):
        raise DailyPackInvalid("Cannot open sealed Daily extension") from None


def load_bank(base_path: Path, *, required: bool = False) -> DatedDaily:
    base = json.loads(base_path.read_bytes())
    history = DatedDaily(base)
    secret = os.environ.get(KEY_NAME)
    if not secret:
        if required:
            raise DailyPackInvalid("Missing production Daily key")
        return history

    tail = open_extension(base_path.with_name(SEALED).read_bytes(), secret)
    extra = DatedDaily(tail)
    if (extra.cutover != history.active_until + timedelta(days=1)
            or extra.bank_version != history.bank_version
            or base["puzzles"].keys() & tail["puzzles"].keys()):
        raise DailyPackInvalid("Daily extension does not follow the existing bank")
    return DatedDaily({
        **base,
        "activeUntil": tail["activeUntil"],
        "bindings": base["bindings"] + tail["bindings"],
        "puzzles": {**base["puzzles"], **tail["puzzles"]},
    })
