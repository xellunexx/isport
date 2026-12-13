# CHANGELOG — Infraconcept ISport Redesign

## 2026-12-13 — Slice 0 + Slice 1 (Baseline Reconciliation, Typography & Unified Header)

### Slice 0 — Baseline Reconciliation (`2751fc6d` ← `C:\lab\infisp\webroot` `8fe9c34`)
- Ported canonical multi-page entry shells (`uslugi.html`, `about.html`, `catalog.html`, `projects.html`, `product.html`) into `isport`.
- Ported self-hosted `Inter` + `Sofia Sans` normal/italic WOFF2 font assets (`assets/css/fonts.css`, 10 `inter-*.woff2` and `sofia-italic-*.woff2` files).
- Ported `data/bg-map.js`, `data/menu.js`, and `tools/build_menu.mjs`.
- Updated `README.md` to declare Option B (Unified Static Multi-Page + Interactive SPA Catalog) canonical and mark legacy `build.py` (`dist/`) frozen/deprecated.

### Slice 1 — Items 3, 5, 10 (Typography, Unified `infraconcept.bg` Header & Clickable `ЗА КОГО` Pictograms)
- **Item 3 (Typography):** Imported `assets/css/fonts.css` into `assets/css/main.css` and switched tokens to `--fd: "Inter", ...` and `--fb: "Sofia Sans", "Inter", ...` (100% self-hosted, zero Google Fonts CDN runtime dependency).
- **Item 5 (`ЗА КОГО` Header Pictograms):** Created `assets/js/aud-icons.js` exporting `window.IC_AUD_ICONS` (6 architectural SVG pictograms: `uchilishta`, `detski-gradini`, `hoteli`, `obshtini`, `stroiteli`, `arhitekti`) + `window.IC_AUD_LIST` (7 languages). Clicking `За кого` in the header toggles `aria-expanded` and reveals `#audPopover` with all 6 SVG pictograms; `Escape` or outside click closes cleanly.
- **Item 10 (Unified `infraconcept.bg` Header):** Created `assets/js/header.js` and `assets/css/header.css` implementing the `infraconcept.bg` top-level IA (`Продукти` mega-dropdown, `Настилки` 2-column `Приложение` / `Видове настилки` dropdown, `За кого` pictogram button, `Услуги`, `Обекти`, `Производители`, `Каталози`, `За нас`, `Контакти`). Wired across all 6 canonical pages and `tools/seo_build.py`.
- **Rollback Off-Switch:** Setting `data-hdr-v2="0"` on `<html>` cleanly bypasses `header.js` DOM mounting and disables all `header.css` v2 overrides.
- **Verification:** Added Rule J-compliant `tools/test_slice1.mjs` (TDD Red→Green verified).

### Slice 3 — Items 1, 4, partial 20 (`D1=B`, `D5=A`: Full Manufacturer Roster & Rich Brand Landing Pages)
- **Item 1 & partial 20 (Full Manufacturer Roster):** Expanded `data/brands.js` to 18 enabled manufacturers (all 14 `infraconcept.bg` partners incl. `finture`, `greenset`, `onedna`, `playnetic`, `sawo`, plus `infra`, `conradi-kaiser`, `rosehill`, `sanisphere`) and feature-flagged `sportkapt` (`enabled: false` per `D5=A`). Added extended schema (`tagline`, `longDesc`, `heroImg`, `gallery`, `certs`, `website`, `featuredSeries`) and PNG logos in `img/brands/<slug>.png` for all 19 entries.
- **Item 4 (Series-Grouped Brand Landing Pages & Routing):** Created `brand.html`, `assets/js/brand.js`, and `assets/css/brand.css` with unified `IC_HEADER`, `Inter`/`Sofia Sans` typography, series-grouped product grids for Proludic/Vinci/Fulco/etc., ungrouped fallback for `infra`, and rich editorial story/certifications/gallery/quote CTA for 0-SKU enabled brands. Re-wired `#brandsGrid` rendering and clicks in `assets/js/app.js` and `assets/js/overlay.js` (hiding `enabled: false` partners and honoring rollback flag `window.IC_BRAND_LANDING = false` to restore `#brandModal`). Upgraded `tools/seo_build.py` (`build_brand_page`, `--brands-only --out`) to group `/brand/<slug>/index.html` by series and omit disabled brands.
- **Verification:** Added Rule J-compliant `tools/test_slice3.mjs` (TDD Red→Green verified) alongside `tools/test_static.mjs` and `tools/test_slice1.mjs`.

### Slice 4 — Item 2 (`D8=A`, `Q1=A`, `Q2=A`, `Q3=A`: Conradi+Kaiser Product Ingestion into `Настилки` with Subcategories)
- **Crawler & Assets:** Added polite, rate-limited `tools/crawl_conradi.py` crawling all 7 approved `D8=A` municipal/rubber subcategories (`Floor Systems`, `Bordering`, `Covers and Wall Systems`, `Ramps`, `Play and Design`, `Rubber+Metal`, `Accessories`; excluding `Livestock farming` and external `stilum.com`) into `crawl/conradi.raw.json` (98 products) and local WebP thumbnails `img/p/ck-*.webp`.
- **Normalization & Deterministic Rollback:** Added `conradi-kaiser` to `tools/normalize.py` (`normalize_conradi_raw`) and wired additive ingestion into `tools/build_data.py` (`--conradi-raw` / `--out`) to regenerate `data/catalog.js` (2,579 baseline SKUs preserved + 98 `conradi-kaiser` `flooring` SKUs = 2,677 total; removing `crawl/conradi.raw.json` deterministically restores the exact 2,579-SKU baseline).
- **Facets & 7-Language i18n:** Added `ck_floors`, `ck_bordering`, `ck_walls`, `ck_ramps`, `ck_design`, `ck_metal`, `ck_accessories` (`Q3=A`) to `PURP_ORDER.flooring` in `assets/js/facets.js` and matching `p_ck_*` labels across all 7 languages (`bg`, `en`, `ro`, `el`, `sr`, `mk`, `sq` per `Q2=A`) in `data/i18n.js`.
- **Verification:** Added Rule J-compliant `tools/test_slice4.mjs` (TDD Red→Green verified) and updated obsolete 0-SKU brand check at `tools/test_slice3.mjs:299` (`"conradi-kaiser"` → `"greenset"`, authorized per `Q1=A`, Rule I2 `OBSOLETE`).
