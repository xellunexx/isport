# Changelog

## 2026-11-14 — telemetry widget wired into all generated SEO pages

Operator request: apply the visitor-feedback (telemetry) functionality to every page of the site — it was only loaded on the 8 hand-built app pages + the configurator dev page.

### Fixed — feedback widget absent from all 2,779 generated pages
- **Illness**: `assets/js/feedback.js` (self-contained: injects own styles, floating "Message the local team" button, right-click element-context capture, modal form → `POST /api/feedback`) was referenced only by the 9 hand-built HTML files. Every page emitted by `tools/seo_build.py` (`/p/` product, `/series/`, `/brand/`, `/cat/`, `/audience/`, `/project/` — 2,779 files) shipped no script tag, so visitors landing on search/share links had no way to message the local team and produced no context telemetry.
- Fix (mechanism, not per-page): added the script tag to `seo_build.py`'s shared `foot()` so every future generated page carries it, and batch-patched all 2,779 existing generated `index.html` files (exactly one `</footer></div></body></html>` tail each, zero skips).
- Deliberately excluded (not visitor tabs): `admin.html` (operator panel), `scene-preview.html` + `bounded-parks-preview.html` (dev previews), `park-scene/index.html` (standalone EN Three.js demo). `vps-bundle` picks the change up on next deploy.
- Result: every visitor-facing page now exposes the feedback widget — 2,788 pages total (2,779 generated + 9 app/configurator), 0 duplicate script tags.

### Tests
- Playwright @ :8043 — widget button renders and modal form opens on one representative of each generated family: `/p/…` product, `/audience/hoteli/`, `/cat/play/`, `/brand/vinci/`, `/series/workoutpro/`, `/project/0/` → button + modal + textarea on all six; **0 page errors**. POST path unchanged (`feedback.js` → `/api/feedback`, already proven by inbox records); not re-POSTed to avoid polluting the operator inbox. `test_static.mjs` ALL PASS.


## 2026-11-11 — visitor inbox: project modal 20% taller

One NasKO message (2026-11-11, marked attended via `/api/operator/feedback`):

### Fixed — «прозорец» (project detail dialog) rendered cramped at content height
- Reported on `/index.html` `#homeProjGrid` project card → `#projModal`: "искам този прозорец да стане с 20% по висок".
- **Illness**: `.qv-box` (shared modal dialog class) sized purely to content — measured 435px tall on a 1440×900 viewport, far under its `max-height:min(640px,92vh)` cap, so raising the cap alone would change nothing. The product quick-view `#qv` already carries its own larger override in `feedback-ui.css`; the project modal had no floor.
- Fix: `min-height:min(520px,86vh)` on `.qv-box` — a comfortable minimum for every modal dialog (~+20% over the measured 435px render; vh-guarded on short screens). Mechanism-level: all `.qv` dialogs share the floor, not a `#projModal`-only literal.
- Sibling sweep (same `.qv-box` class): `#qv` product quick-view renders 558px natural — above the floor, unchanged; `#brandModal` ~510-520px content-rich — unchanged.

### Tests
- Playwright @ :8043 — `#projModal .qv-box` 435px → **520px** (min-height computed `520px`, max `640px`); product qv 558px, brandModal ~510px; **0 page errors**. Cache-bust `?v=20261111fb1` on `main.css` across app pages; synced root → `.server/webroot`.

## 2026-11-09 — visitor inbox batch: original logo, Inter font, homeProj layout, aud detail → uslugi anatomy

Four NasKO messages (2026-11-09, all marked attended via `/api/operator/feedback`):

### Fixed — header logo was a drawn SVG+wordmark, not the original brand mark
- `img/logo-infraconcept.png` — the real Infraconcept EOOD logo (`Infraconcept1.png` from infraconcept.bg header, 1036×222 RGBA, dark-on-transparent).
- All 9 app pages (`index/projects/catalog/uslugi/about/blog/news/product` + webroot-only `assets/configurator/index.html`): `a.logo` inner SVG+wordmark replaced by `<img class="logo-img">`; `.logo-img` gets a white chip backing so the dark mark stays visible on dark/custom admin themes. Same swap in the shared footer brand block (`footer.js`, `.foot-logo .logo-img` sized 46px).
- `tools/seo_build.py` `head()` template updated; all **2,779** generated SEO pages (`/p/`, `/cat/`, `/brand/`, `/audience/`, `/series/`…) batch-patched to the same `<img>` logo — one mechanism, both header variants covered.

### Changed — site typography now matches infraconcept.bg (Inter + Sofia Sans)
- Self-hosted **Inter** variable font (wght 100–900) added: `assets/fonts/inter-{cyrillic-ext,cyrillic,greek,latin-ext,latin}.woff2` + matching `@font-face` blocks in `main.css` (same 5-subset pattern as Sofia).
- `--fb` (body/UI) → `Inter`; `--fd` (display/headings) → `Sofia Sans` (was `Sofia Cond`) — the exact pairing used by the production theme stylesheet (Inter ×20, Sofia Sans ×8). Same swap inside `.cfg` scope in `assets/configurator/theme.css`.

### Changed — `#homeProj` «Нови проекти» adopts the infraconcept.bg posts-slider anatomy
- The section header row is gone; the kicker/title/desc/«Всички проекти» block now lives **inside** the card grid as `.home-proj-intro` spanning the **two leftmost card cells** (`grid-column: span 2`), exactly like the reference's left text column beside project cards.
- Grid widened 3→4 columns so intro(2) + 6 project cards fill two clean rows; `#homeProjGrid` moved onto a `display:contents` wrapper so `renderHomeProjects()` needed zero changes. Responsive: span 2 at ≤980px, full-width at ≤580px.

### Changed — `#aud/<slug>` detail view rebuilt on the uslugi.html svc anatomy
- Card grid hub unchanged (operator decision); the detail view now uses the same mechanism as `uslugi.html`: sticky `.svc-side` (scrollspy `.svc-side-t` + `.svc-navcard` pills + `.svc-talk` CTA) beside `.svc-main` of `.svc-sec` sections — intro (paras + mosaic), divisions (svcc cards → catalog presets + counted `svc-go` link), sector cases (svcc cards), CTA.
- Pill clicks scroll in place via a delegated handler that `preventDefault`+`stopPropagation` — required because `bindNav` would treat any `#audv-*` hash as a hub reset; `location.hash` stays `#aud/<slug>` (verified). IntersectionObserver scrollspy mirrors `uslugi.js armSpy()`; observer disconnected on close/re-render.
- Contact CTAs are real `href="#contacts"` anchors → existing `bindNav`/`syncHomeHub` flow closes the hub and scrolls to contacts.

### Cache-bust + tests
- `?v=20261109fb1` on `main.css`/`app.js`/`theme.css` across all app pages (root + webroot + configurator dev page); edited sources synced root → `.server/webroot`.
- Playwright @ :8043 — logo img naturalWidth 1036 on projects/index/generated page; body font `Inter`, h2 `Sofia Sans`, Inter loaded; homeProj intro first-child span-2 left of card 1 same row, 6 cards; aud detail open → 4 pills/4 sections/3 div cards/4 case cards, pill scroll keeps `#aud/uchilishta`, back returns to grid; **0 page errors**. `test_static.mjs` ALL PASS.

## 2026-11-05 — admin.html: live content-management panel (works on the hosted site)

