"""P4 SEO layer: prerendered static pages into .server/webroot.

Routes:
  /p/<id>/index.html           product pages (2,579)
  /series/<slug>/index.html    series index pages (105)  [products grouped]
  /brand/<slug>/index.html     brand pages (series-grouped; skips enabled=False)
  /cat/<slug>/index.html       division pages
  /audience/<slug>/index.html  target-group pages (6)   [from targets.json]
  /project/<i>/index.html      facility pages (51)

  /sitemap.xml, /robots.txt, /redirects.json (old site paths -> new routes, server 301s)

Product/series pages carry real content (name, brand, series, specs, image, JSON-LD Product).
Each page also offers the live app deep link.
"""
import argparse, io, json, os, shutil, subprocess, sys
from html import escape
from urllib.parse import quote, unquote as _unq
sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(BASE, ".server", "webroot")
HOST = "https://compromise-secondary-bill-nails.trycloudflare.com"  # canonical host (swap at domain time)

CAT_T = {
    "play": "Детски площадки",
    "sport": "Спортно оборудване",
    "flooring": "Настилки",
    "park": "Градски дизайн",
    "pieto": "Пието",
}

CSS = """
*{box-sizing:border-box}:root{--fd:"Inter",system-ui,sans-serif;--fb:"Sofia Sans","Inter",system-ui,sans-serif}body{margin:0;font-family:var(--fb);background:#f2efe7;color:#22241d;line-height:1.55}
.wrap{max-width:960px;margin:0 auto;padding:1.4rem 1.1rem 3rem}
header{padding:1rem 0;border-bottom:1px solid #ddd;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem}
.logo{font-family:var(--fd);font-weight:800;text-transform:uppercase;letter-spacing:.04em;text-decoration:none;color:#22241d}
.logo b{color:#d14d0f}
nav a{margin-left:1rem;color:#5c584b;font-size:.9rem;text-decoration:none}
nav a:hover{color:#d14d0f}
.crum{color:#8b8677;font-size:.8rem;margin:1rem 0}
.crum a{color:#8b8677}
h1,h2,h3{font-family:var(--fd)}
h1{font-size:1.9rem;margin:.2rem 0 .6rem;line-height:1.15}
h2{font-size:1.15rem;margin:2rem 0 .7rem;text-transform:uppercase;letter-spacing:.05em;color:#5c584b}
.hero{display:grid;grid-template-columns:1.1fr 1fr;gap:1.6rem;align-items:start}
@media(max-width:800px){.hero{grid-template-columns:1fr}}
.pimg{background:#fff;border:1px solid #d9d9d5;border-radius:0;padding:.8rem}
.pimg img{width:100%;object-fit:contain}
.brand-head{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;margin:.5rem 0 1rem}
.brand-logo{background:#fff;border:1px solid #d9d9d5;border-radius:0;padding:.55rem .9rem;max-height:70px;object-fit:contain}
table.specs{width:100%;border-collapse:collapse;font-size:.95rem;background:#fff;border-radius:0;overflow:hidden}
table.specs td{padding:.55rem .8rem;border-bottom:1px solid #e6e6e2}
table.specs td:first-child{color:#7a7a7a;width:42%}
.chips{display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0 .9rem}
.chip{background:#fff;border:1px solid #d9d9d5;border-radius:99px;padding:.25rem .8rem;font-size:.82rem;text-decoration:none;color:#151515}
.chip:hover{border-color:#d14d0f;color:#d14d0f}
.grid2{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:.8rem;margin-top:.6rem}
.mic{background:#fff;border:1px solid #d9d9d5;border-radius:0;padding:.55rem;text-decoration:none;color:#151515;font-size:.82rem}
.mic img{width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:0;background:#f4f4f1}
.mic span{display:block;margin-top:.35rem}
.mic small{display:block;color:#8b8677;font-size:.76rem;margin-top:.15rem}
a.cta{display:inline-block;background:#d14d0f;color:#fff;text-decoration:none;padding:.75rem 1.5rem;border-radius:0;font-weight:700;margin:.9rem .5rem 0 0}
a.cta2{background:#fff;color:#d14d0f;border:1px solid #d14d0f}
footer{margin-top:3rem;color:#8b8677;font-size:.78rem;border-top:1px solid #ddd;padding-top:1rem}
"""


