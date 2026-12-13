"""Slice 8 Playwright behavioral acceptance suite (T1, T2, T4, T6).

Rule J compliant:
  - Ephemeral port 0 via ThreadingHTTPServer(("127.0.0.1", 0), ...)
  - Zero sleeps >= 1s (no time.sleep / wait_for_timeout)
  - External HTTP aborted via page.route to prove 100% offline self-hosted execution
  - Chromium and HTTP server always closed in try/finally

Run: python tools/test_redesign_browser.py
"""
import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=BASE)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    return srv, port


def attach_offline_guard(page):
    """Abort any non-127.0.0.1 HTTP(S) request and record external URLs."""
    external_urls = []
    page_errors = []

    def handle_route(route):
        url = route.request.url
        parsed = urlparse(url)
        if parsed.scheme in ("http", "https") and parsed.hostname not in ("127.0.0.1", "localhost"):
            external_urls.append(url)
            route.abort("blockedbyclient")
            return
        route.continue_()

    page.route("**/*", handle_route)
    page.on("pageerror", lambda err: page_errors.append(str(err)))
    return external_urls, page_errors


def check_t1_offline_fonts(context, base_url):
    page = context.new_page()
    try:
        external_urls, page_errors = attach_offline_guard(page)
        page.goto(f"{base_url}/index.html", wait_until="domcontentloaded")
        page.wait_for_function("() => document.fonts && document.fonts.status === 'loaded'")

        result = page.evaluate("""async () => {
            await document.fonts.ready;
            const loaded = [];
            for (const f of document.fonts) {
                if (f.status === 'loaded') loaded.push(f.family.replace(/["']/g, ''));
            }
            const h1 = document.querySelector('h1');
            const h1Font = h1 ? getComputedStyle(h1).fontFamily : '';
            const h1Rect = h1 ? h1.getBoundingClientRect() : { width: 0, height: 0 };
            return { loaded: [...new Set(loaded)], h1Font, h1Width: h1Rect.width };
        }""")

        assert not external_urls, f"T1 external requests leaked: {external_urls}"
        assert not page_errors, f"T1 pageerror on index.html: {page_errors}"
        assert "Inter" in result["loaded"], f"T1 Inter not loaded: {result['loaded']}"
        assert "Sofia Sans" in result["loaded"], f"T1 Sofia Sans not loaded: {result['loaded']}"
        assert ("Inter" in result["h1Font"]) or ("Sofia Sans" in result["h1Font"]), (
            f"T1 h1 fontFamily does not use Inter/Sofia Sans: {result['h1Font']}"
        )
        assert result["h1Width"] > 0, "T1 h1 rendered width must be > 0"
        print("PASS T1: offline self-hosted Inter & Sofia Sans loaded, zero external requests")
    finally:
        page.close()


