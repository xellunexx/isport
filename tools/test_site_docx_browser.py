"""Сайт.docx P0 click-through proof (Playwright, Chromium, 1440x900 + 375x812).

Rule J: ephemeral port 0, no sleeps >= 1s, external HTTP aborted, browser + server closed in finally.
Screenshots go to $SHOTS_DIR when set.  Run: python tools/test_site_docx_browser.py
"""
import functools
import hashlib
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get("SHOTS_DIR")
FAILS = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, name + ".png"))


def sha(rel):
    return hashlib.sha256(open(os.path.join(BASE, rel), "rb").read()).hexdigest()


# text-node geometry: element rects hide overflow of nowrap text, Range rects do not
OVERFLOW_JS = """sel => [...document.querySelectorAll(sel)].filter(c => c.offsetParent).map(c => {
  const r = c.getBoundingClientRect(); let worst = 0;
  const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode; if (!n.textContent.trim()) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const q of rg.getClientRects()) worst = Math.max(worst, q.right - r.right, q.bottom - r.bottom, r.left - q.left); }
  c.querySelectorAll('*').forEach(e => { const q = e.getBoundingClientRect(); if (q.width) worst = Math.max(worst, q.right - r.right, q.bottom - r.bottom); });
  return { t: c.innerText.replace(/\\s+/g, ' ').slice(0, 40), over: Math.round(worst) };
})"""

STATE_JS = """() => ({
  url: location.href,
  cards: [...document.querySelectorAll('#grid .card')].filter(c => c.offsetParent).length,
  tcards: [...document.querySelectorAll('#grid .tcard, #grid .dcard')].filter(c => c.offsetParent).length,
  open: [...document.querySelectorAll('.hdr-dd-panel, #audPopover')].filter(p => !p.hidden).map(p => p.id),
  h1: (document.querySelector('main h1, h1') || {}).innerText || '',
  bodyText: document.body.innerText.length,
  rec: (window.IC && IC.state && IC.state.rec) ? IC.state.rec.slug : null,
})"""


LINES_JS = """el => { if (!el) return 0; const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.25;
  const rg = document.createRange(); rg.selectNodeContents(el); const tops = new Set();
  for (const q of rg.getClientRects()) if (q.width > 1) tops.add(Math.round(q.top / (lh * 0.6)));
  return tops.size; }"""


