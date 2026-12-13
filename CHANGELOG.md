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
