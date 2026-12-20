# CHANGELOG — Infraconcept ISport Redesign

## 2026-12-21 — Park Squirrels (`p17`)

- Added two animated squirrels (`ambSquirrel` + `ambSquirrelActor` in `assets/configurator/sports-scene3d.js`) that hop across the left and right park lawns, forage and carry acorns, climb real `windTrees` trunks to perch and stash nuts, then climb back down. Bumped entry URLs to `?v=20261221p17`.

## 2026-12-21 — Cyclist Wheel Rotation Axis Fix (`p16`)

- Fixed `ambCyclistActor` in `assets/configurator/sports-scene3d.js:3922`: spun bike wheels around X (`w.rotation.x += a.curSpeed * dt / 0.33`) instead of Z (which was copy-pasted from cars and made the wheels flip sideways like a hoverbike). Bumped entry URLs to `?v=20261221p16`.

## 2026-12-21 — 3D Configurator Cache-Bust Alignment (`p15` / `p14`)

- Versioned remaining unversioned ES module imports (`sports-scene-model.js`, `sports-scene-specs.js`, and `natural-layout.js` inside `sports-scene-model.js`) to `?v=20261221p15` and bumped `sports.js` / `sports-scene3d.js` entry URLs (`index.html`, `catalog.html`, `sports.js`) to `?v=20261221p15` — fixes stale 24h-cached `sports-scene-model.js` emitting legacy circular `kind: 'water'` ponds instead of `water-organic` with GLSL Fresnel water, ripples, pebble bank, and lily pads.
- Bumped `natural-layout.js`, `scene-style.js`, and `park-world.js` imports in `assets/configurator/sports-scene3d.js` to `?v=20261220p13` (`p14`).

## 2026-12-20 — Magnetic 3D Program Idle Mosaic & Latest 3D Configurator Sync (3-way parity)

- **Idle EPDM / 3D Program magnetic puzzle (`assets/js/idle-mosaic.js?v=20261220im4`):** added across all 20 HTML pages. After ~1.8s idle over calm open light background, slices the 8 real 3D Program rubber figures (`img/p/*.webp`, edge flood-fill preserving white eyes/teeth, `source-atop` seam highlight) into interlocking jigsaw pieces pulled inward in accelerating magnetic waves (`1 → 1 → 2 → 2 → 3 → 4...`); smoothly dissolves on pointer move (`>10px`), click, scroll, or keypress.
- **3D Studio buttons & latest configurator (`assets/configurator/*?v=20261220cfg3d`):**
  - Replaced stale VM `shim.js` (`5.1 KB`) lacking `[data-open-cfg]` listener with latest `shim.js` handling `[data-open-cfg]`, `#diyOpenHero`, and `#cfg=...` deep-links — fixing hero link (`3D Студио`) and `Отвори 3D студио →`.
  - Added `history.pushState` / `popstate` modal handling in `shim.js` so browser **Back** closes the 3D configurator cleanly instead of leaving the page back to `catalogs.html` / `catalog.html`.
  - Synced latest `sports.js`, `sports-scene3d.js`, `sports-bounded-park.js`, `natural-layout.js`, `sports-scene-model.js`, `i18n-sports*.js`, `sports.css`, `theme.css`, `scene-style.js`, `scene-motion.js`, and missing Three.js JSM loaders (`GLTFLoader.js`, `BufferGeometryUtils.js`, `SkeletonUtils.js`); aligned `?v=20261220cfg3d` across `index.html` and `catalog.html`.

## 2026-12-13 — QA round 2: 7 operator screenshots (logo, panels, badge, footer, map, Innoflex, letter shapes)

Each defect was reproduced on live before editing. Root cause first, then the fix:

- **Old logo on 13 static pages (images 3, 7).** These pages ship hard-coded `.logo` markup (a text wordmark
  "Инфра**Концепт**" and an orange SVG mark). `header.js` only filled an *empty* host, so the old logos survived.
  Fix: `header.js` now normalises any existing `.logo` to the one logo image (`img/logo-infraconcept.png`), and the
  13 pages carry the same markup statically (no flash). The footer logo is the image too.
