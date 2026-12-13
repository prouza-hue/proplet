"""Bind the reviewed winter bank and enlarge ten unreleased Gen6 drops.

The input arrays are in manufacture order, first the immediate release, then
the extra weekly slots. No database or deployment calls are made here.
"""
from __future__ import annotations

import argparse
from collections import Counter
from copy import deepcopy
from datetime import date
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from proplet_content.io import atomic_write_bytes, sha256_bytes
from tools.free_expansion.integrate import digest, encoded, read, record_bytes
from tools.gen5.catalog import norm
from tools.gen5.validation import structural
from tools.generate_puzzles_bootstrap import build_bootstrap, validate as validate_bootstrap
from tools.winter.catalog import BATCH, BUILD, DIFFICULTIES, INITIAL, SERIES, SINCE, WEEKLY

ROLLING = "data/rolling_content_gen6.json"
ROUTES = "public/content/free-order/shared-pestre-v3.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reserved_levels(free, legacy, rolling):
    """Include *all* allocated levels, including those not yet visible."""
    maxima, ids = {}, set()
    for d in DIFFICULTIES:
        items = free[d] + legacy["puzzles"].get(d, []) + rolling["puzzles"].get(d, [])
        levels = sorted(p["meta"]["level"] for p in items)
        require(levels == list(range(1, len(items) + 1)), f"Invalid level allocation for {d}")
        maxima[d] = levels[-1]
        for p in items:
            require(p["id"] not in ids and p["difficulty"] == d, f"Bad or duplicate ID {p['id']}")
            ids.add(p["id"])
    return maxima


def check_inputs(inputs, verification, rolling, maxima, words):
    manufactured = digest([p for d in DIFFICULTIES for p in inputs[d]])
    require(verification["contentHash"] == manufactured, "Reviewed bank hash mismatch")
    require(verification["allPassed"] is True and verification["editorialApproved"] is True,
            "Missing winter verification or editorial approval")
    drops = [b for b in rolling["batches"] if b["availableFrom"] >= SINCE]
    require(len(drops) == 10 and drops[0]["availableFrom"] == SINCE, "Unexpected weekly window")
    counts = Counter(INITIAL)
    for batch in drops:
        current = Counter(p["difficulty"] for p in batch["levels"])
        require(len(batch["levels"]) == batch["count"] == 5 and batch["byDifficulty"] == current
                and current <= Counter(WEEKLY), f"Unexpected prior drop {batch['id']}")
        counts.update(Counter(WEEKLY) - current)
    for d in DIFFICULTIES:
        require(len(inputs[d]) == counts[d], f"Need {counts[d]} candidates for {d}")
        for i, p in enumerate(inputs[d], 1):
            ident = f"{SERIES}-{d}-{i:03d}"
            meta = p["meta"]
            require(p["id"] == ident and p["difficulty"] == d and meta["level"] == maxima[d] + i
                    and meta["contentGeneration"] == 4 and meta["generatorGeneration"] == 6
                    and meta["generationKey"] == meta["releaseBatch"] == BATCH, f"Identity drift {ident}")
            proof = meta["manufacture"]["verification"]
            require(proof["status"] == "unique" and proof["targetPathsUnique"] is True
                    and proof["dictionaryHash"] == rolling["recognitionDictionaryHash"],
                    f"Unverified puzzle {ident}")
            structural(p)
            require(all(norm(a["word"]) in words for a in p["answers"]), f"Unknown word in {ident}")
    return manufactured


def extend_reserve(rolling, inputs, first_index):
    """Keep the original five assignments at the front of each drop."""
    by_id = {p["id"]: p for items in rolling["puzzles"].values() for p in items}
    cursor = INITIAL.copy()
    index = first_index
    for batch in rolling["batches"]:
        if batch["availableFrom"] < SINCE:
            continue
        for level in batch["levels"]:
            p = by_id[level["id"]]
            meta = p["meta"]
            require(p["difficulty"] == level["difficulty"] and meta["level"] == level["level"]
                    and meta["releaseBatch"] == batch["id"] and meta["availableFrom"] == batch["availableFrom"],
                    f"Inconsistent reserved puzzle {p['id']}")
            meta["releaseIndex"] = index
            index += 1
        for d in DIFFICULTIES:
            for _ in range(WEEKLY[d] - batch["byDifficulty"].get(d, 0)):
                p = inputs[d][cursor[d]]
                cursor[d] += 1
                p["id"] = f"g6-weekly-{batch['id'].lower()}-{len(batch['levels']) + 1}"
                meta = p["meta"]
                evidence = meta.pop("manufacture")
                meta.pop("releaseCandidate")
                meta.pop("editorialStatus")
                meta.update(rollingContent=True, generationKey="weekly-gen6", releaseBatch=batch["id"],
                            availableFrom=batch["availableFrom"], releaseIndex=index, verifiedUnique=True,
                            localAmbiguityScore=evidence["ambiguity"]["localAmbiguityScore"],
                            wideUniquenessDictionarySize=evidence["verification"]["dictionarySize"])
                batch["levels"].append(dict(id=p["id"], difficulty=d, level=meta["level"]))
                rolling["puzzles"].setdefault(d, []).append(p)
                index += 1
        batch.update(count=len(batch["levels"]), byDifficulty=WEEKLY)
    require(index == 261 and all(cursor[d] == len(inputs[d]) for d in DIFFICULTIES),
            "Inconsistent winter schedule")


