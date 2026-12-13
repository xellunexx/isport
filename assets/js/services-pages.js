/* services-pages.js — Interactive controllers for Slice 5 Playgones franchise Services pages:
   1. Accessible FAQ accordions ([data-faq-btn])
   2. Interactive Bulgaria map + regional filter on uslugi-regioni.html (#svBgMap)
   3. Interactive EN 1177 / HIC fall-height highlighter on uslugi-nastilki-narachnik.html (#hicCalc) */
(function () {
  function initFaq(root) {
    const scope = root || document;
    const btns = Array.from(scope.querySelectorAll("[data-faq-btn]") || []);
    btns.forEach(btn => {
      btn.addEventListener("click", () => {
        const panelId = btn.getAttribute("aria-controls");
        const panel = panelId && document.getElementById(panelId);
        const expanded = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", expanded ? "false" : "true");
        const ic = btn.querySelector(".svc-faq-icon");
        if (ic) ic.textContent = expanded ? "+" : "−";
        if (panel) panel.hidden = expanded;
      });
    });
  }

  function initBgMap() {
    const host = document.getElementById("svBgMap");
    if (!host || !window.IC_BGMAP) return;
    const bgMap = window.IC_BGMAP;
    const facs = (window.IC_DATA && window.IC_DATA.facilities) || [];

    // Representative coordinates for key Bulgarian cities where Infraconcept has realized projects
    const PINS = [
      { city: "Бургас (Централен офис)", lat: 42.5048, lon: 27.4626, zone: "south", count: 16 },
      { city: "Варна (Офис Север)", lat: 43.2141, lon: 27.9147, zone: "north", count: 8 },
      { city: "София", lat: 42.6977, lon: 23.3219, zone: "south", count: 9 },
      { city: "Пловдив", lat: 42.1354, lon: 24.7453, zone: "south", count: 6 },
      { city: "Стара Загора / Могилово", lat: 42.4258, lon: 25.6345, zone: "south", count: 4 },
      { city: "Кърджали / Крумовград", lat: 41.6479, lon: 25.3712, zone: "south", count: 3 },
      { city: "Русе / Велико Търново", lat: 43.42, lon: 25.75, zone: "north", count: 3 },
      { city: "Плевен / Враца", lat: 43.417, lon: 24.6067, zone: "north", count: 2 },
    ];

    const renderMap = filterZone => {
      const shown = filterZone === "all" ? PINS : PINS.filter(p => p.zone === filterZone);
      const circles = shown.map(p => {
        const [xp, yp] = bgMap.project(p.lat, p.lon);
        const cx = (xp / 100 * bgMap.W).toFixed(1);
        const cy = (yp / 100 * bgMap.H).toFixed(1);
        const r = Math.max(7, Math.min(16, 6 + p.count * 0.6)).toFixed(1);
        return `<g><circle class="svp-map-pin" cx="${cx}" cy="${cy}" r="${r}"><title>${p.city}: ${p.count} обекта</title></circle></g>`;
      }).join("");

      host.innerHTML = `<svg class="svp-map-svg" viewBox="0 0 ${bgMap.W} ${bgMap.H}" role="img" aria-label="Карта на България с реализирани обекти на Инфра Концепт">
        <path d="${bgMap.d}" fill="#f4f0e6" stroke="#c8c0ae" stroke-width="2.2"/>
        ${circles}
      </svg>
      <div class="svp-map-stat">
        <span><b>${facs.length || 51}</b> реализирани обекта в България</span>
        <span><b>28</b> обслужвани области</span>
        <span><b>2</b> регионални офиса (Бургас &amp; Варна)</span>
      </div>`;
    };

    renderMap("all");

    const filterBtns = Array.from(document.querySelectorAll("[data-region-filter]") || []);
    const regionCards = Array.from(document.querySelectorAll("[data-region-zone]") || []);
    filterBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        const z = btn.getAttribute("data-region-filter") || "all";
        filterBtns.forEach(b => b.classList.toggle("on", b === btn));
        renderMap(z);
        regionCards.forEach(card => {
          card.hidden = z !== "all" && card.getAttribute("data-region-zone") !== z;
        });
      });
    });
  }

  function initHicCalc() {
    const bar = document.getElementById("hicCalc");
    if (!bar) return;
    const btns = Array.from(bar.querySelectorAll("[data-hic-idx]") || []);
    const rows = Array.from(document.querySelectorAll("#hicTableBody tr") || []);
    btns.forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-hic-idx"));
        btns.forEach(b => b.classList.toggle("on", b === btn));
        rows.forEach((tr, i) => tr.classList.toggle("is-hl", i === idx));
      });
    });
  }

  function boot() {
    initFaq(document);
    initBgMap();
    initHicCalc();
  }

  window.IC_SERVICES_UI = { boot, initFaq, initBgMap, initHicCalc };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