- **ПРОДУКТИ heads (image 1).** Uppercase heads wrapped to two lines, and the count floated to the column edge
  (`justify-content: space-between` in fixed 135px columns). Fix: heads are one line, with the count right after the
  label; product and flooring grids are `minmax(max-content, 1fr)` and the panels are content-sized. New
  `fitToViewport()` shifts any opened panel or popover back inside the viewport, which a content-sized panel centred
  on its trigger needs.
- **"За нас" narrow (image 3).** The panel used class `hdr-dd-panel--services`, which has no CSS, so it shrank to
  ~150px. Fix: it shares `--svc` (content width, 280–460px); every link fits on one line.
- **ЗА КОГО (image 2).** The screenshot predates the 19:59 deploy (that version is fixed live). The popover is now
  wider (900px), so subtitles take at most 2 lines.
- **Cart badge on the divider (image 4).** `main.css` positions `.tray-count` absolutely at the top-right corner,
  and the Monograph layer never reset it. Fix: static, inline after the "ЗАПИТВАНЕ" label.
- **Footer in the old design (image 5).** `#ftr` was styled only by the pre-Concept-4 `corporate-pages.css` (cream,
  grey `--mut` text, orange wordmark). The Monograph `.foot/.pg-foot` rule painted the demo note as a black slab.
  Fix: a Monograph footer layer (white, ink links, hairlines, logo image) and the demo note as a quiet hairline line.
- **Map (image 6).** The outline SVG was inset `7% 6%` while pins were placed in % of the *whole* canvas, so every
  pin drifted outward (Русе north of the Danube, Крумовград south of the border). `preserveAspectRatio="none"` also
  stretched the country. Fix: outline and pins share one exact-aspect `.bg-map-stage`, fitted by `layoutHomeMap()`
  on every resize. Cities the 1:50m outline puts in the sea (Несебър, Поморие peninsulas) snap to the nearest land
  point. Overlapping markers are pushed apart (the bigger one moves less), with a leader line to the true point.
- **Innoflex (image 7).** Operator decision: publish `C:/lab/innoflex` as-is at `/innoflex/`. The demo
  placeholders (phone, ЕИК) and its Google Fonts request go live unchanged. Hub links are no longer hand-listed:
  `header.js` (ПРОИЗВОДИТЕЛИ) and `tools/seo_build.py` (SEO brand CTA, footer, canonical routes) read `hubUrl` from
  `data/brands.js`, and Innoflex got `hubUrl: "innoflex/index.html"`. `deploy-isport-to-vm.ps1` (untracked, in
  `C:/lab/isport`) copies and route-checks `innoflex/`.
- **Letter shapes (operator decision).** Sofia Sans draws Bulgarian forms (д≈g, в≈b, т≈m), which read as italic, as
  its *default* Cyrillic glyphs; only its `cyrl/RUS ` language system has the standard shapes. With `lang="bg"` the
  browser used the default. CSS `font-feature-settings:"locl" 0` does nothing (measured: identical pixels).
  Inter has no Bulgarian forms. Fix in the font itself: new `tools/font_cyrillic.py` copies the RUS language
  system into the cyrl default (idempotent). `tools/fonts.py` runs it on every download, and it was applied to
  `sofia-cyrillic(-ext)` and `sofia-italic-cyrillic`. `lang` stays `bg`.
- **Gates:** `tools/test_site_docx_browser.py` `qa2()` covers 1280, 1366 and 1440px: one-line heads, count
  adjacency, panels in viewport, За нас one-line links, ЗА КОГО ≤2-line subtitles, badge inside its button, map
  markers on land with no overlap and the true aspect ratio, Monograph footer, one logo on 11 page types, the
  Innoflex link + HTTP 200, and locl off proven by pixels.

## 2026-12-13 — Сайт.docx alignment: P0 live-screenshot fixes (fonts, header IA, flooring links, brand CTAs)

Root causes found by reproducing each defect (local Playwright + live `isport.tenderops.io` probe) before editing:

