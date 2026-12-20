/* app.js — bootstrap: i18n runtime, hero, sections, deck/grid wiring, shortcuts. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const { t: I18N } = window.IC_I18N;
  window.ICT = function (key) {
    const lang = IC.state.lang;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };

  const CAT = () => !!document.getElementById("grid");
  const set = (sel, txt) => { const el = $(sel); if (el) el.textContent = txt; };

  /* ---------- static chrome text ---------- */
  function applyI18n() {
    const T = ICT;
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T($("#heroTitle") ? "promise" : "menu_catalog")}`;
    if ($("#heroTitle")) {
      const mono = document.documentElement.dataset.concept === "monograph";
      const subP = T("promise").split(". ");
      $("#heroTitle").innerHTML = mono
        ? (IC.state.lang === "bg" ? "Пространства за игра,<br>спорт и градски живот." : "Spaces for play,<br>sport and civic life.")
        : esc(subP[0] || "") + ".<br><em>" + esc(subP.slice(1).join(". ") || "") + "</em>";
      set("#heroSub", T("promise_sub"));
      $("#heroKicker").textContent = IC.state.lang === "bg" ? "Инфра Концепт — пространства за игра, спорт и отдих, от 2008" : T("site") + " — spaces for play, sport and leisure, since 2008";
    }
    if (CAT()) {
      set("#deckTitle", T("menu_catalog"));
      // (Филтри drawer button retired — flat filters are always visible)
      const si = $("#searchInput"); if (si) si.placeholder = T("search_ph");
      set("#sortLbl", T("sort"));
      const ss = $("#sortSel"); if (ss) ["rel", "name", "brand"].forEach(v => { const o = ss.querySelector(`option[value=${v}]`); if (o) o.textContent = T("sort_" + v); });
      set("#emptyT", T("no_results")); set("#emptyD", T("no_results_hint")); set("#emptyReset", T("reset"));
    }
    if ($("#howT")) {
      $("#howT").textContent = T("how_t");
      for (const i of [1, 2, 3]) { $("#how" + i + "T").textContent = T("how" + i + "_t"); $("#how" + i + "D").textContent = T("how" + i + "_d"); }
    }
    const isMono = document.documentElement.dataset.concept === "monograph";
    set("#audK", T("menu_aud"));
    set("#audT", isMono ? (IC.state.lang === "bg" ? "Вие сте ..." : "You are …") : T("menu_aud"));
    set("#audD", isMono ? "" : T("au_d"));
    set("#brandsT", T("brands_t")); set("#brandsD", T("brands_d"));
    const isBg = IC.state.lang === "bg";
    set("#brandsKicker", T("site") + " · " + T("menu_brands"));
    set("#homeCatsK", T("menu_catalog"));
    set("#homeCatsT", T("home_cats_t"));
    set("#homeCatsD", T("cat_hero_d"));
    set("#homeProjK", T("home_proj_k"));
    set("#homeProjT", T("home_proj_t"));
    set("#homeProjD", T("proj_d"));
    set("#homeProjAll", (isBg ? "Всички проекти" : T("menu_projects")) + " →");
    set("#homeAboutK", T("cert") + " · 2008");
    set("#aboutT", T("about_t")); set("#aboutD", T("about_d"));
    set("#homeAboutCta", T("menu_about") + " →");
    if (!isBg) {
      set("#hc1", "Quality management"); set("#hc2", "Environmental management");
      set("#hc3", "Occupational health & safety"); set("#hc4", "Bulgarian Chamber of Builders");
    } else {
      set("#hc1", "Управление на качеството"); set("#hc2", "Управление на околната среда");
      set("#hc3", "Здраве и безопасност при работа"); set("#hc4", "Камара на строителите в България");
    }
    const monoNews = document.documentElement.dataset.concept === "monograph" && window.IC_NEWS && IC_NEWS.length;
    set("#homeNewsK", monoNews ? (isBg ? "Фирмени новини" : "Company news") : T("menu_blog"));
    set("#homeNewsAll", (isBg ? "Всички новини" : (monoNews ? T("menu_news") : T("menu_blog"))) + " →");
    const hna = $("#homeNewsAll");
    if (hna && monoNews) hna.setAttribute("href", "news.html");
    set("#contactsT", T("contacts_t"));
    set("#trayT", T("tray_title")); set("#trayNote", T("tray_note"));
    set("#traySend", T("send")); set("#trayCopy", T("copy"));
    const exb = $("#trayExport"); if (exb) exb.textContent = T("export_json");
    const tn = $("#trayName"), te = $("#trayEmail"), tm = $("#trayMsg");
    if (tn) tn.placeholder = T("fname"); if (te) te.placeholder = T("femail"); if (tm) tm.placeholder = T("fmsg");
    const lb = document.querySelector(".live-btn-t"); if (lb) lb.textContent = T("live_btn");
    const diyh = $("#diyOpenHero"); if (diyh) diyh.textContent = T("diy_btn");
    const admB = $("#adminBtn"); if (admB) admB.title = T("admin_t");
    const trCl = $("#trayClear"); if (trCl) trCl.textContent = T("tray_clear");
    const emptLast = $("#emptyLast"); if (emptLast) emptLast.textContent = T("empty_remove_last");
    const ht = $("#heroTrust"); if (ht) ht.textContent = T("trust_line");
    const cb = $("#chatBtn"); if (cb) { cb.title = (window.IC_ASSIST ? IC_ASSIST.name : "Площадко"); const cn = $("#chatName"); if (cn && window.IC_ASSIST) cn.textContent = IC_ASSIST.name; const ci = $("#chatInput"); if (ci) ci.placeholder = T("menu_catalog") + " · " + (window.IC_ASSIST ? IC_ASSIST.name : "") + "…"; }
    set("#footNote", T("foot_note"));
    const em = $("#empty"); if (em) em.hidden = true;
    buildNav();
    if ($("#heroStats")) heroStats();
    if ($("#homeCatsGrid")) renderHomeCats();
    if ($("#audGrid")) { renderAudiences(); const m = location.hash.match(/^#aud\/([a-z0-9-]+)/); if (m) renderAudView(m[1]); }
    if ($("#homeProjGrid")) renderHomeProjects();
    if ($("#homeSeriesGrid")) renderHomeSeries();
    if ($("#homeMapCanvas")) renderHomeMap();
    if ($("#homeProof")) renderHomeProof();
    if ($("#brandsGrid")) renderBrands();
    if ($("#homeNewsGrid")) renderHomeNews();
    if ($("#contactsGrid")) renderContacts();
    syncHomeHub();
    // lang pills state
    document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === IC.state.lang));
  }

  function buildNav() {
    const nav = $("#hdrNav");
    if (!nav) return;
    if (window.IC_HEADER && window.IC_HEADER.isEnabled && window.IC_HEADER.isEnabled()) {
      window.IC_HEADER.mount(document.getElementById("hdr"));
      return;
    }
    const mono = document.documentElement.dataset.concept === "monograph";
    const isHome = !!$("#hero");
    const toHome = h => isHome ? h : "index.html" + h;
    const links = mono
      ? [
        ["catalog.html#/c?cat=play", ICT("cat_play")],
        ["catalog.html#/c?cat=sport", ICT("cat_sport")],
        ["catalog.html#/c?cat=park", ICT("cat_park")],
        ["catalog.html#/c?cat=flooring", ICT("cat_flooring")],
        ["catalog.html#/c?cat=pieto", ICT("cat_pieto")],
        [toHome("#brands"), IC.state.lang === "bg" ? "Производители" : ICT("menu_brands")],
        [toHome("#aud"), ICT("menu_aud")],
        ["projects.html", ICT("menu_projects")],
        ["uslugi.html", ICT("menu_services")],
        ["news.html", ICT("menu_news")],
        ["blog.html", ICT("menu_blog")],
        ["about.html", ICT("menu_about")],
        [toHome("#contacts"), ICT("menu_contacts")],
      ]
      : [["catalog.html", ICT("menu_catalog")], [toHome("#aud"), ICT("menu_aud")], ["projects.html", ICT("menu_projects")], ["uslugi.html", ICT("menu_services")], [toHome("#brands"), ICT("menu_brands")], ["about.html", ICT("menu_about")], ["blog.html", ICT("menu_blog")], ["news.html", ICT("menu_news")], [toHome("#contacts"), ICT("menu_contacts")]];
    nav.innerHTML = links.map(([h, label]) => `<a href="${h}"${h[0] === "#" ? ` data-nav="${h.slice(1)}"` : ""}>${esc(label)}</a>`).join("");
  }

  function heroStats() {
    const P = IC.products.length;
    const brands = Object.values(IC_BRANDS).filter(b => b && b.enabled !== false).length;
    const series = new Set(IC.products.map(p => p.series).filter(Boolean)).size;
    $("#heroStats").innerHTML = [
      [P.toLocaleString(IC.state.lang), "stat_products"],
      [brands, "stat_brands"], [series, "stat_series"], ["17+", "stat_years"],
    ].map(([v, k]) => `<div class="st"><b>${esc(String(v))}</b><span>${esc(ICT(k))}</span></div>`).join("");
  }

  /* ---------- infraconcept.bg landing sections in the new design system ---------- */
  const HOME_CATS = [
    { id: "play", img: "img/fac/hotel-voya-beach_1.webp" },
    { id: "sport", img: "img/fac/sportno-igrishte-ou-hristo-botev_1.webp" },
    { id: "park", img: "img/fac/prostranstvo-za-otdih-igri-i-sport_1.webp" },
    { id: "flooring", img: "img/fac/podmyana-na-nastilka-na-igrishte_1.webp" },
    { id: "pieto", img: "img/p/pieto-classic-blue.webp" },
  ];
  function renderHomeCats() {
    const el = $("#homeCatsGrid");
    if (!el) return;
    el.innerHTML = HOME_CATS.map(c => {
      const n = IC.countFor("cat", c.id);
      // one-line sub-list: the universe's four largest real sub-categories
      const purps = new Map();
      IC.products.forEach(p => { if (p.cat === c.id) purps.set(p.purp, (purps.get(p.purp) || 0) + 1); });
      const sub = [...purps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => ICT("p_" + id)).join(" · ");
      return `<button type="button" class="ab-do-card home-cat-card" data-home-cat="${c.id}">
        <img src="${esc(c.img)}" alt="${esc(ICT("cat_" + c.id))}" decoding="async">
        <span class="pg-scrim" aria-hidden="true"></span>
        <span class="home-cat-cnt">${n} ${esc(ICT("results"))}</span>
        <span class="ab-do-cap"><b>${esc(ICT("cat_" + c.id))}</b><span>${esc(ICT("catd_" + c.id))}</span><small class="home-cat-sub">${esc(sub)}</small><i>→</i></span>
      </button>`;
    }).join("");
    if (!el.__bound) {
      el.__bound = true;
      el.addEventListener("click", e => {
        const b = e.target.closest("[data-home-cat]");
        if (b) location.assign("catalog.html#/c?cat=" + encodeURIComponent(b.dataset.homeCat));
      });
    }
  }
  function renderHomeProjects() {
    const el = $("#homeProjGrid");
    if (!el) return;
    const facs = (IC_DATA.facilities || []).map((f, i) => ({ f, i })).filter(x => x.f.img).slice(0, 6);
    el.innerHTML = facs.map(({ f, i }) => `
      <button type="button" class="pg-card home-proj-card" data-proj="${i}" aria-label="${esc(f.t)}">
        <img src="${esc(f.img)}" alt="${esc(f.t)}" loading="lazy" decoding="async">
        <span class="pg-scrim" aria-hidden="true"></span>
        <span class="pg-cap"><span class="pg-name">${esc(f.t)}</span>${f.loc ? `<span class="pg-loc">${esc(f.loc)}</span>` : ""}</span>
      </button>`).join("");
    if (!el.__bound) {
      el.__bound = true;
      el.addEventListener("click", e => {
        const b = e.target.closest("[data-proj]");
        if (b && window.ICO && ICO.projectView) ICO.projectView(parseInt(b.dataset.proj, 10));
      });
    }
  }
  const NEWS_CATS_BG = { other: "Други", projects: "Нови обекти", products: "Нови продукти", partners: "Партньорства", events: "Събития" };
  const NEWS_CATS_EN = { other: "News", projects: "Projects", products: "Products", partners: "Partnerships", events: "Events" };
  function fmtIsoDate(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d || "");
  }
  function renderHomeNews() {
    const el = $("#homeNewsGrid");
    if (!el) return;
    const mono = document.documentElement.dataset.concept === "monograph";
    if (mono && window.IC_NEWS && IC_NEWS.length) {
      const catMap = IC.state.lang === "bg" ? NEWS_CATS_BG : NEWS_CATS_EN;
      const items = IC_NEWS.slice(0, 3);
      el.innerHTML = items.map(n => `
        <a class="blog-card" href="${esc(n.link || "news.html")}" ${n.link && /^https?:/.test(n.link) ? 'target="_blank" rel="noopener"' : ""}>
          ${n.img ? `<img src="${esc(n.img)}" alt="${esc(n.t)}" loading="lazy" decoding="async">` : ""}
          <div class="bc-body">
            <span class="bc-meta">${esc(fmtIsoDate(n.d))}${n.cat && catMap[n.cat] ? ` · ${esc(catMap[n.cat])}` : ""}</span>
            <span class="bc-title">${esc(n.t)}</span>
          </div>
        </a>`).join("");
      return;
    }
    const posts = (window.IC_POSTS || []).slice(0, 3);
    el.innerHTML = posts.map(p => `
      <a class="blog-card" href="${esc(p.link)}" target="_blank" rel="noopener">
        ${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.title)}" loading="lazy" decoding="async">` : ""}
        <div class="bc-body">
          <span class="bc-meta">${esc(p.date)}</span>
          <span class="bc-title">${esc(p.title)}</span>
          ${p.excerpt ? `<span class="bc-exc">${esc(p.excerpt)}…</span>` : ""}
        </div>
      </a>`).join("");
  }

  function renderHomeSeries() {
    const el = $("#homeSeriesGrid");
    if (!el) return;
    const groups = new Map();
    IC.products.filter(p => p.img && p.img[0] && (p.sname || p.series)).forEach(p => {
      const key = p.sname || p.series;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    const mono = document.documentElement.dataset.concept === "monograph";
    const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    let picks;
    if (mono) {
      // Iconic named series first (clean short editorial titles like Solo, Robinia, Kanopé, Diabolo, Climboo, Пейки Fulco)
      const isGeneric = name => /^сери[яи]\s/i.test(name) || /[mм]ногофункционални/i.test(name);
      const named = sorted.filter(([name]) => !isGeneric(name));
      const byBrand = new Map();
      named.forEach(([name, list]) => {
        const b = list[0].brand;
        if (!byBrand.has(b)) byBrand.set(b, [name, list]);
      });
      picks = [...byBrand.values()];
      for (const entry of named) {
        if (picks.length >= 6) break;
        if (!picks.some(([n]) => n === entry[0])) picks.push(entry);
      }
      picks = picks.slice(0, 6);
    } else {
      const byBrand = new Map();
      sorted.forEach(([name, list]) => {
        const brand = list[0].brand;
        if (!byBrand.has(brand)) byBrand.set(brand, [name, list]);
      });
      picks = [...byBrand.values()].slice(0, 3);
    }
    const isBg = IC.state.lang === "bg";
    el.innerHTML = picks.map(([name, products]) => {
      const p = products[0], brand = IC_BRANDS[p.brand] || {};
      let story;
      if (mono) {
        // facts only — derived from the series' own products, no invented copy
        const ages = products.filter(x => x.age).map(x => x.age);
        const lo = ages.length ? Math.min(...ages.map(a => a[0])) : null, hi = ages.length ? Math.max(...ages.map(a => a[1])) : null;
        const count = list => { const m = new Map(); list.forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k); };
        const purps = count(products.map(x => x.purp)).slice(0, 3).map(id => ICT("p_" + id));
        const mats = count(products.flatMap(x => x.mats || [])).slice(0, 3).map(id => ICT("mat_" + id));
        const ageUnit = String(ICT("age_years")).replace(/\.+$/, "");
        story = [
          purps.length ? purps.join(", ") + "." : "",
          lo != null ? `${ICT("ageLbl")}: ${lo}${hi >= 99 ? "+" : "–" + hi} ${ageUnit}.` : "",
          mats.length ? `${mats.join(", ")}.` : "",
        ].filter(Boolean).join(" ");
      } else {
        story = (brand.d && (brand.d[IC.state.lang] || brand.d.bg || brand.d.en)) || "";
      }
      const claim = mono ? `${brand.name || p.brand} · ${ICT("cat_" + p.cat)} · ${products.length} ${ICT("results")}` : ICT("cat_" + p.cat);
      const ctaLbl = isBg ? "Разгледай серията →" : "Explore series →";
      return `<a class="home-series-card" href="catalog.html#/c?series=${encodeURIComponent(p.series || "")}">
        <span class="home-series-media"><img src="${esc(p.img[0])}" alt="${esc(name)}" loading="lazy" decoding="async"></span>
        <span class="home-series-copy"><small>${mono ? esc(brand.name || p.brand) : `${esc(brand.name || p.brand)} · ${products.length} ${esc(ICT("results"))}`}</small>
        <b>${esc(name)}</b><em>${esc(claim)}</em><p>${esc(story)}</p><i>${ctaLbl}</i></span>
      </a>`;
    }).join("");
  }

  // [label, matcher on project location/title/url-path, latitude, longitude] — real city coordinates,
  // projected by data/bg-map.js (Natural Earth outline) so pins and border share one frame.
  const MAP_CITIES = [
    ["Бургас", /бургас|меден рудник|burgas/i, 42.504, 27.462],
    ["София", /софия|green district|175|слънчеви лъчи/i, 42.698, 23.322],
    ["Поморие", /поморие|санаториум/i, 42.563, 27.641],
    ["Ямбол", /ямбол/i, 42.484, 26.503],
    ["Пловдив", /пловдив|първомай|катуница|поповица/i, 42.135, 24.745],
    ["Монтана", /монтана|медковец/i, 43.409, 23.225],
    ["Русе", /русе/i, 43.856, 25.971],
    ["Несебър", /несебър|свети влас|оризаре|барсело/i, 42.659, 27.736],
    ["Пазарджик", /пазарджик|звънчиево/i, 42.193, 24.333],
    ["Айтос", /айтос|сунгурларе|люляково/i, 42.700, 27.250],
    ["Исперих", /исперих/i, 43.717, 26.826],
    ["Крумовград", /крумовград/i, 41.471, 25.655],
    ["Могилово", /могилово/i, 42.270, 25.330],
    ["Шумен", /шумен|боян/i, 43.516, 26.890],
  ];
  /* proof strip — every number comes from data, never typed into the page */
  const FOUNDED = 2008;
  function renderHomeProof() {
    const years = new Date().getFullYear() - FOUNDED;
    const products = IC.products.length;
    const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    set("#proofYears", String(years));
    set("#proofYearsL", IC.state.lang === "bg" ? `години · от ${FOUNDED}` : `years · since ${FOUNDED}`);
    set("#proofProjects", String((IC_DATA.facilities || []).length));
    set("#proofProducts", `${String(Math.floor(products / 100) * 100).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")}+`);
  }
  const MAP_TYPES = { play: "Игра", sport: "Спорт", park: "Парк", urban: "Градска среда", other: "Други" };
  let homeMapBound = false;
  function detectProjectBrand(f) {
    const urlPath = (f.url || "").replace(/^https?:\/\/[^/]+/, "");
    const hay = `${f.t || ""} ${f.loc || ""} ${urlPath}`.toLowerCase();
    if (/proludic/.test(hay)) return "proludic";
    if (/vinci/.test(hay)) return "vinci";
    if (/fulco/.test(hay)) return "fulco";
    if (/3dprogram|3d\s|3д\s|3d-rubber/.test(hay)) return "3dprogram";
    if (/polfisan/.test(hay)) return "polfisan";
    if (/hard body|hbh/.test(hay)) return "hbh";
    if (/innoflex/.test(hay)) return "innoflex";
    if (/corkeen/.test(hay)) return "corkeen";
    if (/epoxy|епоксид|полиуретан|\bpu\b|poliurea/.test(hay)) return "epoxy";
    if (/инфра концепт|infraplay/.test(hay)) return "infra";
    return "";
  }
  /* Fit the map stage (exact W:H box) inside the canvas, then separate overlapping markers: each marker keeps
     its true geographic anchor (dataset.x/y in % of the stage); markers that would overlap are pushed apart in
     pixel space and joined to their anchor by a thin leader line. Runs again whenever the canvas resizes. */
  function layoutHomeMap(canvas, M) {
    const stage = canvas.querySelector(".bg-map-stage");
    if (!stage) return;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const k = Math.min((cw * 0.92) / M.W, (ch * 0.9) / M.H);
    const sw = M.W * k, sh = M.H * k;
    stage.style.width = sw + "px";
    stage.style.height = sh + "px";
    const path = stage.querySelector(".bg-map-shape path");
    const canHit = !!(path && typeof path.isPointInFill === "function" && typeof DOMPoint === "function");
    const isInsideWithPad = (vx, vy, pad) => {
      if (!canHit) return true;
      if (!path.isPointInFill(new DOMPoint(vx, vy))) return false;
      if (pad <= 0) return true;
      for (let a = 0; a < 8; a++) {
        const ang = a * Math.PI / 4;
        if (!path.isPointInFill(new DOMPoint(vx + Math.cos(ang) * pad, vy + Math.sin(ang) * pad))) return false;
      }
      return true;
    };
    const clampInside = (vx, vy, pad) => {
      if (!canHit || isInsideWithPad(vx, vy, pad)) return [vx, vy];
      for (const curPad of [pad, Math.max(0, pad * 0.55), 0]) {
        for (let rad = 2; rad <= 120; rad += 3) {
          for (let a = 0; a < 24; a++) {
            const tx = vx + rad * Math.cos(a * Math.PI / 12);
            const ty = vy + rad * Math.sin(a * Math.PI / 12);
            if (isInsideWithPad(tx, ty, curPad)) return [tx, ty];
          }
        }
      }
      return [vx, vy];
    };
    const pins = [...stage.querySelectorAll(".home-map-pin")].map(el => {
      const rPx = Math.max(el.offsetWidth, el.offsetHeight) / 2 + 3;
      const padSvg = Math.max(12, rPx / k + 4);
      let vx = (parseFloat(el.dataset.x) / 100) * M.W, vy = (parseFloat(el.dataset.y) / 100) * M.H;
      [vx, vy] = clampInside(vx, vy, padSvg);
      el.dataset.ax = (vx / M.W * 100).toFixed(3);
      el.dataset.ay = (vy / M.H * 100).toFixed(3);
      const ax = (vx / M.W) * sw, ay = (vy / M.H) * sh;
      return { el, ax, ay, x: ax, y: ay, r: rPx, padSvg };
    });
    for (let it = 0; it < 80; it++) {
      let moved = false;
      for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) {
        const a = pins[i], b = pins[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        const need = a.r + b.r;
        if (d >= need) continue;
        if (d < 0.01) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
        const push = need - d, wa = b.r / (a.r + b.r), wb = a.r / (a.r + b.r); // bigger marker moves less
        a.x -= (dx / d) * push * wa; a.y -= (dy / d) * push * wa;
        b.x += (dx / d) * push * wb; b.y += (dy / d) * push * wb;
        moved = true;
      }
      // Keep every pushed marker & cluster circle strictly inside the Bulgaria outline
      if (canHit) {
        for (const p of pins) {
          const vx = (p.x / sw) * M.W, vy = (p.y / sh) * M.H;
          if (!isInsideWithPad(vx, vy, p.padSvg)) {
            const [cx, cy] = clampInside(vx, vy, p.padSvg);
            p.x = (cx / M.W) * sw;
            p.y = (cy / M.H) * sh;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
    const lines = [];
    pins.forEach(p => {
      p.el.style.left = ((p.x / sw) * 100).toFixed(3) + "%";
      p.el.style.top = ((p.y / sh) * 100).toFixed(3) + "%";
      if (Math.hypot(p.x - p.ax, p.y - p.ay) > 2) {
        lines.push(`<line x1="${p.ax.toFixed(1)}" y1="${p.ay.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}"/><circle cx="${p.ax.toFixed(1)}" cy="${p.ay.toFixed(1)}" r="2.5"/>`);
      }
    });
    const lead = stage.querySelector(".bg-map-leaders");
    if (lead) { lead.setAttribute("viewBox", `0 0 ${sw} ${sh}`); lead.innerHTML = lines.join(""); }
  }

  function renderHomeMap() {
    const canvas = $("#homeMapCanvas"), list = $("#homeMapList");
    if (!canvas || !list) return;
    const tags = window.IC_PROJECT_TAGS || {};
    const rows = (IC_DATA.facilities || []).map((f, i) => {
      const urlPath = (f.url || "").replace(/^https?:\/\/[^/]+/, "");
      const city = MAP_CITIES.find(([, re]) => re.test(`${f.loc || ""} ${f.t || ""} ${urlPath}`));
      return { f, i, city, type: (tags[i] || ["other"])[0], brand: detectProjectBrand(f) };
    }).filter(r => r.city);
    const citySel = $("#mapCity"), typeSel = $("#mapType"), brandSel = $("#mapBrand");
    if (!homeMapBound) {
      [...new Set(rows.map(r => r.city[0]))].sort((a, b) => a.localeCompare(b, "bg")).forEach(v => citySel.insertAdjacentHTML("beforeend", `<option>${esc(v)}</option>`));
      [...new Set(rows.map(r => r.type))].sort().forEach(v => typeSel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}">${esc(MAP_TYPES[v] || v)}</option>`));
      [...new Set(rows.map(r => r.brand).filter(Boolean))].sort().forEach(v => brandSel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}">${esc((IC_BRANDS[v] || {}).name || v)}</option>`));
      [citySel, typeSel, brandSel].forEach(s => s.addEventListener("change", renderHomeMap));
      let cardEl = null, cardLock = false, cardItems = [], cardIdx = 0, cardAnchorEl = null, cardRaf = 0;
      const ensureCard = () => {
        if (cardEl && canvas.contains(cardEl)) return cardEl;
        cardEl = document.createElement("div");
        cardEl.className = "bg-map-card3d";
        cardEl.hidden = true;
        cardEl.innerHTML =
          '<div class="bgc-tether" aria-hidden="true"></div>' +
          '<div class="bgc-tilt">' +
            '<div class="bgc-stack bgc-stack-2" aria-hidden="true"></div>' +
            '<div class="bgc-stack bgc-stack-1" aria-hidden="true"></div>' +
            '<div class="bgc-face">' +
              '<button type="button" class="bgc-close" aria-label="Затвори">×</button>' +
              '<div class="bgc-media"><img class="bgc-img" alt=""><div class="bgc-glare" aria-hidden="true"></div><span class="bgc-badge"></span></div>' +
              '<div class="bgc-body">' +
                '<b class="bgc-title"></b>' +
                '<div class="bgc-foot">' +
                  '<div class="bgc-nav">' +
                    '<button type="button" class="bgc-prev" aria-label="Предишен">‹</button>' +
                    '<span class="bgc-count"></span>' +
                    '<button type="button" class="bgc-next" aria-label="Следващ">›</button>' +
                  '</div>' +
                  '<button type="button" class="bgc-open">Отвори →</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';
        canvas.appendChild(cardEl);
        cardEl.querySelector(".bgc-close").addEventListener("click", ev => { ev.stopPropagation(); hideCard(true); });
        cardEl.querySelector(".bgc-prev").addEventListener("click", ev => {
          ev.stopPropagation();
          if (!cardItems.length) return;
          cardIdx = (cardIdx - 1 + cardItems.length) % cardItems.length;
          paintCard(true);
        });
        cardEl.querySelector(".bgc-next").addEventListener("click", ev => {
          ev.stopPropagation();
          if (!cardItems.length) return;
          cardIdx = (cardIdx + 1) % cardItems.length;
          paintCard(true);
        });
        cardEl.querySelector(".bgc-open").addEventListener("click", ev => {
          ev.stopPropagation();
          const cur = cardItems[cardIdx];
          if (cur && window.ICO && ICO.projectView) ICO.projectView(cur.i);
        });
        cardEl.querySelector(".bgc-media").addEventListener("click", ev => {
          ev.stopPropagation();
          const cur = cardItems[cardIdx];
          if (cur && window.ICO && ICO.projectView) ICO.projectView(cur.i);
        });
        const tilt = cardEl.querySelector(".bgc-tilt");
        cardEl.addEventListener("pointermove", ev => {
          if (cardRaf) return;
          cardRaf = requestAnimationFrame(() => {
            cardRaf = 0;
            const r = tilt.getBoundingClientRect();
            if (!r.width || !r.height) return;
            const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
            const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
            const rx = ((0.5 - py) * 16).toFixed(2);
            const ry = ((px - 0.5) * 18).toFixed(2);
            tilt.style.setProperty("--rx", rx + "deg");
            tilt.style.setProperty("--ry", ry + "deg");
            tilt.style.setProperty("--gx", (px * 100).toFixed(1) + "%");
            tilt.style.setProperty("--gy", (py * 100).toFixed(1) + "%");
          });
        });
        cardEl.addEventListener("pointerleave", () => {
          tilt.style.setProperty("--rx", "0deg");
          tilt.style.setProperty("--ry", "0deg");
        });
        return cardEl;
      };
      const paintCard = (flip = false) => {
        const el = ensureCard();
        const cur = cardItems[cardIdx];
        if (!cur) return;
        const multi = cardItems.length > 1;
        el.classList.toggle("is-stack", multi);
        const face = el.querySelector(".bgc-face");
        if (flip) {
          face.classList.remove("is-flip");
          void face.offsetWidth;
          face.classList.add("is-flip");
        }
        const img = el.querySelector(".bgc-img");
        img.src = cur.f.img || "";
        img.alt = cur.f.t || "";
        el.querySelector(".bgc-badge").textContent = `${cur.city[0]} · ${MAP_TYPES[cur.type] || cur.type}`;
        el.querySelector(".bgc-title").textContent = cur.f.t || "";
        el.querySelector(".bgc-nav").hidden = !multi;
        el.querySelector(".bgc-count").textContent = `${cardIdx + 1} / ${cardItems.length}`;
      };
      const placeCard = (pinEl) => {
        const el = ensureCard();
        const cr = canvas.getBoundingClientRect();
        const pr = pinEl.getBoundingClientRect();
        if (!cr.width || !pr.width) return;
        const px = pr.left - cr.left + pr.width / 2;
        const py = pr.top - cr.top + pr.height / 2;
        const cw = 268, ch = 266;
        let left = px + 26;
        let side = "right";
        if (left + cw > cr.width - 14) { left = px - cw - 26; side = "left"; }
        left = Math.max(12, Math.min(cr.width - cw - 12, left));
        let top = py - ch * 0.48;
        top = Math.max(12, Math.min(cr.height - ch - 12, top));
        el.style.left = left + "px";
        el.style.top = top + "px";
        el.dataset.side = side;
      };
      const showCardForPin = (pinEl, lock = false) => {
        const all = canvas._mapRows || [];
        let items = [];
        if (pinEl.dataset.mapCluster) items = all.filter(r => r.city[0] === pinEl.dataset.mapCluster);
        else if (pinEl.dataset.mapProject != null) items = all.filter(r => String(r.i) === pinEl.dataset.mapProject);
        if (!items.length) return;
        const same = cardAnchorEl === pinEl && !ensureCard().hidden;
        cardAnchorEl = pinEl;
        cardItems = items;
        if (!same) cardIdx = 0;
        if (lock) cardLock = true;
        const el = ensureCard();
        el.classList.toggle("is-locked", cardLock);
        paintCard(false);
        placeCard(pinEl);
        el.hidden = false;
        requestAnimationFrame(() => el.classList.add("is-open"));
      };
      const hideCard = (force = false) => {
        if (cardLock && !force) return;
        cardLock = false;
        cardAnchorEl = null;
        if (!cardEl) return;
        cardEl.classList.remove("is-open", "is-locked");
        cardEl.hidden = true;
      };
      const open = e => {
        const cl = e.target.closest("[data-map-cluster]");
        if (cl) {
          showCardForPin(cl, true);
          return;
        }
        const rst = e.target.closest("[data-map-reset]");
        if (rst) {
          citySel.value = ""; typeSel.value = ""; brandSel.value = "";
          hideCard(true);
          renderHomeMap();
          return;
        }
        const pinProj = e.target.closest(".home-map-pin[data-map-project]");
        if (pinProj) {
          showCardForPin(pinProj, true);
          return;
        }
        const b = e.target.closest("[data-map-project]");
        if (b && window.ICO && ICO.projectView) ICO.projectView(Number(b.dataset.mapProject));
        else if (!e.target.closest(".bg-map-card3d") && e.currentTarget === canvas) hideCard(true);
      };
      canvas.addEventListener("pointerover", e => {
        const pin = e.target.closest(".home-map-pin");
        if (pin && !cardLock) showCardForPin(pin, false);
      });
      canvas.addEventListener("pointerleave", () => { if (!cardLock) hideCard(false); });
      list.addEventListener("pointerover", e => {
        const row = e.target.closest("[data-map-project]");
        if (!row) return;
        const all = canvas._mapRows || [];
        const hit = all.find(r => String(r.i) === row.dataset.mapProject);
        if (!hit) return;
        const pin = canvas.querySelector(`.home-map-pin[data-map-project="${hit.i}"], .home-map-pin[data-map-cluster="${CSS.escape(hit.city[0])}"]`);
        if (pin) {
          canvas.querySelectorAll(".home-map-pin.is-lit").forEach(x => x.classList.remove("is-lit"));
          pin.classList.add("is-lit");
          if (!cardLock) {
            const cityItems = pin.dataset.mapCluster ? all.filter(r => r.city[0] === pin.dataset.mapCluster) : [hit];
            const idx = Math.max(0, cityItems.findIndex(r => r.i === hit.i));
            cardAnchorEl = pin;
            cardItems = cityItems;
            cardIdx = idx;
            const el = ensureCard();
            el.classList.remove("is-locked");
            paintCard(false);
            placeCard(pin);
            el.hidden = false;
            requestAnimationFrame(() => el.classList.add("is-open"));
          }
        }
      });
      list.addEventListener("pointerleave", () => {
        canvas.querySelectorAll(".home-map-pin.is-lit").forEach(x => x.classList.remove("is-lit"));
        if (!cardLock) hideCard(false);
      });
      canvas.addEventListener("click", open); list.addEventListener("click", open);
      homeMapBound = true;
    }
    const shown = rows.filter(r => (!citySel.value || r.city[0] === citySel.value) && (!typeSel.value || r.type === typeSel.value) && (!brandSel.value || r.brand === brandSel.value));
    canvas._mapRows = shown;
    const M = window.IC_BGMAP;
    const desc = $("#homeMapDesc");
    if (desc) desc.textContent = `${shown.length} от ${rows.length} реализирани обекта в България. Изберете град или маркер, за да разгледате проектите.`;
    if (!M) { canvas.innerHTML = ""; }
    else {
      // Smart city clustering: cities with >=2 projects render as clean architectural numeral cluster badges;
      // single-project cities render as direct project pins.
      const byCity = new Map();
      shown.forEach(r => {
        const k = r.city[0];
        if (!byCity.has(k)) byCity.set(k, { city: r.city, items: [] });
        byCity.get(k).items.push(r);
      });
      canvas.style.aspectRatio = `${M.W} / ${M.H}`;
      // Outline and pins share ONE coordinate box (.bg-map-stage, exact map aspect ratio): pins are placed in
      // % of the same box the SVG path is drawn in, so a pin can never drift off its city. layoutHomeMap()
      // fits the stage into the canvas and separates overlapping markers.
      canvas.innerHTML = `<div class="bg-map-stage"><svg class="bg-map-shape" viewBox="0 0 ${M.W} ${M.H}" aria-hidden="true"><path d="${M.d}"/></svg><svg class="bg-map-leaders" aria-hidden="true"></svg>` + [...byCity.values()].map(({ city, items }) => {
        const [x, y] = M.project(city[2], city[3]);
        const px = x, py = y;
        if (items.length === 1) {
          const r = items[0];
          return `<button class="home-map-pin" data-map-project="${r.i}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%" aria-label="${esc(r.f.t)} (${esc(city[0])})"><span>${esc(r.f.t)}<small>${esc(city[0])}</small></span></button>`;
        }
        const active = citySel.value === city[0] ? " is-active" : "";
        const sz = items.length >= 10 ? " is-lg" : items.length >= 4 ? " is-md" : "";
        return `<button class="home-map-pin home-map-cluster${sz}${active}" data-map-cluster="${esc(city[0])}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%" aria-label="${esc(city[0])}: ${items.length} проекта"><b>${items.length}</b><span>${esc(city[0])}<small>${items.length} реализирани обекта · кликни за списък</small></span></button>`;
      }).join("") + "</div>";
      canvas.querySelectorAll(".home-map-pin").forEach(b => { b.dataset.x = parseFloat(b.style.left); b.dataset.y = parseFloat(b.style.top); });
      layoutHomeMap(canvas, M);
      if (!canvas._mapRO && "ResizeObserver" in window) {
        canvas._mapRO = new ResizeObserver(() => layoutHomeMap(canvas, M));
        canvas._mapRO.observe(canvas);
      }
    }
    const hasFilter = !!(citySel.value || typeSel.value || brandSel.value);
    const bar = hasFilter ? `<div class="home-map-listbar"><span><b>${esc(citySel.value || "Филтрирани обекти")}</b> · ${shown.length}</span><button type="button" data-map-reset>← Всички (${rows.length})</button></div>` : "";
    list.innerHTML = bar + (shown.map(r => `<button data-map-project="${r.i}"><img src="${esc(r.f.img)}" alt="" loading="lazy"><span><b>${esc(r.f.t)}</b><small>${esc(r.city[0])} · ${esc(MAP_TYPES[r.type] || r.type)}${r.brand && IC_BRANDS[r.brand] ? ` · ${esc(IC_BRANDS[r.brand].name)}` : ""}</small></span><i>→</i></button>`).join("") || "<p class=\"home-map-empty\">Няма проекти за избраните филтри.</p>");
  }

  /* audiences (target-grupi) — personas = visible SYSTEM recommendations, not silent user filters */
  const PERSONAS = {
    "uchilishta": { cat: "play", ages: ["a7", "a12"], labelKey: "au_uchilishta" },
    "detski-gradini": { cat: "play", ages: ["a0", "a3"], labelKey: "au_detski" },
    "hoteli": { cat: "park", purps: ["benches", "tables_p", "picnic", "planters"], labelKey: "au_hoteli" },
    "obshtini": { cat: null, labelKey: "au_obshtini" },
    "stroiteli": { cat: "flooring", labelKey: "au_stroiteli" },
    "arhitekti": { cat: "park", purps: ["benches", "planters", "smart", "bike"], labelKey: "au_arhitekti" },
  };
  /* sector subdivisions — each chip narrows the same sector preset to one division */
  const SUBS = {
    "uchilishta": ["play", "sport", "flooring"],
    "detski-gradini": ["play", "flooring"],
    "hoteli": ["park", "play", "sport"],
    "obshtini": ["play", "sport", "park", "flooring"],
    "stroiteli": ["flooring", "park", "play"],
    "arhitekti": ["park", "play", "sport", "flooring"],
  };
  function audUrl(slug, cat) {
    return "catalog.html#/c?rec=" + encodeURIComponent(slug) + (cat ? "&cat=" + cat : "");
  }
  /* division photography shared with the catalogue hero cards */
  const AUD_DIV_IMG = {
    play: "img/fac/hotel-voya-beach_1.webp",
    sport: "img/fac/sportno-igrishte-ou-hristo-botev_1.webp",
    park: "img/fac/prostranstvo-za-otdih-igri-i-sport_1.webp",
    flooring: "img/fac/podmyana-na-nastilka-na-igrishte_1.webp",
  };
  const audName = slug => ICT("au_" + slug.replace("detski-gradini", "detski"));
  const AUD_MONO_LABEL = {
    uchilishta: { bg: "Училище", en: "School" },
    "detski-gradini": { bg: "Детска градина", en: "Kindergarten" },
    hoteli: { bg: "Хотел", en: "Hotel" },
    obshtini: { bg: "Община", en: "Municipality" },
    stroiteli: { bg: "Строител", en: "Builder" },
    arhitekti: { bg: "Архитект", en: "Architect" },
  };
  const AUD_MONO_ICON = {
    uchilishta: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 54h48"/><path d="M11 54V30h12"/><path d="M53 54V30H41"/>
      <path d="M23 54V22l9-7 9 7v32"/><path d="M32 15V8h6l-1.5 2.5L38 13h-6"/>
      <circle cx="32" cy="24" r="3"/><path d="M27 54V42a5 5 0 0 1 10 0v12"/><path d="M23 51h18M25 54h14"/>
      <path d="M15 35h3M15 41h3M15 47h3M46 35h3M46 41h3M46 47h3M27 32h3M34 32h3"/>
    </svg>`,
    "detski-gradini": `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 54h48"/><path d="M24 22l8-10 8 10H24z"/><path d="M26 22v32M38 22v32"/>
      <rect x="28.5" y="26" width="7" height="7"/><path d="M26 36h12"/>
      <circle cx="32" cy="45" r="4.5"/>
      <path d="M26 36c-6 0-7 7-11 13-1.5 2.2-3 4-4.5 5H17c2-2 3.5-5 5-8 1.4-2.8 2.4-4 4-4"/>
      <path d="M38 38l12 16M40.5 42h4M43 46h4.5M45.5 50h4.5"/>
    </svg>`,
    hoteli: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 54h48"/><rect x="19" y="13" width="26" height="9"/><path d="M15 22h34v32H15z"/>
      <path d="M25 17.5h1M31.5 17.5h1M38 17.5h1" stroke-width="2.4"/>
      <path d="M19 27h26M19 32h26M19 37h26M19 42h26"/>
      <path d="M26 54v-8h12v8M32 46v8"/>
      <circle cx="14" cy="45" r="4" fill="#fff"/><path d="M14 49v5"/>
      <circle cx="50" cy="45" r="4" fill="#fff"/><path d="M50 49v5"/>
    </svg>`,
    obshtini: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 54h48"/><path d="M22 16h28v38H22z"/><path d="M20 13h32v3H20z"/>
      <path d="M12 27h10v27H12z"/><path d="M10 24h12v3H10z"/>
      <path d="M15 32v18M19 32v18"/>
      <path d="M36 20l5 2v5c0 3.5-2.2 5.8-5 7-2.8-1.2-5-3.5-5-7v-5l5-2z"/>
      <path d="M26 54V39h20v15M30 43v11M36 43v11M42 43v11"/>
    </svg>`,
    stroiteli: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 54h48"/><path d="M15 54V26l11-14v42"/><path d="M26 17l10 6v31"/>
      <path d="M36 20h13v34"/><path d="M39 17h7v3"/>
      <path d="M20 28v10M23 24v14M30 27v11M33 29v9M41 25h5M41 30h5M41 35h5"/>
      <path d="M13 54v-6a12 9 0 0 1 24 0v6" fill="#fff"/><path d="M15 48h20M17 51h16"/>
    </svg>`,
    arhitekti: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M22 14h26v26H22z"/><path d="M25 17h11v6M45 17v20H25V17"/>
      <path d="M36 17v20M25 27h20" stroke-dasharray="3 3"/>
      <path d="M22 46h26M22 43v6M48 43v6M25 46l-3 0M45 46l3 0"/>
      <path d="M15 14v26M12 14h6M12 40h6"/>
      <path d="M11 26l3 3m0-3l-3 3M34 50l3 3m0-3l-3 3"/>
    </svg>`,
  };
  function renderAudiences() {
    const el = $("#audGrid");
    if (!el) return;
    const isMono = document.documentElement.dataset.concept === "monograph";
    const L = IC.state.lang === "bg" ? "bg" : "en";
    el.innerHTML = (IC_DATA.targets || []).map(tg => {
      if (isMono) {
        const lbl = (AUD_MONO_LABEL[tg.slug] && AUD_MONO_LABEL[tg.slug][L]) || audName(tg.slug);
        return `<a class="au-card au-card--mono" href="#aud/${esc(tg.slug)}">
          <span class="au-ic">${AUD_MONO_ICON[tg.slug] || ""}</span>
          <span class="anm">${esc(lbl)}</span>
          <span class="au-arrow" aria-hidden="true">→</span>
        </a>`;
      }
      return `<a class="au-card" href="#aud/${esc(tg.slug)}">
        ${tg.imgs[0] ? `<img src="${esc(tg.imgs[0])}" alt="${esc(tg.title)}" loading="lazy" decoding="async">` : ""}
        <div class="ab"><span class="anm">${esc(audName(tg.slug))}</span>
        <span class="act">${esc(ICT("see_more"))} →</span></div>
      </a>`;
    }).join("");
  }
  /* Per-audience detail view — uslugi.html anatomy: sticky side column
     (scrollspy title + section pills + talk CTA) beside svc-sec sections.
     Rendered inside the #aud hub; hash #aud/<slug> deep-links straight to it. */
  function renderAudView(slug) {
    const view = $("#audView"), home = $("#audHome");
    const tg = (IC_DATA.targets || []).find(t => t.slug === slug);
    if (!view || !home || !tg) return false;
    if (view.__spy) { view.__spy.disconnect(); view.__spy = null; }
    const divs = SUBS[slug] || [];
    const tags = window.IC_PROJECT_TAGS || {};
    const cases = (IC_DATA.facilities || [])
      .map((f, i) => ({ f, tg: tags[i] || [] }))
      .filter(r => r.tg.some(t => divs.includes(t)))
      .slice(0, 4);
    const stripLoc = loc => loc || "";
    const secs = [{
      id: "audv-s1", key: "aud_intro_t",
      html: `
      <section class="svc-sec audv-sec" id="audv-s1">
        <div class="svc-pillrow"><span class="svc-pill">${esc(ICT("aud_intro_t"))}</span></div>
        <div class="svc-lead audv-paras">${(tg.paras || []).map(p => `<p>${esc(p)}</p>`).join("")}</div>
        <div class="audv-mosaic">
          ${tg.imgs.slice(1).map((im, i) => `<img src="${esc(im)}" alt="" loading="lazy" class="audv-m${i}">`).join("")}
        </div>
      </section>`,
    }];
    if (divs.length) secs.push({
      id: "audv-s2", key: "aud_divs_t",
      html: `
      <section class="svc-sec audv-sec" id="audv-s2">
        <div class="svc-pillrow"><span class="svc-pill">${esc(ICT("aud_divs_t"))}</span></div>
        <div class="svc-cards">
          ${divs.map(cat => `
            <a class="svcc" href="${esc(audUrl(slug, cat))}">
              <img src="${esc(AUD_DIV_IMG[cat] || "")}" alt="${esc(ICT("cat_" + cat))}" loading="lazy">
              <span class="svcc-cap">${esc(ICT("cat_" + cat))}</span>
            </a>`).join("")}
        </div>
        <a class="svc-go" href="${esc(audUrl(slug))}">${divs.reduce((s, c) => s + IC.countFor("cat", c), 0)} ${esc(ICT("results"))} →</a>
      </section>`,
    });
    if (cases.length) secs.push({
      id: "audv-s3", key: "aud_cases_t",
      html: `
      <section class="svc-sec audv-sec" id="audv-s3">
        <div class="svc-pillrow"><span class="svc-pill">${esc(ICT("aud_cases_t"))}</span></div>
        <div class="svc-cards">
          ${cases.map(r => `
            <a class="svcc" href="projects.html">
              <img src="${esc(r.f.img)}" alt="${esc(r.f.t)}" loading="lazy">
              <span class="svcc-cap">${esc(r.f.t)}${r.f.loc ? ` · ${esc(stripLoc(r.f.loc))}` : ""}</span>
            </a>`).join("")}
        </div>
      </section>`,
    });
    secs.push({
      id: "audv-s4", key: "aud_cta_t",
      html: `
      <section class="svc-sec audv-sec" id="audv-s4">
        <div class="svc-pillrow"><span class="svc-pill">${esc(ICT("aud_cta_t"))}</span></div>
        <div class="audv-cta">
          <a class="btn solid" href="#contacts">${esc(ICT("aud_cta_b"))} →</a>
        </div>
      </section>`,
    });
    view.innerHTML = `
      <div class="audv-hero">
        <img src="${esc(tg.imgs[0] || "")}" alt="${esc(tg.title)}">
        <div class="audv-hero-ov">
          <a class="audv-back" href="#aud">← ${esc(ICT("aud_back"))}</a>
          <span class="pg-kicker">${esc(ICT("aud_kicker"))}</span>
          <h2 class="audv-t">${esc(audName(slug))}</h2>
        </div>
      </div>
      <div class="svc-wrap audv-wrap">
        <aside class="svc-side">
          <h2 class="svc-side-t" id="audvSideT">${esc(ICT(secs[0].key))}</h2>
          <nav class="svc-navcard" aria-label="${esc(audName(slug))}">
            <b>${esc(audName(slug))}</b>
            ${secs.map((s, i) => `<a href="#${s.id}" class="${i === 0 ? "on" : ""}">${esc(ICT(s.key))}</a>`).join("")}
            <a class="svc-talk" href="#contacts">${esc(ICT("aud_cta_b"))} →</a>
          </nav>
        </aside>
        <div class="svc-main">
          ${secs.map(s => s.html).join("")}
        </div>
      </div>`;
    /* pill clicks must not touch location.hash — bindNav would treat any
       #audv-* hash as a hub reset. Scroll in place instead (uslugi.js model). */
    if (!view.__navBound) {
      view.__navBound = true;
      view.addEventListener("click", e => {
        const a = e.target.closest(".svc-navcard a[href^='#audv-']");
        if (!a) return;
        e.preventDefault(); e.stopPropagation();
        const t = document.getElementById(a.getAttribute("href").slice(1));
        if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    const title = $("#audvSideT"), links = [...view.querySelectorAll(".svc-navcard a[href^='#audv-']")];
    const spySecs = [...view.querySelectorAll(".audv-sec")];
    const spy = ("IntersectionObserver" in window && title && links.length) ? new IntersectionObserver(es => {
      es.forEach(en => {
        if (!en.isIntersecting) return;
        links.forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + en.target.id));
        const link = links.find(a => a.getAttribute("href") === "#" + en.target.id);
        if (link) title.textContent = link.textContent;
      });
    }, { rootMargin: "-30% 0px -55% 0px" }) : null;
    if (spy) { spySecs.forEach(s => spy.observe(s)); view.__spy = spy; }
    view.hidden = false; home.hidden = true;
    return true;
  }
  function closeAudView() {
    const view = $("#audView"), home = $("#audHome");
    if (view && view.__spy) { view.__spy.disconnect(); view.__spy = null; }
    if (view) view.hidden = true;
    if (home) home.hidden = false;
  }
  /* Fallback category/purpose deep-links for specialist surfacing/fitness brands whose SKUs live under division facets */
  const BRAND_FALLBACK = {
    hbh: { href: "catalog.html#/c?cat=sport&purp=street.walls", labelKey: "cat_sport" },
    innoflex: { href: "catalog.html#/c?cat=flooring&purp=tiles", labelKey: "p_tiles" },
    corkeen: { href: "catalog.html#/c?cat=flooring&purp=cork", labelKey: "p_cork" },
    epoxy: { href: "catalog.html#/c?cat=flooring&purp=epoxy.pu", labelKey: "p_epoxy" },
  };
  function renderBrands() {
    const el = $("#brandsGrid");
    if (!el) return;
    const makers = Object.entries(IC_BRANDS).filter(([, b]) => b && b.enabled !== false);
    if (document.documentElement.dataset.concept === "monograph") {
      // Infraconcept as official distributor of its enabled brands/manufacturers.
      // Each logo opens brand.html?b=<slug>.
      const dist = IC_BRANDS.infra || {};
      const isBg = IC.state.lang === "bg";
      const distD = isBg
        ? `Инфра Концепт е официален дистрибутор и партньор за България на ${makers.length} утвърдени производители на съоръжения за игра, спорт, градско обзавеждане и специализирани настилки.`
        : `Infraconcept is the official distributor and partner in Bulgaria for ${makers.length} established manufacturers of play, sport, urban furniture, and specialist surfacing.`;
      el.classList.add("brands-mono");
      el.innerHTML = `<div class="brands-dist">
          <img class="brands-dist-logo" src="img/logo-infraconcept.png" alt="${esc(dist.name || "Инфра Концепт")}">
          <div class="brands-dist-copy">
            <p class="pg-kicker">${isBg ? `Официален дистрибутор · от ${esc(String(dist.est || 2008))}` : `Official distributor · since ${esc(String(dist.est || 2008))}`}</p>
            <b>${isBg ? `${makers.length} производители в едно портфолио` : `${makers.length} manufacturers in one portfolio`}</b>
            <p>${esc(distD)}</p>
          </div>
          <a class="brands-dist-link" href="about.html">${isBg ? "За Инфра Концепт →" : "About Infraconcept →"}</a>
        </div>
        <div class="brands-wall">${makers.map(([slug, b]) => {
        const n = (window.ICO && ICO.brandCount) ? ICO.brandCount(slug) : IC.countFor("brands", slug);
        const _bHref = slug === "innoflex" ? "innoflex/index.html" : `brand.html?b=${encodeURIComponent(slug)}`;
        return `<a class="brand-tile" href="${_bHref}" data-brand="${esc(slug)}" aria-label="${esc(b.name)}">
            <span class="bh-logo"><img src="img/brands/${esc(slug)}.png" alt="${esc(b.name)}" loading="lazy" onerror="this.remove()"></span>
            <span class="bname">${esc(b.name)}</span>
            <span class="bmeta">${esc(b.country)} · ${esc(String(b.est))}${n ? ` · ${n} ${esc(ICT("results"))}` : ""}</span>
          </a>`;
      }).join("")}</div>`;
      return;
    }
    el.classList.remove("brands-mono");
    el.innerHTML = makers.map(([slug, b]) => {
      const n = (window.ICO && ICO.brandCount) ? ICO.brandCount(slug) : IC.countFor("brands", slug);
      const desc = (b.d && (b.d[IC.state.lang] || b.d.en)) || "";
      const fb = n === 0 ? BRAND_FALLBACK[slug] : null;
      const countLbl = n > 0 ? `${n} ${ICT("results")}` : (fb ? ICT(fb.labelKey) : (IC.state.lang === "bg" ? "Виж марката →" : "Explore brand →"));
      const _bHref = slug === "innoflex" ? "innoflex/index.html" : `brand.html?b=${encodeURIComponent(slug)}`;
      return `<a class="brand-tile brand-hub-card" href="${_bHref}" data-brand="${esc(slug)}" style="text-decoration:none">
        <div class="bh-top">
          <div class="bh-logo"><img src="img/brands/${esc(slug)}.png" alt="${esc(b.name)}" loading="lazy" onerror="this.remove()"></div>
          <span class="bmeta">${esc(b.country)} · ${esc(String(b.est))}</span>
        </div>
        <div class="bh-bd">
          <span class="bname">${esc(b.name)}</span>
          <p class="bdesc">${esc(desc)}</p>
          <div class="bh-foot">
            <span class="bcount">${esc(countLbl)}</span>
            <span class="cta">${esc(ICT("brand_cta"))} →</span>
          </div>
        </div></a>`;
    }).join("");
  }
  function renderContacts() {
    if (!$("#contactsGrid")) return;
    const T = ICT;
    const dept = (lbl, person, tel, mail) => `<div class="c-dept"><div class="lbl">${esc(lbl)}</div>
      ${person ? `<p class="c-name">${esc(person)}</p>` : ""}
      <a href="tel:${tel.replace(/\s/g, "")}">${esc(tel)}</a>
      <a class="c-mail" href="mailto:${mail}">${esc(mail)}</a></div>`;
    $("#contactsGrid").innerHTML = `
      <div class="contact-card c-office">
        <h3>${esc(T("office_bg"))}</h3>
        <p class="c-addr">${esc(T("office_bg_addr"))}</p>
        ${dept(T("dept_admin"), "", "+359 894 445 492", "office@infraconcept.bg")}
        ${dept(T("dept_marketing"), "", "+359 894 445 495", "marketing@infraconcept.bg")}
        ${dept(T("office_bgsouth"), T("person_south"), "+359 894 445 490", "georgi.georgiev@infraconcept.bg")}
      </div>
      <div class="contact-card c-office">
        <h3>${esc(T("office_vn"))}</h3>
        <p class="c-addr">${esc(T("office_varna_addr"))}</p>
        ${dept(T("office_varna"), T("person_north"), "+359 894 445 491", "georgi.petrov@infraconcept.bg")}
      </div>
      <div class="contact-card c-form">
        <div class="lbl">${esc(T("form_title"))}</div>
        <input id="cFormName" placeholder="${esc(T("fname"))}" autocomplete="name">
        <input id="cFormEmail" placeholder="${esc(T("femail"))}" type="email" autocomplete="email">
        <textarea id="cFormMsg" placeholder="${esc(T("fmsg"))}" rows="3"></textarea>
        <button class="btn solid" id="cFormSend">${esc(T("send"))}</button>
      </div>
      <div class="contact-card c-soc">
        <div class="lbl">${esc(T("follow_us"))}</div>
        <a href="https://www.facebook.com/infraconcept.bg/" target="_blank" rel="noopener">Facebook</a>
        <a href="https://www.instagram.com/infraconceptltd.3/" target="_blank" rel="noopener">Instagram</a>
        <a href="https://www.linkedin.com/company/infraconcept-ltd/" target="_blank" rel="noopener">LinkedIn</a>
        <a href="https://www.youtube.com/@infraconceptltd.5038" target="_blank" rel="noopener">YouTube</a>
      </div>`;
    const cBtn = $("#cFormSend");
    if (cBtn) cBtn.addEventListener("click", () => {
      const name = ($("#cFormName")?.value || "").trim(), mail = ($("#cFormEmail")?.value || "").trim(), msg = ($("#cFormMsg")?.value || "").trim();
      const body = [msg, "", name, mail].join("\n");
      location.href = `mailto:office@infraconcept.bg?subject=${encodeURIComponent("Запитване от сайта" + (name ? ` — ${name}` : ""))}&body=${encodeURIComponent(body)}`;
    });
  }
  if (!window.IC_BRAND_LANDING && window.IC_BRAND_LANDING !== false) window.IC_BRAND_LANDING = true;

  /* ---------- hero reel: photo fallback behind the hero video ---------- */
  const REEL = [
    "img/fac/childrens-playground-midalidare-hotel-spa-resort-mogilovo-village_1.webp",
    "img/fac/detska-ploshtadka-ot-proludic-france-v-burgas-zh-k-lazu_1.webp",
    "img/fac/detska-ploshtadka-hotel-voya-biych-rizort_1.webp",
    "img/fac/detska-ploshtadka-v-parka-na-burgaskiya-kvartal-slaveykov_1.webp",
    "img/fac/3d-rubber-playground-figure-installation_1.webp",
    "img/fac/prostranstvo-za-otdih-igri-i-sport_1.webp",
  ];
  function heroReel() {
    const el = $("#heroReel"), hero = $("#hero");
    if (!el || !hero) return;
    el.innerHTML = REEL.map(src => `<div class="hero-reel-slide" style="background-image:url('${src}')"></div>`).join("");
    const slides = [...el.querySelectorAll(".hero-reel-slide")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let i = 0;
    slides[0].classList.add("on");
    setInterval(() => {
      if (document.hidden || hero.hidden || reduced.matches) return;
      slides[i].classList.remove("on");
      i = (i + 1) % slides.length;
      slides[i].classList.add("on");
    }, 6500);
  }

  /* ---------- hero canvas: drifting material granules ---------- */
  function heroCanvas() {
    const cv = $("#heroCanvas");
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext("2d");
    const COLORS = ["#ff7a1a", "#e0563f", "#d9a05b", "#8d8a80", "#9aa4ae", "#5da267", "#ffb054"];
    let W, H, parts = [], raf = 0;
    const DPR = Math.min(devicePixelRatio || 1, 2);
    function resize() {
      W = cv.width = cv.offsetWidth * DPR; H = cv.height = cv.offsetHeight * DPR;
      const n = Math.min(110, Math.max(34, Math.round(W * H / (26000 * DPR * DPR))));
      parts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H,
        r: (1.1 + Math.random() * 2.6) * DPR,
        vx: (Math.random() - .5) * .16 * DPR, vy: (.05 + Math.random() * .28) * DPR,
        ph: Math.random() * 6.28, sw: .3 + Math.random() * .8,
        c: COLORS[(Math.random() * COLORS.length) | 0], a: .12 + Math.random() * .3,
      }));
    }
    let t = 0;
    function frame() {
      t += .016;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.x += p.vx + Math.sin(t * p.sw + p.ph) * .12 * DPR; p.y += p.vy;
        if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; }
        if (p.x > W + 10) p.x = -10; if (p.x < -10) p.x = W + 10;
        ctx.globalAlpha = p.a;
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.roundRect(p.x, p.y, p.r * 2.1, p.r * 1.5, p.r * .5); ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }
    resize(); addEventListener("resize", resize);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let hideCtl = (window.ICA && ICA.prefs) ? !ICA.prefs.particles : false;
    function play() {
      cancelAnimationFrame(raf);
      const show = !reduced.matches && !document.hidden && !hideCtl;
      cv.style.display = hideCtl ? "none" : "";
      if (show) raf = requestAnimationFrame(frame);
      else if (!hideCtl) { // reduced/hidden -> draw single static frame
        ctx.clearRect(0, 0, W, H);
        for (const p of parts) { ctx.globalAlpha = p.a; ctx.fillStyle = p.c; ctx.beginPath(); ctx.roundRect(p.x, p.y, p.r * 2.1, p.r * 1.5, p.r * .5); ctx.fill(); }
      }
    }
    reduced.addEventListener("change", play);
    document.addEventListener("visibilitychange", play);
    play();
    return { setParticles(on) { hideCtl = !on; play(); } };
  }

  /* ---------- language switcher ---------- */
  function buildLang() {
    const sw = $("#langSw");
    sw.innerHTML = IC_I18N.langs.map(l => `<button data-lang="${l.id}" title="${esc(l.name)}">${esc(l.short)}</button>`).join("");
    const narrow = () => matchMedia("(max-width:1100px)").matches;
    sw.addEventListener("click", e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      if (narrow() && !sw.classList.contains("more-menu")) { sw.classList.add("more-menu"); return; }
      IC.setLang(b.dataset.lang);
      sw.classList.remove("more-menu");
    });
    document.addEventListener("click", e => { if (!e.target.closest("#langSw")) sw.classList.remove("more-menu"); });
  }

  /* ---------- search ---------- */
  function bindSearch() {
    const inp = $("#searchInput"), x = $("#searchX"), hs = $("#hdrSearch");
    if (!inp) { // catalog moved to catalog.html — header search routes there
      if (hs) hs.addEventListener("click", () => location.assign("catalog.html"));
      return;
    }
    let deb = 0;
    inp.addEventListener("input", () => {
      clearTimeout(deb);
      deb = setTimeout(() => { IC.setQ(inp.value); x.hidden = !inp.value; }, 160);
    });
    if (x) x.addEventListener("click", () => { inp.value = ""; x.hidden = true; IC.setQ(""); inp.focus(); });
    const searchTarget = () => // bare catalogue shows the Dubai hero — its input is the live search
      (document.body.classList.contains("cat-bare") && $("#heroQ")) || inp;
    if (hs) hs.addEventListener("click", () => {
      const cat = $("#catalog"); if (cat) cat.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => searchTarget().focus(), 450);
    });
  }

  function bindSort() {
    const sel = $("#sortSel");
    if (!sel) return;
    sel.innerHTML = `<option value="rel"></option><option value="name"></option><option value="brand"></option>`;
    sel.addEventListener("change", () => IC.setSort(sel.value));
  }

  /* Long-page nav: deterministic landing regardless of engine.
     Native anchors can drift (lazy image reflow + smooth flight + 24k px), so we:
     1) set the hash natively (history + accessibility preserved),
     2) compute the target with the CURRENTLY-MEASURED sticky chrome (header + deck),
     3) instant-land, then ONE poller re-aims after the browser settles (fonts/images). */
  window.__navJumping = 0;
  function stickyChromeH() {
    const h = document.getElementById("hdr");
    const d = document.getElementById("deckWrap");
    return (h ? h.offsetHeight : 0) + (d ? d.offsetHeight : 0) + 14;
  }
  function aimAt(el) {
    const y = el.getBoundingClientRect().top + window.scrollY - stickyChromeH();
    window.scrollTo(0, Math.max(0, y));
  }
  function jumpTo(hash) {
    const el = document.querySelector(hash);
    if (!el) return;
    window.__navJumping = Date.now() + 3600;
    aimAt(el);
    let lastY = -1, stable = 0, aims = 0;
    const t0 = Date.now();
    (function settle() {
      const y = window.scrollY;
      const targetTop = el.getBoundingClientRect().top - stickyChromeH();
      if (Math.abs(targetTop) > 24 && aims < 4) { aimAt(el); aims++; }
      if (Math.abs(y - lastY) < 2) stable++; else stable = 0;
      lastY = y;
      if (stable >= 3 || Date.now() - t0 > 5000) { aimAt(el); return; }
      setTimeout(settle, 120);
    })();
  }
  /* Home hubs (#aud = "За Кого", #brands = "Марки"):
     - On default landing page (#top / ""), all landing sections are visible.
     - When navigating to #aud or #brands, isolate ONLY that hub without the hero
       video; the header logo/nav (#top) remains the way back to the landing. */
  function syncHomeHub(hashOverride) {
    const hero = $("#hero"), aud = $("#aud"), brands = $("#brands"), contacts = $("#contacts");
    if (!hero || !aud || !brands) return false;
    const raw = typeof hashOverride === "string" ? hashOverride : location.hash;
    const mono = document.documentElement.dataset.concept === "monograph";
    const hub = raw === "#aud" || raw.startsWith("#aud/") ? "aud" : (!mono && raw === "#brands") ? "brands" : "";
    const vid = hero.querySelector(".hero-video");
    const homeOnly = [$("#homeCats"), $("#homeSeries"), $("#homeProj"), $("#homeMap"), $("#homeAbout"), $("#homeProof"), $("#homeProcess"), $("#homeNews"), $("#homeDownloads"), contacts];
    if (hub) {
      if (hub === "aud") {
        const m = raw.match(/^#aud\/([a-z0-9-]+)/);
        if (!m || !renderAudView(m[1])) closeAudView();
      }
      document.body.dataset.homeHub = hub;
      hero.hidden = true;
      if (vid && !vid.paused) { try { vid.pause(); } catch (e) { } }
      homeOnly.forEach(s => { if (s) s.hidden = true; });
      aud.hidden = hub !== "aud";
      brands.hidden = hub !== "brands";
      document.querySelectorAll("#hdrNav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + hub));
      window.scrollTo(0, 0);
      return true;
    }
    delete document.body.dataset.homeHub;
    hero.hidden = false;
    if (vid && vid.paused) { try { vid.play().catch(() => { }); } catch (e) { } }
    homeOnly.forEach(s => { if (s) s.hidden = false; });
    aud.hidden = false;
    brands.hidden = false;
    closeAudView();
    document.querySelectorAll("#hdrNav a").forEach(a => a.classList.toggle("on", raw === "#contacts" && a.getAttribute("href") === "#contacts"));
    return false;
  }

  function bindNav() {
    /* mobile: ≤1100px the inline nav is hidden; #burger drops it as a panel.
       closes on nav pick, outside tap, Esc — same lifecycle as the chooser window. */
    const burger = $("#burger");
    if (burger) {
      const navOpen = on => document.body.classList.toggle("nav-open", on);
      burger.addEventListener("click", e => {
        e.stopPropagation();
        navOpen(!document.body.classList.contains("nav-open"));
      });
      document.addEventListener("click", e => {
        if (document.body.classList.contains("nav-open") && !e.target.closest("#burger")) navOpen(false);
      });
      document.addEventListener("keydown", e => { if (e.key === "Escape") navOpen(false); });
    }
    document.addEventListener("click", e => {
      const a = e.target.closest("a[href*='#']");
      if (!a) return;
      const rawHref = a.getAttribute("href") || "";
      const isHomeSelf = !!$("#hero") && /^(index\.html)?#(aud(\/[a-z0-9-]+)?|proj|brands|about|contacts|catalog|top)$/.test(rawHref);
      const isHashOnly = /^#(aud(\/[a-z0-9-]+)?|proj|brands|about|contacts|catalog|top)$/.test(rawHref);
      if (!isHomeSelf && !isHashOnly) return;
      const h = "#" + rawHref.split("#")[1];
      e.preventDefault();
      try { history.pushState(null, "", h === "#top" ? location.pathname : h); } catch (e2) { }
      if ($("#hero")) {
        if (syncHomeHub(h)) return;
        if (h === "#top") { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      }
      jumpTo(h);
    });
    window.addEventListener("hashchange", () => {
      if ($("#hero")) {
        if (!syncHomeHub() && location.hash === "#contacts") jumpTo("#contacts");
      }
    });
    // на живо header button: mode + land on the board
    const lb = $("#liveBtn");
    if (lb) lb.addEventListener("click", () => jumpTo("#catalog"));
  }
  function bindKeys() {
    document.addEventListener("keydown", e => {
      if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) {
        e.preventDefault();
        if ($("#searchInput")) {
          jumpTo("#catalog");
          setTimeout(() => ((document.body.classList.contains("cat-bare") && $("#heroQ")) || $("#searchInput")).focus(), 350);
        }
        else location.assign("catalog.html");
      }
    });
    const tt = $("#toTop"); if (tt) tt.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
  }

  /* ---------- boot ---------- */
  function boot() {
    // deep-link: persona recommendation from ?rec=slug (labels live here). Registered as the store's
    // resolver so it is restored on boot AND on same-page hashchange (header "За кого" cards on catalog.html).
    if (typeof IC.setRecResolver === "function") {
      IC.setRecResolver(slug => {
        const pr = PERSONAS[slug];
        return pr ? { slug, labelKey: pr.labelKey || "", ages: pr.ages || [], purps: pr.purps || [] } : null;
      });
    }
    IC.loadHash();
    buildLang();
    if (CAT()) { if (window.ICF) ICF.bind(); if (window.ICG) ICG.bind(); if (window.ICH) ICH.bind(); }
    ICO.bind();
    if (window.ICL) ICL.bind();
    if (window.ICA) ICA.bind();
    if (window.ICD) ICD.bind();
    if (window.ICC) ICC.bind();
    bindSearch(); bindSort(); bindKeys(); bindNav();
    const isMono = document.documentElement.dataset.concept === "monograph";
    if ($("#heroReel") && !isMono) heroReel();
    if ($("#heroCanvas") && !isMono) window.__heroCtl = heroCanvas();
    applyI18n();
    if (CAT()) {
      // initial search box reflects hash
      if (IC.state.q) { $("#searchInput").value = IC.state.q; $("#searchX").hidden = false; }
      const ss = $("#sortSel"); if (ss) ss.value = IC.state.sort;
    }

    IC.on(what => {
      if (what === "lang") { applyI18n(); if (window.ICA) ICA.apply(); }
      if (CAT()) { if (window.ICF) ICF.render(); if (window.ICG) ICG.render(); }
    });
    if (CAT()) { ICF.render(); ICG.render(); }
    // catalog state lives on catalog.html — foreign #/c|#/p hashes route there
    if (!CAT() && /^#\//.test(location.hash)) location.replace("catalog.html" + location.hash);
    // deep-link: /#/p/<id> → dedicated product page
    const pm = location.hash.match(/^#\/p\/([^?#]+)/);
    if (pm && CAT()) location.replace("product.html?p=" + encodeURIComponent(decodeURIComponent(pm[1])));
    /* deep-link: #/c?… filtered landing — no auto-scroll: the deck is already
       pinned at the top and jumping would bury #resHead under the sticky deck */
    // track sticky deck height so scroll-margin keeps products visible below it
    const deckWrap = $("#deckWrap");
    if (!deckWrap) { window.appReady = true; clearTimeout(window.__bootWatch); const bn2 = document.getElementById("bootNote"); if (bn2) bn2.hidden = true; return; }
    const setDeckH = () => {
      const h = document.getElementById("hdr");
      document.documentElement.style.setProperty("--deckH", deckWrap.offsetHeight + "px");
      window.__stickyChromeH = () => (h ? h.offsetHeight : 0) + deckWrap.offsetHeight;
    };
    new ResizeObserver(setDeckH).observe(deckWrap);

    setDeckH();
    window.appReady = true;
    clearTimeout(window.__bootWatch);
    const bn = document.getElementById("bootNote"); if (bn) bn.hidden = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
