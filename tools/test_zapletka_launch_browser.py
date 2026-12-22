"""Exercise the shipped launch dialog, router, calendar and announcement queue.

All requests are intercepted in the browser. The simulated visitor clock differs
from the publication date on purpose. No deployment, database or credentials.
"""
import json
import os
import sys
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.zapletka import published_on

PUBLIC = ROOT / "public"
FIXTURES = ROOT / "tests" / "fixtures" / "browser"
OUT = Path(os.environ.get("ZAPLETKA_LAUNCH_OUT", "artifacts/zapletka-launch"))
ORIGIN = "https://zapletka-launch.test"
DIALOG = "#zapletkaLaunch[open]"
BIRDS = "#spojkyLaunch[open]"
BIRD_KEY = "proplet:announcement:spojky-redesign-20261222:"
TILE = "#oneScreenToday [data-os-key=zapletka]"
RECEIPT = "proplet:announcement:zapletka-launch-2026:"
DAILY = json.loads((PUBLIC / "puzzles.json").read_text(encoding="utf-8"))["daily"][0]
PROFILE = {"id": "launch-fixture", "token": "synthetic-only", "name": "Hráč",
           "publicRankings": False, "avatar": "🙂", "stats": {"points": 100, "totalCompleted": 3}}


@contextmanager
def visit(browser, day, *, size=(390, 844), dark=False, signed=False, starter=False,
          query="", consent=True, hold=False, offline_catalogue=False, setup="", with_spojky=False):
    width, height = size
    context = browser.new_context(
        viewport={"width": width, "height": height}, is_mobile=width < 900, has_touch=width < 900,
        color_scheme="dark" if dark else "light", locale="cs-CZ", timezone_id="Europe/Prague",
        service_workers="block",
    )
    config = json.loads((FIXTURES / "config.json").read_text(encoding="utf-8"))
    config.update(environment="production", archiveEnabled=True)
    device_day = "2026-12-25" if day != "2026-12-24" else "2026-12-22"
    calendar = published_on(date.fromisoformat(day))
    errors, requests, waiting, milestones = [], [], [], []

    def local(route):
        url = urlsplit(route.request.url)
        if url.scheme + "://" + url.netloc != ORIGIN:
            return route.abort()
        path = unquote(url.path)
        if path == "/api/zapletka":
            requests.append(path)
            if offline_catalogue:
                return route.abort()
            if hold and len(requests) == 1:
                waiting.append(route)
                return
            return route.fulfill(json=calendar)
        if path == "/api/config":
            return route.fulfill(json=config)
        if path == "/api/daily":
            return route.fulfill(json={
                "schemaVersion": 1, "serverToday": device_day, "dailyDate": device_day,
                "validUntil": device_day + "T23:00:00Z", "bankVersion": "synthetic-daily",
                "contentHash": "b" * 64, "challengeKey": "daily:" + device_day,
                "puzzleId": DAILY["id"], "puzzle": DAILY, "official": True, "rewardEligible": True,
            })
        if path == "/api/daily-special":
            return route.fulfill(json={"schemaVersion": 1, "serverToday": device_day, "special": None,
                                       "validUntil": device_day + "T23:00:00Z", "schedule": []})
        if path == "/api/account/snapshot":
            return route.fulfill(json={**PROFILE, "completed": [], "cursor": "2026-12-24T10:00:00Z"})
        if path in ("/api/product-event", "/api/product-events"):
            batch = route.request.post_data_json
            for event in batch.get("events", [batch]):
                if event["event_type"] in ("zapletka_started", "zapletka_completed"):
                    milestones.append(event["event_type"])
            return route.fulfill(json={"ok": True})
        if with_spojky and path == "/api/spojky":
            board = json.loads((ROOT / "data/spojky_weeks.json").read_bytes())["boards"][0]
            return route.fulfill(json={"available": True, "date": device_day, "start": device_day, "end": device_day,
                                       "week": 8, "nextStart": None, "board": board})
        if path in ("/api/tajenka", "/api/spojky"):
            fixture = "tajenka.json" if path.endswith("tajenka") else "spojky-before-launch.json"
            return route.fulfill(path=FIXTURES / fixture, content_type="application/json")
        if path.startswith("/api/"):
            return route.fulfill(status=404, json={"detail": "unavailable in fixture"})
        asset = (PUBLIC / (path.lstrip("/") or "index.html")).resolve()
        if not asset.is_relative_to(PUBLIC) or not asset.is_file():
            return route.fulfill(status=404, body="missing")
        mime = {".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml"}
        return route.fulfill(path=asset, content_type=mime.get(asset.suffix))

    context.route("**/*", local)
    if not starter:
        context.add_init_script("""for (const key of ['proplet-v3-7-required-onboarding',
           'proplet-v3-16-2-helper-onboarding','proplet-v3-32-8-rule-principle-seen'])
             localStorage.setItem(key,'done');""")
    if signed:
        context.add_init_script("localStorage.setItem('proplet-v2-profile', " + json.dumps(json.dumps(PROFILE)) + ")")
    if offline_catalogue:
        context.add_init_script("localStorage.setItem('proplet.zapletka.catalogue.v1', " + json.dumps(json.dumps(calendar)) + ")")
    if consent:
        context.add_init_script("""localStorage.setItem('proplet-marketing-consent-v1',
            JSON.stringify({value:'denied',at:Date.now()}))""")
    if setup:
        context.add_init_script(setup)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.clock.set_fixed_time(device_day + "T10:00:00Z")
    try:
        page.goto(ORIGIN + "/" + query, wait_until="domcontentloaded")
        page.wait_for_function("window.__PROPLET_CURRENT_UI_READY === true")
        if hold:
            assert len(waiting) == 1
            assert not page.locator(DIALOG).count()
            if hold == "leave":
                page.locator('.bottom-nav [data-nav="free"]').click()
                page.locator("#screen-free.active").wait_for()
            waiting.pop().fulfill(json=calendar)
        page.wait_for_function("!PropletZapletka.launchStatus().pending")
        page.locator("#propletBootScreen").wait_for(state="detached")
        assert len(requests) == 1, "the launch must reuse the game's publication request"
        yield page
        page.evaluate("productAnalytics()?.flush()")
        assert not milestones, "Opening an invitation or the game menu must not count as a move"
        assert not errors, errors
    finally:
        context.close()


