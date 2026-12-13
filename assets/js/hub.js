/* hub.js — Shared renderer for standalone-capable Rosehill Group & Sanisphere hubs (Slice 7, D1=B). */
window.IC_HUB = (function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const UI = {
    bg: {
      home: "Начало",
      brands: "Производители",
      requestQuote: "Поискай оферта",
      contactUs: "Контакти с Инфра Концепт",
      officialSite: "Официален сайт ↗",
      inquireItem: "Запитване за това решение →",
      filterAll: "Всички (7)",
      filterInfra: "Инфраструктура и сигурност",
      filterMfg: "Производство и полимери",
      formName: "Име и фамилия *",
      formOrg: "Община / Организация",
      formEmail: "Имейл адрес *",
      formPhone: "Телефон",
      formMsg: "Опишете вашия проект или запитване *",
      formConsent: "Съгласен съм с Общите условия за продажба и обработката на данни за изготвяне на оферта.",
      formSend: "Изпрати запитване",
      termsLink: "Общи условия",
    },
    en: {
      home: "Home",
      brands: "Manufacturers",
      requestQuote: "Request a quote",
      contactUs: "Contact Infraconcept",
      officialSite: "Official website ↗",
      inquireItem: "Inquire about this solution →",
      filterAll: "All (7)",
      filterInfra: "Infrastructure & Security",
      filterMfg: "Specialist Manufacturing",
      formName: "Full name *",
      formOrg: "Municipality / Organization",
      formEmail: "Email address *",
      formPhone: "Phone",
      formMsg: "Describe your project or requirements *",
      formConsent: "I agree to the General Terms of Sale and data processing for preparing a quote.",
      formSend: "Send inquiry",
      termsLink: "General Terms",
    },
  };

  function txt(obj, L) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[L] || obj.bg || obj.en || "";
  }

  function resolvePrefix(rootEl) {
    if (rootEl && rootEl.dataset && typeof rootEl.dataset.prefix === "string") {
      return rootEl.dataset.prefix;
    }
    return "../";
  }

  function getHubData(slug) {
    if (slug === "rosehill") return window.IC_HUB_ROSEHILL || null;
    if (slug === "sanisphere") return window.IC_HUB_SANISPHERE || null;
    return null;
  }

  function renderInquiry(hub, prefix, L, tr) {
    const inq = hub.inquiry || {};
    return `
      <section class="hub-inquiry" id="hubInquiry">
        <div>
          <p class="hub-kicker">${esc(txt(hub.repBadge, L))}</p>
          <h2>${esc(txt(inq.title, L))}</h2>
          <p>${esc(txt(inq.desc, L))}</p>
          <div class="hub-actions">
            <a class="btn ghost" href="${prefix}kontakti.html">${esc(tr.contactUs)}</a>
            <a class="btn ghost" href="${prefix}brand.html?b=${encodeURIComponent(hub.slug)}">${esc(tr.brands)}: ${esc(hub.brandName)}</a>
          </div>
        </div>
        <form class="hub-form" data-ic-form="contact" novalidate>
          <input type="hidden" name="topic" value="${esc(inq.topic || hub.brandName)}">
          <input class="hub-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <div class="hub-form-grid">
            <label>${esc(tr.formName)}<input type="text" name="name" required autocomplete="name"></label>
            <label>${esc(tr.formOrg)}<input type="text" name="organization" autocomplete="organization"></label>
            <label>${esc(tr.formEmail)}<input type="email" name="email" required autocomplete="email"></label>
            <label>${esc(tr.formPhone)}<input type="tel" name="phone" autocomplete="tel"></label>
            <label class="full">${esc(tr.formMsg)}<textarea name="message" rows="4" required></textarea></label>
            <label class="full hub-form-check">
              <input type="checkbox" name="consent" checked required>
              <span>${esc(tr.formConsent)} (<a href="${prefix}obshi-usloviya.html">${esc(tr.termsLink)}</a>)</span>
            </label>
          </div>
          <div style="margin-top:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">
            <button type="submit" class="btn solid">${esc(tr.formSend)}</button>
            <span class="corp-form-status" data-form-status aria-live="polite"></span>
          </div>
        </form>
      </section>`;
  }

  function renderRosehillBody(hub, prefix, L, tr, filter) {
    const active = filter || "all";
    const items = (hub.divisions || []).filter(d => active === "all" || d.group === active);
    const cards = items.map(d => `
      <article class="hub-card" data-division="${esc(d.id)}" data-group="${esc(d.group || "")}">
        <div class="hub-card-media">
          <img src="${prefix}${esc(d.img)}" alt="${esc(txt(d.name, L))}" loading="lazy">
          <span class="hub-card-tag">${esc(d.code || "")} · ${esc(d.id.toUpperCase())}</span>
        </div>
        <div class="hub-card-body">
          <h3>${esc(txt(d.name, L))}</h3>
          <p class="hub-card-tagline">${esc(txt(d.tagline, L))}</p>
          <p class="hub-card-desc">${esc(txt(d.summary, L))}</p>
          <ul class="hub-card-list">
            ${(d.applications || []).map(a => `<li>${esc(txt(a, L))}</li>`).join("")}
          </ul>
          <div class="hub-card-foot">
            <a class="hub-card-link" href="#hubInquiry" data-prefill-topic="${esc(hub.brandName + " — " + txt(d.name, L))}">${esc(tr.inquireItem)}</a>
          </div>
        </div>
      </article>`).join("");

    const sus = hub.sustainability || {};
    const susBullets = (sus.bullets || []).map(b => `<li>${esc(txt(b, L))}</li>`).join("");

    return `
      <section class="hub-sec" id="divisions">
        <div class="hub-sec-head">
          <div>
            <h2>${esc(txt(hub.divisionsHeading, L))}</h2>
            <p>${esc(txt(hub.divisionsSub, L))}</p>
          </div>
        </div>
        <div class="hub-filters" role="group" aria-label="Filter divisions">
          <button type="button" class="hub-chip${active === "all" ? " is-on" : ""}" data-hub-filter="all">${esc(tr.filterAll)}</button>
          <button type="button" class="hub-chip${active === "infrastructure" ? " is-on" : ""}" data-hub-filter="infrastructure">${esc(tr.filterInfra)}</button>
          <button type="button" class="hub-chip${active === "manufacturing" ? " is-on" : ""}" data-hub-filter="manufacturing">${esc(tr.filterMfg)}</button>
        </div>
        <div class="hub-grid">${cards}</div>
      </section>
      <section class="hub-feature" id="sustainability">
        <div class="hub-feature-media">
          <img src="${prefix}${esc(sus.img || hub.heroImg)}" alt="${esc(txt(sus.title, L))}" loading="lazy">
        </div>
        <div>
          <p class="hub-kicker">${esc(txt(sus.kicker, L))}</p>
          <h2>${esc(txt(sus.title, L))}</h2>
          <p>${esc(txt(sus.desc, L))}</p>
          <ul class="hub-card-list">${susBullets}</ul>
        </div>
      </section>`;
  }

  function renderSanisphereBody(hub, prefix, L, tr) {
    const rangeCards = (hub.ranges || []).map(r => `
      <article class="hub-card hub-card--contain" data-range="${esc(r.id)}">
        <div class="hub-card-media">
          <img src="${prefix}${esc(r.img)}" alt="${esc(r.name)}" loading="lazy">
          <span class="hub-card-tag">${esc(txt(r.modelsCount, L))}</span>
        </div>
        <div class="hub-card-body">
          <h3>${esc(r.name)}</h3>
          <p class="hub-card-tagline">${esc(txt(r.tagline, L))}</p>
          <p class="hub-card-desc">${esc(txt(r.summary, L))}</p>
          <ul class="hub-card-list">
            ${(r.highlights || []).map(h => `<li>${esc(txt(h, L))}</li>`).join("")}
          </ul>
          <div class="hub-card-foot">
            <a class="hub-card-link" href="#hubInquiry" data-prefill-topic="${esc("Sanisphere — " + r.name)}">${esc(tr.inquireItem)}</a>
          </div>
        </div>
      </article>`).join("");

    const ctxCards = (hub.contexts || []).map((c, idx) => `
      <article class="hub-mini-card" data-context="${esc(c.id)}">
        <span class="hub-mini-step">0${idx + 1}</span>
        <h3>${esc(txt(c.title, L))}</h3>
        <p>${esc(txt(c.desc, L))}</p>
      </article>`).join("");

    const srvCards = (hub.services || []).map(s => `
      <article class="hub-mini-card" data-service="${esc(s.id)}">
        <span class="hub-mini-step">${esc(s.step || "")}</span>
        <h3>${esc(txt(s.title, L))}</h3>
        <p>${esc(txt(s.desc, L))}</p>
      </article>`).join("");

    const tech = hub.technology || {};
    const pillarsHtml = (tech.pillars || []).map(p => `
      <div class="hub-pillar" data-pillar="${esc(p.id)}">
        <h3>${esc(txt(p.title, L))}</h3>
        <p>${esc(txt(p.desc, L))}</p>
      </div>`).join("");

    return `
      <section class="hub-sec" id="ranges">
        <div class="hub-sec-head">
          <div>
            <h2>${esc(txt(hub.rangesHeading, L))}</h2>
            <p>${esc(txt(hub.rangesSub, L))}</p>
          </div>
        </div>
        <div class="hub-grid">${rangeCards}</div>
      </section>
      <section class="hub-sec" id="contexts">
        <div class="hub-sec-head">
          <div>
            <h2>${esc(txt(hub.contextsHeading, L))}</h2>
            <p>${esc(txt(hub.contextsSub, L))}</p>
          </div>
        </div>
        <div class="hub-mini-grid">${ctxCards}</div>
      </section>
      <section class="hub-feature" id="technology">
        <div>
          <p class="hub-kicker">${esc(txt(tech.kicker, L))}</p>
          <h2>${esc(txt(tech.title, L))}</h2>
          <p>${esc(txt(tech.desc, L))}</p>
          <div class="hub-pillars">${pillarsHtml}</div>
        </div>
        <div class="hub-feature-media">
          <img src="${prefix}${esc(tech.img || hub.heroImg)}" alt="${esc(txt(tech.title, L))}" loading="lazy">
        </div>
      </section>
      <section class="hub-sec" id="services">
        <div class="hub-sec-head">
          <div>
            <h2>${esc(txt(hub.servicesHeading, L))}</h2>
            <p>${esc(txt(hub.servicesSub, L))}</p>
          </div>
        </div>
        <div class="hub-mini-grid">${srvCards}</div>
      </section>`;
  }

  function render(slug, rootEl, opts = {}) {
    const target = rootEl || (typeof document !== "undefined" ? document.getElementById("hubRoot") : null);
    if (!target) return "";
    const hub = getHubData(slug);
    if (!hub) return "";

    const L = opts.lang === "en" ? "en" : "bg";
    const tr = UI[L] || UI.bg;
    const prefix = resolvePrefix(target);

    if (typeof document !== "undefined") {
      document.title = `${hub.brandName} — Инфра Концепт`;
    }

    const statsHtml = (hub.stats || []).map(st => `
      <div class="hub-stat">
        <b>${esc(st.value)}</b>
        <span>${esc(txt(st.label, L))}</span>
      </div>`).join("");

    const certsHtml = (hub.certs || []).map(c => `<span class="hub-cert">${esc(c)}</span>`).join("");
    const bodyHtml = slug === "rosehill"
      ? renderRosehillBody(hub, prefix, L, tr, opts.filter || "all")
      : renderSanisphereBody(hub, prefix, L, tr);

    target.innerHTML = `
      <div class="hub-topbar">
        <nav class="hub-crumb" aria-label="Breadcrumb">
          <a href="${prefix}index.html">${esc(tr.home)}</a><span>·</span>
          <a href="${prefix}brand.html">${esc(tr.brands)}</a><span>·</span>
          <span>${esc(hub.brandName)}</span>
        </nav>
        <div class="hub-lang-sw" role="group" aria-label="Language">
          <button type="button" class="${L === "bg" ? "on" : ""}" data-hub-lang="bg">БГ</button>
          <button type="button" class="${L === "en" ? "on" : ""}" data-hub-lang="en">EN</button>
        </div>
      </div>

      <section class="hub-hero">
        <div>
          <span class="hub-rep-pill">${esc(txt(hub.repBadge, L))}</span>
          <p class="hub-kicker">${esc(txt(hub.kicker, L))}</p>
          <h1>${esc(txt(hub.title, L))}</h1>
          <p class="hub-sub">${esc(txt(hub.subtitle, L))}</p>
          <div class="hub-certs">${certsHtml}</div>
          <div class="hub-actions">
            <a class="btn solid" href="#hubInquiry">${esc(tr.requestQuote)}</a>
            <a class="btn ghost" href="${prefix}kontakti.html">${esc(tr.contactUs)}</a>
            ${hub.officialSite ? `<a class="btn ghost" href="${esc(hub.officialSite)}" target="_blank" rel="noopener">${esc(tr.officialSite)}</a>` : ""}
          </div>
        </div>
        <div class="hub-hero-media">
          <img src="${prefix}${esc(hub.heroImg)}" alt="${esc(hub.brandName)}" loading="eager">
          <span class="hub-origin-tag">${esc(txt(hub.origin, L))}</span>
        </div>
      </section>

      <section class="hub-stats" aria-label="Key metrics">${statsHtml}</section>

      ${bodyHtml}
      ${renderInquiry(hub, prefix, L, tr)}`;

    if (window.IC_FORMS && typeof window.IC_FORMS.bind === "function") {
      try { window.IC_FORMS.bind(target); } catch (_) {}
    }

    return target.innerHTML;
  }

  function init() {
    if (typeof document === "undefined") return;
    const root = document.getElementById("hubRoot");
    if (!root) return;
    const slug = (root.dataset && root.dataset.hub) || "";
    const state = { lang: (document.documentElement && document.documentElement.lang === "en") ? "en" : "bg", filter: "all" };

    const paint = () => render(slug, root, state);
    root.addEventListener("click", e => {
      const t = e && e.target;
      if (!t || typeof t.closest !== "function") return;
      const langBtn = t.closest("[data-hub-lang]");
      if (langBtn) {
        state.lang = langBtn.dataset.hubLang === "en" ? "en" : "bg";
        paint();
        return;
      }
      const fltBtn = t.closest("[data-hub-filter]");
      if (fltBtn) {
        state.filter = fltBtn.dataset.hubFilter || "all";
        paint();
        return;
      }
      const prefill = t.closest("[data-prefill-topic]");
      if (prefill) {
        const topicInput = root.querySelector('input[name="topic"]');
        if (topicInput) topicInput.value = prefill.dataset.prefillTopic || "";
      }
    });

    paint();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  return { render, init };
})();
