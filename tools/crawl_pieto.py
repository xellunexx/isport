"""Polite read-only crawler for official PIETO® silhouettes (Item 7 / D2=A).

Fetches https://www.pieto.eu/bg/collection-pieto/ and https://www.pieto.eu/en/pieto-collection/
(+ brand logo and lifestyle photos from /bg/), saves:
  - crawl/pieto.raw.json       (12 official silhouettes + fixing/customisation options)
  - img/p/pieto-<slug>.webp    (local WebP product photos, zero external hotlinks)
  - img/brands/pieto.png       (official PIETO® brand logo)
"""
from io import BytesIO
import json, os, re, sys, time
import requests
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36"}

URL_BG = "https://www.pieto.eu/bg/collection-pieto/"
URL_EN = "https://www.pieto.eu/en/pieto-collection/"
URL_HOME = "https://www.pieto.eu/bg/"

# Canonical 12 official PIETO® silhouettes matched against live /bg/collection-pieto/ & /en/pieto-collection/
SILHOUETTES = [
    # 5 Classic color silhouettes
    {
        "slug": "classic-red",
        "code": "PIETO-RED",
        "subcat": "pieto_classic",
        "series_bg": "PIETO® Класически силуети",
        "series_en": "PIETO® Classic Silhouettes",
        "title_bg": "PIETO® Червено",
        "title_en": "PIETO® Red",
        "img_match": "Pieto-classic-rouge",
        "dims": "153 × 53 cm (PEHD, RAL 3020)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Класически защитен силует PIETO® в червен цвят за максимална видимост на пешеходни пътеки пред училища и детски градини. 100% проектиран и произведен във Франция от високоплътен полиетилен (PEHD) с антикорозионни анкери за бетониране.",
        "desc_en": "Classic PIETO® red road-safety silhouette for high-visibility pedestrian crossings near schools and kindergartens. 100% designed and made in France from UV-stabilized HDPE with galvanized anchoring brackets.",
    },
    {
        "slug": "classic-orange",
        "code": "PIETO-ORG",
        "subcat": "pieto_classic",
        "series_bg": "PIETO® Класически силуети",
        "series_en": "PIETO® Classic Silhouettes",
        "title_bg": "PIETO® Оранжево",
        "title_en": "PIETO® Orange",
        "img_match": "pieto-classic-orange",
        "dims": "153 × 53 cm (PEHD, RAL 2009)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Класически защитен силует PIETO® в оранжев цвят за сигнализиране на зони с повишено внимание и успокояване на автомобилния трафик. Устойчив на удари и атмосферни влияния.",
        "desc_en": "Classic PIETO® orange road-safety silhouette designed to alert drivers and calm traffic around pedestrian crossings and school zones.",
    },
    {
        "slug": "classic-yellow",
        "code": "PIETO-YEL",
        "subcat": "pieto_classic",
        "series_bg": "PIETO® Класически силуети",
        "series_en": "PIETO® Classic Silhouettes",
        "title_bg": "PIETO® Жълто",
        "title_en": "PIETO® Yellow",
        "img_match": "pieto-classic-jaune",
        "dims": "153 × 53 cm (PEHD, RAL 1023)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Класически защитен силует PIETO® в ярко жълт цвят за отлична контрастна видимост през деня и при слаба осветеност. Предлага се със стандартно анкериране или монтажна планка.",
        "desc_en": "Classic PIETO® bright yellow safety silhouette offering high contrast visibility in daylight and low-light conditions.",
    },
    {
        "slug": "classic-blue",
        "code": "PIETO-BLU",
        "subcat": "pieto_classic",
        "series_bg": "PIETO® Класически силуети",
        "series_en": "PIETO® Classic Silhouettes",
        "title_bg": "PIETO® Син",
        "title_en": "PIETO® Blue",
        "img_match": "Pieto-classic-bleu",
        "dims": "153 × 53 cm (PEHD, RAL 5015)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Класически защитен силует PIETO® в син цвят за обособяване на пешеходни зони, паркове и обществени пространства. 100% френско производство с опция за персонализация.",
        "desc_en": "Classic PIETO® blue silhouette for delimiting pedestrian zones, parks, and public spaces. 100% made in France with optional logo and RAL customisation.",
    },
    {
        "slug": "classic-purple",
        "code": "PIETO-PUR",
        "subcat": "pieto_classic",
        "series_bg": "PIETO® Класически силуети",
        "series_en": "PIETO® Classic Silhouettes",
        "title_bg": "PIETO® Лилаво",
        "title_en": "PIETO® Purple",
        "img_match": "Pieto-classic-Pourpre",
        "dims": "153 × 53 cm (PEHD, RAL 4006)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Класически защитен силует PIETO® в лилав цвят, отличаващ се в градската среда и привличащ вниманието на водачите преди пешеходни пресичания и детски зони.",
        "desc_en": "Classic PIETO® purple safety silhouette that stands out in urban environments and draws driver attention ahead of crossings and play areas.",
    },
    # 7 Other / Themed silhouettes
    {
        "slug": "crayo",
        "code": "PIETO-CRAYO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Силует PIETO® с молив",
        "title_en": "PIETO® Pencil",
        "img_match": "PIETO-CRAYO",
        "dims": "153 × 62 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Тематичен силует PIETO® с молив, специално създаден за входовете на училища, детски градини и образователни центрове. Съчетава приветлив дизайн и ефективна пътна сигнализация.",
        "desc_en": "PIETO® Pencil silhouette tailored for school entrances, kindergartens, and educational campuses—combining friendly visual identity with clear traffic calming.",
    },
    {
        "slug": "potelet-crayo",
        "code": "PIETO-PEN",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Ограничителен стълб във формата на химикалка",
        "title_en": "Pen Bollard",
        "img_match": "potelet-crayo",
        "dims": "115 × 14 cm (PEHD / Steel)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Ограничителен антипаркинг стълб PIETO® във формата на химикалка/молив за защита на тротоари и училищни дворове, перфектно допълващ силуетите PIETO®.",
        "desc_en": "PIETO® Pen Bollard for sidewalk and school-front protection against illegal parking, matching the PIETO® silhouette family.",
    },
    {
        "slug": "panno",
        "code": "PIETO-PANNO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Силует PIETO® с предупредителна табела",
        "title_en": "PIETO® Sign",
        "img_match": "Pieto-Panno",
        "dims": "153 × 68 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Силует PIETO® с интегрирана предупредителна табела (Зона 30, Внимание деца, персонализиран текст или общинско лого) за директно информиране на водачите.",
        "desc_en": "PIETO® Sign silhouette holding an integrated warning board (30 km/h zone, children crossing, custom municipal message or logo).",
    },
    {
        "slug": "helo",
        "code": "PIETO-HELO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Приветстващ силует PIETO®",
        "title_en": "PIETO® Helo",
        "img_match": "pieto-helo",
        "dims": "153 × 60 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Приветстващ силует PIETO® Helo с вдигната ръка — позитивен визуален сигнал, който насърчава учтивостта на пътя и спокойното шофиране в жилищни квартали и паркове.",
        "desc_en": "Welcoming PIETO® Helo silhouette with raised hand—encouraging driver courtesy and calm speeds in residential neighborhoods and parks.",
    },
    {
        "slug": "hando",
        "code": "PIETO-HANDO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Силует PIETO® в инвалидна количка",
        "title_en": "PIETO® Disability",
        "img_match": "Pieto-Hando",
        "dims": "135 × 75 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Приобщаващ силует PIETO® в инвалидна количка за сигнализиране на достъпни маршрути, паркоместа за хора с увреждания, болници и социални центрове.",
        "desc_en": "Inclusive PIETO® Disability silhouette highlighting accessible routes, PMR parking zones, hospitals, and community facilities.",
    },
    {
        "slug": "drapo",
        "code": "PIETO-DRAPO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Силует PIETO® със знаме",
        "title_en": "PIETO® Flag",
        "img_match": "Pieto-DRAPO",
        "dims": "175 × 65 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Силует PIETO® със знаме за повишена вертикална видимост отдалеч — идеален за главни булеварди, спортни комплекси, общински събития и паркинги.",
        "desc_en": "PIETO® Flag silhouette providing extra vertical visibility from afar—ideal for main avenues, sports complexes, municipal events, and parking zones.",
    },
    {
        "slug": "velo",
        "code": "PIETO-VELO",
        "subcat": "pieto_themed",
        "series_bg": "Други силуети на PIETO®",
        "series_en": "Other PIETO® silhouettes",
        "title_bg": "Силует PIETO® с велосипед",
        "title_en": "PIETO® Cycle",
        "img_match": "Pieto-Velo",
        "dims": "153 × 85 cm (PEHD)",
        "mats": ["plastic", "metal"],
        "desc_bg": "Силует PIETO® с велосипед за обезопасяване на велоалеи, споделени улици и пресичания на велосипедисти в градска и паркова среда.",
        "desc_en": "PIETO® Cycle silhouette for protecting bike lanes, shared streets, and cycle crossings in urban and park environments.",
    },
]

