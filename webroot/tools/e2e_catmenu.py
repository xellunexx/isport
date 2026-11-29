# E2E regression — Gebal Dubai catalogue (2026-11-01, gb4 hero landing).
# Landing purity; nav -> catalog.html; bare = Dubai landing (hero search,
# popular pills, division cards, NO filter table); filtered = pill filters +
# Toros browse panes -> product grid; deep links.
import os, sys, threading, functools, http.server, socketserver, time
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8139

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    handler = functools.partial(Quiet, directory=BASE)
    with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), handler) as httpd:
        httpd.serve_forever()

threading.Thread(target=serve, daemon=True).start()
time.sleep(0.5)
ROOT = f"http://127.0.0.1:{PORT}"

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (f"   [{extra}]" if extra else ""))
    if not cond: fails.append(name)

errors = []
with sync_playwright() as pw:
    br = pw.chromium.launch()
    pg = br.new_page(viewport={"width": 1400, "height": 900})
    pg.on("pageerror", lambda e: errors.append(str(e)))

    # ── 1. landing purity ────────────────────────────────────────────────
    pg.goto(f"{ROOT}/index.html"); pg.wait_for_timeout(1200)
    check("landing: no catalogue teaser section", pg.locator("#catTeaser").count() == 0)
    check("landing: no static link to catalog.html (outside footer chrome)",
          pg.evaluate("![...document.querySelectorAll('main a[href^=\"catalog.html\"]')].filter(a => !a.closest('footer')).length"))
    check("landing: hero CTA keeps only DIY", pg.locator(".hero-cta #diyOpenHero").count() == 1
          and pg.locator(".hero-cta a").count() == 0)
    check("landing: nav still offers Каталог", pg.locator('#hdrNav a[href="catalog.html"]').count() == 1)

    # ── 2. nav Каталог → direct navigation (chooser overlay retired) ─────
    pg.click('#hdrNav a[href="catalog.html"]'); pg.wait_for_timeout(1200)
    check("nav → catalog.html directly (no overlay)",
          pg.url.endswith("/catalog.html") or "catalog.html#" in pg.url, pg.url.split("/")[-1][:50])
    check("no chooser overlay anywhere", pg.locator("#cmenu").count() == 0)
    check("corporate footer via footer.js", pg.locator("footer.ic-corp-foot .foot-col").count() == 4)

    # ── 3. bare state → Gebal Dubai landing (hero + division cards) ──────
    check("bare: cat-bare body class", pg.evaluate("document.body.classList.contains('cat-bare')"))
    check("bare: Dubai hero rendered (kicker + headline)",
          pg.locator(".chero-kick").is_visible() and pg.locator(".chero-title").is_visible())
    check("bare: giant headline non-empty",
          len((pg.locator(".chero-title").inner_text() or "").strip()) > 8)
    check("bare: big pill search with real product count",
          "2579" in (pg.locator("#heroQ").get_attribute("placeholder") or "").replace(" ", ""))
    check("bare: popular-search pills (Gebal anatomy)",
          pg.locator(".chero-pop").count() == 4)
    check("bare: 4 big division photo cards",
          pg.locator(".dcard[data-tcat]").count() == 4)
    check("bare: whole filter machinery hidden (deck, flatf, res-head)",
          not pg.locator(".deck-wrap").is_visible() and
          pg.locator("#flatf .ff-row").count() == 0 and
          not pg.locator("#resHead").is_visible())
    check("no product cards on bare landing", pg.locator("#grid .card").count() == 0)
    check("no hub-mode (retired)", pg.evaluate("!document.body.classList.contains('hub-mode')"))
    check("old deck rows gone from DOM",
          pg.locator("#deckCats").count() == 0 and pg.locator("#deckGroup2").count() == 0)

    # hero search commits q like Gebal's Search button
    pg.fill("#heroQ", "пейка"); pg.click(".chero-go"); pg.wait_for_timeout(900)
    check("hero search → results grid + q in hash",
          "q=" in pg.url and pg.locator("#grid .card").count() > 0, pg.url.split("#")[-1])
    check("filtered state reveals deck + flatf rows",
          pg.locator(".deck-wrap").is_visible() and pg.locator("#flatf .ff-row").count() >= 4)
    pg.evaluate("IC.clearAll(true)"); pg.wait_for_timeout(800)
    check("clear → back to Dubai landing", pg.evaluate("document.body.classList.contains('cat-bare')")
          and pg.url.endswith("#/c"))

    # popular-search pill → deep-link commit (Gebal popular searches)
    pg.locator(".chero-pop").first.click(); pg.wait_for_timeout(900)
    check("popular pill → filtered results URL",
          "purp=multiplay" in pg.url and pg.locator("#grid .card").count() > 0, pg.url.split("#")[-1])
    pg.evaluate("IC.clearAll(true)"); pg.wait_for_timeout(800)

    # division card → division state (cat committed, flatf appears)
    pg.locator('.dcard[data-tcat="play"]').click(); pg.wait_for_timeout(900)
    check("division card → /c?cat=play", "cat=play" in pg.url, pg.url.split("#")[-1])
    check("division: flatf rows appear (labeled, counted)",
          pg.locator("#flatf .ff-row").count() >= 6 and pg.locator("#flatf .ff-l").count() >= 6,
          pg.evaluate("[...document.querySelectorAll('#flatf .ff-row')].map(r=>r.dataset.g).join(',')"))
    check("flatf: options carry counts", pg.locator("#flatf .ff-opt i").count() > 20)
    check("cat option marked .on", pg.locator('#flatf .ff-row[data-g="cat"] .ff-opt.on').count() == 1)
    check("series row appears under play",
          pg.locator('#flatf .ff-row[data-g="series"]').count() == 1)

    # flat option single-click commit (switch division park→play→park)
    pg.locator('#flatf .ff-row[data-g="cat"] .ff-opt[data-rv="park"]').click(); pg.wait_for_timeout(800)
    check("cat option click → /c?cat=park immediately", "cat=park" in pg.url, pg.url.split("#")[-1])
    pg.locator('#flatf .ff-row[data-g="cat"] .ff-opt[data-rv="play"]').click(); pg.wait_for_timeout(800)

    rh = (pg.locator("#resHead").text_content() or "").strip()
    check("results headline 'N резултата за „…“'", "резултата за" in rh and "Игра" in rh, rh[:60])
    n_t = pg.locator("#grid .tcard[data-tser]").count()
    check("Toros browse pane: series cards, NOT a product wall",
          n_t > 0 and pg.locator("#grid .card").count() == 0, f"{n_t} series cards")
    check("active-filters ribbon shows cat chip + clear-all",
          pg.locator("#deckActive .af").count() >= 1 and pg.locator("#afClear").count() == 1)
    check("toolbar still works (search + sort)",
          pg.locator("#searchInput").is_visible() and pg.locator("#sortSel").is_visible())

    # Toros card click → commits series facet → pane flips to product grid
    pg.locator("#grid .tcard[data-tser]").first.click(); pg.wait_for_timeout(700)
    check("series card → product grid + hash",
          pg.locator("#grid .card").count() > 0 and "series=" in pg.url, pg.url.split("#")[-1])

    # flatf: live mat option commits immediately (single click)
    mat_val = pg.locator('#flatf .ff-row[data-g="mats"] .ff-opt').first.get_attribute("data-rv")
    pg.locator('#flatf .ff-row[data-g="mats"] .ff-opt').first.click(); pg.wait_for_timeout(700)
    check("flatf option click commits to URL", f"mat={mat_val}" in pg.url, pg.url.split("#")[-1])
    check("mat option marked .on",
          pg.locator(f'#flatf .ff-opt[data-rf="mats"][data-rv="{mat_val}"].on').count() == 1)
    pg.locator("#grid .card").first.click()
    pg.wait_for_url("**/product.html?p=**", timeout=5000); pg.wait_for_timeout(1200)
    check("product card → product page", pg.locator("#pd").count() == 1 and
          len(pg.locator("#pd").inner_text()) > 40)

    # ── 4. deep links restore flatf marks + clear-all ────────────────────
    pg.goto(f"{ROOT}/catalog.html#/c?age=a3&brand=proludic"); pg.wait_for_timeout(1300)
    check("deep link: age + brand options marked .on",
          pg.locator('#flatf .ff-opt[data-rf="ages"][data-rv="a3"].on').count() == 1 and
          pg.locator('#flatf .ff-opt[data-rf="brands"][data-rv="proludic"].on').count() == 1)
    n_f = pg.locator("#grid .card").count()
    check("filtered grid smaller than full pool", 0 < n_f < 2579, f"{n_f} cards (page 1)")
    pg.locator("#afClear").click(); pg.wait_for_timeout(700)
    check("clear-all → back to Dubai landing (#/c, hero + cards)",
          pg.url.endswith("#/c") and pg.evaluate("document.body.classList.contains('cat-bare')")
          and pg.locator(".dcard[data-tcat]").count() == 4, f"{pg.url.split('#')[-1]}")
    pg.locator('.dcard[data-tcat="flooring"]').click(); pg.wait_for_timeout(900)
    check("flooring division card → /c?cat=flooring", "cat=flooring" in pg.url, pg.url.split("#")[-1])
    check("series-less division → product grid directly (no lone 'Разни' card)",
          pg.locator("#grid .card").count() > 0 and pg.locator("#grid .tcard").count() == 0)
    check("context-dead facet rows hidden (no orphan labels)",
          pg.evaluate("[...document.querySelectorAll('#flatf .ff-row')].every(r => r.querySelector('.ff-opt'))"))
    check("series row hidden under flooring", pg.locator('#flatf .ff-row[data-g="series"]').count() == 0)

    # ── 6. Landing sections, hero reel, За Кого (#aud), Марки (#brands), About pitch, Footer ─
    pg.goto(f"{ROOT}/index.html"); pg.wait_for_timeout(1000)
    check("hero: improved video back (generated slideshow, no PIETO cars)",
          pg.locator(".hero-video").count() == 1 and
          (pg.locator(".hero-video").get_attribute("src") or "").endswith("hero.mp4"))
    check("hero video decodes real 1080p frames",
          pg.evaluate("(() => { const v = document.querySelector('.hero-video'); return !!v && v.readyState >= 2 && v.videoWidth >= 1280; })()"),
          pg.evaluate("(() => { const v = document.querySelector('.hero-video'); return v ? `${v.videoWidth}x${v.videoHeight} rs=${v.readyState}` : 'none'; })()"))
    check("hero: photo-reel fallback behind video (hero never black)",
          pg.locator(".hero-reel-slide").count() >= 5)
    on1 = pg.evaluate("[...document.querySelectorAll('.hero-reel-slide')].findIndex(s => s.classList.contains('on'))")
    pg.wait_for_timeout(7100)
    on2 = pg.evaluate("[...document.querySelectorAll('.hero-reel-slide')].findIndex(s => s.classList.contains('on'))")
    check("hero reel fallback auto-cycles division scenes", on1 >= 0 and on2 >= 0 and on2 != on1,
          f"slide {on1} -> {on2}")
    aud_nav_txt = (pg.locator('#hdrNav a[href="#aud"]').text_content() or "").strip()
    check("nav: renamed Сектори to За Кого", aud_nav_txt == "За Кого", aud_nav_txt)
    check("landing: all 6 infraconcept.bg sections visible (#homeCats, #aud, #homeProj, #homeAbout, #brands, #homeNews)",
          pg.locator("#hero").is_visible() and
          pg.locator("#homeCats .home-cat-card").count() == 4 and
          pg.locator("#aud .au-card").count() == 6 and
          pg.locator("#homeProj .home-proj-card").count() == 6 and
          pg.locator("#homeAbout .ab-cert").count() == 4 and
          pg.locator("#brands .brand-hub-card").count() == 10 and
          pg.locator("#homeNews .blog-card").count() == 3)
    check("landing: section heads — 'Каталог'/'Категории продукти' + 'Реализирани обекти'/'Нови проекти'",
          (pg.locator("#homeCatsK").text_content() or "").strip() == "Каталог" and
          (pg.locator("#homeCatsT").text_content() or "").strip() == "Категории продукти" and
          (pg.locator("#homeProjK").text_content() or "").strip() == "Реализирани обекти" and
          (pg.locator("#homeProjT").text_content() or "").strip() == "Нови проекти")
    check("landing: clean hub heads — no '← Към началото' links, no 'Вие сте…' kicker",
          pg.locator(".hub-home-back").count() == 0 and pg.locator("#audKicker").count() == 0)
    check("corporate footer rendered (4 columns, 0px bottom margin)",
          pg.locator("footer.ic-corp-foot .foot-col").count() == 4 and
          pg.evaluate("getComputedStyle(document.querySelector('footer.foot')).marginBottom") == "0px")

    # Click За Кого (#aud) -> hero video hidden, other landing sections hidden; header logo returns to landing
    pg.click('#hdrNav a[href="#aud"]'); pg.wait_for_timeout(300)
    check("#aud hub: hero video & other landing sections hidden",
          not pg.locator("#hero").is_visible() and not pg.locator("#homeCats").is_visible() and pg.locator("#aud").is_visible())
    check("#aud hub: title reads 'За Кого' (Сектори renamed)",
          (pg.locator("#audT").text_content() or "").strip() == "За Кого")
    # Kompan anatomy: audience card → #aud/<slug> detail view (hero/divs/cases), back → grid
    pg.click('#audGrid .au-card'); pg.wait_for_timeout(500)
    check("#aud card → #aud/<slug> detail view (hub stays isolated)",
          pg.evaluate("location.hash").startswith("#aud/") and pg.locator("#audView").is_visible() and not pg.locator("#audHome").is_visible())
    check("#aud detail: hero title + division cards + sector case cards",
          pg.locator(".audv-t").count() == 1 and pg.locator(".audv-div-grid .au-card").count() >= 2 and pg.locator(".audv-case-grid .au-card").count() >= 1)
    check("#aud detail: division card deep-links to catalogue preset",
          (pg.locator(".audv-div-grid .au-card").first.get_attribute("href") or "").startswith("catalog.html#/c?rec="))
    pg.click(".audv-back"); pg.wait_for_timeout(400)
    check("#aud back → grid restored",
          pg.evaluate("location.hash") == "#aud" and pg.locator("#audView").is_hidden() and pg.locator("#audHome").is_visible())
    pg.click("a.logo"); pg.wait_for_timeout(400)
    check("header logo (#top) returns to main landing page",
          pg.locator("#hero").is_visible() and pg.locator("#homeCats").is_visible() and pg.locator("#aud").is_visible())

    # Click Марки (#brands) -> clean brand hub without hero video, direct brand navigation (no modal)
    pg.click('#hdrNav a[href="#brands"]'); pg.wait_for_timeout(300)
    check("#brands hub: hero video hidden & brands hub visible",
          not pg.locator("#hero").is_visible() and pg.locator("#brands").is_visible())
    check("#brands hub: 10 rich brand hub cards", pg.locator(".brand-hub-card").count() == 10)
    pg.locator(".brand-hub-card").first.click()
    pg.wait_for_url("**/catalog.html#**", timeout=5000); pg.wait_for_timeout(800)
    check("brand hub card navigates directly to brand catalog (no modal)",
          "brand=" in pg.url, pg.url.split("#")[-1])

    # About page pitch check
    pg.goto(f"{ROOT}/about.html"); pg.wait_for_timeout(800)
    ab_h1 = (pg.locator('[data-ab="heroT"]').text_content() or "").strip()
    check("about.html: new smarter pitch (no Инженерство)",
          "Пространства за игра, спорт и отдих" in ab_h1 and "Инженерство" not in ab_h1, ab_h1.replace("\n", " "))
    check("about.html: corporate footer rendered", pg.locator("footer.ic-corp-foot .foot-col").count() == 4)

    # ── 7. news.html — InfraNews feed (infraconcept.bg/news/ anatomy) ─
    pg.goto(f"{ROOT}/news.html", wait_until="domcontentloaded"); pg.wait_for_timeout(1200)
    check("news: header nav carries Новини tab", pg.locator('#hdrNav a[href="news.html"]').count() == 1)
    check("news: InfraNews feed rows render (13 real entries)",
          pg.locator(".nw-row").count() == 13, str(pg.locator(".nw-row").count()))
    check("news: 6 category pills", pg.locator("#nwCats .aud-sub").count() == 6)
    check("news: featured image shows first item", (pg.locator("#nwFeat").get_attribute("src") or "").startswith("img/news/"))
    pg.locator('[data-nwcat="partners"]').click(); pg.wait_for_timeout(500)
    check("news: partners pill → 4 partnership rows", pg.locator(".nw-row").count() == 4)
    pg.locator(".nw-row").nth(1).hover(); pg.wait_for_timeout(300)
    check("news: hover row swaps featured image", pg.locator("#nwFeat").get_attribute("src") != "img/news/apob.jpg")
    check("news: corporate footer rendered", pg.locator("footer.ic-corp-foot .foot-col").count() == 4)

    check("no page errors across the whole flow", errors == [], "; ".join(errors[:3]))
    br.close()

print("\n" + (f"{len(fails)} FAILURES: {fails}" if fails else "ALL E2E CHECKS PASS"))
sys.exit(1 if fails else 0)