def head(title, desc, canon_path, extra=""):
    return f"""<!doctype html><html lang="bg"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title><meta name="description" content="{escape(desc[:158])}">
<link rel="canonical" href="{HOST}{canon_path}">
<meta property="og:title" content="{escape(title)}"><meta property="og:description" content="{escape(desc[:158])}">
<meta property="og:type" content="website"><meta property="og:url" content="{HOST}{canon_path}">
<link rel="stylesheet" href="/assets/css/fonts.css?v=20261213qa2">
<link rel="stylesheet" href="/assets/css/header.css?v=20261213qa2">
<link rel="stylesheet" href="/assets/css/concepts.css?v=20261213qa2">
<script>try{{document.documentElement.dataset.concept="monograph";}}catch(e){{}}</script>
<style>{CSS}</style>{extra}</head><body><div class="wrap">
<header class="hdr" id="hdr" data-shell="static"><a class="logo" href="/">Инфра<b>Концепт</b></a>
<nav class="hdr-nav" id="hdrNav"><a href="/catalog.html">Продукти</a><a href="/catalog.html#/c?cat=flooring">Настилки</a><a href="/#aud">За кого</a><a href="/uslugi.html">Услуги</a><a href="/projects.html">Обекти</a><a href="/brand.html">Производители</a><a href="/catalogs.html">Каталози</a><a href="/about.html">За нас</a><a href="/kontakti.html">Контакти</a></nav></header>
"""


_HUB_BRANDS = []  # [(name, "/dir/")] from data/brands.js hubUrl — filled by main() before pages are written


def hub_path(b):
    """Public route of a brand's standalone hub site ("rosehill/index.html" -> "/rosehill/")."""
    u = (b.get("hubUrl") or "").strip().lstrip("/")
    if not u:
        return ""
    return "/" + (u[: -len("index.html")] if u.endswith("index.html") else u)


def hub_footer_links():
    return "".join(f' · <a href="{escape(path)}">{escape(name)}</a>' for name, path in _HUB_BRANDS)


def foot():
    return """<footer>Инфра Концепт ООД · +359 894 445 492 · infraconcept.bg · <a href="/obshi-usloviya.html">Общи условия</a> · {HUB_LINKS}<br>Страница за търсачки и споделяне — пълното изживяване е в приложението.</footer></div>
<script src="/data/menu.js?v=20261213qa2"></script><script src="/data/brands.js?v=20261213qa2"></script><script src="/assets/js/aud-icons.js"></script><script src="/assets/js/header.js?v=20261213qa2"></script></body></html>""".replace("{HUB_LINKS}", hub_footer_links())


def write_page(web_root, rel, html):
    p = os.path.join(web_root, *rel.split("/"), "index.html")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with io.open(p, "w", encoding="utf-8") as f:
        f.write(html)


def load_brands():
    node_bin = os.path.join(BASE, ".server", "bin", "node.exe")
    if not os.path.exists(node_bin):
        node_bin = shutil.which("node") or "node"
    brands_path = os.path.join(BASE, "data", "brands.js").replace("\\", "/")
    brands_json = subprocess.run(
        [node_bin, "-e", f"global.window={{}};require('{brands_path}');console.log(JSON.stringify(window.IC_BRANDS))"],
        capture_output=True, text=True, encoding="utf-8", check=True,
    ).stdout
    return json.loads(brands_json)


def load_catalog_data():
    with io.open(os.path.join(BASE, "data", "catalog.js"), encoding="utf-8") as f:
        return json.loads(f.read().split("=", 1)[1].rstrip(";\n"))


