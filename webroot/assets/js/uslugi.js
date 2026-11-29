/* uslugi.js — Services page (uslugi.html). Same pattern as about.js:
   canonical BG copy lives in the HTML; the EN dict swaps [data-sv] on lang switch.
   Chrome strings come from IC_I18N. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.ICT = function (key) {
    const lang = IC.state.lang, I18N = window.IC_I18N.t;
    return (I18N[lang] && I18N[lang][key]) || I18N.bg[key] || key;
  };
  const T = ICT;

  const EN = {
    kicker: "Services",
    heroT: "Our <em>capabilities.</em>",
    heroD: "Turnkey solutions for every outdoor and recreation space. Built for certainty.",
    ancT: "From idea — to long-term care",
    talk: "Let's talk →",
    s1t: "Consultation & concept", s2t: "Construction & engineering", s3t: "Playgrounds",
    s4t: "Outdoor fitness zones", s5t: "Park spaces", s6t: "Surfacing & surfaces",
    s1h: "Consultation & concept", s1l: "Every project starts with a site survey and a conversation with the client — before any price and any sketch. That way the solution answers the place, not the catalogue.",
    s1p1: "Site survey and analysis — access, orientation, drainage, neighbours",
    s1p2: "Regulatory framework and age zoning to BDS EN 1176 / EN 1177 / EN 16630",
    s1p3: "Concept, equipment selection and budget framework",
    s1p4: "Coordination with designers, municipalities and investors",
    s2h: "Construction & engineering", s2l: "Own crews and a full idea-to-key cycle — from excavation to the last bolt. One party responsible for deadline, quality and handover.",
    s2p1: "Site preparation, foundations and footings",
    s2p2: "Installation of structures, equipment and furniture",
    s2p3: "Laying impact-absorbing and decorative surfacing",
    s2p4: "Turnkey handover with documentation and briefing",
    s3h: "Playground construction", s3l: "We design and build playgrounds that challenge without risking — certified structures, zoned by age and secured to standard.",
    s3p1: "Equipment and combined systems to EN 1176",
    s3p2: "Age zoning and secured fall zones",
    s3p3: "Themed and inclusive playgrounds for every skill level",
    s3p4: "Official manufacturers — Proludic, Vinci Play, 3D Program",
    s3go: "1,889 structures in the catalogue →",
    s4h: "Outdoor fitness zones", s4l: "Sports zones and arenas built for real loads — from street workout parks to multifunctional pitches and athletics tracks.",
    s4p1: "Street workout and fitness equipment to EN 16630",
    s4p2: "Multifunctional pitches and sports arenas",
    s4p3: "Poured and specialist training surfacing",
    s4p4: "Equipment by Hard Body Hang, Proludic and Vinci Play",
    s4go: "210 sports products in the catalogue →",
    s5h: "Park space construction", s5l: "Parks, alleys and squares that invite people to stay — street furniture in architectural concrete, stainless steel and timber.",
    s5p1: "Benches, picnic tables, shelters and gazebos",
    s5p2: "Bins, bike racks and urban elements",
    s5p3: "Landscaping, alleys and finishing works",
    s5p4: "Urban furniture by Fulco and Proludic",
    s5go: "459 park products in the catalogue →",
    s6h: "Surfacing & surfaces", s6l: "The safe surface is half the structure. We lay impact-absorbing and decorative surfacing to EN 1177 — from poured rubber to natural cork.",
    s6p1: "Poured and modular rubber (EPDM) to EN 1177",
    s6p2: "Corkeen cork surfacing — microplastic-free",
    s6p3: "Artificial turf, tiles and tartan tracks",
    s6p4: "Base preparation, laying and jointing to turnkey",
    s6go: "21 surfaces in the catalogue →",
    certK: "Certifications", certT: "The standard is our <em>minimum.</em>",
    certD: "Nothing matters more than safety — for children, athletes and communities. We work to the most demanding standards with proven certification.",
    c1: "Quality management", c2: "Environmental management", c3: "Occupational health & safety",
    c4: "Playground equipment & surfacing", c5: "Outdoor fitness equipment",
    partK: "Partners", partT: "Trusted to <em>deliver.</em>",
    partD: "We officially represent European brands with proven certification — grouped by the field they work in.",
    pg1t: "Play & sport", pg2t: "Surfacing & surfaces",
    pg3t: "Urban & specialist",
    pb1: "Proludic (France)", pb2: "Vinci Play (Poland)", pb3: "3D Program (Bulgaria)",
    pb4: "Hard Body Hang (Poland)", pb5: "Polfisan (Turkey)", pb6: "Corkeen (Portugal)",
    pb7: "Epoxy (Bulgaria)", pb8: "Innoflex (Bulgaria)", pb9: "Fulco (Poland)",
    pb10: "Infraconcept (Bulgaria)",
    ctaT: "Let's build it together.",
    ctaB1: "To our projects", ctaB2: "Contact us",
    x1t: "Catalogue", x1d: "2,500+ products — two clicks to everything",
    x2t: "About us", x2d: "Discover Infraconcept — team, standard, vision",
    x3t: "Contacts", x3d: "Burgas · Varna · +359 894 445 492",
  };

  const orig = {};
  function applyLang() {
    document.documentElement.lang = IC.state.lang;
    document.title = `${T("site")} — ${T("menu_services")}`;
    const en = IC.state.lang === "en";
    document.querySelectorAll("[data-sv]").forEach(el => {
      const k = el.dataset.sv;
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

  function armReveal() {
    const io = ("IntersectionObserver" in window) ? new IntersectionObserver(es => {
      es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" }) : null;
    document.querySelectorAll(".ab-rv").forEach(el => { if (io) io.observe(el); else el.classList.add("in"); });
  }

  /* Gebal scroll-spy: the sticky side title + nav pill track the section in view.
     The title reuses the nav link's (already localized) data-sv key, so the
     swap stays translated for free on language change. */
  function armSpy() {
    const title = $("#svcSideT"), links = [...document.querySelectorAll(".svc-navcard a[href^='#']")];
    if (!title || !links.length) return;
    const secs = [...document.querySelectorAll(".svc-sec[data-st]")];
    const set = id => {
      links.forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + id));
      const sec = secs.find(s => s.id === id);
      if (!sec) return;
      const key = sec.dataset.st;
      title.dataset.sv = key;
      const link = links.find(a => a.getAttribute("href") === "#" + id);
      if (link) title.innerHTML = link.innerHTML; // link text is already localized
    };
    const spy = new IntersectionObserver(es => {
      es.forEach(en => { if (en.isIntersecting) set(en.target.id); });
    }, { rootMargin: "-30% 0px -55% 0px" });
    secs.forEach(s => spy.observe(s));
    links.forEach(a => a.addEventListener("click", e => {
      const id = a.getAttribute("href").slice(1), t = document.getElementById(id);
      if (t) { e.preventDefault(); t.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }));
  }

  function boot() {
    if (window.ICA) ICA.apply();
    buildLang();
    if (window.ICO) ICO.bind();
    applyLang(); armReveal(); armSpy();
    IC.on(what => { if (what === "lang") applyLang(); });
    window.appReady = true;
    clearTimeout(window.__bootWatch);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