### Added — operator-editable content layer that survives static hosting
- **`data/content.js`** — `window.IC_CONTENT` override store (strings/news/posts/audience/images). Never generated by build tools; the single file the admin writes.
- **`assets/js/content.js`** — boot loader on all 8 app pages (after `data/*.js`, before page scripts): merges `strings[key][lang]` into `IC_I18N.t` (every `ICT()` call site picks overrides up), replaces `IC_NEWS`/`IC_POSTS` when arrays are set, merges `audience[slug]` paras/imgs/url into `IC_DATA.targets`, and rewrites `img`/`video` `src` via a `MutationObserver` + initial scan for any `images[match]→url` entry (suffix path match — works for dynamically rendered grids too). All merges isolated in try/catch; exposes `window.IC_OVR` stats.
- **`admin.html`** — standalone dark panel (`admin.html?key=<operator-token>`): Текстове (295 i18n keys grouped into 16 page-sections, BG+EN editable, other 5 langs behind expander), Новини (13-row CRUD + per-row image upload), Блог (15-row CRUD + upload), Аудитории (6 slugs: paras/imgs/url), Изображения (upload → `img/uploads/` + arbitrary path→path replacement map), Резервно копие (JSON export/import = full content backup; import reloads panel state). Unsaved-changes tracking; degrades gracefully to "local mode" when `/api/admin` is absent.
- **`.server/server.js`** — `/api/admin/ping|save|upload` inside the existing `/api/` handler, gated by the existing `OPERATOR_TOKEN` (`.server/feedback/operator-token.txt`); save writes `webroot/data/content.js` atomically; upload writes `webroot/img/uploads/<ts>-<name>` (ext whitelist, 15MB cap, binary-safe `readRaw`).
- **`tools/deploy/serve_vps.py`** (canonical; `vps-bundle/` is generated) — same three endpoints on the production origin: token auto-generated to `<bundle>/admin-token.txt` (mode 600, outside webroot) or `IC_ADMIN_TOKEN` env; `hmac.compare_digest` auth; atomic `site/data/content.js` write; `site/img/uploads/`.
- Regenerated `vps-bundle/` via `tools/prepare_vps_bundle.py` (9,124 files / 2.27GB) — ships admin.html + content layer + API to production.

### Deploy notes
- Open the panel at `https://<host>/admin.html?key=<token>`; token = `.server/feedback/operator-token.txt` on the tunnel, `<bundle>/admin-token.txt` on the VPS (printed once at first server start — read it from the server host).
- SEO pages (`/p/`, `/series/`, …) are build-time static HTML without JS — content overrides apply to the 8 app pages; SEO pages refresh on next `seo_build`.
- `data/catalog.js` (products/facilities/targets base) stays generated — overrides merge at runtime and survive rebuilds.

### Tests
- Live loop on `serve_vps.py` (port 8899, root=webroot): ping 401 no-key/bad-key → 200 with token; `save` rewrote `content.js`; browser reload showed nav label "КАТАЛОГ-ТЕСТ" (`IC_OVR.strings=2`, 0 page errors); `upload` wrote `img/uploads/…png` → served 200; bad payload `.exe`/non-object rejected 400/415.
- Same three endpoints verified on `.server/server.js` (port 8898): ping/save/upload all 200, file landed in `webroot/img/uploads/`.
- `admin.html` probe: 295 string rows/16 groups, 13 news, 15 posts, 6 audience cards, section nav + dirty tracking, 0 errors; `?key=` → "Сървър: online".
- `e2e_catmenu.py` 72/72 PASS, `test_env.py` 7/7, `test_static.mjs` all PASS (admin.html correctly outside APP_PAGES).
- Test artifacts reverted: `content.js` restored to stub, test uploads deleted, both test servers killed.

## 2026-11-04 — configurator: «Открит парк» and «Стрийт фитнес» cards restored + real 3D-model catalogue

### Fixed — free-placement sports dropped from the picker; their equipment catalogue unreachable
- Reported: the «Парк» card was gone from «За кой спорт е игрището?» (7 cards rendered).
- **Illness (class)**, three stacked mechanisms, all in the working tree:
  1. `open_park` and `street_workout` entries deleted from `IC_SPORTS_OPTIONS.sports` (`assets/configurator/options.js`) — the card grid renders from that array.
  2. The `equipmentAllowed()`/`pitchEquipmentType()` gate (`sports.js`) only passes goal/net items matching a pitch sport — no branch for free-placement spaces, so every catalogue item was rejected even with the card present.
  3. `webroot/img/mdl` symlink → `C:\lab\properitems\models` no longer existed → `manifest.json`/`featured.json` (catalog-id → GLB map + 3D registry) unreachable; the real models live at `C:\lab\3wd\bulk\vinci_glb` (873 Sketchfab GLBs).
- Fix:
  - Both sport entries restored verbatim in `options.js` plus a declared `"placement":"free"` capability flag — the gate reads the sport's own declaration, no card-specific literals.
  - `equipmentAllowed()`: free-placement sports accept catalogue items inside their rule `cats`, restricted to the 3D-model registry (`featured.json`) when it loads; degrades to the cats-scoped catalogue if the registry is unreachable (pre-removal behaviour). Pitch-sport path untouched. Grid re-renders when the registry arrives.
  - `tools/build_mdl_manifest.py` (new) regenerates `manifest.json` + `featured.json` inside the models dir: deterministic name matching (Cyrillic transliteration → exact → longest-substring → tail-code + series-prefix); **623 products** mapped to real GLBs, 0 non-vinci false positives — unmapped = model genuinely absent from the pack.
  - `webroot/img/mdl` re-pointed: junction → `C:\lab\3wd\bulk\vinci_glb` (2 GB, not copied).
- Cache-bust `?v=20261104park1` on `options.js`/`sports.js`/`i18n-sports.js` in `index.html` + `catalog.html` (root and webroot); edited files synced root → `.server/webroot`.

### Tests
- `tools/_probe_park.py` (Playwright @ :8043): **9 sport cards** render incl. `open_park | Открит парк` and `street_workout | Стрийт фитнес`; park → surface → step 4 shows **`623 уреда`** (exactly the manifest set), add → selection chip + `200 /img/mdl/FITNESS%201110__814f68ea.glb` downloaded into the scene; street_workout → **34** modeled sport-cat items; football5 regression → 2 pitch-typed items, gate unchanged; zero page errors.
- `test_static.mjs` all PASS; `node --check` on edited JS.

## 2026-11-04 — gb8: product photos no longer cropped (object-fit class fix)

### Fixed — product imagery rendered through `cover` frames (root cause of "image is cut")
- Reported: `product.html?p=…diabolo-j38450` cut the structure's edges while the source site showed it whole. Measured: source image is 880×830 (≈1.06 ratio) forced into an `aspect-ratio:4/3` (1.33) frame with `object-fit:cover` → ~20% of the photo cropped top+bottom.
- **Illness (class)**: product photographs (`img/p/`) inside `object-fit:cover` frames — every place a whole product must be seen, cover cropped it. Leak sites: `.pd-img` (product hero), `.pd-thumbs` (gallery thumbs), `.pd-rel-i` (related items), `.tc-im` (series/division browse cards, which show product photos via `r.img`). Working siblings proving intent: `.card .ph` (catalogue product grid) and `.qv-media` (quick-view) already used `object-fit:contain`.
- Fix: all four frames → `object-fit:contain` + small inner padding on their existing neutral backgrounds — uniform frames kept, image always whole ("fits the frame" per operator). Editorial/facility photography (`.dcard`, `.au-card`, `.svcc`, `.nw-feat`, `.audv-*`) intentionally keeps `cover` — scene crops are the layout design.
- Cache-bust `?v=20261103gb8` on `main.css` (all 8 pages).

### Tests
- Browser probe on the exact failing URL: computed `object-fit` = `contain` on all `pd-*` frames; screenshots `shots/fix-pd-after.png`/`fix-rel-after.png`/`fix-series.png` (whole products everywhere); series-card pane verified contain-rendered; zero page errors.
- `e2e_catmenu.py` 72/72 PASS, `test_env.py` 7/7, `test_static.mjs` all PASS.

## 2026-11-04 — news.html: dedicated InfraNews feed restored (was consolidated into blog)

### Added — mirrors `infraconcept.bg/news/` anatomy, verified from live screenshots
- **Root cause**: the company-news feed (InfraNews — partnerships/events/new projects) had been merged into the articles blog; no news page or nav tab existed anywhere.
- **New page `news.html`**: two-tone `InfraNews.` display title + kicker + sub; 6 category pills (Всички / Други / Нови обекти / Нови продукти / Партньорства / Събития); text-led feed rows = big light date + 2-line title + small-caps category + circle-arrow; sticky featured image on the right that follows the hovered/focused row (default = latest item) — matching the original's row-list + featured-photo layout; mobile stacks image-first.
- **`data/news.js`** — `window.IC_NEWS`: 13 real entries harvested from infraconcept.bg/news/ (pages 1–3: АПОБ assembly, ONE-DNA, Corkeen, GreenSet, FSB, Каменар, Жени Патева, Тервел, Ченгене скеле, Fulco, Ямбол писта, Княз Борис I, Поморие) with real dates, categories, links, and **downloaded og:images** into `img/news/` (13 files; two Cyrillic-URL images needed percent-encoding).
- **`assets/js/news.js`** — blog.js-pattern page script: local bg/en label dict, pill filter, `dd.mm.yyyy` dates, hover/focus → `.nw-feat` swap, lang switcher, `ICO` tray, `appReady`.
- **Nav**: `Новини` tab added after `Блог` — `buildNav` (index/catalog), static navs on all 7 other pages, `footer.js` company column; `menu_news` i18n key ×7.
- `test_static.mjs` `APP_PAGES` + `news.html` (feedback-widget coverage); `.nw-*` styles in `main.css`; cache-bust `?v=20261103gb7` on `main.css`/`app.js`/`footer.js`/`i18n.js` across all 8 pages.

