/* Site-wide premium redesign concepts. Content and application state stay untouched. */
(() => {
  const concepts = ["heritage", "precision", "kinetic", "monograph"];
  const copy = {
    bg: {
      label: "Концепция", title: "Изберете дизайн концепция", note: "4 премиум посоки",
      heritage: ["Наследство", "Редакционен · архитектурен · топъл"],
      precision: ["Прецизност", "Инженерен · модулен · тъмен"],
      kinetic: ["Градски ритъм", "Галериен · смел · висок контраст"],
      monograph: ["Монограф", "Фотографски · строг · спокоен"],
    },
    en: {
      label: "Concept", title: "Choose a design concept", note: "4 premium directions",
      heritage: ["Heritage", "Editorial · architectural · warm"],
      precision: ["Precision", "Engineered · modular · nocturnal"],
      kinetic: ["Urban rhythm", "Gallery-led · bold · high contrast"],
      monograph: ["Monograph", "Photographic · rigorous · calm"],
    },
  };
  const params = new URLSearchParams(location.search);
  const requested = params.get("concept");
  let concept = concepts.includes(requested) ? requested : "monograph";
  document.documentElement.dataset.concept = concept;
  // Shell marker: "app" = hand-built pages on the .hdr app layout; "static" = build-time SEO pages
  // (/p/, /brand/, /series/, /cat/, /audience/, /project/) with their own inline markup.
  // Concept rules that target class names shared with the static pages are scoped by this marker.
  const markShell = () => { document.documentElement.dataset.shell = document.getElementById("hdr") ? "app" : "static"; };
  if (document.body) markShell(); else document.addEventListener("DOMContentLoaded", markShell, { once: true });

  if (!document.querySelector('link[href*="concepts.css"]')) {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = "/assets/css/concepts.css?v=20261129m14";
    document.head.appendChild(sheet);
  }
  const dpSheet = document.querySelector('link[href*="depth-polish.css"]');
  if (dpSheet) document.head.appendChild(dpSheet);
  if (concept === "monograph" && !document.querySelector('script[src*="monograph.js"]')) {
    const shell = document.createElement("script");
    shell.src = "/assets/js/monograph.js?v=20261129m14";
    shell.defer = true;
    document.head.appendChild(shell);
  }

  function language() { return document.documentElement.lang === "bg" ? "bg" : "en"; }
  function text() { return copy[language()]; }
  function setConcept(next, updateUrl = true) {
    if (!concepts.includes(next)) return;
    concept = next;
    document.documentElement.dataset.concept = next;
    try { localStorage.setItem("ic-design-concept", next); } catch (_) {}
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set("concept", next);
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    const metaColors = { heritage: "#19352a", precision: "#071522", kinetic: "#2e5cff", monograph: "#ffffff" };
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement("meta"); meta.name = "theme-color"; document.head.appendChild(meta); }
    meta.content = metaColors[next];
    paint();
    document.dispatchEvent(new CustomEvent("ic:concept", { detail: { concept: next } }));
  }
  function paint() {
    const root = document.querySelector(".concept-switcher");
    if (!root) return;
    const t = text();
    root.querySelector(".concept-switcher__toggle b").textContent = `${concepts.indexOf(concept) + 1}/4`;
    root.querySelector(".concept-switcher__toggle span").textContent = t.label;
    root.querySelector(".concept-switcher__head b").textContent = t.title;
    root.querySelector(".concept-switcher__head span").textContent = t.note;
    root.querySelectorAll(".concept-option").forEach(button => {
      const key = button.dataset.concept;
      button.setAttribute("aria-pressed", String(key === concept));
      button.querySelector(".concept-option__copy b").textContent = t[key][0];
      button.querySelector(".concept-option__copy small").textContent = t[key][1];
    });
  }
  function mount() {
    const root = document.createElement("div");
    root.className = "concept-switcher";
    root.innerHTML = `<button class="concept-switcher__toggle" type="button" aria-expanded="false" aria-controls="conceptPanel"><b></b><span></span></button>
      <div class="concept-switcher__panel" id="conceptPanel" hidden>
        <div class="concept-switcher__head"><b></b><span></span></div>
        <div class="concept-switcher__options">
          ${concepts.map((key, index) => `<button class="concept-option" type="button" data-concept="${key}" aria-pressed="false"><span class="concept-option__n">0${index + 1}</span><span class="concept-option__copy"><b></b><small></small></span><span class="concept-option__swatches" aria-hidden="true"><i></i><i></i><i></i></span></button>`).join("")}
        </div>
      </div>`;
    document.body.appendChild(root);
    const toggle = root.querySelector(".concept-switcher__toggle");
    const panel = root.querySelector(".concept-switcher__panel");
    const close = () => { panel.hidden = true; toggle.setAttribute("aria-expanded", "false"); };
    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });
    root.addEventListener("click", event => {
      const option = event.target.closest(".concept-option");
      if (!option) return;
      setConcept(option.dataset.concept);
      close();
    });
    document.addEventListener("click", event => { if (!root.contains(event.target)) close(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
    new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    paint();
  }
  if (concept !== "monograph") {
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
  }
  setConcept(concept, false);
})();