def screenshot(page, name, edition):
    dialog = page.locator(DIALOG)
    dialog.wait_for()
    assert dialog.get_attribute("data-edition") == edition
    assert page.locator("dialog[open]").count() == 1
    page.evaluate("document.fonts.ready")
    dialog.locator("img").evaluate("img => img.decode()")
    assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1")
    assert dialog.locator("[data-zapletka-play]").bounding_box()["height"] >= 44
    assert not page.locator(".marketing-consent:visible").count()
    page.screenshot(path=OUT / (name + ".png"), animations="disabled")


def redesign(browser):
    with visit(browser, "2026-12-21", with_spojky=True) as p:
        p.locator("#spojkyWeeklyBtn").wait_for()
        assert not p.locator(BIRDS).count()
    with visit(browser, "2026-12-22", with_spojky=True, hold=True) as p:
        dialog = p.locator(BIRDS)
        dialog.wait_for()
        assert "Spojky" in dialog.inner_text()
        assert not p.locator(DIALOG).count()
        assert p.locator("#spojkyWeeklyBtn .os-reward").inner_text() == "+200 XP"
        assert p.evaluate("key=>localStorage.getItem(key)", BIRD_KEY + "guest") == "1"
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") is None
        dialog.locator("img").evaluate("img => img.decode()")
        p.evaluate("document.fonts.ready")
        p.screenshot(path=OUT / "spojky-mobil.png", animations="disabled")
        dialog.locator("[data-spojky-play]").tap()
        p.locator("#screen-spojky.active .sj-game").wait_for()
        assert not p.locator(BIRDS).count()
        p.evaluate("sessionStorage.clear()")
        p.goto(ORIGIN + "/", wait_until="domcontentloaded")
        p.wait_for_function("window.__PROPLET_CURRENT_UI_READY === true")
        p.locator("#propletBootScreen").wait_for(state="detached")
        p.wait_for_function("window.PropletSpojky?.settled() && !window.PropletZapletka?.launchStatus().pending")
        p.wait_for_function("document.readyState === 'complete'")
        assert not p.locator(BIRDS).count()
    with visit(browser, "2026-12-23", with_spojky=True, signed=True, size=(768, 1000), dark=True) as p:
        dialog = p.locator(BIRDS)
        dialog.wait_for()
        assert p.evaluate("key=>localStorage.getItem(key)", BIRD_KEY + "account:launch-fixture") == "1"
        dialog.locator("img").evaluate("img => img.decode()")
        p.screenshot(path=OUT / "spojky-fold.png", animations="disabled")
        p.keyboard.press("Escape")
        assert p.evaluate("document.activeElement.id === 'spojkyWeeklyBtn'")
        assert not dialog.count()
    # The tab and previous invitation remain open when the server crosses midnight.
    with visit(browser, "2026-12-23", with_spojky=True, size=(320, 568)) as p:
        dialog = p.locator(BIRDS)
        dialog.wait_for()
        dialog.locator("img").evaluate("img => img.decode()")
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1")
        assert dialog.evaluate("d => d.querySelector('img').getBoundingClientRect().bottom <= d.querySelector('h2').getBoundingClientRect().top")
        p.screenshot(path=OUT / "spojky-maly.png", animations="disabled")
        p.route("**/api/zapletka", lambda route: route.fulfill(json=published_on(date(2026, 12, 24))))
        p.evaluate("window.dispatchEvent(new Event('online'))")
        p.locator(DIALOG).wait_for()
        assert not dialog.count() and p.locator("dialog[open]").count() == 1
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") == "1"
    with visit(browser, "2026-12-23", with_spojky=True, query="?open=spojky") as p:
        p.locator("#screen-spojky.active").wait_for()
        assert not p.locator(BIRDS).count()
    with visit(browser, "2026-12-24", with_spojky=True) as p:
        p.locator(DIALOG).wait_for()
        assert not p.locator(BIRDS).count()
        assert p.evaluate("key=>localStorage.getItem(key)", BIRD_KEY + "guest") is None


