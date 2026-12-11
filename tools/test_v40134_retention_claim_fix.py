#!/usr/bin/env python3
"""Release contract for terminal word-claim rejection and the first-win return nudge."""
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
nudges = (ROOT / "public" / "app" / "engagement" / "nudges.js").read_text(encoding="utf-8")
feedback = (ROOT / "public" / "valid-word-feedback-v3330.js").read_text(encoding="utf-8")
html = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
runtime = (ROOT / "public" / "runtime-meta.js").read_text(encoding="utf-8")
server = (ROOT / "server.py").read_text(encoding="utf-8")
theme = (ROOT / "public" / "theme-init.js").read_text(encoding="utf-8")
product_registry = (ROOT / "public" / "analytics-event-registry.json").read_text(encoding="utf-8")

# Release identity is shared, never pinned to the version that introduced this feature.
import runpy
runpy.run_path(str(ROOT / "tools/release_contract.py"))["assert_release_contract"](ROOT)
assert "firstWinReturnNudgeV40134:true" in runtime
assert "wordDiscoveryTerminalRejectV40134:true" in runtime

assert "[400,404,410,422].includes(Number(error?.status))" in feedback
assert "status:'rejected'" in feedback
assert "if(permanentClaimError(error)){rejectClaim(store,key,row,error);changed=true}" in feedback
assert "return 'rejected'" in feedback
assert "word_discovery_claim_rejected" in feedback and "word_discovery_claim_rejected" in product_registry
assert "Object.values(readDiscoveryStore().entries).filter(row=>row?.status==='local').length" in feedback  # Rejected/capped guest claims never add XP.
# The shared release contract checks this asset against its current shell URL.

assert "firstRealGameJustCompleted" in app
assert "completedGameCount()===1" in app
assert "maybeOfferFirstWinReturnNudge(action)" in nudges
assert "context:'first_win',followUp:'account'" in app
for event in (
    "first_win_return_nudge_shown",
    "first_win_return_nudge_accepted",
    "first_win_return_nudge_dismissed",
):
    assert event in app and event in product_registry
for element_id in ("pushNudgeTitle", "pushNudgeCopy"):
    assert f'id="{element_id}"' in html

print("PASS: v4.01.34 terminal claims and first-win return nudge")



