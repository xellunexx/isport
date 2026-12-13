/* header.js — Unified infraconcept.bg header IA (Item 10) + clickable "ЗА КОГО" 6-pictogram popover (Item 5).
   Rollback off-switch: set <html data-hdr-v2="0"> before mount() to preserve legacy header DOM & CSS. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const FLOORING_APPS = [
    ["Настилки за детски площадки", "Playground surfacing", "poured"],
    ["Настилки за спортни терени", "Sports court surfacing", "turf"],
    ["Индустриални настилки", "Industrial flooring", "epoxy"],
    ["Декоративни настилки", "Decorative surfacing", "pu"],
  ];

  const FLOORING_TYPES = [
    ["Каучукови плочи", "Rubber tiles", "tiles"],
    ["Коркова настилка", "Cork surfacing", "cork"],
    ["Изкуствена трева", "Artificial turf", "turf"],
    ["Каменен килим", "Stone carpet", "stone"],
    ["Разливни настилки", "Poured EPDM surfacing", "poured"],
    ["Акрилни настилки", "Acrylic sports courts", "acrylic"],
    ["Епоксидни настилки", "Epoxy flooring", "epoxy"],
    ["Полиуретанови настилки", "Polyurethane flooring", "pu"],
  ];

  const PRODUCT_CATS = [
    ["play", "Детски площадки", "Playgrounds", ["proludic", "vinci", "3dprogram", "polfisan"]],
    ["sport", "Спортно оборудване", "Sports Equipment", ["hbh", "proludic", "vinci"]],
    ["flooring", "Настилки", "Flooring", ["conradi-kaiser", "innoflex", "corkeen", "epoxy", "infra"]],
    ["park", "Градски дизайн", "Urban Design", ["fulco", "proludic", "vinci"]],
    ["pieto", "Пието", "PIETO®", ["pieto"]],
  ];

  const SERVICE_LINKS = [
    ["uslugi.html", "Всички услуги", "All services"],
    ["uslugi-regioni.html", "Във вашия регион (цяла България)", "In your region (Bulgaria)"],
    ["uslugi-personalizirani.html", "Персонализирани площадки", "Bespoke playgrounds"],
    ["uslugi-montazh.html", "Монтаж от наши екипи", "In-house installation"],
    ["uslugi-nastilki-narachnik.html", "Наръчник за настилки (EN 1177 / HIC)", "Safety surfacing guide (EN 1177)"],
    ["uslugi-poseshtaemost-gdpr.html", "Измерване на посещаемостта (SportKapt)", "Attendance & GDPR (SportKapt)"],
  ];

  const BRAND_HUB_LINKS = [
    ["brand.html", "Всички производители", "All manufacturers"],
    ["rosehill/index.html", "Rosehill Group (7 дивизии)", "Rosehill Group (7 divisions)"],
    ["sanisphere/index.html", "Sanisphere (Сухи тоалетни)", "Sanisphere (Dry toilets)"],
  ];

  const ABOUT_LINKS = [
    ["about.html", "За Инфра Концепт", "About Infraconcept"],
    ["filosofiya.html", "Нашата философия (Активен дизайн)", "Our Philosophy (Active Design)"],
    ["matinale.html", "La Matinale (Общински преглед)", "La Matinale (Municipal Briefing)"],
    ["karieri.html", "Кариери", "Careers"],
    ["obshi-usloviya.html", "Общи условия за продажба", "General Terms of Sale"],
  ];

  const NAV_LABELS = {
    bg: { products: "Продукти", flooring: "Настилки", aud: "За кого", services: "Услуги", projects: "Обекти", brands: "Производители", catalogs: "Каталози", about: "За нас", contacts: "Контакти", appCol: "Приложение", typeCol: "Видове настилки", audTitle: "Изберете своята сфера", allCatalog: "Всички продукти →" },
    en: { products: "Products", flooring: "Flooring", aud: "Who for", services: "Services", projects: "Projects", brands: "Manufacturers", catalogs: "Catalogs", about: "About", contacts: "Contacts", appCol: "Application", typeCol: "Surfacing types", audTitle: "Choose your sector", allCatalog: "All products →" },
    ro: { products: "Produse", flooring: "Pardoseli", aud: "Pentru cine", services: "Servicii", projects: "Proiecte", brands: "Producători", catalogs: "Cataloage", about: "Despre", contacts: "Contact", appCol: "Aplicație", typeCol: "Tipuri de pardoseli", audTitle: "Alegeți sectorul", allCatalog: "Toate produsele →" },
    el: { products: "Προϊόντα", flooring: "Δάπεδα", aud: "Για ποιον", services: "Υπηρεσίες", projects: "Έργα", brands: "Κατασκευαστές", catalogs: "Κατάλογοι", about: "Η εταιρεία", contacts: "Επικοινωνία", appCol: "Εφαρμογή", typeCol: "Τύποι δαπέδων", audTitle: "Επιλέξτε τομέα", allCatalog: "Όλα τα προϊόντα →" },
    sr: { products: "Proizvodi", flooring: "Podovi", aud: "Za koga", services: "Usluge", projects: "Projekti", brands: "Proizvođači", catalogs: "Katalozi", about: "O nama", contacts: "Kontakt", appCol: "Primena", typeCol: "Vrste podova", audTitle: "Izaberite sektor", allCatalog: "Svi proizvodi →" },
    mk: { products: "Производи", flooring: "Подови", aud: "За кого", services: "Услуги", projects: "Проекти", brands: "Производители", catalogs: "Каталози", about: "За нас", contacts: "Контакт", appCol: "Примена", typeCol: "Видови подови", audTitle: "Изберете сектор", allCatalog: "Сите производи →" },
    sq: { products: "Produkte", flooring: "Dysheme", aud: "Për kë", services: "Shërbime", projects: "Projekte", brands: "Prodhuesit", catalogs: "Katalogë", about: "Rreth nesh", contacts: "Kontakt", appCol: "Aplikimi", typeCol: "Llojet e dyshemeve", audTitle: "Zgjidhni sektorin", allCatalog: "Të gjitha produktet →" },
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
      const bLinks = bSlugs.map(slug => {
        const bn = (brands[slug] && brands[slug].name) || slug;
        return `<li><a href="${prefix}catalog.html#/c?cat=${cat}&brand=${encodeURIComponent(slug)}">${esc(bn)}</a></li>`;
      }).join("");
      return `<div class="hdr-dd-col"><a class="hdr-dd-head" href="${prefix}catalog.html#/c?cat=${cat}">${esc(lbl)} ${cnt}</a><ul>${bLinks}</ul></div>`;
    }).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--products" id="ddProducts" role="region" aria-label="${esc(tr.products)}" hidden>
      <div class="hdr-dd-grid">${cols}</div>
      <div class="hdr-dd-foot"><a href="${prefix}catalog.html">${esc(tr.allCatalog)}</a></div>
    </div>`;
  }

  function renderFlooringDropdown(prefix, L, tr) {
    const apps = FLOORING_APPS.map(([bg, en, purp]) =>
      `<li><a href="${prefix}catalog.html#/c?cat=flooring&purp=${purp}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    const types = FLOORING_TYPES.map(([bg, en, purp]) =>
      `<li><a href="${prefix}catalog.html#/c?cat=flooring&purp=${purp}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--flooring" id="ddFlooring" role="region" aria-label="${esc(tr.flooring)}" hidden>
      <div class="hdr-dd-grid hdr-dd-grid--2">
        <div class="hdr-dd-col"><span class="hdr-dd-head">${esc(tr.appCol)}</span><ul>${apps}</ul></div>
        <div class="hdr-dd-col"><span class="hdr-dd-head">${esc(tr.typeCol)}</span><ul>${types}</ul></div>
      </div>
    </div>`;
  }

  function renderServicesDropdown(prefix, L, tr) {
    const items = SERVICE_LINKS.map(([href, bg, en]) =>
      `<li><a href="${prefix}${href}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--services" id="ddServices" role="region" aria-label="${esc(tr.services)}" hidden>
      <div class="hdr-dd-col"><span class="hdr-dd-head">${esc(tr.services)}</span><ul>${items}</ul></div>
    </div>`;
  }

  function renderBrandsDropdown(prefix, L, tr) {
    const items = BRAND_HUB_LINKS.map(([href, bg, en]) =>
      `<li><a href="${prefix}${href}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--services" id="ddBrands" role="region" aria-label="${esc(tr.brands)}" hidden>
      <div class="hdr-dd-col"><span class="hdr-dd-head">${esc(tr.brands)}</span><ul>${items}</ul></div>
    </div>`;
  }

  function renderAboutDropdown(prefix, L, tr) {
    const items = ABOUT_LINKS.map(([href, bg, en]) =>
      `<li><a href="${prefix}${href}">${esc(L === "bg" ? bg : en)}</a></li>`
    ).join("");
    return `<div class="hdr-dd-panel hdr-dd-panel--services" id="ddAbout" role="region" aria-label="${esc(tr.about)}" hidden>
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

    if (audBtn && audPop) {
      audBtn.addEventListener("click", e => {
        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
        const willOpen = audBtn.getAttribute("aria-expanded") !== "true";
        closeScoped();
        audBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
        audPop.hidden = !willOpen;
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
      wireInteractions(existingNav);
    } else {
      host.innerHTML = `<a class="logo" href="${prefix}index.html" aria-label="Инфра Концепт"><span class="logo-word">Инфра<b>Концепт</b></span></a>` +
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