def exercise(browser):
    with visit(browser, "2026-12-23") as p:
        assert not p.locator(DIALOG).count() and not p.locator(TILE).count()
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") is None

    # A slower calendar must still get priority over a lower campaign.
    competing = """document.addEventListener('proplet:ready',()=>{
      window.otherShows=0;
      PropletAnnouncements.register({id:'local-competing-offer',priority:125,minimumCompleted:0,
        allowGuest:true,eligible:c=>c.screen==='daily',show:()=>{window.otherShows++;return true}});
    }, {once:true})"""
    with visit(browser, "2026-12-24", hold=True, setup=competing, consent=False) as p:
        p.wait_for_timeout(950)  # Past the marketing prompt's 800 ms timer.
        screenshot(p, "mobile", "christmas")
        assert "šest partií ve třech obtížnostech" in p.locator(DIALOG).inner_text()
        assert p.evaluate("window.otherShows===0 && PropletAnnouncements.sessionUsed()")
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") == "1"
        p.keyboard.press("Escape")
        assert not p.locator(DIALOG).count() and p.locator(TILE).evaluate("e => e === document.activeElement")
        p.evaluate("PropletZapletkaLaunch.adoptGuest('launch-fixture')")
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "account:launch-fixture") == "1"
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") is None
        p.evaluate("PropletZapletkaLaunch.removeAccount('launch-fixture')")
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "account:launch-fixture") is None

    with visit(browser, "2026-12-26", size=(768, 1000), signed=True, dark=True) as p:
        screenshot(p, "fold-dark", "christmas")
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "account:launch-fixture") == "1"
        p.keyboard.press("Tab")
        assert p.locator(DIALOG + " [data-zapletka-play]").evaluate("e => e === document.activeElement")
        p.keyboard.press("Enter")
        p.locator("#screen-zapletka.active .edition").first.wait_for()
        assert not p.locator(DIALOG).count()
        p.locator("#screen-zapletka [data-act=domu]").first.click()
        p.locator(TILE).wait_for()
        p.evaluate("sessionStorage.clear()")
        p.reload(wait_until="domcontentloaded")
        p.locator(TILE).wait_for()
        p.locator("#propletBootScreen").wait_for(state="detached")
        assert not p.locator(DIALOG).count()

    with visit(browser, "2026-12-27", size=(1440, 900)) as p:
        screenshot(p, "desktop-winter", "winter")
        assert "stromeček" not in p.locator(DIALOG).inner_text()
        p.locator(DIALOG + " [data-zapletka-later]").click()
        assert p.locator("#screen-daily.active").count()
    with visit(browser, "2026-12-24", size=(320, 568)) as p:
        screenshot(p, "small", "christmas")
        p.locator(DIALOG + " [data-zapletka-close]").click()
        assert not p.locator(DIALOG).count()
    with visit(browser, "2026-12-24", size=(844, 390)) as p:
        screenshot(p, "landscape", "christmas")
    with visit(browser, "2027-01-04") as p:
        assert p.locator(TILE).is_visible() and not p.locator(DIALOG).count()
    with visit(browser, "2026-12-24", offline_catalogue=True) as p:
        assert p.locator(TILE).is_visible() and not p.locator(DIALOG).count()
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") is None

    with visit(browser, "2026-12-24", hold="leave") as p:
        assert p.locator("#screen-free.active").is_visible() and not p.locator(DIALOG).count()
        p.locator('.bottom-nav [data-nav="daily"]').click()
        p.locator(DIALOG).wait_for()
    with visit(browser, "2026-12-24", setup="""document.addEventListener('proplet:ready',()=>{
         const gate=document.createElement('dialog');gate.id='otherDialog';document.body.append(gate);
         gate.showModal();
       }, {once:true})""") as p:
        assert p.locator("#otherDialog[open]").count() and not p.locator(DIALOG).count()
        p.locator("#otherDialog").evaluate("dialog=>dialog.close()")
        p.locator(DIALOG).wait_for()

    with visit(browser, "2026-12-24", query="?open=zapletka") as p:
        p.locator("#screen-zapletka.active .edition").first.wait_for()
        p.locator("#screen-zapletka [data-act=domu]").first.click()
        p.locator(TILE).wait_for()
        assert not p.locator(DIALOG).count()
        assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") == "1"
    with visit(browser, "2026-12-24", starter=True) as p:
        p.locator("#screen-game.active").wait_for()
        assert not p.locator(DIALOG).count()
    for query in ("?auth=return", "?invite=TESTONLY", "?play=g4-e-009&kind=free"):
        with visit(browser, "2026-12-24", query=query) as p:
            assert not p.locator(DIALOG).count()
            assert p.evaluate("key=>localStorage.getItem(key)", RECEIPT + "guest") is None


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROME_PATH"))
        try:
            redesign(browser)
            exercise(browser)
            print("PASS Zápletka invitation, calendar, identity, queue, direct and protected entry, five viewports")
        finally:
            browser.close()