def qa2(br, B):
    """Regression gates for the 7 operator screenshots of 2026-12-13 (QA round 2)."""
    for vw in (1280, 1366, 1440):
        ctx = br.new_context(viewport={"width": vw, "height": 860})
        ctx.route("**/*", lambda r: r.abort() if not r.request.url.startswith(B) else r.continue_())
        pg = ctx.new_page()
        err = []
        pg.on("pageerror", lambda e: err.append(str(e)))
        pg.goto(B + "/", wait_until="networkidle")

        # image 1 — ПРОДУКТИ / НАСТИЛКИ heads: one line, count right after the label, panel inside the viewport
        for trig in ("ddProducts", "ddFlooring"):
            pg.click(f"[data-dd-trigger={trig}]")
            heads = pg.evaluate(f"""() => [...document.querySelectorAll('#{trig} .hdr-dd-col .hdr-dd-head')].map(h => {{
              const s = h.querySelector('span') || h.firstChild, n = h.querySelector('small');
              const sr = s.getBoundingClientRect ? s.getBoundingClientRect() : h.getBoundingClientRect();
              return {{ t: h.innerText.replace(/\\s+/g, ' ').trim(), h: Math.round(h.getBoundingClientRect().height),
                        gap: n ? Math.round(n.getBoundingClientRect().left - sr.right) : 0 }}; }})""")
            lines = [pg.evaluate(LINES_JS, h) for h in pg.query_selector_all(f"#{trig} .hdr-dd-col .hdr-dd-head")]
            box = pg.evaluate(f"(() => {{ const r = document.getElementById('{trig}').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }})()")
            check(all(l == 1 for l in lines) and len({h["h"] for h in heads}) == 1,
                  f"{vw}px {trig}: every column head on one line, equal height {[(h['t'], l) for h, l in zip(heads, lines)]}")
            check(all(0 <= h["gap"] <= 16 for h in heads), f"{vw}px {trig}: count sits right after its label {[h['gap'] for h in heads]}")
            check(box[0] >= 0 and box[1] <= vw, f"{vw}px {trig}: panel inside the viewport {box}")
            if vw == 1366:
                shot(pg, f"qa2_{trig}_{vw}")
            pg.keyboard.press("Escape"); pg.mouse.click(5, 850)

        # image 3 — За нас: wide enough that every link is one line
        pg.click("[data-dd-trigger=ddAbout]")
        about = pg.evaluate("(() => { const r = document.getElementById('ddAbout').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.left), Math.round(r.right)]; })()")
        alines = [pg.evaluate(LINES_JS, a) for a in pg.query_selector_all("#ddAbout li a")]
        check(about[0] >= 280 and about[1] >= 0 and about[2] <= vw and alines and all(l == 1 for l in alines),
              f"{vw}px За нас: panel {about}, link lines {alines}")
        if vw == 1366:
            shot(pg, f"qa2_about_{vw}")
        pg.keyboard.press("Escape"); pg.mouse.click(5, 850)

        # image 2 — ЗА КОГО: wider cards, subtitles at most 2 lines, nothing outside its card
        pg.click("[data-aud-trigger]")
        sub = [pg.evaluate(LINES_JS, s) for s in pg.query_selector_all(".aud-pop-txt small")]
        ov = pg.evaluate(OVERFLOW_JS, ".aud-pop-card")
        check(len(sub) == 6 and max(sub) <= 2 and all(o["over"] <= 1 for o in ov), f"{vw}px ЗА КОГО: subtitle lines {sub}, overflow {[o['over'] for o in ov]}")
        if vw == 1366:
            shot(pg, f"qa2_aud_{vw}")
        pg.keyboard.press("Escape"); pg.mouse.click(5, 850)

        # image 4 — cart badge inside its button, never on the divider
        badge = pg.evaluate("""() => { const c = document.querySelector('.tray-count'), b = document.querySelector('.tray-btn'); if (!c || !b) return null;
          c.hidden = false; c.textContent = '1'; const q = c.getBoundingClientRect(), r = b.getBoundingClientRect();
          return { inside: q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && q.top >= r.top - 0.5 && q.bottom <= r.bottom + 0.5, pos: getComputedStyle(c).position }; }""")
        check(badge and badge["inside"] and badge["pos"] == "static", f"{vw}px cart badge inside the ЗАПИТВАНЕ button {badge}")
        if vw == 1366:
            pg.locator(".hdr-right, .tray-btn").first.screenshot(path=os.path.join(SHOTS, f"qa2_badge_{vw}.png")) if SHOTS else None

        # image 6 — map: every marker anchored inside Bulgaria, no two markers overlap, outline keeps its aspect
        pg.evaluate("document.querySelector('.home-map-canvas') && document.querySelector('.home-map-canvas').scrollIntoView()")
        pg.wait_for_timeout(300)
        mp = pg.evaluate("""() => { const st = document.querySelector('.bg-map-stage'), M = window.IC_BGMAP; if (!st || !M) return null;
          const path = st.querySelector('.bg-map-shape path'), sr = st.getBoundingClientRect();
          const pins = [...st.querySelectorAll('.home-map-pin')];
          const outside = pins.filter(p => !path.isPointInFill(new DOMPoint(parseFloat(p.dataset.ax) / 100 * M.W, parseFloat(p.dataset.ay) / 100 * M.H))).map(p => p.getAttribute('aria-label'));
          const rs = pins.map(p => { const r = p.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
          let overlaps = 0; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
            const a = rs[i], b = rs[j]; if (a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1) overlaps++; }
          return { n: pins.length, outside, overlaps, aspect: +(sr.width / sr.height).toFixed(3), want: +(M.W / M.H).toFixed(3) }; }""")
        check(mp and mp["n"] >= 5 and not mp["outside"] and mp["overlaps"] == 0 and abs(mp["aspect"] - mp["want"]) < 0.01,
              f"{vw}px map: {mp}")
        if vw == 1366:
            pg.locator(".home-map-canvas").screenshot(path=os.path.join(SHOTS, f"qa2_map_{vw}.png")) if SHOTS else None

        # image 5 — footer in Monograph: white, ink links, logo image, no black demo slab
        ft = pg.evaluate("""() => { const f = document.querySelector('.ftr'); if (!f) return null; const cs = getComputedStyle(f);
          const a = f.querySelector('.ftr-col li a'), img = f.querySelector('.ftr-logo img');
          const note = document.querySelector('.foot, .pg-foot');
          return { bg: cs.backgroundColor, link: a && getComputedStyle(a).color, logo: !!(img && img.naturalWidth), word: !!f.querySelector('.ftr-logo b'),
                   note: note ? getComputedStyle(note).backgroundColor : 'none' }; }""")
        check(ft and ft["bg"] == "rgb(255, 255, 255)" and ft["link"] == "rgb(21, 21, 21)" and ft["logo"] and not ft["word"]
              and ft["note"] in ("none", "rgb(255, 255, 255)", "rgba(0, 0, 0, 0)"), f"{vw}px footer Monograph {ft}")
        if vw == 1366:
            pg.locator(".ftr").screenshot(path=os.path.join(SHOTS, f"qa2_footer_{vw}.png")) if SHOTS else None
        check(not err, f"{vw}px home: no JS errors {err[:2]}")
        ctx.close()

    ctx = br.new_context(viewport={"width": 1366, "height": 860})
    ctx.route("**/*", lambda r: r.abort() if not r.request.url.startswith(B) else r.continue_())
    pg = ctx.new_page()
    # images 3 + 7 — one logo on every page (static pages shipped a text wordmark / orange SVG mark)
    for path in ["/", "/catalog.html", "/projects.html", "/filosofiya.html", "/kontakti.html", "/brand.html?b=innoflex",
                 "/uslugi.html", "/catalogs.html", "/karieri.html", "/rosehill/index.html", "/.server/webroot/brand/proludic/index.html"]:
        pg.goto(B + path, wait_until="networkidle")
        lg = pg.evaluate("""() => { const l = document.querySelector('#hdr .logo, .hdr .logo, header .logo'); if (!l) return null;
          const i = l.querySelector('img.logo-img'); return { img: !!(i && i.naturalWidth && /logo-infraconcept\\.png/.test(i.src)), old: !!l.querySelector('.logo-word, .logo-mark') }; }""")
        check(lg is not None and lg["img"] and not lg["old"], f"{path}: header shows the Infraconcept logo image {lg}")
    # image 7 — Innoflex brand page leads to the Innoflex site (/innoflex/)
    pg.goto(B + "/brand.html?b=innoflex", wait_until="networkidle")
    hub = pg.evaluate("[...document.querySelectorAll('.brand-hero a')].map(a => a.getAttribute('href')).filter(h => /^innoflex\\//.test(h))")
    check(len(hub) >= 1, f"brand.html?b=innoflex links the Innoflex site {hub}")
    r = pg.request.get(B + "/innoflex/index.html")
    check(r.status == 200 and "Innoflex" in r.text(), f"/innoflex/index.html -> HTTP {r.status}")
    shot(pg, "qa2_innoflex_brand")
    pg.click("[data-dd-trigger=ddBrands]")
    hubs = pg.evaluate("[...document.querySelectorAll('#ddBrands .hdr-brand-hub')].map(a => a.getAttribute('href'))")
    check(any(h.endswith("innoflex/index.html") for h in hubs) and len(hubs) >= 3, f"ПРОИЗВОДИТЕЛИ hub links {hubs}")
    pg.keyboard.press("Escape")
    # standard Cyrillic letter shapes: Sofia Sans under lang="bg" must draw exactly the standard (RUS) glyphs,
    # i.e. the font default is standard; a page-level CSS toggle cannot do this (verified)
    pg.evaluate("""() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;padding:4px';
      [['bg', 'bg'], ['ru', 'ru']].forEach(([k, lang]) => { const s = document.createElement('div'); s.id = 'cyr-' + k; s.lang = lang;
        s.textContent = 'дтвлжгп Дълго време'; s.style.cssText = 'font:400 32px "Sofia Sans";line-height:40px;white-space:nowrap'; box.appendChild(s); });
      document.body.appendChild(box); }""")
    pg.wait_for_timeout(300)
    px = {k: pg.locator(f"#cyr-{k}").screenshot() for k in ("bg", "ru")}
    check(px["bg"] == px["ru"], f"standard Cyrillic shapes: Sofia Sans lang=bg renders identical to standard (RUS) glyphs ({px['bg'] == px['ru']})")
    ctx.close()


