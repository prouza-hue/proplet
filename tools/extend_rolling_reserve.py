"""Append complete, reviewed Gen6 Mondays to the private rolling reserve.

python -m tools.extend_rolling_reserve --weeks 1 --verified-dir ../weekly-build

Use six <difficulty>.json arrays in release order, with Gen6 manufacture evidence
and final g6-weekly-<iso-week>-<slot> IDs (1–18 in catalog order). Profile
ordinals start at 1 per row in this edition. The separate editorial and solver
receipt is content/gen6/weekly-<first Monday YYYY-MM-DD>/verification.json.
By default only validate. Pass --apply to update the reserve and its manifest.
"""
import argparse
from datetime import date, timedelta
import json
from pathlib import Path

from proplet_content.io import atomic_write_bytes
from tools.daily_specials.independent import check
from tools.free_expansion.integrate import digest, encoded, read, record_bytes
from tools.winter import mk
from tools.winter.catalog import (ROOT, DIFFICULTIES, WEEKLY, ExpansionCatalog,
                                  ExpansionExposure, profile_for)
from tools.winter.integrate import ROLLING, require, reserved_levels
from tools.winter.manufacture import accept


def reviewed_inputs(directory, verification, weeks):
    require(1 <= weeks <= 26, "Supply 1–26 additional weeks")
    require(verification.get("allPassed") is True and verification.get("editorialApproved") is True,
            "Missing solver verification or editorial approval")
    inputs = {}
    for d in DIFFICULTIES:
        row = read(directory / f"{d}.json")
        require(isinstance(row, list) and len(row) == WEEKLY[d] * weeks
                and all(p["difficulty"] == d for p in row), f"Incomplete or misplaced {d} boards")
        inputs[d] = row
    require(verification.get("contentHash") == digest([p for d in DIFFICULTIES for p in inputs[d]]),
            "Reviewed weekly content hash mismatch")
    return inputs


def append_weeks(reserve, inputs, first, weeks, released_count, catalog):
    solver = catalog.solver()
    require(solver.hash == reserve["recognitionDictionaryHash"], "Recognition dictionary changed")
    exposure = ExpansionExposure(catalog)
    previous_mk = list(catalog.history[mk.MK])
    mk_layouts = set()
    for week in range(weeks):
        day = first + timedelta(weeks=week)
        week_id = day.strftime("%G-W%V")
        levels, blocked = [], set()
        for d in DIFFICULTIES:
            for i in range(WEEKLY[d]):
                ordinal = week * WEEKLY[d] + i + 1
                board = inputs[d][ordinal - 1]
                ident = f"g6-weekly-{week_id.lower()}-{len(levels) + 1}"
                meta = board["meta"]
                evidence = meta["manufacture"]
                proof = evidence["verification"]
                require(meta["generatorGeneration"] == 6 and meta["lexiconVersion"] == 3
                        and evidence["lexiconSha256"] == catalog.lexicon_hash
                        and evidence["profileOrdinal"] == ordinal
                        and meta["geometryProfile"] == profile_for(catalog, d, ordinal)["geometry_profile"]
                        and proof["dictionaryHash"] == solver.hash and proof["status"] == "unique"
                        and proof["targetPathsUnique"] is True, f"Unverified Gen6 puzzle {ident}")
                accept(catalog, solver, exposure, board, ordinal, catalog.historical_ids,
                       catalog.historical_words_hashes, catalog.historical_shapes, expected_id=ident)
                if d == mk.MK:
                    index = evidence["mk"]["selectedPlacement"]["geometryPoolIndex"]
                    require(type(index) is int and 0 <= index < len(mk.pool()), "Invalid MK layout index")
                    layout = mk.validate(board, previous_mk, catalog)["canonicalTilingHash"]
                    require(layout not in mk_layouts, "Repeated MK layout in this edition")
                    mk_layouts.add(layout)
                    previous_mk.append(board)
                words = catalog.words(board)
                require(not words & blocked, f"Repeated target or spelling variant on {day}")
                for word in words:
                    blocked.update(catalog.variants[word])
                proof2 = check(board, solver.words, seconds=30, node_limit=2_000_000)
                require(proof2["status"] == "unique" and proof2["targetPathsUnique"] is True
                        and proof2["uniqueCoverMatchesTargets"] is True
                        and proof["candidateCount"] == proof2["candidateCount"],
                        f"Independent proof failed for {ident}")

                released_count += 1
                # Keep the private manufacturing and editorial traces out of the player payload.
                runtime = {k: board[k] for k in ("id", "difficulty", "rows", "cols", "mask",
                                                "letters", "answers", "lengths")}
                runtime["meta"] = dict(level=meta["level"], contentGeneration=catalog.free_generation,
                    generatorGeneration=6, lexiconVersion=3, geometryProfile=meta["geometryProfile"],
                    localAmbiguityScore=evidence["ambiguity"]["localAmbiguityScore"],
                    verifiedUnique=True, wideUniquenessDictionarySize=len(solver.words),
                    rollingContent=True, generationKey="weekly-gen6", releaseBatch=week_id,
                    availableFrom=day.isoformat(), releaseIndex=released_count)
                reserve["puzzles"][d].append(runtime)
                levels.append(dict(id=ident, difficulty=d, level=meta["level"]))
        reserve["batches"].append(dict(id=week_id, availableFrom=day.isoformat(),
                                       count=len(levels), byDifficulty=WEEKLY, levels=levels))
    reserve.update(weeksReserved=len(reserve["batches"]), reservedThrough=day.isoformat())