def build_brand_page(bslug, b, plist, byid_index):
    """Build static SEO HTML for a single brand (grouped by series; returns None when enabled is False)."""
    if b.get("enabled") is False:
        return None

    name = b["name"]
    short_d = (b.get("d") or {}).get("bg") or ""
    long_d = (b.get("longDesc") or {}).get("bg") or short_d
    meta_txt = f"{b.get('country', '')} · {b.get('est', '')}".strip(" ·")
    certs_html = "".join(f'<span class="chip">{escape(c)}</span>' for c in (b.get("certs") or []))
    certs_block = f'<div class="chips">{certs_html}</div>' if certs_html else ""
    web_link = f'<a class="cta cta2" href="{escape(b["website"])}" target="_blank" rel="noopener">Официален сайт ↗</a>' if b.get("website") else ""
    hub = hub_path(b)
    if hub:
        web_link = f'<a class="cta" href="{escape(hub)}">Сайтът на {escape(name)} →</a>' + web_link

    series_buckets = {}
    for pid in plist:
        p = byid_index[pid]
        s_slug = p.get("series") or "_"
        bucket = series_buckets.setdefault(s_slug, {
            "slug": s_slug,
            "name": p.get("sname") or s_slug if s_slug != "_" else "Други системи",
            "pids": [],
            "img": "",
        })
        bucket["pids"].append(pid)
        if not bucket["img"] and p.get("img"):
            bucket["img"] = p["img"][0]

    named_series = [v for k, v in series_buckets.items() if k != "_"]
    named_series.sort(key=lambda s: (-len(s["pids"]), s["name"]))
    if "_" in series_buckets:
        named_series_all = named_series + [series_buckets["_"]]
    else:
        named_series_all = named_series

    if plist and named_series:
        cards = []
        for s in named_series_all:
            href = f'/series/{s["slug"]}/' if s["slug"] != "_" else f'/catalog.html#/c?brand={bslug}'
            img_tag = f'<img src="/{escape(s["img"])}" alt="{escape(s["name"])}">' if s["img"] else ""
            cards.append(f'<a class="mic" href="{href}">{img_tag}<span>{escape(s["name"])}</span><small>{len(s["pids"])} продукта</small></a>')
        body_section = (
            f'<h2>Продуктови серии ({len(named_series)})</h2>'
            f'<p>{len(plist)} продукта в {len(named_series)} серии.</p>'
            f'<div class="grid2">{"".join(cards)}</div>'
            f'<a class="cta" href="/catalog.html#/c?brand={bslug}">Филтрирай всички в каталога</a>'
        )
    elif plist:
        cards = []
        for pid in plist[:36]:
            p = byid_index[pid]
            img_tag = f'<img src="/{escape(p["img"][0])}" alt="">' if p.get("img") else ""
            cards.append(f'<a class="mic" href="/p/{pid}/">{img_tag}<span>{escape(p["n"])}</span></a>')
        body_section = (
            f'<h2>Продукти ({len(plist)})</h2>'
            f'<div class="grid2">{"".join(cards)}</div>'
            f'<a class="cta" href="/catalog.html#/c?brand={bslug}">Филтрирай в каталога</a>'
        )
    else:
        feat = b.get("featuredSeries") or []
        feat_html = f'<div class="chips">{"".join(f"<span class=\"chip\">{escape(x)}</span>" for x in feat)}</div>' if feat else ""
        gal = b.get("gallery") or []
        gal_html = f'<div class="grid2">{"".join(f"<div class=\"pimg\"><img src=\"/{escape(im)}\" alt=\"{escape(name)}\"></div>" for im in gal[:3])}</div>' if gal else ""
        subj = quote(f"Поискай оферта за {name}")
        body_section = (
            f'{feat_html}{gal_html}'
            f'<a class="cta" href="mailto:office@infraconcept.bg?subject={subj}">Поискай оферта за {escape(name)}</a>'
            f'<a class="cta cta2" href="/brand.html?b={bslug}">Интерактивна страница</a>'
        )

    return head(f"{name} — производител и серии", long_d, f"/brand/{bslug}/") + (
        f'<div class="crum"><a href="/">Начало</a> · <a href="/brand.html">Производители</a> · {escape(name)}</div>'
        f'<div class="brand-head"><img class="brand-logo" src="/img/brands/{escape(bslug)}.png" alt="{escape(name)}"><div>'
        f'<h1>{escape(name)}</h1><p>{escape(meta_txt)}</p></div></div>'
        f'<p>{escape(long_d)}</p>{certs_block}{body_section}{web_link}'
    ) + foot()