/* Keep Concept 4's public navigation consistent on legacy static & secondary app page shells. */
(() => {
  if (document.documentElement.dataset.concept !== "monograph") return;
  const apply = () => {
    const isHome = !!document.getElementById("hero");
    const nav = document.querySelector("#hdrNav");
    const hdrV2 = window.IC_HEADER && typeof window.IC_HEADER.isEnabled === "function" && window.IC_HEADER.isEnabled();
    if (nav && !hdrV2 && !isHome && !document.getElementById("grid")) {
      const path = location.pathname.split("/").pop() || "";
      const items = [
        ["catalog.html#/c?cat=play", "Игра", "cat_play"],
        ["catalog.html#/c?cat=sport", "Спорт", "cat_sport"],
        ["catalog.html#/c?cat=park", "Парк", "cat_park"],
        ["catalog.html#/c?cat=flooring", "Настилки", "cat_flooring"],
        ["index.html#brands", "Производители", ""],
        ["index.html#aud", "За Кого", "menu_aud"],
        ["projects.html", "Проекти", "menu_projects"],
        ["uslugi.html", "Услуги", "menu_services"],
        ["news.html", "Новини", "menu_news"],
        ["blog.html", "Блог", "menu_blog"],
        ["about.html", "За нас", "menu_about"],
        ["index.html#contacts", "Контакти", "menu_contacts"],
      ];
      nav.innerHTML = items.map(([href, label, navk]) => {
        const on = path && href === path ? ' class="on"' : "";
        const dk = navk ? ` data-navk="${navk}"` : "";
        return `<a href="${href}"${on}${dk}>${label}</a>`;
      }).join("");
    }
    const right = document.querySelector(".hdr-right");
    if (right) {
      if (!document.querySelector("#hdrSearch")) {
        const search = document.createElement("button");
        search.className = "hdr-search";
        search.id = "hdrSearch";
        search.type = "button";
        search.setAttribute("aria-label", "Търсене");
        search.innerHTML = '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="9" cy="9" r="6.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M13.8 13.8 18 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
        search.addEventListener("click", () => { location.href = "catalog.html"; });
        right.prepend(search);
      }
      if (!document.querySelector("#burger, .burger")) {
        const burger = document.createElement("button");
        burger.className = "burger";
        burger.id = "burger";
        burger.type = "button";
        burger.setAttribute("aria-label", "Меню");
        burger.setAttribute("aria-expanded", "false");
        burger.innerHTML = "<span></span><span></span><span></span>";
        right.appendChild(burger);
      }
    }
  };
  if (document.body) apply();
  else document.addEventListener("DOMContentLoaded", apply, { once: true });
})();