def main():
    for sub in ["cyrillic", "cyrillic-ext", "greek", "latin", "latin-ext"]:
        check(sha(f"assets/fonts/sofia-{sub}.woff2") != sha(f"assets/fonts/sofia-italic-{sub}.woff2"),
              f"font sofia-{sub}.woff2 differs from its italic twin")

    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=BASE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    B = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            try:
                ctx = br.new_context(viewport={"width": 1440, "height": 900})
                ctx.route("**/*", lambda r: r.abort() if not r.request.url.startswith(B) else r.continue_())
                pg = ctx.new_page()
                errors = []
                pg.on("pageerror", lambda e: errors.append(str(e)))
                pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                bad_status = []
                pg.on("response", lambda r: bad_status.append(f"{r.status} {r.url}") if r.status >= 400 and r.url.startswith(B) else None)

                # ---- fonts: computed style upright
                pg.goto(B + "/", wait_until="networkidle")
                fs = pg.evaluate("""() => ['.hdr-dd-col li a', '.aud-pop-txt small', '.ftr-desc', 'body'].map(s => {
                    const e = document.querySelector(s); return [s, e ? getComputedStyle(e).fontStyle : 'missing']; })""")
                for s, v in fs:
                    check(v == "normal", f"fontStyle normal on {s} ({v})")
                shot(pg, "01_home")

                # ---- НАСТИЛКИ: every link, from / and from /catalog.html
                for start in ["/", "/catalog.html"]:
                    pg.goto(B + start, wait_until="networkidle")
                    links = pg.evaluate("[...document.querySelectorAll('#ddFlooring a')].map(a => [a.innerText.replace(/\\s+/g,' ').trim(), a.getAttribute('href')])")
                    check(len(links) >= 15, f"НАСТИЛКИ has {len(links)} links (from {start})")
                    for i, (txt, href) in enumerate(links):
                        pg.goto(B + start, wait_until="networkidle")
                        errors.clear(); bad_status.clear()
                        pg.click("[data-dd-trigger=ddFlooring]")
                        if i == 0 and start == "/catalog.html":
                            shot(pg, "04_flooring_dropdown")
                            fov = pg.evaluate(OVERFLOW_JS, "#ddFlooring .hdr-dd-col")
                            check(all(o["over"] <= 1 for o in fov), f"НАСТИЛКИ: no text runs outside its column {fov}")
                        pg.locator("#ddFlooring a").nth(i).click()
                        pg.wait_for_load_state("networkidle")
                        pg.wait_for_function("() => window.appReady || !document.getElementById('grid')", timeout=15000)
                        pg.wait_for_timeout(400)  # store.js hash debounce is 300ms
                        st = pg.evaluate(STATE_JS)
                        # cat-only links (e.g. "Всички настилки") open the series-card browse view by design
                        ok = ((st["cards"] + st["tcards"]) >= 1 if "catalog.html" in href else st["bodyText"] > 1500)
                        check(ok and not st["open"] and not errors and not bad_status,
                              f"НАСТИЛКИ from {start}: [{txt}] -> {st['cards']} cards, open={st['open']}, errors={errors[:2]}, 4xx={bad_status[:2]}")
                pg.goto(B + "/catalog.html#/c?cat=flooring&purp=tiles.ck_floors", wait_until="networkidle")
                pg.wait_for_timeout(400)
                n = pg.evaluate(STATE_JS)["cards"]
                check(n >= 24, f"catalog.html#/c?cat=flooring&purp=tiles.ck_floors renders {n} cards (first page)")
                shot(pg, "05_flooring_tiles_ck_floors")

                # ---- ПРОДУКТИ: 5 columns on one row, English brand names
                pg.goto(B + "/", wait_until="networkidle")
                pg.click("[data-dd-trigger=ddProducts]")
                cols = pg.evaluate("""() => [...document.querySelectorAll('#ddProducts .hdr-dd-col')].map(c => {
                  const h = c.querySelector('.hdr-dd-head').getBoundingClientRect();
                  return { top: Math.round(h.top), h: Math.round(h.height), links: [...c.querySelectorAll('li a')].map(a => a.innerText.trim()) }; })""")
                check(len(cols) == 5 and len({c["top"] for c in cols}) == 1 and len({c["h"] for c in cols}) == 1,
                      f"ПРОДУКТИ: 5 aligned column heads {[(c['top'], c['h']) for c in cols]}")
                hb = pg.evaluate("[...document.querySelectorAll('#ddProducts .hdr-dd-head, #ddFlooring .hdr-dd-head')].map(h => getComputedStyle(h).borderBottomWidth)")
                check(all(w != "0px" for w in hb), f"column heads keep their hairline {hb}")
                cyr = [l for c in cols for l in c["links"] if any("Ѐ" <= ch <= "ӿ" for ch in l)]
                check(not cyr, f"ПРОДУКТИ brand links English (cyrillic: {cyr})")
                ov = pg.evaluate(OVERFLOW_JS, "#ddProducts .hdr-dd-col")
                check(all(o["over"] <= 1 for o in ov), f"ПРОДУКТИ: no text runs outside its column {ov}")
                shot(pg, "03_products_dropdown")

                # ---- ЗА КОГО: 6 cards, zero text outside its card
                pg.keyboard.press("Escape")
                pg.click("[data-aud-trigger]")
                ov = pg.evaluate(OVERFLOW_JS, ".aud-pop-card")
                check(len(ov) == 6 and all(o["over"] <= 1 for o in ov), f"ЗА КОГО: 6 cards, no overflow {ov}")
                bw = pg.evaluate("[...document.querySelectorAll('.aud-pop-card')].map(c => { const s = getComputedStyle(c); return [s.borderTopWidth, s.borderBottomWidth, s.borderLeftWidth, s.borderRightWidth]; })")
                check(all(len(set(b)) == 1 and b[0] != "0px" for b in bw), f"ЗА КОГО cards keep all 4 borders {bw[:2]}")
                shot(pg, "06_aud_popover")

                # ---- ЗА КОГО from catalog.html: same-page hash nav keeps the persona + closes popover
                pg.goto(B + "/catalog.html", wait_until="networkidle")
                pg.click("[data-aud-trigger]")
                slug = pg.get_attribute(".aud-pop-card >> nth=0", "data-aud-slug")
                pg.click(".aud-pop-card >> nth=0")
                pg.wait_for_timeout(400)
                st = pg.evaluate(STATE_JS)
                check(st["rec"] == slug and not st["open"] and st["cards"] >= 1,
                      f"ЗА КОГО on catalog.html -> rec={st['rec']} (want {slug}), open={st['open']}, cards={st['cards']}")

                # ---- УСЛУГИ
                pg.goto(B + "/", wait_until="networkidle")
                pg.click("[data-dd-trigger=ddServices]")
                svc = pg.evaluate("[...document.querySelectorAll('#ddServices a')].map(a => [a.innerText.trim(), a.getAttribute('href')])")
                labels = " | ".join(s[0] for s in svc)
                check(len(svc) == 4 and "Всички услуги" not in labels and "Във вашия регион" not in labels, f"УСЛУГИ: {labels}")
                shot(pg, "07_services_dropdown")
                for _, href in svc:
                    r = pg.request.get(B + "/" + href)
                    check(r.status == 200 and len(r.text()) > 3000, f"УСЛУГИ {href} -> HTTP {r.status}")

                # ---- ПРОИЗВОДИТЕЛИ: all enabled brands, English, logos load, links work
                pg.keyboard.press("Escape")
                pg.click("[data-dd-trigger=ddBrands]")
                pg.wait_for_function("() => [...document.querySelectorAll('#ddBrands img')].every(i => i.complete && i.src)", timeout=10000)
                info = pg.evaluate("""() => ({
                  enabled: Object.entries(window.IC_BRANDS).filter(([, b]) => b && b.enabled !== false).map(([s]) => s),
                  items: [...document.querySelectorAll('#ddBrands .hdr-brand-main')].map(a => ({ href: a.getAttribute('href'), name: a.querySelector('b').innerText, img: a.querySelector('img').naturalWidth })),
                  inView: (() => { const r = document.getElementById('ddBrands').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })(),
                })""")
                check(len(info["items"]) == len(info["enabled"]) >= 20, f"ПРОИЗВОДИТЕЛИ lists {len(info['items'])}/{len(info['enabled'])} brands")
                check(all(i["img"] > 0 for i in info["items"]), "ПРОИЗВОДИТЕЛИ: every logo decoded")
                check(not [i for i in info["items"] if any("Ѐ" <= ch <= "ӿ" for ch in i["name"])], "ПРОИЗВОДИТЕЛИ names English")
                check(info["inView"], "ПРОИЗВОДИТЕЛИ panel inside the viewport")
                ov = pg.evaluate(OVERFLOW_JS, "#ddBrands .hdr-brand")
                check(all(o["over"] <= 1 for o in ov), "ПРОИЗВОДИТЕЛИ: no brand text overflows its tile")
                shot(pg, "08_brands_dropdown")
                for it in info["items"]:
                    pg.goto(B + "/" + it["href"], wait_until="domcontentloaded")
                    pg.wait_for_selector(".brand-hero h1, .brand-hero", timeout=10000)
                    check(it["name"] in pg.inner_text(".brand-hero"), f"brand page {it['href']} renders {it['name']}")

                # ---- brand hero CTAs on one row
                for slug in ["proludic", "rosehill", "corkeen", "conradi-kaiser"]:
                    pg.goto(B + f"/brand.html?b={slug}", wait_until="networkidle")
                    tops = pg.evaluate("[...document.querySelectorAll('.brand-hero-actions > *')].map(b => Math.round(b.getBoundingClientRect().top))")
                    check(len(tops) >= 2 and len(set(tops)) == 1, f"brand {slug}: {len(tops)} CTAs on one row {tops}")
                    if slug == "proludic":
                        shot(pg, "02_brand_proludic")

                # ---- catalog bare: 5 division cards
                pg.goto(B + "/catalog.html", wait_until="networkidle")
                d = pg.evaluate("[...document.querySelectorAll('.dcard')].map(c => c.dataset.tcat)")
                check(d == ["play", "sport", "flooring", "park", "pieto"], f"catalog.html divisions {d}")
                pg.click(".dcard[data-tcat=pieto]")
                pg.wait_for_timeout(400)
                check(not errors, f"clicking Пието division: no JS errors {errors[:2]}")

                # ---- every Сайт.docx page: Monograph active, square + flat components, no JS errors
                docx_pages = [
                    ("/kontakti.html", "09_kontakti"), ("/rosehill/index.html", "10_rosehill"),
                    ("/sanisphere/index.html", "11_sanisphere"), ("/uslugi-personalizirani.html", "12_personalizirani"),
                    ("/uslugi-montazh.html", "12b_montazh"), ("/uslugi-nastilki-narachnik.html", "12c_narachnik"),
                    ("/uslugi-poseshtaemost-gdpr.html", "12d_gdpr"), ("/catalogs.html", "13_catalogs"),
                    ("/filosofiya.html", "15_filosofiya"), ("/matinale.html", "16_matinale"), ("/karieri.html", "17_karieri"),
                    ("/obshi-usloviya.html", "18_usloviya"), ("/brand.html?b=sportkapt", "19_sportkapt"),
                    ("/brand.html", "20_brand_dir"), ("/.server/webroot/brand/proludic/index.html", "21_seo_brand"),
                ]
                for path, name in docx_pages:
                    errors.clear()
                    pg.goto(B + path, wait_until="networkidle")
                    info = pg.evaluate("""() => {
                      const vis = [...document.querySelectorAll('main *, section *, .wrap *, body > div *')].filter(e => e.offsetParent && e.getBoundingClientRect().width > 40);
                      const round = vis.filter(e => parseFloat(getComputedStyle(e).borderTopLeftRadius) > 2 && !/^(svg|path|circle|input)$/i.test(e.tagName)).map(e => e.tagName + '.' + String(e.className).split(' ')[0]);
                      const shadow = vis.filter(e => getComputedStyle(e).boxShadow !== 'none').map(e => e.tagName + '.' + String(e.className).split(' ')[0]);
                      const italic = vis.filter(e => getComputedStyle(e).fontStyle === 'italic' && !e.closest('em, i')).map(e => e.tagName + '.' + String(e.className).split(' ')[0]);
                      return { concept: document.documentElement.dataset.concept, round: [...new Set(round)].slice(0, 6), shadow: [...new Set(shadow)].slice(0, 6), italic: [...new Set(italic)].slice(0, 6) };
                    }""")
                    check(info["concept"] == "monograph", f"{path}: Monograph active ({info['concept']})")
                    check(not info["round"] and not info["shadow"], f"{path}: square, flat components (round={info['round']}, shadow={info['shadow']})")
                    check(not info["italic"], f"{path}: no unintended italic {info['italic']}")
                    check(not errors, f"{path}: no JS errors {errors[:2]}")
                    tops = pg.evaluate("[...document.querySelectorAll('.hub-hero .hub-actions > *')].map(b => Math.round(b.getBoundingClientRect().top))")
                    if tops:
                        check(len(set(tops)) == 1, f"{path}: hub hero CTAs on one row {tops}")
                    shot(pg, name)

                # ---- QA round 2 (operator screenshots 2026-12-13)
                qa2(br, B)

                # ---- mobile: header still mounts, flooring link works from the burger
                m = br.new_context(viewport={"width": 375, "height": 812})
                m.route("**/*", lambda r: r.abort() if not r.request.url.startswith(B) else r.continue_())
                mp = m.new_page()
                merr = []
                mp.on("pageerror", lambda e: merr.append(str(e)))
                mp.goto(B + "/catalog.html#/c?cat=flooring&purp=tiles.ck_floors", wait_until="networkidle")
                mp.wait_for_timeout(400)
                check(mp.evaluate(STATE_JS)["cards"] >= 1 and not merr, f"mobile flooring deep link renders cards, errors={merr[:2]}")
                shot(mp, "14_mobile_flooring")
                m.close()
            finally:
                br.close()
    finally:
        srv.shutdown()
        srv.server_close()

    print(f"\n{len(FAILS)} failures")
    for f in FAILS:
        print("  -", f)
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