- **P0-1 italic site-wide (Item 3).** `assets/fonts/sofia-{cyrillic,cyrillic-ext,greek,latin,latin-ext}.woff2` were byte-identical to their `sofia-italic-*` twins (fontTools: `italicAngle -9`, style name `Italic`). Illness: `tools/fonts.py` de-duplicated Google Fonts faces by `(family, subset)` only; Google lists the italic face first, so the italic binary was saved under the upright name. Fix: restored the upright files from the Concept 4 reference webroot (`italicAngle 0`, `Regular`) in `assets/fonts`, `.server/webroot/assets/fonts`, `vps-bundle/site/assets/fonts`; `tools/fonts.py` now keys on `font-style` and writes `sofia-italic-*` for italic faces. Note: `sofiac-*.woff2` ("Sofia Cond") are also italic binaries but no rule uses that family, so nothing renders from them.
- **P0-3 / P0-5A panel text overflow, nowrap, underline padding.** `main.css` and `concepts.css` styled `.hdr-nav a` (descendant). Header v2 nests every dropdown/popover inside `#hdrNav`, so all panel links inherited top-bar padding, 2px underline and `white-space: nowrap` (ЗА КОГО subtitles ran out of their cards). Fix: all 24 rules now target top-level links only (`.hdr-nav > a`); `header.css` panel rules also reset those properties (defence in depth). Panels redesigned in Monograph: ПРОДУКТИ 5 equal columns (780px, centred), ЗА КОГО 3×2 cards (740px, ink border, 40px icon box, wrapped subtitles).
- **P0-4 НАСТИЛКИ.** The brief's "missing hashchange handler" was not the cause: `store.js` already reloads state on `hashchange` (6 cards rendered locally and on live). Measured causes: (1) a clicked panel link that only changes the hash left the panel open over the results — `header.js` now closes all panels when any link inside a panel/popover is clicked; (2) `cork`, `stone`, `acrylic` had 0 SKUs. Illness: menu entries were hard-coded purp ids with no count check. Fix: entries declare purps + an optional landing page; `header.js` links to the catalogue only when `data/menu.js` counts ≥ 1 SKU, else to the landing page (cork → `brand.html?b=corkeen`, acrylic → `brand.html?b=greenset`), else drops the entry. `Каменен килим` removed (operator decision 2026-12-13: no SKUs and no copy exist). `Каучукови плочи` → `purp=tiles.ck_floors` (51 SKUs). New 3rd column lists every Conradi+Kaiser `ck_*` sub-category from `data/menu.js` with live counts (7 today).
- **Same illness in ПРОДУКТИ brand links:** `hbh`, `innoflex`, `corkeen`, `epoxy` linked to `catalog.html#/c?cat=…&brand=…` with 0 SKUs. `tools/build_menu.mjs` now emits per-category brand counts + `brandCounts`; a brand with 0 SKUs in that category links to its landing page. Flooring column now lists Conradi+Kaiser, Innoflex, Corkeen, Rosehill Group, GreenSet, ONE-DNA, Infraconcept.
- **ЗА КОГО on catalog.html lost the persona.** `store.loadHash()` always reset `state.rec`; only `app.js` boot restored it. `store.js` now takes a `setRecResolver()` that `app.js` registers, so `?rec=` is honoured on boot and on same-page hashchange.
- **P0-5B УСЛУГИ (client override):** dropdown = exactly Сайт.docx items 12, 13, 14, 20. `Всички услуги` and `Във вашия регион` removed from header and footer; `uslugi.html` / `uslugi-regioni.html` stay online. `tools/test_slice5.mjs` updated: it now asserts `uslugi-regioni.html` is NOT in `header.js` (CLIENT OVERRIDE 2026-12-13).
- **P0-6 ПРОИЗВОДИТЕЛИ (Item 1):** dropdown rendered from every enabled `IC_BRANDS` entry (20): logo, English name, country, SKU count, hub link for Rosehill Group / Sanisphere, footer link to `brand.html`.
- **P0-2 brand hero CTAs (Item 4):** `.brand-hero-actions` moved under copy + photo as a full-width toolbar (`grid-column: 1/-1`, `nowrap`, 44px min-height, square); buttons shrink instead of wrapping to a 2nd row; stacked below 720px.
- **Item 7:** `catalog.html` bare view now shows 5 division cards (Пието added; grid columns follow the card count). This also removes a latent `TypeError` in series view for `cat=pieto` (`DIVS.find(...)` returned undefined).
- **English brand names:** `data/brands.js` `infra.name` `Инфра Концепт` → `Infraconcept`.
- **Cache:** JS/CSS/fonts are served `max-age=86400`; every reference to a changed asset (root pages, hubs, 2,871 SEO pages, `seo_build.py` templates, font URLs in `main.css`/`fonts.css`) is stamped `?v=20261213docx1` so returning visitors don't keep the italic fonts or the old header for a day.
- **Monograph never reached 14 pages (Items 4, 6, 8, 9, 12-18, 21).** Illness: Concept 4 is switched on at runtime by `feedback.js` (`<html data-concept="monograph">`), which only the older pages load; `brand.html`, `kontakti.html`, `catalogs.html`, `filosofiya.html`, `matinale.html`, `karieri.html`, `obshi-usloviya.html`, the 5 `uslugi-*.html` pages and both hubs rendered the pre-Concept-4 look (rounded cream cards, shadows, hub hero CTAs wrapping 2+1). Fix: the attribute is now static on those 14 pages (SEO pages already set it inline); `concepts.css` gained one Monograph layer for `corp-`/`hub-`/`svp-`/`svc-`/`brand-`/`series-`/`mat-` components and their unclassed descendants + form controls (radius 0, no shadow, `--bg2/--panel2: #f4f4f1`); hub hero CTAs use the same single-row rule as brand heroes. Header fallback (static pages) renders the `img/logo-infraconcept.png` logo instead of the "ИНФРАКОНЦЕПТ" text logo. SEO `a.cta` radius 0.
- **Panel specificity:** the defensive panel-link reset is `:where()`-wrapped (specificity 0,0,1) so it never overrides component rules (it had stripped ЗА КОГО card bottom borders and column-head hairlines). Column heads wrap inside their column with a 2-line min-height (equal heights, no collision of "СПОРТНО ОБОРУДВАНЕ 210" with the next column).
- **Brand logos in ПРОИЗВОДИТЕЛИ** load on first open (`data-src`), not on every page view (hidden lazy images also never completed, which hung `test_redesign_browser.py` T6).
- **Gates added:** `tools/test_site_docx.mjs` (mounts the real `header.js` on real catalogue data; fails on any header link that opens 0 products, missing pages/brands, wrong УСЛУГИ list, missing brand, Cyrillic brand name, italic-twin font, or a `.hdr-nav a` descendant rule) and `tools/test_site_docx_browser.py` (Playwright click-through of every НАСТИЛКИ link from `/` and `/catalog.html`, popover text-overflow by text-node geometry, CTA row alignment, all brand pages, 5 divisions, mobile deep link). `tools/test_slice1.mjs` font-URL regex accepts a `?v=` query.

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