/* Explicit visitor-to-local-team messaging. No silent interaction capture. */
(() => {
  if (document.documentElement.dataset.concept === "monograph") return;
  const style = document.createElement("style");
  style.textContent = ".ic-feedback{position:fixed;right:18px;bottom:18px;z-index:80;border:0;border-radius:999px;padding:12px 16px;background:#f4b740;color:#17212b;font:700 14px system-ui;box-shadow:0 8px 28px #0005;cursor:pointer}.ic-feedback-modal{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:#08111acc;padding:16px}.ic-feedback-card{width:min(460px,100%);background:#fff;color:#17212b;border-radius:16px;padding:22px;box-shadow:0 16px 55px #0008}.ic-feedback-card h2{margin:0 0 8px}.ic-feedback-card p{margin:0 0 16px;color:#536474}.ic-feedback-card label{display:block;margin:10px 0 4px;font-weight:700}.ic-feedback-card input,.ic-feedback-card textarea{box-sizing:border-box;width:100%;padding:10px;border:1px solid #bcc9d5;border-radius:8px;font:inherit}.ic-feedback-card textarea{min-height:120px;resize:vertical}.ic-feedback-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.ic-feedback-actions button{border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer}.ic-feedback-cancel{background:#e9eef2}.ic-feedback-send{background:#172b44;color:#fff}.ic-feedback-note{min-height:20px;margin-top:10px;color:#246646;font-weight:600}";
  document.head.appendChild(style);
  const button = document.createElement("button"); button.className = "ic-feedback"; button.type = "button"; button.textContent = "Message the local team"; document.body.appendChild(button);
  function close() { document.querySelector(".ic-feedback-modal")?.remove(); }
  function describeTarget(target, event) {
    const el = target.closest("button,a,input,select,textarea,[role],article,section,main,header,footer") || target;
    const area = el.closest("section,main,header,footer,[id]") || document.body;
    const heading = area.querySelector("h1,h2,h3,[role=heading]");
    const classes = Array.from(el.classList || []).slice(0, 3).map(name => "." + name).join("");
    return {
      section: (heading?.textContent || area.getAttribute("aria-label") || area.id || area.tagName).trim().slice(0, 180),
      label: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.name || el.tagName).trim().replace(/\s+/g, " ").slice(0, 240),
      locator: (el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + classes).slice(0, 320),
      x: Math.round(event.clientX + window.scrollX), y: Math.round(event.clientY + window.scrollY),
    };
  }
  function open(context) {
    const modal = document.createElement("div"); modal.className = "ic-feedback-modal";
    const where = context?.section ? `<p><b>Referring to:</b> ${context.section}</p>` : "";
    modal.innerHTML = `<form class="ic-feedback-card"><h2>Message the local team</h2>${where}<p>Your message is delivered to the local Infraconcept inbox. Include contact details only if you want a reply.</p><label>Name <small>(optional)</small><input name="name" maxlength="120" autocomplete="name"></label><label>Email <small>(optional)</small><input name="email" maxlength="160" type="email" autocomplete="email"></label><label>Message <textarea name="message" maxlength="2000" required></textarea></label><div class="ic-feedback-note" aria-live="polite"></div><div class="ic-feedback-actions"><button class="ic-feedback-cancel" type="button">Cancel</button><button class="ic-feedback-send" type="submit">Send message</button></div></form>`;
    document.body.appendChild(modal); modal.querySelector("textarea").focus();
    modal.addEventListener("click", event => { if (event.target === modal || event.target.closest(".ic-feedback-cancel")) close(); });
    modal.querySelector("form").addEventListener("submit", async event => {
      event.preventDefault(); const form = event.currentTarget; const note = form.querySelector(".ic-feedback-note"); const send = form.querySelector(".ic-feedback-send"); const payload = { name: form.name.value.trim(), email: form.email.value.trim(), message: form.message.value.trim(), page: location.pathname + location.hash, context };
      send.disabled = true; note.textContent = "Sending…";
      try { const response = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const data = await response.json(); if (!response.ok || !data.ok) throw Error(data.error || "Could not send message."); note.textContent = "Message sent to the local team."; form.reset(); setTimeout(close, 1300); } catch (error) { note.textContent = error.message || "Could not send message."; send.disabled = false; }
    });
  }
  button.addEventListener("click", () => open(null));
  document.addEventListener("contextmenu", event => { if (event.target.closest(".ic-feedback-modal")) return; event.preventDefault(); open(describeTarget(event.target, event)); }, true);
})();
