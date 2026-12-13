/* news.js — InfraNews feed (news.html), mirrored from infraconcept.bg/news/.
   Entries come from data/news.js (IC_NEWS); rows link out to the live articles.
   Category pills filter client-side; the right panel shows the active item's image. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;

  const L = {
    bg: { all: "Всички", other: "Други", objects: "Нови обекти", products: "Нови продукти", partners: "Партньорства", events: "Събития",
          sub: "Фирмени новини — партньорства, събития и нови реализирани обекти на Инфра Концепт.", title: "Infra<em>News.</em>" },
    en: { all: "All", other: "Other", objects: "New projects", products: "New products", partners: "Partnerships", events: "Events",
          sub: "Company news — partnerships, events and newly completed projects by Infraconcept.", title: "Infra<em>News.</em>" },
  };
  const l = k => (L[IC.state.lang] || L.bg)[k] || L.bg[k] || k;

  const CATS = ["all", "other", "objects", "products", "partners", "events"];
  let active = "all", featIdx = 0;

  const items = () => (window.IC_NEWS || []).filter(p => active === "all" || p.cat === active);

  function renderCats() {
    $("#nwCats").innerHTML = CATS.map(c =>
      `<button type="button" class="aud-sub${c === active ? " on" : ""}" data-nwcat="${c}">${esc(l(c))}</button>`).join("");
    $("#nwCats").querySelectorAll("[data-nwcat]").forEach(b =>
      b.onclick = () => { active = b.dataset.nwcat; featIdx = 0; renderCats(); renderFeed(); });
  }

  function dstr(iso) { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; }

  function renderFeed() {
    const rows = items();
    $("#nwList").innerHTML = rows.map((p, i) => `
      <a class="nw-row${i === featIdx ? " on" : ""}" href="${esc(p.link)}" target="_blank" rel="noopener" data-nwi="${i}">
        <span class="nw-date">${esc(dstr(p.d))}</span>
        <span class="nw-main">
          <span class="nw-title">${esc(p.t)}</span>
          <span class="nw-cat">${esc(l(p.cat))}</span>
        </span>
        <span class="nw-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9 8.5 14.5 12 9 15.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      </a>`).join("");
    $("#nwList").querySelectorAll("[data-nwi]").forEach(a => {
      a.addEventListener("mouseenter", () => { featIdx = +a.dataset.nwi; markOn(); showFeat(rows); });
      a.addEventListener("focus", () => { featIdx = +a.dataset.nwi; markOn(); showFeat(rows); });
    });
    showFeat(rows);
  }
  function markOn() {
    $("#nwList").querySelectorAll(".nw-row").forEach((r, i) => r.classList.toggle("on", i === featIdx));
  }
  function showFeat(rows) {
    const im = $("#nwFeat"); if (!im) return;
    const it = rows[featIdx] || rows[0];
    if (!it || !it.img) { im.closest(".nw-feat").hidden = true; return; }
    im.closest(".nw-feat").hidden = false;
    if (im.getAttribute("src") !== it.img) { im.src = it.img; im.alt = it.t; }
  }

  function applyLang() {
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T("menu_news")}`;
    $("#nwTitle").innerHTML = l("title");
    $("#nwSub").textContent = l("sub");
    document.querySelectorAll("#hdrNav [data-navk]").forEach(a => a.textContent = T(a.dataset.navk));
    $("#footNote").textContent = T("foot_note");
    $("#trayT").textContent = T("tray_title"); $("#trayNote").textContent = T("tray_note");
    $("#traySend").textContent = T("send"); $("#trayCopy").textContent = T("copy");
    const exb = $("#trayExport"); if (exb) exb.textContent = T("export_json");
    $("#trayName").placeholder = T("fname"); $("#trayEmail").placeholder = T("femail"); $("#trayMsg").placeholder = T("fmsg");
    const trCl = $("#trayClear"); if (trCl) trCl.textContent = T("tray_clear");
    document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === IC.state.lang));
    renderCats(); renderFeed();
  }
  function buildLang() {
    const sw = $("#langSw");
    sw.innerHTML = IC_I18N.langs.map(x => `<button data-lang="${x.id}" title="${esc(x.name)}">${esc(x.short)}</button>`).join("");
    sw.addEventListener("click", e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      IC.setLang(b.dataset.lang);
    });
  }

  function boot() {
    if (window.ICA) ICA.apply();
    buildLang();
    if (window.ICO) ICO.bind();
    applyLang();
    IC.on(what => { if (what === "lang") applyLang(); });
    window.appReady = true;
    clearTimeout(window.__bootWatch);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
