/* header.js — Unified infraconcept.bg header IA (Item 10) + clickable "ЗА КОГО" 6-pictogram popover (Item 5).
   Rollback off-switch: set <html data-hdr-v2="0"> before mount() to preserve legacy header DOM & CSS. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* Flooring menu entries: [bg, en, purps[], landing page used when the catalogue has 0 SKUs for purps].
     resolveFloor() links to the filtered catalogue only when data/menu.js counts >= 1 SKU; otherwise it
     falls back to the landing page, or drops the entry when there is none. A menu entry can therefore
     never open an empty "0 резултата" screen, and it switches to the catalogue by itself once SKUs exist. */
  const FLOORING_APPS = [
    ["Настилки за детски площадки", "Playground surfacing", ["poured"], null],
    ["Настилки за спортни терени", "Sports court surfacing", ["turf"], null],
    ["Индустриални настилки", "Industrial flooring", ["epoxy"], null],
    ["Декоративни настилки", "Decorative surfacing", ["pu"], null],
  ];

  const FLOORING_TYPES = [
    ["Каучукови плочи", "Rubber tiles", ["tiles", "ck_floors"], null],
    ["Коркова настилка", "Cork surfacing", ["cork"], "brand.html?b=corkeen"],
    ["Изкуствена трева", "Artificial turf", ["turf"], null],
    ["Разливни настилки", "Poured EPDM surfacing", ["poured"], null],
    ["Акрилни настилки", "Acrylic sports courts", ["acrylic"], "brand.html?b=greenset"],
    ["Епоксидни настилки", "Epoxy flooring", ["epoxy"], null],
    ["Полиуретанови настилки", "Polyurethane flooring", ["pu"], null],
  ];

  /* Brand links per category. A brand with SKUs in that category opens the filtered catalogue;
     a brand without SKUs there opens its landing page (brand.html?b=) — see brandHref(). */
  const PRODUCT_CATS = [
    ["play", "Детски площадки", "Playgrounds", ["proludic", "vinci", "3dprogram", "polfisan"]],
    ["sport", "Спортно оборудване", "Sports Equipment", ["hbh", "proludic", "vinci"]],
    ["flooring", "Настилки", "Flooring", ["conradi-kaiser", "innoflex", "corkeen", "rosehill", "greenset", "onedna", "infra"]],
    ["park", "Градски дизайн", "Urban Design", ["fulco", "proludic", "vinci"]],
    ["pieto", "Пието", "PIETO®", ["pieto"]],
  ];

  /* Сайт.docx items 12, 13, 14, 20. Client order (2026-12-13): "Всички услуги" and "Във вашия регион"
     are removed from this dropdown; uslugi.html and uslugi-regioni.html stay online (no 404s). */
  const SERVICE_LINKS = [
    ["uslugi-personalizirani.html", "Персонализирана площадка: дизайн и монтаж", "Bespoke playground: design & installation"],
    ["uslugi-montazh.html", "Инсталиране на детски площадки: монтаж от наши екипи", "Playground installation by our own crews"],
    ["uslugi-nastilki-narachnik.html", "Омекотяващ под за детски площадки: как да го изберете", "Playground safety flooring: how to choose"],
    ["uslugi-poseshtaemost-gdpr.html", "Измерване на посещаемостта в спортно съоръжение (SportKapt / GDPR)", "Measuring sports-facility attendance (SportKapt / GDPR)"],
  ];

  /* Brands with a dedicated standalone hub site: read from data/brands.js `hubUrl` (single source —
     adding hubUrl to a brand adds its hub link here, on the brand page and in the CTA row). */
  const brandHub = slug => {
    const b = (window.IC_BRANDS || {})[slug];
    return b && b.hubUrl ? b.hubUrl : "";
  };

  const menuData = () => window.IC_MENU || null;
  /* SKU count for purps in a category, or null when data/menu.js is not loaded on this page. */
  function purpCount(cat, purps) {
    const M = menuData();
    const c = M && M.cats && M.cats[cat];
    if (!c || !Array.isArray(c.purps)) return null;
    return c.purps.filter(p => purps.includes(p.id)).reduce((a, p) => a + p.n, 0);
  }
  function brandCatCount(cat, slug) {
    const M = menuData();
    const c = M && M.cats && M.cats[cat];
    return c && c.brands ? (c.brands[slug] || 0) : null;
  }
  function brandHref(prefix, cat, slug) {
    return brandCatCount(cat, slug) > 0
      ? `${prefix}catalog.html#/c?cat=${cat}&brand=${encodeURIComponent(slug)}`
      : `${prefix}brand.html?b=${encodeURIComponent(slug)}`;
  }
  function resolveFloor(prefix, entry) {
    const [, , purps, landing] = entry;
    const n = purpCount("flooring", purps);
    const catalogHref = `${prefix}catalog.html#/c?cat=flooring&purp=${purps.join(".")}`;
    if (n > 0) return { href: catalogHref, n };
    if (landing) return { href: prefix + landing, n: null };
    if (n === null) return { href: catalogHref, n: null }; // counts unavailable on this page: keep the catalogue link
    return null;
  }

  const ABOUT_LINKS = [
    ["about.html", "За Инфра Концепт", "About Infraconcept"],
    ["filosofiya.html", "Нашата философия (Активен дизайн)", "Our Philosophy (Active Design)"],
    ["matinale.html", "La Matinale (Общински преглед)", "La Matinale (Municipal Briefing)"],
    ["karieri.html", "Кариери", "Careers"],
    ["obshi-usloviya.html", "Общи условия за продажба", "General Terms of Sale"],
  ];

  const NAV_LABELS = {
    bg: { hub: "Хъб", products: "Продукти", flooring: "Настилки", aud: "За кого", services: "Услуги", projects: "Обекти", brands: "Производители", catalogs: "Каталози", about: "За нас", contacts: "Контакти", appCol: "Приложение", typeCol: "Видове настилки", audTitle: "Изберете своята сфера", allCatalog: "Всички продукти →", sku: "бр.", allFlooring: "Всички настилки →", allBrands: "Всички производители →" },
    en: { hub: "Hub", products: "Products", flooring: "Flooring", aud: "Who for", services: "Services", projects: "Projects", brands: "Manufacturers", catalogs: "Catalogs", about: "About", contacts: "Contacts", appCol: "Application", typeCol: "Surfacing types", audTitle: "Choose your sector", allCatalog: "All products →", sku: "SKUs", allFlooring: "All flooring →", allBrands: "All manufacturers →" },
    ro: { hub: "Hub", products: "Produse", flooring: "Pardoseli", aud: "Pentru cine", services: "Servicii", projects: "Proiecte", brands: "Producători", catalogs: "Cataloage", about: "Despre", contacts: "Contact", appCol: "Aplicație", typeCol: "Tipuri de pardoseli", audTitle: "Alegeți sectorul", allCatalog: "Toate produsele →", sku: "produse", allFlooring: "Toate pardoselile →", allBrands: "Toți producătorii →" },
    el: { hub: "Hub", products: "Προϊόντα", flooring: "Δάπεδα", aud: "Για ποιον", services: "Υπηρεσίες", projects: "Έργα", brands: "Κατασκευαστές", catalogs: "Κατάλογοι", about: "Η εταιρεία", contacts: "Επικοινωνία", appCol: "Εφαρμογή", typeCol: "Τύποι δαπέδων", audTitle: "Επιλέξτε τομέα", allCatalog: "Όλα τα προϊόντα →", sku: "προϊόντα", allFlooring: "Όλα τα δάπεδα →", allBrands: "Όλοι οι κατασκευαστές →" },
    sr: { hub: "Hab", products: "Proizvodi", flooring: "Podovi", aud: "Za koga", services: "Usluge", projects: "Projekti", brands: "Proizvođači", catalogs: "Katalozi", about: "O nama", contacts: "Kontakt", appCol: "Primena", typeCol: "Vrste podova", audTitle: "Izaberite sektor", allCatalog: "Svi proizvodi →", sku: "proizvoda", allFlooring: "Svi podovi →", allBrands: "Svi proizvođači →" },
    mk: { hub: "Хаб", products: "Производи", flooring: "Подови", aud: "За кого", services: "Услуги", projects: "Проекти", brands: "Производители", catalogs: "Каталози", about: "За нас", contacts: "Контакт", appCol: "Примена", typeCol: "Видови подови", audTitle: "Изберете сектор", allCatalog: "Сите производи →", sku: "производи", allFlooring: "Сите подови →", allBrands: "Сите производители →" },
    sq: { hub: "Hub", products: "Produkte", flooring: "Dysheme", aud: "Për kë", services: "Shërbime", projects: "Projekte", brands: "Prodhuesit", catalogs: "Katalogë", about: "Rreth nesh", contacts: "Kontakt", appCol: "Aplikimi", typeCol: "Llojet e dyshemeve", audTitle: "Zgjidhni sektorin", allCatalog: "Të gjitha produktet →", sku: "produkte", allFlooring: "Të gjitha dyshemetë →", allBrands: "Të gjithë prodhuesit →" },
  };

  function getLang() {
    const icLang = window.IC && window.IC.state && window.IC.state.lang;
    const docLang = document.documentElement && document.documentElement.lang;
    const l = icLang || docLang || "bg";
    return NAV_LABELS[l] ? l : "bg";
  }

  function isEnabled() {
    const ds = document.documentElement && document.documentElement.dataset;
    return !(ds && ds.hdrV2 === "0");
  }

  function rootPrefix(hdr) {
    if (hdr && hdr.dataset && typeof hdr.dataset.prefix === "string") return hdr.dataset.prefix;
    if (hdr && hdr.dataset && hdr.dataset.shell === "static") return "/";
    const p = (window.location && window.location.pathname) || "";
    if (/^\/(rosehill|sanisphere)\//.test(p)) return "../";
    return /^\/(p|brand|series|cat|audience|project)\//.test(p) ? "/" : "";
  }

  function renderProductsDropdown(prefix, L, tr) {
    const brands = window.IC_BRANDS || {};
    const menuCats = (window.IC_MENU && window.IC_MENU.cats) || {};
    const cols = PRODUCT_CATS.map(([cat, bg, en, bSlugs]) => {
      const catInfo = menuCats[cat];
      const lbl = (catInfo && catInfo.label && (catInfo.label[L] || catInfo.label.bg)) || (L === "bg" ? bg : en);
      const cnt = catInfo ? `<small>${catInfo.n}</small>` : "";
      const bLinks = bSlugs.filter(slug => !brands[slug] || brands[slug].enabled !== false).map(slug => {
        const bn = (brands[slug] && brands[slug].name) || slug;
        return `<li><a href="${brandHref(prefix, cat, slug)}">${esc(bn)}</a></li>`;
      }).join("");
      return `<div class="hdr-dd-col"><a class="hdr-dd-head" href="${prefix}catalog.html#/c?cat=${cat}"><span>${esc(lbl)}</span>${cnt}</a><ul>${bLinks}</ul></div>`;
    }).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--products" id="ddProducts" role="region" aria-label="${esc(tr.products)}" hidden>
      <div class="hdr-dd-grid">${cols}</div>
      <div class="hdr-dd-foot"><a href="${prefix}catalog.html">${esc(tr.allCatalog)}</a></div>
    </div>`;
  }

  function floorItems(prefix, L, entries) {
    return entries.map(entry => {
      const r = resolveFloor(prefix, entry);
      if (!r) return "";
      const n = r.n ? `<small>${r.n}</small>` : "";
      return `<li><a href="${r.href}"><span>${esc(L === "bg" ? entry[0] : entry[1])}</span>${n}</a></li>`;
    }).join("");
  }

  /* Conradi+Kaiser column: every ck_* sub-category the catalogue holds, read from data/menu.js
     (labels + live counts), so a new C+K sub-category appears here with no code change. */
  function renderCkColumn(prefix, L, brands) {
    const M = menuData();
    const fl = M && M.cats && M.cats.flooring;
    const ck = fl && Array.isArray(fl.purps) ? fl.purps.filter(p => /^ck_/.test(p.id) && p.n > 0) : [];
    if (!ck.length) return "";
    const name = (brands["conradi-kaiser"] && brands["conradi-kaiser"].name) || "Conradi+Kaiser";
    const total = brandCatCount("flooring", "conradi-kaiser");
    const items = ck.map(p => {
      const lbl = (p.label && (p.label[L] || p.label.bg)) || p.id;
      return `<li><a href="${prefix}catalog.html#/c?cat=flooring&purp=${encodeURIComponent(p.id)}"><span>${esc(lbl)}</span><small>${p.n}</small></a></li>`;
    }).join("");
    return `<div class="hdr-dd-col"><a class="hdr-dd-head" href="${brandHref(prefix, "flooring", "conradi-kaiser")}"><span>${esc(name)}</span>${total ? `<small>${total}</small>` : ""}</a><ul>${items}</ul></div>`;
  }

  function renderFlooringDropdown(prefix, L, tr) {
    const brands = window.IC_BRANDS || {};
    const ckCol = renderCkColumn(prefix, L, brands);
    return `<div class="hdr-dd-panel hdr-dd-panel--flooring" id="ddFlooring" role="region" aria-label="${esc(tr.flooring)}" hidden>
      <div class="hdr-dd-grid ${ckCol ? "hdr-dd-grid--3" : "hdr-dd-grid--2"}">
        <div class="hdr-dd-col"><span class="hdr-dd-head"><span>${esc(tr.appCol)}</span></span><ul>${floorItems(prefix, L, FLOORING_APPS)}</ul></div>
        <div class="hdr-dd-col"><span class="hdr-dd-head"><span>${esc(tr.typeCol)}</span></span><ul>${floorItems(prefix, L, FLOORING_TYPES)}</ul></div>
        ${ckCol}
      </div>
      <div class="hdr-dd-foot"><a href="${prefix}catalog.html#/c?cat=flooring">${esc(tr.allFlooring)}</a></div>
    </div>`;
  }

  function renderServicesDropdown(prefix, L, tr) {
    const items = SERVICE_LINKS.map(([href, bg, en]) =>
      `<li><a href="${prefix}${href}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--services hdr-dd-panel--svc" id="ddServices" role="region" aria-label="${esc(tr.services)}" hidden>
      <div class="hdr-dd-col"><span class="hdr-dd-head"><span>${esc(tr.services)}</span></span><ul>${items}</ul></div>
    </div>`;
  }

  /* Производители: every enabled manufacturer/supplier in data/brands.js (English names, logo,
     country + catalogue SKU count). Adding a brand to brands.js adds it here with no code change. */
  function renderBrandsDropdown(prefix, L, tr) {
    const brands = window.IC_BRANDS || {};
    const M = menuData();
    const skuN = (M && M.brandCounts) || {};
    const list = Object.entries(brands)
      .filter(([, b]) => b && b.enabled !== false)
      .sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), "en", { sensitivity: "base" }));
    const items = list.map(([slug, b]) => {
      const n = skuN[slug] || 0;
      const meta = [b.country, n ? `${n.toLocaleString("bg-BG")} ${tr.sku}` : ""].filter(Boolean).join(" · ");
      const hub = brandHub(slug);
      const hubLink = hub ? `<a class="hdr-brand-hub" href="${prefix}${esc(hub)}">${esc(tr.hub)} →</a>` : "";
      return `<li class="hdr-brand"><a class="hdr-brand-main" href="${prefix}brand.html?b=${encodeURIComponent(slug)}">
          <span class="hdr-brand-logo"><img data-src="${prefix}img/brands/${esc(slug)}.png" alt="" decoding="async"></span>
          <span class="hdr-brand-txt"><b>${esc(b.name || slug)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}</span>
        </a>${hubLink}</li>`;
    }).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--brands" id="ddBrands" role="region" aria-label="${esc(tr.brands)}" hidden>
      <div class="hdr-dd-head hdr-dd-head--panel"><span>${esc(tr.brands)}</span><small>${list.length}</small></div>
      <ul class="hdr-brand-grid">${items}</ul>
      <div class="hdr-dd-foot"><a href="${prefix}brand.html">${esc(tr.allBrands)}</a></div>
    </div>`;
  }

  function logoImg(prefix) {
    return `<img class="logo-img" src="${prefix}img/logo-infraconcept.png" alt="Инфра Концепт ООД">`;
  }

  function renderAboutDropdown(prefix, L, tr) {
    const items = ABOUT_LINKS.map(([href, bg, en]) =>
      `<li><a href="${prefix}${href}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--services hdr-dd-panel--svc" id="ddAbout" role="region" aria-label="${esc(tr.about)}" hidden>
      <div class="hdr-dd-col"><span class="hdr-dd-head">${esc(tr.about)}</span><ul>${items}</ul></div>
    </div>`;
  }

  function renderAudPopover(prefix, L, tr) {
    const icons = window.IC_AUD_ICONS || {};
    const list = window.IC_AUD_LIST || Object.keys(icons).map(slug => ({ slug, label: { bg: slug, en: slug }, sub: { bg: "", en: "" } }));
    const cards = list.map(item => {
      const lbl = (item.label && (item.label[L] || item.label.bg)) || item.slug;
      const sub = (item.sub && (L === "bg" ? item.sub.bg : item.sub.en)) || "";
      const svg = icons[item.slug] || "";
      return `<a class="aud-pop-card" data-aud-slug="${esc(item.slug)}" href="${prefix}catalog.html#/c?rec=${encodeURIComponent(item.slug)}">
        <span class="aud-pop-ic">${svg}</span>
        <span class="aud-pop-txt"><b>${esc(lbl)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>
      </a>`;
    }).join("");
    return `<div class="aud-popover" id="audPopover" role="region" aria-label="${esc(tr.aud)}" hidden>
      <div class="aud-pop-head"><span>${esc(tr.audTitle)}</span></div>
      <div class="aud-pop-grid">${cards}</div>
    </div>`;
  }

  function buildNavMarkup(prefix, L) {
    const tr = NAV_LABELS[L] || NAV_LABELS.bg;
    const isHome = /\/?(index\.html)?$/.test((window.location && window.location.pathname) || "");
    const toHome = hash => (isHome && !prefix ? hash : `${prefix}index.html${hash}`);
    return `
      <div class="hdr-item hdr-item--dd">
        <button type="button" class="hdr-btn" data-dd-trigger="ddProducts" aria-expanded="false" aria-controls="ddProducts">${esc(tr.products)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderProductsDropdown(prefix, L, tr)}
      </div>
      <div class="hdr-item hdr-item--dd">
        <button type="button" class="hdr-btn" data-dd-trigger="ddFlooring" aria-expanded="false" aria-controls="ddFlooring">${esc(tr.flooring)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderFlooringDropdown(prefix, L, tr)}
      </div>
      <div class="hdr-item hdr-item--aud">
        <button type="button" class="hdr-btn hdr-aud-btn" data-aud-trigger="1" aria-expanded="false" aria-controls="audPopover">${esc(tr.aud)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderAudPopover(prefix, L, tr)}
      </div>
      <div class="hdr-item hdr-item--dd">
        <button type="button" class="hdr-btn" data-dd-trigger="ddServices" aria-expanded="false" aria-controls="ddServices">${esc(tr.services)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderServicesDropdown(prefix, L, tr)}
      </div>
      <a class="hdr-link" href="${prefix}projects.html">${esc(tr.projects)}</a>
      <div class="hdr-item hdr-item--dd">
        <button type="button" class="hdr-btn" data-dd-trigger="ddBrands" aria-expanded="false" aria-controls="ddBrands">${esc(tr.brands)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderBrandsDropdown(prefix, L, tr)}
      </div>
      <a class="hdr-link" href="${prefix}catalogs.html">${esc(tr.catalogs)}</a>
      <div class="hdr-item hdr-item--dd">
        <button type="button" class="hdr-btn" data-dd-trigger="ddAbout" aria-expanded="false" aria-controls="ddAbout">${esc(tr.about)} <span class="hdr-caret" aria-hidden="true">▾</span></button>
        ${renderAboutDropdown(prefix, L, tr)}
      </div>
      <a class="hdr-link" href="${prefix}kontakti.html">${esc(tr.contacts)}</a>`;
  }

  const activeClosers = new Set();
  function closeAll() {
    for (const fn of activeClosers) fn();
  }

  /* Keep an opened panel/popover fully on screen: panels are anchored to (or centred on) their trigger, and
     content-sized panels can be wider than the room left of/right of that trigger. Measure, then shift by the
     overflow (16px gutter). Desktop only — the <=1120px drawer layout is static/full-width. */
  function fitToViewport(el) {
    if (!el || typeof el.getBoundingClientRect !== "function" || typeof window === "undefined") return;
    el.style.marginLeft = "";
    if (getComputedStyle(el).position !== "absolute") return;
    const vw = document.documentElement.clientWidth, gut = 16;
    const r = el.getBoundingClientRect();
    let shift = 0;
    if (r.right > vw - gut) shift = vw - gut - r.right;
    if (r.left + shift < gut) shift = gut - r.left;
    if (shift) el.style.marginLeft = `${Math.round(shift)}px`;
  }

  let globalBound = false;
  function bindGlobal() {
    if (globalBound) return;
    globalBound = true;
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeAll();
    });
    document.addEventListener("click", e => {
      const t = e && e.target;
      if (!t || (typeof t.closest === "function" && !t.closest("#hdr"))) closeAll();
    });
  }

  function wireInteractions(scopeEl) {
    const audBtn = scopeEl.querySelector("[data-aud-trigger]");
    const audPop = scopeEl.querySelector("#audPopover");
    const ddBtns = Array.from(scopeEl.querySelectorAll("[data-dd-trigger]") || []);

    const closeScoped = () => {
      if (audBtn && audPop) {
        audBtn.setAttribute("aria-expanded", "false");
        audPop.hidden = true;
      }
      for (const b of ddBtns) {
        b.setAttribute("aria-expanded", "false");
        const pid = b.getAttribute("data-dd-trigger");
        const p = pid && document.getElementById(pid);
        if (p) p.hidden = true;
      }
    };
    activeClosers.add(closeScoped);

    // A link inside a panel/popover may only change the hash of the current page (e.g. clicking
    // "Каучукови плочи" while already on catalog.html): no page load happens, so close the panels
    // explicitly, otherwise the open panel stays on top of the freshly filtered results.
    if (typeof scopeEl.addEventListener === "function") {
      scopeEl.addEventListener("click", e => {
        const t = e && e.target;
        if (t && typeof t.closest === "function" && t.closest(".hdr-dd-panel a, .aud-popover a")) closeAll();
      });
    }

    if (audBtn && audPop) {
      audBtn.addEventListener("click", e => {
        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
        const willOpen = audBtn.getAttribute("aria-expanded") !== "true";
        closeScoped();
        audBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
        audPop.hidden = !willOpen;
        if (willOpen) fitToViewport(audPop);
      });
    }

    for (const b of ddBtns) {
      b.addEventListener("click", e => {
        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
        const pid = b.getAttribute("data-dd-trigger");
        const panel = pid && document.getElementById(pid);
        if (!panel) return;
        const willOpen = b.getAttribute("aria-expanded") !== "true";
        closeScoped();
        b.setAttribute("aria-expanded", willOpen ? "true" : "false");
        panel.hidden = !willOpen;
        // logos in hidden panels are fetched on first open only (no 20 image requests per page view)
        if (willOpen) panel.querySelectorAll("img[data-src]").forEach(img => { img.src = img.dataset.src; img.removeAttribute("data-src"); });
        if (willOpen) fitToViewport(panel);
      });
    }
  }

  function mount(hdr) {
    if (!isEnabled()) return false;
    const host = hdr || document.getElementById("hdr");
    if (!host) return false;
    const prefix = rootPrefix(host);
    const L = getLang();
    const navHtml = buildNavMarkup(prefix, L);

    // On app pages that already have .hdr-right utilities, update #hdrNav in-place to preserve utility listeners.
    // On static/minimal header hosts without .hdr-right, render the full unified header shell into host.innerHTML.
    const existingRight = typeof host.querySelector === "function" ? host.querySelector(".hdr-right") : null;
    const existingNav = typeof host.querySelector === "function" ? host.querySelector("#hdrNav") : null;
    if (existingRight && existingNav) {
      existingNav.innerHTML = navHtml;
      // One logo for every page: static hosts ship their own hard-coded .logo markup (old text wordmark /
      // orange SVG mark); normalise it here so no page can drift from the brand logo again.
      const logo = typeof host.querySelector === "function" ? host.querySelector(".logo") : null;
      if (logo && !logo.querySelector("img.logo-img")) {
        logo.setAttribute("aria-label", "Инфра Концепт");
        logo.innerHTML = logoImg(prefix);
      }
      wireInteractions(existingNav);
    } else {
      host.innerHTML = `<a class="logo" href="${prefix}index.html" aria-label="Инфра Концепт">${logoImg(prefix)}</a>` +
        `<nav class="hdr-nav" id="hdrNav" aria-label="Основна навигация">${navHtml}</nav>`;
      wireInteractions(host);
    }

    host.setAttribute("data-hdr-mounted", "v2");
    bindGlobal();
    return true;
  }

  window.IC_HEADER = { mount, closeAll, isEnabled };

  function autoBoot() {
    if (!isEnabled()) return;
    const host = document.getElementById("hdr");
    if (host) mount(host);
    if (window.IC && typeof window.IC.on === "function") {
      window.IC.on(what => {
        if (what === "lang") mount(document.getElementById("hdr"));
      });
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoBoot);
    else autoBoot();
  }
})();
