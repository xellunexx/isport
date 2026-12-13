/* Concept 4 (monograph) public shell — loaded by feedback.js only when the concept is active.
   1. Static SEO pages (/p/, /brand/, /series/, /cat/, /audience/, /project/) get the same thin header
      and navigation as the app pages (their build-time header is replaced in place).
   2. Consistent mobile/tablet burger menu and desktop/mobile language dropdown across all pages.
   3. Mega menu for the four universes + Производители on every page, fed by data/menu.js + data/brands.js.
   4. Subtle motion only: fade-in on scroll and slow parallax; both off under prefers-reduced-motion.
   Content, routes and app state are untouched. */
(() => {
  const root = document.documentElement;
  if (root.dataset.concept !== "monograph") return;
  const V = "20261129m5";
  const NAV = [
    ["/catalog.html#/c?cat=play", "Игра"], ["/catalog.html#/c?cat=sport", "Спорт"],
    ["/catalog.html#/c?cat=park", "Парк"], ["/catalog.html#/c?cat=flooring", "Настилки"],
    ["/index.html#brands", "Производители"], ["/index.html#aud", "За Кого"],
    ["/projects.html", "Проекти"], ["/uslugi.html", "Услуги"],
    ["/news.html", "Новини"], ["/blog.html", "Блог"],
    ["/about.html", "За нас"], ["/index.html#contacts", "Контакти"],
  ];
  const SECTORS = [
    ["uchilishta", "Училища", "Schools", "Дворове и спортни зони по БДС EN 1176"],
    ["detski-gradini", "Детски градини", "Kindergartens", "Безопасни съоръжения и настилки за най-малките"],
    ["hoteli", "Хотели", "Hotels & Resorts", "Атрактивни площадки и паркови зони за гости"],
    ["obshtini", "Общини", "Municipalities", "Паркове, алеи и обществени пространства до ключ"],
    ["stroiteli", "Строители", "Contractors", "Оборудване и специализирани настилки по проект"],
    ["arhitekti", "Архитекти", "Architects", "Каталог, технически спецификации и чертежи"],
  ];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lang = () => (root.lang === "en" ? "en" : "bg");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ready = fn => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());
  const loadScript = src => new Promise(resolve => {
    const s = document.createElement("script"); s.src = src; s.onload = resolve; s.onerror = resolve; document.head.appendChild(s);
  });
  const ICON_SEARCH = '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="9" cy="9" r="6.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M13.8 13.8 18 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const ICON_TRAY = '<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true"><path d="M3.5 4h2.2l2 11.2a1.6 1.6 0 0 0 1.6 1.3h8.2a1.6 1.6 0 0 0 1.5-1.1l1.6-5.5H6.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="19" r="1.4" fill="currentColor"/><circle cx="16.5" cy="19" r="1.4" fill="currentColor"/></svg>';

  /* ---------- 1. static pages: replace the build-time header with the shared one ---------- */
  function trayCount() {
    try {
      const raw = JSON.parse(localStorage.getItem("ic-tray2") || "[]");
      return Array.isArray(raw) ? raw.length : Object.keys(raw || {}).length;
    } catch (_) { return 0; }
  }
  function staticHeader() {
    if (window.IC_HEADER && window.IC_HEADER.isEnabled && window.IC_HEADER.isEnabled()) return;
    if (root.dataset.shell !== "static" || document.getElementById("hdr")) return;
    const old = document.querySelector("body > .wrap > header");
    const n = trayCount();
    const hdr = document.createElement("header");
    hdr.className = "hdr"; hdr.id = "hdr";
    hdr.innerHTML = `<a class="logo" href="/" aria-label="Инфра Концепт"><img class="logo-img" src="/img/logo-infraconcept.png" alt="Инфра Концепт ООД"></a>
      <nav class="hdr-nav" id="hdrNav" aria-label="Основна навигация">${NAV.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join("")}</nav>
      <div class="hdr-right">
        <a class="hdr-search" href="/catalog.html" aria-label="Търсене">${ICON_SEARCH}</a>
        <a class="tray-btn" href="/catalog.html#inquiry" aria-label="Запитване">${ICON_TRAY}<span class="tray-count"${n ? "" : " hidden"}>${n}</span></a>
        <span class="lang-sw"><button class="on" type="button" aria-pressed="true">БГ</button></span>
        <button class="burger" id="burger" type="button" aria-label="Меню" aria-expanded="false"><span></span><span></span><span></span></button>
      </div>`;
    if (old) old.remove();
    document.body.prepend(hdr);
  }

  /* ---------- 2. mobile/tablet burger + universal language dropdown ---------- */
  function bindHeaderControls() {
    const burger = document.querySelector("#burger, .burger");
    // app.js binds #burger on index.html and catalog.html; bind on all other pages (secondary + static)
    const managedByApp = !!document.getElementById("hero") || !!document.getElementById("grid");
    if (burger && !managedByApp && !burger.__monoBound) {
      burger.__monoBound = true;
      const setOpen = on => {
        document.body.classList.toggle("nav-open", on);
        burger.setAttribute("aria-expanded", String(on));
      };
      burger.addEventListener("click", e => {
        e.stopPropagation();
        setOpen(!document.body.classList.contains("nav-open"));
      });
      document.addEventListener("click", e => {
        if (document.body.classList.contains("nav-open") && !e.target.closest("#burger, .burger")) setOpen(false);
      });
      document.addEventListener("keydown", e => { if (e.key === "Escape") setOpen(false); });
    }
    const nav = document.getElementById("hdrNav");
    if (nav && !nav.__monoClose) {
      nav.__monoClose = true;
      nav.addEventListener("click", e => {
        if (e.target.closest("a") && document.body.classList.contains("nav-open")) {
          document.body.classList.remove("nav-open");
          if (burger) burger.setAttribute("aria-expanded", "false");
        }
      });
    }
    // Language switcher: in monograph only the active button shows until clicked; open dropdown on ANY viewport.
    const sw = document.getElementById("langSw");
    if (sw && !sw.__monoLang) {
      sw.__monoLang = true;
      sw.addEventListener("click", e => {
        const b = e.target.closest("button[data-lang]");
        if (!b) return;
        if (!sw.classList.contains("more-menu")) {
          e.stopImmediatePropagation();
          sw.classList.add("more-menu");
          return;
        }
        sw.classList.remove("more-menu");
      }, true);
      document.addEventListener("click", e => { if (!e.target.closest("#langSw")) sw.classList.remove("more-menu"); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") sw.classList.remove("more-menu"); });
    }
  }

  /* app pages: "#inquiry" (from static pages) opens the persisted inquiry tray */
  function inquiryDeepLink() {
    if (location.hash !== "#inquiry") return;
    const open = () => { const b = document.getElementById("trayBtn"); if (b && window.appReady) b.click(); else setTimeout(open, 150); };
    open();
  }

  /* ---------- 3. mega menu (4 universes + Производители) ---------- */
  function megaCatHtml(cat) {
    const m = window.IC_MENU && IC_MENU.cats[cat];
    if (!m) return "";
    const L = lang(), base = "/catalog.html#/c?cat=" + encodeURIComponent(cat);
    const allLbl = L === "en" ? "All products →" : "Всички продукти →";
    const prodLbl = L === "en" ? "products" : "продукта";
    return `<div class="mega-in">
      <div class="mega-intro">
        <span class="mega-k">${L === "en" ? "Catalog" : "Каталог"} · ${m.n} ${prodLbl}</span>
        <b>${esc(m.label[L])}</b>
        <a class="mega-all" href="${base}">${allLbl}</a>
      </div>
      <ul class="mega-list">${m.purps.map(p => `<li><a href="${base}&purp=${encodeURIComponent(p.id)}"><span>${esc(p.label[L])}</span><i>${p.n}</i></a></li>`).join("")}</ul>
      <figure class="mega-fig"><img src="/${esc(m.img)}" alt="${esc(m.label[L])}" loading="lazy" decoding="async"></figure>
    </div>`;
  }
  function megaBrandsHtml() {
    const brands = window.IC_BRANDS;
    if (!brands) return "";
    const L = lang();
    const entries = Object.entries(brands);
    return `<div class="mega-in mega-in--brands">
      <div class="mega-intro">
        <span class="mega-k">${L === "en" ? "Official distributor · 10 brands" : "Официален дистрибутор · 10 производителя"}</span>
        <b>${L === "en" ? "Manufacturers" : "Производители"}</b>
        <a class="mega-all" href="/index.html#brands">${L === "en" ? "View all partners →" : "Всички партньори →"}</a>
      </div>
      <div class="mega-brands">${entries.map(([slug, b]) => `<a class="mega-brand" href="/brand/${esc(slug)}/">
        <span class="mega-brand-logo"><img src="/img/brands/${esc(slug)}.png" alt="${esc(b.name)}" loading="lazy" onerror="this.remove()"></span>
        <b>${esc(b.name)}</b><small>${esc(b.country)} · ${esc(String(b.est))}</small>
      </a>`).join("")}</div>
    </div>`;
  }
  function megaAudHtml() {
    const L = lang(), isHome = !!document.getElementById("hero");
    const toAud = slug => (isHome ? "#aud/" : "/index.html#aud/") + slug;
    const allHref = isHome ? "#aud" : "/index.html#aud";
    return `<div class="mega-in mega-in--aud">
      <div class="mega-intro">
        <span class="mega-k">${L === "en" ? "Sectors · 6 environments" : "Сектори · 6 среди"}</span>
        <b>${L === "en" ? "Who we build for" : "За Кого"}</b>
        <a class="mega-all" href="${allHref}">${L === "en" ? "All sectors →" : "Всички сектори →"}</a>
      </div>
      <div class="mega-sectors">${SECTORS.map(([slug, bg, en, sub]) => `<a class="mega-sector" href="${toAud(slug)}">
        <b>${esc(L === "en" ? en : bg)}</b><span>${esc(sub)}</span><i>→</i>
      </a>`).join("")}</div>
    </div>`;
  }
  function megaMenu() {
    if (window.IC_HEADER && window.IC_HEADER.isEnabled && window.IC_HEADER.isEnabled()) return;
    const hdr = document.getElementById("hdr");
    if (!hdr || hdr.__mega) return;
    hdr.__mega = true;
    const panel = document.createElement("div");
    panel.className = "mega"; panel.hidden = true; panel.setAttribute("role", "region");
    hdr.appendChild(panel);
    const wide = matchMedia("(min-width: 1241px) and (hover: hover)");
    let current = null, timer = 0;
    const keyOf = a => {
      const href = a.getAttribute("href") || "";
      const m = /[?&]cat=(play|sport|park|flooring)(?:&|$)/.exec(href);
      if (m && !/purp=/.test(href)) return m[1];
      if (/#brands$/.test(href) && window.IC_BRANDS) return "brands";
      if (/#aud$/.test(href)) return "aud";
      return null;
    };
    const close = () => {
      clearTimeout(timer); panel.hidden = true; current = null;
      hdr.querySelectorAll(".hdr-nav a.is-mega").forEach(a => { a.classList.remove("is-mega"); a.setAttribute("aria-expanded", "false"); });
    };
    const open = (a, key) => {
      clearTimeout(timer);
      if (!wide.matches) return;
      const html = key === "brands" ? megaBrandsHtml() : key === "aud" ? megaAudHtml() : megaCatHtml(key);
      if (!html) return;
      if (current !== key) { panel.innerHTML = html; panel.setAttribute("aria-label", a.textContent.trim()); current = key; }
      hdr.querySelectorAll(".hdr-nav a").forEach(x => { const on = x === a; x.classList.toggle("is-mega", on); if (keyOf(x)) x.setAttribute("aria-expanded", String(on)); });
      panel.hidden = false;
    };
    hdr.addEventListener("pointerover", e => {
      const a = e.target.closest(".hdr-nav a");
      if (a) { const k = keyOf(a); if (k) open(a, k); else close(); }
    });
    hdr.addEventListener("focusin", e => {
      const a = e.target.closest(".hdr-nav a"); if (!a) return;
      const k = keyOf(a); if (k) open(a, k); else if (!panel.contains(e.target)) close();
    });
    hdr.addEventListener("pointerleave", () => { timer = setTimeout(close, 180); });
    hdr.addEventListener("pointerenter", () => clearTimeout(timer));
    panel.addEventListener("click", e => { if (e.target.closest("a")) close(); });
    hdr.addEventListener("click", e => { if (e.target.closest(".hdr-nav a")) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) close(); });
    wide.addEventListener("change", close);
  }

  /* ---------- 4. motion: subtle fade-in and slow parallax ---------- */
  const REVEAL = [
    ".sec-head-row", ".hub-sec-head", ".home-map-head", ".home-cat-card", ".home-series-card",
    ".brands-dist", ".brand-tile", ".home-proof-grid>div", ".home-process-grid li",
    ".blog-card", ".home-download-grid>a", ".pd-media", ".pd-body", ".pd-docs", ".pd-rel-i", ".contact-card",
  ].join(",");
  function motion() {
    if (reduced || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
    }), { rootMargin: "0px 0px -6% 0px", threshold: 0.04 });
    const tag = () => document.querySelectorAll(REVEAL).forEach(el => {
      if (el.__reveal) return;
      el.__reveal = true;
      el.classList.add("mono-reveal");
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.96 && r.bottom > 0) el.classList.add("is-in");
      else io.observe(el);
    });
    tag();
    let pending = 0;
    new MutationObserver(() => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; tag(); }); })
      .observe(document.body, { childList: true, subtree: true });

    const heroMedia = document.querySelector(".hero .hero-media");
    let ticking = false;
    const frame = () => {
      ticking = false;
      const y = scrollY;
      if (heroMedia && y < innerHeight * 1.2) {
        heroMedia.style.transform = `translate3d(0, ${(y * 0.18).toFixed(1)}px, 0)`;
      }
      document.querySelectorAll(".home-cat-card img").forEach(img => {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        img.style.transform = `translate3d(0, ${(p * -22).toFixed(1)}px, 0) scale(1.06)`;
      });
    };
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
    frame();
  }

  /* ---------- 5. instant architectural command-bar search ("/" or header icon or Ctrl/Cmd+K) ---------- */
  function commandSearch() {
    if (document.getElementById("cmdSearch")) return;
    let dataLoading = null;
    const ensureData = () => {
      if (window.IC_DATA && window.IC_BRANDS) return Promise.resolve();
      if (!dataLoading) {
        const jobs = [];
        if (!window.IC_DATA) jobs.push(loadScript("/data/catalog.js?v=" + V));
        if (!window.IC_BRANDS) jobs.push(loadScript("/data/brands.js?v=" + V));
        dataLoading = Promise.all(jobs);
      }
      return dataLoading;
    };
    const el = document.createElement("div");
    el.className = "cmd-search";
    el.id = "cmdSearch";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Търсене");
    el.innerHTML = `<div class="cmd-backdrop" data-cmd-close></div>
      <div class="cmd-box">
        <form class="cmd-form" id="cmdForm">
          ${ICON_SEARCH}
          <input id="cmdInput" type="search" autocomplete="off" spellcheck="false" placeholder="Търсете продукт, код (напр. J38450), серия, производител или проект…">
          <kbd class="cmd-kbd">ESC</kbd>
          <button type="button" class="cmd-x" data-cmd-close aria-label="Затвори">×</button>
        </form>
        <div class="cmd-body" id="cmdBody"></div>
      </div>`;
    document.body.appendChild(el);
    const inp = el.querySelector("#cmdInput");
    const body = el.querySelector("#cmdBody");
    const norm = s => String(s || "").toLowerCase();

    function renderResults(raw) {
      const q = norm(raw).trim();
      const L = lang();
      if (!q) {
        const cfgHref = document.getElementById("cfg") ? "#cfg" : "/index.html#cfg";
        body.innerHTML = `<div class="cmd-empty-grid">
          <div>
            <span class="cmd-lbl">${L === "en" ? "Universes" : "Направления"}</span>
            <div class="cmd-quick">
              <a href="/catalog.html#/c?cat=play">${L === "en" ? "Play" : "Игра"}</a>
              <a href="/catalog.html#/c?cat=sport">${L === "en" ? "Sport" : "Спорт"}</a>
              <a href="/catalog.html#/c?cat=park">${L === "en" ? "Park" : "Парк"}</a>
              <a href="/catalog.html#/c?cat=flooring">${L === "en" ? "Flooring" : "Настилки"}</a>
            </div>
          </div>
          <div>
            <span class="cmd-lbl">${L === "en" ? "Popular queries" : "Популярни търсения"}</span>
            <div class="cmd-quick">
              <button type="button" data-cmd-fill="Robinia">Robinia</button>
              <button type="button" data-cmd-fill="Diabolo">Diabolo</button>
              <button type="button" data-cmd-fill="пейка">Пейка</button>
              <button type="button" data-cmd-fill="люлка">Люлка</button>
              <button type="button" data-cmd-fill="Corkeen">Corkeen</button>
              <button type="button" data-cmd-fill="фитнес">Фитнес</button>
            </div>
          </div>
          <div>
            <span class="cmd-lbl">${L === "en" ? "Interactive 3D Studio" : "Интерактивно 3D студио"}</span>
            <a class="cmd-studio-cta" href="${cfgHref}" data-open-cfg="open_park"><b>${L === "en" ? "Design Your Own — 3D Configurator" : "Направи си сам — 3D Конфигуратор"}</b><span>${L === "en" ? "Plan courts, parks & 623 real 3D models live →" : "Планирайте игрище или парк с 623 реални 3D модела →"}</span></a>
          </div>
        </div>`;
        return;
      }
      const tokens = q.split(/\s+/).filter(Boolean);
      const matchAll = hay => tokens.every(tk => hay.includes(tk));
      const prods = ((window.IC_DATA && IC_DATA.products) || []).filter(p => {
        const b = (window.IC_BRANDS && IC_BRANDS[p.brand] && IC_BRANDS[p.brand].name) || p.brand || "";
        const hay = norm(`${p.n} ${p.code || ""} ${b} ${p.sname || ""} ${p.series || ""} ${p.purp || ""}`);
        return matchAll(hay);
      });
      const serMap = new Map();
      prods.forEach(p => {
        if (p.series && p.sname && !serMap.has(p.series)) serMap.set(p.series, { slug: p.series, name: p.sname, n: 0 });
        if (p.series && serMap.has(p.series)) serMap.get(p.series).n++;
      });
      const brands = Object.entries(window.IC_BRANDS || {}).filter(([slug, b]) => matchAll(norm(`${slug} ${b.name} ${b.country} ${b.d && b.d.bg}`))).slice(0, 4);
      const projs = ((window.IC_DATA && IC_DATA.facilities) || []).map((f, i) => ({ f, i })).filter(({ f }) => matchAll(norm(`${f.t} ${f.loc || ""}`))).slice(0, 4);
      const series = [...serMap.values()].slice(0, 5);

      if (!prods.length && !brands.length && !projs.length) {
        body.innerHTML = `<p class="cmd-none">${L === "en" ? "No matches for" : "Няма резултати за"} „${esc(raw)}“.</p>`;
        return;
      }
      body.innerHTML = `<div class="cmd-cols">
        <div class="cmd-col-main">
          <div class="cmd-head-row"><span class="cmd-lbl">${L === "en" ? "Products" : "Продукти"} (${prods.length})</span>
            ${prods.length ? `<a class="cmd-all" href="/catalog.html#/c?q=${encodeURIComponent(raw.trim())}">${L === "en" ? "View all in catalog →" : "Всички в каталога →"}</a>` : ""}
          </div>
          <div class="cmd-prod-list">${prods.slice(0, 6).map(p => {
            const b = (window.IC_BRANDS && IC_BRANDS[p.brand] && IC_BRANDS[p.brand].name) || p.brand || "";
            const rawImg = (p.img && p.img[0]) || "";
            const src = rawImg ? (rawImg.startsWith("/") ? rawImg : "/" + rawImg) : "";
            return `<a class="cmd-prod" href="/product.html?p=${encodeURIComponent(p.id)}">
              ${src ? `<img src="${esc(src)}" alt="" decoding="async">` : `<span class="cmd-prod-ph"></span>`}
              <span><b>${esc(p.n)}</b><small>${esc([p.code, b, p.sp && p.sp.d].filter(Boolean).join(" · "))}</small></span>
              <i>→</i>
            </a>`;
          }).join("")}</div>
        </div>
        <div class="cmd-col-side">
          ${series.length ? `<span class="cmd-lbl">${L === "en" ? "Series" : "Серии"}</span>
            <div class="cmd-side-list">${series.map(s => `<a href="/catalog.html#/c?series=${encodeURIComponent(s.slug)}"><span>${esc(s.name)}</span><i>${s.n}</i></a>`).join("")}</div>` : ""}
          ${brands.length ? `<span class="cmd-lbl">${L === "en" ? "Manufacturers" : "Производители"}</span>
            <div class="cmd-side-list">${brands.map(([slug, b]) => `<a href="/brand/${esc(slug)}/"><span>${esc(b.name)}</span><i>${esc(b.country)}</i></a>`).join("")}</div>` : ""}
          ${projs.length ? `<span class="cmd-lbl">${L === "en" ? "Projects" : "Реализирани проекти"}</span>
            <div class="cmd-side-list">${projs.map(({ f, i }) => `<a href="/projects.html" data-cmd-proj="${i}"><span>${esc(f.t)}</span><i>→</i></a>`).join("")}</div>` : ""}
        </div>
      </div>`;
    }

    const close = () => { el.hidden = true; document.body.style.overflow = ""; };
    const open = () => {
      el.hidden = false;
      document.body.style.overflow = "hidden";
      renderResults(inp.value);
      inp.focus();
      inp.select();
      ensureData().then(() => { if (!el.hidden) renderResults(inp.value); });
    };
    el.addEventListener("click", e => {
      if (e.target.closest("[data-cmd-close]")) { close(); return; }
      const fill = e.target.closest("[data-cmd-fill]");
      if (fill) { inp.value = fill.dataset.cmdFill; renderResults(inp.value); inp.focus(); return; }
      const proj = e.target.closest("[data-cmd-proj]");
      if (proj && window.ICO && ICO.projectView && document.getElementById("projModal")) {
        e.preventDefault(); close(); ICO.projectView(Number(proj.dataset.cmdProj)); return;
      }
      if (e.target.closest("a[data-open-cfg]")) { close(); return; }
      if (e.target.closest("a")) close();
    });
    el.querySelector("#cmdForm").addEventListener("submit", e => {
      e.preventDefault();
      const first = body.querySelector(".cmd-prod");
      const q = inp.value.trim();
      close();
      if (first) location.assign(first.getAttribute("href"));
      else if (q) location.assign("/catalog.html#/c?q=" + encodeURIComponent(q));
    });
    let deb = 0;
    inp.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(() => renderResults(inp.value), 90); });

    // Intercept header search button + "/" + Ctrl/Cmd+K everywhere under monograph
    document.addEventListener("click", e => {
      const btn = e.target.closest("#hdrSearch, .hdr-search");
      if (!btn) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      open();
    }, true);
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !el.hidden) { close(); return; }
      const typing = /input|textarea|select/i.test((document.activeElement && document.activeElement.tagName) || "");
      if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        open();
      }
    }, true);
  }

  ready(() => {
    staticHeader();
    bindHeaderControls();
    inquiryDeepLink();
    const tasks = [];
    if (!window.IC_MENU) tasks.push(loadScript("/data/menu.js?v=" + V));
    if (!window.IC_BRANDS) tasks.push(loadScript("/data/brands.js?v=" + V));
    Promise.all(tasks).then(megaMenu);
    commandSearch();
    motion();
  });
})();
