/* blog.js — local InfraБлог listing. Posts come from data/posts.js (IC_POSTS,
   mirrored from infraconcept.bg WP); cards link out to the live articles.
   Category chips filter client-side. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;

  const L = {
    bg: { all: "Всички", igra: "Игра", nastilki: "Настилки", park: "Парк", polezno: "Полезно", produkti: "Продукти", proizvoditeli: "Производители", sport: "Спорт", sub: "Статии, новини и полезни материали за настилки, детски площадки, спортни зони и паркове." },
    en: { all: "All", igra: "Play", nastilki: "Surfacing", park: "Park", polezno: "Useful", produkti: "Products", proizvoditeli: "Manufacturers", sport: "Sport", sub: "Articles, news and guides on surfacing, playgrounds, sports zones and parks." },
  };
  const l = k => (L[IC.state.lang] || L.bg)[k] || L.bg[k] || k;

  let active = "all";
  function cats() {
    const seen = new Set();
    (window.IC_POSTS || []).forEach(p => (p.cats || []).forEach(c => seen.add(c)));
    return ["all", ...seen];
  }
  function renderCats() {
    $("#blCats").innerHTML = cats().map(c =>
      `<button type="button" class="aud-sub${c === active ? " on" : ""}" data-blcat="${c}">${esc(l(c))}</button>`).join("");
    $("#blCats").querySelectorAll("[data-blcat]").forEach(b => b.onclick = () => { active = b.dataset.blcat; renderCats(); renderGrid(); });
  }
  function renderGrid() {
    const rows = (window.IC_POSTS || []).filter(p => active === "all" || (p.cats || []).includes(active));
    $("#blGrid").innerHTML = rows.map(p => `
      <a class="blog-card" href="${esc(p.link)}" target="_blank" rel="noopener">
        ${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.title)}" loading="lazy" decoding="async">` : ""}
        <div class="bc-body">
          <span class="bc-meta">${esc(p.date)}${(p.cats || []).length ? " · " + p.cats.map(c => esc(l(c))).join(", ") : ""}</span>
          <span class="bc-title">${esc(p.title)}</span>
          ${p.excerpt ? `<span class="bc-exc">${esc(p.excerpt)}…</span>` : ""}
        </div>
      </a>`).join("");
  }

  function applyLang() {
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T("menu_blog")}`;
    $("#blSub").textContent = l("sub");
    document.querySelectorAll("#hdrNav [data-navk]").forEach(a => a.textContent = T(a.dataset.navk));
    $("#footNote").textContent = T("foot_note");
    $("#trayT").textContent = T("tray_title"); $("#trayNote").textContent = T("tray_note");
    $("#traySend").textContent = T("send"); $("#trayCopy").textContent = T("copy");
    const exb = $("#trayExport"); if (exb) exb.textContent = T("export_json");
    $("#trayName").placeholder = T("fname"); $("#trayEmail").placeholder = T("femail"); $("#trayMsg").placeholder = T("fmsg");
    const trCl = $("#trayClear"); if (trCl) trCl.textContent = T("tray_clear");
    document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === IC.state.lang));
    renderCats(); renderGrid();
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
