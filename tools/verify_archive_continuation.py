"""Guest continuation in the real UI. Requires Python Playwright and Chromium.

python -X utf8 tools/verify_archive_continuation.py --width 320 --height 568
Optionally set PROPLET_BROWSER_EXECUTABLE or pass --dark and --output DIR.
No server, account, database, external reads or writes are used.
"""
import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend import archive, content
from proplet_version import APP_VERSION

PUBLIC = ROOT / "public"
FIXTURES = ROOT / "tests/fixtures/browser"
ORIGIN = "http://127.0.0.1:8898"
# A Sunday with both a released weekly batch and a real Daily, independent of host time.
DAY = "2026-12-13"


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def local_routes():
    edition = archive.load_edition(str(ROOT))
    free = load(PUBLIC / "puzzles.json")["free"]
    banks = [load(ROOT / f"data/rolling_content_{name}.json") for name in ("v1", "gen6")]
    batches = [b for bank in banks for b in bank["batches"] if b["availableFrom"] <= DAY]
    puzzles = {d: [p for bank in banks for p in content.released_free_bank(
        {}, bank, d, datetime.fromisoformat(DAY).date())] for d in archive.REWARDS}
    counts = {d: len(free[d]) + len(puzzles[d]) for d in puzzles}
    daily = load(ROOT / "data/daily_gen6_private.json")
    binding = next(b for b in daily["bindings"] if b["dailyDate"] == DAY)
    responses = {
        "/api/config": dict(load(FIXTURES / "config.json"), archiveEnabled=True,
                            version=APP_VERSION, environment="preview"),
        "/api/rolling-content": dict(version=2, asOf=DAY, latestBatch=batches[-1],
                                     puzzles=puzzles, availableFreeCounts=counts),
        "/api/archive": archive.catalogue(edition),
        "/api/daily": dict(binding, schemaVersion=1, serverToday=DAY,
                           validUntil=DAY + "T23:00:00Z", puzzle=daily["puzzles"][binding["puzzleId"]]),
        "/api/tajenka": load(FIXTURES / "tajenka.json"),
        "/api/spojky": load(FIXTURES / "spojky-before-launch.json"),
        "/api/play-session/config": {"enabled": False},
    }

    def handle(route):
        url = urlsplit(route.request.url)
        if f"{url.scheme}://{url.netloc}" != ORIGIN:
            return route.abort()
        path = unquote(url.path)
        if path in responses:
            return route.fulfill(json=responses[path])
        if path == "/api/archive/puzzle":
            key = parse_qs(url.query)["puzzle_id"][0]
            return route.fulfill(json=dict(edition["byId"][key], editionId=edition["editionId"]))
        if path.startswith("/api/attempt/"):
            return route.fulfill(json={"ok": True})
        if path.startswith("/api/") and "leaderboard" in path:
            return route.fulfill(json={"rows": [], "total": 0})
        file = (PUBLIC / (path.lstrip("/") or "index.html")).resolve()
        if file.is_relative_to(PUBLIC) and file.is_file():
            return route.fulfill(path=file)
        return route.fulfill(status=404, json={})

    return handle, counts["easy"]


# Capture at the product-event boundary, before preview mode suppresses actual sends.
INIT = """
for(const key of ['proplet-v3-7-required-onboarding','proplet-v3-16-2-helper-onboarding'])
    localStorage.setItem(key,'done');
localStorage.setItem('proplet-v3-16-2-helper-mode','none');
localStorage.setItem('proplet-v3-32-8-rule-principle-seen','1');
localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.parse('FIXTURE_DAY')}));
document.addEventListener('proplet:ready',()=>window.qaReady=true,{once:true});
window.qaEvents=[];
function observeEvents(){
    const track=window.trackProductEvent;
    if(typeof track!=='function'||window.qaListening)return;
    window.qaListening=true;
    window.trackProductEvent=function(type,props){
        if(type.startsWith('archive_')||type==='free_exhausted'){
            window.qaEvents.push({type,...props,active:currentGame?.puzzle?.id,
                attempt:currentGame?.attemptId,boot:!!document.querySelector('#propletBootScreen')});
        }
        return track.apply(this,arguments);
    };
}
window.addEventListener('load',observeEvents,true);
document.addEventListener('DOMContentLoaded',observeEvents,{once:true});
"""