def integrate(input_dir=BUILD, available_from="2026-12-13", *, root=ROOT, dry_run=False):
    today = date.fromisoformat(available_from)
    pack = root / "content/gen6" / BATCH
    boundary_path = pack / "production-boundaries.json"
    require(not boundary_path.exists(), "Winter release boundaries already exist")
    source_path, public_path = root / "data/puzzles.json", root / "public/puzzles.json"
    source, public = read(source_path), read(public_path)
    require(source["free"] == public["free"] and source["freeGeneration"] == source["contentGeneration"] == 4,
            "Canonical and public free banks must agree on the current generation")
    require("freeWinterRelease" not in source and "freeWinterRelease" not in public, "Already integrated")
    legacy_path = root / "data/rolling_content_v1.json"
    legacy, rolling, routes = read(legacy_path), read(root / ROLLING), read(root / ROUTES)
    maxima = reserved_levels(source["free"], legacy, rolling)
    inputs = {d: read(input_dir / f"{d}.json") for d in DIFFICULTIES}
    words = {norm(w) for w in (root / "data/words.txt").read_text("utf8").splitlines()}
    manufactured = check_inputs(inputs, read(pack / "verification.json"), rolling, maxima, words)
    changed = {"free", "freeLevelCounts", "mozkomorUnlock"}
    baseline = {
        "sourceMain": "ce10e54e5e39566718c913b70522f1c0c91a9077",
        "batchId": BATCH,
        "manufacturedContentHash": manufactured,
        "free": {d: digest(source["free"][d]) for d in DIFFICULTIES},
        "counts": {d: len(source["free"][d]) for d in DIFFICULTIES},
        "maxLevels": maxima,
        "preserved": {k: digest(v) for k, v in source.items() if k not in changed},
        "publicPreserved": {k: digest(v) for k, v in public.items() if k not in changed},
        "mozkomorUnlock": deepcopy(source["mozkomorUnlock"]),
        "routePrefixes": {d: {"count": len(ids), "hash": digest(ids)} for d, ids in routes["routes"].items()},
        "rollingSha256": sha256_bytes(legacy_path.read_bytes()),
        "priorReserveSha256": sha256_bytes((root / ROLLING).read_bytes()),
    }
    released = []
    for d in DIFFICULTIES:
        items = inputs[d][:INITIAL[d]]
        for p in items:
            p["meta"].pop("manufacture")
            p["meta"].update(releaseCandidate=False, candidateOnly=False, playtestOnly=False,
                             availableFrom=available_from, editorialStatus="ai-reviewed")
        released.extend(items)
        for data in (source, public):
            data["free"][d].extend(items)
            data["freeLevelCounts"][d] = len(data["free"][d])
        route = routes["routes"][d]
        route.extend(p["id"] for p in items)
        routes["counts"][d] = len(route)
        require(len(route) == len(set(route)) and set(route) == {p["id"] for p in source["free"][d]},
                f"Inconsistent shared route for {d}")
    release = dict(batchId=BATCH, availableFrom=available_from, generatorGeneration=6,
                   runtimeFreeGeneration=4, manufacturedContentHash=manufactured,
                   releasedContentHash=digest(released), newLevelCounts=INITIAL, totalNewLevels=len(released))
    for data in (source, public):
        data["mozkomorUnlock"]["levels"] = len(data["free"]["mozkomor"])
        data["freeWinterRelease"] = release
    routes["asOf"] = available_from
    routes["appendBatches"].append(release)
    extend_reserve(rolling, inputs, first_index=81)
    reserved_levels(source["free"], legacy, rolling)

    # Keep the canonical key order while preserving the public-only Daily projection.
    public = {**{k: public[k] for k in source if k in public},
              **{k: v for k, v in public.items() if k not in source}}
    source_raw, public_raw = encoded(source), encoded(public)
    bootstrap = build_bootstrap(public, public_raw, today=today)
    bootstrap_raw = encoded(bootstrap).rstrip()
    validate_bootstrap(public, bootstrap, len(public_raw), len(bootstrap_raw))
    rolling_raw, routes_raw = encoded(rolling, pretty=True), encoded(routes, pretty=True)
    manifest_path = root / "content/generation-manifest.json"
    manifest = read(manifest_path)
    manifest["manifestVersion"] += 1
    manifest["generation"]["mozkomorLevels"] = len(source["free"]["mozkomor"])
    manifest["provenance"]["freeWinterGen6"] = {
        "batchId": BATCH, "sourceMain": baseline["sourceMain"],
        "manufacturedContentHash": manufactured, "runtimeGeneration": 4,
    }
    record_bytes(manifest["canonicalBuild"]["source"], source_raw)
    record_bytes(manifest["canonicalBuild"]["output"], public_raw)
    record = {"path": ROLLING, "role": "server-rolling-gen6"}
    record_bytes(record, rolling_raw)
    require(not any(r["path"] == ROLLING for r in manifest["runtimeArtifacts"]), "Reserve already tracked")
    manifest["runtimeArtifacts"].append(record)
    outputs = {
        source_path: source_raw,
        public_path: public_raw,
        root / "public/puzzles-bootstrap.json": bootstrap_raw,
        root / ROUTES: routes_raw,
        (root / ROUTES).with_suffix(".js"): b"window.PROPLET_SHARED_FREE_ORDER_MANIFEST = " + routes_raw.rstrip() + b";\n",
        root / ROLLING: rolling_raw,
        manifest_path: encoded(manifest, pretty=True),
        boundary_path: encoded(baseline, pretty=True),
    }
    if not dry_run:
        for path, raw in outputs.items():
            atomic_write_bytes(path, raw)
    return dict(batchId=BATCH, dryRun=dry_run, counts=source["freeLevelCounts"], added=len(released),
                weeklyAdded=sum(len(inputs[d]) - INITIAL[d] for d in DIFFICULTIES),
                publicBytes=len(public_raw), bootstrapBytes=len(bootstrap_raw))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=BUILD)
    parser.add_argument("--available-from", default="2026-12-13")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    print(json.dumps(integrate(args.input_dir, args.available_from, dry_run=args.dry_run)))