def check_t2_header_and_aud_pictograms(context, base_url):
    for label, vw, vh in [("desktop", 1440, 900), ("mobile", 390, 844)]:
        page = context.new_page()
        page.set_viewport_size({"width": vw, "height": vh})
        try:
            external_urls, page_errors = attach_offline_guard(page)
            page.goto(f"{base_url}/index.html", wait_until="domcontentloaded")
            page.wait_for_selector("[data-aud-trigger]")

            overflow = page.evaluate(
                "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
            )
            assert overflow["sw"] <= overflow["iw"], (
                f"T2 ({label}) horizontal overflow: scrollWidth={overflow['sw']} > innerWidth={overflow['iw']}"
            )

            aud_btn = page.locator("[data-aud-trigger]")
            if label == "desktop":
                aud_btn.click()
                page.wait_for_function(
                    "() => { const p = document.getElementById('audPopover'); return p && !p.hidden; }"
                )

                svgs = page.evaluate("""() => {
                    const pop = document.getElementById('audPopover');
                    if (!pop) return [];
                    return [...pop.querySelectorAll('svg')].map(s => {
                        const r = s.getBoundingClientRect();
                        return { width: r.width, height: r.height };
                    });
                }""")
                assert len(svgs) == 6, f"T2 ({label}) expected 6 SVG pictograms in #audPopover, got {len(svgs)}"
                for idx, box in enumerate(svgs):
                    assert box["width"] >= 20, f"T2 ({label}) SVG #{idx} width {box['width']} < 20"

                page.keyboard.press("Escape")
                page.wait_for_function(
                    "() => { const p = document.getElementById('audPopover'); return p && p.hidden === true; }"
                )
                expanded = aud_btn.get_attribute("aria-expanded")
                assert expanded == "false", f"T2 ({label}) expected aria-expanded='false' after Escape, got {expanded}"
                print(f"PASS T2 ({label} {vw}x{vh}): no overflow, 6 SVG pictograms >= 20px, Escape closes")
            else:
                svg_count = page.evaluate(
                    "() => document.querySelectorAll('#audPopover svg').length"
                )
                assert svg_count == 6, f"T2 ({label}) expected 6 SVG pictograms mounted in #audPopover, got {svg_count}"
                print(f"PASS T2 ({label} {vw}x{vh}): no overflow, header & 6 SVG pictograms mounted")

            assert not external_urls, f"T2 ({label}) external requests leaked: {external_urls}"
            assert not page_errors, f"T2 ({label}) pageerror: {page_errors}"
        finally:
            page.close()


def check_t4_brand_landings(context, base_url):
    # High-SKU brand: proludic
    page = context.new_page()
    page.set_viewport_size({"width": 1440, "height": 900})
    try:
        external_urls, page_errors = attach_offline_guard(page)
        page.goto(f"{base_url}/brand.html?b=proludic", wait_until="domcontentloaded")
        page.wait_for_selector("#brandRoot h1")
        pro = page.evaluate("""() => ({
            h1: (document.querySelector('#brandRoot h1') || {}).textContent || '',
            seriesCount: document.querySelectorAll('#brandRoot .series-card').length,
        })""")
        assert "Proludic" in pro["h1"], f"T4 proludic h1 mismatch: {pro['h1']}"
        assert pro["seriesCount"] >= 20, f"T4 proludic expected >= 20 series cards, got {pro['seriesCount']}"
        assert not external_urls, f"T4 proludic external requests leaked: {external_urls}"
        assert not page_errors, f"T4 proludic pageerror: {page_errors}"

        # 0-SKU brand: rosehill (editorial copy + hub CTA + inquiry CTA, zero empty-error state)
        page.goto(f"{base_url}/brand.html?b=rosehill", wait_until="domcontentloaded")
        page.wait_for_selector("#brandRoot h1")
        rh = page.evaluate("""() => ({
            h1: (document.querySelector('#brandRoot h1') || {}).textContent || '',
            textLen: ((document.querySelector('#brandRoot') || {}).textContent || '').trim().length,
            hasHubCta: !!document.querySelector('#brandRoot a[href*="rosehill/"]'),
            hasInquiryCta: !!document.querySelector('#brandRoot [data-brand-inquiry="rosehill"]'),
            hasSeriesGrid: !!document.querySelector('#brandRoot .brand-series-grid'),
        })""")
        assert "Rosehill" in rh["h1"], f"T4 rosehill h1 mismatch: {rh['h1']}"
        assert rh["textLen"] > 80, f"T4 rosehill editorial copy too short: {rh['textLen']}"
        assert rh["hasHubCta"], "T4 rosehill missing /rosehill/ hub CTA"
        assert rh["hasInquiryCta"], "T4 rosehill missing inquiry CTA"
        assert not rh["hasSeriesGrid"], "T4 rosehill 0-SKU brand must not render empty .brand-series-grid"
        assert not external_urls, f"T4 rosehill external requests leaked: {external_urls}"
        assert not page_errors, f"T4 rosehill pageerror: {page_errors}"
        print(f"PASS T4: proludic ({pro['seriesCount']} series) & rosehill (0-SKU editorial + hub CTA)")
    finally:
        page.close()


