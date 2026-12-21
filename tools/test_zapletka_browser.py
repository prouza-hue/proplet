"""Play actual DOM controls against the dated synthetic catalogue in an isolated browser.

The .test origin uses production startup paths. Every request ends here, before
the network, and all writes (including analytics) stay inside the test.
"""
import json
import os
import sys
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.zapletka import published_on

PUBLIC = ROOT / "public"
FIXTURES = ROOT / "tests" / "fixtures" / "browser"
SAMPLE = json.loads((FIXTURES.parent / "zapletka" / "bank.json").read_text(encoding="utf-8"))
BY_ID = {board["id"]: board for board in SAMPLE["boards"]}
ORIGIN = "https://zapletka.test"
TILE = "#oneScreenToday [data-os-key=zapletka]"
HOST = "#screen-zapletka"


def exercise(browser, width, height):
    ctx = browser.new_context(
        viewport={"width": width, "height": height}, is_mobile=True, has_touch=True,
        timezone_id="Europe/Prague", locale="cs-CZ", service_workers="block",
    )
    day = "2026-12-24"
    errors, milestones = [], []
    first, last = BY_ID["z-easy-001"], BY_ID["z-easy-006"]
    config = json.loads((FIXTURES / "config.json").read_text(encoding="utf-8"))
    config["environment"] = "production"

    def route_local(route):
        req = route.request
        url = urlsplit(req.url)
        path = unquote(url.path)
        if url.scheme + "://" + url.netloc != ORIGIN:
            return route.abort()
        if path == "/api/zapletka":
            if day is None:
                return route.abort()
            result = published_on(date.fromisoformat(day))
            expected = {key: [b for b in SAMPLE["boards"] if b["pack"] == key and b["published"] <= day]
                        for key in ("easy", "hard", "master")}
            if result["decks"] != expected:
                raise AssertionError("The public browser suite requires the scheduled synthetic fixtures.")
            return route.fulfill(json=result)
        if path == "/api/config":
            return route.fulfill(json=config)
        if path in ("/api/product-event", "/api/product-events"):
            body = req.post_data_json
            for event in body.get("events", [body]):
                if event["event_type"].startswith("zapletka_"):
                    assert set(event) <= {"id", "event_type", "created_at"}
                    milestones.append((event["event_type"], req.headers.get("x-proplet-puzzle")))
            return route.fulfill(json={"ok": True})
        if path in ("/api/tajenka", "/api/spojky"):
            name = "tajenka.json" if path.endswith("tajenka") else "spojky-before-launch.json"
            return route.fulfill(path=FIXTURES / name, content_type="application/json")
        if path.startswith("/api/"):
            return route.fulfill(status=404, json={"detail": "unavailable in fixture"})
        f = (PUBLIC / (path.lstrip("/") or "index.html")).resolve()
        if not f.is_relative_to(PUBLIC) or not f.is_file():
            return route.fulfill(status=404, body="missing")
        types = {".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml"}
        return route.fulfill(path=f, content_type=types.get(f.suffix))

    ctx.route("**/*", route_local)
    p = ctx.new_page()
    p.set_default_timeout(9000)
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.clock.set_fixed_time("2026-12-24T11:00:00Z")
    get = lambda css: p.locator(HOST + " " + css)

    def act(key):
        get(f'[data-act="{key}"]:visible').last.tap()

    def find(row, word, trim=0):
        glyphs = get(f'#main [data-row="{row}"] .glyph')
        at = "".join(glyphs.all_text_contents()).upper().index(word)
        glyphs.nth(at).tap()
        glyphs.nth(at + len(word) - 1 - trim).tap()

    def answer(value):
        get("#answer").fill(value)
        get("#guess button").tap()

    def refresh(target):
        nonlocal day
        day = target
        p.evaluate("window.dispatchEvent(new Event('online'))")
        p.wait_for_function(
            "d=>JSON.parse(localStorage.getItem('proplet.zapletka.catalogue.v1'))?.serverToday===d",
            arg=target,
        )

    try:
        # A first visit via a shared address must reach the game before onboarding.
        p.goto(ORIGIN + "/?open=zapletka", wait_until="domcontentloaded")
        get(".edition").first.wait_for()
        assert p.evaluate("previewRuntime()===false") and "open=" not in p.url
        for key in ("master", "hard", "easy"):
            act(key)
            assert get(".edition").count() == 2
        get(".edition.e0").tap()
        find(0, first["rows"][0][2])
        # A new edition may arrive during play. Keep the current board and guess.
        get("#answer").fill("řekou")
        refresh("2026-12-26")
        assert get("#answer").input_value() == "řekou"
        get("#guess button").tap()
        assert get(".victory h1").inner_text() == first["answer"] + "!"
        act("home")
        assert get("[data-act=hard] .new-edition").is_visible()
        act("hard")
        assert get(".edition").count() == 3
        refresh("2027-01-17")
        act("easy")
        assert get(".edition").count() == 6
        get(".edition.e5").tap()
        find(0, last["rows"][0][2], trim=1)
        act("shift:r:1")
        answer("pečivo")
        assert not get("#answer").count()
        act("home")
        act("domu")
        p.locator(TILE).wait_for()
        assert "Pokračovat" in p.locator(TILE).inner_text()
        p.locator(TILE).tap()
        get(".solved").wait_for()
        assert not get("#answer").count()
        find(1, last["rows"][1][2])
        answer("pečou")
        assert get(".victory h1").inner_text() == last["answer"] + "!"
        act("extra")
        find(2, last["rows"][2][2])
        find(3, last["rows"][3][2])
        assert get(".reasons p").count() == 4
        p.evaluate("productAnalytics().flush()")
        assert milestones == [
            (event, key) for key in ("z-easy-001", "z-easy-006")
            for event in ("zapletka_started", "zapletka_completed")
        ], milestones
        # The catalogue endpoint goes away. Previously published boards remain playable.
        day = None
        p.reload(wait_until="domcontentloaded")
        get(".edition.e5").wait_for()
        assert "Vyřešeno" in get(".edition.e5").inner_text()
        assert p.locator(HOST).evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROME_PATH"))
        for size in [(390, 844), (690, 850)]:
            exercise(browser, *size)
            print("PASS Zápletka", size, "launch, update, re-entry, inflection, milestones and cache")
        browser.close()
