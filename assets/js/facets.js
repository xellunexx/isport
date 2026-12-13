/* facets.js — Gebal Dubai-style flat filters: labeled rows of plain inline
   options, single click commits immediately (no drawers, no accordions,
   no Apply). Plus results headline, active-filters ribbon, toolbar count. */
window.ICF = (function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const MATS = ["wood", "metal", "concrete", "rubber", "cork", "rope", "plastic", "hpl", "turf", "composite"];
  const CATS = ["play", "sport", "flooring", "park", "pieto"];
  const PURP_ORDER = { // curated display order inside each cat
    play: ["multiplay", "swings", "springers", "climbers", "rope", "slides", "carousels", "balance",
           "playhouses", "thematic", "sandboxes", "water", "trampoline", "figures", "toddler", "interactive", "other"],
    sport: ["fitness", "street", "walls", "parkour", "arenas", "goals", "trim", "tramp", "tables", "skate", "other"],
    park: ["benches", "tables_p", "picnic", "planters", "bins", "bike", "busstop", "shelters", "bollards",
           "dog", "info", "smart", "wells", "fences", "stairs", "other"],
    flooring: ["tiles", "cork", "poured", "acrylic", "epoxy", "pu", "turf", "stone", "gym",
               "ck_floors", "ck_bordering", "ck_walls", "ck_ramps", "ck_design", "ck_metal", "ck_accessories", "other"],
    pieto: ["pieto_classic", "pieto_themed"],
  };

  const T = k => (window.ICT ? ICT(k) : k);
  const serLabel = v => v === "__none" ? T("series_none") : ((p => (p && p.sname) || v)(IC.products.find(x => x.series === v)));
  const zoneLabel = id => T("z_" + id);
  const brandLabel = b => (IC_BRANDS[b] || {}).name || b;
  const facetLabel = (facet, v) =>
    facet === "cat" ? T("cat_" + v) :
    facet === "series" ? serLabel(v) :
    facet === "purp" ? T("p_" + v) :
    facet === "ages" ? T("age_" + String(v).slice(1)) :
    facet === "zones" ? zoneLabel(v) :
    facet === "brands" ? brandLabel(v) : v;

  /* ---------- option lists per group (value, label, live count) ---------- */
  function seriesOptions() {
    const counts = new Map(), names = new Map();
    for (const p of IC.products) {
      if (!p.series || !IC.matches(p, "series")) continue;
      counts.set(p.series, (counts.get(p.series) || 0) + 1);
      if (!names.has(p.series) && p.sname) names.set(p.series, p.sname);
    }
    const list = [...counts.entries()]
      .map(([v, n]) => ({ value: v, label: names.get(v) || v, count: n }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, IC.state.lang));
    const none = IC.countFor("series", "__none");
    if (none) list.push({ value: "__none", label: T("series_none"), count: none });
    return list;
  }
  function purpOptions() {
    const cat = IC.state.cat;
    const order = cat ? (PURP_ORDER[cat] || [])
      : [...new Set(Object.values(PURP_ORDER).flat())];
    return order.map(v => ({ value: v, label: T("p_" + v), count: IC.countFor("purp", v) }));
  }
  function brandOptions() {
    return Object.keys(IC_BRANDS)
      .map(b => ({ value: b, label: brandLabel(b), count: IC.countFor("brands", b) }))
      .sort((a, b) => b.count - a.count);
  }
  const GROUPS = [
    { id: "cat",    label: () => T("f_cat"),   options: () => CATS.map(c => ({ value: c, label: T("cat_" + c), count: IC.countFor("cat", c) })) },
    { id: "series", label: () => T("f_series"), options: seriesOptions },
    { id: "purp",   label: () => T("f_purp"),  options: purpOptions },
    { id: "ages",   label: () => T("f_age"),   options: () => IC.AGE_BUCKETS.map(b => ({ value: b.id, label: T("age_" + b.id.slice(1)), count: IC.countFor("ages", b.id) })) },
    { id: "zones",  label: () => T("f_zone"),  options: () => IC.ZONE_BUCKETS.map(b => ({ value: b.id, label: zoneLabel(b.id), count: IC.countFor("zones", b.id) })) },
    { id: "mats",   label: () => T("f_mat"),   options: () => MATS.map(m => ({ value: m, label: T("mat_" + m), count: IC.countFor("mats", m) })) },
    { id: "brands", label: () => T("f_brand"), options: brandOptions },
  ];
  const activeVals = (g, st) => g === "cat" ? (st.cat ? [st.cat] : []) : [...st[g]];
  const ROW_CAP = 14; // long lists (series=69 under play) collapse behind "+N още"

  /* bare = Gebal Dubai landing state (no filters committed): the page shows
     the hero (search + popular pills + division cards), so the filter table,
     toolbar and results headline hide entirely — they only appear once the
     user actually filters, mirroring Gebal's landing → results split. */
  function isBare(st) {
    return st.mode === "catalog" && !st.rec && !namesLen(st);
  }

  function rowHtml(g, st) {
    const active = new Set(activeVals(g.id, st));
    const opts = g.options().filter(o => o.count > 0 || active.has(o.value));
    if (!opts.length) return ""; // facet has no live options in this context — orphan label is dead chrome
    if (g.id === "series" && !IC.hasSeries(st.cat || "")) return ""; // series-less division: row would only hold "Разни"
    const rows = opts.map(o => {
      const on = active.has(o.value);
      const zero = !on && o.count === 0;
      return `<button type="button" class="ff-opt${on ? " on" : ""}${zero ? " zero" : ""}"
        data-rf="${g.id}" data-rv="${esc(o.value)}" aria-pressed="${on}"${zero ? " disabled" : ""}>
        ${esc(o.label)} <i>${o.count}</i></button>`;
    }).join("");
    const extra = opts.length > ROW_CAP
      ? `<button type="button" class="ff-more" data-ffmore>+${opts.length - ROW_CAP} ${esc(T("more"))}</button>` : "";
    return `<div class="ff-row" data-g="${g.id}">
      <b class="ff-l">${esc(g.label())}</b><span class="ff-opts">${rows}</span>${extra}
    </div>`;
  }

  function renderFlat() {
    const host = $("#flatf");
    if (!host) return;
    const st = IC.state;
    if (isBare(st)) { host.innerHTML = ""; return; } // hero state: no filter table at all
    host.innerHTML = GROUPS.map(g => rowHtml(g, st)).join("");
  }

  /* ---------- "N резултата за „…"" headline (Gebal results-for line) ---------- */
  function activeNames(st) {
    const names = [];
    if (st.cat) names.push(T("cat_" + st.cat));
    for (const v of st.series) names.push(serLabel(v));
    for (const v of st.purp) names.push(T("p_" + v));
    for (const v of st.ages) names.push(T("age_" + String(v).slice(1)));
    for (const v of st.zones) names.push(zoneLabel(v));
    for (const v of st.mats) names.push(T("mat_" + v));
    for (const v of st.brands) names.push(brandLabel(v));
    if (st.q) names.push("“" + st.q + "”");
    return names;
  }
  function renderResHead(total) {
    const el = $("#resHead");
    if (!el) return;
    const names = activeNames(IC.state);
    const shown = names.slice(0, 5).join(", ") + (names.length > 5 ? " +" + (names.length - 5) : "");
    el.innerHTML = `<b class="rh-n">${total.toLocaleString("bg-BG")}</b> ` +
      (names.length ? `${esc(T("res_for"))} <em class="rh-q">„${esc(shown)}“</em>` : esc(T("res_plain"))) +
      browseHint(IC.state);
  }
  /* Toros browse states get a guidance line under the Gebal count. */
  function browseHint(st) {
    if (st.rec) return "";
    if (!namesLen(st)) return `<span class="rh-sub">${esc(T("browse_pick_cat"))}</span>`;
    if (namesLen(st) === 1 && st.cat) return `<span class="rh-sub">${esc(T(IC.hasSeries(st.cat) ? "browse_pick_series" : "browse_pick_filters"))}</span>`;
    return "";
  }
  function namesLen(st) {
    return (st.cat ? 1 : 0) + st.series.size + st.purp.size + st.ages.size +
      st.zones.size + st.mats.size + st.brands.size + (st.q ? 1 : 0);
  }

  /* ---------- active-filters ribbon (unchanged contract) ---------- */
  function ribbon() {
    const st = IC.state;
    const items = [];
    if (st.rec) {
      const name = st.rec.labelKey ? T(st.rec.labelKey) : (IC_BRANDS[st.rec.slug] || {}).name || st.rec.slug;
      const hints = [];
      if (st.rec.ages && st.rec.ages.length) hints.push(st.rec.ages.map(a => T("age_" + a.slice(1))).join(", "));
      if (st.rec.purps && st.rec.purps.length) hints.push(st.rec.purps.map(a => T("p_" + a)).join(", "));
      items.push(`<span class="af rec" title="${esc(T("rec_lbl"))}">⚲ ${esc(T("rec_lbl"))}: ${esc(name)}${hints.length ? " · " + esc(hints.join(" · ")) : ""}
        <button class="x" data-rec="1" aria-label="×">×</button></span>`);
    }
    const srcChip = key => {
      const pid = st.auto.get(key);
      if (!pid) return "";
      const p = IC.byId.get(pid);
      if (!p || !p.img[0]) return "";
      return `<span class="src"><img src="${esc(p.img[0])}" alt="" loading="lazy"></span>`;
    };
    if (st.resetNote && st.resetNote.length)
      items.push(`<span class="af reset-note">${esc(T("cleared_note"))}: ${esc(st.resetNote.map(v => T(v)).join(" · "))}</span>`);
    if (st.undo)
      items.push(`<button class="af undo-chip" data-undo="1">⟲ ${esc(T("undo_filters"))}</button>`);
    if (st.cat) items.push(ribbonItem("cat", st.cat, T("f_cat") + ": " + T("cat_" + st.cat), srcChip("cat:" + st.cat)));
    for (const v of st.series) items.push(ribbonItem("series", v, T("f_series") + ": " + serLabel(v), srcChip("series:" + v)));
    for (const v of st.purp) items.push(ribbonItem("purp", v, T("f_purp") + ": " + T("p_" + v), srcChip("purp:" + v)));
    for (const v of st.mats) items.push(ribbonItem("mats", v, T("f_mat") + ": " + T("mat_" + v), srcChip("mats:" + v)));
    for (const v of st.ages) items.push(ribbonItem("ages", v, T("f_age") + ": " + T("age_" + String(v).slice(1)), srcChip("ages:" + v)));
    for (const v of st.zones) items.push(ribbonItem("zones", v, T("f_zone") + ": " + zoneLabel(v), srcChip("zones:" + v)));
    for (const v of st.brands) items.push(ribbonItem("brands", v, T("f_brand") + ": " + brandLabel(v), srcChip("brands:" + v)));
    if (!items.length) return "";
    const clear = `<button class="af-clear-big" id="afClear"><b>${esc(T("clear_all"))}</b></button>`;
    return items.join("") + clear;
  }
  function ribbonItem(facet, value, label, src) {
    const auto = IC.state.auto.has(facet + ":" + value);
    return `<span class="af ${auto ? "auto-ribbon" : ""}">${esc(label)}${src || ""}
      <button class="x" data-rfacet="${facet}" data-rvalue="${esc(value)}" aria-label="×">×</button></span>`;
  }

  function renderModes() {
    const seg = $("#modeSeg");
    if (!seg) return;
    const m = IC.state.mode;
    seg.innerHTML = [["catalog", "menu_catalog"], ["live", "live_btn"], ["project", "tray_title"]]
      .map(([v, k]) => `<button data-mode="${v}" class="${m === v ? "on" : ""}" aria-pressed="${m === v}">${esc(T(k))}</button>`).join("");
  }

  function render() {
    const st = IC.state;
    document.body.classList.toggle("cat-bare", isBare(st));
    renderModes();
    renderFlat();
    const da = $("#deckActive");
    const rh = ribbon();
    if (da) { da.hidden = !rh; da.innerHTML = rh; }

    const total = IC.filtered().length;
    const dc = $("#deckCount");
    if (dc) dc.innerHTML = `<b>${total.toLocaleString("bg-BG")}</b> ${esc(T("results"))}`;
    renderResHead(total);
  }

  /* ---------- events ---------- */
  function onFilterClick(e) {
    const rx = e.target.closest("[data-rfacet]");
    if (rx) { IC.clearFacet(rx.dataset.rfacet, rx.dataset.rvalue); return; }
    const recX = e.target.closest("[data-rec]") || e.target.closest("[data-clearrec]");
    if (recX) { IC.clearRec(); return; }
    const un = e.target.closest("[data-undo]");
    if (un) { IC.undoReset(); return; }
    const modeB = e.target.closest("#modeSeg [data-mode]");
    if (modeB) { IC.setMode(modeB.dataset.mode); return; }
    if (e.target.closest("#afClear")) IC.clearAll(true);
  }

  function bind() {
    const deck = $("#deck");
    if (deck) deck.addEventListener("click", onFilterClick);

    const flatf = $("#flatf");
    if (flatf) {
      flatf.addEventListener("click", e => {
        const more = e.target.closest("[data-ffmore]");
        if (more) { // pure DOM toggle — re-render not needed, scroll preserved
          const row = more.closest(".ff-row");
          if (row) { row.classList.add("open"); more.remove(); }
          return;
        }
        const opt = e.target.closest(".ff-opt[data-rf]");
        if (!opt || opt.disabled) return;
        const g = opt.dataset.rf, v = opt.dataset.rv;
        if (g === "cat") IC.setCat(v); // scalar toggle
        else IC.toggle(g, v);          // immediate commit — no draft, no Apply
      });
    }
  }

  return { render, bind, T };
})();
