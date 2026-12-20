/* brand.js — Dedicated manufacturer landing page with series grouping and 0-SKU editorial CTA. */
window.IC_BRAND_PAGE = (function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const COPY = {
    bg: {
      home: "Начало",
      brands: "Производители",
      ownBrand: "Собствена марка",
      est: "Основан",
      seriesHeading: "Продуктови серии",
      seriesSub: "Изберете серия за директен филтър в каталога",
      productsHeading: "Продукти в каталога",
      productsCount: "продукта",
      seriesCount: "серии",
      viewCatalog: "Виж всички в каталога",
      viewSeries: "Отвори серията →",
      galleryHeading: "Реализирани проекти и приложения",
      solutionsHeading: "Ключови линии и решения",
      certsLabel: "Сертификати и стандарти",
      websiteBtn: "Официален сайт ↗",
      hubBtn: "Отвори хъба на",
      ctaQuote: "Поискай оферта за",
      ctaEmail: "Изпрати запитване по имейл",
      editorialTitle: "Индивидуален подбор и доставка за вашия обект",
      editorialDesc: "Пълната продуктова гама на {brand} се доставя по спецификация с консултация, проектиране и монтаж от екипите на Инфра Концепт.",
      dirTitle: "Всички производители",
      dirSub: "Официални европейски партньори и собствени производствени линии на Инфра Концепт.",
      notFound: "Избраният производител не е наличен. Разгледайте активните партньори по-долу.",
      solutionTag: "Индивидуални решения",
      fallbackSeries: "Системи и настилки",
    },
    en: {
      home: "Home",
      brands: "Manufacturers",
      ownBrand: "In-house brand",
      est: "Est.",
      seriesHeading: "Product series",
      seriesSub: "Select a series to filter the live catalog",
      productsHeading: "Catalog products",
      productsCount: "products",
      seriesCount: "series",
      viewCatalog: "View all in catalog",
      viewSeries: "Browse series →",
      galleryHeading: "Installations and applications",
      solutionsHeading: "Key lines and solutions",
      certsLabel: "Certifications & standards",
      websiteBtn: "Official website ↗",
      hubBtn: "Open dedicated hub:",
      ctaQuote: "Request quote for",
      ctaEmail: "Email inquiry",
      editorialTitle: "Project specification & turnkey delivery",
      editorialDesc: "The full {brand} portfolio is supplied to specification with consulting, engineering, and installation by Infraconcept.",
      dirTitle: "All manufacturers",
      dirSub: "Official European partners and Infraconcept in-house manufacturing lines.",
      notFound: "The requested manufacturer is not available. Browse active partners below.",
      solutionTag: "Bespoke solutions",
      fallbackSeries: "Systems & surfacing",
    },
  };

  function getLang() {
    const icLang = window.IC && window.IC.state && window.IC.state.lang;
    const docLang = typeof document !== "undefined" && document.documentElement && document.documentElement.lang;
    const raw = icLang || docLang || "bg";
    return raw === "bg" ? "bg" : "en";
  }

  function txt(obj, L) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[L] || obj.en || obj.bg || "";
  }

  function getSlug() {
    try {
      const search = (window.location && window.location.search) || "";
      const ps = new URLSearchParams(search);
      const q = (ps.get("b") || ps.get("brand") || "").trim();
      if (q) return q;
      const path = (window.location && window.location.pathname) || "";
      const m = path.match(/\/brand\/([^/]+)/);
      if (m) return decodeURIComponent(m[1]);
    } catch (_) {}
    return "";
  }

  function groupBySeries(products, L) {
    const tr = COPY[L] || COPY.bg;
    const map = new Map();
    for (const p of products || []) {
      const hasSeries = Boolean(p.series);
      const key = hasSeries ? p.series : "__other__";
      let entry = map.get(key);
      if (!entry) {
        entry = {
          slug: key,
          name: hasSeries ? (p.sname || p.series) : tr.fallbackSeries,
          count: 0,
          coverImg: "",
          cats: new Set(),
          products: [],
        };
        map.set(key, entry);
      }
      entry.count += 1;
      if (!entry.coverImg && p.img && p.img[0]) entry.coverImg = p.img[0];
      if (p.cat) entry.cats.add(p.cat);
      entry.products.push(p);
    }
    return [...map.values()].sort((a, b) => {
      if (a.slug === "__other__") return 1;
      if (b.slug === "__other__") return -1;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    });
  }

  function buildSeriesHref(brandSlug, group) {
    if (group.slug === "__other__") return `catalog.html#/c?brand=${encodeURIComponent(brandSlug)}`;
    return `catalog.html#/c?brand=${encodeURIComponent(brandSlug)}&q=${encodeURIComponent(group.name)}`;
  }

  function renderDirectory(rootEl, opts = {}) {
    const L = getLang();
    const tr = COPY[L] || COPY.bg;
    const brands = window.IC_BRANDS || {};
    const products = (window.IC_DATA && window.IC_DATA.products) || [];
    const counts = new Map();
    for (const p of products) counts.set(p.brand, (counts.get(p.brand) || 0) + 1);

    const enabled = Object.entries(brands).filter(([, b]) => b && b.enabled !== false);
    const tiles = enabled.map(([slug, b]) => {
      const n = counts.get(slug) || 0;
      const countLbl = n > 0 ? `${n} ${tr.productsCount}` : tr.solutionTag;
      const _bHref = slug === "innoflex" ? "innoflex/index.html" : `brand.html?b=${encodeURIComponent(slug)}`;
      return `<a class="brand-tile" data-brand="${esc(slug)}" href="${_bHref}">
        <img src="img/brands/${esc(slug)}.png" alt="${esc(b.name)}" loading="lazy">
        <span class="bname">${esc(b.name)}</span>
        <span class="bmeta">${esc(b.country)} · ${esc(String(b.est || ""))}</span>
        <span class="bcount">${esc(countLbl)}</span>
      </a>`;
    }).join("");

    const notice = opts.notFound ? `<div class="brand-dir-note">${esc(tr.notFound)}</div>` : "";
    if (typeof document !== "undefined") document.title = `${tr.brands} — Инфра Концепт`;
    rootEl.innerHTML = `
      <nav class="brand-crumbs" aria-label="Breadcrumb">
        <a href="index.html">${esc(tr.home)}</a><span>·</span><span>${esc(tr.brands)}</span>
      </nav>
      <section class="brand-sec" style="margin-top:0">
        <div class="brand-sec-head">
          <h1>${esc(tr.dirTitle)}</h1>
          <span class="brand-sec-sub">${esc(tr.dirSub)}</span>
        </div>
        ${notice}
        <div class="brand-dir-grid">${tiles}</div>
      </section>`;
    return rootEl.innerHTML;
  }

  function ensureIct() {
    if (!window.ICT && window.IC_I18N && window.IC_I18N.t) {
      window.ICT = function (key) {
        const lang = (window.IC && window.IC.state && window.IC.state.lang) || "bg";
        const deck = window.IC_I18N.t;
        return (deck[lang] && deck[lang][key]) || (deck.bg && deck.bg[key]) || key;
      };
    }
  }

  function openInquiryForBrand(slug) {
    const brands = window.IC_BRANDS || {};
    const b = brands[slug];
    if (!b || b.enabled === false) return;
    const L = getLang();
    const tr = COPY[L] || COPY.bg;
    const subject = encodeURIComponent(`${tr.ctaQuote} ${b.name}`);
    const trayEl = typeof document !== "undefined" ? document.getElementById("tray") : null;
    const msgEl = typeof document !== "undefined" ? document.getElementById("trayMsg") : null;
    if (trayEl && msgEl) {
      msgEl.value = `${tr.ctaQuote} ${b.name}`;
      const trayBtn = document.getElementById("trayBtn");
      if (trayBtn && typeof trayBtn.click === "function" && window.ICO) {
        trayBtn.click();
      } else {
        trayEl.hidden = false;
        if (document.body && document.body.style) document.body.style.overflow = "hidden";
      }
      return;
    }
    if (window.location) window.location.href = `mailto:office@infraconcept.bg?subject=${subject}`;
  }

  function renderBrand(slug, rootEl) {
    const target = rootEl || (typeof document !== "undefined" ? document.getElementById("brandRoot") : null);
    if (!target) return "";
    const brands = window.IC_BRANDS || {};
    const b = slug ? brands[slug] : null;
    if (!b || b.enabled === false) return renderDirectory(target, { notFound: Boolean(slug) });

    const L = getLang();
    const tr = COPY[L] || COPY.bg;
    const products = ((window.IC_DATA && window.IC_DATA.products) || []).filter(p => p.brand === slug);
    const groups = groupBySeries(products, L);
    const namedGroups = groups.filter(g => g.slug !== "__other__");

    if (typeof document !== "undefined") {
      document.title = `${b.name} — ${tr.brands} | Инфра Концепт`;
    }

    const certsHtml = (b.certs || []).map(c => `<span class="brand-cert">${esc(c)}</span>`).join("");
    const ownBadge = b.own ? `<span class="brand-badge brand-badge--own">${esc(tr.ownBrand)}</span>` : "";
    const skuBadge = products.length > 0
      ? `<span class="brand-badge">${products.length} ${esc(tr.productsCount)}${namedGroups.length ? ` · ${namedGroups.length} ${esc(tr.seriesCount)}` : ""}</span>`
      : `<span class="brand-badge">${esc(tr.solutionTag)}</span>`;

    const mailSubject = encodeURIComponent(`${tr.ctaQuote} ${b.name}`);
    const catalogBtn = products.length > 0
      ? `<a class="btn solid" href="catalog.html#/c?brand=${encodeURIComponent(slug)}">${esc(tr.viewCatalog)} (${products.length})</a>`
      : "";
    const hubBtn = b.hubUrl
      ? `<a class="btn solid brand-hub-btn" href="${esc(b.hubUrl)}">${esc(tr.hubBtn)} ${esc(b.name)} →</a>`
      : "";
    const inqBtnClass = (products.length > 0 || b.hubUrl) ? "btn ghost brand-inq-btn" : "btn solid brand-inq-btn";
    const inqBtn = `<button type="button" class="${inqBtnClass}" data-brand-inquiry="${esc(slug)}">${esc(tr.ctaQuote)} ${esc(b.name)}</button>`;
    const webBtn = b.website
      ? `<a class="btn ghost" href="${esc(b.website)}" target="_blank" rel="noopener">${esc(tr.websiteBtn)}</a>`
      : "";

    const heroPhoto = b.heroImg || (groups[0] && groups[0].coverImg) || "";
    const mediaHtml = heroPhoto
      ? `<div class="brand-hero-media"><img src="${esc(heroPhoto)}" alt="${esc(b.name)}" loading="eager"></div>`
      : "";

    let catalogSection = "";
    if (products.length > 0 && namedGroups.length > 0) {
      const cardsHtml = groups.map(g => `
        <a class="series-card" href="${esc(buildSeriesHref(slug, g))}">
          <div class="series-media">${g.coverImg ? `<img src="${esc(g.coverImg)}" alt="${esc(g.name)}" loading="lazy">` : ""}</div>
          <div class="series-body">
            <span class="series-name">${esc(g.name)}</span>
            <div class="series-meta">
              <span class="series-count">${g.count} ${esc(tr.productsCount)}</span>
              <span>${esc(tr.viewSeries)}</span>
            </div>
          </div>
        </a>`).join("");
      catalogSection = `
        <section class="brand-sec brand-series-sec">
          <div class="brand-sec-head">
            <h2>${esc(tr.seriesHeading)} (${namedGroups.length})</h2>
            <span class="brand-sec-sub">${esc(tr.seriesSub)}</span>
          </div>
          <div class="brand-series-grid">${cardsHtml}</div>
        </section>`;
    } else if (products.length > 0) {
      const cardsHtml = products.slice(0, 12).map(p => `
        <a class="series-card" href="catalog.html#/c?brand=${encodeURIComponent(slug)}&q=${encodeURIComponent(p.code || p.n)}">
          <div class="series-media">${p.img && p.img[0] ? `<img src="${esc(p.img[0])}" alt="${esc(p.n)}" loading="lazy">` : ""}</div>
          <div class="series-body">
            <span class="series-name">${esc(p.n)}</span>
            <div class="series-meta">
              <span class="series-count">${esc(p.code || tr.fallbackSeries)}</span>
              <span>→</span>
            </div>
          </div>
        </a>`).join("");
      catalogSection = `
        <section class="brand-sec">
          <div class="brand-sec-head">
            <h2>${esc(tr.productsHeading)} (${products.length})</h2>
            <a class="btn ghost" href="catalog.html#/c?brand=${encodeURIComponent(slug)}">${esc(tr.viewCatalog)} →</a>
          </div>
          <div class="brand-series-grid">${cardsHtml}</div>
        </section>`;
    }

    const featured = b.featuredSeries || [];
    const featuredHtml = (products.length === 0 && featured.length > 0)
      ? `<div class="brand-featured-list">${featured.map(f => `<span class="brand-featured-chip">${esc(f)}</span>`).join("")}</div>`
      : "";

    const galleryImgs = (b.gallery || []).filter(Boolean);
    const galleryHtml = galleryImgs.length > 0
      ? `<section class="brand-sec">
          <div class="brand-sec-head"><h2>${esc(tr.galleryHeading)}</h2></div>
          <div class="brand-gallery">${galleryImgs.map((im, idx) => `<figure><img src="${esc(im)}" alt="${esc(b.name)} ${idx + 1}" loading="lazy"></figure>`).join("")}</div>
        </section>`
      : "";

    const editorialCta = `
      <section class="brand-editorial-cta">
        <div style="flex:1;min-width:260px">
          <h2 style="font-family:var(--fd);font-size:1.25rem;margin:0 0 .35rem">${esc(tr.editorialTitle)}</h2>
          <p style="margin:0;color:var(--dim);max-width:64ch">${esc(tr.editorialDesc.replace("{brand}", b.name))}</p>
          ${featuredHtml}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:.65rem">
          <button type="button" class="btn solid brand-inq-btn" data-brand-inquiry="${esc(slug)}">${esc(tr.ctaQuote)} ${esc(b.name)}</button>
          <a class="btn ghost" href="mailto:office@infraconcept.bg?subject=${mailSubject}">${esc(tr.ctaEmail)}</a>
        </div>
      </section>`;

    target.innerHTML = `
      <nav class="brand-crumbs" aria-label="Breadcrumb">
        <a href="index.html">${esc(tr.home)}</a><span>·</span>
        <a href="brand.html">${esc(tr.brands)}</a><span>·</span>
        <span>${esc(b.name)}</span>
      </nav>
      <section class="brand-hero">
        <div class="brand-hero-copy">
          <div class="brand-logo-wrap"><img src="img/brands/${esc(slug)}.png" alt="${esc(b.name)}"></div>
          <div class="brand-meta-row">
            <span class="brand-badge">${esc(b.country)} · ${esc(tr.est)} ${esc(String(b.est || ""))}</span>
            ${ownBadge}
            ${skuBadge}
          </div>
          <h1>${esc(b.name)}</h1>
          <p class="brand-tagline">${esc(txt(b.tagline, L) || txt(b.d, L))}</p>
          <p class="brand-longdesc">${esc(txt(b.longDesc, L) || txt(b.d, L))}</p>
          ${certsHtml ? `<div class="brand-certs" aria-label="${esc(tr.certsLabel)}">${certsHtml}</div>` : ""}
        </div>
        ${mediaHtml}
        <div class="brand-hero-actions">${catalogBtn}${hubBtn}${inqBtn}${webBtn}</div>
      </section>
      ${catalogSection}
      ${galleryHtml}
      ${editorialCta}`;

    return target.innerHTML;
  }

  function buildLangSwitcher(onSelect) {
    const sw = typeof document !== "undefined" ? document.getElementById("langSw") : null;
    const langs = (window.IC_I18N && window.IC_I18N.langs) || [{ id: "bg", short: "бг", name: "Български" }, { id: "en", short: "en", name: "English" }];
    if (!sw) return;
    const cur = (window.IC && window.IC.state && window.IC.state.lang) || "bg";
    sw.innerHTML = langs.map(l => `<button type="button" class="${l.id === cur ? "on" : ""}" data-lang="${esc(l.id)}" title="${esc(l.name)}">${esc(l.short)}</button>`).join("");
    sw.addEventListener("click", e => {
      const b = e && e.target && typeof e.target.closest === "function" ? e.target.closest("[data-lang]") : null;
      if (!b) return;
      if (window.IC && typeof window.IC.setLang === "function") window.IC.setLang(b.dataset.lang);
      if (typeof onSelect === "function") onSelect();
    });
  }

  function init() {
    if (typeof document === "undefined") return;
    ensureIct();
    const root = document.getElementById("brandRoot");
    if (!root) return;
    if (window.ICO && typeof window.ICO.bind === "function") {
      try { window.ICO.bind(); } catch (_) {}
    }

    const rerender = () => {
      renderBrand(getSlug(), root);
      const cur = (window.IC && window.IC.state && window.IC.state.lang) || "bg";
      document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === cur));
    };

    buildLangSwitcher(rerender);
    if (window.IC && typeof window.IC.on === "function") {
      window.IC.on(what => { if (what === "lang") rerender(); });
    }
    root.addEventListener("click", e => {
      const btn = e && e.target && typeof e.target.closest === "function" ? e.target.closest("[data-brand-inquiry]") : null;
      if (btn) openInquiryForBrand(btn.dataset.brandInquiry);
    });

    rerender();
    window.appReady = true;
    if (window.__bootWatch) clearTimeout(window.__bootWatch);
    const bn = document.getElementById("bootNote");
    if (bn) bn.hidden = true;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  return { getSlug, groupBySeries, renderBrand, renderDirectory, openInquiryForBrand, init };
})();