def build_brands(brands, byid_index, web_root=WEB, site_urls=None, redirects=None):
    built = 0
    for bslug, b in brands.items():
        plist = [pid for pid, p in byid_index.items() if p["brand"] == bslug]
        html = build_brand_page(bslug, b, plist, byid_index)
        if html is None:
            continue
        write_page(web_root, f"brand/{bslug}", html)
        if site_urls is not None:
            site_urls.append(f"/brand/{bslug}/")
        if redirects is not None:
            redirects[f"/product-manufacturers/{bslug}/"] = f"/brand/{bslug}/"
        built += 1
    return built


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build prerendered SEO static pages.")
    parser.add_argument("--brands-only", action="store_true", help="Only build /brand/<slug>/index.html pages")
    parser.add_argument("--out", default=WEB, help="Output webroot directory")
    args = parser.parse_args(argv)

    web_root = args.out
    data = load_catalog_data()
    targets = data.get("targets", [])
    facilities = data.get("facilities", [])
    brands = load_brands()
    _HUB_BRANDS[:] = sorted((b["name"], hub_path(b)) for b in brands.values() if b.get("enabled", True) and hub_path(b))
    byid_index = {p["id"]: p for p in data["products"]}

    if args.brands_only:
        n_brands = build_brands(brands, byid_index, web_root=web_root)
        print("brand pages:", n_brands)
        return

    site_urls = []
    redirects = {}

    # ---------- products ----------
    series_map = {}
    prod_count = 0
    for p in data["products"]:
        pid = p["id"]
        series_map.setdefault(p.get("series") or "_", []).append(pid)
        cat = CAT_T.get(p["cat"], p["cat"])
        bname = (brands.get(p["brand"], {}) or {}).get("name", p["brand"])
        crumbs = f'<div class="crum"><a href="/">Начало</a> · <a href="/cat/{p["cat"]}/">{escape(cat)}</a> · <a href="/brand/{p["brand"]}/">{escape(bname)}</a>' + \
                 (f' · <a href="/series/{p["series"]}/">{escape(p["sname"])}</a>' if p.get("series") else "") + "</div>"
        sp = p.get("sp") or {}
        specs = "".join(f"<tr><td>{escape(k)}</td><td>{escape(v)}</td></tr>" for k, v in
                        [("Размери", sp.get("d")), ("Височина на падане", sp.get("f")),
                         ("Ползватели", sp.get("u")), ("Зона на безопасност", sp.get("z"))] if v)
        age = f"{p['age'][0]}–{p['age'][1] if p['age'][1] < 99 else '+'}" if p.get("age") else ""
        if age:
            specs += f"<tr><td>Възрастова група</td><td>{escape(age)}</td></tr>"
        img = p["img"][0] if p.get("img") else ""
        img_tag = f'<div class="pimg"><img src="/{escape(img)}" alt="{escape(p["n"])}"></div>' if img else ""
        desc = f"{p['n']} — {bname}, {cat}" + (f", серия {p.get('sname')}." if p.get("sname") else ".")
        jsonld = json.dumps({
            "@context": "https://schema.org", "@type": "Product", "name": p["n"], "sku": p.get("code") or pid,
            "brand": {"@type": "Brand", "name": bname}, "image": HOST + "/" + img if img else None,
            "description": desc, "url": f"{HOST}/p/{pid}/", "category": cat,
        }, ensure_ascii=False)
        html = head(p["n"], desc, f"/p/{pid}/", f'<script type="application/ld+json">{jsonld}</script>') + \
            crumbs + f"""<div class="hero">{img_tag}<div>
            <h1>{escape(p["n"])}</h1>
            <div class="chips">
              <a class="chip" href="/cat/{p["cat"]}/">{escape(cat)}</a>
              <a class="chip" href="/brand/{p["brand"]}/">{escape(bname)}</a>
              {f'<a class="chip" href="/series/{p["series"]}/">{escape(p["sname"])}</a>' if p.get("series") else ""}
            </div>
            {f'<table class="specs">{specs}</table>' if specs else ""}
            <a class="cta" href="/#/p/{pid}">Бърз преглед в каталога</a>
            <a class="cta cta2" href="/">← Към каталога</a>
            </div></div>""" + foot()
        write_page(web_root, f"p/{pid}", html)
        site_urls.append(f"/p/{pid}/")
        redirects["/product/" + pid + "/"] = f"/p/{pid}/"
        redirects["/product/" + quote(pid) + "/"] = f"/p/{pid}/"
        if p.get("url"):
            old_tail = p["url"].rstrip("/").split("/")[-1]
            redirects["/product/" + old_tail + "/"] = f"/p/{pid}/"
            redirects["/product/" + _unq(old_tail) + "/"] = f"/p/{pid}/"
        prod_count += 1
    print("product pages:", prod_count)

    # ---------- series ----------
    for sname, pids in series_map.items():
        if sname == "_":
            continue
        label = byid_index[pids[0]].get("sname") or sname
        grid = "".join(f'<a class="mic" href="/p/{i}/">{f"<img src=\'/{byid_index[i]['img'][0]}\' alt=\'\'>" if byid_index[i].get("img") else ""}<span>{escape(byid_index[i]["n"])}</span></a>' for i in pids[:48])
        html = head(f"Серия {label}", f"Серия {label}: {len(pids)} продукта от каталога на Инфра Концепт.", f"/series/{sname}/") + \
            f'<div class="crum"><a href="/">Начало</a> · Серия</div><h1>{escape(label)}</h1><p>{len(pids)} продукта.</p><div class="grid2">{grid}</div>' + foot()
        write_page(web_root, f"series/{sname}", html)
        site_urls.append(f"/series/{sname}/")
        redirects[f"/product-series/{sname}/"] = f"/series/{sname}/"
    print("series pages:", len(series_map) - (1 if "_" in series_map else 0))

    # ---------- brands ----------
    n_brands = build_brands(brands, byid_index, web_root=web_root, site_urls=site_urls, redirects=redirects)
    print("brand pages:", n_brands)

    # ---------- cats ----------
    for ck, ct in CAT_T.items():
        plist = [pid for pid, p in byid_index.items() if p["cat"] == ck]
        grid = "".join(f'<a class="mic" href="/p/{i}/">{f"<img src=\'/{byid_index[i]['img'][0]}\' alt=\'\'>" if byid_index[i].get("img") else ""}<span>{escape(byid_index[i]["n"])}</span></a>' for i in plist[:36])
        html = head(f"Каталог: {ct}", f"{ct}: {len(plist)} продукта — детски площадки, спорт, паркове, настилки.", f"/cat/{ck}/") + \
            f'<div class="crum"><a href="/">Начало</a> · Каталог</div><h1>{escape(ct)}</h1><p>{len(plist)} продукта.</p><div class="grid2">{grid}</div><a class="cta" href="/#/c?cat={ck}">Разгледай с филтри</a>' + foot()
        write_page(web_root, f"cat/{ck}", html)
        site_urls.append(f"/cat/{ck}/")
    print("cat pages:", len(CAT_T))

    # ---------- audiences ----------
    for t in targets:
        slug = t["slug"]
        txt = " ".join(t.get("paras", []))
        imgs = "".join(f'<div class="pimg"><img src="/{i}" alt="{escape(t["title"])}"></div>' for i in t.get("imgs", [])[:2])
        html = head(t["title"], txt or t["title"], f"/audience/{slug}/") + \
            f'<div class="crum"><a href="/">Начало</a> · За кого</div><h1>{escape(t["title"])}</h1><p>{escape(txt)}</p><div class="hero">{imgs}</div><a class="cta" href="/#/aud">Конфигурирай подбор</a>' + foot()
        write_page(web_root, f"audience/{slug}", html)
        site_urls.append(f"/audience/{slug}/")
        redirects[f"/target-grupi/{slug}/"] = f"/audience/{slug}/"
    print("audience pages:", len(targets))
    redirects["/target-grupi/"] = "/#aud"

    # ---------- projects ----------
    for i, f in enumerate(facilities):
        imgs = "".join(f'<div class="pimg"><img src="/{im}" alt="{escape(f["t"])}"></div>' for im in f.get("imgs", [])[:3])
        html = head(f["t"], f'{f["t"]}{" — " + f["loc"] if f.get("loc") else ""} · реализиран проект на Инфра Концепт.', f"/project/{i}/") + \
            f'<div class="crum"><a href="/">Начало</a> · Проекти</div><h1>{escape(f["t"])}</h1><p>{escape(f.get("loc", ""))}</p><div class="hero">{imgs}</div><a class="cta" href="/#/proj">Всички проекти</a>' + foot()
        write_page(web_root, f"project/{i}", html)
        site_urls.append(f"/project/{i}/")
        if f.get("url"):
            pth = "/" + f["url"].split("infraconcept.bg/", 1)[-1]
            redirects[pth] = f"/project/{i}/"
    print("project pages:", len(facilities))

    # ---------- canonical multi-page & hub routes + legacy redirects ----------
    canonical_pages = [
        "/catalog.html",
        "/brand.html",
        "/uslugi.html",
        "/uslugi-regioni.html",
        "/uslugi-personalizirani.html",
        "/uslugi-montazh.html",
        "/uslugi-nastilki-narachnik.html",
        "/uslugi-poseshtaemost-gdpr.html",
        "/about.html",
        "/filosofiya.html",
        "/projects.html",
        "/kontakti.html",
        "/catalogs.html",
        "/matinale.html",
        "/karieri.html",
        "/obshi-usloviya.html",
    ] + [path for _, path in _HUB_BRANDS]
    site_urls.extend(canonical_pages)

    redirects.update({
        "/kontakti/": "/kontakti.html",
        "/katalozi/": "/catalogs.html",
        "/obshi-usloviya/": "/obshi-usloviya.html",
        "/uslugi/": "/uslugi.html",
        "/blog.html": "/matinale.html",
        "/news.html": "/matinale.html",
        "/img/logo-infraconcept.png": "/img/brands/infra.png",
        "/assets/css/feedback-ui.css": "/assets/css/site.css",
    })

    # ---------- sitemap / robots / redirects ----------
    urls = ["/"] + sorted(set(site_urls))
    sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + \
         "".join(f"  <url><loc>{HOST}{u}</loc></url>\n" for u in urls) + "</urlset>\n"
    io.open(os.path.join(web_root, "sitemap.xml"), "w", encoding="utf-8").write(sm)
    io.open(os.path.join(web_root, "robots.txt"), "w", encoding="utf-8").write(
        "User-agent: *\nAllow: /\nDisallow: /_\nSitemap: " + HOST + "/sitemap.xml\n")
    json.dump(redirects, io.open(os.path.join(web_root, "redirects.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("sitemap urls:", len(urls), "| redirects:", len(redirects))


if __name__ == "__main__":
    main()
