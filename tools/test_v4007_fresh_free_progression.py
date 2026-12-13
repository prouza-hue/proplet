from pathlib import Path


root = Path(__file__).resolve().parents[1]
app = (root / "public" / "app.js").read_text(encoding="utf-8")
progression = (root / "public" / "app/content/progression.js").read_text(encoding="utf-8")
runtime_source = app + "\n" + progression
styles = (root / "public" / "styles.css").read_text(encoding="utf-8")
runtime = (root / "public" / "runtime-meta.js").read_text(encoding="utf-8")

# Gen4 has its own visible progression and its own per-board XP economy.
assert "done=slots.actual.size" in runtime_source
assert "nextUnsolved=list.find(p=>!slots.actual.has" in runtime_source
# Only an explicit replay may fall back to board one. After a win the caller
# requests a fresh board, even if a concurrent sync exhausted the list.
assert "const q=freeProgress(diff),p=q.resume||q.nextUnsolved||(nextOnly?null:q.list[0])" in app
assert "startFree(diff,{nextOnly:true})" in app
warmup = app.split("function startStarterWarmup(){", 1)[1].split("function ", 1)[0]
assert "const q=freeProgress('easy'),p=q.resume||q.nextUnsolved||q.list[0]" in warmup
assert "return info&&slots.actual.has(info.level)?0" in app

# An abandoned board from an older content generation must not hijack the new
# sequence, but a current Gen4 board can still resume normally.
resume_body = app.split("function resumableFreePuzzle", 1)[1].split("async function archivedFreePuzzle", 1)[0]
assert "list.find(p=>p.id===row.puzzleId)" in resume_body
assert "__archiveResume" not in resume_body

# The legacy-credit detail is short, visual and its single CTA is centred.
assert "Nová deska čeká" in app
assert "Dřívější verzi máš splněnou. Tahle je nová." in app
assert "XP za novou desku" in app
assert "Hrát novou desku" in app
assert "level-detail-actions.solo" in styles
assert "new-board-visual" in styles
assert "freshGen4FreeProgressionV4007:true" in runtime
assert "legacyBoardDetailRedesignV4007:true" in runtime

print("Proplet v4.01.7 fresh Gen4 progression and legacy-board detail: OK")