FIXING_AND_OPTIONS = {
    "standard_fixing": {
        "bg": "Стандартно закрепване: Анкери за бетониране",
        "en": "Standard fixing: Anchoring bracket",
    },
    "options": [
        {"bg": "Монтажна планка + комплект за закрепване със защита срещу демонтаж", "en": "Base Plate + Tamper-Proof Mounting Kit"},
        {"bg": "Персонализация: Текст / Лого", "en": "Customisation: Text / Logo"},
        {"bg": "Цвят по избор от палитрата RAL", "en": "Custom RAL colour"},
        {"bg": "Удължител за монтаж (Rehausse)", "en": "Mounting Riser"},
    ],
}


def download_webp(url, dest_abs, max_dim=900):
    os.makedirs(os.path.dirname(dest_abs), exist_ok=True)
    r = requests.get(url, headers=H, timeout=25)
    r.raise_for_status()
    im = Image.open(BytesIO(r.content))
    if im.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", im.size, (255, 255, 255))
        im_rgba = im.convert("RGBA")
        bg.paste(im_rgba, mask=im_rgba.split()[-1])
        im = bg
    else:
        im = im.convert("RGB")
    im.thumbnail((max_dim, max_dim), Image.LANCZOS)
    im.save(dest_abs, "WEBP", quality=84, method=4)
    return os.path.getsize(dest_abs)


