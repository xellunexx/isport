/* corporate-pages.js — Interactive controllers for Slice 6 corporate & editorial pages:
   - catalogs.html (division filter + search)
   - matinale.html (D3=A chronological daily grouping + tag filter + archive search)
   - filosofiya.html (FAQ accordion)
   - karieri.html (career track selector pre-filling application form) */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function filterMatinale(entries, opts) {
    const list = Array.isArray(entries) ? entries : [];
    const tag = (opts && opts.tag) || "all";
    const q = String((opts && opts.query) || "").trim().toLowerCase();
    return list.filter(item => {
      if (tag !== "all" && (!Array.isArray(item.tags) || !item.tags.includes(tag))) return false;
      if (!q) return true;
      const hay = `${item.title || ""} ${item.summary || ""} ${item.source || ""} ${item.dateLabel || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function groupByDate(entries) {
    const groups = [];
    const map = new Map();
    for (const item of entries) {
      const k = item.date || "other";
      if (!map.has(k)) {
        const g = { date: k, label: item.dateLabel || k, items: [] };
        map.set(k, g);
        groups.push(g);
      }
      map.get(k).items.push(item);
    }
    return groups;
  }

  function initCatalogs() {
    const grid = document.getElementById("catalogsGrid");
    if (!grid || !window.IC_CATALOGS) return;
    const data = window.IC_CATALOGS;
    const filterHost = document.getElementById("catalogsFilters");
    const searchInput = document.getElementById("catalogsSearch");
    let activeDiv = "all";

    if (filterHost) {
      filterHost.innerHTML = data.divisions.map(d =>
        `<button type="button" class="corp-chip${d.id === "all" ? " on" : ""}" data-cat-div="${esc(d.id)}">${esc(d.label)}</button>`
      ).join("");
      filterHost.addEventListener("click", e => {
        const btn = e.target.closest("[data-cat-div]");
        if (!btn) return;
        activeDiv = btn.getAttribute("data-cat-div") || "all";
        filterHost.querySelectorAll("[data-cat-div]").forEach(b => b.classList.toggle("on", b === btn));
        render();
      });
    }

    if (searchInput) searchInput.addEventListener("input", render);

    function render() {
      const q = searchInput ? searchInput.value.trim().toLowerCase() : "";
      const items = data.items.filter(it => {
        if (activeDiv !== "all" && it.division !== activeDiv) return false;
        if (!q) return true;
        return `${it.title} ${it.brand} ${it.desc}`.toLowerCase().includes(q);
      });
      if (!items.length) {
        grid.innerHTML = `<p class="corp-empty">Няма намерени каталози за зададения филтър.</p>`;
        return;
      }
      grid.innerHTML = items.map(it => `<article class="corp-cat-card">
        <div class="corp-cat-thumb"><img src="${esc(it.img)}" alt="${esc(it.title)}" loading="lazy"></div>
        <div class="corp-cat-body">
          <div class="corp-cat-meta"><span>${esc(it.brand)}</span><span>${esc(it.pages)}</span></div>
          <h3>${esc(it.title)}</h3>
          <p>${esc(it.desc)}</p>
          <div class="corp-cat-actions">
            <a class="corp-btn corp-btn--primary" href="${esc(it.catalogUrl)}">Разгледай продуктите</a>
            <a class="corp-btn corp-btn--ghost" href="#catalog-request" data-req-cat="${esc(it.title)}">Заяви PDF</a>
          </div>
        </div>
      </article>`).join("");
    }

    grid.addEventListener("click", e => {
      const a = e.target.closest("[data-req-cat]");
      if (!a) return;
      const topicEl = document.getElementById("catReqTopic");
      if (topicEl) topicEl.value = `PDF Каталог: ${a.getAttribute("data-req-cat")}`;
    });

    render();
  }

  function initMatinale() {
    const listHost = document.getElementById("matinaleList");
    if (!listHost || !window.IC_MATINALE) return;
    const data = window.IC_MATINALE;
    const tagHost = document.getElementById("matinaleTags");
    const searchEl = document.getElementById("matinaleSearch");
    const countEl = document.getElementById("matinaleCount");
    const tagMap = new Map(data.tags.map(t => [t.id, t.label]));
    let activeTag = "all";

    if (tagHost) {
      tagHost.innerHTML = data.tags.map(t =>
        `<button type="button" class="corp-chip${t.id === "all" ? " on" : ""}" data-mat-tag="${esc(t.id)}">${esc(t.label)}</button>`
      ).join("");
      tagHost.addEventListener("click", e => {
        const btn = e.target.closest("[data-mat-tag]");
        if (!btn) return;
        activeTag = btn.getAttribute("data-mat-tag") || "all";
        tagHost.querySelectorAll("[data-mat-tag]").forEach(b => b.classList.toggle("on", b === btn));
        render();
      });
    }

    if (searchEl) searchEl.addEventListener("input", render);

    function render() {
      const q = searchEl ? searchEl.value : "";
      const filtered = filterMatinale(data.entries, { tag: activeTag, query: q });
      if (countEl) countEl.textContent = `${filtered.length} публикации`;
      if (!filtered.length) {
        listHost.innerHTML = `<p class="corp-empty">Няма публикации, съответстващи на търсенето.</p>`;
        return;
      }
      const groups = groupByDate(filtered);
      listHost.innerHTML = groups.map(g => `<section class="mat-day">
        <h2 class="mat-day-head">${esc(g.label)}</h2>
        <div class="mat-day-items">
          ${g.items.map(it => `<article class="mat-item">
            <div class="mat-item-meta">
              <time class="mat-time">${esc(it.time)}</time>
              <span class="mat-src">${esc(it.source)}</span>
              <span class="mat-tags">${it.tags.map(t => `<span class="mat-tag">${esc(tagMap.get(t) || t)}</span>`).join("")}</span>
            </div>
            <h3><a href="${esc(it.href)}">${esc(it.title)}</a></h3>
            <p>${esc(it.summary)}</p>
          </article>`).join("")}
        </div>
      </section>`).join("");
    }

    render();
  }

  function initFaq() {
    const btns = Array.from(document.querySelectorAll("[data-faq-btn]") || []);
    btns.forEach(btn => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("aria-controls");
        const panel = pid && document.getElementById(pid);
        const open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        const ic = btn.querySelector(".corp-faq-ic");
        if (ic) ic.textContent = open ? "+" : "−";
        if (panel) panel.hidden = open;
      });
    });
  }

  function initCareers() {
    const host = document.getElementById("careersTracks");
    if (!host || !window.IC_CAREERS) return;
    host.addEventListener("click", e => {
      const btn = e.target.closest("[data-career-pick]");
      if (!btn) return;
      const topic = document.getElementById("careerTopic");
      if (topic) topic.value = btn.getAttribute("data-career-pick") || "";
    });
  }

  function boot() {
    initCatalogs();
    initMatinale();
    initFaq();
    initCareers();
  }

  window.IC_CORP = { filterMatinale, groupByDate, boot };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