### Slice 2 — Item 7 (`D2=A`, `Q2=A`: PIETO® 5th Category & 12 Official Silhouettes)
- **Crawler & Self-Hosted Assets:** Added `tools/crawl_pieto.py` crawling all 12 official PIETO® road-safety silhouettes (`5` Classic colors + `7` Other/Themed silhouettes + fixing/customisation options) from `www.pieto.eu/bg/collection-pieto/` into `crawl/pieto.raw.json`, local WebP photos `img/p/pieto-*.webp`, and `img/brands/pieto.png`.
- **5-Category Taxonomy & 7-Language i18n:** Updated category labels to exact Item 7 BG names (`Детски площадки`, `Спортно оборудване`, `Настилки`, `Градски дизайн`, `Пието`) across `data/i18n.js` (all 7 langs `bg/en/ro/el/sr/mk/sq` + `p_pieto_classic`/`p_pieto_themed`), `assets/js/facets.js`, `assets/js/header.js`, `tools/build_menu.mjs` → `data/menu.js`, and `tools/seo_build.py`. Added `pieto` brand to `data/brands.js`, added `normalize_pieto_raw` to `tools/normalize.py` and additive `--pieto-raw` to `tools/build_data.py` (`data/catalog.js` = 2,689 SKUs: 2,579 baseline + 98 CK + 12 PIETO®).
- **Pre-Authorized Rule I2 `OBSOLETE` Updates:** Updated `tools/test_static.mjs:33` (4-cat → 5-cat allowlist) and `tools/test_slice4.mjs:69,165-166` (exclude `pieto` when verifying 2,579 baseline & CK rollback). Added Rule J-compliant `tools/test_slice2.mjs`.