def exercise(page, total, dark, output):
    events = []
    primary = page.locator("#winPrimaryBtn")
    easy = page.locator('#difficultyCards [data-play-free="easy"]')

    def check(view):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), view
        if output:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=output / f"{view}.png", animations="disabled")

    def boot():
        page.goto(ORIGIN + "/?open=free", wait_until="domcontentloaded")
        page.wait_for_function("window.qaReady===true")
        page.locator("#propletBootScreen").wait_for(state="detached")
        page.evaluate("""async()=>{
            await window.__PROPLET_ENSURE_FULL_PUZZLE_DB();
            await refreshRollingContent();
            closeTransientModals();
            window.PropletRefreshRelease?.close();
            window.PropletContentRelease?.close();
            nav('free');
        }""")
        page.wait_for_function("n=>freeProgress('easy').total===n && PropletArchiveExperience.remaining()!=null",
                               arg=total)

    def finish():
        page.wait_for_function("currentGame?.puzzle?.answers?.length && !currentGame.finished")
        page.evaluate("""()=>{
            const g=currentGame;
            g.baseElapsedMs=104000;
            for(const answer of structuredClone(g.puzzle.answers)){
                g.path=[...answer.path]; submitPath();
            }
        }""")
        page.locator("#winModal:not(.hidden)").wait_for()

    def offer(source):
        page.wait_for_function("""source=>qaEvents.some(e=>
            e.type==='archive_offer_shown' && e.archiveSource===source)""", arg=source)

    def board(key):
        page.wait_for_function("""key=>currentScreen==='game' && currentGame?.puzzle?.id===key
            && !currentGame.finished && document.querySelector('#winModal').classList.contains('hidden')""",
                               arg=key)
        assert page.evaluate("currentGame.puzzle.meta.archiveExperience && freeProgress('easy').done") == total

    boot()
    if dark:
        page.evaluate("applyTheme('dark',{persist:true})")
    check("free")
    page.evaluate("""()=>{
        const state=getState();
        for(const p of puzzleDB.free.easy.slice(0,-1)){
            const key='free:'+p.id;
            state.completed[key]={challengeKey:key,puzzleId:p.id,mode:'free',difficulty:'easy',
                level:p.meta.level,contentGeneration:p.meta.contentGeneration,points:DIFF.easy.xp,
                moves:p.answers.length,hintsUsed:0,elapsedMs:80000,cleanSolve:true,
                completedAt:new Date(Date.now()-86400000).toISOString()};
        }
        saveState(state); renderFree();
    }""")
    easy.click()
    finish()
    offer("result")
    check("win")
    primary.click()
    board("g3-e-001")
    check("direct")
    events.extend(page.evaluate("qaEvents"))

    boot()
    offer("return")
    check("return")
    easy.click()
    board("g3-e-001")
    page.evaluate("nav('free')")
    link = page.locator("#axPlayArchive button")
    link.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    offer("free")
    link.click()
    first = page.locator('[data-archive-board="g3-e-001"]')
    first.wait_for()
    check("catalogue")
    first.click()
    page.locator('#archiveExperienceModal [data-archive-start="g3-e-001"]').click()
    board("g3-e-001")
    finish()
    offer("next")
    assert page.evaluate("[PropletArchiveExperience.remaining('easy'),PropletArchiveExperience.remaining()]") == [199, 799]
    check("archive-win")
    primary.click()
    board("g3-e-002")
    page.evaluate("()=>{currentGame.path=[...currentGame.puzzle.answers[0].path];submitPath()}")
    page.wait_for_function("getState().inProgress['free:g3-e-002']?.found?.length===1")
    events.extend(page.evaluate("qaEvents"))

    boot()
    offer("return")
    check("resume")
    easy.click()
    board("g3-e-002")
    assert page.evaluate("currentGame.found.length") == 1
    check("resumed")
    page.evaluate("()=>{nav('daily');return startDaily()}")
    page.wait_for_function("currentGame?.mode==='daily'")
    finish()
    check("daily-win")
    primary.click()
    # This guest has hundreds of completions but no recorded account reminders.
    page.wait_for_function("currentScreen==='free' || !document.querySelector('#accountNudgeModal').classList.contains('hidden')")
    if page.locator("#nudgeSkipBtn").is_visible():
        check("daily-nudge")
        page.locator("#nudgeSkipBtn").click()
    page.wait_for_function("currentScreen==='free' && document.querySelector('#winModal').classList.contains('hidden')")
    check("daily-to-free")
    events.extend(page.evaluate("qaEvents"))

    selected = [e for e in events if e["type"] == "archive_selected"]
    assert [e["archiveSource"] for e in selected] == ["result", "return", "catalog", "next", "return"]
    assert [e["puzzleId"] for e in selected] == ["g3-e-001"] * 3 + ["g3-e-002"] * 2
    for event in selected:
        assert event["archiveDifficulty"] == "easy" and event["puzzleId"] == event["active"], event
        assert event["attemptId"] and event["attemptId"] == event["attempt"], event
    first, second = selected[0]["attemptId"], selected[3]["attemptId"]
    assert first != second and [e["attemptId"] for e in selected] == [first] * 3 + [second] * 2
    assert not any(e["boot"] for e in events if e["type"] == "archive_offer_shown")
    assert [e["archiveSource"] for e in events if e["type"] == "archive_opened"] == ["free"]
    assert {e["archiveSource"] for e in events if e["type"] == "free_exhausted"} == {"result", "return"}


def verify_viewport(browser, width, height, *, dark=False, output=None):
    handle, total = local_routes()
    errors = []
    ctx = browser.new_context(viewport={"width": width, "height": height},
                              timezone_id="Europe/Prague", locale="cs-CZ", service_workers="block",
                              is_mobile=width <= 832, has_touch=width <= 832,
                              reduced_motion="reduce", color_scheme="dark" if dark else "light")
    try:
        ctx.route("**/*", handle)
        ctx.add_init_script(INIT.replace("FIXTURE_DAY", DAY))
        page = ctx.new_page()
        page.clock.set_fixed_time(datetime.fromisoformat(DAY + "T12:00:00+00:00"))
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)
        exercise(page, total, dark, output)
        assert not errors, errors
    finally:
        ctx.close()
    print(f"PASS Archive continuation, guest resume, Daily and analytics ({width}x{height})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--width", type=int, default=390)
    parser.add_argument("--height", type=int, default=844)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--dark", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        executable = os.getenv("PROPLET_BROWSER_EXECUTABLE")
        channel = None if executable or Path(pw.chromium.executable_path).exists() else "chrome"
        browser = pw.chromium.launch(executable_path=executable, channel=channel,
                                     args=["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"])
        try:
            verify_viewport(browser, args.width, args.height, dark=args.dark, output=args.output)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