def extend(weeks, verified_dir, *, apply=False):
    reserve_path = ROOT / ROLLING
    manifest_path = ROOT / "content/generation-manifest.json"
    original, old_manifest = reserve_path.read_bytes(), manifest_path.read_bytes()
    reserve, manifest = json.loads(original), json.loads(old_manifest)
    record, = (r for r in manifest["runtimeArtifacts"] if r["path"] == ROLLING)
    expected = {}
    record_bytes(expected, original)
    require(all(record.get(k) == v for k, v in expected.items()), "Reserve differs from the generation manifest")
    legacy = read(ROOT / "data/rolling_content_v1.json")
    existing = legacy["batches"] + reserve["batches"]
    latest = date.fromisoformat(existing[-1]["availableFrom"])
    require(latest.weekday() == 0 and reserve["reservedThrough"] == latest.isoformat()
            and existing[-1]["byDifficulty"] == WEEKLY and len(existing[-1]["levels"]) == 18,
            "Expected an integrated six-row Monday reserve")
    first = latest + timedelta(weeks=1)
    receipt = read(ROOT / "content/gen6" / f"weekly-{first}" / "verification.json")
    inputs = reviewed_inputs(verified_dir, receipt, weeks)
    catalog = ExpansionCatalog(after_integration=True)
    require(catalog.free_generation == 4, "Unexpected runtime generation")
    append_weeks(reserve, inputs, first, weeks, sum(len(b["levels"]) for b in existing), catalog)
    reserved_levels(catalog.base, legacy, reserve)
    updated = encoded(reserve, pretty=True)
    record_bytes(record, updated)
    manifest["manifestVersion"] += 1
    if apply:
        require(reserve_path.read_bytes() == original and manifest_path.read_bytes() == old_manifest,
                "Reserve or manifest changed during verification")
        atomic_write_bytes(reserve_path, updated)
        try:
            atomic_write_bytes(manifest_path, encoded(manifest, pretty=True))
        except OSError:
            atomic_write_bytes(reserve_path, original)
            raise
    return dict(applied=apply, weeks=weeks, firstRelease=first.isoformat(),
                reservedThrough=reserve["reservedThrough"], contentHash=receipt["contentHash"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weeks", type=int, required=True)
    parser.add_argument("--verified-dir", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    print(json.dumps(extend(args.weeks, args.verified_dir, apply=args.apply)))