### Slice 5 — Items 11, 12, 13, 14, 20 (`D5=B`: 5 Playgones Franchise Services Pages + SportKapt Enabled)
- **SportKapt Enabled (`D5=B`):** Flipped `IC_BRANDS.sportkapt.enabled` to `true` in `data/brands.js` with official Bulgarian representative copy and applied pre-authorized Rule I2 `OBSOLETE` update to `tools/test_slice3.mjs:195,269-292,435,488` (verifying `sportkapt` active + generic `enabled:false` hiding via synthetic brand).
- **5 Localized Playgones Franchise Service Pages:** Built `uslugi-regioni.html` (interactive `bg-map.js` + South/North managers), `uslugi-personalizirani.html` (4 bespoke signatures + 4-step studio + 3D configurator link + FAQ), `uslugi-montazh.html` (own certified teams + EN 1176/1177 checklist + 7-item FAQ), `uslugi-nastilki-narachnik.html` (interactive EN 1177/HIC table + EPDM/tiles/cork comparison + flooring catalog deep-links), and `uslugi-poseshtaemost-gdpr.html` (open **SportKapt** GDPR/CNIL anonymous sensor solution), backed by `data/services-pages.js`, `assets/js/services-pages.js`, `assets/css/services-pages.css`, and local `img/services/svc-*.webp` (100% self-hosted, zero external hotlinks). Linked all 5 pages from `uslugi.html` hub and `assets/js/header.js` `Услуги` dropdown.
- **Verification:** Added Rule J-compliant `tools/test_slice5.mjs` (TDD Red→Green verified).

### Slice 6 — Items 6, 15, 16, 17, 18, 19, 21 (`D3=A`, `D4=A`, `D6=B`: Contacts, PDF Catalogs, Active Design Philosophy, La Matinale, Careers, Native Forms & 13-Clause BG CGV)
- **6 Corporate & Editorial Pages (`100%` self-hosted `img/corp/*.webp`, zero external Playgones/HubSpot hotlinks):** Built `kontakti.html` (Burgas HQ + Varna North + Admin/Marketing/South/North managers + verified phones/emails + native contact form w/ `.zip` hint + newsletter), `catalogs.html` (filterable/searchable PDF catalogs hub across Playgrounds, Urban Sport, Street Furniture, Surfacing, PIETO®), `filosofiya.html` (Active Design & 4 pillars + FAQ), `matinale.html` (`D3=A` chronological daily-grouped municipal press briefing with archive search & tag filters), `karieri.html` (`#Mercato` Commercial/Technical + `#Tremplin` Internships + spontaneous application), and `obshi-usloviya.html` (`D6=B` all 13 Playgones CGV clauses adapted in polished Bulgarian for Инфра Концепт ООД & Bulgarian law, with no live red review banner).
- **Native Forms & Backend (`D4=A`, zero HubSpot):** Created `data/{contacts,catalogs,matinale,careers}.js`, `assets/js/{forms,footer,corporate-pages}.js`, `assets/css/corporate-pages.css`, and added `POST /api/contact` + `createAppServer` export in `.server/server.js` (with `mailto:office@infraconcept.bg` offline fallback).
- **Global Navigation, Footer & Inquiry Tray CGV:** Wired `#ftr` + `assets/js/footer.js` + `assets/css/corporate-pages.css` across all 7 canonical pages (`index.html`, `catalog.html`, `uslugi.html`, `about.html`, `projects.html`, `product.html`, `brand.html`), updated `assets/js/header.js` (`Каталози` → `catalogs.html`, `Контакти` → `kontakti.html`, `За нас` dropdown incl. `Нашата философия`/`La Matinale`/`Кариери`/`Общи условия`), and added CGV consent link to `assets/js/overlay.js`.
- **Verification:** Added Rule J-compliant `tools/test_slice6.mjs` (ephemeral port `0`, isolated temp dir, TDD Red→Green verified).