def check_t6_corporate_and_hubs(context, base_url):
    page = context.new_page()
    page.set_viewport_size({"width": 1440, "height": 900})
    try:
        external_urls, page_errors = attach_offline_guard(page)

        # kontakti.html
        page.goto(f"{base_url}/kontakti.html", wait_until="domcontentloaded")
        page.wait_for_selector("form")
        kontakti = page.evaluate("""() => ({
            text: document.body.innerText || '',
            forms: document.querySelectorAll('form').length,
        })""")
        for needle in ["Бургас", "Варна", "492", "495", "490", "491"]:
            assert needle in kontakti["text"], f"T6 kontakti.html missing '{needle}'"
        assert kontakti["forms"] >= 1, "T6 kontakti.html missing native <form>"
        assert not page_errors, f"T6 kontakti.html pageerror: {page_errors}"

        # rosehill/index.html
        page.goto(f"{base_url}/rosehill/index.html", wait_until="domcontentloaded")
        page.wait_for_selector("[data-division]")
        page.wait_for_function(
            "() => [...document.querySelectorAll('img[src*=\"../img/\"]')].every(i => i.complete)"
        )
        rh = page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('img[src*="../img/"]')];
            return {
                divisions: document.querySelectorAll('[data-division]').length,
                imgCount: imgs.length,
                broken: imgs.filter(i => i.naturalWidth <= 0).map(i => i.getAttribute('src')),
            };
        }""")
        assert rh["divisions"] == 7, f"T6 rosehill/ expected 7 divisions, got {rh['divisions']}"
        assert rh["imgCount"] >= 7, f"T6 rosehill/ expected >= 7 local ../img/ images, got {rh['imgCount']}"
        assert not rh["broken"], f"T6 rosehill/ broken local images: {rh['broken']}"
        assert not page_errors, f"T6 rosehill/ pageerror: {page_errors}"

        # sanisphere/index.html
        page.goto(f"{base_url}/sanisphere/index.html", wait_until="domcontentloaded")
        page.wait_for_selector("[data-range]")
        page.wait_for_function(
            "() => [...document.querySelectorAll('img[src*=\"../img/\"]')].every(i => i.complete)"
        )
        ss = page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('img[src*="../img/"]')];
            return {
                ranges: document.querySelectorAll('[data-range]').length,
                imgCount: imgs.length,
                broken: imgs.filter(i => i.naturalWidth <= 0).map(i => i.getAttribute('src')),
            };
        }""")
        assert ss["ranges"] == 5, f"T6 sanisphere/ expected 5 ranges, got {ss['ranges']}"
        assert ss["imgCount"] >= 5, f"T6 sanisphere/ expected >= 5 local ../img/ images, got {ss['imgCount']}"
        assert not ss["broken"], f"T6 sanisphere/ broken local images: {ss['broken']}"
        assert not external_urls, f"T6 external requests leaked: {external_urls}"
        assert not page_errors, f"T6 sanisphere/ pageerror: {page_errors}"
        print(
            f"PASS T6: kontakti.html (2 offices, 4 phones, {kontakti['forms']} forms), "
            f"rosehill/ ({rh['divisions']} divisions, {rh['imgCount']} imgs), "
            f"sanisphere/ ({ss['ranges']} ranges, {ss['imgCount']} imgs)"
        )
    finally:
        page.close()


def main():
    srv, port = start_server()
    base_url = f"http://127.0.0.1:{port}"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                context = browser.new_context()
                try:
                    check_t1_offline_fonts(context, base_url)
                    check_t2_header_and_aud_pictograms(context, base_url)
                    check_t4_brand_landings(context, base_url)
                    check_t6_corporate_and_hubs(context, base_url)
                finally:
                    context.close()
            finally:
                browser.close()
    finally:
        srv.shutdown()
        srv.server_close()
    print("ALL PLAYWRIGHT BEHAVIORAL ORACLES PASSED")


if __name__ == "__main__":
    main()
