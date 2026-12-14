#!/usr/bin/env python3
"""Taps through Barcode's screens in Chrome with a pretend Android side (mock_bridge.js),
checks the main flows, and saves phone-sized screenshots to ci-out/web/."""
import functools
import http.server
import os
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
WWW = ROOT / "app/src/main/assets/www"
OUT = ROOT / "ci-out/web"
OUT.mkdir(parents=True, exist_ok=True)
MOCK = (ROOT / "tests/web/mock_bridge.js").read_text()

problems = []
checks = []


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WWW))
    handler.log_message = lambda *a: None
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    base = f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
    chrome = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome) if chrome else pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 412, "height": 892}, device_scale_factor=2, is_mobile=True, has_touch=True)
        ctx.add_init_script(MOCK)
        errors = []

        def page_for(query, name):
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"{name}: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
            page.goto(f"{base}?{query}")
            page.wait_for_function("document.querySelector('#main') && document.querySelector('#main').children.length > 0", timeout=8000)
            page.wait_for_timeout(500)
            return page

        def shot(page, name, full=False):
            page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)

        def ok(cond, msg):
            (checks if cond else problems).append(msg)

        # Home with sample data
        p = page_for("demo=1&reset=1", "home")
        ok(p.locator(".pitem").count() >= 5, "home lists the 5 sample products")
        shot(p, "01-home")
        # Result screen for noodles, then scroll to each section
        p = page_for("demo=1&screen=result&code=8900000000017", "result")
        ok(p.locator("#verdict").inner_text() in ("Avoid", "Poor"), "noodles verdict is Avoid or Poor")
        ok(p.locator(".hex").count() >= 1, "FSSAI warnings show")
        ok(p.locator("#reasons .reason").count() >= 3, "reasons are listed")
        ok(p.locator("#personal .flag").count() >= 1, "personal flags show")
        shot(p, "02-result-top")
        p.locator("#reasons").scroll_into_view_if_needed()
        shot(p, "03-result-reasons")
        p.locator("#parts").scroll_into_view_if_needed()
        shot(p, "04-result-parts")
        for sid in ("secIngredients", "secAdditives", "secClaims"):
            el = p.locator(f"#{sid}")
            if el.count():
                el.locator("summary").click()
        p.locator("#secIngredients").scroll_into_view_if_needed()
        shot(p, "05-result-ingredients")
        p.locator("#secAdditives").scroll_into_view_if_needed()
        shot(p, "06-result-additives")
        ok(p.locator("#secClaims").count() == 1, "claims section exists")
        p.locator("#secClaims").scroll_into_view_if_needed()
        shot(p, "07-result-claims")
        p.locator(".add-row").first.click()
        p.wait_for_timeout(300)
        ok(p.locator(".sheet-panel").count() == 1, "tapping an additive opens its info sheet")
        shot(p, "08-additive-sheet")
        p.locator(".sheet-scrim").click()
        # Share and Ask Claude
        msgs = []
        p.on("console", lambda m: msgs.append(m.text))
        p.locator("#shareBtn").click()
        p.wait_for_timeout(1200)
        p.locator("#askClaude").scroll_into_view_if_needed()
        p.locator("#askClaude").click()
        p.wait_for_timeout(300)
        ok(any(m.startswith("SHARE_IMAGE") for m in msgs), "share makes an image")
        ok(any(m.startswith("SHARE_TEXT claude") for m in msgs), "Ask Claude sends a prompt to Claude")
        # Healthier options
        p.locator("#altBtn").click()
        p.wait_for_timeout(800)
        ok(p.locator(".sheet-panel .pitem").count() >= 1, "healthier options list appears")
        shot(p, "09-alternatives")

        # Scan flow: found in Open Food Facts
        p = page_for("demo=1", "scan")
        p.locator("#scanBtn").click()
        p.wait_for_function("document.querySelector('#verdict')", timeout=6000)
        ok(True, "scanning a known barcode opens its score")
        shot(p, "10-scanned-chips")

        # Scan flow: missing -> label photo -> review -> score
        p = page_for("demo=1&scan=8909999999992", "missing")
        p.locator("#scanBtn").click()
        p.wait_for_function("document.querySelector('#shot-nutrition')", timeout=6000)
        ok(True, "a missing barcode goes to label photos")
        shot(p, "11-label")
        p.locator("#shot-nutrition").click()
        p.locator("#srcCamera").click()
        p.wait_for_function("document.querySelector('#shot-nutrition.done')", timeout=6000)
        # The front of the pack is where claims come from.
        p.locator("#shot-front").click()
        p.locator("#srcCamera").click()
        p.wait_for_function("document.querySelector('#shot-front.done')", timeout=6000)
        shot(p, "12-label-read")
        p.locator("#toReview").click()
        p.wait_for_selector("#n-energyKcal")
        ok(p.locator("#n-energyKcal").input_value() == "486", "energy read from the photo")
        ok(p.locator("#n-sugars").input_value() == "30.2", "sugar read from the photo")
        ok("Maida" in p.locator("#fIngredients").input_value(), "ingredients read from the photo")
        p.locator("#fName").fill("Choco cream biscuits")
        shot(p, "13-review", full=True)
        p.locator("#scoreIt").click()
        p.wait_for_function("document.querySelector('#verdict')", timeout=6000)
        ok(p.locator("#secClaims").count() == 1, "claims from the front-of-pack photo were checked")
        shot(p, "14-label-scored")

        # Compare, basket, profile, settings, how it works
        p = page_for("demo=1&screen=compare", "compare")
        ok(p.locator("table.cmp tr").count() >= 10, "compare table has rows")
        shot(p, "15-compare", full=True)
        p = page_for("demo=1&screen=basket", "basket")
        ok(p.locator(".pitem").count() >= 3, "shop-mode list ranks products")
        shot(p, "16-basket")
        p = page_for("demo=1&screen=profile", "profile")
        shot(p, "17-profile", full=True)
        p = page_for("demo=1&screen=settings", "settings")
        ok(p.locator("#mirageGet").count() == 1, "Mirage download button shows when supported")
        shot(p, "18-settings", full=True)
        p = page_for("demo=1&screen=how", "how")
        shot(p, "19-how", full=True)
        # Mirage compare flow
        p = page_for("demo=1&screen=label&mirage=1", "mirage")
        p.locator("#engineSeg button:nth-child(3)").click()
        p.locator("#shot-nutrition").click()
        p.locator("#srcGallery").click()
        p.wait_for_selector(".ocr-cmp", timeout=6000)
        ok(p.locator(".ocr-cmp > div").count() == 2, "ML Kit and Mirage shown side by side")
        shot(p, "20-mirage-compare")
        p.locator(".ocr-cmp button").nth(1).click()
        p.wait_for_function("document.querySelector('#shot-nutrition.done')", timeout=6000)
        ok(True, "Mirage's reading can be used")
        # Night look
        p = page_for("demo=1&screen=result&code=8900000000024&theme=dark", "dark")
        ok(p.locator("html[data-theme=dark]").count() == 1, "night theme applies")
        shot(p, "21-result-oats-dark")
        p = page_for("demo=1&theme=dark", "darkhome")
        shot(p, "22-home-dark")

        real = [e for e in errors if "favicon" not in e]
        if real:
            problems.append("console errors: " + " | ".join(real[:8]))
        browser.close()
    httpd.shutdown()
    (OUT / "checks.txt").write_text("\n".join(checks) + "\n")
    (OUT / "problems.txt").write_text("\n".join(problems) + "\n")
    print(f"{len(checks)} checks passed, {len(problems)} problems")
    for x in problems:
        print("PROBLEM:", x)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