### Slice 7 — Items 8, 9 (`D1=B`: Standalone-Capable Rosehill Group & Sanisphere Sub-Brand Hubs)
- **Rosehill Group Hub (`rosehill/index.html`, `data/hub-rosehill.js`, `img/hubs/rosehill/*.webp`):** Built dedicated standalone-capable local sub-brand hub for official BG representative Инфра Концепт ООД covering all **7** UK polymer/infrastructure divisions (`tpv`, `highways`, `rail`, `security`, `energy`, `drainage`, `chemicals`), Made with Nike Grind circular sustainability band, BG/EN switcher, division filter, native inquiry form (`assets/js/forms.js`), and 9 self-hosted local WebP images (zero external hotlinks).
- **Sanisphere Hub (`sanisphere/index.html`, `data/hub-sanisphere.js`, `img/hubs/sanisphere/*.webp`):** Built dedicated standalone-capable local sub-brand hub localized from `sanisphere-fr.com/bg/` covering all **5** ecological waterless dry-toilet ranges (`Sanilight` 4 models, `Sanimagine` 2 models, `Sanimax` 1 model, `Sanipop` 4 models, `Saniter` 3 models), **5** installation contexts, **3** turnkey services (Integration, Installation, Maintenance), patented technology (pedal separation, natural anti-odor ventilation, aerobic vermicomposting), native inquiry form, and 7 self-hosted local WebP images (zero external hotlinks).
- **Shared Hub Engine & Subdirectory `../` Shell Integration:** Created `assets/css/hub.css` and `assets/js/hub.js` using `../` relative asset paths so both hubs work under `/rosehill/` & `/sanisphere/` AND standalone on subdomains (`rosehill.infraconcept.bg` / `sanisphere.infraconcept.bg`). Updated `assets/js/header.js` (`Производители` dropdown + `data-prefix`/`../` subdir handling) and `assets/js/footer.js` (hub links + `../` subdir handling).
- **Discovery Links & 0-SKU Preservation:** Added `hubUrl` to `IC_BRANDS.rosehill` & `IC_BRANDS.sanisphere` in `data/brands.js` and rendered a dedicated hub CTA button in `assets/js/brand.js` while keeping `brand.html?b=rosehill` and `brand.html?b=sanisphere` 0-SKU editorial rendering 100% compatible with unmodified `tools/test_slice3.mjs`.
- **Verification:** Added Rule J-compliant `tools/test_slice7.mjs` (TDD Red→Green verified) and verified full regression across `test_static.mjs` and `test_slice1..6.mjs`.

### Slice 8 — Hardening (SEO Rebuild, Link Audit & Rule J Adversarial QA)
- **SEO Static Builder (`tools/seo_build.py`) & `.server/webroot/` Rebuild:** Preserved all Slice 1–3 contracts (`fonts.css`, `header.css`, `aud-icons.js`, `header.js`, `Inter`/`Sofia Sans`, `id="hdr"`, `pieto`/`Пието`, `build_brand_page`, `--brands-only`, `--out`), fixed `cat pages` log count (`len(CAT_T)` = 5), updated static fallback header (`/catalogs.html`, `/kontakti.html`) and footer (`/obshi-usloviya.html`, `/rosehill/`, `/sanisphere/`), and added all Slice 5–7 canonical HTML routes + `/rosehill/` + `/sanisphere/` to `sitemap.xml` (2,889 URLs) and clean legacy 301 redirects (`/kontakti/`, `/katalozi/`, `/obshi-usloviya/`, `/uslugi/`, `/blog.html`, `/news.html`, etc.) to `redirects.json` (2,911 redirects). Regenerated `.server/webroot/` with 2,689 products, 99 series, 20 enabled brands (incl. `conradi-kaiser`, `pieto`, `rosehill`, `sanisphere`, `sportkapt`), 5 categories (incl. `/cat/pieto/`), 6 audiences, and 51 projects.
- **Rule J Adversarial QA Suites (`tools/test_redesign.mjs`, `tools/test_redesign_browser.py`):** Added fast (`< 0.5s`) static/SEO oracle suite (T3 taxonomy conservation, T4 SEO brand/category parity, T5 zero broken internal links/assets & zero HubSpot virality leaks, T6 sitemap/robots/redirects coverage, T7 7-language i18n parity & UTF-8 hygiene) and Playwright behavioral suite using ephemeral `127.0.0.1:0` server with external HTTP aborted (T1 offline self-hosted `Inter`/`Sofia Sans` fonts, T2 desktop/mobile header & clickable `ЗА КОГО` 6-SVG popover + `Escape`, T4 `proludic`/`rosehill` brand landings, T6 `kontakti.html`, `/rosehill/`, `/sanisphere/`). Verified `check-fast-tests.ps1 -ChangedOnly` (`FAST-TEST OK`) and full Slice 1–7 + `test_static.mjs` regression suite green.
