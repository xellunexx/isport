/* projects.js — dedicated projects explorer (projects.html).
   Gebal-style facet bar + sort + load-more over an irregular masonry grid.
   Reuses IC_DATA.facilities, IC_PROJECT_TAGS, IC store (lang/tray), ICO modal. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;

  /* page-local copy (same pattern as project-explorer.js — bg canonical, en fallback) */
  const L = {
    bg: {
      all:"Всички", play:"Детски площадки", sport:"Спорт", park:"Паркови зони", urban:"Градски дизайн", other:"Други обекти",
      type:"Тип обект", city:"Град", newest:"Най-нови", oldest:"Най-стари", az:"А → Я", za:"Я → А",
      more:"Покажи още", res:"обекта", none:"Нищо по тези филтри", none_hint:"Махнете филтър или нулирайте."
    },
    en: {
      all:"All", play:"Playgrounds", sport:"Sport", park:"Park areas", urban:"Urban design", other:"Other projects",
      type:"Project type", city:"City", newest:"Newest", oldest:"Oldest", az:"A → Z", za:"Z → A",
      more:"Load more", res:"projects", none:"No projects match", none_hint:"Remove a filter or reset."
    },
  };
  const l = k => (L[IC.state.lang] || L.bg)[k] || L.bg[k] || k;

  const TAG_ORDER = ["play", "sport", "park", "urban", "other"];
  /* irregular tile pattern, applied by position in the visible list */
  const PATTERN = ["f", "s", "t", "s", "w", "s", "s", "t", "s", "w", "s", "s"];
  const PAGE = 9;

  const selTypes = new Set(), selCities = new Set();
  let sort = "new", shown = PAGE, openFacet = null;

  const facs = () => (IC_DATA.facilities || []).map((f, i) => ({ f, i, tags: (window.IC_PROJECT_TAGS || {})[i] || ["other"], city: normCity(f.loc) }));
  function normCity(loc) {
    return String(loc || "").replace(/\s+/g, " ").replace(/(гр|с)\.\s*/i, "$1. ").trim() || "—";
  }
  function match(row, except) {
    if (except !== "type" && selTypes.size && !row.tags.some(t => selTypes.has(t))) return false;
    if (except !== "city" && selCities.size && !selCities.has(row.city)) return false;
    return true;
  }
  const visible = () => {
    const rows = facs().filter(r => match(r));
    if (sort === "old") rows.reverse();
    else if (sort === "az") rows.sort((a, b) => a.f.t.localeCompare(b.f.t, IC.state.lang));
    else if (sort === "za") rows.sort((a, b) => b.f.t.localeCompare(a.f.t, IC.state.lang));
    return rows;
  };

  /* ---------- chrome ---------- */
  function applyI18n() {
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T("menu_projects")}`;
    $("#pgT").innerHTML = esc(T("proj_t")).replace(/проекти|projects|projekti|proiecte|έργα/i, m => `<em>${m}</em>`);
    document.querySelectorAll("#hdrNav [data-navk]").forEach(a => a.textContent = T(a.dataset.navk));
    $("#pgD").textContent = T("proj_d");
    $("#pgKicker").textContent = T("site");
    $("#pgSortLbl") && ($("#pgSortLbl").textContent = T("sort"));
    const ss = $("#pgSort");
    ss.innerHTML = ["new", "old", "az", "za"].map(v => `<option value="${v}">${esc(l(v === "new" ? "newest" : v === "old" ? "oldest" : v))}</option>`).join("");
    ss.value = sort;
    const et = $("#pgEmptyT"); if (et) { et.textContent = l("none"); $("#pgEmptyD").textContent = l("none_hint"); }
    const ebtn = $("#pgEmptyReset"); if (ebtn) ebtn.textContent = T("reset");
    $("#pgClear").textContent = T("clear_all");
    $("#footNote").textContent = T("foot_note");
    $("#trayT").textContent = T("tray_title"); $("#trayNote").textContent = T("tray_note");
    $("#traySend").textContent = T("send"); $("#trayCopy").textContent = T("copy");
    const exb = $("#trayExport"); if (exb) exb.textContent = T("export_json");
    $("#trayName").placeholder = T("fname"); $("#trayEmail").placeholder = T("femail"); $("#trayMsg").placeholder = T("fmsg");
    const trCl = $("#trayClear"); if (trCl) trCl.textContent = T("tray_clear");
    document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === IC.state.lang));
  }
  function buildLang() {
    const sw = $("#langSw");
    sw.innerHTML = IC_I18N.langs.map(x => `<button data-lang="${x.id}" title="${esc(x.name)}">${esc(x.short)}</button>`).join("");
    sw.addEventListener("click", e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      IC.setLang(b.dataset.lang);
    });
  }

  /* ---------- facet bar ---------- */
  function facetBtn(key, label, count) {
    return `<button type="button" class="pg-fbtn${count ? " on" : ""}" data-facet="${key}" aria-expanded="false">
      ${esc(label)}${count ? `<span class="n">${count}</span>` : ""}
      <svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    </button>`;
  }
  function renderBar() {
    const rows = facs();
    const tagOpts = TAG_ORDER
      .map(t => ({ v: t, label: l(t), n: rows.filter(r => r.tags.includes(t) && match(r, "type")).length }))
      .filter(o => o.n > 0 || selTypes.has(o.v));
    const cityOpts = [...new Set(rows.map(r => r.city))]
      .sort((a, b) => a.localeCompare(b, "bg"))
      .map(c => ({ v: c, label: c, n: rows.filter(r => r.city === c && match(r, "city")).length }));
    const bar = $("#pgFacets");
    bar.innerHTML =
      `<div class="pg-facet" data-pf="type">${facetBtn("type", l("type"), selTypes.size)}
        <div class="pg-panel" hidden>${tagOpts.map(o => optRow("type", o.v, o.label, o.n, selTypes.has(o.v))).join("")}</div></div>` +
      `<div class="pg-facet" data-pf="city">${facetBtn("city", l("city"), selCities.size)}
        <div class="pg-panel" hidden>${cityOpts.map(o => optRow("city", o.v, o.label, o.n, selCities.has(o.v))).join("")}</div></div>`;
    const cnt = visible().length;
    $("#pgCount").innerHTML = `<b>${cnt}</b> ${esc(l("res"))}`;
    $("#pgClear").hidden = !(selTypes.size || selCities.size);
    if (openFacet) {
      const pf = bar.querySelector(`[data-pf="${openFacet}"]`);
      if (pf) { pf.classList.add("open"); pf.querySelector(".pg-panel").hidden = false; pf.querySelector(".pg-fbtn").setAttribute("aria-expanded", "true"); }
    }
    const more = $("#pgMore");
    more.textContent = l("more");
  }
  function optRow(facet, v, label, n, on) {
    return `<button type="button" class="pg-opt${on ? " on" : ""}" data-f="${facet}" data-v="${esc(v)}">
      <span class="box"><svg viewBox="0 0 10 8" width="9" height="8"><path d="M1 4l2.6 2.6L9 1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span>
      ${esc(label)}<span class="cnt">${n}</span></button>`;
  }
  function closePanels() {
    openFacet = null;
    document.querySelectorAll(".pg-facet.open").forEach(pf => {
      pf.classList.remove("open");
      pf.querySelector(".pg-panel").hidden = true;
      pf.querySelector(".pg-fbtn").setAttribute("aria-expanded", "false");
    });
  }
  function bindBar() {
    $("#pgFacets").addEventListener("click", e => {
      const fb = e.target.closest(".pg-fbtn");
      if (fb) {
        const pf = fb.closest(".pg-facet"), was = pf.classList.contains("open");
        closePanels();
        if (!was) { pf.classList.add("open"); pf.querySelector(".pg-panel").hidden = false; fb.setAttribute("aria-expanded", "true"); openFacet = fb.dataset.facet; }
        return;
      }
      const o = e.target.closest(".pg-opt");
      if (o) {
        const set = o.dataset.f === "type" ? selTypes : selCities;
        set.has(o.dataset.v) ? set.delete(o.dataset.v) : set.add(o.dataset.v);
        shown = PAGE;
        renderAll();
      }
    });
    document.addEventListener("click", e => { if (!e.target.closest(".pg-facet")) closePanels(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") closePanels(); });
    const doClear = () => { selTypes.clear(); selCities.clear(); shown = PAGE; renderAll(); };
    $("#pgClear").addEventListener("click", doClear);
    const er = $("#pgEmptyReset"); if (er) er.addEventListener("click", doClear);
    $("#pgSort").addEventListener("change", e => { sort = e.target.value; shown = PAGE; renderGrid(); });
    $("#pgMore").addEventListener("click", () => { shown += PAGE; renderGrid(); });
  }

  /* ---------- grid ---------- */
  function renderGrid() {
    const rows = visible();
    const list = rows.slice(0, shown);
    $("#pgGrid").innerHTML = list.map((r, k) => {
      const span = PATTERN[k % PATTERN.length];
      return `<button class="pg-card pg-${span}" data-proj="${r.i}" aria-label="${esc(r.f.t)}">
        <img src="${esc(r.f.img)}" alt="${esc(r.f.t)}" loading="lazy" decoding="async">
        <span class="pg-scrim" aria-hidden="true"></span>
        <span class="pg-tags" aria-hidden="true">${r.tags.slice(0, 2).map(t => `<span class="pg-tag">${esc(l(t))}</span>`).join("")}</span>
        <span class="pg-cap"><span class="pg-name">${esc(r.f.t)}</span><span class="pg-loc">${esc(r.city)}</span></span>
      </button>`;
    }).join("");
    $("#pgMore").hidden = shown >= rows.length;
    $("#pgEmpty").hidden = rows.length > 0;
    $("#pgGrid").hidden = rows.length === 0;
  }
  function renderAll() { renderBar(); renderGrid(); }

  /* ---------- boot ---------- */
  function boot() {
    if (window.ICA) ICA.apply();
    buildLang(); bindBar();
    if (window.ICO) ICO.bind();
    if (window.ICL) ICL.bind();
    applyI18n(); renderAll();
    IC.on(what => { if (what === "lang") { applyI18n(); renderAll(); } });
    window.appReady = true;
    clearTimeout(window.__bootWatch);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