### Tests
- `tools/e2e_catmenu.py` +7 checks: nav tab, 13 rows, 6 pills, featured image, partners filter → 4 rows, hover swaps featured, footer — **72/72 PASS**; env all PASS; static all PASS (295 keys × 7). Playwright probe + screenshots `shots/news-{0..2}*` vs `shots/news-orig-*`; zero page errors; EN swap verified.

## 2026-11-03 — gb6: `#aud` hub adopts Kompan industry-inspiration anatomy

### Redesigned — verified against live screenshots of `kompan.com/en/int/inspiration/industry-inspiration` + `/park-and-rec`
- **Hub shell unchanged** (operator requirement): `#aud` keeps its isolated-hub design, title, and description. What changes is the card logic and what a card opens.
- **Grid cards → Kompan anatomy**: `.au-card` is now an `<a href="#aud/<slug>">` — rounded photo (4:3), bold title under the photo, `Вижте повече →` accent link, no description paragraph (mirrors Kompan's industry cards: photo + title + See More).
- **New per-audience detail view** `#aud/<slug>` (Kompan `park-and-rec` anatomy, rendered inside the hub — `openAud` quick-view modal retired, `#audModal` markup deleted):
  - `.audv-hero` full-bleed photo (`tg.imgs[0]`) + `← Всички аудитории` back link + sector kicker + giant uppercase title;
  - `.audv-intro` 2-col heading + real `tg.paras`;
  - `.audv-mosaic` photo mosaic from `tg.imgs[1..3]`;
  - `.audv-divs` division photo cards (`SUBS[slug]` × shared division photography) → catalogue preset deep-link `catalog.html#/c?rec=<slug>&cat=<div>` (existing `rec=` preset contract preserved);
  - `.audv-cases` "Проекти в този сектор" — `IC_DATA.facilities` filtered by `IC_PROJECT_TAGS` ∩ `SUBS[slug]` → name + city cards → `projects.html`;
  - `.audv-cta` "Готови ли сте да започнем?" → scrolls to `#contacts`.
- **Routing**: `syncHomeHub` recognises `#aud` and `#aud/<slug>` (hub stays isolated either way; unknown slug → grid); `bindNav` intercept patterns extended for the `/slug` suffix; the non-hub branch calls `closeAudView()` so leaving the hub can't strand an open detail over the landing; language re-apply re-renders the open detail.
- `overlay.js` MODALS list — stale `#audModal` id removed (null-guarded, so no crash, but dead config).
- i18n +9 keys ×7: `see_more`, `aud_back`, `aud_kicker`, `aud_intro_t`, `aud_divs_t`, `aud_cases_k`, `aud_cases_t`, `aud_cta_t`, `aud_cta_b` — 294 keys/lang.
- Cache-bust `?v=20261103gb6` on `main.css`/`app.js`/`overlay.js`/`i18n.js` across all pages.

### Tests — `tools/e2e_catmenu.py`
- +4 checks: card → `#aud/<slug>` detail while hub isolated; hero title + ≥2 division + ≥1 case cards; division card → `catalog.html#/c?rec=` preset link; back → grid restored.
- **e2e 65/65 PASS**, env all PASS, static all PASS (294 i18n keys × 7); Playwright probe: 6 cards, deep link `#aud/obshtini` renders directly, EN swap re-renders detail, 390px mobile stacks — zero page errors; screenshots `shots/aud-{0..4}*` vs `shots/kompan-{ind,park}-*`.

## 2026-11-01 — gb5: uslugi.html rebuilt to Gebal `/what-we-do/` anatomy

### Redesigned — services page mirrors the real reference, verified from live screenshots
- Previous layout was a top anchor strip + linear text checklist. Real `/what-we-do/` anatomy (measured from rendered page, ~10616px): **kicker → giant headline → wide hero image → sticky left column (giant side title + nav card "From Vision to Future-Care" + Let's Talk CTA) beside right-side capability sections (orange pill label + italic lead + 2-col image cards) → certifications → dark partner band with logo cells → bottom CTA**.
- `uslugi.html` `<main>` rewritten: `.sv-hero` (kicker + giant title + wide real photo `nova-detska-ploshtadka-v-kompleks-perla`), `.svc-grid` two-column body — sticky `.svc-side` (live `#svcSideT` title, `.svc-navcard` 6 anchor links, `.svc-talk` CTA → inquiry drawer) + 6 `.svc-sec` sections (`.svc-pill` label, `.svc-lead`, `.svcc` image cards with figcaptions — 24 real `img/fac/` photos), `.cert-strip` (5 EN/cert cards), `.part-band` dark red band (10 real `img/brands/` logos in 3 honest division groups + country captions), CTA.
- `uslugi.js`: scroll-spy — IntersectionObserver swaps `#svcSideT` to the in-view section title and moves `.on` across `.svc-navcard` links; EN dict extended for the whole new structure (`[data-sv]` swap preserved); language switcher, `ICO` tray binding, `.ab-rv` reveals, `appReady` unchanged.
- `main.css`: `.svc-anchors`/`.svc-pts`/`.svc-part` replaced by `.sv-hero`/`.svc-grid`/`.svc-side`/`svc-navcard`/`.svc-sec`/`.svcc`/`.cert-strip`/`.part-band` + responsive breakpoints (side column collapses above navcard on ≤1024px).

### Fixed — partner logos (class: padded/transparent-canvas and filled-design logos broke uniform rendering)
- All 10 `img/brands/*.png` auto-trimmed to their alpha content bbox (automated PIL pass — corkeen 323×90, fulco 354×58, innoflex 354×89 strips were swimming in 354² padding and rendered ~12px tall).
- `.part-cell img` keeps `brightness(0) invert(1)` white-lockup treatment; fill-ratio rule measured on all 10 (bimodal: epoxy 0.85 vs all others ≤0.49) — filled designs get `.part-cell.nat` (natural color, taller box). Only epoxy qualifies; the rule is general for any future filled logo.
- Sibling consumers re-verified after the trim: home `.bh-logo` brand cards (10, natural color — visibly better), product `.pd-brand` 52×52 contain box, `#brandLogo` overlay — no layout regressions.

### Tests / verification
- Playwright probes: scroll-spy title swap + `.on` nav link at s2/s5; 24 `.svcc` cards; 10 `.part-cell` logos in 3 groups; EN swap + BG restore; mobile 390px stacking; **zero page errors**.
- `e2e_catmenu.py` 61/61 PASS, `test_env.py` all PASS, `test_static.mjs` all PASS.
- Screenshots `shots/us-{0..5}*` vs `shots/target-wwd-*`; cache-bust `?v=20261101gb5` on `main.css` (all 7 pages) + `uslugi.js`.

## 2026-11-01 — gb4: bare catalogue becomes the actual Gebal Dubai landing

### Fixed — wrong anatomy extracted from the reference page's raw markup
- The earlier flat-filter table surfaced Gebal's **hidden** `/search-products/` machinery (its `Category/Volume/Brands/File` headings render at `y=0`, invisible) as the catalogue's face. The real Dubai page anatomy, verified against live screenshots: **kicker pill → giant centered headline → big rounded search bar + button → "Popular searches" pills → big photo division cards** — no facet table anywhere.
- **Bare `#/c`** now renders `.chero` (kicker `cat_hero_kick`, headline `cat_hero_title`, `#heroQ` pill search with real "Търси сред 2 579 продукта…" placeholder + `Търси →` button, 4 popular-search `<a>` pills) + `.dcards` (4 photo cards, name + count under, `data-tcat` reuse). `body.cat-bare` hides `.deck-wrap`/`#flatf`/`.flatf-foot`/`.res-head` entirely.
- **Any committed state** (division pill, hero search submit → `IC.setQ`, popular pill deep-link, division card → `cat=`) reveals the same flat-filter block + toolbar + headline as before — Gebal's landing → results split.
- `.ff-opt` options restyled as **rounded pills** (bordered chips, `.on` = orange) — friendlier, matches Gebal's pill visual language.
- Hero search commits via `#heroSearch` submit → `IC.setQ` (same path as toolbar search); `hdrSearch` icon + `/` hotkey now focus `#heroQ` on the bare state instead of the hidden toolbar input.
- New i18n keys ×7: `cat_hero_kick`, `cat_hero_title`, `search_over` (`{n}` count), `search_go` — 285 keys/lang, parity verified.
- Layout gotcha found by probe: hero children must sit in one `grid-column:1/-1` wrapper (`.landing`) or the parent `.grid` grid overlaps them with the cards — same pattern `.tcards` already used.
- Cache-bust `?v=20261101gb4` across all site pages.

### Tests — `tools/e2e_catmenu.py`, `tools/test_env.py`
- Bare-state contract rewritten: `cat-bare` class, hero anatomy, real-count placeholder, 4 pills, 4 `.dcard`, filter machinery hidden; hero search → `q=` hash + grid; popular pill → `purp=` URL; division card → `cat=`; `afClear` → landing.
- **e2e 61/61 PASS**, env 7/7, static all pass; screenshots `shots/hero-{0..5}*` vs `shots/target-dubai-*` (reference).

## 2026-11-01 — Gebal Dubai flat-filter catalogue; chooser overlay + rail retired

### Removed — `assets/js/catmenu.js` (deleted), `#cmenu` CSS, `.filter-side` rail, `#railVeil`, `#deckFiltersBtn`, `body.rail-open` drawer
- **The fullscreen Toros chooser is gone** (user directive: "remove the entire logic"). Header Каталог on all 7 pages now navigates straight to `catalog.html` — no overlay, no interception.
- The Gebal left rail + mobile drawer are gone too — replaced by flat always-visible filters (below).
- **New `assets/js/footer.js`**: the corporate footer markup lived inside catmenu.js and would have died with it — extracted verbatim (4 columns, cert badges, contacts, `#toTop`); foot-cat links are now plain `catalog.html#/c?cat=…` anchors. Loaded on all 7 pages at the old catmenu slot.

### Changed — `catalog.html`, `assets/js/facets.js`, `assets/css/main.css`, `assets/js/app.js`, `assets/js/hover.js`, `data/i18n.js`
- **Catalogue page = Gebal Dubai anatomy** (`gebalgroup.com/playground-equipment-supplier-dubai…`): slim toolbar → **flat filter rows** (bold label + inline plain-text options with counts; single click commits immediately — no accordions, no Apply, no drawer) → full-width grid.
- Option click = `IC.setCat` (scalar, toggle-off) / `IC.toggle` (sets) — instant commit.
- **Contextual option lists**: options with zero count under the current selection are hidden entirely; a facet row with no live options renders nothing (no orphan labels — e.g. Възраст/Зона rows vanish under `cat=park`).
- Series row only renders when the division has real series (`IC.hasSeries`); long lists cap at 14 options behind a `+N Още` DOM-toggle expander.
- **Popular searches** row on the bare state — 4 honest preset deep-links built from real facet combos (`cat=play&purp=multiplay` etc.), Gebal's "Popular searches" pattern.
- Grid: `--cardw:218px` denser cards (~5–6/row desktop); `.tcards` browse cards auto-fill ≥272px; mobile rows stack label-over-options at ≤700px.
- `hover.js` ghost-preview retargeted `.rail-opt input` → `.ff-opt[data-rf][data-rv]`; `app.js` drawer wiring removed; `#diyOpenHero` moved to `.flatf-foot` (composer binding preserved).
- New i18n key `pop_searches` ×7 (281 keys/lang, parity verified). Cache-bust `?v=20261101gb3` on main.css, app.js, hover.js, facets.js, i18n.js, footer.js (new).

### Tests
- `tools/e2e_catmenu.py` rewritten to the flat contract (54 checks): nav → direct navigation + zero `#cmenu`, flatf rows/options/counts/popular-searches, single-click commit, series row appears under play, deep-link `.on` marks, context-dead rows hidden, flooring → products directly.
- `tools/test_env.py`: mobile checks repointed to flatf (was Филтри drawer button).
- `tools/test_static.mjs`: page includes assert `footer.js` (was catmenu.js).

### Verified
- `python tools/e2e_catmenu.py` → **54/54 PASS**, zero page errors.
- `python tools/test_env.py` → **7/7 PASS**; `node tools/test_static.mjs` → all pass (281 keys × 7).
- Browser probe: nav → catalog.html (overlay count 0), bare = 7 rows + 73 opts + pop row + 4 division cards, cat click → 18 series cards, series click → 72 product cards + hash, solo → mats row honestly shows only "Метал 84", deep link `cat=park&mat=concrete` → 2 `.on` + "100 резултата", clear → `#/c` + 4 cards + 0 marks.
- Screenshots: `shots/dubai-0-bare.png`, `dubai-1-series.png`, `dubai-2-filtered.png`, `dubai-3-mobile.png` (390px — rows stack, no drawer needed).

## 2026-10-31 (rev 2) — Toros+Gebal combo flow: browse panes + guarded chooser filters

### Changed — `assets/js/grid.js`, `assets/js/store.js`, `assets/js/facets.js`, `assets/js/catmenu.js`, `data/i18n.js`, `assets/css/main.css`
- **Catalogue browse states now render Toros-style item cards instead of a product wall** (user directive: "combo between torosplay items cards and gebalgroup process"):
  - Bare `#/c` → 4 large division cards (curated facility photography, name, desc line, live product count) — click commits `setCat`.
  - `cat=X` only → series cards grid (photo, purpose kicker, series name, dominant-brand/purpose desc, product count) capped at 18 + "Още серии" expander; click commits the `series` facet and the pane flips to the product grid.
  - Any committed facet (series/purp/age/zone/mat/brand/q/rec) → Gebal product grid — the Gebal rail stays mounted on every state.
  - Series-less divisions (flooring — every product has no series slug) skip the cards pane entirely via new memoized `IC.hasSeries(cat)`; headline hint switches to "Стеснете с филтрите" (`browse_pick_filters`, ×7).
  - `__none` sentinel series ("Разни") addresses the 476 series-less products in both the rail facet list and the series cards (sorted last).
- **Chooser dead-combo illness killed at the mechanism** (was: quick-filter chips offered global top-N values with no scoping — e.g. Бетон×Игра = always 0 results; single-select only):
  - Chips are now multi-select Sets; every chip and division row shows a live availability count against the current draft selection, and impossible combinations render `is-zero` + `disabled` before navigation (measured: concrete → Игра/Спорт/Настилки disable, Парк stays live at 100).
  - Division rows show live product counts under the draft filters; "Всички продукти" serializes multi-value facets to the hash.
- `store.js`: `applyFacet` (rail Приложи commit — whole-facet replace in one emit; `cat` stays scalar and clears cat-scoped series/purp), `hasSeries`, `serHit` sentinel matcher, `zones` facet threading.
- New i18n keys ×7: `series_none`, `more_series`, `browse_pick_cat`, `browse_pick_series`, `browse_pick_filters` (280 keys/lang, parity verified).
- Asset cache-bust `?v=20261031gb2` on main.css, store.js, grid.js, facets.js, catmenu.js, i18n.js.

### Tests
- `tools/e2e_catmenu.py` updated to the combo contract (59 checks): dead-combo disables division row, live counts, multi-select chips, series-cards pane (not product wall), series-card → product grid + hash, rail Apply commit, clear-all → 4 division cards, flooring → straight to products.
- `tools/test_env.py`: bare-state assertion repointed to division cards (`.tcard[data-tcat]`).

### Verified
- `python tools/e2e_catmenu.py` → **59/59 PASS**, zero page errors.
- `python tools/test_env.py` → **7/7 PASS**; `node tools/test_static.mjs` → all pass (280 keys × 7).
- Browser probe: expander 18→69 series cards, rail `__none` option, zone apply flips pane (0 tcards → 72 cards), clear → 4 division cards + `#/c`.
- Screenshots: `shots/combo-0-divisions.png`, `shots/combo-1-series.png`, `shots/combo-2-chooser-guard.png`.

## 2026-10-31 — Gebal-mode catalogue: left filter rail on every state + Gebal about/uslugi anatomy

### Changed — `catalog.html`, `assets/js/facets.js`, `assets/js/store.js`, `assets/js/grid.js`, `assets/js/app.js`, `assets/js/hover.js`, `assets/css/main.css`, `data/i18n.js`
- **Catalogue results page redesigned after `gebalgroup.com/search-products/`** (franchise directive — every division click now lands directly on the results page; the Toros category/series hub flow is retired):
  - Permanent sticky **left rail** (~300px) with 7 accordion filter groups — Раздел, Серия, Предназначение, Възраст, Зона м², Материал, Марка — each expanding to a checkbox list with live counts and an **Приложи** button (checkbox = draft, Apply commits via new `IC.applyFacet`).
  - Gebal-style results headline: `N резултата за „<active filter names>"`; slim toolbar (title + count + search + sort) with active-filter ribbon and Изчисти всички.
  - New **`zones` facet** bucketed from real `sp.z` safety-zone data (`<20 / 20–40 / 40–70 / 70–100 / 100+` m²), wired through generic match/count/hash/clear; series converted to Set-based multi-select like the other facets.
  - Retired ~14 KB of hub machinery from `grid.js` (category/series hub blocks, `hub-mode`, `.hub-card`, `.ser-hero`, `CAT_DESC`, `toros-desc/pt`); all catalogue states (bare / division / series / filtered) now render the one rail+grid layout.
  - Mobile: rail becomes an overlay drawer via the existing Филтри button (`body.rail-open`, `#railVeil`, Esc/apply-to-close).
  - Denser product cards: dims + safety zone + age + fall-height spec rows and Към продукта CTA.
  - Fixed `catalog-body` offset regression: `#hdr` is fixed-position, so `.catalog` regained `padding-top:var(--hdrH)` after the pg-hero removal — the sticky deck no longer overpaints the results headline.
  - `hover.js` ghost-chip preview repointed from dead deck chips to `.rail-opt` targets.
  - New i18n keys ×7 langs (`apply`, `res_for`, `zone` buckets, etc.) — parity verified by `tools/test_static.mjs` (275 keys × 7).

### Changed — `about.html`, `assets/js/about.js` — Gebal `/about-us/` anatomy
- New sections between hero and the existing division/material/approach/cert/vision/CTA blocks: two editorial split blocks (Открий ИнфраКонцепт → "Проектираме откритото" + "Строим да издържи" with real project photos), a **Мисия/Визия** card pair, and a **Сектори** grid of the 6 canonical audiences (labels aligned to `au_*` keys, linking `index.html#aud`). EN dict in `about.js` extended for all new `data-ab` keys.

### Changed — `uslugi.html`, `assets/js/uslugi.js` — Gebal `/what-we-do/` anatomy
- Replaced the image-card grid with Gebal's capabilities layout: hero "Нашите възможности" → sticky anchor nav ("От идея — до дълга грижа:" + 6 section pills) → six numbered capability sections (lead paragraph + 4-item checklist + catalogue deep link where applicable) → certifications grid (ISO 9001/14001/45001 + БДС EN 1176/1177 + EN 16630) → **Доверени производители** grouped by division (Proludic/Vinci/3D Program for play; HBH for sport; Fulco for park; Corkeen/Epoxy/Innoflex/Polfisan/Инфра Концепт for surfacing — grouped by measured product distribution) → CTA + explore cards. EN dict in `uslugi.js` rewritten for the new `data-sv` keys.

### Tests
- `tools/e2e_catmenu.py` rewritten for the rail contract: 52 checks — rail renders 7 groups with options+Apply on every division URL, headline format, series checkbox+Apply hash commit, deep-linked boxes checked, clear-all → 2 579 + `#/c`, product-card → product page, chooser, landing purity, landing sections, about pitch.
- `tools/_shot_gebal.py` added (screenshot/lang probe for about+uslugi).

### Verified
- `python tools/e2e_catmenu.py` → **52/52 PASS**, zero page errors.
- `node tools/test_static.mjs` → all pass (275 i18n keys × 7 langs).
- Screenshots: `shots/gebal-1-results.png` (rail+headline+grid), `shots/gebal-about-{1..3}.png`, `shots/gebal-uslugi-{1..3}.png`, `shots/gebal-mob-{1,2}.png` (drawer).
- EN language swap measured on about + uslugi (hero/mission/sector/service keys swap and BG restores).
- Asset `?v=` bumped → `20261031gb1` on all touched scripts/styles across all 7 pages.

## 2026-10-31 — Услуги headline: "От идея — до игра."

### Changed — `uslugi.html`, `assets/js/uslugi.js`
- Services page section headline changed from `"От идеята — до ключа."` to `"От идея — до игра."` (EN dict: `"From idea — to turnkey."` → `"From idea — to play."`), keeping the `<em>` accent on the second half. `uslugi.js` cache-bust bumped `20261029sv1 → 20261031sv2`; synced to `.server/webroot`.

## 2026-10-31 — Hero video regenerated from our own project photography + split hero layout

### Changed — `img/hero.mp4`, `img/hero-poster.webp`, `index.html`, `assets/js/app.js`, `assets/css/main.css`
- Regenerated `img/hero.mp4` with ffmpeg from our own completed-project photography — the road-safety PIETO® footage (cars, asphalt, pedestrian warnings) is gone. The new 26s 1080p loop cycles 6 wide-angle, children-oriented scenes — Midalidare playground, Proludic park (Lazu), Voya ship playground, Slaveykov playground, 3D rubber figure (green materials), outdoor gym (prostranstvo) — each with a slow Ken Burns pan/zoom (alternating direction) and 0.8s crossfades. Event shots (pista crowd) and tight close-ups removed. ~7.6 MB with `+faststart`; new `hero-poster.webp` extracted from a real frame.
- Split hero composition (`.hero-media` at `left:44%`): text (kicker, title, sub, stats, trust, CTA) sits left-aligned on the solid dark panel — nothing floods over the imagery — with a soft gradient seam blending into the media. Mobile (`<980px`) stacks media on top (46vh) with centered text below.
- `.hero-reel` remains populated behind the video as a guaranteed-visible photo fallback (6 cycling division scenes, same photos as the video) — the hero can never render black if the video stalls or fails to decode.
- Reel pauses automatically when the hero is hidden (hub mode), the tab is hidden, or `prefers-reduced-motion` is on; `syncHomeHub` still pauses the video in hub mode.

## 2026-10-31 — Landing copy fixes: clean hub heads, "Реализирани обекти" kicker, full webroot sync

### Changed — `index.html`, `assets/js/app.js`, `data/i18n.js`, `assets/css/main.css`
- Removed the `"← Към началото"` `.hub-home-back` links and the `"Вие сте…"` `#audKicker` from the `#aud` and `#brands` hub heads — the hub head is now just the translated title + description. Returning to the landing page still works through the header logo (`#top`) and the nav, which remain visible in hub mode.
- `#homeProj` kicker now reads `"Реализирани обекти"` (was `"Инфра Концепт · Проекти"`); title stays `"Нови проекти"` — matching the infraconcept.bg landing order.
- Replaced the Bulgarian-only inline fallbacks with real i18n keys in all 7 languages: `home_cats_t` ("Категории продукти"), `home_proj_k` ("Реализирани обекти"), `home_proj_t` ("Нови проекти"); removed the now-unused `back_home` key.
- Deleted the dead `.hub-home-back` CSS rules; bumped asset versions `20261031tr2 → 20261031tr3` (incl. `brands.js`) on all 7 pages so the deployed site fetches fresh assets.

### Fixed — deployment parity
- `.server/webroot` previously received only the 7 HTML files; `data/i18n.js`, `data/brands.js`, `assets/js/*` and `assets/css/main.css` were stale (old "Сектори" label, missing landing-section renderers). Now synced the full `assets/` + `data/` trees and all HTML entries so the public URL matches source.
- `tools/e2e_catmenu.py`: updated the landing/hub checks to the new contract — clean hub heads, `За Кого`/`Реализирани обекти` copy, header-logo return to landing.


## 2026-10-31 — Toros 2-column descriptors, clean 4-per-row cards, isolated За Кого & Марки hubs, About pitch, corporate footer, infraconcept.bg landing sections

### Added — Full `infraconcept.bg` landing page sections in the new design system (`index.html`, `assets/js/app.js`, `assets/css/main.css`, `data/brands.js`, `data/i18n.js`)
- Restored the complete landing-page flow modeled on `https://infraconcept.bg/` in the new design system:
  1. **Категории продукти (`#homeCats`)**: 4 division cards (`Настилки`, `Парк`, `Игра`, `Спорт`) with live product counts and `infraconcept.bg` descriptions, routing to `catalog.html#/c?cat=…`.
  2. **За Кого (`#aud`)**: „Вие сте…" kicker + 6 audience cards in a balanced 3×2 grid.
  3. **Нови проекти (`#homeProj`)**: 6 featured completed projects from `IC_DATA.facilities` in a 3×2 photo grid (opening the project modal) + `Всички проекти →` link.
  4. **Вече повече от 17 години висок стандарт! (`#homeAbout`)**: ISO 9001:2015, ISO 14001:2015, ISO 45001:2018, and ЦПР — КСБ certification showcase + `За нас →` CTA.
  5. **Производители (`#brands`)**: 10 manufacturer cards with full `infraconcept.bg` descriptions and direct `Виж продуктите →` links.
  6. **InfraNews (`#homeNews`)**: 3 latest news/blog cards from `IC_POSTS` + `Всички новини →` link.
- Navigating to `#aud` (`За Кого`) or `#brands` (`Марки`) still isolates that hub cleanly at the top of the page (`body[data-home-hub]`), hiding `#hero` (and pausing the video) and all other landing sections while displaying the `"← Към началото"` button.

### Changed — Catalogue category & series hubs + product cards (`assets/js/grid.js`, `assets/css/main.css`)
- Root cause: category hubs (`catalog.html#/c?cat=play`) rendered only a one-line caption inside the hero overlay, followed by 68 dense series tiles and a 72-product dump on the same screen; product cards carried floating `.purp-tag` badges and `.mt` brand/dimension rows that crowded the visual hierarchy.
- Added `torosDescriptorHtml()` and `CAT_DESC` (BG/EN) in `assets/js/grid.js`: both Category Hubs and Series Hubs now render a full-width top photo banner followed by a Toros Play 2-column descriptor block (`.toros-desc` — breadcrumb, centered title + narrative lead on the left, 3 horizontal-rule feature blocks `.toros-pt` on the right).
- Category hubs (`isCatHub`) now enforce a strict series-first flow: they display the 2-column category descriptor + 4-per-row series collection cards without dumping raw product cards underneath. Categories with `<2` series (`flooring`) still render the 2-column category descriptor and proceed directly to their product cards.
- Rebuilt `.card` and `.hub-card` to the clean Toros 4-per-row card anatomy (`minmax(var(--cardw,300px),1fr)`, `gap: 1.6rem`, `border-radius: 26px`, soft elevation shadow, padded white image frame): removed `.purp-tag` and `.mt` clutter, added `ICONS.users` for user capacity alongside age and safety zone (`m²`), and styled the solid orange pill CTA.

### Changed — Isolated `За Кого` (`#aud`) and `Марки` (`#brands`) hubs (`index.html`, `assets/js/app.js`, `assets/js/overlay.js`, `data/i18n.js`)
- Root cause: `#aud` and `#brands` lived as inline sections stacked below `#hero` on `index.html`, so opening `index.html#aud` or `index.html#brands` kept the landing-page hero video mounted above, offered no way back to the main page, and scoped `#brands` as a mid-page grid triggering `#brandModal`.
- Renamed `menu_aud` from `"Сектори"` to `"За Кого"` across all 7 languages in `data/i18n.js` and all static nav headers.
- Added `syncHomeHub()` in `assets/js/app.js`: on default landing view (`index.html`), `#aud` and `#brands` are hidden (`hidden`); navigating to `#aud` or `#brands` hides `#hero` (and pauses `.hero-video`) and `#contacts`, scrolls to `0`, and renders the active hub as a standalone view with a `"← Към началото"` (`#audBack` / `#brandsBack`) button returning to `#top`.
- Rebuilt `renderBrands()` into 10 rich `.brand-hub-card` cards (logo, country/year pill, full description, product count / division specialty, and direct `"Виж продуктите →"` CTA to `catalog.html#/c?brand=…`) and removed the `#brandsGrid` → `brandModal` listener in `assets/js/overlay.js`.

### Changed — `about.html` headline pitch (`about.html`, `assets/js/about.js`, `index.html`, `assets/js/app.js`)
- Replaced `"Инженерство на открито. В диалог с природата."` with `"Пространства за игра, спорт и отдих. Създадени да останат."` (EN: `"Spaces for play, sport and leisure. Built to last."`) and updated the landing hero kicker to match.

### Changed — Shared 4-column corporate footer (`assets/js/catmenu.js`, `assets/css/main.css`)
- Root cause: `<footer class="foot">` / `<footer class="pg-foot">` contained only a single demo note string with `margin-bottom: 34vh`, leaving a blank white void at the bottom of the viewport.
- Added `renderFooter()` in `assets/js/catmenu.js` (loaded on all 7 app pages, language-reactive via `IC.on("lang")`): upgrades the footer into a 4-column corporate layout (brand + pitch + ISO/EN badges, Каталог links, Навигация links, Контакти + offices + social links) plus a copyright bar with `#footNote` and `#toTop`, and removed the `34vh` bottom margin.

### Verification
- `.server/bin/node.exe tools/test_static.mjs`: 264 keys × 7 langs, 2,579 products, 51 facilities, all 7 app pages verified — `ALL STATIC CHECKS PASS`.
- `C:\Python312\python.exe tools/e2e_catmenu.py`: 50/50 E2E checks pass (`ALL E2E CHECKS PASS`), zero page errors.
- `C:\Python312\python.exe tools/test_env.py`: 7/7 checks pass (`ALL ENV CHECKS PASS`).

## 2026-10-29 — Toros browse architecture: hubs become real destination pages, facet wall opt-in

### Fixed — hub states no longer render as a filter wall with a block stapled on top
- Root cause: `catalog.html` had a single layout (pg-hero chips + full sticky facet
  deck + generic grid). `hub-mode` only suppressed a subset of facet rows via fragile
  conditional CSS, so the chip wall leaked into every browse state — and any filter
  combo (e.g. `cat=sport&mat=plastic`) fell back to the raw filter page.
- `assets/js/grid.js`: `hub-mode` now covers all clean browse states (bare `#/c`,
  division, series). Division hub = photo hero (curated per-division imagery, back
  link, title, tagline, count) → "СЕРИЯ" children cards → products tail. Series hub
  = split hero (title + count + representative product image) → product cards.
  Hub transitions scroll to top so each step lands on its hero.
- `assets/css/main.css`: `body.hub-mode` removes the entire filter chrome —
  `#deckWrap`, `.cat-hero`, side filter panel — the hub owns the page. Added
  `.hub-hero*` / `.hub-block` / `.ser-hero*` styles. `.cmenu` rebuilt as a
  fullscreen Toros overlay: `position:absolute; inset:0` panel with
  `rail | division list + filters | photo` grid; `.cmenu-rail` orange column
  (logo, live counts, „Всички продукти", phone); `.cmenu-photo` swaps on
  division-row hover. Mobile collapses to rail + list.
- `assets/js/catmenu.js`: chooser rewritten to the rail/list/photo structure;
  same hooks (`data-cmcat`, `data-cmrow`, `data-cmall`, `data-cmclose`),
  same deep-link URL contract (`catalog.html#/c?cat=…&age=…&mat=…&brand=…`).
- `assets/js/app.js`: catalogue deck baseline is `deck-compact` — the page shows
  the slim toolbar (КАТАЛОГ · count · Филтри · search · sort) + active-filter
  ribbon; the chip wall only expands via the „Филтри" button (`deck-open`) and
  re-collapses on scroll as before. Filtered/search views therefore show
  toolbar + grid (or clean empty state with suggestions) instead of a chip wall.

### Fixed — mobile: the whole header nav (incl. Каталог) was unreachable ≤1100px
- Root cause: `.burger` existed in index/catalog markup but had `display:none`
  forever and zero JS — a started-but-never-finished feature; `.hdr-nav` hides
  ≤1100px, so phones/tablets had no navigation at all and the Toros flow could
  not start. The 7-lang switcher also overflowed the header (~39px at 390px),
  which pushed any burger off-viewport.
- `assets/js/app.js` (`bindNav`): burger toggles `body.nav-open`; closes on nav
  pick, outside tap, Esc. `bindLang`: ≤1100px the switcher shows the active lang
  pill; tapping opens the designed `.more-menu` dropdown (dead CSS since the
  beginning), a pick switches + closes, outside tap closes.
- `main.css` ≤1100px: `.burger{display:flex}`, `body.nav-open .hdr-nav` becomes a
  fixed dropdown panel under the header, burger morphs to ×; `.lang-sw` collapses
  to `.on` only, `.more-menu` gets bg/z-index. ≤440px: wordmark collapses to the
  mark and the admin gear yields so the burger stays in-viewport.
- Scope: only index.html + catalog.html carry `#burger` markup — the flow's two
  entry pages. about/blog/projects/uslugi/product have no burger element and
  remain nav-less ≤1100px (pre-existing gap, flagged to owner).

### Fixed — `tools/test_env.py` repointed at the real grid page
- It drove `index.html` expecting `#grid .card`/`#deckCats` — stale since the
  landing/catalogue split (landing carries no grid by design). Now drives
  `catalog.html` (file:// + mobile + reduced-motion), asserts the new deck
  contract (toolbar visible, chip wall collapsed), and keeps the touch
  long-press → auto-filter check. All 7 checks pass.
- `tools/test_browser.py`, `tools/test_responsive.py`: same staleness class
  (old index grid; responsive additionally hardcodes a foreign BASE dir) —
  left untouched, flagged for a dedicated repoint pass.

### Verification
- `tools/e2e_catmenu.py`: 36 checks — fullscreen menu geometry + rail + photo,
  deck `display:none` in both hub states, hero images rendered, collapsed facet
  wall on filtered views, Филтри expansion on demand, close-button (backdrop is
  unreachable at fullscreen by design). All pass, zero page errors.
- `node tools/test_static.mjs`: all static checks pass (images, i18n 260×7, widgets).
- `tools/_probe_hub.py` repro of the two reported URLs: `cat=park` → hub hero +
  14 series children, zero visible facet rows; `cat=sport&mat=plastic` → toolbar +
  ribbon + clean empty state, 0 chip rows.
- Screenshots: `shots/flow-1..6*.png` incl. the reported filtered URL.
- Cache-bust `?v=20261029tr1` on `main.css`/`catmenu.js` (all 7 pages),
  `app.js` (index+catalog), `grid.js` (catalog). `.server/webroot` synced.

## 2026-10-29 — Landing ⟂ catalogue: catalogue entry becomes a Toros-style menu window

### Changed — landing page carries no catalogue UI anymore
- `index.html`: removed the Каталог teaser section (4 division cards + „Всички продукти"),
  the hero „Към каталога" button, the product-hover hint link, and repointed the hero
  scroll cue to `#aud`; static `<title>` dropped the „Каталог:" prefix (runtime title
  already uses `promise` on the landing). DIY, audiences, brands, contacts untouched.
  Audience/brand modals keep their deep links INTO the catalogue — they navigate away
  from the landing, no products are ever displayed on it (flagged to owner, reversible).
- `app.js`: dropped the two orphaned `set()` calls for the removed elements.

### Added — `assets/js/catmenu.js`: chooser window on the header „Каталог" item
- Toros menu model: the menu point no longer navigates; it opens a fullscreen
  chooser window — 4 division cards (curated images, live per-division product
  counts, `cat_*/catd_*` copy) plus optional quick-filter rows:
  **възраст** (4 buckets), **материал** (top 6 by frequency), **марка** (all brands).
  One value per row, toggle chips reusing `.chip[aria-pressed]`.
- Selecting a card deep-links to `catalog.html#/c?cat=…&age=…&mat=…&brand=…` → the
  existing parent hub (`hub-mode`) → series children → product page flow is the
  destination and is unchanged. „Всички продукти" links the same with no `cat`.
- On `catalog.html` itself the choice is applied via `location.hash` (store's
  hashchange re-filters live, no reload). Closes with ×, backdrop, Esc.
- No new i18n keys — reuses existing `hub_choose/f_age/f_mat/f_brand/age_*/mat_*/
  all_products` in all 7 languages; BG fallback inline for defensive contexts.
- Loaded on all 7 app pages (projects/about/uslugi/blog additionally gained
  `data/brands.js`, which only defines `window.IC_BRANDS`). `main.css`: `.cmenu-*`
  block (z 93, above `.qv`, backdrop blur, auto-fit card grid).
- The bare `catalog.html` chooser stays as the shareable/no-JS-history fallback —
  same content, not a dead end.

### Measured (node tools/test_static.mjs + new tools/e2e_catmenu.py, 25 checks)
- Landing: 0 catalogue sections/links, DIY-only hero, nav keeps Каталог.
- Window: opens from nav on every page, 4 cards with counts, filter rows 4/6/10
  chips, Esc/backdrop close; age a3 + brand → `#/c?age=a3&brand=proludic` (72 hits);
  Игра → `#/c?cat=play` hub with 68 series kids → solo → 72 products → product page;
  flooring straight to 21 products; 0 page errors.

## 2026-10-29 — Catalogue: series-first browsing (Toros-style migration)

### Added — three-level browse flow (chooser → parent hub → series hub → product)
- Toros navigates menu → collection hub → products → product page; the catalogue
  dumped straight into a flat grid. `grid.js` now renders full-width hub blocks
  inside the catalogue grid, keyed off existing state (no new state fields):
  - **bare** (no filters): chooser — 4 division cards (image, name, count,
    tagline) + all products below.
  - **cat-only** with ≥2 series: parent hub — back link, cat title + tagline +
    count, all series of that cat as large children cards, products below.
  - **series selected**: slim hero (back-to-cat link, `sname` title, count) +
    the series' products.
  - cats with <2 series (e.g. flooring) skip the hub and go straight to
    products — no dead ends.
- Series children counts/images derive live from `matches()`/`countFor` — the
  same machinery as the facet deck; the deck's own series strip hides while the
  hub shows children (`body.cat-hub`) to avoid duplication.
- Hub clicks route through the grid listener (`data-hubcat` → `setCat`,
  `data-series` → `setSeries`, back links → `clearFacet`/`clearAll`); all
  existing filters, deep links, undo and ribbon behaviour unchanged.
- `i18n.js`: `hub_choose`, `all_products` in all 7 languages; `main.css`:
  `.hub-block/.hub-kids/.hub-card/.hub-head` styles.
- First hub pass left the full facet chip wall rendered above the chooser —
  the landing was still the old filter page with cards appended. `body.hub-mode`
  (landing + parent hub) now hides `#deckCats/#deckPurps/#deckSeries/#deckGroup2`
  by default; the existing Филтри toggle (`.deck-open`) still reveals every row
  on demand, and `deck-side` panel users are unaffected. Class cleared whenever
  the view leaves a hub (facets, search, series, boards → filters return).
- Measured E2E: landing 4 chooser cards, all facet rows `display:none`,
  Филтри toggle reveals group (flex) → play hub 68 series kids, rows hidden →
  robinia hero + 80 products → product page → back to cat hub → back to landing;
  flooring straight to 21 products; search on landing jumps straight to filtered
  grid (83); 0 JS errors.

### Changed — product card rebuilt to Toros anatomy
- The first pass added the series deck but kept the old compact card — the page
  still read as a dense parts grid. Card markup/CSS now mirrors the Toros
  listing anatomy: large image → descriptive name → product code →
  icon spec row → CTA.
- `grid.js`: `specRow()` renders real data — age range (person icon),
  safety zone m² (area icon), fall height (arrow icon); `code` line shown when
  present; orange `to_product` CTA pill (click → `product.html`, same as card
  body). Hover acts (quick/similar/add-to-tray) retained on the image.
- `main.css`: card is now a flex column (image + body), bigger title, `.code`,
  `.specs`, `.cta` styles; `contain-intrinsic-size` updated 290→420px.
- `admin.js`: default `--cardw` 255→300px (≈4 cards/row like Toros), slider
  range raised to 360px.
- `i18n.js`: `to_product`, `spec_yrs` in all 7 languages.
- Measured: card 340px, 4/row, specs e.g. "14+ г. · 31,2 m2 · 80 cm";
  CTA → product page; tray/sim/eye acts still function; 0 JS errors.

### Added — series collection deck on the catalogue
- Root cause of "catalogue still bad": the catalogue presented a flat 2,579-product
  grid; the Toros model browses *collections* first. Product data already carried
  `series`/`sname` (2,103 products across ~90 series) — the filter machinery had
  no series dimension at all.
- `store.js`: new single-select `state.series` facet — `matches()`/`countFor()`
  aware, deep-linked via `#/c?series=…`, cleared on cat change and by ribbon/undo/
  clear-all like any other facet.
- `facets.js` + `catalog.html`: `#deckSeries` row renders image collection cards
  (series thumbnail, `sname`, product count) derived live from the current filter
  set — sorted by size, top 14 shown; hidden when fewer than 2 series exist in the
  result (e.g. flooring) so no dead UI.
- `i18n.js`: `f_series` in all 7 languages. `main.css`: `.ser-strip`/`.ser-card`
  horizontal card strip.
- Products without a series (476) are unaffected — they stay in the unfiltered
  pool and remain reachable via all existing facets.
- Measured: default 2,579 → click "Solo" 84; `cat=play&series=robinia` 80;
  cat deselect clears series → 2,579; `cat=flooring` 21 products, deck hidden;
  ribbon × clears series → pool restored. 0 JS errors.

## 2026-10-29 — Visitor feedback round (NasKO, Oct 17–23 inbox)

### Fixed — telemetry widget missing on app pages
- `projects.html`, `product.html`, `about.html` did not load `assets/js/feedback.js` /
  `assets/css/feedback-ui.css` — the visitor feedback button silently shipped absent on
  three of five pages. Root cause: per-page manual includes, no gate.
- Added both assets to all app pages and a `test_static.mjs` gate that checks every app
  page (`APP_PAGES`) for both includes — new pages now fail the suite if they omit the widget.

### Changed — product-card hover
- Removed the second-image overlay mechanism: `grid.js` no longer emits
  `<img class="alt">` / lazy-loads it on `pointerover`, and `main.css` no longer
  cross-fades it over the main image. Hover now only lifts + brightens
  (existing `.card:hover` transform + `brightness(1.05)`).

### Removed — "Как работи" home section
- Section + its hero CTA removed from `index.html`; `.how-grid`/`.how-card` CSS removed.
- `app.js` i18n guard split so "За кого" / "Производители" / "Контакти" titles no longer
  depend on the deleted `#howT`.

### Added — УСЛУГИ page + nav
- New `uslugi.html` + `assets/js/uslugi.js` (about-page pattern: canonical BG markup,
  EN dict swap via `data-sv`). Six service cards modeled on
  `infraconcept.bg/uslugi/` — whole card clickable, text+arrow overlaid on the image,
  linking to catalog categories / projects / contacts.
- `Услуги` + `Блог` nav items on all six app pages (dynamic `buildNav` + static navs);
  Блог links to `https://infraconcept.bg/blog/` in a new tab.
- `uslugi.html` added to `tools/runner.ps1` webroot sync + `test_static.mjs` APP_PAGES.

### Changed — contacts section
- `renderContacts` rewritten to the `infraconcept.bg/kontakti/` structure: Burgas HQ
  card (address + Administration / Marketing / South-Bulgaria-manager departments with
  real phones+emails), Varna office card (North-Bulgaria manager Georgi Petrov), a
  mailto contact-form card, and a "Follow us" card with the real social links.
- `.office-map-card` (map + directions) retained; five cards total in the grid.

### i18n
- New keys: `menu_services`, `menu_blog`, `dept_admin`, `dept_marketing`, `office_vn`,
  `office_bg_addr`, `office_varna_addr`, `person_south`, `person_north`, `follow_us`,
  `form_title` — all 7 languages.
- Backfilled 9 previously missing keys for ro/el/sr/mk/sq (`cat_hero_d`, `prod_page`,
  `back_catalog`, `in_cat`, `age_years`, `catd_*`) — the suite now reports parity
  (255 keys × 7 langs, ALL STATIC CHECKS PASS).

### Verified
- Home category card → `catalog.html#/c?cat=play` lands with the cat filter active
  (`.cat-tile.on`, 72 cards) — existing mechanism, confirmed end-to-end, no change needed.
- Feedback widget mounts on all 6 pages; POST → inbox → attendance verified live.
- 20 inbox records marked attended.

### Open items escalated to operator
Hero video/photos, white background, projects visualization style, about-page visual
direction, sector tabs, button color (RAL 5015), mouse-filter UX confusion reports
(incl. one possible "filter stops working" bug), sports-only configurator scope.

## 2026-10-29 — Operator-approved design batch

### Changed — white default theme
- Light `:root` palette retuned from warm-cream to white: `--bg` #f2efe7 → #ffffff,
  `--bg2`/`--panel2`/`--panel3`/`--paper2` neutralized, `--glass` header backdrop now
  rgba(255,255,255,.85). Dark preset untouched. Verified: body renders rgb(255,255,255).

### Added — video hero (home)
- `img/hero.mp4` (24 s, 720p, 1.5 MB, transcoded from `crawl/drive/PIETO VIDEO FULL_BG V3.mov`)
  + `img/hero-poster.webp`; `<video>` layer + scrim under `.hero` content with
  `has-video` text recolors. Measured: autoplaying, readyState 4, no JS errors.
- ⚠ Content question for operator: the clip is road-safety footage (PIETO child
  marker), not playground material — swap `img/hero.mp4` when brand footage is available.

### Changed — projects page amplified to torosplay-style gallery
- `.pg-grid` rows 150–225px → 210–340px (feature tiles ~688px), larger captions.
  The masonry overlay layout already existed; this brings it to reference scale.

### Added — sector subdivisions ("Сектори")
- Audience sector modal now shows subdivision chips per sector
  (`SUBS` map in app.js → category presets); e.g. Общини → Игра/Спорт/Парк/Настилки.
  Each chip applies the sector preset narrowed to that division (reuses `applyPreset`).
- `menu_aud` renamed to "Сектори" (7 langs) — the nav tab + section title now read
  as the visitor's "таб сектори".

### Still open
About-page visual direction (gebalgroup model), RAL 5015 button color, mouse-filter
"stops working" bug report (e41cba83 — needs dedicated debugging pass), sports-only
configurator scope, drawing-visualisation request, live-filter UX confusion.

## 2026-10-29 — Local blog + catalogue density

### Added — local InfraБлог (blog.html)
- `data/posts.js` mirrors all 15 posts from `infraconcept.bg` WP REST (`IC_POSTS`):
  real titles, dates, excerpts, categories, downloaded thumbnails (`img/blog/`).
- `blog.html` + `assets/js/blog.js`: category chips (Всички/Настилки/Игра/Спорт/
  Производители) + card grid; cards open the live articles in a new tab.
- Nav Блог now points to local `blog.html` on all 7 app pages (no external link left).
- `blog.html` added to runner.ps1 sync + test_static APP_PAGES (widget gate now 7 pages).

### Fixed — dead density knob + torosplay-style card size
- `admin.js` wrote `--cardw` but no CSS consumed it (density slider was dead).
  `.grid`/`.board-sugg` now use `minmax(var(--cardw,255px),1fr)` — the slider is live,
  default card width 215 → 255px (torosplay-style larger cards).
- Measured: blog = 15 cards/15 imgs, igra chip → 1 card, nav blog href `blog.html`,
  card width 261px rendered, no JS errors.
