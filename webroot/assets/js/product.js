/* product.js — dedicated product page (product.html?p=<id>).
   Gebal-style detail: gallery, code/brand/series, specs, materials, related, tray CTA.
   Labels reuse IC_I18N keys; page copy BG-canonical via ICT. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;
  const dispName = p => (window.ICG ? ICG.displayName(p) : p.n.replace(/\s*[–-]\s*\S+\s*$/, m => p.code && m.includes(p.code) ? "" : m));

  function buildLang() {
    const sw = $("#langSw");
    sw.innerHTML = IC_I18N.langs.map(l => `<button data-lang="${l.id}" title="${esc(l.name)}">${esc(l.short)}</button>`).join("");
    sw.addEventListener("click", e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      IC.setLang(b.dataset.lang);
    });
  }
  function applyChrome() {
    document.documentElement.lang = IC.state.lang;
    const p = prod(); document.title = `${T("site")} — ${p ? dispName(p) : T("menu_catalog")}`;
    $("#trayT").textContent = T("tray_title"); $("#trayNote").textContent = T("tray_note");
    $("#traySend").textContent = T("send"); $("#trayCopy").textContent = T("copy");
    const exb = $("#trayExport"); if (exb) exb.textContent = T("export_json");
    $("#trayName").placeholder = T("fname"); $("#trayEmail").placeholder = T("femail"); $("#trayMsg").placeholder = T("fmsg");
    const trCl = $("#trayClear"); if (trCl) trCl.textContent = T("tray_clear");
    $("#footNote").textContent = T("foot_note");
    const mono = document.documentElement.dataset.concept === "monograph";
    document.querySelectorAll("#hdrNav a").forEach(a => {
      const href = a.getAttribute("href");
      if (mono && href === "index.html#brands") { a.textContent = IC.state.lang === "bg" ? "Производители" : T("menu_brands"); return; }
      const navk = a.getAttribute("data-navk");
      if (navk) { a.textContent = T(navk); return; }
      const map = { "catalog.html": "menu_catalog", "index.html#aud": "menu_aud", "projects.html": "menu_projects", "uslugi.html": "menu_services", "index.html#brands": "menu_brands", "about.html": "menu_about", "blog.html": "menu_blog", "news.html": "menu_news", "index.html#contacts": "menu_contacts" };
      const k = map[href]; if (k) a.textContent = T(k);
    });
    document.querySelectorAll("#langSw button").forEach(b => b.classList.toggle("on", b.dataset.lang === IC.state.lang));
  }

  function prod() {
    const id = new URLSearchParams(location.search).get("p");
    return id ? IC.byId.get(decodeURIComponent(id)) : null;
  }

  function render() {
    const p = prod();
    const host = $("#pd");
    if (!p) {
      host.innerHTML = `<div class="pd-miss"><h1>${esc(T("no_results"))}</h1><p>${esc(T("no_results_hint"))}</p><a class="btn solid" href="catalog.html">${esc(T("back_catalog"))}</a></div>`;
      return;
    }
    const b = IC_BRANDS[p.brand] || {};
    const imgs = (p.img || []).filter(Boolean);
    const specs = [
      [T("dims"), p.sp && p.sp.d], [T("fall"), p.sp && p.sp.f],
      [T("users"), p.sp && p.sp.u], [T("zone"), p.sp && p.sp.z],
      p.age ? [T("ageLbl"), `${p.age[0]}${p.age[1] >= 99 ? "+" : "–" + p.age[1]} ${T("age_years")}`] : null,
      p.sname ? [T("seriesLbl"), p.sname] : null,
    ].filter(row => row && row[1] != null && String(row[1]).trim() !== "");
    const rel = IC.products.filter(x => x.id !== p.id && x.img && x.img.length && (x.purp === p.purp || (x.series && x.series === p.series))).slice(0, 8);
    const inTray = window.ICO && ICO.tray.has(p.id);
    const catHash = "catalog.html#/c?" + new URLSearchParams({ cat: p.cat || "", purp: p.purp || "" }).toString();

    host.innerHTML = `
    <nav class="pd-crum"><a href="index.html">${esc(T("site"))}</a> · <a href="catalog.html">${esc(T("menu_catalog"))}</a> · <a href="${catHash}">${esc(T("cat_" + p.cat))}</a></nav>
    <div class="pd">
      <div class="pd-media">
        <div class="pd-img"><img id="pdImg" src="${esc(imgs[0] || "")}" alt="${esc(p.n)}"></div>
        ${imgs.length > 1 ? `<div class="pd-thumbs">${imgs.map((im, i) => `<button class="${i === 0 ? "on" : ""}" data-pimg="${esc(im)}" aria-label="img ${i + 1}"><img src="${esc(im)}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div class="pd-body">
        <p class="pd-code">${[p.code, b.name || p.brand].filter(Boolean).map(esc).join(" · ")}</p>
        <h1 class="pd-t">${esc(dispName(p))}</h1>
        <div class="pd-chips">
          <a class="fchip" href="catalog.html#/c?cat=${esc(p.cat)}">${esc(T("cat_" + p.cat))}</a>
          <a class="fchip" href="${catHash}">${esc(T("p_" + p.purp))}</a>
          ${p.mats.map(m => `<a class="fchip" href="catalog.html#/c?mat=${esc(m)}">${esc(T("mat_" + m))}</a>`).join("")}
          ${p.age ? `<span class="fchip">${esc(T("ageLbl"))}: ${p.age[0]}${p.age[1] >= 99 ? "+" : "–" + p.age[1]}</span>` : ""}
        </div>
        ${specs.length ? `<table class="pd-specs">${specs.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>` : ""}
        ${p.pdfs && p.pdfs.length ? `<div class="pd-links">${p.pdfs.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(T("datasheet"))} ↗</a>`).join("")}</div>` : ""}
        <div class="pd-actions">
          <button class="btn solid" id="pdAdd">${inTray ? "✓ " + esc(T("added")) : "+ " + esc(T("add"))}</button>
          <a class="btn ghost" href="${catHash}">${esc(T("similar"))} ${esc(T("in_cat"))} →</a>
        </div>
        ${b.name ? `<a class="pd-brand" href="catalog.html#/c?brand=${esc(p.brand)}">
          <img src="img/brands/${esc(p.brand)}.png" alt="" onerror="this.remove()">
          <span><b>${esc(b.name)}</b><i>${esc(b.country || "")} · est. ${esc(b.est || "")}</i></span><u>→</u></a>` : ""}
      </div>
    </div>
    <section class="pd-docs">
      <div class="pd-drawing" id="pdDrawing" hidden></div>
      <div class="pd-dl">
        <h2 class="pd-sec-t">${esc(T("downloads"))}</h2>
        <ul class="pd-dl-list" id="pdDl">
          ${imgs.map((im, i) => `<li><a href="${esc(im)}" download><span>${esc(dispName(p))} — ${i + 1}</span><i>${esc((im.split(".").pop() || "").toUpperCase())} ↓</i></a></li>`).join("")}
          ${(p.pdfs || []).map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(T("datasheet"))}</span><i>PDF ↓</i></a></li>`).join("")}
          <li><button type="button" id="pdPrint"><span>${esc(dispName(p))}</span><i>PDF / печат</i></button></li>
        </ul>
      </div>
    </section>
    ${rel.length ? `<h2 class="pd-rel-t">${esc(T("rel_products"))}</h2>
    <div class="pd-rel">${rel.map(r => `
      <a class="pd-rel-i" href="product.html?p=${encodeURIComponent(r.id)}">
        <img src="${esc(r.img[0])}" alt="" loading="lazy"><span>${esc(dispName(r))}</span><i>${esc((IC_BRANDS[r.brand] || {}).name || r.brand)}</i></a>`).join("")}</div>` : ""}
    <div class="pd-cta">
      <a class="btn ghost" href="catalog.html">${esc(T("back_catalog"))}</a>
      <a class="btn ghost" href="projects.html">${esc(T("menu_projects"))}</a>
    </div>`;

    const add = $("#pdAdd");
    if (add) add.onclick = () => { window.ICO && ICO.trayToggle(p.id); add.textContent = (window.ICO && ICO.tray.has(p.id)) ? "✓ " + T("added") : "+ " + T("add"); };
    const pr = $("#pdPrint"); if (pr) pr.onclick = () => window.print();
    // Supplier CAD drawings arrive as secondary product images (index >= 1).
    // If no raster CAD image is present, render a factual architectural dimension schematic from real p.sp values.
    function renderDimFallback() {
      const panel = $("#pdDrawing");
      if (!panel || !panel.hidden || !p.sp) return;
      const d = p.sp.d || "", z = p.sp.z || "", f = p.sp.f || "";
      if (!d && !z && !f) return;
      panel.innerHTML = `<h2 class="pd-sec-t">${esc(T("drawing"))}</h2>
        <div class="pd-schematic" role="img" aria-label="${esc(T("drawing"))}">
          <svg viewBox="0 0 560 280" width="560" height="280" aria-hidden="true">
            <rect x="70" y="44" width="420" height="172" fill="none" stroke="#999" stroke-width="1" stroke-dasharray="6 4"/>
            <rect x="130" y="76" width="300" height="108" fill="#fff" stroke="#151515" stroke-width="1.5"/>
            <line x1="130" y1="204" x2="430" y2="204" stroke="#151515" stroke-width="1"/>
            <line x1="130" y1="198" x2="130" y2="210" stroke="#151515" stroke-width="1"/>
            <line x1="430" y1="198" x2="430" y2="210" stroke="#151515" stroke-width="1"/>
            <text x="280" y="236" text-anchor="middle" fill="#151515" font-size="13" font-family="Inter,sans-serif" font-weight="600">${esc(d ? `${T("dims")}: ${d}` : (z ? `${T("zone")}: ${z}` : `${T("fall")}: ${f}`))}</text>
            ${z ? `<text x="280" y="30" text-anchor="middle" fill="#555" font-size="11" font-family="Inter,sans-serif" letter-spacing="1">${esc(T("zone").toUpperCase())}: ${esc(z)}</text>` : ""}
            ${f ? `<text x="280" y="135" text-anchor="middle" fill="#555" font-size="12" font-family="Inter,sans-serif">${esc(T("fall"))}: ${esc(f)}</text>` : ""}
          </svg>
        </div>`;
      panel.hidden = false;
    }
    const candidates = imgs.slice(1);
    if (window.ICO && ICO.isDrawingImage && candidates.length) {
      let pending = candidates.length, found = false;
      const done = () => { if (--pending === 0 && !found) renderDimFallback(); };
      candidates.forEach(src => {
        const probe = new Image();
        probe.onload = () => {
          let hit = false; try { hit = ICO.isDrawingImage(probe); } catch (_) { }
          const panel = $("#pdDrawing");
          if (hit && panel && !found) {
            found = true;
            panel.innerHTML = `<h2 class="pd-sec-t">${esc(T("drawing"))}</h2><div class="pd-drawing-frame"><img src="${esc(src)}" alt="${esc(T("drawing"))}"></div>`;
            panel.hidden = false;
            const list = $("#pdDl");
            if (list) list.insertAdjacentHTML("afterbegin", `<li><a href="${esc(src)}" download><span>${esc(T("drawing"))}</span><i>${esc((src.split(".").pop() || "").toUpperCase())} ↓</i></a></li>`);
          }
          done();
        };
        probe.onerror = done;
        probe.src = src;
      });
    } else {
      renderDimFallback();
    }
    host.querySelectorAll("[data-pimg]").forEach(btn => btn.addEventListener("click", () => {
      $("#pdImg").src = btn.dataset.pimg;
      host.querySelectorAll("[data-pimg]").forEach(x => x.classList.toggle("on", x === btn));
    }));
  }

  function boot() {
    if (window.ICA) ICA.apply();
    buildLang();
    if (window.ICO) ICO.bind();
    applyChrome(); render();
    IC.on(what => { if (what === "lang" || what === "tray") { applyChrome(); render(); } });
    window.appReady = true;
    clearTimeout(window.__bootWatch);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
