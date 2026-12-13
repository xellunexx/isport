"""Polite, repeatable crawler for Conradi+Kaiser's 7 approved D8=A subcategories.

Reads only https://www.conradi-kaiser.com/en/... (excludes Livestock farming & stilum.com).
Writes:
  - crawl/conradi.raw.json
  - img/p/ck-<slug>_1.webp
Never touches crawl/catalog.norm.json, crawl/images.map.json, img/fac/, or img/tgt/.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
from io import BytesIO
from urllib.parse import urljoin, urlparse

import requests
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOWED_HOST = "www.conradi-kaiser.com"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}

# D8=A + Q3=A: exact 7 approved municipal/rubber subcategories (excludes Livestock farming & stilum.com)
SUBCATS = [
    ("ck_floors", "Floor Systems", "https://www.conradi-kaiser.com/en/floor-systems/"),
    ("ck_bordering", "Bordering", "https://www.conradi-kaiser.com/en/bordering-systems/"),
    ("ck_walls", "Covers and Wall Systems", "https://www.conradi-kaiser.com/en/covers-and-wall-systems/"),
    ("ck_ramps", "Ramps", "https://www.conradi-kaiser.com/en/ramps/"),
    ("ck_design", "Play and Design", "https://www.conradi-kaiser.com/en/play-and-designelements/"),
    ("ck_metal", "Rubber+Metal", "https://www.conradi-kaiser.com/en/rubber-metal-connections/"),
    ("ck_accessories", "Accessories", "https://www.conradi-kaiser.com/en/accessories/"),
]

EXCLUDED_RE = re.compile(r"livestock|tierhaltung|stilum\.com", re.I)
PROD_LINK_RE = re.compile(
    r'<a[^>]+href=["\'](https://www\.conradi-kaiser\.com/en/produkt/([^/"\'?#]+)/?)["\'][^>]*>([\s\S]{0,900}?)</a>',
    re.I,
)
IMG_SRC_RE = re.compile(r'(?:data-src|src)=["\']([^"\']+\.(?:jpg|jpeg|png|webp)(?:\?[^"\']*)?)["\']', re.I)
TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")
DIM_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*(?:mm|cm|m)\b",
    re.I,
)
FALL_RE = re.compile(
    r"(?:fall\s*height|HIC|critical\s*fall)[^.\n;]{0,60}?(\d+(?:[.,]\d+)?\s*(?:m|cm|mm))",
    re.I,
)
ITEM_NO_RE = re.compile(r"(?:Item\s*no\.?|Art\.?\s*no\.?)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9.\-/]{2,24})", re.I)
OG_IMG_RE = re.compile(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', re.I)
BAD_IMG_RE = re.compile(
    r"logo|icon|flag|placeholder|avatar|banner|sprite|-36x36|-80x80|-150x150|-180x180|/flags/|dynamic_avia",
    re.I,
)


def is_allowed_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme in ("http", "https") and parsed.netloc.lower() == ALLOWED_HOST and not EXCLUDED_RE.search(url)


def clean_text(raw: str) -> str:
    txt = TAG_RE.sub(" ", raw or "")
    txt = html.unescape(txt)
    return WS_RE.sub(" ", txt).strip()


def safe_slug(slug: str) -> str:
    s = re.sub(r"[^a-z0-9_-]+", "-", (slug or "").lower()).strip("-")
    return s or "item"


def fetch_text(session: requests.Session, url: str, delay: float) -> str:
    if not is_allowed_url(url):
        raise ValueError(f"Blocked URL outside allowlist: {url}")
    if delay > 0:
        time.sleep(delay)
    resp = session.get(url, headers=HEADERS, timeout=25)
    resp.raise_for_status()
    return resp.text


def parse_subcat_page(html_text: str, subcat_key: str, subcat_label: str) -> list[dict]:
    """Extract product cards from a Conradi+Kaiser subcategory page."""
    by_slug: dict[str, dict] = {}
    order: list[str] = []

    for m in PROD_LINK_RE.finditer(html_text):
        url = m.group(1).rstrip("/") + "/"
        raw_slug = safe_slug(m.group(2))
        inner = m.group(3)
        if EXCLUDED_RE.search(url) or EXCLUDED_RE.search(raw_slug):
            continue

        if raw_slug not in by_slug:
            by_slug[raw_slug] = {
                "slug": raw_slug,
                "url": url,
                "subcat": subcat_key,
                "subcat_label": subcat_label,
                "title": "",
                "card_img": "",
            }
            order.append(raw_slug)

        rec = by_slug[raw_slug]
        img_m = IMG_SRC_RE.search(inner)
        if img_m and not rec["card_img"]:
            cand = urljoin("https://www.conradi-kaiser.com/", img_m.group(1))
            if is_allowed_url(cand) and not BAD_IMG_RE.search(cand):
                rec["card_img"] = cand

        txt = clean_text(inner)
        if txt and not rec["title"] and len(txt) <= 140:
            rec["title"] = txt

    items = []
    for sl in order:
        rec = by_slug[sl]
        if not rec["title"]:
            rec["title"] = sl.replace("-", " ").title()
        items.append(rec)
    return items


def extract_main_section(html_text: str) -> str:
    """Isolate main product body so global navigation menus are excluded."""
    cleaned = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", html_text, flags=re.I)
    m = re.search(r'<div[^>]+id=["\']main["\'][^>]*>([\s\S]*?)<footer\b', cleaned, re.I)
    if m:
        body = m.group(1)
    else:
        m2 = re.search(r"<main\b[^>]*>([\s\S]*?)</main>", cleaned, re.I)
        body = m2.group(1) if m2 else cleaned
    # Remove header/nav blocks if any remain inside main
    body = re.sub(r"<header[\s\S]*?</header>|<nav[\s\S]*?</nav>", " ", body, flags=re.I)
    return body


def parse_product_page(html_text: str, rec: dict) -> dict:
    """Enrich a product record with specs, code, description lines, and best image URL."""
    og_m = OG_IMG_RE.search(html_text)
    og_img = ""
    if og_m:
        cand = urljoin("https://www.conradi-kaiser.com/", html.unescape(og_m.group(1)))
        if is_allowed_url(cand) and not BAD_IMG_RE.search(cand):
            og_img = cand

    body = extract_main_section(html_text)
    # Extract clean lines from block elements
    raw_chunks = re.split(r"</(?:p|tr|li|h[1-6]|div|td|th)>", body, flags=re.I)
    lines: list[str] = []
    seen_lines: set[str] = set()
    for ch in raw_chunks:
        line = clean_text(ch)
        if not line or len(line) < 3 or len(line) > 260:
            continue
        if EXCLUDED_RE.search(line):
            continue
        low = line.lower()
        if low in seen_lines:
            continue
        if any(skip in low for skip in ("cookie", "datenschutz", "privacy policy", "imprint", "contact us")):
            continue
        seen_lines.add(low)
        lines.append(line)

    full_text = "\n".join(lines)
    code_m = ITEM_NO_RE.search(full_text)
    dim_m = DIM_RE.search(full_text)
    fall_m = FALL_RE.search(full_text)

    # Filter concise spec/description lines
    desc_lines = []
    for ln in lines:
        if ln.lower() == rec["title"].lower():
            continue
        if ln.lower() in ("specifications", "advantages", "downloads", "colours", "colors", "accessories"):
            continue
        if len(ln) >= 6:
            desc_lines.append(ln)
        if len(desc_lines) >= 8:
            break

    # Pick best image URL: prefer full-res og:image or non-thumbnail product upload, fallback to card_img
    best_img = og_img or rec["card_img"]
    if not best_img:
        for im in IMG_SRC_RE.finditer(body):
            cand = urljoin("https://www.conradi-kaiser.com/", im.group(1))
            if is_allowed_url(cand) and "/wp-content/uploads/" in cand and not BAD_IMG_RE.search(cand):
                best_img = cand
                break

    # Normalize card_img (strip -495x400 if og_img not set, keep card_img as fallback)
    img_candidates = []
    for u in (best_img, rec["card_img"]):
        if u and u not in img_candidates and is_allowed_url(u):
            img_candidates.append(u)

    rec["code"] = code_m.group(1).strip() if code_m else ""
    rec["dims"] = dim_m.group(0).strip() if dim_m else ""
    rec["fall"] = fall_m.group(1).strip() if fall_m else ""
    rec["desc"] = " | ".join(desc_lines[:5])
    rec["img_candidates"] = img_candidates
    return rec


def download_webp(session: requests.Session, candidates: list[str], out_abs: str, delay: float, force: bool) -> bool:
    if not force and os.path.exists(out_abs) and os.path.getsize(out_abs) > 1000:
        return True
    os.makedirs(os.path.dirname(out_abs), exist_ok=True)
    for url in candidates:
        if not is_allowed_url(url):
            continue
        try:
            if delay > 0:
                time.sleep(delay)
            resp = session.get(url, headers=HEADERS, timeout=25)
            if resp.status_code != 200 or len(resp.content) < 800:
                continue
            im = Image.open(BytesIO(resp.content))
            if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                bg = Image.new("RGB", im.size, (255, 255, 255))
                im = im.convert("RGBA")
                bg.paste(im, mask=im.split()[-1])
                im = bg
            else:
                im = im.convert("RGB")
            im.thumbnail((900, 900), Image.LANCZOS)
            im.save(out_abs, "WEBP", quality=78, method=4)
            if os.path.exists(out_abs) and os.path.getsize(out_abs) > 500:
                return True
        except Exception:
            continue
    return False


def main() -> int:
    ap = argparse.ArgumentParser(description="Crawl Conradi+Kaiser 7 approved D8=A subcategories.")
    ap.add_argument("--delay", type=float, default=0.12, help="Polite delay between HTTP requests (seconds)")
    ap.add_argument("--skip-details", action="store_true", help="Skip fetching individual product pages")
    ap.add_argument("--force-images", action="store_true", help="Re-download existing WebP images")
    ap.add_argument("--out", default=os.path.join(BASE, "crawl", "conradi.raw.json"), help="Output JSON path")
    args = ap.parse_args()

    session = requests.Session()
    all_items: list[dict] = []
    seen_slugs: set[str] = set()

    for subcat_key, subcat_label, subcat_url in SUBCATS:
        html_text = fetch_text(session, subcat_url, args.delay)
        cards = parse_subcat_page(html_text, subcat_key, subcat_label)
        added = 0
        for rec in cards:
            if rec["slug"] in seen_slugs:
                continue
            seen_slugs.add(rec["slug"])
            all_items.append(rec)
            added += 1
        print(f"subcat {subcat_key:15s} ({subcat_label}): {added} products")

    kept: list[dict] = []
    img_ok = 0
    img_fail = 0
    for idx, rec in enumerate(all_items, 1):
        if not args.skip_details:
            try:
                p_html = fetch_text(session, rec["url"], args.delay)
                rec = parse_product_page(p_html, rec)
            except Exception as exc:
                rec.setdefault("code", "")
                rec.setdefault("dims", "")
                rec.setdefault("fall", "")
                rec.setdefault("desc", "")
                rec["img_candidates"] = [rec["card_img"]] if rec.get("card_img") else []
                print(f"  warn detail {rec['slug']}: {exc}")
        else:
            rec.setdefault("code", "")
            rec.setdefault("dims", "")
            rec.setdefault("fall", "")
            rec.setdefault("desc", "")
            rec["img_candidates"] = [rec["card_img"]] if rec.get("card_img") else []

        rel_img = f"img/p/ck-{rec['slug']}_1.webp"
        abs_img = os.path.join(BASE, rel_img)
        ok = download_webp(session, rec["img_candidates"], abs_img, args.delay * 0.5, args.force_images)
        if ok:
            img_ok += 1
            kept.append({
                "slug": rec["slug"],
                "title": rec["title"],
                "url": rec["url"],
                "subcat": rec["subcat"],
                "subcat_label": rec["subcat_label"],
                "code": rec["code"],
                "dims": rec["dims"],
                "fall": rec["fall"],
                "desc": rec["desc"],
                "img": [rel_img],
            })
        else:
            img_fail += 1
            print(f"  warn no image for {rec['slug']} ({rec['url']})")

        if idx % 25 == 0 or idx == len(all_items):
            print(f"  progress: {idx}/{len(all_items)} (img_ok={img_ok}, img_fail={img_fail})")

    payload = {
        "source": "https://www.conradi-kaiser.com/en/products/",
        "scope": "D8=A (7 municipal/rubber subcategories; excludes Livestock farming and stilum.com)",
        "subcategories": [{"key": k, "label": lbl, "url": u} for k, lbl, u in SUBCATS],
        "count": len(kept),
        "products": kept,
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"DONE crawl_conradi: {len(kept)} products saved to {args.out} (img_fail={img_fail})")
    return 0 if len(kept) >= 20 else 1


if __name__ == "__main__":
    raise SystemExit(main())
