/* about.js — combined About / What-we-do / Vision page (about.html).
   Body copy lives in the HTML as canonical BG (SEO + no-JS); the EN dict below
   swaps [data-ab] contents on language switch. Chrome strings use IC_I18N. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;

  const EN = {
    kicker: "About · since 2008",
    heroT: "Spaces for play, sport and leisure.<br><em>Built to last.</em>",
    heroD: "We design, supply and build playgrounds, sports zones, park furniture and specialist surfacing — from idea to turnkey.",
    st1: "years of experience", st2: "delivered sites", st3: "products", st4: "partner brands",
    ed1k: "Discover Infraconcept", ed1t: "We design the <em>outdoors.</em>",
    ed1d: "Every public space is a script for play, sport and encounters. We design playgrounds that grow with the children, sports zones for real loads and parks for slow time — from the first site visit to the last detail of the specification.",
    ed1d2: "We work with nature-compatible materials and proven European manufacturers so the place still looks finished decades later.",
    ed2k: "Building the future", ed2t: "We build to last — <em>not to impress.</em>",
    ed2d: "Own crews, a full idea-to-key cycle and 51 delivered sites across the country. Certified ISO 9001 / 14001 / 45001 processes and equipment to BDS EN 1176, EN 1177 and EN 16630.",
    ed2d2: "After handover we stay close — warranties, spare parts and planned maintenance, because a playground lives long after the last photo.",
    misK: "Mission", misT: "Every child — 10 minutes from play.",
    misD: "The playground is a person's first public space. That is why we design and build spaces that are safe by standard, reachable for every community and beautiful long enough to age with dignity.",
    visK2: "Vision", visT2: "A city where outdoors beats the screen.",
    visD2: "The green future is not an option — it is the foundation. Cork and regenerated-rubber surfacing, structures that get repaired, and public spaces that bring generations outside.",
    secK: "Sectors", secT: "Who we <em>build for.</em>",
    secD: "Six audiences for whom space means something different — and six ways we get it right.",
    se1t: "Schools", se1d: "Yards that are safe first, exciting second.",
    se2t: "Kindergartens", se2d: "The youngest deserve the safest.",
    se3t: "Hotels", se3d: "A playground as a reason to book again.",
    se4t: "Municipalities", se4d: "Parks, alleys and squares for every resident.",
    se5t: "Contractors", se5d: "Landscaping and furnishing to spec and deadline.",
    se6t: "Architects", se6d: "A product portfolio and specifications for design work.",
    doK: "What we do", doT: "Four fields. <em>One standard.</em>",
    do1t: "Play", do1d: "Playgrounds and structures for brave kids.",
    do2t: "Sport", do2d: "Pitches, tracks and gear built for real loads.",
    do3t: "Park", do3d: "Benches, shelters and spaces for slow time.",
    do4t: "Surfacing", do4d: "Safe surfaces — from rubber to cork.",
    matK: "Materials", matT: "From nature — <em>or back to it.</em>",
    matD: "Material choice is the first ecological decision — long before construction.",
    m1t: "Cork", m1d: "Corkeen by Amorim — cork-bark surfacing. Microplastic-free, carbon-negative.",
    m2t: "Wood", m2d: "Natural timber that ages beautifully and gets repaired — not discarded. 381 products in the catalogue.",
    m3t: "Recycled rubber", m3d: "A second life for car tyres — safe poured surfaces that never end up in landfill.",
    m4t: "Longevity", m4d: "The most sustainable surface is the one you never replace. We design for decades of use.",
    apK: "Approach", apT: "From the site — <em>not the catalogue.</em>",
    a1t: "We listen to the place", a1d: "Every project starts from the terrain, the climate and the people — not a catalogue page.",
    a2t: "We design with the material", a2d: "We pick surfaces and structures for the actual loads and weather.",
    a3t: "We deliver and build", a3d: "Official brands, our own crews, installation and turnkey handover.",
    a4t: "We support long-term", a4d: "Warranties, spare parts and an eye on the site after handover.",
    certK: "Standard", certT: "Proven on paper <em>and on site.</em>",
    c1: "Quality management", c2: "Environmental management", c3: "Occupational health & safety", c4: "Bulgarian Chamber of Construction (CPR)",
    certN: "Equipment and surfacing — to EN 1176 / EN 16630 through our manufacturers.",
    visK: "Vision", visT: "The green future is not an option.<br>It is the <em>foundation.</em>",
    visD: "Playgrounds with less plastic. Surfacing from cork and regenerated rubber. Structures that get repaired — not replaced.",
    visCta: "See what we have built →",
    ctaT: "Let's build it together.", ctaB1: "To the catalogue", ctaB2: "Projects",
    x1t: "Catalogue", x1d: "2,500+ products — two clicks to everything",
    x2t: "Projects", x2d: "51 delivered sites across Bulgaria",
    x3t: "Contacts", x3d: "Burgas · Varna · +359 894 445 492",
  };

  const orig = {};
  function applyLang() {
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T("menu_about")}`;
    const en = IC.state.lang === "en";
    document.querySelectorAll("[data-ab]").forEach(el => {
      const k = el.dataset.ab;
      if (!(k in orig)) orig[k] = el.innerHTML;
      el.innerHTML = (en && EN[k] != null) ? EN[k] : orig[k];
    });
    document.querySelectorAll("#hdrNav [data-navk]").forEach(a => a.textContent = T(a.dataset.navk));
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

  /* scroll-reveal */
  function armReveal() {
    const io = ("IntersectionObserver" in window) ? new IntersectionObserver(es => {
      es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" }) : null;
    document.querySelectorAll(".ab-rv").forEach(el => { if (io) io.observe(el); else el.classList.add("in"); });
  }

  function boot() {
    if (window.ICA) ICA.apply();
    buildLang();
    if (window.ICO) ICO.bind();
    applyLang(); armReveal();
    IC.on(what => { if (what === "lang") applyLang(); });
    window.appReady = true;
    clearTimeout(window.__bootWatch);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
