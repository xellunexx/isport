/* grid.js — the product grid: matching -> sort -> batched render (fast even for 2.5k). */
window.ICG = (function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const T = k => (window.ICT ? ICT(k) : k);
  const BATCH = 72;

  let shown = 0, list = [], sentinelIO = null;

  const ICONS = {
    eye: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M2.5 10S5.5 5 10 5s7.5 5 7.5 5-3 5-7.5 5S2.5 10 2.5 10Z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    plus: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    sim: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="10" cy="10" r="3.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/></svg>',
    age: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><circle cx="10" cy="5.4" r="2.8" fill="currentColor"/><path d="M4 16.8c0-3.5 2.7-5.6 6-5.6s6 2.1 6 5.6" fill="currentColor"/></svg>',
    area: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><rect x="2.8" y="2.8" width="14.4" height="14.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3.2 2.2"/><path d="M6.5 6.5 13.5 13.5M13.5 6.5 6.5 13.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    users: '<svg viewBox="0 0 22 20" width="15" height="14" aria-hidden="true"><circle cx="8" cy="6" r="2.5" fill="currentColor"/><circle cx="14.5" cy="6.8" r="2.1" fill="currentColor" opacity=".78"/><path d="M2.5 16.5c0-3.1 2.4-5 5.5-5s5.5 1.9 5.5 5" fill="currentColor"/><path d="M12.5 16.5c.2-2.4 1.9-4 4.3-4 2.2 0 3.7 1.4 3.7 4" fill="currentColor" opacity=".78"/></svg>',
    fall: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M10 3v11m0 0-4-4m4 4 4-4M4 17h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    dims: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M2 15.5 15.5 2M4.5 13l2 2M7.5 10l2 2M10.5 7l2 2M13.5 4l2 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  };

  function purpLabel(p) {
    return T("p_" + p.purp) || p.purp;
  }
  function displayName(p) {
    // "FLOW пейка без облегалка – LFL122" -> "FLOW пейка без облегалка"
    return p.code ? p.n.replace(new RegExp("\\s*[–-]\\s*" + p.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$"), "") : p.n;
  }

  function specRow(p) {
    const bits = [];
    if (p.sp && p.sp.d) bits.push(`<span class="spec" title="${esc(T("dims"))}">${ICONS.dims}${esc(p.sp.d)}</span>`);
    if (p.sp && p.sp.z) bits.push(`<span class="spec" title="${esc(T("zone"))}">${ICONS.area}${esc(p.sp.z)}</span>`);
    if (p.age && p.age.length) {
      const [a, b] = p.age;
      bits.push(`<span class="spec">${ICONS.age}${b >= 99 ? a + "+" : a + "–" + b}</span>`);
    }
    if (p.sp && p.sp.u) bits.push(`<span class="spec">${ICONS.users}${esc(p.sp.u)}</span>`);
    else if (p.sp && p.sp.f) bits.push(`<span class="spec">${ICONS.fall}${esc(p.sp.f)}</span>`);
    return bits.length ? `<div class="specs">${bits.join("")}</div>` : "";
  }

  function cardHTML(p) {
    const img = p.img[0] || "";
    const inTray = window.ICO && ICO.tray.has(p.id);
    const codeTxt = p.code || ((IC_BRANDS[p.brand] || {}).name || p.brand);
    return `
    <article class="card" data-id="${esc(p.id)}" tabindex="0" role="link" aria-label="${esc(p.n)}">
      <div class="ph">
        <img src="${esc(img)}" alt="${esc(p.n)}" loading="lazy" decoding="async">
        <div class="acts">
          <button data-act="quick" title="${esc(T("quick"))}" aria-label="${esc(T("quick"))}">${ICONS.eye}</button>
          <button data-act="sim" title="${esc(T("similar"))}" aria-label="${esc(T("similar"))}">${ICONS.sim}</button>
          <button data-act="add" class="${inTray ? "added" : ""}" title="${esc(T("add"))}" aria-label="${esc(T("add"))}">${ICONS.plus}</button>
        </div>
      </div>
      <div class="bd">
        <div class="nm" title="${esc(p.n)}">${esc(displayName(p))}</div>
        <div class="code">${esc(codeTxt)}</div>
        ${specRow(p)}
        <span class="cta">${esc(T("to_product"))}</span>
      </div>
    </article>`;
  }

  function sortList(l) {
    const s = IC.state.sort;
    if (s === "name") return [...l].sort((a, b) => a.n.localeCompare(b.n, IC.state.lang));
    if (s === "brand") return [...l].sort((a, b) => (a.brand + a.n).localeCompare(b.brand + b.n, IC.state.lang));
    return l; // curated catalog order
  }

  function renderMore(viaIO) {
    const grid = $("#grid");
    const frag = list.slice(shown, shown + BATCH).map(cardHTML).join("");
    grid.insertAdjacentHTML("beforeend", frag);
    shown += BATCH;
    if (viaIO) autoBatches++;
    updateMore();
  }

  function ensureMoreUI(gm) {
    if ($("#moreBtn")) return;
    gm.innerHTML = `<button class="btn ghost" id="moreBtn"></button>
      <div class="remaining" id="moreRem"></div>
      <div class="sentinel" id="sentinel"></div>`;
    $("#moreBtn").addEventListener("click", () => renderMore(false));
    sentinelIO = new IntersectionObserver(en => {
      if (window.__navJumping && Date.now() < window.__navJumping) return; // page must not grow mid-jump
      if (autoBatches >= 2) { sentinelIO.disconnect(); return; }            // auto-appendes capped; user steers
      if (en[0].isIntersecting && $("#moreBtn") && !$("#moreBtn").hidden) renderMore(true);
    }, { rootMargin: "700px" });
    sentinelIO.observe($("#sentinel"));
  }

  let autoBatches = 0; // IO auto-appends at most 2 batches per list; after that the More button steers
  function updateMore() {
    const gm = $("#gridMore");
    const rest = list.length - shown;
    if (rest <= 0) {
      gm.innerHTML = "";
      sentinelIO && sentinelIO.disconnect();
      return;
    }
    ensureMoreUI(gm);
    $("#moreBtn").hidden = false; // always reachable
    $("#moreBtn").textContent = `${T("more")} ${Math.min(rest, BATCH)} ${T("of")} ${list.length}`;
    $("#moreRem").textContent = `${shown} / ${list.length}`;
    if (autoBatches >= 2) sentinelIO && sentinelIO.disconnect();
  }

  /* ---------- Toros browse cards inside the Gebal rail layout ----------
     Combo model (approved): rail stays on every state; the pane shows
     Toros-style item cards while browsing (no filters committed):
       bare      → 4 division cards
       cat only  → series cards (name + count + honest desc line)
     Any committed facet (series/purp/age/zone/mat/brand/q/rec) → product grid. */
  const DIVS = [ /* same curated division photography as the fullscreen chooser */
    { id: "play", img: "img/fac/hotel-voya-beach_1.webp" },
    { id: "sport", img: "img/fac/sportno-igrishte-ou-hristo-botev_1.webp" },
    { id: "flooring", img: "img/fac/podmyana-na-nastilka-na-igrishte_1.webp" }, /* Сайт.docx item 7 order: play, sport, flooring, park, pieto */
    { id: "park", img: "img/fac/prostranstvo-za-otdih-igri-i-sport_1.webp" },
    { id: "pieto", img: "img/p/pieto-scene-mairie.webp" }, /* Сайт.docx item 7: 5th category */
  ];
  const SERIES_CAP = 18;

  function browseMode() {
    const s = IC.state;
    if (s.rec || s.series.size || s.purp.size || s.mats.size || s.brands.size ||
      s.ages.size || s.zones.size || s.q) return null;
    return s.cat ? "series" : "divisions";
  }

  function tcard({ img, kicker, title, desc, count, attrs }) {
    return `<button type="button" class="tcard" ${attrs}>
      <span class="tc-im"><img src="${esc(img)}" alt="${esc(title)}" loading="lazy" decoding="async"></span>
      <span class="tc-tx">
        ${kicker ? `<span class="tc-k">${esc(kicker)}</span>` : ""}
        <b class="tc-t">${esc(title)}</b>
        ${desc ? `<span class="tc-d">${esc(desc)}</span>` : ""}
        <span class="tc-f"><i>${count.toLocaleString("bg-BG")}</i> ${esc(T("results"))} <u>→</u></span>
      </span></button>`;
  }

  /* Gebal Dubai landing: kicker → huge headline → pill search → popular
     searches → big photo division cards. Rendered by the bare-state pane. */
  const POPULAR = [["play", "multiplay"], ["play", "swings"], ["sport", "fitness"], ["park", "benches"]];
  function heroLanding(grid) {
    const counts = {};
    for (const p of IC.products) counts[p.cat] = (counts[p.cat] || 0) + 1;
    const total = IC.products.length;
    grid.innerHTML = `
    <div class="landing"><div class="chero">
      <span class="chero-kick">${esc(T("cat_hero_kick"))}</span>
      <h1 class="chero-title">${esc(T("cat_hero_title"))}</h1>
      <form class="chero-search" id="heroSearch">
        <input id="heroQ" type="search" autocomplete="off" spellcheck="false"
          placeholder="${esc(T("search_over").replace("{n}", total.toLocaleString("bg-BG")))}">
        <button type="submit" class="chero-go">${esc(T("search_go"))} <b>→</b></button>
      </form>
      <div class="chero-pops">
        <span class="chero-pops-l">${esc(T("pop_searches"))}</span>
        ${POPULAR.map(([c, p]) => `<a class="chero-pop" href="#/c?cat=${c}&purp=${p}">${esc(T("p_" + p))}</a>`).join("")}
      </div>
    </div>
    <div class="dcards" style="--dcols:${DIVS.length}">` + DIVS.map(d => `
      <button type="button" class="dcard" data-tcat="${d.id}">
        <span class="dc-im"><img src="${esc(d.img)}" alt="${esc(T("cat_" + d.id))}" loading="lazy" decoding="async"></span>
        <b class="dc-t">${esc(T("cat_" + d.id))}</b>
        <span class="dc-c">${(counts[d.id] || 0).toLocaleString("bg-BG")} ${esc(T("results"))} <u>→</u></span>
      </button>`).join("") + `</div></div>`;
  }

  function seriesCards(grid) {
    const cat = IC.state.cat;
    const groups = new Map(); // slug -> {n, sname, img, purps, brands}
    for (const p of IC.products) {
      if (p.cat !== cat) continue;
      const k = p.series || "__none";
      let g = groups.get(k);
      if (!g) { g = { n: 0, sname: p.sname || "", img: "", purps: new Map(), brands: new Map() }; groups.set(k, g); }
      g.n++;
      if (!g.img && p.img[0]) g.img = p.img[0];
      if (!g.sname && p.sname) g.sname = p.sname;
      g.purps.set(p.purp, (g.purps.get(p.purp) || 0) + 1);
      g.brands.set(p.brand, (g.brands.get(p.brand) || 0) + 1);
    }
    const top = m => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    const rows = [...groups.entries()].map(([slug, g]) => {
      const domP = top(g.purps), domB = top(g.brands);
      const second = [...g.purps.entries()].sort((a, b) => b[1] - a[1])[1];
      const desc = (domB ? (IC_BRANDS[domB[0]] || {}).name || domB[0] : "") +
        (second && second[1] / g.n >= 0.25 ? " · " + T("p_" + second[0]) : "");
      return {
        slug, n: g.n, img: g.img, title: slug === "__none" ? T("series_none") : (g.sname || slug),
        kicker: domP ? T("p_" + domP[0]) : "", desc
      };
    }).sort((a, b) => (a.slug === "__none" ? 1 : b.slug === "__none" ? -1 : b.n - a.n));
    const head = rows.slice(0, SERIES_CAP), rest = rows.slice(SERIES_CAP);
    const cardOf = r => tcard({
      img: r.img || DIVS.find(d => d.id === cat).img, kicker: r.kicker,
      title: r.title, desc: r.desc, count: r.n, attrs: `data-tser="${esc(r.slug)}"`
    });
    grid.innerHTML = `<div class="tcards tcards-ser">` +
      head.map(cardOf).join("") +
      (rest.length ? `<button type="button" class="tcard tcard-more" data-tmore>
        <span class="tc-tx"><b class="tc-t">${esc(T("more_series"))}</b>
        <span class="tc-f"><i>${rest.length}</i> <u>→</u></span></span></button>` : "") +
      `</div>`;
    lastSeriesRest = rest.map(cardOf);
  }
  let lastSeriesRest = [];

  /* ---------- mode boards (§14 MODES) ---------- */
  function renderLive(grid) {
    const cat = IC.state.cat;
    let facs = ((window.ICL ? ICL.contextFor("cat") : (IC_DATA.facilities || [])) || []).filter(f => f.img);
    let note = "";
    if (cat && window.ICL) {
      const mine = facs.filter(f => ICL.catOf(f) === cat);
      if (mine.length) { facs = mine; note = ""; } else { note = T("live_no_ctx"); }
    }
    if (IC.state.brands.size) note = note || T("live_brand_note");
    const header = `<div class="proj-cta-row live-explainer"><b>${facs.length} · ${esc(T("live_note"))}</b><span>Реални снимки от изпълнени обекти. Избери карта, за да разгледаш обекта — това не променя филтрите в каталога.</span>${note ? `<span class="facet-lbl">${esc(note)}</span>` : ""}</div>`;
    grid.innerHTML = header + facs.map((f, i) => `
      <button class="proj-card" data-proj="${IC_DATA.facilities.indexOf(f)}" aria-label="${esc(f.t)}">
        <img src="${esc(f.img)}" alt="${esc(f.t)}" loading="lazy" decoding="async">
        <div class="pb"><div class="pn">${esc(f.t)}</div><div class="pl">${esc(f.loc || "")}</div>
        <span class="ctapill">${esc(T("live_note"))}</span></div></button>`).join("");
  }
  function renderProject(grid) {
    const tray = IC.state.tray;
    let head = "";
    if (tray.size) {
      head = `<div class="proj-cta-row">
          <b>${tray.size} ${esc(T("diy_items"))}</b>
          <button class="btn solid" data-open-tray>${esc(T("send"))}</button>
          <button class="btn ghost" data-clear-tray>${esc(T("tray_clear"))}</button>
        </div>`;
    }
    // suggestions: context-aware when filters exist; curated brand-spread when not
    const active = IC.state.cat || IC.state.purp.size || IC.state.mats.size || IC.state.brands.size || IC.state.ages.size || IC.state.q || IC.state.rec;
    let sugg, label;
    if (active) {
      sugg = IC.filtered().filter(p => !tray.has(p.id)).slice(0, 24);
      label = T("tray_suggest");
    } else {
      // curated spread: one pick per purpose, rotating brands so it never looks like a dump
      const seen = new Set(), seenBrand = new Set(); sugg = [];
      for (const p of IC.products) {
        if (tray.has(p.id) || seen.has(p.purp) || seenBrand.has(p.brand)) continue;
        seen.add(p.purp); seenBrand.add(p.brand); sugg.push(p);
        if (sugg.length >= 16) break;
      }
      label = T("tray_curated");
    }
    const suggHtml = sugg.length ? `
      <div class="proj-sugg-h">${esc(label)} <span class="facet-lbl">(${sugg.length})</span></div>` +
      sugg.map(p => cardHTML(p)).join("") : "";
    const selHtml = tray.size
      ? [...tray.entries()].map(([id, qty]) => {
        const p = IC.byId.get(id); if (!p) return "";
        return `<div class="tray-item big">
            <img src="${esc(p.img[0] || "")}" alt="${esc(p.n)}" loading="lazy">
            <span class="ti-mid"><span class="ti-n">${esc(displayName(p))}</span><br>
            <span class="ti-c">${esc((IC_BRANDS[p.brand] || {}).name || p.brand)}${p.code ? " · " + esc(p.code) : ""}</span>
            <span class="ti-qty"><button data-qty="-1" data-qid="${esc(id)}">−</button><b>${qty}</b><button data-qty="1" data-qid="${esc(id)}">+</button></span></span>
            <button class="ti-x" data-rm="${esc(id)}" aria-label="×">×</button></div>`;
      }).join("")
      : `<div class="proj-empty">${esc(T("tray_empty"))}</div>`;
    grid.innerHTML = `<div class="proj-board">${head}${selHtml}</div>` +
      (sugg.length ? `<div class="grid board-sugg" style="margin-top:1.2rem">${suggHtml}</div>` : "");
  }

  function render() {
    const grid = $("#grid");
    const mode = IC.state.mode;
    grid.classList.toggle("board-mode", mode !== "catalog");
    $("#empty").hidden = true;
    if (mode === "live") { renderLive(grid); return; }
    if (mode === "project") { renderProject(grid); return; }
    /* catalog mode — Gebal rail + Toros browse cards / product grid */
    const bm = browseMode();
    list = sortList(IC.filtered());
    shown = 0; autoBatches = 0;
    grid.innerHTML = "";
    if (bm === "divisions") { heroLanding(grid); $("#gridMore").innerHTML = ""; return; }
    if (bm === "series" && IC.hasSeries(IC.state.cat)) { seriesCards(grid); $("#gridMore").innerHTML = ""; return; }
    $("#empty").hidden = list.length > 0;
    if (!list.length) { renderEmptyAssist(); $("#gridMore").innerHTML = ""; return; }
    renderMore(false);
  }

  function renderEmptyAssist() {
    const st = IC.state;
    const last = $("#emptyLast");
    last.hidden = !st.lastOp;
    // sensible suggestions: top purposes ignoring current purp/ages with counts > 0
    const sugg = [];
    const cat = st.cat;
    const seenPurp = new Set();
    for (const p of IC.products) {
      if (seenPurp.has(p.purp) || sugg.length >= 5) continue;
      if (cat && p.cat !== cat) continue;
      seenPurp.add(p.purp);
      sugg.push(p.purp);
    }
    $("#emptySugg").innerHTML = sugg.length
      ? `<span class="facet-lbl">${esc(T("empty_suggest"))}:</span>` + sugg.map(v =>
        `<button class="chip" data-sugg="${esc(v)}">${esc(T("p_" + v))}</button>`).join("")
      : "";
  }

  /* re-render on any store change (cheap: batches) */
  function bind() {
    $("#emptyReset").addEventListener("click", () => IC.clearAll(true));
    $("#emptyLast").addEventListener("click", () => IC.clearLastOp());
    document.addEventListener("click", e => {
      const sg = e.target.closest("[data-sugg]");
      if (sg) { // suggestion: apply purpose (cat if none, keep it honest as a normal filter)
        const v = sg.dataset.sugg;
        if (!IC.state.cat) { /* infer cat of that purpose isn't tracked; let deck show it */ }
        IC.toggle("purp", v);
      }
      if (e.target.closest("[data-open-tray]")) { $("#trayBtn") && $("#trayBtn").click(); }
      if (e.target.closest("[data-clear-tray]")) { IC.trayClear(); }
      const rm2 = e.target.closest("#grid [data-rm]");
      if (rm2) { IC.trayToggle(rm2.dataset.rm); }
      const qt = e.target.closest("#grid [data-qty]");
      if (qt) { IC.trayQty(qt.dataset.qid, parseInt(qt.dataset.qty, 10)); }
    });
    $("#grid").addEventListener("click", e => {
      const actBtn = e.target.closest("[data-act]");
      if (!actBtn) return;
      const card = e.target.closest(".card");
      if (!card) return;
      const id = card.dataset.id;
      const act = actBtn.dataset.act;
      if (act === "quick") window.ICO && ICO.quickView(id);
      if (act === "add") { window.ICO && ICO.trayToggle(id); syncAddBtn(card, id); }
      if (act === "sim") window.ICH && ICH.applyOf(id);
      e.stopPropagation();
    });
    /* hero search commits q like the toolbar search — one keystroke path */
    $("#grid").addEventListener("submit", e => {
      if (e.target.id !== "heroSearch") return;
      e.preventDefault();
      const q = $("#heroQ"); IC.setQ(q ? q.value.trim() : "");
    });
    /* Toros browse cards: division → setCat; series → commit series facet; expander appends rest */
    $("#grid").addEventListener("click", e => {
      const tm = e.target.closest("[data-tmore]");
      if (tm) {
        const wrap = tm.closest(".tcards-ser");
        if (wrap && lastSeriesRest.length) { tm.remove(); wrap.insertAdjacentHTML("beforeend", lastSeriesRest.join("")); lastSeriesRest = []; }
        return;
      }
      const tc = e.target.closest("[data-tcat]");
      if (tc) { IC.setCat(tc.dataset.tcat); return; }
      const ts = e.target.closest("[data-tser]");
      if (ts) { IC.toggle("series", ts.dataset.tser); return; }
      if (e.target.closest("[data-act]")) return;
      if (e.target.closest("[data-proj]")) return; // project/live cards handle themselves
      const card = e.target.closest(".card");
      if (card) location.assign("product.html?p=" + encodeURIComponent(card.dataset.id));
    });
    /* keyboard: Enter/Space on focused card → product page */
    $("#grid").addEventListener("keydown", e => {
      if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("card")) {
        e.preventDefault(); location.assign("product.html?p=" + encodeURIComponent(e.target.dataset.id));
      }
    });
  }
  function syncAddBtn(card, id) {
    const b = card.querySelector('[data-act="add"]');
    if (!b) return;
    b.classList.toggle("added", window.ICO && ICO.tray.has(id));
  }

  return { render, bind, displayed: () => list.slice(0, shown), listRef: () => list, displayName };
})();
