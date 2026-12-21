"""Reconstruct the served Spojky calendar without publishing its new puzzles.

The legacy files also serve as reproducible fixtures for public CI. A deployed
client must never get a retired puzzle under the ID of a redesigned edition.
"""
from __future__ import annotations

import base64
from datetime import date
import gzip
import json
import os
from pathlib import Path


KEY_NAME = "PROPLET_SPOJKY_20261222_KEY"
SEALED = "spojky_release_20261222.enc"
CONTEXT = b"proplet/spojky/20261222/v1"
PRESERVED_THROUGH = "2026-12-22"
FIRST_REWORKED = "2026-12-24"
PRESERVED = 8
TOTAL = 104


def open_suffix(blob: bytes, encoded_key: str) -> dict:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    try:
        key = base64.b64decode(encoded_key, validate=True)
        if len(key) != 32 or len(blob) < 28:
            raise ValueError
        data = AESGCM(key).decrypt(blob[:12], blob[12:], CONTEXT)
        value = json.loads(gzip.decompress(data))
    except (InvalidTag, ValueError, OSError, EOFError):
        raise ValueError("Chybí platné vydání Spojek.") from None
    if not isinstance(value, dict) or value.get("preservedThrough") != PRESERVED_THROUGH:
        raise ValueError("Nesouhlasí datum chráněné části Spojek.")
    return value


def assemble(legacy: dict, private: dict) -> dict:
    original = legacy["boards"]
    next_boards = private["boards"]
    if (len(original) != TOTAL or len(next_boards) != TOTAL - PRESERVED
            or original[PRESERVED - 1]["start"] != PRESERVED_THROUGH
            or original[PRESERVED]["start"] != FIRST_REWORKED
            or private["launchDate"] != legacy["launchDate"]):
        raise ValueError("Nesouhlasí rozvrh Spojek.")
    for previous, candidate in zip(original[PRESERVED:], next_boards, strict=True):
        if (previous["id"], previous["start"]) != (candidate["id"], candidate["start"]):
            raise ValueError("Nesouhlasí identita vydání Spojek.")
        weekday = date.fromisoformat(candidate["start"]).weekday()
        if candidate.get("difficulty") != {0: "easy", 1: "medium", 3: "medium", 5: "hard"}[weekday]:
            raise ValueError("Nesouhlasí obtížnost vydání Spojek.")
    return {**legacy, "boards": original[:PRESERVED] + next_boards}


def load_bank(path: Path) -> dict:
    base = json.loads(path.read_bytes())
    key = os.environ.get(KEY_NAME)
    if key:
        return assemble(base, open_suffix(path.with_name(SEALED).read_bytes(), key))
    if os.environ.get("VERCEL_ENV") == "production":
        raise ValueError("Produkce vyžaduje chráněné vydání Spojek.")
    if os.environ.get("VERCEL") == "1" or os.environ.get("VERCEL_ENV") == "preview":
        # The old future designs must never become playable via a stale preview
        # linked to live accounts. Leave only the protected historical editions.
        return {**base, "boards": base["boards"][:PRESERVED]}
    return base
