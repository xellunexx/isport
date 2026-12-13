/* overlay.js — quickview modal, inquiry tray (localStorage, mailto), brand modal. */
window.ICO = (function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const T = k => (window.ICT ? ICT(k) : k);

  /* ---------------- tray (Моят проект, storage in IC.state — one truth) ---------------- */
  const tray = IC.state.tray; // live alias (never reassigned by store)
  function trayBadge() {
    const el = $("#trayCount");
    if (!el) return;
    el.hidden = tray.size === 0;
    el.textContent = tray.size;
  }

  let lastFocus = null;
  function openModal(id) {
    lastFocus = document.activeElement;
    const modal = $(id);
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => {
      const target = modal.querySelector("[data-close], input, textarea, button, a[href]");
      if (target) target.focus();
    });
  }
  function closeModal(el) { (typeof el === "string" ? $(el) : el).hidden = true; document.body.style.overflow = ""; if (lastFocus) lastFocus.focus(); }
  const MODALS = ["#qv", "#tray", "#brandModal", "#projModal"];
  function anyModalOpen() { return MODALS.some(id => { const e = $(id); return e && !e.hidden; }); }

  // Actual supplier drawings are delivered as product images.  Identify only near-white,
  // near-monochrome line art so alternate product renders are never mislabelled.
  // Shared predicate (quick view + product page): true for a loaded, near-white, near-monochrome CAD drawing.
  function isDrawingImage(img) {
    const canvas = document.createElement("canvas"); canvas.width = 48; canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    let light = 0, chroma = 0, samples = 0;
    for (let i = 0; i < data.length; i += 4) {
      light += (data[i] + data[i + 1] + data[i + 2]) / 3;
      chroma += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
      samples++;
    }
    const avgL = light / samples, avgC = chroma / samples;
    return (avgL > 195 && avgC < 2.2) || (avgL > 235 && avgC < 8);
  }
  function badgeTechnicalDrawings(host) {
    // Only inspect secondary images (index >= 1) so the primary hero render is never mislabelled as a CAD drawing.
    [...host.querySelectorAll("button[data-img] img")].slice(1).forEach(img => {
      const inspect = () => {
        try {
          if (isDrawingImage(img)) {
            const button = img.closest("button"); button.classList.add("is-drawing"); button.setAttribute("aria-label", "Technical drawing");
            const panel = $("#qvDrawing");
            if (panel && panel.hidden && host.closest("#qv")) {
              panel.innerHTML = `<div class="qv-drawing-head"><span>${esc(T("drawing"))}</span></div><img src="${esc(img.src)}" alt="${esc(T("drawing"))}">`;
              panel.hidden = false;
            }
          }
        } catch (_) { /* no badge if the browser cannot inspect an image */ }
      };
      if (img.complete) inspect(); else img.addEventListener("load", inspect, { once: true });
    });
  }

  /* ---------------- project modal ---------------- */
  function projectView(i) {
    const f = (IC_DATA.facilities || [])[i]; if (!f) return;
    const imgs = f.imgs && f.imgs.length ? f.imgs : (f.img ? [f.img] : []);
    $("#projTitle").textContent = f.t;
    $("#projLoc").textContent = f.loc || "";
    $("#projImg").src = imgs[0] || ""; $("#projImg").alt = f.t;
    $("#projThumbs").innerHTML = imgs.length > 1 ? imgs.map((im, j) =>
      `<button data-pimg="${esc(im)}" class="${j === 0 ? "on" : ""}" aria-label="img ${j + 1}"><img src="${esc(im)}" alt=""></button>`).join("") : "";
    const go = $("#projGo");
    go.textContent = T("open_orig") + " ↗";
    if (f.url) { go.href = f.url; go.style.display = ""; } else { go.style.display = "none"; }
    const want = $("#projWant");
    want.textContent = T("want_similar");
    want.onclick = () => {
      closeModal("#projModal");
      const msg = $("#trayMsg"); if (msg) { msg.value = `${T("want_similar")}: ${f.t}${f.loc ? " (" + f.loc + ")" : ""}`; }
      renderTray(); if ($("#tray")) openModal("#tray");
    };
    const typ = $("#projType");
    typ.textContent = T("proj_type_link");
    typ.onclick = () => {
      closeModal("#projModal");
      const cat = window.ICL ? ICL.catOf(f) : "play";
      const g = document.querySelector("#grid");
      if (!g) { location.href = "catalog.html#/c?cat=" + encodeURIComponent(cat); return; }
      IC.applyPreset({ cat, slug: "", labelKey: "" });
      IC.setMode("catalog");
      g.scrollIntoView({ behavior: "smooth" });
    };
    openModal("#projModal");
  }
  /* ---------------- quick view ---------------- */
  const dispName = p => (window.ICG ? ICG.displayName(p) : p.n);
  function quickView(id) {
    const p = IC.byId.get(id); if (!p) return;
    const qv = $("#qv");
    $("#qvTitle").textContent = dispName(p);
    const subtitle = [p.code, (IC_BRANDS[p.brand] || {}).name || p.brand, p.sname].filter(Boolean).join(" · ");
    $("#qvCode").textContent = subtitle;
    const imgs = p.img.length ? p.img : [];
    $("#qvImg").src = imgs[0] || "";
    $("#qvImg").alt = p.n;
    $("#qvThumbs").innerHTML = imgs.map((im, i) =>
      `<button data-img="${esc(im)}" class="${i === 0 ? "on" : ""}" aria-label="img ${i + 1}"><img src="${esc(im)}" alt=""></button>`).join("");
    const dr = $("#qvDrawing"); dr.hidden = true; dr.innerHTML = "";
    badgeTechnicalDrawings($("#qvThumbs"));
    const chips = [];
    chips.push(`<button class="fchip" data-ap="cat" data-v="${p.cat}">${esc(T("cat_" + p.cat))}</button>`);
    chips.push(`<button class="fchip" data-ap="purp" data-v="${p.purp}">${esc(T("p_" + p.purp))}</button>`);
    p.mats.forEach(m => chips.push(`<button class="fchip" data-ap="mats" data-v="${m}">${esc(T("mat_" + m))}</button>`));
    if (p.age) chips.push(`<span class="fchip">${esc(T("ageLbl"))}: ${p.age[0]}${p.age[1] >= 99 ? "+" : "–" + p.age[1]}</span>`);
    chips.push(`<button class="fchip" data-ap="brands" data-v="${p.brand}">${esc((IC_BRANDS[p.brand] || {}).name || p.brand)}</button>`);
    if (p.sname) chips.push(`<span class="fchip">${esc(T("seriesLbl"))}: ${esc(p.sname)}</span>`);
    $("#qvChips").innerHTML = chips.join("");
    const rows = [];
    if (p.sp.d) rows.push([T("dims"), p.sp.d]);
    if (p.sp.f) rows.push([T("fall"), p.sp.f]);
    if (p.sp.u) rows.push([T("users"), p.sp.u]);
    if (p.sp.z) rows.push([T("zone"), p.sp.z]);
    $("#qvSpecs").innerHTML = rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
    const linksT = $("#qvLinksT");
    if (p.pdfs && p.pdfs.length) { linksT.textContent = T("downloads"); linksT.hidden = false; } else linksT.hidden = true;
    $("#qvLinks").innerHTML = (p.pdfs || []).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(T("datasheet"))} ↗</a>`).join("");
    // "на живо": real delivered-project photos in this product's division
    let irl = "";
    if (window.ICL) {
      const ctx = ICL.contextFor("cat").filter(f => f.img && ICL.catOf(f) === p.cat).slice(0, 4);
      if (ctx.length) {
        irl = `<p class="qv-irl-t">${esc(T("live_btn"))} · ${esc(T("live_note"))}</p>
          <div class="qv-irl-row">` + ctx.map(f => {
          const idx = IC_DATA.facilities.indexOf(f);
          return `<button class="qv-irl-i" data-proj="${idx}"><img src="${esc(f.img)}" alt="${esc(f.t)}" loading="lazy"></button>`;
        }).join("") + `</div>`;
      }
    }
    $("#qvIrl").innerHTML = irl;
    const rel = (IC.products || []).filter(x => x.id !== id && x.purp === p.purp && x.img && x.img.length).slice(0, 8);
    $("#qvRel").innerHTML = rel.length
      ? `<div class="qv-sec-t">${esc(T("rel_products"))}</div><div class="qv-rel-row">` + rel.map(r =>
        `<button data-rel="${esc(r.id)}" aria-label="${esc(dispName(r))}"><img src="${esc(r.img[0])}" alt="" loading="lazy"><span>${esc(dispName(r))}</span></button>`).join("") + `</div>`
      : "";
    const addBtn = $("#qvAdd");
    addBtn.textContent = tray.has(id) ? "✓ " + T("added") : "+ " + T("add");
    addBtn.onclick = () => { trayToggle(id); addBtn.textContent = tray.has(id) ? "✓ " + T("added") : "+ " + T("add"); };
    const simBtn = $("#qvSimilar");
    simBtn.textContent = "◎ " + T("similar");
    simBtn.onclick = () => {
      closeModal(qv);
      if (document.querySelector("#catalog")) { window.ICH && ICH.applyOf(id); document.querySelector("#catalog").scrollIntoView(); }
      else location.assign("catalog.html#/c?" + new URLSearchParams({ cat: p.cat || "", purp: p.purp || "", brand: p.brand || "" }).toString());
    };
    const pg = $("#qvPage"); if (pg) { pg.href = "product.html?p=" + encodeURIComponent(id); pg.textContent = T("prod_page") + " →"; }
    qv.dataset.pid = id;
    openModal("#qv");
    const body = qv.querySelector(".qv-body"); if (body) body.scrollTop = 0;
  }

  /* ---------------- tray ---------------- */
  function trayToggle(id) {
    IC.trayToggle(id);
    trayBadge(); renderTray();
    const card = document.querySelector(`.card[data-id="${CSS.escape(id)}"] [data-act="add"]`);
    if (card) card.classList.toggle("added", tray.has(id));
  }
  function trayQtyD(id, delta) {
    IC.trayQty(id, delta);
    trayBadge(); renderTray();
    const card = document.querySelector(`.card[data-id="${CSS.escape(id)}"] [data-act="add"]`);
    if (card) card.classList.toggle("added", tray.has(id));
  }
  function readCfgBrief() {
    try { return JSON.parse(sessionStorage.getItem("ic-cfg-brief") || "null"); } catch (_) { return null; }
  }
  function printSpecBrief() {
    const brief = readCfgBrief();
    if (!tray.size && !brief) return;
    const isBg = IC.state.lang === "bg";
    const name = ($("#trayName") && $("#trayName").value.trim()) || "";
    const email = ($("#trayEmail") && $("#trayEmail").value.trim()) || "";
    const msg = ($("#trayMsg") && $("#trayMsg").value.trim()) || "";
    const today = new Date().toLocaleDateString(isBg ? "bg-BG" : "en-GB");
    const refNo = "IC-" + new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const base = location.origin + "/";
    const rows = [...tray.entries()].map(([id, qty], idx) => {
      const p = IC.byId.get(id); if (!p) return "";
      const b = (IC_BRANDS[p.brand] || {}).name || p.brand || "";
      const img = p.img && p.img[0] ? `<img src="${base}${esc(p.img[0])}" alt="">` : "";
      const dims = (p.sp && p.sp.d) || "—";
      const zone = (p.sp && p.sp.z) || "—";
      const fall = (p.sp && p.sp.f) || "—";
      return `<tr>
        <td class="num">${String(idx + 1).padStart(2, "0")}</td>
        <td class="thumb">${img}</td>
        <td><b>${esc(window.ICG ? ICG.displayName(p) : p.n)}</b><div class="sub">${esc([p.code, b, p.sname].filter(Boolean).join(" · "))}</div></td>
        <td>${esc(dims)}</td><td>${esc(zone)}</td><td>${esc(fall)}</td>
        <td class="qty">${qty}</td>
      </tr>`;
    }).join("");
    const cfgBlock = brief ? `<section class="cfg-sec">
      <h2>${isBg ? "Конфигурация на пространство (Направи си сам · 3D)" : "3D Space Configuration"}</h2>
      <p class="cfg-head">${esc(brief.heading || "")}</p>
      <div class="cfg-grid">
        ${brief.shot ? `<img class="cfg-shot" src="${brief.shot}" alt="3D">` : ""}
        <ul>${(brief.lines || []).map(l => `<li>${esc(l.replace(/^•\s*/, ""))}</li>`).join("")}</ul>
      </div>
    </section>` : "";
    const html = `<!doctype html><html lang="${isBg ? "bg" : "en"}"><head><meta charset="utf-8">
      <title>${isBg ? "Инфра Концепт — Проектна спецификация" : "Infraconcept — Project Specification"} (${refNo})</title>
      <link rel="stylesheet" href="${base}assets/css/fonts.css">
      <style>
        *{box-sizing:border-box} body{margin:0;padding:36px 44px;font:13px/1.5 "Inter","Sofia Sans",system-ui,sans-serif;color:#151515;background:#fff}
        header{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:18px;border-bottom:2px solid #151515}
        header img{height:34px;object-fit:contain}
        .meta{text-align:right;font-size:11px;color:#555;text-transform:uppercase;letter-spacing:.08em}
        .meta b{display:block;color:#151515;font-size:13px;letter-spacing:0;text-transform:none}
        h1{font-size:26px;font-weight:600;letter-spacing:-.04em;margin:24px 0 6px}
        .lead{color:#555;margin:0 0 20px;max-width:72ch}
        .client{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:14px 0;border-top:1px solid #d9d9d5;border-bottom:1px solid #d9d9d5;margin-bottom:24px;font-size:12px}
        .client span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#777}
        h2{font-size:11px;text-transform:uppercase;letter-spacing:.14em;margin:24px 0 12px;padding-bottom:6px;border-bottom:1px solid #151515}
        .cfg-head{font-size:15px;font-weight:600;margin:0 0 12px}
        .cfg-grid{display:grid;grid-template-columns:300px 1fr;gap:20px;align-items:start}
        .cfg-shot{width:100%;border:1px solid #d9d9d5}
        .cfg-grid ul{margin:0;padding-left:16px;columns:2;gap:18px}
        .cfg-grid li{margin-bottom:4px}
        table{width:100%;border-collapse:collapse;margin-top:8px}
        th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#666;padding:8px 6px;border-bottom:1px solid #151515}
        td{padding:10px 6px;border-bottom:1px solid #d9d9d5;vertical-align:middle}
        td.num{color:#777;width:28px} td.thumb{width:56px} td.thumb img{width:48px;height:40px;object-fit:contain;background:#f4f4f1}
        td.qty{text-align:right;font-weight:700;width:44px}
        .sub{font-size:11px;color:#666;margin-top:2px}
        .notes{margin-top:20px;padding:14px;border:1px solid #d9d9d5;background:#f9f9f7;white-space:pre-wrap;font-size:12px}
        footer{margin-top:32px;padding-top:14px;border-top:1px solid #151515;display:flex;justify-content:space-between;font-size:10px;color:#555;text-transform:uppercase;letter-spacing:.08em}
        @media print{body{padding:14mm} .no-print{display:none}}
      </style></head><body>
      <header>
        <img src="${base}img/logo-infraconcept.png" alt="Инфра Концепт ООД">
        <div class="meta"><b>${isBg ? "Проектна спецификация" : "Project Specification"}</b>${refNo} · ${esc(today)}</div>
      </header>
      <h1>${isBg ? "Списък за запитване и проектиране" : "Project Inquiry & Equipment Schedule"}</h1>
      <p class="lead">${isBg ? "Подготвено чрез онлайн каталога на Инфра Концепт ООД — официален дистрибутор на 10 европейски производителя." : "Prepared via Infraconcept Ltd. — official distributor of 10 European manufacturers."}</p>
      ${(name || email) ? `<div class="client"><div><span>${isBg ? "Контакт" : "Contact"}</span><b>${esc(name || "—")}</b></div><div><span>${isBg ? "Имейл" : "Email"}</span><b>${esc(email || "—")}</b></div></div>` : ""}
      ${cfgBlock}
      ${rows ? `<h2>${isBg ? `Избрани продукти (${tray.size})` : `Selected products (${tray.size})`}</h2>
      <table><thead><tr><th>#</th><th></th><th>${isBg ? "Продукт / Код" : "Product / Code"}</th><th>${isBg ? "Размери" : "Dimensions"}</th><th>${isBg ? "Зона" : "Zone"}</th><th>${isBg ? "Падане" : "Fall"}</th><th style="text-align:right">${isBg ? "Бр." : "Qty"}</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
      ${msg ? `<div class="notes"><b>${isBg ? "Бележки към проекта:" : "Project notes:"}</b>\n${esc(msg)}</div>` : ""}
      <footer><span>ISO 9001 · ISO 14001 · ISO 45001 · БДС EN 1176 / EN 1177</span><span>office@infraconcept.bg · +359 894 445 492 · infraconcept.bg</span></footer>
      <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script>
    </body></html>`;
    const w = window.open("", "_blank");
    if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  }
  function renderTray() {
    const list = $("#trayList"); if (!list) return;
    const isBg = IC.state.lang === "bg";
    const brief = readCfgBrief();
    const hasAny = tray.size > 0 || !!brief;
    let summary = list.parentElement.querySelector(".tray-summary");
    if (!summary) {
      summary = document.createElement("div");
      summary.className = "tray-summary";
      list.before(summary);
    }
    const actionsWrap = document.querySelector(".tray-actions");
    if (actionsWrap && !$("#trayPdf")) {
      const pdfBtn = document.createElement("button");
      pdfBtn.className = "btn ghost";
      pdfBtn.id = "trayPdf";
      pdfBtn.type = "button";
      pdfBtn.addEventListener("click", printSpecBrief);
      const sendBtn = $("#traySend");
      if (sendBtn) sendBtn.after(pdfBtn); else actionsWrap.prepend(pdfBtn);
    }
    const pdfEl = $("#trayPdf");
    if (pdfEl) {
      pdfEl.textContent = isBg ? "PDF спецификация" : "PDF spec brief";
      pdfEl.disabled = !hasAny;
    }
    const totalQty = [...tray.values()].reduce((sum, qty) => sum + qty, 0);
    summary.innerHTML = `<span><b>${tray.size}</b> ${isBg ? "избрани продукта" : "selected products"}</span><span><b>${totalQty}</b> ${isBg ? "общо броя" : "total units"}</span>`;
    summary.hidden = !hasAny;
    ["#traySend", "#trayExport", "#trayCopy", "#trayClear"].forEach(sel => {
      const action = $(sel); if (action) action.disabled = !hasAny;
    });
    const cfgCard = brief ? `<div class="tray-cfg-card">
      ${brief.shot ? `<img src="${brief.shot}" alt="3D">` : ""}
      <div><small>${isBg ? "3D конфигурация" : "3D configuration"}</small><b>${esc(brief.heading || "")}</b><span>${(brief.lines || []).length} ${isBg ? "параметъра" : "items"}</span></div>
      <button type="button" class="ti-x" id="trayClearCfg" aria-label="×">×</button>
    </div>` : "";
    if (!hasAny) {
      list.innerHTML = `<div class="tray-empty"><b>${esc(T("tray_empty"))}</b><span>${isBg ? "Добавете продукт от каталога или проектирайте пространство в „Направи си сам“." : "Add a catalog product or configure a space in the 3D builder."}</span><a href="catalog.html">${isBg ? "Към каталога" : "Open catalog"} →</a></div>`;
      return;
    }
    list.innerHTML = `<div class="tray-progress" aria-label="${isBg ? "Стъпки за запитване" : "Inquiry steps"}">
      <span class="done"><i>1</i>${isBg ? "Продукти" : "Products"}</span>
      <span><i>2</i>${isBg ? "Контакт" : "Contact"}</span>
      <span><i>3</i>${isBg ? "Имейл / PDF" : "Email / PDF"}</span>
    </div>` + cfgCard + [...tray.entries()].map(([id, qty]) => {
      const p = IC.byId.get(id); if (!p) return "";
      return `<div class="tray-item">
        <a class="ti-product" href="product.html?p=${encodeURIComponent(id)}" aria-label="${esc(p.n)}">
          <img src="${esc(p.img[0] || "")}" alt="" loading="lazy">
        </a>
        <span class="ti-mid"><a class="ti-n" href="product.html?p=${encodeURIComponent(id)}">${esc(window.ICG ? ICG.displayName(p) : p.n)}</a><br><span class="ti-c">${esc(p.code || "")}</span>
        <span class="ti-qty"><button data-qty="-1" data-qid="${esc(id)}" aria-label="-">−</button><b>${qty}</b><button data-qty="1" data-qid="${esc(id)}" aria-label="+">+</button></span></span>
        <button class="ti-x" data-rm="${esc(id)}" aria-label="${esc(T("remove_one"))}">×</button></div>`;
    }).join("");
    const clrCfg = $("#trayClearCfg");
    if (clrCfg) clrCfg.addEventListener("click", () => { try { sessionStorage.removeItem("ic-cfg-brief"); } catch (_) { } renderTray(); });
  }
  const trayLines = withQty => [...tray.entries()].map(([id, qty]) => {
    const p = IC.byId.get(id);
    return p ? `• ${p.n}${p.code ? " (" + p.code + ")" : ""}${withQty ? " × " + qty : ""}` : "";
  }).filter(Boolean);
  function trayText() {
    const who = [$("#trayName").value, $("#trayEmail").value].filter(Boolean).join(" — ");
    const msg = $("#trayMsg").value;
    return `${who ? who + "\n\n" : ""}${msg ? msg + "\n\n" : ""}Запитване / Inquiry (${tray.size}):\n${trayLines(true).join("\n")}`;
  }
  function exportTray() {
    const brief = readCfgBrief();
    if (!tray.size && !brief) return;
    const spec = {
      generated: new Date().toISOString().slice(0, 19),
      locale: IC.state.lang,
      contact: { name: $("#trayName").value, email: $("#trayEmail").value, message: $("#trayMsg").value },
      configuration3d: brief ? { heading: brief.heading, lines: brief.lines } : null,
      items: [...tray.entries()].map(([id, qty]) => {
        const p = IC.byId.get(id) || {};
        return { id, name: p.n, code: p.code || "", brand: (IC_BRANDS[p.brand] || {}).name || p.brand, series: p.sname || "", qty };
      }),
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "infraconcept-inquiry.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function copyTray() {
    if (!tray.size && !readCfgBrief()) return;
    const txt = trayText();
    try { await navigator.clipboard.writeText(txt); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta);
      ta.select(); document.execCommand("copy"); ta.remove();
    }
    const btn = $("#trayCopy"); const old = btn.textContent;
    btn.textContent = T("copied"); setTimeout(() => btn.textContent = old, 1600);
  }
  function sendTray() {
    if (!tray.size && !readCfgBrief()) return;
    const subject = encodeURIComponent(`Запитване от сайта / Inquiry (${tray.size || "3D"})`);
    const body = encodeURIComponent(trayText());
    location.href = `mailto:office@infraconcept.bg?subject=${subject}&body=${body}`;
  }

  /* ---------------- brand modal ---------------- */
  function brandModal(slug) {
    const b = IC_BRANDS[slug]; if (!b) return;
    $("#brandLogo").src = "img/brands/" + slug + ".png";
    $("#brandLogo").alt = b.name;
    $("#brandName").textContent = b.name;
    $("#brandMeta").textContent = `${b.country} · est. ${b.est}`;
    $("#brandDesc").textContent = (b.d[IC.state.lang] || b.d.en);
    const n = brandCount(slug);
    const go = $("#brandGo");
    go.textContent = `${b.name} — ${n} ${T("results")}`;
    go.onclick = () => {
      closeModal("#brandModal");
      if (document.querySelector("#grid")) { IC.selectBrand(slug); document.querySelector("#grid").scrollIntoView({ behavior: "smooth" }); }
      else location.assign("catalog.html#/c?brand=" + encodeURIComponent(slug));
    };
    if (n === 0) { go.disabled = true; go.style.opacity = .35; go.onclick = null; } else { go.disabled = false; go.style.opacity = 1; }
    openModal("#brandModal");
  }

  /* brand context = unfiltered totals (tile mustn't depend on current filters) */
  function brandCount(slug) {
    let n = 0;
    for (const p of IC.products) if (p.brand === slug) n++;
    return n;
  }

  function bind() {
    document.addEventListener("click", e => {
      const cl = e.target.closest("[data-close]");
      if (cl) { const box = cl.closest(".qv, .tray"); if (box) closeModal(box); }
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && anyModalOpen()) { MODALS.slice().reverse().forEach(id => { if (!$(id).hidden) closeModal(id); }); }
    });
    ["#projRail", "#irlRail", "#qvIrl", "#grid", "#pgGrid"].forEach(sel => {
      const el = $(sel);
      if (el) el.addEventListener("click", e => {
        const t = e.target.closest("[data-proj]");
        if (t) projectView(parseInt(t.dataset.proj, 10));
      });
    });
    const on = (sel, fn) => { const el = $(sel); if (el) el.addEventListener("click", fn); };
    on("#projThumbs", e => {
      const b = e.target.closest("[data-pimg]"); if (!b) return;
      $("#projImg").src = b.dataset.pimg;
      [...$("#projThumbs").children].forEach(x => x.classList.toggle("on", x === b));
    });
    on("#qvRel", e => {
      const b = e.target.closest("[data-rel]"); if (b) quickView(b.dataset.rel);
    });
    on("#qvThumbs", e => {
      const b = e.target.closest("[data-img]"); if (!b) return;
      $("#qvImg").src = b.dataset.img;
      [...$("#qvThumbs").children].forEach(x => x.classList.toggle("on", x === b));
    });
    on("#qvChips", e => {
      const ch = e.target.closest("[data-ap]"); if (!ch) return;
      const f = ch.dataset.ap, v = ch.dataset.v;
      closeModal("#qv");
      if (document.querySelector("#grid")) {
        if (f === "brands") { IC.selectBrand(v); }
        else if (f === "cat") { IC.state.cat || IC.setCat(v); if (IC.state.cat !== v) IC.setCat(v); }
        else if (!((IC.state[f] instanceof Set) && IC.state[f].has(v))) IC.toggle(f, v);
        document.querySelector("#grid").scrollIntoView({ behavior: "smooth" });
      } else {
        const key = { cat: "cat", purp: "purp", mats: "mat", brands: "brand" }[f] || f;
        location.assign("catalog.html#/c?" + key + "=" + encodeURIComponent(v));
      }
    });
    on("#trayBtn", () => { renderTray(); openModal("#tray"); });
    on("#trayList", e => {
      const qb = e.target.closest("[data-qty]");
      if (qb) { trayQtyD(qb.dataset.qid, parseInt(qb.dataset.qty, 10)); return; }
      const rm = e.target.closest("[data-rm]");
      if (rm) trayToggle(rm.dataset.rm);
    });
    on("#traySend", sendTray);
    on("#trayCopy", copyTray);
    const clr = $("#trayClear");
    if (clr) clr.addEventListener("click", () => { IC.trayClear(); trayBadge(); renderTray(); document.querySelectorAll("#grid [data-act='add'].added").forEach(b => b.classList.remove("added")); });
    const exBtn = $("#trayExport");
    if (exBtn) exBtn.addEventListener("click", exportTray);
    const brandsGrid = $("#brandsGrid");
    if (brandsGrid) brandsGrid.addEventListener("click", e => {
      const t = e.target.closest("[data-brand]");
      if (!t) return;
      const slug = t.dataset.brand;
      if (window.IC_BRAND_LANDING === false) {
        if (e && typeof e.preventDefault === "function") e.preventDefault();
        brandModal(slug);
        return;
      }
      if (e && typeof e.preventDefault === "function") e.preventDefault();
      window.location.href = `brand.html?b=${encodeURIComponent(slug)}`;
    });
    const trayNote = $("#trayNote");
    if (trayNote && trayNote.parentNode && typeof trayNote.parentNode.insertBefore === "function" && (!trayNote.dataset || !trayNote.dataset.cgvBound)) {
      if (trayNote.dataset) trayNote.dataset.cgvBound = "1";
      const p = document.createElement("p");
      p.className = "tray-cgv";
      p.innerHTML = `С изпращането на запитване приемате <a href="obshi-usloviya.html">Общите условия за продажба</a> на Инфра Концепт ООД.`;
      trayNote.parentNode.insertBefore(p, trayNote.nextSibling || null);
    }
    trayBadge();
    IC.on(what => {
      trayBadge();
      if ((what === "lang" || what === "tray") && $("#tray") && !$("#tray").hidden) renderTray();
    });
  }

  return { bind, quickView, brandModal, trayToggle, tray, isOpen: anyModalOpen, brandCount, projectView, isDrawingImage };
})();