def download_png(url, dest_abs, max_dim=400):
    os.makedirs(os.path.dirname(dest_abs), exist_ok=True)
    r = requests.get(url, headers=H, timeout=25)
    r.raise_for_status()
    im = Image.open(BytesIO(r.content)).convert("RGBA")
    im.thumbnail((max_dim, max_dim), Image.LANCZOS)
    im.save(dest_abs, "PNG", optimize=True)
    return os.path.getsize(dest_abs)


def main():
    print("Fetching PIETO® collection pages...")
    r_bg = requests.get(URL_BG, headers=H, timeout=25)
    r_bg.raise_for_status()
    html_bg = r_bg.text

    r_home = requests.get(URL_HOME, headers=H, timeout=25)
    r_home.raise_for_status()
    html_home = r_home.text

    uploads_col = sorted(set(re.findall(r'https?://www\.pieto\.eu/wp-content/uploads/[^"\'\s)]+\.(?:jpg|jpeg|png|webp)', html_bg, re.I)))
    uploads_home = sorted(set(re.findall(r'https?://www\.pieto\.eu/wp-content/uploads/[^"\'\s)]+\.(?:jpg|jpeg|png|webp)', html_home, re.I)))

    # 1. Official PIETO® logo -> img/brands/pieto.png
    logo_url = next((u for u in uploads_col + uploads_home if "logo-pieto-1.png" in u.lower()), None)
    if not logo_url:
        raise RuntimeError("Could not locate logo-pieto-1.png on www.pieto.eu")
    logo_abs = os.path.join(BASE, "img", "brands", "pieto.png")
    sz = download_png(logo_url, logo_abs)
    print(f"Logo saved: img/brands/pieto.png ({sz} bytes)")

    # 2. Brand hero/gallery lifestyle images -> img/p/pieto-scene-*.webp
    scene_candidates = [
        ("pieto-scene-mairie.webp", "1aPIETO-image-mairie"),
        ("pieto-scene-velo.webp", "PIETO-VELO-BLEU"),
        ("pieto-scene-rural.webp", "Pieto_-rural_visib_secu"),
    ]
    for fn, token in scene_candidates:
        u = next((x for x in uploads_home if token in x), None)
        if u:
            s = download_webp(u, os.path.join(BASE, "img", "p", fn), max_dim=1100)
            print(f"Scene saved: img/p/{fn} ({s} bytes)")

    # 3. 12 official silhouettes -> img/p/pieto-<slug>.webp
    products = []
    for item in SILHOUETTES:
        matches = [u for u in uploads_col if item["img_match"].lower() in u.lower()]
        # Prefer the larger non-thumb upload if present, else pick the first Elementor thumb
        chosen = next((u for u in matches if "/elementor/thumbs/" not in u), matches[0] if matches else None)
        if not chosen:
            raise RuntimeError(f"Could not locate image for {item['slug']} ({item['img_match']})")

        rel_img = f"img/p/pieto-{item['slug']}.webp"
        abs_img = os.path.join(BASE, rel_img)
        sz = download_webp(chosen, abs_img, max_dim=900)
        print(f"Silhouette {item['slug']:15s} -> {rel_img} ({sz} bytes)")

        products.append({
            "slug": item["slug"],
            "code": item["code"],
            "subcat": item["subcat"],
            "series_bg": item["series_bg"],
            "series_en": item["series_en"],
            "title_bg": item["title_bg"],
            "title_en": item["title_en"],
            "dims": item["dims"],
            "mats": item["mats"],
            "desc_bg": item["desc_bg"],
            "desc_en": item["desc_en"],
            "images": [rel_img],
            "source_url": URL_BG,
        })
        time.sleep(0.1)

    payload = {
        "source_bg": URL_BG,
        "source_en": URL_EN,
        "brand": "pieto",
        "representative": "INFRACONCEPT",
        "fixing_and_options": FIXING_AND_OPTIONS,
        "products": products,
    }
    raw_path = os.path.join(BASE, "crawl", "pieto.raw.json")
    os.makedirs(os.path.dirname(raw_path), exist_ok=True)
    with open(raw_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"Saved {raw_path} with {len(products)} official PIETO® silhouettes.")


if __name__ == "__main__":
    main()
